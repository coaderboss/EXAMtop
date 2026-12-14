// src/lib/razorpayServer.js
/**
 * Server-Only Razorpay Gateway Helpers & Atomic Payment Settlement Engine
 * - Lazy SDK instantiation (safe in static Next builds/tests without secrets)
 * - Timing-safe HMAC verification for checkout callbacks and webhooks
 * - Atomic anti-replay claim + bucket-safe token settlement + ledger logging
 */
import crypto from "node:crypto";
import Razorpay from "razorpay";
import { adminDb } from "./firebaseAdmin.js";
import { creditPurchasedPlanToUser, getPricingPlan } from "./billingEngine.js";
import { invalidateServerExamCache } from "./serverExamCache.js";

export function getRazorpayClient() {
  const keyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return null;
  return new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });
}

function timingSafeHexMatch(expectedHex, actualHex) {
  const a = String(expectedHex || "").trim();
  const b = String(actualHex || "").trim();
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
  } catch {
    return false;
  }
}

export function verifyRazorpayCheckoutSignature({
  orderId,
  paymentId,
  signature,
  secret,
}) {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const expected = crypto
    .createHmac("sha256", String(secret))
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  return timingSafeHexMatch(expected, signature);
}

export function verifyRazorpayWebhookSignature({
  rawBody,
  signature,
  webhookSecret,
}) {
  if (!rawBody || !signature || !webhookSecret) return false;
  const expected = crypto
    .createHmac("sha256", String(webhookSecret))
    .update(String(rawBody))
    .digest("hex");
  return timingSafeHexMatch(expected, signature);
}

/**
 * Verifies payment amount & INR currency, and settles any `authorized` payment
 * via server-side Razorpay capture before minting plan tokens.
 */
export async function ensureRazorpayPaymentCaptured(
  razorpay,
  payment,
  expectedAmountPaise,
  expectedCurrency = "INR",
) {
  if (!payment || typeof payment !== "object") {
    return { ok: false, status: 402, error: "Payment record unavailable." };
  }
  const amount = Number(payment.amount);
  const currency = String(payment.currency || "").toUpperCase();
  const status = String(payment.status || "").toLowerCase();

  if (amount !== Number(expectedAmountPaise) || currency !== expectedCurrency) {
    return {
      ok: false,
      status: 403,
      error: "Payment amount or currency mismatch.",
    };
  }

  if (status === "captured") {
    return { ok: true, statusCode: 200, payment };
  }

  if (status === "authorized" && razorpay?.payments?.capture && payment.id) {
    try {
      const captured = await razorpay.payments.capture(
        payment.id,
        Number(expectedAmountPaise),
        expectedCurrency,
      );
      if (String(captured?.status || "").toLowerCase() === "captured") {
        return { ok: true, statusCode: 200, payment: captured };
      }
    } catch (capErr) {
      try {
        const refreshed = await razorpay.payments.fetch(payment.id);
        if (String(refreshed?.status || "").toLowerCase() === "captured") {
          return { ok: true, statusCode: 200, payment: refreshed };
        }
      } catch {
        // Ignore secondary fetch error
      }
      return {
        ok: false,
        status: 402,
        error: `Payment authorization capture failed (${capErr?.error?.description || capErr?.message || "uncaptured"}).`,
      };
    }
  }

  return {
    ok: false,
    status: 402,
    error: `Payment not settled cleanly (status: ${status || "unknown"}).`,
  };
}

/**
 * Atomically claims `claimed_payments/${paymentId}`, credits 100% into `premium_tokens`
 * (or 30-day Unlimited PRO), appends itemized receipt to `billingHistory` & `payment_logs`,
 * updates `payment_orders/${orderId}`, and busts creator/admin server caches.
 */
export async function settleVerifiedPayment({
  userId,
  planId,
  paymentId,
  orderId = "",
  source = "Razorpay Gateway",
}) {
  if (!adminDb) {
    throw new Error("Database service unavailable.");
  }

  const plan = getPricingPlan(planId);
  if (!plan) {
    return { ok: false, status: 400, error: "Unknown plan selected." };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // 1. Atomic Anti-Replay Claim (CWE-294 / CWE-362)
  const claimRef = adminDb.ref(`claimed_payments/${paymentId}`);
  const claimTx = await claimRef.transaction((current) => {
    if (current) return; // Already settled
    return {
      claimedAt: nowIso,
      userId,
      planId: plan.id,
      plan: plan.name,
      amount: plan.amountInr,
      orderId: String(orderId || ""),
      source,
    };
  });

  if (!claimTx.committed) {
    const existingSnap = await adminDb
      .ref(`payment_logs/${userId}/${paymentId}`)
      .once("value")
      .catch(() => null);
    return {
      ok: true,
      alreadyProcessed: true,
      receipt: existingSnap?.exists() ? existingSnap.val() : null,
    };
  }

  // 2. Atomic User Credit Transaction
  let settledReceipt = null;
  let settledTokenState = null;

  try {
    const userRef = adminDb.ref(`users/${userId}`);
    // Pre-read authoritative record so RTDB Transaction Pass #1 `null` never drops existing buckets/profile fields
    const preUserSnap = await userRef.once("value").catch(() => null);
    const preUserRecord =
      preUserSnap?.exists() && typeof preUserSnap.val() === "object"
        ? preUserSnap.val()
        : null;

    const userTx = await userRef.transaction((currentUser) => {
      const sourceUser =
        currentUser && typeof currentUser === "object"
          ? currentUser
          : preUserRecord || {
              uid: userId,
              free_tokens: 0,
              premium_tokens: 0,
              available_quota: 0,
            };

      const credited = creditPurchasedPlanToUser(sourceUser, {
        planId: plan.id,
        paymentId,
        orderId,
        source,
        nowMs,
      });
      settledReceipt = credited.receiptRecord;
      settledTokenState = credited.tokenState;
      return credited.updatedUser;
    });

    if (!userTx.committed || !settledReceipt) {
      throw new Error("User credit transaction failed to commit.");
    }

    // 3. Persist normalized ledger entry & mark order paid
    const updates = {};
    updates[`payment_logs/${userId}/${paymentId}`] = settledReceipt;
    if (orderId) {
      updates[`payment_orders/${orderId}/status`] = "paid";
      updates[`payment_orders/${orderId}/paymentId`] = paymentId;
      updates[`payment_orders/${orderId}/paidAt`] = nowIso;
    }
    await adminDb.ref().update(updates);

    // 4. Bust cached creator plan & admin overview immediately
    invalidateServerExamCache(`creator_plan:${userId}`);
    invalidateServerExamCache("admin_");

    return {
      ok: true,
      alreadyProcessed: false,
      receipt: settledReceipt,
      tokenState: settledTokenState,
    };
  } catch (err) {
    // Release claim only if credit failed before commit so webhook/retry can heal
    await claimRef.remove().catch(() => {});
    throw err;
  }
}
