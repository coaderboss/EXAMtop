// src/lib/adminCatalog.js
/**
 * Indexed Server-Side Admin Catalog & O(1) Lookup Store
 * Built for 50,000+ users and 10,000+ exams with zero full-tree UI bloat.
 */
import { adminDb } from "./firebaseAdmin.js";
import {
  coalesceCachedFetch,
  hasLegacyTestsNode,
  invalidateServerExamCache,
} from "./serverExamCache.js";
import {
  mergeTestsCatalog,
  computeAdminTelemetry,
  parseTimestampSafe,
  resolveTokenBuckets,
  normalizeFollowedIds,
  normalizeBillingRecord,
  extractPlatformTransactions,
  filterAdminUsers,
  filterAdminTests,
  paginateItems,
} from "./adminEngine.js";

export const ADMIN_CATALOG_CACHE_KEY = "admin_catalog_snapshot";
const CATALOG_TTL_MS = 45_000;

export function invalidateAdminCatalogCache() {
  invalidateServerExamCache("admin_");
}

/**
 * Pure catalog indexer (can run in production from RTDB or in automated unit benchmarks).
 */
export function buildIndexedCatalog({
  rawUsers = {},
  rawMeta = {},
  rawLegacyTests = {},
  rawLive = {},
  rawErrors = {},
  rawAudit = {},
  statsVal = {},
  announcement = { message: "", active: false, type: "info" },
  nowMs = Date.now(),
} = {}) {
  const usersByUid = Object.create(null);
  const usersByUidMap = new Map();
  const usersList = [];
  const followersByKey = new Map();

  const registerFollower = (targetKey, userObj) => {
    if (!targetKey) return;
    let bucket = followersByKey.get(targetKey);
    if (!bucket) {
      bucket = [];
      followersByKey.set(targetKey, bucket);
    }
    bucket.push({
      uid: userObj.uid,
      name: userObj.legalName || userObj.name,
      email: userObj.email,
      role: userObj.role,
    });
  };

  for (const [uid, val] of Object.entries(rawUsers || {})) {
    if (!val || typeof val !== "object") continue;
    const buckets = resolveTokenBuckets(val);
    const displayName = String(
      val.legalName ||
        val.name ||
        val.displayName ||
        val.email?.split("@")[0] ||
        "User"
    );
    const rawHistory = Array.isArray(val.billingHistory) ? val.billingHistory : [];
    const billingHistory = rawHistory
      .map((item) =>
        normalizeBillingRecord(item, {
          uid,
          name: displayName,
          email: String(val.email || ""),
          role: String(val.role || "student").toLowerCase(),
        })
      )
      .filter(Boolean);
    const followed = normalizeFollowedIds(val.followed);

    const normalized = {
      uid,
      name: String(val.name || displayName),
      legalName: val.legalName ? String(val.legalName) : null,
      email: String(val.email || ""),
      role: String(val.role || "student").toLowerCase(),
      examinerId: val.examinerId ? String(val.examinerId) : null,
      rollNo: val.rollNo ? String(val.rollNo) : null,
      followed,
      free_tokens: buckets.freeTokens,
      premium_tokens: buckets.premiumTokens,
      available_quota: buckets.isUnlimited ? 999999 : buckets.totalTokens,
      isUnlimited: buckets.isUnlimited,
      is_unlimited: buckets.isUnlimited,
      unlimited_expiry_date: val.unlimited_expiry_date || null,
      last_upgrade_date: val.last_upgrade_date || null,
      last_upgrade_plan: val.last_upgrade_plan || null,
      isBlocked: val.isBlocked === true,
      profileLocked: val.profileLocked === true,
      createdAt: val.createdAt || val.joinedAt || val.timestamp || null,
      createdAtMs: parseTimestampSafe(val.createdAt || val.joinedAt || val.timestamp),
      lastActive: val.lastActive || null,
      billingHistory,
    };

    usersByUid[uid] = normalized;
    usersByUidMap.set(uid, normalized);
    usersList.push(normalized);

    for (const targetKey of followed) {
      registerFollower(targetKey, normalized);
    }
  }

  usersList.sort((a, b) => b.createdAtMs - a.createdAtMs);

  const testsList = mergeTestsCatalog({
    testsMetadataVal: rawMeta,
    legacyTestsVal: rawLegacyTests,
    usersByUid,
  });

  const testsById = new Map();
  const testsByCreator = new Map();
  const publicRadarTests = [];
  const vaultCounts = {
    total: testsList.length,
    all: 0,
    live: 0,
    closed: 0,
    radar: 0,
    trash: 0,
    archived: 0,
  };

  for (const t of testsList) {
    testsById.set(t.id, t);
    if (t.dbKey && t.dbKey !== t.id) testsById.set(t.dbKey, t);

    if (t.creatorUid) {
      let creatorBucket = testsByCreator.get(t.creatorUid);
      if (!creatorBucket) {
        creatorBucket = [];
        testsByCreator.set(t.creatorUid, creatorBucket);
      }
      creatorBucket.push(t);
    }

    if (t.isDeletedByExaminer === true) {
      vaultCounts.trash += 1;
    } else if (t.isArchived === true || t.isArchivedForStudents === true) {
      vaultCounts.archived += 1;
    } else {
      vaultCounts.all += 1;
      if (t.isActive) vaultCounts.live += 1;
      else vaultCounts.closed += 1;
      if (t.radarVisible || t.radarActive) {
        vaultCounts.radar += 1;
        publicRadarTests.push(t);
      }
    }
  }

  // Pre-build lightweight Examiners directory (including test & trash counts for Vault filtering)
  const examinersSummary = [];
  for (const u of usersList) {
    if (u.role !== "examiner" && u.role !== "admin") continue;
    const ownedTests = testsByCreator.get(u.uid) || [];
    let activeOrClosed = 0;
    let trashCount = 0;
    let liveCount = 0;
    let radarCount = 0;
    let totalQuestions = 0;
    let totalSubmissions = 0;

    for (const t of ownedTests) {
      totalQuestions += t.questionCount || 0;
      totalSubmissions += t.submissionCount || 0;
      if (t.isDeletedByExaminer) trashCount += 1;
      else if (!t.isArchived && !t.isArchivedForStudents) {
        activeOrClosed += 1;
        if (t.isActive) liveCount += 1;
        if (t.radarVisible || t.radarActive) radarCount += 1;
      }
    }

    const followerIds = new Set();
    for (const f of followersByKey.get(u.uid) || []) followerIds.add(f.uid);
    if (u.examinerId) {
      for (const f of followersByKey.get(u.examinerId) || []) followerIds.add(f.uid);
    }

    examinersSummary.push({
      uid: u.uid,
      name: u.legalName || u.name,
      email: u.email,
      role: u.role,
      examinerId: u.examinerId,
      free_tokens: u.free_tokens,
      premium_tokens: u.premium_tokens,
      available_quota: u.available_quota,
      isUnlimited: u.isUnlimited,
      unlimited_expiry_date: u.unlimited_expiry_date,
      last_upgrade_date: u.last_upgrade_date,
      last_upgrade_plan: u.last_upgrade_plan,
      testCount: ownedTests.length,
      activeVaultCount: activeOrClosed,
      liveCount,
      trashCount,
      radarCount,
      questionCount: totalQuestions,
      submissionCount: totalSubmissions,
      followerCount: followerIds.size,
      txnCount: u.billingHistory.length,
    });
  }

  examinersSummary.sort(
    (a, b) =>
      b.testCount - a.testCount ||
      b.submissionCount - a.submissionCount ||
      b.txnCount - a.txnCount
  );

  // Active live rooms (< 5m ping)
  const liveRooms = [];
  for (const [testKey, sessionsObj] of Object.entries(rawLive || {})) {
    if (!sessionsObj || typeof sessionsObj !== "object") continue;
    const testMeta = testsById.get(testKey);
    const candidates = [];
    for (const [sessId, sess] of Object.entries(sessionsObj)) {
      if (!sess || typeof sess !== "object") continue;
      const lastPing = parseTimestampSafe(
        sess.lastPing || sess.updatedAt || sess.timestamp
      );
      if (lastPing > 0 && nowMs - lastPing > 300_000) continue;
      candidates.push({
        sessionId: sessId,
        name: String(sess.name || sess.studentName || "Candidate"),
        rollNo: String(sess.rollNo || sess.roll || ""),
        status: String(sess.status || "active"),
        lastPing: lastPing || nowMs,
        violations: Number(sess.violations || 0),
      });
    }
    if (candidates.length > 0) {
      liveRooms.push({
        testId: testMeta?.id || testKey,
        testName: testMeta?.name || `Exam ${testKey}`,
        testCode: testMeta?.code || testKey,
        radarVisible: testMeta?.radarVisible === true,
        radarActive: testMeta?.radarVisible === true,
        candidates,
      });
    }
  }

  const systemErrors = Object.entries(rawErrors || {})
    .map(([id, val]) => ({
      id,
      ...(val && typeof val === "object" ? val : { message: String(val) }),
    }))
    .sort(
      (a, b) =>
        parseTimestampSafe(b.timestamp || b.createdAt) -
        parseTimestampSafe(a.timestamp || a.createdAt)
    );

  const auditLogs = Object.entries(rawAudit || {})
    .map(([id, val]) => ({
      id,
      ...(val && typeof val === "object" ? val : {}),
    }))
    .sort(
      (a, b) =>
        parseTimestampSafe(b.timestamp || b.createdAt) -
        parseTimestampSafe(a.timestamp || a.createdAt)
    );

  const transactions = extractPlatformTransactions(usersList);

  const telemetry = computeAdminTelemetry({
    testsList,
    usersList,
    liveSessionsVal: rawLive,
    systemErrorsVal: rawErrors,
    statsVal,
    nowMs,
  });

  return {
    builtAt: nowMs,
    telemetry,
    vaultCounts,
    usersList,
    usersByUidMap,
    examinersSummary,
    testsList,
    testsByCreator,
    publicRadarTests,
    followersByKey,
    transactions,
    liveRooms,
    systemErrors,
    auditLogs,
    announcement,
  };
}

