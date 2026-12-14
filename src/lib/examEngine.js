// src/lib/examEngine.js
// Pure, deterministic DSA Exam State Engine:
// - O(Q) single-pass Section & Status Index (eliminates duplicate O(S*Q) palette/modal loops)
// - Compact Shuffle Plan Drafts (~95% smaller localStorage footprint + QuotaExceeded recovery)
// - O(1) indexed Draft Registry (eliminates full localStorage linear scans)
// - Defense-in-depth candidate payload & submission queue sanitizers

import { normalizeSectionRulesMap } from "./studioAlgorithms.js";
import { parseScheduleTimestampMs, resolveCloseDateRaw } from "./scheduleEngine.js";

export const DRAFT_INDEX_KEY = "examitop_draft_idx_v1";
export const PENDING_SUBS_KEY = "examitop_pending_subs";
const DRAFT_PREFIX = "exam_draft_";

/**
 * Canonical O(1) answer filled check shared across UI, section caps & payload builders.
 */
export function isAnswerFilled(val) {
  return (
    val !== null &&
    val !== undefined &&
    val !== "" &&
    val !== -1 &&
    (!Array.isArray(val) || val.length > 0)
  );
}

/**
 * Formats seconds cleanly as H:MM:SS or MM:SS.
 */
export function formatExamTime(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return (
    (h > 0 ? `${h}:` : "") +
    String(m).padStart(2, "0") +
    ":" +
    String(s).padStart(2, "0")
  );
}

/**
 * Defense-in-depth client stripper: guarantees answer keys & solutions never enter memory or localStorage.
 */
export function stripSensitiveTestData(rawTest) {
  if (!rawTest || typeof rawTest !== "object") return rawTest;
  const cleanQuestions = Array.isArray(rawTest.questions)
    ? rawTest.questions.map((q) => {
        if (!q || typeof q !== "object") return q;
        const {
          correct: _c,
          correctInt: _ci,
          explanation: _ex,
          answer: _a,
          solution: _s,
          ...safeQ
        } = q;
        return safeQ;
      })
    : [];
  const { submissions: _subs, ...rest } = rawTest;
  return { ...rest, questions: cleanQuestions };
}

/**
 * O(P) queue deduplication by testId so offline sync never pushes duplicate evaluation attempts.
 */
export function dedupePendingSubmissions(list) {
  if (!Array.isArray(list)) return [];
  const byTestId = new Map();
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (item && item.testId) {
      byTestId.set(String(item.testId), item);
    }
  }
  return Array.from(byTestId.values());
}

/**
 * Safely reads deduplicated offline pending submissions without throwing on corrupted storage.
 */
export function readPendingSubmissionsSafe() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PENDING_SUBS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return dedupePendingSubmissions(parsed);
  } catch {
    return [];
  }
}

/**
 * Safely writes pending submissions to localStorage, evicting stale exam drafts once on QuotaExceededError.
 */
