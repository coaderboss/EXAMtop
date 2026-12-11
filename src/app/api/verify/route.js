// src/app/api/verify/route.js
import { NextResponse } from "next/server";
import { adminDb } from "../../../lib/firebaseAdmin";
import {
  verifyCaller,
  extractClientIp,
  isValidFirebaseKey,
} from "../../../lib/authGuard";
import { SlidingWindowRateLimiter } from "../../../lib/authBootstrapEngine";
import { getPricingPlan } from "../../../lib/billingEngine";
import {
  getRazorpayClient,
  verifyRazorpayCheckoutSignature,
  ensureRazorpayPaymentCaptured,
  settleVerifiedPayment,
} from "../../../lib/razorpayServer";

export const dynamic = "force-dynamic";

const verifyLimiter = new SlidingWindowRateLimiter({ maxKeys: 2048 });

export async function POST(req) {
  try {
    const authCheck = await verifyCaller(req);
    if (!authCheck.authorized || authCheck.isAnonymous) {
      return NextResponse.json(
        { success: false, error: authCheck.message || "Unauthorized" },
        { status: authCheck.status || 401 },
      );
    }

    if (!adminDb) {
      return NextResponse.json(
        { success: false, error: "Database service unavailable." },
        { status: 500 },
      );
    }

    const callerUid = String(authCheck.callerUid || "").trim();
    const rate = verifyLimiter.consume(
      `rzp_verify:${callerUid}:${extractClientIp(req)}`,
      { maxRequests: 25, windowMs: 60_000 },
    );
    if (!rate.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `Too many verification requests. Retry in ${rate.retryAfterSec}s.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSec) },
        },
      );
    }

    const body = await req.json().catch(() => null);
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      userId,
      planId,
    } = body || {};

    const resolvedUserId = String(userId || "").trim();
    if (!resolvedUserId || resolvedUserId !== callerUid || !isValidFirebaseKey(resolvedUserId)) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Account identity mismatch." },
        { status: 403 },
      );
    }

    const orderId = String(razorpay_order_id || "").trim();
    const paymentId = String(razorpay_payment_id || "").trim();
    const signature = String(razorpay_signature || "").trim();
    const requestedPlanId = String(planId || "").trim();

    if (!orderId || !paymentId || !signature || !isValidFirebaseKey(paymentId)) {
      return NextResponse.json(
        { success: false, error: "Missing or invalid payment verification parameters." },
        { status: 400 },
      );
    }

    const secret = process.env.RAZORPAY_KEY_SECRET;
    const razorpay = getRazorpayClient();
    if (!secret || !razorpay) {
      return NextResponse.json(
        { success: false, error: "Payment verification service unconfigured." },
        { status: 500 },
      );
    }

    // 1. Constant-time HMAC-SHA256 signature verification
    const sigOk = verifyRazorpayCheckoutSignature({
      orderId,
      paymentId,
      signature,
      secret,
    });
    if (!sigOk) {
      return NextResponse.json(
        { success: false, error: "Invalid payment signature." },
        { status: 400 },
      );
    }

    // 2. Fetch authoritative Order + Payment from Razorpay (CWE-472 anti-substitution)
    const [order, payment] = await Promise.all([
      razorpay.orders.fetch(orderId),
      razorpay.payments.fetch(paymentId),
    ]);

    const authoritativePlanId = String(order?.notes?.planId || "").trim();
    const plan = getPricingPlan(authoritativePlanId);
    if (
      !plan ||
      authoritativePlanId !== requestedPlanId ||
      String(order?.notes?.userId || "") !== resolvedUserId
    ) {
      return NextResponse.json(
        { success: false, error: "Plan or account mismatch detected." },
        { status: 403 },
      );
    }

    if (
      Number(order?.amount) !== plan.amountPaise ||
      String(order?.currency || "").toUpperCase() !== "INR"
    ) {
      return NextResponse.json(
        { success: false, error: "Order amount mismatch detected." },
        { status: 403 },
      );
    }

    if (String(payment?.order_id || "") !== orderId) {
      return NextResponse.json(
        { success: false, error: "Payment order mismatch detected." },
        { status: 403 },
      );
    }

    const captureCheck = await ensureRazorpayPaymentCaptured(
      razorpay,
      payment,
      plan.amountPaise,
      "INR",
    );
    if (!captureCheck.ok) {
      return NextResponse.json(
        { success: false, error: captureCheck.error },
        { status: captureCheck.status || 402 },
      );
    }

    // 3. Atomic Claim + Token Bucket Settlement + Receipt Log
    const settled = await settleVerifiedPayment({
      userId: resolvedUserId,
      planId: plan.id,
      paymentId,
      orderId,
      source: "Razorpay Gateway",
    });

    if (!settled.ok) {
      return NextResponse.json(
        { success: false, error: settled.error || "Settlement failed." },
        { status: settled.status || 400 },
      );
    }

    return NextResponse.json({
      success: true,
      alreadyProcessed: Boolean(settled.alreadyProcessed),
      receipt: settled.receipt,
      tokenState: settled.tokenState || null,
    });
  } catch (error) {
    console.error("Payment Verification Error:", error);
    return NextResponse.json(
      { success: false, error: "Verification failed. Retry sync if debited." },
      { status: 500 },
    );
  }
}
