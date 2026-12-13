// src/app/api/tests/create/route.js
import { NextResponse } from "next/server";
import { adminDb, adminAuth } from "../../../../lib/firebaseAdmin"; // Ensure correct path
import {
  MAX_QUESTIONS_PER_TEST,
  isValidTestId,
  validatePublishMetadata,
  validateQuestionItem,
} from "../../../../lib/securityValidators";
import {
  deductTestQuotaToken,
  resolveExaminerTokenState,
} from "../../../../lib/billingEngine";
import { invalidateServerExamCache } from "../../../../lib/serverExamCache";
import { extractClientIp } from "../../../../lib/authGuard";
import { SlidingWindowRateLimiter } from "../../../../lib/authBootstrapEngine";
import {
  toUtcIsoTimestamp,
  resolveCloseDateRaw,
  validateScheduleWindow,
} from "../../../../lib/scheduleEngine";

export const dynamic = "force-dynamic";

const createTestLimiter = new SlidingWindowRateLimiter({ maxKeys: 2048 });

export async function POST(req) {
  try {
    // 1. Verify User Token
    const authHeader = req.headers.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Unauthorized access blocked" },
        { status: 401 },
      );
    }

    const idToken = authHeader.split("Bearer ")[1];

    // THE FIX: Catch uninitialized Admin SDK before it crashes
    if (!adminAuth || !adminDb) {
      console.error(
        "Firebase Admin SDK is uninitialized. Check environment variables.",
      );
      return NextResponse.json(
        { error: "Server authentication or database service unavailable" },
        { status: 500 },
      );
    }

    let decodedToken;
    try {
      decodedToken = await adminAuth.verifyIdToken(idToken, true);
    } catch (authError) {
      const revoked =
        authError?.code === "auth/id-token-revoked" ||
        authError?.code === "auth/user-disabled";
      console.error("Token verification failed:", authError.message);
      return NextResponse.json(
        {
          error: revoked
            ? "Account access has been suspended or revoked."
            : "Invalid token",
        },
        { status: revoked ? 403 : 401 },
      );
    }

    const uid = decodedToken.uid;
    const rate = createTestLimiter.consume(
      `create_test:${uid}:${extractClientIp(req)}`,
      { maxRequests: 20, windowMs: 60_000 },
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many exam publish attempts. Retry in ${rate.retryAfterSec}s.` },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } },
      );
    }
    if (decodedToken.firebase?.sign_in_provider === "anonymous") {
      return NextResponse.json(
        { error: "Anonymous accounts cannot publish exams." },
        { status: 403 },
      );
    }

    const callerEmail = String(decodedToken.email || "").toLowerCase();
    if (
      decodedToken.firebase?.sign_in_provider === "password" &&
      !decodedToken.email_verified &&
      !callerEmail.endsWith("@examitop.in")
    ) {
      return NextResponse.json(
        { error: "Please verify your email address before publishing exams." },
        { status: 403 },
      );
    }

    // 🛡️ SEC-ROLE: Enforce server-side Examiner/Admin role and block status before quota or DB writes
    const userSnap = await adminDb.ref(`users/${uid}`).once("value");
    if (!userSnap.exists()) {
      return NextResponse.json(
        { error: "Examiner profile not found. Please refresh and sign in again." },
        { status: 404 },
      );
    }
    const userRecord = userSnap.val() || {};
    if (userRecord.isBlocked === true) {
      return NextResponse.json(
        { error: "Forbidden: Account access has been suspended." },
        { status: 403 },
      );
    }
    const roleVal = userRecord.role;
    if (roleVal !== "examiner" && roleVal !== "admin") {
      return NextResponse.json(
        { error: "Forbidden: Only authorized examiners can publish exams." },
        { status: 403 },
      );
    }
    if (userRecord.profileLocked === false && roleVal !== "admin") {
      return NextResponse.json(
        { error: "Complete onboarding profile verification before publishing exams." },
        { status: 403 },
      );
    }

    const quotaPreCheck = deductTestQuotaToken(userRecord);
    if (!quotaPreCheck.ok) {
      return NextResponse.json(
        { error: quotaPreCheck.error || "Limit Exceeded. Zero tokens available." },
        { status: 402 },
      );
    }

    let body;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: "Malformed request payload. Please retry publishing." },
        { status: 400 },
      );
    }
    const { testId, testMetadata, testQuestions } = body || {};

    if (!testId || !testMetadata || !Array.isArray(testQuestions)) {
      return NextResponse.json(
        { error: "Missing required test creation parameters." },
        { status: 400 },
      );
    }

    // 🛡️ SEC-PATH: Prevent Firebase RTDB path traversal via testId
    if (!isValidTestId(String(testId))) {
      return NextResponse.json(
        { error: "Invalid test identifier format." },
        { status: 400 },
      );
    }

    const metaErr = validatePublishMetadata(testMetadata);
    if (metaErr) {
      return NextResponse.json({ error: metaErr }, { status: 400 });
    }

    if (
      testQuestions.length === 0 ||
      testQuestions.length > MAX_QUESTIONS_PER_TEST
    ) {
      return NextResponse.json(
        {
          error: `Test must contain between 1 and ${MAX_QUESTIONS_PER_TEST} questions.`,
        },
        { status: 400 },
      );
    }

    for (let i = 0; i < testQuestions.length; i++) {
      const qErr = validateQuestionItem(testQuestions[i], i);
      if (qErr) {
        return NextResponse.json({ error: qErr }, { status: 400 });
      }
    }

    // 🛡️ SEC-02 FIX: Prevent Exam Overwriting / Hijacking
    const existingMetaSnap = await adminDb
      .ref(`tests_metadata/${testId}`)
      .once("value");
    if (existingMetaSnap.exists()) {
      return NextResponse.json(
        { error: "Conflict: Test ID already exists. Overwriting blocked." },
        { status: 409 },
      );
    }

    const existingLegacySnap = await adminDb
      .ref(`tests/${testId}`)
      .once("value");
    if (existingLegacySnap.exists()) {
      return NextResponse.json(
        { error: "Conflict: Test ID already exists in legacy records." },
        { status: 409 },
      );
    }

    // 🛡️ LOGIC-01 & SEC-02 FIX: Ensure 8-character alphanumeric test code without hyphens
    const generateCleanCode = () => {
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let code = "";
      for (let i = 0; i < 6; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      return code;
    };

    // 🛡️ FIX: Allowed code length is 6 to 8 to avoid overwriting clean frontend 6-character codes
    if (
      !testMetadata.code ||
      testMetadata.code.length < 6 ||
      testMetadata.code.length > 8 ||
      testMetadata.code.includes("-")
    ) {
      testMetadata.code = generateCleanCode();
    }

    // 2. ATOMIC QUOTA TRANSACTION (Handles Firebase RTDB speculative Pass #1 `null` safely)
    const userRef = adminDb.ref(`users/${uid}`);
    let testTokenType = "free";
    let isUnlimited = false;
    let remainingState = resolveExaminerTokenState(userRecord);

    const txResult = await userRef.transaction((userData) => {
      // RTDB SDK calls transaction callback with `null` on Pass #1 before syncing server state.
      // Returning a speculative candidate from `userRecord` forces server hash check -> Pass #2 gets real `userData`.
      const sourceUser =
        userData && typeof userData === "object" ? userData : userRecord;
      const deducted = deductTestQuotaToken(sourceUser);
      if (!deducted.ok) {
        return; // Abort transaction when authoritative server state truly has 0 tokens
      }
      testTokenType = deducted.tokenType;
      isUnlimited = deducted.tokenType === "unlimited";
      remainingState = resolveExaminerTokenState(deducted.updatedUser);
      return deducted.updatedUser;
    });

    if (!txResult.committed) {
      return NextResponse.json(
        { error: "Limit Exceeded. Zero tokens available." },
        { status: 402 },
      );
    }

    // Attach normalized optional cutoff, true token type & ownership to metadata
    const pMode =
      testMetadata.passingMode === "marks" ||
      testMetadata.passingMode === "percent"
        ? testMetadata.passingMode
        : "none";
    testMetadata.passingMode = pMode;
    testMetadata.passingValue =
      pMode === "none"
        ? null
        : Number(Number(testMetadata.passingValue).toFixed(2));
    testMetadata.tokenType = testTokenType;
    testMetadata.creatorUid = uid;
    testMetadata.isLocal = false;

    // Normalize all schedule timestamps to unambiguous UTC ISO-8601 and sync closeDate/expiryDate
    const winNorm = validateScheduleWindow({
      openDate: testMetadata.openDate || "",
      closeDate: resolveCloseDateRaw(testMetadata),
      requireFutureClose: true,
    });
    if (!winNorm.valid) {
      return NextResponse.json({ error: winNorm.error }, { status: 400 });
    }
    testMetadata.openDate = winNorm.openIso;
    testMetadata.closeDate = winNorm.closeIso;
    testMetadata.expiryDate = winNorm.closeIso;
    if (testMetadata.resultVis === "scheduled") {
      testMetadata.resultPublishTime =
        toUtcIsoTimestamp(testMetadata.resultPublishTime) || null;
    } else {
      testMetadata.resultPublishTime = null;
    }
    const normCreatedIso = toUtcIsoTimestamp(testMetadata.createdAt);
    testMetadata.createdAt = normCreatedIso || new Date().toISOString();

    // Sanitize sectionRules keys against Firebase RTDB forbidden chars (., #, $, [, ], /)
    if (
      testMetadata.sectionRules &&
      typeof testMetadata.sectionRules === "object" &&
      !Array.isArray(testMetadata.sectionRules)
    ) {
      const sanitizedRules = {};
      for (const [secKey, secVal] of Object.entries(testMetadata.sectionRules)) {
        const cleanSecKey = String(secKey || "")
          .trim()
          .replace(/[.#$[\]/]/g, "_");
        const cleanLimit = Number(secVal);
        if (cleanSecKey && Number.isFinite(cleanLimit) && cleanLimit > 0) {
          sanitizedRules[cleanSecKey] = cleanLimit;
        }
      }
      testMetadata.sectionRules = sanitizedRules;
    } else {
      testMetadata.sectionRules = {};
    }

    // Recursively strip undefined fields so Firebase RTDB update() never throws
    const stripUndefinedDeep = (val) => {
      if (val === undefined) return null;
      if (val === null || typeof val !== "object") return val;
      if (Array.isArray(val)) return val.map(stripUndefinedDeep);
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        if (v !== undefined) out[k] = stripUndefinedDeep(v);
      }
      return out;
    };

    const safeMetadata = stripUndefinedDeep(testMetadata);
    const safeQuestions = stripUndefinedDeep(testQuestions);

    // 3. ATOMIC EXAM PERSISTENCE (WITH ROLLBACK REVERSAL ON DATABASE FAILURE)
    try {
      const dbUpdates = {};
      dbUpdates[`tests_metadata/${testId}`] = safeMetadata;
      dbUpdates[`test_questions/${testId}`] = { questions: safeQuestions };
      await adminDb.ref().update(dbUpdates);
    } catch (dbErr) {
      // Rollback quota deduction if exam data write fails
      if (!isUnlimited) {
        await userRef.transaction((data) => {
          const base = data && typeof data === "object" ? data : userRecord;
          const nextPremium =
            testTokenType === "premium"
              ? Math.max(0, Number(base.premium_tokens || 0)) + 1
              : Math.max(0, Number(base.premium_tokens || 0));
          const nextFree =
            testTokenType === "free"
              ? Math.max(0, Number(base.free_tokens || 0)) + 1
              : Math.max(0, Number(base.free_tokens || 0));
          return {
            ...base,
            premium_tokens: nextPremium,
            free_tokens: nextFree,
            available_quota: nextPremium + nextFree,
          };
        });
      }
      throw dbErr;
    }

    invalidateServerExamCache("admin_");

    return NextResponse.json({
      success: true,
      tokenType: testTokenType,
      remainingTokens: remainingState.totalTokens,
      freeTokens: remainingState.freeTokens,
      premiumTokens: remainingState.premiumTokens,
      isUnlimited: remainingState.isUnlimited,
      message: "Exam Published Successfully.",
    });
  } catch (error) {
    console.error("Test Publishing Error:", error);
    return NextResponse.json({ error: "Server Error" }, { status: 500 });
  }
}
