// src/lib/silentCache.js
// DSA-optimized Stale-While-Revalidate (SWR) LRU cache, Zero-Trust Auth Snapshot,
// and React 19 useSyncExternalStore Silent Refresh Bus.

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

export const AUTH_SNAPSHOT_KEY = "examitop_auth_snapshot_v1";
const SWR_STORAGE_PREFIX = "examitop_swr_v1::";
const UI_STATE_PREFIX = "examitop_ui_v1::";
const CACHE_VERSION = 1;
const MAX_MEMORY_ENTRIES = 120;
const MAX_STORAGE_VALUE_CHARS = 512 * 1024;
const DEFAULT_SWR_TTL_MS = 30 * 60 * 1000; // 30 mins
const MAX_AUTH_SNAPSHOT_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const REFRESH_THROTTLE_MS = 500;

const ALLOWED_ROLES = new Set(["student", "examiner", "admin"]);
const AUTH_DISPLAY_FIELDS = [
  "uid",
  "email",
  "photoURL",
  "displayName",
  "role",
  "profileLocked",
  "rollNo",
  "examinerId",
  "available_quota",
  "free_tokens",
  "premium_tokens",
  "is_unlimited",
  "unlimited_expiry_date",
  "plan",
  "isAnonymous",
];

// Sensitive keys that must NEVER be persisted to SWR browser storage
const FORBIDDEN_CACHE_KEYS = new Set([
  "correct",
  "correctInt",
  "password",
  "idToken",
  "token",
  "secret",
  "privateKey",
]);

/**
 * O(1) Bounded LRU Cache backed by ES Map insertion order.
 */
export class BoundedLRUCache {
  constructor(maxEntries = MAX_MEMORY_ENTRIES) {
    this.maxEntries = Math.max(1, maxEntries);
    this.map = new Map();
  }

  get(key) {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (entry.expiresAt > 0 && Date.now() > entry.expiresAt) {
      this.map.delete(key);
      return null;
    }
    // Promote to most-recently-used in O(1)
    this.map.delete(key);
    this.map.set(key, entry);
    return entry;
  }

  set(key, data, ttlMs = DEFAULT_SWR_TTL_MS) {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) this.map.delete(oldestKey);
    }
    const now = Date.now();
    this.map.set(key, {
      data,
      updatedAt: now,
      expiresAt: ttlMs > 0 ? now + ttlMs : 0,
    });
  }

  delete(key) {
    this.map.delete(key);
  }

  deleteByPrefix(prefix) {
    for (const key of this.map.keys()) {
      if (String(key).startsWith(prefix)) {
        this.map.delete(key);
      }
    }
  }

  clear() {
    this.map.clear();
  }
}

const memorySwr = new BoundedLRUCache(MAX_MEMORY_ENTRIES);
let activeScopeUid = null;

/**
 * Evicts expired or oldest SWR entries in sessionStorage when QuotaExceededError occurs.
 */
function evictStaleSessionSwr(maxEvictions = 8) {
  if (typeof window === "undefined") return;
  try {
    const entries = [];
    const now = Date.now();
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (!k || !k.startsWith(SWR_STORAGE_PREFIX)) continue;
      let updatedAt = 0;
      let expired = false;
      try {
        const parsed = JSON.parse(window.sessionStorage.getItem(k) || "{}");
        updatedAt = Number(parsed.updatedAt) || 0;
        expired = parsed.expiresAt > 0 && now > parsed.expiresAt;
      } catch {
        expired = true;
      }
      entries.push({ key: k, updatedAt, expired });
    }
    // Remove expired entries first, then oldest updatedAt
    entries.sort((a, b) => {
      if (a.expired !== b.expired) return a.expired ? -1 : 1;
      return a.updatedAt - b.updatedAt;
    });
    const limit = Math.min(entries.length, maxEvictions);
    for (let i = 0; i < limit; i++) {
      window.sessionStorage.removeItem(entries[i].key);
    }
  } catch {
    // Ignore storage inspection errors
  }
}

function sanitizeForStorage(val, depth = 0) {
  if (depth > 8 || val === null || typeof val !== "object") return val;
  if (Array.isArray(val)) {
    return val.map((item) => sanitizeForStorage(item, depth + 1));
  }
  const clean = {};
  for (const [k, v] of Object.entries(val)) {
    if (FORBIDDEN_CACHE_KEYS.has(k)) continue;
    clean[k] = sanitizeForStorage(v, depth + 1);
  }
  return clean;
}

