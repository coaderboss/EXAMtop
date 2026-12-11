// src/lib/billingEngine.js
/**
 * Pure Isomorphic Payment, Dual-Token Bucket, Plan Expiry & Free-Tier Cap Engine
 * Single source of truth shared across Pricing UI, Razorpay Checkout/Verify/Webhook,
 * Test Creation Quota Deduction, Admin Upgrades, and 10-Student Free-Tier Bouncer.
 */

export const FREE_TIER_DEFAULT_TOKENS = 3;
export const FREE_TIER_MAX_STUDENTS = 10;
export const FREE_TIER_LIMIT_MESSAGE =
  "This exam is on the Examiner's Free Tier (maximum 10 students). Please contact your Examiner to unlock additional student seats.";

const DAY_MS = 86_400_000;
const MAX_BILLING_HISTORY = 100;

export const PRICING_PLANS = {
  starter_pack: {
    id: "starter_pack",
    name: "Starter Pack",
    amountInr: 49,
    amountPaise: 4900,
    tokens: 10,
    isUnlimited: false,
    validityDays: null,
    badge: "Starter",
    tagline: "10 Premium Test Tokens • Unlimited students per exam",
  },
  growth_pack: {
    id: "growth_pack",
    name: "Growth Pack",
    amountInr: 99,
    amountPaise: 9900,
    tokens: 24,
    isUnlimited: false,
    validityDays: null,
    badge: "Most Popular",
    tagline: "24 Premium Test Tokens • Best value for coaching centers",
  },
  unlimited_vip: {
    id: "unlimited_vip",
    name: "1 Month Unlimited PRO",
    amountInr: 199,
    amountPaise: 19900,
    tokens: 0,
    isUnlimited: true,
    validityDays: 30,
    badge: "Monthly PRO",
    tagline: "Unlimited tests & unlimited student intakes for 30 days",
  },
};

export function getPricingPlan(planId) {
  const clean = String(planId || "").trim();
  return Object.prototype.hasOwnProperty.call(PRICING_PLANS, clean)
    ? PRICING_PLANS[clean]
    : null;
}

/**
 * Checks whether an Unlimited PRO subscription is currently active (enforcing expiry timestamp).
 */
export function isUnlimitedPlanActive(userData, nowMs = Date.now()) {
  if (!userData || typeof userData !== "object") {
    return { active: false, expired: false, expiryMs: null };
  }

  const flagged = Boolean(
    userData.is_unlimited === true ||
      userData.isUnlimited === true ||
      userData.plan === "unlimited",
  );
  if (!flagged) {
    return { active: false, expired: false, expiryMs: null };
  }

  const rawExpiry = userData.unlimited_expiry_date;
  if (!rawExpiry) {
    // Legacy/Admin lifetime override without explicit expiry date
    return { active: true, expired: false, expiryMs: null };
  }

  const expiryMs =
    typeof rawExpiry === "number"
      ? rawExpiry
      : Date.parse(String(rawExpiry).trim());

  if (!Number.isFinite(expiryMs) || expiryMs <= 0) {
    return { active: true, expired: false, expiryMs: null };
  }

  if (nowMs >= expiryMs) {
    return { active: false, expired: true, expiryMs };
  }

  return { active: true, expired: false, expiryMs };
}

/**
 * Resolves exact Free vs Premium token buckets without ever spilling purchased tokens into `free_tokens`.
 */
export function resolveExaminerTokenState(userData, nowMs = Date.now()) {
  if (!userData || typeof userData !== "object") {
    return {
      freeTokens: 0,
      premiumTokens: 0,
      totalTokens: 0,
      isUnlimited: false,
      unlimitedExpired: false,
      unlimitedExpiryDate: null,
      daysRemaining: 0,
    };
  }

  const hasBuckets =
    userData.free_tokens !== undefined || userData.premium_tokens !== undefined;

  let freeTokens = 0;
  let premiumTokens = 0;

  if (hasBuckets) {
    freeTokens = Math.max(0, Math.floor(Number(userData.free_tokens ?? 0) || 0));
    premiumTokens = Math.max(
      0,
      Math.floor(Number(userData.premium_tokens ?? 0) || 0),
    );
  } else {
    const legacy = Math.max(
      0,
      Math.floor(Number(userData.available_quota ?? 0) || 0),
    );
    freeTokens = Math.min(FREE_TIER_DEFAULT_TOKENS, legacy);
    premiumTokens = Math.max(0, legacy - FREE_TIER_DEFAULT_TOKENS);
  }

  const totalTokens = freeTokens + premiumTokens;
  const unlimited = isUnlimitedPlanActive(userData, nowMs);
  const daysRemaining =
    unlimited.active && unlimited.expiryMs
      ? Math.max(1, Math.ceil((unlimited.expiryMs - nowMs) / DAY_MS))
      : 0;

  return {
    freeTokens,
    premiumTokens,
    totalTokens,
    isUnlimited: unlimited.active,
    unlimitedExpired: unlimited.expired,
    unlimitedExpiryDate: userData.unlimited_expiry_date || null,
    daysRemaining,
  };
}

