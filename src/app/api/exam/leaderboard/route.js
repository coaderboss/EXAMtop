// src/app/api/exam/leaderboard/route.js
import { NextResponse } from "next/server";
import { adminDb } from "../../../../lib/firebaseAdmin";
import { verifyCaller } from "../../../../lib/authGuard";
import { coalesceCachedFetch } from "../../../../lib/serverExamCache";
import {
  buildSortedScoreStats,
  binarySearchDescRank,
} from "../../../../lib/examEngine";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const authResult = await verifyCaller(req);
    if (!authResult.authorized) {
      return NextResponse.json(
        { success: false, message: authResult.message || "Unauthorized" },
        { status: authResult.status || 401 },
      );
    }
    const callerUid = authResult.callerUid;

    const body = await req.json().catch(() => null);
    const rawTestId = body?.testId ? String(body.testId).trim() : "";
    const clientScoreRaw =
      body?.studentScore !== undefined ? body.studentScore : body?.score;
    const clientScore =
      clientScoreRaw !== undefined && clientScoreRaw !== null
        ? Number(clientScoreRaw)
        : NaN;

    if (!rawTestId || /[.#$[\]/]/.test(rawTestId)) {
      return NextResponse.json(
        { success: false, message: "Valid testId is required." },
        { status: 400 },
      );
    }

    // 🚀 Coalesced 20s LRU Leaderboard Bundle (avoids downloading 10K full submission payloads per request)
    const bundle = await coalesceCachedFetch(
      `leaderboard_bundle:${rawTestId}`,
      20_000,
      async () => {
        const metaSnap = await adminDb
          .ref(`tests_metadata/${rawTestId}`)
          .once("value");
        const metaVal = metaSnap.exists() ? metaSnap.val() : null;

        let ownerUid = metaVal?.creatorUid || metaVal?.uid || null;
        let ranksPublished = metaVal?.ranksPublished === true;
        const expectedCount = Number(metaVal?.submissionCount || 0);

        let scoreMap = null;
        const idxSnap = await adminDb
          .ref(`test_submissions/${rawTestId}/score_index`)
          .once("value");

        if (idxSnap.exists()) {
          const idxVal = idxSnap.val() || {};
          const idxKeysCount = Object.keys(idxVal).length;
          // Use score_index directly unless pre-Phase-1 legacy submissions still need backfill
          if (expectedCount === 0 || idxKeysCount >= expectedCount) {
            scoreMap = idxVal;
          }
        }

        if (!scoreMap) {
          let subsData = null;
          const submissionsSnap = await adminDb
            .ref(`test_submissions/${rawTestId}/submissions`)
            .once("value");
          if (submissionsSnap.exists()) {
            subsData = submissionsSnap.val();
          } else {
            const directSnap = await adminDb
              .ref(`test_submissions/${rawTestId}`)
              .once("value");
            if (directSnap.exists() && directSnap.val()?.submissions) {
              subsData = directSnap.val().submissions;
            }
          }

          if (subsData && typeof subsData === "object") {
            const backfill = {};
            const entries = Array.isArray(subsData)
              ? subsData.map((s, idx) => [String(s?.uid || idx), s])
              : Object.entries(subsData);

            for (let i = 0; i < entries.length; i++) {
              const [k, s] = entries[i];
              if (s && s.score !== undefined && s.score !== null) {
                const sc = Number(s.score);
                if (Number.isFinite(sc)) backfill[k] = sc;
              }
            }
            scoreMap = backfill;
            if (Object.keys(backfill).length > 0 && metaVal) {
              adminDb
                .ref(`test_submissions/${rawTestId}/score_index`)
                .update(backfill)
                .catch(() => {});
            }
          } else {
            // Legacy tests/${rawTestId}/submissions fallback
            let legacySubs = null;
            const legacySnap = await adminDb
              .ref(`tests/${rawTestId}/submissions`)
              .once("value");
            if (legacySnap.exists()) {
              legacySubs = legacySnap.val();
            } else {
              const oldSnapById = await adminDb
                .ref("tests")
                .orderByChild("id")
                .equalTo(rawTestId)
                .once("value");
              if (oldSnapById.exists()) {
                const legacyKey = Object.keys(oldSnapById.val())[0];
                const legacyObj = oldSnapById.val()[legacyKey];
                legacySubs = legacyObj?.submissions || null;
                if (!ownerUid) {
                  ownerUid = legacyObj?.creatorUid || legacyObj?.uid || null;
                }
                if (!metaVal) {
                  ranksPublished = legacyObj?.ranksPublished === true;
                }
              }
            }

            scoreMap = {};
            const list = Array.isArray(legacySubs)
              ? legacySubs.filter(Boolean)
              : Object.entries(legacySubs || {});
            if (Array.isArray(legacySubs)) {
              for (let i = 0; i < list.length; i++) {
                const s = list[i];
                const sc = Number(s?.score ?? 0);
                if (Number.isFinite(sc)) {
                  scoreMap[String(s?.uid || i)] = sc;
                }
              }
            } else {
              for (let i = 0; i < list.length; i++) {
                const [k, s] = list[i];
                if (s) {
                  const sc = Number(s?.score ?? 0);
                  if (Number.isFinite(sc)) scoreMap[k] = sc;
                }
              }
            }
          }
        }

        const stats = buildSortedScoreStats(Object.values(scoreMap || {}));
        return {
          ownerUid,
          ranksPublished,
          expectedCount,
          scoreByUid: scoreMap || {},
          ...stats,
        };
      },
    );

    const isOwner = Boolean(bundle?.ownerUid && bundle.ownerUid === callerUid);
    let isAdmin = false;
    if (!isOwner) {
      const userSnap = await adminDb
        .ref(`users/${callerUid}/role`)
        .once("value");
      isAdmin = userSnap.exists() && userSnap.val() === "admin";
    }

    if (!bundle?.ranksPublished && !isOwner && !isAdmin) {
      return NextResponse.json(
        { success: false, message: "Leaderboard ranks are not published yet." },
        { status: 403 },
      );
    }

    if (!bundle || bundle.totalParticipants === 0) {
      return NextResponse.json(
        {
          success: true,
          rank: 1,
          totalParticipants: Math.max(1, bundle?.expectedCount || 1),
          percentile: 100,
          topScore: Number.isFinite(clientScore) ? clientScore : 0,
          avgScore: Number.isFinite(clientScore) ? clientScore : 0,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    // Require recorded submission for non-owner/non-admin callers (prevents clientScore percentile probing)
    const serverCallerScore = bundle.scoreByUid?.[callerUid];
    if (
      !isOwner &&
      !isAdmin &&
      (serverCallerScore === undefined || !Number.isFinite(Number(serverCallerScore)))
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Submit this exam to view percentile standings.",
        },
        { status: 403 },
      );
    }

    const effectiveScore = Number.isFinite(Number(serverCallerScore))
      ? Number(serverCallerScore)
      : clientScore;

    if (!Number.isFinite(effectiveScore)) {
      return NextResponse.json(
        { success: false, message: "Valid submission score not found." },
        { status: 400 },
      );
    }

    // ⚡ O(log N) binary search rank calculation
    const { rank, totalParticipants, percentile } = binarySearchDescRank(
      bundle.sortedDesc,
      effectiveScore,
    );

    return NextResponse.json(
      {
        success: true,
        rank,
        totalParticipants,
        percentile,
        topScore: bundle.topScore,
        avgScore: bundle.avgScore,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Leaderboard API Error:", error);
    return NextResponse.json(
      { success: false, message: "Server Error" },
      { status: 500 },
    );
  }
}
