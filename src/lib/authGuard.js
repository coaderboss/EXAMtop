// src/lib/authGuard.js
import { adminDb, adminAuth } from "./firebaseAdmin";
import { isValidFirebaseKey } from "./securityValidators";

export { isValidFirebaseKey };

/**
 * Validates the caller's identity via Firebase Admin verifyIdToken.
 *
 * @param {Request} req - The incoming Next.js Request
 * @returns {Promise<{ authorized: boolean, status?: number, message?: string, callerUid?: string, email?: string }>}
 */
export function extractClientIp(req) {
  const fwd = req?.headers?.get?.("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  return req?.headers?.get?.("x-real-ip")?.trim() || "unknown";
}

export async function verifyCaller(req) {
  if (!adminAuth) {
    return {
      authorized: false,
      status: 500,
      message: "Server authentication service unavailable.",
    };
  }

  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return {
      authorized: false,
      status: 401,
      message: "Unauthorized: Missing or invalid authorization token.",
    };
  }

  const token = authHeader.split("Bearer ")[1]?.trim();
  if (!token) {
    return {
      authorized: false,
      status: 401,
      message: "Unauthorized: Token empty.",
    };
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token, true);
    const email = decodedToken.email || null;
    const isOfficialAccount = Boolean(email && email.toLowerCase().endsWith("@examitop.in"));
    if (
      decodedToken.firebase?.sign_in_provider === "password" &&
      !decodedToken.email_verified &&
      !isOfficialAccount
    ) {
      return {
        authorized: false,
        status: 403,
        message: "Email verification required before accessing this resource.",
      };
    }

    if (
      adminDb &&
      decodedToken.firebase?.sign_in_provider !== "anonymous" &&
      isValidFirebaseKey(decodedToken.uid)
    ) {
      try {
        const blockedSnap = await adminDb
          .ref(`users/${decodedToken.uid}/isBlocked`)
          .once("value");
        if (blockedSnap.val() === true) {
          return {
            authorized: false,
            status: 403,
            message: "Forbidden: Account access has been suspended.",
          };
        }
      } catch (blockErr) {
        console.warn("Caller block-status check warning:", blockErr?.message || blockErr);
      }
    }

    return {
      authorized: true,
      callerUid: decodedToken.uid,
      email,
      isAnonymous: decodedToken.firebase?.sign_in_provider === "anonymous",
    };
  } catch (err) {
    const isRevoked =
      err?.code === "auth/id-token-revoked" ||
      err?.code === "auth/user-disabled";
    return {
      authorized: false,
      status: isRevoked ? 403 : 401,
      message: isRevoked
        ? "Account access has been suspended or revoked."
        : "Unauthorized: Invalid or expired token.",
    };
  }
}

/**
 * Validates that the request has a valid Bearer token and that the caller
 * is either an Admin or the creator/owner of the specified test.
 *
 * @param {Request} req - The incoming Next.js Request
 * @param {string} testId - The test ID (UUID or numeric ID)
 * @param {string} [legacyKey] - Optional legacy RTDB push key
 * @returns {Promise<{ authorized: boolean, status?: number, message?: string, callerUid?: string, isAdmin?: boolean }>}
 */
