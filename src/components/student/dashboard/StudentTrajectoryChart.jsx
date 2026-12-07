// src/components/student/dashboard/StudentTrajectoryChart.jsx
"use client";

import { memo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { getDashboardSubjectStyle } from "../../../lib/studentDashboardEngine";

function buildPercentSplinePaths(points) {
  if (!points || points.length === 0) return { linePath: "", areaPath: "" };
  if (points.length === 1) {
    const p = points[0];
    return {
      linePath: `M ${p.xPct.toFixed(2)} ${p.yPct.toFixed(2)}`,
      areaPath: "",
    };
  }

  let d = `M ${points[0].xPct.toFixed(2)} ${points[0].yPct.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.xPct + p1.xPct) / 2;
    d += ` C ${cx.toFixed(2)} ${p0.yPct.toFixed(2)}, ${cx.toFixed(2)} ${p1.yPct.toFixed(2)}, ${p1.xPct.toFixed(2)} ${p1.yPct.toFixed(2)}`;
  }

  const area = `${d} L ${points[points.length - 1].xPct.toFixed(2)} 100 L ${points[0].xPct.toFixed(2)} 100 Z`;
  return { linePath: d, areaPath: area };
}

export const StudentTrajectoryChart = memo(function StudentTrajectoryChart({
  trendPagination,
  submittedCount,
  animateGraph,
  onPrevPage,
  onNextPage,
  onOpenResult,
}) {
  const { trendSlice, safePage, totalTrendPages, hasOlder, hasNewer } =
    trendPagination;
  const [selectedIndex, setSelectedIndex] = useState(null);

  const clampedIndex =
    selectedIndex !== null && selectedIndex < trendSlice.length
      ? selectedIndex
      : trendSlice.length > 0
        ? trendSlice.length - 1
        : null;
  const inspectedItem =
    clampedIndex !== null ? trendSlice[clampedIndex] : null;

  const nodes = trendSlice.map((h, i) => {
    const xPct =
      trendSlice.length === 1
        ? 50
        : 7 + (i / (trendSlice.length - 1)) * 86;
    const rawPct = h.canShowScore
      ? typeof h.pct === "number"
        ? h.pct
        : h.totalMarks > 0
          ? Math.round((Number(h.score || 0) / h.totalMarks) * 100)
          : 0
      : 14;
    const clampedPct = Math.max(0, Math.min(100, rawPct));
    const yPct = 100 - clampedPct;
    return { xPct, yPct, pct: clampedPct, item: h, index: i };
  });

  const { linePath, areaPath } = buildPercentSplinePaths(nodes);

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
      aria-label="Performance Trajectory"
      className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] flex flex-col gap-3"
    >
      {/* Header + Legend */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2 m-0 tracking-tight">
            <span className="w-7 h-7 rounded-lg bg-blue-50 text-[#185FA5] border border-blue-200/80 flex items-center justify-center">
              <i className="ti ti-chart-line text-sm" />
            </span>
            Score Trajectory
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 font-medium mt-0.5 mb-0">
            Tap any curve node to inspect score &amp; open answers
          </p>
        </div>

        <div className="flex items-center gap-3 text-[10px] font-bold text-slate-500 flex-wrap">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500" /> &ge;75%
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-amber-400" /> 40–74%
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-rose-500" /> &lt;40%
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-amber-200 border border-amber-400" /> Hold
          </span>
        </div>
      </div>

      {/* Full-Bleed Responsive Curve Canvas (100% width on Phone AND Desktop) */}
      <div className="w-full pt-3">
        {nodes.length === 0 ? (
          <div className="h-[180px] flex flex-col items-center justify-center text-slate-400 text-xs font-semibold gap-1.5 bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
            <i className="ti ti-chart-area-line text-2xl text-slate-300" />
            <span>Attempt your first exam to see your score curve.</span>
          </div>
        ) : (
          <div className="w-full select-none">
            <div className="relative h-[165px] sm:h-[205px] ml-8 mr-3 border-b border-slate-200">
              {/* Horizontal Guide Lines */}
              <div className="absolute inset-x-0 top-0 border-t border-dashed border-slate-200 pointer-events-none">
                <span className="absolute -left-8 -top-2 text-[9px] font-bold text-slate-400 tabular-nums">
                  100%
                </span>
              </div>
              <div className="absolute inset-x-0 top-[25%] border-t border-dashed border-emerald-300/70 pointer-events-none">
                <span className="absolute -left-7 -top-2 text-[9px] font-bold text-emerald-600 tabular-nums">
                  75%
                </span>
              </div>
              <div className="absolute inset-x-0 top-[50%] border-t border-dashed border-slate-200 pointer-events-none">
                <span className="absolute -left-7 -top-2 text-[9px] font-bold text-slate-400 tabular-nums">
                  50%
                </span>
              </div>

              {/* Edge-to-Edge Normalized SVG Curve (`vectorEffect="non-scaling-stroke"`) */}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
                role="img"
                aria-label="Exam percentage curve over recent submissions"
              >
                <defs>
                  <linearGradient id="studentScoreAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#185FA5" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="#185FA5" stopOpacity="0.01" />
                  </linearGradient>
                </defs>

                {areaPath && (
                  <motion.path
                    d={areaPath}
                    fill="url(#studentScoreAreaGrad)"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: animateGraph ? 1 : 0 }}
                    transition={{ duration: 0.55 }}
                  />
                )}

                {nodes.length > 1 && (
                  <motion.path
                    d={linePath}
                    fill="none"
                    stroke="#185FA5"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    initial={{ pathLength: 0, opacity: 0.4 }}
                    animate={{
                      pathLength: animateGraph ? 1 : 0,
                      opacity: animateGraph ? 1 : 0.4,
                    }}
                    transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
                  />
                )}
              </svg>

              {/* Crisp HTML Node Overlays (Never Oval-Stretched) */}
              {nodes.map((node) => {
                const isSelected = clampedIndex === node.index;
                const h = node.item;
                const canShow = Boolean(h.canShowScore);

                const dotBorder = !canShow
                  ? "border-amber-500"
                  : node.pct >= 75
                    ? "border-emerald-500"
                    : node.pct >= 40
                      ? "border-amber-500"
                      : "border-rose-500";

                const ringGlow = !canShow
                  ? "ring-amber-400/25"
                  : node.pct >= 75
                    ? "ring-emerald-400/25"
                    : node.pct >= 40
                      ? "ring-amber-400/25"
                      : "ring-rose-400/25";

                return (
                  <button
                    key={`${h.testId}_${node.index}`}
                    type="button"
                    onClick={() => setSelectedIndex(node.index)}
                    style={{ left: `${node.xPct}%`, top: `${node.yPct}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center cursor-pointer z-10 focus:outline-none group"
                    aria-label={`${h.testTitle}: ${canShow ? `${node.pct}%` : "On Hold"}`}
                  >
                    <span
                      className={`absolute -top-3.5 px-1.5 py-0.5 rounded-md text-[9px] sm:text-[10px] font-extrabold tabular-nums whitespace-nowrap transition-all ${
                        isSelected
                          ? "bg-slate-900 text-white shadow-sm -top-4"
                          : "text-slate-600 group-hover:text-slate-900"
                      }`}
                    >
                      {canShow ? `${node.pct}%` : "Hold"}
                    </span>

                    <span
                      className={`w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-full bg-white border-[2.5px] transition-transform ${dotBorder} ${
                        isSelected
                          ? `scale-125 ring-4 ${ringGlow}`
                          : "group-hover:scale-110"
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Aligned HTML X-Axis Exam Labels */}
            <div className="relative h-5 ml-8 mr-3 mt-1.5">
              {nodes.map((node) => {
                const isSelected = clampedIndex === node.index;
                const h = node.item;
                return (
                  <button
                    key={`lbl_${h.testId}_${node.index}`}
                    type="button"
                    onClick={() => setSelectedIndex(node.index)}
                    style={{ left: `${node.xPct}%` }}
                    className={`absolute -translate-x-1/2 top-0 max-w-[60px] sm:max-w-[80px] truncate text-[9px] sm:text-[10px] cursor-pointer ${
                      isSelected
                        ? "font-black text-slate-900"
                        : "font-semibold text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {(h.testTitle || `T${node.index + 1}`).slice(0, 10)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Interactive Node Inspector Bar */}
      <AnimatePresence mode="wait">
        {inspectedItem && (
          <motion.div
            key={`${inspectedItem.testId}_${inspectedItem.timestamp}`}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div
                className={`w-7 h-7 rounded-lg border flex items-center justify-center text-xs shrink-0 ${
                  getDashboardSubjectStyle(inspectedItem.subject).chip
                }`}
              >
                <i className={getDashboardSubjectStyle(inspectedItem.subject).icon} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-slate-900 truncate">
                  {inspectedItem.testTitle}
                </div>
                <div className="text-[10px] font-semibold text-slate-500 truncate">
                  {inspectedItem.subject} · {inspectedItem.time?.split(",")[0] || inspectedItem.time}
                </div>
              </div>
            </div>

            {inspectedItem.canShowScore ? (
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="text-xs font-black text-slate-900 tabular-nums">
                  {inspectedItem.score}/{inspectedItem.totalMarks} ({inspectedItem.pct}%)
                </span>
                <button
                  type="button"
                  onClick={() => onOpenResult(inspectedItem.testId)}
                  className="px-2.5 py-1 rounded-lg bg-[#185FA5] hover:bg-[#0C447C] text-white font-bold text-[11px] cursor-pointer transition-colors"
                >
                  Solutions &rarr;
                </button>
              </div>
            ) : (
              <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg shrink-0">
                {inspectedItem.scoreHidden ? "Score Hidden" : "In Review"}
              </span>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pagination */}
      {submittedCount > 8 && (
        <div className="flex justify-between items-center text-[10px] font-bold uppercase tracking-wider select-none">
          <button
            type="button"
            onClick={onPrevPage}
            disabled={!hasOlder}
            className={`flex items-center gap-1 px-2 py-1 rounded-lg transition-colors ${
              hasOlder
                ? "text-[#185FA5] hover:bg-blue-50 cursor-pointer"
                : "text-slate-300 cursor-not-allowed"
            }`}
          >
            <i className="ti ti-arrow-left" /> Older
          </button>
          <span className="text-[10px] text-slate-400 tabular-nums">
            Page {safePage + 1} of {totalTrendPages}
          </span>
          <button
            type="button"
            onClick={onNextPage}
            disabled={!hasNewer}
            className={`flex items-center gap-1 px-2 py-1 rounded-lg transition-colors ${
              hasNewer
                ? "text-[#185FA5] hover:bg-blue-50 cursor-pointer"
                : "text-slate-300 cursor-not-allowed"
            }`}
          >
            Newer <i className="ti ti-arrow-right" />
          </button>
        </div>
      )}
    </motion.section>
  );
});
