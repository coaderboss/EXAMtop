// src/components/examiner/ExaminerVaultView.jsx
"use client";
import { memo, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { evaluateCutoffStatus } from "../../lib/examEngine";

export function getSubjectBadgeStyle(subject) {
  const s = (subject || "").toLowerCase();
  if (s.includes("phys")) {
    return { bg: "bg-sky-50 text-sky-800 border-sky-200", icon: "ti ti-atom-2" };
  }
  if (s.includes("chem")) {
    return {
      bg: "bg-emerald-50 text-emerald-800 border-emerald-200",
      icon: "ti ti-flask",
    };
  }
  if (s.includes("math")) {
    return {
      bg: "bg-[#E8F1FA] text-[#0F4378] border-[#B6D2EE]",
      icon: "ti ti-math-symbols",
    };
  }
  if (s.includes("bio")) {
    return { bg: "bg-teal-50 text-teal-800 border-teal-200", icon: "ti ti-dna" };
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
    };
  }
  return { bg: "bg-[#EFF3F8] text-slate-700 border-[#CBD5E1]", icon: "ti ti-book" };
}

function getTestLifecycle(t, nowMs) {
  const openTime = t.openDate ? new Date(t.openDate).getTime() : null;
  const closeTime = t.closeDate
    ? new Date(t.closeDate).getTime()
    : t.expiryDate
      ? new Date(t.expiryDate).getTime()
      : null;

  if (openTime && nowMs < openTime) return "upcoming";
  if (t.isActive === false || (closeTime && nowMs > closeTime)) return "closed";
  return "live";
}

function getTestSubCount(t) {
  if (t.submissionCount !== undefined && t.submissionCount !== null) {
    return Number(t.submissionCount) || 0;
  }
  if (!t.submissions) return 0;
  return Array.isArray(t.submissions)
    ? t.submissions.filter(Boolean).length
    : Object.keys(t.submissions).length;
}

