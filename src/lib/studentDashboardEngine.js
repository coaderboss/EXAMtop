// src/lib/studentDashboardEngine.js
/**
 * Pure DSA Telemetry, Privacy Masking, Subject Mastery & Calendar Indexing Engine
 * for the ExamiTop Student Dashboard. Zero DOM/browser globals; O(N) single-pass.
 */

import { isExamResultVisible } from "./examEngine.js";
import {
  toCalendarDayKey,
  buildMonthCalendarMatrix,
  getDashboardSubjectStyle,
} from "./examinerDashboard.js";

export {
  isExamResultVisible,
  toCalendarDayKey,
  buildMonthCalendarMatrix,
  getDashboardSubjectStyle,
};

export const DAY_MS = 86_400_000;

/**
 * Static Tailwind class registry so production CSS purging never strips dynamic insight styles.
 */
export const INSIGHT_STYLE_MAP = Object.freeze({
  emerald: {
    card: "bg-emerald-50/70 border-emerald-200",
    iconWrap: "bg-emerald-100 text-emerald-700",
    title: "text-emerald-900",
  },
  rose: {
    card: "bg-rose-50/70 border-rose-200",
    iconWrap: "bg-rose-100 text-rose-700",
    title: "text-rose-900",
  },
  amber: {
    card: "bg-amber-50/70 border-amber-200",
    iconWrap: "bg-amber-100 text-amber-700",
    title: "text-amber-900",
  },
  indigo: {
    card: "bg-indigo-50/70 border-indigo-200",
    iconWrap: "bg-indigo-100 text-indigo-700",
    title: "text-indigo-900",
  },
  slate: {
    card: "bg-slate-50 border-slate-200",
    iconWrap: "bg-slate-200/70 text-slate-700",
    title: "text-slate-900",
  },
});

export function resolveSubmissionTimestampMs(sub) {
  if (!sub || typeof sub !== "object") return 0;
  const numericTs = Number(sub.timestamp);
  if (Number.isFinite(numericTs) && numericTs > 0) {
    return numericTs < 1e12 ? numericTs * 1000 : numericTs;
  }
  const isoCandidate = sub.submittedAt || sub.createdAt;
  if (isoCandidate) {
    const parsed = new Date(isoCandidate).getTime();
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (typeof sub.time === "string" && sub.time.trim()) {
    const dmy = sub.time.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (dmy) {
      const ms = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])).getTime();
      if (Number.isFinite(ms) && ms > 0) return ms;
    }
    const parsedTime = new Date(sub.time).getTime();
    if (Number.isFinite(parsedTime) && parsedTime > 0) return parsedTime;
  }
  return 0;
}

/**
 * Normalizes and strictly privacy-masks a student submission record BEFORE SWR storage.
 * Strips score/correct/wrong/skipped when result is unreleased OR `scoreVis === "hide"`.
 */
export function buildStudentHistoryRecord({
  testId,
  sub,
  meta = null,
  nowMs = Date.now(),
}) {
  if (!testId || !sub || typeof sub !== "object") return null;
  if (meta && meta.isDeletedByExaminer === true) return null;

  const title = String(meta?.title || sub.testTitle || "").trim();
  if (!title || title.toLowerCase().includes("unnamed")) return null;

  const code = String(meta?.code || sub.testCode || "N/A").trim();
  const totalMarks = Math.max(
    0,
    Number(meta?.totalMarks ?? sub.totalMarks ?? 100) || 100,
  );
  const subject = String(meta?.subject || sub.subject || "General").trim() || "General";

  const tVis = meta?.resultVis || sub.resultVis || "manual";
  const tReleased = meta?.released === true;
  const tPubTime = meta?.resultPublishTime || sub.resultPublishTime || null;
  const tScoreVis = meta?.scoreVis || sub.scoreVis || "show";

  const isVisible = isExamResultVisible(
    {
      resultVis: tVis,
      released: tReleased,
      resultPublishTime: tPubTime,
    },
    { isPublished: sub.isPublished === true },
    nowMs,
  );

  const scoreHidden = tScoreVis === "hide";
  const canShowScore = Boolean(isVisible && !scoreHidden);
  const timestamp = resolveSubmissionTimestampMs(sub);

  const rawScore = Number(sub.score || 0);
  const rawCorrect = Number(sub.correct || 0);
  const rawWrong = Number(sub.wrong || 0);
  const rawSkipped = Number(sub.skipped || 0);

  return {
    testId: String(testId),
    testTitle: title,
    testCode: code,
    subject,
    score: canShowScore ? rawScore : null,
    totalMarks,
    correct: canShowScore ? rawCorrect : 0,
    wrong: canShowScore ? rawWrong : 0,
    skipped: canShowScore ? rawSkipped : 0,
    pct:
      canShowScore && totalMarks > 0
        ? Math.round((rawScore / totalMarks) * 100)
        : null,
    time:
      sub.time ||
      (timestamp > 0 ? new Date(timestamp).toLocaleString("en-IN") : "Recent"),
    timestamp,
    timeTaken: sub.timeTaken || null,
    serverElapsedSeconds: Number(sub.serverElapsedSeconds) || 0,
    isVisible,
    scoreHidden,
    canShowScore,
    resultVis: tVis,
    resultPublishTime: tPubTime,
    isPublished: sub.isPublished === true,
  };
}

