// src/components/student/dashboard/StudentActivityCalendar.jsx
"use client";

import { memo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  buildMonthCalendarMatrix,
  toCalendarDayKey,
  getDashboardSubjectStyle,
} from "../../../lib/studentDashboardEngine";

const WEEKDAY_HEADERS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

export const StudentActivityCalendar = memo(function StudentActivityCalendar({
  currentMonthDate,
  selectedDate,
  calendarData,
  streak,
  onPrevMonth,
  onNextMonth,
  onJumpToday,
  onJumpLatestExam,
  onSelectDate,
  onOpenResult,
}) {
  const { byDayKey, monthlyCounts, latestActiveDate } = calendarData;
  const cells = buildMonthCalendarMatrix(currentMonthDate);
  const todayKey = toCalendarDayKey(new Date());
  const selectedKey = toCalendarDayKey(selectedDate);

  const selectedDayBucket = byDayKey.get(selectedKey) || null;
  const examsOnSelected = selectedDayBucket?.items || [];

  const monthKey = `${currentMonthDate.getFullYear()}-${currentMonthDate.getMonth()}`;
  const examsThisMonth = monthlyCounts.get(monthKey) || 0;

  const monthLabel = currentMonthDate.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
  const shortMonth = currentMonthDate.toLocaleDateString("en-IN", {
    month: "short",
  });

  const selectedDateLabel =
    selectedKey === todayKey
      ? "Today's Activity"
      : selectedDate.toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        });

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
      aria-label="Exam Activity Calendar"
      className="bg-white border border-slate-200/90 rounded-2xl p-3 sm:p-4 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] flex flex-col gap-2 w-full max-w-md mx-auto lg:max-w-none"
    >
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#185FA5] to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <i className="ti ti-calendar-stats text-sm" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-black text-slate-900 truncate m-0 leading-tight">
              {monthLabel}
            </h2>
            <div className="text-[10px] font-bold text-slate-500 flex items-center gap-1.5">
              <span>{examsThisMonth} in {shortMonth}</span>
              <span>·</span>
              <span className="text-amber-700 inline-flex items-center gap-0.5">
                <i className="ti ti-flame text-[11px] text-amber-500" />
                {streak.currentStreakDays}d streak
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {latestActiveDate && (
            <button
              type="button"
              onClick={onJumpLatestExam}
              title="Jump to latest exam date"
              className="px-2 py-1 rounded-lg text-[10px] font-extrabold text-[#185FA5] bg-blue-50 hover:bg-blue-100 border border-blue-200/80 transition-colors cursor-pointer"
            >
              Last
            </button>
          )}
          <button
            type="button"
            onClick={onJumpToday}
            className="px-2 py-1 rounded-lg text-[10px] font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            onClick={onPrevMonth}
            aria-label="Previous month"
            className="w-6 h-6 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 transition-colors cursor-pointer"
          >
            <i className="ti ti-chevron-left text-xs" />
          </button>
          <button
            type="button"
            onClick={onNextMonth}
            aria-label="Next month"
            className="w-6 h-6 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 transition-colors cursor-pointer"
          >
            <i className="ti ti-chevron-right text-xs" />
          </button>
        </div>
      </div>

      {/* Weekday Header */}
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAY_HEADERS.map((wd) => (
          <div
            key={wd}
            className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 py-0.5"
          >
            {wd}
          </div>
        ))}
      </div>

      {/* 7-Column Tinted Heatmap Matrix */}
      <div className="grid grid-cols-7 gap-1">
        {cells.map((cell) => {
          if (cell.type === "empty") {
            return <div key={cell.key} className="h-8 sm:h-9" />;
          }

          const isSelected = cell.dayKey === selectedKey;
          const isToday = cell.dayKey === todayKey;
          const dayBucket = byDayKey.get(cell.dayKey);
          const count = dayBucket?.items?.length || 0;

          let tintCls = "text-slate-600 hover:bg-slate-100";
          let dotCls = "bg-slate-400";

          if (isSelected) {
            tintCls = "bg-[#185FA5] text-white shadow-sm ring-2 ring-[#185FA5]/20";
            dotCls = "bg-white";
          } else if (dayBucket) {
            if (dayBucket.avgPct !== null) {
              if (dayBucket.avgPct >= 75) {
                tintCls =
                  "bg-emerald-50/90 text-emerald-900 border border-emerald-200/90 hover:border-emerald-400";
                dotCls = "bg-emerald-500";
              } else if (dayBucket.avgPct >= 40) {
                tintCls =
                  "bg-amber-50/90 text-amber-900 border border-amber-200/90 hover:border-amber-400";
                dotCls = "bg-amber-500";
              } else {
                tintCls =
                  "bg-rose-50/90 text-rose-900 border border-rose-200/90 hover:border-rose-400";
                dotCls = "bg-rose-500";
              }
            } else {
              tintCls =
                "bg-amber-50/80 text-amber-900 border border-amber-200/80 hover:border-amber-400";
              dotCls = "bg-amber-400";
            }
          } else if (isToday) {
            tintCls =
              "bg-blue-50 text-[#185FA5] border border-blue-300/80 hover:bg-blue-100/70";
          }

          return (
            <motion.button
              whileTap={{ scale: 0.92 }}
              key={cell.key}
              type="button"
              onClick={() => onSelectDate(cell.date)}
              className={`h-8 sm:h-9 rounded-lg flex flex-col items-center justify-center text-[11px] sm:text-xs font-bold tabular-nums transition-all cursor-pointer relative ${tintCls}`}
            >
              <span className="leading-none">{cell.day}</span>
              {count > 0 && (
                <div className="flex items-center gap-0.5 mt-0.5">
                  <span className={`w-1.5 h-1.5 rounded-full ${dotCls}`} />
                  {count > 1 && (
                    <span
                      className={`text-[8px] font-black leading-none ${
                        isSelected ? "text-sky-100" : "text-slate-600"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </div>
              )}
            </motion.button>
          );
        })}
      </div>

      {/* Selected Day Timeline Feed */}
      <div className="pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-extrabold mb-2">
          <span className="text-slate-500 uppercase tracking-wider">
            {selectedDateLabel}
          </span>
          <span className="text-[#185FA5] tabular-nums">
            {examsOnSelected.length} {examsOnSelected.length === 1 ? "Exam" : "Exams"}
          </span>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={selectedKey}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
          >
            {examsOnSelected.length === 0 ? (
              <div className="py-2.5 px-3 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center space-y-1.5">
                <div className="text-[11px] text-slate-400 font-medium">
                  No exams recorded on this date.
                </div>
                {latestActiveDate && (
                  <button
                    type="button"
                    onClick={onJumpLatestExam}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#185FA5] border border-blue-200/80 text-[10px] font-extrabold transition-colors cursor-pointer"
                  >
                    <span>
                      View Last Exam (
                      {latestActiveDate.toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                      })}
                      )
                    </span>
                    <i className="ti ti-arrow-right text-[10px]" />
                  </button>
                )}
              </div>
            ) : (
              <div className="relative pl-3 border-l-2 border-blue-200/80 space-y-1.5 max-h-[145px] overflow-y-auto pr-0.5">
                {examsOnSelected.map((ex, idx) => {
                  const subStyle = getDashboardSubjectStyle(ex.subject);
                  const timeLabel = ex.timestamp
                    ? new Date(ex.timestamp).toLocaleTimeString("en-IN", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "Submitted";

                  return (
                    <div
                      key={`${ex.testId}_${ex.timestamp}_${idx}`}
                      className="relative p-2 rounded-xl bg-slate-50/90 hover:bg-blue-50/70 border border-slate-200/80 hover:border-blue-200 transition-colors flex items-center justify-between gap-2"
                    >
                      <span className="absolute -left-[17px] top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[#185FA5] ring-2 ring-white" />

                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <div
                          className={`w-7 h-7 rounded-lg border flex items-center justify-center text-xs shrink-0 ${subStyle.chip}`}
                        >
                          <i className={subStyle.icon} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 truncate leading-tight">
                            {ex.testTitle}
                          </div>
                          <div className="text-[10px] text-slate-500 font-medium flex items-center gap-1 mt-0.5 tabular-nums">
                            <span>{timeLabel}</span>
                            <span>·</span>
                            <span className="font-mono">#{ex.testCode}</span>
                          </div>
                        </div>
                      </div>

                      {ex.canShowScore ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="text-right tabular-nums">
                            <div className="text-xs font-black text-slate-900 leading-none">
                              {ex.score}/{ex.totalMarks}
                            </div>
                            <div className="text-[9px] font-bold text-emerald-700 mt-0.5">
                              {ex.pct}%
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenResult(ex.testId)}
                            aria-label={`View solutions for ${ex.testTitle}`}
                            className="w-7 h-7 rounded-lg bg-white hover:bg-[#185FA5] text-[#185FA5] hover:text-white border border-blue-200 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <i className="ti ti-arrow-right text-xs" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-[9px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-1 rounded-lg shrink-0">
                          {ex.scoreHidden ? "Hidden" : "Review"}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.section>
  );
});
