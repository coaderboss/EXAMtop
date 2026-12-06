// src/app/api/admin/radar/inspect/route.js
import { NextResponse } from "next/server";
import { verifyAdminCaller } from "@/lib/authGuard";
import {
  getAdminCatalog,
  inspectEducatorRadarCatalog,
} from "@/lib/adminCatalog";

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

    const query = String(body?.query || body?.educatorUid || "").trim();
    const inspection = inspectEducatorRadarCatalog(catalog, query);

    return NextResponse.json({
      success: true,
      ...inspection,
    });
  } catch (error) {
    console.error("Admin radar inspect API error:", error);
    return NextResponse.json(
      { error: "Failed to inspect educator radar." },
      { status: 500 }
    );
  }
}
