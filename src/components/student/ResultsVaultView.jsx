// src/components/student/ResultsVaultView.jsx
"use client";
import { memo, useMemo } from "react";
import { motion } from "framer-motion";
import {
  isExamResultVisible,
  evaluateCutoffStatus,
} from "../../lib/examEngine";

function getSubjectBadge(subject) {
  const s = (subject || "").toLowerCase();
  if (s.includes("phys")) {
    return {
      bg: "bg-sky-50 text-sky-800 border-sky-200",
      icon: "ti ti-atom-2",
      label: subject || "Physics",
    };
  }
  if (s.includes("chem")) {
    return {
      bg: "bg-emerald-50 text-emerald-800 border-emerald-200",
      icon: "ti ti-flask",
      label: subject || "Chemistry",
    };
  }
  if (s.includes("math")) {
    return {
      bg: "bg-[#E8F1FA] text-[#0F4378] border-[#B6D2EE]",
      icon: "ti ti-math-symbols",
      label: subject || "Mathematics",
    };
  }
  if (s.includes("bio")) {
    return {
      bg: "bg-teal-50 text-teal-800 border-teal-200",
      icon: "ti ti-dna",
      label: subject || "Biology",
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
      bg: "bg-cyan-50 text-cyan-800 border-cyan-200",
      icon: "ti ti-terminal-2",
      label: subject,
    };
  }
  return {
    bg: "bg-[#EFF3F8] text-slate-700 border-[#CBD5E1]",
    icon: "ti ti-book",
    label: subject || "General",
  };
}

function getItemKey(h) {
  return `${h?.test?.id ?? "t"}_${h?.sub?.timestamp || 0}_${h?.sub?.score ?? 0}`;
}