export function writePendingSubmissionsSafe(list) {
  if (typeof window === "undefined") return false;
  const clean = dedupePendingSubmissions(list);
  try {
    if (clean.length === 0) {
      window.localStorage.removeItem(PENDING_SUBS_KEY);
    } else {
      window.localStorage.setItem(PENDING_SUBS_KEY, JSON.stringify(clean));
    }
    return true;
  } catch {
    try {
      const toEvict = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(DRAFT_PREFIX)) toEvict.push(k);
      }
      for (let i = 0; i < toEvict.length; i++) {
        window.localStorage.removeItem(toEvict[i]);
      }
      window.localStorage.setItem(PENDING_SUBS_KEY, JSON.stringify(clean));
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Atomically upserts one pending submission entry into offline recovery storage.
 */
export function upsertPendingSubmissionSafe(testId, payload) {
  if (!testId || !payload) return false;
  const existing = readPendingSubmissionsSafe();
  existing.push({
    testId: String(testId),
    payload,
    savedAt: Date.now(),
  });
  return writePendingSubmissionsSafe(existing);
}

/**
 * Removes a test's pending offline entry once the server confirms evaluation success.
 */
export function removePendingSubmissionByTestId(testId) {
  if (!testId || typeof window === "undefined") return false;
  const tid = String(testId);
  const existing = readPendingSubmissionsSafe();
  const next = existing.filter((item) => String(item?.testId || "") !== tid);
  if (next.length === existing.length) return true;
  return writePendingSubmissionsSafe(next);
}

/**
 * Extracts an ultra-compact O(Q) Shuffle Recipe from a shuffled test (~2-4 KB vs 2+ MB full questions).
 */
export function buildShufflePlan(shuffledQuestions) {
  if (!Array.isArray(shuffledQuestions) || shuffledQuestions.length === 0) {
    return null;
  }
  const order = new Array(shuffledQuestions.length);
  const optMaps = {};
  for (let i = 0; i < shuffledQuestions.length; i++) {
    const q = shuffledQuestions[i];
    order[i] = q?.originalQIdx !== undefined ? q.originalQIdx : i;
    if (Array.isArray(q?.optionMap)) {
      optMaps[i] = q.optionMap;
    }
  }
  return { order, optMaps };
}

/**
 * Reconstructs exact shuffled question order & option permutations in O(Q) from master test + compact recipe.
 * Supports backwards-compatible fallback if an older legacy draft stores full `shuffledQuestions`.
 */
export function restoreQuestionsFromDraft(baseTest, draft) {
  const baseQuestions = Array.isArray(baseTest?.questions)
    ? baseTest.questions
    : [];
  if (!draft) return baseQuestions;

  const plan = draft.shufflePlan;
  if (plan && Array.isArray(plan.order) && plan.order.length === baseQuestions.length) {
    const restored = new Array(plan.order.length);
    let valid = true;
    for (let i = 0; i < plan.order.length; i++) {
      const origIdx = plan.order[i];
      const srcQ = baseQuestions[origIdx];
      if (!srcQ) {
        valid = false;
        break;
      }
      const nextQ = { ...srcQ, originalQIdx: origIdx };
      const optMap = plan.optMaps?.[i];
      if (Array.isArray(optMap) && Array.isArray(srcQ.options)) {
        nextQ.options = optMap.map((oldIdx) => srcQ.options[oldIdx]);
        nextQ.optionMap = optMap;
      }
      restored[i] = nextQ;
    }
    if (valid) return restored;
  }

  if (Array.isArray(draft.shuffledQuestions) && draft.shuffledQuestions.length > 0) {
    return draft.shuffledQuestions;
  }
  return baseQuestions;
}

/**
 * Single O(Q) pass pre-computing all exam dashboard stats, section groupings,
 * quick-jump section indices, and O(1) section attempt count lookup.
 */
export function computeExamStats(
  questions = [],
  configuredSections = [],
  sectionRules = {},
  answers = [],
) {
  const safeQs = Array.isArray(questions) ? questions : [];
  const rulesMap = normalizeSectionRulesMap(sectionRules);

  let answeredCount = 0;
  let markedCount = 0;

  const secList = Array.isArray(configuredSections)
    ? configuredSections.filter(Boolean)
    : [];
  const useMultiSections = secList.length > 0;
  const defaultSecName = useMultiSections
    ? secList[0]
    : safeQs[0]?.section || "General";

  // Pre-seed ordered buckets so sections keep exact exam order in O(S)
  const bucketMap = new Map();
  if (useMultiSections) {
    for (let s = 0; s < secList.length; s++) {
      const label = secList[s];
      const key = String(label || "").trim().toLowerCase();
      if (key && !bucketMap.has(key)) {
        bucketMap.set(key, {
          key,
          label,
          totalCount: 0,
          attemptedCount: 0,
          firstQIndex: -1,
          questions: [],
        });
      }
    }
  }

  for (let i = 0; i < safeQs.length; i++) {
    const q = safeQs[i];
    const ans = answers[i];
    const done = isAnswerFilled(ans?.val);
    const marked = Boolean(ans?.marked);

    if (done) answeredCount++;
    if (marked) markedCount++;

    const rawSec = q?.section || defaultSecName;
    const key = String(rawSec || "General").trim().toLowerCase();
    let bucket = bucketMap.get(key);
    if (!bucket) {
      bucket = {
        key,
        label: rawSec || "General",
        totalCount: 0,
        attemptedCount: 0,
        firstQIndex: i,
        questions: [],
      };
      bucketMap.set(key, bucket);
    }

    if (bucket.firstQIndex === -1) bucket.firstQIndex = i;
    bucket.totalCount += 1;
    if (done) bucket.attemptedCount += 1;
    bucket.questions.push({
      qIndex: i,
      num: bucket.totalCount,
      answered: done,
      marked,
    });
  }

  const sections = [];
  const sectionCountsByKey = new Map();
  let maxAllowedQuestions = 0;

  for (const bucket of bucketMap.values()) {
    if (bucket.totalCount === 0) continue;
    const ruleLimit = rulesMap.get(bucket.key) || 0;
    const hasLimit = ruleLimit > 0 && ruleLimit < bucket.totalCount;
    const targetLimit = hasLimit ? ruleLimit : bucket.totalCount;
    maxAllowedQuestions += targetLimit;

    sectionCountsByKey.set(bucket.key, {
      label: bucket.label,
      attemptedCount: bucket.attemptedCount,
      limit: ruleLimit,
    });

    sections.push({
      ...bucket,
      ruleLimit,
      hasLimit,
      targetLimit,
      isComplete: bucket.attemptedCount >= targetLimit,
    });
  }

  if (sections.length === 0) {
    maxAllowedQuestions = safeQs.length;
  }

  return {
    totalQuestions: safeQs.length,
    maxAllowedQuestions,
    answeredCount,
    markedCount,
    remainingCount: Math.max(0, maxAllowedQuestions - answeredCount),
    rawLeftCount: Math.max(0, safeQs.length - answeredCount),
    completionPct: Math.round(
      (answeredCount / Math.max(1, maxAllowedQuestions)) * 100,
    ),
    sections,
    sectionCountsByKey,
    rulesMap,
  };
}

/**
 * Pure O(Q) single-pass DSA filter partitioning palette sections & questions
 * for "all" | "answered" | "marked" | "pending". Returns only matching questions
 * so low-end devices avoid laying out & painting dimmed non-matching nodes.
 * @param {Array} sections
 * @param {"all"|"answered"|"marked"|"pending"} filterMode
 */
export function filterPaletteSections(
  sections,
  filterMode = "all",
  maxLimit = Number.POSITIVE_INFINITY,
) {
  if (!Array.isArray(sections) || sections.length === 0) {
    return { sections: [], visibleCount: 0 };
  }
  const hasLimit = Number.isFinite(maxLimit) && maxLimit > 0;
  if ((!filterMode || filterMode === "all") && !hasLimit) {
    let total = 0;
    for (let i = 0; i < sections.length; i += 1) {
      total += sections[i]?.questions?.length || 0;
    }
    return { sections, visibleCount: total };
  }

  const out = [];
  let visibleCount = 0;
  let remaining = hasLimit ? maxLimit : Number.POSITIVE_INFINITY;

  for (let i = 0; i < sections.length; i += 1) {
    const sec = sections[i];
    const qs = Array.isArray(sec?.questions) ? sec.questions : [];
    const matched = [];

    for (let j = 0; j < qs.length; j += 1) {
      const q = qs[j];
      const ok =
        filterMode === "answered"
          ? Boolean(q.answered)
          : filterMode === "marked"
            ? Boolean(q.marked)
            : filterMode === "pending"
              ? !q.answered
              : true;
      if (ok) matched.push(q);
    }

    if (matched.length > 0) {
      visibleCount += matched.length;
      if (remaining > 0) {
        const sliced =
          remaining >= matched.length ? matched : matched.slice(0, remaining);
        remaining -= sliced.length;
        out.push(
          sliced.length === qs.length && (!filterMode || filterMode === "all")
            ? sec
            : { ...sec, questions: sliced },
        );
      }
    }
  }

  return { sections: out, visibleCount };
}

// ---------------------------------------------------------------------------
// Indexed LocalStorage Draft Store (O(1) Lookup + QuotaExceeded Recovery)
// ---------------------------------------------------------------------------

export function buildDraftStorageKey(testId, safeName, safeRoll, uidSafe) {
  return `${DRAFT_PREFIX}${testId}_${safeName || "guest"}_${safeRoll || "noroll"}_${uidSafe || "nouid"}`;
}

export function encodeDraftPayload(draftData) {
  return btoa(encodeURIComponent(JSON.stringify(draftData)));
}

export function decodeDraftPayload(rawStr) {
  if (!rawStr || typeof rawStr !== "string") return null;
  const decoded = decodeURIComponent(atob(rawStr));
  return JSON.parse(decoded);
}

function readDraftIndex() {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(DRAFT_INDEX_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

function writeDraftIndex(idxObj) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DRAFT_INDEX_KEY, JSON.stringify(idxObj));
  } catch {
    // Best-effort index write
  }
}

/**
 * Writes an encoded exam draft with indexed key tracking & automatic QuotaExceeded eviction retry.
 */