/**
 * Queries a paginated, creator-separated slice of Exam Vault items on the server.
 */
export function queryAdminTestsCatalog(
  catalog,
  { search = "", creatorUid = "all", scope = "all", page = 1, pageSize = 24 } = {}
) {
  const pool =
    creatorUid && creatorUid !== "all"
      ? catalog.testsByCreator.get(String(creatorUid)) || []
      : catalog.testsList;

  // Compute scope counts within the active creator filter so pills show exact counts
  const scopeCounts = {
    all: 0,
    live: 0,
    closed: 0,
    radar: 0,
    trash: 0,
    archived: 0,
  };
  for (const t of pool) {
    if (t.isDeletedByExaminer === true) {
      scopeCounts.trash += 1;
    } else if (t.isArchived === true || t.isArchivedForStudents === true) {
      scopeCounts.archived += 1;
    } else {
      scopeCounts.all += 1;
      if (t.isActive) scopeCounts.live += 1;
      else scopeCounts.closed += 1;
      if (t.radarVisible || t.radarActive) scopeCounts.radar += 1;
    }
  }

  const normalizedScope = scope === "active" ? "live" : scope;
  const filtered = filterAdminTests(pool, {
    search,
    statusFilter: normalizedScope,
  });
  const paged = paginateItems(filtered, page, pageSize);

  return {
    ...paged,
    scopeCounts,
  };
}

