// src/app/api/evaluate/route.js
import { NextResponse } from "next/server";
import { ServerValue } from "firebase-admin/database";
import { adminDb } from "../../../lib/firebaseAdmin";
import { verifyCaller } from "../../../lib/authGuard";
import { gradeTestSubmission } from "../../../lib/examEngine";
import {
  coalesceCachedFetch,
  invalidateServerExamCache,
} from "../../../lib/serverExamCache";
export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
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

    const body = await req.json();
    const {
      testId,
      student,
      answers,
      timeTaken,
      timeSpentPerQuestion,
      cheatLogs,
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
    let isTimeExceeded = false;
    let serverElapsedSeconds = null;
    try {
      const sessSnap = await adminDb
        .ref(`exam_sessions/${testId}/${callerUid}`)
        .once("value");
      if (sessSnap.exists() && Number.isFinite(Number(sessSnap.val()?.startedAt))) {
        serverElapsedSeconds = Math.max(
          0,
          Math.floor((Date.now() - Number(sessSnap.val().startedAt)) / 1000),
        );
      }
    } catch (sessErr) {
      console.warn("Session timestamp lookup warning:", sessErr);
    }

    if (activeTestMeta?.duration) {
      const allowedSecs = Number(activeTestMeta.duration) * 60 + 180; // 3 min grace for submit latency
      let reportedSecs = 0;
      if (typeof timeTaken === "string" && timeTaken.includes(":")) {
        const parts = timeTaken.split(":").map(Number);
        if (parts.length === 2) {
          reportedSecs = (parts[0] || 0) * 60 + (parts[1] || 0);
        } else if (parts.length === 3) {
          reportedSecs =
            (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
        }
      }
      if (
        reportedSecs > allowedSecs ||
        (serverElapsedSeconds !== null && serverElapsedSeconds > allowedSecs)
      ) {
        isTimeExceeded = true;
      }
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
        return NextResponse.json(
          {
            success: false,
            message:
              "Duplicate Submission Blocked: You have already submitted.",
          },
          { status: 403 },
        );
      }

      // 🚀 10K+ ATOMIC MULTI-PATH COMMIT (1 RTDB Round-Trip: Receipt + Roll Index + Lock-Free Increment + Session Cleanup)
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

      if (rollKey && rollKey !== "noroll") {
        atomicUpdates[`test_submissions/${testId}/roll_index/${rollKey}`] =
          safeUserKey;
      }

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
