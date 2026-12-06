// src/app/api/examiner/followers-count/route.js
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyCaller, isValidFirebaseKey } from "@/lib/authGuard";
import { reconcileEducatorFollowerCount } from "@/lib/followerEngine";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const authCheck = await verifyCaller(req);
    if (!authCheck.authorized) {
      return NextResponse.json(
        { success: false, message: authCheck.message },
        { status: authCheck.status || 401 }
      );
    }

    if (!adminDb) {
      return NextResponse.json(
        { success: false, message: "Database service unavailable." },
        { status: 500 }
      );
    }

    const callerUid = authCheck.callerUid;
    if (!isValidFirebaseKey(callerUid)) {
      return NextResponse.json(
        { success: false, message: "Invalid user identifier." },
        { status: 400 }
      );
    }

    const roleSnap = await adminDb.ref(`users/${callerUid}/role`).once("value");
    const roleVal = roleSnap.exists() ? roleSnap.val() : null;
    if (roleVal !== "examiner" && roleVal !== "admin") {
      return NextResponse.json(
        { success: false, message: "Forbidden: Examiner clearance required." },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const result = await reconcileEducatorFollowerCount(callerUid, {
      writeBackIfDrifted: true,
      bypassCache: body?.force === true,
    });

    return NextResponse.json({
      success: true,
      followerCount: result.followerCount,
    });
  } catch (error) {
    console.error("Examiner followers count API error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to sync follower count." },
      { status: 500 }
    );
  }
}
