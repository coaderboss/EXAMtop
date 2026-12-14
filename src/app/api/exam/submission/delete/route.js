import { NextResponse } from "next/server";
import { adminDb } from "../../../../../lib/firebaseAdmin";
import {
  verifyTestOwnerOrAdmin,
  isValidFirebaseKey,
} from "../../../../../lib/authGuard";
import {
  hasLegacyTestsNode,
  invalidateServerExamCache,
} from "../../../../../lib/serverExamCache";
import { buildByteBoundedUpdateChunks } from "../../../../../lib/studioBundleEngine";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const body = await req.json().catch(() => null);
    const { testId, studentUid, studentKey, subKey, isLegacy, legacyKey } =
      body || {};
    const resolvedStudentUid = studentUid || studentKey || null;

    if (!testId || (!subKey && !resolvedStudentUid)) {
      return NextResponse.json(
        { success: false, message: "Missing parameters" },
        { status: 400 },
      );
    }

    const cleanTestId = String(testId).trim();
    const cleanLegacyKey = legacyKey ? String(legacyKey).trim() : "";
    const targetSubKey = String(subKey || resolvedStudentUid).trim();
    if (
      !isValidFirebaseKey(cleanTestId) ||
      (cleanLegacyKey && !isValidFirebaseKey(cleanLegacyKey)) ||
      !isValidFirebaseKey(targetSubKey)
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid identifier format." },
        { status: 400 },
      );
    }

    // 🛡️ AUTH & AUTHORIZATION CHECK (P0.1 Lockdown)
    const authResult = await verifyTestOwnerOrAdmin(
      req,
      cleanTestId,
      cleanLegacyKey || cleanTestId,
    );
    if (!authResult.authorized) {
      return NextResponse.json(
        { success: false, message: authResult.message },
        { status: authResult.status },
      );
    }

    const activeLegacyKey = cleanLegacyKey || cleanTestId;
    const [metaSnap, splitSubSnap, legacyPresent] = await Promise.all([
      adminDb.ref(`tests_metadata/${cleanTestId}`).once("value"),
      adminDb
        .ref(`test_submissions/${cleanTestId}/submissions/${targetSubKey}`)
        .once("value"),
      hasLegacyTestsNode(adminDb),
    ]);

    const legacySubSnap =
      legacyPresent && (isLegacy || !metaSnap.exists() || !splitSubSnap.exists())
        ? await adminDb
            .ref(`tests/${activeLegacyKey}/submissions/${targetSubKey}`)
            .once("value")
        : null;

    const splitSubVal = splitSubSnap.exists() ? splitSubSnap.val() : null;
    const legacySubVal = legacySubSnap?.exists() ? legacySubSnap.val() : null;
    const subRecord = splitSubVal || legacySubVal || {};

    const deletedRoll = subRecord?.roll || null;
    const deletedRollKey = deletedRoll
      ? encodeURIComponent(String(deletedRoll).trim().toLowerCase()).replace(
          /\./g,
          "_",
        )
      : null;

    const updates = {};

    // 1. Delete from Split Arch examiner store if present
    if (metaSnap.exists() || splitSubSnap.exists()) {
      updates[`test_submissions/${cleanTestId}/submissions/${targetSubKey}`] =
        null;
      updates[`test_submissions/${cleanTestId}/score_index/${targetSubKey}`] =
        null;
      if (
        deletedRollKey &&
        deletedRollKey !== "noroll" &&
        isValidFirebaseKey(deletedRollKey)
      ) {
        updates[`test_submissions/${cleanTestId}/roll_index/${deletedRollKey}`] =
          null;
      }
      const sessionKey = String(
        resolvedStudentUid || subRecord?.uid || targetSubKey,
      ).trim();
      if (isValidFirebaseKey(sessionKey)) {
        updates[`exam_sessions/${cleanTestId}/${sessionKey}`] = null;
      }
    }

    // 2. Delete from Legacy Arch examiner store if present
    if (legacySubSnap?.exists() || (!metaSnap.exists() && isLegacy)) {
      updates[`tests/${activeLegacyKey}/submissions/${targetSubKey}`] = null;
    }

    // 3. Wipe the student's personal receipt across candidate keys
    const effectiveStudentUid =
      resolvedStudentUid || subRecord?.uid || subRecord?.studentKey || null;
    const safeRollKey =
      effectiveStudentUid && effectiveStudentUid !== "anonymous"
        ? String(effectiveStudentUid).trim()
        : subKey
          ? String(subKey).trim().toLowerCase().replace(/\./g, "_")
          : null;

    const targetStudentKeys = Array.from(
      new Set(
        [
          effectiveStudentUid,
          subRecord?.uid,
          subRecord?.studentKey,
          subKey,
          safeRollKey,
        ]
          .filter(Boolean)
          .map((k) => String(k).trim())
          .filter(isValidFirebaseKey),
      ),
    );

    for (const key of targetStudentKeys) {
      updates[`user_submissions/${key}/${cleanTestId}`] = null;
      const encodedKey = encodeURIComponent(key);
      if (encodedKey !== key && isValidFirebaseKey(encodedKey)) {
        updates[`user_submissions/${encodedKey}/${cleanTestId}`] = null;
      }

      if (cleanLegacyKey && cleanLegacyKey !== cleanTestId) {
        updates[`user_submissions/${key}/${cleanLegacyKey}`] = null;
        if (encodedKey !== key && isValidFirebaseKey(encodedKey)) {
          updates[`user_submissions/${encodedKey}/${cleanLegacyKey}`] = null;
        }
      }
    }

    const chunks = buildByteBoundedUpdateChunks(updates, {
      maxPaths: 450,
      maxBytes: 2_500_000,
    });
    for (let i = 0; i < chunks.length; i += 1) {
      await adminDb.ref().update(chunks[i]);
    }

    // 4. Null-safe Pass #1 transaction for submissionCount ONLY when a split submission actually existed
    if (splitSubSnap.exists() && metaSnap.exists()) {
      const countRef = adminDb.ref(
        `tests_metadata/${cleanTestId}/submissionCount`,
      );
      const preCountSnap = await countRef.once("value").catch(() => null);
      const preCount =
        preCountSnap?.exists() && typeof preCountSnap.val() === "number"
          ? preCountSnap.val()
          : 0;
      await countRef.transaction((count) => {
        const current = typeof count === "number" ? count : preCount;
        return Math.max(current - 1, 0);
      });
    }

    invalidateServerExamCache(`leaderboard_bundle:${cleanTestId}`);
    invalidateServerExamCache(`eval_paper:${cleanTestId}`);

    return NextResponse.json({
      success: true,
      deletedFromSplit: Boolean(splitSubSnap.exists()),
      deletedFromLegacy: Boolean(legacySubSnap?.exists()),
      message: "Deleted permanently via God Mode",
    });
  } catch (error) {
    console.error("Delete API Error:", error);
    return NextResponse.json(
      { success: false, message: "Server Error" },
      { status: 500 },
    );
  }
}
