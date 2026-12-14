import { NextResponse } from "next/server";
import { adminDb } from "../../../../../lib/firebaseAdmin";
import {
  verifyTestOwnerOrAdmin,
  isValidFirebaseKey,
} from "../../../../../lib/authGuard";
import { invalidateServerExamCache } from "../../../../../lib/serverExamCache";
import { buildByteBoundedUpdateChunks } from "../../../../../lib/studioBundleEngine";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const body = await req.json().catch(() => null);
    const { testId, recalculatedSubmissionsArray, isLegacy, legacyKey } =
      body || {};

    if (
      !testId ||
      !Array.isArray(recalculatedSubmissionsArray) ||
      recalculatedSubmissionsArray.length === 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Missing testId or valid submissions array",
        },
        { status: 400 },
      );
    }
    if (
      !isValidFirebaseKey(String(testId)) ||
      (legacyKey && !isValidFirebaseKey(String(legacyKey)))
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid exam identifier format." },
        { status: 400 },
      );
    }

    // 🛡️ AUTH & AUTHORIZATION CHECK (P0.1 Lockdown)
    const authResult = await verifyTestOwnerOrAdmin(req, testId, legacyKey);
    if (!authResult.authorized) {
      return NextResponse.json(
        { success: false, message: authResult.message },
        { status: authResult.status },
      );
    }

    const updates = {};
    const activeLegacyKey = legacyKey || testId;

    const metaSnap = await adminDb
      .ref(`tests_metadata/${testId}`)
      .once("value");
    const targetIsLegacy = metaSnap.exists()
      ? false
      : Boolean(isLegacy ?? true);

    recalculatedSubmissionsArray.forEach((rawSub, idx) => {
      if (!rawSub) return;

      const sub = JSON.parse(JSON.stringify(rawSub));
      const scoreNum = Number(sub.score ?? 0);
      if (!Number.isFinite(scoreNum) || Math.abs(scoreNum) > 100000) return;
      sub.score = Number(scoreNum.toFixed(2));
      const targetKey = String(
        sub.fbKey || sub.studentKey || sub.uid || idx.toString(),
      ).trim();
      if (!isValidFirebaseKey(targetKey)) return;

      // 1. Update in Examiner Store
      if (targetIsLegacy) {
        updates[`tests/${activeLegacyKey}/submissions/${targetKey}`] = sub;
      } else {
        updates[`test_submissions/${testId}/submissions/${targetKey}`] = sub;
        updates[`test_submissions/${testId}/score_index/${targetKey}`] = Number(
          sub.score ?? 0,
        );
      }

      // 2. Update in Student Receipt (user_submissions)
      const candidateKeys = [sub.uid, sub.studentKey]
        .filter(Boolean)
        .map((k) => String(k).trim())
        .filter(isValidFirebaseKey);
      if (candidateKeys.length === 0 && isValidFirebaseKey(targetKey)) {
        candidateKeys.push(targetKey);
      }
      const targetStudentKeys = Array.from(new Set(candidateKeys));

      for (const studentKey of targetStudentKeys) {
        updates[`user_submissions/${studentKey}/${testId}/score`] = Number(
          sub.score ?? 0,
        );
        updates[`user_submissions/${studentKey}/${testId}/correct`] = Number(
          sub.correct ?? 0,
        );
        updates[`user_submissions/${studentKey}/${testId}/wrong`] = Number(
          sub.wrong ?? 0,
        );
        updates[`user_submissions/${studentKey}/${testId}/skipped`] = Number(
          sub.skipped ?? 0,
        );
        if (sub.evaluated !== undefined) {
          updates[`user_submissions/${studentKey}/${testId}/evaluated`] =
            Boolean(sub.evaluated);
        }
        if (sub.details) {
          updates[`user_submissions/${studentKey}/${testId}/details`] =
            sub.details;
        }

        if (targetIsLegacy && legacyKey) {
          updates[`user_submissions/${studentKey}/${legacyKey}/score`] = Number(
            sub.score ?? 0,
          );
          updates[`user_submissions/${studentKey}/${legacyKey}/correct`] =
            Number(sub.correct ?? 0);
          updates[`user_submissions/${studentKey}/${legacyKey}/wrong`] = Number(
            sub.wrong ?? 0,
          );
          updates[`user_submissions/${studentKey}/${legacyKey}/skipped`] =
            Number(sub.skipped ?? 0);
          if (sub.evaluated !== undefined) {
            updates[`user_submissions/${studentKey}/${legacyKey}/evaluated`] =
              Boolean(sub.evaluated);
          }
          if (sub.details) {
            updates[`user_submissions/${studentKey}/${legacyKey}/details`] =
              sub.details;
          }
        }
      }
    });

    // 🛡️ SCALE-05 FIX: Chunk Firebase Multi-Path Updates by BOTH path count (450) & byte budget (~2.5MB)
    const chunks = buildByteBoundedUpdateChunks(updates, {
      maxPaths: 450,
      maxBytes: 2_500_000,
    });
    for (let i = 0; i < chunks.length; i += 1) {
      await adminDb.ref().update(chunks[i]);
    }
    invalidateServerExamCache(`leaderboard_bundle:${testId}`);
    invalidateServerExamCache(`eval_paper:${testId}`);

    return NextResponse.json({
      success: true,
      message: `Successfully regraded and synchronized ${recalculatedSubmissionsArray.length} student submission(s)`,
      count: recalculatedSubmissionsArray.length,
    });
  } catch (error) {
    console.error("Regrade All API Error:", error);
    return NextResponse.json(
      { success: false, message: "Server Error" },
      { status: 500 },
    );
  }
}
