// src/components/student/QuestionDeckView.jsx
"use client";
import { memo, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import QuestionReviewCard from "./QuestionReviewCard";

const cardVariants = {
  enter: (dir) => ({
    x: dir >= 0 ? 110 : -110,
    opacity: 0,
    scale: 0.96,
    rotate: dir >= 0 ? 1.5 : -1.5,
  }),
  center: {
    x: 0,
    opacity: 1,
    scale: 1,
    rotate: 0,
    transition: {
      type: "spring",
      stiffness: 340,
      damping: 30,
      mass: 0.85,
    },
  },
  exit: (dir) => ({
    x: dir >= 0 ? -150 : 150,
    opacity: 0,
    scale: 0.94,
    rotate: dir >= 0 ? -2.5 : 2.5,
    transition: {
      duration: 0.2,
      ease: [0.32, 0.72, 0, 1],
    },
  }),
};

const QuestionDeckView = memo(function QuestionDeckView({
  items,
  activeIndex,
  onChangeIndex,
  sectionKeys,
  sectionFilter,
  onChangeSectionFilter,
  scoreHidden,
  avgTimePerQuestion,
  formatQTime,
  onZoomFigure,
}) {
  const [direction, setDirection] = useState(1);

  const total = items.length;
  const safeIdx = total > 0 ? Math.min(Math.max(0, activeIndex), total - 1) : 0;
  const currentItem = total > 0 ? items[safeIdx] : null;
  const remainingAfter = Math.max(0, total - 1 - safeIdx);
  // Up to 3 physical background layers peeking behind the current card; visibly shrinks to 0 at end
  const stackLayers = Math.min(3, remainingAfter);
  const progressPct = total > 0 ? ((safeIdx + 1) / total) * 100 : 0;

  const currentSecIdx =
    sectionFilter === "all_sections" ? -1 : sectionKeys.indexOf(sectionFilter);
  const nextSection =
    currentSecIdx >= 0 && currentSecIdx + 1 < sectionKeys.length
      ? sectionKeys[currentSecIdx + 1]
      : null;

  const goToIndex = (nextIdx, explicitDir = null) => {
    if (total === 0) return;
    const clamped = Math.max(0, Math.min(total - 1, nextIdx));
    if (clamped === safeIdx) return;
    setDirection(explicitDir !== null ? explicitDir : clamped > safeIdx ? 1 : -1);
    onChangeIndex(clamped);
  };

  const handleNext = () => {
    if (safeIdx < total - 1) goToIndex(safeIdx + 1, 1);
  };

  const handlePrev = () => {
    if (safeIdx > 0) goToIndex(safeIdx - 1, -1);
  };

  // Keyboard Arrow Navigation (Left / Right)
  useEffect(() => {
    if (typeof window === "undefined" || total === 0) return undefined;
    const onKeyDown = (e) => {
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (safeIdx < total - 1) {
          setDirection(1);
          onChangeIndex(safeIdx + 1);
        }
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (safeIdx > 0) {
          setDirection(-1);
          onChangeIndex(safeIdx - 1);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [safeIdx, total, onChangeIndex]);

  const handleDragEnd = (_event, info) => {
    if (info.offset.x < -65 || info.velocity.x < -380) {
      handleNext();
    } else if (info.offset.x > 65 || info.velocity.x > 380) {
      handlePrev();
    }
  };

  return (
    <div className="space-y-4 pb-12">
      {/* LIVE DECK TELEMETRY & PROGRESS BAR */}
      <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl p-3 sm:p-4 shadow-2xs space-y-2.5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs font-extrabold flex-wrap">
            <span className="px-2.5 py-1 rounded-lg bg-[#E8F1FA] text-[#0F4378] border border-[#B6D2EE] tabular-nums">
              Card {total > 0 ? `${safeIdx + 1} / ${total}` : "0 / 0"}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#EFF3F8] text-slate-600 border border-[#CBD5E1] tabular-nums flex items-center gap-1">
              <i className="ti ti-cards text-[#185FA5] text-sm"></i>
              {remainingAfter} left in deck
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handlePrev}
              disabled={safeIdx <= 0}
              className="w-9 h-9 rounded-xl bg-[#EFF3F8] hover:bg-[#E8F1FA] disabled:opacity-40 disabled:cursor-not-allowed border border-[#CBD5E1] text-slate-800 flex items-center justify-center transition-all active:scale-95 cursor-pointer touch-manipulation"
              title="Previous Question (Left Arrow)"
            >
              <i className="ti ti-chevron-left text-base"></i>
            </button>
            <button
              type="button"
              onClick={handleNext}
              disabled={safeIdx >= total - 1}
              className="w-9 h-9 rounded-xl bg-[#185FA5] hover:bg-[#144E8A] disabled:opacity-40 disabled:cursor-not-allowed text-white flex items-center justify-center transition-all active:scale-95 cursor-pointer shadow-2xs touch-manipulation"
              title="Next Question (Right Arrow)"
            >
              <i className="ti ti-chevron-right text-base"></i>
            </button>
          </div>
        </div>

        {/* Animated Deck Progress Track */}
        <div className="h-1.5 w-full bg-[#EFF3F8] rounded-full overflow-hidden border border-[#E2E8F0]">
          <motion.div
            className="h-full bg-gradient-to-r from-[#185FA5] to-emerald-500 rounded-full"
            initial={false}
            animate={{ width: `${progressPct}%` }}
            transition={{ type: "spring", stiffness: 260, damping: 28 }}
          />
        </div>
      </div>

      {/* INTERACTIVE STACKED CARD STAGE (Mobile + Desktop Responsive, Zero Horizontal Overflow) */}
      {currentItem ? (
        <div className="relative overflow-x-hidden px-1 sm:px-3 pt-1 pb-8">
          <div className="relative max-w-5xl mx-auto">
            {/* Physical Stacked Cards Peeking Behind (Count visibly decreases as you advance!) */}
            <AnimatePresence initial={false}>
              {Array.from({ length: stackLayers }).map((_, layerIdx) => {
                const depth = stackLayers - layerIdx; // render furthest back first (depth 3 -> 2 -> 1)
                const scale = 1 - depth * 0.025;
                const yShift = depth * 9;
                const opacity = Math.max(0.45, 1 - depth * 0.18);
                return (
                  <motion.div
                    key={`stack-layer-${depth}-${remainingAfter >= depth ? "on" : "off"}`}
                    initial={false}
                    animate={{
                      scale,
                      y: yShift,
                      opacity,
                    }}
                    exit={{ opacity: 0, scale: 0.92 }}
                    transition={{ type: "spring", stiffness: 280, damping: 26 }}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 bottom-0 rounded-2xl bg-[#FCFDFE] border border-[#CBD5E1] shadow-[0_6px_18px_-6px_rgba(15,23,42,0.08)]"
                    style={{
                      zIndex: 10 - depth,
                      transformOrigin: "bottom center",
                    }}
                  />
                );
              })}
            </AnimatePresence>

            {/* Active Interactive Front Card */}
            <div className="relative z-20">
              <AnimatePresence mode="wait" custom={direction}>
                <motion.div
                  key={`${sectionFilter}-${currentItem.originalQIdx}`}
                  custom={direction}
                  variants={cardVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  drag="x"
                  dragConstraints={{ left: 0, right: 0 }}
                  dragElastic={0.16}
                  dragDirectionLock
                  onDragEnd={handleDragEnd}
                  className="touch-pan-y cursor-grab active:cursor-grabbing"
                >
                  <QuestionReviewCard
                    item={currentItem}
                    scoreHidden={scoreHidden}
                    avgTimePerQuestion={avgTimePerQuestion}
                    formatQTime={formatQTime}
                    onZoomFigure={onZoomFigure}
                  />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* Deck Action Footer + Swipe Hint + End-of-Deck Section Transition */}
          <div className="max-w-5xl mx-auto mt-6 flex flex-col gap-3">
            {safeIdx === total - 1 && total > 1 && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-[#E8F1FA] border border-[#B6D2EE] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 text-xs sm:text-sm font-extrabold text-[#0F4378]">
                  <i className="ti ti-confetti text-lg text-[#185FA5]"></i>
                  <span>
                    {sectionFilter === "all_sections"
                      ? "You reached the final card in this deck!"
                      : `Completed "${sectionFilter}" deck!`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => goToIndex(0, -1)}
                    className="px-3 py-1.5 rounded-xl bg-[#FCFDFE] hover:bg-white border border-[#B6D2EE] text-[#0F4378] text-xs font-extrabold cursor-pointer"
                  >
                    Restart Deck
                  </button>
                  {nextSection && (
                    <button
                      type="button"
                      onClick={() => {
                        setDirection(1);
                        onChangeSectionFilter(nextSection);
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-[#185FA5] hover:bg-[#144E8A] text-white text-xs font-black cursor-pointer flex items-center gap-1"
                    >
                      <span>Next: {nextSection}</span>
                      <i className="ti ti-arrow-right"></i>
                    </button>
                  )}
                </div>
              </motion.div>
            )}

            {/* Quick Number Scrubber + Prev / Next Bar */}
            <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl p-3 flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                type="button"
                onClick={handlePrev}
                disabled={safeIdx <= 0}
                className="w-full sm:w-auto px-4 py-2 rounded-xl bg-[#EFF3F8] hover:bg-slate-200/70 disabled:opacity-40 disabled:cursor-not-allowed border border-[#CBD5E1] text-slate-800 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 touch-manipulation"
              >
                <i className="ti ti-arrow-left"></i> Previous Card
              </button>

              <div className="flex items-center gap-1.5 overflow-x-auto max-w-full px-1 py-0.5 hide-scroll">
                {items.map((it, idx) => {
                  const isCurr = idx === safeIdx;
                  const st = it.status;
                  const dotCls = isCurr
                    ? "bg-[#185FA5] text-white border-[#144E8A] scale-105 shadow-2xs"
                    : st === "correct"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                      : st === "wrong"
                        ? "bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100"
                        : "bg-[#EFF3F8] text-slate-600 border-[#CBD5E1] hover:bg-slate-200";
                  return (
                    <button
                      key={it.originalQIdx}
                      type="button"
                      onClick={() => goToIndex(idx)}
                      className={`min-w-[30px] h-7 px-1.5 rounded-lg border text-[11px] font-black transition-all cursor-pointer shrink-0 tabular-nums touch-manipulation ${dotCls}`}
                      title={`Card ${idx + 1}: Q.${it.originalQIdx + 1}`}
                    >
                      {it.originalQIdx + 1}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleNext}
                disabled={safeIdx >= total - 1}
                className="w-full sm:w-auto px-4 py-2 rounded-xl bg-[#185FA5] hover:bg-[#144E8A] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 shadow-2xs touch-manipulation"
              >
                Next Card <i className="ti ti-arrow-right"></i>
              </button>
            </div>

            <div className="text-center text-[11px] font-semibold text-slate-500">
              Tip: Swipe card horizontally on touch devices or use{" "}
              <kbd className="px-1.5 py-0.5 rounded bg-[#FCFDFE] border border-[#CBD5E1] text-[10px] font-black">
                ←
              </kbd>{" "}
              <kbd className="px-1.5 py-0.5 rounded bg-[#FCFDFE] border border-[#CBD5E1] text-[10px] font-black">
                →
              </kbd>{" "}
              arrow keys to flip through this section deck.
            </div>
          </div>
        </div>
      ) : (
        <div className="p-8 text-center bg-[#FCFDFE] rounded-2xl border border-[#CBD5E1] flex flex-col items-center gap-2">
          <i className="ti ti-cards text-3xl text-slate-400"></i>
          <h4 className="text-base font-black text-slate-900">
            No Cards In Current Filter
          </h4>
          <p className="text-xs text-slate-600 max-w-md font-medium">
            Switch status filter back to All or pick another section tab to inspect cards.
          </p>
        </div>
      )}
    </div>
  );
});
QuestionDeckView.displayName = "QuestionDeckView";

export default QuestionDeckView;
