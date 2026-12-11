// src/app/api/exam/radar/follow/route.js
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  verifyCaller,
  extractClientIp,
  isValidFirebaseKey,
} from "@/lib/authGuard";
import { SlidingWindowRateLimiter } from "@/lib/authBootstrapEngine";
import { normalizeFollowedIds } from "@/lib/adminEngine";
import {
  invalidateEducatorFollowerCache,
  reconcileEducatorFollowerCount,
} from "@/lib/followerEngine";

export const dynamic = "force-dynamic";

const followLimiter = new SlidingWindowRateLimiter({ maxKeys: 2048 });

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

    const body = await req.json().catch(() => ({}));
    const educatorUid = String(body?.educatorUid || "").trim();
    if (body?.action === "unfollow") {
      return NextResponse.json(
        {
          success: false,
          message:
            "Self-disconnect is disabled. Please submit a disconnection request for administrator approval.",
        },
        { status: 403 }
      );
    }
    const action = "follow";
    const callerUid = authCheck.callerUid || authCheck.uid;
    const followRate = followLimiter.consume(
      `follow:${callerUid}:${extractClientIp(req)}`,
      { maxRequests: 30, windowMs: 60_000 },
    );
    if (!followRate.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: `Too many connection attempts. Retry in ${followRate.retryAfterSec}s.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(followRate.retryAfterSec) },
        },
      );
    }

    if (!isValidFirebaseKey(educatorUid) || !isValidFirebaseKey(callerUid)) {
      return NextResponse.json(
        { success: false, message: "Invalid user identifier." },
        { status: 400 }
      );
    }

    if (educatorUid === callerUid) {
      return NextResponse.json(
        { success: false, message: "You cannot follow your own educator profile." },
        { status: 400 }
      );
    }

    const eduSnap = await adminDb.ref(`users/${educatorUid}`).once("value");
    if (!eduSnap.exists()) {
      return NextResponse.json(
        { success: false, message: "Educator account not found." },
        { status: 404 }
      );
    }

    const eduVal = eduSnap.val() || {};
    if (eduVal.role !== "examiner" && eduVal.role !== "admin") {
      return NextResponse.json(
        { success: false, message: "Target account is not a registered educator." },
        { status: 400 }
      );
    }

    const examinerId = eduVal.examinerId ? String(eduVal.examinerId) : null;
    const followedRef = adminDb.ref(`users/${callerUid}/followed`);

    let stateChanged = false;
    const followTx = await followedRef.transaction((current) => {
      const list = normalizeFollowedIds(current);
      const alreadyFollowing =
        list.includes(educatorUid) ||
        (examinerId ? list.includes(examinerId) : false);

      if (action === "follow") {
        if (alreadyFollowing) return current; // Idempotent: no duplicate increment
        stateChanged = true;
        return [...list, educatorUid];
      }

      if (!alreadyFollowing) return current;
      stateChanged = true;
      return list.filter((id) => id !== educatorUid && id !== examinerId);
    });

    const updatedFollowed = normalizeFollowedIds(followTx.snapshot?.val());

    let nextFollowerCount =
      typeof eduVal.followerCount === "number" ? eduVal.followerCount : null;

    if (stateChanged || nextFollowerCount === null) {
      if (nextFollowerCount === null) {
        // Legacy educator had missing `followerCount` — full self-heal including old followers
        const healed = await reconcileEducatorFollowerCount(educatorUid, {
          writeBackIfDrifted: true,
          bypassCache: true,
        });
        nextFollowerCount = healed.followerCount;
      } else {
        const delta = action === "follow" ? 1 : -1;
        const countTx = await adminDb
          .ref(`users/${educatorUid}/followerCount`)
          .transaction((cur) => Math.max(0, (Number(cur) || 0) + delta));
        nextFollowerCount = Number(countTx.snapshot?.val() ?? nextFollowerCount);
      }
      invalidateEducatorFollowerCache(educatorUid);
    }

    return NextResponse.json({
      success: true,
      followed: updatedFollowed,
      followerCount: nextFollowerCount,
      alreadyFollowed: !stateChanged && action === "follow",
    });
  } catch (error) {
    console.error("Radar Follow API error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to update educator connection." },
      { status: 500 }
    );
  }
}
