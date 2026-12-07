import { NextResponse } from "next/server";
import { verifyCaller } from "../../../lib/authGuard";
import { SlidingWindowRateLimiter } from "../../../lib/authBootstrapEngine";

export const dynamic = 'force-dynamic';

const geminiRateLimiter = new SlidingWindowRateLimiter({ maxKeys: 2048 });

export async function POST(req) {
  try {
    // 🛡️ SECURITY LAYER 1 & 2: Verify Token + Revocation + Email Verification + Block Status
    const authCheck = await verifyCaller(req);
    if (!authCheck.authorized) {
      return NextResponse.json(
        { error: authCheck.message || "Unauthorized access blocked" },
        { status: authCheck.status || 401 },
      );
    }

    const rateRes = geminiRateLimiter.consume(`ai:${authCheck.callerUid}`, {
      maxRequests: 25,
      windowMs: 60_000,
    });
    if (!rateRes.allowed) {
      return NextResponse.json(
        { error: `AI generation rate limit reached. Retry in ${rateRes.retryAfterSec}s.` },
        { status: 429, headers: { "Retry-After": String(rateRes.retryAfterSec) } },
      );
    }

    const { examTarget, subject, chapter } = await req.json();
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "Gemini API key missing" },
        { status: 500 },
      );
    }

    const prompt = `Act as an elite test-setter for ${examTarget}. Generate ONE high-quality multiple-choice question for the subject ${subject}, specifically from the topic: "${chapter}".
        The difficulty MUST strictly match the ${examTarget} competitive exam level.
        You MUST return the response ONLY as a valid, raw JSON object. DO NOT wrap the response in markdown blocks (like \`\`\`json).
        Use standard MathJax/LaTeX formatting (wrap equations in $ or $$) for any mathematical or scientific formulas in both the question and options.
        Format:
        {
          "question": "Clear question text here (with $MathJax$ if needed)",
          "options": ["Option A", "Option B", "Option C", "Option D"],
          "correct_index": 0,
          "solution": "Detailed, step-by-step solution explaining the underlying concept."
        }`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { response_mime_type: "application/json" },
        }),
      },
    );

    const data = await response.json();

    if (!response.ok || !data.candidates) {
      throw new Error("Failed to fetch from Google Gemini");
    }

    const rawText = data.candidates[0].content.parts[0].text;

    try {
      const cleanText = rawText
        .replace(/```json/g, "")
        .replace(/```/g, "")
        .trim();
      const qData = JSON.parse(cleanText);
      return NextResponse.json(qData);
    } catch (parseError) {
      return NextResponse.json(
        { error: "AI generated invalid format. Please try again." },
        { status: 500 },
      );
    }
  } catch (error) {
    console.error("Gemini API Error:", error);
    return NextResponse.json(
      { error: "High Traffic or API Error" },
      { status: 503 },
    );
  }
}
