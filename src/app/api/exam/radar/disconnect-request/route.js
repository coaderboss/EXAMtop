// src/app/api/exam/radar/disconnect-request/route.js
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  verifyCaller,
  extractClientIp,
  isValidFirebaseKey,
} from "@/lib/authGuard";
import { SlidingWindowRateLimiter } from "@/lib/authBootstrapEngine";
import { normalizeFollowedIds } from "@/lib/adminEngine";
import { invalidateAdminCatalogCache } from "@/lib/adminCatalog";
import { normalizeEducatorLookupCode } from "@/lib/radarEngine";

export const dynamic = "force-dynamic";

const disconnectReqLimiter = new SlidingWindowRateLimiter({
  maxAttempts: 15,
  windowMs: 60_000,
});

export async function POST(req) {
  try {
    const authCheck = await verifyCaller(req);
    if (!authCheck.authorized) {
      return NextResponse.json(
        { success: false, message: authCheck.message },
        { status: authCheck.status || 401 },
      );
    }

    if (!adminDb) {
      return NextResponse.json(
        { success: false, message: "Database service unavailable." },
        { status: 500 },
      );
    }

    const callerUid = authCheck.callerUid || authCheck.uid;
    const rate = disconnectReqLimiter.consume(
      `${callerUid}:${extractClientIp(req)}`,
    );
    if (!rate.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: "Too many disconnect requests. Please wait a moment.",
        },
        { status: 429 },
      );
    }

    const body = await req.json().catch(() => ({}));
    const educatorUid = String(body?.educatorUid || "").trim();
    const rawReason = String(body?.reason || "")
      .replace(/[\r\n\t]+/g, " ")
      .trim()
      .slice(0, 240);

    if (!isValidFirebaseKey(callerUid) || !isValidFirebaseKey(educatorUid)) {
      return NextResponse.json(
        { success: false, message: "Invalid student or educator identifier." },
        { status: 400 },
      );
    }

    if (callerUid === educatorUid) {
      return NextResponse.json(
        { success: false, message: "Invalid disconnect target." },
        { status: 400 },
      );
    }

    const [studentSnap, eduSnap] = await Promise.all([
      adminDb.ref(`users/${callerUid}`).once("value"),
      adminDb.ref(`users/${educatorUid}`).once("value"),
    ]);

    if (!studentSnap.exists() || !eduSnap.exists()) {
      return NextResponse.json(
        { success: false, message: "Student or educator record not found." },
        { status: 404 },
      );
    }

    const studentVal = studentSnap.val() || {};
    const eduVal = eduSnap.val() || {};
    const educatorCode = normalizeEducatorLookupCode(
      eduVal.examinerId || eduVal.examinerCode || eduVal.rollNo || "",
    );

    const followedList = normalizeFollowedIds(studentVal.followed);
    const isConnected =
      followedList.includes(educatorUid) ||
      (educatorCode ? followedList.includes(educatorCode) : false);

    if (!isConnected) {
      return NextResponse.json(
        {
          success: false,
          message: "You are not currently connected to this educator.",
        },
        { status: 400 },
      );
    }

    const requestId = `${callerUid}_${educatorUid}`;
    const reqRef = adminDb.ref(`disconnect_requests/${requestId}`);
    const existingSnap = await reqRef.once("value");
    if (existingSnap.exists()) {
      const existing = existingSnap.val();
      if (existing && existing.status === "pending") {
        return NextResponse.json({
          success: true,
          alreadyPending: true,
          request: existing,
          message:
            "Your disconnection request is already pending administrator review.",
        });
      }
    }

    const requestRecord = {
      id: requestId,
      studentUid: callerUid,
      studentName:
        studentVal.legalName ||
        studentVal.name ||
        studentVal.displayName ||
        "Student",
      studentEmail: String(studentVal.email || ""),
      studentRoll: String(studentVal.rollNo || ""),
      educatorUid,
      educatorName: eduVal.legalName || eduVal.name || "Educator",
      educatorCode: educatorCode || "N/A",
      reason: rawReason || "Student requested disconnection from educator radar.",
      requestedAt: new Date().toISOString(),
      status: "pending",
      adminNote: null,
      resolvedAt: null,
      resolvedByUid: null,
      resolvedByEmail: null,
    };

    await reqRef.set(requestRecord);
    invalidateAdminCatalogCache();

    return NextResponse.json({
      success: true,
      alreadyPending: false,
      request: requestRecord,
      message:
        "Disconnection request submitted for administrator verification.",
    });
  } catch (error) {
    console.error("Radar Disconnect Request API error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to submit disconnection request." },
      { status: 500 },
    );
  }
}
