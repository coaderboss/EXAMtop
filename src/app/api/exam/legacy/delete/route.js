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
    const { testId, legacyKey } = await req.json();

    const cleanTestId = testId ? String(testId).trim() : "";
    const cleanLegacyKey = legacyKey ? String(legacyKey).trim() : "";

    if (!cleanTestId && !cleanLegacyKey) {
      return NextResponse.json(
        { success: false, message: "Missing testId or legacyKey." },
        { status: 400 },
      );
    }

    if (
      (cleanTestId && !isValidFirebaseKey(cleanTestId)) ||
      (cleanLegacyKey && !isValidFirebaseKey(cleanLegacyKey))
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid identifier format." },
        { status: 400 },
      );
    }

    // 🛡️ AUTH & AUTHORIZATION CHECK (P0.1 Lockdown)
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

    const updates = {};
    let resolvedCode = "";
    const nowIso = new Date().toISOString();

    // 1. Soft-delete in legacy tests node (never overwrite existing creatorUid/uid from caller payload)
    const targetLegacyKey = cleanLegacyKey || cleanTestId;
    if (targetLegacyKey) {
      const legacySnap = await adminDb.ref(`tests/${targetLegacyKey}`).once("value");
      if (legacySnap.exists()) {
        const legacyVal = legacySnap.val() || {};
        if (legacyVal.code) resolvedCode = String(legacyVal.code).trim().toUpperCase();
        updates[`tests/${targetLegacyKey}/isDeletedByExaminer`] = true;
        updates[`tests/${targetLegacyKey}/deletedByExaminerAt`] = nowIso;
      }
    }

    // 2. Soft-delete in split tests_metadata node if present
    const targetTestId = cleanTestId || cleanLegacyKey;
    if (targetTestId) {
      const metaSnap = await adminDb
        .ref(`tests_metadata/${targetTestId}`)
        .once("value");
      if (metaSnap.exists()) {
        const metaVal = metaSnap.val() || {};
        if (!resolvedCode && metaVal.code) {
          resolvedCode = String(metaVal.code).trim().toUpperCase();
        }
        updates[`tests_metadata/${targetTestId}/isDeletedByExaminer`] = true;
        updates[`tests_metadata/${targetTestId}/deletedByExaminerAt`] = nowIso;
      }
    }

    if (Object.keys(updates).length > 0) {
      await adminDb.ref().update(updates);
    }

    invalidateServerExamCache(`eval_paper:${targetTestId}`);
    invalidateServerExamCache(`leaderboard_bundle:${targetTestId}`);
    invalidateServerExamCache("admin_");
    if (resolvedCode) {
      invalidateServerExamCache(`fetch_code:${resolvedCode}`);
    }

    return NextResponse.json({
      success: true,
      message: "Test moved to trash successfully via God Mode.",
    });
  } catch (error) {
    console.error("Legacy Delete API Error:", error);
    return NextResponse.json(
      { success: false, message: "Server Error soft-deleting legacy test." },
      { status: 500 },
    );
  }
}
