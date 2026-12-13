// src/lib/securityValidators.js
/**
 * Strict Client & Server Input/Payload Validators for ExamiTop Studio.
 */

import {
  parseScheduleTimestampMs,
  toUtcIsoTimestamp,
  resolveCloseDateRaw,
  validateScheduleWindow,
} from "./scheduleEngine.js";

export const MAX_JSON_FILE_BYTES = 2 * 1024 * 1024; // 2 MB max JSON upload
export const MAX_QUESTIONS_PER_TEST = 500;
export const MAX_FIGURE_DATA_BYTES = 350 * 1024; // ~350 KB max per diagram payload
export const MAX_TIKZ_LENGTH = 2500;
export const MAX_SMILES_LENGTH = 500;
export const MIN_EXAM_DURATION = 1;
export const MAX_EXAM_DURATION = 600;
export const MAX_NEGATIVE_MARKING = 100;
export const MAX_QUESTION_MARKS = 1000;
export const MAX_QUESTION_TEXT_CHARS = 15000;
export const MAX_OPTION_TEXT_CHARS = 2500;
export const MAX_EXPLANATION_CHARS = 8000;
export const MIN_OPTIONS_PER_Q = 2;
export const MAX_OPTIONS_PER_Q = 6;
export const ALLOWED_FIGURE_TYPES = new Set([
  "none",
  "image",
  "url",
  "smiles",
  "svg",
  "tikz",
]);
export const ALLOWED_QUESTION_TYPES = new Set([
  "mcq",
  "msq",
  "integer",
  "subjective",
]);

const PRIVATE_HOST_REGEX =
  /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[?::1\]?|.*\.local)$/i;

