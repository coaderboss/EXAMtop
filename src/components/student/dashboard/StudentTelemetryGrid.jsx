// src/components/student/dashboard/StudentTelemetryGrid.jsx
"use client";

import { memo } from "react";
import { motion } from "framer-motion";

function MiniRadialGauge({ pct, strokeColor, trackColor = "#e2e8f0", icon, iconColor }) {
  const r = 16;
  const c = 2 * Math.PI * r;
  const safePct = Math.max(0, Math.min(100, Number(pct) || 0));
  const offset = c * (1 - safePct / 100);

  return (
    <div className="relative w-10 h-10 flex items-center justify-center shrink-0">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r={r} fill="none" stroke={trackColor} strokeWidth="3" />
        <motion.circle
          cx="20"
          cy="20"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      <i className={`ti ${icon} text-sm absolute ${iconColor}`} />
    </div>
  );
}

export const StudentTelemetryGrid = memo(function StudentTelemetryGrid({
  telemetry,
  onNavigate,
}) {
  const {
    submittedCount,
    evaluatedCount,
    pendingCount,
    totalCorrect,
    totalWrong,
    overallAccuracy,
    overallPercentage,
    totalEarned,
    totalMax,
    bestTest,
    streak,
  } = telemetry;

  const answeredCount = totalCorrect + totalWrong;
  const gradedRatio =
    submittedCount > 0 ? Math.round((evaluatedCount / submittedCount) * 100) : 0;

  const cards = [
    {
      key: "submitted",
      label: "Exams Taken",
      value: submittedCount,
      sub:
        pendingCount > 0
          ? `${evaluatedCount} graded · ${pendingCount} review`
          : `${evaluatedCount} graded`,
      pct: gradedRatio,
      stroke: "#185FA5",
      track: "#dbeafe",
      icon: "ti-file-certificate",
      iconColor: "text-[#185FA5]",
      cardTint: "from-white to-blue-50/40",
    },
    {
      key: "accuracy",
      label: "Hit Accuracy",
      value: `${overallAccuracy}%`,
      sub:
        answeredCount > 0
          ? `${totalCorrect} / ${answeredCount} hits`
          : "No graded hits",
      pct: overallAccuracy,
      stroke: overallAccuracy >= 75 ? "#10b981" : overallAccuracy >= 50 ? "#f59e0b" : "#f43f5e",
      track: "#d1fae5",
      icon: "ti-target",
      iconColor: "text-emerald-600",
      cardTint: "from-white to-emerald-50/35",
    },
    {
      key: "score",
      label: "Aggregate Score",
      value: `${overallPercentage}%`,
      sub: totalMax > 0 ? `${totalEarned} / ${totalMax} marks` : "Awaiting scores",
      pct: overallPercentage,
      stroke: "#f59e0b",
      track: "#fef3c7",
      icon: "ti-bolt",
      iconColor: "text-amber-600",
      cardTint: "from-white to-amber-50/35",
    },
    {
      key: "peak",
      label: bestTest ? "Personal Best" : "Weekly Cadence",
      value: bestTest ? `${bestTest.pct}%` : `${streak.activeDaysLast7}/7`,
      sub: bestTest ? bestTest.testTitle : `Longest streak: ${streak.longestStreakDays}d`,
      pct: bestTest ? bestTest.pct : Math.round((streak.activeDaysLast7 / 7) * 100),
      stroke: "#6366f1",
      track: "#e0e7ff",
      icon: bestTest ? "ti-trophy" : "ti-flame",
      iconColor: "text-indigo-600",
      cardTint: "from-white to-indigo-50/40",
      onClick: bestTest
        ? () => onNavigate(`/student-results?testId=${encodeURIComponent(bestTest.testId)}`)
        : undefined,
    },
  ];

  return (
    <section
      aria-label="Student Performance Metrics"
      className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4"
    >
      {cards.map((card, idx) => (
        <motion.div
          key={card.key}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
          whileHover={card.onClick ? { y: -2 } : undefined}
          whileTap={card.onClick ? { scale: 0.98 } : undefined}
          onClick={card.onClick}
          className={`bg-gradient-to-br ${card.cardTint} border border-slate-200/85 rounded-2xl p-3 sm:p-3.5 shadow-[0_2px_8px_-4px_rgba(15,23,42,0.06)] flex items-center justify-between gap-2.5 ${
            card.onClick ? "cursor-pointer hover:border-indigo-300 transition-colors" : ""
          }`}
        >
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              {card.label}
            </div>
            <div className="text-lg sm:text-xl font-black text-slate-900 mt-0.5 tabular-nums leading-none">
              {card.value}
            </div>
            <div className="text-[10px] font-semibold text-slate-500 mt-1.5 truncate">
              {card.sub}
            </div>
          </div>

          <MiniRadialGauge
            pct={card.pct}
            strokeColor={card.stroke}
            trackColor={card.track}
            icon={card.icon}
            iconColor={card.iconColor}
          />
        </motion.div>
      ))}
    </section>
  );
});
