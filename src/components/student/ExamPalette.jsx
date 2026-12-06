// src/components/student/ExamPalette.jsx
"use client";
import { memo } from "react";

const PaletteButton = memo(function PaletteButton({
  qIndex,
  displayNum,
  isDone,
  isMarked,
  isVisited,
  isCurrent,
  matchesFilter,
  isLockedBack,
  isMobile,
  onSelect,
}) {
  // Clean Academic CBT Status Colors (Zero AI purple/violet)
  let btnStyle =
    "bg-[#FCFDFE] text-slate-700 border border-[#CBD5E1] hover:border-[#185FA5] hover:bg-[#F2F7FC]";
  if (isDone && isMarked) {
    btnStyle =
      "bg-[#0F766E] text-white font-black border border-[#0D9488] shadow-2xs";
  } else if (isMarked) {
    btnStyle =
      "bg-amber-100 text-amber-950 font-extrabold border-2 border-amber-400 hover:bg-amber-200/80";
  } else if (isDone) {
    btnStyle =
      "bg-emerald-600 text-white font-black border border-emerald-700 shadow-2xs";
  } else if (isVisited) {
    btnStyle =
      "bg-rose-50 text-rose-700 font-bold border border-rose-300 hover:bg-rose-100/80";
  }

  const currentIndicator = isCurrent
    ? "ring-2 ring-[#185FA5] ring-offset-2 ring-offset-[#FCFDFE] scale-105 z-10 shadow-sm font-black"
    : "";

  const filterDim = matchesFilter
    ? "opacity-100"
    : "opacity-25 hover:opacity-75 scale-95";

  return (
    <button
      type="button"
      disabled={isLockedBack}
      className={`relative ${
        isMobile ? "h-11 text-sm font-black" : "h-9 text-xs font-bold"
      } w-full rounded-xl flex items-center justify-center transition-all ${
        isLockedBack
          ? "opacity-45 cursor-not-allowed"
          : "cursor-pointer active:scale-90"
      } ${btnStyle} ${currentIndicator} ${filterDim}`}
      onClick={() => onSelect(qIndex)}
      title={`Question ${displayNum || qIndex + 1}: ${
        isDone ? "Answered" : isVisited ? "Visited (Pending)" : "Unvisited"
      }${isMarked ? " (Marked)" : ""}${isLockedBack ? " (Locked)" : ""}`}
    >
      {displayNum || qIndex + 1}
      {isDone && isMarked && (
        <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-amber-300 ring-1 ring-white"></span>
      )}
    </button>
  );
});
PaletteButton.displayName = "PaletteButton";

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
            className={`px-1.5 py-1.5 rounded-lg text-[11px] font-bold flex flex-col items-center justify-center transition-all cursor-pointer ${
              active
                ? "bg-[#FCFDFE] text-[#0F4378] shadow-2xs border border-[#B6D2EE]"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/60 border border-transparent"
            }`}
          >
            <span className="leading-tight">{tab.label}</span>
            <span
              className={`text-[10px] font-black ${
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

const PaletteGridBody = memo(function PaletteGridBody({
  examStats,
  visitedQs,
  curQ,
  paletteFilter,
  isNavAllowed,
  isMobile,
  onSelectQuestion,
}) {
  const checkMatches = (q) => {
    if (paletteFilter === "answered") return q.answered;
    if (paletteFilter === "marked") return q.marked;
    if (paletteFilter === "pending") return !q.answered;
    return true;
  };

  if (examStats.sections.length === 0) return null;

  const isSingleDefault =
    examStats.sections.length === 1 && examStats.sections[0].label === "General";

  if (isSingleDefault) {
    return (
      <div className={`grid grid-cols-5 ${isMobile ? "gap-2.5" : "gap-2"}`}>
        {examStats.sections[0].questions.map((q) => (
          <PaletteButton
            key={q.qIndex}
            qIndex={q.qIndex}
            displayNum={q.num}
            isDone={q.answered}
            isMarked={q.marked}
            isVisited={Boolean(visitedQs[q.qIndex])}
            isCurrent={q.qIndex === curQ}
            matchesFilter={checkMatches(q)}
            isLockedBack={!isNavAllowed && q.qIndex < curQ}
            isMobile={isMobile}
            onSelect={onSelectQuestion}
          />
        ))}
      </div>
    );
  }

  return examStats.sections.map((sec) => (
    <div key={sec.key} className="mb-5 last:mb-2">
      <div className="flex items-center justify-between mb-2.5">
        <span className="text-[11px] font-extrabold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
          <i className="ti ti-folder text-[#185FA5]"></i> {sec.label}
        </span>
        <span
          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
            sec.isComplete
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-[#E8F1FA] text-[#0F4378] border-[#B6D2EE]"
          }`}
        >
          {sec.attemptedCount}/{sec.targetLimit}{" "}
          {sec.hasLimit ? "(Max)" : "Done"}
        </span>
      </div>
      <div className={`grid grid-cols-5 ${isMobile ? "gap-2.5" : "gap-2"}`}>
        {sec.questions.map((q) => (
          <PaletteButton
            key={q.qIndex}
            qIndex={q.qIndex}
            displayNum={q.num}
            isDone={q.answered}
            isMarked={q.marked}
            isVisited={Boolean(visitedQs[q.qIndex])}
            isCurrent={q.qIndex === curQ}
            matchesFilter={checkMatches(q)}
            isLockedBack={!isNavAllowed && q.qIndex < curQ}
            isMobile={isMobile}
            onSelect={onSelectQuestion}
          />
        ))}
      </div>
    </div>
  ));
});
PaletteGridBody.displayName = "PaletteGridBody";

