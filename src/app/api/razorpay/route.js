// src/app/api/razorpay/route.js
import { NextResponse } from "next/server";
import { adminDb } from "../../../lib/firebaseAdmin";
import {
  verifyCaller,
  extractClientIp,
  isValidFirebaseKey,
} from "../../../lib/authGuard";
import { SlidingWindowRateLimiter } from "../../../lib/authBootstrapEngine";
import { getPricingPlan } from "../../../lib/billingEngine";
import { getRazorpayClient } from "../../../lib/razorpayServer";

export const dynamic = "force-dynamic";

const orderLimiter = new SlidingWindowRateLimiter({ maxKeys: 2048 });

export async function POST(req) {
  try {
    const authCheck = await verifyCaller(req);
    if (!authCheck.authorized || authCheck.isAnonymous) {
      return NextResponse.json(
        { error: authCheck.message || "Unauthorized" },
        { status: authCheck.status || 401 },
      );
    }

    const callerUid = String(authCheck.callerUid || "").trim();
    if (!isValidFirebaseKey(callerUid)) {
      return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
    }

    const rate = orderLimiter.consume(
      `rzp_order:${callerUid}:${extractClientIp(req)}`,
      { maxRequests: 15, windowMs: 60_000 },
    );
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Too many payment order attempts. Retry in ${rate.retryAfterSec}s.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSec) },
        },
      );
    }

    const body = await req.json().catch(() => null);
    const planId = String(body?.planId || "").trim();
    const resolvedUserId = body?.userId
      ? String(body.userId).trim()
      : callerUid;

    if (!resolvedUserId || resolvedUserId !== callerUid) {
      return NextResponse.json(
        { error: "Forbidden: Account identity mismatch." },
        { status: 403 },
      );
    }

    const plan = getPricingPlan(planId);
    if (!plan) {
      return NextResponse.json(
        { error: "Invalid Plan Selected." },
        { status: 400 },
      );
    }

    const razorpay = getRazorpayClient();
    if (!razorpay) {
      return NextResponse.json(
        { error: "Payment gateway is not configured on the server." },
        { status: 500 },
      );
    }

    // Verify caller is Examiner or Admin (defense-in-depth beyond UI guard)
    if (adminDb) {
      const roleSnap = await adminDb
        .ref(`users/${callerUid}/role`)
        .once("value");
      const role = String(roleSnap.val() || "student").toLowerCase();
      if (role !== "examiner" && role !== "admin") {
        return NextResponse.json(
          { error: "Only registered Educators can purchase Examiner plans." },
          { status: 403 },
        );
      }
    }

    const receiptSlug = `rcpt_${resolvedUserId.slice(0, 6)}_${Date.now()}`;
    const order = await razorpay.orders.create({
      amount: plan.amountPaise,
      currency: "INR",
      payment_capture: 1,
      receipt: receiptSlug,
      notes: {
        planId: plan.id,
        planName: plan.name,
        userId: resolvedUserId,
        amountInr: String(plan.amountInr),
      },
    });

    // Persist pending order record for interrupted-payment reconciliation & audit trail
    if (adminDb && order?.id) {
      await adminDb.ref(`payment_orders/${order.id}`).set({
        orderId: order.id,
        uid: resolvedUserId,
        email: String(authCheck.email || ""),
        planId: plan.id,
        planName: plan.name,
        amountInr: plan.amountInr,
        amountPaise: plan.amountPaise,
        currency: "INR",
        receiptSlug,
        status: "created",
        createdAt: new Date().toISOString(),
      });
    }

    return NextResponse.json({
      ...order,
      plan: {
        id: plan.id,
        name: plan.name,
        amountInr: plan.amountInr,
        tokens: plan.tokens,
        isUnlimited: plan.isUnlimited,
        validityDays: plan.validityDays,
      },
    });
  } catch (error) {
    console.error("Razorpay Order Error:", error);
    return NextResponse.json(
      { error: "Payment Gateway Error" },
      { status: 500 },
    );
  }
}
