import { NextResponse } from "next/server";
import { adminDb } from "../../../../lib/firebaseAdmin";
import { verifyCaller, extractClientIp } from "../../../../lib/authGuard";
import { SlidingWindowRateLimiter } from "../../../../lib/authBootstrapEngine";
import { normalizeFollowedIds } from "../../../../lib/adminEngine";
import { hasLegacyTestsNode } from "../../../../lib/serverExamCache";
import {
  sanitizePublicEducator,
  sanitizeRadarTestForStudent,
  filterRadarFeed,
  normalizeEducatorLookupCode,
  parseRadarTimestampMs,
} from "../../../../lib/radarEngine";

export const dynamic = "force-dynamic";

const EIGHTEEN_HOURS_MS = 18 * 60 * 60 * 1000;
const MAX_FOLLOWED_EDUCATORS = 100;

const radarFeedLimiter = new SlidingWindowRateLimiter({
  maxAttempts: 45,
  windowMs: 60_000,
});

async function resolveFollowedEducator(entry) {
  const cleanEntry = String(entry || "").trim();
  if (!cleanEntry) return null;

  const isLegacyCode = cleanEntry.toUpperCase().startsWith("EXT-");
  if (!isLegacyCode) {
    try {
      const snap = await adminDb.ref(`users/${cleanEntry}`).once("value");
      if (snap.exists()) {
        const userData = snap.val();
        if (userData && userData.role === "examiner") {
          return sanitizePublicEducator(cleanEntry, userData);
        }
      }
    } catch (err) {
      console.warn(`[RadarFeed] UID lookup failed for ${cleanEntry}:`, err?.message);
    }
  }

  // Legacy EXT-XXXX code fallback resolution
  try {
    const codeUpper = normalizeEducatorLookupCode(cleanEntry);
    const snap = await adminDb
      .ref("users")
      .orderByChild("examinerId")
      .equalTo(codeUpper)
      .limitToFirst(3)
      .once("value");
    if (snap.exists()) {
      const entries = Object.entries(snap.val() || {});
      for (const [uid, rawUser] of entries) {
        if (rawUser && rawUser.role === "examiner") {
          return sanitizePublicEducator(uid, rawUser);
        }
      }
    }
  } catch (err) {
    console.warn(`[RadarFeed] Legacy code lookup failed for ${cleanEntry}:`, err?.message);
  }

  return null;
}

