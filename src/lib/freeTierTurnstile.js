// src/lib/freeTierTurnstile.js
/**
 * Server-Authoritative Atomic 10-Seat Free-Tier Turnstile (`free_tier_seats/${testId}`)
 * Protects BOTH Entry Door (`/api/exam/fetch`) and Submission Door (`/api/evaluate`)
 * against millisecond concurrent bursts via serialized Firebase RTDB `.transaction()`,
 * with O(1) in-memory closed-door Set caching and live PRO-upgrade unlocking.
 */
import { adminDb } from "./firebaseAdmin.js";
import {
  coalesceCachedFetch,
  getCachedServerValue,
  setCachedServerValue,
} from "./serverExamCache.js";
import {
  FREE_TIER_LIMIT_MESSAGE,
  FREE_TIER_MAX_STUDENTS,
  applyTurnstileSeatTransition,
  isUnlimitedPlanActive,
} from "./billingEngine.js";

const CLOSED_DOOR_TTL_MS = 15_000;

export async function checkCreatorUnlimitedActive(creatorUid) {
  if (!creatorUid || !adminDb) return false;
  try {
    return await coalesceCachedFetch(
      `creator_plan:${creatorUid}`,
      30_000,
      async () => {
        const cSnap = await adminDb.ref(`users/${creatorUid}`).once("value");
        if (!cSnap.exists()) return false;
        return isUnlimitedPlanActive(cSnap.val() || {}).active;
      },
    );
  } catch {
    return false;
  }
}

async function resolveInitialSeedCount({ testId, testMeta, isLegacy, legacyTestKey }) {
  const fallbackMetaCount = Math.max(0, Number(testMeta?.submissionCount || 0));
  if (!adminDb || !testId) return fallbackMetaCount;
  try {
    if (isLegacy && legacyTestKey) {
      const legSnap = await adminDb
        .ref(`tests/${legacyTestKey}/submissions`)
        .once("value");
      if (!legSnap.exists()) return fallbackMetaCount;
      const val = legSnap.val();
      return Array.isArray(val)
        ? val.filter(Boolean).length
        : Object.keys(val || {}).length;
    }
    const metaCountSnap = await adminDb
      .ref(`tests_metadata/${testId}/submissionCount`)
      .once("value");
    if (metaCountSnap.exists()) {
      return Math.max(fallbackMetaCount, Number(metaCountSnap.val() || 0));
    }
  } catch {
    // Non-fatal fallback
  }
  return fallbackMetaCount;
}

/**
 * Enforces the strict 10-student Free-Tier seat cap at both Entry and Submission doors.
 * Returns `{ allowed: true }` for creators, admins, premium-token exams, active PRO examiners,
 * or the first 10 distinct candidates; returns `{ allowed: false, code: "FREE_TIER_FULL", message }` otherwise.
 */
