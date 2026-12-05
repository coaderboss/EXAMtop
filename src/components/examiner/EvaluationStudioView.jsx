// src/components/examiner/EvaluationStudioView.jsx
"use client";
import { memo, useMemo } from "react";
import { motion } from "framer-motion";
import SmilesViewer from "../SmilesViewer";
import StaticMath from "../student/StaticMath";
import { sanitizeSvg } from "../../lib/sanitizeSvg";
import {
  evaluateCutoffStatus,
  extractProctorStats,
} from "../../lib/examEngine";
import {
  isSafeHttpUrl,
  isSafeImageDataUrl,
} from "../../lib/securityValidators";

function formatQTime(seconds) {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n <= 0) return "00s";
  const m = Math.floor(n / 60);
  const s = Math.round(n % 60);
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function getQuestionTypeLabel(type) {
  return (
    {
      mcq: "Single Correct",
      msq: "Multi Correct",
      integer: "Integer Type",
      subjective: "Subjective",
    }[type] || type
  );
}

function resolveSafeFigureUrl(raw) {
  if (!raw || typeof raw !== "string") return "";
  return isSafeHttpUrl(raw) || isSafeImageDataUrl(raw) ? raw : "";
}

const AUDIT_PRESETS = [
  "Awarded partial step-marking credit",
  "Answer key tolerance / ambiguity adjustment",
  "Manual subjective answer verification",
  "Bonus marks for defective question",
];

const STATUS_STYLES = {
  correct: {
    border: "border-emerald-200",
    header: "bg-emerald-50/90",
    text: "text-emerald-800",
    icon: "ti-circle-check",
  },
  wrong: {
    border: "border-rose-200",
    header: "bg-rose-50/90",
    text: "text-rose-800",
    icon: "ti-circle-x",
  },
  partial: {
    border: "border-amber-200",
    header: "bg-amber-50/90",
    text: "text-amber-800",
    icon: "ti-adjustments-alt",
  },
  evaluated: {
    border: "border-[#B6D2EE]",
    header: "bg-[#E8F1FA]",
    text: "text-[#0F4378]",
    icon: "ti-pencil",
  },
  submitted: {
    border: "border-[#B6D2EE]",
    header: "bg-[#E8F1FA]",
    text: "text-[#0F4378]",
    icon: "ti-file-search",
  },
  extra_optional_ignored: {
    border: "border-[#CBD5E1]",
    header: "bg-[#EFF3F8]",
    text: "text-slate-600",
    icon: "ti-ban",
  },
  skipped: {
    border: "border-[#CBD5E1]",
    header: "bg-[#EFF3F8]",
    text: "text-slate-700",
    icon: "ti-minus",
  },
};

