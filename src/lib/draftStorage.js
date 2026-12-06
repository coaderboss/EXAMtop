// src/lib/draftStorage.js
// Safe browser storage wrapper with QuotaExceededError defense & IndexedDB fallback for heavy drafts.

const IDB_NAME = "examitop_studio_db";
const IDB_VERSION = 1;
const IDB_STORE = "creator_drafts";
const DRAFT_KEY_PREFIX = "exam_draft_creator_";
const OFFLINE_TESTS_KEY = "examitop_offline_tests";
// Keep localStorage drafts compact (~256KB chars); larger diagram-rich drafts live cleanly in IndexedDB.
const MAX_LOCAL_DRAFT_CHARS = 262144;

function getDraftKey(userIdent) {
  return `${DRAFT_KEY_PREFIX}${userIdent || "guest"}`;
}

const IDB_TIMEOUT_MS = 1500;

function openDraftDb() {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    timer = setTimeout(() => finish(null), IDB_TIMEOUT_MS);

    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = () => {
        if (settled) {
          try {
            req.result.close();
          } catch {
            /* ignore */
          }
          return;
        }
        finish(req.result);
      };
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

async function idbPutDraft(key, draft) {
  const db = await openDraftDb();
  if (!db) return false;
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        db.close();
      } catch {
        /* ignore */
      }
      resolve(ok);
    };
    timer = setTimeout(() => finish(false), IDB_TIMEOUT_MS);

    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put({
        id: key,
        draft,
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

async function idbGetDraft(key) {
  const db = await openDraftDb();
  if (!db) return null;
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        db.close();
      } catch {
        /* ignore */
      }
      resolve(val);
    };
    timer = setTimeout(() => finish(null), IDB_TIMEOUT_MS);

    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => finish(req.result?.draft || null);
      req.onerror = () => finish(null);
      tx.onerror = () => finish(null);
      tx.onabort = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

async function idbDeleteDraft(key) {
  const db = await openDraftDb();
  if (!db) return false;
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        db.close();
      } catch {
        /* ignore */
      }
      resolve(ok);
    };
    timer = setTimeout(() => finish(false), IDB_TIMEOUT_MS);

    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

function trySetLocalStorage(key, value) {
  if (typeof window === "undefined") return { ok: false, quotaExceeded: false };
  try {
    window.localStorage.setItem(key, value);
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    const isQuota =
      err?.name === "QuotaExceededError" ||
      err?.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
      err?.code === 22;
    return { ok: false, quotaExceeded: isQuota, error: err };
  }
}

/**
 * Synchronous best-effort snapshot used for unload/pagehide handlers, paired with async IndexedDB persistence.
 * Never throws on QuotaExceededError.
 *
 * @param {string} userIdent
 * @param {object} draft
 * @returns {Promise<{ ok: boolean, backend: string }>}
 */
export async function saveCreatorDraft(userIdent, draft) {
  const key = getDraftKey(userIdent);
  let serialized = "";
  try {
    serialized = JSON.stringify(draft);
  } catch {
    return { ok: false, backend: "none" };
  }

  // Always mirror into IndexedDB asynchronously when available so image-heavy drafts survive reloads.
  const idbPromise = idbPutDraft(key, draft);

  if (serialized.length <= MAX_LOCAL_DRAFT_CHARS) {
    const lsRes = trySetLocalStorage(key, serialized);
    if (lsRes.ok) {
      await idbPromise;
      return { ok: true, backend: "localStorage+indexedDB" };
    }
  }

  // LocalStorage skipped (too large) or hit quota: store lightweight pointer and rely on IndexedDB.
  const idbSaved = await idbPromise;
  if (idbSaved) {
    trySetLocalStorage(
      key,
      JSON.stringify({
        __idbOnly: true,
        qCount: Array.isArray(draft?.qList) ? draft.qList.length : 0,
        title: draft?.title || "",
      }),
    );
    return { ok: true, backend: "indexedDB" };
  }

  return { ok: false, backend: "none" };
}

/**
 * Synchronous fast flush for pagehide/unload where awaiting Promises isn't guaranteed.
 */
export function saveCreatorDraftSyncFallback(userIdent, draft) {
  const key = getDraftKey(userIdent);
  try {
    const serialized = JSON.stringify(draft);
    if (serialized.length <= MAX_LOCAL_DRAFT_CHARS) {
      trySetLocalStorage(key, serialized);
    }
  } catch {
    // Ignore serialization/quota errors during unload
  }
  // Trigger IndexedDB write optimistically without awaiting
  idbPutDraft(key, draft).catch(() => {});
}

/**
 * Loads creator draft from IndexedDB or localStorage safely.
 *
 * @param {string} userIdent
 * @returns {Promise<object|null>}
 */
export async function loadCreatorDraft(userIdent) {
  const key = getDraftKey(userIdent);
  let localDraft = null;

  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && !parsed.__idbOnly) {
          localDraft = parsed;
        }
      }
    } catch {
      localDraft = null;
    }
  }

  if (localDraft) return localDraft;
  return idbGetDraft(key);
}

/**
 * Clears creator draft from both localStorage and IndexedDB.
 *
 * @param {string} userIdent
 */
export async function removeCreatorDraft(userIdent) {
  const key = getDraftKey(userIdent);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage access errors
    }
  }
  await idbDeleteDraft(key);
}

/**
 * Appends an offline test into localStorage safely, translating QuotaExceededError into a clear user message.
 * Keeps `examitop_offline_tests` schema 100% compatible with tests/page.js and student/page.js.
 *
 * @param {object} testRecord
 */
export function saveOfflineTestSafe(testRecord) {
  if (typeof window === "undefined") {
    throw new Error("Offline storage is unavailable outside the browser.");
  }

  let existing = [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_TESTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) existing = parsed;
    }
  } catch {
    existing = [];
  }

  existing.push(testRecord);
  const res = trySetLocalStorage(OFFLINE_TESTS_KEY, JSON.stringify(existing));
  if (!res.ok) {
    if (res.quotaExceeded) {
      throw new Error(
        "Device browser storage is full (~5MB limit). Please delete older Local Tests in My Vault, compress heavy images, or switch to Cloud mode to publish.",
      );
    }
    throw new Error("Failed to save test to local device storage.");
  }
}
