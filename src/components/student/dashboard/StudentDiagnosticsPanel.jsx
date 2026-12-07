// src/components/student/dashboard/StudentDiagnosticsPanel.jsx
"use client";

import { memo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  INSIGHT_STYLE_MAP,
  getDashboardSubjectStyle,
} from "../../../lib/studentDashboardEngine";

export const StudentDiagnosticsPanel = memo(function StudentDiagnosticsPanel({
  analysisMode,
  onChangeMode,
  smartInsights,
  subjectMastery,
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
      aria-label="Diagnostics and Subject Mastery"
      className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] flex flex-col gap-3"
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <h2 className="text-xs sm:text-sm font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5 m-0">
          <i className="ti ti-brain text-amber-500 text-base" /> Diagnostics
        </h2>

        <div className="inline-flex p-0.5 rounded-xl bg-slate-100 border border-slate-200/80">
          {[
            { id: "insights", label: "Insights" },
            { id: "weakness", label: "Mastery" },
          ].map((tab) => {
            const active = analysisMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeMode(tab.id)}
                className={`relative px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer z-10 ${
                  active ? "text-slate-900" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="diagModeSpringPill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 bg-white rounded-lg shadow-sm -z-10"
                  />
                )}
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait">
        {analysisMode === "insights" ? (
          <motion.div
            key="insights"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="flex flex-col gap-2.5"
          >
            {smartInsights.length > 0 ? (
              smartInsights.map((insight, idx) => {
                const style =
                  INSIGHT_STYLE_MAP[insight.tone] || INSIGHT_STYLE_MAP.slate;
                return (
                  <div
                    key={`${insight.title}_${idx}`}
                    className={`p-3 rounded-xl border flex items-start gap-2.5 ${style.card}`}
                  >
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-sm shrink-0 ${style.iconWrap}`}
                    >
                      <i className={`ti ${insight.icon}`} />
                    </div>
                    <div className="min-w-0">
                      <h3 className={`text-xs font-extrabold mb-0.5 leading-tight ${style.title}`}>
                        {insight.title}
                      </h3>
                      <p className="text-[11px] text-slate-600 leading-snug m-0">
                        {insight.desc}
                      </p>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="text-center py-4 text-slate-400 text-xs font-medium">
                Complete evaluated exams to unlock tailored insights.
              </div>
            )}

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] font-bold text-slate-700 mb-0.5 flex items-center gap-1.5">
                <i className="ti ti-bulb text-amber-500 text-sm" /> Exam Strategy Tip
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed m-0">
                Inspect wrong questions &amp; time-per-question in Solutions Hub to prevent repeated mistakes.
              </p>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="weakness"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="flex flex-col gap-2.5"
          >
            {subjectMastery.length === 0 ? (
              <div className="text-xs text-slate-400 text-center py-4 font-medium">
                No graded subject data available yet.
              </div>
            ) : (
              subjectMastery.map((sb, idx) => {
                const badge = getDashboardSubjectStyle(sb.subject);
                const acc = sb.accuracyPct;
                const barColor =
                  acc >= 75
                    ? "bg-emerald-500"
                    : acc >= 50
                      ? "bg-amber-400"
                      : "bg-rose-500";

                return (
                  <div
                    key={sb.subject || idx}
                    className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80"
                  >
                    <div className="flex justify-between items-center mb-1.5 gap-2">
                      <div className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5 truncate">
                        <i className={`${badge.icon} text-slate-500`} />
                        <span className="truncate">{sb.subject}</span>
                      </div>
                      <span className="text-[11px] font-black text-slate-800 tabular-nums shrink-0">
                        {acc}% Acc
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${barColor} rounded-full transition-all duration-500`}
                        style={{ width: `${acc}%` }}
                      />
                    </div>
                    <div className="flex justify-between items-center text-[10px] font-semibold text-slate-400 mt-1 tabular-nums">
                      <span>
                        {sb.answeredCount} answered · {sb.skipped} skipped
                      </span>
                      <span className="text-rose-600">{sb.wrong} wrong</span>
                    </div>
                  </div>
                );
              })
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
});
