// src/app/api/tests/create/route.js
import { NextResponse } from "next/server";
import { adminDb, adminAuth } from "../../../../lib/firebaseAdmin"; // Ensure correct path
import {
  MAX_QUESTIONS_PER_TEST,
  isValidTestId,
  validatePublishMetadata,
  validateQuestionItem,
} from "../../../../lib/securityValidators";

export const dynamic = "force-dynamic";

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

    // 2. ATOMIC QUOTA TRANSACTION (PREVENTS TOCTOU RACE CONDITIONS)
    const userRef = adminDb.ref(`users/${uid}`);
    let testTokenType = "free";

    const txResult = await userRef.transaction((userData) => {
      if (!userData) {
        userData = { free_tokens: 3, available_quota: 3, premium_tokens: 0 };
      }

      if (userData.is_unlimited || userData.plan === "unlimited") {
        return userData;
      }

      const hasNewBuckets = userData.free_tokens !== undefined;
      const legacyQuota =
        userData.available_quota !== undefined ? userData.available_quota : 3;
      const premiumTokens = hasNewBuckets
        ? userData.premium_tokens || 0
        : Math.max(0, legacyQuota - 3);
      const freeTokens = hasNewBuckets
        ? userData.free_tokens || 0
        : Math.min(3, legacyQuota);

      if (premiumTokens > 0) {
        userData.premium_tokens = premiumTokens - 1;
        userData.available_quota = Math.max(0, legacyQuota - 1);
        userData.last_deducted_type = "premium";
        return userData;
      } else if (freeTokens > 0) {
        userData.free_tokens = freeTokens - 1;
        userData.available_quota = Math.max(0, legacyQuota - 1);
        userData.last_deducted_type = "free";
        return userData;
      } else {
        return; // Abort transaction (Zero tokens available)
      }
    });

    if (!txResult.committed) {
      return NextResponse.json(
        { error: "Limit Exceeded. Zero tokens available." },
        { status: 402 },
      );
    }

    const finalUser = txResult.snapshot.val() || {};
    const isUnlimited =
      finalUser.is_unlimited || finalUser.plan === "unlimited";
    if (isUnlimited) {
      testTokenType = "unlimited";
    } else {
      testTokenType = finalUser.last_deducted_type || "free";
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
          if (!data) return data;
          data.available_quota = (data.available_quota || 0) + 1;
          if (testTokenType === "premium") {
            data.premium_tokens = (data.premium_tokens || 0) + 1;
          } else {
            data.free_tokens = (data.free_tokens || 0) + 1;
          }
          return data;
        });
      }
      throw dbErr;
    }

    return NextResponse.json({
      success: true,
      message: "Exam Published Successfully.",
    });
  } catch (error) {
    console.error("Test Publishing Error:", error);
    return NextResponse.json({ error: "Server Error" }, { status: 500 });
  }
}