/**
 * Server-safe Results Vault record serializer.
 * Strips unreleased or hidden scores, counts, and per-question details before data leaves the server.
 */
export function buildVaultResultEntry({
  testId,
  dbKey = null,
  sub,
  meta = null,
  includeDetails = false,
  nowMs = Date.now(),
}) {
  if (!testId || !sub || typeof sub !== "object") return null;
  if (meta && meta.isDeletedByExaminer === true) return null;

  const title = String(meta?.title || sub.testTitle || "").trim();
  if (!title || title.toLowerCase().includes("unnamed")) return null;

  const code = String(meta?.code || sub.testCode || "N/A").trim();
  const totalMarks = Math.max(
    0,
    Number(meta?.totalMarks ?? sub.totalMarks ?? 100) || 100,
  );
  const subject =
    String(meta?.subject || sub.subject || "General").trim() || "General";

  const tVis = meta?.resultVis || sub.resultVis || "manual";
  const tScoreVis = meta?.scoreVis || sub.scoreVis || "show";
  const tReleased = meta?.released === true;
  const tPubTime = meta?.resultPublishTime || sub.resultPublishTime || null;
  const tPassingMode = meta?.passingMode || sub.passingMode || "none";
  const tPassingValue =
    meta?.passingValue !== undefined
      ? meta.passingValue
      : (sub.passingValue ?? null);
  const ranksPublished = meta?.ranksPublished === true;

  const isVisible = isExamResultVisible(
    {
      resultVis: tVis,
      released: tReleased,
      resultPublishTime: tPubTime,
    },
    { isPublished: sub.isPublished === true },
    nowMs,
  );
  const canShowScore = Boolean(isVisible && tScoreVis !== "hide");
  const timestamp = resolveSubmissionTimestampMs(sub);

  return {
    test: {
      id: String(testId),
      dbKey: dbKey ? String(dbKey) : String(testId),
      title,
      code,
      subject,
      totalMarks,
      resultVis: tVis,
      scoreVis: tScoreVis,
      released: tReleased,
      ranksPublished,
      resultPublishTime: tPubTime,
      passingMode: tPassingMode,
      passingValue: tPassingValue,
    },
    sub: {
      score: canShowScore ? Number(sub.score || 0) : null,
      time:
        sub.time ||
        (timestamp > 0 ? new Date(timestamp).toLocaleString("en-IN") : "Recent"),
      timestamp,
      timeTaken: canShowScore ? sub.timeTaken || null : null,
      serverElapsedSeconds: canShowScore
        ? Number(sub.serverElapsedSeconds) || 0
        : 0,
      correct: canShowScore ? Number(sub.correct || 0) : 0,
      wrong: canShowScore ? Number(sub.wrong || 0) : 0,
      skipped: canShowScore ? Number(sub.skipped || 0) : 0,
      isPublished: sub.isPublished === true,
      roll: sub.studentRoll || sub.roll || null,
      studentKey: sub.studentKey || (dbKey ? String(dbKey) : String(testId)),
      ...(includeDetails && canShowScore
        ? {
            details: Array.isArray(sub.details) ? sub.details : [],
            ...(sub.timeSpentPerQuestion &&
            typeof sub.timeSpentPerQuestion === "object"
              ? { timeSpentPerQuestion: sub.timeSpentPerQuestion }
              : {}),
          }
        : {}),
    },
    canView: isVisible,
  };
}

