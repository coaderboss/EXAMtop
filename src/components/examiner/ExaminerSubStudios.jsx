// src/components/examiner/ExaminerSubStudios.jsx
"use client";
import { memo, useMemo, useState } from "react";
import { motion } from "framer-motion";
import StaticMath from "../student/StaticMath";
import {
  computeExaminerClassAnalytics,
  evaluateCutoffStatus,
} from "../../lib/examEngine";

// 1. EXAM CONFIGURATION STUDIO
export const ExamSettingsStudio = memo(function ExamSettingsStudio({
  selectedTest,
  editSettingsData,
  setEditSettingsData,
  isActionLoading,
  onSave,
  onCancel,
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      className="space-y-5 mb-10"
    >
      {/* Header Bar */}
      <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="w-10 h-10 rounded-xl bg-[#EFF3F8] hover:bg-slate-200/80 border border-[#CBD5E1] text-slate-700 flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0"
            title="Back to Overview"
          >
            <i className="ti ti-arrow-left text-lg"></i>
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-xl font-black text-slate-900 tracking-tight m-0">
                Exam Configuration Studio
              </h2>
              <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-[#0F4378] bg-[#E8F1FA] px-2 py-0.5 rounded-md border border-[#B6D2EE]">
                Settings &amp; Cutoff Rules
              </span>
            </div>
            <p className="text-xs text-slate-600 font-medium m-0 mt-0.5">
              Customize timing, negative marking, passing cutoff, access schedule &amp; radar.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            disabled={isActionLoading}
            className="px-4 py-2.5 rounded-xl bg-[#EFF3F8] hover:bg-slate-200 text-slate-700 border border-[#CBD5E1] font-bold text-xs sm:text-sm transition-all cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={isActionLoading}
            className="px-5 py-2.5 rounded-xl bg-[#185FA5] hover:bg-[#144E8A] text-white font-black text-xs sm:text-sm transition-all shadow-xs active:scale-95 flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {isActionLoading ? (
              <>
                <i className="ti ti-loader animate-spin text-sm"></i>
                <span>Saving...</span>
              </>
            ) : (
              <>
                <i className="ti ti-check text-sm"></i>
                <span>Save Configuration</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Bento Grid Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-[#FCFDFE] p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[#CBD5E1] shadow-2xs space-y-5">
          <div className="flex items-center gap-2.5 pb-3 border-b border-[#E2E8F0]">
            <div className="w-8 h-8 rounded-lg bg-[#E8F1FA] text-[#185FA5] flex items-center justify-center text-base border border-[#B6D2EE]">
              <i className="ti ti-ruler-2"></i>
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 m-0">
                Core Exam Rules &amp; Cutoff
              </h3>
              <p className="text-[11px] text-slate-500 font-medium m-0">
                Duration, negative penalties, and qualification cutoff
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {/* Duration */}
            <div>
              <label className="text-xs font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                <span>Assessment Duration (Minutes)</span>
                <span className="text-[11px] text-slate-500 font-semibold tabular-nums">
                  {editSettingsData.duration || 60} mins
                </span>
              </label>
              <div className="relative mb-2">
                <i className="ti ti-clock absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-lg"></i>
                <input
                  type="number"
                  min="1"
                  max="1440"
                  value={editSettingsData.duration || ""}
                  onChange={(e) =>
                    setEditSettingsData({
                      ...editSettingsData,
                      duration: e.target.value,
                    })
                  }
                  className="w-full pl-10 pr-4 py-2.5 bg-[#EFF3F8] border border-[#CBD5E1] rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-[#185FA5] focus:bg-[#FCFDFE] transition-all"
                  placeholder="e.g. 60"
                />
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-1">
                  Presets:
                </span>
                {[30, 45, 60, 90, 120, 180].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() =>
                      setEditSettingsData({
                        ...editSettingsData,
                        duration: mins,
                      })
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                      Number(editSettingsData.duration) === mins
                        ? "bg-[#185FA5] text-white border-[#185FA5]"
                        : "bg-[#EFF3F8] text-slate-700 border-[#CBD5E1] hover:bg-[#E8F1FA]"
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            </div>

            {/* Negative Marking */}
            <div>
              <label className="text-xs font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                <span>Negative Marking Penalty per Wrong Answer</span>
                <span className="text-[11px] text-rose-600 font-bold">
                  {Number(editSettingsData.negMarking) > 0
                    ? `-${editSettingsData.negMarking} Marks`
                    : "No Penalty"}
                </span>
              </label>
              <div className="relative mb-2">
                <i className="ti ti-minus absolute left-3.5 top-1/2 -translate-y-1/2 text-rose-500 text-lg"></i>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  value={
                    editSettingsData.negMarking !== undefined
                      ? editSettingsData.negMarking
                      : 0
                  }
                  onChange={(e) =>
                    setEditSettingsData({
                      ...editSettingsData,
                      negMarking: e.target.value,
                    })
                  }
                  className="w-full pl-10 pr-4 py-2.5 bg-rose-50/40 border border-rose-200 rounded-xl text-sm font-bold text-rose-800 outline-none focus:border-rose-400 focus:bg-[#FCFDFE] transition-all"
                  placeholder="0"
                />
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-1">
                  Presets:
                </span>
                {[
                  { label: "0 (Off)", val: 0 },
                  { label: "-0.25", val: 0.25 },
                  { label: "-0.33", val: 0.33 },
                  { label: "-0.50", val: 0.5 },
                  { label: "-1.00", val: 1.0 },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() =>
                      setEditSettingsData({
                        ...editSettingsData,
                        negMarking: item.val,
                      })
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                      Number(editSettingsData.negMarking) === item.val
                        ? "bg-rose-600 text-white border-rose-600"
                        : "bg-[#EFF3F8] text-slate-700 border-[#CBD5E1] hover:bg-rose-50"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Qualification / Passing Cutoff */}
            <div className="p-4 bg-amber-50/60 rounded-2xl border border-amber-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                    <i className="ti ti-award text-base text-amber-600"></i>
                    Qualification / Passing Cutoff (Optional)
                  </div>
                  <div className="text-[11px] text-amber-800/85 font-medium">
                    Leave Off if you don&apos;t want Qualified / Disqualified badges.
                  </div>
                </div>
                <div className="inline-flex bg-[#FCFDFE] p-1 rounded-xl border border-amber-200 text-[11px] font-extrabold gap-1">
                  {[
                    { id: "none", label: "Off" },
                    { id: "marks", label: "Marks" },
                    { id: "percent", label: "Percent %" },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        setEditSettingsData({
                          ...editSettingsData,
                          passingMode: m.id,
                          passingValue:
                            m.id === "none"
                              ? ""
                              : editSettingsData.passingValue || "",
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                        (editSettingsData.passingMode || "none") === m.id
                          ? "bg-amber-600 text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {editSettingsData.passingMode &&
                editSettingsData.passingMode !== "none" && (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <input
                      type="number"
                      step="0.5"
                      min={editSettingsData.passingMode === "percent" ? 0 : undefined}
                      max={editSettingsData.passingMode === "percent" ? 100 : undefined}
                      value={editSettingsData.passingValue ?? ""}
                      onChange={(e) =>
                        setEditSettingsData({
                          ...editSettingsData,
                          passingValue: e.target.value,
                        })
                      }
                      placeholder={
                        editSettingsData.passingMode === "percent"
                          ? "e.g. 40 (%)"
                          : "e.g. 35 (Marks)"
                      }
                      className="w-44 px-3.5 py-2 bg-[#FCFDFE] border-2 border-amber-200 rounded-xl text-xs font-black text-slate-900 outline-none focus:border-amber-500"
                    />
                    <span className="text-[11px] font-bold text-amber-900">
                      {editSettingsData.passingMode === "percent"
                        ? `Score ≥ ${editSettingsData.passingValue || 0}% = Qualified (${Math.round((Number(selectedTest.totalMarks || 100) * Number(editSettingsData.passingValue || 0)) / 100)} Marks)`
                        : `Score ≥ ${editSettingsData.passingValue || 0} / ${selectedTest.totalMarks || 100} = Qualified`}
                    </span>
                  </div>
                )}
            </div>

            {/* Direct Entry Switch */}
            <div className="flex items-center justify-between p-4 bg-emerald-50/70 rounded-2xl border border-emerald-200">
              <div className="pr-4">
                <div className="text-xs font-black text-emerald-950 flex items-center gap-1.5 mb-0.5">
                  <i className="ti ti-bolt text-base text-emerald-600"></i> Direct Join Access
                </div>
                <div className="text-[11px] text-emerald-800/80 font-medium leading-relaxed">
                  Students clicking direct links skip entering the code manually.
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setEditSettingsData({
                    ...editSettingsData,
                    directEntry: !editSettingsData.directEntry,
                  })
                }
                className={`w-12 h-6 rounded-full cursor-pointer relative transition-colors duration-200 shrink-0 ${
                  editSettingsData.directEntry ? "bg-emerald-600" : "bg-slate-300"
                }`}
              >
                <div
                  className={`absolute top-[2px] w-5 h-5 bg-white rounded-full shadow-xs transition-transform duration-200 ${
                    editSettingsData.directEntry ? "left-6" : "left-[2px]"
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Right 5 Cols: Schedule + Radar + Result Visibility */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-[#FCFDFE] p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[#CBD5E1] shadow-2xs space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-[#E2E8F0]">
              <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center text-base border border-sky-200">
                <i className="ti ti-calendar-time"></i>
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 m-0">
                  Intake Window
                </h3>
                <p className="text-[11px] text-slate-500 font-medium m-0">
                  Automated start and expiry schedule
                </p>
              </div>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="text-xs font-bold text-slate-700 mb-1 block">
                  Intake Opens (Start Time)
                </label>
                <input
                  type="datetime-local"
                  value={editSettingsData.openDate || ""}
                  onChange={(e) =>
                    setEditSettingsData({
                      ...editSettingsData,
                      openDate: e.target.value,
                    })
                  }
                  className="w-full px-3.5 py-2 bg-[#EFF3F8] border border-[#CBD5E1] rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-[#185FA5] focus:bg-[#FCFDFE]"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 mb-1 block">
                  Intake Closes (Expiry Time)
                </label>
                <input
                  type="datetime-local"
                  value={editSettingsData.closeDate || ""}
                  onChange={(e) =>
                    setEditSettingsData({
                      ...editSettingsData,
                      closeDate: e.target.value,
                    })
                  }
                  className="w-full px-3.5 py-2 bg-[#EFF3F8] border border-[#CBD5E1] rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-[#185FA5] focus:bg-[#FCFDFE]"
                />
              </div>
            </div>
          </div>

          <div className="bg-[#FCFDFE] p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[#CBD5E1] shadow-2xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center text-base border border-teal-200">
                  <i className="ti ti-radar"></i>
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 m-0">
                    Live Radar Discovery
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium m-0">
                    Broadcast exam to student radar
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setEditSettingsData({
                    ...editSettingsData,
                    radarVisible: !editSettingsData.radarVisible,
                  })
                }
                className={`w-12 h-6 rounded-full cursor-pointer relative transition-colors duration-200 shrink-0 ${
                  editSettingsData.radarVisible ? "bg-teal-600" : "bg-slate-300"
                }`}
              >
                <div
                  className={`absolute top-[2px] w-5 h-5 bg-white rounded-full shadow-xs transition-transform duration-200 ${
                    editSettingsData.radarVisible ? "left-6" : "left-[2px]"
                  }`}
                />
              </button>
            </div>

            {editSettingsData.radarVisible && (
              <div>
                <label className="text-xs font-bold text-slate-700 mb-1 block">
                  Broadcast Note / Room Tag
                </label>
                <input
                  type="text"
                  value={editSettingsData.radarNote || ""}
                  onChange={(e) =>
                    setEditSettingsData({
                      ...editSettingsData,
                      radarNote: e.target.value,
                    })
                  }
                  placeholder="e.g. Hall 3B • Midterm Exam"
                  className="w-full px-3.5 py-2 bg-[#EFF3F8] border border-[#CBD5E1] rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-teal-600 focus:bg-[#FCFDFE]"
                />
              </div>
            )}
          </div>

          <div className="bg-[#FCFDFE] p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[#CBD5E1] shadow-2xs space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-[#E2E8F0]">
              <div className="w-8 h-8 rounded-lg bg-[#E8F1FA] text-[#185FA5] flex items-center justify-center text-base border border-[#B6D2EE]">
                <i className="ti ti-eye"></i>
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 m-0">
                  Result Visibility
                </h3>
                <p className="text-[11px] text-slate-500 font-medium m-0">
                  Candidate scorecard release policy
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <select
                value={editSettingsData.resultVis || "manual"}
                onChange={(e) =>
                  setEditSettingsData({
                    ...editSettingsData,
                    resultVis: e.target.value,
                  })
                }
                className="w-full px-3.5 py-2.5 bg-[#EFF3F8] border border-[#CBD5E1] rounded-xl text-xs font-extrabold text-slate-800 outline-none focus:border-[#185FA5]"
              >
                <option value="manual">Manual Release (Default)</option>
                <option value="instant">Instant on Submission</option>
                <option value="scheduled">Scheduled Auto-Publish</option>
              </select>

              {editSettingsData.resultVis === "scheduled" && (
                <div>
                  <label className="text-xs font-bold text-slate-700 mb-1 block">
                    Publish Date &amp; Time
                  </label>
                  <input
                    type="datetime-local"
                    value={editSettingsData.resultPublishTime || ""}
                    onChange={(e) =>
                      setEditSettingsData({
                        ...editSettingsData,
                        resultPublishTime: e.target.value,
                      })
                    }
                    className="w-full px-3.5 py-2 bg-[#EFF3F8] border border-[#CBD5E1] rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-[#185FA5]"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
});

// 2. O(S * Q) CLASS PERFORMANCE ANALYTICS STUDIO
export const ClassAnalyticsStudio = memo(function ClassAnalyticsStudio({
  selectedTest,
  onExportCsv,
  onViewAllSubs,
  onClose,
}) {
  const analyticsData = useMemo(
    () =>
      computeExaminerClassAnalytics(selectedTest, selectedTest?.submissions),
    [selectedTest],
  );

  const {
    totalSubs,
    totalMarks,
    highestScore,
    lowestScore,
    avgScore: avgScoreVal,
    avgPct,
    cutoffEnabled,
    cutoffMarks,
    qualifiedCount,
    disqualifiedCount,
    passRate,
    flaggedCount,
    brackets,
    maxBracketCount,
    toughestQs,
    easiestQs,
    top5Leaderboard,
  } = analyticsData;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      className="space-y-5 mb-10"
    >
      <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl bg-[#EFF3F8] hover:bg-slate-200 border border-[#CBD5E1] text-slate-700 flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0"
            title="Back to Overview"
          >
            <i className="ti ti-arrow-left text-lg"></i>
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-xl font-black text-slate-900 tracking-tight m-0">
                Class Performance Analytics
              </h2>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                O(S&times;Q) Live Studio
              </span>
            </div>
            <p className="text-xs text-slate-600 font-medium m-0 mt-0.5">
              Score distribution, item difficulty, qualification metrics &amp; toppers.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onExportCsv}
            disabled={totalSubs === 0}
            className="px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-extrabold text-xs sm:text-sm transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <i className="ti ti-download text-sm"></i>
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-[#EFF3F8] hover:bg-slate-200 text-slate-700 border border-[#CBD5E1] font-bold text-xs sm:text-sm cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>

      {totalSubs === 0 ? (
        <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-3xl p-10 text-center shadow-2xs">
          <div className="w-14 h-14 rounded-2xl bg-[#EFF3F8] border border-[#CBD5E1] text-slate-400 flex items-center justify-center text-2xl mx-auto mb-3">
            <i className="ti ti-chart-bar"></i>
          </div>
          <h3 className="text-base font-black text-slate-900 m-0 mb-1">
            No Submissions Recorded Yet
          </h3>
          <p className="text-xs text-slate-600 font-medium max-w-md mx-auto mb-4">
            Analytics and score distribution will activate automatically once candidates submit responses.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-[#EFF3F8] hover:bg-slate-200 text-slate-700 border border-[#CBD5E1] font-bold text-xs rounded-xl cursor-pointer"
          >
            Return to Overview
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="bg-[#FCFDFE] p-4 rounded-2xl border border-[#CBD5E1] shadow-2xs">
              <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider block mb-1">
                Submissions
              </span>
              <div className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                {totalSubs}
              </div>
              <span className="text-[11px] font-bold text-[#185FA5] mt-1 inline-flex items-center gap-1">
                <i className="ti ti-users text-xs"></i>{" "}
                {flaggedCount > 0 ? `${flaggedCount} Flagged` : "All Clean"}
              </span>
            </div>

            <div className="bg-[#FCFDFE] p-4 rounded-2xl border border-[#CBD5E1] shadow-2xs">
              <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider block mb-1">
                Class Average
              </span>
              <div className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                {avgScoreVal}{" "}
                <span className="text-xs font-semibold text-slate-400">
                  / {totalMarks}
                </span>
              </div>
              <span className="text-[11px] font-bold text-[#0F4378] mt-1 inline-block tabular-nums">
                {avgPct}% Mean
              </span>
            </div>

            <div className="bg-[#FCFDFE] p-4 rounded-2xl border border-emerald-200 shadow-2xs">
              <span className="text-[10px] font-extrabold text-emerald-700 uppercase tracking-wider block mb-1">
                Highest Score
              </span>
              <div className="text-xl sm:text-2xl font-black text-emerald-700 tabular-nums">
                {highestScore}{" "}
                <span className="text-xs font-semibold text-slate-400">
                  / {totalMarks}
                </span>
              </div>
              <span className="text-[11px] font-bold text-emerald-800 mt-1 inline-flex items-center gap-1">
                <i className="ti ti-trophy text-xs"></i> Top Score
              </span>
            </div>

            <div className="bg-[#FCFDFE] p-4 rounded-2xl border border-rose-200 shadow-2xs">
              <span className="text-[10px] font-extrabold text-rose-700 uppercase tracking-wider block mb-1">
                Lowest Score
              </span>
              <div className="text-xl sm:text-2xl font-black text-rose-700 tabular-nums">
                {lowestScore}{" "}
                <span className="text-xs font-semibold text-slate-400">
                  / {totalMarks}
                </span>
              </div>
              <span className="text-[11px] font-bold text-rose-800 mt-1 inline-flex items-center gap-1">
                <i className="ti ti-flag text-xs"></i> Floor Mark
              </span>
            </div>

            <div className="bg-[#FCFDFE] p-4 rounded-2xl border border-amber-200 shadow-2xs col-span-2 sm:col-span-1">
              <span className="text-[10px] font-extrabold text-amber-800 uppercase tracking-wider block mb-1">
                {cutoffEnabled ? `Qualified (≥${cutoffMarks})` : "≥40% Rate"}
              </span>
              <div className="text-xl sm:text-2xl font-black text-[#185FA5] tabular-nums">
                {passRate}%
              </div>
              <span className="text-[11px] font-bold text-slate-600 mt-1 inline-block tabular-nums">
                {cutoffEnabled
                  ? `${qualifiedCount} Pass • ${disqualifiedCount} Fail`
                  : `${qualifiedCount} of ${totalSubs} ≥40%`}
              </span>
            </div>
          </div>

          {/* Score Distribution Histogram */}
          <div className="bg-[#FCFDFE] p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[#CBD5E1] shadow-2xs">
            <div className="flex items-center gap-2.5 pb-3 mb-4 border-b border-[#E2E8F0]">
              <div className="w-8 h-8 rounded-lg bg-[#E8F1FA] text-[#185FA5] flex items-center justify-center text-base border border-[#B6D2EE]">
                <i className="ti ti-chart-histogram"></i>
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 m-0">
                  Score Distribution Curve
                </h3>
                <p className="text-[11px] text-slate-500 font-medium m-0">
                  Candidate brackets across score ranges
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              {[
                { label: "0-25%", tag: "Critical", count: brackets[0], bg: "bg-rose-50", bar: "bg-rose-500", text: "text-rose-800", border: "border-rose-200" },
                { label: "26-50%", tag: "Developing", count: brackets[1], bg: "bg-amber-50", bar: "bg-amber-500", text: "text-amber-800", border: "border-amber-200" },
                { label: "51-75%", tag: "Proficient", count: brackets[2], bg: "bg-sky-50", bar: "bg-[#185FA5]", text: "text-[#0F4378]", border: "border-[#B6D2EE]" },
                { label: "76-100%", tag: "Excellence", count: brackets[3], bg: "bg-emerald-50", bar: "bg-emerald-600", text: "text-emerald-800", border: "border-emerald-200" },
              ].map((tier) => {
                const heightPct = Math.max(
                  12,
                  Math.round((tier.count / maxBracketCount) * 100),
                );
                const sharePct =
                  totalSubs > 0 ? Math.round((tier.count / totalSubs) * 100) : 0;
                return (
                  <div
                    key={tier.label}
                    className={`rounded-2xl p-3 sm:p-4 border ${tier.border} ${tier.bg} flex flex-col justify-between text-center`}
                  >
                    <div className="h-28 sm:h-36 flex items-end justify-center mb-3">
                      <div className="w-full max-w-[46px] flex flex-col items-center">
                        <span className="text-[11px] font-black text-slate-800 mb-1 tabular-nums">
                          {tier.count}
                        </span>
                        <div
                          style={{ height: `${heightPct}%` }}
                          className={`w-full rounded-t-xl ${tier.bar} min-h-[14px]`}
                        />
                      </div>
                    </div>
                    <div>
                      <div className={`text-xs sm:text-sm font-black ${tier.text}`}>
                        {tier.label}
                      </div>
                      <div className="text-[10px] font-bold text-slate-600 uppercase">
                        {tier.tag}
                      </div>
                      <div className="text-[10px] font-semibold text-slate-500 mt-0.5 tabular-nums">
                        {sharePct}% of class
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Toughest vs Highest Accuracy Qs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-[#FCFDFE] p-5 rounded-2xl border border-[#CBD5E1] shadow-2xs space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b border-[#E2E8F0]">
                <span className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center text-sm border border-rose-200">
                  <i className="ti ti-alert-triangle"></i>
                </span>
                <div>
                  <h4 className="text-xs font-black text-rose-900 uppercase tracking-wider m-0">
                    Toughest Questions
                  </h4>
                  <p className="text-[10px] text-slate-500 font-medium m-0">
                    Highest incorrect response counts
                  </p>
                </div>
              </div>
              <div className="space-y-2.5">
                {toughestQs.map((q) => (
                  <div
                    key={q.idx}
                    className="p-3 rounded-xl bg-[#EFF3F8] border border-[#DCE5F0] text-xs"
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="font-black text-slate-900">
                        Q.{q.idx + 1} ({q.type.toUpperCase()})
                      </span>
                      <span className="text-[10px] font-extrabold text-rose-800 bg-rose-50 px-2 py-0.5 rounded border border-rose-200 tabular-nums">
                        {q.wrongCount} Wrong (
                        {totalSubs > 0
                          ? Math.round((q.wrongCount / totalSubs) * 100)
                          : 0}
                        %)
                      </span>
                    </div>
                    <div className="text-slate-700 line-clamp-2 font-medium">
                      <StaticMath isBlock={false} html={q.text} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[#FCFDFE] p-5 rounded-2xl border border-[#CBD5E1] shadow-2xs space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b border-[#E2E8F0]">
                <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center text-sm border border-emerald-200">
                  <i className="ti ti-award"></i>
                </span>
                <div>
                  <h4 className="text-xs font-black text-emerald-900 uppercase tracking-wider m-0">
                    Highest Accuracy Questions
                  </h4>
                  <p className="text-[10px] text-slate-500 font-medium m-0">
                    Solved accurately by most candidates
                  </p>
                </div>
              </div>
              <div className="space-y-2.5">
                {easiestQs.map((q) => (
                  <div
                    key={q.idx}
                    className="p-3 rounded-xl bg-[#EFF3F8] border border-[#DCE5F0] text-xs"
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="font-black text-slate-900">
                        Q.{q.idx + 1} ({q.type.toUpperCase()})
                      </span>
                      <span className="text-[10px] font-extrabold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 tabular-nums">
                        {q.correctCount} Solved ({q.accuracy}%)
                      </span>
                    </div>
                    <div className="text-slate-700 line-clamp-2 font-medium">
                      <StaticMath isBlock={false} html={q.text} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Top 5 Leaderboard */}
          <div className="bg-[#FCFDFE] p-5 rounded-2xl border border-[#CBD5E1] shadow-2xs space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center text-sm border border-amber-200">
                  <i className="ti ti-crown"></i>
                </span>
                <div>
                  <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider m-0">
                    Top 5 Performers
                  </h4>
                  <p className="text-[10px] text-slate-500 font-medium m-0">
                    Leading candidates in this assessment
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onViewAllSubs}
                className="text-xs font-extrabold text-[#185FA5] hover:underline cursor-pointer flex items-center gap-1"
              >
                <span>View All Submissions</span>
                <i className="ti ti-arrow-right text-xs"></i>
              </button>
            </div>

            <div className="divide-y divide-[#E2E8F0]">
              {top5Leaderboard.map((sub, rIdx) => {
                const subScore = Number(sub.score) || 0;
                const subPct =
                  totalMarks > 0 ? Math.round((subScore / totalMarks) * 100) : 0;
                const cutoffRes = evaluateCutoffStatus(
                  subScore,
                  totalMarks,
                  selectedTest,
                );
                const medals = ["1st", "2nd", "3rd", "4th", "5th"];
                return (
                  <div
                    key={sub.fbKey || sub.id || rIdx}
                    className="py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`shrink-0 w-9 py-1 rounded-lg text-center text-[11px] font-black border ${
                          rIdx === 0
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : rIdx === 1
                              ? "bg-slate-100 text-slate-700 border-slate-300"
                              : rIdx === 2
                                ? "bg-orange-50 text-orange-800 border-orange-200"
                                : "bg-[#EFF3F8] text-slate-600 border-[#CBD5E1]"
                        }`}
                      >
                        {medals[rIdx]}
                      </span>
                      <div className="min-w-0">
                        <div className="font-extrabold text-slate-900 truncate flex items-center gap-2">
                          <span>{sub.name || "Student"}</span>
                          {cutoffRes && (
                            <span
                              className={`text-[9.5px] font-black px-1.5 py-0.5 rounded border ${
                                cutoffRes.passed
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                  : "bg-rose-50 text-rose-800 border-rose-200"
                              }`}
                            >
                              {cutoffRes.label}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 font-medium">
                          Roll: {sub.roll || "N/A"}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="font-black text-sm text-slate-900">
                        {subScore}{" "}
                        <span className="text-[11px] text-slate-400 font-semibold">
                          / {totalMarks}
                        </span>
                      </div>
                      <div className="text-[11px] font-bold text-emerald-700">
                        {subPct}%
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </motion.div>
  );
});

// 3. SMART ANSWER KEY & AUTO-REGRADE STUDIO
export const AnswerKeyStudio = memo(function AnswerKeyStudio({
  selectedTest,
  tempQuestions,
  isActionLoading,
  isSubsLoading = false,
  onRekeyChange,
  onSave,
  onCancel,
}) {
  const [keyFilter, setKeyFilter] = useState("");
  const currentKeyQuestions = useMemo(
    () =>
      tempQuestions.length > 0 ? tempQuestions : selectedTest.questions || [],
    [tempQuestions, selectedTest.questions],
  );

  const filteredIndexedQs = useMemo(() => {
    const qStr = keyFilter.trim().toLowerCase();
    const out = [];
    for (let i = 0; i < currentKeyQuestions.length; i++) {
      const q = currentKeyQuestions[i];
      if (!qStr || String(q?.text || "").toLowerCase().includes(qStr) || `q${i + 1}`.includes(qStr)) {
        out.push({ q, i });
      }
    }
    return out;
  }, [currentKeyQuestions, keyFilter]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      className="space-y-5 mb-10"
    >
      <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="w-10 h-10 rounded-xl bg-[#EFF3F8] hover:bg-slate-200 border border-[#CBD5E1] text-slate-700 flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0"
          >
            <i className="ti ti-arrow-left text-lg"></i>
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-xl font-black text-slate-900 tracking-tight m-0">
                Smart Answer Key &amp; Auto-Regrade
              </h2>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                Auto-Regrade
              </span>
            </div>
            <p className="text-xs text-slate-600 font-medium m-0 mt-0.5">
              Fix any question keys. All candidate scores recalculate automatically.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            disabled={isActionLoading}
            className="px-4 py-2.5 rounded-xl bg-[#EFF3F8] hover:bg-slate-200 text-slate-700 border border-[#CBD5E1] font-bold text-xs sm:text-sm cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={isActionLoading || isSubsLoading}
            className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs sm:text-sm transition-all shadow-xs active:scale-95 flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {isSubsLoading ? (
              <>
                <i className="ti ti-loader animate-spin text-sm"></i>
                <span>Syncing Submissions...</span>
              </>
            ) : isActionLoading ? (
              <>
                <i className="ti ti-loader animate-spin text-sm"></i>
                <span>Recalculating...</span>
              </>
            ) : (
              <>
                <i className="ti ti-recharging text-sm"></i>
                <span>Save Key &amp; Regrade</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Info + Quick Search */}
      <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-amber-900 font-semibold flex items-center gap-2">
          <i className="ti ti-info-circle text-amber-600 text-base shrink-0"></i>
          <span>
            {isSubsLoading ? (
              "Loading candidate submissions before enabling re-grade..."
            ) : (
              <>
                Saving updates all{" "}
                <strong>{selectedTest.submissions?.length || 0}</strong> candidate scores instantly.
              </>
            )}
          </span>
        </div>
        <input
          type="text"
          value={keyFilter}
          onChange={(e) => setKeyFilter(e.target.value)}
          placeholder="Filter questions (e.g. q5 or text)..."
          className="sm:w-64 px-3 py-2 bg-[#EFF3F8] border border-[#CBD5E1] rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-[#185FA5]"
        />
      </div>

      <div className="space-y-4">
        {filteredIndexedQs.map(({ q, i }) => {
          const originalQ =
            selectedTest.questions && selectedTest.questions[i];
          const isKeyChanged =
            originalQ &&
            (q.type === "integer"
              ? q.correctInt !== originalQ.correctInt
              : JSON.stringify(q.correct || []) !==
                JSON.stringify(originalQ.correct || []));

          return (
            <div
              key={i}
              className={`bg-[#FCFDFE] p-4 sm:p-6 rounded-2xl border transition-all shadow-2xs ${
                isKeyChanged
                  ? "border-amber-400 ring-2 ring-amber-100"
                  : "border-[#CBD5E1]"
              }`}
            >
              <div className="flex items-center justify-between gap-3 mb-3 pb-2.5 border-b border-[#E2E8F0] flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-1 rounded-lg bg-[#185FA5] text-white font-mono font-black text-xs">
                    Q.{i + 1}
                  </span>
                  <span className="text-[10px] font-extrabold uppercase text-slate-700 bg-[#EFF3F8] px-2 py-0.5 rounded border border-[#CBD5E1]">
                    {(q.type || "mcq").toUpperCase()}
                  </span>
                  {q.section && (
                    <span className="text-[10px] font-bold text-slate-600 bg-[#EFF3F8] px-2 py-0.5 rounded border border-[#CBD5E1]">
                      {q.section}
                    </span>
                  )}
                  <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    +{q.marks || 1} Marks
                  </span>
                </div>

                {isKeyChanged && (
                  <span className="text-[10px] font-extrabold uppercase text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-full border border-amber-300 flex items-center gap-1">
                    <i className="ti ti-check"></i> Key Modified
                  </span>
                )}
              </div>

              <div className="text-xs sm:text-sm font-semibold text-slate-900 mb-4 leading-relaxed">
                <StaticMath isBlock={false} html={q.text} />
              </div>

              {q.type === "mcq" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {(q.options || []).map((opt, j) => {
                    const isSelected = (q.correct || []).includes(j);
                    const optLetter = String.fromCharCode(65 + j);
                    return (
                      <button
                        key={j}
                        type="button"
                        onClick={() => onRekeyChange(i, "mcq", j)}
                        className={`p-3 rounded-xl border text-left transition-all flex items-center gap-2.5 cursor-pointer ${
                          isSelected
                            ? "bg-[#E8F1FA] border-[#185FA5] text-[#0F4378] ring-1 ring-[#6BA5DB]"
                            : "bg-[#EFF3F8] hover:bg-slate-100 border-[#CBD5E1] text-slate-700"
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center shrink-0 border ${
                            isSelected
                              ? "bg-[#185FA5] text-white border-[#185FA5]"
                              : "bg-[#FCFDFE] text-slate-600 border-[#CBD5E1]"
                          }`}
                        >
                          {optLetter}
                        </span>
                        <div className="text-xs font-semibold truncate">
                          <StaticMath isBlock={false} html={opt.text || opt} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {q.type === "msq" && (
                <div>
                  <div className="text-[11px] font-bold text-slate-500 mb-2 uppercase tracking-wider">
                    Select all correct choices (Multi-Select):
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {(q.options || []).map((opt, j) => {
                      const isSelected = (q.correct || []).includes(j);
                      const optLetter = String.fromCharCode(65 + j);
                      return (
                        <button
                          key={j}
                          type="button"
                          onClick={() => onRekeyChange(i, "msq", j)}
                          className={`p-3 rounded-xl border text-left transition-all flex items-center gap-2.5 cursor-pointer ${
                            isSelected
                              ? "bg-teal-50 border-teal-500 text-teal-900 ring-1 ring-teal-300"
                              : "bg-[#EFF3F8] hover:bg-slate-100 border-[#CBD5E1] text-slate-700"
                          }`}
                        >
                          <span
                            className={`w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center shrink-0 border ${
                              isSelected
                                ? "bg-teal-600 text-white border-teal-600"
                                : "bg-[#FCFDFE] text-slate-600 border-[#CBD5E1]"
                            }`}
                          >
                            {isSelected ? "✓" : optLetter}
                          </span>
                          <div className="text-xs font-semibold truncate">
                            <StaticMath isBlock={false} html={opt.text || opt} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {q.type === "integer" && (
                <div className="flex items-center gap-3 p-3.5 rounded-xl bg-[#EFF3F8] border border-[#CBD5E1] w-fit">
                  <span className="text-xs font-bold text-slate-700">
                    Correct Integer:
                  </span>
                  <input
                    type="number"
                    value={
                      q.correctInt !== undefined && q.correctInt !== null
                        ? q.correctInt
                        : ""
                    }
                    onChange={(e) =>
                      onRekeyChange(i, "integer", Number(e.target.value))
                    }
                    className="w-24 px-3 py-1.5 bg-[#FCFDFE] border-2 border-[#CBD5E1] rounded-lg text-sm font-black text-slate-900 text-center outline-none focus:border-[#185FA5]"
                    placeholder="e.g. 42"
                  />
                </div>
              )}

              {q.type === "subjective" && (
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs font-medium text-amber-900 flex items-center gap-2">
                  <i className="ti ti-info-circle text-base text-amber-600"></i>
                  <span>
                    Subjective questions are manually graded in the Submissions Ledger.
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Sticky Bottom Save Dock */}
      <div className="sticky bottom-16 md:bottom-6 z-40 bg-[#FCFDFE]/95 backdrop-blur-md p-3.5 sm:p-4 rounded-2xl border border-[#CBD5E1] shadow-lg flex items-center justify-between gap-3">
        <div className="text-xs font-bold text-slate-600">
          {filteredIndexedQs.length} of {currentKeyQuestions.length} Qs
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={isActionLoading}
            className="px-4 py-2 rounded-xl bg-[#EFF3F8] hover:bg-slate-200 text-slate-700 border border-[#CBD5E1] font-bold text-xs cursor-pointer"
          >
            Discard
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={isActionLoading}
            className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs shadow-xs flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {isActionLoading ? (
              <>
                <i className="ti ti-loader animate-spin text-sm"></i>
                <span>Recalculating...</span>
              </>
            ) : (
              <>
                <i className="ti ti-check text-sm"></i>
                <span>Save Key &amp; Regrade</span>
              </>
            )}
          </button>
        </div>
      </div>
    </motion.div>
  );
});

// 4. CLASSROOM SMARTBOARD / PROJECTOR MODAL
export const ProjectorSmartboardModal = memo(function ProjectorSmartboardModal({
  selectedTest,
  copiedCodeId,
  copiedLinkId,
  onCopyCode,
  onCopyLink,
  onClose,
}) {
  const [qrFailed, setQrFailed] = useState(false);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-md p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="bg-[#FCFDFE] rounded-3xl p-6 sm:p-8 max-w-lg w-full border border-[#CBD5E1] shadow-2xl relative text-center"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-[#EFF3F8] hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-all cursor-pointer"
        >
          <i className="ti ti-x text-lg"></i>
        </button>

        <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#0F4378] bg-[#E8F1FA] px-3 py-1 rounded-full border border-[#B6D2EE] inline-flex items-center gap-1.5 mb-2">
          <i className="ti ti-device-tv text-xs text-[#185FA5]"></i> Classroom Smartboard
        </span>
        <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight mb-1 truncate">
          {selectedTest.title}
        </h2>
        <p className="text-xs text-slate-600 font-medium mb-5">
          Project this code or QR for live classroom candidate intake.
        </p>

        <div className="bg-[#EFF3F8] border-2 border-dashed border-[#B6D2EE] rounded-2xl p-4 sm:p-5 mb-5">
          <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider block mb-1">
            Student Intake Code
          </span>
          <div className="font-mono text-3xl sm:text-5xl font-black text-[#185FA5] tracking-widest">
            {selectedTest.code}
          </div>
          <button
            type="button"
            onClick={(e) => onCopyCode(e, selectedTest.code, selectedTest.id)}
            className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FCFDFE] hover:bg-[#E8F1FA] text-slate-800 rounded-lg border border-[#CBD5E1] text-xs font-bold transition-all cursor-pointer"
          >
            <i
              className={`ti ${
                copiedCodeId === selectedTest.id
                  ? "ti-check text-emerald-600"
                  : "ti-copy text-[#185FA5]"
              }`}
            />
            <span>
              {copiedCodeId === selectedTest.id ? "Copied!" : "Copy Code"}
            </span>
          </button>
        </div>

        <div className="flex flex-col items-center justify-center mb-5">
          {qrFailed ? (
            <div className="w-40 h-40 sm:w-44 sm:h-44 p-4 bg-[#EFF3F8] rounded-2xl border border-dashed border-[#B6D2EE] flex flex-col items-center justify-center text-center gap-2">
              <i className="ti ti-wifi-off text-2xl text-[#185FA5]" />
              <span className="text-[11px] font-bold text-slate-700 leading-tight">
                QR unavailable offline. Share code:
              </span>
              <span className="font-mono text-sm font-black text-[#0F4378]">
                {selectedTest.code}
              </span>
            </div>
          ) : (
            <div className="p-3 bg-white rounded-2xl border border-[#CBD5E1] shadow-2xs">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(
                  typeof window !== "undefined"
                    ? `${window.location.origin}/student?code=${selectedTest.code}`
                    : `https://examitop.com/student?code=${selectedTest.code}`,
                )}`}
                alt="Scan to join exam"
                onError={() => setQrFailed(true)}
                className="w-36 h-36 sm:w-44 sm:h-44 object-contain"
              />
            </div>
          )}
          <span className="text-[11px] font-semibold text-slate-500 mt-2 flex items-center gap-1">
            <i className="ti ti-scan text-sm text-[#185FA5]"></i> Scan with phone camera to join
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => onCopyLink(e, selectedTest.code, selectedTest.id)}
            className="flex-1 py-2.5 bg-[#185FA5] hover:bg-[#144E8A] text-white font-black text-xs sm:text-sm rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95"
          >
            <i
              className={`ti ${
                copiedLinkId === selectedTest.id ? "ti-check" : "ti-link"
              }`}
            />
            <span>
              {copiedLinkId === selectedTest.id ? "Link Copied!" : "Copy Direct Link"}
            </span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 bg-[#EFF3F8] hover:bg-slate-200 text-slate-700 border border-[#CBD5E1] font-bold text-xs sm:text-sm rounded-xl cursor-pointer"
          >
            Close
          </button>
        </div>
      </motion.div>
    </div>
  );
});
