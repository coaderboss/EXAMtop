// src/app/api/razorpay/webhook/route.js
import { NextResponse } from "next/server";
import { adminDb } from "../../../../lib/firebaseAdmin";
import { isValidFirebaseKey } from "../../../../lib/authGuard";
import { getPricingPlan } from "../../../../lib/billingEngine";
import {
  verifyRazorpayWebhookSignature,
  settleVerifiedPayment,
} from "../../../../lib/razorpayServer";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!webhookSecret) {
      return NextResponse.json(
        { error: "Webhook secret not configured." },
        { status: 503 },
      );
    }

    const rawBody = await req.text();
    const sig = req.headers.get("x-razorpay-signature") || "";

    if (!verifyRazorpayWebhookSignature({ rawBody, signature: sig, webhookSecret })) {
      return NextResponse.json(
        { error: "Invalid webhook signature." },
        { status: 400 },
      );
    }

    const event = JSON.parse(rawBody || "{}");
    const eventName = String(event?.event || "");

    if (eventName !== "payment.captured" && eventName !== "order.paid") {
      return NextResponse.json({ success: true, ignored: eventName });
    }

    const payEntity = event?.payload?.payment?.entity || {};
    const orderEntity = event?.payload?.order?.entity || {};
    const paymentId = String(payEntity?.id || "").trim();
    const orderId = String(payEntity?.order_id || orderEntity?.id || "").trim();

    if (!paymentId || !isValidFirebaseKey(paymentId)) {
      return NextResponse.json({ success: true, skipped: "Missing paymentId" });
    }

    // Look up authoritative order notes either from webhook payload or `payment_orders/${orderId}`
    let userId = String(orderEntity?.notes?.userId || payEntity?.notes?.userId || "").trim();
    let planId = String(orderEntity?.notes?.planId || payEntity?.notes?.planId || "").trim();

    if ((!userId || !planId) && orderId && adminDb) {
      const ordSnap = await adminDb.ref(`payment_orders/${orderId}`).once("value");
      if (ordSnap.exists()) {
        const ordVal = ordSnap.val() || {};
        userId = userId || String(ordVal.uid || "").trim();
        planId = planId || String(ordVal.planId || "").trim();
      }
    }

    const plan = getPricingPlan(planId);
    if (!plan || !isValidFirebaseKey(userId)) {
      return NextResponse.json({ success: true, skipped: "Unmatched plan/user" });
    }

    const settledAmount = Number(payEntity?.amount ?? orderEntity?.amount ?? 0);
    const settledCurrency = String(
      payEntity?.currency || orderEntity?.currency || "",
    ).toUpperCase();
    const payStatus = String(payEntity?.status || "").toLowerCase();

    if (settledAmount !== plan.amountPaise || (settledCurrency && settledCurrency !== "INR")) {
      return NextResponse.json(
        { error: "Webhook amount or currency mismatch." },
        { status: 400 },
      );
    }

    if (payStatus && payStatus !== "captured") {
      return NextResponse.json({
        success: true,
        skipped: `Ignored payment status ${payStatus}`,
      });
    }

    const settled = await settleVerifiedPayment({
      userId,
      planId: plan.id,
      paymentId,
      orderId,
      source: "Razorpay Webhook",
    });

    return NextResponse.json({
      success: Boolean(settled.ok),
      alreadyProcessed: Boolean(settled.alreadyProcessed),
    });
  } catch (error) {
    console.error("Razorpay Webhook Error:", error);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
