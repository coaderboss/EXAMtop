// src/lib/adminEngine.js
/**
 * Pure Admin Telemetry, Normalization, CSV & Filtering Engine
 * Shared by `/api/admin/*` routes, modular UI tabs, and automated verification.
 */
import { evaluatePasswordPolicy } from "./passwordPolicy.js";
import { isUnlimitedPlanActive } from "./billingEngine.js";

const DAY_MS = 86_400_000;

/**
 * Safely parses ISO timestamps, numeric epochs, or locale date strings into epoch ms.
 * Returns 0 for missing or unparseable values.
 */
export function parseTimestampSafe(val) {
  if (val === null || val === undefined || val === "") return 0;
  if (typeof val === "number") {
    return Number.isFinite(val) && val > 0 ? val : 0;
  }
  const str = String(val).trim();
  if (!str) return 0;
  if (/^\d{10,13}$/.test(str)) {
    const n = Number(str);
    return str.length === 10 ? n * 1000 : n;
  }
  const direct = Date.parse(str);
  if (!Number.isNaN(direct) && direct > 0) return direct;

  // Handle DD/MM/YYYY or DD-MM-YYYY
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(.*))?$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]) - 1;
    const year = Number(dmy[3]);
    const parsed = new Date(year, month, day).getTime();
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }

  return 0;
}

/**
 * Resolves dual token buckets (`free_tokens` + `premium_tokens`) and legacy `available_quota`.
 */
export function resolveTokenBuckets(user) {
  if (!user || typeof user !== "object") {
    return { freeTokens: 0, premiumTokens: 0, totalTokens: 0, isUnlimited: false };
  }
  const isUnlimited = Boolean(
    isUnlimitedPlanActive({
      is_unlimited: Boolean(user.isUnlimited || user.is_unlimited),
      plan: user.plan,
      unlimited_expiry_date: user.unlimited_expiry_date,
    }).active
  );
  const legacy = Math.max(
    0,
    Math.floor(
      Number(
        typeof user.available_quota === "number"
          ? user.available_quota
          : typeof user.tokens === "number"
          ? user.tokens
          : user.available_quota ?? user.tokens ?? 0
      ) || 0
    )
  );
  const hasBuckets =
    user.free_tokens !== undefined || user.premium_tokens !== undefined;
  const freeTokens = hasBuckets
    ? Math.max(0, Math.floor(Number(user.free_tokens ?? 0) || 0))
    : Math.min(3, legacy);
  const premiumTokens = hasBuckets
    ? Math.max(0, Math.floor(Number(user.premium_tokens ?? 0) || 0))
    : Math.max(0, legacy - 3);
  const totalTokens = hasBuckets ? freeTokens + premiumTokens : legacy;

  return {
    freeTokens,
    premiumTokens,
    totalTokens: isUnlimited ? Infinity : totalTokens,
    isUnlimited,
  };
}

/**
 * Resolves a user's quota balance consistently across `available_quota`, buckets, and legacy `tokens`.
 */
export function resolveUserTokens(user) {
  return resolveTokenBuckets(user).totalTokens;
}

/**
 * Normalizes RTDB `users/${uid}/followed` (Array or Object map) into a deduplicated string array.
 */