/**
 * Queries a paginated slice of Users on the server.
 */
export function queryAdminUsersCatalog(
  catalog,
  { search = "", roleFilter = "all", planFilter = "all", page = 1, pageSize = 24 } = {}
) {
  const roleCounts = {
    all: catalog.usersList.length,
    student: catalog.telemetry.studentCount,
    examiner: catalog.telemetry.examinerCount,
    admin: catalog.telemetry.adminCount,
    blocked: catalog.telemetry.blockedCount,
    unlimited: catalog.telemetry.unlimitedCount,
  };
  const filtered = filterAdminUsers(catalog.usersList, {
    search,
    roleFilter,
    planFilter,
  });
  const paged = paginateItems(filtered, page, pageSize);
  return {
    ...paged,
    roleCounts,
  };
}

/**
 * Inspects a target educator's Radar profile, deduplicated followers, and tests in O(1).
 */
export function inspectEducatorRadarCatalog(catalog, queryOrUid) {
  const raw = String(queryOrUid || "").trim();
  const q = raw.toLowerCase();
  if (!q) {
    return { matches: [], educator: null, followers: [], tests: [] };
  }

  const exact = catalog.usersList.find(
    (u) =>
      u.uid.toLowerCase() === q ||
      u.email.toLowerCase() === q ||
      (u.examinerId && u.examinerId.toLowerCase() === q) ||
      (u.rollNo && u.rollNo.toLowerCase() === q)
  );

  const matches = exact
    ? [exact]
    : catalog.usersList
        .filter((u) => {
          const hay = `${u.uid} ${u.email} ${u.examinerId || ""} ${u.rollNo || ""} ${u.legalName || ""} ${u.name}`.toLowerCase();
          return hay.includes(q);
        })
        .slice(0, 10);

  const educator = exact || matches[0] || null;
  if (!educator) {
    return { matches: [], educator: null, followers: [], tests: [] };
  }

  const seen = new Map();
  for (const f of catalog.followersByKey.get(educator.uid) || []) {
    seen.set(f.uid, f);
  }
  if (educator.examinerId) {
    for (const f of catalog.followersByKey.get(educator.examinerId) || []) {
      seen.set(f.uid, f);
    }
  }

  return {
    matches: matches.map((m) => ({
      uid: m.uid,
      name: m.legalName || m.name,
      email: m.email,
      role: m.role,
      examinerId: m.examinerId,
    })),
    educator: {
      uid: educator.uid,
      name: educator.legalName || educator.name,
      email: educator.email,
      role: educator.role,
      examinerId: educator.examinerId,
    },
    followers: Array.from(seen.values()),
    tests: catalog.testsByCreator.get(educator.uid) || [],
  };
}

