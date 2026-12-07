// src/lib/radarEngine.js
/**
 * Pure DSA Engine for Student Educator Radar
 * - O(N) single-pass grouping, filtering, and countdown scheduling
 * - Strict PII & secret-code sanitization for public educator profiles and feeds
 * - Compatible with both Server API routes (Node) and React 19 Compiler components
 */

const MAX_TIMER_DELAY_MS = 21_600_000; // 6h cap prevents 32-bit setTimeout overflow
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

/**
 * Parses an ISO string or numeric epoch into finite milliseconds, or NaN if invalid.
 */
export function parseRadarTimestampMs(value) {
  if (value === null || value === undefined || value === "") return Number.NaN;
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : Number.NaN;
  }
  const str = String(value).trim();
  if (!str) return Number.NaN;
  if (/^\d{10,13}$/.test(str)) {
    const n = Number(str);
    return str.length === 10 ? n * 1000 : n;
  }
  const parsed = Date.parse(str);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : Number.NaN;
}

/**
 * Normalizes public educator code lookup strings (uppercase, trimmed).
 */
export function normalizeEducatorLookupCode(raw) {
  return String(raw || "")
    .trim()
    .toUpperCase();
}

/**
 * Computes lifecycle status ("upcoming" | "live" | "closed") deterministically against `nowMs`.
 */
export function getRadarExamStatus(test, nowMs = Date.now()) {
  if (!test || typeof test !== "object") return "closed";
  if (test.isActive === false) return "closed";
  const openMs = parseRadarTimestampMs(test.openDate);
  if (!Number.isNaN(openMs) && nowMs < openMs) {
    return "upcoming";
  }
  const closeMs = parseRadarTimestampMs(test.closeDate || test.expiryDate);
  if (!Number.isNaN(closeMs) && nowMs > closeMs) {
    return "closed";
  }
  return "live";
}

/**
 * Formats remaining time until `target` (ms or ISO string) relative to `nowMs`.
 * Returns null if `target` is missing/invalid, or "Now" if already reached.
 */
export function formatRadarCountdown(target, nowMs = Date.now()) {
  const targetMs = parseRadarTimestampMs(target);
  if (Number.isNaN(targetMs)) return null;

  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) return "Now";

  if (diffMs < MINUTE_MS) {
    return `${Math.max(1, Math.ceil(diffMs / 1000))}s`;
  }
  if (diffMs < HOUR_MS) {
    return `${Math.ceil(diffMs / MINUTE_MS)}m`;
  }
  if (diffMs < DAY_MS) {
    const hours = Math.floor(diffMs / HOUR_MS);
    const mins = Math.floor((diffMs % HOUR_MS) / MINUTE_MS);
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  const days = Math.floor(diffMs / DAY_MS);
  const hours = Math.floor((diffMs % DAY_MS) / HOUR_MS);
  return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
}

/**
 * Finds the shortest delay (ms) until the next `openDate` or `closeDate`/`expiryDate` transition.
 * Returns null when no future transitions exist; caps wait at 6 hours to prevent 32-bit timer overflow.
 */
export function computeRadarNextTransitionMs(tests, nowMs = Date.now()) {
  if (!Array.isArray(tests) || tests.length === 0) return null;

  let minDeltaMs = Number.POSITIVE_INFINITY;
  for (let i = 0; i < tests.length; i += 1) {
    const t = tests[i];
    if (!t || typeof t !== "object") continue;

    const openMs = parseRadarTimestampMs(t.openDate);
    if (!Number.isNaN(openMs) && openMs > nowMs) {
      const delta = openMs - nowMs;
      if (delta < minDeltaMs) minDeltaMs = delta;
    }

    const closeMs = parseRadarTimestampMs(t.closeDate || t.expiryDate);
    if (!Number.isNaN(closeMs) && closeMs > nowMs) {
      const delta = closeMs - nowMs;
      if (delta < minDeltaMs) minDeltaMs = delta;
    }
  }

  if (!Number.isFinite(minDeltaMs)) return null;
  // +50ms buffer ensures timer callback runs strictly after boundary
  return Math.max(1000, Math.min(minDeltaMs + 50, MAX_TIMER_DELAY_MS));
}

/**
 * Strictly whitelists public non-PII fields for an educator profile.
 * Never exposes email, phone, billing, credentials, or internal flags.
 */
