// src/components/student/InstructionsView.jsx
"use client";
import { memo } from "react";

const InstructionsView = memo(function InstructionsView({
  activeTest,
  code,
  name,
  roll,
  draftToResume,
  paperMarksSummary,
  maxAllowedQuestions,
  isDeviceOnline,
  rulesAgreed,
  isExaminerDemo,
  onToggleRules,
  onGoBack,
  onStartExam,
}) {
  return (
    <div className="max-w-4xl mx-auto mt-2 sm:mt-6 bg-[#FCFDFE] rounded-3xl shadow-[0_16px_45px_-12px_rgba(15,23,42,0.1)] border border-[#CBD5E1] overflow-hidden animate-[fadeIn_0.35s_ease]">
      {/* Signature Top Accent Strip */}
      <div className="h-1.5 w-full bg-gradient-to-r from-[#185FA5] via-[#1E6BB8] to-[#0F766E]"></div>

      {/* Calm Ceramic Header */}
      <div className="bg-[#EFF3F8] border-b border-[#CBD5E1] p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="inline-flex items-center gap-1.5 bg-[#E8F1FA] border border-[#B6D2EE] text-[#0F4378] text-[11px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full">
            <i className="ti ti-books"></i> {activeTest?.subject || "General"}
          </span>
          <span className="inline-flex items-center gap-1 bg-[#FCFDFE] text-slate-700 text-[11px] font-mono font-bold px-2.5 py-1 rounded-full border border-[#CBD5E1]">
            #{activeTest?.code || code}
          </span>
          <span className="inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold px-2.5 py-1 rounded-full ml-auto">
            <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse"></span>
            Ready
          </span>
        </div>

        <h1 className="text-xl sm:text-3xl font-black text-slate-900 tracking-tight leading-tight mb-2.5">
          {activeTest?.title}
        </h1>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 font-semibold">
          <span className="flex items-center gap-1.5">
            <i className="ti ti-user-check text-[#185FA5]"></i>
            Candidate: <strong className="text-slate-900">{name}</strong>
          </span>
          {roll && (
            <span className="flex items-center gap-1.5">
              <i className="ti ti-id text-[#185FA5]"></i>
              Roll: <strong className="text-slate-900">{roll}</strong>
            </span>
          )}
        </div>
      </div>

      <div className="p-5 sm:p-8">
        {draftToResume && (
          <div className="bg-amber-50 text-amber-950 border border-amber-300 px-4 sm:px-5 py-4 rounded-2xl mb-6 flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 mt-0.5">
              <i
                className={`ti ${
                  draftToResume?.isExpired ? "ti-circle-check" : "ti-history"
                } text-xl`}
              ></i>
            </div>
            <div>
              <h4 className="text-sm font-black text-amber-950 mb-0.5">
                {draftToResume?.isExpired
                  ? "Exam Duration Concluded"
                  : "Active Session Restored"}
              </h4>
              <p className="text-xs sm:text-[13px] font-medium text-amber-900 leading-relaxed">
                {draftToResume?.isExpired
                  ? "Your allocated exam duration has ended. All saved answers are preserved safely. Submit below to generate your receipt."
                  : "We detected your saved attempt. Your responses and remaining time will resume right where you left off."}
              </p>
            </div>
          </div>
        )}

        {/* Metric Bento Tiles */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
          <div className="bg-[#EFF3F8] border border-[#CBD5E1] p-4 rounded-2xl flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-widest">
                Duration
              </span>
              <div className="w-7 h-7 rounded-lg bg-[#E8F1FA] border border-[#B6D2EE] text-[#185FA5] flex items-center justify-center text-sm">
                <i className="ti ti-clock"></i>
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-xl font-black text-slate-900">
                {activeTest?.duration}{" "}
                <span className="text-xs font-bold text-slate-500">Mins</span>
              </div>
              <div className="text-[11px] font-medium text-slate-600 mt-0.5">
                {Number(activeTest?.duration) >= 60
                  ? `${(Number(activeTest?.duration) / 60).toFixed(1)} Hours Total`
                  : "Timed Session"}
              </div>
            </div>
          </div>

          <div className="bg-[#EFF3F8] border border-[#CBD5E1] p-4 rounded-2xl flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-widest">
                Questions
              </span>
              <div className="w-7 h-7 rounded-lg bg-[#E8F1FA] border border-[#B6D2EE] text-[#185FA5] flex items-center justify-center text-sm">
                <i className="ti ti-file-text"></i>
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-xl font-black text-slate-900">
                {activeTest?.questions?.length || 0}{" "}
                <span className="text-xs font-bold text-slate-500">Items</span>
              </div>
              <div className="text-[11px] font-medium text-slate-600 mt-0.5">
                {activeTest?.sections?.length || 1} Section(s)
              </div>
            </div>
          </div>

          <div className="bg-[#EFF3F8] border border-[#CBD5E1] p-4 rounded-2xl flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-widest">
                Max Marks
              </span>
              <div className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center text-sm">
                <i className="ti ti-award"></i>
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-xl font-black text-emerald-800">
                {activeTest?.totalMarks || paperMarksSummary.expectedMarks}{" "}
                <span className="text-xs font-bold text-emerald-700">
                  Marks
                </span>
              </div>
              <div className="text-[11px] font-medium text-slate-600 mt-0.5">
                {maxAllowedQuestions} Counted Qs
              </div>
            </div>
          </div>

          <div className="bg-[#EFF3F8] border border-[#CBD5E1] p-4 rounded-2xl flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-widest">
                Marking
              </span>
              <div className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center text-sm">
                <i className="ti ti-target"></i>
              </div>
            </div>
            <div>
              <div className="text-sm sm:text-base font-black text-slate-900">
                <span className="text-emerald-700">
                  Correct: +
                  {activeTest?.questions?.length
                    ? Number(
                        (
                          (paperMarksSummary.expectedMarks ||
                            Number(activeTest.totalMarks) ||
                            0) / Math.max(1, maxAllowedQuestions)
                        ).toFixed(2),
                      )
                    : 4}
                </span>
              </div>
              <div className="text-[11px] font-bold mt-0.5">
                {activeTest?.negMarking ? (
                  <span className="text-rose-700">
                    Wrong: -{Math.abs(activeTest.negMarking)}
                  </span>
                ) : (
                  <span className="text-emerald-700">No Negative Marking</span>
                )}
              </div>
            </div>
          </div>
        </div>

        {activeTest?.sectionRules &&
          Object.keys(activeTest.sectionRules).some(
            (s) => Number(activeTest.sectionRules[s]) > 0,
          ) && (
            <div className="bg-[#E8F1FA]/75 border border-[#B6D2EE] p-4 rounded-2xl mb-6">
              <div className="text-[11px] font-extrabold text-[#0F4378] uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                <i className="ti ti-adjustments-alt text-[#185FA5] text-sm"></i>
                Section Attempt Limits
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                {Object.entries(activeTest.sectionRules).map(([sec, limit]) => {
                  const lim = Number(limit);
                  if (!lim || lim <= 0) return null;
                  return (
                    <div
                      key={sec}
                      className="bg-[#FCFDFE] border border-[#CBD5E1] px-3.5 py-2.5 rounded-xl flex items-center justify-between"
                    >
                      <span className="text-xs font-bold text-slate-800 truncate mr-2">
                        {sec}
                      </span>
                      <span className="text-[11px] font-black text-[#0F4378] bg-[#E8F1FA] px-2 py-0.5 rounded-lg border border-[#B6D2EE] shrink-0">
                        Max {lim} Qs
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

        {/* Readiness Strip */}
        <div className="mb-6">
          <div className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
            <i className="ti ti-checklist text-[#185FA5] text-sm"></i>{" "}
            Environment Check
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-[#EFF3F8] border border-[#CBD5E1] p-3.5 rounded-2xl flex items-start gap-3">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center text-base shrink-0 border ${activeTest?.fullScreenMode ? "bg-amber-50 text-amber-700 border-amber-200" : "bg-[#E8F1FA] text-[#185FA5] border-[#B6D2EE]"}`}
              >
                <i className="ti ti-maximize"></i>
              </div>
              <div>
                <div className="text-xs font-black text-slate-900">
                  {activeTest?.fullScreenMode
                    ? "Fullscreen Required"
                    : "Standard Display"}
                </div>
                <div className="text-[11px] text-slate-600 leading-snug mt-0.5">
                  {activeTest?.fullScreenMode
                    ? "Locks browser into fullscreen."
                    : "Runs cleanly in normal window."}
                </div>
              </div>
            </div>

            <div className="bg-[#EFF3F8] border border-[#CBD5E1] p-3.5 rounded-2xl flex items-start gap-3">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center text-base shrink-0 border ${isDeviceOnline ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-rose-50 text-rose-700 border-rose-200"}`}
              >
                <i
                  className={`ti ${isDeviceOnline ? "ti-wifi" : "ti-wifi-off"}`}
                ></i>
              </div>
              <div>
                <div className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                  <span>Auto-Save Drafts</span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${isDeviceOnline ? "bg-emerald-600" : "bg-amber-500"}`}
                  ></span>
                </div>
                <div className="text-[11px] text-slate-600 leading-snug mt-0.5">
                  Answers backup offline automatically.
                </div>
              </div>
            </div>

            <div className="bg-[#EFF3F8] border border-[#CBD5E1] p-3.5 rounded-2xl flex items-start gap-3">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center text-base shrink-0 border ${activeTest?.antiCheat ? "bg-rose-50 text-rose-700 border-rose-200" : "bg-emerald-50 text-emerald-700 border-emerald-200"}`}
              >
                <i className="ti ti-shield-lock"></i>
              </div>
              <div>
                <div className="text-xs font-black text-slate-900">
                  {activeTest?.antiCheat ? "Proctoring Active" : "Standard Mode"}
                </div>
                <div className="text-[11px] text-slate-600 leading-snug mt-0.5">
                  {activeTest?.antiCheat
                    ? "Tab-switch & focus changes are logged."
                    : "Standard assessment rules apply."}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Warm Paper-Calm Candidate Notice */}
        <div className="bg-[#FFFBEB] text-[#451A03] p-4 sm:p-5 rounded-2xl text-[12.5px] leading-relaxed mb-6 border border-[#FDE68A]">
          <div className="text-[#92400E] font-extrabold flex items-center gap-2 mb-2 text-sm">
            <i className="ti ti-alert-circle text-amber-600 text-base"></i>
            <span>Important Candidate Notice</span>
          </div>
          <ul className="space-y-1.5 text-[#78350F] text-xs sm:text-[12.5px]">
            <li className="flex items-start gap-2">
              <span className="text-amber-700 font-bold shrink-0">&bull;</span>
              <span>
                <strong>
                  Do not refresh or click the browser&apos;s Back button
                </strong>{" "}
                during the live exam.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-amber-700 font-bold shrink-0">&bull;</span>
              <span>
                Use the <strong>Question Navigator</strong> to jump across
                questions or mark items for review anytime.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-amber-700 font-bold shrink-0">&bull;</span>
              <span>
                When time expires, your saved responses are{" "}
                <strong>automatically locked and submitted</strong>.
              </span>
            </li>
          </ul>
        </div>

        <label className="flex items-start gap-3 p-3.5 rounded-2xl border border-[#CBD5E1] bg-[#EFF3F8] hover:bg-[#EAEFF5] cursor-pointer transition-colors mb-6 select-none">
          <input
            type="checkbox"
            checked={rulesAgreed}
            onChange={(e) => onToggleRules(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded accent-[#185FA5] border-slate-400 cursor-pointer"
          />
          <span className="text-xs font-bold text-slate-700 leading-relaxed">
            I have read and agree to all exam instructions and confirm that I
            will follow fair assessment conduct.
          </span>
        </label>

        <div className="flex flex-col sm:flex-row gap-3">
          {!draftToResume && (
            <button
              type="button"
              className="w-full sm:w-1/3 py-3.5 bg-[#EFF3F8] hover:bg-slate-200/80 border border-[#CBD5E1] text-slate-700 font-bold text-[14px] rounded-xl transition-all active:scale-[0.98] flex items-center justify-center gap-2 shrink-0 cursor-pointer"
              onClick={onGoBack}
            >
              <i className="ti ti-arrow-left"></i>
              <span>{isExaminerDemo ? "Exit Demo to Vault" : "Go Back"}</span>
            </button>
          )}

          <button
            type="button"
            className={`w-full ${draftToResume ? "" : "sm:w-2/3"} py-3.5 text-white font-black text-[15px] rounded-xl shadow-sm transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer ${
              rulesAgreed || draftToResume
                ? "bg-[#185FA5] hover:bg-[#144E8A] shadow-[#185FA5]/20"
                : "bg-slate-400 cursor-not-allowed opacity-60 shadow-none"
            }`}
            onClick={onStartExam}
            disabled={!rulesAgreed && !draftToResume}
          >
            <i
              className={`ti ${
                draftToResume?.isExpired ? "ti-send" : "ti-player-play"
              } text-lg`}
            ></i>
            <span>
              {draftToResume
                ? draftToResume?.isExpired
                  ? "Submit Completed Assessment"
                  : "Resume Assessment Now"
                : "Start Assessment Now"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
});
InstructionsView.displayName = "InstructionsView";

export default InstructionsView;
