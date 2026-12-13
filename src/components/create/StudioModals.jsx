// src/components/create/StudioModals.jsx
"use client";

import { useEffect, useRef, useState } from "react";
import { copyTextSafe } from "../../lib/examinerDashboard";

export default function StudioModals({
  successModal,
  setSuccessModal,
  showToast,
  onNavigate,
  preFlightModalOpen,
  setPreFlightModalOpen,
  setHasReviewedSettings,
  setActiveTab,
  saveTest,
  title,
  subject,
  duration,
  totalMarks,
  calculatedExpectedMarks,
  autoSyncMarks,
  onSyncMarks,
  marksBreakdown,
  hasOptionalCap,
  negMarking,
  paperSummary,
  parsedSectionsArray,
  sectionRules,
  access,
  allowNav,
  allowChange,
  showPalette,
  randomOrder,
  shuffleOpts,
  antiCheat,
  fullScreenMode,
  resultVis,
  resultPublishTime,
  scoreVis,
  openDate,
  expiryDate,
  isOffline,
  isProcessingSave,
  mismatchModal,
  setMismatchModal,
  proceedWithSave,
  limitExceededModal,
  setLimitExceededModal,
  createGuideModalOpen,
  setCreateGuideModalOpen,
  guideActiveTab,
  setGuideActiveTab,
  onLoadGuideSample,
  sysAlert,
  setSysAlert,
}) {
  const [copiedKey, setCopiedKey] = useState(null);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => clearTimeout(copyTimerRef.current);
  }, []);

  const handleCopyText = async (text, key, toastLabel) => {
    await copyTextSafe(text);
    setCopiedKey(key);
    clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedKey(null), 2000);
    showToast(toastLabel);
  };

  const isMarksMismatched =
    !autoSyncMarks && Number(totalMarks) !== Number(calculatedExpectedMarks);

  return (
    <>
      {/* 1. CELEBRATORY PUBLISH SUCCESS MODAL */}
      {successModal && (
        <div className="fixed inset-0 z-[220] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/70 backdrop-blur-md animate-[fadeIn_0.15s_ease]">
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl border border-slate-200/80 animate-[popIn_0.22s_ease] max-h-[92dvh] flex flex-col">
            <div className="sm:hidden flex justify-center pt-2.5 pb-1 bg-gradient-to-r from-emerald-600 to-teal-600">
              <span className="w-10 h-1 rounded-full bg-white/40"></span>
            </div>

            {/* Celebratory Header Strip */}
            <div className="bg-gradient-to-br from-emerald-600 via-teal-600 to-indigo-700 px-5 py-5 sm:p-6 text-white text-center relative overflow-hidden">
              <div className="w-14 h-14 bg-white/15 backdrop-blur-xs text-white rounded-2xl flex items-center justify-center text-3xl mx-auto mb-3 border border-white/25 shadow-lg">
                <i className="ti ti-circle-check"></i>
              </div>
              <h2 className="text-lg sm:text-xl font-black tracking-tight">
                Assessment Published Live!
              </h2>
              <p className="text-xs text-emerald-100 font-medium mt-1 truncate max-w-[320px] mx-auto">
                {successModal.title || title || "Untitled Assessment"}
              </p>

              <div className="flex flex-wrap items-center justify-center gap-1.5 mt-3">
                <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-[10px] font-bold">
                  {successModal.mode}
                </span>
                {successModal.questionCount !== undefined && (
                  <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-[10px] font-bold">
                    {successModal.questionCount} Qs · {successModal.totalMarks} Marks
                  </span>
                )}
                {successModal.duration !== undefined && (
                  <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-[10px] font-bold">
                    {successModal.duration} Mins
                  </span>
                )}
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar">
              {/* Access Code Spotlight */}
              <div className="bg-slate-50 p-4 sm:p-5 rounded-2xl border-2 border-dashed border-slate-200 text-center space-y-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block">
                  {successModal.access === "open"
                    ? "Open Radar + Access Code"
                    : "Candidate Entry Code"}
                </span>
                <div className="text-3xl sm:text-4xl font-mono font-black text-blue-600 tracking-[0.22em] select-all">
                  {successModal.code}
                </div>
                <p className="text-[11px] text-slate-500 font-medium">
                  Share this code or direct portal link with your students
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(
                      successModal.code,
                      "code",
                      "✅ Access code copied!",
                    )
                  }
                  className={`py-3 px-4 font-bold rounded-xl text-xs transition-all flex items-center justify-center gap-2 shadow-sm cursor-pointer ${
                    copiedKey === "code"
                      ? "bg-emerald-600 text-white"
                      : "bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/20"
                  }`}
                >
                  <i
                    className={`ti ${copiedKey === "code" ? "ti-check" : "ti-copy"} text-sm`}
                  ></i>
                  <span>{copiedKey === "code" ? "Code Copied!" : "Copy Code"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const origin =
                      typeof window !== "undefined"
                        ? window.location.origin
                        : "";
                    const joinUrl = `${origin}/student?code=${encodeURIComponent(successModal.code)}`;
                    handleCopyText(
                      joinUrl,
                      "link",
                      "✅ Direct join link copied!",
                    );
                  }}
                  className={`py-3 px-4 font-bold rounded-xl text-xs transition-all border flex items-center justify-center gap-2 cursor-pointer ${
                    copiedKey === "link"
                      ? "bg-emerald-50 border-emerald-300 text-emerald-700"
                      : "bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-700"
                  }`}
                >
                  <i
                    className={`ti ${copiedKey === "link" ? "ti-check" : "ti-link"} text-sm`}
                  ></i>
                  <span>
                    {copiedKey === "link" ? "Link Copied!" : "Copy Join Link"}
                  </span>
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSuccessModal(null);
                    onNavigate("/tests");
                  }}
                  className="flex-1 py-3 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs transition-all flex items-center justify-center gap-1.5"
                >
                  <i className="ti ti-folders"></i>
                  <span>Open Assessment Vault</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSuccessModal(null)}
                  className="sm:w-28 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-all"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. RESPONSIVE PRE-PUBLISH EXAM REVIEW COMMAND CENTER */}
      {preFlightModalOpen && (
        <div className="fixed inset-0 z-[220] flex items-end sm:items-center justify-center p-0 sm:p-4 md:p-6 bg-slate-950/70 backdrop-blur-md animate-[fadeIn_0.15s_ease]">
          <div className="bg-white w-full sm:max-w-2xl md:max-w-4xl rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200/80 flex flex-col max-h-[92dvh] sm:max-h-[88dvh] overflow-hidden animate-[popIn_0.2s_ease]">
            {/* Mobile drag indicator */}
            <div className="sm:hidden flex justify-center pt-2.5 pb-1 bg-slate-900">
              <span className="w-10 h-1 rounded-full bg-white/30"></span>
            </div>

            {/* Pinned Dark Studio Header */}
            <div className="px-4 py-3.5 sm:px-6 sm:py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-500 to-indigo-500 text-white flex items-center justify-center text-lg shrink-0 shadow-md">
                  <i className="ti ti-clipboard-check"></i>
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black tracking-tight truncate">
                    Final Exam Review &amp; Publish
                  </h3>
                  <p className="text-[11px] text-slate-400 font-medium truncate">
                    Double-check paper marks, optional limits &amp; active exam rules
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                    isOffline
                      ? "bg-amber-500/15 text-amber-300 border-amber-400/30"
                      : "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                  }`}
                >
                  {isOffline ? "Local Device" : "Cloud Live"}
                </span>
                <button
                  type="button"
                  disabled={isProcessingSave}
                  onClick={() => setPreFlightModalOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-40 rounded-xl transition-colors"
                  aria-label="Close review modal"
                >
                  <i className="ti ti-x text-lg"></i>
                </button>
              </div>
            </div>

            {/* Scrollable Body: 2-column command grid on Laptop, vertical stack on Phone */}
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 sm:p-6 bg-slate-50/60">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5 items-start">
                {/* LEFT COLUMN: Paper Blueprint & Optional Marks Breakdown */}
                <div className="md:col-span-5 space-y-3.5">
                  <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3">
                    <div className="flex items-start justify-between gap-2.5 border-b border-slate-100 pb-3">
                      <div className="min-w-0">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                          Assessment Title
                        </span>
                        <h4 className="text-sm sm:text-base font-black text-slate-900 break-words leading-snug mt-0.5">
                          {title || "Untitled Assessment"}
                        </h4>
                        {subject && (
                          <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-bold border border-indigo-100">
                            {subject}
                          </span>
                        )}
                      </div>
                      <span className="px-2.5 py-1 rounded-xl bg-blue-600 text-white font-black text-xs shrink-0 shadow-2xs">
                        {paperSummary?.total ?? 0} Qs
                      </span>
                    </div>

                    {/* Question Type Pills */}
                    <div className="flex flex-wrap gap-1.5">
                      {paperSummary?.mcq > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-bold text-slate-700">
                          {paperSummary.mcq} MCQ
                        </span>
                      )}
                      {paperSummary?.msq > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-bold text-slate-700">
                          {paperSummary.msq} MSQ
                        </span>
                      )}
                      {paperSummary?.integer > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-bold text-slate-700">
                          {paperSummary.integer} Integer
                        </span>
                      )}
                      {paperSummary?.subjective > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-bold text-slate-700">
                          {paperSummary.subjective} Subjective
                        </span>
                      )}
                    </div>

                    {/* Metrics Row */}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] text-slate-400 uppercase font-bold block">
                          Duration
                        </span>
                        <span className="text-xs sm:text-sm font-black text-slate-900">
                          {duration}m
                        </span>
                      </div>
                      <div className="bg-blue-50/70 p-2.5 rounded-xl border border-blue-200/70">
                        <span className="text-[10px] text-blue-600 uppercase font-bold block">
                          Total Marks
                        </span>
                        <span className="text-xs sm:text-sm font-black text-blue-900">
                          {totalMarks}
                        </span>
                      </div>
                      <div className="bg-rose-50/60 p-2.5 rounded-xl border border-rose-200/60">
                        <span className="text-[10px] text-rose-500 uppercase font-bold block">
                          Negative
                        </span>
                        <span className="text-xs sm:text-sm font-black text-rose-700">
                          {negMarking > 0 ? `-${negMarking}` : "0"}
                        </span>
                      </div>
                    </div>

                    {/* Marks Sync Status or Quick Fix */}
                    {isMarksMismatched ? (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-2">
                        <div className="flex items-start gap-2 text-[11px] font-bold text-amber-900">
                          <i className="ti ti-alert-triangle text-amber-600 text-sm shrink-0 mt-0.5"></i>
                          <span>
                            Manual override active ({totalMarks} marks set, paper
                            sum is {calculatedExpectedMarks}).
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={onSyncMarks}
                          className="w-full py-2 px-3 bg-amber-600 hover:bg-amber-700 text-white font-black text-[11px] rounded-lg transition-colors flex items-center justify-center gap-1.5"
                        >
                          <i className="ti ti-refresh"></i>
                          <span>
                            Fix &amp; Auto-Sync to {calculatedExpectedMarks}{" "}
                            Marks
                          </span>
                        </button>
                      </div>
                    ) : (
                      <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5">
                          <i className="ti ti-circle-check text-emerald-600 text-sm"></i>
                          Marks Verified ({calculatedExpectedMarks} Marks)
                        </span>
                        {hasOptionalCap && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-black uppercase">
                            Optional Applied
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Section & Optional Rules Breakdown */}
                  {Array.isArray(marksBreakdown) && marksBreakdown.length > 0 && (
                    <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/90 shadow-2xs space-y-2">
                      <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center justify-between">
                        <span>Section &amp; Optional Scoring</span>
                        {parsedSectionsArray?.length > 0 && (
                          <span>{parsedSectionsArray.length} Sec</span>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        {marksBreakdown.map((sec) => (
                          <div
                            key={sec.section}
                            className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                              sec.isCapped
                                ? "bg-indigo-50/70 border-indigo-200"
                                : "bg-slate-50 border-slate-200/70"
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-slate-800 block truncate">
                                {sec.section}
                              </span>
                              <span className="text-[10px] font-semibold text-slate-500">
                                {sec.isCapped
                                  ? `Attempt any ${sec.countedQuestions} of ${sec.totalQuestions} Qs (capped)`
                                  : `${sec.totalQuestions} question${sec.totalQuestions > 1 ? "s" : ""}`}
                              </span>
                            </div>
                            <span className="font-black text-indigo-700 shrink-0">
                              {sec.expectedMarks}m
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* RIGHT COLUMN: Security, Candidate Behavior & Release Policies */}
                <div className="md:col-span-7 space-y-3.5">
                  <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3">
                    <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      Proctoring &amp; Access Controls
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {[
                        {
                          label: "Fullscreen Lock",
                          on: fullScreenMode,
                          val: fullScreenMode ? "ON (Locked)" : "OFF",
                          icon: "ti-arrows-maximize",
                        },
                        {
                          label: "Anti-Cheat Radar",
                          on: antiCheat,
                          val: antiCheat ? "3-Strike ON" : "Disabled",
                          icon: "ti-shield-check",
                        },
                        {
                          label: "Candidate Entry",
                          on: true,
                          val:
                            access === "open" ? "Open Radar" : "6-Digit Code",
                          icon: access === "open" ? "ti-radar" : "ti-key",
                        },
                      ].map((p) => (
                        <div
                          key={p.label}
                          className={`p-2.5 rounded-xl border flex sm:flex-col items-center sm:items-start justify-between gap-1.5 ${
                            p.on
                              ? "bg-emerald-50/50 border-emerald-200"
                              : "bg-slate-50 border-slate-200"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500">
                            <i
                              className={`ti ${p.icon} ${p.on ? "text-emerald-600" : "text-slate-400"}`}
                            ></i>
                            <span>{p.label}</span>
                          </div>
                          <span
                            className={`text-xs font-black ${
                              p.on ? "text-emerald-800" : "text-slate-600"
                            }`}
                          >
                            {p.val}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3">
                    <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      Candidate Experience &amp; Randomization
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {[
                        {
                          label: "Question Shuffle",
                          on: randomOrder,
                          val: randomOrder ? "Randomized" : "Fixed Order",
                        },
                        {
                          label: "Options Shuffle",
                          on: shuffleOpts,
                          val: shuffleOpts ? "Scrambled A–D" : "Fixed Order",
                        },
                        {
                          label: "Navigation",
                          on: allowNav,
                          val: allowNav ? "Free Move" : "Forward Only",
                        },
                        {
                          label: "Edit Answers",
                          on: allowChange,
                          val: allowChange ? "Allowed" : "Lock on Save",
                        },
                        {
                          label: "Q Palette",
                          on: showPalette,
                          val: showPalette ? "Visible" : "Hidden",
                        },
                      ].map((item) => (
                        <div
                          key={item.label}
                          className={`p-2.5 rounded-xl border ${
                            item.on
                              ? "bg-blue-50/50 border-blue-200/80"
                              : "bg-slate-50 border-slate-200/80"
                          }`}
                        >
                          <span className="text-[10px] font-bold text-slate-500 block">
                            {item.label}
                          </span>
                          <span
                            className={`text-xs font-black ${
                              item.on ? "text-blue-800" : "text-slate-600"
                            }`}
                          >
                            {item.val}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-indigo-500 block mb-0.5">
                        Result Release Policy
                      </span>
                      <span className="font-black text-slate-900 block">
                        {resultVis === "instant"
                          ? "Instant Results"
                          : resultVis === "scheduled"
                            ? `Scheduled (${resultPublishTime || "Not Set"})`
                            : "Manual Examiner Release"}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {scoreVis === "hide"
                          ? "Pass/Fail status only (Marks hidden)"
                          : "Full marks & solution breakdown"}
                      </span>
                    </div>

                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-0.5">
                        Hall Intake Window
                      </span>
                      {openDate && (
                        <span className="font-bold text-amber-700 block text-[11px]">
                          Opens: {openDate.replace("T", " ")}
                        </span>
                      )}
                      <span className="font-black text-slate-900 block">
                        {expiryDate
                          ? `Closes: ${expiryDate.replace("T", " ")}`
                          : openDate
                            ? "No Close Expiry Set"
                            : "Immediate / Always Open"}
                      </span>
                      {Object.keys(sectionRules || {}).some(
                        (s) => Number(sectionRules[s]) > 0,
                      ) && (
                        <span className="text-[11px] font-semibold text-indigo-600">
                          Section Attempt Caps Enforced
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Pinned Bottom Action Bar */}
            <div className="px-4 py-3.5 sm:px-6 bg-white border-t border-slate-200 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isProcessingSave}
                  onClick={() => setPreFlightModalOpen(false)}
                  className="flex-1 sm:flex-initial px-4 py-2.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 font-bold rounded-xl text-xs transition-colors"
                >
                  Back to Edit
                </button>
                <button
                  type="button"
                  disabled={isProcessingSave}
                  onClick={() => {
                    setPreFlightModalOpen(false);
                    setHasReviewedSettings(true);
                    setActiveTab("settings");
                  }}
                  className="flex-1 sm:flex-initial px-4 py-2.5 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-40 text-indigo-700 border border-indigo-200 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <i className="ti ti-adjustments"></i>
                  <span>Modify Settings</span>
                </button>
              </div>

              <button
                type="button"
                disabled={isProcessingSave}
                onClick={() => {
                  if (isProcessingSave) return;
                  setHasReviewedSettings(true);
                  saveTest(true, true);
                }}
                className="sm:min-w-[230px] py-3 px-6 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-80 disabled:cursor-wait text-white font-black rounded-xl text-xs sm:text-sm shadow-lg shadow-blue-600/25 flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer"
              >
                {isProcessingSave ? (
                  <>
                    <i className="ti ti-loader animate-spin text-base"></i>
                    <span>Publishing Assessment...</span>
                  </>
                ) : (
                  <>
                    <i className="ti ti-rocket text-base"></i>
                    <span>Confirm &amp; Publish Exam</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. MARKS AUTO-SYNC & MISMATCH VERIFICATION MODAL */}
      {mismatchModal && (
        <div className="fixed inset-0 z-[220] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/70 backdrop-blur-md animate-[fadeIn_0.15s_ease]">
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200/80 overflow-hidden animate-[popIn_0.2s_ease] max-h-[90dvh] flex flex-col">
            <div className="sm:hidden flex justify-center pt-2.5 pb-1 bg-amber-50">
              <span className="w-10 h-1 rounded-full bg-amber-300"></span>
            </div>

            <div className="p-5 sm:p-6 bg-amber-50/80 border-b border-amber-200/70 flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center text-2xl shrink-0 shadow-sm">
                <i className="ti ti-calculator"></i>
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-black text-slate-900">
                  Marks Mismatch Detected
                </h3>
                <p className="text-xs text-amber-900/80 font-medium">
                  Auto-Sync can fix your total marks cleanly before preview
                </p>
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar">
              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200">
                  <span className="text-[10px] font-black uppercase text-rose-500 block">
                    Entered Marks
                  </span>
                  <span className="text-2xl font-black text-rose-700">
                    {mismatchModal.entered}
                  </span>
                </div>
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                  <span className="text-[10px] font-black uppercase text-emerald-600 block">
                    Actual Paper Sum
                  </span>
                  <span className="text-2xl font-black text-emerald-700">
                    {mismatchModal.actual}
                  </span>
                </div>
              </div>

              {Array.isArray(mismatchModal.breakdown) &&
                mismatchModal.breakdown.length > 0 && (
                  <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200/80 space-y-1.5 text-xs">
                    <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      How {mismatchModal.actual} Marks Were Calculated:
                    </div>
                    {mismatchModal.breakdown.map((sec) => (
                      <div
                        key={sec.section}
                        className="flex items-center justify-between gap-2 text-slate-700"
                      >
                        <span className="font-semibold truncate">
                          {sec.section}{" "}
                          <span className="text-slate-400 font-normal">
                            ({sec.isCapped ? `Best ${sec.countedQuestions} of ${sec.totalQuestions}` : `${sec.totalQuestions} Qs`})
                          </span>
                        </span>
                        <span className="font-black text-slate-900 shrink-0">
                          {sec.expectedMarks}m
                        </span>
                      </div>
                    ))}
                  </div>
                )}

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onSyncMarks();
                    setMismatchModal(null);
                    setPreFlightModalOpen(true);
                  }}
                  className="w-full py-3 px-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black rounded-xl text-xs sm:text-sm shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer"
                >
                  <i className="ti ti-wand"></i>
                  <span>Auto-Sync to {mismatchModal.actual} &amp; Continue</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMismatchModal(null);
                      setHasReviewedSettings(true);
                      setActiveTab("settings");
                    }}
                    className="py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors"
                  >
                    Edit in Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMismatchModal(null);
                      setPreFlightModalOpen(true);
                    }}
                    className="py-2.5 px-3 bg-amber-100/80 hover:bg-amber-200/80 text-amber-900 font-bold rounded-xl text-xs transition-colors"
                  >
                    Keep Manual ({mismatchModal.entered})
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. ZERO TOKENS / QUOTA EXCEEDED MODAL */}
      {limitExceededModal && (
        <div className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-[fadeIn_0.15s_ease]">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 sm:p-8 text-center shadow-2xl border border-slate-100">
            <div className="w-14 h-14 bg-rose-50 text-rose-500 rounded-2xl flex items-center justify-center text-3xl mx-auto mb-4 border border-rose-100">
              <i className="ti ti-ban"></i>
            </div>
            <h3 className="text-xl font-black text-slate-900 mb-1">
              Tokens Exhausted
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 mb-6">
              You need at least 1 Test Token to publish to the cloud. Your test
              remains completely saved as a draft.
            </p>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => onNavigate("/pricing")}
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-sm shadow-md shadow-blue-600/20"
              >
                Upgrade Plan Now
              </button>
              <button
                type="button"
                onClick={() => setLimitExceededModal(false)}
                className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-sm"
              >
                Keep as Draft &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. IN-PAGE INTERACTIVE DETAILED GUIDE & SCHEMA MODAL */}
      {createGuideModalOpen && (
        <div className="fixed inset-0 z-[220] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/70 backdrop-blur-md animate-[fadeIn_0.15s_ease]">
          <div className="bg-white w-full sm:max-w-3xl rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col h-[94vh] sm:h-[88vh] max-h-[850px] border border-slate-100 animate-[popIn_0.2s_ease]">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50/90">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
                  <i className="ti ti-book text-lg"></i>
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900">
                    Test Creator Master Guide
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium">
                    In-depth guidance for JSON bulk import, proctoring security,
                    and formatting
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setCreateGuideModalOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-200 transition-colors"
                aria-label="Close guide modal"
              >
                <i className="ti ti-x text-lg"></i>
              </button>
            </div>

            <div className="px-3 sm:px-5 pt-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {[
                { key: "json", icon: "ti-code", label: "Bulk JSON & Schema", activeCls: "text-blue-600 border-blue-600" },
                { key: "security", icon: "ti-shield-alert", label: "Anti-Cheat & 3-Strikes", activeCls: "text-emerald-700 border-emerald-600" },
                { key: "math", icon: "ti-math-symbols", label: "Math & Chemistry", activeCls: "text-indigo-700 border-indigo-600" },
                { key: "settings", icon: "ti-adjustments", label: "Settings & Rules", activeCls: "text-slate-900 border-slate-900" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setGuideActiveTab(tab.key)}
                  className={`px-3 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 shrink-0 border-b-2 ${
                    guideActiveTab === tab.key
                      ? `bg-white ${tab.activeCls} shadow-xs`
                      : "text-slate-600 border-transparent hover:bg-slate-100"
                  }`}
                >
                  <i className={`ti ${tab.icon}`}></i>
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            <div className="flex-1 p-4 sm:p-6 overflow-y-auto custom-scrollbar space-y-4 text-xs">
              {guideActiveTab === "json" && (
                <div className="space-y-4 animate-[fadeIn_0.15s_ease]">
                  <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-2xl space-y-1.5">
                    <h4 className="font-black text-blue-900 text-sm flex items-center gap-1.5">
                      <i className="ti ti-wand text-blue-600"></i> How Bulk JSON
                      Works
                    </h4>
                    <p className="text-blue-800 leading-relaxed text-[11px] sm:text-xs">
                      Export questions from ChatGPT, Gemini, or legacy banks in
                      JSON format and import 50-100 questions in 1 click. Smart
                      Studio features a{" "}
                      <strong>0ms client-side auto-repair engine</strong> that
                      cleans formatting errors right in your browser.
                    </p>
                  </div>

                  <div className="bg-slate-950 rounded-2xl p-3.5 text-emerald-400 font-mono text-[10px] sm:text-[11px] space-y-1 border border-slate-800">
                    <div className="flex items-center justify-between text-slate-400 text-[10px] border-b border-slate-800 pb-1.5 mb-2">
                      <span className="font-bold">
                        Standard Question Array Schema
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const sample = [
                            {
                              type: "mcq",
                              text: "Find value of $\\int_0^1 x^2\\,dx$",
                              marks: 4,
                              section: "Physics",
                              options: ["1/3", "1/2", "1", "0"],
                              correct: [0],
                              explanation:
                                "Definite integral of x^2 is x^3/3.",
                            },
                            {
                              type: "integer",
                              text: "Number of carbon atoms in Benzene",
                              marks: 4,
                              section: "Chemistry",
                              figureType: "smiles",
                              figureData: "c1ccccc1",
                              correctInt: 6,
                            },
                          ];
                          onLoadGuideSample(JSON.stringify(sample, null, 2));
                          showToast("Copied sample into JSON Studio!");
                        }}
                        className="px-2 py-0.5 rounded bg-indigo-600 text-white font-bold hover:bg-indigo-500 transition-colors"
                      >
                        Load into Editor
                      </button>
                    </div>
                    <pre className="text-slate-300 leading-relaxed overflow-x-auto">
                      {`[
  {
    "type": "mcq", // "mcq" | "msq" | "integer" | "subjective"
    "text": "Question text with LaTeX ($...$ or $$...$$)",
    "marks": 4,
    "section": "Physics",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correct": [0], // 0-based: [0] = A, [1] = B, [2] = C, [3] = D
    "explanation": "Optional step-by-step solution"
  },
  {
    "type": "integer",
    "text": "Numerical value question",
    "marks": 4,
    "section": "Chemistry",
    "correctInt": 42
  }
]`}
                    </pre>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                      <span className="font-extrabold text-slate-800 block text-xs">
                        ⚡ Why LaTeX Needs Auto-Repair:
                      </span>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        In raw JSON, single backslashes like{" "}
                        <code>\\frac</code> or <code>\\sqrt</code> fail JSON
                        validation because &apos;\\f&apos; and &apos;\\s&apos;
                        are invalid escapes. Auto-repair doubles them (
                        <code>\\\\frac</code>) safely in 0ms without server
                        calls.
                      </p>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                      <span className="font-extrabold text-slate-800 block text-xs">
                        🛡️ Idempotency Guarantee:
                      </span>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        Repeated clicks on Auto-Repair will{" "}
                        <strong>never duplicate slashes</strong>. Valid escaped
                        slashes are recognized and untouched.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {guideActiveTab === "security" && (
                <div className="space-y-4 animate-[fadeIn_0.15s_ease]">
                  <div className="p-3.5 bg-rose-50/70 border border-rose-200 rounded-2xl space-y-1.5">
                    <h4 className="font-black text-rose-900 text-sm flex items-center gap-1.5">
                      <i className="ti ti-shield-alert text-rose-600"></i> The
                      3-Strike Auto-Submit Policy
                    </h4>
                    <p className="text-rose-800 leading-relaxed text-[11px] sm:text-xs">
                      When Anti-Cheat is active, student window focus and tab
                      changes are continuously tracked. A strict 3-strike policy
                      protects exam integrity against screen-switching.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 space-y-1">
                      <div className="font-black text-amber-800 text-xs flex items-center gap-1">
                        <span className="w-5 h-5 rounded-full bg-amber-600 text-white flex items-center justify-center text-[10px]">
                          1
                        </span>
                        <span>Strike 1: First Warning</span>
                      </div>
                      <p className="text-[11px] text-amber-900 leading-relaxed">
                        Immediate modal alert appears with an audio warning
                        chime. Violation #1 is logged in the candidate&apos;s
                        telemetry ledger.
                      </p>
                    </div>

                    <div className="p-3 rounded-2xl bg-orange-50 border border-orange-200 space-y-1">
                      <div className="font-black text-orange-800 text-xs flex items-center gap-1">
                        <span className="w-5 h-5 rounded-full bg-orange-600 text-white flex items-center justify-center text-[10px]">
                          2
                        </span>
                        <span>Strike 2: Final Notice</span>
                      </div>
                      <p className="text-[11px] text-orange-900 leading-relaxed">
                        Urgent high-priority red alert warning that exactly 1
                        violation remains before automatic submission.
                      </p>
                    </div>

                    <div className="p-3 rounded-2xl bg-rose-50 border border-rose-300 space-y-1">
                      <div className="font-black text-rose-800 text-xs flex items-center gap-1">
                        <span className="w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center text-[10px]">
                          3
                        </span>
                        <span>Strike 3: Auto-Submit</span>
                      </div>
                      <p className="text-[11px] text-rose-900 leading-relaxed">
                        Exam immediately freezes, current answers are committed,
                        and the paper is auto-submitted to Firebase marked as
                        &quot;Security Breach&quot;.
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                    <span className="font-bold text-slate-800 block text-xs">
                      Additional Built-in Protections:
                    </span>
                    <ul className="space-y-1 text-[11px] text-slate-600 list-disc pl-4 leading-relaxed">
                      <li>
                        <strong>Strict Fullscreen (ON by default):</strong>{" "}
                        Browser is locked into fullscreen before viewing
                        questions. Exiting triggers a strike.
                      </li>
                      <li>
                        <strong>Clipboard Lock:</strong> Right-click, Ctrl+C,
                        Ctrl+V, and Ctrl+U are disabled.
                      </li>
                      <li>
                        <strong>DevTools Lock:</strong> F12 and browser
                        inspection shortcuts are blocked.
                      </li>
                    </ul>
                  </div>
                </div>
              )}

              {guideActiveTab === "math" && (
                <div className="space-y-4 animate-[fadeIn_0.15s_ease]">
                  <div className="p-3.5 bg-indigo-50/70 border border-indigo-200 rounded-2xl space-y-1.5">
                    <h4 className="font-black text-indigo-900 text-sm flex items-center gap-1.5">
                      <i className="ti ti-math-symbols text-indigo-600"></i>{" "}
                      MathJax LaTeX &amp; SMILES Chemistry
                    </h4>
                    <p className="text-indigo-800 leading-relaxed text-[11px] sm:text-xs">
                      ExamiTop renders complex mathematical notation and
                      molecular structures in real-time vector graphics without
                      blurry image uploads.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <div className="p-3 bg-white border border-slate-200 rounded-2xl space-y-1.5 shadow-2xs">
                      <span className="font-bold text-slate-800 block text-xs">
                        Inline vs Display Math Equations:
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono text-slate-700">
                        <div className="p-2 bg-slate-50 rounded-lg border border-slate-200">
                          <span className="text-[10px] text-slate-400 block font-sans font-bold">
                            Inline ($...$)
                          </span>
                          $E = mc^2$
                        </div>
                        <div className="p-2 bg-slate-50 rounded-lg border border-slate-200">
                          <span className="text-[10px] text-slate-400 block font-sans font-bold">
                            Display Mode ($$...$$)
                          </span>
                          {"$$\\int_0^\\infty e^{-x}\\,dx = 1$$"}
                        </div>
                      </div>
                    </div>

                    <div className="p-3 bg-white border border-slate-200 rounded-2xl space-y-1.5 shadow-2xs">
                      <span className="font-bold text-slate-800 block text-xs">
                        SMILES Vector Chemistry Diagrams:
                      </span>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        Select figure type <strong>&quot;SMILES&quot;</strong>{" "}
                        in the question card and enter the molecular notation.
                        Examples:
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] font-mono">
                        <div className="p-2 bg-slate-50 rounded-lg border border-slate-200 text-slate-800">
                          <span className="font-bold block text-[10px] text-indigo-600">
                            c1ccccc1
                          </span>
                          Benzene
                        </div>
                        <div className="p-2 bg-slate-50 rounded-lg border border-slate-200 text-slate-800">
                          <span className="font-bold block text-[10px] text-indigo-600">
                            CC(=O)O
                          </span>
                          Acetic Acid
                        </div>
                        <div className="p-2 bg-slate-50 rounded-lg border border-slate-200 text-slate-800">
                          <span className="font-bold block text-[10px] text-indigo-600">
                            CCO
                          </span>
                          Ethanol
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {guideActiveTab === "settings" && (
                <div className="space-y-4 animate-[fadeIn_0.15s_ease]">
                  <div className="p-3.5 bg-slate-100 border border-slate-200 rounded-2xl space-y-1.5">
                    <h4 className="font-black text-slate-900 text-sm flex items-center gap-1.5">
                      <i className="ti ti-adjustments text-blue-600"></i>{" "}
                      Settings, Flexibility &amp; Publishing
                    </h4>
                    <p className="text-slate-700 leading-relaxed text-[11px] sm:text-xs">
                      Configure exam policies, timing, candidate entry codes,
                      and result visibility schedules.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                    <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1 shadow-2xs">
                      <span className="font-bold text-slate-900 block text-xs">
                        Free Navigation vs Forward-Only
                      </span>
                      <p className="text-slate-600 leading-relaxed">
                        When enabled, students can move freely back and forth.
                        When disabled, strict forward-only mode locks each
                        question once answered (CAT/GATE pattern).
                      </p>
                    </div>

                    <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1 shadow-2xs">
                      <span className="font-bold text-slate-900 block text-xs">
                        Shuffle Questions &amp; Options
                      </span>
                      <p className="text-slate-600 leading-relaxed">
                        Randomizes questions and scrambles A/B/C/D option order
                        uniquely per student to prevent screen-peeking, while
                        keeping &quot;All of the above&quot; pinned.
                      </p>
                    </div>

                    <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1 shadow-2xs">
                      <span className="font-bold text-slate-900 block text-xs">
                        Section Attempt Rules (JEE Style)
                      </span>
                      <p className="text-slate-600 leading-relaxed">
                        For sections with optional questions (e.g. Section B:
                        Attempt Any 5 of 10), set the limit and the engine
                        scores only the student&apos;s best 5 attempts.
                      </p>
                    </div>

                    <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1 shadow-2xs">
                      <span className="font-bold text-slate-900 block text-xs">
                        Result Visibility Modes
                      </span>
                      <p className="text-slate-600 leading-relaxed">
                        <strong>Instant:</strong> Scores and solutions
                        immediately visible on submit.{" "}
                        <strong>Scheduled:</strong> Released on future
                        date/time. <strong>Manual / Hidden:</strong> Examiner-only Vault
                        grading.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="p-3 sm:p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2.5">
              <span className="text-[11px] text-slate-500 font-medium text-center sm:text-left">
                Need more help? Check the complete documentation hub.
              </span>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => onNavigate("/guide?topic=create")}
                  className="flex-1 sm:flex-initial px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-xl border border-indigo-200 transition-colors flex items-center justify-center gap-1.5"
                >
                  <i className="ti ti-external-link"></i>
                  <span>Full Docs Page</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCreateGuideModalOpen(false)}
                  className="flex-1 sm:flex-initial px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition-colors text-center"
                >
                  Understood
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6. GENERIC SYSTEM ALERT MODAL */}
      {sysAlert && (
        <div className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-[fadeIn_0.15s_ease]">
          <div className="bg-white w-full max-w-sm rounded-3xl p-6 sm:p-7 text-center shadow-2xl border border-slate-100">
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center text-3xl mx-auto mb-3 border ${
                sysAlert.type === "error"
                  ? "bg-rose-50 text-rose-500 border-rose-100"
                  : sysAlert.type === "success"
                    ? "bg-emerald-50 text-emerald-500 border-emerald-100"
                    : "bg-amber-50 text-amber-500 border-amber-100"
              }`}
            >
              <i
                className={`ti ${
                  sysAlert.type === "error"
                    ? "ti-x"
                    : sysAlert.type === "success"
                      ? "ti-check"
                      : "ti-alert-triangle"
                }`}
              ></i>
            </div>
            <h4 className="text-base font-black text-slate-900 mb-1">
              {sysAlert.title}
            </h4>
            <p className="text-xs sm:text-sm text-slate-500 mb-5 leading-relaxed">
              {sysAlert.msg}
            </p>
            <button
              type="button"
              onClick={() => setSysAlert(null)}
              className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs sm:text-sm transition-all"
            >
              Understood
            </button>
          </div>
        </div>
      )}
    </>
  );
}