function buildScopedKey(uid, cacheKey) {
  return `${uid || "anon"}::${cacheKey}`;
}

/**
 * Sets current authenticated UID and purges all caches & route UI state if account changes.
 */
export function setActiveCacheUid(uid) {
  const nextUid = uid ? String(uid) : null;
  if (activeScopeUid && activeScopeUid !== nextUid) {
    clearAllSessionData();
  }
  activeScopeUid = nextUid;
}

export function getActiveCacheUid() {
  return activeScopeUid;
}

/**
 * Persists a strictly non-sensitive display-only Auth snapshot for <1ms refresh rehydration.
 */
export function saveAuthSnapshot(userObj) {
  if (typeof window === "undefined") return;
  if (!userObj || !userObj.uid || userObj.isAnonymous) {
    clearAuthSnapshot();
    return;
  }
  if (!ALLOWED_ROLES.has(userObj.role)) return;

  const displaySafe = {};
  for (const field of AUTH_DISPLAY_FIELDS) {
    if (userObj[field] !== undefined) {
      displaySafe[field] = userObj[field];
    }
  }

  try {
    window.localStorage.setItem(
      AUTH_SNAPSHOT_KEY,
      JSON.stringify({
        v: CACHE_VERSION,
        savedAt: Date.now(),
        user: displaySafe,
      }),
    );
  } catch {
    // Ignore QuotaExceededError / storage disabled
  }
}

/**
 * Reads and validates cached Auth display snapshot. Fail-closed on corruption or expiry.
 */
export function readAuthSnapshot() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AUTH_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      parsed.v !== CACHE_VERSION ||
      !parsed.user ||
      typeof parsed.user.uid !== "string" ||
      !ALLOWED_ROLES.has(parsed.user.role) ||
      parsed.user.isAnonymous
    ) {
      clearAuthSnapshot();
      return null;
    }
    if (
      !Number.isFinite(parsed.savedAt) ||
      Date.now() - parsed.savedAt > MAX_AUTH_SNAPSHOT_AGE_MS
    ) {
      clearAuthSnapshot();
      return null;
    }
    return parsed.user;
  } catch {
    clearAuthSnapshot();
    return null;
  }
}

export function clearAuthSnapshot() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(AUTH_SNAPSHOT_KEY);
  } catch {
    // Ignore storage error
  }
}

/**
 * Writes scoped SWR entry into O(1) memory LRU + compact sessionStorage mirror.
 */
export function setSwrCache(uid, key, data, ttlMs = DEFAULT_SWR_TTL_MS) {
  if (!uid || !key) return;
  const scoped = buildScopedKey(uid, key);
  const safeData = sanitizeForStorage(data);
  memorySwr.set(scoped, safeData, ttlMs);

  if (typeof window !== "undefined") {
    try {
      const now = Date.now();
      const payload = JSON.stringify({
        v: CACHE_VERSION,
        updatedAt: now,
        expiresAt: ttlMs > 0 ? now + ttlMs : 0,
        data: safeData,
      });
      if (payload.length <= MAX_STORAGE_VALUE_CHARS) {
        const storageKey = `${SWR_STORAGE_PREFIX}${scoped}`;
        try {
          window.sessionStorage.setItem(storageKey, payload);
        } catch {
          // Evict expired/oldest SWR entries once on storage quota pressure and retry
          evictStaleSessionSwr(12);
          try {
            window.sessionStorage.setItem(storageKey, payload);
          } catch {
            // Still over quota: memory LRU remains authoritative for this session
          }
        }
      }
    } catch {
      // Ignore serialization error
    }
  }
}

/**
 * Reads scoped SWR entry in O(1) from memory LRU, hydrating from sessionStorage on page reload.
 */
export function getSwrCache(uid, key) {
  if (!uid || !key) return null;
  const scoped = buildScopedKey(uid, key);
  const mem = memorySwr.get(scoped);
  if (mem) return mem.data;

  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${SWR_STORAGE_PREFIX}${scoped}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.v !== CACHE_VERSION) {
      window.sessionStorage.removeItem(`${SWR_STORAGE_PREFIX}${scoped}`);
      return null;
    }
    if (parsed.expiresAt > 0 && Date.now() > parsed.expiresAt) {
      window.sessionStorage.removeItem(`${SWR_STORAGE_PREFIX}${scoped}`);
      return null;
    }
    const remainingTtl =
      parsed.expiresAt > 0 ? Math.max(1000, parsed.expiresAt - Date.now()) : 0;
    memorySwr.set(scoped, parsed.data, remainingTtl);
    return parsed.data;
  } catch {
    return null;
  }
}

