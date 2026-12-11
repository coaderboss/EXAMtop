// src/app/api/evaluate/route.js
import { NextResponse } from "next/server";
import { ServerValue } from "firebase-admin/database";
import { adminDb } from "../../../lib/firebaseAdmin";
import { verifyCaller, extractClientIp } from "../../../lib/authGuard";
import { SlidingWindowRateLimiter } from "../../../lib/authBootstrapEngine";
import {
  gradeTestSubmission,
  evaluateExamAccessWindow,
  evaluateSubmissionDeadline,
} from "../../../lib/examEngine";
import {
  coalesceCachedFetch,
  invalidateServerExamCache,
} from "../../../lib/serverExamCache";
import {
  evaluateFreeTierCapacity,
  isUnlimitedPlanActive,
} from "../../../lib/billingEngine";
export const dynamic = "force-dynamic";

const evalRateLimiter = new SlidingWindowRateLimiter({ maxKeys: 4096 });

export async function POST(req) {
  try {
    if (!adminDb) {
      return NextResponse.json(
        { success: false, message: "Database service unavailable." },
        { status: 500 },
      );
    }

    // 🛡️ SEC-01 FIX: Unconditional caller authentication (supports Google, Email & Anonymous guest JWTs)
    const authResult = await verifyCaller(req);
    if (!authResult.authorized) {
      return NextResponse.json(
        {
          success: false,
          message:
            authResult.message ||
            "Forbidden: Invalid or expired authorization token.",
        },
        { status: authResult.status || 401 },
      );
    }
    const callerUid = authResult.callerUid;
    const rateCheck = evalRateLimiter.consume(
      `eval:${callerUid}:${extractClientIp(req)}`,
      { maxRequests: 45, windowMs: 60_000 },
    );
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: `Too many submission attempts. Retry in ${rateCheck.retryAfterSec}s.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateCheck.retryAfterSec) },
        },
      );
    }

    let body;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "Bad Request: Malformed submission JSON." },
        { status: 400 },
      );
    }
    const {
      testId,
      student,
      answers,
      timeTaken,
      timeSpentPerQuestion,
      cheatLogs,
      isOfflineSync,
    } = body || {};

    if (!testId || typeof testId !== "string" || /[.#$[\]/]/.test(testId)) {
      return NextResponse.json(
        {
          success: false,
          message: "Bad Request: Valid testId is required.",
        },
        { status: 400 },
      );
    }

    if (!student || (!student.name && !student.roll)) {
      return NextResponse.json(
        {
          success: false,
          message: "Bad Request: Student identity details missing.",
        },
        { status: 400 },
      );
    }

    if (!Array.isArray(answers) || answers.length > 500) {
      return NextResponse.json(
        {
          success: false,
          message: "Bad Request: Answers must be a valid bounded array.",
        },
        { status: 400 },
      );
    }

    const boundedQTime = {};
    if (
      timeSpentPerQuestion &&
      typeof timeSpentPerQuestion === "object" &&
      !Array.isArray(timeSpentPerQuestion)
    ) {
      const keys = Object.keys(timeSpentPerQuestion).slice(0, 500);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (!/[.#$[\]/]/.test(k)) {
          const secs = Number(timeSpentPerQuestion[k]);
          if (Number.isFinite(secs) && secs >= 0 && secs <= 86400) {
            boundedQTime[k] = Math.floor(secs);
          }
        }
      }
    }

    // Enforce that callerUid matches student.uid if supplied
    if (
      student.uid &&
      student.uid !== "anonymous" &&
      student.uid !== callerUid
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Forbidden: Identity spoofing detected. Caller UID does not match student UID.",
        },
        { status: 403 },
      );
    }

    // 🚀 10K+ SCALABILITY: Coalesced TTL Paper & Questions Loader (98%+ RTDB read reduction during burst)
    const paperBundle = await coalesceCachedFetch(
      `eval_paper:${testId}`,
      20_000,
      async () => {
        const metaSnap = await adminDb
          .ref(`tests_metadata/${testId}`)
          .once("value");
        if (metaSnap.exists()) {
          const qSnap = await adminDb
            .ref(`test_questions/${testId}`)
            .once("value");
          return {
            activeTestMeta: metaSnap.val(),
            testQuestions: qSnap.exists() ? qSnap.val().questions || [] : [],
            isLegacy: false,
            legacyTestKey: null,
          };
        }

        // Legacy fallback lookup
        let legacyKey = null;
        let legacyVal = null;
        const oldDirectSnap = await adminDb.ref(`tests/${testId}`).once("value");
        if (oldDirectSnap.exists()) {
          legacyKey = testId;
          legacyVal = oldDirectSnap.val();
        } else {
          let oldSnapById = await adminDb
            .ref("tests")
            .orderByChild("id")
            .equalTo(String(testId))
            .once("value");

          if (!oldSnapById.exists() && !isNaN(Number(testId))) {
            oldSnapById = await adminDb
              .ref("tests")
              .orderByChild("id")
              .equalTo(Number(testId))
              .once("value");
          }

          if (oldSnapById.exists()) {
            const oldData = oldSnapById.val();
            legacyKey = Object.keys(oldData)[0];
            legacyVal = oldData[legacyKey];
          } else {
            const oldSnapByCode = await adminDb
              .ref("tests")
              .orderByChild("code")
              .equalTo(testId)
              .once("value");
            if (oldSnapByCode.exists()) {
              const oldData = oldSnapByCode.val();
              legacyKey = Object.keys(oldData)[0];
              legacyVal = oldData[legacyKey];
            }
          }
        }

        if (!legacyVal) return null;
        const { submissions: _ignoredSubs, ...metaWithoutSubs } = legacyVal;
        return {
          activeTestMeta: metaWithoutSubs,
          testQuestions: legacyVal.questions || [],
          isLegacy: true,
          legacyTestKey: legacyKey,
        };
      },
    );

    if (!paperBundle) {
      return NextResponse.json(
        { success: false, message: "Test not found in Cloud Database." },
        { status: 404 },
      );
    }

    const { activeTestMeta, testQuestions, isLegacy, legacyTestKey } =
      paperBundle;

    // 1.2 Server-Authoritative Exam Access Window (Blocks Paused/Deleted/Unscheduled submissions)
    let accessCheck = evaluateExamAccessWindow(activeTestMeta, {
      callerUid,
      allowExpiredDraft: Boolean(isOfflineSync),
    });
    if (!accessCheck.allowed) {
      const roleSnap = await adminDb
        .ref(`users/${callerUid}/role`)
        .once("value")
        .catch(() => null);
      if (roleSnap?.exists() && roleSnap.val() === "admin") {
        accessCheck = evaluateExamAccessWindow(activeTestMeta, {
          callerUid,
          isAdmin: true,
          allowExpiredDraft: Boolean(isOfflineSync),
        });
      }
    }
    if (!accessCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          code: accessCheck.code || "EXAM_UNAVAILABLE",
          message: accessCheck.message,
        },
        { status: accessCheck.status || 403 },
      );
    }

    // 1.5. SECURITY BLOCK: Scalable O(1) Parallel Duplicate Check (UID + Secondary Roll Index)
    let alreadySubmitted = false;

    const safeUserKey = callerUid;
    const rollKey = student.roll
      ? encodeURIComponent(String(student.roll).trim().toLowerCase()).replace(
          /\./g,
          "_",
        )
      : null;

    if (isLegacy) {
      const legacySubsSnap = await adminDb
        .ref(`tests/${legacyTestKey}/submissions`)
        .once("value");
      const rawLegacySubs = legacySubsSnap.exists() ? legacySubsSnap.val() : null;
      const legacySubs = rawLegacySubs
        ? Array.isArray(rawLegacySubs)
          ? rawLegacySubs
          : Object.values(rawLegacySubs)
        : [];

      // Strict UID, Email & Roll Check for Legacy Tests
      alreadySubmitted = legacySubs.some((s) => {
        if (!s) return false;
        if (s.uid && s.uid === callerUid) return true;
        if (
          s.email &&
          student.email &&
          s.email.toLowerCase() === student.email.toLowerCase()
        )
          return true;
        if (
          s.roll &&
          student.roll &&
          s.roll.toLowerCase() === student.roll.toLowerCase()
        )
          return true;
        return false;
      });
    } else {
      // Targeted single-node parallel reads (UID + Roll Index + Legacy Roll Key)
      const [primarySnap, rollIdxSnap, legacyRollSnap] = await Promise.all([
        adminDb
          .ref(`test_submissions/${testId}/submissions/${safeUserKey}`)
          .once("value"),
        rollKey && rollKey !== "noroll"
          ? adminDb
              .ref(`test_submissions/${testId}/roll_index/${rollKey}`)
              .once("value")
          : Promise.resolve(null),
        rollKey && rollKey !== "noroll"
          ? adminDb
              .ref(`test_submissions/${testId}/submissions/${rollKey}`)
              .once("value")
          : Promise.resolve(null),
      ]);

      if (
        primarySnap?.exists() ||
        rollIdxSnap?.exists() ||
        legacyRollSnap?.exists()
      ) {
        alreadySubmitted = true;
      }
    }

    if (alreadySubmitted) {
      console.warn(`Duplicate submission blocked for ${safeUserKey}`);
      return NextResponse.json(
        {
          success: false,
          message: "Duplicate Submission Blocked: You have already submitted.",
        },
        { status: 403 },
      );
    }

    // 1.6. Server-side Free-Tier Capacity Guard (Enforced on BOTH split & legacy exams)
    const isCreator = Boolean(activeTestMeta?.creatorUid && activeTestMeta.creatorUid === callerUid);
    if (activeTestMeta?.creatorUid && !isCreator) {
      const isFreeTokenTest =
        activeTestMeta.tokenType === "free" || !activeTestMeta.tokenType;
      if (isFreeTokenTest) {
        let creatorUnlimited = false;
        try {
          creatorUnlimited = await coalesceCachedFetch(
            `creator_plan:${activeTestMeta.creatorUid}`,
            30_000,
            async () => {
              const cSnap = await adminDb
                .ref(`users/${activeTestMeta.creatorUid}`)
                .once("value");
              if (!cSnap.exists()) return false;
              return isUnlimitedPlanActive(cSnap.val() || {}).active;
            },
          );
        } catch {
          creatorUnlimited = false;
        }

        if (!creatorUnlimited) {
          const [sessionsSnap, liveSubCountSnap] = await Promise.all([
            adminDb
              .ref(`exam_sessions/${testId}`)
              .once("value")
              .catch(() => null),
            !isLegacy
              ? adminDb
                  .ref(`tests_metadata/${testId}/submissionCount`)
                  .once("value")
                  .catch(() => null)
              : adminDb
                  .ref(`tests/${legacyTestKey}/submissions`)
                  .once("value")
                  .catch(() => null),
          ]);

          const sessionUids =
            sessionsSnap && sessionsSnap.exists()
              ? Object.keys(sessionsSnap.val() || {})
              : [];

          let currentSubmittedCount = Number(activeTestMeta.submissionCount || 0);
          if (liveSubCountSnap && liveSubCountSnap.exists()) {
            const val = liveSubCountSnap.val();
            currentSubmittedCount = !isLegacy
              ? Number(val || 0)
              : Array.isArray(val)
                ? val.filter(Boolean).length
                : Object.keys(val || {}).length;
          }

          const capCheck = evaluateFreeTierCapacity({
            testMeta: activeTestMeta,
            submittedCount: currentSubmittedCount,
            sessionUids,
            callerUid,
            creatorIsUnlimited: false,
            isCreator: false,
          });

          if (!capCheck.allowed) {
            return NextResponse.json(
              {
                success: false,
                code: "FREE_TIER_FULL",
                message: capCheck.message,
              },
              { status: 403 },
            );
          }
        }
      }
    }

    // 2. THE MASTER EVALUATION ENGINE (Hardened O(Q) via examEngine.js)
    const { score, correct, wrong, skipped, details } = gradeTestSubmission({
      questions: testQuestions,
      configuredSections: activeTestMeta.sections,
      sectionRules: activeTestMeta.sectionRules,
      negMarking: activeTestMeta.negMarking,
      answers,
    });

    // 🛡️ SANITIZER ENGINE: Strips all undefined properties so Firebase Admin never crashes
    const sanitizePayload = (obj) =>
      JSON.parse(JSON.stringify(obj, (k, v) => (v === undefined ? null : v)));

    // 🛡️ SEC-08 FIX: Dual Client + Authoritative Server-Side Exam Duration Enforcement
    let startedAtMs = null;
    try {
      const sessSnap = await adminDb
        .ref(`exam_sessions/${testId}/${callerUid}`)
        .once("value");
      if (sessSnap.exists() && Number.isFinite(Number(sessSnap.val()?.startedAt))) {
        startedAtMs = Number(sessSnap.val().startedAt);
      }
    } catch (sessErr) {
      console.warn("Session timestamp lookup warning:", sessErr);
    }

    const { serverElapsedSeconds, isTimeExceeded, hardExpired } =
      evaluateSubmissionDeadline({
        durationMinutes: activeTestMeta?.duration,
        startedAtMs,
        reportedTimeTaken: timeTaken,
        isOfflineSync: Boolean(isOfflineSync),
      });

    if (!accessCheck.isPrivileged && hardExpired) {
      return NextResponse.json(
        {
          success: false,
          code: "DEADLINE_EXCEEDED",
          message:
            "Submission Rejected: The server-verified examination time limit has expired.",
        },
        { status: 403 },
      );
    }

    const boundedCheatLogs = Array.isArray(cheatLogs)
      ? cheatLogs.slice(0, 50)
      : [];

    // 3. SECURE PAYLOAD PUSH (Atomic Transaction to prevent Race Conditions)
    const finalSub = {
      uid: callerUid,
      name: String(student.name || "Student").slice(0, 120),
      roll: String(student.roll || "").slice(0, 64),
      score: Number(score.toFixed(2)),
      correct,
      wrong,
      skipped,
      details,
      time: new Date().toLocaleString("en-IN"),
      timestamp: Date.now(),
      totalMarks: Number(activeTestMeta.totalMarks || 0),
      cheatLogs: boundedCheatLogs,
      timeTaken: typeof timeTaken === "string" ? timeTaken.slice(0, 20) : "00:00",
      serverElapsedSeconds,
      timeSpentPerQuestion: boundedQTime,
      isTimeExceeded: isTimeExceeded,
      isOfflineSync: Boolean(isOfflineSync),
      isPublished: false,
    };

    const cleanFinalSub = sanitizePayload(finalSub);

    if (isLegacy) {
      await adminDb
        .ref(`tests/${legacyTestKey}/submissions`)
        .push(cleanFinalSub);

      const dashboardRef = adminDb.ref(
        `user_submissions/${safeUserKey}/${testId || legacyTestKey}`,
      );
      await dashboardRef.set(
        sanitizePayload({
          testId: testId || legacyTestKey,
          legacyTestKey: legacyTestKey,
          testTitle: activeTestMeta.title || "Untitled Assessment",
          testCode: activeTestMeta.code || "N/A",
          subject: activeTestMeta.subject || "General",
          score: Number(score.toFixed(2)),
          totalMarks: Number(activeTestMeta.totalMarks || 0),
          correct: correct,
          wrong: wrong,
          skipped: skipped,
          time: new Date().toLocaleString("en-IN"),
          timestamp: Date.now(),
          studentRoll: student.roll || "",
          studentName: student.name || "",
          studentKey: safeUserKey,
          isPublished: false,
          resultVis: activeTestMeta.resultVis || "instant",
          scoreVis: activeTestMeta.scoreVis || "show",
          passingMode: activeTestMeta.passingMode || "none",
          passingValue: activeTestMeta.passingValue ?? null,
          resultPublishTime:
            activeTestMeta.resultVis === "scheduled"
              ? activeTestMeta.resultPublishTime || null
              : null,
          details: cleanFinalSub.details || [],
        }),
      );
    } else {
      const useRollLock = Boolean(rollKey && rollKey !== "noroll");
      const rollLockRef = useRollLock
        ? adminDb.ref(`test_submissions/${testId}/roll_index/${rollKey}`)
        : null;
      let rollClaimedHere = false;

      if (rollLockRef) {
        const rollTx = await rollLockRef.transaction((currentOwner) => {
          if (currentOwner === null || currentOwner === safeUserKey) {
            return safeUserKey;
          }
          return; // Abort: another UID already submitted this roll number
        });
        if (!rollTx.committed) {
          return NextResponse.json(
            {
              success: false,
              message:
                "Duplicate Submission Blocked: This Roll Number has already submitted.",
            },
            { status: 403 },
          );
        }
        rollClaimedHere = true;
      }

      const lockRef = adminDb.ref(
        `test_submissions/${testId}/submissions/${safeUserKey}`,
      );

      const { committed } = await lockRef.transaction((currentData) => {
        if (currentData === null) {
          return cleanFinalSub; // Only write if it does not exist
        } else {
          return; // Abort transaction, duplicate detected at database level
        }
      });

      if (!committed) {
        if (rollClaimedHere && rollLockRef) {
          await rollLockRef
            .transaction((cur) => (cur === safeUserKey ? null : cur))
            .catch(() => {});
        }
        return NextResponse.json(
          {
            success: false,
            message:
              "Duplicate Submission Blocked: You have already submitted.",
          },
          { status: 403 },
        );
      }

      // 🚀 10K+ ATOMIC MULTI-PATH COMMIT (1 RTDB Round-Trip: Receipt + Score Index + Increment + Session Cleanup)
      const atomicUpdates = {
        [`user_submissions/${safeUserKey}/${testId}`]: sanitizePayload({
          testId: testId,
          testTitle: activeTestMeta.title || "Untitled Assessment",
          testCode: activeTestMeta.code || "N/A",
          subject: activeTestMeta.subject || "General",
          score: Number(score.toFixed(2)),
          totalMarks: Number(activeTestMeta.totalMarks || 0),
          correct: correct,
          wrong: wrong,
          skipped: skipped,
          time: new Date().toLocaleString("en-IN"),
          timestamp: Date.now(),
          studentRoll: student.roll || "",
          studentName: student.name || "",
          studentKey: safeUserKey,
          isPublished: false,
          resultVis: activeTestMeta.resultVis || "instant",
          scoreVis: activeTestMeta.scoreVis || "show",
          passingMode: activeTestMeta.passingMode || "none",
          passingValue: activeTestMeta.passingValue ?? null,
          resultPublishTime:
            activeTestMeta.resultVis === "scheduled"
              ? activeTestMeta.resultPublishTime || null
              : null,
          details: cleanFinalSub.details || [],
        }),
        [`test_submissions/${testId}/score_index/${safeUserKey}`]: Number(
          score.toFixed(2),
        ),
        [`tests_metadata/${testId}/submissionCount`]: ServerValue.increment(1),
        [`exam_sessions/${testId}/${callerUid}`]: null,
      };

      await adminDb.ref().update(atomicUpdates);
      invalidateServerExamCache(`leaderboard_bundle:${testId}`);
    }

    return NextResponse.json({
      success: true,
      message: "Securely evaluated and saved!",
    });
  } catch (error) {
    console.error("Evaluation API Error:", error);
    return NextResponse.json(
      { success: false, message: "Server Error" },
      { status: 500 },
    );
  }
}
