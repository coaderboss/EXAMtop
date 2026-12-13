// src/components/student/ExamPalette.jsx
"use client";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { filterPaletteSections } from "../../lib/examEngine";

const PROGRESSIVE_INITIAL_BATCH = 75;

function getPaletteTileStyle(isDone, isMarked, isVisited, isCurrent, isLockedBack) {
  let colorCls =
    "bg-[#FCFDFE] text-slate-700 border border-[#CBD5E1] hover:border-[#185FA5] hover:bg-[#F2F7FC]";
  if (isDone && isMarked) {
    colorCls =
      "bg-[#0F766E] text-white font-black border border-[#0D9488]";
  } else if (isMarked) {
    colorCls =
      "bg-amber-100 text-amber-950 font-extrabold border-2 border-amber-400";
  } else if (isDone) {
    colorCls =
      "bg-emerald-600 text-white font-black border border-emerald-700";
  } else if (isVisited) {
    colorCls =
      "bg-rose-50 text-rose-700 font-bold border border-rose-300";
  }

  const currentCls = isCurrent
    ? "ring-2 ring-[#185FA5] ring-offset-1 ring-offset-[#FCFDFE] font-black z-10"
    : "";

  const stateCls = isLockedBack
    ? "opacity-45 cursor-not-allowed"
    : "cursor-pointer active:opacity-80";

  return `${colorCls} ${currentCls} ${stateCls}`;
}

const PaletteFilterTabs = memo(function PaletteFilterTabs({
  examStats,
  paletteFilter,
  onChangeFilter,
}) {
  const tabs = [
    { id: "all", label: "All", count: examStats.totalQuestions },
    { id: "answered", label: "Done", count: examStats.answeredCount },
    { id: "marked", label: "Review", count: examStats.markedCount },
    { id: "pending", label: "Left", count: examStats.rawLeftCount },
  ];

  return (
    <div className="grid grid-cols-4 gap-1 p-1 bg-[#EAEFF5] rounded-xl border border-[#CBD5E1]">
      {tabs.map((tab) => {
        const active = paletteFilter === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChangeFilter(tab.id)}
            className={`px-1.5 py-1.5 rounded-lg text-[11px] font-bold flex flex-col items-center justify-center transition-colors duration-100 cursor-pointer touch-manipulation ${
              active
                ? "bg-[#FCFDFE] text-[#0F4378] border border-[#B6D2EE]"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/60 border border-transparent"
            }`}
          >
            <span className="leading-tight">{tab.label}</span>
            <span
              className={`text-[10px] font-black tabular-nums ${
                active ? "text-[#185FA5]" : "text-slate-500"
              }`}
            >
              {tab.count}
            </span>
          </button>
        );
      })}
    </div>
  );
});
PaletteFilterTabs.displayName = "PaletteFilterTabs";

const SectionQuickJumpBar = memo(function SectionQuickJumpBar({
  sections,
  onJumpSection,
}) {
  if (!Array.isArray(sections) || sections.length <= 1) return null;

  return (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 mb-2 custom-scrollbar shrink-0 touch-pan-x">
      {sections.map((sec) => (
        <button
          key={sec.key}
          type="button"
          onClick={() => onJumpSection(sec.key)}
          className="px-2.5 py-1 rounded-lg bg-[#EFF3F8] hover:bg-[#E8F1FA] text-[#0F4378] border border-[#CBD5E1] text-[10.5px] font-extrabold whitespace-nowrap shrink-0 cursor-pointer active:opacity-80 touch-manipulation"
        >
          {sec.label}{" "}
          <span className="text-slate-500 font-mono">
            ({sec.questions.length})
          </span>
        </button>
      ))}
    </div>
  );
});
SectionQuickJumpBar.displayName = "SectionQuickJumpBar";