const PaletteLegends = () => (
  <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-2 bg-[#EFF3F8] rounded-xl border border-[#CBD5E1] mb-3 text-[10px] font-bold text-slate-700 shrink-0">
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
  return (
    <div className="desktop-palette">
      <div className="bg-[#FCFDFE] rounded-2xl border border-[#CBD5E1] shadow-[0_6px_22px_-6px_rgba(15,23,42,0.08)] p-4 sm:p-5 flex flex-col h-full overflow-hidden">
        <div className="flex items-center justify-between pb-3.5 border-b border-[#E2E8F0] shrink-0">
          <div>
            <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              <i className="ti ti-layout-grid text-[#185FA5] text-base"></i>
              Question Navigator
            </h3>
            <p className="text-[11px] font-bold text-slate-500 mt-0.5">
              {examStats.answeredCount} of {examStats.maxAllowedQuestions}{" "}
              Attempted
            </p>
          </div>
          <div className="px-2.5 py-1.5 rounded-xl bg-[#E8F1FA] border border-[#B6D2EE] text-[#0F4378] font-mono font-black text-xs">
            {examStats.completionPct}%
          </div>
        </div>

        <div className="py-3 shrink-0">
          <PaletteFilterTabs
            examStats={examStats}
            paletteFilter={paletteFilter}
            onChangeFilter={onChangeFilter}
          />
        </div>

        <PaletteLegends />

        <div className="desktop-palette-scroll custom-scrollbar flex-1 overflow-y-auto pr-1">
          <PaletteGridBody
            examStats={examStats}
            visitedQs={visitedQs}
            curQ={curQ}
            paletteFilter={paletteFilter}
            isNavAllowed={isNavAllowed}
            isMobile={false}
            onSelectQuestion={onSelectQuestion}
          />
        </div>

        <div className="pt-3 mt-2 border-t border-[#E2E8F0] shrink-0">
          <button
            type="button"
            className="w-full py-3 px-4 rounded-xl bg-[#185FA5] hover:bg-[#144E8A] active:scale-[0.99] text-white font-extrabold text-sm shadow-xs flex items-center justify-center gap-2 cursor-pointer transition-all"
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
  return (
    <>
      {isOpen && (
        <div
          className="hide-desktop fixed inset-0 z-[995] bg-slate-900/35 backdrop-blur-[2px] animate-[fadeIn_0.2s_ease]"
          onClick={onClose}
        ></div>
      )}

      <div
        className={`hide-desktop fixed bottom-0 left-0 right-0 z-[1000] bg-[#FCFDFE] border-t border-[#CBD5E1] rounded-t-[28px] shadow-[0_-16px_45px_rgba(15,23,42,0.18)] flex flex-col transition-transform duration-300 ease-out ${
          isOpen ? "translate-y-0" : "translate-y-full pointer-events-none"
        }`}
        style={{
          maxHeight: "88vh",
          height: isOpen ? "auto" : "0",
        }}
      >
        <div
          className="w-full flex justify-center pt-3 pb-2 shrink-0 cursor-pointer"
          onClick={onClose}
        >
          <div className="w-12 h-1.5 bg-slate-300 rounded-full"></div>
        </div>

        <div className="px-5 pb-3 shrink-0 flex justify-between items-center border-b border-[#E2E8F0]">
          <div className="text-base font-black text-slate-900 tracking-tight flex items-center gap-2">
            <span>Question Navigator</span>
            <span className="text-xs font-extrabold text-[#0F4378] bg-[#E8F1FA] border border-[#B6D2EE] px-2.5 py-0.5 rounded-full">
              {examStats.answeredCount}/{examStats.maxAllowedQuestions}
            </span>
          </div>
          <button
            type="button"
            className="w-8 h-8 rounded-full bg-[#EFF3F8] text-slate-600 border border-[#CBD5E1] hover:bg-slate-200 flex items-center justify-center active:scale-95 transition-all cursor-pointer"
            onClick={onClose}
          >
            <i className="ti ti-x text-base font-bold"></i>
          </button>
        </div>

        <div className="px-5 pt-3 pb-2 shrink-0">
          <PaletteFilterTabs
            examStats={examStats}
            paletteFilter={paletteFilter}
            onChangeFilter={onChangeFilter}
          />
        </div>

        <div className="px-5 pt-1 shrink-0">
          <PaletteLegends />
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-2 custom-scrollbar">
          {isOpen && (
            <PaletteGridBody
              examStats={examStats}
              visitedQs={visitedQs}
              curQ={curQ}
              paletteFilter={paletteFilter}
              isNavAllowed={isNavAllowed}
              isMobile
              onSelectQuestion={(idx) => {
                onSelectQuestion(idx);
                onClose();
              }}
            />
          )}
        </div>

        <div className="p-4 bg-[#EFF3F8] border-t border-[#CBD5E1] shrink-0">
          <button
            type="button"
            className="w-full py-3.5 bg-[#185FA5] hover:bg-[#144E8A] text-white rounded-xl font-black text-[15px] shadow-xs flex justify-center items-center gap-2 transition-transform active:scale-[0.98] cursor-pointer"
            onClick={() => {
              onClose();
              onRequestSubmit();
            }}
          >
            <i className="ti ti-clipboard-check text-lg"></i> Review &amp; Submit Paper
          </button>
        </div>
      </div>
    </>
  );
});
ExamPaletteMobileSheet.displayName = "ExamPaletteMobileSheet";
