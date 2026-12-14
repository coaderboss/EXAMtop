/**
 * DSA Studio Bundle Engine
 * Pure O(N) / O(N log N) normalizers and bounded-timeout helpers
 * for Examiner Studio question & submission hydration.
 */

const EN_IN_TIME_REGEX =
  /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,\s*|\s+)(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i;

/**
 * Resolves a canonical epoch millisecond timestamp for any submission shape.
 * Supports numeric timestamps, ISO strings, and en-IN formatted `time` strings.
 */
export function resolveSubmissionTimestampMs(sub) {
  if (!sub || typeof sub !== "object") return 0;

  const numericCandidates = [
    sub.timestamp,
    sub.submittedAtMs,
    sub.updatedAt,
    sub.createdAt,
  ];
  for (const candidate of numericCandidates) {
    if (typeof candidate === "number" && Number.isFinite(candidate) && candidate > 0) {
      return candidate;
    }
    if (typeof candidate === "string" && /^\d{10,16}$/.test(candidate.trim())) {
      const parsedNum = Number(candidate.trim());
      if (Number.isFinite(parsedNum) && parsedNum > 0) return parsedNum;
    }
  }

  const stringCandidates = [sub.submittedAt, sub.updatedAt, sub.createdAt, sub.time];
  for (const rawStr of stringCandidates) {
    if (typeof rawStr !== "string") continue;
    const trimmed = rawStr.trim();
    if (!trimmed) continue;

    const match = EN_IN_TIME_REGEX.exec(trimmed);
    if (match) {
      const day = Number(match[1]);
      const month = Number(match[2]);
      const year = Number(match[3]);
      let hours = Number(match[4]);
      const minutes = Number(match[5]);
      const seconds = Number(match[6] || 0);
      const meridiem = (match[7] || "").toLowerCase();

      if (meridiem === "pm" && hours < 12) hours += 12;
      if (meridiem === "am" && hours === 12) hours = 0;

      const parsedEnIn = Date.UTC(year, month - 1, day, hours, minutes, seconds) - 19800000;
      if (Number.isFinite(parsedEnIn) && parsedEnIn > 0) {
        return parsedEnIn;
      }
    }

    const parsedDate = Date.parse(trimmed);
    if (Number.isFinite(parsedDate) && parsedDate > 0) {
      return parsedDate;
    }
  }

  return 0;
}

/**
 * Normalizes question arrays or object-keyed question maps into a clean dense array.
 */
export function normalizeQuestionsList(rawQs) {
  if (!rawQs) return [];

  if (Array.isArray(rawQs)) {
    const out = [];
    for (let i = 0; i < rawQs.length; i += 1) {
      const q = rawQs[i];
      if (q && typeof q === "object") out.push(q);
    }
    return out;
  }

  if (typeof rawQs === "object") {
    const entries = Object.entries(rawQs);
    entries.sort(([keyA], [keyB]) => {
      const numA = Number(keyA);
      const numB = Number(keyB);
      if (Number.isInteger(numA) && Number.isInteger(numB)) {
        return numA - numB;
      }
      return keyA.localeCompare(keyB);
    });
    const out = [];
    for (let i = 0; i < entries.length; i += 1) {
      const val = entries[i][1];
      if (val && typeof val === "object") out.push(val);
    }
    return out;
  }

  return [];
}

function resolveCanonicalFbKey(sub, explicitKey, fallbackIdx) {
  const candidates = [explicitKey, sub?.fbKey, sub?.studentKey, sub?.uid];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate.trim();
    }
    if (typeof candidate === "number" && Number.isFinite(candidate)) {
      return String(candidate);
    }
  }
  return String(fallbackIdx);
}

function submissionPriorityRank(sub) {
  let rank = 0;
  if (sub?.isEvaluated) rank += 4;
  if (sub?.resultPublished) rank += 2;
  if (typeof sub?.score === "number" && Number.isFinite(sub.score)) rank += 1;
  return rank;
}

/**
 * O(N) Map deduplication + O(N log N) descending timestamp normalization
 * for exam submissions from both RTDB maps and legacy arrays.
 */
export function normalizeSubmissionsList(rawSubs) {
  if (!rawSubs) return [];

  const deduped = new Map();
  const entries = Array.isArray(rawSubs)
    ? rawSubs.map((sub, idx) => [null, sub, idx])
    : typeof rawSubs === "object"
      ? Object.entries(rawSubs).map(([k, sub], idx) => [k, sub, idx])
      : [];

  for (let i = 0; i < entries.length; i += 1) {
    const [explicitKey, sub, idx] = entries[i];
    if (!sub || typeof sub !== "object") continue;

    const fbKey = resolveCanonicalFbKey(sub, explicitKey, idx);
    const resolvedTs = resolveSubmissionTimestampMs(sub);
    const normalized = {
      ...sub,
      fbKey,
      _resolvedTs: resolvedTs,
    };

    const existing = deduped.get(fbKey);
    if (!existing) {
      deduped.set(fbKey, normalized);
      continue;
    }

    const existingTs = existing._resolvedTs || 0;
    if (
      resolvedTs > existingTs ||
      (resolvedTs === existingTs &&
        submissionPriorityRank(normalized) >= submissionPriorityRank(existing))
    ) {
      deduped.set(fbKey, normalized);
    }
  }

  const list = Array.from(deduped.values());
  list.sort((a, b) => {
    const diff = (b._resolvedTs || 0) - (a._resolvedTs || 0);
    if (diff !== 0) return diff;
    return String(a.fbKey).localeCompare(String(b.fbKey));
  });

  for (let i = 0; i < list.length; i += 1) {
    delete list[i]._resolvedTs;
  }
  return list;
}

/**
 * Pure merge helper for Studio test state updates without clobbering hydrated arrays.
 */
