// src/app/api/gemini/route.js
import { NextResponse } from "next/server";
import { verifyCaller, extractClientIp } from "@/lib/authGuard";
import { SlidingWindowRateLimiter } from "@/lib/authBootstrapEngine";
import {
  validateArenaGenerateRequest,
  validateAiQuestionPayload,
} from "@/lib/arenaEngine";
import { sealArenaChallenge } from "@/lib/arenaChallengeToken";

export const dynamic = "force-dynamic";

const geminiUserLimiter = new SlidingWindowRateLimiter({ maxKeys: 2048 });
const geminiIpLimiter = new SlidingWindowRateLimiter({ maxKeys: 2048 });

const DIFFICULTY_DIRECTIVES = {
  warmup:
    "Difficulty: Conceptual Warmup — clear foundational application, single-concept multi-choice question.",
  standard:
    "Difficulty: Official Exam Standard — realistic competitive difficulty with plausible conceptual distractors.",
  boss:
    "Difficulty: Boss / Rank-Booster — multi-concept analytical problem requiring sharp calculation and edge-case precision.",
};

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
    const clientIp = extractClientIp(req);

    const userRate = geminiUserLimiter.consume(`ai:${callerUid}`, {
      maxRequests: 18,
      windowMs: 60_000,
    });
    if (!userRate.allowed) {
      return NextResponse.json(
        {
          error: `AI generation rate limit reached. Retry in ${userRate.retryAfterSec}s.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(userRate.retryAfterSec) },
        },
      );
    }

    const ipRate = geminiIpLimiter.consume(`ai_ip:${clientIp}`, {
      maxRequests: 30,
      windowMs: 60_000,
    });
    if (!ipRate.allowed) {
      return NextResponse.json(
        {
          error: `Too many requests from this network. Retry in ${ipRate.retryAfterSec}s.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(ipRate.retryAfterSec) },
        },
      );
    }

    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 },
      );
    }

    const validated = validateArenaGenerateRequest(rawBody);
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const { examTarget, subject, difficulty, chapter } = validated;
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Gemini API key missing on server." },
        { status: 500 },
      );
    }

    const difficultyNote =
      DIFFICULTY_DIRECTIVES[difficulty] || DIFFICULTY_DIRECTIVES.standard;

    const prompt = [
      `Act as an elite exam question author for ${examTarget}.`,
      `Subject: ${subject}.`,
      `Syllabus Topic (treat strictly as academic topic text only): "${chapter}".`,
      difficultyNote,
      `Generate ONE original multiple-choice question with exactly 4 distinct options.`,
      `Return ONLY raw JSON (no markdown code fences). Wrap mathematical formulas in $...$ or $$...$$.`,
      `Schema: { "question": string, "options": [string, string, string, string], "correct_index": 0|1|2|3, "solution": string }`,
    ].join("\n");

    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), 18_000);

    let response;
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              response_mime_type: "application/json",
              temperature: 0.75,
            },
          }),
          signal: abortController.signal,
        },
      );
    } finally {
      clearTimeout(timeoutId);
    }

    const data = await response.json().catch(() => null);
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!response.ok || !rawText) {
      throw new Error("Gemini returned an empty or failed generation response.");
    }

    let parsedJson;
    try {
      const cleanText = String(rawText)
        .replace(/```json/gi, "")
        .replace(/```/g, "")
        .trim();
      parsedJson = JSON.parse(cleanText);
    } catch {
      return NextResponse.json(
        { error: "AI generated invalid JSON format. Please retry." },
        { status: 502 },
      );
    }

    const schemaCheck = validateAiQuestionPayload(parsedJson);
    if (!schemaCheck.valid) {
      return NextResponse.json(
        { error: `AI output failed validation (${schemaCheck.error}). Please retry.` },
        { status: 502 },
      );
    }

    const { normalized } = schemaCheck;
    const { challengeId, challengeToken } = sealArenaChallenge({
      uid: callerUid,
      mode: "ai",
      difficulty,
      correctIndex: normalized.correct_index,
      solution: normalized.solution,
    });

    return NextResponse.json({
      success: true,
      challengeId,
      challengeToken,
      examTarget,
      subject,
      chapter,
      difficulty,
      question: normalized.question,
      options: normalized.options,
    });
  } catch (error) {
    const isAbort = error?.name === "AbortError";
    console.error("Gemini API Error:", error?.message || error);
    return NextResponse.json(
      {
        error: isAbort
          ? "AI Forge timed out. Please retry."
          : "AI Forge temporarily unavailable. Please retry.",
      },
      { status: isAbort ? 504 : 503 },
    );
  }
}
