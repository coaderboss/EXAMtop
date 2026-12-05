// src/lib/examinerDashboard.js
// Pure DSA aggregation, calendar matrix generation, and safe browser helpers
// for the Examiner Command Dashboard.

/**
 * Safely write a key to sessionStorage without throwing in restricted storage environments.
 * @param {string} key
 * @param {string} value
 */
export function safeSessionSet(key, value) {
  if (typeof window === "undefined") return false;
  try {
    window.sessionStorage.setItem(key, String(value));
    return true;
  } catch {
    return false;
  }
}

/**
 * Copy text reliably across modern HTTPS Clipboard API and legacy/sandbox contexts.
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export async function copyTextSafe(text) {
  if (!text) return false;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fallback below */
  }
  if (typeof document !== "undefined") {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Normalize submission count cleanly across RTDB arrays, object maps, and summary counters.
 * @param {object} test
 * @returns {number}
 */
export function getTestSubmissionCount(test) {
  if (!test) return 0;
  if (
    test.submissionCount !== undefined &&
    test.submissionCount !== null &&
    Number.isFinite(Number(test.submissionCount))
  ) {
    return Math.max(0, Number(test.submissionCount));
  }
  if (!test.submissions) return 0;
  if (Array.isArray(test.submissions)) {
    let count = 0;
    for (let i = 0; i < test.submissions.length; i++) {
      if (test.submissions[i]) count += 1;
    }
    return count;
  }
  if (typeof test.submissions === "object") {
    return Object.keys(test.submissions).length;
  }
  return 0;
}

/**
 * Resolve canonical lifecycle status for a test at `nowMs`.
 * @param {object} test
 * @param {number} nowMs
 * @returns {"live" | "upcoming" | "closed"}
 */
export function getTestLifecycleStatus(test, nowMs = Date.now()) {
  if (!test) return "closed";
  const openTime = test.openDate ? new Date(test.openDate).getTime() : NaN;
  const closeRaw = test.closeDate || test.expiryDate;
  const closeTime = closeRaw ? new Date(closeRaw).getTime() : NaN;

  if (Number.isFinite(openTime) && nowMs < openTime) return "upcoming";
  if (
    test.isActive === false ||
    (Number.isFinite(closeTime) && nowMs > closeTime)
  ) {
    return "closed";
  }
  return "live";
}

/**
 * Extract a sortable chronological timestamp (handles numeric IDs, createdAt ISO, and push keys).
 * @param {object} test
 * @returns {number}
 */
export function resolveTestTimestampMs(test) {
  if (!test) return 0;
  const created = test.createdAt ? new Date(test.createdAt).getTime() : NaN;
  if (Number.isFinite(created) && created > 0) return created;

  const numId = Number(test.id);
  if (Number.isFinite(numId) && numId > 1e11) return numId;

  const open = test.openDate ? new Date(test.openDate).getTime() : NaN;
  if (Number.isFinite(open) && open > 0) return open;

  return Number.isFinite(numId) ? numId : 0;
}

/**
 * Dark-mode-compatible subject badge styles mapped strictly to globals.css palette classes.
 * @param {string} subject
 */
export function getDashboardSubjectStyle(subject) {
  const s = (subject || "").toLowerCase();
  if (s.includes("phys")) {
    return {
      chip: "bg-blue-50 text-blue-700 border-blue-200",
      bar: "bg-blue-600",
      icon: "ti ti-atom-2",
    };
  }
  if (s.includes("chem")) {
    return {
      chip: "bg-emerald-50 text-emerald-700 border-emerald-200",
      bar: "bg-emerald-600",
      icon: "ti ti-flask",
    };
  }
  if (s.includes("math")) {
    return {
      chip: "bg-purple-50 text-purple-700 border-purple-200",
      bar: "bg-purple-600",
      icon: "ti ti-math-symbols",
    };
  }
  if (s.includes("bio")) {
    return {
      chip: "bg-teal-50 text-teal-700 border-teal-200",
      bar: "bg-teal-600",
      icon: "ti ti-dna",
    };
  }
  if (
    s.includes("java") ||
    s.includes("network") ||
    s.includes("code") ||
    s.includes("comp") ||
    s.includes("tech")
  ) {
    return {
      chip: "bg-sky-50 text-sky-700 border-sky-200",
      bar: "bg-sky-600",
      icon: "ti ti-terminal-2",
    };
  }
  return {
    chip: "bg-slate-100 text-slate-700 border-slate-200",
    bar: "bg-slate-500",
    icon: "ti ti-book",
  };
}

/**
 * Compute all dashboard metrics, radar items, scheduled dates map, and subject distribution
 * in a single O(T) pass over examiner tests.
 * @param {Array} tests
 * @param {number} nowMs
 */
export function computeDashboardMetrics(tests = [], nowMs = Date.now()) {
  const validTests = [];
  const radarExams = [];
  const scheduledExams = [];
  const pendingEvaluations = [];
  const scheduledByDayKey = new Map();
  const subjectCounts = new Map();

  let liveCount = 0;
  let upcomingCount = 0;
  let closedCount = 0;
  let totalSubmissions = 0;
  let releasedSubmissions = 0;
  let totalQuestions = 0;

  for (let i = 0; i < tests.length; i++) {
    const t = tests[i];
    if (!t || t.isDeletedByExaminer) continue;

    const status = getTestLifecycleStatus(t, nowMs);
    const subCnt = getTestSubmissionCount(t);
    const qCnt = Number(t.questionCount || t.questions?.length || 0) || 0;
    const timestamp = resolveTestTimestampMs(t);
    const enriched = {
      ...t,
      _status: status,
      _subCount: subCnt,
      _qCount: qCnt,
      _sortTs: timestamp,
    };

    validTests.push(enriched);

    if (status === "live") liveCount += 1;
    else if (status === "upcoming") upcomingCount += 1;
    else closedCount += 1;

    totalSubmissions += subCnt;
    totalQuestions += qCnt;

    // Count submissions already released vs awaiting manual publish
    const isPendingManual =
      t.resultVis === "manual" && !t.released && subCnt > 0;
    if (isPendingManual) {
      pendingEvaluations.push(enriched);
    } else {
      releasedSubmissions += subCnt;
    }

    // Active Classroom Radar broadcast filter (mirrors student radar 18h post-expiry rule)
    if (t.radarVisible === true || t.radarVisible === "true") {
      const expiryRaw = t.closeDate || t.expiryDate;
      const expiryMs = expiryRaw ? new Date(expiryRaw).getTime() : NaN;
      const stale =
        Number.isFinite(expiryMs) && nowMs - expiryMs > 18 * 60 * 60 * 1000;
      if (!stale && t.isActive !== false) {
        radarExams.push(enriched);
      }
    }

    // Upcoming schedule grouping by YYYY-M-D calendar key
    if (t.openDate) {
      const openDateObj = new Date(t.openDate);
      const openMs = openDateObj.getTime();
      if (Number.isFinite(openMs)) {
        const dayKey = toCalendarDayKey(openDateObj);
        const list = scheduledByDayKey.get(dayKey);
        if (list) list.push(enriched);
        else scheduledByDayKey.set(dayKey, [enriched]);

        if (openMs > nowMs) {
          scheduledExams.push(enriched);
        }
      }
    }

    const subj = (t.subject || "General").trim() || "General";
    subjectCounts.set(subj, (subjectCounts.get(subj) || 0) + 1);
  }

  validTests.sort((a, b) => b._sortTs - a._sortTs);
  scheduledExams.sort(
    (a, b) => new Date(a.openDate).getTime() - new Date(b.openDate).getTime(),
  );

  for (const [, list] of scheduledByDayKey) {
    list.sort(
      (a, b) => new Date(a.openDate).getTime() - new Date(b.openDate).getTime(),
    );
  }

  const topSubjects = Array.from(subjectCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const releasedPct =
    totalSubmissions > 0
      ? Math.round((releasedSubmissions / totalSubmissions) * 100)
      : 100;

  return {
    validTests,
    radarExams,
    scheduledExams,
    pendingEvaluations,
    scheduledByDayKey,
    topSubjects,
    counts: {
      total: validTests.length,
      live: liveCount,
      upcoming: upcomingCount,
      closed: closedCount,
      totalSubmissions,
      releasedSubmissions,
      releasedPct,
      pendingSubmissions: Math.max(0, totalSubmissions - releasedSubmissions),
      totalQuestions,
    },
  };
}

/**
 * Select a sleek dashboard snapshot: strictly 2 most recent assessments, plus
 * 1 distinct active Radar assessment in the 3rd slot when broadcasting.
 * Avoids duplicating a test if it appears in both lists.
 * @param {Array} validTests Sorted newest-first enriched tests
 * @param {Array} radarExams Active radar-broadcasting tests
 * @returns {Array}
 */
export function selectDashboardPulse(validTests = [], radarExams = []) {
  const primaryRadar = radarExams.length > 0 ? radarExams[0] : null;
  const recentCandidates = [];

  for (let i = 0; i < validTests.length; i++) {
    const t = validTests[i];
    if (!t) continue;
    if (primaryRadar && t.id === primaryRadar.id) continue;
    recentCandidates.push({ ...t, _pulseKind: "recent" });
    if (recentCandidates.length === 2) break;
  }

  // If fewer than 2 non-radar tests exist, fill from radar so total recent reflects actual tests without duplication
  if (recentCandidates.length < 2 && primaryRadar) {
    return [{ ...primaryRadar, _pulseKind: "radar" }, ...recentCandidates];
  }

  if (primaryRadar) {
    return [...recentCandidates, { ...primaryRadar, _pulseKind: "radar" }];
  }

  return recentCandidates;
}

/**
 * Return local YYYY-M-D lookup key for calendar cells.
 * @param {Date} date
 */
export function toCalendarDayKey(date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/**
 * Build a full 7-column Mon..Sun monthly grid (leading blank slots + all days 1..N).
 * Fixes the slice bug where prev/next months truncated days 12..31.
 * @param {Date} monthDate
 */
export function buildMonthCalendarMatrix(monthDate) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6 offset
  const leadingEmpty = (firstOfMonth.getDay() + 6) % 7;
  const cells = [];

  for (let i = 0; i < leadingEmpty; i++) {
    cells.push({ type: "empty", key: `empty-${year}-${month}-${i}` });
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month, day);
    cells.push({
      type: "day",
      day,
      date,
      dayKey: toCalendarDayKey(date),
      key: `day-${year}-${month}-${day}`,
    });
  }
  return cells;
}
