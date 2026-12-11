// src/app/api/admin/tests/manage/route.js
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  verifyAdminCaller,
  writeAdminAuditLog,
  isValidFirebaseKey,
} from "@/lib/authGuard";
import { isValidTestId } from "@/lib/securityValidators";
import { invalidateServerExamCache } from "@/lib/serverExamCache";
import { parseTimestampSafe } from "@/lib/adminEngine";

export async function POST(req) {
  try {
    const authCheck = await verifyAdminCaller(req);
    if (!authCheck.authorized) {
      return NextResponse.json(
        { error: authCheck.message },
        { status: authCheck.status || 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { action } = body || {};
    const testId = String(body.testId || "").trim();
    const dbKey = String(body.dbKey || testId).trim();

    if (!isValidTestId(testId) || !isValidFirebaseKey(dbKey)) {
      return NextResponse.json({ error: "Invalid test ID." }, { status: 400 });
    }

    if (action === "toggle_radar") {
      const metaRef = adminDb.ref(`tests_metadata/${testId}`);
      const legacyRef = adminDb.ref(`tests/${dbKey}`);
      const [metaSnap, legacySnap] = await Promise.all([
        metaRef.once("value"),
        legacyRef.once("value"),
      ]);
      const currentRadar =
        metaSnap.val()?.radarVisible === true ||
        legacySnap.val()?.radarVisible === true ||
        metaSnap.val()?.radarActive === true ||
        legacySnap.val()?.radarActive === true;
      const nextRadar =
        typeof body.radarVisible === "boolean"
          ? body.radarVisible
          : typeof body.radarActive === "boolean"
          ? body.radarActive
          : !currentRadar;

      const tasks = [];
      if (metaSnap.exists()) {
        tasks.push(metaRef.update({ radarVisible: nextRadar }));
      }
      if (legacySnap.exists()) {
        tasks.push(legacyRef.update({ radarVisible: nextRadar }));
      }
      await Promise.all(tasks);
      invalidateServerExamCache(`eval_paper:${testId}`);
      invalidateServerExamCache("admin_");

      await writeAdminAuditLog({
        adminUid: authCheck.callerUid,
        adminEmail: authCheck.email,
        action: "TOGGLE_EXAM_RADAR",
        targetId: testId,
        summary: `${nextRadar ? "Visible on Radar" : "Hidden from Radar"} on test ${testId}`,
      });

      return NextResponse.json({
        success: true,
        radarVisible: nextRadar,
        radarActive: nextRadar,
      });
    }

    if (action === "archive" || action === "restore") {
      const metaRef = adminDb.ref(`tests_metadata/${testId}`);
      const legacyRef = adminDb.ref(`tests/${dbKey}`);
      const [metaSnap, legacySnap] = await Promise.all([
        metaRef.once("value"),
        legacyRef.once("value"),
      ]);
      const metaVal = metaSnap.val() || {};
      const legVal = legacySnap.val() || {};
      const currentArchivedOrDeleted =
        metaVal.isArchived === true ||
        metaVal.isArchivedForStudents === true ||
        metaVal.isDeletedByExaminer === true ||
        legVal.isArchived === true ||
        legVal.isArchivedForStudents === true ||
        legVal.isDeletedByExaminer === true;

      const nextArchived =
        action === "restore"
          ? false
          : typeof body.isArchived === "boolean"
          ? body.isArchived
          : !currentArchivedOrDeleted;

      const patch = nextArchived
        ? {
            isArchived: true,
            isArchivedForStudents: true,
            isLive: false,
            isActive: false,
            status: "archived",
          }
        : {
            isArchived: false,
            isArchivedForStudents: false,
            isDeletedByExaminer: false,
            deletedByExaminerAt: null,
            isLive: true,
            isActive: true,
            status: "active",
          };
      const tasks = [];
      if (metaSnap.exists()) tasks.push(metaRef.update(patch));
      if (legacySnap.exists()) tasks.push(legacyRef.update(patch));
      await Promise.all(tasks);
      invalidateServerExamCache(`eval_paper:${testId}`);
      invalidateServerExamCache(`leaderboard_bundle:${testId}`);
      invalidateServerExamCache("admin_");

      await writeAdminAuditLog({
        adminUid: authCheck.callerUid,
        adminEmail: authCheck.email,
        action: nextArchived ? "ARCHIVE_TEST" : "RESTORE_TEST",
        targetId: testId,
        summary: `${nextArchived ? "Archived" : "Restored to Examiner"} test ${testId}`,
      });

      return NextResponse.json({
        success: true,
        isArchived: nextArchived,
        isDeletedByExaminer: false,
      });
    }

    if (action === "wipe") {
      const updates = {
        [`tests_metadata/${testId}`]: null,
        [`test_questions/${testId}`]: null,
        [`test_submissions/${testId}`]: null,
        [`exam_sessions/${testId}`]: null,
        [`live_sessions/${testId}`]: null,
        [`free_tier_seats/${testId}`]: null,
      };
      if (dbKey) {
        updates[`tests/${dbKey}`] = null;
      }
      if (testId !== dbKey) {
        updates[`tests/${testId}`] = null;
      }

      await adminDb.ref().update(updates);
      invalidateServerExamCache(`eval_paper:${testId}`);
      invalidateServerExamCache(`leaderboard_bundle:${testId}`);
      invalidateServerExamCache(`free_door_closed:${testId}`);
      invalidateServerExamCache("admin_");

      await writeAdminAuditLog({
        adminUid: authCheck.callerUid,
        adminEmail: authCheck.email,
        action: "WIPE_TEST_VAULT",
        targetId: testId,
        summary: `Permanently wiped test ${testId} (metadata, questions, submissions, sessions)`,
      });

      return NextResponse.json({ success: true });
    }

    if (action === "fetch_submissions") {
      const [p3Snap, legacySnap] = await Promise.all([
        adminDb.ref(`test_submissions/${testId}/submissions`).once("value"),
        adminDb.ref(`tests/${dbKey}/submissions`).once("value"),
      ]);

      const merged = new Map();
      if (legacySnap.exists()) {
        for (const [k, v] of Object.entries(legacySnap.val() || {})) {
          if (v && typeof v === "object") {
            merged.set(k, { subKey: k, isLegacy: true, ...v });
          }
        }
      }
      if (p3Snap.exists()) {
        for (const [k, v] of Object.entries(p3Snap.val() || {})) {
          if (v && typeof v === "object") {
            merged.set(k, { subKey: k, isLegacy: false, ...v });
          }
        }
      }

      const list = Array.from(merged.values()).sort(
        (a, b) =>
          parseTimestampSafe(b.submittedAt || b.timestamp) -
          parseTimestampSafe(a.submittedAt || a.timestamp)
      );

      return NextResponse.json({ success: true, submissions: list });
    }

    if (action === "purge_submission") {
      const subKey = String(body.subKey || "").trim();
      const studentUid = body.studentUid ? String(body.studentUid).trim() : null;
      if (!isValidFirebaseKey(subKey)) {
        return NextResponse.json(
          { error: "Invalid submission key." },
          { status: 400 }
        );
      }

      const p3Ref = adminDb.ref(`test_submissions/${testId}/submissions/${subKey}`);
      const subSnap = await p3Ref.once("value");
      const subVal = subSnap.exists() ? subSnap.val() : null;
      const deletedRoll = subVal?.roll || body.roll || null;
      const deletedRollKey = deletedRoll
        ? encodeURIComponent(String(deletedRoll).trim().toLowerCase()).replace(
            /\./g,
            "_"
          )
        : null;

      const atomicUpdates = {
        [`test_submissions/${testId}/submissions/${subKey}`]: null,
        [`test_submissions/${testId}/score_index/${subKey}`]: null,
        [`tests/${dbKey}/submissions/${subKey}`]: null,
      };
      if (testId !== dbKey) {
        atomicUpdates[`tests/${testId}/submissions/${subKey}`] = null;
      }

      if (
        deletedRollKey &&
        deletedRollKey !== "noroll" &&
        isValidFirebaseKey(deletedRollKey)
      ) {
        atomicUpdates[
          `test_submissions/${testId}/roll_index/${deletedRollKey}`
        ] = null;
      }

      const sessionKey = String(studentUid || subVal?.studentUid || subKey).trim();
      if (isValidFirebaseKey(sessionKey)) {
        atomicUpdates[`exam_sessions/${testId}/${sessionKey}`] = null;
      }

      const safeRollKey =
        studentUid && studentUid !== "anonymous"
          ? studentUid
          : String(subVal?.studentUid && subVal.studentUid !== "anonymous" ? subVal.studentUid : subKey)
              .trim()
              .toLowerCase()
              .replace(/\./g, "_");

      const receiptKeys = Array.from(
        new Set(
          [studentUid, subVal?.studentUid, subKey, safeRollKey]
            .filter(Boolean)
            .map((k) => String(k).trim())
            .filter(isValidFirebaseKey)
        )
      );

      for (const rKey of receiptKeys) {
        atomicUpdates[`user_submissions/${rKey}/${testId}`] = null;
        if (dbKey !== testId) {
          atomicUpdates[`user_submissions/${rKey}/${dbKey}`] = null;
        }
      }

      await adminDb.ref().update(atomicUpdates);

      if (subSnap.exists()) {
        await adminDb
          .ref(`tests_metadata/${testId}/submissionCount`)
          .transaction((count) => Math.max((count || 0) - 1, 0));
      }

      invalidateServerExamCache(`leaderboard_bundle:${testId}`);
      invalidateServerExamCache(`eval_paper:${testId}`);
      invalidateServerExamCache("admin_");

      await writeAdminAuditLog({
        adminUid: authCheck.callerUid,
        adminEmail: authCheck.email,
        action: "PURGE_SUBMISSION",
        targetId: `${testId}/${subKey}`,
        summary: `Purged candidate submission ${subVal?.name || subKey} (${deletedRoll || "no-roll"}) from test ${testId}`,
      });

      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { error: "Unsupported test management action." },
      { status: 400 }
    );
  } catch (error) {
    console.error("Admin tests manage API error:", error);
    return NextResponse.json(
      { error: "Failed to process test management action." },
      { status: 500 }
    );
  }
}