export async function enforceFreeTierDoor({
  testMeta,
  callerUid = "",
  isAdmin = false,
  isLegacy = false,
  legacyTestKey = null,
  mode = "entry",
}) {
  if (!testMeta || !adminDb) return { allowed: true };

  const cleanUid = String(callerUid || "").trim();
  const isCreator = Boolean(
    cleanUid &&
      (testMeta.creatorUid === cleanUid || testMeta.uid === cleanUid),
  );
  if (isCreator || isAdmin) {
    return { allowed: true, reason: "PRIVILEGED" };
  }

  const isFreeTest = !testMeta.tokenType || testMeta.tokenType === "free";
  if (!isFreeTest) {
    return { allowed: true, reason: "PREMIUM_TEST" };
  }

  // Live PRO upgrade unlocks the exam immediately (invalidated on Razorpay/Admin upgrade)
  const creatorUnlimited = await checkCreatorUnlimitedActive(testMeta.creatorUid);
  if (creatorUnlimited) {
    return { allowed: true, reason: "UNLIMITED_PRO" };
  }

  const testId = String(testMeta.id || legacyTestKey || "").trim();
  if (!testId || !cleanUid) {
    return { allowed: true };
  }

  // O(1) in-memory closed-door Set short-circuit (absorbs heavy spam without hitting RTDB)
  const closedKey = `free_door_closed:${testId}`;
  const closedSnap = getCachedServerValue(closedKey);
  if (closedSnap?.closed) {
    const hasSeat = closedSnap.seatUids?.has?.(cleanUid);
    if (!hasSeat) {
      return {
        allowed: false,
        code: "FREE_TIER_FULL",
        message: FREE_TIER_LIMIT_MESSAGE,
      };
    }
    if (mode === "entry") {
      return { allowed: true, reason: "SEAT_HELD_CACHED" };
    }
  }

  // Seed initial count only when ledger node may not exist yet for pre-existing tests
  const ledgerRef = adminDb.ref(`free_tier_seats/${testId}`);
  const preLedgerSnap = await ledgerRef.once("value").catch(() => null);
  let seedCount = 0;
  if (!preLedgerSnap || !preLedgerSnap.exists()) {
    seedCount = await resolveInitialSeedCount({
      testId,
      testMeta,
      isLegacy,
      legacyTestKey,
    });
    if (seedCount >= FREE_TIER_MAX_STUDENTS) {
      setCachedServerValue(
        closedKey,
        { closed: true, seatUids: new Set() },
        CLOSED_DOOR_TTL_MS,
      );
      return {
        allowed: false,
        code: "FREE_TIER_FULL",
        message: FREE_TIER_LIMIT_MESSAGE,
      };
    }
  } else {
    const existingVal = preLedgerSnap.val() || {};
    const curSeats = existingVal.seats || {};
    const curSubmitted = existingVal.submitted || {};
    const countVal = Math.max(
      Math.floor(Number(existingVal.count || 0)),
      Object.keys(curSeats).length,
    );
    const subCountVal = Math.max(
      Math.floor(Number(existingVal.submittedCount || 0)),
      Object.keys(curSubmitted).length,
    );

    if (countVal >= FREE_TIER_MAX_STUDENTS) {
      setCachedServerValue(
        closedKey,
        { closed: true, seatUids: new Set(Object.keys(curSeats)) },
        CLOSED_DOOR_TTL_MS,
      );
    }

    if (mode === "entry" && curSeats[cleanUid]) {
      return { allowed: true, reason: "SEAT_HELD" };
    }
    if (mode === "submit" && curSubmitted[cleanUid]) {
      return { allowed: true, reason: "SUBMIT_RECORDED" };
    }
    if (
      (countVal >= FREE_TIER_MAX_STUDENTS && !curSeats[cleanUid]) ||
      (mode === "submit" && subCountVal >= FREE_TIER_MAX_STUDENTS)
    ) {
      return {
        allowed: false,
        code: "FREE_TIER_FULL",
        message: FREE_TIER_LIMIT_MESSAGE,
      };
    }
  }

  // Serialized atomic RTDB transaction guarantees millisecond concurrency correctness
  const nowMs = Date.now();
  let lastDecision = null;
  const txResult = await ledgerRef.transaction((current) => {
    const step = applyTurnstileSeatTransition(current, {
      callerUid: cleanUid,
      mode,
      seedCount,
      nowMs,
      limit: FREE_TIER_MAX_STUDENTS,
    });
    lastDecision = step;
    if (step.action === "abort_full" || step.action === "abort_invalid") {
      return; // Abort transaction atomically
    }
    return step.ledger;
  });

  const finalSnapshot = txResult?.snapshot?.val?.() || lastDecision?.ledger || {};
  const finalSeats = finalSnapshot?.seats || {};
  const finalCount = Math.max(
    Math.floor(Number(finalSnapshot?.count || 0)),
    Object.keys(finalSeats).length,
  );
  if (finalCount >= FREE_TIER_MAX_STUDENTS) {
    setCachedServerValue(
      closedKey,
      { closed: true, seatUids: new Set(Object.keys(finalSeats)) },
      CLOSED_DOOR_TTL_MS,
    );
  }

  if (!txResult.committed || lastDecision?.action === "abort_full") {
    return {
      allowed: false,
      code: "FREE_TIER_FULL",
      message: FREE_TIER_LIMIT_MESSAGE,
    };
  }

  return {
    allowed: true,
    occupied: finalCount,
    limit: FREE_TIER_MAX_STUDENTS,
  };
}
