// src/components/student/QuestionReviewCard.jsx
"use client";
import { memo, useMemo } from "react";
import SmilesViewer from "../SmilesViewer";
import { sanitizeSvg } from "../../lib/sanitizeSvg";
import StaticMath from "./StaticMath";

const TYPE_LABELS = {
  mcq: "Single Correct",
  msq: "Multi Correct",
  integer: "Integer Type",
  subjective: "Subjective",
};

const STATUS_THEMES = {
  correct: {
    rail: "border-l-emerald-600",
    headerBg: "bg-gradient-to-r from-emerald-50/95 via-emerald-50/60 to-white",
    icon: "ti-circle-check-filled",
    badge: "bg-emerald-600 text-white shadow-2xs",
    label: "Correct",
  },
  wrong: {
    rail: "border-l-rose-500",
    headerBg: "bg-gradient-to-r from-rose-50/95 via-rose-50/60 to-white",
    icon: "ti-circle-x-filled",
    badge: "bg-rose-600 text-white shadow-2xs",
    label: "Wrong",
  },
  partial: {
    rail: "border-l-amber-500",
    headerBg: "bg-gradient-to-r from-amber-50/95 via-amber-50/60 to-white",
    icon: "ti-adjustments-alt",
    badge: "bg-amber-600 text-white shadow-2xs",
    label: "Partial",
  },
  evaluated: {
    rail: "border-l-[#185FA5]",
    headerBg: "bg-gradient-to-r from-[#E8F1FA]/95 via-[#F0F7FF]/60 to-white",
    icon: "ti-pencil-check",
    badge: "bg-[#185FA5] text-white shadow-2xs",
    label: "Evaluated",
  },
  submitted: {
    rail: "border-l-teal-600",
    headerBg: "bg-gradient-to-r from-teal-50/95 via-teal-50/60 to-white",
    icon: "ti-hourglass-high",
    badge: "bg-teal-600 text-white shadow-2xs",
    label: "Pending",
  },
  extra_optional_ignored: {
    rail: "border-l-slate-400",
    headerBg: "bg-gradient-to-r from-slate-100/90 via-slate-50/60 to-white",
    icon: "ti-info-circle",
    badge: "bg-slate-600 text-white",
    label: "Optional (Ignored)",
  },
  skipped: {
    rail: "border-l-slate-400",
    headerBg: "bg-gradient-to-r from-slate-100/90 via-slate-50/60 to-white",
    icon: "ti-minus",
    badge: "bg-slate-500 text-white",
    label: "Skipped",
  },
};

function canUseTwoColumnOptions(options) {
  if (!Array.isArray(options) || options.length < 2 || options.length > 4) {
    return false;
  }
  for (let i = 0; i < options.length; i++) {
    const raw = String(options[i] ?? "");
    if (
      raw.startsWith("[smiles]") ||
      raw.includes("<table") ||
      raw.includes("\\begin{") ||
      raw.includes("$$") ||
      raw.includes("\\[")
    ) {
      return false;
    }
    const plain = raw.replace(/<[^>]+>/g, "").trim();
    if (plain.length > 88) return false;
  }
  return true;
}

function getPaceBadge(timeSecs, avgTimePerQuestion) {
  if (!timeSecs || timeSecs <= 0 || !avgTimePerQuestion || avgTimePerQuestion <= 0) {
    return null;
  }
  if (timeSecs <= Math.max(8, Math.round(avgTimePerQuestion * 0.7))) {
    return {
      label: "Fast",
      cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
      icon: "ti-bolt",
    };
  }
  if (timeSecs >= Math.max(20, Math.round(avgTimePerQuestion * 1.55))) {
    return {
      label: "Slow",
      cls: "bg-amber-50 text-amber-800 border-amber-200",
      icon: "ti-flame",
    };
  }
  return {
    label: "On Pace",
    cls: "bg-sky-50 text-sky-800 border-sky-200",
    icon: "ti-clock",
  };
}

