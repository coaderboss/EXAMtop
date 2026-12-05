// src/lib/examEngine.js
// Pure, deterministic DSA Exam State Engine:
// - O(Q) single-pass Section & Status Index (eliminates duplicate O(S*Q) palette/modal loops)
// - Compact Shuffle Plan Drafts (~95% smaller localStorage footprint + QuotaExceeded recovery)
// - O(1) indexed Draft Registry (eliminates full localStorage linear scans)
// - Defense-in-depth candidate payload & submission queue sanitizers

import { normalizeSectionRulesMap } from "./studioAlgorithms.js";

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