export function invalidateSwrCache(uid, key) {
  if (!uid || !key) return;
  const scoped = buildScopedKey(uid, key);
  memorySwr.delete(scoped);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(`${SWR_STORAGE_PREFIX}${scoped}`);
    } catch {
      // Ignore
    }
  }
}

export function invalidateSwrKeys(uid, keys) {
  if (!uid || !Array.isArray(keys)) return;
  for (let i = 0; i < keys.length; i++) {
    invalidateSwrCache(uid, keys[i]);
  }
}

export function clearAllSwrCaches() {
  memorySwr.clear();
  if (typeof window === "undefined") return;
  try {
    const toRemove = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(SWR_STORAGE_PREFIX)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      window.sessionStorage.removeItem(k);
    }
  } catch {
    // Ignore storage error
  }
}

export function clearAllUiStates() {
  if (typeof window === "undefined") return;
  try {
    const toRemove = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (
        k &&
        (k.startsWith(UI_STATE_PREFIX) || k === "examitop_studio_active_session")
      ) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      window.sessionStorage.removeItem(k);
    }
  } catch {
    // Ignore storage error
  }
}

/**
 * Purges all cached SWR payloads and route UI state snapshots for logout/account switches.
 */
export function clearAllSessionData() {
  clearAllSwrCaches();
  clearAllUiStates();
}

// ---------------------------------------------------------------------------
// Global Reactive Sync Store (useSyncExternalStore-safe immutable snapshots)
// ---------------------------------------------------------------------------

const SERVER_SYNC_SNAPSHOT = Object.freeze({
  isSyncing: false,
  activeCount: 0,
  lastSyncedAt: 0,
  syncEpoch: 0,
});

let currentSyncSnapshot = SERVER_SYNC_SNAPSHOT;
const syncListeners = new Set();
const activeSyncTokens = new Map(); // symbol/string -> count
const refreshHandlers = new Map(); // id -> async () => void
let lastGlobalRefreshAt = 0;

function emitSyncChange() {
  for (const listener of syncListeners) {
    try {
      listener();
    } catch {
      // Isolate listener errors
    }
  }
}

function updateSyncSnapshot(partial) {
  currentSyncSnapshot = Object.freeze({
    ...currentSyncSnapshot,
    ...partial,
  });
  emitSyncChange();
}

export function subscribeSyncState(listener) {
  syncListeners.add(listener);
  return () => syncListeners.delete(listener);
}

export function getSyncSnapshot() {
  return currentSyncSnapshot;
}

export function getServerSyncSnapshot() {
  return SERVER_SYNC_SNAPSHOT;
}

/**
 * Marks a background sync operation as active without blocking rendered UI.
 */
export function beginSync(tag = "default") {
  activeSyncTokens.set(tag, (activeSyncTokens.get(tag) || 0) + 1);
  let total = 0;
  for (const count of activeSyncTokens.values()) total += count;
  updateSyncSnapshot({
    isSyncing: total > 0,
    activeCount: total,
  });
}

export function endSync(tag = "default", didComplete = true) {
  const cur = activeSyncTokens.get(tag) || 0;
  if (cur <= 1) activeSyncTokens.delete(tag);
  else activeSyncTokens.set(tag, cur - 1);

  let total = 0;
  for (const count of activeSyncTokens.values()) total += count;
  updateSyncSnapshot({
    isSyncing: total > 0,
    activeCount: total,
    ...(didComplete ? { lastSyncedAt: Date.now() } : {}),
  });
}

/**
 * Registers an active route/component background refresh callback.
 */
export function registerRefreshHandler(id, handlerFn) {
  if (!id || typeof handlerFn !== "function") return () => {};
  refreshHandlers.set(id, handlerFn);
  return () => {
    if (refreshHandlers.get(id) === handlerFn) {
      refreshHandlers.delete(id);
    }
  };
}

/**
 * Triggers silent in-place refresh across all active mounted modules without browser reload.
 * Throttled cleanly to prevent spam clicks or tab-switch storms.
 */
