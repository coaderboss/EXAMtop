// src/components/student/dashboard/StudentExamLedger.jsx
"use client";

import { memo } from "react";
import { motion } from "framer-motion";
import { getDashboardSubjectStyle } from "../../../lib/studentDashboardEngine";

function ScoreMiniRing({ pct }) {
  const r = 12;
  const c = 2 * Math.PI * r;
  const safePct = Math.max(0, Math.min(100, Number(pct) || 0));
  const offset = c * (1 - safePct / 100);
  const stroke =
    safePct >= 75 ? "#10b981" : safePct >= 40 ? "#f59e0b" : "#f43f5e";

  return (
    <div className="relative w-8 h-8 flex items-center justify-center shrink-0">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 30 30" aria-hidden="true">
        <circle cx="15" cy="15" r={r} fill="none" stroke="#e2e8f0" strokeWidth="2.8" />
        <circle
          cx="15"
          cy="15"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="text-[8px] font-black text-slate-800 tabular-nums absolute">
        {safePct}%
      </span>
    </div>
  );
}

export const StudentExamLedger = memo(function StudentExamLedger({
  bestTest,
  recentExams,
  onOpenResult,
  onNavigate,
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
      aria-label="Recent Exam Ledger"
      className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] flex flex-col gap-3"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100">
        <div>
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 m-0 tracking-tight">
            <span className="w-6 h-6 rounded-lg bg-blue-50 text-[#185FA5] border border-blue-200/80 flex items-center justify-center">
              <i className="ti ti-folders text-xs" />
            </span>
            Recent Exam Ledger
          </h2>
          <p className="text-[11px] text-slate-500 font-medium m-0">
            Latest submissions with direct answer key links
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("/student-results")}
          className="text-xs font-extrabold text-[#185FA5] hover:text-[#0C447C] transition-colors flex items-center gap-1 cursor-pointer shrink-0"
        >
          <span>View All</span>
          <i className="ti ti-arrow-right text-xs" />
        </button>
      </div>

      {/* Personal Best Spotlight */}
      {bestTest && (
        <div className="p-3 rounded-xl bg-gradient-to-r from-amber-50/90 via-orange-50/50 to-white border border-amber-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500 to-orange-500 text-white flex items-center justify-center text-base shrink-0 shadow-sm">
              <i className="ti ti-trophy" />
            </div>
            <div className="min-w-0">
              <div className="text-[9px] font-black uppercase tracking-wider text-amber-800">
                Personal Best Score
              </div>
              <div className="text-xs sm:text-sm font-bold text-slate-900 truncate leading-tight">
                {bestTest.testTitle}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
            <div className="tabular-nums">
              <span className="text-xs sm:text-sm font-black text-amber-950">
                {bestTest.score} / {bestTest.totalMarks}
              </span>
              <span className="text-[10px] font-bold text-amber-700 ml-1">
                ({bestTest.pct}%)
              </span>
            </div>
            <button
              type="button"
              onClick={() => onOpenResult(bestTest.testId)}
              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-[11px] transition-colors cursor-pointer"
            >
              Solutions
            </button>
          </div>
        </div>
      )}

      {/* Recent Test Rows with Score Mini Donut */}
      {recentExams.length > 0 ? (
        <div className="flex flex-col gap-2">
          {recentExams.map((h, idx) => {
            const canShow = Boolean(h.canShowScore);
            const badge = getDashboardSubjectStyle(h.subject);

            return (
              <motion.div
                key={`${h.testId}_${h.timestamp}_${idx}`}
                whileHover={{ x: 2 }}
                className="bg-slate-50/70 p-2.5 sm:p-3 rounded-xl border border-slate-200/75 hover:border-blue-300 transition-colors flex items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm border shrink-0 ${badge.chip}`}
                  >
                    <i className={badge.icon} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs sm:text-sm font-bold text-slate-900 truncate leading-tight">
                      {h.testTitle || "Standard Assessment"}
                    </div>
                    <div className="text-[10px] text-slate-400 font-medium flex items-center gap-1.5 mt-0.5 truncate">
                      <span>{h.time?.split(",")[0] || h.time}</span>
                      <span>·</span>
                      <span className="font-mono text-[9px]">#{h.testCode || "TEST"}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {canShow ? (
                    <>
                      <div className="hidden sm:block text-right tabular-nums">
                        <div className="text-xs font-black text-slate-900 leading-none">
                          {h.score}{" "}
                          <span className="text-[10px] font-normal text-slate-400">
                            / {h.totalMarks}
                          </span>
                        </div>
                        <div className="text-[9px] font-bold text-slate-400 mt-0.5">
                          marks
                        </div>
                      </div>
                      <ScoreMiniRing pct={h.pct} />
                      <button
                        type="button"
                        onClick={() => onOpenResult(h.testId)}
                        className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-[#185FA5] text-[#185FA5] hover:text-white font-bold text-[10px] sm:text-xs transition-colors cursor-pointer border border-blue-200"
                      >
                        Solutions
                      </button>
                    </>
                  ) : (
                    <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                      <i className="ti ti-lock text-[9px] mr-1" />
                      {h.scoreHidden ? "Score Hidden" : "In Review"}
                    </span>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      ) : (
        <div className="text-center py-6 px-4 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
          <p className="text-xs text-slate-500 font-medium m-0">
            No tests taken yet. Use Enter Test Code or Educator Radar above to get started.
          </p>
        </div>
      )}
    </motion.section>
  );
});