export function writeExamDraft(testId, storageKey, draftData) {
  if (typeof window === "undefined" || !testId || !storageKey) return false;
  const encoded = encodeDraftPayload(draftData);

  const persist = () => {
    window.localStorage.setItem(storageKey, encoded);
    const idx = readDraftIndex();
    const tid = String(testId);
    const list = Array.isArray(idx[tid]) ? idx[tid] : [];
    if (!list.includes(storageKey)) {
      list.push(storageKey);
    }
    idx[tid] = list;
    idx._latest = { testId: tid, key: storageKey, updatedAt: Date.now() };
    writeDraftIndex(idx);
  };

  try {
    persist();
    return true;
  } catch {
    // Quota pressure recovery: purge older drafts (never touch PENDING_SUBS_KEY!) and retry once
    try {
      const toEvict = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(DRAFT_PREFIX) && k !== storageKey) {
          toEvict.push(k);
        }
      }
      for (const k of toEvict) {
        window.localStorage.removeItem(k);
      }
      persist();
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Finds draft string in O(1) via exact keys + Draft Index, falling back once to legacy prefix scan if unindexed.
 */
export function findDraftForTest(testId, primaryKey, fallbackKey) {
  if (typeof window === "undefined" || !testId) return null;
  const direct =
    window.localStorage.getItem(primaryKey) ||
    (fallbackKey ? window.localStorage.getItem(fallbackKey) : null);
  if (direct) return direct;

  const idx = readDraftIndex();
  const indexedKeys = idx[String(testId)];
  if (Array.isArray(indexedKeys)) {
    for (let i = indexedKeys.length - 1; i >= 0; i--) {
      const hit = window.localStorage.getItem(indexedKeys[i]);
      if (hit) return hit;
    }
  }

  // Legacy pre-Phase-2 unindexed scan fallback
  const prefix = `${DRAFT_PREFIX}${testId}_`;
  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i);
    if (k && k.startsWith(prefix)) {
      return window.localStorage.getItem(k);
    }
  }
  return null;
}

/**
 * O(1) indexed check for any unsubmitted draft on join auto-recovery.
 */
export function findPendingResumeDraft() {
  if (typeof window === "undefined") return null;
  const idx = readDraftIndex();
  if (idx._latest?.key) {
    const raw = window.localStorage.getItem(idx._latest.key);
    if (raw) {
      try {
        return { storageKey: idx._latest.key, draft: decodeDraftPayload(raw) };
      } catch {
        window.localStorage.removeItem(idx._latest.key);
      }
    }
  }

  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i);
    if (k && k.startsWith(DRAFT_PREFIX)) {
      const raw = window.localStorage.getItem(k);
      if (!raw) continue;
      try {
        return { storageKey: k, draft: decodeDraftPayload(raw) };
      } catch {
        window.localStorage.removeItem(k);
      }
    }
  }
  return null;
}

/**
 * Removes all drafts matching testId in O(K_test) via index + cleanup.
 */
export function removeDraftsForTest(testId, primaryKey, fallbackKey) {
  if (typeof window === "undefined" || !testId) return;
  if (primaryKey) window.localStorage.removeItem(primaryKey);
  if (fallbackKey) window.localStorage.removeItem(fallbackKey);

  const idx = readDraftIndex();
  const tid = String(testId);
  if (Array.isArray(idx[tid])) {
    for (const k of idx[tid]) {
      window.localStorage.removeItem(k);
    }
    delete idx[tid];
  }
  if (idx._latest?.testId === tid) {
    delete idx._latest;
  }
  writeDraftIndex(idx);

  // Also sweep any stray legacy unindexed keys for this testId
  const prefix = `${DRAFT_PREFIX}${tid}_`;
  for (let i = window.localStorage.length - 1; i >= 0; i--) {
    const k = window.localStorage.key(i);
    if (k && k.startsWith(prefix)) {
      window.localStorage.removeItem(k);
    }
  }
}

/**
 * O(N) LaTeX-safe XSS sanitizer for question text & options.
 * Preserves mathematical inequalities (e.g. $x < 5$) while stripping active script/handler payloads.
 */
