import { NextResponse } from "next/server";
import { adminDb } from "../../../../lib/firebaseAdmin";
import { verifyCaller } from "../../../../lib/authGuard";
import {
  coalesceCachedFetch,
  getClientIp,
  hasLegacyTestsNode,
  isInvalidCodeRateLimited,
  recordInvalidCodeAttempt,
} from "../../../../lib/serverExamCache";
import {
  evaluateFreeTierCapacity,
  isUnlimitedPlanActive,
} from "../../../../lib/billingEngine";

export const dynamic = "force-dynamic";

async function resolveCreatorUnlimitedActive(creatorUid) {
  if (!creatorUid || !adminDb) return false;
  try {
    return await coalesceCachedFetch(
      `creator_plan:${creatorUid}`,
      30_000,
      async () => {
        const cSnap = await adminDb.ref(`users/${creatorUid}`).once("value");
        if (!cSnap.exists()) return false;
        return isUnlimitedPlanActive(cSnap.val() || {}).active;
      },
    );
  } catch {
    return false;
  }
}

async function checkExamFreeTierSeat({ testMeta, callerUid = "" }) {
  if (!testMeta || !adminDb) return { allowed: true };
  const isCreator =
    Boolean(callerUid) &&
    Boolean(testMeta.creatorUid) &&
    callerUid === testMeta.creatorUid;
  if (isCreator) return { allowed: true };

  const isFreeTest = !testMeta.tokenType || testMeta.tokenType === "free";
  if (!isFreeTest) return { allowed: true };

  const creatorIsUnlimited = await resolveCreatorUnlimitedActive(testMeta.creatorUid);
  if (creatorIsUnlimited) return { allowed: true };

  const [sessionsSnap, liveMetaSnap] = await Promise.all([
    adminDb
      .ref(`exam_sessions/${testMeta.id}`)
      .once("value")
      .catch(() => null),
    adminDb
      .ref(`tests_metadata/${testMeta.id}/submissionCount`)
      .once("value")
      .catch(() => null),
  ]);

  const sessionUids =
    sessionsSnap && sessionsSnap.exists()
      ? Object.keys(sessionsSnap.val() || {})
      : [];
  const submittedCount =
    liveMetaSnap && liveMetaSnap.exists()
      ? Number(liveMetaSnap.val() || 0)
      : Number(testMeta.submissionCount || 0);

  return evaluateFreeTierCapacity({
    testMeta,
    submittedCount,
    sessionUids,
    callerUid,
    creatorIsUnlimited,
    isCreator,
  });
}

function sanitizeQuestionForCandidate(q) {
  if (!q || typeof q !== "object") return q;
  const {
    correct,
    correctInt,
    explanation,
    answer,
    solution,
    ...safeQ
  } = q;
  return safeQ;
}

/**
 * Records an immutable candidate start timestamp in RTDB the first time they start an exam.
 * Prevents local clock manipulation or payload timeTaken spoofing on /api/evaluate.
 */
