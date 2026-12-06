// src/app/api/admin/tests/list/route.js
import { NextResponse } from "next/server";
import { verifyAdminCaller } from "@/lib/authGuard";
import { getAdminCatalog, queryAdminTestsCatalog } from "@/lib/adminCatalog";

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

    const result = queryAdminTestsCatalog(catalog, {
      search: body?.search || "",
      creatorUid: body?.creatorUid || "all",
      scope: body?.scope || body?.statusFilter || "all",
      page: Number(body?.page) || 1,
      pageSize: Math.min(50, Math.max(5, Number(body?.pageSize) || 24)),
    });

    return NextResponse.json({
      success: true,
      ...result,
      examinersSummary: catalog.examinersSummary,
    });
  } catch (error) {
    console.error("Admin tests list API error:", error);
    return NextResponse.json(
      { error: "Failed to query exam vault." },
      { status: 500 }
    );
  }
}
