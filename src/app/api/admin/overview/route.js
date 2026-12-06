// src/app/api/admin/overview/route.js
import { NextResponse } from "next/server";
import { verifyAdminCaller } from "@/lib/authGuard";
import { getAdminCatalog } from "@/lib/adminCatalog";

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
    const catalog = await getAdminCatalog({
      bypassCache: body?.bypassCache === true,
    });

    const isSlimMode = body?.slim === true;

    return NextResponse.json({
      success: true,
      telemetry: catalog.telemetry,
      vaultCounts: catalog.vaultCounts,
      examinersSummary: catalog.examinersSummary,
      publicRadarTests: catalog.publicRadarTests,
      transactions: catalog.transactions,
      liveRooms: catalog.liveRooms,
      systemErrors: catalog.systemErrors,
      auditLogs: catalog.auditLogs,
      announcement: catalog.announcement,
      // Keep users/tests available when non-slim requested (backwards compatibility)
      ...(isSlimMode
        ? {}
        : {
            users: catalog.usersList,
            tests: catalog.testsList,
          }),
    });
  } catch (error) {
    console.error("Admin overview API error:", error);
    return NextResponse.json(
      { error: "Failed to load admin overview telemetry." },
      { status: 500 }
    );
  }
}
