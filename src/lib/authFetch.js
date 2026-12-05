// src/lib/authFetch.js
import { auth } from "./firebase";

/**
 * Fetches JSON endpoints with cached Firebase ID token (zero unnecessary STS refresh round-trips).
 * Automatically retries once with a force-refreshed token if the server responds 401.
 */
export async function authFetchJson(url, payload, options = {}) {
  const { method = "POST", headers = {} } = options;

  const execRequest = async (forceRefresh) => {
    const token = auth.currentUser
      ? await auth.currentUser.getIdToken(forceRefresh)
      : "";
    return fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}),
    });
  };

  let res = await execRequest(false);
  if (res.status === 401 && auth.currentUser) {
    res = await execRequest(true);
  }

  const data = await res.json().catch(() => ({}));
  return { res, data };
}