export async function POST(req) {
  try {
    if (!adminDb) {
      return NextResponse.json(
        { success: false, message: "Database service unavailable." },
        { status: 500 },
      );
    }
    const authResult = await verifyCaller(req);
    if (!authResult.authorized) {
      return NextResponse.json(
        { success: false, message: authResult.message },
        { status: authResult.status || 401 },
      );
    }

    const body = await req.json().catch(() => null);
    const testId = body?.testId ? String(body.testId).trim() : "";
    if (!testId || /[.#$[\]/]/.test(testId)) {
      return NextResponse.json(
        { success: false, message: "Valid testId is required." },
        { status: 400 },
      );
    }

    const testMetaSnap = await adminDb
      .ref(`tests_metadata/${testId}`)
      .once("value");
    let testMeta = testMetaSnap.exists()
      ? { id: testId, ...testMetaSnap.val() }
      : null;

    if (!testMeta && (await hasLegacyTestsNode(adminDb))) {
      const legacyDirect = await adminDb.ref(`tests/${testId}`).once("value");
      if (legacyDirect.exists()) {
        testMeta = { id: testId, ...(legacyDirect.val() || {}) };
      }
    }

    if (testMeta) {
      const seatCheck = await checkExamFreeTierSeat({
        testMeta,
        callerUid: authResult.callerUid,
      });
      if (!seatCheck.allowed) {
        return NextResponse.json(
          {
            success: false,
            code: "FREE_TIER_FULL",
            message: seatCheck.message,
          },
          { status: 403 },
        );
      }
    }

    const sessionRef = adminDb.ref(
      `exam_sessions/${testId}/${authResult.callerUid}`,
    );
    const now = Date.now();
    const { snapshot } = await sessionRef.transaction((currentData) => {
      if (currentData && currentData.startedAt) {
        return currentData; // Preserve original start timestamp immutably
      }
      return {
        uid: authResult.callerUid,
        startedAt: now,
      };
    });

    const startedAt = snapshot?.val()?.startedAt || now;
    return NextResponse.json({ success: true, startedAt, serverNow: Date.now() });
  } catch (error) {
    console.error("Exam session start error:", error);
    return NextResponse.json(
      { success: false, message: "Server Error" },
      { status: 500 },
    );
  }
}

export async function GET(req) {
  try {
    if (!adminDb) {
      return NextResponse.json(
        { success: false, message: "Database service unavailable." },
        { status: 500 },
      );
    }
    const clientIp = getClientIp(req);
    if (isInvalidCodeRateLimited(clientIp, 30)) {
      return NextResponse.json(
        {
          success: false,
          message: "Too many invalid test code attempts. Please wait a minute and retry.",
        },
        { status: 429 },
      );
    }

    const { searchParams } = new URL(req.url);
    const rawCode = searchParams.get("code");
    const code = rawCode ? String(rawCode).trim() : "";

    if (!code || code.length > 64 || /[.#$[\]/]/.test(code)) {
      return NextResponse.json(
        { success: false, message: "Test Code missing or invalid." },
        { status: 400 },
      );
    }

    const codeKey = code.toUpperCase();
    const safeTestObj = await coalesceCachedFetch(
      `fetch_code:${codeKey}`,
      15_000,
      async () => {
        let testMeta = null;
        let isLegacy = false;

        // 1. Find Metadata (NEW ARCHITECTURE)
        const metaQuery = adminDb
          .ref("tests_metadata")
          .orderByChild("code")
          .equalTo(codeKey);
        const metaSnap = await metaQuery.once("value");

        if (metaSnap.exists()) {
          const metaVal = metaSnap.val();
          const entry =
            Object.entries(metaVal).find(([, v]) => v?.code === codeKey) ||
            Object.entries(metaVal)[0];
          testMeta = {
            ...entry[1],
            id: entry[1]?.id || entry[0],
            dbKey: entry[0],
          };
        } else if (await hasLegacyTestsNode(adminDb)) {
          // 2. Fallback: Check Legacy with Case-Insensitive & Type-Safe Logic (only if tests/ is non-empty)
          let oldSnap = await adminDb
            .ref("tests")
            .orderByChild("code")
            .equalTo(code)
            .once("value");

          if (!oldSnap.exists()) {
            oldSnap = await adminDb
              .ref("tests")
              .orderByChild("code")
              .equalTo(code.toLowerCase())
              .once("value");
          }

          if (!oldSnap.exists()) {
            oldSnap = await adminDb
              .ref("tests")
              .orderByChild("id")
              .equalTo(String(code))
              .once("value");

            if (!oldSnap.exists() && !isNaN(Number(code))) {
              oldSnap = await adminDb
                .ref("tests")
                .orderByChild("id")
                .equalTo(Number(code))
                .once("value");
            }
          }

          if (oldSnap.exists()) {
            const oldData = oldSnap.val();
            if (Array.isArray(oldData)) {
              testMeta = oldData.find(
                (t) =>
                  t?.code?.toUpperCase() === codeKey ||
                  String(t?.id) === String(code),
              );
            } else {
              const entry =
                Object.entries(oldData).find(
                  ([, v]) =>
                    v?.code?.toUpperCase() === codeKey ||
                    String(v?.id) === String(code),
                ) || Object.entries(oldData)[0];
              if (entry) {
                testMeta = {
                  ...entry[1],
                  id: entry[1]?.id || entry[0],
                  dbKey: entry[0],
                };
              }
            }
            isLegacy = true;
          }
        }

        if (!testMeta) return null;

        // 3. Fetch Questions Safely & normalize RTDB sparse objects to clean Arrays
        let rawQuestions = [];
        if (!isLegacy) {
          const qSnap = await adminDb
            .ref(`test_questions/${testMeta.id}`)
            .once("value");
          rawQuestions = qSnap.exists() ? qSnap.val().questions || [] : [];
        } else {
          rawQuestions = testMeta.questions || [];
        }

        const qArray = Array.isArray(rawQuestions)
          ? rawQuestions.filter(Boolean)
          : rawQuestions && typeof rawQuestions === "object"
            ? Object.values(rawQuestions).filter(Boolean)
            : [];

        // 4. Server-Side Stripping (Defense-in-Depth: strips answer keys & solutions)
        const secureQuestions = qArray.map((q) => {
          const safeQ = sanitizeQuestionForCandidate(q);
          if (safeQ && safeQ.options && !Array.isArray(safeQ.options) && typeof safeQ.options === "object") {
            return { ...safeQ, options: Object.values(safeQ.options) };
          }
          return safeQ;
        });

        // 5. Coalesced creator unlimited plan lookup (expiry-aware, prevents 10K+ client reads)
        const creatorIsUnlimited = await resolveCreatorUnlimitedActive(
          testMeta.creatorUid,
        );

        const safeObj = {
          ...testMeta,
          questions: secureQuestions,
          creatorIsUnlimited,
        };
        delete safeObj.submissions;
        return safeObj;
      },
    );

    if (!safeTestObj) {
      recordInvalidCodeAttempt(clientIp);
      return NextResponse.json(
        { success: false, message: "Invalid Test Code." },
        { status: 404 },
      );
    }

    // Real-time 10-student free-tier gate evaluated OUTSIDE 15s paper cache
    let optionalCallerUid = "";
    if (req.headers.get("authorization")?.startsWith("Bearer ")) {
      const optAuth = await verifyCaller(req).catch(() => null);
      if (optAuth?.authorized && optAuth.callerUid) {
        optionalCallerUid = optAuth.callerUid;
      }
    }
    const entrySeatCheck = await checkExamFreeTierSeat({
      testMeta: safeTestObj,
      callerUid: optionalCallerUid,
    });
    if (!entrySeatCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          code: "FREE_TIER_FULL",
          message: entrySeatCheck.message,
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      { success: true, testObj: safeTestObj },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Secure Exam Fetch Error:", error);
    return NextResponse.json(
      { success: false, message: "Server Error" },
      { status: 500 },
    );
  }
}
