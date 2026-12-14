// src/app/api/billing/summary/route.js
import { NextResponse } from "next/server";
import { adminDb } from "../../../../lib/firebaseAdmin";
import {
  verifyCaller,
  extractClientIp,
  isValidFirebaseKey,
} from "../../../../lib/authGuard";
import { SlidingWindowRateLimiter } from "../../../../lib/authBootstrapEngine";
import {
  resolveExaminerTokenState,
  formatBillingLogEntry,
  getPricingPlan,
} from "../../../../lib/billingEngine";
import {
  getRazorpayClient,
  ensureRazorpayPaymentCaptured,
  settleVerifiedPayment,
} from "../../../../lib/razorpayServer";

export const dynamic = "force-dynamic";

const billingSummaryLimiter = new SlidingWindowRateLimiter({ maxKeys: 2048 });
const RECOVERY_WINDOW_MS = 48 * 60 * 60 * 1000;

async function reconcilePendingOrders(callerUid) {
  const razorpay = getRazorpayClient();
  if (!razorpay || !adminDb) return 0;

  let recoveredCount = 0;
  try {
    const ordSnap = await adminDb
      .ref("payment_orders")
      .orderByChild("uid")
      .equalTo(callerUid)
      .limitToLast(25)
      .once("value");

    if (!ordSnap.exists()) return 0;

    const nowMs = Date.now();
    const candidates = Object.values(ordSnap.val() || {})
      .filter((ord) => {
        if (!ord || ord.status !== "created" || !ord.orderId) return false;
        const createdMs = Date.parse(ord.createdAt || "") || 0;
        return nowMs - createdMs <= RECOVERY_WINDOW_MS;
      })
      .sort(
        (a, b) =>
          (Date.parse(b.createdAt || "") || 0) -
          (Date.parse(a.createdAt || "") || 0),
      )
      .slice(0, 3);

    for (const ord of candidates) {
      try {
        const plan = getPricingPlan(ord.planId);
        if (!plan) continue;
        const paymentsResp = await razorpay.orders.fetchPayments(ord.orderId);
        const items = Array.isArray(paymentsResp?.items) ? paymentsResp.items : [];
        const candidatePayment = items.find(
          (p) =>
            p &&
            (p.status === "captured" || p.status === "authorized") &&
            Number(p.amount) === plan.amountPaise &&
            String(p.currency || "").toUpperCase() === "INR",
        );
        if (candidatePayment?.id && isValidFirebaseKey(candidatePayment.id)) {
          const capCheck = await ensureRazorpayPaymentCaptured(
            razorpay,
            candidatePayment,
            plan.amountPaise,
            "INR",
          );
          if (!capCheck.ok) continue;
          const settled = await settleVerifiedPayment({
            userId: callerUid,
            planId: plan.id,
            paymentId: candidatePayment.id,
            orderId: ord.orderId,
            source: "Auto Recovery Sync",
          });
          if (settled.ok && !settled.alreadyProcessed) {
            recoveredCount += 1;
          }
        }
      } catch {
        // Skip single order reconciliation error cleanly
      }
    }
  } catch {
    // Non-fatal reconciliation check
  }

  return recoveredCount;
}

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
    if (!isValidFirebaseKey(callerUid)) {
      return NextResponse.json(
        { success: false, error: "Invalid account identity." },
        { status: 400 },
      );
    }

    const rate = billingSummaryLimiter.consume(
      `bill_sum:${callerUid}:${extractClientIp(req)}`,
      { maxRequests: 45, windowMs: 60_000 },
    );
    if (!rate.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `Billing refresh rate limit reached. Retry in ${rate.retryAfterSec}s.`,
        },
        { status: 429 },
      );
    }

    const body = await req.json().catch(() => ({}));
    let recoveredCount = 0;
    if (body?.reconcilePending !== false) {
      recoveredCount = await reconcilePendingOrders(callerUid);
    }

    const [userSnap, logsSnap] = await Promise.all([
      adminDb.ref(`users/${callerUid}`).once("value"),
      adminDb
        .ref(`payment_logs/${callerUid}`)
        .once("value")
        .catch(() => null),
    ]);

    if (!userSnap.exists()) {
      return NextResponse.json(
        { success: false, error: "User profile not found." },
        { status: 404 },
      );
    }

    const userData = userSnap.val() || {};
    const tokenState = resolveExaminerTokenState(userData);

    // Merge itemized `payment_logs/${uid}` + `billingHistory` (deduplicated by paymentId/txnId)
    const logMap = new Map();
    const rawUserHistory = Array.isArray(userData.billingHistory)
      ? userData.billingHistory
      : [];
    rawUserHistory.forEach((item, idx) => {
      const normalized = formatBillingLogEntry(item, idx);
      if (normalized) logMap.set(normalized.txId, normalized);
    });

    if (logsSnap && logsSnap.exists()) {
      const rawLogs = logsSnap.val() || {};
      Object.values(rawLogs).forEach((item, idx) => {
        const normalized = formatBillingLogEntry(item, idx);
        if (normalized) logMap.set(normalized.txId, normalized);
      });
    }

    const logs = Array.from(logMap.values()).sort((a, b) => {
      const ta = Date.parse(a.date || "") || 0;
      const tb = Date.parse(b.date || "") || 0;
      return tb - ta;
    });

    return NextResponse.json({
      success: true,
      recoveredCount,
      tokenState,
      logs,
      profileMeta: {
        name: userData.legalName || userData.name || "Examiner",
        email: userData.email || "",
        examinerId: userData.examinerId || null,
      },
    });
  } catch (error) {
    console.error("Billing Summary API Error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load billing ledger." },
      { status: 500 },
    );
  }
}