const QuestionReviewCard = memo(function QuestionReviewCard({
  item,
  scoreHidden,
  avgTimePerQuestion = 0,
  formatQTime,
  onZoomFigure,
}) {
  const { d, originalQIdx, q, section, timeSecs, earnedNum, status } = item;
  const ans = d?.ans || { val: "" };
  const theme = STATUS_THEMES[status] || STATUS_THEMES.skipped;

  const earnedStr =
    earnedNum > 0 ? `+${earnedNum}` : earnedNum < 0 ? `${earnedNum}` : "0";
  const earnedPillClass =
    earnedNum > 0
      ? "bg-emerald-50 text-emerald-800 border-emerald-300"
      : earnedNum < 0
        ? "bg-rose-50 text-rose-800 border-rose-300"
        : "bg-slate-100 text-slate-700 border-slate-300";

  const userSel = useMemo(
    () =>
      Array.isArray(ans.val)
        ? ans.val
        : ans.val !== null && ans.val !== undefined && ans.val !== ""
          ? [ans.val]
          : [],
    [ans.val],
  );
  const corrSel = useMemo(
    () => (Array.isArray(q.correct) ? q.correct : []),
    [q.correct],
  );

  const hasFigure = Boolean(
    (q.figureType && q.figureType !== "none" && q.figureData) ||
      (!q.figureType && q.imgUrl),
  );
  const twoColOptions = useMemo(
    () => !hasFigure && canUseTwoColumnOptions(q.options),
    [hasFigure, q.options],
  );
  const pace = getPaceBadge(timeSecs, avgTimePerQuestion);

  // Marking scheme badge (+4 / -1)
  const posMark = Number(q.marks || 0);
  const negMark = Number(q.negativeMarks || 0);
  const schemeLabel =
    posMark > 0
      ? negMark > 0
        ? `+${posMark} / -${negMark}`
        : `+${posMark}`
      : null;

  // MSQ match telemetry
  const msqStats = useMemo(() => {
    if (q.type !== "msq" || corrSel.length === 0) return null;
    const corrSet = new Set(corrSel);
    let hits = 0;
    let wrongPicks = 0;
    for (let i = 0; i < userSel.length; i++) {
      if (corrSet.has(userSel[i])) hits++;
      else wrongPicks++;
    }
    return { hits, totalCorrect: corrSel.length, wrongPicks };
  }, [q.type, corrSel, userSel]);

  const renderOptionsOrAnswer = () => (
    <div className="flex flex-col gap-3">
      {/* MSQ Partial / Match Micro-Bar */}
      {msqStats && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-sky-50/85 border border-sky-200 text-[11px] font-bold text-sky-900">
          <span className="flex items-center gap-1.5">
            <i className="ti ti-checks text-sky-700 text-sm"></i>
            Multi-Select Keys: {msqStats.hits} / {msqStats.totalCorrect} matched
          </span>
          {msqStats.wrongPicks > 0 && (
            <span className="text-rose-700 font-extrabold">
              {msqStats.wrongPicks} incorrect option picked
            </span>
          )}
        </div>
      )}

      {/* MCQ / MSQ */}
      {(q.type === "mcq" || q.type === "msq") &&
        Array.isArray(q.options) &&
        q.options.length > 0 && (
          <div
            className={
              twoColOptions
                ? "grid grid-cols-1 md:grid-cols-2 gap-2.5"
                : "flex flex-col gap-2.5"
            }
          >
            {q.options.map((opt, j) => {
              const isUser = userSel.includes(j);
              const isCorr = corrSel.includes(j);

              let cardClass =
                "bg-[#F8FAFC] border-slate-200 text-slate-800 hover:border-slate-300";
              let keycapClass =
                "bg-white border-slate-300 text-slate-700 shadow-2xs";
              let rightIcon = null;

              if (isCorr && isUser) {
                cardClass =
                  "bg-emerald-50/90 border-emerald-500 text-emerald-950 font-semibold shadow-[0_3px_12px_rgba(5,150,105,0.1)]";
                keycapClass =
                  "bg-emerald-600 border-emerald-600 text-white shadow-xs";
                rightIcon = (
                  <i className="ti ti-circle-check-filled text-xl text-emerald-600"></i>
                );
              } else if (isCorr && !isUser) {
                cardClass =
                  "bg-[#F0FDF4] border-emerald-500 border-dashed text-emerald-950 font-semibold";
                keycapClass =
                  "bg-white border-emerald-500 text-emerald-700 shadow-2xs";
                rightIcon = (
                  <i className="ti ti-check text-xl text-emerald-600"></i>
                );
              } else if (!isCorr && isUser) {
                cardClass =
                  "bg-rose-50/90 border-rose-500 text-rose-950 font-semibold shadow-[0_3px_12px_rgba(225,29,72,0.08)]";
                keycapClass =
                  "bg-rose-600 border-rose-600 text-white shadow-xs";
                rightIcon = (
                  <i className="ti ti-circle-x-filled text-xl text-rose-600"></i>
                );
              }

              return (
                <div
                  key={j}
                  className={`flex items-start gap-3 p-3.5 rounded-2xl border-2 transition-all overflow-hidden ${cardClass}`}
                >
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black shrink-0 border ${keycapClass}`}
                  >
                    {String.fromCharCode(65 + j)}
                  </div>

                  <div className="flex-1 min-w-0 pt-0.5">
                    {String(opt || "").startsWith("[smiles]") ? (
                      <div className="pointer-events-none bg-white p-1.5 rounded-xl border border-slate-200 inline-block">
                        <SmilesViewer
                          smilesCode={opt.replace("[smiles]", "").trim()}
                          width={120}
                          height={120}
                        />
                      </div>
                    ) : (
                      <StaticMath
                        isBlock={false}
                        html={opt}
                        className="text-[14.5px] sm:text-[15px] leading-relaxed whitespace-normal break-words"
                      />
                    )}

                    {(isUser || isCorr) && (
                      <div className="flex items-center gap-1.5 flex-wrap mt-2">
                        {isUser && (
                          <span
                            className={`text-[9.5px] uppercase tracking-wider font-extrabold px-2 py-0.5 rounded-md border ${
                              isCorr
                                ? "bg-sky-50 text-sky-900 border-sky-200"
                                : "bg-rose-100 text-rose-800 border-rose-200"
                            }`}
                          >
                            Your Pick
                          </span>
                        )}
                        {isCorr && (
                          <span className="text-[9.5px] uppercase tracking-wider font-extrabold px-2 py-0.5 rounded-md bg-emerald-600 text-white">
                            {isUser ? "Official Key" : "Missed Key"}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {rightIcon && (
                    <div className="shrink-0 mt-0.5">{rightIcon}</div>
                  )}
                </div>
              );
            })}
          </div>
        )}

      {/* Numerical / Integer Type */}
      {q.type === "integer" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div
            className={`p-4 rounded-2xl border-2 flex items-center justify-between gap-3 ${
              status === "correct"
                ? "bg-emerald-50 border-emerald-500 text-emerald-950"
                : userSel.length === 0
                  ? "bg-[#F8FAFC] border-slate-200 text-slate-700"
                  : "bg-rose-50 border-rose-400 text-rose-950"
            }`}
          >
            <div>
              <span className="text-[10px] uppercase tracking-wider font-extrabold opacity-75 block mb-1">
                Your Response
              </span>
              <strong className="text-2xl font-mono tabular-nums">
                {ans.val !== null && ans.val !== undefined && ans.val !== ""
                  ? String(ans.val)
                  : "—"}
              </strong>
            </div>
            <span className="text-[10.5px] font-black uppercase px-2.5 py-1 rounded-lg bg-white/80 border border-current/15">
              {status === "correct"
                ? "Exact Match"
                : userSel.length === 0
                  ? "Unanswered"
                  : "Mismatch"}
            </span>
          </div>
          <div className="p-4 rounded-2xl border-2 border-emerald-500 bg-[#F0FDF4] text-emerald-950 flex items-center justify-between gap-3">
            <div>
              <span className="text-[10px] uppercase tracking-wider font-extrabold text-emerald-700 block mb-1">
                Official Key
              </span>
              <strong className="text-2xl font-mono text-emerald-800 tabular-nums">
                {q.correctInt ?? "—"}
              </strong>
            </div>
            <span className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <i className="ti ti-key text-lg"></i>
            </span>
          </div>
        </div>
      )}

      {/* Subjective Type */}
      {q.type === "subjective" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="p-4 rounded-2xl border border-slate-200 bg-[#F8FAFC]">
            <div className="text-[10px] uppercase tracking-wider font-extrabold text-slate-500 mb-1.5 flex items-center gap-1.5">
              <i className="ti ti-pencil text-[#185FA5]"></i> Your Response
            </div>
            <div className="text-sm leading-relaxed text-slate-800 font-medium whitespace-pre-wrap break-words">
              {ans.val ? (
                String(ans.val)
              ) : (
                <span className="italic text-slate-400">
                  No written answer submitted.
                </span>
              )}
            </div>
          </div>
          {q.modelAnswer && (
            <div className="p-4 rounded-2xl border border-emerald-300 bg-emerald-50/75">
              <div className="text-[10px] uppercase tracking-wider font-extrabold text-emerald-800 mb-1.5 flex items-center gap-1.5">
                <i className="ti ti-bulb text-emerald-600"></i> Model Answer
              </div>
              <StaticMath
                isBlock={true}
                html={q.modelAnswer}
                className="text-sm leading-relaxed text-emerald-950 font-medium"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div
      id={`review-q-${originalQIdx}`}
      className={`relative bg-[#FCFDFE] rounded-2xl border border-slate-200/90 border-l-[5px] ${theme.rail} shadow-[0_6px_22px_-8px_rgba(15,23,42,0.08)] overflow-hidden transition-all hover:shadow-[0_12px_30px_-10px_rgba(15,23,42,0.12)] scroll-mt-24`}
    >
      {/* Semantic Gradient Header Bar */}
      <div
        className={`px-4 sm:px-5 py-3 ${theme.headerBg} border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5`}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-[#E8F1FA] border border-[#B6D2EE] text-[#0F4378] font-mono font-black text-xs sm:text-sm">
            Q.{String(originalQIdx + 1).padStart(2, "0")}
          </span>

          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11px] font-bold">
            {TYPE_LABELS[q.type] || q.type || "Question"}
          </span>

          {section && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 text-[11px] font-bold">
              <i className="ti ti-folder text-[#0D6E76] text-xs"></i>
              {section}
            </span>
          )}

          {schemeLabel && !scoreHidden && (
            <span className="hidden sm:inline-flex items-center px-2 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-600 font-mono text-[10.5px] font-extrabold">
              {schemeLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          {pace && (
            <span
              className={`px-2 py-1 rounded-lg text-[10.5px] font-extrabold border flex items-center gap-1 ${pace.cls}`}
              title={`Paper Avg: ${formatQTime(avgTimePerQuestion)}`}
            >
              <i className={`ti ${pace.icon} text-xs`}></i>
              {pace.label}
            </span>
          )}

          <span
            className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-white border border-slate-200 text-slate-700 flex items-center gap-1 tabular-nums"
            title="Time spent on this question"
          >
            <i className="ti ti-stopwatch text-[#185FA5] text-xs"></i>
            {formatQTime(timeSecs)}
          </span>

          <span
            className={`px-2.5 py-1 rounded-lg text-[10.5px] uppercase tracking-wider font-extrabold flex items-center gap-1 ${theme.badge}`}
          >
            <i className={`ti ${theme.icon} text-xs`}></i>
            {theme.label}
          </span>

          {!scoreHidden && (
            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black border tabular-nums ${earnedPillClass}`}
            >
              {earnedStr} Mks
            </span>
          )}
        </div>
      </div>

      {/* Card Content */}
      <div className="p-4 sm:p-6 flex flex-col gap-4 sm:gap-5">
        {/* Clean Full-Width Question Stem */}
        <div className="px-4 py-3.5 sm:px-5 sm:py-4 rounded-2xl border border-slate-200/90 bg-[#F8FAFC]">
          <StaticMath
            isBlock={true}
            html={q.text}
            className="text-[15px] sm:text-[16px] leading-[1.75] text-slate-900 font-semibold whitespace-normal break-words"
          />
        </div>

        {/* Adaptive Middle Block: Split if Diagram Exists, Full-Width Grid if No Diagram */}
        {hasFigure ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
            {/* Diagram on Technical Dot-Grid Canvas */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
              <div className="flex items-center justify-between px-3.5 py-2 bg-slate-50 border-b border-slate-200">
                <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <i className="ti ti-vector-triangle text-[#0D6E76] text-sm"></i>
                  Figure / Diagram
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onZoomFigure({
                      type: q.figureType || "image",
                      data: q.figureData || q.imgUrl,
                    })
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#0F4378] bg-white hover:bg-sky-50 border border-slate-200 px-2.5 py-0.5 rounded-lg transition-all cursor-pointer"
                >
                  <i className="ti ti-zoom-in text-xs"></i> Enlarge
                </button>
              </div>
              <div
                onClick={() =>
                  onZoomFigure({
                    type: q.figureType || "image",
                    data: q.figureData || q.imgUrl,
                  })
                }
                style={{
                  backgroundImage:
                    "radial-gradient(#cbd5e1 1px, transparent 1px)",
                  backgroundSize: "14px 14px",
                }}
                className="p-4 flex items-center justify-center bg-[#FCFDFE] cursor-zoom-in min-h-[160px]"
                title="Click to enlarge diagram"
              >
                {(q.figureType === "image" ||
                  q.figureType === "url" ||
                  (!q.figureType && q.imgUrl)) && (
                  <img
                    src={q.figureData || q.imgUrl}
                    alt="Question Figure"
                    className="max-w-full max-h-[240px] object-contain rounded-lg bg-white p-1"
                    onError={(e) => {
                      e.target.onerror = null;
                      e.target.src =
                        "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='150'%3E%3Crect width='100%25' height='100%25' fill='%23eff3f8'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23dc2626' font-family='sans-serif' font-weight='bold'%3EImage Load Failed (Offline)%3C/text%3E%3C/svg%3E";
                    }}
                  />
                )}
                {q.figureType === "svg" && (
                  <div
                    className="svg-eval-container w-full flex justify-center overflow-x-auto bg-white/80 rounded-lg p-1"
                    dangerouslySetInnerHTML={{
                      __html: sanitizeSvg(q.figureData),
                    }}
                  />
                )}
                {q.figureType === "smiles" && (
                  <div className="inline-block bg-white rounded-xl p-2 border border-slate-200">
                    <SmilesViewer
                      smilesCode={q.figureData}
                      width={210}
                      height={190}
                    />
                  </div>
                )}
                {q.figureType === "tikz" && (
                  <div className="hide-scroll max-w-full overflow-x-auto inline-block bg-white rounded-lg p-1">
                    <img
                      src={`https://i.upmath.me/svg/${encodeURIComponent(
                        q.figureData.includes("\\begin{tikzpicture}")
                          ? q.figureData
                          : `\\begin{tikzpicture}\n${q.figureData}\n\\end{tikzpicture}`,
                      )}`}
                      alt="Math Graphic"
                      className="max-w-full max-h-[220px] object-contain"
                      onError={(e) => {
                        e.target.onerror = null;
                        e.target.src =
                          "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='500' height='200'%3E%3Crect width='100%25' height='100%25' fill='%23eff3f8'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23dc2626' font-family='sans-serif' font-weight='bold'%3ETikZ Compilation Failed (Offline)%3C/text%3E%3C/svg%3E";
                      }}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7">{renderOptionsOrAnswer()}</div>
          </div>
        ) : (
          renderOptionsOrAnswer()
        )}

        {/* Warm Amber-Teal Official Solution Drawer */}
        {q.explanation && (
          <details className="group rounded-2xl border border-amber-200/90 overflow-hidden bg-white shadow-2xs">
            <summary className="cursor-pointer px-4 py-3 font-extrabold text-slate-900 flex items-center justify-between bg-gradient-to-r from-amber-50/90 via-[#FEFCE8] to-teal-50/70 hover:from-amber-100/80 hover:to-teal-50 transition-colors select-none [&::-webkit-details-marker]:hidden">
              <span className="flex items-center gap-2 text-xs sm:text-[13.5px]">
                <span className="w-6 h-6 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
                  <i className="ti ti-bulb text-sm"></i>
                </span>
                Step-by-Step Solution &amp; Concept Logic
              </span>
              <span className="w-7 h-7 rounded-full bg-white border border-amber-200 flex items-center justify-center text-amber-700 group-open:bg-amber-600 group-open:text-white group-open:border-amber-600 transition-all group-open:rotate-180">
                <i className="ti ti-chevron-down text-sm"></i>
              </span>
            </summary>
            <div className="p-4 sm:p-5 border-t border-amber-200/70 text-[14px] text-slate-800 leading-relaxed font-medium bg-[#FCFDFE]">
              <div className="pl-3.5 border-l-2 border-amber-400">
                <StaticMath
                  isBlock={true}
                  html={q.explanation}
                  className="math-scroll-box"
                />
              </div>
            </div>
          </details>
        )}

        {/* Examiner Evaluation Audit Trail */}
        {d?.auditLogs && d.auditLogs.length > 0 && (
          <div className="p-3.5 bg-[#F8FAFC] border border-slate-200 rounded-2xl flex flex-col gap-2">
            <div className="text-[10px] font-extrabold tracking-widest uppercase text-slate-500 flex items-center gap-1.5">
              <i className="ti ti-history text-sm text-[#0D6E76]"></i>
              Evaluation Audit Trail
            </div>
            {d.auditLogs.map((log, lIdx) => (
              <div
                key={lIdx}
                className="bg-white px-3 py-2.5 rounded-xl border border-slate-200 flex flex-col gap-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded-md font-black border border-emerald-200">
                      {log.awarded} Mks
                    </span>
                    <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded uppercase">
                      {log.examiner?.split("@")[0] || "Examiner"}
                    </span>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400">
                    {log.date?.split(",")[0]}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-700 italic pl-2 border-l-2 border-teal-300">
                  &ldquo;{log.reason}&rdquo;
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
});
QuestionReviewCard.displayName = "QuestionReviewCard";

export default QuestionReviewCard;
