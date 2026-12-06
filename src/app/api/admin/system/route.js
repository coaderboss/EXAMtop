// src/app/api/admin/system/route.js
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  verifyAdminCaller,
  writeAdminAuditLog,
  isValidFirebaseKey,
} from "@/lib/authGuard";
import { invalidateServerExamCache } from "@/lib/serverExamCache";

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

    if (action === "update_announcement") {
      const message = String(body.message || "").trim().slice(0, 500);
      const active = Boolean(body.active) && message.length > 0;
      const type = ["info", "warning", "alert", "success"].includes(body.type)
        ? body.type
        : "info";

      const payload = {
        message,
        active,
        type,
        updatedBy: authCheck.callerUid,
        updatedAt: new Date().toISOString(),
      };
      await adminDb.ref("platform_settings/global_announcement").set(payload);
      invalidateServerExamCache("admin_");

      await writeAdminAuditLog({
        adminUid: authCheck.callerUid,
        adminEmail: authCheck.email,
        action: "UPDATE_ANNOUNCEMENT",
        targetId: "global_announcement",
        summary: active
          ? `Broadcast [${type}]: ${message.slice(0, 120)}`
          : "Cleared global broadcast banner",
      });

      return NextResponse.json({ success: true, announcement: payload });
    }

    if (action === "resolve_error") {
      const errorId = String(body.errorId || "").trim();
      if (!isValidFirebaseKey(errorId)) {
        return NextResponse.json({ error: "Invalid error ID." }, { status: 400 });
      }
      const resolved = body.resolved !== false;
      await adminDb.ref(`system_errors/${errorId}`).update({
        resolved,
        resolvedBy: resolved ? authCheck.callerUid : null,
        resolvedAt: resolved ? new Date().toISOString() : null,
      });
      invalidateServerExamCache("admin_");

      await writeAdminAuditLog({
        adminUid: authCheck.callerUid,
        adminEmail: authCheck.email,
        action: resolved ? "RESOLVE_SYSTEM_ERROR" : "REOPEN_SYSTEM_ERROR",
        targetId: errorId,
        summary: `${resolved ? "Resolved" : "Reopened"} error ${errorId}`,
      });

      return NextResponse.json({ success: true });
    }

    if (action === "delete_resolved_errors") {
      const snap = await adminDb.ref("system_errors").once("value");
      if (!snap.exists()) {
        return NextResponse.json({ success: true, deletedCount: 0 });
      }
      const raw = snap.val() || {};
      const updates = {};
      let deletedCount = 0;
      for (const [errId, val] of Object.entries(raw)) {
        if (val?.resolved === true) {
          updates[`system_errors/${errId}`] = null;
          deletedCount += 1;
        }
      }
      if (deletedCount > 0) {
        await adminDb.ref().update(updates);
        invalidateServerExamCache("admin_");
        await writeAdminAuditLog({
          adminUid: authCheck.callerUid,
          adminEmail: authCheck.email,
          action: "PURGE_RESOLVED_ERRORS",
          targetId: "system_errors",
          summary: `Purged ${deletedCount} resolved system error logs`,
        });
      }
      return NextResponse.json({ success: true, deletedCount });
    }

    return NextResponse.json(
      { error: "Unsupported system action." },
      { status: 400 }
    );
  } catch (error) {
    console.error("Admin system API error:", error);
    return NextResponse.json(
      { error: "Failed to execute system operation." },
      { status: 500 }
    );
  }
}
