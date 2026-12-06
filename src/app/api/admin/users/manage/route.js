// src/app/api/admin/users/manage/route.js
import { NextResponse } from "next/server";
import { adminDb, adminAuth } from "@/lib/firebaseAdmin";
import {
  verifyAdminCaller,
  writeAdminAuditLog,
  isValidFirebaseKey,
} from "@/lib/authGuard";
import { invalidateServerExamCache } from "@/lib/serverExamCache";
import { normalizeFollowedIds } from "@/lib/adminEngine";
import {
  invalidateEducatorFollowerCache,
  reconcileEducatorFollowerCount,
} from "@/lib/followerEngine";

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
    const { action } = body || {};

    if (action === "disconnect_educator_follower") {
      const followerUid = String(body.followerUid || "").trim();
      const educatorUid = String(body.educatorUid || "").trim();
      const examinerId = body.examinerId ? String(body.examinerId).trim() : null;
      if (!isValidFirebaseKey(followerUid) || !isValidFirebaseKey(educatorUid)) {
        return NextResponse.json(
          { error: "Invalid follower or educator UID." },
          { status: 400 }
        );
      }

      const followedRef = adminDb.ref(`users/${followerUid}/followed`);
      const txRes = await followedRef.transaction((current) => {
        if (!current) return [];
        if (Array.isArray(current)) {
          return current.filter(
            (id) => id && id !== educatorUid && id !== examinerId
          );
        }
        if (typeof current === "object") {
          const next = { ...current };
          delete next[educatorUid];
          if (examinerId) delete next[examinerId];
          return next;
        }
        return current;
      });

      invalidateEducatorFollowerCache(educatorUid);
      const { followerCount } = await reconcileEducatorFollowerCount(educatorUid, {
        writeBackIfDrifted: true,
        bypassCache: true,
      });

      await writeAdminAuditLog({
        adminUid: authCheck.callerUid,
        adminEmail: authCheck.email,
        action: "DISCONNECT_RADAR_FOLLOWER",
        targetId: `${followerUid}->${educatorUid}`,
        summary: `Removed user ${followerUid} from educator ${educatorUid}'s Radar follower list (remaining=${followerCount})`,
      });

      return NextResponse.json({
        success: true,
        followed: txRes.snapshot?.val() || [],
        followerCount,
      });
    }

    if (action === "disconnect_radar") {
      const testId = String(body.testId || "").trim();
      const sessionId = String(body.sessionId || "").trim();
      if (!isValidFirebaseKey(testId) || !isValidFirebaseKey(sessionId)) {
        return NextResponse.json(
          { error: "Invalid live session coordinates." },
          { status: 400 }
        );
      }

      await adminDb.ref(`live_sessions/${testId}/${sessionId}`).remove();
      invalidateServerExamCache("admin_");
      await writeAdminAuditLog({
        adminUid: authCheck.callerUid,
        adminEmail: authCheck.email,
        action: "DISCONNECT_LIVE_SESSION",
        targetId: `${testId}/${sessionId}`,
        summary: `Disconnected live candidate session ${sessionId} from exam ${testId}`,
      });
      return NextResponse.json({ success: true });
    }

    const targetUid = String(body.targetUid || "").trim();
    if (!isValidFirebaseKey(targetUid)) {
      return NextResponse.json({ error: "Invalid user UID." }, { status: 400 });
    }

    const userSnap = await adminDb.ref(`users/${targetUid}`).once("value");
    if (!userSnap.exists() && action !== "delete_user") {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }
    const targetData = userSnap.val() || {};

    if (action === "change_role") {
      const nextRole = String(body.role || "").trim().toLowerCase();
      if (!["student", "examiner", "admin"].includes(nextRole)) {
        return NextResponse.json({ error: "Invalid role." }, { status: 400 });
      }
      if (targetUid === authCheck.callerUid && nextRole !== "admin") {
        return NextResponse.json(
          { error: "You cannot demote your own active Admin account." },
          { status: 400 }
        );
      }

      await adminDb.ref(`users/${targetUid}`).update({
        role: nextRole,
        updatedAt: new Date().toISOString(),
      });
      invalidateServerExamCache("admin_");

      await writeAdminAuditLog({
        adminUid: authCheck.callerUid,
        adminEmail: authCheck.email,
        action: "CHANGE_USER_ROLE",
        targetId: targetUid,
        summary: `Changed role for ${targetData.email || targetUid} from ${targetData.role || "unknown"} to ${nextRole}`,
      });

      return NextResponse.json({ success: true, role: nextRole });
    }

    if (action === "toggle_block") {
      if (targetUid === authCheck.callerUid) {
        return NextResponse.json(
          { error: "You cannot suspend your own Admin account." },
          { status: 400 }
        );
      }
      const nextBlocked =
        typeof body.isBlocked === "boolean"
          ? body.isBlocked
          : targetData.isBlocked !== true;

      await adminDb.ref(`users/${targetUid}`).update({
        isBlocked: nextBlocked,
        blockedAt: nextBlocked ? new Date().toISOString() : null,
        blockedBy: nextBlocked ? authCheck.callerUid : null,
      });
      invalidateServerExamCache("admin_");

      if (adminAuth) {
        try {
          await adminAuth.updateUser(targetUid, { disabled: nextBlocked });
          if (nextBlocked) {
            await adminAuth.revokeRefreshTokens(targetUid);
          }
        } catch (authErr) {
          if (authErr?.code !== "auth/user-not-found") {
            console.warn("toggle_block Auth sync warning:", authErr?.message || authErr);
          }
        }
      }

      await writeAdminAuditLog({
        adminUid: authCheck.callerUid,
        adminEmail: authCheck.email,
        action: nextBlocked ? "BLOCK_USER" : "UNBLOCK_USER",
        targetId: targetUid,
        summary: `${nextBlocked ? "Suspended" : "Restored"} account ${targetData.email || targetUid}`,
      });

      return NextResponse.json({ success: true, isBlocked: nextBlocked });
    }

    if (action === "rename") {
      const nextName = String(body.name || "").trim().slice(0, 80);
      if (!nextName) {
        return NextResponse.json(
          { error: "Display name cannot be empty." },
          { status: 400 }
        );
      }

      await adminDb.ref(`users/${targetUid}`).update({
        name: nextName,
        legalName: nextName,
        updatedAt: new Date().toISOString(),
      });
      invalidateServerExamCache("admin_");

      if (adminAuth) {
        await adminAuth
          .updateUser(targetUid, { displayName: nextName })
          .catch(() => {});
      }

      await writeAdminAuditLog({
        adminUid: authCheck.callerUid,
        adminEmail: authCheck.email,
        action: "RENAME_USER",
        targetId: targetUid,
        summary: `Renamed ${targetData.email || targetUid} to "${nextName}"`,
      });

      return NextResponse.json({ success: true, name: nextName });
    }

    if (action === "delete_user") {
      if (targetUid === authCheck.callerUid) {
        return NextResponse.json(
          { error: "You cannot delete your own active Admin account." },
          { status: 400 }
        );
      }

      const rawEmail = String(targetData.email || body.email || "")
        .trim()
        .toLowerCase();
      const safeEmail = rawEmail ? rawEmail.replace(/\./g, ",") : "";

      const updates = {
        [`users/${targetUid}`]: null,
      };
      if (safeEmail && isValidFirebaseKey(safeEmail)) {
        updates[`claimed_free_tokens/${safeEmail}`] = true;
      }

      const deletedFollowed = normalizeFollowedIds(targetData.followed);

      await adminDb.ref().update(updates);
      invalidateServerExamCache("admin_");

      if (deletedFollowed.length > 0) {
        // Reconcile each educator this deleted account followed so counts stay exact
        for (const eduKey of deletedFollowed) {
          if (!isValidFirebaseKey(eduKey)) continue;
          const directSnap = await adminDb.ref(`users/${eduKey}/uid`).once("value");
          let eduUid = directSnap.exists() ? eduKey : null;
          if (!eduUid) {
            const byCodeSnap = await adminDb
              .ref("users")
              .orderByChild("examinerId")
              .equalTo(eduKey)
              .limitToFirst(1)
              .once("value");
            if (byCodeSnap.exists()) {
              eduUid = Object.keys(byCodeSnap.val() || {})[0] || null;
            }
          }
          if (eduUid) {
            invalidateEducatorFollowerCache(eduUid);
            await reconcileEducatorFollowerCount(eduUid, {
              writeBackIfDrifted: true,
              bypassCache: true,
            }).catch(() => {});
          }
        }
      }

      if (adminAuth) {
        try {
          await adminAuth.deleteUser(targetUid);
        } catch (authErr) {
          if (authErr?.code !== "auth/user-not-found") {
            // Fallback: permanently disable if Auth delete fails transiently
            await adminAuth
              .updateUser(targetUid, { disabled: true })
              .catch(() => {});
          }
        }
      }

      await writeAdminAuditLog({
        adminUid: authCheck.callerUid,
        adminEmail: authCheck.email,
        action: "DELETE_USER",
        targetId: targetUid,
        summary: `Deleted account ${rawEmail || targetUid} (Firebase Auth removed + free-quota email blacklisted)`,
      });

      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { error: "Unsupported user action." },
      { status: 400 }
    );
  } catch (error) {
    console.error("Admin users manage API error:", error);
    return NextResponse.json(
      { error: "Failed to process user management action." },
      { status: 500 }
    );
  }
}