/**
 * Credits a verified purchased plan 100% into `premium_tokens` (never splits into `free_tokens`),
 * or activates/extends a 30-day (1 Month) Unlimited PRO subscription.
 */
export function creditPurchasedPlanToUser(
  userData,
  {
    planId,
    paymentId,
    orderId = "",
    receiptNo = "",
    source = "Razorpay Gateway",
    nowMs = Date.now(),
  },
) {
  const plan = getPricingPlan(planId);
  if (!plan) {
    throw new Error(`Unknown pricing plan: ${planId}`);
  }

  const base = userData && typeof userData === "object" ? { ...userData } : {};
  const state = resolveExaminerTokenState(base, nowMs);
  const nowIso = new Date(nowMs).toISOString();

  // Keep existing free tokens strictly untouched; zero legacy spillovers
  const nextFree = state.freeTokens;
  let nextPremium = state.premiumTokens;
  let nextIsUnlimited = state.isUnlimited;
  let nextExpiryDate = state.unlimitedExpired
    ? null
    : base.unlimited_expiry_date || null;

  if (plan.isUnlimited) {
    const baseMs =
      state.isUnlimited &&
      nextExpiryDate &&
      Date.parse(nextExpiryDate) > nowMs
        ? Date.parse(nextExpiryDate)
        : nowMs;
    nextExpiryDate = new Date(
      baseMs + (plan.validityDays || 30) * DAY_MS,
    ).toISOString();
    nextIsUnlimited = true;
  } else {
    nextPremium = state.premiumTokens + plan.tokens;
  }

  const nextTotal = nextFree + nextPremium;
  const finalReceiptNo =
    String(receiptNo || "").trim() ||
    `EXM-${nowMs.toString().slice(-6)}-${String(paymentId || "").slice(-4).toUpperCase()}`;

  const receiptRecord = {
    receiptNo: finalReceiptNo,
    txnId: String(paymentId || ""),
    paymentId: String(paymentId || ""),
    orderId: String(orderId || ""),
    date: nowIso,
    planId: plan.id,
    plan: plan.name,
    amount: plan.amountInr,
    currency: "INR",
    tokensAdded: plan.tokens,
    tokenBucket: plan.isUnlimited ? "subscription" : "premium",
    type: plan.isUnlimited ? "Subscription" : "Tokens",
    source,
    status: "paid",
    freeAfter: nextFree,
    premiumAfter: nextPremium,
    balanceAfter: nextTotal,
    validUntil: plan.isUnlimited ? nextExpiryDate : null,
  };

  const existingHistory = Array.isArray(base.billingHistory)
    ? base.billingHistory.filter(Boolean)
    : [];

  const updatedUser = {
    ...base,
    free_tokens: nextFree,
    premium_tokens: nextPremium,
    available_quota: nextTotal,
    is_unlimited: nextIsUnlimited,
    isUnlimited: nextIsUnlimited,
    unlimited_expiry_date: nextExpiryDate,
    last_upgrade_date: nowIso,
    last_upgrade_plan: plan.name,
    billingHistory: [receiptRecord, ...existingHistory].slice(
      0,
      MAX_BILLING_HISTORY,
    ),
    updatedAt: nowIso,
  };

  return {
    updatedUser,
    receiptRecord,
    tokenState: resolveExaminerTokenState(updatedUser, nowMs),
  };
}

/**
 * Deducts 1 test creation token atomically (`premium` prioritized over `free`), respecting PRO expiry.
 */
