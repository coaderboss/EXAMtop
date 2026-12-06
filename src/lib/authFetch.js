// src/lib/authFetch.js
import { auth } from "./firebase";

const AUTH_READY_TIMEOUT_MS = 4500;

async function ensureAuthReady() {
  if (auth?.currentUser) return auth.currentUser;
  if (typeof auth?.authStateReady === "function") {
    try {
      await Promise.race([
        auth.authStateReady(),
        new Promise((resolve) => setTimeout(resolve, AUTH_READY_TIMEOUT_MS)),
      ]);
    } catch {
      // Proceed cleanly; server will return 401 if unauthenticated
    }
  }
  return auth?.currentUser || null;
}

/**
 * Fetches JSON endpoints with cached Firebase ID token (waiting for Firebase Auth
 * hydration first when localStorage SWR cache rendered ahead of IndexedDB Auth).
 * Automatically retries once with a force-refreshed token if the server responds 401.
 */
export async function authFetchJson(url, payload, options = {}) {
  const { method = "POST", headers = {}, signal } = options;

  const execRequest = async (forceRefresh) => {
    const activeUser = await ensureAuthReady();
    const token = activeUser ? await activeUser.getIdToken(forceRefresh) : "";
    return fetch(url, {
      method,
      signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}),
    });
  };

  let res = await execRequest(false);
  if (res.status === 401 && auth?.currentUser) {
    res = await execRequest(true);
  }

  const data = await res.json().catch(() => ({}));
  return { res, data };
}