export function sanitizePublicEducator(uid, rawUser) {
  const safeUid = String(uid || rawUser?.uid || "").trim();
  if (!safeUid) return null;

  const rawCode =
    rawUser?.examinerId || rawUser?.examinerCode || rawUser?.rollNo || "";
  const safeName = String(rawUser?.name || "").trim() || "Verified Educator";
  const safeCollege =
    String(rawUser?.college || "").trim() || "Independent Educator";

  return {
    uid: safeUid,
    name: safeName,
    code: normalizeEducatorLookupCode(rawCode),
    college: safeCollege,
    followerCount: Math.max(0, Number(rawUser?.followerCount) || 0),
  };
}

/**
 * Strips heavy payloads, PII, and locked join codes from a radar exam card.
 * `code` is included ONLY when `directEntry === true` AND status === "live".
 */
export function sanitizeRadarTestForStudent(test, nowMs = Date.now()) {
  if (!test || typeof test !== "object") return null;

  const status = getRadarExamStatus(test, nowMs);
  const questionCount =
    Number(test.questionCount) ||
    (Array.isArray(test.questions) ? test.questions.length : 0);

  const {
    questions: _questions,
    submissions: _submissions,
    code: rawCode,
    creatorEmail: _creatorEmail,
    examinerEmail: _examinerEmail,
    answerKey: _answerKey,
    answers: _answers,
    ...rest
  } = test;

  const directEntry = Boolean(test.directEntry);
  const canExposeDirectCode = directEntry && status === "live" && Boolean(rawCode);

  return {
    ...rest,
    questionCount,
    status,
    hasPasscode: Boolean(rawCode),
    ...(canExposeDirectCode ? { code: String(rawCode) } : {}),
  };
}

/**
 * Single O(N) pass grouping radar exams by educator UID + computing global lifecycle counts.
 */
export function groupRadarByEducator(tests, nowMs = Date.now()) {
  const byEducator = Object.create(null);
  const counts = { all: 0, live: 0, upcoming: 0, closed: 0 };

  if (!Array.isArray(tests)) {
    return { byEducator, counts };
  }

  for (let i = 0; i < tests.length; i += 1) {
    const test = tests[i];
    if (!test || typeof test !== "object") continue;

    const status = getRadarExamStatus(test, nowMs);
    counts.all += 1;
    counts[status] += 1;

    const creatorUid = String(test.creatorUid || "").trim();
    if (!creatorUid) continue;

    let bucket = byEducator[creatorUid];
    if (!bucket) {
      bucket = { all: 0, live: 0, upcoming: 0, closed: 0, tests: [] };
      byEducator[creatorUid] = bucket;
    }
    bucket.all += 1;
    bucket[status] += 1;
    bucket.tests.push(test);
  }

  return { byEducator, counts };
}

/**
 * Filters and sorts radar feed items in O(N log N) with deterministic priority:
 * Live exams first -> Upcoming (soonest openDate) -> Closed (most recent).
 */
export function filterRadarFeed(
  tests,
  {
    educatorUid = "ALL",
    statusFilter = "all",
    searchQuery = "",
    nowMs = Date.now(),
  } = {},
) {
  if (!Array.isArray(tests) || tests.length === 0) return [];

  const q = String(searchQuery || "").trim().toLowerCase();
  const wantEducator = educatorUid && educatorUid !== "ALL" ? educatorUid : null;
  const wantStatus = statusFilter && statusFilter !== "all" ? statusFilter : null;

  const filtered = [];
  for (let i = 0; i < tests.length; i += 1) {
    const test = tests[i];
    if (!test || typeof test !== "object") continue;

    if (wantEducator && test.creatorUid !== wantEducator) continue;

    const status = getRadarExamStatus(test, nowMs);
    if (wantStatus && status !== wantStatus) continue;

    if (q) {
      const haystack = `${test.title || ""} ${test.subject || ""} ${test.creatorName || ""}`.toLowerCase();
      if (!haystack.includes(q)) continue;
    }

    filtered.push({ test, status });
  }

  const rank = { live: 0, upcoming: 1, closed: 2 };
  filtered.sort((a, b) => {
    const rDiff = (rank[a.status] ?? 3) - (rank[b.status] ?? 3);
    if (rDiff !== 0) return rDiff;

    if (a.status === "upcoming") {
      const aOpen = parseRadarTimestampMs(a.test.openDate) || Number.MAX_SAFE_INTEGER;
      const bOpen = parseRadarTimestampMs(b.test.openDate) || Number.MAX_SAFE_INTEGER;
      return aOpen - bOpen;
    }

    const aCreated = parseRadarTimestampMs(a.test.createdAt) || 0;
    const bCreated = parseRadarTimestampMs(b.test.createdAt) || 0;
    return bCreated - aCreated;
  });

  return filtered.map((item) => item.test);
}