export function sanitizeExamHtml(rawHtml) {
  if (rawHtml === null || rawHtml === undefined) return "";
  const str = String(rawHtml);
  if (!str) return "";
  return str
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<\/?(script|iframe|object|embed|form|link|meta|base)\b[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\b(href|src)\s*=\s*(['"]?)\s*(?:javascript|vbscript):/gi, "$1=$2#blocked:");
}

/**
 * Guarantees resumed answers array matches question count & clamps curQ safely within bounds.
 */
export function normalizeDraftAnswers(rawAnswers, questionCount) {
  const targetLen = Math.max(0, Number(questionCount) || 0);
  const src = Array.isArray(rawAnswers) ? rawAnswers : [];
  const normalized = new Array(targetLen);
  for (let i = 0; i < targetLen; i++) {
    const entry = src[i];
    if (entry && typeof entry === "object") {
      normalized[i] = {
        val: entry.val !== undefined ? entry.val : null,
        marked: Boolean(entry.marked),
      };
    } else {
      normalized[i] = { val: null, marked: false };
    }
  }
  return normalized;
}

/**
 * Pure O(Q) server evaluation engine:
 * - Set-deduplicated MSQ selection (prevents duplicate-index score inflation)
 * - Trimmed integer check (prevents whitespace "   " coercing to 0)
 * - Numeric qMarks fallback & normalized section attempt cap enforcement
 */
export function gradeTestSubmission({
  questions = [],
  configuredSections = [],
  sectionRules = {},
  negMarking = 0,
  answers = [],
}) {
  const safeQuestions = Array.isArray(questions) ? questions : [];
  const neg = Math.abs(Number(negMarking || 0)) || 0;
  const normalizedSecRules = normalizeSectionRulesMap(sectionRules);
  const secAttemptCounts = Object.create(null);
  const defaultSec =
    (Array.isArray(configuredSections) && configuredSections[0]) || "General";

  const answerByQIndex = new Map();
  if (Array.isArray(answers)) {
    for (let idx = 0; idx < answers.length; idx++) {
      const a = answers[idx];
      if (a && a.qIndex !== undefined && a.qIndex !== null) {
        answerByQIndex.set(String(a.qIndex), a);
      }
    }
  }

  let score = 0;
  let correct = 0;
  let wrong = 0;
  let skipped = 0;

  const details = safeQuestions.map((q, i) => {
    const studentAns = answerByQIndex.get(String(i));
    let val = studentAns ? studentAns.val : null;
    if (typeof val === "string") val = val.trim();

    const qMarks = Number.isFinite(Number(q?.marks)) ? Number(q.marks) : 4;
    let status = "skipped";
    let earned = 0;

    const isSkipped =
      val === null ||
      val === undefined ||
      val === "" ||
      val === -1 ||
      (Array.isArray(val) && val.length === 0);

    const qSecRaw = q?.section || defaultSec || "General";
    const qSec = String(qSecRaw).trim().toLowerCase();
    const secLimit = normalizedSecRules.get(qSec) || 0;

    let isExtraOptional = false;
    if (!isSkipped && secLimit > 0) {
      secAttemptCounts[qSec] = (secAttemptCounts[qSec] || 0) + 1;
      if (secAttemptCounts[qSec] > secLimit) {
        isExtraOptional = true;
      }
    }

    if (isSkipped) {
      skipped++;
      status = "skipped";
    } else if (isExtraOptional) {
      skipped++;
      status = "extra_optional_ignored";
      earned = 0;
    } else if (q?.type === "mcq") {
      if (!q.correct || q.correct.length === 0) {
        status = "submitted";
        skipped++;
      } else if (String(val) === String(q.correct[0])) {
        correct++;
        earned = qMarks;
        score += qMarks;
        status = "correct";
      } else {
        wrong++;
        earned = -neg;
        score -= neg;
        status = "wrong";
      }
    } else if (q?.type === "msq") {
      const userSel = Array.isArray(val) ? Array.from(new Set(val)) : [];
      const corrSel = Array.isArray(q.correct)
        ? Array.from(new Set(q.correct))
        : [];
      if (corrSel.length === 0) {
        status = "submitted";
        skipped++;
      } else {
        const hasWrongOption = userSel.some((x) => !corrSel.includes(x));
        const correctlySelected = userSel.filter((x) =>
          corrSel.includes(x),
        ).length;
        if (hasWrongOption) {
          wrong++;
          earned = -neg;
          score -= neg;
          status = "wrong";
        } else if (correctlySelected === corrSel.length) {
          correct++;
          earned = qMarks;
          score += qMarks;
          status = "correct";
        } else if (correctlySelected > 0) {
          const partialMarks = (qMarks / corrSel.length) * correctlySelected;
          earned = Math.round(partialMarks * 100) / 100;
          score += earned;
          correct++;
          status = "partial";
        } else {
          wrong++;
          earned = -neg;
          score -= neg;
          status = "wrong";
        }
      }
    } else if (q?.type === "integer") {
      if (
        q.correctInt === null ||
        q.correctInt === undefined ||
        String(q.correctInt).trim() === ""
      ) {
        status = "submitted";
        skipped++;
      } else {
        const studentNum = Number(val);
        const masterNum = Number(q.correctInt);
        const isNumeric =
          !isNaN(studentNum) &&
          !isNaN(masterNum) &&
          val !== null &&
          val !== "";

        const isMatch = isNumeric
          ? Math.abs(studentNum - masterNum) < 0.0001
          : String(val).trim().toLowerCase() ===
            String(q.correctInt).trim().toLowerCase();

        if (isMatch) {
          correct++;
          earned = qMarks;
          score += qMarks;
          status = "correct";
        } else {
          wrong++;
          earned = -neg;
          score -= neg;
          status = "wrong";
        }
      }
    } else if (q?.type === "subjective") {
      status = "submitted";
    } else {
      skipped++;
      status = "submitted";
    }

    let safeVal = val;
    if (
      val === null ||
      val === undefined ||
      (Array.isArray(val) && val.length === 0)
    ) {
      safeVal = "";
    }

    return {
      q: { index: i, type: q?.type || "mcq", marks: qMarks },
      ans: { val: safeVal },
      status,
      earned,
    };
  });

  return {
    score: Number(score.toFixed(2)),
    correct,
    wrong,
    skipped,
    details,
  };
}

/**
 * Builds pre-sorted descending score array + summary stats in O(N log N) once per cache window.
 */
export function buildSortedScoreStats(rawScores) {
  const numericScores = [];
  let sum = 0;
  if (Array.isArray(rawScores)) {
    for (let i = 0; i < rawScores.length; i++) {
      const n = Number(rawScores[i]);
      if (Number.isFinite(n)) {
        numericScores.push(n);
        sum += n;
      }
    }
  }
  numericScores.sort((a, b) => b - a);
  const count = numericScores.length;
  return {
    sortedDesc: numericScores,
    totalParticipants: count,
    topScore: count > 0 ? numericScores[0] : 0,
    avgScore: count > 0 ? Number((sum / count).toFixed(2)) : 0,
  };
}

/**
 * Computes exact competition rank & percentile on a descending sorted score list in O(log N).
 */
export function binarySearchDescRank(sortedDesc, targetScore) {
  if (!Array.isArray(sortedDesc) || sortedDesc.length === 0) {
    return { rank: 1, totalParticipants: 0, percentile: 100 };
  }
  const target = Number(targetScore);
  let lo = 0;
  let hi = sortedDesc.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sortedDesc[mid] > target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const rank = lo + 1;
  const totalParticipants = sortedDesc.length;
  const percentile = Number(
    (
      (Math.max(0, totalParticipants - (rank - 1)) / totalParticipants) *
      100
    ).toFixed(1),
  );
  return { rank, totalParticipants, percentile };
}

/**
 * Escapes HTML special characters for safe DOM/print-template interpolation (XSS guard).
 */
export function escapeHtmlText(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Determines whether a student result is unlocked for viewing.
 */
export function isExamResultVisible(testMeta, submission, nowMs = Date.now()) {
  if (!testMeta) return false;
  if (
    testMeta.resultVis === "instant" ||
    testMeta.released === true ||
    submission?.isPublished === true
  ) {
    return true;
  }
  if (testMeta.resultVis === "scheduled" && testMeta.resultPublishTime) {
    const pubTime = new Date(testMeta.resultPublishTime).getTime();
    return Number.isFinite(pubTime) && nowMs >= pubTime;
  }
  return false;
}

/**
 * Single-pass O(H) summary for Results Vault.
 * Strictly excludes hidden-score (`scoreVis === "hide"`) tests from average score aggregation.
 */
export function computeVaultSummary(historyItems, nowMs = Date.now()) {
  const items = Array.isArray(historyItems) ? historyItems : [];
  let evaluatedCount = 0;
  let pendingCount = 0;
  let totalEarned = 0;
  let totalPossible = 0;
  let nextScheduledPublishMs = null;

  for (let i = 0; i < items.length; i++) {
    const h = items[i];
    if (!h) continue;
    if (isExamResultVisible(h.test, h.sub, nowMs)) {
      evaluatedCount++;
      if (h.test?.scoreVis !== "hide") {
        totalEarned += Number(h.sub?.score || 0);
        totalPossible += Number(h.test?.totalMarks || 100);
      }
    } else {
      pendingCount++;
      if (h.test?.resultVis === "scheduled" && h.test?.resultPublishTime) {
        const pubMs = new Date(h.test.resultPublishTime).getTime();
        if (
          Number.isFinite(pubMs) &&
          pubMs > nowMs &&
          (nextScheduledPublishMs === null || pubMs < nextScheduledPublishMs)
        ) {
          nextScheduledPublishMs = pubMs;
        }
      }
    }
  }

  return {
    totalExams: items.length,
    evaluatedCount,
    pendingCount,
    avgScorePct:
      totalPossible > 0 ? Math.round((totalEarned / totalPossible) * 100) : 0,
    nextScheduledPublishMs,
  };
}

/**
 * Single-pass O(Q) analytics & normalized detail index for Detailed Result View.
 * Fixes negative-mark summation, Skipped vs Pending/Evaluated separation, and master section/time lookup.
 */
export function computeResultAnalytics(testMeta, sub) {
  const safeDetails = Array.isArray(sub?.details) ? sub.details : [];
  const masterQuestions = Array.isArray(testMeta?.questions)
    ? testMeta.questions
    : [];
  const fallbackSection =
    (Array.isArray(testMeta?.sections) && testMeta.sections[0]) || "General";
  const timeMap =
    sub?.timeSpentPerQuestion && typeof sub.timeSpentPerQuestion === "object"
      ? sub.timeSpentPerQuestion
      : {};

  const sectionStats = {};
  const counts = {
    all: safeDetails.length,
    correct: 0,
    wrong: 0,
    skipped: 0,
    pending: 0,
    evaluated: 0,
    optionalIgnored: 0,
  };

  let positiveMarks = 0;
  let negativePenalty = 0;
  let totalTimeFromQs = 0;
  let wastedTimeSecs = 0;
  let fastestAttempt = null;
  let slowestQ = null;

  const enrichedDetails = new Array(safeDetails.length);

  for (let idx = 0; idx < safeDetails.length; idx++) {
    const d = safeDetails[idx] || {};
    const masterQIdx = d.q?.index !== undefined ? d.q.index : idx;
    const masterQ = masterQuestions[masterQIdx];
    const q = masterQ || d.q || {};
    const sec = masterQ?.section || d.q?.section || fallbackSection;
    const rawTime = Number(timeMap[masterQIdx] ?? timeMap[idx] ?? 0);
    const timeSecs = Number.isFinite(rawTime) && rawTime > 0 ? rawTime : 0;
    const earnedNum = Number(d.earned || 0);
    const status = d.status || "skipped";

    totalTimeFromQs += timeSecs;

    if (earnedNum > 0) positiveMarks += earnedNum;
    else if (earnedNum < 0) negativePenalty += Math.abs(earnedNum);

    if (status === "correct" || status === "partial") {
      counts.correct++;
      if (
        timeSecs > 0 &&
        (!fastestAttempt || timeSecs < fastestAttempt.timeSecs)
      ) {
        fastestAttempt = { qNum: idx + 1, timeSecs, status };
      }
    } else if (status === "wrong") {
      counts.wrong++;
      wastedTimeSecs += timeSecs;
    } else if (status === "submitted") {
      counts.pending++;
    } else if (status === "evaluated") {
      counts.evaluated++;
    } else if (status === "extra_optional_ignored") {
      counts.optionalIgnored++;
    } else {
      counts.skipped++;
      wastedTimeSecs += timeSecs;
    }

    if (timeSecs > 0 && (!slowestQ || timeSecs > slowestQ.timeSecs)) {
      slowestQ = { qNum: idx + 1, timeSecs, status };
    }

    if (!sectionStats[sec]) {
      sectionStats[sec] = {
        score: 0,
        max: 0,
        correct: 0,
        wrong: 0,
        skipped: 0,
        pending: 0,
        evaluated: 0,
        total: 0,
        time: 0,
      };
    }

    const bucket = sectionStats[sec];
    bucket.total += 1;
    bucket.max += Number(q.marks || 0);
    bucket.time += timeSecs;
    if (status !== "extra_optional_ignored") {
      bucket.score += earnedNum;
    }
    if (status === "correct" || status === "partial") {
      if (status === "correct") bucket.correct += 1;
    } else if (status === "wrong") {
      bucket.wrong += 1;
    } else if (status === "submitted") {
      bucket.pending += 1;
    } else if (status === "evaluated") {
      bucket.evaluated += 1;
    } else {
      bucket.skipped += 1;
    }

    enrichedDetails[idx] = {
      d,
      originalQIdx: idx,
      masterQIdx,
      q,
      section: sec,
      timeSecs,
      earnedNum,
      status,
    };
  }

  let strongestSec = { name: "-", pct: -1 };
  let weakestSec = { name: "-", pct: 101 };
  const secKeys = Object.keys(sectionStats);
  if (secKeys.length > 1) {
    for (let s = 0; s < secKeys.length; s++) {
      const secName = secKeys[s];
      const st = sectionStats[secName];
      if (st.max > 0) {
        const secPct = (st.score / st.max) * 100;
        if (secPct > strongestSec.pct) strongestSec = { name: secName, pct: secPct };
        if (secPct < weakestSec.pct) weakestSec = { name: secName, pct: secPct };
      }
    }
  }

  const totalQs =
    safeDetails.length ||
    Number(sub?.correct || 0) + Number(sub?.wrong || 0) + Number(sub?.skipped || 0);
  const attemptedQs = Number(sub?.correct || 0) + Number(sub?.wrong || 0);

  return {
    enrichedDetails,
    sectionStats,
    counts,
    positiveMarks: Number(positiveMarks.toFixed(2)),
    negativePenalty: Number(negativePenalty.toFixed(2)),
    totalTimeFromQs,
    wastedTimeSecs,
    avgTimePerQuestion: totalQs > 0 ? Math.round(totalTimeFromQs / totalQs) : 0,
    fastestAttempt,
    slowestQ,
    strongestSec,
    weakestSec,
    totalQs,
    attemptedQs,
  };
}

/**
 * Normalizes proctoring strike logs from submission payloads in O(L).
 * Handles both modern (`cheatLogs`) and legacy arrays (`antiCheatLogs`, `logs`, `events`, `warnings`).
 */
export function extractProctorStats(sub) {
  const logs =
    (Array.isArray(sub?.cheatLogs) && sub.cheatLogs) ||
    (Array.isArray(sub?.antiCheatLogs) && sub.antiCheatLogs) ||
    (Array.isArray(sub?.logs) && sub.logs) ||
    (Array.isArray(sub?.events) && sub.events) ||
    (Array.isArray(sub?.warnings) && sub.warnings) ||
    [];

  let isKicked = logs.length >= 3;
  if (!isKicked && logs.length > 0) {
    for (let i = 0; i < logs.length; i++) {
      const l = logs[i];
      const msg =
        typeof l === "string"
          ? l
          : String(l?.reason || l?.msg || l?.event || "");
      const lower = msg.toLowerCase();
      if (lower.includes("auto-submit") || lower.includes("violat")) {
        isKicked = true;
        break;
      }
    }
  }

  return {
    logs,
    strikeCount: logs.length,
    isClean: logs.length === 0,
    isKicked,
  };
}

/**
 * Evaluates optional Qualification / Pass-Fail cutoff configured by Examiner.
 * Returns `null` when cutoff is disabled/unset ("na dale to koi nhi"), or
 * `{ hasCutoff, passed, label, shortLabel, cutoffMarks, cutoffPct, mode, value, scoreNum, pct }`.
 */
export function evaluateCutoffStatus(score, totalMarks, testMeta) {
  const rawMode = testMeta?.passingMode;
  const rawVal = testMeta?.passingValue;

  let mode = rawMode || "none";
  let value =
    rawVal !== undefined && rawVal !== null && rawVal !== ""
      ? Number(rawVal)
      : NaN;

  // Backward-compatible explicit cutoff fields if ever provided
  if (mode === "none" && Number.isFinite(Number(testMeta?.passingMarks))) {
    mode = "marks";
    value = Number(testMeta.passingMarks);
  } else if (mode === "none" && Number.isFinite(Number(testMeta?.passingPct))) {
    mode = "percent";
    value = Number(testMeta.passingPct);
  }

  if (mode !== "marks" && mode !== "percent") return null;
  if (!Number.isFinite(value)) return null;

  const total = Number(totalMarks ?? testMeta?.totalMarks ?? 100);
  const safeTotal = Number.isFinite(total) && total > 0 ? total : 100;
  const scoreNum = Number(score ?? 0);
  const safeScore = Number.isFinite(scoreNum) ? scoreNum : 0;

  let cutoffMarks;
  let cutoffPct;
  if (mode === "percent") {
    const clampedPct = Math.max(0, Math.min(100, value));
    cutoffPct = Number(clampedPct.toFixed(2));
    cutoffMarks = Number(((safeTotal * clampedPct) / 100).toFixed(2));
  } else {
    cutoffMarks = Number(value.toFixed(2));
    cutoffPct = Number(((cutoffMarks / safeTotal) * 100).toFixed(1));
  }

  const passed = safeScore >= cutoffMarks;
  const pct = Math.round((safeScore / safeTotal) * 100);

  return {
    hasCutoff: true,
    passed,
    label: passed ? "Qualified" : "Disqualified",
    shortLabel: passed ? "PASS" : "FAIL",
    cutoffMarks,
    cutoffPct,
    mode,
    value: mode === "percent" ? cutoffPct : cutoffMarks,
    scoreNum: safeScore,
    pct,
  };
}

/**
 * Single-pass O(S * Q) Examiner Class Analytics engine.
 * Eliminates nested `.find()` scans (1M ops on 10K x 100Q) and `Math.max(...scores)` call-stack overflow.
 */
export function computeExaminerClassAnalytics(testMeta, submissions) {
  const safeSubs = Array.isArray(submissions)
    ? submissions.filter(Boolean)
    : Object.values(submissions || {}).filter(Boolean);
  const safeQuestions = Array.isArray(testMeta?.questions)
    ? testMeta.questions
    : [];

  const totalSubs = safeSubs.length;
  const totalMarks = Number(testMeta?.totalMarks) || 100;
  const cutoffPreview = evaluateCutoffStatus(0, totalMarks, testMeta);
  const cutoffEnabled = Boolean(cutoffPreview);

  const brackets = [0, 0, 0, 0];
  const qStats = safeQuestions.map((q, idx) => ({
    idx,
    text: q?.text || `Question ${idx + 1}`,
    type: q?.type || "mcq",
    marks: Number(q?.marks || 1),
    wrongCount: 0,
    correctCount: 0,
    skippedCount: 0,
    accuracy: 0,
  }));

  let highestScore = totalSubs > 0 ? -Infinity : 0;
  let lowestScore = totalSubs > 0 ? Infinity : 0;
  let scoreSum = 0;
  let qualifiedCount = 0;
  let disqualifiedCount = 0;
  let flaggedCount = 0;
  let kickedCount = 0;

  // Bounded top-5 insertion avoids O(S log S) sort if we only need top 5, keeping full numeric stability
  const top5Leaderboard = [];

  for (let sIdx = 0; sIdx < totalSubs; sIdx++) {
    const sub = safeSubs[sIdx];
    const sc = Number(sub.score) || 0;
    scoreSum += sc;
    if (sc > highestScore) highestScore = sc;
    if (sc < lowestScore) lowestScore = sc;

    const pct = totalMarks > 0 ? (sc / totalMarks) * 100 : 0;
    if (pct <= 25) brackets[0]++;
    else if (pct <= 50) brackets[1]++;
    else if (pct <= 75) brackets[2]++;
    else brackets[3]++;

    if (cutoffEnabled) {
      if (sc >= cutoffPreview.cutoffMarks) qualifiedCount++;
      else disqualifiedCount++;
    } else if (pct >= 40) {
      qualifiedCount++;
    }

    const proctor = extractProctorStats(sub);
    if (proctor.strikeCount > 0) flaggedCount++;
    if (proctor.isKicked) kickedCount++;

    // Maintain Top-5 sorted slice in O(1)
    if (
      top5Leaderboard.length < 5 ||
      sc > Number(top5Leaderboard[top5Leaderboard.length - 1].score || 0)
    ) {
      top5Leaderboard.push(sub);
      top5Leaderboard.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
      if (top5Leaderboard.length > 5) top5Leaderboard.pop();
    }

    // O(Q) per-question counters via direct index lookup (no `.find()`)
    const details = Array.isArray(sub.details) ? sub.details : [];
    const seenForSub = qStats.length > 0 ? new Uint8Array(qStats.length) : null;
    for (let dIdx = 0; dIdx < details.length; dIdx++) {
      const detail = details[dIdx];
      if (!detail) continue;
      const targetQIdx =
        detail.q?.index !== undefined ? Number(detail.q.index) : dIdx;
      const bucket = qStats[targetQIdx];
      if (!bucket) continue;
      if (seenForSub) seenForSub[targetQIdx] = 1;

      if (Number(detail.earned || 0) > 0) bucket.correctCount++;
      else if (detail.status === "skipped" || detail.status === "extra_optional_ignored") {
        bucket.skippedCount++;
      } else {
        bucket.wrongCount++;
      }
    }
    if (seenForSub) {
      for (let q = 0; q < qStats.length; q++) {
        if (!seenForSub[q]) qStats[q].skippedCount++;
      }
    }
  }

  for (let q = 0; q < qStats.length; q++) {
    qStats[q].accuracy =
      totalSubs > 0 ? Math.round((qStats[q].correctCount / totalSubs) * 100) : 0;
  }

  const avgScore = totalSubs > 0 ? Number((scoreSum / totalSubs).toFixed(1)) : 0;
  const avgPct =
    totalMarks > 0 ? Math.min(100, Math.round((avgScore / totalMarks) * 100)) : 0;
  const passRate =
    totalSubs > 0 ? Math.round((qualifiedCount / totalSubs) * 100) : 0;

  const toughestQs = [...qStats]
    .sort((a, b) => b.wrongCount - a.wrongCount)
    .slice(0, 3);
  const easiestQs = [...qStats]
    .sort((a, b) => b.correctCount - a.correctCount)
    .slice(0, 3);

  return {
    totalSubs,
    totalMarks,
    highestScore,
    lowestScore,
    avgScore,
    avgPct,
    cutoffEnabled,
    cutoffMarks: cutoffPreview ? cutoffPreview.cutoffMarks : null,
    qualifiedCount,
    disqualifiedCount,
    passRate,
    flaggedCount,
    kickedCount,
    brackets,
    maxBracketCount: Math.max(...brackets, 1),
    toughestQs,
    easiestQs,
    top5Leaderboard,
  };
}

/**
 * Pure O(S * Q) Submission Re-grader (replaces duplicated Answer-Key & Magic-Recalculate grading code).
 * Enforces Set-deduplicated MSQ, trimmed Integer comparison, normalized section caps, and manual subjective preservation.
 */
export function regradeSubmissionsBatch({
  testMeta,
  questions = [],
  submissions = [],
}) {
  const safeQuestions = Array.isArray(questions) ? questions : [];
  const safeSubmissions = Array.isArray(submissions)
    ? submissions.filter(Boolean)
    : Object.entries(submissions || {})
        .map(([k, v]) => (v ? { ...v, fbKey: v.fbKey || k } : null))
        .filter(Boolean);

  const neg = Math.abs(Number(testMeta?.negMarking || 0)) || 0;
  const normalizedSecRules = normalizeSectionRulesMap(testMeta?.sectionRules || {});
  const defaultSec =
    (Array.isArray(testMeta?.sections) && testMeta.sections[0]) || "General";

  return safeSubmissions.map((originalSub) => {
    const secAttemptCounts = Object.create(null);
    let newScore = 0;
    let newCorrect = 0;
    let newWrong = 0;
    let newSkipped = 0;

    const origDetails = Array.isArray(originalSub.details)
      ? originalSub.details
      : [];

    const updatedDetails = origDetails.map((d, i) => {
      const safeD = d || {};
      const qIdx = safeD.q?.index !== undefined ? safeD.q.index : i;
      const q = safeQuestions[qIdx] || safeQuestions[i] || safeD.q || {};
      const qMarks = Number.isFinite(Number(q.marks)) ? Number(q.marks) : 4;
      const ans = safeD.ans || {};
      let rawVal = ans.val;
      if (typeof rawVal === "string") rawVal = rawVal.trim();

      const hasVal =
        rawVal !== null &&
        rawVal !== undefined &&
        rawVal !== "" &&
        rawVal !== -1 &&
        (!Array.isArray(rawVal) || rawVal.length > 0);

      const qSecRaw = q.section || defaultSec || "General";
      const qSecKey = String(qSecRaw).trim().toLowerCase();
      const secLimit = normalizedSecRules.get(qSecKey) || 0;

      // Preserve existing manual subjective evaluation even if val was empty or modified
      if (
        (q.type === "subjective" &&
          (safeD.isManual || safeD.status === "evaluated")) ||
        (!hasVal && (safeD.status === "evaluated" || safeD.isManual))
      ) {
        const keptEarned = Number(safeD.earned || 0);
        newScore += keptEarned;
        if (keptEarned > 0) newCorrect++;
        else if (keptEarned < 0) newWrong++;
        else newSkipped++;
        return { ...safeD, q };
      }

      if (!hasVal) {
        newSkipped++;
        return { ...safeD, q, status: "skipped", earned: 0 };
      }

      if (secLimit > 0) {
        secAttemptCounts[qSecKey] = (secAttemptCounts[qSecKey] || 0) + 1;
        if (secAttemptCounts[qSecKey] > secLimit) {
          newSkipped++;
          return { ...safeD, q, status: "extra_optional_ignored", earned: 0 };
        }
      }

      let status = "wrong";
      let earned = -neg;

      if (q.type === "mcq") {
        const correctChoice = Array.isArray(q.correct)
          ? q.correct[0]
          : q.correct;
        if (
          correctChoice !== undefined &&
          correctChoice !== null &&
          String(rawVal) === String(correctChoice).trim()
        ) {
          status = "correct";
          earned = qMarks;
          newCorrect++;
        } else {
          status = "wrong";
          earned = -neg;
          newWrong++;
        }
      } else if (q.type === "msq") {
        const userSel = Array.isArray(rawVal)
          ? Array.from(new Set(rawVal.map(String)))
          : [String(rawVal)];
        const corrSel = Array.isArray(q.correct)
          ? Array.from(new Set(q.correct.map(String)))
          : [];
        const corrSet = new Set(corrSel);
        const hasWrong = userSel.some((x) => !corrSet.has(x));
        const correctlySelected = userSel.filter((x) => corrSet.has(x)).length;

        if (hasWrong || corrSel.length === 0) {
          status = "wrong";
          earned = -neg;
          newWrong++;
        } else if (correctlySelected === corrSel.length) {
          status = "correct";
          earned = qMarks;
          newCorrect++;
        } else if (correctlySelected > 0) {
          const partial = (qMarks / corrSel.length) * correctlySelected;
          earned = Math.round(partial * 100) / 100;
          status = "partial";
          newCorrect++;
        } else {
          status = "wrong";
          earned = -neg;
          newWrong++;
        }
      } else if (q.type === "integer") {
        const correctRaw = q.correctInt ?? q.correct ?? "";
        const studentNum = Number(rawVal);
        const masterNum = Number(correctRaw);
        const isNumeric =
          !isNaN(studentNum) &&
          !isNaN(masterNum) &&
          String(correctRaw).trim() !== "";
        const isMatch = isNumeric
          ? Math.abs(studentNum - masterNum) < 0.0001
          : String(rawVal).toLowerCase() ===
            String(correctRaw).trim().toLowerCase();

        if (isMatch) {
          status = "correct";
          earned = qMarks;
          newCorrect++;
        } else {
          status = "wrong";
          earned = -neg;
          newWrong++;
        }
      } else {
        status = "submitted";
        earned = 0;
        newSkipped++;
      }

      newScore += earned;
      return { ...safeD, q, status, earned };
    });

    return {
      ...originalSub,
      details: updatedDetails,
      score: Number(newScore.toFixed(2)),
      correct: newCorrect,
      wrong: newWrong,
      skipped: newSkipped,
      evaluated: true,
    };
  });
}

/**
 * Pure O(Q) Examiner Grade Override applicator.
 * Maps overrides safely by question index (never raw array position assumption) and validates bounds.
 */
export function applyManualOverrideToSubmission({
  sub,
  questions = [],
  evalOverrides = {},
  auditReason = "",
  examinerLabel = "Examiner",
}) {
  if (!sub || !Array.isArray(sub.details)) {
    return { error: "Invalid submission payload." };
  }

  const cleanReason = String(auditReason || "").trim();
  if (!cleanReason) {
    return { error: "Audit reason is mandatory for manual grading." };
  }

  const nextDetails = sub.details.map((d) => ({ ...d }));
  const detailByOrigIdx = new Map();
  for (let i = 0; i < nextDetails.length; i++) {
    const qIdx =
      nextDetails[i]?.q?.index !== undefined ? nextDetails[i].q.index : i;
    detailByOrigIdx.set(Number(qIdx), i);
  }

  const overrideKeys = Object.keys(evalOverrides || {});
  const nowStr = new Date().toLocaleString("en-IN");

  for (let k = 0; k < overrideKeys.length; k++) {
    const rawOverride = evalOverrides[overrideKeys[k]];
    if (rawOverride === "" || rawOverride === null || rawOverride === undefined) {
      continue;
    }

    const qIdx = Number(overrideKeys[k]);
    const detailPos = detailByOrigIdx.has(qIdx) ? detailByOrigIdx.get(qIdx) : qIdx;
    const targetDetail = nextDetails[detailPos];
    if (!targetDetail) continue;

    const masterQ = questions[qIdx] || targetDetail.q || {};
    const maxMarks = Number(masterQ.marks ?? 4);
    const minMarks = -Math.max(100, Math.abs(maxMarks) * 2);
    const awarded = Number(rawOverride);

    if (!Number.isFinite(awarded)) {
      return { error: `Invalid numeric marks entered for Q.${qIdx + 1}.` };
    }
    if (awarded > maxMarks) {
      return {
        error: `Marks for Q.${qIdx + 1} cannot exceed ${maxMarks}!`,
      };
    }
    if (awarded < minMarks) {
      return {
        error: `Marks for Q.${qIdx + 1} cannot be lower than ${minMarks}!`,
      };
    }

    targetDetail.earned = awarded;
    targetDetail.status = "evaluated";
    targetDetail.isManual = true;
    const existingLogs = Array.isArray(targetDetail.auditLogs)
      ? [...targetDetail.auditLogs]
      : [];
    existingLogs.push({
      date: nowStr,
      examiner: examinerLabel || "Examiner",
      reason: cleanReason,
      awarded,
    });
    targetDetail.auditLogs = existingLogs;
  }

  let newTotal = 0;
  let newCorrect = 0;
  let newWrong = 0;
  let newSkipped = 0;

  for (let i = 0; i < nextDetails.length; i++) {
    const d = nextDetails[i];
    const earnedNum = Number(d?.earned) || 0;
    newTotal += earnedNum;
    if (d?.status === "skipped" || d?.status === "extra_optional_ignored") {
      newSkipped++;
    } else if (earnedNum > 0) {
      newCorrect++;
    } else if (earnedNum < 0) {
      newWrong++;
    } else if (d?.q?.type === "subjective") {
      newSkipped++;
    } else {
      newWrong++;
    }
  }

  return {
    error: null,
    submission: {
      ...sub,
      details: nextDetails,
      score: Number(newTotal.toFixed(2)),
      correct: newCorrect,
      wrong: newWrong,
      skipped: newSkipped,
      evaluated: true,
      evaluatedBy: examinerLabel || "Examiner",
    },
  };
}

/**
 * Pure server-authoritative exam availability, schedule window & pause evaluator.
 * Shared across `/api/exam/fetch` and `/api/evaluate` so paused, deleted, archived,
 * upcoming, or closed exams cannot be fetched or submitted bypassing frontend UI.
 */
export function evaluateExamAccessWindow(
  testMeta,
  {
    callerUid = "",
    isAdmin = false,
    allowExpiredDraft = false,
    nowMs = Date.now(),
  } = {},
) {
  if (!testMeta || typeof testMeta !== "object") {
    return {
      allowed: false,
      status: 404,
      code: "NOT_FOUND",
      message: "Examination not found.",
    };
  }

  const isPrivileged = Boolean(
    isAdmin ||
      (callerUid &&
        (testMeta.creatorUid === callerUid || testMeta.uid === callerUid)),
  );
  if (isPrivileged) {
    return { allowed: true, isPrivileged: true };
  }

  if (testMeta.isDeletedByExaminer === true) {
    return {
      allowed: false,
      status: 403,
      code: "EXAM_DELETED",
      message: "This examination is no longer available.",
    };
  }

  if (testMeta.isArchived === true || testMeta.isArchivedForStudents === true) {
    return {
      allowed: false,
      status: 403,
      code: "EXAM_ARCHIVED",
      message: "This examination has been archived.",
    };
  }

  if (testMeta.isActive === false && !allowExpiredDraft) {
    return {
      allowed: false,
      status: 403,
      code: "EXAM_PAUSED",
      message:
        "Intake Closed: The examiner is no longer accepting new candidate entries.",
    };
  }

  const rawClose = resolveCloseDateRaw(testMeta);
  if (rawClose && !allowExpiredDraft) {
    const closeMs = parseScheduleTimestampMs(rawClose);
    if (Number.isFinite(closeMs) && nowMs > closeMs) {
      return {
        allowed: false,
        status: 403,
        code: "EXAM_CLOSED",
        message:
          "Assessment Hall Closed: The intake window for this examination has ended.",
      };
    }
  }

  if (testMeta.openDate) {
    const openMs = parseScheduleTimestampMs(testMeta.openDate);
    if (Number.isFinite(openMs) && nowMs < openMs) {
      return {
        allowed: false,
        status: 403,
        code: "EXAM_NOT_STARTED",
        message:
          "Examination Locked: This assessment has not started yet. Please join at the scheduled opening time.",
      };
    }
  }

  return { allowed: true, isPrivileged: false };
}

/**
 * Pure server-side timer & deadline evaluator.
 * Separates 3-minute network grace (`isTimeExceeded`) from hard anti-tamper deadline (`hardExpired`).
 */
export function evaluateSubmissionDeadline({
  durationMinutes,
  startedAtMs = null,
  reportedTimeTaken = "",
  isOfflineSync = false,
  nowMs = Date.now(),
}) {
  const durMin = Number(durationMinutes || 0);
  let serverElapsedSeconds = null;
  if (Number.isFinite(Number(startedAtMs)) && Number(startedAtMs) > 0) {
    serverElapsedSeconds = Math.max(
      0,
      Math.floor((nowMs - Number(startedAtMs)) / 1000),
    );
  }

  if (!Number.isFinite(durMin) || durMin <= 0) {
    return {
      serverElapsedSeconds,
      isTimeExceeded: false,
      hardExpired: false,
    };
  }

  const allowedSecs = durMin * 60 + 180;
  let reportedSecs = 0;
  if (typeof reportedTimeTaken === "string" && reportedTimeTaken.includes(":")) {
    const parts = reportedTimeTaken.split(":").map(Number);
    if (parts.length === 2) {
      reportedSecs = (parts[0] || 0) * 60 + (parts[1] || 0);
    } else if (parts.length === 3) {
      reportedSecs =
        (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
    }
  }

  const isTimeExceeded =
    reportedSecs > allowedSecs ||
    (serverElapsedSeconds !== null && serverElapsedSeconds > allowedSecs);

  // Hard anti-cheat cutoff for live online submissions (> duration + 8 mins total drift)
  const hardCutoffSecs = durMin * 60 + 480;
  const hardExpired =
    !isOfflineSync &&
    serverElapsedSeconds !== null &&
    serverElapsedSeconds > hardCutoffSecs;

  return {
    serverElapsedSeconds,
    isTimeExceeded,
    hardExpired,
  };
}
