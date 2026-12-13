// src/app/api/exam/live-telemetry/route.js
import { NextResponse } from "next/server";
import { adminDb } from "../../../../lib/firebaseAdmin";
import {
  verifyTestOwnerOrAdmin,
  isValidFirebaseKey,
} from "../../../../lib/authGuard";
import { aggregateLiveSessions } from "../../../../lib/livePresenceEngine";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const body = await req.json().catch(() => null);
    const { testId, legacyKey } = body || {};

    const cleanTestId = testId ? String(testId).trim() : "";
    const cleanLegacyKey = legacyKey ? String(legacyKey).trim() : "";
    const targetId = cleanTestId || cleanLegacyKey;

    if (!targetId) {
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

    const authResult = await verifyTestOwnerOrAdmin(
      req,
      targetId,
      cleanLegacyKey || targetId,
    );
    if (!authResult.authorized) {
      return NextResponse.json(
        { success: false, message: authResult.message },
        { status: authResult.status },
      );
    }

    const liveRef = adminDb.ref(`live_sessions/${targetId}`);
    const snap = await liveRef.once("value");
    const nowMs = Date.now();

    if (!snap.exists()) {
      return NextResponse.json({
        success: true,
        liveCount: 0,
        rawCount: 0,
        candidates: [],
        staleCleaned: 0,
        serverTime: nowMs,
      });
    }

    const { liveCount, rawCount, candidates, staleKeys } =
      aggregateLiveSessions(snap.val(), nowMs);

    // Self-healing O(K) batch prune for expired/duplicate ghost sessions
    if (staleKeys.length > 0) {
      const prunePatch = {};
      for (let i = 0; i < staleKeys.length; i += 1) {
        if (isValidFirebaseKey(staleKeys[i])) {
          prunePatch[staleKeys[i]] = null;
        }
      }
      if (Object.keys(prunePatch).length > 0) {
        await liveRef.update(prunePatch).catch(() => {});
      }
    }

    return NextResponse.json({
      success: true,
      liveCount,
      rawCount,
      candidates,
      staleCleaned: staleKeys.length,
      serverTime: nowMs,
    });
  } catch (error) {
    console.error("Live Telemetry API Error:", error);
    return NextResponse.json(
      { success: false, message: "Server Error fetching live telemetry." },
      { status: 500 },
    );
  }
}
