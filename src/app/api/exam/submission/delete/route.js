import { NextResponse } from "next/server";
import { adminDb } from "../../../../../lib/firebaseAdmin";
import {
  verifyTestOwnerOrAdmin,
  isValidFirebaseKey,
} from "../../../../../lib/authGuard";
import { invalidateServerExamCache } from "../../../../../lib/serverExamCache";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const { testId, studentUid, subKey, isLegacy, legacyKey } =
      await req.json();

    if (!testId || (!subKey && !studentUid)) {
      return NextResponse.json(
        { success: false, message: "Missing parameters" },
        { status: 400 },
      );
    }

    const cleanTestId = String(testId).trim();
    const cleanLegacyKey = legacyKey ? String(legacyKey).trim() : "";
    const targetSubKey = String(subKey || studentUid).trim();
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

    // 1. DELETE FROM EXAMINER STORE
    if (isLegacy) {
      const activeLegacyKey = cleanLegacyKey || cleanTestId;
      await adminDb
        .ref(`tests/${activeLegacyKey}/submissions/${targetSubKey}`)
        .remove();
    } else {
      const subSnap = await adminDb
        .ref(`test_submissions/${cleanTestId}/submissions/${targetSubKey}`)
        .once("value");
      const deletedRoll = subSnap.exists() ? subSnap.val()?.roll : null;
      const deletedRollKey = deletedRoll
        ? encodeURIComponent(String(deletedRoll).trim().toLowerCase()).replace(/\./g, "_")
        : null;

      await adminDb
        .ref(`test_submissions/${cleanTestId}/submissions/${targetSubKey}`)
        .remove();
      await adminDb
        .ref(`test_submissions/${cleanTestId}/score_index/${targetSubKey}`)
        .remove()
        .catch(() => {});

      if (deletedRollKey && deletedRollKey !== "noroll" && isValidFirebaseKey(deletedRollKey)) {
        await adminDb
          .ref(`test_submissions/${cleanTestId}/roll_index/${deletedRollKey}`)
          .remove()
          .catch(() => {});
      }
      const sessionKey = String(studentUid || targetSubKey).trim();
      if (isValidFirebaseKey(sessionKey)) {
        await adminDb
          .ref(`exam_sessions/${cleanTestId}/${sessionKey}`)
          .remove()
          .catch(() => {});
      }

      // Submit count safely reduce karo
      const countRef = adminDb.ref(`tests_metadata/${cleanTestId}/submissionCount`);
      await countRef.transaction((count) => Math.max((count || 0) - 1, 0));
      invalidateServerExamCache(`leaderboard_bundle:${cleanTestId}`);
    }
    invalidateServerExamCache(`eval_paper:${cleanTestId}`);

    // 2. GHOST BOUNCER CURE: Wipe the student's personal receipt!
    const safeRollKey = studentUid && studentUid !== "anonymous"
      ? String(studentUid).trim()
      : (subKey ? String(subKey).trim().toLowerCase().replace(/\./g, "_") : null);

    const targetStudentKeys = Array.from(
      new Set(
        [studentUid, subKey, safeRollKey]
          .filter(Boolean)
          .map((k) => String(k).trim())
          .filter(isValidFirebaseKey),
      ),
    );
    for (const key of targetStudentKeys) {
      await adminDb.ref(`user_submissions/${key}/${cleanTestId}`).remove();
      const encodedKey = encodeURIComponent(key);
      if (encodedKey !== key && isValidFirebaseKey(encodedKey)) {
        await adminDb.ref(`user_submissions/${encodedKey}/${cleanTestId}`).remove();
      }

      if (isLegacy && cleanLegacyKey) {
        await adminDb.ref(`user_submissions/${key}/${cleanLegacyKey}`).remove();
        if (encodedKey !== key && isValidFirebaseKey(encodedKey)) {
          await adminDb.ref(`user_submissions/${encodedKey}/${cleanLegacyKey}`).remove();
        }
      }
    }

    return NextResponse.json({
      success: true,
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
