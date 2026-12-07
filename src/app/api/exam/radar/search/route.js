import { NextResponse } from "next/server";
import { adminDb } from "../../../../../lib/firebaseAdmin";
import { verifyCaller, extractClientIp } from "../../../../../lib/authGuard";
import { SlidingWindowRateLimiter } from "../../../../../lib/authBootstrapEngine";
import {
  normalizeEducatorLookupCode,
  sanitizePublicEducator,
} from "../../../../../lib/radarEngine";

export const dynamic = "force-dynamic";

const radarSearchLimiter = new SlidingWindowRateLimiter({
  maxAttempts: 30,
  windowMs: 60_000,
});

function pickFirstExaminer(snap, expectedCode) {
  if (!snap || !snap.exists()) return null;
  const val = snap.val();
  if (!val || typeof val !== "object") return null;

  for (const [uid, rawUser] of Object.entries(val)) {
    if (!rawUser || rawUser.role !== "examiner") continue;
    const candidateCode = normalizeEducatorLookupCode(
      rawUser.examinerId || rawUser.examinerCode || rawUser.rollNo || "",
    );
    if (!expectedCode || candidateCode === expectedCode) {
      return sanitizePublicEducator(uid, rawUser);
    }
  }
  return null;
}

export async function POST(req) {
  try {
    const authResult = await verifyCaller(req);
    if (!authResult.authorized) {
      return NextResponse.json(
        { success: false, message: authResult.message },
        { status: authResult.status || 401 },
      );
    }

    if (!adminDb) {
      return NextResponse.json(
        { success: false, message: "Database service unavailable." },
        { status: 500 },
      );
    }

    const callerUid = String(authResult.callerUid || "").trim();
    if (!callerUid) {
      return NextResponse.json(
        { success: false, message: "Unauthorized: Missing caller UID." },
        { status: 401 },
      );
    }

    const rateKey = `${callerUid}:${extractClientIp(req)}`;
    const rate = radarSearchLimiter.consume(rateKey);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: "Too many search attempts. Please wait a moment.",
        },
        { status: 429 },
      );
    }

    const body = await req.json().catch(() => ({}));
    const cleanCode = normalizeEducatorLookupCode(body?.code);

    if (!cleanCode || cleanCode.length < 3 || cleanCode.length > 32) {
      return NextResponse.json(
        {
          success: false,
          message: "Please enter a valid Educator ID (e.g. EXT-XXXX).",
        },
        { status: 400 },
      );
    }

    // 1. Primary indexed lookup by `examinerId`
    const primarySnap = await adminDb
      .ref("users")
      .orderByChild("examinerId")
      .equalTo(cleanCode)
      .limitToFirst(5)
      .once("value");

    let educator = pickFirstExaminer(primarySnap, cleanCode);

    // 2. Fallback lookup by legacy `rollNo` (only if not found under `examinerId`)
    if (!educator) {
      try {
        const legacySnap = await adminDb
          .ref("users")
          .orderByChild("rollNo")
          .equalTo(cleanCode)
          .limitToFirst(5)
          .once("value");
        educator = pickFirstExaminer(legacySnap, cleanCode);
      } catch (fallbackErr) {
        console.warn("[RadarSearch] Legacy rollNo fallback skipped:", fallbackErr?.message);
      }
    }

    if (!educator) {
      return NextResponse.json(
        { success: false, message: `No Educator found with ID "${cleanCode}".` },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      educator,
    });
  } catch (error) {
    console.error("Radar Search API Error:", error);
    return NextResponse.json(
      { success: false, message: "Internal Server Error" },
      { status: 500 },
    );
  }
}
