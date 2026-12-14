// src/components/examiner/SubmissionsLedgerView.jsx
"use client";
import { memo, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  evaluateCutoffStatus,
  extractProctorStats,
} from "../../lib/examEngine";
import { getSubmissionIdentityKey } from "../../lib/studioBundleEngine";

function formatDurationCompact(sec) {
  const n = Number(sec);
  if (!Number.isFinite(n) || n <= 0) return null;
  const mins = Math.floor(n / 60);
  const rem = Math.round(n % 60);
  if (mins === 0) return `${rem}s`;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

const SubmissionsLedgerView = memo(function SubmissionsLedgerView({
  selectedTest,
  nowTick,
  isSubsLoading,
  isActionLoading,
  searchQuery,
  subsStatusFilter,
  subsVisibleCount,
  currentUser,
  userRole,
  onSearchChange,
  onStatusFilterChange,
  onShowMore,
  onEvaluate,
  onToggleIndividualPublish,
  onBulkPublish,
  onDeleteSubmission,
  onToggleRankPublish,
  onExportCsv,
  onOpenAnalytics,
  onOpenEditKey,
  onRegradeAll,
  onSaveCutoff,
  onStartDemo,
}) {
  const [sortBy, setSortBy] = useState("score_desc");
  const [expandedKey, setExpandedKey] = useState(null);
  const [selectedKeys, setSelectedKeys] = useState(() => new Set());
  const [showCutoffBar, setShowCutoffBar] = useState(() =>
    Boolean(selectedTest?.passingMode && selectedTest.passingMode !== "none"),
  );

  // What-If Cutoff draft keyed by test ID so switching tests never leaks stale drafts
  const [cutoffDraft, setCutoffDraft] = useState(() => ({
    testId: selectedTest?.id || "",
    mode: selectedTest?.passingMode || "none",
    value:
      selectedTest?.passingValue !== undefined &&
      selectedTest?.passingValue !== null
        ? String(selectedTest.passingValue)
        : "",
  }));

  const savedMode = selectedTest?.passingMode || "none";
  const savedValue =
    selectedTest?.passingValue !== undefined &&
    selectedTest?.passingValue !== null
      ? String(selectedTest.passingValue)
      : "";

  const activeDraft = useMemo(() => {
    if (cutoffDraft.testId === (selectedTest?.id || "")) {
      return cutoffDraft;
    }
    return {
      testId: selectedTest?.id || "",
      mode: savedMode,
      value: savedValue,
    };
  }, [cutoffDraft, selectedTest?.id, savedMode, savedValue]);

  const updateDraft = (patch) => {
    setCutoffDraft({
      testId: selectedTest?.id || "",
      mode: patch.mode !== undefined ? patch.mode : activeDraft.mode,
      value: patch.value !== undefined ? patch.value : activeDraft.value,
    });
  };

  const hasUnsavedCutoff =
    activeDraft.mode !== savedMode ||
    (activeDraft.mode !== "none" &&
      String(activeDraft.value).trim() !== String(savedValue).trim());

  const totalMarks = Number(selectedTest?.totalMarks) || 100;

  const previewTestMeta = useMemo(() => {
    if (!hasUnsavedCutoff) return selectedTest;
    return {
      ...selectedTest,
      passingMode: activeDraft.mode,
      passingValue:
        activeDraft.mode === "none" ? null : activeDraft.value === "" ? null : Number(activeDraft.value),
    };
  }, [selectedTest, hasUnsavedCutoff, activeDraft]);

  // O(S log S) single-pass enrichment, exact competition ranks, cutoff & proctor indexing
  const ledgerModel = useMemo(() => {
    const rawSubs = selectedTest?.submissions;
    const rawList = Array.isArray(rawSubs)
      ? rawSubs.filter(Boolean)
      : Object.entries(rawSubs || {})
          .map(([k, v]) => (v ? { ...v, fbKey: v.fbKey || k } : null))
          .filter(Boolean);

    const isAutoPublished = Boolean(
      selectedTest?.resultVis === "scheduled" &&
        selectedTest?.resultPublishTime &&
        nowTick >= new Date(selectedTest.resultPublishTime).getTime(),
    );

    const isScheduledPending = Boolean(
      selectedTest?.resultVis === "scheduled" &&
        selectedTest?.resultPublishTime &&
        nowTick < new Date(selectedTest.resultPublishTime).getTime(),
    );

    const indexed = [];
    for (let i = 0; i < rawList.length; i++) {
      const s = rawList[i];
      if (!s) continue;

      const scoreNum = Number(s.score) || 0;
      const correct = Number(s.correct) || 0;
      const wrong = Number(s.wrong) || 0;
      const skipped = Number(s.skipped) || 0;
      const attempted = correct + wrong;
      const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
      const pct = Math.max(
        0,
        Math.min(100, Math.round((scoreNum / Math.max(1, totalMarks)) * 100)),
      );
      const isPublished = Boolean(
        s.evaluated ||
          selectedTest?.released ||
          selectedTest?.resultVis === "instant" ||
          isAutoPublished ||
          s.isPublished,
      );
      const proctor = extractProctorStats(s);
      const cutoff = evaluateCutoffStatus(scoreNum, totalMarks, previewTestMeta);

      const submittedMs = s.submittedAt
        ? new Date(s.submittedAt).getTime()
        : s.timestamp
          ? Number(s.timestamp)
          : 0;

      const canonicalKey = getSubmissionIdentityKey(s, String(i));
      indexed.push({
        sub: s,
        targetIdx: i,
        uidKey: canonicalKey,
        subKey: canonicalKey,
        studentKey: s.uid || s.studentKey || null,
        scoreNum,
        correct,
        wrong,
        skipped,
        accuracy,
        pct,
        isPublished,
        proctor,
        cutoff,
        submittedMs: Number.isFinite(submittedMs) ? submittedMs : 0,
        durationStr: formatDurationCompact(s.timeTaken || s.timeSpent || s.durationUsed),
      });
    }

    // Compute exact dense/standard competition ranks cleanly via sorted score table
    const sortedForRank = [...indexed].sort((a, b) => b.scoreNum - a.scoreNum);
    let currentRank = 1;
    for (let i = 0; i < sortedForRank.length; i++) {
      if (i > 0 && sortedForRank[i].scoreNum < sortedForRank[i - 1].scoreNum) {
        currentRank = i + 1;
      }
      sortedForRank[i].rank = currentRank;
    }

    let sumScore = 0;
    let maxScore = indexed.length > 0 ? -Infinity : 0;
    let minScore = indexed.length > 0 ? Infinity : 0;
    let evaluatedCount = 0;
    let pendingCount = 0;
    let flaggedCount = 0;
    let kickedCount = 0;
    let qualifiedCount = 0;
    let disqualifiedCount = 0;

    for (let i = 0; i < indexed.length; i++) {
      const item = indexed[i];
      sumScore += item.scoreNum;
      if (item.scoreNum > maxScore) maxScore = item.scoreNum;
      if (item.scoreNum < minScore) minScore = item.scoreNum;
      if (item.isPublished) evaluatedCount++;
      else pendingCount++;
      if (item.proctor.strikeCount > 0 || item.proctor.isKicked) flaggedCount++;
      if (item.proctor.isKicked) kickedCount++;
      if (item.cutoff) {
        if (item.cutoff.passed) qualifiedCount++;
        else disqualifiedCount++;
      }
    }

    const avgScore =
      indexed.length > 0 ? (sumScore / indexed.length).toFixed(1) : "0";
    const mid = Math.floor(sortedForRank.length / 2);
    const medianScore =
      sortedForRank.length === 0
        ? "0"
        : sortedForRank.length % 2 === 1
          ? String(sortedForRank[mid].scoreNum)
          : (
              (sortedForRank[mid - 1].scoreNum + sortedForRank[mid].scoreNum) /
              2
            ).toFixed(1);

    const hasCutoffRule = Boolean(
      evaluateCutoffStatus(0, totalMarks, previewTestMeta),
    );
    const passRate =
      hasCutoffRule && indexed.length > 0
        ? Math.round((qualifiedCount / indexed.length) * 100)
        : null;

    return {
      items: indexed,
      totalCount: indexed.length,
      avgScore,
      maxScore,
      minScore,
      medianScore,
      evaluatedCount,
      pendingCount,
      flaggedCount,
      kickedCount,
      qualifiedCount,
      disqualifiedCount,
      hasCutoffRule,
      passRate,
      isAutoPublished,
      isScheduledPending,
    };
  }, [selectedTest, nowTick, totalMarks, previewTestMeta]);

  const filteredItems = useMemo(() => {
    const q = (searchQuery || "").trim().toLowerCase();
    const out = [];

    for (let i = 0; i < ledgerModel.items.length; i++) {
      const item = ledgerModel.items[i];
      const s = item.sub;

      if (q) {
        const nameMatch = String(s.name || "").toLowerCase().includes(q);
        const rollMatch = String(s.roll || "").toLowerCase().includes(q);
        const emailMatch = String(s.email || "").toLowerCase().includes(q);
        if (!nameMatch && !rollMatch && !emailMatch) continue;
      }

      if (subsStatusFilter === "evaluated" && !item.isPublished) continue;
      if (subsStatusFilter === "pending" && item.isPublished) continue;
      if (subsStatusFilter === "qualified" && (!item.cutoff || !item.cutoff.passed)) continue;
      if (subsStatusFilter === "disqualified" && (!item.cutoff || item.cutoff.passed)) continue;
      if (
        subsStatusFilter === "flagged" &&
        item.proctor.strikeCount === 0 &&
        !item.proctor.isKicked
      ) {
        continue;
      }

      out.push(item);
    }

    if (sortBy === "score_desc") {
      out.sort((a, b) => b.scoreNum - a.scoreNum || b.accuracy - a.accuracy);
    } else if (sortBy === "score_asc") {
      out.sort((a, b) => a.scoreNum - b.scoreNum || a.accuracy - b.accuracy);
    } else if (sortBy === "flags_desc") {
      out.sort(
        (a, b) =>
          b.proctor.strikeCount - a.proctor.strikeCount ||
          Number(b.proctor.isKicked) - Number(a.proctor.isKicked) ||
          b.scoreNum - a.scoreNum,
      );
    } else if (sortBy === "recent") {
      out.sort((a, b) => b.submittedMs - a.submittedMs || b.targetIdx - a.targetIdx);
    } else if (sortBy === "name_asc") {
      out.sort((a, b) =>
        String(a.sub.name || "").localeCompare(String(b.sub.name || "")),
      );
    }

    return out;
  }, [ledgerModel.items, searchQuery, subsStatusFilter, sortBy]);

  if (!selectedTest) return null;

  if (isSubsLoading && ledgerModel.totalCount === 0) {
    return (
      <div className="bg-[#FCFDFE] rounded-2xl sm:rounded-3xl border border-[#CBD5E1] shadow-2xs py-16 px-4 text-center mt-2">
        <div className="w-11 h-11 border-4 border-[#B6D2EE] border-t-[#185FA5] rounded-full animate-spin mx-auto mb-4" />
        <h4 className="text-base sm:text-lg font-black text-slate-900 mb-1">
          Loading Submissions Ledger...
        </h4>
        <p className="text-xs text-slate-500 font-semibold max-w-sm mx-auto">
          Fetching candidate responses, cutoff metrics, and proctoring logs.
        </p>
      </div>
    );
  }

  if (ledgerModel.totalCount === 0) {
    return (
      <div className="bg-[#FCFDFE] rounded-2xl sm:rounded-3xl border border-[#CBD5E1] shadow-2xs py-16 px-4 text-center mt-2">
        <div className="w-16 h-16 bg-[#EFF3F8] rounded-2xl flex items-center justify-center mx-auto mb-4 border border-[#CBD5E1] text-[#185FA5] text-3xl">
          <i className="ti ti-users"></i>
        </div>
        <h4 className="text-lg font-black text-slate-900 mb-1">
          No Submissions Recorded Yet
        </h4>
        <p className="text-xs text-slate-500 font-medium max-w-sm mx-auto mb-5">
          Candidate papers, scores, and integrity logs will appear here as soon as assessments are submitted.
        </p>
        <button
          type="button"
          onClick={onStartDemo}
          className="px-5 py-2.5 bg-[#185FA5] hover:bg-[#144E8A] text-white font-bold text-xs rounded-xl shadow-md shadow-[#185FA5]/25 transition-all active:scale-95 cursor-pointer inline-flex items-center gap-2"
        >
          <i className="ti ti-device-laptop text-sm"></i>
          <span>Take a Demo Test First</span>
        </button>
      </div>
    );
  }

  const selectionScope = selectedTest?.id || "test";
  const getSelectionToken = (item) => `${selectionScope}:${item.subKey}`;

  const visibleSlice = filteredItems.slice(0, subsVisibleCount);

  const selectedList = [];
  for (let i = 0; i < filteredItems.length; i++) {
    if (selectedKeys.has(getSelectionToken(filteredItems[i]))) {
      selectedList.push(filteredItems[i]);
    }
  }

  const allVisibleSelected =
    visibleSlice.length > 0 &&
    visibleSlice.every((item) => selectedKeys.has(getSelectionToken(item)));

  const toggleSelectItem = (item) => {
    const token = getSelectionToken(item);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(token)) next.delete(token);
      else next.add(token);
      return next;
    });
  };

  const toggleSelectVisible = () => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (let i = 0; i < visibleSlice.length; i++) {
          next.delete(getSelectionToken(visibleSlice[i]));
        }
      } else {
        for (let i = 0; i < visibleSlice.length; i++) {
          next.add(getSelectionToken(visibleSlice[i]));
        }
      }
      return next;
    });
  };

  const handleBulkAction = async (nextPublished) => {
    const targetsSource = selectedList.length > 0 ? selectedList : filteredItems;
    if (targetsSource.length === 0) return;
    await onBulkPublish(targetsSource, nextPublished, selectedList.length === 0 && filteredItems.length === ledgerModel.totalCount);
    setSelectedKeys(new Set());
  };

  const filterPills = [
    { id: "all", label: "All", count: ledgerModel.totalCount },
    { id: "evaluated", label: "Evaluated", count: ledgerModel.evaluatedCount },
    { id: "pending", label: "Pending", count: ledgerModel.pendingCount },
    ...(ledgerModel.hasCutoffRule
      ? [
          { id: "qualified", label: "Qualified", count: ledgerModel.qualifiedCount },
          { id: "disqualified", label: "Disqualified", count: ledgerModel.disqualifiedCount },
        ]
      : []),
    { id: "flagged", label: "Flagged", count: ledgerModel.flaggedCount },
  ];

  const isFilteredExport =
    Boolean(searchQuery.trim()) || subsStatusFilter !== "all";

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4 sm:space-y-5 mb-10"
    >
      {/* 1. EXAMINER SUBMISSIONS COMMAND DECK */}
      <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl sm:rounded-3xl overflow-hidden shadow-[0_8px_28px_-10px_rgba(15,23,42,0.08)]">
        <div className="h-1 w-full bg-gradient-to-r from-[#185FA5] via-sky-500 to-emerald-500" />
        <div className="p-4 sm:p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[#E8F1FA] text-[#185FA5] border border-[#B6D2EE] flex items-center justify-center text-xl shrink-0 shadow-2xs">
              <i className="ti ti-users-group"></i>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-xl font-black text-slate-900 tracking-tight m-0">
                  Submissions Ledger
                </h2>
                <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-[#0F4378] bg-[#E8F1FA] px-2.5 py-0.5 rounded-md border border-[#B6D2EE]">
                  {ledgerModel.totalCount} Candidates
                </span>
                {ledgerModel.hasCutoffRule && (
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                    {hasUnsavedCutoff ? "Preview Cutoff" : "Cutoff"}:{" "}
                    {activeDraft.mode === "percent"
                      ? `${activeDraft.value || 0}%`
                      : `${activeDraft.value || 0}m`}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 font-semibold m-0 mt-0.5">
                Audit candidate sheets, tune passing cutoffs live, review integrity flags & release marks.
              </p>
            </div>
          </div>

          {/* Examiner Equipment Toolbar */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowCutoffBar((v) => !v)}
              className={`px-3 py-2 font-bold text-xs rounded-xl transition-all active:scale-95 whitespace-nowrap border flex items-center gap-1.5 cursor-pointer ${
                showCutoffBar || ledgerModel.hasCutoffRule
                  ? "bg-[#E8F1FA] text-[#0F4378] border-[#B6D2EE]"
                  : "bg-[#EFF3F8] text-slate-700 border-[#CBD5E1] hover:bg-slate-200/70"
              }`}
            >
              <i className="ti ti-adjustments text-sm text-[#185FA5]"></i>
              <span>Cutoff Bar</span>
            </button>

            <button
              type="button"
              onClick={onToggleRankPublish}
              className={`px-3 py-2 font-bold text-xs rounded-xl transition-all active:scale-95 whitespace-nowrap border flex items-center gap-1.5 cursor-pointer ${
                selectedTest.ranksPublished
                  ? "bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100"
                  : "bg-[#EFF3F8] text-slate-700 border-[#CBD5E1] hover:bg-slate-200/70"
              }`}
            >
              <i
                className={`ti ${
                  selectedTest.ranksPublished ? "ti-eye-off" : "ti-medal"
                } text-sm text-amber-600`}
              ></i>
              <span>
                {selectedTest.ranksPublished ? "Hide Ranks" : "Publish Ranks"}
              </span>
            </button>

            <button
              type="button"
              onClick={onRegradeAll}
              disabled={isActionLoading}
              title="Re-evaluate every candidate submission against current Answer Key"
              className="px-3 py-2 bg-[#EFF3F8] hover:bg-amber-50 text-slate-700 hover:text-amber-800 border border-[#CBD5E1] hover:border-amber-300 font-bold text-xs rounded-xl transition-all active:scale-95 whitespace-nowrap flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <i className="ti ti-refresh text-sm text-amber-600"></i>
              <span>Regrade All</span>
            </button>

            <button
              type="button"
              onClick={onOpenEditKey}
              className="px-3 py-2 bg-[#EFF3F8] hover:bg-slate-200/70 text-slate-700 border border-[#CBD5E1] font-bold text-xs rounded-xl transition-all active:scale-95 whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
            >
              <i className="ti ti-key text-sm text-[#185FA5]"></i>
              <span>Key</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onExportCsv(
                  isFilteredExport ? filteredItems.map((x) => x.sub) : null,
                )
              }
              className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs rounded-xl transition-all active:scale-95 whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
            >
              <i className="ti ti-file-spreadsheet text-sm text-emerald-600"></i>
              <span>{isFilteredExport ? "Export Filtered" : "Export CSV"}</span>
            </button>

            <button
              type="button"
              onClick={onOpenAnalytics}
              className="px-3 py-2 bg-[#185FA5] hover:bg-[#144E8A] text-white font-bold text-xs rounded-xl shadow-2xs transition-all active:scale-95 whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
            >
              <i className="ti ti-chart-bar text-sm"></i>
              <span>Analytics</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. SUMMARY TELEMETRY MATRIX (2 cols phone -> 5 cols desktop) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
        <div className="bg-[#FCFDFE] p-3.5 sm:p-4 rounded-2xl border border-[#CBD5E1] shadow-2xs">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1">
            Turned In
          </span>
          <div className="text-lg sm:text-xl font-black text-slate-900 leading-none">
            {ledgerModel.totalCount}
          </div>
          <span className="text-[11px] font-semibold text-slate-500 mt-1.5 inline-block">
            {ledgerModel.evaluatedCount} ready · {ledgerModel.pendingCount} pending
          </span>
        </div>

        <div className="bg-[#FCFDFE] p-3.5 sm:p-4 rounded-2xl border border-[#CBD5E1] shadow-2xs">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1">
            Class Mean
          </span>
          <div className="text-lg sm:text-xl font-black text-[#185FA5] leading-none">
            {ledgerModel.avgScore}{" "}
            <span className="text-xs font-bold text-slate-400">/ {totalMarks}</span>
          </div>
          <span className="text-[11px] font-semibold text-slate-500 mt-1.5 inline-block">
            Median: {ledgerModel.medianScore}m
          </span>
        </div>

        <div className="bg-[#FCFDFE] p-3.5 sm:p-4 rounded-2xl border border-[#CBD5E1] shadow-2xs">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1">
            Score Range
          </span>
          <div className="text-lg sm:text-xl font-black text-slate-900 leading-none">
            {ledgerModel.maxScore}
            <span className="text-xs font-bold text-slate-400 ml-1">top</span>
          </div>
          <span className="text-[11px] font-semibold text-slate-500 mt-1.5 inline-block">
            Lowest: {ledgerModel.minScore} marks
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowCutoffBar(true)}
          className="text-left bg-[#FCFDFE] hover:border-[#185FA5] p-3.5 sm:p-4 rounded-2xl border border-[#CBD5E1] shadow-2xs transition-colors cursor-pointer"
        >
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1">
            Qualification Rate
          </span>
          {ledgerModel.hasCutoffRule ? (
            <>
              <div className="text-lg sm:text-xl font-black text-emerald-600 leading-none">
                {ledgerModel.passRate}%
              </div>
              <span className="text-[11px] font-semibold text-slate-500 mt-1.5 inline-block">
                {ledgerModel.qualifiedCount} Pass · {ledgerModel.disqualifiedCount} Fail
              </span>
            </>
          ) : (
            <>
              <div className="text-sm sm:text-base font-black text-slate-700 leading-none">
                Optional Off
              </div>
              <span className="text-[11px] font-bold text-[#185FA5] mt-1.5 inline-block">
                Tap to test cutoff →
              </span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onStatusFilterChange(subsStatusFilter === "flagged" ? "all" : "flagged");
            onShowMore(true);
          }}
          className={`col-span-2 sm:col-span-1 text-left p-3.5 sm:p-4 rounded-2xl border shadow-2xs transition-colors cursor-pointer ${
            ledgerModel.flaggedCount > 0
              ? "bg-amber-50/60 border-amber-300 hover:bg-amber-50"
              : "bg-[#FCFDFE] border-[#CBD5E1] hover:border-emerald-300"
          }`}
        >
          <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">
            Integrity Shield
          </span>
          <div
            className={`text-lg sm:text-xl font-black leading-none ${
              ledgerModel.flaggedCount > 0 ? "text-amber-700" : "text-emerald-600"
            }`}
          >
            {ledgerModel.flaggedCount}{" "}
            <span className="text-xs font-bold">Flagged</span>
          </div>
          <span className="text-[11px] font-semibold text-slate-600 mt-1.5 inline-block">
            {ledgerModel.kickedCount > 0
              ? `${ledgerModel.kickedCount} auto-submitted`
              : ledgerModel.flaggedCount > 0
                ? "Tap to isolate flags"
                : "All sessions clean"}
          </span>
        </button>
      </div>

      {/* 3. INLINE WHAT-IF QUALIFICATION CUTOFF BAR */}
      {showCutoffBar && (
        <div className="bg-[#FCFDFE] border border-[#B6D2EE] rounded-2xl p-4 sm:p-5 shadow-2xs">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#E8F1FA] text-[#0F4378] border border-[#B6D2EE] text-[10px] font-black uppercase tracking-wider">
                  <i className="ti ti-shield-check text-xs"></i> What-If Cutoff Studio
                </span>
                {hasUnsavedCutoff && (
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                    Unsaved Preview
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 font-semibold m-0">
                Simulate Qualification Pass/Fail live across all {ledgerModel.totalCount} papers before publishing.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex bg-[#EFF3F8] p-1 rounded-xl border border-[#CBD5E1]">
                {[
                  { id: "none", label: "Off" },
                  { id: "marks", label: "Marks" },
                  { id: "percent", label: "Percent %" },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      updateDraft({
                        mode: m.id,
                        value:
                          m.id === "none"
                            ? ""
                            : activeDraft.value || (m.id === "percent" ? "40" : String(Math.round(totalMarks * 0.4))),
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                      activeDraft.mode === m.id
                        ? "bg-[#FCFDFE] text-[#185FA5] shadow-2xs border border-[#CBD5E1]"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {activeDraft.mode !== "none" && (
                <>
                  <div className="flex items-center bg-[#EFF3F8] border border-[#CBD5E1] rounded-xl px-2.5 py-1">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      max={activeDraft.mode === "percent" ? 100 : undefined}
                      value={activeDraft.value}
                      onChange={(e) => updateDraft({ value: e.target.value })}
                      placeholder={activeDraft.mode === "percent" ? "40" : "35"}
                      className="w-16 bg-transparent text-sm font-black text-slate-900 outline-none text-center"
                    />
                    <span className="text-xs font-bold text-slate-500">
                      {activeDraft.mode === "percent" ? "%" : `/ ${totalMarks}`}
                    </span>
                  </div>

                  {/* Quick Percentage Presets */}
                  <div className="hidden sm:flex items-center gap-1">
                    {[33, 40, 50, 60].map((pctPreset) => (
                      <button
                        key={pctPreset}
                        type="button"
                        onClick={() =>
                          updateDraft({
                            mode: "percent",
                            value: String(pctPreset),
                          })
                        }
                        className="px-2 py-1.5 rounded-lg bg-[#EFF3F8] hover:bg-[#E8F1FA] text-slate-700 hover:text-[#185FA5] border border-[#CBD5E1] text-[11px] font-bold cursor-pointer"
                      >
                        {pctPreset}%
                      </button>
                    ))}
                  </div>
                </>
              )}

              {hasUnsavedCutoff && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft({
                        mode: savedMode,
                        value: savedValue,
                      })
                    }
                    disabled={isActionLoading}
                    className="px-3 py-2 rounded-xl bg-[#EFF3F8] hover:bg-slate-200 text-slate-700 font-bold text-xs border border-[#CBD5E1] cursor-pointer"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSaveCutoff(activeDraft.mode, activeDraft.value)
                    }
                    disabled={isActionLoading}
                    className="px-3.5 py-2 rounded-xl bg-[#185FA5] hover:bg-[#144E8A] text-white font-bold text-xs shadow-sm cursor-pointer disabled:opacity-60 flex items-center gap-1.5"
                  >
                    <i className="ti ti-device-floppy text-sm"></i>
                    <span>Apply & Save</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. SEARCH, SORT, FILTER & BULK ACTION BAR */}
      <div className="bg-[#FCFDFE] p-3.5 sm:p-4 rounded-2xl border border-[#CBD5E1] shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center gap-2.5">
          {/* Search Input */}
          <div className="relative flex-1 min-w-0">
            <i className="ti ti-search absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-base pointer-events-none"></i>
            <input
              type="text"
              placeholder="Search candidate name, roll number, or email..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full pl-9 pr-8 py-2.5 bg-[#EFF3F8] border border-[#CBD5E1] rounded-xl text-xs sm:text-sm font-semibold text-slate-900 outline-none focus:border-[#185FA5] focus:bg-[#FCFDFE] transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-sm cursor-pointer"
              >
                <i className="ti ti-x"></i>
              </button>
            )}
          </div>

          {/* Sort Select */}
          <div className="flex items-center gap-2 shrink-0">
            <label
              htmlFor="examiner-subs-sort"
              className="text-[11px] font-black uppercase tracking-wider text-slate-500 hidden sm:inline"
            >
              Sort
            </label>
            <select
              id="examiner-subs-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="w-full md:w-auto px-3 py-2.5 bg-[#EFF3F8] border border-[#CBD5E1] rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-[#185FA5] cursor-pointer"
            >
              <option value="score_desc">Score: High → Low (Rank)</option>
              <option value="score_asc">Score: Low → High</option>
              <option value="flags_desc">Proctor Risk: Most Flags</option>
              <option value="recent">Submission Time: Latest</option>
              <option value="name_asc">Candidate Name (A → Z)</option>
            </select>
          </div>
        </div>

        {/* Segment Filters + Bulk Actions */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1 border-t border-slate-200/70">
          <div className="flex items-center gap-1 bg-[#EFF3F8] p-1 rounded-xl border border-[#CBD5E1] text-[11px] font-bold overflow-x-auto custom-scrollbar">
            {filterPills.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onStatusFilterChange(tab.id)}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  subsStatusFilter === tab.id
                    ? "bg-[#FCFDFE] text-[#185FA5] shadow-2xs border border-[#CBD5E1] font-black"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] ${
                    subsStatusFilter === tab.id
                      ? "bg-[#E8F1FA] text-[#0F4378] font-black"
                      : "bg-white/80 text-slate-500"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          {/* Bulk Examiner Publish Controls */}
          {filteredItems.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={toggleSelectVisible}
                className="px-2.5 py-1.5 rounded-xl bg-[#EFF3F8] hover:bg-slate-200/70 text-slate-700 border border-[#CBD5E1] text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <i
                  className={`ti ${
                    allVisibleSelected ? "ti-square-check-filled text-[#185FA5]" : "ti-square"
                  } text-sm`}
                ></i>
                <span>
                  {selectedList.length > 0
                    ? `${selectedList.length} Selected`
                    : "Select Visible"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleBulkAction(true)}
                disabled={isActionLoading}
                className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <i className="ti ti-eye text-sm text-emerald-600"></i>
                <span>
                  {selectedList.length > 0
                    ? `Publish (${selectedList.length})`
                    : `Publish ${isFilteredExport ? "Filtered" : "All"}`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleBulkAction(false)}
                disabled={isActionLoading}
                className="px-3 py-1.5 rounded-xl bg-[#EFF3F8] hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-[#CBD5E1] hover:border-rose-200 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <i className="ti ti-eye-off text-sm"></i>
                <span>
                  {selectedList.length > 0
                    ? `Hide (${selectedList.length})`
                    : "Hide Results"}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 5. CANDIDATE SUBMISSIONS CARDS */}
      {filteredItems.length === 0 ? (
        <div className="bg-[#FCFDFE] text-center py-12 px-4 rounded-2xl border border-[#CBD5E1] shadow-2xs">
          <div className="w-12 h-12 bg-[#EFF3F8] rounded-xl flex items-center justify-center mx-auto mb-3 text-slate-400 text-xl border border-[#CBD5E1]">
            <i className="ti ti-search"></i>
          </div>
          <h4 className="text-sm font-black text-slate-800 mb-1">
            No Matching Candidates Found
          </h4>
          <p className="text-xs text-slate-500 font-medium mb-3">
            Try clearing your search query or switching filter tabs.
          </p>
          <button
            type="button"
            onClick={() => {
              onSearchChange("");
              onStatusFilterChange("all");
            }}
            className="px-4 py-2 rounded-xl bg-[#EFF3F8] hover:bg-[#E8F1FA] text-[#185FA5] font-bold text-xs border border-[#CBD5E1] cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleSlice.map((item) => {
            const s = item.sub;
            const isSelected = selectedKeys.has(getSelectionToken(item));
            const isExpanded = expandedKey === item.uidKey;
            const rankBadgeStyle =
              item.rank === 1
                ? "bg-amber-100 text-amber-800 border-amber-300"
                : item.rank === 2
                  ? "bg-slate-200 text-slate-800 border-slate-300"
                  : item.rank === 3
                    ? "bg-orange-100 text-orange-800 border-orange-300"
                    : "bg-[#EFF3F8] text-slate-600 border-[#CBD5E1]";

            const progressTone = item.cutoff
              ? item.cutoff.passed
                ? "bg-emerald-500"
                : "bg-rose-500"
              : item.pct >= 60
                ? "bg-emerald-500"
                : item.pct >= 35
                  ? "bg-[#185FA5]"
                  : "bg-amber-500";

            const canDelete =
              userRole === "admin" ||
              selectedTest?.creatorUid === currentUser?.uid ||
              selectedTest?.uid === currentUser?.uid ||
              Boolean(
                selectedTest?.email &&
                  currentUser?.email &&
                  selectedTest.email === currentUser.email,
              ) ||
              s.uid === currentUser?.uid ||
              Boolean(
                s.email && currentUser?.email && s.email === currentUser.email,
              );

            return (
              <div
                key={item.uidKey}
                className={`bg-[#FCFDFE] rounded-2xl border transition-all duration-200 shadow-2xs ${
                  isSelected
                    ? "border-[#185FA5] ring-2 ring-[#185FA5]/15"
                    : "border-[#CBD5E1] hover:border-[#94A3B8]"
                }`}
              >
                <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Left: Checkbox + Rank + Avatar + Candidate Meta */}
                  <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => toggleSelectItem(item)}
                      aria-label={`Select ${s.name || "candidate"}`}
                      className="mt-1 sm:mt-0 w-5 h-5 rounded-md flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <i
                        className={`ti ${
                          isSelected
                            ? "ti-square-check-filled text-[#185FA5]"
                            : "ti-square text-slate-400 hover:text-slate-600"
                        } text-lg`}
                      ></i>
                    </button>

                    <div
                      className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center font-black text-xs shrink-0 ${rankBadgeStyle}`}
                      title={`Rank #${item.rank}`}
                    >
                      #{item.rank}
                    </div>

                    <div className="w-10 h-10 rounded-xl bg-[#E8F1FA] border border-[#B6D2EE] flex items-center justify-center font-black text-[#185FA5] text-base shrink-0">
                      {(s.name || "S").charAt(0).toUpperCase()}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-extrabold text-sm sm:text-base text-slate-900 truncate">
                          {s.name || "Candidate"}
                        </span>

                        {item.cutoff && (
                          <span
                            className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                              item.cutoff.passed
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                : "bg-rose-50 text-rose-800 border-rose-200"
                            }`}
                          >
                            {item.cutoff.label}
                            {hasUnsavedCutoff ? "*" : ""}
                          </span>
                        )}

                        {item.proctor.strikeCount > 0 || item.proctor.isKicked ? (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedKey(isExpanded ? null : item.uidKey)
                            }
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-black cursor-pointer"
                            title="Inspect proctoring flags"
                          >
                            <i className="ti ti-alert-triangle text-xs"></i>
                            <span>
                              {item.proctor.isKicked
                                ? `Locked (${item.proctor.strikeCount})`
                                : `${item.proctor.strikeCount} Flag${item.proctor.strikeCount === 1 ? "" : "s"}`}
                            </span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedKey(isExpanded ? null : item.uidKey)
                            }
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EFF3F8] hover:bg-slate-200/70 text-slate-600 border border-[#CBD5E1] text-[10px] font-bold cursor-pointer"
                            title="Toggle quick response breakdown"
                          >
                            <i className="ti ti-shield-check text-xs text-emerald-600"></i>
                            <span>Breakdown</span>
                          </button>
                        )}
                      </div>

                      <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-2 flex-wrap mt-1">
                        <span className="inline-flex items-center gap-1 bg-[#EFF3F8] text-slate-700 px-1.5 py-0.5 rounded border border-[#CBD5E1]/70 text-[10px] font-bold">
                          <i className="ti ti-id text-xs"></i>
                          {s.roll || "N/A"}
                        </span>
                        <span>
                          ✓ {item.correct} · ✕ {item.wrong} · ○ {item.skipped} ({item.accuracy}% acc)
                        </span>
                        {item.durationStr && (
                          <span className="inline-flex items-center gap-0.5 text-slate-500">
                            <i className="ti ti-clock text-xs"></i>
                            {item.durationStr}
                          </span>
                        )}
                        {s.submittedAt && (
                          <span className="text-slate-400">
                            {new Date(s.submittedAt).toLocaleDateString([], {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Score Bar + Status + Action Buttons */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-3 sm:gap-4 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-200/70 shrink-0">
                    <div className="min-w-[130px] text-left sm:text-right">
                      {item.isPublished ? (
                        <div>
                          <div className="flex items-baseline sm:justify-end gap-1.5 mb-1">
                            <span className="text-base sm:text-lg font-black text-slate-900 leading-none">
                              {item.scoreNum}
                            </span>
                            <span className="text-[11px] font-bold text-slate-400">
                              / {totalMarks} ({item.pct}%)
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-[#EFF3F8] overflow-hidden mb-1">
                            <div
                              className={`h-full rounded-full ${progressTone}`}
                              style={{ width: `${item.pct}%` }}
                            />
                          </div>
                          <div className="text-[9px] font-extrabold text-emerald-700 uppercase tracking-widest inline-flex items-center gap-1">
                            <i className="ti ti-check"></i>
                            <span>
                              {s.evaluated
                                ? "Evaluated"
                                : ledgerModel.isAutoPublished
                                  ? "Auto-Published"
                                  : "Published"}
                            </span>
                          </div>
                        </div>
                      ) : ledgerModel.isScheduledPending ? (
                        <div>
                          <div className="flex items-baseline sm:justify-end gap-1.5 mb-1">
                            <span className="text-sm font-black text-slate-800">
                              {item.scoreNum} / {totalMarks}
                            </span>
                          </div>
                          <span className="text-[10px] font-black bg-[#E8F1FA] text-[#185FA5] px-2 py-0.5 rounded border border-[#B6D2EE] inline-flex items-center gap-1">
                            <i className="ti ti-clock-play"></i>
                            {new Date(
                              selectedTest.resultPublishTime,
                            ).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      ) : (
                        <div>
                          <div className="flex items-baseline sm:justify-end gap-1.5 mb-1">
                            <span className="text-base font-black text-slate-900 leading-none">
                              {item.scoreNum}
                            </span>
                            <span className="text-[11px] font-bold text-slate-400">
                              / {totalMarks}
                            </span>
                          </div>
                          <span className="text-[9px] font-black bg-amber-50 text-amber-800 px-2 py-0.5 rounded border border-amber-200 uppercase tracking-widest inline-flex items-center gap-1">
                            <i className="ti ti-lock"></i> Hidden from Student
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEvaluate(s, item.targetIdx, item.subKey)}
                        className="px-3.5 py-2 sm:px-4 sm:py-2.5 bg-[#185FA5] hover:bg-[#144E8A] text-white font-bold text-xs rounded-xl shadow-sm active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer"
                      >
                        <i className="ti ti-microscope text-sm"></i>
                        <span>Evaluate</span>
                      </button>

                      {selectedTest.resultVis === "manual" &&
                        !selectedTest.released && (
                          <button
                            type="button"
                            onClick={() =>
                              onToggleIndividualPublish(
                                item.targetIdx,
                                s.isPublished,
                                item.subKey,
                              )
                            }
                            disabled={isActionLoading}
                            title={
                              s.isPublished
                                ? "Hide Result from Student"
                                : "Publish Result Individually"
                            }
                            className={`w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-xl border transition-all active:scale-95 cursor-pointer ${
                              s.isPublished
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                                : "bg-[#EFF3F8] text-slate-500 border-[#CBD5E1] hover:bg-slate-200/70 hover:text-slate-800"
                            }`}
                          >
                            <i
                              className={`ti ${
                                s.isPublished ? "ti-eye" : "ti-eye-off"
                              } text-base`}
                            ></i>
                          </button>
                        )}

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() =>
                            onDeleteSubmission(
                              item.targetIdx,
                              s.name,
                              item.subKey,
                            )
                          }
                          title="Delete Submission"
                          className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-xl bg-[#FCFDFE] text-rose-600 border border-rose-200 hover:bg-rose-50 transition-all active:scale-95 cursor-pointer"
                        >
                          <i className="ti ti-trash text-base"></i>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Expandable In-Card Proctor & Quick Audit Drawer */}
                {isExpanded && (
                  <div className="px-4 sm:px-5 pb-4 pt-3 bg-[#EFF3F8]/80 border-t border-[#CBD5E1] rounded-b-2xl space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-extrabold text-slate-800">
                        Quick Breakdown · Accuracy {item.accuracy}% · Net{" "}
                        {item.scoreNum}/{totalMarks}
                      </span>
                      {s.evaluatedBy && (
                        <span className="text-[11px] font-bold text-[#0F4378] bg-[#E8F1FA] px-2 py-0.5 rounded border border-[#B6D2EE]">
                          Audited by {s.evaluatedBy}
                        </span>
                      )}
                    </div>

                    {item.proctor.logs.length > 0 ? (
                      <div className="bg-[#FCFDFE] border border-amber-200 rounded-xl p-3 space-y-1.5">
                        <div className="text-[10px] font-black uppercase tracking-wider text-amber-800">
                          Proctoring Event Trail ({item.proctor.logs.length})
                        </div>
                        <div className="max-h-32 overflow-y-auto space-y-1 text-xs text-slate-700 font-medium">
                          {item.proctor.logs.map((logItem, lIdx) => {
                            const text =
                              typeof logItem === "string"
                                ? logItem
                                : `${logItem?.reason || logItem?.msg || logItem?.event || "Warning"}${
                                    logItem?.time ? ` (${logItem.time})` : ""
                                  }`;
                            return (
                              <div key={lIdx} className="flex items-start gap-2">
                                <span className="text-amber-600 font-black">•</span>
                                <span>{text}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                        <i className="ti ti-shield-check text-sm"></i>
                        <span>Zero anti-cheat or tab-switch violations recorded.</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {filteredItems.length > subsVisibleCount && (
            <div className="pt-3 text-center">
              <button
                type="button"
                onClick={() => onShowMore(false)}
                className="px-6 py-2.5 bg-[#FCFDFE] hover:bg-[#E8F1FA] text-[#185FA5] border border-[#CBD5E1] hover:border-[#B6D2EE] rounded-xl text-xs font-extrabold shadow-2xs transition-all active:scale-95 inline-flex items-center gap-2 cursor-pointer"
              >
                <i className="ti ti-chevron-down text-sm"></i>
                <span>
                  Load More Candidates ({Math.min(subsVisibleCount, filteredItems.length)} of{" "}
                  {filteredItems.length})
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
});

export default SubmissionsLedgerView;
