// src/lib/studioAlgorithms.js
// Pure, deterministic DSA helpers for Assessment Studio scalability.

/**
 * Builds a normalized Map<trimmedLowerSection, positiveIntegerLimit> in O(S).
 * Shared across Studio, Student Portal, and Server Evaluation to guarantee 100% optional-rule parity.
 *
 * @param {Record<string, number|string>} rawRules
 * @returns {Map<string, number>}
 */
export function normalizeSectionRulesMap(rawRules) {
  const map = new Map();
  if (!rawRules || typeof rawRules !== "object") return map;
  for (const [sec, rawLim] of Object.entries(rawRules)) {
    const cleanSec = String(sec || "").trim().toLowerCase();
    const lim = Math.floor(Number(rawLim));
    if (cleanSec && Number.isFinite(lim) && lim > 0) {
      map.set(cleanSec, lim);
    }
  }
  return map;
}

/**
 * Min-heap Top-K sum in O(N log K) worst-case time and O(K) auxiliary space.
 * Ideal for JEE/NEET section-attempt rules (e.g. "Attempt best 5 of 10") without full array sorting.
 * Note: when all values are equal (typical exam marks), comparisons short-circuit in O(1).
 *
 * @param {number[]} values
 * @param {number} k
 * @returns {number}
 */
export function sumTopK(values, k) {
  if (!Array.isArray(values) || values.length === 0) return 0;
  const limit = Math.floor(Number(k));
  if (!Number.isFinite(limit) || limit <= 0) return 0;

  if (limit >= values.length) {
    let total = 0;
    for (let i = 0; i < values.length; i++) {
      total += Number(values[i] || 0);
    }
    return total;
  }

  // Min-heap of size <= limit (0-indexed binary heap)
  const heap = new Array(limit);
  let heapSize = 0;

  for (let i = 0; i < values.length; i++) {
    const val = Number(values[i] || 0);
    if (heapSize < limit) {
      // Insert and sift up
      let idx = heapSize++;
      heap[idx] = val;
      while (idx > 0) {
        const parent = (idx - 1) >> 1;
        if (heap[parent] <= heap[idx]) break;
        const tmp = heap[parent];
        heap[parent] = heap[idx];
        heap[idx] = tmp;
        idx = parent;
      }
    } else if (val > heap[0]) {
      // Replace min root and sift down
      heap[0] = val;
      let idx = 0;
      while (true) {
        const left = (idx << 1) + 1;
        if (left >= limit) break;
        const right = left + 1;
        const smallest =
          right < limit && heap[right] < heap[left] ? right : left;
        if (heap[idx] <= heap[smallest]) break;
        const tmp = heap[idx];
        heap[idx] = heap[smallest];
        heap[smallest] = tmp;
        idx = smallest;
      }
    }
  }

  let sum = 0;
  for (let i = 0; i < heapSize; i++) {
    sum += heap[i];
  }
  return sum;
}

/**
 * Single-pass O(N) expected marks calculation & breakdown respecting optional per-section limits.
 * Normalizes section names (trim + case-insensitive) and infers sections from questions when
 * explicit `parsedSectionsArray` is empty, so rules like "Best 5 of 10 in Section B" always compute accurately.
 *
 * @param {Array<{ section?: string, marks?: number }>} qList
 * @param {string[]} parsedSectionsArray
 * @param {Record<string, number|string>} sectionRules
 * @returns {{ expectedMarks: number, rawTotalMarks: number, hasOptionalCap: boolean, breakdown: Array<{ section: string, totalQuestions: number, countedQuestions: number, limit: number|null, rawMarks: number, expectedMarks: number, isCapped: boolean }> }}
 */
