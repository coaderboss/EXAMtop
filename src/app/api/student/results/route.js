// src/app/api/student/results/route.js
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  verifyCaller,
  extractClientIp,
  isValidFirebaseKey,
} from "@/lib/authGuard";
import { SlidingWindowRateLimiter } from "@/lib/authBootstrapEngine";
import { coalesceCachedFetch } from "@/lib/serverExamCache";
import { isExamResultVisible } from "@/lib/examEngine";
import {
  buildStudentHistoryRecord,
  buildVaultResultEntry,
} from "@/lib/studentDashboardEngine";

export const dynamic = "force-dynamic";

const resultsLimiter = new SlidingWindowRateLimiter({
  maxKeys: 4096,
  maxRequests: 45,
  windowMs: 60_000,
});

async function fetchTestMetadataCached(testId) {
  if (!adminDb || !isValidFirebaseKey(testId)) return null;
  return coalesceCachedFetch(`meta:${testId}`, 30_000, async () => {
    const snap = await adminDb.ref(`tests_metadata/${testId}`).once("value");
    return snap.exists() ? snap.val() : null;
  });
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
        { success: false, message: "Invalid account identity." },
        { status: 400 },
      );
    }

    const rate = resultsLimiter.consume(
      `stu_res:${callerUid}:${extractClientIp(req)}`,
    );
    if (!rate.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: `Too many result requests. Retry in ${rate.retryAfterSec}s.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSec) },
        },
      );
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "summary").trim();
    const nowMs = Date.now();

    if (action === "detail") {
      const targetTestId = String(body?.testId || "").trim();
      if (!targetTestId || !isValidFirebaseKey(targetTestId)) {
        return NextResponse.json(
          { success: false, message: "Valid testId is required." },
          { status: 400 },
        );
      }

      const [userSubSnap, meta] = await Promise.all([
        adminDb.ref(`user_submissions/${callerUid}/${targetTestId}`).once("value"),
        fetchTestMetadataCached(targetTestId),
      ]);

      const subVal = userSubSnap.exists() ? userSubSnap.val() : null;
      if (!subVal) {
        return NextResponse.json(
          { success: false, message: "Submission record not found." },
          { status: 404 },
        );
      }

      const mergedMeta = {
        ...(meta || {}),
        resultVis: meta?.resultVis || subVal.resultVis || "manual",
        scoreVis: meta?.scoreVis || subVal.scoreVis || "show",
        released: meta?.released === true,
        resultPublishTime: meta?.resultPublishTime || subVal.resultPublishTime || null,
      };

      if (!isExamResultVisible(mergedMeta, subVal, nowMs)) {
        return NextResponse.json(
          {
            success: false,
            message: "Results are not released by the examiner yet.",
          },
          { status: 403, headers: { "Cache-Control": "no-store" } },
        );
      }

      let resolvedSub = subVal;
      const needsMasterMerge =
        !Array.isArray(resolvedSub.details) ||
        resolvedSub.details.length === 0 ||
        !resolvedSub.timeTaken ||
        !resolvedSub.timeSpentPerQuestion;

      if (needsMasterMerge) {
        const masterSnap = await adminDb
          .ref(`test_submissions/${targetTestId}/submissions/${callerUid}`)
          .once("value")
          .catch(() => null);
        if (masterSnap?.exists()) {
          resolvedSub = { ...resolvedSub, ...masterSnap.val() };
        } else if (subVal.legacyTestKey) {
          const legacySnap = await adminDb
            .ref(`tests/${subVal.legacyTestKey}/submissions`)
            .once("value")
            .catch(() => null);
          if (legacySnap?.exists()) {
            const list = Object.values(legacySnap.val() || {}).filter(Boolean);
            const match = list.find(
              (s) => s && (s.uid === callerUid || (subVal.timestamp && s.timestamp === subVal.timestamp)),
            );
            if (match) {
              resolvedSub = { ...resolvedSub, ...match };
            }
          }
        }
      }

      const entry = buildVaultResultEntry({
        testId: targetTestId,
        dbKey: targetTestId,
        sub: resolvedSub,
        meta,
        includeDetails: true,
        nowMs,
      });

      return NextResponse.json(
        {
          success: true,
          detail: entry,
          serverTime: nowMs,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    // Default: "summary" for Student Dashboard & Results Vault
    const userSubsSnap = await adminDb
      .ref(`user_submissions/${callerUid}`)
      .once("value");

    if (!userSubsSnap.exists()) {
      return NextResponse.json(
        {
          success: true,
          dashboardItems: [],
          vaultItems: [],
          serverTime: nowMs,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const rawSubs = userSubsSnap.val() || {};
    const entries = Object.entries(rawSubs).filter(
      ([k, s]) =>
        s &&
        typeof s === "object" &&
        k !== "undefined" &&
        s.score !== undefined,
    );

    const uniqueTestIds = Array.from(
      new Set(
        entries
          .map(([k, s]) => String(s.testId || k).trim())
          .filter((id) => id && id !== "undefined" && isValidFirebaseKey(id)),
      ),
    );

    const metaList = await Promise.all(
      uniqueTestIds.map((id) => fetchTestMetadataCached(id)),
    );
    const metaById = new Map();
    uniqueTestIds.forEach((id, idx) => {
      metaById.set(id, metaList[idx] || null);
    });

    const dashMap = new Map();
    const vaultMap = new Map();

    for (const [key, sub] of entries) {
      const testId = String(sub.testId || key).trim();
      if (!testId || testId === "undefined") continue;
      const meta = metaById.get(testId) || null;

      const dashRec = buildStudentHistoryRecord({
        testId,
        sub,
        meta,
        nowMs,
      });
      if (dashRec) {
        dashMap.set(`${dashRec.testId}_${dashRec.timestamp || 0}`, dashRec);
      }

      const vaultRec = buildVaultResultEntry({
        testId,
        dbKey: key,
        sub,
        meta,
        includeDetails: false,
        nowMs,
      });
      if (vaultRec) {
        vaultMap.set(
          `${vaultRec.test.id}_${vaultRec.sub.timestamp || 0}`,
          vaultRec,
        );
      }
    }

    const dashboardItems = Array.from(dashMap.values()).sort(
      (a, b) => (b.timestamp || 0) - (a.timestamp || 0),
    );
    const vaultItems = Array.from(vaultMap.values()).sort(
      (a, b) => (b.sub.timestamp || 0) - (a.sub.timestamp || 0),
    );

    return NextResponse.json(
      {
        success: true,
        dashboardItems,
        vaultItems,
        serverTime: nowMs,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Student Results API Error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch student results." },
      { status: 500 },
    );
  }
}