const PaletteGridBody = memo(function PaletteGridBody({
  filteredSections,
  visibleCount,
  visitedQs,
  curQ,
  isNavAllowed,
  isMobile,
  maxRenderLimit = Infinity,
  onSelectQuestion,
  onResetFilter,
}) {
  // Single event-delegated click handler: eliminates Q per-button closure allocations
  const handleDelegatedClick = useCallback(
    (e) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      const btn = target.closest("button[data-qindex]");
      if (!btn || btn.hasAttribute("disabled")) return;
      const qIdx = Number(btn.getAttribute("data-qindex"));
      if (Number.isInteger(qIdx) && qIdx >= 0) {
        onSelectQuestion(qIdx);
      }
    },
    [onSelectQuestion],
  );

  const renderSections = useMemo(() => {
    if (!Array.isArray(filteredSections) || filteredSections.length === 0) {
      return [];
    }
    if (!Number.isFinite(maxRenderLimit)) return filteredSections;
    const bounded = [];
    let left = Math.max(1, maxRenderLimit);
    for (let i = 0; i < filteredSections.length && left > 0; i += 1) {
      const sec = filteredSections[i];
      if (left >= sec.questions.length) {
        bounded.push(sec);
        left -= sec.questions.length;
      } else {
        bounded.push({ ...sec, questions: sec.questions.slice(0, left) });
        left = 0;
      }
    }
    return bounded;
  }, [filteredSections, maxRenderLimit]);

  if (visibleCount === 0 || renderSections.length === 0) {
    return (
      <div className="py-8 px-4 rounded-xl bg-[#EFF3F8]/70 border border-dashed border-[#CBD5E1] text-center">
        <p className="text-xs font-bold text-slate-600 m-0 mb-2">
          No questions match this filter.
        </p>
        {onResetFilter && (
          <button
            type="button"
            onClick={onResetFilter}
            className="px-3 py-1.5 rounded-lg bg-[#185FA5] text-white text-[11px] font-extrabold cursor-pointer touch-manipulation"
          >
            Show All Questions
          </button>
        )}
      </div>
    );
  }

  const gridColsCls = isMobile
    ? "grid-cols-5 sm:grid-cols-8 gap-2 sm:gap-2.5"
    : "grid-cols-5 gap-2";
  const btnHeightCls = isMobile ? "h-11 text-sm font-black" : "h-9 text-xs font-bold";
  const isSingleDefault =
    filteredSections.length === 1 && filteredSections[0].label === "General";

  return (
    <div onClick={handleDelegatedClick} className="select-none">
      {renderSections.map((sec) => (
        <div
          key={sec.key}
          data-sec-anchor={sec.key}
          className={isSingleDefault ? "palette-sec-block" : "palette-sec-block mb-5 last:mb-2"}
        >
          {!isSingleDefault && (
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-extrabold text-slate-700 uppercase tracking-wider flex items-center gap-1.5 truncate pr-2">
                <i className="ti ti-folder text-[#185FA5] shrink-0"></i>
                <span className="truncate">{sec.label}</span>
              </span>
              <span
                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border shrink-0 tabular-nums ${
                  sec.isComplete
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                    : "bg-[#E8F1FA] text-[#0F4378] border-[#B6D2EE]"
                }`}
              >
                {sec.attemptedCount}/{sec.targetLimit}{" "}
                {sec.hasLimit ? "(Max)" : "Done"}
              </span>
            </div>
          )}

          <div className={`grid ${gridColsCls}`}>
            {sec.questions.map((q) => {
              const isDone = q.answered;
              const isMarked = q.marked;
              const isVisited = Boolean(visitedQs[q.qIndex]);
              const isCurrent = q.qIndex === curQ;
              const isLockedBack = !isNavAllowed && q.qIndex < curQ;
              const tileCls = getPaletteTileStyle(
                isDone,
                isMarked,
                isVisited,
                isCurrent,
                isLockedBack,
              );

              return (
                <button
                  key={q.qIndex}
                  type="button"
                  data-qindex={q.qIndex}
                  data-current={isCurrent ? "true" : undefined}
                  disabled={isLockedBack}
                  className={`relative ${btnHeightCls} w-full rounded-xl flex items-center justify-center transition-colors duration-75 touch-manipulation ${tileCls}`}
                >
                  {q.num || q.qIndex + 1}
                  {isDone && isMarked && (
                    <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-amber-300 ring-1 ring-white pointer-events-none"></span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
});
PaletteGridBody.displayName = "PaletteGridBody";

const PaletteLegends = () => (
  <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-2 bg-[#EFF3F8] rounded-xl border border-[#CBD5E1] mb-2.5 text-[10px] font-bold text-slate-700 shrink-0">
    <div className="flex items-center gap-1">
      <span className="w-2.5 h-2.5 rounded bg-emerald-600"></span> Done
    </div>
    <div className="flex items-center gap-1">
      <span className="w-2.5 h-2.5 rounded bg-rose-400"></span> Seen
    </div>
    <div className="flex items-center gap-1">
      <span className="w-2.5 h-2.5 rounded bg-amber-400"></span> Review
    </div>
    <div className="flex items-center gap-1">
      <span className="w-2.5 h-2.5 rounded bg-[#FCFDFE] border border-[#94A3B8]"></span>{" "}
      Left
    </div>
  </div>
);

export const ExamPaletteSidebar = memo(function ExamPaletteSidebar({
  examStats,
  visitedQs,
  curQ,
  paletteFilter,
  onChangeFilter,
  isNavAllowed,
  onSelectQuestion,
  onRequestSubmit,
}) {
  const scrollContainerRef = useRef(null);

  const { sections: filteredSections, visibleCount } = useMemo(
    () => filterPaletteSections(examStats.sections, paletteFilter),
    [examStats.sections, paletteFilter],
  );

  const handleJumpSection = useCallback((secKey) => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const anchors = container.querySelectorAll("[data-sec-anchor]");
    let targetEl = null;
    for (let i = 0; i < anchors.length; i += 1) {
      if (anchors[i].getAttribute("data-sec-anchor") === secKey) {
        targetEl = anchors[i];
        break;
      }
    }
    if (targetEl instanceof HTMLElement) {
      container.scrollTo({
        top: Math.max(0, targetEl.offsetTop - container.offsetTop - 4),
        behavior: "smooth",
      });
    }
  }, []);

  const handleResetFilter = useCallback(
    () => onChangeFilter("all"),
    [onChangeFilter],
  );

  return (
    <div className="desktop-palette">
      <div className="bg-[#FCFDFE] rounded-2xl border border-[#CBD5E1] shadow-[0_6px_22px_-6px_rgba(15,23,42,0.08)] p-4 sm:p-5 flex flex-col h-full min-h-0 overflow-hidden">
        <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] shrink-0">
          <div>
            <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              <i className="ti ti-layout-grid text-[#185FA5] text-base"></i>
              Question Navigator
            </h3>
            <p className="text-[11px] font-bold text-slate-500 mt-0.5 tabular-nums">
              {examStats.answeredCount} of {examStats.maxAllowedQuestions}{" "}
              Attempted
            </p>
          </div>
          <div className="px-2.5 py-1.5 rounded-xl bg-[#E8F1FA] border border-[#B6D2EE] text-[#0F4378] font-mono font-black text-xs tabular-nums">
            {examStats.completionPct}%
          </div>
        </div>

        <div className="py-2.5 shrink-0">
          <PaletteFilterTabs
            examStats={examStats}
            paletteFilter={paletteFilter}
            onChangeFilter={onChangeFilter}
          />
        </div>

        <PaletteLegends />

        <SectionQuickJumpBar
          sections={filteredSections}
          onJumpSection={handleJumpSection}
        />

        <div
          ref={scrollContainerRef}
          className="desktop-palette-scroll custom-scrollbar flex-1 min-h-0 overflow-y-auto pr-1"
        >
          <PaletteGridBody
            filteredSections={filteredSections}
            visibleCount={visibleCount}
            visitedQs={visitedQs}
            curQ={curQ}
            isNavAllowed={isNavAllowed}
            isMobile={false}
            onSelectQuestion={onSelectQuestion}
            onResetFilter={handleResetFilter}
          />
        </div>

        <div className="pt-3 mt-2 border-t border-[#E2E8F0] shrink-0">
          <button
            type="button"
            className="w-full py-3 px-4 rounded-xl bg-[#185FA5] hover:bg-[#144E8A] active:opacity-90 text-white font-extrabold text-sm shadow-xs flex items-center justify-center gap-2 cursor-pointer transition-colors duration-100 touch-manipulation"
            onClick={onRequestSubmit}
          >
            <i className="ti ti-clipboard-check text-base"></i>
            Review &amp; Submit Paper
          </button>
        </div>
      </div>
    </div>
  );
});
ExamPaletteSidebar.displayName = "ExamPaletteSidebar";

const MobileProgressiveGrid = memo(function MobileProgressiveGrid({
  filteredSections,
  visibleCount,
  visitedQs,
  curQ,
  isNavAllowed,
  scrollContainerRef,
  onSelectQuestion,
  onResetFilter,
}) {
  const [renderLimit, setRenderLimit] = useState(() =>
    visibleCount > PROGRESSIVE_INITIAL_BATCH
      ? PROGRESSIVE_INITIAL_BATCH
      : visibleCount,
  );

  // Progressive non-blocking RAF hydration for 100-500Q papers + instant center on current Q
  useEffect(() => {
    let rafId = null;
    if (visibleCount > PROGRESSIVE_INITIAL_BATCH) {
      const expandBatch = () => {
        setRenderLimit((prev) => {
          const next = Math.min(visibleCount, prev + PROGRESSIVE_INITIAL_BATCH);
          if (next < visibleCount) {
            rafId = requestAnimationFrame(expandBatch);
          }
          return next;
        });
      };
      rafId = requestAnimationFrame(expandBatch);
    }

    const scrollRaf = requestAnimationFrame(() => {
      const container = scrollContainerRef.current;
      if (!container) return;
      const curBtn = container.querySelector('button[data-current="true"]');
      if (curBtn instanceof HTMLElement) {
        const targetTop =
          curBtn.offsetTop -
          container.offsetTop -
          Math.max(40, container.clientHeight * 0.35);
        container.scrollTop = Math.max(0, targetTop);
      }
    });

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      cancelAnimationFrame(scrollRaf);
    };
  }, [visibleCount, scrollContainerRef]);

  return (
    <PaletteGridBody
      filteredSections={filteredSections}
      visibleCount={visibleCount}
      visitedQs={visitedQs}
      curQ={curQ}
      isNavAllowed={isNavAllowed}
      isMobile
      maxRenderLimit={renderLimit}
      onSelectQuestion={onSelectQuestion}
      onResetFilter={onResetFilter}
    />
  );
});
MobileProgressiveGrid.displayName = "MobileProgressiveGrid";

export const ExamPaletteMobileSheet = memo(function ExamPaletteMobileSheet({
  isOpen,
  onClose,
  examStats,
  visitedQs,
  curQ,
  paletteFilter,
  onChangeFilter,
  isNavAllowed,
  onSelectQuestion,
  onRequestSubmit,
}) {
  const mobileScrollRef = useRef(null);

  const { sections: filteredSections, visibleCount } = useMemo(
    () => filterPaletteSections(examStats.sections, paletteFilter),
    [examStats.sections, paletteFilter],
  );

  // Lock background page scroll cleanly while mobile sheet is open
  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return undefined;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [isOpen]);

  const handleMobileSelect = useCallback(
    (idx) => {
      onSelectQuestion(idx);
      onClose();
    },
    [onSelectQuestion, onClose],
  );

  const handleJumpSection = useCallback((secKey) => {
    const container = mobileScrollRef.current;
    if (!container) return;
    const anchors = container.querySelectorAll("[data-sec-anchor]");
    let targetEl = null;
    for (let i = 0; i < anchors.length; i += 1) {
      if (anchors[i].getAttribute("data-sec-anchor") === secKey) {
        targetEl = anchors[i];
        break;
      }
    }
    if (targetEl instanceof HTMLElement) {
      container.scrollTo({
        top: Math.max(0, targetEl.offsetTop - container.offsetTop - 4),
        behavior: "smooth",
      });
    }
  }, []);

  const handleResetFilter = useCallback(
    () => onChangeFilter("all"),
    [onChangeFilter],
  );

  return (
    <>
      {/* Lightweight Scrim (Zero backdrop-blur -> 60fps on low-end mobile GPUs) */}
      <div
        aria-hidden={!isOpen}
        className={`hide-desktop fixed inset-0 z-[995] bg-slate-900/45 transition-opacity duration-200 ${
          isOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
        onClick={onClose}
      />

      {/* Centered Wrapper keeps tablet max-width centered without clobbering translate-y */}
      <div className="hide-desktop fixed inset-x-0 bottom-0 z-[1000] flex justify-center pointer-events-none">
        <div
          role="dialog"
          aria-modal={isOpen}
          aria-label="Question Navigator"
          className={`w-full sm:max-w-2xl h-[82dvh] max-h-[640px] bg-[#FCFDFE] border-t sm:border-x border-[#CBD5E1] rounded-t-[26px] shadow-[0_-14px_38px_rgba(15,23,42,0.2)] flex flex-col overflow-hidden transition-transform duration-200 ease-out ${
            isOpen
              ? "translate-y-0 visible pointer-events-auto"
              : "translate-y-full invisible pointer-events-none"
          }`}
        >
          {/* Sheet Drag Handle */}
          <div
            className="w-full flex justify-center pt-3 pb-2 shrink-0 cursor-pointer touch-manipulation"
            onClick={onClose}
          >
            <div className="w-12 h-1.5 bg-slate-300 rounded-full"></div>
          </div>

          {/* Header */}
          <div className="px-4 sm:px-6 pb-3 shrink-0 flex justify-between items-center border-b border-[#E2E8F0]">
            <div className="text-base font-black text-slate-900 tracking-tight flex items-center gap-2">
              <span>Question Navigator</span>
              <span className="text-xs font-extrabold text-[#0F4378] bg-[#E8F1FA] border border-[#B6D2EE] px-2.5 py-0.5 rounded-full tabular-nums">
                {examStats.answeredCount}/{examStats.maxAllowedQuestions}
              </span>
            </div>
            <button
              type="button"
              aria-label="Close question navigator"
              className="w-8 h-8 rounded-full bg-[#EFF3F8] text-slate-600 border border-[#CBD5E1] hover:bg-slate-200 flex items-center justify-center active:scale-95 transition-transform cursor-pointer touch-manipulation"
              onClick={onClose}
            >
              <i className="ti ti-x text-base font-bold"></i>
            </button>
          </div>

          {/* Filter Tabs */}
          <div className="px-4 sm:px-6 pt-3 pb-2 shrink-0">
            <PaletteFilterTabs
              examStats={examStats}
              paletteFilter={paletteFilter}
              onChangeFilter={onChangeFilter}
            />
          </div>

          {/* Legends + Section Quick Jump */}
          <div className="px-4 sm:px-6 pt-1 shrink-0">
            <PaletteLegends />
            <SectionQuickJumpBar
              sections={filteredSections}
              onJumpSection={handleJumpSection}
            />
          </div>

          {/* Bounded Scroll Container: guaranteed flex scroll + isolated touch momentum */}
          <div
            ref={mobileScrollRef}
            className="mobile-palette-scroll custom-scrollbar flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-2"
          >
            {isOpen && (
              <MobileProgressiveGrid
                key={`${paletteFilter}-${visibleCount}`}
                filteredSections={filteredSections}
                visibleCount={visibleCount}
                visitedQs={visitedQs}
                curQ={curQ}
                isNavAllowed={isNavAllowed}
                scrollContainerRef={mobileScrollRef}
                onSelectQuestion={handleMobileSelect}
                onResetFilter={handleResetFilter}
              />
            )}
          </div>

          {/* Sticky Footer CTA */}
          <div className="px-4 py-3.5 sm:px-6 bg-[#EFF3F8] border-t border-[#CBD5E1] shrink-0 pb-[max(0.9rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              className="w-full py-3.5 bg-[#185FA5] hover:bg-[#144E8A] text-white rounded-xl font-black text-[15px] shadow-xs flex justify-center items-center gap-2 transition-colors duration-100 active:opacity-90 cursor-pointer touch-manipulation"
              onClick={() => {
                onClose();
                onRequestSubmit();
              }}
            >
              <i className="ti ti-clipboard-check text-lg"></i> Review &amp; Submit Paper
            </button>
          </div>
        </div>
      </div>
    </>
  );
});
ExamPaletteMobileSheet.displayName = "ExamPaletteMobileSheet";