const ExaminerVaultView = memo(function ExaminerVaultView({
  myTests,
  followerCount,
  nowTick,
  vaultSearchQuery,
  vaultStatusTab,
  sortBy,
  visibleCount,
  copiedCodeId,
  copiedLinkId,
  searchRef,
  onSearchChange,
  onStatusTabChange,
  onSortChange,
  onLoadMore,
  onResetFilters,
  onSelectTest,
  onCopyCode,
  onCopyLink,
  onCreateTest,
}) {
  // Single-pass O(T) status aggregation + filtering + sorting
  const { vaultStats, activeCount, filteredTests } = useMemo(() => {
    const stats = {
      total: 0,
      live: 0,
      scheduled: 0,
      closed: 0,
      radar: 0,
      totalSubs: 0,
    };
    const sq = vaultSearchQuery.trim().toLowerCase();
    const matched = [];

    for (let i = 0; i < myTests.length; i++) {
      const t = myTests[i];
      if (!t || t.isDeletedByExaminer) continue;

      const status = getTestLifecycle(t, nowTick);
      const isRadar = Boolean(t.radarVisible);
      const subCount = getTestSubCount(t);

      stats.total += 1;
      stats.totalSubs += subCount;
      if (isRadar) stats.radar += 1;
      if (status === "upcoming") stats.scheduled += 1;
      else if (status === "closed") stats.closed += 1;
      else stats.live += 1;

      const matchesSearch =
        !sq ||
        (t.title || "").toLowerCase().includes(sq) ||
        (t.code || "").toLowerCase().includes(sq) ||
        (t.subject || "").toLowerCase().includes(sq);
      if (!matchesSearch) continue;

      let matchesTab = true;
      if (vaultStatusTab === "live") matchesTab = status === "live";
      else if (vaultStatusTab === "radar") matchesTab = isRadar;
      else if (vaultStatusTab === "scheduled") matchesTab = status === "upcoming";
      else if (vaultStatusTab === "closed") matchesTab = status === "closed";

      if (!matchesTab) continue;
      matched.push({ t, status, subCount, isRadar });
    }

    matched.sort((a, b) => {
      if (sortBy === "most_subs") return b.subCount - a.subCount;
      if (sortBy === "oldest") return String(a.t.id || "").localeCompare(String(b.t.id || ""));
      if (sortBy === "alphabetical") {
        return String(a.t.title || "")
          .toLowerCase()
          .localeCompare(String(b.t.title || "").toLowerCase());
      }
      return String(b.t.id || "").localeCompare(String(a.t.id || ""));
    });

    return {
      vaultStats: stats,
      activeCount: stats.total,
      filteredTests: matched,
    };
  }, [myTests, nowTick, vaultSearchQuery, vaultStatusTab, sortBy]);

  const statusTabs = [
    { id: "all", label: `All (${activeCount})`, activeCls: "bg-[#185FA5] text-white" },
    { id: "live", label: `Live (${vaultStats.live})`, activeCls: "bg-emerald-600 text-white" },
    { id: "radar", label: `Radar (${vaultStats.radar})`, activeCls: "bg-teal-600 text-white" },
    { id: "scheduled", label: `Scheduled (${vaultStats.scheduled})`, activeCls: "bg-amber-600 text-white" },
    { id: "closed", label: `Closed (${vaultStats.closed})`, activeCls: "bg-slate-700 text-white" },
  ];

  return (
    <div className="min-h-screen w-full bg-[#EAEFF5] text-[#0F172A]">
      <div className="w-full max-w-[1360px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 pb-28 sm:pb-16">
        {/* 1. ELEVATED PORCELAIN COMMAND HEADER */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
          className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl sm:rounded-3xl shadow-[0_8px_28px_-10px_rgba(15,23,42,0.08)] overflow-hidden mb-4 sm:mb-5"
        >
          <div className="h-1 w-full bg-gradient-to-r from-[#185FA5] via-sky-500 to-teal-500"></div>
          <div className="p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[#185FA5] text-white flex items-center justify-center text-xl shadow-xs shrink-0">
                <i className="ti ti-folders"></i>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight leading-none m-0">
                    Tests Vault
                  </h1>
                  <span className="inline-flex items-center gap-1 bg-[#E8F1FA] text-[#0F4378] px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold border border-[#B6D2EE]">
                    <i className="ti ti-users text-xs text-[#185FA5]"></i>
                    {followerCount} Followers
                  </span>
                </div>
                <p className="text-xs text-slate-600 font-medium mt-1 truncate">
                  Examiner control center &bull; Manage intake windows, answer keys, cutoffs &amp; grading
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 justify-between lg:justify-end">
              {/* Mobile + Desktop Compact Telemetry */}
              <div className="grid grid-cols-4 gap-1.5 sm:gap-2 flex-1 sm:flex-none">
                <div className="bg-[#EFF3F8] border border-[#DCE5F0] rounded-xl px-2.5 py-1.5 text-center">
                  <div className="text-xs sm:text-sm font-black text-slate-900 tabular-nums leading-none">
                    {activeCount}
                  </div>
                  <div className="text-[9px] font-extrabold uppercase text-slate-500 mt-0.5">
                    Tests
                  </div>
                </div>
                <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl px-2.5 py-1.5 text-center">
                  <div className="text-xs sm:text-sm font-black text-emerald-800 tabular-nums leading-none">
                    {vaultStats.live}
                  </div>
                  <div className="text-[9px] font-extrabold uppercase text-emerald-700 mt-0.5">
                    Live
                  </div>
                </div>
                <div className="bg-teal-50/80 border border-teal-200 rounded-xl px-2.5 py-1.5 text-center">
                  <div className="text-xs sm:text-sm font-black text-teal-800 tabular-nums leading-none">
                    {vaultStats.radar}
                  </div>
                  <div className="text-[9px] font-extrabold uppercase text-teal-700 mt-0.5">
                    Radar
                  </div>
                </div>
                <div className="bg-[#E8F1FA] border border-[#B6D2EE] rounded-xl px-2.5 py-1.5 text-center">
                  <div className="text-xs sm:text-sm font-black text-[#0F4378] tabular-nums leading-none">
                    {vaultStats.totalSubs}
                  </div>
                  <div className="text-[9px] font-extrabold uppercase text-[#185FA5] mt-0.5">
                    Subs
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onCreateTest}
                className="hidden sm:inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#185FA5] hover:bg-[#144E8A] text-white font-black text-xs rounded-xl shadow-xs active:scale-95 transition-all cursor-pointer whitespace-nowrap"
              >
                <i className="ti ti-plus text-sm"></i>
                <span>Create Assessment</span>
              </button>
            </div>
          </div>
        </motion.div>

        {activeCount === 0 ? (
          <div className="bg-[#FCFDFE] rounded-3xl p-10 sm:p-14 text-center border-2 border-dashed border-[#CBD5E1] shadow-2xs flex flex-col items-center">
            <div className="w-16 h-16 bg-[#EFF3F8] rounded-2xl flex items-center justify-center mb-4 border border-[#CBD5E1] text-[#185FA5] text-3xl">
              <i className="ti ti-folders-off"></i>
            </div>
            <h3 className="text-lg font-black text-slate-900 mb-1.5">
              Your Vault is Empty
            </h3>
            <p className="text-slate-600 max-w-sm mx-auto mb-6 text-xs sm:text-sm font-medium leading-relaxed">
              You haven&apos;t created any assessments yet. Craft your first test with AI generation or manual authoring.
            </p>
            <button
              type="button"
              onClick={onCreateTest}
              className="flex items-center gap-2 px-6 py-3 bg-[#185FA5] hover:bg-[#144E8A] text-white font-black text-xs sm:text-sm rounded-xl shadow-xs transition-all active:scale-95 cursor-pointer"
            >
              <i className="ti ti-plus text-base"></i> Create New Test
            </button>
          </div>
        ) : (
          <>
            {/* 2. STICKY-FEEL SEARCH & FILTER DOCK */}
            <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl p-3 sm:p-4 shadow-2xs mb-4 space-y-2.5">
              <div className="flex flex-col md:flex-row gap-2.5">
                <div className="relative flex-1 min-w-0">
                  <i className="ti ti-search absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none"></i>
                  <input
                    ref={searchRef}
                    type="text"
                    placeholder="Search assessments by title, subject or #code... (Press /)"
                    value={vaultSearchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    className="w-full pl-9 pr-10 py-2.5 bg-[#EFF3F8] border border-[#CBD5E1] rounded-xl text-xs sm:text-sm font-semibold text-slate-900 outline-none focus:border-[#185FA5] focus:bg-[#FCFDFE] focus:ring-4 focus:ring-[#185FA5]/10 transition-all placeholder:text-slate-400"
                  />
                  {vaultSearchQuery ? (
                    <button
                      type="button"
                      onClick={() => onSearchChange("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <i className="ti ti-x text-sm"></i>
                    </button>
                  ) : (
                    <span className="hidden sm:inline-flex absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold text-slate-500 bg-[#FCFDFE] px-1.5 py-0.5 rounded border border-[#CBD5E1] pointer-events-none">
                      /
                    </span>
                  )}
                </div>

                <select
                  value={sortBy}
                  onChange={(e) => onSortChange(e.target.value)}
                  className="md:w-[160px] px-3 py-2.5 bg-[#EFF3F8] border border-[#CBD5E1] rounded-xl text-xs font-extrabold text-slate-800 outline-none cursor-pointer focus:border-[#185FA5]"
                >
                  <option value="newest">Newest First</option>
                  <option value="oldest">Oldest First</option>
                  <option value="alphabetical">A to Z</option>
                  <option value="most_subs">Most Submissions</option>
                </select>
              </div>

              <div className="flex items-center gap-1 bg-[#EFF3F8] border border-[#DCE5F0] p-1 rounded-xl text-[11px] sm:text-xs font-extrabold overflow-x-auto hide-scroll">
                {statusTabs.map((tab) => {
                  const isActive = vaultStatusTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => onStatusTabChange(tab.id)}
                      className={`relative px-3 py-1.5 rounded-lg whitespace-nowrap cursor-pointer transition-colors touch-manipulation ${
                        isActive ? "text-white" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="examinerVaultStatusPill"
                          transition={{ type: "spring", stiffness: 380, damping: 32 }}
                          className={`absolute inset-0 rounded-lg shadow-2xs ${tab.activeCls}`}
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. DISTINCTLY SEPARATED VAULT CARDS */}
            {filteredTests.length === 0 ? (
              <div className="bg-[#FCFDFE] rounded-2xl p-10 text-center border border-[#CBD5E1] shadow-2xs flex flex-col items-center">
                <div className="w-12 h-12 bg-[#EFF3F8] rounded-xl flex items-center justify-center mb-3 border border-[#CBD5E1] text-slate-400 text-2xl">
                  <i className="ti ti-search-off"></i>
                </div>
                <h4 className="text-sm sm:text-base font-black text-slate-900 mb-1">
                  No matching assessments found
                </h4>
                <p className="text-xs text-slate-500 mb-4 max-w-sm">
                  {vaultSearchQuery
                    ? `No tests found matching "${vaultSearchQuery}".`
                    : "No tests matching the selected status filter."}
                </p>
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="px-4 py-2 bg-[#EFF3F8] hover:bg-slate-200 text-slate-700 border border-[#CBD5E1] font-bold text-xs rounded-xl transition-colors cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <AnimatePresence mode="popLayout">
                  {filteredTests.slice(0, visibleCount).map(({ t, status, subCount, isRadar }, i) => {
                    const badge = getSubjectBadgeStyle(t.subject);
                    const isLive = status === "live";
                    const cutoffPreview = evaluateCutoffStatus(
                      0,
                      t.totalMarks || 100,
                      t,
                    );

                    const leftStripe = isLive
                      ? "bg-emerald-500"
                      : isRadar
                        ? "bg-teal-500"
                        : status === "upcoming"
                          ? "bg-amber-500"
                          : "bg-slate-300";

                    const cardBorder = isLive
                      ? "border-emerald-300/90 hover:border-emerald-400"
                      : isRadar
                        ? "border-teal-300/80 hover:border-teal-400"
                        : "border-[#CBD5E1] hover:border-[#6BA5DB]";

                    return (
                      <motion.div
                        key={t.id || i}
                        layout
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.98 }}
                        transition={{ duration: 0.18 }}
                        onClick={() => onSelectTest(t)}
                        className={`group relative bg-[#FCFDFE] rounded-2xl border ${cardBorder} shadow-[0_6px_20px_-10px_rgba(15,23,42,0.08)] hover:shadow-[0_12px_28px_-10px_rgba(24,95,165,0.14)] transition-all p-3.5 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3.5 cursor-pointer overflow-hidden`}
                      >
                        <div className={`absolute left-0 top-3 bottom-3 w-1 rounded-r-full ${leftStripe}`} />

                        <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1 pl-1.5">
                          <div
                            className={`w-11 h-11 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center text-xl border shrink-0 ${badge.bg} shadow-2xs`}
                          >
                            <i className={badge.icon}></i>
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                              <h3 className="text-sm sm:text-base font-black text-slate-900 truncate group-hover:text-[#185FA5] transition-colors m-0">
                                {t.title}
                              </h3>

                              {isLive && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                  Live
                                </span>
                              )}
                              {isRadar && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-teal-50 text-teal-800 border border-teal-200">
                                  <i className="ti ti-radar text-xs"></i> Radar
                                </span>
                              )}
                              {status === "upcoming" && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200">
                                  <i className="ti ti-clock text-xs"></i> Scheduled
                                </span>
                              )}
                              {status === "closed" && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#EFF3F8] text-slate-600 border border-[#CBD5E1]">
                                  <i className="ti ti-lock text-xs"></i> Closed
                                </span>
                              )}
                              {cutoffPreview && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">
                                  <i className="ti ti-award text-[11px]"></i>
                                  Cutoff ≥ {cutoffPreview.cutoffMarks}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 sm:gap-2.5 text-xs font-semibold text-slate-600 flex-wrap">
                              <button
                                type="button"
                                onClick={(e) => onCopyCode(e, t.code, t.id)}
                                className="inline-flex items-center gap-1 font-mono text-[11px] bg-[#EFF3F8] hover:bg-[#E8F1FA] text-slate-800 px-2 py-0.5 rounded-md border border-[#CBD5E1] font-bold cursor-pointer active:scale-95"
                                title="Copy test code"
                              >
                                <span className="text-slate-400">#</span>
                                <span>{t.code}</span>
                                <i
                                  className={`ti ${
                                    copiedCodeId === t.id
                                      ? "ti-check text-emerald-600"
                                      : "ti-copy text-slate-400"
                                  } text-[11px]`}
                                />
                              </button>

                              <span className="text-slate-500 truncate max-w-[130px]">
                                {t.subject || "General"}
                              </span>
                              <span className="text-slate-300">&bull;</span>
                              <span className="tabular-nums">{t.duration || 60}m</span>
                              <span className="text-slate-300 hidden sm:inline">&bull;</span>
                              <span className="hidden sm:inline tabular-nums">
                                {t.questionCount || t.questions?.length || 0} Qs
                              </span>
                              <span className="text-slate-300 hidden sm:inline">&bull;</span>
                              <span className="hidden sm:inline tabular-nums">
                                {t.totalMarks || 100} Marks
                              </span>
                              <span className="text-slate-300">&bull;</span>
                              <span
                                className={`inline-flex items-center gap-1 font-extrabold tabular-nums ${
                                  subCount > 0 ? "text-emerald-700" : "text-slate-400"
                                }`}
                              >
                                <i className="ti ti-users"></i>
                                {subCount} Subs
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 border-t md:border-t-0 pt-2.5 md:pt-0 border-[#E2E8F0] shrink-0">
                          <button
                            type="button"
                            onClick={(e) => onCopyLink(e, t.code, t.id)}
                            className="px-3 py-2 rounded-xl bg-[#EFF3F8] hover:bg-[#E8F1FA] text-[#0F4378] border border-[#CBD5E1] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 touch-manipulation"
                            title="Copy direct student join link"
                          >
                            <i
                              className={`ti ${
                                copiedLinkId === t.id
                                  ? "ti-check text-emerald-600"
                                  : "ti-link text-[#185FA5]"
                              } text-sm`}
                            />
                            <span className="hidden lg:inline">
                              {copiedLinkId === t.id ? "Copied" : "Link"}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectTest(t);
                            }}
                            className="flex-1 md:flex-none px-4 py-2 rounded-xl bg-[#185FA5] hover:bg-[#144E8A] text-white font-black text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs active:scale-95 touch-manipulation"
                          >
                            <span>Open Studio</span>
                            <i className="ti ti-arrow-right text-xs"></i>
                          </button>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>

                {filteredTests.length > visibleCount && (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-[#CBD5E1] text-xs">
                    <span className="text-slate-600 font-semibold">
                      Showing {Math.min(visibleCount, filteredTests.length)} of{" "}
                      {filteredTests.length} assessments
                    </span>
                    <button
                      type="button"
                      onClick={onLoadMore}
                      className="w-full sm:w-auto px-5 py-2.5 bg-[#FCFDFE] border border-[#B6D2EE] hover:bg-[#E8F1FA] text-[#0F4378] font-extrabold rounded-xl shadow-2xs transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <i className="ti ti-reload"></i> Load 8 More Assessments
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* MOBILE APP-LIKE THUMB ACTION BAR */}
        <div className="sm:hidden fixed bottom-3 inset-x-3 z-[80] flex justify-end pointer-events-none">
          <button
            type="button"
            onClick={onCreateTest}
            className="pointer-events-auto inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl bg-[#185FA5] hover:bg-[#144E8A] text-white font-black text-xs shadow-[0_12px_28px_rgba(24,95,165,0.38)] active:scale-95 transition-all cursor-pointer"
          >
            <i className="ti ti-plus text-base"></i>
            <span>Create Assessment</span>
          </button>
        </div>
      </div>
    </div>
  );
});
ExaminerVaultView.displayName = "ExaminerVaultView";

export default ExaminerVaultView;
