// src/lib/serverExamCache.js
/**
 * O(1) Bounded LRU TTL Cache + Single-Flight Request Coalescing + Invalid-Code Rate Limiter
 * Designed for 10,000+ concurrent exam join & auto-submit bursts in serverless/Node runtimes.
 */

const MAX_CACHE_ENTRIES = 200;
const MAX_RATE_IPS = 4000;
const RATE_WINDOW_MS = 60_000;

const lruCache = new Map();
const inflightRequests = new Map();
const invalidCodeCounters = new Map();

/**
 * Reads an entry from the bounded LRU cache if present and unexpired.
 * Refreshes recency in O(1) via Map delete + set.
 */
export function getCachedServerValue(key) {
  if (!key || !lruCache.has(key)) return undefined;
  const entry = lruCache.get(key);
  if (Date.now() > entry.expiresAt) {
    lruCache.delete(key);
    return undefined;
  }
  lruCache.delete(key);
  lruCache.set(key, entry);
  return entry.value;
}

/**
 * Inserts or updates an entry in the bounded LRU cache with strict eviction at MAX_CACHE_ENTRIES.
 */
export function setCachedServerValue(key, value, ttlMs = 15_000) {
  if (!key || value === undefined || value === null) return;
  if (lruCache.has(key)) {
    lruCache.delete(key);
  } else if (lruCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = lruCache.keys().next().value;
    lruCache.delete(oldestKey);
  }
  lruCache.set(key, {
    value,
    expiresAt: Date.now() + Math.max(1000, ttlMs),
  });
}

/**
 * Coalesces concurrent cold reads for the exact same key on a warm instance into ONE backend fetch,
 * storing positive results in the bounded TTL LRU cache.
 */
export async function coalesceCachedFetch(key, ttlMs, loaderFn) {
  const hit = getCachedServerValue(key);
  if (hit !== undefined) return hit;

  if (inflightRequests.has(key)) {
    return inflightRequests.get(key);
  }

  const promise = (async () => {
    try {
      const result = await loaderFn();
      if (result !== null && result !== undefined) {
        setCachedServerValue(key, result, ttlMs);
      }
      return result;
    } finally {
      inflightRequests.delete(key);
    }
  })();

  inflightRequests.set(key, promise);
  return promise;
}

export const LEGACY_TESTS_PROBE_KEY = "legacy_tests_nonempty";
const LEGACY_PROBE_TTL_MS = 60_000;

/**
 * Coalesced O(1) limitToFirst(1) probe checking whether the retired legacy `tests/`
 * tree contains any remaining entries so radar and admin catalog can skip full scans.
 */
export async function hasLegacyTestsNode(adminDb, { bypassCache = false } = {}) {
  if (!adminDb) return false;
  if (bypassCache) {
    invalidateServerExamCache(LEGACY_TESTS_PROBE_KEY);
  }
  return coalesceCachedFetch(LEGACY_TESTS_PROBE_KEY, LEGACY_PROBE_TTL_MS, async () => {
    const snap = await adminDb.ref("tests").limitToFirst(1).once("value");
    return snap.exists();
  });
}

/**
 * Invalidates cache entries matching a testId/code when questions or submissions metadata change.
 */
export function invalidateServerExamCache(keyPrefixOrExact) {
  if (!keyPrefixOrExact) {
    lruCache.clear();
    return;
  }
  for (const k of lruCache.keys()) {
    if (k === keyPrefixOrExact || k.startsWith(keyPrefixOrExact)) {
      lruCache.delete(k);
    }
  }
}

/**
 * Extracts client IP safely from proxy headers for rate limiting.
 */
export function getClientIp(req) {
  const xff = req?.headers?.get?.("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim() || "unknown";
  return req?.headers?.get?.("x-real-ip") || "unknown";
}

/**
 * Checks whether an IP is already locked out due to repeated invalid code probes (404).
 * Does NOT throttle shared campus/coaching Wi-Fi IPs fetching valid exam codes!
 */
export function isInvalidCodeRateLimited(ip, maxInvalidPerMin = 30) {
  if (!ip || ip === "unknown") return false;
  const entry = invalidCodeCounters.get(ip);
  if (!entry) return false;
  if (Date.now() - entry.windowStart > RATE_WINDOW_MS) {
    invalidCodeCounters.delete(ip);
    return false;
  }
  return entry.count >= maxInvalidPerMin;
}

/**
 * Records a failed (404) code lookup for brute-force enumeration defense.
 */
export function recordInvalidCodeAttempt(ip) {
  if (!ip || ip === "unknown") return;
  const now = Date.now();
  const existing = invalidCodeCounters.get(ip);
  if (!existing || now - existing.windowStart > RATE_WINDOW_MS) {
    if (invalidCodeCounters.size >= MAX_RATE_IPS) {
      const oldestIp = invalidCodeCounters.keys().next().value;
      invalidCodeCounters.delete(oldestIp);
    }
    invalidCodeCounters.set(ip, { count: 1, windowStart: now });
  } else {
    existing.count += 1;
    invalidCodeCounters.delete(ip);
    invalidCodeCounters.set(ip, existing);
  }
}