export async function triggerSilentRefresh(reason = "manual") {
  const now = Date.now();
  if (
    reason !== "force" &&
    reason !== "broadcast" &&
    now - lastGlobalRefreshAt < REFRESH_THROTTLE_MS
  ) {
    return false;
  }
  lastGlobalRefreshAt = now;

  const tag = `refresh_${now}`;
  beginSync(tag);
  updateSyncSnapshot({ syncEpoch: currentSyncSnapshot.syncEpoch + 1 });

  try {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("examitop:silent-refresh", { detail: { reason } }),
      );
    }
    const tasks = [];
    for (const handler of refreshHandlers.values()) {
      tasks.push(Promise.resolve().then(() => handler(reason)));
    }
    await Promise.allSettled(tasks);
    return true;
  } finally {
    endSync(tag, true);
  }
}

/**
 * React 19 hook subscribing safely to silent background sync state with zero hydration mismatch.
 */
export function useSilentSyncState() {
  return useSyncExternalStore(
    subscribeSyncState,
    getSyncSnapshot,
    getServerSyncSnapshot,
  );
}

/**
 * Registers a stable background refresh handler for a page/module cleanly without stale closures.
 */
export function useSilentRefreshHandler(id, handler) {
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });

  useEffect(() => {
    if (!id) return undefined;
    return registerRefreshHandler(id, (reason) => handlerRef.current?.(reason));
  }, [id]);
}

// ---------------------------------------------------------------------------
// Phase 2 Additions: O(N) Diffing, In-Flight Coalescing, useSilentQuery & UI State Persistence
// ---------------------------------------------------------------------------

/**
 * Computes an O(N) deterministic structural fingerprint check between two arrays.
 * Returns true if contents differ and state needs updating, false if identical.
 *
 * @param {Array} prevArr
 * @param {Array} nextArr
 * @param {(item: any) => string} fingerprintFn
 * @returns {boolean}
 */
export function hasCollectionChanged(prevArr, nextArr, fingerprintFn) {
  if (prevArr === nextArr) return false;
  if (!Array.isArray(prevArr) || !Array.isArray(nextArr)) return true;
  if (prevArr.length !== nextArr.length) return true;
  for (let i = 0; i < prevArr.length; i++) {
    if (fingerprintFn(prevArr[i]) !== fingerprintFn(nextArr[i])) {
      return true;
    }
  }
  return false;
}

/**
 * O(1) In-Flight Request Coalescer: guarantees concurrent callers share one active Promise.
 *
 * @param {Map<string, Promise<any>>} inflightMap
 * @param {string} key
 * @param {() => Promise<any>} taskFn
 * @returns {Promise<any>}
 */
export function runCoalesced(inflightMap, key, taskFn) {
  const existing = inflightMap.get(key);
  if (existing) return existing;
  const promise = Promise.resolve()
    .then(taskFn)
    .finally(() => {
      if (inflightMap.get(key) === promise) {
        inflightMap.delete(key);
      }
    });
  inflightMap.set(key, promise);
  return promise;
}

const silentQueryInflight = new Map();

/**
 * React 19 Stale-While-Revalidate (SWR) hook with zero SSR hydration mismatch and zero full-screen spinner on cached hits.
 *
 * @template T
 * @param {string|null} uid
 * @param {string} cacheKey
 * @param {() => Promise<T>} fetcherFn
 * @param {{ enabled?: boolean, ttlMs?: number, initialData?: T, isEqual?: (prev: T, next: T) => boolean }} options
 */
