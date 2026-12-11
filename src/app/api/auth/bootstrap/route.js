// src/app/api/auth/bootstrap/route.js
/**
 * Server-Authoritative Identity Provisioning, Onboarding Lock & Account Deletion API.
 * Fixes race conditions between auth listeners and popup flows, guarantees collision-safe
 * examinerId issuance, enforces email verification & revocation, and hides blacklist emails.
 */
import { NextResponse } from "next/server";
import { adminDb, adminAuth } from "../../../../lib/firebaseAdmin";
import { isValidFirebaseKey } from "../../../../lib/securityValidators";
import {
  makeEmailBlacklistKeys,
  sanitizeIntendedRole,
  generateUniqueExaminerId,
  buildServerUserRecord,
  normalizeRollNo,
  SlidingWindowRateLimiter,
} from "../../../../lib/authBootstrapEngine";
import { extractClientIp } from "../../../../lib/authGuard";
import { resolveExaminerTokenState } from "../../../../lib/billingEngine";
import { normalizeFollowedIds } from "../../../../lib/adminEngine";
import { invalidateEducatorFollowerCache } from "../../../../lib/followerEngine";

export const dynamic = "force-dynamic";

const bootstrapRateLimiter = new SlidingWindowRateLimiter({ maxKeys: 4096 });

async function loadExistingExaminerIds() {
  const snap = await adminDb
    .ref("users")
    .orderByChild("role")
    .equalTo("examiner")
    .once("value");
  const ids = new Set();
  if (snap.exists()) {
    for (const u of Object.values(snap.val() || {})) {
      if (u?.examinerId) ids.add(String(u.examinerId));
    }
  }
  return ids;
}

async function checkEmailBlacklist(email) {
  const keys = makeEmailBlacklistKeys(email);
  if (keys.length === 0) return false;
  const snaps = await Promise.all(
    keys.map((k) => adminDb.ref(`claimed_free_tokens/${k}`).once("value")),
  );
  return snaps.some((s) => s.exists());
}

function toClientSafeProfile(userData, decodedToken) {
  const tokenState = resolveExaminerTokenState(userData);
  return {
    uid: userData.uid || decodedToken.uid,
    email: userData.email || decodedToken.email || null,
    photoURL: decodedToken.picture || null,
    displayName:
      userData.legalName ||
      userData.name ||
      decodedToken.name ||
      (decodedToken.email ? decodedToken.email.split("@")[0] : "User"),
    role: userData.role || "student",
    profileLocked: Boolean(userData.profileLocked),
    rollNo: userData.rollNo || null,
    examinerId: userData.examinerId || null,
    college: userData.college || "",
    available_quota: tokenState.totalTokens,
    free_tokens: tokenState.freeTokens,
    premium_tokens: tokenState.premiumTokens,
    is_unlimited: tokenState.isUnlimited,
    unlimited_expiry_date: userData.unlimited_expiry_date || null,
    plan: tokenState.isUnlimited ? "unlimited" : userData.plan || "free",
  };
}

