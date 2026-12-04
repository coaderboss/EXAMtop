// src/components/create/QuestionEditor.jsx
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
import { MATH_SYMBOLS, SMILES_PRESETS } from "./createConstants";

export default function QuestionEditor({
  curQ,
  activeQIndex,
  setActiveQIndex,
  qListLength,
  parsedSectionsArray,
  qTextareaRef,
  showStarterJsonBanner,
  onDismissStarterBanner,
  onOpenJsonStudio,
  insertSymbol,
  updateQ,
  changeQuestionType,
  moveQ,
  duplicateQ,
  rmQ,
  addQ,
  handleImageUpload,
  setCorrectMCQ,
  toggleCorrectMSQ,
  updateOption,
  removeOption,
  addOption,
}) {
  if (!curQ) {
    return (
      <div className="max-w-xl mx-auto my-12 bg-white p-8 rounded-3xl border border-slate-200 text-center space-y-4 shadow-xs">
        <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center text-2xl mx-auto">
          <i className="ti ti-file-plus"></i>
        </div>
        <div>
          <h3 className="text-base font-black text-slate-900">
            No Questions Yet
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Add your first question or switch to JSON Studio to bulk import.
          </p>
        </div>
        <button
          type="button"
          onClick={() => addQ("mcq")}
          className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-sm transition-all"
        >
          <i className="ti ti-plus mr-1"></i> Add First Question
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 sm:space-y-5 animate-[fadeIn_0.2s_ease]">
      {/* Auto-Hiding Starter Suggestion Banner (Disappears cleanly as soon as user edits/adds) */}
      {showStarterJsonBanner && (
        <div className="relative overflow-hidden rounded-2xl border border-indigo-200/90 bg-gradient-to-r from-indigo-50/90 via-white to-blue-50/90 p-3.5 sm:p-4 shadow-xs animate-[slideDown_0.2s_ease]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3 min-w-0 pr-6 sm:pr-0">
              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
                <i className="ti ti-file-code text-lg"></i>
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5 flex-wrap">
                  <span>Faster Paper Setup: Bulk Import via JSON</span>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-600 font-medium mt-0.5 leading-snug">
                  Skip typing questions one by one — paste your array or upload a{" "}
                  <code className="px-1 py-0.5 bg-indigo-100/70 text-indigo-800 rounded font-mono text-[10px]">
                    .json
                  </code>{" "}
                  paper directly.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenJsonStudio}
                className="flex-1 sm:flex-initial px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <i className="ti ti-code text-sm"></i>
                <span>Open JSON Studio</span>
                <i className="ti ti-arrow-right text-xs"></i>
              </button>
              <button
                type="button"
                onClick={onDismissStarterBanner}
                className="hidden sm:inline-flex p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition-colors"
                aria-label="Dismiss JSON import suggestion"
                title="Dismiss"
              >
                <i className="ti ti-x text-sm"></i>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismissStarterBanner}
            className="sm:hidden absolute top-2.5 right-2.5 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="Dismiss JSON import suggestion"
          >
            <i className="ti ti-x text-sm"></i>
          </button>
        </div>
      )}

      {/* Question Navigation Header Bar */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/90 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveQIndex((p) => Math.max(0, p - 1))}
              disabled={activeQIndex === 0}
              className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-lg disabled:opacity-30 transition-colors flex items-center gap-1"
              title="Previous Question (Keyboard: ← Left Arrow)"
            >
              <i className="ti ti-chevron-left"></i>
            </button>
            <div className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-black text-xs flex items-center justify-center shadow-xs">
              Q{activeQIndex + 1}
            </div>
            <button
              type="button"
              onClick={() =>
                setActiveQIndex((p) => Math.min(qListLength - 1, p + 1))
              }
              disabled={activeQIndex === qListLength - 1}
              className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-lg disabled:opacity-30 transition-colors flex items-center gap-1"
              title="Next Question (Keyboard: → Right Arrow)"
            >
              <i className="ti ti-chevron-right"></i>
            </button>
          </div>

          <select
            value={curQ.type}
            onChange={(e) => changeQuestionType(activeQIndex, e.target.value)}
            className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl px-3 py-2 border-none outline-none cursor-pointer transition-colors"
          >
            <option value="mcq">Single Correct (MCQ)</option>
            <option value="msq">Multiple Correct (MSQ)</option>
            <option value="integer">Integer / Numeric</option>
            <option value="subjective">Subjective (Long Answer)</option>
          </select>

          {parsedSectionsArray.length > 0 && (
            <select
              value={curQ.section || ""}
              onChange={(e) => updateQ(activeQIndex, "section", e.target.value)}
              className="bg-indigo-50 text-indigo-700 font-bold text-xs rounded-xl px-3 py-2 border border-indigo-200 outline-none cursor-pointer"
            >
              <option value="">No Section</option>
              {parsedSectionsArray.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-slate-100 rounded-xl px-2 py-1.5 border border-slate-200/90 gap-1.5 shadow-2xs">
            <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
              Marks:
            </span>
            <input
              type="number"
              min="0"
              step="any"
              value={curQ.marks === "" ? "" : curQ.marks}
              onChange={(e) => {
                const val = e.target.value;
                updateQ(activeQIndex, "marks", val === "" ? "" : Number(val));
              }}
              placeholder="4"
              className="w-14 sm:w-16 px-2 py-1 bg-white rounded-lg text-center font-black text-xs sm:text-sm text-slate-900 border border-slate-200 focus:border-blue-500 outline-none shadow-2xs"
            />

            <div className="hidden sm:flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((pts) => {
                const isCur = Number(curQ.marks) === pts;
                return (
                  <button
                    key={pts}
                    type="button"
                    onClick={() => updateQ(activeQIndex, "marks", pts)}
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-black transition-all ${
                      isCur
                        ? "bg-blue-600 text-white shadow-2xs scale-105"
                        : "bg-white hover:bg-slate-200 text-slate-700 border border-slate-200/80"
                    }`}
                    title={`Set ${pts} mark${pts > 1 ? "s" : ""}`}
                  >
                    +{pts}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => moveQ(activeQIndex, -1)}
              disabled={activeQIndex === 0}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 disabled:opacity-40 transition-colors"
              title="Move Up"
            >
              <i className="ti ti-arrow-up text-sm"></i>
            </button>
            <button
              type="button"
              onClick={() => moveQ(activeQIndex, 1)}
              disabled={activeQIndex === qListLength - 1}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 disabled:opacity-40 transition-colors"
              title="Move Down"
            >
              <i className="ti ti-arrow-down text-sm"></i>
            </button>
            <button
              type="button"
              onClick={() => duplicateQ(activeQIndex)}
              className="p-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-600 transition-colors"
              title="Duplicate Question"
            >
              <i className="ti ti-copy text-sm"></i>
            </button>
            <button
              type="button"
              onClick={() => rmQ(activeQIndex)}
              className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors"
              title="Delete Question"
            >
              <i className="ti ti-trash text-sm"></i>
            </button>
          </div>
        </div>
      </div>

      {/* Question Statement Card + Math Formula Palette */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-xs space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <label className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
            <i className="ti ti-file-text text-blue-600"></i> Question Statement
          </label>
          <span className="text-[11px] font-medium text-slate-400">
            MathJax supported ($E=mc^2$)
          </span>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-1.5 custom-scrollbar">
          {MATH_SYMBOLS.map((sym, i) => (
            <button
              key={i}
              type="button"
              onClick={() => insertSymbol(sym.insert)}
              className="px-2 py-1 bg-slate-100 hover:bg-blue-50 hover:text-blue-600 text-slate-700 text-xs font-semibold rounded-lg transition-colors shrink-0"
            >
              {sym.label}
            </button>
          ))}
        </div>

        <textarea
          ref={qTextareaRef}
          value={curQ.text}
          onChange={(e) => updateQ(activeQIndex, "text", e.target.value)}
          placeholder="Enter your question statement here..."
          className="w-full min-h-[90px] p-3.5 bg-slate-50/70 focus:bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-800 outline-none focus:border-blue-500 focus:ring-3 focus:ring-blue-100 transition-all resize-y custom-scrollbar"
        />

        {curQ.text && curQ.text.includes("$") && (
          <div className="p-3 bg-blue-50/50 rounded-xl border border-blue-100/80">
            <span className="text-[10px] font-black uppercase text-blue-500 tracking-wider block mb-1">
              Rendered Mathematical Equation Preview
            </span>
            <StaticMath
              html={curQ.text}
              className="text-sm font-semibold text-slate-800"
            />
          </div>
        )}
      </div>

      {/* Unified Media & Figure Studio */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-xs space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <label className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
            <i className="ti ti-photo text-indigo-600"></i> Diagram / Molecule /
            Figure
          </label>

          <div className="flex items-center bg-slate-100 p-1 rounded-xl gap-1 overflow-x-auto max-w-full">
            {[
              { type: "none", label: "None" },
              { type: "image", label: "Upload Image" },
              { type: "url", label: "Web URL" },
              { type: "smiles", label: "🧪 SMILES (Chemistry)" },
              { type: "svg", label: "Raw SVG" },
              { type: "tikz", label: "Math TikZ" },
            ].map((f) => (
              <button
                key={f.type}
                type="button"
                onClick={() => {
                  updateQ(activeQIndex, "figureType", f.type);
                  if (f.type === "none") updateQ(activeQIndex, "figureData", "");
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all shrink-0 ${
                  curQ.figureType === f.type
                    ? "bg-white text-indigo-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {curQ.figureType === "smiles" && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={curQ.figureData || ""}
                onChange={(e) =>
                  updateQ(activeQIndex, "figureData", e.target.value)
                }
                placeholder="Type SMILES formula, e.g. c1ccccc1 (Benzene)"
                className="flex-1 p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-extrabold uppercase text-slate-400">
                Quick Molecules:
              </span>
              {SMILES_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => updateQ(activeQIndex, "figureData", p.code)}
                  className="px-2 py-0.5 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold border border-indigo-200 transition-colors"
                >
                  {p.label}
                </button>
              ))}
            </div>

            {curQ.figureData ? (
              <div className="p-3 bg-white rounded-2xl border border-slate-200 flex flex-col items-center justify-center shadow-inner">
                <SmilesViewer
                  smilesCode={curQ.figureData}
                  width={260}
                  height={200}
                />
                <span className="text-[10px] font-bold text-slate-400 mt-2">
                  Interactive 2D Structure Canvas Preview
                </span>
              </div>
            ) : (
              <div className="p-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                Type a SMILES string or select a quick molecule above to render
                live molecular structure.
              </div>
            )}
          </div>
        )}

        {curQ.figureType === "url" && (
          <div className="space-y-3 pt-2">
            <input
              type="url"
              value={curQ.figureData || ""}
              onChange={(e) =>
                updateQ(activeQIndex, "figureData", e.target.value)
              }
              placeholder="Paste image URL (https://...)"
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 outline-none focus:border-blue-500"
            />
            {curQ.figureData &&
              (isSafeHttpUrl(curQ.figureData) ? (
                <div className="p-3 bg-white rounded-xl border border-slate-200 flex justify-center shadow-xs">
                  <img
                    src={curQ.figureData.trim()}
                    alt="Diagram Preview"
                    referrerPolicy="no-referrer"
                    className="max-h-48 rounded-lg object-contain"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                </div>
              ) : (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] font-bold text-amber-800 flex items-center gap-1.5">
                  <i className="ti ti-shield-exclamation text-amber-600"></i>
                  <span>
                    Blocked URL: Only valid public http(s):// image URLs are
                    permitted.
                  </span>
                </div>
              ))}
          </div>
        )}

        {curQ.figureType === "image" && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-3">
              <label className="cursor-pointer px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs rounded-xl border border-indigo-200 transition-colors inline-flex items-center gap-2">
                <i className="ti ti-upload text-sm"></i> Upload Diagram Image
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleImageUpload(e, activeQIndex)}
                />
              </label>
              {curQ.figureData && (
                <button
                  type="button"
                  onClick={() => updateQ(activeQIndex, "figureData", "")}
                  className="px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                >
                  Remove Image
                </button>
              )}
            </div>

            {curQ.figureData &&
              (isSafeImageDataUrl(curQ.figureData) ||
                isSafeHttpUrl(curQ.figureData)) && (
                <div className="p-3 bg-white rounded-xl border border-slate-200 flex justify-center">
                  <img
                    src={curQ.figureData}
                    alt="Uploaded Diagram"
                    referrerPolicy="no-referrer"
                    className="max-h-52 rounded-lg object-contain shadow-xs"
                  />
                </div>
              )}
          </div>
        )}

        {curQ.figureType === "svg" && (
          <div className="space-y-2 pt-2">
            <textarea
              value={curQ.figureData || ""}
              onChange={(e) =>
                updateQ(activeQIndex, "figureData", e.target.value)
              }
              placeholder="<svg viewBox='0 0 200 100'>...</svg>"
              className="w-full min-h-[70px] p-2.5 bg-slate-900 text-blue-300 font-mono text-xs rounded-xl outline-none"
            />
            {curQ.figureData && (
              <div
                className="p-3 bg-white border border-slate-200 rounded-xl flex justify-center overflow-x-auto shadow-inner"
                dangerouslySetInnerHTML={{
                  __html: sanitizeSvg(curQ.figureData),
                }}
              />
            )}
          </div>
        )}

        {curQ.figureType === "tikz" && (
          <div className="space-y-2 pt-2">
            <textarea
              value={curQ.figureData || ""}
              onChange={(e) =>
                updateQ(activeQIndex, "figureData", e.target.value)
              }
              placeholder="\begin{tikzpicture} ... \end{tikzpicture}"
              className="w-full min-h-[70px] p-2.5 bg-slate-900 text-emerald-300 font-mono text-xs rounded-xl outline-none"
            />
            {curQ.figureData && <TikzPreview code={curQ.figureData} />}
          </div>
        )}
      </div>

      {/* Options Builder / Answer Keys */}
      {(curQ.type === "mcq" || curQ.type === "msq") && (
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <i className="ti ti-list-check text-emerald-600"></i> Choices
              &amp; Answer Key
            </label>
            <span className="text-[11px] font-bold text-slate-500">
              {curQ.type === "mcq" ? "Choose 1 correct" : "Check all correct"}
            </span>
          </div>

          <div className="space-y-2.5">
            {curQ.options.map((opt, oIdx) => {
              const isCorrect = curQ.correct.includes(oIdx);
              return (
                <div
                  key={oIdx}
                  className={`p-2.5 rounded-xl border flex items-center gap-2.5 transition-all ${
                    isCorrect
                      ? "bg-emerald-50/70 border-emerald-400 shadow-2xs"
                      : "bg-slate-50/60 hover:bg-white border-slate-200"
                  }`}
                >
                  <div className="shrink-0 pl-1">
                    {curQ.type === "mcq" ? (
                      <input
                        type="radio"
                        name={`correct_${curQ.id}`}
                        checked={isCorrect}
                        onChange={() => setCorrectMCQ(activeQIndex, oIdx)}
                        className="w-4 h-4 accent-emerald-600 cursor-pointer"
                      />
                    ) : (
                      <input
                        type="checkbox"
                        checked={isCorrect}
                        onChange={() => toggleCorrectMSQ(activeQIndex, oIdx)}
                        className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                      />
                    )}
                  </div>

                  <div
                    className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-black shrink-0 ${
                      isCorrect
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {String.fromCharCode(65 + oIdx)}
                  </div>

                  <input
                    type="text"
                    value={opt}
                    onChange={(e) =>
                      updateOption(activeQIndex, oIdx, e.target.value)
                    }
                    placeholder={`Option ${String.fromCharCode(65 + oIdx)} text...`}
                    className="flex-1 bg-transparent border-none text-sm font-medium text-slate-800 outline-none"
                  />

                  {curQ.options.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removeOption(activeQIndex, oIdx)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors"
                      title="Delete Option"
                    >
                      <i className="ti ti-trash text-sm"></i>
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {curQ.options.length < 6 && (
            <button
              type="button"
              onClick={() => addOption(activeQIndex)}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5"
            >
              <i className="ti ti-plus"></i> Add Choice
            </button>
          )}
        </div>
      )}

      {/* Integer Type Answer Input */}
      {curQ.type === "integer" && (
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-xs space-y-2">
          <label className="text-xs font-black text-slate-700 uppercase tracking-wider block">
            Correct Integer Value
          </label>
          <input
            type="number"
            value={curQ.correctInt !== null ? curQ.correctInt : ""}
            onChange={(e) =>
              updateQ(
                activeQIndex,
                "correctInt",
                e.target.value === "" ? null : Number(e.target.value),
              )
            }
            placeholder="e.g. 42"
            className="w-36 p-3 bg-emerald-50 text-emerald-800 font-black text-lg text-center rounded-xl border border-emerald-300 outline-none focus:ring-3 focus:ring-emerald-100"
          />
        </div>
      )}

      {/* Solution & Explanation */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-xs space-y-2">
        <label className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
          <i className="ti ti-bulb text-amber-500"></i> Solution / Step-by-Step
          Logic
        </label>
        <textarea
          value={curQ.explanation || ""}
          onChange={(e) =>
            updateQ(activeQIndex, "explanation", e.target.value)
          }
          placeholder="Explain formula derivation or rationale for student scorecards..."
          className="w-full min-h-[70px] p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 outline-none focus:border-blue-500"
        />
      </div>

      {/* Bottom Quick Navigation */}
      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={() => setActiveQIndex((prev) => Math.max(0, prev - 1))}
          disabled={activeQIndex === 0}
          className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold rounded-xl transition-all disabled:opacity-40"
        >
          <i className="ti ti-chevron-left mr-1"></i> Previous
        </button>
        <button
          type="button"
          onClick={() => {
            if (activeQIndex < qListLength - 1) {
              setActiveQIndex((prev) => prev + 1);
            } else {
              addQ("mcq");
            }
          }}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5"
        >
          <span>
            {activeQIndex < qListLength - 1 ? "Next Question" : "Add Next Q"}
          </span>
          <i className="ti ti-chevron-right"></i>
        </button>
      </div>
    </div>
  );
}
