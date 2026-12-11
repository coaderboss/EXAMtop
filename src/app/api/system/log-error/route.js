// src/app/api/system/log-error/route.js
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { extractClientIp } from "@/lib/authGuard";
import { SlidingWindowRateLimiter } from "@/lib/authBootstrapEngine";

export const dynamic = "force-dynamic";

const errorLogLimiter = new SlidingWindowRateLimiter({
  maxKeys: 2048,
  maxRequests: 12,
  windowMs: 60_000,
});

function cleanBoundedText(val, maxLen) {
  return String(val || "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLen);
}

export async function POST(req) {
  try {
    if (!adminDb) {
      return NextResponse.json(
        { success: false, message: "Database service unavailable." },
        { status: 503 },
      );
    }

    const clientIp = extractClientIp(req);
    const rate = errorLogLimiter.consume(`errlog:${clientIp}`);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, message: "Too many error reports logged." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSec) },
        },
      );
    }

    const body = await req.json().catch(() => null);
    const message = cleanBoundedText(body?.message, 500);
    if (!message) {
      return NextResponse.json(
        { success: false, message: "Error message is required." },
        { status: 400 },
      );
    }

    const stack = cleanBoundedText(body?.stack || "No stack trace", 2000);
    const url = cleanBoundedText(body?.url || "Unknown", 300);
    const userAgent = cleanBoundedText(body?.userAgent || "Unknown", 300);

    await adminDb.ref("system_errors").push({
      message,
      stack,
      url,
      userAgent,
      timestamp: new Date().toISOString(),
      status: "unresolved",
      resolved: false,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("System Log Error API failure:", error);
    return NextResponse.json(
      { success: false, message: "Failed to record system error." },
      { status: 500 },
    );
  }
}
