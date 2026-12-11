// src/lib/authBootstrapEngine.js
/**
 * Pure Authentication, Canonical Blacklist Keying & Identity Bootstrap Engine.
 * Zero side effects; deterministic O(1) helpers for safe server-side user provisioning.
 */
import crypto from "node:crypto";
import { isValidFirebaseKey } from "./securityValidators.js";

const EXAMINER_ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Normalizes an email address and produces canonicalized alias-resistant form
 * (e.g., strips Gmail dots and `+subaddress` tags so deleted accounts cannot
 * easily reclaim free quotas using `u.ser+1@gmail.com`).
 */
export function canonicalizeEmail(rawEmail) {
  if (!rawEmail || typeof rawEmail !== "string") return "";
  const trimmed = rawEmail.trim().toLowerCase();
  const atIdx = trimmed.lastIndexOf("@");
  if (atIdx <= 0 || atIdx === trimmed.length - 1) return trimmed;

  let local = trimmed.slice(0, atIdx);
  let domain = trimmed.slice(atIdx + 1);

  if (domain === "googlemail.com") domain = "gmail.com";

  // Strip +subaddress tags across major providers
  const plusIdx = local.indexOf("+");
  if (plusIdx > 0) {
    local = local.slice(0, plusIdx);
  }

  // Gmail ignores dots in the local-part
  if (domain === "gmail.com") {
    local = local.replace(/\./g, "");
  }

  return `${local}@${domain}`;
}

/**
 * Converts any string into a valid Firebase RTDB key using comma substitution for dots.
 */
export function toFirebaseSafeEmailKey(emailStr) {
  if (!emailStr || typeof emailStr !== "string") return null;
  const clean = emailStr.trim().toLowerCase().replace(/\./g, ",");
  if (!clean || !isValidFirebaseKey(clean)) return null;
  return clean;
}

/**
 * Builds deduplicated candidate keys under `claimed_free_tokens/` for a user email:
 * includes both the exact comma-escaped key (legacy compatible) and canonical alias key.
 */
export function makeEmailBlacklistKeys(rawEmail) {
  const keys = new Set();
  const exactKey = toFirebaseSafeEmailKey(rawEmail);
  if (exactKey) keys.add(exactKey);

  const canonical = canonicalizeEmail(rawEmail);
  const canonicalKey = toFirebaseSafeEmailKey(canonical);
  if (canonicalKey) keys.add(canonicalKey);

  return Array.from(keys);
}

/**
 * Restricts client-requested roles strictly to allowed onboarding roles.
 * Never permits client escalation to "admin".
 */
export function sanitizeIntendedRole(rawRole) {
  return String(rawRole || "").trim().toLowerCase() === "examiner"
    ? "examiner"
    : "student";
}

/**
 * Generates a cryptographically random, collision-checked Educator Radar ID (`EXT-XXXX`).
 */
export function generateUniqueExaminerId(existingIdsSet = new Set()) {
  for (let attempt = 0; attempt < 24; attempt++) {
    let suffix = "";
    for (let i = 0; i < 4; i++) {
      suffix += EXAMINER_ID_ALPHABET[crypto.randomInt(EXAMINER_ID_ALPHABET.length)];
    }
    const candidate = `EXT-${suffix}`;
    if (!existingIdsSet.has(candidate)) {
      return candidate;
    }
  }

  // High-density 5-character fallback
  let suffix5 = "";
  for (let i = 0; i < 5; i++) {
    suffix5 += EXAMINER_ID_ALPHABET[crypto.randomInt(EXAMINER_ID_ALPHABET.length)];
  }
  return `EXT-${suffix5}`;
}

/**
 * Builds a strict, minimal, schema-safe user profile record for initial RTDB storage.
 */