export async function verifyTestOwnerOrAdmin(req, testId, legacyKey) {
  if (!adminAuth || !adminDb) {
    return {
      authorized: false,
      status: 500,
      message: "Server authentication service unavailable.",
    };
  }

  const authCheck = await verifyCaller(req);
  if (!authCheck.authorized) return authCheck;
  const { callerUid } = authCheck;

  // 1. Check if caller is blocked or an Admin
  let isAdmin = false;
  try {
    const userSnap = await adminDb.ref(`users/${callerUid}`).once("value");
    if (userSnap.exists()) {
      const userData = userSnap.val() || {};
      if (userData.isBlocked === true) {
        return {
          authorized: false,
          status: 403,
          message: "Forbidden: Account access has been suspended.",
        };
      }
      if (userData.role === "admin") {
        isAdmin = true;
      }
    }
  } catch (e) {
    console.warn("User role lookup warning in authGuard:", e);
  }

  if (isAdmin) {
    return { authorized: true, callerUid, isAdmin: true };
  }

  // 2. Check if caller is the creator/owner of the test
  let isOwner = false;
  const targetTestId = testId || legacyKey;

  // A. Check in tests_metadata
  if (targetTestId) {
    try {
      const metaSnap = await adminDb
        .ref(`tests_metadata/${targetTestId}`)
        .once("value");
      if (metaSnap.exists()) {
        const meta = metaSnap.val();
        if (meta && (meta.creatorUid === callerUid || meta.uid === callerUid)) {
          isOwner = true;
        }
      }
    } catch (e) {
      console.warn("tests_metadata owner lookup warning in authGuard:", e);
    }
  }

  // B. Check in legacy tests node
  if (!isOwner) {
    const targetLegacy = legacyKey || testId;
    if (targetLegacy) {
      try {
        const legSnap = await adminDb
          .ref(`tests/${targetLegacy}`)
          .once("value");
        if (legSnap.exists()) {
          const leg = legSnap.val();
          if (leg && (leg.creatorUid === callerUid || leg.uid === callerUid)) {
            isOwner = true;
          }
        }
      } catch (e) {
        console.warn("legacy tests owner lookup warning in authGuard:", e);
      }
    }
  }

  // C. Query fallback in legacy tests node by id equal to string or number
  if (!isOwner && targetTestId) {
    try {
      let snapById = await adminDb
        .ref("tests")
        .orderByChild("id")
        .equalTo(String(targetTestId))
        .once("value");
      if (!snapById.exists() && !isNaN(Number(targetTestId))) {
        snapById = await adminDb
          .ref("tests")
          .orderByChild("id")
          .equalTo(Number(targetTestId))
          .once("value");
      }
      if (snapById.exists()) {
        const val = snapById.val();
        const leg = Object.values(val)[0];
        if (leg && (leg.creatorUid === callerUid || leg.uid === callerUid)) {
          isOwner = true;
        }
      }
    } catch (e) {
      console.warn("tests fallback query lookup warning in authGuard:", e);
    }
  }

  if (!isOwner) {
    return {
      authorized: false,
      status: 403,
      message: "Forbidden: You do not have permission to modify this test.",
    };
  }

  return { authorized: true, callerUid, isAdmin: false };
}

/**
 * Validates that the caller has a valid, non-revoked Firebase ID token
 * AND holds an active (unblocked) admin role in RTDB `users/${uid}`.
 */
export async function verifyAdminCaller(req) {
  const authCheck = await verifyCaller(req);
  if (!authCheck.authorized) return authCheck;

  if (!adminDb) {
    return {
      authorized: false,
      status: 500,
      message: "Database service unavailable.",
    };
  }

  const { callerUid } = authCheck;
  if (!isValidFirebaseKey(callerUid)) {
    return {
      authorized: false,
      status: 400,
      message: "Invalid caller identity.",
    };
  }

  const userSnap = await adminDb.ref(`users/${callerUid}`).once("value");
  if (!userSnap.exists()) {
    return {
      authorized: false,
      status: 403,
      message: "Forbidden: Admin profile not found.",
    };
  }

  const userData = userSnap.val() || {};
  if (userData.isBlocked === true) {
    return {
      authorized: false,
      status: 403,
      message: "Forbidden: Admin account is suspended.",
    };
  }

  if (userData.role !== "admin") {
    return {
      authorized: false,
      status: 403,
      message: "Forbidden: Root Administrator privileges required.",
    };
  }

  return {
    authorized: true,
    callerUid,
    email: authCheck.email || userData.email || null,
    adminName: userData.name || "Admin",
  };
}

/**
 * Appends an immutable audit trail entry under `admin_audit_logs`.
 * Failures are logged without failing the primary operation.
 */
export async function writeAdminAuditLog({
  adminUid,
  adminEmail = null,
  action,
  targetId = "",
  summary = "",
}) {
  if (!adminDb || !action) return;
  try {
    await adminDb.ref("admin_audit_logs").push({
      adminUid: String(adminUid || ""),
      adminEmail: adminEmail ? String(adminEmail) : null,
      action: String(action),
      targetId: String(targetId || ""),
      summary: String(summary || "").slice(0, 500),
      createdAt: new Date().toISOString(),
      timestamp: Date.now(),
    });
  } catch (err) {
    console.warn("writeAdminAuditLog warning:", err?.message || err);
  }
}