export async function POST(req) {
  try {
    if (!adminAuth || !adminDb) {
      return NextResponse.json(
        { success: false, message: "Authentication service unavailable." },
        { status: 500 },
      );
    }

    const authHeader = req.headers.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json(
        { success: false, message: "Unauthorized: Missing token." },
        { status: 401 },
      );
    }

    const token = authHeader.split("Bearer ")[1]?.trim();
    if (!token) {
      return NextResponse.json(
        { success: false, message: "Unauthorized: Empty token." },
        { status: 401 },
      );
    }

    let decodedToken;
    try {
      decodedToken = await adminAuth.verifyIdToken(token, true);
    } catch (err) {
      const revoked =
        err?.code === "auth/id-token-revoked" ||
        err?.code === "auth/user-disabled";
      return NextResponse.json(
        {
          success: false,
          code: revoked ? "ACCOUNT_REVOKED" : "INVALID_TOKEN",
          message: revoked
            ? "Account access has been suspended or revoked."
            : "Unauthorized: Invalid or expired token.",
        },
        { status: revoked ? 403 : 401 },
      );
    }

    const uid = decodedToken.uid;
    if (!uid || !isValidFirebaseKey(uid)) {
      return NextResponse.json(
        { success: false, message: "Invalid account identity." },
        { status: 400 },
      );
    }

    const clientIp = extractClientIp(req);
    const rateCheck = bootstrapRateLimiter.consume(`boot:${uid}:${clientIp}`, {
      maxRequests: 45,
      windowMs: 60_000,
    });
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          code: "RATE_LIMITED",
          message: `Too many authentication requests. Retry in ${rateCheck.retryAfterSec}s.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateCheck.retryAfterSec) },
        },
      );
    }

    if (decodedToken.firebase?.sign_in_provider === "anonymous") {
      return NextResponse.json(
        { success: false, message: "Anonymous users cannot bootstrap accounts." },
        { status: 403 },
      );
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "ensure").trim();
    const email = String(decodedToken.email || "").trim().toLowerCase();
    const isOfficialAccount = email.endsWith("@examitop.in");
    const isPasswordProvider =
      decodedToken.firebase?.sign_in_provider === "password";

    // Strict registration-only pre-verification provisioning (never returns active session)
    if (action === "register_profile") {
      if (isOfficialAccount) {
        return NextResponse.json(
          { success: false, message: "Restricted email domain cannot be registered publicly." },
          { status: 403 },
        );
      }

      const regRef = adminDb.ref(`users/${uid}`);
      const preSnap = await regRef.once("value");
      if (preSnap.exists()) {
        return NextResponse.json(
          { success: false, code: "ALREADY_REGISTERED", message: "Account profile already provisioned." },
          { status: 409 },
        );
      }

      const regRole = sanitizeIntendedRole(body?.intendedRole);
      const regName = String(body?.displayName || decodedToken.name || "").trim();
      const regCollege = String(body?.college || "").trim();
      const regRoll = normalizeRollNo(body?.rollNo || "");

      if (regName.length < 2 || regName.length > 100) {
        return NextResponse.json(
          { success: false, message: "Full Legal Name (2-100 chars) is required." },
          { status: 400 },
        );
      }
      if (regRole === "examiner" && (regCollege.length < 2 || regCollege.length > 120)) {
        return NextResponse.json(
          { success: false, message: "Coaching / Institution name (2-120 chars) is required for Examiners." },
          { status: 400 },
        );
      }
      if (regRole === "student" && (regRoll.length < 2 || regRoll.length > 40)) {
        return NextResponse.json(
          { success: false, message: "Roll Number / Student ID (2-40 chars) is required for Students." },
          { status: 400 },
        );
      }

      const [hasClaimed, existingExaminerIds] = await Promise.all([
        checkEmailBlacklist(email),
        regRole === "examiner" ? loadExistingExaminerIds() : Promise.resolve(new Set()),
      ]);

      const newRecord = buildServerUserRecord({
        uid,
        email,
        displayName: regName,
        intendedRole: regRole,
        hasClaimedFreeTokens: hasClaimed,
        college: regCollege,
        rollNo: regRoll,
        lockProfileImmediately: true,
        existingExaminerIds,
      });

      const txRes = await regRef.transaction((cur) => {
        if (cur) return cur;
        return newRecord;
      });
      if (!txRes.committed) {
        return NextResponse.json(
          { success: false, code: "ALREADY_REGISTERED", message: "Account profile already exists." },
          { status: 409 },
        );
      }

      return NextResponse.json({
        success: true,
        awaitingVerification: true,
      });
    }

    if (isPasswordProvider && !decodedToken.email_verified && !isOfficialAccount) {
      return NextResponse.json(
        {
          success: false,
          code: "EMAIL_NOT_VERIFIED",
          message: "Please verify your email address before activating your profile.",
        },
        { status: 403 },
      );
    }

    const userRef = adminDb.ref(`users/${uid}`);

    // --- ACCOUNT SELF-DELETION (Server-Authoritative Cleanup + Blacklist) ---
    if (action === "delete_account") {
      const existingSnap = await userRef.once("value");
      const existingVal = existingSnap.exists() ? existingSnap.val() || {} : {};
      if (existingVal.isBlocked === true) {
        return NextResponse.json(
          {
            success: false,
            code: "ACCOUNT_SUSPENDED",
            message: "Suspended accounts cannot self-delete.",
          },
          { status: 403 },
        );
      }

      const targetEmail = email || existingVal.email || "";
      const blacklistKeys = makeEmailBlacklistKeys(targetEmail);
      const followedEntries = normalizeFollowedIds(existingVal.followed);

      const updates = {};
      for (const k of blacklistKeys) {
        updates[`claimed_free_tokens/${k}`] = true;
      }
      updates[`users/${uid}`] = null;

      await adminDb.ref().update(updates);

      // Cleanly decrement followerCount for UID-referenced educators
      await Promise.all(
        followedEntries
          .filter((id) => id && !String(id).toUpperCase().startsWith("EXT-") && isValidFirebaseKey(String(id)))
          .slice(0, 50)
          .map(async (eduUid) => {
            await adminDb
              .ref(`users/${eduUid}/followerCount`)
              .transaction((cur) =>
                typeof cur === "number" ? Math.max(0, cur - 1) : cur,
              )
              .catch(() => {});
            invalidateEducatorFollowerCache(eduUid);
          }),
      );

      await adminAuth.revokeRefreshTokens(uid).catch(() => {});
      await adminAuth.deleteUser(uid);

      return NextResponse.json({
        success: true,
        message: "Account permanently deleted.",
      });
    }

    const existingSnap = await userRef.once("value");
    if (existingSnap.exists()) {
      const existingData = existingSnap.val() || {};
      if (existingData.isBlocked === true) {
        return NextResponse.json(
          {
            success: false,
            code: "ACCOUNT_SUSPENDED",
            message: "This account has been suspended by an administrator.",
          },
          { status: 403 },
        );
      }

      // Lock onboarding profile atomically (and prevent re-unlock or overwrite)
      if (action === "lock_profile") {
        if (existingData.profileLocked) {
          return NextResponse.json(
            {
              success: false,
              code: "ALREADY_LOCKED",
              message: "Profile identity is already permanently locked.",
            },
            { status: 409 },
          );
        }

        const legalName = String(body?.legalName || "").trim();
        const identifier = String(body?.identifier || "").trim();
        if (legalName.length < 2 || legalName.length > 100) {
          return NextResponse.json(
            { success: false, message: "Official full name (2-100 chars) is required." },
            { status: 400 },
          );
        }

        const role = existingData.role || "student";
        if (role === "examiner" && (identifier.length < 2 || identifier.length > 120)) {
          return NextResponse.json(
            { success: false, message: "Institution / College name is required for Examiners." },
            { status: 400 },
          );
        }
        if (role === "student" && (identifier.length < 2 || identifier.length > 40)) {
          return NextResponse.json(
            { success: false, message: "Roll Number / Student ID (2-40 chars) is required for Students." },
            { status: 400 },
          );
        }

        const patch = {
          legalName,
          name: existingData.name || legalName,
          profileLocked: true,
        };

        if (role === "student") {
          patch.rollNo = identifier.toUpperCase().slice(0, 40);
        } else if (role === "examiner") {
          patch.college = identifier.slice(0, 120);
          if (!existingData.examinerId) {
            const existingIds = await loadExistingExaminerIds();
            patch.examinerId = generateUniqueExaminerId(existingIds);
          }
        }

        await userRef.update(patch);
        const refreshed = (await userRef.once("value")).val() || {
          ...existingData,
          ...patch,
        };
        return NextResponse.json({
          success: true,
          profile: toClientSafeProfile(refreshed, decodedToken),
        });
      }

      // Safety backfill: legacy manual-email examiners missing an examinerId
      if (existingData.role === "examiner" && !existingData.examinerId) {
        const existingIds = await loadExistingExaminerIds();
        const generatedId = generateUniqueExaminerId(existingIds);
        await userRef.update({ examinerId: generatedId });
        existingData.examinerId = generatedId;
      }

      return NextResponse.json({
        success: true,
        profile: toClientSafeProfile(existingData, decodedToken),
      });
    }

    // --- BRAND NEW USER ATOMIC PROVISIONING (Eliminates Popup/AuthState Race) ---
    const intendedRole = sanitizeIntendedRole(body?.intendedRole);
    const hasClaimed = await checkEmailBlacklist(email);
    const existingExaminerIds =
      intendedRole === "examiner" ? await loadExistingExaminerIds() : new Set();

    const candidateRecord = buildServerUserRecord({
      uid,
      email,
      displayName: body?.displayName || decodedToken.name || "",
      intendedRole,
      hasClaimedFreeTokens: hasClaimed,
      college: body?.college || "",
      rollNo: body?.rollNo || "",
      lockProfileImmediately: Boolean(body?.lockProfileImmediately),
      existingExaminerIds,
    });

    const txResult = await userRef.transaction((currentData) => {
      if (currentData) return currentData; // Never overwrite concurrent creator
      return candidateRecord;
    });

    const finalRecord = txResult.snapshot?.val() || candidateRecord;
    return NextResponse.json({
      success: true,
      created: Boolean(txResult.committed),
      profile: toClientSafeProfile(finalRecord, decodedToken),
    });
  } catch (error) {
    console.error("Auth bootstrap error:", error);
    return NextResponse.json(
      { success: false, message: "Authentication bootstrap server error." },
      { status: 500 },
    );
  }
}