export function deductTestQuotaToken(userData, nowMs = Date.now()) {
  if (!userData || typeof userData !== "object") {
    return { ok: false, error: "Examiner profile not found." };
  }

  const state = resolveExaminerTokenState(userData, nowMs);
  if (state.isUnlimited) {
    return {
      ok: true,
      tokenType: "unlimited",
      updatedUser: {
        ...userData,
        isUnlimited: true,
        is_unlimited: true,
      },
    };
  }

  // Expire stale unlimited flags automatically if expired
  const nextBase = {
    ...userData,
    isUnlimited: false,
    is_unlimited: false,
    ...(state.unlimitedExpired ? { unlimited_expiry_date: null } : {}),
  };

  if (state.premiumTokens > 0) {
    const nextPremium = state.premiumTokens - 1;
    const nextFree = state.freeTokens;
    return {
      ok: true,
      tokenType: "premium",
      updatedUser: {
        ...nextBase,
        free_tokens: nextFree,
        premium_tokens: nextPremium,
        available_quota: nextFree + nextPremium,
        last_deducted_type: "premium",
      },
    };
  }

  if (state.freeTokens > 0) {
    const nextFree = state.freeTokens - 1;
    const nextPremium = state.premiumTokens;
    return {
      ok: true,
      tokenType: "free",
      updatedUser: {
        ...nextBase,
        free_tokens: nextFree,
        premium_tokens: nextPremium,
        available_quota: nextFree + nextPremium,
        last_deducted_type: "free",
      },
    };
  }

  return {
    ok: false,
    error: "Limit Exceeded. Zero tokens available.",
  };
}

/**
 * Pure server/client Free-Tier Capacity Bouncer (max 10 candidates on free-token exams).
 */
export function evaluateFreeTierCapacity({
  testMeta,
  submittedCount = 0,
  sessionUids = [],
  callerUid = "",
  creatorIsUnlimited = false,
  isCreator = false,
}) {
  if (isCreator || creatorIsUnlimited) {
    return { allowed: true, isFreeTest: false, occupied: 0, limit: null };
  }

  const isFreeTest = !testMeta?.tokenType || testMeta.tokenType === "free";
  if (!isFreeTest) {
    return { allowed: true, isFreeTest: false, occupied: 0, limit: null };
  }

  const creatorUid = String(testMeta?.creatorUid || "").trim();
  const distinctSessionSet = new Set();
  for (let i = 0; i < sessionUids.length; i += 1) {
    const u = String(sessionUids[i] || "").trim();
    if (u && u !== creatorUid) distinctSessionSet.add(u);
  }

  // Returning candidate already holding an active exam session keeps their seat
  if (callerUid && distinctSessionSet.has(String(callerUid))) {
    return {
      allowed: true,
      isFreeTest: true,
      occupied: Math.max(0, Number(submittedCount) || 0) + distinctSessionSet.size,
      limit: FREE_TIER_MAX_STUDENTS,
    };
  }

  // Distinct active sessions (unsubmitted) + finalized submissions = true occupied seats
  const occupied =
    Math.max(0, Number(submittedCount) || 0) + distinctSessionSet.size;

  if (occupied >= FREE_TIER_MAX_STUDENTS) {
    return {
      allowed: false,
      isFreeTest: true,
      occupied,
      limit: FREE_TIER_MAX_STUDENTS,
      message: FREE_TIER_LIMIT_MESSAGE,
    };
  }

  return {
    allowed: true,
    isFreeTest: true,
    occupied,
    limit: FREE_TIER_MAX_STUDENTS,
  };
}

/**
 * Pure deterministic atomic state-machine transition for the 10-seat Free-Tier Turnstile (`free_tier_seats/${testId}`).
 * Enforces BOTH Door 1 ("entry") and Door 2 ("submit") inside a single O(1) serialized RTDB transaction.
 */
