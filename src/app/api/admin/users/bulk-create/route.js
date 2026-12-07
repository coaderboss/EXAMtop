// src/app/api/admin/users/bulk-create/route.js
import { NextResponse } from "next/server";
import { adminDb, adminAuth } from "@/lib/firebaseAdmin";
import { verifyAdminCaller, writeAdminAuditLog } from "@/lib/authGuard";
import { invalidateServerExamCache } from "@/lib/serverExamCache";
import { parseUsersCsvSafe } from "@/lib/adminEngine";
import { evaluatePasswordPolicy } from "@/lib/passwordPolicy";
import { generateUniqueExaminerId } from "@/lib/authBootstrapEngine";

const MAX_BATCH_ROWS = 100;

export async function POST(req) {
  try {
    const authCheck = await verifyAdminCaller(req);
    if (!authCheck.authorized) {
      return NextResponse.json(
        { error: authCheck.message },
        { status: authCheck.status || 403 }
      );
    }

    if (!adminAuth || !adminDb) {
      return NextResponse.json(
        { error: "Server auth or database service unavailable." },
        { status: 500 }
      );
    }

    const body = await req.json().catch(() => ({}));
    let rowsToCreate = [];
    const preSkipped = [];

    if (typeof body.csvText === "string") {
      const parsed = parseUsersCsvSafe(body.csvText);
      rowsToCreate = parsed.validRows;
      preSkipped.push(...parsed.skippedRows);
    } else if (Array.isArray(body.rows)) {
      for (let i = 0; i < body.rows.length; i++) {
        const r = body.rows[i] || {};
        const email = String(r.email || "").trim().toLowerCase();
        const password = String(r.password || "");
        const role = String(r.role || "student").trim().toLowerCase();
        const name = String(r.name || email.split("@")[0] || "User").trim();
        const pwdEval = evaluatePasswordPolicy(password);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !pwdEval.ok) {
          preSkipped.push({ line: i + 1, email, reason: !pwdEval.ok ? pwdEval.error : "Invalid email format." });
          continue;
        }
        if (role !== "student" && role !== "examiner") {
          preSkipped.push({ line: i + 1, email, reason: `Role "${role}" rejected.` });
          continue;
        }
        rowsToCreate.push({ name: name.slice(0, 80), email, password, role });
      }
    } else {
      return NextResponse.json(
        { error: "Provide csvText or rows array." },
        { status: 400 }
      );
    }

    if (rowsToCreate.length === 0) {
      return NextResponse.json(
        { error: "No valid user rows to provision.", skipped: preSkipped },
        { status: 400 }
      );
    }

    if (rowsToCreate.length > MAX_BATCH_ROWS) {
      return NextResponse.json(
        { error: `Maximum ${MAX_BATCH_ROWS} accounts allowed per batch.` },
        { status: 400 }
      );
    }

    const created = [];
    const failed = [...preSkipped];
    const nowIso = new Date().toISOString();

    const needsExaminerIds = rowsToCreate.some((r) => r.role === "examiner");
    const existingExaminerIds = new Set();
    if (needsExaminerIds) {
      const exSnap = await adminDb
        .ref("users")
        .orderByChild("role")
        .equalTo("examiner")
        .once("value");
      if (exSnap.exists()) {
        for (const u of Object.values(exSnap.val() || {})) {
          if (u?.examinerId) existingExaminerIds.add(String(u.examinerId));
        }
      }
    }

    for (const row of rowsToCreate) {
      try {
        const userRecord = await adminAuth.createUser({
          email: row.email,
          password: row.password,
          displayName: row.name,
          emailVerified: true,
        });

        let assignedExaminerId = null;
        if (row.role === "examiner") {
          assignedExaminerId = generateUniqueExaminerId(existingExaminerIds);
          existingExaminerIds.add(assignedExaminerId);
        }

        const profilePayload = {
          uid: userRecord.uid,
          name: row.name,
          legalName: row.name,
          email: row.email,
          role: row.role,
          profileLocked: true,
          available_quota: row.role === "examiner" ? 3 : 0,
          free_tokens: row.role === "examiner" ? 3 : 0,
          premium_tokens: 0,
          isUnlimited: false,
          is_unlimited: false,
          isBlocked: false,
          createdAt: nowIso,
          provisionedBy: authCheck.callerUid,
        };
        if (row.role === "student") {
          profilePayload.rollNo = "BULK-PENDING";
        }
        if (assignedExaminerId) {
          profilePayload.examinerId = assignedExaminerId;
        }

        await adminDb.ref(`users/${userRecord.uid}`).set(profilePayload);

        created.push({
          uid: userRecord.uid,
          name: row.name,
          email: row.email,
          role: row.role,
        });
      } catch (err) {
        failed.push({
          email: row.email,
          reason: err?.message || "Account creation failed.",
        });
      }
    }

    invalidateServerExamCache("admin_");

    await writeAdminAuditLog({
      adminUid: authCheck.callerUid,
      adminEmail: authCheck.email,
      action: "BULK_PROVISION_USERS",
      targetId: "users_batch",
      summary: `Created ${created.length} accounts (${failed.length} failed/skipped)`,
    });

    return NextResponse.json({
      success: true,
      createdCount: created.length,
      failedCount: failed.length,
      created,
      failed,
    });
  } catch (error) {
    console.error("Admin bulk-create API error:", error);
    return NextResponse.json(
      { error: "Bulk user provisioning failed." },
      { status: 500 }
    );
  }
}
