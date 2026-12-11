// src/app/api/arena/submit/route.js
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  verifyCaller,
  extractClientIp,
  isValidFirebaseKey,
} from "@/lib/authGuard";
import { SlidingWindowRateLimiter } from "@/lib/authBootstrapEngine";
import {
  MAX_RECENT_CHALLENGE_IDS,
  applyArenaAttemptToProfile,
  computeArenaRank,
  normalizeArenaProfile,
} from "@/lib/arenaEngine";
import { openArenaChallenge } from "@/lib/arenaChallengeToken";

export const dynamic = "force-dynamic";

const submitLimiter = new SlidingWindowRateLimiter({ maxKeys: 4096 });

export async function POST(req) {
  try {
    const authCheck = await verifyCaller(req);
    if (!authCheck.authorized) {
      return NextResponse.json(
        { error: authCheck.message || "Unauthorized access blocked" },
        { status: authCheck.status || 401 },
      );
    }

    if (!adminDb) {
      return NextResponse.json(
        { error: "Database service unavailable." },
        { status: 500 },
      );
    }

    const callerUid = String(authCheck.callerUid || "").trim();
    if (!isValidFirebaseKey(callerUid)) {
      return NextResponse.json(
        { error: "Invalid user identifier." },
        { status: 400 },
      );
    }

    const rate = submitLimiter.consume(
      `submit:${callerUid}:${extractClientIp(req)}`,
      { maxRequests: 120, windowMs: 60_000 },
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Submission throttle active. Retry in ${rate.retryAfterSec}s.` },
        { status: 429 },
      );
    }

    const body = await req.json().catch(() => null);
    const selectedIndex = Number(body?.selectedIndex);
    if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 3) {
      return NextResponse.json(
        { error: "Selected option index must be between 0 and 3." },
        { status: 400 },
      );
    }

    const opened = openArenaChallenge(body?.challengeToken, callerUid);
    if (!opened.valid) {
      return NextResponse.json(
        { error: opened.error || "Invalid or expired challenge token." },
        { status: 400 },
      );
    }

    const isCorrect = selectedIndex === opened.correctIndex;
    const profileRef = adminDb.ref(`arena_profiles/${callerUid}`);

    let alreadySubmitted = false;
    let xpAwarded = 0;
    let multiplier = 1;
    let nextProfile = null;

    await profileRef.transaction((current) => {
      const existing = current && typeof current === "object" ? current : {};
      const recentIds = Array.isArray(existing.recentChallengeIds)
        ? existing.recentChallengeIds.filter((x) => typeof x === "string")
        : [];

      if (recentIds.includes(opened.challengeId)) {
        alreadySubmitted = true;
        xpAwarded = 0;
        multiplier = 1;
        nextProfile = normalizeArenaProfile(existing);
        return current;
      }

      const applied = applyArenaAttemptToProfile(existing, {
        mode: opened.mode,
        difficulty: opened.difficulty,
        isCorrect,
      });

      alreadySubmitted = false;
      xpAwarded = applied.xpAwarded;
      multiplier = applied.multiplier;
      nextProfile = applied.profile;

      const updatedRecent = [...recentIds, opened.challengeId].slice(
        -MAX_RECENT_CHALLENGE_IDS,
      );

      return {
        ...existing,
        ...applied.profile,
        recentChallengeIds: updatedRecent,
      };
    });

    const safeProfile = normalizeArenaProfile(nextProfile);
    const rank = computeArenaRank(safeProfile.xp);

    return NextResponse.json({
      success: true,
      alreadySubmitted,
      isCorrect,
      correctIndex: opened.correctIndex,
      solution: opened.solution,
      xpAwarded,
      multiplier,
      profile: safeProfile,
      rank,
    });
  } catch (error) {
    console.error("Arena Submit API error:", error);
    return NextResponse.json(
      { error: "Failed to verify challenge submission." },
      { status: 500 },
    );
  }
}
