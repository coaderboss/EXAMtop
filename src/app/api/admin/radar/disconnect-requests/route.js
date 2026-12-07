// src/app/api/admin/radar/disconnect-requests/route.js
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  verifyAdminCaller,
  writeAdminAuditLog,
  isValidFirebaseKey,
} from "@/lib/authGuard";
import { invalidateAdminCatalogCache } from "@/lib/adminCatalog";
import {
  invalidateEducatorFollowerCache,
  reconcileEducatorFollowerCount,
} from "@/lib/followerEngine";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const authCheck = await verifyAdminCaller(req);
    if (!authCheck.authorized) {
      return NextResponse.json(
        { error: authCheck.message },
        { status: authCheck.status || 403 }
      );
    }

    if (!adminDb) {
      return NextResponse.json(
        { error: "Database service unavailable." },
        { status: 500 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "list").trim();

    if (action === "list") {
      const snap = await adminDb.ref("disconnect_requests").once("value");
      const raw = snap.exists() ? snap.val() || {} : {};
      const requests = Object.entries(raw)
        .filter(([, val]) => val && typeof val === "object")
        .map(([id, val]) => ({ id, ...val }));

      requests.sort((a, b) => {
        const aPending = a.status === "pending" ? 0 : 1;
        const bPending = b.status === "pending" ? 0 : 1;
        if (aPending !== bPending) return aPending - bPending;
        const aTime = Date.parse(a.requestedAt || a.resolvedAt || "") || 0;
        const bTime = Date.parse(b.requestedAt || b.resolvedAt || "") || 0;
        return bTime - aTime;
      });

      const pendingCount = requests.filter((r) => r.status === "pending").length;

      return NextResponse.json({
        success: true,
        requests,
        pendingCount,
      });
    }

    if (action === "approve" || action === "reject") {
      const requestId = String(body?.requestId || "").trim();
      const adminNote = String(body?.adminNote || "")
        .replace(/[\r\n\t]+/g, " ")
        .trim()
        .slice(0, 240);

      if (!isValidFirebaseKey(requestId)) {
        return NextResponse.json(
          { error: "Invalid disconnection request identifier." },
          { status: 400 }
        );
      }

      const reqRef = adminDb.ref(`disconnect_requests/${requestId}`);
      const reqSnap = await reqRef.once("value");
      if (!reqSnap.exists()) {
        return NextResponse.json(
          { error: "Disconnection request not found." },
          { status: 404 }
        );
      }

      const existing = reqSnap.val() || {};
      const studentUid = String(existing.studentUid || "").trim();
      const educatorUid = String(existing.educatorUid || "").trim();
      const educatorCode = existing.educatorCode
        ? String(existing.educatorCode).trim().toUpperCase()
        : null;

      if (action === "approve") {
        if (existing.status === "approved") {
          return NextResponse.json({
            success: true,
            alreadyResolved: true,
            request: { id: requestId, ...existing },
          });
        }

        if (!isValidFirebaseKey(studentUid) || !isValidFirebaseKey(educatorUid)) {
          return NextResponse.json(
            { error: "Corrupted student or educator reference in request." },
            { status: 400 }
          );
        }

        const followedRef = adminDb.ref(`users/${studentUid}/followed`);
        await followedRef.transaction((current) => {
          if (!current) return [];
          if (Array.isArray(current)) {
            return current.filter(
              (id) => id && id !== educatorUid && id !== educatorCode
            );
          }
          if (typeof current === "object") {
            const next = { ...current };
            delete next[educatorUid];
            if (educatorCode) delete next[educatorCode];
            return next;
          }
          return current;
        });

        invalidateEducatorFollowerCache(educatorUid);
        const { followerCount } = await reconcileEducatorFollowerCount(
          educatorUid,
          {
            writeBackIfDrifted: true,
            bypassCache: true,
          }
        );

        const resolvedPatch = {
          status: "approved",
          resolvedAt: new Date().toISOString(),
          resolvedByUid: authCheck.callerUid,
          resolvedByEmail: authCheck.email || "",
          adminNote: adminNote || "Disconnection approved by Administrator.",
        };
        await reqRef.update(resolvedPatch);
        invalidateAdminCatalogCache();

        await writeAdminAuditLog({
          adminUid: authCheck.callerUid,
          adminEmail: authCheck.email,
          action: "APPROVE_RADAR_DISCONNECT",
          targetId: requestId,
          summary: `Approved Radar disconnect request for ${existing.studentEmail || studentUid} from educator ${existing.educatorName || educatorUid} (remaining followers=${followerCount})`,
        });

        return NextResponse.json({
          success: true,
          followerCount,
          request: { id: requestId, ...existing, ...resolvedPatch },
        });
      }

      // action === "reject"
      const rejectPatch = {
        status: "rejected",
        resolvedAt: new Date().toISOString(),
        resolvedByUid: authCheck.callerUid,
        resolvedByEmail: authCheck.email || "",
        adminNote:
          adminNote || "Disconnection request declined by Administrator.",
      };
      await reqRef.update(rejectPatch);
      invalidateAdminCatalogCache();

      await writeAdminAuditLog({
        adminUid: authCheck.callerUid,
        adminEmail: authCheck.email,
        action: "REJECT_RADAR_DISCONNECT",
        targetId: requestId,
        summary: `Declined Radar disconnect request for ${existing.studentEmail || studentUid} from educator ${existing.educatorName || educatorUid}`,
      });

      return NextResponse.json({
        success: true,
        request: { id: requestId, ...existing, ...rejectPatch },
      });
    }

    return NextResponse.json(
      { error: "Unsupported disconnect-requests action." },
      { status: 400 }
    );
  } catch (error) {
    console.error("Admin disconnect requests API error:", error);
    return NextResponse.json(
      { error: "Failed to process disconnect requests." },
      { status: 500 }
    );
  }
}
