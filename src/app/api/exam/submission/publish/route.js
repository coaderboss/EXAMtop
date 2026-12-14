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
    const body = await req.json().catch(() => null);
    const { testId, studentKey, subKey, isPublished, isLegacy, legacyKey } =
      body || {};

    if (!testId || (!subKey && !studentKey)) {
      return NextResponse.json(
        { success: false, message: "Missing parameters" },
        { status: 400 },
      );
    }

    const cleanTestId = String(testId).trim();
    const cleanLegacyKey = legacyKey ? String(legacyKey).trim() : "";
    const targetSubKey = String(subKey || studentKey).trim();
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

    const metaSnap = await adminDb
      .ref(`tests_metadata/${cleanTestId}`)
      .once("value");
    const targetIsLegacy = metaSnap.exists()
      ? false
      : Boolean(isLegacy ?? true);

    const newPublishStatus = Boolean(isPublished);
    const updates = {};

    // 1. Update in Examiner's Submission Ledger
    if (targetIsLegacy) {
      const activeLegacyKey = cleanLegacyKey || cleanTestId;
      updates[
        `tests/${activeLegacyKey}/submissions/${targetSubKey}/isPublished`
      ] = newPublishStatus;
    } else {
      updates[
        `test_submissions/${cleanTestId}/submissions/${targetSubKey}/isPublished`
      ] = newPublishStatus;
    }

    // 2. Update in Student's Personal Ledger (user_submissions)
    const targetStudentKeys = [studentKey, subKey]
      .filter(Boolean)
      .map((k) => String(k).trim())
      .filter(isValidFirebaseKey);
    const uniqueStudentKeys = Array.from(new Set(targetStudentKeys));
    for (const key of uniqueStudentKeys) {
      updates[`user_submissions/${key}/${cleanTestId}/isPublished`] =
        newPublishStatus;
      if (targetIsLegacy && cleanLegacyKey) {
        updates[`user_submissions/${key}/${cleanLegacyKey}/isPublished`] =
          newPublishStatus;
      }
    }

    await adminDb.ref().update(updates);
    invalidateServerExamCache(`eval_paper:${cleanTestId}`);

    return NextResponse.json({
      success: true,
      message: `Status successfully set to ${newPublishStatus ? "Published" : "Hidden"}`,
      isPublished: newPublishStatus,
    });
  } catch (error) {
    console.error("Publish API Error:", error);
    return NextResponse.json(
      { success: false, message: "Server Error" },
      { status: 500 },
    );
  }
}
