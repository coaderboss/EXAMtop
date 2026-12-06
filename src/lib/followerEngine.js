// src/lib/followerEngine.js
/**
 * Privacy-Preserving Atomic Follower Reconciliation & Counting Engine
 * Guarantees Examiner `followerCount` always matches real `users/<student>/followed` records
 * without exposing student PII to examiner clients.
 */
import { adminDb } from "./firebaseAdmin.js";
import {
  coalesceCachedFetch,
  getCachedServerValue,
  invalidateServerExamCache,
} from "./serverExamCache.js";
import { normalizeFollowedIds } from "./adminEngine.js";

const FOLLOWER_COUNT_TTL_MS = 30_000;

/**
 * Pure single-pass follower counter across any `users` map (`uid` -> profile).
 * Matches both `educatorUid` and optional `examinerId`, deduplicating by student UID.
 */
export function countUniqueFollowersFromUsersMap(
  usersMap = {},
  educatorUid,
  examinerId = null
) {
  if (!usersMap || typeof usersMap !== "object" || !educatorUid) return 0;
  const targetUid = String(educatorUid).trim();
  const targetCode = examinerId ? String(examinerId).trim() : null;
  let count = 0;

  for (const [studentUid, userVal] of Object.entries(usersMap)) {
    if (!userVal || typeof userVal !== "object" || studentUid === targetUid) {
      continue;
    }
    const list = normalizeFollowedIds(userVal.followed);
    if (list.length === 0) continue;
    if (
      list.includes(targetUid) ||
      (targetCode ? list.includes(targetCode) : false)
    ) {
      count += 1;
    }
  }
  return count;
}

/**
 * Invalidates cached follower count for an educator across server caches.
 */
export function invalidateEducatorFollowerCache(educatorUid) {
  if (!educatorUid) return;
  invalidateServerExamCache(`educator_follower_count:${educatorUid}`);
  invalidateServerExamCache("admin_");
}

/**
 * Computes and optionally heals `users/${educatorUid}/followerCount` in RTDB
 * using either the warm O(1) indexed Admin catalog or a server-side RTDB pass.
 * Never returns any student PII — only integer count + sync flags.
 */
export async function reconcileEducatorFollowerCount(
  educatorUid,
  { writeBackIfDrifted = true, bypassCache = false } = {}
) {
  if (!adminDb || !educatorUid) {
    return { followerCount: 0, reconciled: false };
  }

  const cleanUid = String(educatorUid).trim();
  const cacheKey = `educator_follower_count:${cleanUid}`;
  if (bypassCache) {
    invalidateServerExamCache(cacheKey);
  }

  const count = await coalesceCachedFetch(
    cacheKey,
    FOLLOWER_COUNT_TTL_MS,
    async () => {
      const eduSnap = await adminDb.ref(`users/${cleanUid}`).once("value");
      if (!eduSnap.exists()) return 0;

      const eduVal = eduSnap.val() || {};
      const examinerId = eduVal.examinerId ? String(eduVal.examinerId) : null;
      const storedRaw = eduVal.followerCount;
      const storedCount =
        typeof storedRaw === "number" && Number.isFinite(storedRaw)
          ? Math.max(0, Math.floor(storedRaw))
          : null;

      // Fast path: reuse warm server-side O(1) Admin catalog index if loaded
      const warmCatalog = !bypassCache
        ? getCachedServerValue("admin_catalog_snapshot")
        : null;

      let exactCount = 0;
      if (warmCatalog && warmCatalog.followersByKey instanceof Map) {
        const seen = new Set();
        for (const f of warmCatalog.followersByKey.get(cleanUid) || []) {
          seen.add(f.uid);
        }
        if (examinerId) {
          for (const f of warmCatalog.followersByKey.get(examinerId) || []) {
            seen.add(f.uid);
          }
        }
        exactCount = seen.size;
      } else {
        const allUsersSnap = await adminDb.ref("users").once("value");
        const allUsers = allUsersSnap.exists() ? allUsersSnap.val() : {};
        exactCount = countUniqueFollowersFromUsersMap(
          allUsers,
          cleanUid,
          examinerId
        );
      }

      if (writeBackIfDrifted && storedCount !== exactCount) {
        await adminDb.ref(`users/${cleanUid}/followerCount`).set(exactCount);
        invalidateServerExamCache("admin_");
      }

      return exactCount;
    }
  );

  return { followerCount: count, reconciled: true };
}
