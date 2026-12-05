// src/components/student/SubmitReviewPage.jsx
"use client";
import { memo } from "react";
import ExamTimerPill from "./ExamTimerPill";

/**
 * Full-Screen Dedicated Submission Review Page (Desktop 2-Column + Mobile App View).
 * Lets the candidate inspect every section's status, jump straight to any question in 1 tap,
 * and confirm submission while the live timer keeps running safely.
 */
const SubmitReviewPage = memo(function SubmitReviewPage({
  testTitle,
  candidateName,
  candidateRoll,
  examStats,
  visitedQs,
  getRemainingSeconds,
  isNavAllowed,
  isSubmitting,
  onBackToQuestions,
  onJumpToQuestion,
  onTimeExpired,
  onConfirmSubmit,
}) {
  return (
    <div className="max-w-5xl mx-auto pb-28 lg:pb-10 animate-[fadeIn_0.25s_ease]">
      {/* Sticky Review Page Top Bar */}
      <div className="sticky top-0 z-[100] bg-[#FCFDFE]/95 backdrop-blur-md border border-[#CBD5E1] rounded-2xl shadow-[0_4px_20px_-6px_rgba(15,23,42,0.08)] mb-5 px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToQuestions}
            disabled={isSubmitting}
            className="px-3 py-2 rounded-xl bg-[#EFF3F8] hover:bg-slate-200/80 border border-[#CBD5E1] text-slate-700 font-extrabold text-xs sm:text-sm flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shrink-0"
          >
            <i className="ti ti-arrow-left text-base"></i>
            <span className="hidden sm:inline">Back to Paper</span>
          </button>

          <div className="min-w-0">
            <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#185FA5]">
              Final Pre-Submit Review
            </div>
            <h1 className="text-sm sm:text-base font-black text-slate-900 truncate">
              {testTitle || "Assessment"}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <ExamTimerPill
            getRemainingSeconds={getRemainingSeconds}
            isActive={true}
            onTimeExpired={onTimeExpired}
          />
        </div>
      </div>

      {/* Main Responsive Layout (Desktop 2-col, Mobile stacked) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 8 Columns: Metrics + Interactive Section-by-Section Status Chips */}
        <div className="lg:col-span-8 space-y-5">
          {/* 4 Metric Overview Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl p-4 shadow-2xs">
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5 mb-1">
                <i className="ti ti-circle-check-filled text-sm"></i> Attempted
              </div>
              <div className="text-2xl sm:text-3xl font-black text-emerald-800 font-mono">
                {examStats.answeredCount}
              </div>
              <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                of {examStats.maxAllowedQuestions} allowed
              </div>
            </div>

            <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl p-4 shadow-2xs">
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-amber-700 flex items-center gap-1.5 mb-1">
                <i className="ti ti-bookmark-filled text-sm"></i> Review
              </div>
              <div className="text-2xl sm:text-3xl font-black text-amber-800 font-mono">
                {examStats.markedCount}
              </div>
              <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                marked items
              </div>
            </div>

            <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl p-4 shadow-2xs">
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5 mb-1">
                <i className="ti ti-clock-pause text-sm"></i> Unanswered
              </div>
              <div className="text-2xl sm:text-3xl font-black text-slate-800 font-mono">
                {examStats.rawLeftCount}
              </div>
              <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                skipped / blank
              </div>
            </div>

            <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl p-4 shadow-2xs">
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#0F4378] flex items-center gap-1.5 mb-1">
                <i className="ti ti-chart-pie text-sm"></i> Progress
              </div>
              <div className="text-2xl sm:text-3xl font-black text-[#185FA5] font-mono">
                {examStats.completionPct}%
              </div>
              <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                completion rate
              </div>
            </div>
          </div>

          {/* Section Breakdown with Interactive Question Chips */}
          <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl p-5 sm:p-6 shadow-[0_6px_22px_-6px_rgba(15,23,42,0.07)]">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-4 border-b border-[#E2E8F0]">
              <div>
                <h2 className="text-base font-black text-slate-900">
                  Section-Wise Response Check
                </h2>
                <p className="text-xs font-medium text-slate-500 mt-0.5">
                  {isNavAllowed
                    ? "Tap any question number below to jump straight back and inspect your answer."
                    : "Forward-only mode active: inspect your section totals before locking."}
                </p>
              </div>
              <div className="flex items-center gap-2 text-[10.5px] font-bold text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-emerald-600"></span> Done
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-amber-400"></span> Review
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-rose-400"></span> Seen
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-[#FCFDFE] border border-[#CBD5E1]"></span> Blank
                </span>
              </div>
            </div>

            <div className="space-y-4">
              {examStats.sections.map((sec) => (
                <div
                  key={sec.key}
                  className="bg-[#EFF3F8] border border-[#CBD5E1] rounded-2xl p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-[#E8F1FA] border border-[#B6D2EE] text-[#185FA5] flex items-center justify-center text-xs">
                        <i className="ti ti-folder"></i>
                      </span>
                      <span className="text-sm font-black text-slate-900">
                        {sec.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-slate-700">
                        {sec.attemptedCount} / {sec.totalCount} Qs
                      </span>
                      <span
                        className={`text-[10.5px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                          sec.isComplete
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : sec.attemptedCount > 0
                              ? "bg-[#E8F1FA] text-[#0F4378] border-[#B6D2EE]"
                              : "bg-[#FCFDFE] text-slate-600 border-[#CBD5E1]"
                        }`}
                      >
                        {sec.hasLimit
                          ? `${sec.attemptedCount}/${sec.targetLimit} Max`
                          : sec.isComplete
                            ? "Complete"
                            : sec.attemptedCount > 0
                              ? "Partial"
                              : "Unattempted"}
                      </span>
                    </div>
                  </div>

                  {/* Interactive Question Pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {sec.questions.map((q) => {
                      const seen = Boolean(visitedQs?.[q.qIndex]);
                      let pillStyle =
                        "bg-[#FCFDFE] text-slate-600 border border-[#CBD5E1] hover:border-[#185FA5]";
                      if (q.answered && q.marked) {
                        pillStyle =
                          "bg-[#0F766E] text-white border border-[#0D9488]";
                      } else if (q.marked) {
                        pillStyle =
                          "bg-amber-100 text-amber-950 border border-amber-400";
                      } else if (q.answered) {
                        pillStyle =
                          "bg-emerald-600 text-white border border-emerald-700";
                      } else if (seen) {
                        pillStyle =
                          "bg-rose-50 text-rose-700 border border-rose-300";
                      }

                      return (
                        <button
                          key={q.qIndex}
                          type="button"
                          disabled={!isNavAllowed}
                          onClick={() => onJumpToQuestion(q.qIndex)}
                          className={`relative min-w-[36px] h-8 px-2 rounded-lg text-xs font-black transition-all ${
                            isNavAllowed
                              ? "cursor-pointer active:scale-95"
                              : "opacity-80 cursor-default"
                          } ${pillStyle}`}
                          title={`Question ${q.num}${
                            isNavAllowed ? " — click to inspect" : ""
                          }`}
                        >
                          {q.num}
                          {q.answered && q.marked && (
                            <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-amber-300"></span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right 4 Columns: Sticky Confirmation Panel (Desktop) */}
        <div className="lg:col-span-4 lg:sticky lg:top-20">
          <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl p-5 sm:p-6 shadow-[0_6px_22px_-6px_rgba(15,23,42,0.08)] space-y-4">
            <div className="flex items-center gap-3 pb-3.5 border-b border-[#E2E8F0]">
              <div className="w-11 h-11 rounded-xl bg-[#E8F1FA] border border-[#B6D2EE] text-[#185FA5] flex items-center justify-center text-xl shrink-0">
                <i className="ti ti-rosette-discount-check"></i>
              </div>
              <div className="min-w-0">
                <div className="text-sm font-black text-slate-900">
                  Ready to Submit?
                </div>
                <div className="text-xs font-semibold text-slate-500 truncate">
                  {candidateName} {candidateRoll ? `• ${candidateRoll}` : ""}
                </div>
              </div>
            </div>

            {examStats.markedCount > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs font-semibold text-amber-950 flex items-start gap-2">
                <i className="ti ti-bookmark-filled text-amber-600 text-sm mt-0.5 shrink-0"></i>
                <span>
                  You have <strong>{examStats.markedCount}</strong> question(s) marked for review. You can still go back to check them.
                </span>
              </div>
            )}

            {examStats.remainingCount > 0 && (
              <div className="bg-[#EFF3F8] border border-[#CBD5E1] rounded-xl p-3 text-xs font-semibold text-slate-700 flex items-start gap-2">
                <i className="ti ti-info-circle text-[#185FA5] text-sm mt-0.5 shrink-0"></i>
                <span>
                  <strong>{examStats.remainingCount}</strong> allowed question(s) are still unattempted.
                </span>
              </div>
            )}

            <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-3 text-[11.5px] font-semibold text-rose-900 flex items-start gap-2">
              <i className="ti ti-lock text-rose-600 text-sm mt-0.5 shrink-0"></i>
              <span>
                Once confirmed, your answers are locked permanently for server grading and cannot be edited.
              </span>
            </div>

            {/* Desktop Submit Actions */}
            <div className="hidden lg:flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={onConfirmSubmit}
                disabled={isSubmitting}
                className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-black text-sm shadow-xs transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <i className="ti ti-check text-base"></i>
                <span>Confirm &amp; Submit Exam</span>
              </button>

              <button
                type="button"
                onClick={onBackToQuestions}
                disabled={isSubmitting}
                className="w-full py-3 px-4 rounded-xl bg-[#EFF3F8] hover:bg-slate-200/80 border border-[#CBD5E1] text-slate-700 font-extrabold text-sm transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <i className="ti ti-arrow-left text-sm"></i>
                <span>Return to Questions</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Fixed Mobile Bottom Action Dock on Review Page */}
      <div
        className="lg:hidden fixed bottom-0 left-0 right-0 z-[95] bg-[#FCFDFE]/95 backdrop-blur-md border-t border-[#CBD5E1] px-4 py-3 shadow-[0_-6px_24px_rgba(15,23,42,0.08)] flex items-center gap-2.5"
        style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
      >
        <button
          type="button"
          onClick={onBackToQuestions}
          disabled={isSubmitting}
          className="px-4 py-3 rounded-xl bg-[#EFF3F8] border border-[#CBD5E1] text-slate-700 font-extrabold text-xs flex items-center justify-center gap-1.5 shrink-0 active:scale-95 transition-all cursor-pointer"
        >
          <i className="ti ti-arrow-left text-sm"></i>
          <span>Edit Answers</span>
        </button>

        <button
          type="button"
          onClick={onConfirmSubmit}
          disabled={isSubmitting}
          className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-xs flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
        >
          <i className="ti ti-check text-base"></i>
          <span>Confirm &amp; Submit</span>
        </button>
      </div>
    </div>
  );
});

SubmitReviewPage.displayName = "SubmitReviewPage";
export default SubmitReviewPage;
