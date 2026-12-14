// src/app/api/admin/users/upgrade/route.js
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  verifyAdminCaller,
  writeAdminAuditLog,
  isValidFirebaseKey,
} from "@/lib/authGuard";
import { invalidateServerExamCache } from "@/lib/serverExamCache";
import { resolveTokenBuckets } from "@/lib/adminEngine";
import {
  resolveExaminerTokenState,
  isUnlimitedPlanActive,
} from "@/lib/billingEngine";

function generateTxnId() {
  return (
    "TXN" +
    Date.now().toString().slice(-6) +
    Math.random().toString(36).substring(2, 6).toUpperCase()
  );
}

export async function POST(req) {
  try {
    const authCheck = await verifyAdminCaller(req);
    if (!authCheck.authorized) {
      return NextResponse.json(
        { error: authCheck.message },
        { status: authCheck.status || 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const targetUid = String(body.targetUid || "").trim();
    const mode = String(body.mode || "grant_tokens").trim();
    const amountRaw = Number(body.amount || 0);
    const planLabel = String(body.planName || "").trim().slice(0, 80);
    const note = String(body.note || "").trim().slice(0, 160);

    if (!isValidFirebaseKey(targetUid)) {
      return NextResponse.json({ error: "Invalid user UID." }, { status: 400 });
    }

    if (!["grant_tokens", "set_unlimited", "revoke_unlimited"].includes(mode)) {
      return NextResponse.json({ error: "Invalid upgrade mode." }, { status: 400 });
    }

    if (
      mode === "grant_tokens" &&
      (!Number.isFinite(amountRaw) || amountRaw === 0 || Math.abs(amountRaw) > 100000)
    ) {
      return NextResponse.json(
        { error: "Token delta must be a non-zero integer within ±100,000." },
        { status: 400 }
      );
    }

    const delta = Math.trunc(amountRaw);
    const userRef = adminDb.ref(`users/${targetUid}`);
    let targetEmail = "";
    let auditSummary = "";

    const txResult = await userRef.transaction((current) => {
      if (!current || typeof current !== "object") return current;
      targetEmail = String(current.email || targetUid);
      const history = Array.isArray(current.billingHistory)
        ? current.billingHistory.slice(0, 79)
        : [];
      const nowIso = new Date().toISOString();
      const buckets = resolveTokenBuckets(current);
      const txnId = generateTxnId();

      if (mode === "set_unlimited") {
        const expiry = new Date();
        expiry.setFullYear(expiry.getFullYear() + 1);
        const expiryIso = expiry.toISOString();
        const plan = planLabel || "1 Year Unlimited PRO (Admin Override)";
        auditSummary = `Enabled 1-Year Unlimited Plan for ${targetEmail} (${txnId})`;

        history.unshift({
          txnId,
          amount: 199,
          date: nowIso,
          plan,
          tokensAdded: 0,
          type: "Subscription",
          source: "Admin Override",
          note: note || "Admin 1-Year PRO override",
          adminUid: authCheck.callerUid,
        });

        return {
          ...current,
          isUnlimited: true,
          is_unlimited: true,
          unlimited_expiry_date: expiryIso,
          last_upgrade_date: nowIso,
          last_upgrade_plan: plan,
          billingHistory: history,
          updatedAt: nowIso,
        };
      }

      if (mode === "revoke_unlimited") {
        const plan = planLabel || "Unlimited Access Revoked";
        auditSummary = `Revoked Unlimited Plan for ${targetEmail} (${txnId})`;

        history.unshift({
          txnId,
          amount: 0,
          date: nowIso,
          plan,
          tokensAdded: 0,
          type: "Revoke",
          source: "Admin Override",
          note: note || "Admin downgrade",
          adminUid: authCheck.callerUid,
        });

        return {
          ...current,
          isUnlimited: false,
          is_unlimited: false,
          unlimited_expiry_date: null,
          last_upgrade_date: nowIso,
          last_upgrade_plan: plan,
          billingHistory: history,
          updatedAt: nowIso,
        };
      }

      // Token credit/debit keeping free_tokens + premium_tokens + available_quota synced
      const tokenState = resolveExaminerTokenState(current);
      let nextFree = tokenState.freeTokens;
      let nextPremium = tokenState.premiumTokens + delta;
      if (nextPremium < 0) {
        nextFree = Math.max(0, nextFree + nextPremium);
        nextPremium = 0;
      }
      const nextQuota = nextFree + nextPremium;
      const estimatedAmt = delta > 0 ? delta * 5 : 0;
      const plan =
        planLabel ||
        (delta >= 0
          ? `Token Credit (+${delta})`
          : `Token Debit (${delta})`);
      auditSummary = `${delta >= 0 ? "Added" : "Deducted"} ${Math.abs(delta)} tokens for ${targetEmail} (${txnId}, balance=${nextQuota})`;

      history.unshift({
        txnId,
        amount: estimatedAmt,
        date: nowIso,
        plan,
        tokensAdded: delta,
        type: "Tokens",
        source: "Admin Override",
        balanceAfter: nextQuota,
        note: note || "Admin quota adjustment",
        adminUid: authCheck.callerUid,
      });

      const existingUnlimited = isUnlimitedPlanActive(current);

      return {
        ...current,
        free_tokens: nextFree,
        premium_tokens: nextPremium,
        available_quota: nextQuota,
        isUnlimited: existingUnlimited.active,
        is_unlimited: existingUnlimited.active,
        ...(existingUnlimited.expired ? { unlimited_expiry_date: null } : {}),
        last_upgrade_date: nowIso,
        last_upgrade_plan: plan,
        billingHistory: history,
        updatedAt: nowIso,
      };
    });

    if (!txResult.committed || !txResult.snapshot.exists()) {
      return NextResponse.json(
        { error: "Target user profile not found." },
        { status: 404 }
      );
    }

    invalidateServerExamCache("admin_");
    invalidateServerExamCache(`creator_plan:${targetUid}`);

    await writeAdminAuditLog({
      adminUid: authCheck.callerUid,
      adminEmail: authCheck.email,
      action: `BILLING_${mode.toUpperCase()}`,
      targetId: targetUid,
      summary: auditSummary,
    });

    const updated = txResult.snapshot.val();
    return NextResponse.json({
      success: true,
      free_tokens: updated.free_tokens,
      premium_tokens: updated.premium_tokens,
      available_quota: updated.available_quota,
      isUnlimited: Boolean(updated.isUnlimited || updated.is_unlimited),
      unlimited_expiry_date: updated.unlimited_expiry_date || null,
      billingHistory: updated.billingHistory || [],
    });
  } catch (error) {
    console.error("Admin users upgrade API error:", error);
    return NextResponse.json(
      { error: "Failed to update user quota or plan." },
      { status: 500 }
    );
  }
}