/**
 * Computes consecutive active exam days ending today or yesterday, longest streak,
 * and active days in the trailing 7-day window in O(N) time.
 */
export function computeStudyStreak(historyItems = [], nowMs = Date.now()) {
  const dayKeys = new Set();
  const activeDates = [];

  for (let i = 0; i < historyItems.length; i++) {
    const ts = Number(historyItems[i]?.timestamp || 0);
    if (!Number.isFinite(ts) || ts <= 0) continue;
    const d = new Date(ts);
    const localMid = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const key = toCalendarDayKey(localMid);
    if (!dayKeys.has(key)) {
      dayKeys.add(key);
      activeDates.push(localMid.getTime());
    }
  }

  if (dayKeys.size === 0) {
    return { currentStreakDays: 0, longestStreakDays: 0, activeDaysLast7: 0 };
  }

  const nowDate = new Date(nowMs);
  const todayMid = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate(),
  );
  const yesterdayMid = new Date(todayMid.getTime() - DAY_MS);

  let currentStreakDays = 0;
  let cursorDate = dayKeys.has(toCalendarDayKey(todayMid))
    ? todayMid
    : dayKeys.has(toCalendarDayKey(yesterdayMid))
      ? yesterdayMid
      : null;

  while (cursorDate && dayKeys.has(toCalendarDayKey(cursorDate))) {
    currentStreakDays += 1;
    cursorDate = new Date(cursorDate.getTime() - DAY_MS);
  }

  // Distinct active days in trailing 7-day window (including today)
  let activeDaysLast7 = 0;
  for (let offset = 0; offset < 7; offset++) {
    const d = new Date(todayMid.getTime() - offset * DAY_MS);
    if (dayKeys.has(toCalendarDayKey(d))) activeDaysLast7 += 1;
  }

  // Longest run in O(D log D) over unique active dates
  activeDates.sort((a, b) => a - b);
  let longestStreakDays = 1;
  let run = 1;
  for (let i = 1; i < activeDates.length; i++) {
    const diffDays = Math.round((activeDates[i] - activeDates[i - 1]) / DAY_MS);
    if (diffDays === 1) {
      run += 1;
      if (run > longestStreakDays) longestStreakDays = run;
    } else if (diffDays > 1) {
      run = 1;
    }
  }

  return {
    currentStreakDays,
    longestStreakDays: Math.max(longestStreakDays, currentStreakDays),
    activeDaysLast7,
  };
}

/**
 * Indexes all student submissions into a `Map<dayKey, CalendarDaySummary>` in O(N).
 */
export function groupExamsByCalendarDay(sortedHistory = []) {
  const byDayKey = new Map();
  const monthlyCounts = new Map();
  let latestActiveDate = null;

  for (let i = 0; i < sortedHistory.length; i++) {
    const item = sortedHistory[i];
    const ts = Number(item?.timestamp || 0);
    if (!Number.isFinite(ts) || ts <= 0) continue;

    const dt = new Date(ts);
    const localMid = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
    if (!latestActiveDate || localMid.getTime() > latestActiveDate.getTime()) {
      latestActiveDate = localMid;
    }

    const dayKey = toCalendarDayKey(localMid);
    const monthKey = `${localMid.getFullYear()}-${localMid.getMonth()}`;
    monthlyCounts.set(monthKey, (monthlyCounts.get(monthKey) || 0) + 1);

    let bucket = byDayKey.get(dayKey);
    if (!bucket) {
      bucket = {
        dayKey,
        date: localMid,
        items: [],
        evaluatedCount: 0,
        pendingCount: 0,
        bestPct: null,
        avgPct: null,
        _pctSum: 0,
      };
      byDayKey.set(dayKey, bucket);
    }

    bucket.items.push(item);
    if (item.canShowScore && typeof item.pct === "number") {
      bucket.evaluatedCount += 1;
      bucket._pctSum += item.pct;
      if (bucket.bestPct === null || item.pct > bucket.bestPct) {
        bucket.bestPct = item.pct;
      }
      bucket.avgPct = Math.round(bucket._pctSum / bucket.evaluatedCount);
    } else {
      bucket.pendingCount += 1;
    }
  }

  return { byDayKey, monthlyCounts, latestActiveDate };
}

/**
 * Computes complete student dashboard telemetry, pagination, subject mastery,
 * insights, and scheduled auto-unlock deadline in a single O(N) pass.
 */
