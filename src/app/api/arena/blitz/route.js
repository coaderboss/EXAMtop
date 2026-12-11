// src/app/api/arena/blitz/route.js
import { NextResponse } from "next/server";
import { verifyCaller, extractClientIp } from "@/lib/authGuard";
import { SlidingWindowRateLimiter } from "@/lib/authBootstrapEngine";
import {
  CURATED_BLITZ_FALLBACK,
  fisherYatesShuffle,
  normalizeTriviaBatch,
} from "@/lib/arenaEngine";
import { sealArenaChallenge } from "@/lib/arenaChallengeToken";

export const dynamic = "force-dynamic";

const blitzLimiter = new SlidingWindowRateLimiter({ maxKeys: 2048 });

const ALLOWED_OPENTDB_CATEGORIES = {
  any: null,
  science: 17,
  computers: 18,
  math: 19,
  gk: 9,
  history: 23,
};

const ALLOWED_TRIVIA_DIFF = new Set(["any", "easy", "medium", "hard"]);

export async function POST(req) {
  try {
    const authCheck = await verifyCaller(req);
    if (!authCheck.authorized) {
      return NextResponse.json(
        { error: authCheck.message || "Unauthorized access blocked" },
        { status: authCheck.status || 401 },
      );
    }

    const callerUid = String(authCheck.callerUid || "").trim();
    const rate = blitzLimiter.consume(
      `blitz:${callerUid}:${extractClientIp(req)}`,
      { maxRequests: 24, windowMs: 60_000 },
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many Blitz fetches. Retry in ${rate.retryAfterSec}s.` },
        { status: 429 },
      );
    }

    const body = await req.json().catch(() => ({}));
    const mode = body?.mode === "sprint" ? "sprint" : "blitz";
    const amount = mode === "sprint" ? 10 : Math.min(8, Math.max(3, Number(body?.amount) || 5));
    const categoryKey = ALLOWED_OPENTDB_CATEGORIES[body?.category] !== undefined
      ? body.category
      : "any";
    const difficulty = ALLOWED_TRIVIA_DIFF.has(String(body?.difficulty || "").toLowerCase())
      ? String(body.difficulty).toLowerCase()
      : "any";

    const params = new URLSearchParams({
      amount: String(amount),
      type: "multiple",
    });
    const catId = ALLOWED_OPENTDB_CATEGORIES[categoryKey];
    if (catId) params.set("category", String(catId));
    if (difficulty !== "any") params.set("difficulty", difficulty);

    let rawQuestions = [];
    let source = "opentdb";

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);
    try {
      const upstream = await fetch(`https://opentdb.com/api.php?${params.toString()}`, {
        method: "GET",
        signal: controller.signal,
        cache: "no-store",
      });
      if (upstream.ok) {
        const json = await upstream.json().catch(() => null);
        if (json?.response_code === 0 && Array.isArray(json.results) && json.results.length > 0) {
          rawQuestions = json.results;
        }
      }
    } catch {
      // Fall back gracefully to curated STEM bank
    } finally {
      clearTimeout(timeoutId);
    }

    if (rawQuestions.length === 0) {
      source = "curated_fallback";
      rawQuestions = fisherYatesShuffle(CURATED_BLITZ_FALLBACK).slice(0, amount);
    }

    const normalized = normalizeTriviaBatch(rawQuestions);
    const sealedQuestions = normalized.map((q) => {
      const { challengeId, challengeToken } = sealArenaChallenge({
        uid: callerUid,
        mode,
        difficulty: q.difficulty || "medium",
        correctIndex: q.correctIndex,
        solution: q.solution,
      });

      return {
        challengeId,
        challengeToken,
        category: q.category,
        difficulty: q.difficulty,
        question: q.question,
        options: q.options,
      };
    });

    if (sealedQuestions.length === 0) {
      return NextResponse.json(
        { error: "Unable to draw Blitz challenges right now. Please retry." },
        { status: 503 },
      );
    }

    return NextResponse.json({
      success: true,
      source,
      mode,
      questions: sealedQuestions,
    });
  } catch (error) {
    console.error("Arena Blitz API error:", error);
    return NextResponse.json(
      { error: "Failed to load Blitz deck." },
      { status: 500 },
    );
  }
}
