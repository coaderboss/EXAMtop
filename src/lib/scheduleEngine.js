// src/lib/scheduleEngine.js
/**
 * Unified Assessment Scheduling & Lifecycle Engine
 * - Deterministic timestamp parsing across Browser (local TZ) and Node/Server (UTC + legacy IST fallback)
 * - Canonical ISO-8601 UTC serialization for database persistence
 * - Native `<input type="datetime-local">` formatting helpers
 * - Single source of truth for exam lifecycle status ("upcoming" | "live" | "closed")
 */

const NAIVE_DATETIME_LOCAL_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/;
const LEGACY_DMY_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const MAX_SAFE_TIMER_MS = 21_600_000; // 6h cap prevents 32-bit signed setTimeout overflow

/**
 * Parses an ISO string, naive datetime-local string, DD/MM/YYYY date, or numeric epoch
 * into finite epoch milliseconds, or NaN if invalid/empty.
 * @param {string|number|Date|null|undefined} value
 * @returns {number}
 */
export function parseScheduleTimestampMs(value) {
  if (value === null || value === undefined || value === "") return Number.NaN;
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isFinite(t) && t > 0 ? t : Number.NaN;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : Number.NaN;
  }

  const str = String(value).trim();
  if (!str) return Number.NaN;

  // 10-digit (seconds) or 13-digit (ms) numeric epoch string
  if (/^\d{10,13}$/.test(str)) {
    const n = Number(str);
    return str.length === 10 ? n * 1000 : n;
  }

  // Legacy en-IN DD/MM/YYYY strings from older createdAt fields
  const dmyMatch = LEGACY_DMY_RE.exec(str);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const utcMs = Date.UTC(year, month - 1, day);
      return Number.isFinite(utcMs) && utcMs > 0 ? utcMs : Number.NaN;
    }
  }

  // Legacy naive datetime-local values without Z/offset:
  // Browser parses in local timezone; a UTC cloud server falls back to +05:30 (IST)
  // so existing un-offset records match Indian examiner wall-clock times.
  if (NAIVE_DATETIME_LOCAL_RE.test(str)) {
    if (
      typeof window === "undefined" &&
      new Date().getTimezoneOffset() === 0
    ) {
      const istParsed = Date.parse(`${str}+05:30`);
      return Number.isFinite(istParsed) && istParsed > 0
        ? istParsed
        : Number.NaN;
    }
    const localParsed = Date.parse(str);
    return Number.isFinite(localParsed) && localParsed > 0
      ? localParsed
      : Number.NaN;
  }

  const parsed = Date.parse(str);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : Number.NaN;
}

/**
 * Normalizes a schedule value into an unambiguous UTC ISO-8601 string ("...Z").
 * Returns "" when empty/cleared, or null if a non-empty value is invalid/unparseable.
 * @param {string|number|Date|null|undefined} value
 * @returns {string|null}
 */
