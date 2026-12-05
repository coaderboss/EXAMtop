// src/app/api/exam/submission/bulk-publish/route.js
import { NextResponse } from "next/server";
import { adminDb } from "../../../../../lib/firebaseAdmin";
import { verifyTestOwnerOrAdmin } from "../../../../../lib/authGuard";
import { invalidateServerExamCache } from "../../../../../lib/serverExamCache";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const body = await req.json().catch(() => null);
    const {
      testId,
      legacyKey,
      code,
      isPublished = true,
      markTestReleased = false,
      targets = [],
    } = body || {};

    const cleanTestId = testId ? String(testId).trim() : "";
    const cleanLegacyKey = legacyKey ? String(legacyKey).trim() : "";

    if (!cleanTestId && !cleanLegacyKey) {
      return NextResponse.json(
        { success: false, message: "Missing testId." },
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

    const targetId = cleanTestId || cleanLegacyKey;
    const metaSnap = await adminDb.ref(`tests_metadata/${targetId}`).once("value");
    const isSplitArch = metaSnap.exists();
    const activeLegacyKey = cleanLegacyKey || targetId;
    const nextPublish = Boolean(isPublished);
    const resolvedCode =
      (code && String(code).trim().toUpperCase()) ||
      (metaSnap.val()?.code && String(metaSnap.val().code).trim().toUpperCase()) ||
      "";

    const updates = {};

    if (markTestReleased) {
      if (isSplitArch) {
        updates[`tests_metadata/${targetId}/released`] = nextPublish;
      } else {
        updates[`tests/${activeLegacyKey}/released`] = nextPublish;
      }
    }

    const safeTargets = Array.isArray(targets) ? targets : [];
    for (let i = 0; i < safeTargets.length; i++) {
      const t = safeTargets[i];
      if (!t || (!t.subKey && !t.studentKey)) continue;
      const subKey = t.subKey ? String(t.subKey) : String(t.studentKey);
      if (/[.#$[\]/]/.test(subKey)) continue;

      if (isSplitArch) {
        updates[`test_submissions/${targetId}/submissions/${subKey}/isPublished`] =
          nextPublish;
      } else {
        updates[`tests/${activeLegacyKey}/submissions/${subKey}/isPublished`] =
          nextPublish;
      }

      const candidateKeys = [t.studentKey, t.subKey].filter(
        (k) => typeof k === "string" && k.length > 0 && !/[.#$[\]/]/.test(k),
      );
      const uniqueKeys = Array.from(new Set(candidateKeys));
      for (let k = 0; k < uniqueKeys.length; k++) {
        const sKey = uniqueKeys[k];
        updates[`user_submissions/${sKey}/${targetId}/isPublished`] = nextPublish;
        if (!isSplitArch && activeLegacyKey !== targetId) {
          updates[`user_submissions/${sKey}/${activeLegacyKey}/isPublished`] =
            nextPublish;
        }
      }
    }

    const entries = Object.entries(updates);
    const FIREBASE_LIMIT = 450;
    for (let i = 0; i < entries.length; i += FIREBASE_LIMIT) {
      const chunk = Object.fromEntries(entries.slice(i, i + FIREBASE_LIMIT));
      await adminDb.ref().update(chunk);
    }

    invalidateServerExamCache(`eval_paper:${targetId}`);
    if (resolvedCode) {
      invalidateServerExamCache(`fetch_code:${resolvedCode}`);
    }

    return NextResponse.json({
      success: true,
      updatedCount: safeTargets.length,
      isPublished: nextPublish,
    });
  } catch (error) {
    console.error("Bulk Publish API Error:", error);
    return NextResponse.json(
      { success: false, message: "Server Error during bulk publish." },
      { status: 500 },
    );
  }
}
