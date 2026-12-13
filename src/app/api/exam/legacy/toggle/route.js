import { NextResponse } from "next/server";
import { adminDb } from "../../../../../lib/firebaseAdmin";
import {
  verifyTestOwnerOrAdmin,
  isValidFirebaseKey,
} from "../../../../../lib/authGuard";
import { invalidateServerExamCache } from "../../../../../lib/serverExamCache";
import { toUtcIsoTimestamp } from "../../../../../lib/scheduleEngine";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const { testId, legacyKey, isActive, closeDate, openDate } =
      await req.json();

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
    const payload = {
      isActive: Boolean(isActive),
    };

    if (closeDate !== undefined) {
      const normClose = toUtcIsoTimestamp(closeDate);
      if (normClose === null) {
        return NextResponse.json(
          { success: false, message: "Invalid closeDate timestamp." },
          { status: 400 },
        );
      }
      payload.closeDate = normClose;
      payload.expiryDate = normClose;
    }
    if (openDate !== undefined) {
      const normOpen = toUtcIsoTimestamp(openDate);
      if (normOpen === null) {
        return NextResponse.json(
          { success: false, message: "Invalid openDate timestamp." },
          { status: 400 },
        );
      }
      payload.openDate = normOpen;
    }

    let resolvedCode = "";

    // 1. Update Legacy Node if present
    const targetLegacyKey = cleanLegacyKey || cleanTestId;
    if (targetLegacyKey) {
      const legacySnap = await adminDb.ref(`tests/${targetLegacyKey}`).once("value");
      if (legacySnap.exists()) {
        const legacyVal = legacySnap.val() || {};
        if (legacyVal.code) resolvedCode = String(legacyVal.code).trim().toUpperCase();
        updates[`tests/${targetLegacyKey}/isActive`] = payload.isActive;
        if (closeDate !== undefined) {
          updates[`tests/${targetLegacyKey}/closeDate`] = payload.closeDate;
          updates[`tests/${targetLegacyKey}/expiryDate`] = payload.expiryDate;
        }
        if (openDate !== undefined)
          updates[`tests/${targetLegacyKey}/openDate`] = payload.openDate;
      }
    }

    // 2. Update Split Metadata Node if it exists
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
        updates[`tests_metadata/${targetTestId}/isActive`] = payload.isActive;
        if (closeDate !== undefined) {
          updates[`tests_metadata/${targetTestId}/closeDate`] =
            payload.closeDate;
          updates[`tests_metadata/${targetTestId}/expiryDate`] =
            payload.expiryDate;
        }
        if (openDate !== undefined)
          updates[`tests_metadata/${targetTestId}/openDate`] = payload.openDate;
      }
    }

    if (Object.keys(updates).length > 0) {
      await adminDb.ref().update(updates);
    }

    invalidateServerExamCache(`eval_paper:${targetTestId}`);
    if (resolvedCode) {
      invalidateServerExamCache(`fetch_code:${resolvedCode}`);
    }

    return NextResponse.json({
      success: true,
      message: `Test status successfully set to ${payload.isActive ? "Active" : "Closed"}.`,
      isActive: payload.isActive,
    });
  } catch (error) {
    console.error("Legacy Toggle API Error:", error);
    return NextResponse.json(
      { success: false, message: "Server Error toggling legacy test status." },
      { status: 500 },
    );
  }
}
