// src/lib/arenaEngine.js
/**
 * Pure Isomorphic DSA & Progression Engine for Practice Arena
 * - Zero Node-only or DOM-only dependencies (safe in Client Components, Server Routes, and Tests)
 * - Unbiased O(N) Fisher-Yates shuffle
 * - Strict AI prompt-injection sanitization & 4-option JSON schema validator
 * - Deterministic XP multipliers, Rank progression, and Sprint combat debrief calculations
 */

export const ALLOWED_ARENA_EXAMS = [
  "JEE Mains",
  "JEE Advanced",
  "NEET",
  "College (CSE)",
];

export const EXAM_SUBJECT_MAP = {
  "JEE Mains": ["Physics", "Chemistry", "Mathematics"],
  "JEE Advanced": ["Physics", "Chemistry", "Mathematics"],
  NEET: ["Physics", "Chemistry", "Biology"],
  "College (CSE)": ["Computer Science"],
};

export const ALLOWED_ARENA_DIFFICULTIES = ["warmup", "standard", "boss"];

export const ARENA_XP_REWARDS = {
  blitz: 15,
  sprint: 20,
  ai_warmup: 20,
  ai_standard: 25,
  ai_boss: 40,
};

export const ARENA_RANKS = [
  { id: "initiate", name: "Initiate", minXp: 0, badge: "I", accent: "slate" },
  { id: "challenger", name: "Challenger", minXp: 150, badge: "II", accent: "blue" },
  { id: "tactician", name: "Tactician", minXp: 450, badge: "III", accent: "indigo" },
  { id: "vanguard", name: "Vanguard", minXp: 1000, badge: "IV", accent: "emerald" },
  { id: "grandmaster", name: "Grandmaster", minXp: 2000, badge: "V", accent: "amber" },
  { id: "apex", name: "Apex Legend", minXp: 3500, badge: "VI", accent: "rose" },
];

export const MAX_RECENT_CHALLENGE_IDS = 32;
export const MAX_ARENA_BOOKMARKS = 25;

export const CURATED_BLITZ_FALLBACK = [
  {
    category: "Science: Computers",
    difficulty: "medium",
    question: "What is the worst-case time complexity of binary search on a sorted array of N elements?",
    correct_answer: "O(log N)",
    incorrect_answers: ["O(N)", "O(1)", "O(N log N)"],
    solution: "Each comparison halves the remaining search interval, yielding logarithmic time complexity O(log N).",
  },
  {
    category: "Science: Physics",
    difficulty: "medium",
    question: "Which physical quantity has the same dimensional formula as Planck's constant (h)?",
    correct_answer: "Angular Momentum",
    incorrect_answers: ["Linear Momentum", "Torque", "Impulse"],
    solution: "Planck's constant has dimensions [ML^2T^-1], identical to Angular Momentum (mvr).",
  },
  {
    category: "Science: Mathematics",
    difficulty: "easy",
    question: "What is the derivative of ln(x) with respect to x for x > 0?",
    correct_answer: "1 / x",
    incorrect_answers: ["x", "e^x", "1 / x^2"],
    solution: "By standard logarithmic differentiation, d/dx [ln(x)] = 1/x for all x > 0.",
  },
  {
    category: "Science: Chemistry",
    difficulty: "medium",
    question: "What is the hybridization of the central carbon atom in methane (CH4)?",
    correct_answer: "sp3",
    incorrect_answers: ["sp2", "sp", "sp3d"],
    solution: "Carbon in CH4 forms 4 sigma bonds with zero lone pairs (steric number 4), giving tetrahedral sp3 hybridization.",
  },
  {
    category: "Science: Computers",
    difficulty: "medium",
    question: "Which data structure guarantees FIFO (First-In, First-Out) ordering?",
    correct_answer: "Queue",
    incorrect_answers: ["Stack", "Binary Heap", "Hash Table"],
    solution: "Elements added at the rear of a Queue are removed from the front in First-In, First-Out order.",
  },
  {
    category: "Science: Biology",
    difficulty: "easy",
    question: "Which organelle is primarily responsible for ATP synthesis through oxidative phosphorylation?",
    correct_answer: "Mitochondrion",
    incorrect_answers: ["Golgi Apparatus", "Ribosome", "Lysosome"],
    solution: "Mitochondria host the electron transport chain and ATP synthase along their inner cristae membrane.",
  },
];

