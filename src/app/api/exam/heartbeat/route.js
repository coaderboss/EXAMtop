// src/app/api/exam/heartbeat/route.js
import { NextResponse } from "next/server";
import { adminDb } from "../../../../lib/firebaseAdmin";
import {
  verifyCaller,
  extractClientIp,
  isValidFirebaseKey,
} from "../../../../lib/authGuard";
import { SlidingWindowRateLimiter } from "../../../../lib/authBootstrapEngine";

export const dynamic = "force-dynamic";

const heartbeatLimiter = new SlidingWindowRateLimiter({
  maxKeys: 8192,
  maxRequests: 60,
  windowMs: 60_000,
});

export async function POST(req) {
  try {
    if (!adminDb) {
      return NextResponse.json(
        { success: false, message: "Database service unavailable." },
        { status: 500 },
      );
    }

    const authResult = await verifyCaller(req);
    if (!authResult.authorized) {
      return NextResponse.json(
        { success: false, message: authResult.message || "Unauthorized" },
        { status: authResult.status || 401 },
      );
    }

    const uid = authResult.callerUid;
    const rate = heartbeatLimiter.consume(`hb:${uid}:${extractClientIp(req)}`);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, message: "Too many heartbeat requests." },
        { status: 429 },
      );
    }

    const body = await req.json().catch(() => null);
    const testId = body?.testId ? String(body.testId).trim() : "";
    if (!testId || !isValidFirebaseKey(testId)) {
      return NextResponse.json(
        { success: false, message: "Valid testId is required." },
        { status: 400 },
      );
    }

    const liveRef = adminDb.ref(`live_sessions/${testId}/${uid}`);
    if (body?.remove === true) {
      await liveRef.remove().catch(() => {});
      return NextResponse.json({ success: true, removed: true });
    }

    const nowMs = Date.now();
    const step = body?.step === "review" ? "review" : "exam";
    const safeName = String(body?.name || "Student").trim().slice(0, 120) || "Student";
    const safeRoll = String(body?.roll || "N/A").trim().slice(0, 64) || "N/A";

    await liveRef.update({
      name: safeName,
      roll: safeRoll,
      lastPing: nowMs,
      step,
      ...(body?.isInitial === true
        ? { joinedAt: new Date(nowMs).toISOString() }
        : {}),
    });

    return NextResponse.json({
      success: true,
      serverTime: nowMs,
    });
  } catch (error) {
    console.error("Exam Heartbeat API Error:", error);
    return NextResponse.json(
      { success: false, message: "Server Error" },
      { status: 500 },
    );
  }
}