export function computeStudentTelemetry(
  historyItems = [],
  { trendPage = 0, trendPageSize = 8, nowMs = Date.now() } = {},
) {
  const sortedHistory = [...(Array.isArray(historyItems) ? historyItems : [])]
    .filter(Boolean)
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  const submittedCount = sortedHistory.length;
  let evaluatedCount = 0;
  let pendingCount = 0;
  let totalCorrect = 0;
  let totalWrong = 0;
  let totalSkipped = 0;
  let totalEarned = 0;
  let totalMax = 0;
  let highestScorePct = 0;
  let bestTest = null;
  let nextScheduledPublishMs = null;

  const subjectMap = new Map();

  for (let i = 0; i < sortedHistory.length; i++) {
    const h = sortedHistory[i];

    // Check if an unreleased scheduled test has a future publish time
    if (!h.isVisible && h.resultVis === "scheduled" && h.resultPublishTime) {
      const pubMs = new Date(h.resultPublishTime).getTime();
      if (
        Number.isFinite(pubMs) &&
        pubMs > nowMs &&
        (nextScheduledPublishMs === null || pubMs < nextScheduledPublishMs)
      ) {
        nextScheduledPublishMs = pubMs;
      }
    }

    if (!h.canShowScore) {
      pendingCount += 1;
      continue;
    }

    evaluatedCount += 1;
    const scoreVal = Number(h.score || 0);
    const maxVal = Number(h.totalMarks || 0);
    const corrVal = Number(h.correct || 0);
    const wrongVal = Number(h.wrong || 0);
    const skipVal = Number(h.skipped || 0);
    const pctVal =
      typeof h.pct === "number"
        ? h.pct
        : maxVal > 0
          ? Math.round((scoreVal / maxVal) * 100)
          : 0;

    totalCorrect += corrVal;
    totalWrong += wrongVal;
    totalSkipped += skipVal;
    totalEarned += scoreVal;
    totalMax += maxVal;

    if (!bestTest || pctVal > highestScorePct) {
      highestScorePct = pctVal;
      bestTest = { ...h, pct: pctVal };
    }

    const subName = h.subject || "General";
    let sb = subjectMap.get(subName);
    if (!sb) {
      sb = {
        subject: subName,
        examsCount: 0,
        correct: 0,
        wrong: 0,
        skipped: 0,
        earned: 0,
        maxMarks: 0,
      };
      subjectMap.set(subName, sb);
    }
    sb.examsCount += 1;
    sb.correct += corrVal;
    sb.wrong += wrongVal;
    sb.skipped += skipVal;
    sb.earned += scoreVal;
    sb.maxMarks += maxVal;
  }

  const totalAttemptedQs = totalCorrect + totalWrong;
  const overallAccuracy =
    totalAttemptedQs > 0
      ? Math.round((totalCorrect / totalAttemptedQs) * 100)
      : 0;
  const overallPercentage =
    totalMax > 0 ? Math.round((totalEarned / totalMax) * 100) : 0;

  // Rank derived strictly from evaluated scores (neutral badge if all tests are pending)
  let rankInfo = {
    title: pendingCount > 0 && evaluatedCount === 0 ? "Awaiting Review" : "Starter",
    colorClass: "text-slate-700",
    bgClass: "bg-slate-100",
    borderClass: "border-slate-200",
    icon: pendingCount > 0 && evaluatedCount === 0 ? "ti-clock" : "ti-star",
  };
  if (evaluatedCount > 0) {
    if (overallPercentage >= 85) {
      rankInfo = {
        title: "Elite Scholar",
        colorClass: "text-amber-800",
        bgClass: "bg-amber-50",
        borderClass: "border-amber-200",
        icon: "ti-crown",
      };
    } else if (overallPercentage >= 70) {
      rankInfo = {
        title: "Consistent Pro",
        colorClass: "text-indigo-800",
        bgClass: "bg-indigo-50",
        borderClass: "border-indigo-200",
        icon: "ti-trending-up",
      };
    } else if (overallPercentage >= 50) {
      rankInfo = {
        title: "Developing Learner",
        colorClass: "text-emerald-800",
        bgClass: "bg-emerald-50",
        borderClass: "border-emerald-200",
        icon: "ti-barbell",
      };
    } else {
      rankInfo = {
        title: "Needs Focus",
        colorClass: "text-rose-800",
        bgClass: "bg-rose-50",
        borderClass: "border-rose-200",
        icon: "ti-alert-circle",
      };
    }
  }

  // Leveling based on submitted exams
  const testsPerLevel = 5;
  const currentLevel = Math.floor(submittedCount / testsPerLevel) + 1;
  const testsInCurrentLevel = submittedCount % testsPerLevel;
  const levelProgressPct = (testsInCurrentLevel / testsPerLevel) * 100;
  const testsToNextLevel = testsPerLevel - testsInCurrentLevel;

  // Correct newest-first window pagination: page 0 shows newest `trendPageSize` exams left-to-right
  const safeSize = Math.max(1, Number(trendPageSize) || 8);
  const totalTrendPages = Math.max(1, Math.ceil(submittedCount / safeSize));
  const safePage = Math.min(Math.max(0, Number(trendPage) || 0), totalTrendPages - 1);
  const startIdx = safePage * safeSize;
  const trendSlice = sortedHistory
    .slice(startIdx, startIdx + safeSize)
    .reverse();

  // True Subject Mastery (correct / (correct + wrong), skipped tracked separately)
  const subjectMastery = Array.from(subjectMap.values())
    .map((sb) => {
      const answered = sb.correct + sb.wrong;
      const accuracyPct = answered > 0 ? Math.round((sb.correct / answered) * 100) : 0;
      const scorePct = sb.maxMarks > 0 ? Math.round((sb.earned / sb.maxMarks) * 100) : 0;
      return {
        ...sb,
        answeredCount: answered,
        totalQuestions: answered + sb.skipped,
        accuracyPct,
        scorePct,
      };
    })
    .sort((a, b) => b.examsCount - a.examsCount || b.answeredCount - a.answeredCount);

  // Static-class-safe Smart Insights
  const smartInsights = [];
  if (evaluatedCount > 0) {
    if (overallAccuracy >= 80) {
      smartInsights.push({
        icon: "ti-target",
        title: "High Hit Accuracy",
        desc: `Maintaining ${overallAccuracy}% accuracy across ${totalAttemptedQs} answered questions. Selection discipline is strong.`,
        tone: "emerald",
      });
    } else if (overallAccuracy < 50 && totalAttemptedQs >= 5) {
      smartInsights.push({
        icon: "ti-alert-triangle",
        title: "Watch Negative Marks",
        desc: "Over half of attempted answers were incorrect. Skip uncertain questions to protect aggregate score.",
        tone: "rose",
      });
    }

    if (evaluatedCount >= 3 && overallPercentage >= 75) {
      smartInsights.push({
        icon: "ti-flame",
        title: "Benchmark Consistency",
        desc: `Averaging ${overallPercentage}% across ${evaluatedCount} evaluated papers. Keep regular cadence.`,
        tone: "amber",
      });
    } else if (evaluatedCount >= 2) {
      smartInsights.push({
        icon: "ti-book-2",
        title: "Targeted Error Review",
        desc: "Inspect missed concepts in the Solutions Hub to turn near-misses into full marks.",
        tone: "indigo",
      });
    }
  } else if (pendingCount > 0) {
    smartInsights.push({
      icon: "ti-clock",
      title: "Results Pending Release",
      desc: `${pendingCount} submitted test${pendingCount > 1 ? "s are" : " is"} currently under examiner review or score-hidden.`,
      tone: "amber",
    });
  }

  return {
    sortedHistory,
    recentExams: sortedHistory.slice(0, 3),
    submittedCount,
    evaluatedCount,
    pendingCount,
    totalCorrect,
    totalWrong,
    totalSkipped,
    totalEarned,
    totalMax,
    highestScorePct,
    overallAccuracy,
    overallPercentage,
    bestTest,
    rankInfo,
    levelInfo: {
      currentLevel,
      testsInCurrentLevel,
      levelProgressPct,
      testsToNextLevel,
    },
    trendPagination: {
      trendSlice,
      safePage,
      totalTrendPages,
      hasOlder: startIdx + safeSize < submittedCount,
      hasNewer: safePage > 0,
    },
    subjectMastery,
    smartInsights,
    streak: computeStudyStreak(sortedHistory, nowMs),
    calendar: groupExamsByCalendarDay(sortedHistory),
    nextScheduledPublishMs,
  };
}