export function normalizeFollowedIds(followedVal) {
  if (!followedVal) return [];
  if (Array.isArray(followedVal)) {
    return Array.from(
      new Set(followedVal.filter(Boolean).map((v) => String(v).trim()))
    );
  }
  if (typeof followedVal === "object") {
    return Object.entries(followedVal)
      .filter(([, active]) => Boolean(active))
      .map(([key]) => String(key).trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Finds all users following a given educator (matching either `uid` or `examinerId`).
 */
export function getEducatorFollowers(educator, usersList = []) {
  if (!educator || !educator.uid) return [];
  const targetUid = String(educator.uid);
  const targetCode = educator.examinerId ? String(educator.examinerId) : null;

  return usersList.filter((u) => {
    if (!u || !u.followed) return false;
    const list = normalizeFollowedIds(u.followed);
    return list.includes(targetUid) || (targetCode ? list.includes(targetCode) : false);
  });
}

/**
 * Normalizes both Razorpay (`paymentId`) and Admin Override (`txnId`) billing records.
 */
export function normalizeBillingRecord(txn, userCtx = {}) {
  if (!txn || typeof txn !== "object") return null;
  const rawDate = txn.date || txn.timestamp || txn.createdAt || null;
  const dateMs = parseTimestampSafe(rawDate);
  const txnId = String(
    txn.txnId || txn.paymentId || txn.orderId || "TXN-LEGACY"
  );
  const paymentId = txn.paymentId ? String(txn.paymentId) : null;
  const source = String(
    txn.source || (paymentId ? "Razorpay Gateway" : "Admin Override")
  );
  const plan = String(txn.plan || txn.action || "Token Adjustment");
  const type = String(txn.type || "Tokens");
  const rawTokens =
    txn.tokensAdded !== undefined
      ? txn.tokensAdded
      : typeof txn.amount === "string"
      ? Number(String(txn.amount).replace(/[^\d.-]/g, "")) || 0
      : 0;
  const parsedAmount =
    typeof txn.amount === "number" && Number.isFinite(txn.amount)
      ? txn.amount
      : null;

  return {
    txnId,
    paymentId,
    orderId: txn.orderId ? String(txn.orderId) : null,
    plan,
    type,
    source,
    amount: parsedAmount,
    tokensAdded: rawTokens,
    note: txn.note ? String(txn.note) : "",
    date: rawDate,
    dateMs,
    userUid: userCtx.uid || txn.userUid || "",
    userName: userCtx.name || txn.userName || "",
    userEmail: userCtx.email || txn.userEmail || "",
    userRole: userCtx.role || txn.userRole || "",
  };
}

/**
 * Aggregates and sorts all platform transactions across users/examiners newest-first.
 */
export function extractPlatformTransactions(usersList = []) {
  const rows = [];
  for (const u of usersList) {
    if (!u || !Array.isArray(u.billingHistory) || u.billingHistory.length === 0) {
      continue;
    }
    const ctx = {
      uid: u.uid,
      name: u.legalName || u.name || u.email || "User",
      email: u.email || "",
      role: u.role || "student",
    };
    u.billingHistory.forEach((rawTxn, idx) => {
      const norm = normalizeBillingRecord(rawTxn, ctx);
      if (norm) {
        rows.push({
          ...norm,
          rowKey: `${u.uid}_${norm.txnId}_${idx}`,
        });
      }
    });
  }
  return rows.sort((a, b) => b.dateMs - a.dateMs);
}

/**
 * Computes accurate question count for both Phase-3 metadata records and legacy tests.
 */
export function getTestQuestionCount(testObj) {
  if (!testObj || typeof testObj !== "object") return 0;
  if (typeof testObj.questionCount === "number" && testObj.questionCount >= 0) {
    return testObj.questionCount;
  }
  if (typeof testObj.totalQuestions === "number" && testObj.totalQuestions >= 0) {
    return testObj.totalQuestions;
  }
  if (Array.isArray(testObj.questions)) {
    return testObj.questions.filter(Boolean).length;
  }
  if (testObj.questions && typeof testObj.questions === "object") {
    return Object.keys(testObj.questions).length;
  }
  return 0;
}

/**
 * Computes accurate submission count for both Phase-3 split tests and legacy embedded maps.
 */
export function getTestSubmissionCount(testObj) {
  if (!testObj || typeof testObj !== "object") return 0;
  if (typeof testObj.submissionCount === "number" && testObj.submissionCount >= 0) {
    return testObj.submissionCount;
  }
  if (typeof testObj.submissionsCount === "number" && testObj.submissionsCount >= 0) {
    return testObj.submissionsCount;
  }
  if (testObj.submissions && typeof testObj.submissions === "object") {
    return Object.keys(testObj.submissions).length;
  }
  return 0;
}

/**
 * Merges Phase-3 `tests_metadata` and legacy `tests` nodes into one deduplicated catalog.
 */
export function mergeTestsCatalog({
  testsMetadataVal = {},
  legacyTestsVal = {},
  usersByUid = {},
} = {}) {
  const byId = new Map();

  // 1. Ingest legacy `tests` first so `tests_metadata` overrides authoritative Phase-3 counters
  if (legacyTestsVal && typeof legacyTestsVal === "object") {
    for (const [dbKey, val] of Object.entries(legacyTestsVal)) {
      if (!val || typeof val !== "object") continue;
      const testId = String(val.id || dbKey);
      const creatorUid = String(val.creatorUid || val.uid || "");
      const creator = usersByUid[creatorUid];
      const titleStr = String(val.title || val.name || "Untitled Exam");
      const radarVisible = Boolean(
        val.radarVisible === true || val.radarActive === true
      );
      const isDeletedByExaminer = val.isDeletedByExaminer === true;
      const isArchivedForStudents = val.isArchivedForStudents === true;
      const isArchived = Boolean(val.isArchived === true || isArchivedForStudents);
      const isActive =
        val.isActive !== false &&
        val.isLive !== false &&
        val.status !== "draft" &&
        !isArchived &&
        !isDeletedByExaminer;

      byId.set(testId, {
        id: testId,
        dbKey,
        isPhase3: val.isPhase3 === true,
        name: titleStr,
        title: titleStr,
        code: String(val.code || val.examCode || testId).toUpperCase(),
        creatorUid,
        creatorName: String(
          val.creatorName ||
            creator?.legalName ||
            creator?.name ||
            creator?.email ||
            "Unknown"
        ),
        creatorEmail: String(val.creatorEmail || creator?.email || ""),
        status: isDeletedByExaminer
          ? "deleted"
          : isArchived
          ? "archived"
          : isActive
          ? "active"
          : "closed",
        isActive,
        isLive: isActive,
        isArchived,
        isArchivedForStudents,
        isDeletedByExaminer,
        deletedByExaminerAt: val.deletedByExaminerAt || null,
        radarVisible,
        radarActive: radarVisible,
        totalMarks: Number(val.totalMarks ?? val.maxMarks ?? 0),
        duration: Number(val.duration || val.timeLimit || 30),
        questionCount: getTestQuestionCount(val),
        submissionCount: getTestSubmissionCount(val),
        createdAt: val.createdAt || val.timestamp || null,
        createdAtMs: parseTimestampSafe(val.createdAt || val.timestamp),
        rawHasLegacyNode: true,
      });
    }
  }

  // 2. Overlay authoritative Phase-3 `tests_metadata`
  if (testsMetadataVal && typeof testsMetadataVal === "object") {
    for (const [key, meta] of Object.entries(testsMetadataVal)) {
      if (!meta || typeof meta !== "object") continue;
      const testId = String(meta.id || key);
      const prev = byId.get(testId);
      const creatorUid = String(meta.creatorUid || meta.uid || prev?.creatorUid || "");
      const creator = usersByUid[creatorUid];

      const qCount = Math.max(
        getTestQuestionCount(meta),
        prev?.questionCount || 0
      );
      const sCount =
        typeof meta.submissionCount === "number"
          ? Math.max(0, meta.submissionCount)
          : prev?.submissionCount || 0;

      const titleStr = String(
        meta.title || meta.name || prev?.name || "Untitled Exam"
      );
      const radarVisible = Boolean(
        meta.radarVisible !== undefined
          ? meta.radarVisible === true
          : meta.radarActive !== undefined
          ? meta.radarActive === true
          : prev?.radarVisible === true
      );
      const isDeletedByExaminer = Boolean(
        meta.isDeletedByExaminer ?? prev?.isDeletedByExaminer
      );
      const isArchivedForStudents = Boolean(
        meta.isArchivedForStudents ?? prev?.isArchivedForStudents
      );
      const isArchived = Boolean(
        meta.isArchived === true ||
          prev?.isArchived === true ||
          isArchivedForStudents
      );
      const isActive =
        meta.isActive !== false &&
        meta.isLive !== false &&
        meta.status !== "draft" &&
        !isArchived &&
        !isDeletedByExaminer;

      byId.set(testId, {
        id: testId,
        dbKey: prev?.dbKey || testId,
        isPhase3: true,
        name: titleStr,
        title: titleStr,
        code: String(meta.code || prev?.code || testId).toUpperCase(),
        creatorUid,
        creatorName: String(
          meta.creatorName ||
            creator?.legalName ||
            creator?.name ||
            creator?.email ||
            prev?.creatorName ||
            "Unknown"
        ),
        creatorEmail: String(meta.creatorEmail || creator?.email || prev?.creatorEmail || ""),
        status: isDeletedByExaminer
          ? "deleted"
          : isArchived
          ? "archived"
          : isActive
          ? "active"
          : "closed",
        isActive,
        isLive: isActive,
        isArchived,
        isArchivedForStudents,
        isDeletedByExaminer,
        deletedByExaminerAt:
          meta.deletedByExaminerAt || prev?.deletedByExaminerAt || null,
        radarVisible,
        radarActive: radarVisible,
        totalMarks: Number(meta.totalMarks ?? meta.maxMarks ?? prev?.totalMarks ?? 0),
        duration: Number(meta.duration || meta.timeLimit || prev?.duration || 30),
        questionCount: qCount,
        submissionCount: sCount,
        createdAt: meta.createdAt || meta.timestamp || prev?.createdAt || null,
        createdAtMs:
          parseTimestampSafe(meta.createdAt || meta.timestamp) ||
          prev?.createdAtMs ||
          0,
        rawHasLegacyNode: Boolean(prev?.rawHasLegacyNode),
      });
    }
  }

  return Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
}

/**
 * Computes global executive KPIs, 14-day activity trends, and examiner leaderboards.
 */
export function computeAdminTelemetry({
  testsList = [],
  usersList = [],
  liveSessionsVal = {},
  systemErrorsVal = {},
  statsVal = {},
  nowMs = Date.now(),
} = {}) {
  let studentCount = 0;
  let examinerCount = 0;
  let adminCount = 0;
  let blockedCount = 0;
  let unlimitedCount = 0;
  let totalTokenPool = 0;

  for (const u of usersList) {
    if (!u) continue;
    const role = String(u.role || "student").toLowerCase();
    if (role === "admin") adminCount += 1;
    else if (role === "examiner") examinerCount += 1;
    else studentCount += 1;

    if (u.isBlocked === true) blockedCount += 1;
    if (u.isUnlimited === true) unlimitedCount += 1;
    else totalTokenPool += resolveUserTokens(u);
  }

  let activeTests = 0;
  let archivedTests = 0;
  let activeRadarTests = 0;
  let totalQuestions = 0;
  let sumTestSubmissions = 0;

  const examinerMap = new Map();

  for (const t of testsList) {
    if (!t) continue;
    if (t.isArchived || t.isDeletedByExaminer) archivedTests += 1;
    else if (t.isActive ?? t.isLive) activeTests += 1;

    if ((t.radarVisible || t.radarActive) && !t.isArchived && !t.isDeletedByExaminer) {
      activeRadarTests += 1;
    }
    totalQuestions += t.questionCount || 0;
    sumTestSubmissions += t.submissionCount || 0;

    if (t.creatorUid) {
      const existing = examinerMap.get(t.creatorUid) || {
        uid: t.creatorUid,
        name: t.creatorName || "Unknown",
        email: t.creatorEmail || "",
        testCount: 0,
        submissionCount: 0,
        questionCount: 0,
      };
      existing.testCount += 1;
      existing.submissionCount += t.submissionCount || 0;
      existing.questionCount += t.questionCount || 0;
      examinerMap.set(t.creatorUid, existing);
    }
  }

  // Count live candidates cleanly from active `live_sessions` (< 3 min heartbeat)
  let liveCandidatesCount = 0;
  const liveTestsSet = new Set();
  if (liveSessionsVal && typeof liveSessionsVal === "object") {
    for (const [testId, sessions] of Object.entries(liveSessionsVal)) {
      if (!sessions || typeof sessions !== "object") continue;
      let activeInTest = 0;
      for (const sess of Object.values(sessions)) {
        if (!sess || typeof sess !== "object") continue;
        const lastPing = parseTimestampSafe(
          sess.lastPing || sess.updatedAt || sess.timestamp
        );
        if (lastPing === 0 || nowMs - lastPing <= 180_000) {
          activeInTest += 1;
        }
      }
      if (activeInTest > 0) {
        liveCandidatesCount += activeInTest;
        liveTestsSet.add(testId);
      }
    }
  }

  // Count system errors
  let unresolvedErrors = 0;
  let totalErrors = 0;
  if (systemErrorsVal && typeof systemErrorsVal === "object") {
    for (const err of Object.values(systemErrorsVal)) {
      if (!err || typeof err !== "object") continue;
      totalErrors += 1;
      if (err.resolved !== true) unresolvedErrors += 1;
    }
  }

  // 14-day window buckets (UTC day start)
  const todayStart = new Date(nowMs);
  todayStart.setUTCHours(0, 0, 0, 0);
  const baseDayMs = todayStart.getTime();
  const buckets = [];
  for (let i = 13; i >= 0; i--) {
    const dayStart = baseDayMs - i * DAY_MS;
    const d = new Date(dayStart);
    buckets.push({
      dayStart,
      dayEnd: dayStart + DAY_MS,
      label: d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }),
      testsCreated: 0,
      usersJoined: 0,
      submissionsEstimate: 0,
    });
  }

  for (const t of testsList) {
    const ts = t.createdAtMs || parseTimestampSafe(t.createdAt);
    if (!ts) continue;
    const bucket = buckets.find((b) => ts >= b.dayStart && ts < b.dayEnd);
    if (bucket) {
      bucket.testsCreated += 1;
      bucket.submissionsEstimate += t.submissionCount || 0;
    }
  }

  for (const u of usersList) {
    const ts = parseTimestampSafe(u.createdAt || u.joinedAt || u.timestamp);
    if (!ts) continue;
    const bucket = buckets.find((b) => ts >= b.dayStart && ts < b.dayEnd);
    if (bucket) bucket.usersJoined += 1;
  }

  const totalSubmissions = Math.max(
    sumTestSubmissions,
    Number(statsVal?.totalSubmissions || 0)
  );

  const topExaminers = Array.from(examinerMap.values())
    .sort((a, b) => b.submissionCount - a.submissionCount || b.testCount - a.testCount)
    .slice(0, 12);

  return {
    totalUsers: usersList.length,
    studentCount,
    examinerCount,
    adminCount,
    blockedCount,
    unlimitedCount,
    totalTokenPool,
    totalTests: testsList.length,
    activeTests,
    archivedTests,
    activeRadarTests,
    liveCandidatesCount,
    liveTestRoomsCount: liveTestsSet.size,
    totalQuestions,
    totalSubmissions,
    unresolvedErrors,
    totalErrors,
    dailySeries: buckets,
    topExaminers,
  };
}

/**
 * Splits a single CSV line respecting RFC-4180 double-quoted fields and escaped quotes ("").
 */
export function splitCsvLine(line) {
  const fields = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

/**
 * Parses and strictly validates CSV batch user provisioning input.
 * Only `student` and `examiner` roles are permitted; `admin` is rejected.
 */
export function parseUsersCsvSafe(csvText) {
  const clean = String(csvText || "").replace(/^\uFEFF/, "").trim();
  if (!clean) {
    return { validRows: [], skippedRows: [{ line: 0, reason: "Empty CSV input." }] };
  }

  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    return { validRows: [], skippedRows: [{ line: 0, reason: "No data rows found." }] };
  }

  const firstCols = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader =
    firstCols.includes("email") ||
    firstCols.includes("name") ||
    firstCols.includes("password");

  const startIdx = hasHeader ? 1 : 0;
  const colIndex = hasHeader
    ? {
        name: firstCols.indexOf("name"),
        email: firstCols.indexOf("email"),
        password: firstCols.indexOf("password"),
        role: firstCols.indexOf("role"),
      }
    : { name: 0, email: 1, password: 2, role: 3 };

  const validRows = [];
  const skippedRows = [];
  const seenEmails = new Set();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const lineNum = i + 1;

    const name =
      colIndex.name >= 0 ? String(cols[colIndex.name] || "").trim() : "";
    const email =
      colIndex.email >= 0
        ? String(cols[colIndex.email] || "").trim().toLowerCase()
        : "";
    const password =
      colIndex.password >= 0 ? String(cols[colIndex.password] || "") : "";
    const rawRole =
      colIndex.role >= 0
        ? String(cols[colIndex.role] || "student").trim().toLowerCase()
        : "student";

    if (!email || !emailRegex.test(email)) {
      skippedRows.push({ line: lineNum, email, reason: "Invalid email format." });
      continue;
    }
    if (seenEmails.has(email)) {
      skippedRows.push({ line: lineNum, email, reason: "Duplicate email in batch." });
      continue;
    }
    const pwdEval = evaluatePasswordPolicy(password);
    if (!pwdEval.ok) {
      skippedRows.push({
        line: lineNum,
        email,
        reason: pwdEval.error || "Password violates strong password policy (8-25 chars).",
      });
      continue;
    }
    if (rawRole !== "student" && rawRole !== "examiner") {
      skippedRows.push({
        line: lineNum,
        email,
        reason: `Role "${rawRole}" disallowed in bulk import (student/examiner only).`,
      });
      continue;
    }

    seenEmails.add(email);
    validRows.push({
      name: (name || email.split("@")[0]).slice(0, 80),
      email,
      password,
      role: rawRole,
    });
  }

  return { validRows, skippedRows };
}

