// src/app/api/examiner/tests/route.js
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyCaller, isValidFirebaseKey } from "@/lib/authGuard";
import { hasLegacyTestsNode } from "@/lib/serverExamCache";
import { normalizeSubmissionsList } from "@/lib/studioBundleEngine";

export const dynamic = "force-dynamic";

function normalizeLegacySubs(list) {
  return list.map((t) => {
    if (t.submissions && !Array.isArray(t.submissions)) {
      return {
        ...t,
        submissions: normalizeSubmissionsList(t.submissions),
      };
    }
    if (!t.submissions) {
      return { ...t, submissions: [] };
    }
    return t;
  });
}

function mergeTestsById(newTests, oldTests) {
  const byId = new Map();
  for (let i = 0; i < oldTests.length; i += 1) {
    const item = oldTests[i];
    if (item?.id) byId.set(item.id, item);
  }
  for (let i = 0; i < newTests.length; i += 1) {
    const item = newTests[i];
    if (item?.id) byId.set(item.id, item);
  }
  return Array.from(byId.values());
}

export async function POST(req) {
  try {
    const authCheck = await verifyCaller(req);
    if (!authCheck.authorized) {
      return NextResponse.json(
        { success: false, message: authCheck.message || "Unauthorized" },
        { status: authCheck.status || 401 },
      );
    }

    if (!adminDb) {
      return NextResponse.json(
        { success: false, message: "Database service unavailable." },
        { status: 500 },
      );
    }

    const callerUid = String(authCheck.callerUid || "").trim();
    if (!isValidFirebaseKey(callerUid)) {
      return NextResponse.json(
        { success: false, message: "Invalid examiner identifier." },
        { status: 400 },
      );
    }

    const roleSnap = await adminDb.ref(`users/${callerUid}/role`).once("value");
    const roleVal = roleSnap.exists() ? roleSnap.val() : null;
    if (roleVal !== "examiner" && roleVal !== "admin") {
      return NextResponse.json(
        { success: false, message: "Forbidden: Examiner clearance required." },
        { status: 403 },
      );
    }

    const [metaSnap, hasLegacy] = await Promise.all([
      adminDb
        .ref("tests_metadata")
        .orderByChild("creatorUid")
        .equalTo(callerUid)
        .once("value"),
      hasLegacyTestsNode(adminDb),
    ]);

    const newTests = metaSnap.exists()
      ? Object.values(metaSnap.val() || {}).filter(Boolean)
      : [];

    let oldTests = [];
    if (hasLegacy) {
      const oldSnap = await adminDb
        .ref("tests")
        .orderByChild("creatorUid")
        .equalTo(callerUid)
        .once("value")
        .catch(() => null);
      if (oldSnap?.exists()) {
        oldTests = normalizeLegacySubs(
          Object.values(oldSnap.val() || {}).filter(Boolean),
        );
      }
    }

    const merged = mergeTestsById(newTests, oldTests);
    return NextResponse.json(
      {
        success: true,
        tests: merged,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Examiner Tests API Error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch examiner tests." },
      { status: 500 },
    );
  }
}