/**
 * Unbiased O(N) non-mutating Fisher-Yates shuffle.
 */
export function fisherYatesShuffle(items, rng = Math.random) {
  if (!Array.isArray(items)) return [];
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Decodes common HTML entities cleanly on both server and client without DOM side effects.
 */
export function decodeHtmlEntitiesSafe(raw) {
  if (!raw) return "";
  return String(raw)
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&eacute;/g, "e")
    .replace(/&deg;/g, " deg")
    .replace(/&rsquo;/g, "'")
    .replace(/&lsquo;/g, "'")
    .replace(/&ldquo;/g, '"')
    .replace(/&rdquo;/g, '"')
    .replace(/&ndash;/g, "-")
    .replace(/&mdash;/g, "-")
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code >= 32 && code <= 126 ? String.fromCharCode(code) : "";
    });
}

/**
 * Strips control characters, code fences, brackets, and prompt-injection keywords from user topic input.
 */
export function sanitizeArenaPromptInput(raw, { maxLen = 100 } = {}) {
  return String(raw || "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/```+/g, " ")
    .replace(/[{}\[\]<>]/g, " ")
    .replace(/\b(ignore|system|assistant|developer|override|prompt|instruction|jailbreak)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

/**
 * Validates incoming AI problem generation request against strict allowlists.
 */
export function validateArenaGenerateRequest(body) {
  const examRaw = String(body?.examTarget || "").trim();
  const examTarget = ALLOWED_ARENA_EXAMS.includes(examRaw) ? examRaw : null;
  if (!examTarget) {
    return {
      ok: false,
      error: "Invalid target exam selected.",
    };
  }

  const allowedSubjects = EXAM_SUBJECT_MAP[examTarget] || [];
  const subjectRaw = String(body?.subject || "").trim();
  const subject = allowedSubjects.includes(subjectRaw) ? subjectRaw : null;
  if (!subject) {
    return {
      ok: false,
      error: `Subject "${subjectRaw || "unknown"}" is not valid for ${examTarget}.`,
    };
  }

  const diffRaw = String(body?.difficulty || "standard").trim().toLowerCase();
  const difficulty = ALLOWED_ARENA_DIFFICULTIES.includes(diffRaw)
    ? diffRaw
    : "standard";

  const chapter = sanitizeArenaPromptInput(body?.chapter, { maxLen: 100 });
  if (chapter.length < 2) {
    return {
      ok: false,
      error: "Please enter a valid chapter or topic (2-100 characters).",
    };
  }

  return {
    ok: true,
    examTarget,
    subject,
    difficulty,
    chapter,
  };
}

/**
 * Validates and normalizes LLM-generated JSON to guarantee 4 safe options and bounded solution index.
 */
export function validateAiQuestionPayload(rawQ) {
  if (!rawQ || typeof rawQ !== "object") {
    return { valid: false, error: "Empty AI payload." };
  }

  const question = String(rawQ.question || "").trim();
  if (!question || question.length > 3500) {
    return { valid: false, error: "Invalid question text." };
  }

  if (!Array.isArray(rawQ.options) || rawQ.options.length !== 4) {
    return { valid: false, error: "Question must have exactly 4 options." };
  }

  const options = rawQ.options.map((opt) => String(opt ?? "").trim());
  if (options.some((opt) => !opt || opt.length > 1000)) {
    return { valid: false, error: "Every option must be non-empty." };
  }

  const correctIndex = Number(rawQ.correct_index);
  if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) {
    return { valid: false, error: "Invalid correct option index." };
  }

  const solution =
    String(rawQ.solution || "").trim().slice(0, 5000) ||
    "Review the core formula and verify units carefully.";

  return {
    valid: true,
    normalized: {
      question,
      options,
      correct_index: correctIndex,
      solution,
    },
  };
}

/**
 * Computes combo XP multiplier from current consecutive correct streak.
 */
export function computeArenaComboMultiplier(streak) {
  const s = Math.max(0, Math.floor(Number(streak) || 0));
  if (s >= 10) return 3;
  if (s >= 6) return 2;
  if (s >= 3) return 1.5;
  return 1;
}

/**
 * Computes Rank Tier and progress bar percentage from total XP.
 */
export function computeArenaRank(xpVal) {
  const xp = Math.max(0, Math.floor(Number(xpVal) || 0));
  let rank = ARENA_RANKS[0];
  let nextRank = null;

  for (let i = 0; i < ARENA_RANKS.length; i += 1) {
    if (xp >= ARENA_RANKS[i].minXp) {
      rank = ARENA_RANKS[i];
      nextRank = ARENA_RANKS[i + 1] || null;
    } else {
      break;
    }
  }

  if (!nextRank) {
    return {
      rank,
      nextRank: null,
      progressPct: 100,
      xpIntoTier: xp - rank.minXp,
      xpToNext: 0,
    };
  }

  const span = Math.max(1, nextRank.minXp - rank.minXp);
  const into = Math.max(0, xp - rank.minXp);
  const progressPct = Math.min(100, Math.max(0, Math.round((into / span) * 100)));

  return {
    rank,
    nextRank,
    progressPct,
    xpIntoTier: into,
    xpToNext: Math.max(0, nextRank.minXp - xp),
  };
}

/**
 * Computes server-authoritative XP awarded for a single solved question.
 */
export function computeAwardedXp({ mode = "ai", difficulty = "standard", isCorrect = false, currentStreak = 0 }) {
  if (!isCorrect) return { xpAwarded: 0, multiplier: 1 };

  let base = ARENA_XP_REWARDS.blitz;
  if (mode === "sprint") {
    base = ARENA_XP_REWARDS.sprint;
  } else if (mode === "ai") {
    if (difficulty === "boss") base = ARENA_XP_REWARDS.ai_boss;
    else if (difficulty === "warmup") base = ARENA_XP_REWARDS.ai_warmup;
    else base = ARENA_XP_REWARDS.ai_standard;
  }

  const multiplier = computeArenaComboMultiplier(currentStreak);
  const xpAwarded = Math.min(120, Math.round(base * multiplier));
  return { xpAwarded, multiplier };
}

/**
 * Normalizes a persisted or default Arena profile snapshot safely.
 */
export function normalizeArenaProfile(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const xp = Math.max(0, Math.floor(Number(src.xp) || 0));
  const streak = Math.max(0, Math.floor(Number(src.streak) || 0));
  const bestStreak = Math.max(streak, Math.floor(Number(src.bestStreak) || 0));
  const totalSolved = Math.max(0, Math.floor(Number(src.totalSolved) || 0));
  const totalAttempted = Math.max(totalSolved, Math.floor(Number(src.totalAttempted) || 0));
  const aiSolved = Math.max(0, Math.floor(Number(src.aiSolved) || 0));
  const blitzSolved = Math.max(0, Math.floor(Number(src.blitzSolved) || 0));
  const sprintBestScore = Math.max(0, Math.floor(Number(src.sprintBestScore) || 0));
  const accuracyPct =
    totalAttempted > 0 ? Math.min(100, Math.round((totalSolved / totalAttempted) * 100)) : 0;

  return {
    xp,
    streak,
    bestStreak,
    totalSolved,
    totalAttempted,
    accuracyPct,
    aiSolved,
    blitzSolved,
    sprintBestScore,
    updatedAt: src.updatedAt || null,
  };
}

/**
 * Pure immutable reducer updating Arena stats on a verified answer submission.
 */
export function applyArenaAttemptToProfile(
  prevProfile,
  { mode = "ai", difficulty = "standard", isCorrect = false, nowIso = new Date().toISOString() } = {},
) {
  const base = normalizeArenaProfile(prevProfile);
  const { xpAwarded, multiplier } = computeAwardedXp({
    mode,
    difficulty,
    isCorrect,
    currentStreak: base.streak,
  });

  const nextStreak = isCorrect ? base.streak + 1 : 0;
  const nextBestStreak = Math.max(base.bestStreak, nextStreak);
  const nextTotalAttempted = base.totalAttempted + 1;
  const nextTotalSolved = isCorrect ? base.totalSolved + 1 : base.totalSolved;
  const nextXp = base.xp + xpAwarded;
  const nextAiSolved = isCorrect && mode === "ai" ? base.aiSolved + 1 : base.aiSolved;
  const nextBlitzSolved =
    isCorrect && (mode === "blitz" || mode === "sprint")
      ? base.blitzSolved + 1
      : base.blitzSolved;
  const nextAccuracyPct = Math.min(
    100,
    Math.round((nextTotalSolved / Math.max(1, nextTotalAttempted)) * 100),
  );

  return {
    xpAwarded,
    multiplier,
    profile: {
      xp: nextXp,
      streak: nextStreak,
      bestStreak: nextBestStreak,
      totalSolved: nextTotalSolved,
      totalAttempted: nextTotalAttempted,
      accuracyPct: nextAccuracyPct,
      aiSolved: nextAiSolved,
      blitzSolved: nextBlitzSolved,
      sprintBestScore: base.sprintBestScore,
      updatedAt: nowIso,
    },
  };
}

/**
 * Normalizes OpenTDB / fallback trivia items with unbiased Fisher-Yates shuffled options.
 */
export function normalizeTriviaBatch(rawResults, rng = Math.random) {
  if (!Array.isArray(rawResults)) return [];
  const normalized = [];

  for (let i = 0; i < rawResults.length; i += 1) {
    const q = rawResults[i];
    if (!q || typeof q !== "object") continue;

    const question = decodeHtmlEntitiesSafe(q.question).trim();
    const correctAnswer = decodeHtmlEntitiesSafe(q.correct_answer).trim();
    const incorrectList = Array.isArray(q.incorrect_answers)
      ? q.incorrect_answers.map((x) => decodeHtmlEntitiesSafe(x).trim()).filter(Boolean)
      : [];

    if (!question || !correctAnswer || incorrectList.length === 0) continue;

    const options = fisherYatesShuffle([...incorrectList.slice(0, 3), correctAnswer], rng);
    const correctIndex = options.indexOf(correctAnswer);
    if (correctIndex < 0) continue;

    normalized.push({
      category: decodeHtmlEntitiesSafe(q.category || "General").trim(),
      difficulty: String(q.difficulty || "medium").toLowerCase(),
      question,
      options,
      correctIndex,
      solution:
        String(q.solution || "").trim() ||
        `Correct answer: ${correctAnswer} (${decodeHtmlEntitiesSafe(q.category || "General")}).`,
    });
  }

  return normalized;
}

/**
 * Computes summary metrics after a 60-second Speed Sprint ends.
 */
export function computeSprintDebrief({ answered = 0, correct = 0, maxStreak = 0, xpEarned = 0, durationSec = 60 } = {}) {
  const safeAnswered = Math.max(0, Math.floor(Number(answered) || 0));
  const safeCorrect = Math.min(safeAnswered, Math.max(0, Math.floor(Number(correct) || 0)));
  const accuracyPct =
    safeAnswered > 0 ? Math.min(100, Math.round((safeCorrect / safeAnswered) * 100)) : 0;
  const avgSec =
    safeAnswered > 0 ? Number((Math.max(1, durationSec) / safeAnswered).toFixed(1)) : 0;

  let rating = "Warmup Run";
  if (safeCorrect >= 14 && accuracyPct >= 80) rating = "Apex Speedster";
  else if (safeCorrect >= 9 && accuracyPct >= 70) rating = "Combat Ace";
  else if (safeCorrect >= 5) rating = "Steady Striker";

  return {
    answered: safeAnswered,
    correct: safeCorrect,
    maxStreak: Math.max(0, Math.floor(Number(maxStreak) || 0)),
    xpEarned: Math.max(0, Math.floor(Number(xpEarned) || 0)),
    accuracyPct,
    avgSec,
    rating,
  };
}
