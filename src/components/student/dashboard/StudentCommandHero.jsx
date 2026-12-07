// src/components/student/dashboard/StudentCommandHero.jsx
"use client";

import { memo } from "react";
import { motion } from "framer-motion";

export const StudentCommandHero = memo(function StudentCommandHero({
  currentUser,
  telemetry,
  onNavigate,
}) {
  const firstName =
    currentUser?.displayName?.split(" ")?.[0] ||
    (currentUser?.isAnonymous ? "Guest" : "Student");
  const initial = (firstName[0] || "S").toUpperCase();
  const rollNo = currentUser?.rollNo;
  const isGuest = Boolean(currentUser?.isAnonymous || currentUser?.role === "guest");

  const {
    submittedCount,
    evaluatedCount,
    overallAccuracy,
    totalEarned,
    rankInfo,
    levelInfo,
    streak,
  } = telemetry;

  // Circular SVG Level Ring Math (radius = 22, circumference ≈ 138.23)
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const progressRatio = Math.max(0.08, Math.min(1, (levelInfo.levelProgressPct || 0) / 100));
  const strokeDashoffset = circumference * (1 - progressRatio);

  return (
    <motion.header
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
      aria-label="Student Command Header"
      className="relative overflow-hidden rounded-2xl border border-blue-200/75 bg-gradient-to-br from-white via-[#f7faff] to-[#edf4ff] shadow-[0_6px_24px_-12px_rgba(24,95,165,0.18)]"
    >
      {/* Subtle Ambient Corner Wash */}
      <div className="absolute -top-12 -right-12 w-44 h-44 rounded-full bg-sky-300/20 blur-2xl pointer-events-none" />
      <div className="h-[3px] w-full bg-gradient-to-r from-[#185FA5] via-sky-400 to-indigo-500" />

      <div className="relative z-10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
        {/* Left Identity with Animated SVG Level Ring */}
        <div className="flex items-start sm:items-center gap-3 sm:gap-3.5 min-w-0">
          <div className="relative w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center shrink-0">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 52 52" aria-hidden="true">
              <circle
                cx="26"
                cy="26"
                r={radius}
                fill="none"
                stroke="#dbeafe"
                strokeWidth="3.5"
              />
              <motion.circle
                cx="26"
                cy="26"
                r={radius}
                fill="none"
                stroke="#185FA5"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                initial={{ strokeDashoffset: circumference }}
                animate={{ strokeDashoffset }}
                transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
              />
            </svg>
            <div className="absolute inset-[6px] rounded-full bg-gradient-to-br from-[#185FA5] to-indigo-600 text-white flex items-center justify-center text-sm sm:text-lg font-black shadow-sm">
              {initial}
            </div>
            <span className="absolute -bottom-1 px-1.5 py-0.5 rounded-full bg-slate-900 text-white text-[9px] font-black leading-none tracking-tight shadow">
              L{levelInfo.currentLevel}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <h1 className="text-base sm:text-xl font-black text-slate-900 tracking-tight leading-tight m-0">
                Welcome, {firstName}
              </h1>

              {submittedCount > 0 && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${rankInfo.bgClass} ${rankInfo.colorClass} ${rankInfo.borderClass}`}
                >
                  <i className={`ti ${rankInfo.icon} text-xs`} />
                  {rankInfo.title}
                </span>
              )}

              {rollNo && rollNo !== "N/A" && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-white/90 text-slate-700 border border-slate-200/90 shadow-sm">
                  #{rollNo}
                </span>
              )}
            </div>

            <p className="text-xs text-slate-600 font-medium mt-1 leading-snug">
              {submittedCount > 0
                ? evaluatedCount > 0
                  ? `${submittedCount} submitted (${evaluatedCount} graded) • ${overallAccuracy}% hit accuracy • ${totalEarned} marks`
                  : `${submittedCount} exam${submittedCount > 1 ? "s" : ""} submitted • Awaiting examiner release`
                : "Your ExamiTop workspace is ready. Track daily tests, live Radar broadcasts & results."}
            </p>

            <div className="flex flex-wrap items-center gap-2 mt-1.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200/90 text-[10px] font-extrabold text-amber-800 tabular-nums">
                <i className="ti ti-flame text-xs text-amber-500" />
                {streak.currentStreakDays > 0
                  ? `${streak.currentStreakDays}-Day Streak`
                  : `${streak.activeDaysLast7}/7 Active This Week`}
              </span>
              <span className="text-[10px] font-bold text-slate-400 tabular-nums">
                {levelInfo.testsToNextLevel} test{levelInfo.testsToNextLevel > 1 ? "s" : ""} to Level {levelInfo.currentLevel + 1}
              </span>
            </div>
          </div>
        </div>

        {/* Right Clean Navigation Pills (Zero Join Input Clutter) */}
        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={() => onNavigate("/student/radar")}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-extrabold text-indigo-700 bg-white hover:bg-indigo-50 border border-indigo-200 shadow-sm transition-colors cursor-pointer"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <i className="ti ti-radar text-sm" />
            <span>Educator Radar</span>
          </motion.button>

          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={() => onNavigate("/student-results")}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-extrabold text-white bg-[#185FA5] hover:bg-[#0C447C] shadow-sm shadow-blue-600/20 transition-colors cursor-pointer"
          >
            <i className="ti ti-file-analytics text-sm" />
            <span>Results &amp; Keys</span>
          </motion.button>
        </div>
      </div>

      {/* Guest Upsell Strip */}
      {isGuest && (
        <div className="relative z-10 px-4 sm:px-5 py-2 bg-white/80 border-t border-blue-100 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-600 font-medium">
            <i className="ti ti-info-circle text-[#185FA5] text-sm shrink-0" />
            <span>Guest Mode active — sign in to save permanent calendar records &amp; streaks.</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("/login?role=student")}
            className="px-2.5 py-1 rounded-lg bg-[#185FA5] hover:bg-[#0C447C] text-white font-bold text-[11px] cursor-pointer transition-colors"
          >
            Sign In &rarr;
          </button>
        </div>
      )}
    </motion.header>
  );
});