export function analyzePaperMarks(
  qList,
  parsedSectionsArray = [],
  sectionRules = {},
) {
  if (!Array.isArray(qList) || qList.length === 0) {
    return {
      expectedMarks: 0,
      rawTotalMarks: 0,
      hasOptionalCap: false,
      breakdown: [],
    };
  }

  // Normalize positive section attempt rules (trimmed lowercase -> positive limit)
  const normalizedRules = normalizeSectionRulesMap(sectionRules);

  const configuredSecs = Array.isArray(parsedSectionsArray)
    ? parsedSectionsArray.map((s) => String(s || "").trim()).filter(Boolean)
    : [];

  // Map normalized section names -> canonical display label
  const canonicalNames = new Map();
  for (let i = 0; i < configuredSecs.length; i++) {
    const key = configuredSecs[i].toLowerCase();
    if (!canonicalNames.has(key)) canonicalNames.set(key, configuredSecs[i]);
  }
  for (let i = 0; i < qList.length; i++) {
    const qSec = String(qList[i]?.section || "").trim();
    if (qSec) {
      const key = qSec.toLowerCase();
      if (!canonicalNames.has(key) && configuredSecs.length === 0) {
        canonicalNames.set(key, qSec);
      }
    }
  }

  const fallbackLabel =
    configuredSecs[0] ||
    String(qList[0]?.section || "").trim() ||
    "General";

  // Bucket marks per section in one O(N) pass
  const buckets = new Map();
  let rawTotalMarks = 0;

  for (let i = 0; i < qList.length; i++) {
    const q = qList[i];
    const m = Number(q?.marks || 0);
    const safeMarks = Number.isFinite(m) ? m : 0;
    rawTotalMarks += safeMarks;

    const rawSec = String(q?.section || "").trim();
    const normKey = rawSec.toLowerCase();
    let label = fallbackLabel;

    if (rawSec && canonicalNames.has(normKey)) {
      label = canonicalNames.get(normKey);
    } else if (rawSec && normalizedRules.has(normKey)) {
      label = rawSec;
    }

    let bucket = buckets.get(label);
    if (!bucket) {
      bucket = [];
      buckets.set(label, bucket);
    }
    bucket.push(safeMarks);
  }

  let expectedMarks = 0;
  let hasOptionalCap = false;
  const breakdown = [];

  for (const [secLabel, marks] of buckets.entries()) {
    const limit = normalizedRules.get(secLabel.toLowerCase()) ?? null;
    let rawSecMarks = 0;
    for (let i = 0; i < marks.length; i++) rawSecMarks += marks[i];

    const isCapped = limit !== null && limit > 0 && limit < marks.length;
    const secExpected = isCapped ? sumTopK(marks, limit) : rawSecMarks;
    if (isCapped) hasOptionalCap = true;

    expectedMarks += secExpected;
    breakdown.push({
      section: secLabel,
      totalQuestions: marks.length,
      countedQuestions: isCapped ? limit : marks.length,
      limit: isCapped ? limit : limit,
      rawMarks: rawSecMarks,
      expectedMarks: secExpected,
      isCapped,
    });
  }

  return { expectedMarks, rawTotalMarks, hasOptionalCap, breakdown };
}

/**
 * Single-pass O(N) expected marks calculation respecting optional per-section attempt limits.
 *
 * @param {Array<{ section?: string, marks?: number }>} qList
 * @param {string[]} parsedSectionsArray
 * @param {Record<string, number|string>} sectionRules
 * @returns {number}
 */
export function calculateExpectedPaperMarks(
  qList,
  parsedSectionsArray,
  sectionRules,
) {
  return analyzePaperMarks(qList, parsedSectionsArray, sectionRules)
    .expectedMarks;
}

/**
 * Counts lines in O(N) time without allocating an intermediate array of strings.
 *
 * @param {string} text
 * @returns {number}
 */
export function countLinesFast(text) {
  if (!text) return 1;
  let lines = 1;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) lines++;
  }
  return lines;
}

/**
 * Checks in O(1) time whether the paper still holds only the untouched default starter question.
 * Automatically returns false as soon as the user edits text, options, type, figure, or adds questions.
 *
 * @param {Array<object>} qList
 * @returns {boolean}
 */
export function isStarterPaperUntouched(qList) {
  if (!Array.isArray(qList) || qList.length !== 1) return false;
  const q = qList[0];
  if (!q || q.type !== "mcq") return false;
  if (q.text !== "Sample Question Text" && q.text !== "") return false;
  if ((q.figureType && q.figureType !== "none") || (q.figureData && q.figureData !== "")) {
    return false;
  }
  if (q.explanation && q.explanation.trim() !== "") return false;
  if (q.section && q.section.trim() !== "") return false;
  if (Number(q.marks ?? 4) !== 4) return false;

  const opts = Array.isArray(q.options) ? q.options : [];
  const defaultOpts = ["Option A", "Option B", "Option C", "Option D"];
  const matchesDefaultOpts =
    opts.length === 4 && opts.every((o, i) => o === defaultOpts[i]);
  const matchesBlankOpts =
    opts.length === 4 && opts.every((o) => o === "");
  return matchesDefaultOpts || matchesBlankOpts;
}

/**
 * Single-pass O(N) breakdown of question counts and incomplete questions for Pre-Publish review.
 *
 * @param {Array<object>} qList
 * @param {Set<string>} incompleteIdSet
 * @returns {{ total: number, mcq: number, msq: number, integer: number, subjective: number, incompleteCount: number }}
 */
export function computePaperSummary(qList, incompleteIdSet) {
  const summary = {
    total: 0,
    mcq: 0,
    msq: 0,
    integer: 0,
    subjective: 0,
    incompleteCount: incompleteIdSet ? incompleteIdSet.size : 0,
  };
  if (!Array.isArray(qList)) return summary;

  summary.total = qList.length;
  for (let i = 0; i < qList.length; i++) {
    const t = qList[i]?.type;
    if (t === "mcq") summary.mcq++;
    else if (t === "msq") summary.msq++;
    else if (t === "integer") summary.integer++;
    else if (t === "subjective") summary.subjective++;
  }
  return summary;
}