/**
 * Loads or returns the coalesced cached Admin Catalog from Firebase Admin RTDB.
 */
export async function getAdminCatalog({ bypassCache = false } = {}) {
  if (bypassCache) {
    invalidateAdminCatalogCache();
  }
  return coalesceCachedFetch(ADMIN_CATALOG_CACHE_KEY, CATALOG_TTL_MS, async () => {
    const hasLegacy = await hasLegacyTestsNode(adminDb, { bypassCache });
    const [
      usersSnap,
      metaSnap,
      legacyTestsSnap,
      liveSnap,
      errorsSnap,
      announcementSnap,
      statsSnap,
      auditSnap,
    ] = await Promise.all([
      adminDb.ref("users").once("value"),
      adminDb.ref("tests_metadata").once("value"),
      hasLegacy
        ? adminDb.ref("tests").once("value")
        : Promise.resolve({ exists: () => false, val: () => ({}) }),
      adminDb.ref("live_sessions").once("value"),
      adminDb.ref("system_errors").limitToLast(200).once("value"),
      adminDb.ref("platform_settings/global_announcement").once("value"),
      adminDb.ref("platform_stats").once("value"),
      adminDb.ref("admin_audit_logs").limitToLast(120).once("value"),
    ]);

    return buildIndexedCatalog({
      rawUsers: usersSnap.exists() ? usersSnap.val() : {},
      rawMeta: metaSnap.exists() ? metaSnap.val() : {},
      rawLegacyTests: legacyTestsSnap.exists() ? legacyTestsSnap.val() : {},
      rawLive: liveSnap.exists() ? liveSnap.val() : {},
      rawErrors: errorsSnap.exists() ? errorsSnap.val() : {},
      rawAudit: auditSnap.exists() ? auditSnap.val() : {},
      statsVal: statsSnap.exists() ? statsSnap.val() : {},
      announcement: announcementSnap.exists()
        ? announcementSnap.val()
        : { message: "", active: false, type: "info" },
    });
  });
}