const EvaluationStudioView = memo(function EvaluationStudioView({
  evaluateSub,
  evalOverrides,
  evalFilter,
  evalSectionFilter,
  auditReason,
  modalType,
  isActionLoading,
  totalCandidates,
  canPrevCandidate,
  canNextCandidate,
  onBack,
  onNavigateCandidate,
  onChangeEvalFilter,
  onChangeEvalSection,
  onOverrideChange,
  onDiscardOverrides,
  onOpenAuditModal,
  onCloseAuditModal,
  onAuditReasonChange,
  onSaveEvaluation,
}) {
  const test = evaluateSub?.test;
  const sub = evaluateSub?.sub;
  const totalMarks = Number(test?.totalMarks) || 100;

  // Single-pass O(Q) model: details normalization, section breakdown, counts, overrides & time spent
  const evalModel = useMemo(() => {
    const details = Array.isArray(sub?.details) ? sub.details : [];
    const questions = Array.isArray(test?.questions) ? test.questions : [];
    const sectionsList = Array.isArray(test?.sections) ? test.sections : [];
    const timeMap = sub?.timeSpentPerQuestion || null;

    const secStatsMap = new Map();
    if (sectionsList.length === 0) {
      secStatsMap.set("General Paper", { name: "General Paper", earned: 0, total: 0 });
    } else {
      for (let i = 0; i < sectionsList.length; i++) {
        const sName = sectionsList[i];
        secStatsMap.set(sName, { name: sName, earned: 0, total: 0 });
      }
    }

    const items = [];
    let deltaScore = 0;
    let pendingOverrideCount = 0;
    let totalTrackedSecs = 0;
    let filteredSecs = 0;

    let countAll = 0;
    let countCorrect = 0;
    let countWrong = 0;
    let countSkipped = 0;
    let countEdited = 0;

    for (let idx = 0; idx < details.length; idx++) {
      const d = details[idx];
      if (!d) continue;
      const origIdx = d.q?.index !== undefined ? d.q.index : idx;
      const masterQ = questions[origIdx];
      const q = masterQ || d.q || {};
      const sec =
        masterQ?.section ||
        d.q?.section ||
        sectionsList[0] ||
        "General Paper";

      const baseEarned = Number(d.earned || 0);
      const hasOverride =
        evalOverrides[origIdx] !== undefined && evalOverrides[origIdx] !== "";
      const overrideVal = hasOverride ? Number(evalOverrides[origIdx]) : baseEarned;
      const effectiveEarned = Number.isFinite(overrideVal) ? overrideVal : baseEarned;
      const isModified = hasOverride && effectiveEarned !== baseEarned;

      if (isModified) {
        deltaScore += effectiveEarned - baseEarned;
        pendingOverrideCount++;
      }

      if (!secStatsMap.has(sec)) {
        secStatsMap.set(sec, { name: sec, earned: 0, total: 0 });
      }
      const secBucket = secStatsMap.get(sec);
      secBucket.total += Number(masterQ?.marks || d.q?.marks || 0);
      secBucket.earned += effectiveEarned;

      let qSecs = 0;
      if (timeMap) {
        qSecs = Number(
          timeMap[origIdx] !== undefined ? timeMap[origIdx] : timeMap[idx] || 0,
        );
        if (!Number.isFinite(qSecs) || qSecs < 0) qSecs = 0;
      }
      totalTrackedSecs += qSecs;

      const secMatch =
        evalSectionFilter === "all_sections" || sec === evalSectionFilter;
      if (secMatch) {
        filteredSecs += qSecs;
        countAll++;
        if (d.status === "correct" || d.status === "partial") countCorrect++;
        else if (d.status === "wrong") countWrong++;
        else if (
          d.status === "skipped" ||
          d.status === "submitted" ||
          d.status === "evaluated" ||
          d.status === "extra_optional_ignored"
        ) {
          countSkipped++;
        }
        if (isModified) countEdited++;
      }

      items.push({
        d,
        origIdx,
        q,
        sec,
        qSecs,
        baseEarned,
        effectiveEarned,
        isModified,
        secMatch,
      });
    }

    const baseScore = Number(sub?.score || 0);
    const projectedScore = Number((baseScore + deltaScore).toFixed(2));
    const projectedPct = Math.max(
      0,
      Math.min(100, Math.round((projectedScore / Math.max(1, totalMarks)) * 100)),
    );

    const proctor = extractProctorStats(sub);
    const parsedLogs = proctor.logs.map((log) => {
      if (typeof log === "string") {
        try {
          const parsed = JSON.parse(log);
          return {
            reason: parsed.reason || parsed.event || log,
            time: parsed.time || "",
          };
        } catch {
          return { reason: log, time: "" };
        }
      }
      return {
        reason: log?.reason || log?.msg || log?.event || "Alert Recorded",
        time: log?.time || "",
      };
    });

    return {
      items,
      sectionBreakdown: Array.from(secStatsMap.values()),
      baseScore,
      deltaScore: Number(deltaScore.toFixed(2)),
      projectedScore,
      projectedPct,
      pendingOverrideCount,
      cutoff: evaluateCutoffStatus(projectedScore, totalMarks, test),
      proctor,
      parsedLogs,
      totalTrackedSecs,
      filteredSecs,
      counts: {
        all: countAll,
        correct: countCorrect,
        wrong: countWrong,
        skipped: countSkipped,
        edited: countEdited,
      },
    };
  }, [sub, test, totalMarks, evalOverrides, evalSectionFilter]);

  const visibleItems = useMemo(() => {
    const out = [];
    for (let i = 0; i < evalModel.items.length; i++) {
      const item = evalModel.items[i];
      if (!item.secMatch) continue;
      if (evalFilter === "edited" && !item.isModified) continue;
      if (
        evalFilter !== "all" &&
        evalFilter !== "edited" &&
        item.d.status !== evalFilter &&
        !(
          evalFilter === "skipped" &&
          (item.d.status === "submitted" ||
            item.d.status === "evaluated" ||
            item.d.status === "extra_optional_ignored")
        )
      ) {
        continue;
      }
      out.push(item);
    }
    return out;
  }, [evalModel.items, evalFilter]);

  if (!evaluateSub || !test || !sub) return null;

  const qCount = Math.max(1, test.questions?.length || evalModel.items.length || 1);
  const displayTimeStr =
    evalModel.filteredSecs > 0
      ? formatQTime(evalModel.filteredSecs)
      : sub.timeTaken || "N/A";

  const scrollToQuestion = (origIdx) => {
    const el = document.getElementById(`eval-q-${origIdx}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#EAEFF5] text-[#0F172A]">
      <div className="w-full max-w-[1360px] mx-auto px-3.5 sm:px-6 md:px-8 py-4 sm:py-6 pb-28 sm:pb-24">
        {/* 1. STICKY EVALUATION STUDIO NAVBAR */}
        <div className="sticky top-2 z-30 bg-[#FCFDFE]/95 backdrop-blur-md p-3 sm:p-4 rounded-2xl border border-[#CBD5E1] shadow-[0_8px_24px_-8px_rgba(15,23,42,0.12)] mb-4 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="group flex items-center gap-1.5 px-3 py-2 bg-[#EFF3F8] hover:bg-slate-200/80 text-slate-800 font-bold rounded-xl border border-[#CBD5E1] transition-all active:scale-95 text-xs sm:text-sm cursor-pointer"
            >
              <i className="ti ti-arrow-left text-base text-slate-500 group-hover:text-[#185FA5] group-hover:-translate-x-0.5 transition-all"></i>
              <span>Back to Ledger</span>
            </button>

            {totalCandidates > 1 && (
              <div className="flex items-center bg-[#EFF3F8] border border-[#CBD5E1] rounded-xl p-0.5">
                <button
                  type="button"
                  disabled={!canPrevCandidate || isActionLoading}
                  onClick={() => onNavigateCandidate(-1)}
                  title="Previous Candidate"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-700 hover:bg-[#FCFDFE] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1"
                >
                  <i className="ti ti-chevron-left text-sm"></i>
                  <span className="hidden sm:inline">Prev</span>
                </button>
                <span className="px-2 text-[11px] font-black text-slate-600 tabular-nums">
                  {(evaluateSub.sIdx || 0) + 1} / {totalCandidates}
                </span>
                <button
                  type="button"
                  disabled={!canNextCandidate || isActionLoading}
                  onClick={() => onNavigateCandidate(1)}
                  title="Next Candidate"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-700 hover:bg-[#FCFDFE] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1"
                >
                  <span className="hidden sm:inline">Next</span>
                  <i className="ti ti-chevron-right text-sm"></i>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {evalModel.pendingOverrideCount > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-300 text-xs font-black">
                <i className="ti ti-wand text-sm text-amber-600"></i>
                <span>
                  {evalModel.pendingOverrideCount} Edited (
                  {evalModel.deltaScore >= 0 ? "+" : ""}
                  {evalModel.deltaScore}m)
                </span>
              </span>
            )}

            <button
              type="button"
              onClick={onOpenAuditModal}
              className="flex items-center gap-1.5 px-4 py-2 sm:px-5 sm:py-2.5 bg-[#185FA5] hover:bg-[#144E8A] text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-md shadow-[#185FA5]/20 transition-all active:scale-95 cursor-pointer"
            >
              <i className="ti ti-device-floppy text-base"></i>
              <span>
                Audit &amp; Save
                {evalModel.pendingOverrideCount > 0
                  ? ` (${evalModel.pendingOverrideCount})`
                  : ""}
              </span>
            </button>
          </div>
        </div>

        {/* 2. CANDIDATE EVALUATION HERO CARD (Layered Light Ceramic Design) */}
        <div className="bg-[#FCFDFE] rounded-2xl sm:rounded-3xl border border-[#CBD5E1] shadow-[0_8px_28px_-10px_rgba(15,23,42,0.08)] mb-4 overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-[#185FA5] via-sky-500 to-emerald-500" />
          <div className="p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#E8F1FA] text-[#185FA5] border border-[#B6D2EE] flex items-center justify-center font-black text-xl shrink-0">
                {(sub.name || "C").charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#0F4378] bg-[#E8F1FA] px-2 py-0.5 rounded border border-[#B6D2EE]">
                    {test.title}
                  </span>
                  {evalModel.cutoff && (
                    <span
                      className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded border ${
                        evalModel.cutoff.passed
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-rose-50 text-rose-800 border-rose-200"
                      }`}
                    >
                      {evalModel.cutoff.label}
                    </span>
                  )}
                </div>
                <h2 className="text-lg sm:text-2xl font-black text-slate-900 leading-tight truncate m-0">
                  {sub.name || "Candidate"}
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 mt-1">
                  {sub.roll && (
                    <span className="bg-[#EFF3F8] text-slate-700 px-2 py-0.5 rounded-md border border-[#CBD5E1] font-bold">
                      Roll: {sub.roll}
                    </span>
                  )}
                  {sub.time && (
                    <span className="inline-flex items-center gap-1 bg-[#EFF3F8] text-slate-600 px-2 py-0.5 rounded-md border border-[#CBD5E1]">
                      <i className="ti ti-clock text-xs"></i>
                      {sub.time}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Right Telemetry Well */}
            <div className="flex items-center justify-between sm:justify-end gap-3 bg-[#EFF3F8] border border-[#CBD5E1] rounded-2xl p-3 sm:px-5 sm:py-3.5 shrink-0">
              <div>
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-0.5">
                  {evalModel.pendingOverrideCount > 0
                    ? "Projected Score"
                    : "Total Score"}
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl sm:text-3xl font-black text-slate-900 tabular-nums leading-none">
                    {evalModel.projectedScore}
                  </span>
                  <span className="text-xs font-bold text-slate-500">
                    / {totalMarks}
                  </span>
                  {evalModel.pendingOverrideCount > 0 && (
                    <span
                      className={`text-[11px] font-black px-1.5 py-0.5 rounded ${
                        evalModel.deltaScore >= 0
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      {evalModel.deltaScore >= 0 ? "+" : ""}
                      {evalModel.deltaScore}
                    </span>
                  )}
                </div>
              </div>

              <div className="w-14 h-14 rounded-2xl bg-[#FCFDFE] border-2 border-[#B6D2EE] flex flex-col items-center justify-center shrink-0 shadow-2xs">
                <span className="text-sm font-black text-[#185FA5] leading-none">
                  {evalModel.projectedPct}%
                </span>
                <span className="text-[9px] font-bold text-slate-400 uppercase mt-0.5">
                  Score
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 3. PERFORMANCE BAR & SECTION BREAKDOWN */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div className="bg-[#FCFDFE] p-4 sm:p-5 rounded-2xl border border-[#CBD5E1] shadow-2xs flex flex-col justify-center">
            <div className="flex items-center justify-between mb-3.5">
              <h3 className="text-[11px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 m-0">
                <i className="ti ti-chart-bar text-[#185FA5] text-sm"></i>
                Performance Split
              </h3>
              <span className="text-[11px] font-bold text-slate-600 bg-[#EFF3F8] border border-[#CBD5E1] px-2 py-0.5 rounded-md">
                {test.questions?.length || 0} Questions
              </span>
            </div>

            <div className="flex h-3 rounded-full overflow-hidden mb-3.5 bg-[#EFF3F8] border border-[#CBD5E1]/70">
              <div
                style={{ width: `${((sub.correct || 0) / qCount) * 100}%` }}
                className="bg-emerald-500"
              />
              <div
                style={{ width: `${((sub.wrong || 0) / qCount) * 100}%` }}
                className="bg-rose-500"
              />
              <div
                style={{ width: `${((sub.skipped || 0) / qCount) * 100}%` }}
                className="bg-slate-300"
              />
            </div>

            <div className="flex justify-between items-center text-xs font-extrabold">
              <span className="flex items-center gap-1.5 text-emerald-700">
                <span className="w-2.5 h-2.5 bg-emerald-500 rounded-full" />
                {sub.correct || 0} Correct
              </span>
              <span className="flex items-center gap-1.5 text-rose-700">
                <span className="w-2.5 h-2.5 bg-rose-500 rounded-full" />
                {sub.wrong || 0} Wrong
              </span>
              <span className="flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-2.5 bg-slate-300 rounded-full" />
                {sub.skipped || 0} Skipped
              </span>
            </div>
          </div>

          <div className="bg-[#FCFDFE] p-4 sm:p-5 rounded-2xl border border-[#CBD5E1] shadow-2xs flex flex-col">
            <h3 className="text-[11px] font-black text-slate-500 uppercase tracking-widest mb-3 flex items-center gap-1.5 m-0">
              <i className="ti ti-category text-[#185FA5] text-sm"></i>
              Section-Wise Score
            </h3>
            <div className="flex-1 flex flex-col gap-1.5 overflow-y-auto max-h-[104px] custom-scrollbar pr-1">
              {evalModel.sectionBreakdown.map((sec) => {
                const pct =
                  sec.total > 0
                    ? Math.round((sec.earned / sec.total) * 100)
                    : 0;
                return (
                  <div
                    key={sec.name}
                    className="flex items-center justify-between py-1.5 px-2.5 rounded-xl bg-[#EFF3F8] border border-[#CBD5E1]/70"
                  >
                    <div className="font-bold text-xs text-slate-800 truncate mr-2 flex items-center gap-1.5">
                      <i className="ti ti-folder text-[#185FA5] text-sm"></i>
                      {sec.name}
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <div className="text-xs font-black text-slate-900 tabular-nums">
                        {Number(sec.earned.toFixed(2))}{" "}
                        <span className="text-[10px] font-bold text-slate-500">
                          / {sec.total}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-black px-1.5 py-0.5 rounded w-10 text-center ${
                          pct >= 75
                            ? "bg-emerald-100 text-emerald-800"
                            : pct >= 40
                              ? "bg-amber-100 text-amber-800"
                              : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {pct}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* 4. SMART PROCTORING SHUTTER */}
        <details
          className={`group rounded-2xl border shadow-2xs overflow-hidden mb-5 ${
            evalModel.proctor.isClean
              ? "bg-[#FCFDFE] border-emerald-200"
              : evalModel.proctor.isKicked
                ? "bg-rose-50/60 border-rose-300"
                : "bg-amber-50/60 border-amber-300"
          }`}
        >
          <summary className="cursor-pointer p-3.5 sm:p-4 flex items-center justify-between select-none hover:bg-black/[0.02] transition-colors list-none [&::-webkit-details-marker]:hidden">
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
              <div className="flex items-center gap-1.5 text-slate-800 font-bold text-xs bg-[#EFF3F8] px-3 py-1.5 rounded-xl border border-[#CBD5E1] shrink-0">
                <i className="ti ti-clock text-[#185FA5]"></i>
                <span>
                  {evalSectionFilter === "all_sections"
                    ? "Total Time: "
                    : "Section Time: "}
                  {displayTimeStr}
                </span>
              </div>
              <div
                className={`flex items-center gap-1.5 font-black text-xs sm:text-sm ${
                  evalModel.proctor.isClean
                    ? "text-emerald-700"
                    : evalModel.proctor.isKicked
                      ? "text-rose-700"
                      : "text-amber-800"
                }`}
              >
                <i
                  className={`ti ${
                    evalModel.proctor.isClean
                      ? "ti-shield-check"
                      : evalModel.proctor.isKicked
                        ? "ti-ban"
                        : "ti-alert-triangle"
                  } text-base`}
                ></i>
                <span>
                  {evalModel.proctor.isClean
                    ? "Clean Session (0 Proctor Strikes)"
                    : evalModel.proctor.isKicked
                      ? `AUTO-LOCKED / SUBMITTED (${evalModel.proctor.strikeCount} Flags)`
                      : `${evalModel.proctor.strikeCount} Proctoring Warning(s)`}
                </span>
              </div>
            </div>

            <div className="w-8 h-8 rounded-full bg-[#FCFDFE] border border-[#CBD5E1] flex items-center justify-center text-slate-600 transition-transform group-open:rotate-180 shrink-0">
              <i className="ti ti-chevron-down"></i>
            </div>
          </summary>

          <div className="p-4 border-t border-[#CBD5E1] bg-[#FCFDFE]">
            {evalModel.proctor.isClean ? (
              <div className="text-xs font-bold text-emerald-700 flex items-center gap-2">
                <i className="ti ti-check bg-emerald-100 p-1 rounded-full"></i>
                No tab-switching or anti-cheat violations were triggered.
              </div>
            ) : (
              <div className="max-h-36 overflow-y-auto custom-scrollbar space-y-1.5 pr-1">
                {evalModel.parsedLogs.map((log, idx) => (
                  <div
                    key={idx}
                    className="text-xs font-bold text-slate-700 flex items-start gap-2 bg-[#EFF3F8] p-2 rounded-xl border border-[#CBD5E1]"
                  >
                    <span className="bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded text-[10px] font-black shrink-0">
                      #{idx + 1}
                    </span>
                    <span className="flex-1 break-words">{log.reason}</span>
                    {log.time && (
                      <span className="shrink-0 px-2 py-0.5 bg-[#FCFDFE] text-slate-600 text-[10px] rounded font-black border border-[#CBD5E1]">
                        {log.time}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </details>

        {/* 5. EVALUATION FILTERS & QUICK QUESTION JUMP PALETTE */}
        <div className="bg-[#FCFDFE] p-4 rounded-2xl border border-[#CBD5E1] shadow-2xs mb-5 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-black text-slate-900">
              <i className="ti ti-adjustments-horizontal text-[#185FA5] text-lg"></i>
              <span>Question Audit Controls</span>
            </div>

            <div className="inline-flex bg-[#EFF3F8] p-1 rounded-xl border border-[#CBD5E1] overflow-x-auto custom-scrollbar">
              {[
                { id: "all", label: "All", count: evalModel.counts.all },
                { id: "correct", label: "Correct", count: evalModel.counts.correct },
                { id: "wrong", label: "Wrong", count: evalModel.counts.wrong },
                { id: "skipped", label: "Pending", count: evalModel.counts.skipped },
                ...(evalModel.counts.edited > 0
                  ? [{ id: "edited", label: "Edited", count: evalModel.counts.edited }]
                  : []),
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeEvalFilter(tab.id)}
                  className={`flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                    evalFilter === tab.id
                      ? "bg-[#FCFDFE] text-[#185FA5] shadow-2xs border border-[#CBD5E1]"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                      evalFilter === tab.id
                        ? "bg-[#E8F1FA] text-[#0F4378]"
                        : "bg-white/80 text-slate-500"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {test.sections && test.sections.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
              <button
                type="button"
                onClick={() => onChangeEvalSection("all_sections")}
                className={`flex-shrink-0 px-3.5 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                  evalSectionFilter === "all_sections"
                    ? "bg-[#185FA5] text-white border-[#185FA5]"
                    : "bg-[#EFF3F8] text-slate-600 border-[#CBD5E1] hover:text-slate-900"
                }`}
              >
                All Sections
              </button>
              {test.sections.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onChangeEvalSection(sec)}
                  className={`flex-shrink-0 px-3.5 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                    evalSectionFilter === sec
                      ? "bg-[#185FA5] text-white border-[#185FA5]"
                      : "bg-[#EFF3F8] text-slate-600 border-[#CBD5E1] hover:text-slate-900"
                  }`}
                >
                  {sec}
                </button>
              ))}
            </div>
          )}

          {/* Quick Jump Question Number Strip */}
          {visibleItems.length > 0 && (
            <div className="pt-2 border-t border-slate-200/70 flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-1">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 mr-1 shrink-0">
                Jump:
              </span>
              {visibleItems.map((item) => (
                <button
                  key={item.origIdx}
                  type="button"
                  onClick={() => scrollToQuestion(item.origIdx)}
                  className={`w-7 h-7 rounded-lg text-[11px] font-black border shrink-0 transition-transform active:scale-90 cursor-pointer ${
                    item.isModified
                      ? "bg-amber-100 text-amber-800 border-amber-300"
                      : item.d.status === "correct"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : item.d.status === "wrong"
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : "bg-[#EFF3F8] text-slate-600 border-[#CBD5E1]"
                  }`}
                >
                  {item.origIdx + 1}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 6. QUESTION REVIEW & OVERRIDE CARDS */}
        <div className="flex flex-col gap-5">
          <style>{`.svg-eval-container svg { max-width: 100%; height: auto; max-height: 280px; min-height: 100px; }`}</style>

          {visibleItems.length === 0 ? (
            <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl p-10 text-center">
              <p className="text-sm font-bold text-slate-600 m-0">
                No questions match the selected filter.
              </p>
            </div>
          ) : (
            visibleItems.map((item) => {
              const { d, origIdx: originalQIdx, q, sec: qSec, isModified } = item;
              const ans = d.ans || {};
              const sColor =
                STATUS_STYLES[d.status] || STATUS_STYLES.skipped;

              const userSel = Array.isArray(ans.val)
                ? ans.val
                : ans.val !== null && ans.val !== undefined
                  ? [ans.val]
                  : [];
              const corrSel = Array.isArray(q.correct) ? q.correct : [];
              const safeFigUrl = resolveSafeFigureUrl(q.figureData);
              const safeLegacyImgUrl = resolveSafeFigureUrl(q.imgUrl);

              return (
                <div
                  key={originalQIdx}
                  id={`eval-q-${originalQIdx}`}
                  className={`scroll-mt-24 bg-[#FCFDFE] rounded-2xl border ${
                    isModified ? "border-amber-400 ring-2 ring-amber-200/60" : sColor.border
                  } overflow-hidden shadow-2xs`}
                >
                  {/* Card Header */}
                  <div
                    className={`px-4 py-3 ${sColor.header} border-b ${sColor.border} flex flex-col sm:flex-row sm:items-center justify-between gap-2.5`}
                  >
                    <div
                      className={`flex items-center gap-2 font-black ${sColor.text} text-sm sm:text-[15px]`}
                    >
                      <i className={`ti ${sColor.icon} text-lg`}></i>
                      <span>
                        Q{originalQIdx + 1}
                        <span className="opacity-40 mx-1.5">|</span>
                        <span className="font-bold text-xs uppercase tracking-wide">
                          {getQuestionTypeLabel(q.type)}
                        </span>
                      </span>
                      {isModified && (
                        <span className="text-[10px] font-black uppercase bg-amber-500 text-white px-2 py-0.5 rounded">
                          Modified
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {qSec && (
                        <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#E8F1FA] text-[#0F4378] border border-[#B6D2EE] flex items-center gap-1">
                          <i className="ti ti-folder text-xs text-[#185FA5]"></i>
                          {qSec}
                        </span>
                      )}
                      {d.status === "extra_optional_ignored" && (
                        <span className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1">
                          <i className="ti ti-info-circle text-xs"></i>
                          Optional (Ignored)
                        </span>
                      )}
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-[#FCFDFE] border border-[#CBD5E1] text-slate-700 flex items-center gap-1">
                        <i className="ti ti-stopwatch text-slate-400 text-xs"></i>
                        {formatQTime(item.qSecs)}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-black bg-[#185FA5] text-white flex items-center gap-1">
                        <i className="ti ti-target text-xs"></i>
                        {item.effectiveEarned} / {q.marks}
                      </span>
                    </div>
                  </div>

                  {/* Body Split Grid */}
                  <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-6">
                    {/* Left: Question & Visuals */}
                    <div className="flex flex-col gap-4 min-w-0">
                      <StaticMath
                        isBlock={true}
                        html={q.text}
                        className="text-[15px] sm:text-base leading-relaxed text-slate-800 font-semibold whitespace-normal break-words"
                      />

                      {q.figureType &&
                        q.figureType !== "none" &&
                        q.figureData && (
                          <div className="flex justify-center w-full bg-[#EFF3F8] p-2.5 rounded-xl border border-[#CBD5E1]">
                            {(q.figureType === "image" ||
                              q.figureType === "url") &&
                              safeFigUrl && (
                                <div className="bg-[#FCFDFE] p-2 rounded-lg border border-[#CBD5E1]">
                                  <img
                                    src={safeFigUrl}
                                    alt="Figure"
                                    className="max-w-full max-h-[220px] object-contain"
                                  />
                                </div>
                              )}
                            {q.figureType === "svg" && (
                              <div
                                className="svg-eval-container w-full bg-[#FCFDFE] p-3 rounded-lg border border-[#CBD5E1] flex justify-center overflow-x-auto"
                                dangerouslySetInnerHTML={{
                                  __html: sanitizeSvg(q.figureData),
                                }}
                              />
                            )}
                            {q.figureType === "smiles" && (
                              <div className="bg-[#FCFDFE] p-2 rounded-lg border border-[#CBD5E1] inline-block">
                                <SmilesViewer
                                  smilesCode={q.figureData}
                                  width={200}
                                  height={200}
                                />
                              </div>
                            )}
                            {q.figureType === "tikz" && (
                              <div className="hide-scroll max-w-full overflow-x-auto bg-[#FCFDFE] p-2 rounded-lg border border-[#CBD5E1] inline-block">
                                <img
                                  src={`https://i.upmath.me/svg/${encodeURIComponent(
                                    q.figureData.includes("\\begin{tikzpicture}")
                                      ? q.figureData
                                      : `\\begin{tikzpicture}\n${q.figureData}\n\\end{tikzpicture}`,
                                  )}`}
                                  alt="Math Graphic"
                                  onError={(e) => {
                                    e.currentTarget.onerror = null;
                                    e.currentTarget.src =
                                      "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='360' height='120'%3E%3Crect width='100%25' height='100%25' fill='%23EFF3F8'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23475569' font-family='sans-serif' font-size='13' font-weight='bold'%3ETikZ Graphic Unavailable Offline%3C/text%3E%3C/svg%3E";
                                  }}
                                  className="max-w-full max-h-[200px] object-contain"
                                />
                              </div>
                            )}
                          </div>
                        )}

                      {!q.figureType && safeLegacyImgUrl && (
                        <div className="flex justify-center w-full bg-[#EFF3F8] p-2.5 rounded-xl border border-[#CBD5E1]">
                          <img
                            src={safeLegacyImgUrl}
                            className="max-w-full max-h-[220px] rounded-lg border border-[#CBD5E1] object-contain bg-[#FCFDFE]"
                            alt="Legacy Figure"
                          />
                        </div>
                      )}
                    </div>

                    {/* Right: Options, Explanation & Examiner Manual Override */}
                    <div className="flex flex-col gap-4 min-w-0">
                      {(q.type === "mcq" || q.type === "msq") &&
                        Array.isArray(q.options) && (
                          <div className="flex flex-col gap-2">
                            {q.options.map((o, j) => {
                              const isUser = userSel.includes(j);
                              const isCorr = corrSel.includes(j);
                              let optClass =
                                "bg-[#EFF3F8] border-[#CBD5E1] text-slate-700";
                              let iconUi = null;

                              if (isCorr && isUser) {
                                optClass =
                                  "bg-emerald-50 border-emerald-500 text-emerald-950 font-bold";
                                iconUi = (
                                  <i className="ti ti-check text-lg text-emerald-600"></i>
                                );
                              } else if (isCorr && !isUser) {
                                optClass =
                                  "bg-[#FCFDFE] border-dashed border-emerald-400 text-emerald-900 font-bold";
                                iconUi = (
                                  <i className="ti ti-check text-lg text-emerald-500 opacity-70"></i>
                                );
                              } else if (!isCorr && isUser) {
                                optClass =
                                  "bg-rose-50 border-rose-500 text-rose-950 font-bold";
                                iconUi = (
                                  <i className="ti ti-x text-lg text-rose-600"></i>
                                );
                              }

                              return (
                                <div
                                  key={j}
                                  className={`flex items-start gap-2.5 p-2.5 sm:p-3 rounded-xl border-2 ${optClass}`}
                                >
                                  <div
                                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 border-2 bg-[#FCFDFE] ${
                                      isCorr && isUser
                                        ? "border-emerald-500 text-emerald-700"
                                        : !isCorr && isUser
                                          ? "border-rose-500 text-rose-700"
                                          : "border-[#CBD5E1] text-slate-600"
                                    }`}
                                  >
                                    {String.fromCharCode(65 + j)}
                                  </div>
                                  <div className="flex-1 min-w-0 pt-0.5 space-y-1">
                                    {typeof o === "string" &&
                                    o.startsWith("[smiles]") ? (
                                      <div className="bg-[#FCFDFE] p-1.5 rounded-lg border border-[#CBD5E1] inline-block w-fit">
                                        <SmilesViewer
                                          smilesCode={o
                                            .replace("[smiles]", "")
                                            .trim()}
                                          width={120}
                                          height={120}
                                        />
                                      </div>
                                    ) : (
                                      <StaticMath
                                        isBlock={true}
                                        html={o}
                                        className="text-sm whitespace-normal break-words"
                                      />
                                    )}
                                    {(isUser || isCorr) && (
                                      <div className="flex gap-1.5">
                                        {isUser && (
                                          <span className="text-[9px] uppercase font-black bg-[#185FA5] text-white px-1.5 py-0.5 rounded">
                                            Picked
                                          </span>
                                        )}
                                        {isCorr && (
                                          <span className="text-[9px] uppercase font-black bg-emerald-600 text-white px-1.5 py-0.5 rounded">
                                            Key
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                  {iconUi && (
                                    <div className="shrink-0">{iconUi}</div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                      {q.type === "integer" && (
                        <div className="grid grid-cols-2 gap-3">
                          <div
                            className={`p-3.5 rounded-xl border-2 flex flex-col justify-center ${
                              d.status === "correct"
                                ? "bg-emerald-50 border-emerald-400 text-emerald-900"
                                : "bg-rose-50 border-rose-400 text-rose-900"
                            }`}
                          >
                            <span className="text-[10px] uppercase font-extrabold opacity-75 mb-0.5">
                              Student Answer
                            </span>
                            <strong className="text-xl sm:text-2xl">
                              {ans.val !== null && ans.val !== undefined
                                ? ans.val
                                : "—"}
                            </strong>
                          </div>
                          <div className="p-3.5 rounded-xl border-2 border-emerald-400 bg-[#FCFDFE] text-emerald-900 flex flex-col justify-center">
                            <span className="text-[10px] uppercase font-extrabold opacity-75 mb-0.5">
                              Correct Key
                            </span>
                            <strong className="text-xl sm:text-2xl">
                              {q.correctInt}
                            </strong>
                          </div>
                        </div>
                      )}

                      {q.type === "subjective" && (
                        <div className="flex flex-col gap-2.5">
                          <div className="p-3.5 rounded-xl border border-[#CBD5E1] bg-[#EFF3F8]">
                            <span className="text-[10px] uppercase font-extrabold text-slate-500 mb-1 block">
                              Student Written Response
                            </span>
                            <div className="text-sm text-slate-800 font-semibold whitespace-pre-wrap break-words">
                              {ans.val || (
                                <em className="text-slate-400">
                                  No answer submitted.
                                </em>
                              )}
                            </div>
                          </div>
                          {q.modelAnswer && (
                            <div className="p-3.5 rounded-xl border border-emerald-300 bg-emerald-50">
                              <span className="text-[10px] uppercase font-extrabold text-emerald-800 mb-1 block">
                                Model Answer Key
                              </span>
                              <div className="text-sm text-emerald-950 font-semibold whitespace-pre-wrap break-words">
                                {q.modelAnswer}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {q.explanation && (
                        <details className="group bg-[#EFF3F8] rounded-xl border border-[#CBD5E1] overflow-hidden">
                          <summary className="cursor-pointer p-3 font-bold text-slate-800 text-xs flex items-center justify-between hover:bg-slate-200/50 select-none">
                            <span className="flex items-center gap-1.5">
                              <i className="ti ti-bulb text-base text-[#185FA5]"></i>
                              View Solution / Logic
                            </span>
                            <i className="ti ti-chevron-down group-open:rotate-180 transition-transform text-sm text-slate-500"></i>
                          </summary>
                          <div className="p-3.5 border-t border-[#CBD5E1] text-xs sm:text-sm text-slate-700 leading-relaxed bg-[#FCFDFE]">
                            <StaticMath
                              isBlock={true}
                              html={q.explanation}
                              className="math-scroll-box"
                            />
                          </div>
                        </details>
                      )}

                      {/* Audit Trail & Manual Examiner Override Tool */}
                      <div className="mt-auto space-y-2.5 pt-2">
                        {Array.isArray(d.auditLogs) && d.auditLogs.length > 0 && (
                          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-1.5">
                            <div className="text-[10px] font-black uppercase tracking-wider text-amber-800 flex items-center gap-1">
                              <i className="ti ti-history text-sm"></i>
                              Evaluation Audit Trail
                            </div>
                            {d.auditLogs.map((log, lIdx) => (
                              <div
                                key={lIdx}
                                className="bg-[#FCFDFE] px-2.5 py-1.5 rounded-lg border border-amber-200/70 flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-black">
                                    {log.awarded}m
                                  </span>
                                  <span className="text-slate-700 font-medium italic">
                                    &ldquo;{log.reason}&rdquo;
                                  </span>
                                </div>
                                <span className="text-[10px] font-bold text-slate-500">
                                  {log.examiner} • {(log.date || "").split(",")[0]}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="bg-[#E8F1FA] border border-[#B6D2EE] p-3 rounded-xl flex flex-wrap items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-lg bg-[#FCFDFE] text-[#185FA5] border border-[#B6D2EE] flex items-center justify-center shrink-0">
                              <i className="ti ti-wand text-base"></i>
                            </div>
                            <div>
                              <div className="text-xs font-extrabold text-[#0F4378] leading-tight">
                                Manual Grade Override
                              </div>
                              <div className="text-[10px] font-semibold text-slate-600">
                                Quick award 0 / Full or custom
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 ml-auto">
                            <button
                              type="button"
                              onClick={() => onOverrideChange(originalQIdx, 0)}
                              className="px-2 py-1.5 rounded-lg bg-[#FCFDFE] hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-[#CBD5E1] text-[11px] font-black cursor-pointer"
                            >
                              0
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onOverrideChange(originalQIdx, q.marks)
                              }
                              className="px-2 py-1.5 rounded-lg bg-[#FCFDFE] hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-[#CBD5E1] text-[11px] font-black cursor-pointer"
                            >
                              +{q.marks}
                            </button>
                            {isModified && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOverrideChange(originalQIdx, undefined)
                                }
                                title="Reset question override"
                                className="px-2 py-1.5 rounded-lg bg-[#FCFDFE] hover:bg-slate-100 text-slate-500 border border-[#CBD5E1] text-[11px] font-bold cursor-pointer"
                              >
                                <i className="ti ti-rotate-2"></i>
                              </button>
                            )}
                            <div className="flex items-center gap-1.5 bg-[#FCFDFE] px-2.5 py-1 rounded-lg border border-[#B6D2EE]">
                              <input
                                type="number"
                                max={q.marks}
                                step="0.25"
                                value={
                                  evalOverrides[originalQIdx] !== undefined
                                    ? evalOverrides[originalQIdx]
                                    : d.earned || 0
                                }
                                onChange={(e) =>
                                  onOverrideChange(originalQIdx, e.target.value)
                                }
                                className="w-12 sm:w-14 text-sm font-black text-[#185FA5] bg-transparent text-center outline-none"
                              />
                              <span className="text-[11px] font-bold text-slate-400">
                                / {q.marks}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 7. STICKY FLOATING SAVE DOCK (Appears whenever manual edits are pending) */}
      {evalModel.pendingOverrideCount > 0 && (
        <div className="fixed bottom-3 inset-x-3 sm:inset-x-auto sm:right-6 z-40">
          <div className="bg-[#0F172A] text-white px-4 py-3 rounded-2xl border border-slate-700 shadow-[0_18px_40px_-10px_rgba(15,23,42,0.5)] flex items-center justify-between gap-3">
            <div className="text-xs font-bold">
              <div className="text-amber-400 font-black">
                {evalModel.pendingOverrideCount} Unsaved Override(s)
              </div>
              <div className="text-slate-300">
                Score: {evalModel.baseScore} → {evalModel.projectedScore} / {totalMarks}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onDiscardOverrides}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs cursor-pointer"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={onOpenAuditModal}
                className="px-4 py-2 rounded-xl bg-[#185FA5] hover:bg-[#1E6FC0] text-white font-extrabold text-xs cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. CRISP EVALUATION AUDIT MODAL */}
      {modalType === "audit" && (
        <div
          onClick={() => !isActionLoading && onCloseAuditModal()}
          className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FCFDFE] w-full max-w-lg rounded-3xl overflow-hidden shadow-[0_24px_60px_-15px_rgba(15,23,42,0.35)] border border-[#CBD5E1]"
          >
            <div className="h-1.5 w-full bg-amber-500" />
            <div className="p-5 sm:p-6 bg-amber-50/70 border-b border-amber-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#FCFDFE] text-amber-600 border border-amber-200 flex items-center justify-center text-xl shrink-0">
                  <i className="ti ti-shield-check"></i>
                </div>
                <div>
                  <h3 className="text-lg font-black text-slate-900 m-0">
                    Evaluation Audit Log
                  </h3>
                  <p className="text-[11px] font-bold text-amber-800 uppercase tracking-wider m-0 mt-0.5">
                    Score: {evalModel.baseScore} → {evalModel.projectedScore} / {totalMarks}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isActionLoading}
                onClick={onCloseAuditModal}
                className="w-8 h-8 rounded-xl bg-[#FCFDFE] border border-[#CBD5E1] text-slate-500 hover:text-slate-900 flex items-center justify-center cursor-pointer"
              >
                <i className="ti ti-x text-base"></i>
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <p className="text-xs sm:text-sm font-semibold text-slate-600 leading-relaxed m-0">
                Provide a clear justification for manual mark adjustments. This
                audit note is permanently recorded on the candidate&apos;s grade sheet.
              </p>

              {/* Quick Reason Chips */}
              <div className="flex flex-wrap gap-1.5">
                {AUDIT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onAuditReasonChange(preset)}
                    className="px-2.5 py-1 rounded-lg bg-[#EFF3F8] hover:bg-[#E8F1FA] text-slate-700 hover:text-[#185FA5] border border-[#CBD5E1] text-[11px] font-bold cursor-pointer transition-colors"
                  >
                    + {preset}
                  </button>
                ))}
              </div>

              <div>
                <label className="text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                  Reason for grade change <span className="text-rose-500">*</span>
                </label>
                <textarea
                  value={auditReason}
                  onChange={(e) => onAuditReasonChange(e.target.value)}
                  placeholder="e.g., Awarded partial marks for correct formula despite minor arithmetic error."
                  className="w-full min-h-[96px] p-3.5 bg-[#EFF3F8] border border-[#CBD5E1] rounded-xl focus:border-[#185FA5] focus:bg-[#FCFDFE] outline-none transition-all text-sm font-medium text-slate-800 resize-y custom-scrollbar"
                />
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  className="flex-1 py-3 bg-[#EFF3F8] hover:bg-slate-200/80 text-slate-700 font-bold text-sm rounded-xl border border-[#CBD5E1] transition-all active:scale-95 cursor-pointer"
                  onClick={onCloseAuditModal}
                  disabled={isActionLoading}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="flex-1 py-3 bg-[#185FA5] hover:bg-[#144E8A] text-white font-extrabold text-sm rounded-xl shadow-md shadow-[#185FA5]/20 transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer"
                  onClick={onSaveEvaluation}
                  disabled={isActionLoading}
                >
                  {isActionLoading ? (
                    <>
                      <i className="ti ti-loader animate-spin text-lg"></i>
                      Processing...
                    </>
                  ) : (
                    <>
                      <i className="ti ti-lock text-base"></i> Confirm &amp; Save
                    </>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
});

export default EvaluationStudioView;
