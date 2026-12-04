// src/components/create/StudentPreview.jsx
"use client";
/* eslint-disable @next/next/no-img-element */

import SmilesViewer from "../SmilesViewer";
import { sanitizeSvg } from "../../lib/sanitizeSvg";
import {
  isSafeHttpUrl,
  isSafeImageDataUrl,
} from "../../lib/securityValidators";
import StaticMath from "./StaticMath";
import TikzPreview from "./TikzPreview";

export default function StudentPreview({
  title,
  qList,
  curQ,
  activeQIndex,
  setActiveQIndex,
  negMarking,
  simPaletteOpen,
  setSimPaletteOpen,
  simAnswers,
  setSimAnswers,
  simMarkedForReview,
  setSimMarkedForReview,
  showToast,
}) {
  if (!curQ || qList.length === 0) {
    return (
      <div className="max-w-xl mx-auto my-12 bg-white p-8 rounded-3xl border border-slate-200 text-center space-y-2 shadow-xs">
        <i className="ti ti-eye-off text-3xl text-slate-400"></i>
        <h3 className="text-base font-black text-slate-900">
          Nothing to Preview Yet
        </h3>
        <p className="text-xs text-slate-500">
          Add at least one question in the Editor to simulate the student view.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 animate-[fadeIn_0.2s_ease]">
      <div className="bg-slate-900 text-white p-3.5 sm:p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-md">
        <div>
          <span className="text-[10px] font-black uppercase tracking-widest text-blue-400 block">
            Candidate Screen Simulation (CBT Mode)
          </span>
          <h3 className="text-sm sm:text-base font-black truncate max-w-[280px] sm:max-w-md">
            {title || "Untitled Assessment Demo"}
          </h3>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 rounded-xl border border-slate-700 text-xs font-mono font-bold text-amber-400">
            <i className="ti ti-clock text-sm"></i>
            <span>02:59:45</span>
          </div>
          <button
            type="button"
            onClick={() => setSimPaletteOpen((prev) => !prev)}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 shadow-xs"
          >
            <i className="ti ti-layout-grid text-sm"></i>
            <span className="hidden sm:inline">Palette</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 items-start">
        <div
          className={`${simPaletteOpen ? "lg:col-span-3" : "lg:col-span-4"} space-y-4`}
        >
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xl p-5 sm:p-7 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-black text-xs shadow-xs">
                  Question {activeQIndex + 1} of {qList.length}
                </span>
                <span className="text-xs font-bold text-slate-500 uppercase">
                  +{curQ?.marks || 4} / -{negMarking || 0}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {curQ?.section && (
                  <span className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md">
                    {curQ.section}
                  </span>
                )}
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                  {curQ?.type}
                </span>
              </div>
            </div>

            <div className="text-base font-semibold text-slate-800 leading-relaxed">
              <StaticMath html={curQ?.text || "No question statement."} />
            </div>

            {curQ?.figureType === "smiles" && curQ.figureData && (
              <div className="flex flex-col items-center justify-center p-3 bg-slate-50 rounded-2xl border border-slate-200">
                <SmilesViewer
                  smilesCode={curQ.figureData}
                  width={260}
                  height={180}
                />
                <span className="text-[10px] font-bold text-slate-400 mt-1">
                  Chemical Molecular Structure
                </span>
              </div>
            )}
            {curQ?.figureType === "url" &&
              curQ.figureData &&
              isSafeHttpUrl(curQ.figureData) && (
                <div className="flex justify-center p-2 bg-slate-50 rounded-2xl border border-slate-200">
                  <img
                    src={curQ.figureData.trim()}
                    alt="Question diagram"
                    referrerPolicy="no-referrer"
                    className="max-h-52 rounded-lg object-contain"
                  />
                </div>
              )}
            {curQ?.figureType === "image" &&
              curQ.figureData &&
              (isSafeImageDataUrl(curQ.figureData) ||
                isSafeHttpUrl(curQ.figureData)) && (
                <div className="flex justify-center p-2 bg-slate-50 rounded-2xl border border-slate-200">
                  <img
                    src={curQ.figureData}
                    alt="Question diagram"
                    referrerPolicy="no-referrer"
                    className="max-h-52 rounded-lg object-contain"
                  />
                </div>
              )}
            {curQ?.figureType === "svg" && curQ.figureData && (
              <div
                className="p-3 bg-white border border-slate-200 rounded-xl flex justify-center overflow-x-auto shadow-inner"
                dangerouslySetInnerHTML={{
                  __html: sanitizeSvg(curQ.figureData),
                }}
              />
            )}
            {curQ?.figureType === "tikz" && curQ.figureData && (
              <TikzPreview code={curQ.figureData} />
            )}

            {(curQ?.type === "mcq" || curQ?.type === "msq") && (
              <div className="space-y-2.5 pt-2">
                {curQ.options.map((opt, i) => {
                  const isSelected =
                    curQ.type === "mcq"
                      ? simAnswers[curQ.id] === i
                      : Array.isArray(simAnswers[curQ.id]) &&
                        simAnswers[curQ.id].includes(i);

                  return (
                    <div
                      key={i}
                      onClick={() => {
                        if (curQ.type === "mcq") {
                          setSimAnswers((prev) => ({
                            ...prev,
                            [curQ.id]: i,
                          }));
                        } else {
                          setSimAnswers((prev) => {
                            const current = Array.isArray(prev[curQ.id])
                              ? [...prev[curQ.id]]
                              : [];
                            const next = current.includes(i)
                              ? current.filter((x) => x !== i)
                              : [...current, i];
                            return { ...prev, [curQ.id]: next };
                          });
                        }
                      }}
                      className={`p-3 rounded-2xl border flex items-center gap-3 transition-all cursor-pointer ${
                        isSelected
                          ? "bg-emerald-50 border-emerald-400 text-emerald-900 shadow-xs"
                          : "bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800"
                      }`}
                    >
                      <div
                        className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-black shrink-0 ${
                          isSelected
                            ? "bg-emerald-600 text-white"
                            : "bg-white border border-slate-300 text-slate-600"
                        }`}
                      >
                        {String.fromCharCode(65 + i)}
                      </div>
                      <StaticMath
                        html={
                          opt || `(Option ${String.fromCharCode(65 + i)})`
                        }
                        className="text-sm font-medium flex-1 break-words"
                      />
                    </div>
                  );
                })}
              </div>
            )}

            {curQ?.type === "integer" && (
              <div className="space-y-2 pt-2">
                <label className="text-xs font-bold text-slate-600 block">
                  Enter your numerical answer:
                </label>
                <input
                  type="number"
                  value={simAnswers[curQ.id] ?? ""}
                  onChange={(e) =>
                    setSimAnswers((prev) => ({
                      ...prev,
                      [curQ.id]: e.target.value,
                    }))
                  }
                  placeholder="Type answer here..."
                  className="w-full sm:w-60 p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-blue-500"
                />
              </div>
            )}

            {curQ?.type === "subjective" && (
              <div className="space-y-2 pt-2">
                <label className="text-xs font-bold text-slate-600 block">
                  Write your descriptive response:
                </label>
                <textarea
                  rows={4}
                  value={simAnswers[curQ.id] ?? ""}
                  onChange={(e) =>
                    setSimAnswers((prev) => ({
                      ...prev,
                      [curQ.id]: e.target.value,
                    }))
                  }
                  placeholder="Candidate response..."
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 outline-none focus:border-blue-500"
                />
              </div>
            )}
          </div>

          <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveQIndex((p) => Math.max(0, p - 1))}
                disabled={activeQIndex === 0}
                className="px-3 sm:px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl disabled:opacity-30 transition-colors flex items-center gap-1.5"
              >
                <i className="ti ti-chevron-left"></i> Previous
                <kbd className="hidden sm:inline px-1 py-0.2 bg-white text-slate-500 rounded text-[9px] font-mono border">
                  ←
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!curQ) return;
                  const next = { ...simAnswers };
                  delete next[curQ.id];
                  setSimAnswers(next);
                }}
                className="px-3 py-2 text-slate-500 hover:text-slate-800 text-xs font-bold transition-colors"
              >
                Clear Response
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!curQ) return;
                  setSimMarkedForReview((prev) => ({
                    ...prev,
                    [curQ.id]: !prev[curQ.id],
                  }));
                  if (activeQIndex < qList.length - 1) {
                    setActiveQIndex((p) => p + 1);
                  }
                }}
                className="px-3 sm:px-4 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold text-xs rounded-xl transition-colors"
              >
                Mark for Review
              </button>

              <button
                type="button"
                onClick={() => {
                  if (activeQIndex < qList.length - 1) {
                    setActiveQIndex((p) => p + 1);
                  } else {
                    showToast("End of simulated exam reached!");
                  }
                }}
                className="px-4 sm:px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs sm:text-sm rounded-xl shadow-md shadow-blue-600/20 transition-all flex items-center gap-1.5"
              >
                <span>Save &amp; Next</span>
                <kbd className="hidden sm:inline px-1 py-0.2 bg-blue-500 text-white rounded text-[9px] font-mono">
                  →
                </kbd>
                <i className="ti ti-chevron-right"></i>
              </button>
            </div>
          </div>
        </div>

        {simPaletteOpen && (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">
                Question Palette
              </h4>
              <span className="text-[11px] font-bold text-blue-600">
                {Object.keys(simAnswers).length}/{qList.length} Done
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[10px] font-bold text-slate-500 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-emerald-500 shrink-0"></span>
                <span>Answered</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-amber-500 shrink-0"></span>
                <span>Review</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-blue-600 shrink-0"></span>
                <span>Current</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-slate-200 shrink-0"></span>
                <span>Not Visited</span>
              </div>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 max-h-[360px] overflow-y-auto custom-scrollbar p-1">
              {qList.map((q, idx) => {
                const isCurrent = idx === activeQIndex;
                const isAnswered = simAnswers[q.id] !== undefined;
                const isReview = simMarkedForReview[q.id];

                let badgeColor =
                  "bg-slate-100 text-slate-600 hover:bg-slate-200";
                if (isCurrent) {
                  badgeColor =
                    "bg-blue-600 text-white font-black shadow-xs ring-2 ring-blue-300";
                } else if (isReview) {
                  badgeColor = "bg-amber-500 text-white font-bold";
                } else if (isAnswered) {
                  badgeColor = "bg-emerald-500 text-white font-bold";
                }

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setActiveQIndex(idx)}
                    className={`w-full aspect-square rounded-xl text-xs font-bold transition-all flex items-center justify-center ${badgeColor}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