export function useSilentQuery(uid, cacheKey, fetcherFn, options = {}) {
  const {
    enabled = true,
    ttlMs = DEFAULT_SWR_TTL_MS,
    initialData = null,
    isEqual = null,
  } = options;

  const [data, setData] = useState(initialData);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const fetcherRef = useRef(fetcherFn);
  const isEqualRef = useRef(isEqual);
  const dataRef = useRef(data);

  useEffect(() => {
    fetcherRef.current = fetcherFn;
    isEqualRef.current = isEqual;
    dataRef.current = data;
  });

  const revalidate = useCallback(
    async ({ silent = true } = {}) => {
      if (!enabled || !uid || !cacheKey) return null;
      const syncTag = `swr_${cacheKey}`;
      beginSync(syncTag);
      setIsRefreshing(true);

      try {
        const fresh = await runCoalesced(
          silentQueryInflight,
          buildScopedKey(uid, cacheKey),
          () => fetcherRef.current(),
        );
        setSwrCache(uid, cacheKey, fresh, ttlMs);
        const eqFn = isEqualRef.current;
        const unchanged =
          eqFn && dataRef.current !== null && eqFn(dataRef.current, fresh);
        if (!unchanged) {
          setData(fresh);
        }
        setError(null);
        return fresh;
      } catch (err) {
        if (!silent) setError(err);
        return null;
      } finally {
        setIsRefreshing(false);
        setIsLoading(false);
        endSync(syncTag, true);
      }
    },
    [enabled, uid, cacheKey, ttlMs],
  );

  // Hydrate immediately from SWR cache on mount / UID switch, then refresh silently in background
  useEffect(() => {
    if (!enabled || !uid || !cacheKey) return undefined;
    let cancelled = false;

    Promise.resolve().then(() => {
      if (cancelled) return;
      const cached = getSwrCache(uid, cacheKey);
      if (cached !== null) {
        setData(cached);
        setIsLoading(false);
        revalidate({ silent: true });
      } else {
        setIsLoading(true);
        revalidate({ silent: false });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [enabled, uid, cacheKey, revalidate]);

  useSilentRefreshHandler(`swr_${uid || "none"}_${cacheKey}`, async () => {
    await revalidate({ silent: true });
  });

  return {
    data,
    setData,
    isLoading,
    isRefreshing,
    error,
    refresh: () => revalidate({ silent: true }),
  };
}

/**
 * Pure session-scoped UI state readers/writers (filters, active tabs, selected item) across page reload.
 */
export function readRouteUiState(routeKey) {
  if (typeof window === "undefined" || !routeKey) return null;
  try {
    const raw = window.sessionStorage.getItem(`${UI_STATE_PREFIX}${routeKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.v === CACHE_VERSION ? parsed.state : null;
  } catch {
    return null;
  }
}

export function writeRouteUiState(routeKey, stateObj) {
  if (typeof window === "undefined" || !routeKey) return;
  try {
    window.sessionStorage.setItem(
      `${UI_STATE_PREFIX}${routeKey}`,
      JSON.stringify({ v: CACHE_VERSION, updatedAt: Date.now(), state: stateObj }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * React 19 hook persisting lightweight UI state (tabs, filters, pagination) across browser reload
 * with zero SSR hydration mismatch and 150ms debounced storage writes.
 *
 * @template T
 * @param {string} routeKey
 * @param {T} initialState
 * @returns {[T, (updater: T | ((prev: T) => T)) => void]}
 */
export function useRouteUiState(routeKey, initialState) {
  const [state, setState] = useState(initialState);
  const writeTimerRef = useRef(null);
  const hydratedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      const saved = readRouteUiState(routeKey);
      hydratedRef.current = true;
      if (saved && typeof saved === "object") {
        setState((prev) => ({ ...prev, ...saved }));
      }
    });
    return () => {
      cancelled = true;
      clearTimeout(writeTimerRef.current);
    };
  }, [routeKey]);

  const setPersistedState = useCallback(
    (updater) => {
      setState((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        if (hydratedRef.current) {
          clearTimeout(writeTimerRef.current);
          writeTimerRef.current = setTimeout(() => {
            writeRouteUiState(routeKey, next);
          }, 150);
        }
        return next;
      });
    },
    [routeKey],
  );

  return [state, setPersistedState];
}

// ---------------------------------------------------------------------------
// Phase 6: Zero-Echo Cross-Tab BroadcastChannel Sync & Targeted Invalidation
// ---------------------------------------------------------------------------

export const SYNC_CHANNEL_NAME = "examitop_sync_channel_v1";
const MAX_BROADCAST_AGE_MS = 60 * 1000;
const BROADCAST_THROTTLE_MS = 250;

let instanceTabId = null;
let sharedBroadcastChannel = null;
const broadcastLastSentMap = new Map(); // throttled key -> timestamp
const crossTabSubscribers = new Set(); // Set<{ onAuthInvalidated?: (msg) => void }>

export function getTabId() {
  if (instanceTabId) return instanceTabId;
  if (
    typeof globalThis !== "undefined" &&
    globalThis.crypto &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    instanceTabId = globalThis.crypto.randomUUID();
  } else {
    instanceTabId = `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
  return instanceTabId;
}

/**
 * Pure deterministic message dispatcher with self-echo filtering and expiry checks.
 */
export function createCrossTabRouter({
  tabId,
  getActiveUid,
  onInvalidateKeys,
  onAuthEvent,
}) {
  return (msg) => {
    if (!msg || typeof msg !== "object") return false;
    // Zero-echo guard: ignore messages sent by this tab itself
    if (!msg.tabId || msg.tabId === tabId) return false;
    // Replay/stale guard
    if (
      !Number.isFinite(msg.sentAt) ||
      Math.abs(Date.now() - msg.sentAt) > MAX_BROADCAST_AGE_MS
    ) {
      return false;
    }

    const currentUid = getActiveUid ? getActiveUid() : null;

    if (msg.type === "AUTH_LOGOUT" || msg.type === "AUTH_SWITCH") {
      if (msg.type === "AUTH_LOGOUT" || (msg.nextUid && msg.nextUid !== currentUid)) {
        onAuthEvent?.(msg);
      }
      return true;
    }

    if (msg.type === "CACHE_INVALIDATE") {
      if (!msg.uid || msg.uid !== currentUid) return false;
      const keys = Array.isArray(msg.keys)
        ? msg.keys.filter((k) => typeof k === "string" && k.length > 0)
        : [];
      if (keys.length > 0) {
        onInvalidateKeys?.(msg.uid, keys, msg.reason || "broadcast");
      }
      return true;
    }

    if (msg.type === "REFRESH_HINT") {
      if (msg.uid && msg.uid !== currentUid) return false;
      onInvalidateKeys?.(currentUid, [], msg.reason || "broadcast");
      return true;
    }

    return false;
  };
}

function getOrCreateChannel() {
  if (typeof BroadcastChannel === "undefined") return null;
  if (sharedBroadcastChannel) return sharedBroadcastChannel;
  try {
    sharedBroadcastChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
    const dispatch = createCrossTabRouter({
      tabId: getTabId(),
      getActiveUid: () => activeScopeUid,
      onInvalidateKeys: (uid, keys) => {
        if (uid && keys.length > 0) {
          invalidateSwrKeys(uid, keys);
        }
        // Trigger background SWR/data revalidation across active handlers in receiving tab
        void triggerSilentRefresh("broadcast");
      },
      onAuthEvent: (msg) => {
        clearAuthSnapshot();
        clearAllSessionData();
        setActiveCacheUid(msg.type === "AUTH_SWITCH" ? msg.nextUid || null : null);
        for (const sub of crossTabSubscribers) {
          try {
            sub?.onAuthInvalidated?.(msg);
          } catch {
            // Isolate subscriber errors
          }
        }
      },
    });
    sharedBroadcastChannel.onmessage = (event) => {
      dispatch(event?.data);
    };
  } catch {
    sharedBroadcastChannel = null;
  }
  return sharedBroadcastChannel;
}

function postCrossTabMessage(payload, throttleKey = null) {
  if (typeof window === "undefined") return false;
  const now = Date.now();
  if (throttleKey) {
    const prevAt = broadcastLastSentMap.get(throttleKey) || 0;
    if (now - prevAt < BROADCAST_THROTTLE_MS) return false;
    broadcastLastSentMap.set(throttleKey, now);
    if (broadcastLastSentMap.size > 64) {
      const oldestKey = broadcastLastSentMap.keys().next().value;
      if (oldestKey !== undefined) broadcastLastSentMap.delete(oldestKey);
    }
  }

  const ch = getOrCreateChannel();
  if (!ch) return false;
  try {
    ch.postMessage({
      ...payload,
      tabId: getTabId(),
      sentAt: now,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Broadcasts targeted cache key invalidation to peer tabs for the same signed-in user.
 */
export function broadcastCacheInvalidation(uid, keys, reason = "mutation") {
  if (!uid || !Array.isArray(keys) || keys.length === 0) return false;
  return postCrossTabMessage(
    {
      type: "CACHE_INVALIDATE",
      uid,
      keys,
      reason,
    },
    `inv:${uid}:${reason}:${keys.join(",")}`,
  );
}

/**
 * Broadcasts immediate account switch or logout across all open same-origin tabs.
 */
export function broadcastAuthChange(type, nextUid = null, reason = "auth_change") {
  if (type !== "AUTH_LOGOUT" && type !== "AUTH_SWITCH") return false;
  return postCrossTabMessage({
    type,
    nextUid,
    reason,
  });
}

/**
 * Attaches an auth/cross-tab subscriber safely; returns unsubscribe cleanup.
 */
export function initCrossTabSync(subscriber = {}) {
  if (typeof window === "undefined") return () => {};
  getOrCreateChannel();
  crossTabSubscribers.add(subscriber);
  return () => {
    crossTabSubscribers.delete(subscriber);
    if (crossTabSubscribers.size === 0 && sharedBroadcastChannel) {
      try {
        sharedBroadcastChannel.close();
      } catch {
        // Ignore close errors
      }
      sharedBroadcastChannel = null;
    }
  };
}