export function mergeStudioBundle({
  existingTest,
  questions,
  submissions,
  markQuestionsLoaded = false,
  markSubsLoaded = false,
}) {
  if (!existingTest) return existingTest;
  const next = { ...existingTest };

  if (Array.isArray(questions)) {
    next.questions =
      questions.length > 0 ? questions : existingTest.questions || [];
    if (markQuestionsLoaded) {
      next.isQuestionsLoaded = true;
    }
  } else if (markQuestionsLoaded) {
    next.isQuestionsLoaded = true;
  }

  if (Array.isArray(submissions)) {
    next.submissions = submissions;
    next.submissionCount = submissions.length;
    if (markSubsLoaded) {
      next.isSubsLoaded = true;
      next.isHeavyLoaded = true;
    }
  } else if (markSubsLoaded) {
    next.isSubsLoaded = true;
    next.isHeavyLoaded = true;
  }

  return next;
}

/**
 * Resolves the canonical identity key for a submission (`fbKey` -> `studentKey` -> `uid`).
 */
export function getSubmissionIdentityKey(sub, fallback = "") {
  return resolveCanonicalFbKey(sub, null, fallback);
}

/**
 * Resolves the current index of a submission by canonical identity key first,
 * falling back to `fallbackIdx` only when needed.
 */
export function findSubmissionIndexByIdentity(
  submissions,
  identityKey,
  fallbackIdx = -1,
) {
  const list = Array.isArray(submissions)
    ? submissions
    : submissions && typeof submissions === "object"
      ? normalizeSubmissionsList(submissions)
      : [];

  const targetKey =
    identityKey !== null && identityKey !== undefined
      ? String(identityKey).trim()
      : "";

  if (targetKey) {
    for (let i = 0; i < list.length; i += 1) {
      const sub = list[i];
      if (!sub) continue;
      if (getSubmissionIdentityKey(sub, "") === targetKey) {
        return i;
      }
      if (sub.fbKey && String(sub.fbKey).trim() === targetKey) return i;
      if (sub.studentKey && String(sub.studentKey).trim() === targetKey) {
        return i;
      }
      if (sub.uid && String(sub.uid).trim() === targetKey) return i;
    }
  }

  if (
    Number.isInteger(fallbackIdx) &&
    fallbackIdx >= 0 &&
    fallbackIdx < list.length &&
    list[fallbackIdx]
  ) {
    return fallbackIdx;
  }

  return -1;
}

/**
 * Replaces a submission in a normalized list cleanly by canonical identity.
 */
export function replaceSubmissionByIdentity(
  submissions,
  updatedSub,
  fallbackIdx = -1,
) {
  const list = Array.isArray(submissions)
    ? submissions.filter(Boolean)
    : normalizeSubmissionsList(submissions);
  if (!updatedSub || typeof updatedSub !== "object") {
    return { submissions: list, index: -1 };
  }

  const identityKey = getSubmissionIdentityKey(updatedSub, "");
  const matchedIdx = findSubmissionIndexByIdentity(
    list,
    identityKey,
    fallbackIdx,
  );
  const nextList = [...list];
  if (matchedIdx >= 0) {
    nextList[matchedIdx] = {
      ...updatedSub,
      fbKey: updatedSub.fbKey || list[matchedIdx]?.fbKey || identityKey,
    };
    return { submissions: nextList, index: matchedIdx };
  }
  return { submissions: nextList, index: -1 };
}

/**
 * Removes a submission cleanly by canonical identity key (safe under live list shifts).
 */
export function removeSubmissionByIdentity(
  submissions,
  identityKey,
  fallbackIdx = -1,
) {
  const list = Array.isArray(submissions)
    ? submissions.filter(Boolean)
    : normalizeSubmissionsList(submissions);
  const matchedIdx = findSubmissionIndexByIdentity(
    list,
    identityKey,
    fallbackIdx,
  );
  if (matchedIdx < 0) {
    return { submissions: list, removed: null, index: -1 };
  }
  const removed = list[matchedIdx];
  const nextList = list.filter((_, idx) => idx !== matchedIdx);
  return { submissions: nextList, removed, index: matchedIdx };
}

/**
 * Splits large RTDB multi-path update maps by both key count and serialized byte budget.
 */
export function buildByteBoundedUpdateChunks(
  updates,
  { maxPaths = 450, maxBytes = 2_500_000 } = {},
) {
  if (!updates || typeof updates !== "object") return [];
  const entries = Object.entries(updates);
  if (entries.length === 0) return [];

  const pathLimit = Math.max(1, Number(maxPaths) || 450);
  const byteLimit = Math.max(65_536, Number(maxBytes) || 2_500_000);
  const chunks = [];
  let currentChunk = {};
  let currentPaths = 0;
  let currentBytes = 2;

  for (let i = 0; i < entries.length; i += 1) {
    const [path, val] = entries[i];
    const encodedVal = JSON.stringify(val === undefined ? null : val);
    const entryBytes = path.length + (encodedVal ? encodedVal.length : 4) + 6;

    if (
      currentPaths > 0 &&
      (currentPaths >= pathLimit || currentBytes + entryBytes > byteLimit)
    ) {
      chunks.push(currentChunk);
      currentChunk = {};
      currentPaths = 0;
      currentBytes = 2;
    }

    currentChunk[path] = val;
    currentPaths += 1;
    currentBytes += entryBytes;
  }

  if (currentPaths > 0) {
    chunks.push(currentChunk);
  }
  return chunks;
}

/**
 * Races an async operation against a bounded timeout and cleans up the timer.
 */
export function withBoundedTimeout(promise, ms = 4500, label = "Operation") {
  let timerId = null;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timerId !== null) clearTimeout(timerId);
  });
}