const SAFE_DATA_IMAGE_REGEX =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function isSafeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    if (!parsed.hostname || PRIVATE_HOST_REGEX.test(parsed.hostname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isSafeImageDataUrl(raw) {
  if (!raw || typeof raw !== "string") return false;
  return (
    raw.length <= MAX_FIGURE_DATA_BYTES && SAFE_DATA_IMAGE_REGEX.test(raw.trim())
  );
}

export function validateQuestionFigure(figureType, figureData) {
  const type = figureType || "none";
  if (!ALLOWED_FIGURE_TYPES.has(type)) {
    return `Unsupported diagram type '${type}'.`;
  }
  if (type === "none" || !figureData) return null;

  const data = String(figureData);
  if (data.length > MAX_FIGURE_DATA_BYTES) {
    return `Diagram payload exceeds ${Math.round(MAX_FIGURE_DATA_BYTES / 1024)}KB limit.`;
  }

  if (type === "url" && !isSafeHttpUrl(data)) {
    return "Web diagram URL must be a valid public http(s):// link.";
  }

  if (type === "image" && !isSafeImageDataUrl(data) && !isSafeHttpUrl(data)) {
    return "Uploaded image must be a valid PNG/JPG/WebP/GIF data URL or http(s) URL.";
  }

  if (type === "tikz" && data.length > MAX_TIKZ_LENGTH) {
    return `TikZ diagram exceeds ${MAX_TIKZ_LENGTH} characters.`;
  }

  if (type === "smiles" && data.length > MAX_SMILES_LENGTH) {
    return `SMILES string exceeds ${MAX_SMILES_LENGTH} characters.`;
  }

  if (type === "svg" && !data.toLowerCase().includes("<svg")) {
    return "Raw SVG diagram must contain a valid <svg> root element.";
  }

  return null;
}

export function isValidFirebaseKey(val) {
  return (
    typeof val === "string" &&
    val.length > 0 &&
    val.length <= 128 &&
    !/[.#$[\]/]/.test(val)
  );
}

export function isValidTestId(id) {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{6,64}$/.test(id);
}

export function isFutureTimestamp(dateStr) {
  if (dateStr === null || dateStr === undefined || dateStr === "") return false;
  const ms = parseScheduleTimestampMs(dateStr);
  return Number.isFinite(ms) && ms > Date.now();
}

/**
 * Shared client + server question validator enforcing type, marks, bounds, options, keys & figures.
 *
 * @param {object} q
 * @param {number} index
 * @returns {string|null}
 */
export function validateQuestionItem(q, index) {
  const qNum = index + 1;
  if (!q || typeof q !== "object") {
    return `Question ${qNum}: Invalid question payload.`;
  }
  const qType = q.type || "mcq";
  if (!ALLOWED_QUESTION_TYPES.has(qType)) {
    return `Question ${qNum}: Invalid question type '${q.type}'.`;
  }
  if (typeof q.text !== "string" || !q.text.trim()) {
    return `Question ${qNum} has no statement text. Please enter the question before publishing.`;
  }
  if (q.text.length > MAX_QUESTION_TEXT_CHARS) {
    return `Question ${qNum} statement exceeds ${MAX_QUESTION_TEXT_CHARS} character limit.`;
  }
  if (q.explanation && String(q.explanation).length > MAX_EXPLANATION_CHARS) {
    return `Question ${qNum} explanation exceeds ${MAX_EXPLANATION_CHARS} character limit.`;
  }

  const qMarks = Number(q.marks);
  if (!Number.isFinite(qMarks) || qMarks < 0 || qMarks > MAX_QUESTION_MARKS) {
    return `Question ${qNum} has invalid marks (must be between 0 and ${MAX_QUESTION_MARKS}).`;
  }

  const figErr = validateQuestionFigure(q.figureType, q.figureData);
  if (figErr) {
    return `Question ${qNum}: ${figErr}`;
  }

  if (qType === "mcq" || qType === "msq") {
    if (
      !Array.isArray(q.options) ||
      q.options.length < MIN_OPTIONS_PER_Q ||
      q.options.length > MAX_OPTIONS_PER_Q
    ) {
      return `Question ${qNum} must have between ${MIN_OPTIONS_PER_Q} and ${MAX_OPTIONS_PER_Q} choices.`;
    }
    for (let o = 0; o < q.options.length; o++) {
      const optStr = String(q.options[o] ?? "");
      if (!optStr.trim()) {
        return `Question ${qNum} contains an empty choice. Fill or delete blank options.`;
      }
      if (optStr.length > MAX_OPTION_TEXT_CHARS) {
        return `Question ${qNum} choice ${String.fromCharCode(65 + o)} exceeds ${MAX_OPTION_TEXT_CHARS} character limit.`;
      }
    }
    const validCorrect = (Array.isArray(q.correct) ? q.correct : []).filter(
      (c) => Number.isInteger(c) && c >= 0 && c < q.options.length,
    );
    if (validCorrect.length === 0) {
      return `Question ${qNum} does not have a valid correct answer selected.`;
    }
  }

  if (qType === "integer") {
    if (
      q.correctInt === null ||
      q.correctInt === undefined ||
      q.correctInt === "" ||
      !Number.isFinite(Number(q.correctInt))
    ) {
      return `Please enter a valid numeric integer answer for Question ${qNum}.`;
    }
  }

  return null;
}

/**
 * Shared client + server assessment metadata validator.
 *
 * @param {object} meta
 * @returns {string|null}
 */
export function validatePublishMetadata(meta) {
  if (!meta || typeof meta !== "object") {
    return "Missing required assessment metadata.";
  }
  if (
    typeof meta.title !== "string" ||
    !meta.title.trim() ||
    meta.title.length > 200
  ) {
    return "Valid assessment title (1-200 chars) is required.";
  }
  if (meta.subject && String(meta.subject).length > 200) {
    return "Subject name must be under 200 characters.";
  }
  const dur = Number(meta.duration);
  if (
    !Number.isFinite(dur) ||
    dur < MIN_EXAM_DURATION ||
    dur > MAX_EXAM_DURATION
  ) {
    return `Exam duration must be between ${MIN_EXAM_DURATION} and ${MAX_EXAM_DURATION} minutes.`;
  }
  const neg = Number(meta.negMarking ?? 0);
  if (!Number.isFinite(neg) || neg < 0 || neg > MAX_NEGATIVE_MARKING) {
    return `Negative marking penalty must be between 0 and ${MAX_NEGATIVE_MARKING}.`;
  }
  const scheduleCheck = validateScheduleWindow({
    openDate: meta.openDate || "",
    closeDate: resolveCloseDateRaw(meta),
    requireFutureClose: true,
  });
  if (!scheduleCheck.valid) {
    return scheduleCheck.error;
  }
  if (meta.resultVis === "scheduled") {
    const pubIso = toUtcIsoTimestamp(meta.resultPublishTime);
    if (!pubIso) {
      return "Scheduled result publish time must be a valid date and time.";
    }
  }
  if (meta.passingMode !== undefined && meta.passingMode !== "none") {
    const mode = String(meta.passingMode);
    if (mode !== "marks" && mode !== "percent") {
      return "Passing cutoff mode must be 'none', 'marks', or 'percent'.";
    }
    const rawVal = meta.passingValue;
    const val =
      rawVal === "" || rawVal === null || rawVal === undefined
        ? NaN
        : Number(rawVal);
    if (!Number.isFinite(val)) {
      return "Please provide a valid numeric passing cutoff value.";
    }
    if (mode === "percent" && (val < 0 || val > 100)) {
      return "Passing cutoff percentage must be between 0% and 100%.";
    }
  }
  return null;
}