export function applyTurnstileSeatTransition(
  currentLedger,
  {
    callerUid,
    mode = "entry",
    seedCount = 0,
    nowMs = Date.now(),
    limit = FREE_TIER_MAX_STUDENTS,
  } = {},
) {
  const cleanUid = String(callerUid || "").trim();
  if (!cleanUid) {
    return { action: "abort_invalid", count: 0, submittedCount: 0, ledger: null };
  }

  const baseLedger =
    currentLedger && typeof currentLedger === "object" ? currentLedger : null;
  const seats =
    baseLedger?.seats && typeof baseLedger.seats === "object"
      ? { ...baseLedger.seats }
      : {};
  const submitted =
    baseLedger?.submitted && typeof baseLedger.submitted === "object"
      ? { ...baseLedger.submitted }
      : {};

  const safeSeed = Math.max(0, Math.floor(Number(seedCount) || 0));
  const entryCount = baseLedger
    ? Math.max(
        Math.floor(Number(baseLedger.count || 0)),
        Object.keys(seats).length,
      )
    : safeSeed;
  const subCount = baseLedger
    ? Math.max(
        Math.floor(Number(baseLedger.submittedCount || 0)),
        Object.keys(submitted).length,
      )
    : safeSeed;

  const hasEntrySeat = Boolean(seats[cleanUid]);
  const hasSubmittedSeat = Boolean(submitted[cleanUid]);

  if (mode === "submit") {
    if (hasSubmittedSeat) {
      return {
        action: "idempotent",
        count: entryCount,
        submittedCount: subCount,
        ledger: baseLedger,
      };
    }

    // Reject if caller bypassed entry door AND 10 seats are already occupied or submitted
    if (!hasEntrySeat && (entryCount >= limit || subCount >= limit)) {
      return {
        action: "abort_full",
        count: entryCount,
        submittedCount: subCount,
        ledger: baseLedger,
      };
    }

    // Even if holding a stale entry seat, hard-cap submissions at limit
    if (subCount >= limit) {
      return {
        action: "abort_full",
        count: entryCount,
        submittedCount: subCount,
        ledger: baseLedger,
      };
    }

    if (!hasEntrySeat) {
      seats[cleanUid] = nowMs;
    }
    submitted[cleanUid] = nowMs;
    const nextEntryCount = hasEntrySeat ? entryCount : entryCount + 1;
    const nextSubCount = subCount + 1;

    return {
      action: "claim",
      count: nextEntryCount,
      submittedCount: nextSubCount,
      ledger: {
        count: nextEntryCount,
        submittedCount: nextSubCount,
        seats,
        submitted,
        updatedAt: nowMs,
      },
    };
  }

  // Default: mode === "entry"
  if (hasEntrySeat || hasSubmittedSeat) {
    return {
      action: "idempotent",
      count: entryCount,
      submittedCount: subCount,
      ledger: baseLedger,
    };
  }

  if (entryCount >= limit || subCount >= limit) {
    return {
      action: "abort_full",
      count: entryCount,
      submittedCount: subCount,
      ledger: baseLedger,
    };
  }

  seats[cleanUid] = nowMs;
  const nextCount = entryCount + 1;

  return {
    action: "claim",
    count: nextCount,
    submittedCount: subCount,
    ledger: {
      count: nextCount,
      submittedCount: subCount,
      seats,
      submitted,
      updatedAt: nowMs,
    },
  };
}

/**
 * Normalizes a billing log item across legacy & itemized Razorpay/Admin records.
 */
export function formatBillingLogEntry(raw, fallbackIdx = 0) {
  if (!raw || typeof raw !== "object") return null;

  const planName = String(raw.plan || "Plan Purchase").trim();
  const lowerPlan = planName.toLowerCase();
  const tokensAdded = Math.floor(Number(raw.tokensAdded) || 0);

  let amountInr = Number(raw.amount);
  if (!Number.isFinite(amountInr) || amountInr < 0) {
    if (lowerPlan.includes("starter") || tokensAdded === 10) amountInr = 49;
    else if (lowerPlan.includes("growth") || tokensAdded === 24 || tokensAdded === 30) amountInr = 99;
    else if (lowerPlan.includes("unlimited")) amountInr = 199;
    else amountInr = 0;
  }

  const txId = String(raw.paymentId || raw.txnId || `LOG-${fallbackIdx}`).trim();
  const receiptNo = String(raw.receiptNo || txId).trim();

  return {
    id: txId || `log_${fallbackIdx}`,
    receiptNo,
    txId,
    orderId: String(raw.orderId || "").trim(),
    date: raw.date || null,
    planId: raw.planId || null,
    plan: planName,
    amount: Math.round(amountInr),
    currency: String(raw.currency || "INR"),
    tokensAdded,
    tokenBucket:
      raw.tokenBucket ||
      (raw.type === "Subscription" ? "subscription" : "premium"),
    type: String(raw.type || "Tokens"),
    source: String(raw.source || "Razorpay Gateway"),
    status: String(raw.status || "paid"),
    freeAfter:
      raw.freeAfter !== undefined ? Number(raw.freeAfter) : null,
    premiumAfter:
      raw.premiumAfter !== undefined ? Number(raw.premiumAfter) : null,
    balanceAfter:
      raw.balanceAfter !== undefined ? Number(raw.balanceAfter) : null,
    validUntil: raw.validUntil || null,
    note: raw.note ? String(raw.note) : null,
  };
}
