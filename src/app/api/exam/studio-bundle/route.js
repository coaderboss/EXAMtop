// src/app/api/exam/studio-bundle/route.js
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  verifyTestOwnerOrAdmin,
  isValidFirebaseKey,
  extractClientIp,
} from "@/lib/authGuard";
import { SlidingWindowRateLimiter } from "@/lib/authBootstrapEngine";
import { hasLegacyTestsNode } from "@/lib/serverExamCache";
import {
  normalizeQuestionsList,
  normalizeSubmissionsList,
} from "@/lib/studioBundleEngine";

export const dynamic = "force-dynamic";

const studioBundleRateLimiter = new SlidingWindowRateLimiter({
  maxKeys: 2048,
  maxRequests: 90,
  windowMs: 60_000,
});

async function resolveLegacyTestNode(cleanTestId, cleanLegacyKey) {
  const legacyNodePresent = await hasLegacyTestsNode(adminDb);
  if (!legacyNodePresent) return null;

  const directKeys = [];
  if (cleanLegacyKey) directKeys.push(cleanLegacyKey);
  if (cleanTestId && cleanTestId !== cleanLegacyKey) {
    directKeys.push(cleanTestId);
  }

  for (const key of directKeys) {
    const snap = await adminDb.ref(`tests/${key}`).once("value");
    if (snap.exists()) {
      return snap.val();
    }
  }

  if (cleanTestId) {
    let byIdSnap = await adminDb
      .ref("tests")
      .orderByChild("id")
      .equalTo(String(cleanTestId))
      .once("value");

    if (!byIdSnap.exists() && !Number.isNaN(Number(cleanTestId))) {
      byIdSnap = await adminDb
        .ref("tests")
        .orderByChild("id")
        .equalTo(Number(cleanTestId))
        .once("value");
    }

    if (byIdSnap.exists()) {
      const val = byIdSnap.val();
      const firstEntry = val && typeof val === "object" ? Object.values(val)[0] : null;
      if (firstEntry) return firstEntry;
    }
  }

  return null;
}

export async function POST(req) {
  try {
    if (!adminDb) {
      return NextResponse.json(
        { success: false, message: "Database service unavailable." },
        { status: 500 },
      );
    }

    const body = await req.json().catch(() => null);
    const {
      testId,
      legacyKey,
      includeQuestions = true,
      includeSubmissions = true,
    } = body || {};

    const cleanTestId = testId ? String(testId).trim() : "";
    const cleanLegacyKey = legacyKey ? String(legacyKey).trim() : "";

    if (!cleanTestId && !cleanLegacyKey) {
      return NextResponse.json(
        { success: false, message: "Missing testId." },
        { status: 400 },
      );
    }

    if (
      (cleanTestId && !isValidFirebaseKey(cleanTestId)) ||
      (cleanLegacyKey && !isValidFirebaseKey(cleanLegacyKey))
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid test identifier format." },
        { status: 400 },
      );
    }

    const authResult = await verifyTestOwnerOrAdmin(
      req,
      cleanTestId || cleanLegacyKey,
      cleanLegacyKey || cleanTestId,
    );
    if (!authResult.authorized) {
      return NextResponse.json(
        { success: false, message: authResult.message },
        { status: authResult.status },
      );
    }

    const clientIp = extractClientIp(req);
    const rateKey = `${authResult.callerUid || "anon"}:${clientIp}`;
    const rate = studioBundleRateLimiter.consume(rateKey);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: `Too many studio refresh requests. Retry in ${rate.retryAfterSec}s.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSec) },
        },
      );
    }

    const targetId = cleanTestId || cleanLegacyKey;
    const needQuestions = includeQuestions !== false;
    const needSubmissions = includeSubmissions !== false;

    const [metaSnap, questionsSnap, submissionsSnap] = await Promise.all([
      adminDb.ref(`tests_metadata/${targetId}`).once("value"),
      needQuestions
        ? adminDb.ref(`test_questions/${targetId}`).once("value")
        : Promise.resolve(null),
      needSubmissions
        ? adminDb.ref(`test_submissions/${targetId}/submissions`).once("value")
        : Promise.resolve(null),
    ]);

    const isSplitArch = Boolean(metaSnap?.exists());
    let questions = [];
    if (needQuestions && questionsSnap?.exists()) {
      const qVal = questionsSnap.val();
      questions = normalizeQuestionsList(qVal?.questions ?? qVal);
    }

    let submissions = [];
    if (needSubmissions && submissionsSnap?.exists()) {
      submissions = normalizeSubmissionsList(submissionsSnap.val());
    }

    const needsLegacyFallback =
      !isSplitArch ||
      (needQuestions && questions.length === 0) ||
      (needSubmissions && submissions.length === 0);

    if (needsLegacyFallback) {
      const legacyTest = await resolveLegacyTestNode(cleanTestId, cleanLegacyKey);
      if (legacyTest && typeof legacyTest === "object") {
        if (needQuestions && questions.length === 0 && legacyTest.questions) {
          questions = normalizeQuestionsList(legacyTest.questions);
        }
        if (needSubmissions && submissions.length === 0 && legacyTest.submissions) {
          submissions = normalizeSubmissionsList(legacyTest.submissions);
        }
      }
    }

    return NextResponse.json(
      {
        success: true,
        isSplitArch,
        questions: needQuestions ? questions : undefined,
        submissions: needSubmissions ? submissions : undefined,
        submissionCount: needSubmissions ? submissions.length : undefined,
        serverTime: Date.now(),
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    console.error("Studio bundle API error:", error);
    return NextResponse.json(
      { success: false, message: "Internal Server Error loading studio bundle." },
      { status: 500 },
    );
  }
}