export function toUtcIsoTimestamp(value) {
  if (value === null || value === undefined) return "";
  const raw = typeof value === "string" ? value.trim() : value;
  if (raw === "") return "";
  const ms = parseScheduleTimestampMs(raw);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

/**
 * Converts a stored ISO timestamp, naive datetime-local, or epoch into local
 * `YYYY-MM-DDTHH:mm` format required by `<input type="datetime-local">`.
 * @param {string|number|Date|null|undefined} value
 * @returns {string}
 */
export function toDateTimeLocalValue(value) {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "string" && NAIVE_DATETIME_LOCAL_RE.test(value.trim())) {
    return value.trim().slice(0, 16);
  }
  const ms = parseScheduleTimestampMs(value);
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Resolves the effective closing timestamp string from `closeDate` or legacy `expiryDate`.
 * @param {object|null|undefined} test
 * @returns {string}
 */
export function resolveCloseDateRaw(test) {
  if (!test || typeof test !== "object") return "";
  const closeStr = String(test.closeDate || "").trim();
  if (closeStr) return closeStr;
  return String(test.expiryDate || "").trim();
}

/**
 * Validates and normalizes an exam intake schedule window (`openDate` & `closeDate`).
 * Rejects malformed timestamps and inverted windows (`openDate >= closeDate`).
 * @param {object} params
 * @returns {{valid: boolean, error?: string, openIso?: string, closeIso?: string, openMs?: number, closeMs?: number}}
 */
export function validateScheduleWindow({
  openDate = "",
  closeDate = "",
  requireFutureClose = false,
  nowMs = Date.now(),
} = {}) {
  const openIso = toUtcIsoTimestamp(openDate);
  if (openIso === null) {
    return {
      valid: false,
      error: "Intake Open (Start) time must be a valid date and time.",
    };
  }

  const closeIso = toUtcIsoTimestamp(closeDate);
  if (closeIso === null) {
    return {
      valid: false,
      error: "Intake Close (Expiry) time must be a valid date and time.",
    };
  }

  const openMs = openIso ? Date.parse(openIso) : Number.NaN;
  const closeMs = closeIso ? Date.parse(closeIso) : Number.NaN;

  if (requireFutureClose && Number.isFinite(closeMs) && closeMs <= nowMs) {
    return {
      valid: false,
      error: "Hall intake deadline must be a valid future date and time.",
    };
  }

  if (
    Number.isFinite(openMs) &&
    Number.isFinite(closeMs) &&
    openMs >= closeMs
  ) {
    return {
      valid: false,
      error:
        "Intake Close (Expiry) time must be strictly after Intake Open (Start) time.",
    };
  }

  return {
    valid: true,
    openIso,
    closeIso,
    openMs,
    closeMs,
  };
}

/**
 * Canonical single-source lifecycle evaluator across Examiner Dashboard, Vault, Radar, and Server.
 * Priority: Deleted/Archived/Paused -> Expired Close Window -> Future Open Window -> Live.
 * @param {object|null|undefined} test
 * @param {number} nowMs
 * @returns {"upcoming" | "live" | "closed"}
 */
export function getUnifiedExamLifecycleStatus(test, nowMs = Date.now()) {
  if (!test || typeof test !== "object") return "closed";
  if (
    test.isDeletedByExaminer === true ||
    test.isArchived === true ||
    test.isArchivedForStudents === true ||
    test.isActive === false
  ) {
    return "closed";
  }

  const closeMs = parseScheduleTimestampMs(resolveCloseDateRaw(test));
  if (Number.isFinite(closeMs) && nowMs > closeMs) {
    return "closed";
  }

  const openMs = parseScheduleTimestampMs(test.openDate);
  if (Number.isFinite(openMs) && nowMs < openMs) {
    return "upcoming";
  }

  return "live";
}

/**
 * Computes the shortest delay (ms) until the next scheduled transition across `tests`.
 * Caps at `maxDelayMs` (default 6h) to prevent 32-bit `setTimeout` overflow.
 * @param {Array} tests
 * @param {number} nowMs
 * @param {{maxDelayMs?: number, includeResultPublish?: boolean}} options
 * @returns {number|null}
 */
export function computeNextScheduleTransitionMs(
  tests,
  nowMs = Date.now(),
  { maxDelayMs = MAX_SAFE_TIMER_MS, includeResultPublish = false } = {},
) {
  if (!Array.isArray(tests) || tests.length === 0) return null;

  let minDeltaMs = Number.POSITIVE_INFINITY;
  for (let i = 0; i < tests.length; i += 1) {
    const t = tests[i];
    if (!t || typeof t !== "object" || t.isDeletedByExaminer) continue;

    const candidates = [t.openDate, resolveCloseDateRaw(t)];
    if (includeResultPublish && t.resultPublishTime) {
      candidates.push(t.resultPublishTime);
    }

    for (let j = 0; j < candidates.length; j += 1) {
      const targetMs = parseScheduleTimestampMs(candidates[j]);
      if (Number.isFinite(targetMs) && targetMs > nowMs) {
        const delta = targetMs - nowMs;
        if (delta < minDeltaMs) minDeltaMs = delta;
      }
    }
  }

  if (!Number.isFinite(minDeltaMs)) return null;
  // +250ms buffer ensures React/API ticks occur cleanly after boundary
  return Math.max(500, Math.min(minDeltaMs + 250, maxDelayMs));
}