const ResultsVaultView = memo(function ResultsVaultView({
  myHistory,
  vaultSummary,
  nowTick,
  uiBanner,
  searchQuery,
  statusFilter,
  selectedSubject,
  sortBy,
  openCardKey,
  openingResultKey,
  onDismissBanner,
  onSearchChange,
  onStatusFilterChange,
  onSubjectChange,
  onSortChange,
  onToggleCard,
  onOpenReport,
  onResetFilters,
  onGoDashboard,
  onGoExamArena,
}) {
  const { totalExams, evaluatedCount, pendingCount, avgScorePct } = vaultSummary;

  const { uniqueSubjects, sortedHistory } = useMemo(() => {
    const subjSet = new Set();
    const filtered = [];
    const q = searchQuery.trim().toLowerCase();

    for (let i = 0; i < myHistory.length; i++) {
      const h = myHistory[i];
      if (!h) continue;
      const subj = h.test?.subject || "General";
      subjSet.add(subj);

      const isEval = isExamResultVisible(h.test, h.sub, nowTick);
      if (statusFilter === "evaluated" && !isEval) continue;
      if (statusFilter === "pending" && isEval) continue;
      if (selectedSubject !== "all" && subj !== selectedSubject) continue;

      if (q) {
        const titleMatch = (h.test?.title || "").toLowerCase().includes(q);
        const codeMatch = (h.test?.code || "").toLowerCase().includes(q);
        const subMatch = subj.toLowerCase().includes(q);
        if (!titleMatch && !codeMatch && !subMatch) continue;
      }

      filtered.push(h);
    }

    filtered.sort((a, b) => {
      if (sortBy === "score" || sortBy === "pct") {
        const aVisible =
          isExamResultVisible(a.test, a.sub, nowTick) &&
          a.test?.scoreVis !== "hide";
        const bVisible =
          isExamResultVisible(b.test, b.sub, nowTick) &&
          b.test?.scoreVis !== "hide";
        if (aVisible !== bVisible) return bVisible ? 1 : -1;
        if (aVisible && bVisible) {
          if (sortBy === "pct") {
            const pctA =
              Number(a.test?.totalMarks || 100) > 0
                ? Number(a.sub?.score || 0) / Number(a.test?.totalMarks || 100)
                : 0;
            const pctB =
              Number(b.test?.totalMarks || 100) > 0
                ? Number(b.sub?.score || 0) / Number(b.test?.totalMarks || 100)
                : 0;
            if (pctB !== pctA) return pctB - pctA;
          } else {
            const diff = Number(b.sub?.score || 0) - Number(a.sub?.score || 0);
            if (diff !== 0) return diff;
          }
        }
      }
      const timeA = a.sub?.timestamp || Date.parse(a.sub?.time) || 0;
      const timeB = b.sub?.timestamp || Date.parse(b.sub?.time) || 0;
      return timeB - timeA;
    });

    return {
      uniqueSubjects: Array.from(subjSet),
      sortedHistory: filtered,
    };
  }, [myHistory, nowTick, searchQuery, statusFilter, selectedSubject, sortBy]);

  const ringRadius = 26;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCirc * (1 - Math.max(0, Math.min(100, avgScorePct)) / 100);

  return (
    <div className="min-h-screen w-full bg-[#EAEFF5] text-[#0F172A]">
      <div className="w-full max-w-[1440px] mx-auto px-3.5 sm:px-6 lg:px-8 py-5 sm:py-7 animate-[fadeIn_0.25s_ease]">
        {/* Dismissible Notice Banner */}
        {uiBanner && (
          <div
            className={`mb-4 px-4 py-3 rounded-2xl border text-xs sm:text-sm font-bold flex items-center justify-between gap-3 shadow-2xs ${
              uiBanner.type === "error"
                ? "bg-rose-50 text-rose-800 border-rose-200"
                : "bg-amber-50 text-amber-900 border-amber-200"
            }`}
          >
            <div className="flex items-center gap-2">
              <i
                className={`ti ${uiBanner.type === "error" ? "ti-alert-circle" : "ti-lock"} text-base shrink-0`}
              ></i>
              <span>{uiBanner.msg}</span>
            </div>
            <button
              type="button"
              onClick={onDismissBanner}
              className="text-current opacity-70 hover:opacity-100 cursor-pointer p-1"
            >
              <i className="ti ti-x text-sm"></i>
            </button>
          </div>
        )}

        {/* TOP BAR */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 sm:mb-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#185FA5] text-white flex items-center justify-center font-black shadow-sm shrink-0">
              <i className="ti ti-file-analytics text-xl"></i>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-xl font-black text-slate-900 tracking-tight leading-none">
                  Results &amp; Solutions Vault
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-[#E8F1FA] text-[#0F4378] border border-[#B6D2EE]">
                  Performance Ledger
                </span>
              </div>
              <p className="text-xs text-slate-600 font-medium mt-1 truncate">
                Official answer keys, derivations, section breakdowns &amp; rank analytics
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onGoDashboard}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-slate-700 bg-[#FCFDFE] hover:bg-[#EFF3F8] border border-[#CBD5E1] transition-all active:scale-95 cursor-pointer shadow-2xs touch-manipulation"
            >
              <i className="ti ti-layout-dashboard text-sm text-[#185FA5]"></i>
              <span>Dashboard</span>
            </button>
            <button
              type="button"
              onClick={onGoExamArena}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-black text-white bg-[#185FA5] hover:bg-[#144E8A] transition-all active:scale-95 cursor-pointer shadow-xs touch-manipulation"
            >
              <i className="ti ti-player-play text-sm"></i>
              <span className="hidden sm:inline">Exam Arena</span>
              <span className="sm:hidden">Exams</span>
            </button>
          </div>
        </div>

        {/* EXECUTIVE SUMMARY CARD (Clean Bright Porcelain Light Hero + Framer Motion Ring) */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          className="bg-gradient-to-br from-[#FCFDFE] via-[#F8FBFF] to-[#EFF6FC] border border-[#CBD5E1] rounded-3xl overflow-hidden shadow-[0_8px_30px_-10px_rgba(15,23,42,0.08)] mb-5"
        >
          <div className="h-1 w-full bg-gradient-to-r from-[#185FA5] via-sky-500 to-emerald-500"></div>
          <div className="p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start sm:items-center gap-4 flex-1 min-w-0">
              {/* Mini Animated Precision Gauge */}
              <div className="relative w-16 h-16 sm:w-[74px] sm:h-[74px] shrink-0 hidden sm:flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 64 64">
                  <circle
                    cx="32"
                    cy="32"
                    r={ringRadius}
                    fill="#EFF3F8"
                    stroke="#DCE5F0"
                    strokeWidth="6"
                  />
                  <motion.circle
                    cx="32"
                    cy="32"
                    r={ringRadius}
                    fill="none"
                    stroke="#185FA5"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    initial={{ strokeDashoffset: ringCirc }}
                    animate={{ strokeDashoffset: ringOffset }}
                    transition={{ duration: 0.7, ease: "easeOut" }}
                  />
                </svg>
                <span className="absolute text-xs font-black text-[#0F4378] tabular-nums">
                  {avgScorePct}%
                </span>
              </div>

              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#E8F1FA] text-[#0F4378] border border-[#B6D2EE] text-[10px] font-extrabold uppercase tracking-wider mb-2">
                  <i className="ti ti-chart-dots text-xs text-[#185FA5]"></i> Academic Archive
                </div>
                <h2 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight leading-snug mb-1">
                  Your Verified Performance Record
                </h2>
                <p className="text-xs sm:text-[13px] text-slate-600 font-medium leading-relaxed max-w-2xl">
                  Inspect full papers, question timing, official answer keys, LaTeX solutions, and published ranks.
                </p>
              </div>
            </div>

            {/* 4 Clean Porcelain Telemetry Tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 shrink-0 lg:border-l lg:border-[#CBD5E1]/70 lg:pl-6">
              <div className="bg-[#FCFDFE] border border-[#CBD5E1] px-4 py-3 rounded-2xl text-center shadow-2xs">
                <div className="text-xl sm:text-2xl font-black text-slate-900 leading-none mb-1 tabular-nums">
                  {totalExams}
                </div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  Attempts
                </div>
              </div>

              <div className="bg-emerald-50/75 border border-emerald-200 px-4 py-3 rounded-2xl text-center shadow-2xs">
                <div className="text-xl sm:text-2xl font-black text-emerald-800 leading-none mb-1 flex items-center justify-center gap-1.5 tabular-nums">
                  <span>{evaluatedCount}</span>
                  {evaluatedCount > 0 && (
                    <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                  )}
                </div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                  Published
                </div>
              </div>

              <div className="bg-amber-50/75 border border-amber-200 px-4 py-3 rounded-2xl text-center shadow-2xs">
                <div className="text-xl sm:text-2xl font-black text-amber-800 leading-none mb-1 tabular-nums">
                  {pendingCount}
                </div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700">
                  In Review
                </div>
              </div>

              <div className="bg-[#E8F1FA] border border-[#B6D2EE] px-4 py-3 rounded-2xl text-center shadow-2xs">
                <div className="text-xl sm:text-2xl font-black text-[#0F4378] leading-none mb-1 tabular-nums">
                  {avgScorePct}%
                </div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#185FA5]">
                  Avg Score
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        {/* FILTER & SEARCH COMMAND DOCK */}
        <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl p-3.5 sm:p-4 shadow-2xs mb-5 space-y-3">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <i className="ti ti-search absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm"></i>
              <input
                type="text"
                placeholder="Search assessments by title, subject, or #code..."
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                className="w-full pl-9 pr-9 py-2.5 bg-[#EFF3F8] border border-[#CBD5E1] rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none focus:border-[#185FA5] focus:bg-[#FCFDFE] focus:ring-4 focus:ring-[#185FA5]/10 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
                >
                  <i className="ti ti-x text-sm"></i>
                </button>
              )}
            </div>

            {/* Status Segmented Control + Sort */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center bg-[#EFF3F8] border border-[#CBD5E1] p-1 rounded-xl text-[11px] font-extrabold overflow-x-auto hide-scroll">
                <button
                  type="button"
                  onClick={() => onStatusFilterChange("all")}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer whitespace-nowrap touch-manipulation ${
                    statusFilter === "all"
                      ? "bg-[#FCFDFE] text-[#0F4378] shadow-xs border border-[#B6D2EE]"
                      : "text-slate-600 hover:text-slate-900 border border-transparent"
                  }`}
                >
                  All ({totalExams})
                </button>
                <button
                  type="button"
                  onClick={() => onStatusFilterChange("evaluated")}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap touch-manipulation ${
                    statusFilter === "evaluated"
                      ? "bg-[#FCFDFE] text-emerald-800 shadow-xs border border-emerald-200"
                      : "text-slate-600 hover:text-slate-900 border border-transparent"
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                  Published ({evaluatedCount})
                </button>
                <button
                  type="button"
                  onClick={() => onStatusFilterChange("pending")}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap touch-manipulation ${
                    statusFilter === "pending"
                      ? "bg-[#FCFDFE] text-amber-800 shadow-xs border border-amber-200"
                      : "text-slate-600 hover:text-slate-900 border border-transparent"
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                  In Review ({pendingCount})
                </button>
              </div>

              <select
                value={sortBy}
                onChange={(e) => onSortChange(e.target.value)}
                className="text-xs font-extrabold bg-[#EFF3F8] border border-[#CBD5E1] text-slate-700 rounded-xl px-3 py-2 outline-none cursor-pointer focus:border-[#185FA5]"
              >
                <option value="newest">Newest First</option>
                <option value="score">Highest Marks</option>
                <option value="pct">Highest %</option>
              </select>
            </div>
          </div>

          {/* Touch-Friendly Subject Filter Pills (When > 1 subject) */}
          {uniqueSubjects.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto hide-scroll pt-2 border-t border-[#E2E8F0]">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mr-1 shrink-0">
                Subject:
              </span>
              <button
                type="button"
                onClick={() => onSubjectChange("all")}
                className={`px-3 py-1 rounded-lg text-[11px] font-extrabold transition-all shrink-0 cursor-pointer border touch-manipulation ${
                  selectedSubject === "all"
                    ? "bg-[#185FA5] text-white border-[#144E8A]"
                    : "bg-[#EFF3F8] text-slate-600 border-[#CBD5E1] hover:text-slate-900"
                }`}
              >
                All Subjects
              </button>
              {uniqueSubjects.map((subj) => (
                <button
                  key={subj}
                  type="button"
                  onClick={() => onSubjectChange(subj)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-extrabold transition-all shrink-0 cursor-pointer border touch-manipulation ${
                    selectedSubject === subj
                      ? "bg-[#185FA5] text-white border-[#144E8A]"
                      : "bg-[#EFF3F8] text-slate-600 border-[#CBD5E1] hover:text-slate-900"
                  }`}
                >
                  {subj}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* RESULTS CARDS GRID */}
        {sortedHistory.length === 0 ? (
          <div className="bg-[#FCFDFE] rounded-3xl p-10 sm:p-14 text-center border border-[#CBD5E1] shadow-xs flex flex-col items-center justify-center min-h-[280px]">
            <div className="w-16 h-16 rounded-2xl bg-[#EFF3F8] border border-[#CBD5E1] flex items-center justify-center mb-4 text-3xl text-[#185FA5]">
              <i className="ti ti-file-search"></i>
            </div>
            <h3 className="text-base sm:text-lg font-black text-slate-900 mb-1 tracking-tight">
              {searchQuery || statusFilter !== "all" || selectedSubject !== "all"
                ? "No Matching Assessments Found"
                : "No Exam Submissions Yet"}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 max-w-sm mx-auto mb-5 leading-relaxed font-medium">
              {searchQuery || statusFilter !== "all" || selectedSubject !== "all"
                ? "Try clearing your search or resetting the status and subject filters."
                : "Complete an assessment in the Exam Arena and your score & solution paper will appear here automatically."}
            </p>
            {searchQuery || statusFilter !== "all" || selectedSubject !== "all" ? (
              <button
                type="button"
                onClick={onResetFilters}
                className="px-5 py-2.5 bg-[#EFF3F8] hover:bg-slate-200 border border-[#CBD5E1] text-slate-800 font-extrabold text-xs rounded-xl transition-all cursor-pointer"
              >
                Reset All Filters
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoExamArena}
                className="px-6 py-2.5 bg-[#185FA5] hover:bg-[#144E8A] text-white font-black text-xs rounded-xl shadow-xs transition-all cursor-pointer active:scale-95 flex items-center gap-2"
              >
                <i className="ti ti-player-play"></i> Open Exam Arena
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 items-start">
            {sortedHistory.map((h) => {
              const itemKey = getItemKey(h);
              const subTimeMs = h.sub?.timestamp || Date.parse(h.sub?.time) || 0;
              const timeDiff = nowTick - subTimeMs;
              const isRecent = timeDiff >= 0 && timeDiff < 180_000;

              const validScore = Number(h.sub?.score || 0);
              const validTotal = Number(h.test?.totalMarks || 100);
              const pct =
                validTotal > 0 ? Math.round((validScore / validTotal) * 100) : 0;
              const canViewNow = isExamResultVisible(h.test, h.sub, nowTick);
              const isScheduled =
                h.test?.resultVis === "scheduled" && h.test?.resultPublishTime;

              const isOpen = openCardKey === itemKey;
              const isLoadingItem = openingResultKey === itemKey;
              const badge = getSubjectBadge(h.test?.subject);

              const hasQuickStats =
                canViewNow &&
                h.test?.scoreVis !== "hide" &&
                (h.sub?.correct !== undefined || h.sub?.wrong !== undefined);

              const cutoffRes = canViewNow
                ? evaluateCutoffStatus(validScore, validTotal, h.test)
                : null;
              const hiddenPass = cutoffRes ? cutoffRes.passed : pct >= 40;

              const statusTheme = canViewNow
                ? {
                    border: "border-[#CBD5E1] hover:border-[#6BA5DB]",
                    accent: pct >= 75 ? "bg-emerald-600" : "bg-[#185FA5]",
                    pillBg: "bg-emerald-50 text-emerald-800 border-emerald-200",
                    pillText: "Evaluated",
                    icon: "ti-circle-check-filled",
                    dropdownBg: "bg-[#EFF3F8] border-[#CBD5E1]",
                    chevronActive: "bg-[#185FA5] text-white border-[#144E8A]",
                  }
                : isScheduled
                  ? {
                      border: "border-[#B6D2EE] hover:border-[#185FA5]",
                      accent: "bg-[#185FA5]",
                      pillBg: "bg-[#E8F1FA] text-[#0F4378] border-[#B6D2EE]",
                      pillText: "Scheduled",
                      icon: "ti-clock-play",
                      dropdownBg: "bg-[#E8F1FA]/55 border-[#B6D2EE]",
                      chevronActive: "bg-[#185FA5] text-white border-[#144E8A]",
                    }
                  : {
                      border: "border-amber-200 hover:border-amber-400",
                      accent: "bg-amber-500",
                      pillBg: "bg-amber-50 text-amber-800 border-amber-200",
                      pillText: "In Review",
                      icon: "ti-lock",
                      dropdownBg: "bg-amber-50/60 border-amber-200",
                      chevronActive: "bg-amber-600 text-white border-amber-700",
                    };

              return (
                <div
                  key={itemKey}
                  className={`bg-[#FCFDFE] rounded-2xl border ${statusTheme.border} shadow-[0_6px_22px_-8px_rgba(15,23,42,0.08)] hover:shadow-[0_12px_28px_-10px_rgba(24,95,165,0.14)] transition-all overflow-hidden flex flex-col group ${
                    isRecent ? "ring-2 ring-[#185FA5]" : ""
                  }`}
                >
                  {/* Top Accent Line */}
                  <div className={`h-1.5 w-full ${statusTheme.accent}`}></div>

                  <div className="p-4 sm:p-5 flex flex-col justify-between flex-1">
                    <div>
                      {/* Subject & Status Badges */}
                      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-lg border ${badge.bg}`}
                          >
                            <i className={badge.icon}></i> {badge.label}
                          </span>
                          {isRecent && (
                            <span className="text-[9px] font-black uppercase tracking-wider bg-[#E8F1FA] text-[#0F4378] px-2 py-0.5 rounded-md border border-[#B6D2EE] flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#185FA5] animate-ping"></span>
                              NEW
                            </span>
                          )}
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${statusTheme.pillBg}`}
                        >
                          <i className={`ti ${statusTheme.icon} text-xs`}></i>
                          <span>{statusTheme.pillText}</span>
                        </span>
                      </div>

                      {/* Title */}
                      <h3
                        onClick={(e) =>
                          canViewNow && onOpenReport(h, itemKey, e)
                        }
                        className={`text-sm sm:text-[16px] font-black text-slate-900 leading-snug line-clamp-2 mb-2 transition-colors ${
                          canViewNow
                            ? "cursor-pointer group-hover:text-[#185FA5]"
                            : ""
                        }`}
                      >
                        {h.test?.title}
                      </h3>

                      {/* Date & Code */}
                      <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500 mb-3.5 flex-wrap">
                        <span className="flex items-center gap-1">
                          <i className="ti ti-calendar text-slate-400"></i>
                          {h.sub?.time?.split(",")[0] || h.sub?.time}
                        </span>
                        <span className="text-slate-300">&bull;</span>
                        <span className="font-mono text-[10.5px] font-bold bg-[#EFF3F8] px-2 py-0.5 rounded-md border border-[#CBD5E1] text-slate-700">
                          #{h.test?.code || "EXAM"}
                        </span>
                      </div>

                      {/* Quick C/W/S Strip + Micro Progress Bar */}
                      {canViewNow && (
                        <div className="mb-3.5 bg-[#EFF3F8] border border-[#DCE5F0] rounded-xl p-2.5">
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                              {h.test?.scoreVis === "hide"
                                ? "Qualification"
                                : "Obtained Score"}
                            </span>
                            {h.test?.scoreVis === "hide" ? (
                              <span
                                className={`text-[10.5px] font-black px-2 py-0.5 rounded-md border ${
                                  hiddenPass
                                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                    : "bg-rose-50 text-rose-800 border-rose-200"
                                }`}
                              >
                                {cutoffRes
                                  ? cutoffRes.shortLabel
                                  : hiddenPass
                                    ? "PASS"
                                    : "FAIL"}
                              </span>
                            ) : (
                              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                {cutoffRes && (
                                  <span
                                    className={`text-[9.5px] uppercase tracking-wider font-black px-1.5 py-0.5 rounded-md border ${
                                      cutoffRes.passed
                                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                        : "bg-rose-50 text-rose-800 border-rose-200"
                                    }`}
                                  >
                                    {cutoffRes.label}
                                  </span>
                                )}
                                <span className="text-sm sm:text-base font-black text-slate-900 tabular-nums">
                                  {validScore}
                                  <span className="text-xs font-semibold text-slate-500">
                                    {" "}
                                    / {validTotal}
                                  </span>
                                </span>
                                <span
                                  className={`text-[10px] font-black px-1.5 py-0.5 rounded-md border tabular-nums ${
                                    pct >= 75
                                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                      : pct >= 40
                                        ? "bg-amber-50 text-amber-800 border-amber-200"
                                        : "bg-rose-50 text-rose-800 border-rose-200"
                                  }`}
                                >
                                  {pct}%
                                </span>
                              </div>
                            )}
                          </div>

                          {h.test?.scoreVis !== "hide" && (
                            <div className="h-1.5 w-full bg-[#DCE5F0] rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${
                                  pct >= 75
                                    ? "bg-emerald-600"
                                    : pct >= 40
                                      ? "bg-[#185FA5]"
                                      : "bg-rose-500"
                                }`}
                                style={{
                                  width: `${Math.max(4, Math.min(100, pct))}%`,
                                }}
                              ></div>
                            </div>
                          )}

                          {hasQuickStats && (
                            <div className="flex items-center gap-3 mt-2 pt-2 border-t border-[#DCE5F0] text-[10.5px] font-extrabold">
                              <span className="text-emerald-700 flex items-center gap-1">
                                <i className="ti ti-check"></i> {h.sub?.correct || 0} Correct
                              </span>
                              <span className="text-rose-700 flex items-center gap-1">
                                <i className="ti ti-x"></i> {h.sub?.wrong || 0} Wrong
                              </span>
                              <span className="text-slate-500 ml-auto">
                                {h.sub?.skipped || 0} Skipped
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Action Row */}
                    <div className="flex items-center justify-between gap-2 pt-1">
                      {canViewNow ? (
                        <>
                          <button
                            type="button"
                            onClick={(e) => onOpenReport(h, itemKey, e)}
                            disabled={isLoadingItem}
                            className="flex-1 min-h-[40px] px-4 py-2 rounded-xl bg-[#185FA5] hover:bg-[#144E8A] text-white font-black text-xs transition-all active:scale-[0.98] flex items-center justify-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-65 touch-manipulation"
                          >
                            {isLoadingItem ? (
                              <>
                                <i className="ti ti-loader animate-spin text-sm"></i>
                                <span>Loading Paper...</span>
                              </>
                            ) : (
                              <>
                                <span>Solutions &amp; Scorecard</span>
                                <i className="ti ti-arrow-right text-sm"></i>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => onToggleCard(isOpen ? null : itemKey)}
                            className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all cursor-pointer border shrink-0 touch-manipulation ${
                              isOpen
                                ? statusTheme.chevronActive
                                : "bg-[#EFF3F8] text-slate-600 border-[#CBD5E1] hover:bg-slate-200/70"
                            }`}
                            title={isOpen ? "Hide summary" : "Quick summary"}
                          >
                            <i
                              className={`ti ti-chevron-down text-sm transition-transform duration-200 ${
                                isOpen ? "rotate-180" : ""
                              }`}
                            ></i>
                          </button>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700">
                            <i
                              className={`ti ${isScheduled ? "ti-calendar-time text-[#185FA5]" : "ti-hourglass text-amber-600"} text-base`}
                            ></i>
                            <span>
                              {isScheduled
                                ? "Scheduled Release"
                                : "Held by Examiner"}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onToggleCard(isOpen ? null : itemKey)}
                            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1 touch-manipulation ${
                              isOpen
                                ? statusTheme.chevronActive
                                : "bg-[#EFF3F8] text-slate-700 border-[#CBD5E1] hover:bg-slate-200/70"
                            }`}
                          >
                            <span>Details</span>
                            <i
                              className={`ti ti-chevron-down text-xs transition-transform duration-200 ${
                                isOpen ? "rotate-180" : ""
                              }`}
                            ></i>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Expandable Summary Drawer */}
                  {isOpen && (
                    <div
                      className={`p-4 border-t text-xs animate-[fadeIn_0.2s_ease] ${statusTheme.dropdownBg}`}
                    >
                      {canViewNow ? (
                        <div className="grid grid-cols-2 gap-2 bg-[#FCFDFE] p-3 rounded-xl border border-[#CBD5E1]">
                          <div>
                            <div className="text-[10px] font-extrabold uppercase text-slate-400">
                              Submitted
                            </div>
                            <div className="text-xs font-bold text-slate-800 mt-0.5">
                              {h.sub?.time}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] font-extrabold uppercase text-slate-400">
                              Outcome
                            </div>
                            <div className="text-xs font-bold text-slate-800 mt-0.5">
                              {h.test?.scoreVis === "hide"
                                ? hiddenPass
                                  ? "Qualified (Marks Hidden)"
                                  : "Disqualified (Hidden)"
                                : cutoffRes
                                  ? `${validScore} / ${validTotal} (${cutoffRes.label})`
                                  : `${validScore} / ${validTotal} (${pct}%)`}
                            </div>
                          </div>
                        </div>
                      ) : isScheduled ? (
                        <div className="p-3 bg-[#FCFDFE] rounded-xl border border-[#B6D2EE] text-[#0F4378]">
                          <div className="font-extrabold flex items-center gap-1.5 mb-1">
                            <i className="ti ti-calendar-time text-[#185FA5]"></i>
                            Scheduled Release
                          </div>
                          <p className="text-[11px] text-slate-600 leading-relaxed m-0">
                            Answers unlock automatically on{" "}
                            <strong className="text-[#0F4378]">
                              {new Date(
                                h.test.resultPublishTime,
                              ).toLocaleString("en-IN", {
                                dateStyle: "medium",
                                timeStyle: "short",
                              })}
                            </strong>
                            .
                          </p>
                        </div>
                      ) : (
                        <div className="p-3 bg-[#FCFDFE] rounded-xl border border-amber-200 text-amber-900">
                          <div className="font-extrabold flex items-center gap-1.5 mb-1">
                            <i className="ti ti-info-circle text-amber-600"></i>
                            Evaluation in Progress
                          </div>
                          <p className="text-[11px] text-slate-600 leading-relaxed m-0">
                            Your submission is saved safely. Results will appear automatically once published by the examiner.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
});
ResultsVaultView.displayName = "ResultsVaultView";

export default ResultsVaultView;
