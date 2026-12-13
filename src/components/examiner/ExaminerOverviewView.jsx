// src/components/examiner/ExaminerOverviewView.jsx
"use client";
import { memo, useState } from "react";
import { motion } from "framer-motion";
import { evaluateCutoffStatus } from "../../lib/examEngine";
import { getUnifiedExamLifecycleStatus } from "../../lib/scheduleEngine";
import { formatLastSeenAgo } from "../../lib/livePresenceEngine";
import { getSubjectBadgeStyle } from "./ExaminerVaultView";

export const TestCommandHeader = memo(function TestCommandHeader({
  selectedTest,
  nowTick,
  liveCount,
  liveCandidates = [],
  isRefreshingLive = false,
  onRefreshLive,
  copiedCodeId,
  copiedLinkId,
  onCopyCode,
  onCopyLink,
  onOpenProjector,
  onToggleStatus,
}) {
  const [showLiveDrawer, setShowLiveDrawer] = useState(false);
  const lifecycleStatus = getUnifiedExamLifecycleStatus(selectedTest, nowTick);
  const isLive = lifecycleStatus === "live";
  const isUpcoming = lifecycleStatus === "upcoming";
  const badge = getSubjectBadgeStyle(selectedTest.subject);
  const cutoffRule = evaluateCutoffStatus(
    0,
    selectedTest.totalMarks || 100,
    selectedTest,
  );

  return (
    <div className="bg-[#FCFDFE] rounded-2xl sm:rounded-3xl border border-[#CBD5E1] shadow-[0_8px_28px_-10px_rgba(15,23,42,0.08)] mb-5 overflow-hidden">
      <div className="h-1 w-full bg-gradient-to-r from-[#185FA5] via-sky-500 to-emerald-500" />
      <div className="p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-5">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
          <div
            className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center text-xl sm:text-2xl border shrink-0 ${badge.bg} shadow-2xs`}
          >
            <i className={badge.icon}></i>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider bg-[#EFF3F8] text-slate-700 px-2 py-0.5 rounded-md border border-[#CBD5E1]">
                {selectedTest.subject || "General"}
              </span>
              {selectedTest.isLocal && (
                <span className="text-[10px] font-extrabold uppercase tracking-wider bg-amber-50 text-amber-800 px-2 py-0.5 rounded-md border border-amber-200 flex items-center gap-1">
                  <i className="ti ti-device-floppy"></i> Local
                </span>
              )}
              {selectedTest.radarVisible && (
                <span className="text-[10px] font-extrabold uppercase tracking-wider bg-teal-50 text-teal-800 px-2 py-0.5 rounded-md border border-teal-200 flex items-center gap-1">
                  <i className="ti ti-radar text-xs"></i> Radar Active
                </span>
              )}
              {cutoffRule && (
                <span className="text-[10px] font-extrabold uppercase tracking-wider bg-amber-50 text-amber-800 px-2 py-0.5 rounded-md border border-amber-200 flex items-center gap-1">
                  <i className="ti ti-award text-xs"></i>
                  Pass ≥ {cutoffRule.cutoffMarks} Mks ({cutoffRule.cutoffPct}%)
                </span>
              )}
            </div>

            <h2 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight leading-snug truncate m-0">
              {selectedTest.title}
            </h2>

            <div className="flex items-center gap-2 sm:gap-3 mt-2 text-xs font-semibold text-slate-600 flex-wrap">
              <button
                type="button"
                onClick={(e) =>
                  onCopyCode(e, selectedTest.code, selectedTest.id)
                }
                className="inline-flex items-center gap-1 font-mono text-[11px] bg-[#EFF3F8] hover:bg-[#E8F1FA] text-slate-800 px-2 py-0.5 rounded-md border border-[#CBD5E1] font-bold transition-all cursor-pointer active:scale-95"
                title="Copy test code"
              >
                <span className="text-slate-400">#</span>
                <span>{selectedTest.code}</span>
                <i
                  className={`ti ${
                    copiedCodeId === selectedTest.id
                      ? "ti-check text-emerald-600"
                      : "ti-copy text-slate-400"
                  } text-[11px]`}
                />
              </button>

              <button
                type="button"
                onClick={(e) =>
                  onCopyLink(e, selectedTest.code, selectedTest.id)
                }
                className="inline-flex items-center gap-1 text-[11px] bg-[#E8F1FA] hover:bg-[#DCEAF7] text-[#0F4378] px-2.5 py-0.5 rounded-md border border-[#B6D2EE] font-extrabold transition-all cursor-pointer active:scale-95"
              >
                <i
                  className={`ti ${
                    copiedLinkId === selectedTest.id
                      ? "ti-check text-emerald-600"
                      : "ti-link text-[#185FA5]"
                  } text-xs`}
                />
                <span>
                  {copiedLinkId === selectedTest.id
                    ? "Link Copied!"
                    : "Copy Join Link"}
                </span>
              </button>

              <span className="text-slate-300 hidden sm:inline">&bull;</span>
              <span className="flex items-center gap-1 tabular-nums">
                <i className="ti ti-clock text-slate-400"></i>
                {selectedTest.duration}m
              </span>
              <span className="text-slate-300 hidden sm:inline">&bull;</span>
              <span className="flex items-center gap-1 tabular-nums">
                <i className="ti ti-target text-slate-400"></i>
                {selectedTest.totalMarks} Marks
              </span>
              <span className="text-slate-300 hidden sm:inline">&bull;</span>
              <span className="flex items-center gap-1 tabular-nums">
                <i className="ti ti-list-numbers text-slate-400"></i>
                {selectedTest.questionCount || selectedTest.questions?.length || 0}{" "}
                Qs
              </span>
            </div>
          </div>
        </div>

        {/* Live Telemetry + Projector + Intake Lock */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-[#E2E8F0]">
          <button
            type="button"
            onClick={() => {
              const next = !showLiveDrawer;
              setShowLiveDrawer(next);
              if (next && onRefreshLive) onRefreshLive();
            }}
            title="Inspect live active candidates"
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-extrabold transition-all cursor-pointer active:scale-95 touch-manipulation ${
              liveCount > 0
                ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200"
                : "bg-[#EFF3F8] hover:bg-slate-200/70 text-slate-600 border-[#CBD5E1]"
            }`}
          >
            {liveCount > 0 ? (
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
            ) : (
              <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
            )}
            <span className="tabular-nums">
              {liveCount > 0 ? `${liveCount} Live` : "0 Active"}
            </span>
            <i
              className={`ti ${
                showLiveDrawer ? "ti-chevron-up" : "ti-chevron-down"
              } text-[11px] opacity-70`}
            />
          </button>

          <button
            type="button"
            onClick={onOpenProjector}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E8F1FA] hover:bg-[#DCEAF7] text-[#0F4378] font-extrabold text-xs border border-[#B6D2EE] transition-all cursor-pointer active:scale-95 touch-manipulation"
          >
            <i className="ti ti-device-tv text-sm text-[#185FA5]"></i>
            <span>Smartboard</span>
          </button>

          <button
            type="button"
            onClick={onToggleStatus}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black transition-all shadow-2xs cursor-pointer active:scale-95 touch-manipulation ${
              isLive
                ? "bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100"
                : isUpcoming
                  ? "bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100"
                  : "bg-emerald-600 text-white hover:bg-emerald-700"
            }`}
          >
            <i
              className={`ti ${
                isLive ? "ti-lock" : isUpcoming ? "ti-clock-play" : "ti-door-enter"
              } text-sm`}
            />
            <span>
              {isLive ? "Lock Intake" : isUpcoming ? "Scheduled (Go Live)" : "Open Intake"}
            </span>
          </button>
        </div>
      </div>

      {/* Expandable Live Hall Telemetry Strip */}
      {showLiveDrawer && (
        <div className="px-4 py-3 sm:px-6 bg-[#F8FAFC] border-t border-[#E2E8F0]">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
              <i className="ti ti-activity-heartbeat text-emerald-600 text-sm"></i>
              <span>Active Exam Hall Telemetry</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600 tabular-nums">
                {liveCount} Verified Active
              </span>
            </div>
            {onRefreshLive && (
              <button
                type="button"
                disabled={isRefreshingLive}
                onClick={onRefreshLive}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer disabled:opacity-50"
              >
                <i
                  className={`ti ti-refresh text-xs ${
                    isRefreshingLive ? "animate-spin" : ""
                  }`}
                />
                <span>{isRefreshingLive ? "Syncing" : "Sync"}</span>
              </button>
            )}
          </div>

          {liveCandidates.length === 0 ? (
            <div className="py-3 px-3 rounded-xl bg-white border border-dashed border-slate-200 text-center text-xs text-slate-500 font-medium">
              No candidates currently have an active exam heartbeat (sessions expire automatically after 2 min of inactivity).
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-0.5">
              {liveCandidates.map((cand) => (
                <div
                  key={cand.uid}
                  className="px-3 py-2 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">
                      {cand.name}
                    </div>
                    <div className="text-[10.5px] font-mono font-semibold text-slate-500 truncate">
                      Roll: {cand.roll}
                    </div>
                  </div>
                  <div className="flex flex-col items-end shrink-0">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-extrabold uppercase ${
                        cand.step === "review"
                          ? "bg-amber-50 text-amber-700 border border-amber-200"
                          : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      }`}
                    >
                      {cand.step === "review" ? "Reviewing" : "Writing"}
                    </span>
                    <span className="text-[10px] text-slate-400 font-semibold mt-0.5 tabular-nums">
                      {formatLastSeenAgo(cand.ageMs)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

const ExaminerOverviewView = memo(function ExaminerOverviewView({
  selectedTest,
  copiedLinkId,
  onStartDemo,
  onOpenEditKey,
  onOpenAnalytics,
  onPrintPaper,
  onPublishResults,
  onCopyLink,
  onShareTest,
  onOpenProjector,
  onOpenEditSettings,
  onTriggerDelete,
}) {
  const cutoffRule = evaluateCutoffStatus(
    0,
    selectedTest.totalMarks || 100,
    selectedTest,
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-8">
      {/* LEFT 8 COLS: ACTION STUDIO & DISTRIBUTION */}
      <div className="lg:col-span-8 space-y-5">
        <div className="bg-[#FCFDFE] p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-[#CBD5E1] shadow-[0_6px_22px_-10px_rgba(15,23,42,0.07)]">
          <div className="flex items-center gap-2.5 pb-3.5 mb-4 border-b border-[#E2E8F0]">
            <div className="w-8 h-8 rounded-xl bg-[#E8F1FA] text-[#185FA5] flex items-center justify-center text-base border border-[#B6D2EE]">
              <i className="ti ti-apps"></i>
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 m-0">
                Examiner Action Studio
              </h3>
              <p className="text-[11px] text-slate-500 font-medium m-0">
                Primary evaluation, testing, and assessment utilities
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* 1. Student Simulator */}
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.985 }}
              onClick={onStartDemo}
              className="p-4 rounded-2xl bg-[#EFF3F8] hover:bg-[#E8F1FA] border border-[#CBD5E1] hover:border-[#6BA5DB] transition-all text-left group cursor-pointer flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="w-10 h-10 rounded-xl bg-[#FCFDFE] text-[#185FA5] flex items-center justify-center text-lg border border-[#B6D2EE]">
                  <i className="ti ti-device-laptop"></i>
                </div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0F4378] bg-[#E8F1FA] px-2 py-0.5 rounded-md border border-[#B6D2EE]">
                  Simulator
                </span>
              </div>
              <div>
                <div className="font-black text-sm text-slate-900 group-hover:text-[#185FA5]">
                  Student Simulator
                </div>
                <div className="text-[11px] text-slate-600 font-medium mt-0.5">
                  Experience exam &amp; timer as a candidate
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-[#CBD5E1]/70 flex items-center justify-between text-xs font-extrabold text-[#185FA5]">
                <span>Launch Demo</span>
                <i className="ti ti-arrow-right text-xs group-hover:translate-x-1 transition-transform"></i>
              </div>
            </motion.button>

            {/* 2. Edit Key & Auto-Regrade */}
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.985 }}
              onClick={onOpenEditKey}
              className="p-4 rounded-2xl bg-[#EFF3F8] hover:bg-amber-50/70 border border-[#CBD5E1] hover:border-amber-300 transition-all text-left group cursor-pointer flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="w-10 h-10 rounded-xl bg-[#FCFDFE] text-amber-600 flex items-center justify-center text-lg border border-amber-200">
                  <i className="ti ti-key"></i>
                </div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                  Auto-Regrade
                </span>
              </div>
              <div>
                <div className="font-black text-sm text-slate-900 group-hover:text-amber-800">
                  Edit Answer Key
                </div>
                <div className="text-[11px] text-slate-600 font-medium mt-0.5">
                  Fix keys &amp; recalculate all candidate scores
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-[#CBD5E1]/70 flex items-center justify-between text-xs font-extrabold text-amber-700">
                <span>Manage Key</span>
                <i className="ti ti-arrow-right text-xs group-hover:translate-x-1 transition-transform"></i>
              </div>
            </motion.button>

            {/* 3. Class Analytics */}
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.985 }}
              onClick={onOpenAnalytics}
              className="p-4 rounded-2xl bg-[#EFF3F8] hover:bg-emerald-50/70 border border-[#CBD5E1] hover:border-emerald-300 transition-all text-left group cursor-pointer flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="w-10 h-10 rounded-xl bg-[#FCFDFE] text-emerald-600 flex items-center justify-center text-lg border border-emerald-200">
                  <i className="ti ti-chart-donut-2"></i>
                </div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                  Insights
                </span>
              </div>
              <div>
                <div className="font-black text-sm text-slate-900 group-hover:text-emerald-800">
                  Class Analytics
                </div>
                <div className="text-[11px] text-slate-600 font-medium mt-0.5">
                  Pass/Fail rate, toppers &amp; item analysis
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-[#CBD5E1]/70 flex items-center justify-between text-xs font-extrabold text-emerald-700">
                <span>View Analytics</span>
                <i className="ti ti-arrow-right text-xs group-hover:translate-x-1 transition-transform"></i>
              </div>
            </motion.button>

            {/* 4. Printable Paper */}
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.985 }}
              onClick={onPrintPaper}
              className="p-4 rounded-2xl bg-[#EFF3F8] hover:bg-teal-50/70 border border-[#CBD5E1] hover:border-teal-300 transition-all text-left group cursor-pointer flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="w-10 h-10 rounded-xl bg-[#FCFDFE] text-teal-700 flex items-center justify-center text-lg border border-teal-200">
                  <i className="ti ti-printer"></i>
                </div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-teal-800 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">
                  PDF Paper
                </span>
              </div>
              <div>
                <div className="font-black text-sm text-slate-900 group-hover:text-teal-800">
                  Printable Question Paper
                </div>
                <div className="text-[11px] text-slate-600 font-medium mt-0.5">
                  XSS-safe printable paper with MathJax &amp; diagrams
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-[#CBD5E1]/70 flex items-center justify-between text-xs font-extrabold text-teal-700">
                <span>Print PDF</span>
                <i className="ti ti-arrow-right text-xs group-hover:translate-x-1 transition-transform"></i>
              </div>
            </motion.button>
          </div>
        </div>

        {/* Results Release Card */}
        <div className="bg-[#FCFDFE] p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-[#CBD5E1] shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#E8F1FA] text-[#185FA5] flex items-center justify-center text-xl border border-[#B6D2EE] shrink-0">
              <i className="ti ti-file-certificate"></i>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-sm font-black text-slate-900 m-0">
                  Assessment Results Release
                </h4>
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-[#EFF3F8] text-slate-700 border border-[#CBD5E1]">
                  {selectedTest.resultVis || "instant"}
                </span>
              </div>
              <p className="text-xs text-slate-600 font-medium mt-0.5 m-0">
                {!selectedTest.released &&
                (selectedTest.resultVis === "manual" ||
                  selectedTest.resultVis === "hidden")
                  ? "Results are held privately until you choose to publish them."
                  : selectedTest.resultVis === "scheduled" && !selectedTest.released
                    ? `Auto-release scheduled for ${
                        selectedTest.resultPublishTime
                          ? new Date(selectedTest.resultPublishTime).toLocaleString(
                              "en-IN",
                              { dateStyle: "short", timeStyle: "short" },
                            )
                          : "specified time"
                      }.`
                    : "Students can inspect marks, scorecards & official keys."}
              </p>
            </div>
          </div>

          <div className="w-full sm:w-auto shrink-0">
            {!selectedTest.released &&
            (selectedTest.resultVis === "manual" ||
              selectedTest.resultVis === "hidden") ? (
              <button
                type="button"
                onClick={onPublishResults}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#185FA5] hover:bg-[#144E8A] text-white font-black text-xs transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer active:scale-95"
              >
                <i className="ti ti-send text-sm"></i>
                <span>Publish Results Now</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-extrabold">
                <i className="ti ti-check text-sm text-emerald-600"></i>
                <span>Results Published</span>
              </div>
            )}
          </div>
        </div>

        {/* Distribution Channels */}
        <div className="bg-[#FCFDFE] p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-[#CBD5E1] shadow-2xs">
          <div className="flex items-center justify-between mb-3.5">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center text-base border border-emerald-200">
                <i className="ti ti-share"></i>
              </div>
              <h4 className="text-sm font-black text-slate-900 m-0">
                Distribute Assessment
              </h4>
            </div>
            <span className="text-[11px] text-slate-500 font-semibold hidden sm:inline">
              Quick student share channels
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={onCopyLink}
              className="p-3 rounded-xl bg-[#EFF3F8] hover:bg-[#E8F1FA] text-slate-800 font-extrabold text-xs border border-[#CBD5E1] transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95"
            >
              <i
                className={`ti ${
                  copiedLinkId === selectedTest.id
                    ? "ti-check text-emerald-600"
                    : "ti-link text-[#185FA5]"
                } text-xl`}
              />
              <span>{copiedLinkId === selectedTest.id ? "Copied!" : "Copy Link"}</span>
            </button>

            <button
              type="button"
              onClick={() => onShareTest("whatsapp")}
              className="p-3 rounded-xl bg-emerald-50/75 hover:bg-emerald-100/80 text-emerald-900 font-extrabold text-xs border border-emerald-200 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95"
            >
              <i className="ti ti-brand-whatsapp text-xl text-emerald-600"></i>
              <span>WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={() => onShareTest("telegram")}
              className="p-3 rounded-xl bg-sky-50/75 hover:bg-sky-100/80 text-sky-900 font-extrabold text-xs border border-sky-200 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95"
            >
              <i className="ti ti-brand-telegram text-xl text-sky-600"></i>
              <span>Telegram</span>
            </button>

            <button
              type="button"
              onClick={onOpenProjector}
              className="p-3 rounded-xl bg-teal-50/75 hover:bg-teal-100/80 text-teal-900 font-extrabold text-xs border border-teal-200 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95"
            >
              <i className="ti ti-qrcode text-xl text-teal-700"></i>
              <span>Show QR</span>
            </button>
          </div>
        </div>
      </div>

      {/* RIGHT 4 COLS: EXAM PARAMETERS & TRASH */}
      <div className="lg:col-span-4 space-y-5">
        <div className="bg-[#FCFDFE] p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-[#CBD5E1] shadow-2xs">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2">
              <i className="ti ti-adjustments-horizontal text-[#185FA5] text-lg"></i>
              <h4 className="text-sm font-black text-slate-900 m-0">
                Exam Parameters
              </h4>
            </div>
            <button
              type="button"
              onClick={onOpenEditSettings}
              className="text-[11px] font-extrabold text-[#0F4378] bg-[#E8F1FA] hover:bg-[#DCEAF7] px-2.5 py-1 rounded-lg border border-[#B6D2EE] transition-colors cursor-pointer"
            >
              Edit Settings
            </button>
          </div>

          <div className="space-y-2 text-xs font-semibold">
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#EFF3F8] border border-[#DCE5F0]">
              <span className="text-slate-600">Time Limit</span>
              <span className="font-extrabold text-slate-900 tabular-nums">
                {selectedTest.duration} Minutes
              </span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#EFF3F8] border border-[#DCE5F0]">
              <span className="text-slate-600">Negative Marking</span>
              <span className="font-extrabold text-rose-700 tabular-nums">
                -{selectedTest.negMarking || 0} / wrong
              </span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#EFF3F8] border border-[#DCE5F0]">
              <span className="text-slate-600">Passing Cutoff</span>
              {cutoffRule ? (
                <span className="font-extrabold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 tabular-nums">
                  ≥ {cutoffRule.cutoffMarks} Mks ({cutoffRule.cutoffPct}%)
                </span>
              ) : (
                <span className="text-slate-500 font-bold">Off (Not Set)</span>
              )}
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#EFF3F8] border border-[#DCE5F0]">
              <span className="text-slate-600">Result Policy</span>
              <span className="font-extrabold text-slate-900 capitalize">
                {selectedTest.resultVis || "Instant"}
              </span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#EFF3F8] border border-[#DCE5F0]">
              <span className="text-slate-600">Radar Discovery</span>
              {selectedTest.radarVisible ? (
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                  ON RADAR
                </span>
              ) : (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#FCFDFE] text-slate-500 border border-[#CBD5E1]">
                  DIRECT ONLY
                </span>
              )}
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#EFF3F8] border border-[#DCE5F0]">
              <span className="text-slate-600">Direct Entry Link</span>
              {selectedTest.directEntry ? (
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                  ACTIVE
                </span>
              ) : (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#FCFDFE] text-slate-500 border border-[#CBD5E1]">
                  DISABLED
                </span>
              )}
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#EFF3F8] border border-[#DCE5F0]">
              <span className="text-slate-600">Paper Scale</span>
              <span className="font-extrabold text-slate-900 tabular-nums">
                {selectedTest.questionCount || selectedTest.questions?.length || 0}{" "}
                Qs &bull; {selectedTest.totalMarks || 100} Mks
              </span>
            </div>
          </div>
        </div>

        {/* Trash & Archive */}
        <div className="bg-[#FCFDFE] p-5 rounded-2xl border border-rose-200 shadow-2xs">
          <div className="flex items-center gap-2 mb-2 text-rose-700 font-extrabold text-xs uppercase tracking-wider">
            <i className="ti ti-trash text-base"></i>
            <span>Trash &amp; Archive</span>
          </div>
          <p className="text-xs text-slate-600 font-medium leading-relaxed mb-4">
            Remove this exam from your active vault. Past student submissions remain preserved.
          </p>
          <button
            type="button"
            onClick={onTriggerDelete}
            className="w-full py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-extrabold text-xs border border-rose-200 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95"
          >
            <i className="ti ti-trash text-sm"></i>
            <span>Move to Trash</span>
          </button>
        </div>
      </div>
    </div>
  );
});
ExaminerOverviewView.displayName = "ExaminerOverviewView";

export default ExaminerOverviewView;