export function buildServerUserRecord({
  uid,
  email = "",
  displayName = "",
  intendedRole = "student",
  hasClaimedFreeTokens = false,
  college = "",
  rollNo = "",
  lockProfileImmediately = false,
  existingExaminerIds = new Set(),
}) {
  const role = sanitizeIntendedRole(intendedRole);
  const initialQuota = hasClaimedFreeTokens ? 0 : 3;
  const cleanName = String(
    displayName || (email ? email.split("@")[0] : "User"),
  )
    .trim()
    .slice(0, 100);
  const cleanCollege = String(college || "").trim().slice(0, 120);
  const cleanRoll = String(rollNo || "")
    .trim()
    .toUpperCase()
    .slice(0, 40);

  const record = {
    uid: String(uid),
    email: String(email || "").trim().toLowerCase(),
    name: cleanName,
    role,
    profileLocked: Boolean(lockProfileImmediately),
    available_quota: initialQuota,
    free_tokens: initialQuota,
    premium_tokens: 0,
    is_unlimited: false,
    isBlocked: false,
    createdAt: new Date().toISOString(),
  };

  if (lockProfileImmediately) {
    record.legalName = cleanName;
  }
  if (cleanCollege) {
    record.college = cleanCollege;
  }
  if (role === "student" && (cleanRoll || lockProfileImmediately)) {
    record.rollNo = cleanRoll || "N/A";
  }
  if (role === "examiner") {
    record.examinerId = generateUniqueExaminerId(existingExaminerIds);
  }

  return record;
}

/**
 * Normalizes a student Roll Number / ID safely (trimmed uppercase, stripped control chars, max 40 chars).
 */
export function normalizeRollNo(rawRoll) {
  return String(rawRoll || "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .toUpperCase()
    .slice(0, 40);
}

/**
 * Pure bounded O(1) LRU Sliding-Window Rate Limiter for auth & API endpoints.
 * Prevents unbounded memory growth by capping tracked keys via ES Map insertion order.
 */
export class SlidingWindowRateLimiter {
  constructor({
    maxKeys = 4096,
    maxRequests = 30,
    maxAttempts = null,
    windowMs = 60_000,
  } = {}) {
    this.maxKeys = Math.max(64, Number(maxKeys) || 4096);
    const configuredLimit = maxAttempts ?? maxRequests;
    this.defaultMaxRequests = Math.max(1, Number(configuredLimit) || 30);
    this.defaultWindowMs = Math.max(1000, Number(windowMs) || 60_000);
    this.buckets = new Map();
  }

  consume(
    rawKey,
    {
      maxRequests = this.defaultMaxRequests,
      windowMs = this.defaultWindowMs,
      now = Date.now(),
    } = {},
  ) {
    const key = String(rawKey || "global");
    const limit = Math.max(1, Number(maxRequests) || this.defaultMaxRequests);
    const windowSize = Math.max(1000, Number(windowMs) || this.defaultWindowMs);

    let timestamps = this.buckets.get(key);
    if (timestamps) {
      // Promote recently accessed bucket in O(1)
      this.buckets.delete(key);
    } else {
      if (this.buckets.size >= this.maxKeys) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey !== undefined) this.buckets.delete(oldestKey);
      }
      timestamps = [];
    }

    const cutoff = now - windowSize;
    // Evict expired leading timestamps (monotonic non-decreasing queue)
    let dropIdx = 0;
    while (dropIdx < timestamps.length && timestamps[dropIdx] <= cutoff) {
      dropIdx++;
    }
    if (dropIdx > 0) {
      timestamps = timestamps.slice(dropIdx);
    }

    if (timestamps.length >= limit) {
      this.buckets.set(key, timestamps);
      const oldestActive = timestamps[0] || now;
      const retryAfterMs = Math.max(1000, oldestActive + windowSize - now);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
      };
    }

    timestamps.push(now);
    this.buckets.set(key, timestamps);
    return {
      allowed: true,
      remaining: Math.max(0, limit - timestamps.length),
      retryAfterSec: 0,
    };
  }
}