export async function POST(req) {
  try {
    // 1. Authenticate caller and derive UID server-side
    const authResult = await verifyCaller(req);
    if (!authResult.authorized) {
      return NextResponse.json(
        { success: false, message: authResult.message },
        { status: authResult.status || 401 },
      );
    }

    if (!adminDb) {
      return NextResponse.json(
        { success: false, message: "Database service unavailable." },
        { status: 500 },
      );
    }

    const callerUid = String(authResult.callerUid || "").trim();
    if (!callerUid) {
      return NextResponse.json(
        { success: false, message: "Unauthorized: Missing caller UID." },
        { status: 401 },
      );
    }

    const rateKey = `${callerUid}:${extractClientIp(req)}`;
    const rate = radarFeedLimiter.consume(rateKey);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: "Radar refresh rate limit exceeded. Please wait briefly.",
        },
        { status: 429 },
      );
    }

    // Consume optional JSON body safely without trusting client-supplied followedList
    await req.json().catch(() => null);

    // 2. Read authoritative followed list & disconnect request statuses in parallel
    const [followedSnap, disconnectSnap] = await Promise.all([
      adminDb.ref(`users/${callerUid}/followed`).once("value"),
      adminDb
        .ref("disconnect_requests")
        .orderByChild("studentUid")
        .equalTo(callerUid)
        .once("value")
        .catch(() => null),
    ]);

    const disconnectStatuses = {};
    if (disconnectSnap && disconnectSnap.exists()) {
      const rawReqs = disconnectSnap.val() || {};
      for (const reqItem of Object.values(rawReqs)) {
        if (!reqItem || !reqItem.educatorUid) continue;
        disconnectStatuses[reqItem.educatorUid] = {
          status: reqItem.status || "pending",
          reason: reqItem.reason || "",
          adminNote: reqItem.adminNote || null,
          requestedAt: reqItem.requestedAt || null,
          resolvedAt: reqItem.resolvedAt || null,
        };
      }
    }

    const rawFollowed = normalizeFollowedIds(followedSnap.val()).slice(
      0,
      MAX_FOLLOWED_EDUCATORS,
    );

    if (rawFollowed.length === 0) {
      return NextResponse.json({
        success: true,
        educators: [],
        feed: [],
        disconnectStatuses,
        serverTime: Date.now(),
      });
    }

    // 3. Resolve followed UIDs / legacy EXT codes to strictly non-PII public educator cards
    const resolvedEducators = await Promise.all(
      rawFollowed.map((entry) => resolveFollowedEducator(entry)),
    );

    const educatorMap = new Map();
    for (const edu of resolvedEducators) {
      if (edu && edu.uid && !educatorMap.has(edu.uid)) {
        educatorMap.set(edu.uid, edu);
      }
    }

    const followedUids = Array.from(educatorMap.keys());
    const educators = Array.from(educatorMap.values());

    if (followedUids.length === 0) {
      return NextResponse.json({
        success: true,
        educators: [],
        feed: [],
        disconnectStatuses,
        serverTime: Date.now(),
      });
    }

    // 4. Query tests_metadata (+ legacy tests node only when coalesced probe says it exists)
    const metadataPromises = followedUids.map(async (creatorUid) => {
      try {
        const snap = await adminDb
          .ref("tests_metadata")
          .orderByChild("creatorUid")
          .equalTo(creatorUid)
          .once("value");
        if (!snap.exists()) return [];
        const val = snap.val();
        if (Array.isArray(val)) return val.filter(Boolean);
        return Object.entries(val).map(([key, item]) => ({
          id: item?.id || item?.code || key,
          ...item,
        }));
      } catch (err) {
        console.warn(`[RadarFeed] tests_metadata query failed for ${creatorUid}:`, err?.message);
        return [];
      }
    });

    const [metaResults, hasLegacy] = await Promise.all([
      Promise.all(metadataPromises),
      hasLegacyTestsNode(adminDb),
    ]);

    let legacyResults = [];
    if (hasLegacy) {
      legacyResults = await Promise.all(
        followedUids.map(async (creatorUid) => {
          try {
            const snap = await adminDb
              .ref("tests")
              .orderByChild("creatorUid")
              .equalTo(creatorUid)
              .once("value");
            if (!snap.exists()) return [];
            const val = snap.val();
            if (Array.isArray(val)) return val.filter(Boolean);
            return Object.entries(val).map(([key, item]) => ({
              id: item?.id || item?.code || key,
              ...item,
            }));
          } catch (err) {
            console.warn(`[RadarFeed] legacy tests query failed for ${creatorUid}:`, err?.message);
            return [];
          }
        }),
      );
    }

    // Merge & deduplicate by id/code (`tests_metadata` takes priority)
    const combinedMap = new Map();
    for (const t of legacyResults.flat()) {
      if (!t) continue;
      const key = t.id || t.code;
      if (key) combinedMap.set(String(key), t);
    }
    for (const t of metaResults.flat()) {
      if (!t) continue;
      const key = t.id || t.code;
      if (key) combinedMap.set(String(key), t);
    }

    const now = Date.now();
    const rawFeed = [];

    combinedMap.forEach((test) => {
      if (!test || !educatorMap.has(test.creatorUid)) return;
      if (test.radarVisible !== true && test.radarVisible !== "true") return;
      if (test.isDeletedByExaminer) return;

      const expiryMs = parseRadarTimestampMs(test.expiryDate || test.closeDate);
      if (!Number.isNaN(expiryMs) && now - expiryMs > EIGHTEEN_HOURS_MS) {
        return;
      }

      const safeTest = sanitizeRadarTestForStudent(test, now);
      if (!safeTest) return;

      const edu = educatorMap.get(test.creatorUid);
      if (!safeTest.creatorName && edu?.name) {
        safeTest.creatorName = edu.name;
      }
      rawFeed.push(safeTest);
    });

    const feed = filterRadarFeed(rawFeed, { nowMs: now });

    return NextResponse.json({
      success: true,
      educators,
      feed,
      disconnectStatuses,
      serverTime: now,
    });
  } catch (error) {
    console.error("Radar Feed API Error:", error);
    return NextResponse.json(
      { success: false, message: "Internal Server Error" },
      { status: 500 },
    );
  }
}
