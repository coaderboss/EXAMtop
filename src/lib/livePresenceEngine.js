// src/lib/livePresenceEngine.js
/**
 * Pure DSA Live Presence & Heartbeat Telemetry Engine
 * - O(N) single-pass active session aggregation with O(1) roll/UID deduplication
 * - Heartbeat TTL filtering eliminates dead-tab / crashed-device ghosts
 * - Shared across Student Heartbeat, Exam Fetch Multi-Device Lock, Admin Monitor & Examiner Overview
 */

export const LIVE_HEARTBEAT_INTERVAL_MS = 30_000; // 30s lightweight ping
export const LIVE_SESSION_TTL_MS = 120_000; // 2m grace (4 missed heartbeats -> stale ghost)
export const MAX_TELEMETRY_CANDIDATES = 250;

/**
 * Resolves the authoritative numeric heartbeat epoch (ms) from a live_sessions record.
 * Returns 0 if no valid heartbeat/epoch exists.
 * @param {object|null|undefined} session
 * @returns {number}
 */
export function resolveSessionLastPingMs(session) {
  if (!session || typeof session !== "object") return 0;
  const raw = session.lastPing ?? session.updatedAt ?? session.timestamp;
  const num = Number(raw);
  if (Number.isFinite(num) && num > 1_000_000_000_000) {
    return num;
  }
  if (Number.isFinite(num) && num > 1_000_000_000) {
    return num * 1000;
  }
  if (typeof raw === "string" && raw.trim()) {
    const parsed = Date.parse(raw.trim());
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

/**
 * Checks whether a session heartbeat is fresh relative to `nowMs`.
 * Legacy entries lacking any numeric heartbeat (`lastPing === 0`) are treated as stale
 * unless `allowMissingPingFallback` is explicitly enabled.
 * @param {object|null|undefined} session
 * @param {number} nowMs
 * @param {{ttlMs?: number, allowMissingPingFallback?: boolean}} options
 * @returns {boolean}
 */
export function isLiveSessionFresh(
  session,
  nowMs = Date.now(),
  { ttlMs = LIVE_SESSION_TTL_MS, allowMissingPingFallback = false } = {},
) {
  if (!session || typeof session !== "object") return false;
  const pingMs = resolveSessionLastPingMs(session);
  if (pingMs === 0) {
    return Boolean(allowMissingPingFallback);
  }
  return nowMs - pingMs <= ttlMs;
}

/**
 * Builds canonical deduplication identity for a live candidate (`roll` when valid, else `uid`).
 * Ensures multiple auth/tab sessions for the same student roll never double-count live metrics.
 */
function buildCandidateIdentityKey(uid, session) {
  const rawRoll = String(session?.roll || "")
    .trim()
    .toLowerCase();
  if (rawRoll && rawRoll !== "n/a" && rawRoll !== "noroll" && rawRoll !== "guest") {
    return `roll:${rawRoll}`;
  }
  return `uid:${uid}`;
}

/**
 * Single-pass O(N) DSA aggregator over `live_sessions/${testId}` records.
 * Filters out stale ghosts, deduplicates active candidates in O(1) via hash Map,
 * collects `staleKeys` for atomic pruning, and sorts active candidates by freshest heartbeat.
 * @param {object|null|undefined} rawSessionsMap
 * @param {number} nowMs
 * @param {{ttlMs?: number, maxCandidates?: number}} options
 */
export function aggregateLiveSessions(
  rawSessionsMap,
  nowMs = Date.now(),
  { ttlMs = LIVE_SESSION_TTL_MS, maxCandidates = MAX_TELEMETRY_CANDIDATES } = {},
) {
  if (!rawSessionsMap || typeof rawSessionsMap !== "object") {
    return {
      liveCount: 0,
      rawCount: 0,
      candidates: [],
      staleKeys: [],
    };
  }

  const entries = Object.entries(rawSessionsMap);
  const dedupedByIdentity = new Map();
  const staleKeys = [];
  let rawCount = 0;

  for (let i = 0; i < entries.length; i += 1) {
    const [sessionUid, session] = entries[i];
    if (!sessionUid) continue;
    rawCount += 1;

    if (!session || typeof session !== "object") {
      staleKeys.push(sessionUid);
      continue;
    }

    const pingMs = resolveSessionLastPingMs(session);
    const ageMs = pingMs > 0 ? Math.max(0, nowMs - pingMs) : Number.POSITIVE_INFINITY;
    if (pingMs === 0 || nowMs - pingMs > ttlMs) {
      staleKeys.push(sessionUid);
      continue;
    }

    const identityKey = buildCandidateIdentityKey(sessionUid, session);
    const record = {
      uid: sessionUid,
      name: String(session.name || "Student").trim() || "Student",
      roll: String(session.roll || "N/A").trim() || "N/A",
      joinedAt: session.joinedAt ? String(session.joinedAt) : "",
      lastPing: pingMs,
      ageMs,
      step: session.step === "review" ? "review" : "exam",
    };

    const existing = dedupedByIdentity.get(identityKey);
    if (!existing) {
      dedupedByIdentity.set(identityKey, record);
    } else if (record.lastPing > existing.lastPing) {
      // Keep fresher session; mark superseded duplicate key as stale
      staleKeys.push(existing.uid);
      dedupedByIdentity.set(identityKey, record);
    } else {
      staleKeys.push(sessionUid);
    }
  }

  const candidates = Array.from(dedupedByIdentity.values());
  candidates.sort((a, b) => b.lastPing - a.lastPing);

  return {
    liveCount: candidates.length,
    rawCount,
    candidates: candidates.slice(0, maxCandidates),
    staleKeys,
  };
}

/**
 * Formats millisecond heartbeat age into concise UI badge text.
 * @param {number} ageMs
 * @returns {string}
 */
export function formatLastSeenAgo(ageMs) {
  if (!Number.isFinite(ageMs) || ageMs < 0) return "Active";
  const sec = Math.floor(ageMs / 1000);
  if (sec < 10) return "Just now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  return `${min}m ago`;
}