/**
 * Filters and sorts platform users for the Admin Directory tab.
 */
export function filterAdminUsers(
  usersList = [],
  { search = "", roleFilter = "all", planFilter = "all" } = {}
) {
  const q = String(search || "").trim().toLowerCase();
  return usersList.filter((u) => {
    if (!u) return false;
    const role = String(u.role || "student").toLowerCase();
    if (roleFilter !== "all" && role !== roleFilter) return false;

    if (planFilter === "blocked" && u.isBlocked !== true) return false;
    if (planFilter === "unlimited" && u.isUnlimited !== true) return false;
    if (planFilter === "free" && (u.isUnlimited === true || u.isBlocked === true)) {
      return false;
    }

    if (q) {
      const hay = `${u.legalName || ""} ${u.name || ""} ${u.email || ""} ${u.uid || ""} ${u.examinerId || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Filters Exam Vault rows by search query and lifecycle state.
 */
export function filterAdminTests(
  testsList = [],
  { search = "", statusFilter = "all" } = {}
) {
  const q = String(search || "").trim().toLowerCase();
  return testsList.filter((t) => {
    if (!t) return false;
    if (statusFilter === "deleted" || statusFilter === "trash") {
      if (t.isDeletedByExaminer !== true) return false;
    } else if (statusFilter === "archived") {
      if (
        t.isDeletedByExaminer === true ||
        (!t.isArchived && !t.isArchivedForStudents)
      ) {
        return false;
      }
    } else {
      if (t.isDeletedByExaminer === true || t.isArchivedForStudents === true) {
        return false;
      }
      if ((statusFilter === "active" || statusFilter === "live") && !t.isActive) {
        return false;
      }
      if (statusFilter === "closed" && t.isActive) {
        return false;
      }
      if (statusFilter === "radar" && !t.radarVisible && !t.radarActive) {
        return false;
      }
    }

    if (q) {
      const hay = `${t.title || ""} ${t.name || ""} ${t.code || ""} ${t.id || ""} ${t.creatorName || ""} ${t.creatorEmail || ""} ${t.creatorUid || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Slices items safely into clamped pages.
 */
export function paginateItems(items = [], page = 1, pageSize = 20) {
  const size = Math.max(1, Number(pageSize) || 20);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / size));
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (safePage - 1) * size;
  return {
    items: items.slice(start, start + size),
    page: safePage,
    totalPages,
    totalItems,
  };
}
