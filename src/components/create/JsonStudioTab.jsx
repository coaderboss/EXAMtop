// src/components/create/JsonStudioTab.jsx
"use client";
/* eslint-disable @next/next/no-img-element */

import { memo, useEffect, useMemo, useRef, useState } from "react";
import SmilesViewer from "../SmilesViewer";
import { sanitizeSvg } from "../../lib/sanitizeSvg";
import {
  isSafeHttpUrl,
  isSafeImageDataUrl,
} from "../../lib/securityValidators";
import { countLinesFast } from "../../lib/studioAlgorithms";
import StaticMath from "./StaticMath";
import TikzPreview from "./TikzPreview";

const INITIAL_PREVIEW_BATCH = 40;
const MAX_GUTTER_LINES = 3000;

const PreviewQuestionCard = memo(function PreviewQuestionCard({ item, idx }) {
  return (
    <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-xs space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 font-black text-xs">
            Q{idx + 1} ({item.type || "mcq"})
          </span>
          {item.section && (
            <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold text-[10px] border border-indigo-200">
              {item.section}
            </span>
          )}
        </div>
        <span className="text-xs font-bold text-slate-500">
          Marks: {item.marks ?? 4}
        </span>
      </div>

      <div className="text-xs font-semibold text-slate-800">
        <StaticMath html={item.text || "(No text)"} />
      </div>

      {item.figureType === "smiles" && item.figureData && (
        <div className="flex justify-center p-2 bg-slate-50 rounded-xl">
          <SmilesViewer
            smilesCode={item.figureData}
            width={200}
            height={140}
          />
        </div>
      )}

      {item.figureType === "url" &&
        item.figureData &&
        isSafeHttpUrl(item.figureData) && (
          <div className="flex justify-center p-2 bg-slate-50 rounded-xl">
            <img
              src={item.figureData.trim()}
              alt="Diagram"
              referrerPolicy="no-referrer"
              className="max-h-36 rounded-lg object-contain"
            />
          </div>
        )}

      {item.figureType === "image" &&
        item.figureData &&
        (isSafeImageDataUrl(item.figureData) ||
          isSafeHttpUrl(item.figureData)) && (
          <div className="flex justify-center p-2 bg-slate-50 rounded-xl">
            <img
              src={item.figureData}
              alt="Diagram"
              referrerPolicy="no-referrer"
              className="max-h-36 rounded-lg object-contain"
            />
          </div>
        )}

      {item.figureType === "svg" && item.figureData && (
        <div
          className="p-2 bg-white border border-slate-200 rounded-xl flex justify-center overflow-x-auto"
          dangerouslySetInnerHTML={{
            __html: sanitizeSvg(item.figureData),
          }}
        />
      )}

      {item.figureType === "tikz" && item.figureData && (
        <TikzPreview
          code={item.figureData}
          className="max-h-36 object-contain"
        />
      )}

      {Array.isArray(item.options) && item.options.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
          {item.options.map((opt, optIdx) => (
            <div
              key={optIdx}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-start gap-2 ${
                Array.isArray(item.correct) && item.correct.includes(optIdx)
                  ? "bg-emerald-50 border-emerald-300 text-emerald-800 font-bold"
                  : "bg-slate-50 border-slate-200 text-slate-700"
              }`}
            >
              <span className="font-bold shrink-0">
                {String.fromCharCode(65 + optIdx)}.
              </span>
              <StaticMath html={opt} className="flex-1 break-words" />
            </div>
          ))}
        </div>
      )}

      {item.type === "integer" && (
        <div className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg">
          Correct Integer: {item.correctInt ?? "None"}
        </div>
      )}
    </div>
  );
});

export default function JsonStudioTab({
  jsonEditorText,
  setJsonEditorText,
  jsonDirty,
  setJsonDirty,
  jsonImportMode,
  setJsonImportMode,
  syncJsonFromEditor,
  smartJsonErrors,
  setSmartJsonErrors,
  detailedJsonDiagnostics,
  setDetailedJsonDiagnostics,
  smartJsonSuccessMsg,
  jsonMobileView,
  setJsonMobileView,
  handleAutoRepair,
  handleFileUpload,
  downloadTemplate,
  handleSmartImport,
  openGuideModal,
  onBackToEditor,
}) {
  const gutterRef = useRef(null);
  const [debouncedText, setDebouncedText] = useState(jsonEditorText);
  const [isDesktop, setIsDesktop] = useState(true);
  const [previewBatchState, setPreviewBatchState] = useState({
    total: 0,
    limit: INITIAL_PREVIEW_BATCH,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Instant parse for small JSON, 180ms debounce for large pastes (>8KB)
  useEffect(() => {
    const delay = jsonEditorText.length > 8000 ? 180 : 0;
    const t = setTimeout(() => setDebouncedText(jsonEditorText), delay);
    return () => clearTimeout(t);
  }, [jsonEditorText]);

  // Single JSON.parse shared across badge count + visual preview
  const previewState = useMemo(() => {
    if (!debouncedText.trim()) return { status: "empty", list: [] };
    try {
      const parsed = JSON.parse(debouncedText);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.questions)
          ? parsed.questions
          : null;
      if (!list || list.length === 0) {
        return { status: "no-questions", list: [] };
      }
      return { status: "ok", list };
    } catch {
      return { status: "syntax-error", list: [] };
    }
  }, [debouncedText]);

  const parsedQuestionCount = previewState.list.length;
  const shouldRenderPreviewDom = isDesktop || jsonMobileView === "preview";
  const visiblePreviewLimit =
    previewBatchState.total === parsedQuestionCount
      ? previewBatchState.limit
      : INITIAL_PREVIEW_BATCH;
  const visiblePreviewList = useMemo(
    () => previewState.list.slice(0, visiblePreviewLimit),
    [previewState.list, visiblePreviewLimit],
  );

  const lineCount = useMemo(
    () => countLinesFast(jsonEditorText),
    [jsonEditorText],
  );
  const renderedGutterLines = Math.min(lineCount, MAX_GUTTER_LINES);
  const diagnosticErrorLine = detailedJsonDiagnostics?.line ?? null;
  const gutterElements = useMemo(
    () =>
      Array.from({ length: renderedGutterLines }, (_, i) => {
        const isErrLine = diagnosticErrorLine === i + 1;
        return (
          <div
            key={i}
            className={
              isErrLine
                ? "text-rose-400 font-black bg-rose-950/80 -mr-3 pr-3"
                : ""
            }
          >
            {i + 1}
          </div>
        );
      }),
    [renderedGutterLines, diagnosticErrorLine],
  );

  return (
    <div className="max-w-6xl mx-auto space-y-4 animate-[fadeIn_0.2s_ease]">
      {/* Studio Header Ribbon */}
      <div className="bg-slate-900 text-white p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 text-white flex items-center justify-center shadow-md shrink-0">
            <i className="ti ti-code text-xl"></i>
          </div>
          <div>
            <h3 className="text-sm sm:text-lg font-black text-white flex items-center gap-2 flex-wrap">
              Smart JSON Studio
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold tracking-wide">
                0ms Local Parser
              </span>
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-400 font-medium">
              Paste, format, auto-repair syntax errors, and batch import
              directly
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 sm:flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleAutoRepair}
            className="px-2.5 sm:px-3.5 py-2 bg-gradient-to-r from-amber-500 to-indigo-600 hover:from-amber-600 hover:to-indigo-700 text-white font-black text-[11px] sm:text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-1 active:scale-95"
            title="Auto-repair commas, quotes, and LaTeX escapes"
          >
            <i className="ti ti-wand text-xs sm:text-sm"></i>
            <span>Auto-Repair</span>
          </button>

          <label className="px-2.5 sm:px-3 py-2 bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-slate-700 font-bold text-[11px] sm:text-xs rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1">
            <i className="ti ti-upload"></i>
            <span>Upload</span>
            <input
              type="file"
              accept=".json"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={downloadTemplate}
            className="px-2.5 sm:px-3 py-2 bg-slate-800 hover:bg-slate-700 text-blue-400 border border-slate-700 font-bold text-[11px] sm:text-xs rounded-xl transition-colors flex items-center justify-center gap-1"
          >
            <i className="ti ti-download"></i>
            <span>Template</span>
          </button>
        </div>
      </div>

      {/* 4-Step Quick Workflow Ribbon & In-Page Detailed Guide Trigger */}
      <div className="bg-slate-50 border border-slate-200/80 p-3 sm:p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs">
        <div className="flex items-center justify-between sm:justify-start gap-1.5 sm:gap-3 text-[11px] sm:text-xs font-bold text-slate-600 overflow-x-auto py-1">
          <div className="flex items-center gap-1 shrink-0">
            <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[9px] sm:text-[10px] font-black shrink-0">
              1
            </span>
            <span>Template</span>
          </div>
          <i className="ti ti-chevron-right text-slate-300 text-xs shrink-0"></i>
          <div className="flex items-center gap-1 shrink-0">
            <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[9px] sm:text-[10px] font-black shrink-0">
              2
            </span>
            <span>Paste</span>
          </div>
          <i className="ti ti-chevron-right text-slate-300 text-xs shrink-0"></i>
          <div className="flex items-center gap-1 shrink-0">
            <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-amber-500 text-white flex items-center justify-center text-[9px] sm:text-[10px] font-black shrink-0">
              3
            </span>
            <span>Auto-Repair</span>
          </div>
          <i className="ti ti-chevron-right text-slate-300 text-xs shrink-0"></i>
          <div className="flex items-center gap-1 shrink-0">
            <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[9px] sm:text-[10px] font-black shrink-0">
              4
            </span>
            <span>Import</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openGuideModal("json")}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 text-xs font-bold text-indigo-700 hover:text-indigo-900 bg-indigo-50/80 hover:bg-indigo-100 px-3 py-1.5 rounded-xl border border-indigo-200/80 transition-all shadow-2xs shrink-0 cursor-pointer"
        >
          <i className="ti ti-book text-sm"></i>
          <span>Detailed JSON Guide &amp; Schema</span>
          <i className="ti ti-info-circle text-xs text-indigo-500"></i>
        </button>
      </div>

      {/* Status / Diagnostic Notifications */}
      {smartJsonSuccessMsg && (
        <div className="bg-emerald-50 text-emerald-800 p-3 rounded-2xl border border-emerald-200 text-xs font-bold flex items-center gap-2 shadow-xs">
          <i className="ti ti-circle-check text-emerald-600 text-base"></i>
          <span>{smartJsonSuccessMsg}</span>
        </div>
      )}

      {detailedJsonDiagnostics && (
        <div className="bg-rose-50 border border-rose-300 p-3.5 sm:p-4 rounded-2xl shadow-xs space-y-2.5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-black text-xs shadow-2xs">
                Line {detailedJsonDiagnostics.line}, Col{" "}
                {detailedJsonDiagnostics.col}
              </span>
              <span className="text-xs font-black text-rose-900">
                {detailedJsonDiagnostics.errorMsg}
              </span>
            </div>
            <button
              type="button"
              onClick={handleAutoRepair}
              className="px-3 py-1 bg-gradient-to-r from-amber-500 to-rose-600 hover:from-amber-600 hover:to-rose-700 text-white font-bold text-xs rounded-xl transition-all flex items-center gap-1 shadow-2xs"
            >
              <i className="ti ti-wand"></i>
              <span>Run Auto-Repair</span>
            </button>
          </div>

          {detailedJsonDiagnostics.lineText && (
            <div className="bg-slate-900 text-rose-300 font-mono text-xs p-3 rounded-xl overflow-x-auto border border-slate-800">
              <div className="text-[10px] text-slate-500 mb-1">
                {"// Code at Line "}
                {detailedJsonDiagnostics.line}:
              </div>
              <code>{detailedJsonDiagnostics.lineText}</code>
            </div>
          )}

          <div className="text-xs text-rose-800 font-medium flex items-start gap-1.5 bg-rose-100/60 p-2.5 rounded-xl border border-rose-200/60">
            <i className="ti ti-bulb text-amber-600 mt-0.5 shrink-0 text-sm"></i>
            <span>
              <strong>Suggested Fix:</strong>{" "}
              {detailedJsonDiagnostics.suggestion}
            </span>
          </div>
        </div>
      )}

      {smartJsonErrors.length > 0 && !detailedJsonDiagnostics && (
        <div className="bg-rose-50 border border-rose-200 p-3.5 rounded-2xl space-y-1 shadow-xs">
          <div className="text-xs font-black uppercase tracking-wider text-rose-700 flex items-center gap-1.5">
            <i className="ti ti-alert-triangle"></i> JSON Diagnostic Issues (
            {smartJsonErrors.length}):
          </div>
          {smartJsonErrors.map((err, i) => (
            <div key={i} className="text-xs text-rose-700 font-medium pl-4">
              • {err}
            </div>
          ))}
        </div>
      )}

      {/* Mobile View Toggle (< lg) */}
      <div className="flex lg:hidden bg-slate-200/80 p-1 rounded-2xl gap-1">
        <button
          type="button"
          onClick={() => setJsonMobileView("editor")}
          className={`flex-1 py-2 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-all ${
            jsonMobileView === "editor"
              ? "bg-slate-900 text-emerald-400 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <i className="ti ti-code"></i>
          <span>JSON Editor</span>
        </button>
        <button
          type="button"
          onClick={() => setJsonMobileView("preview")}
          className={`flex-1 py-2 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-all ${
            jsonMobileView === "preview"
              ? "bg-white text-blue-600 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <i className="ti ti-eye"></i>
          <span>
            Live Preview{" "}
            {parsedQuestionCount > 0 ? `(${parsedQuestionCount})` : ""}
          </span>
        </button>
      </div>

      {/* Two-Pane Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch h-[54dvh] min-h-[380px] max-h-[600px] lg:h-[calc(100dvh-295px)] lg:min-h-[420px] lg:max-h-[660px]">
        {/* Left: Code Editor with Scroll-Synced Line Numbers */}
        <div
          className={`bg-slate-950 rounded-2xl sm:rounded-3xl overflow-hidden shadow-xl border border-slate-800 flex-col h-full ${
            isDesktop || jsonMobileView === "editor" ? "flex" : "hidden"
          }`}
        >
          <div className="px-3.5 sm:px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-400 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-[11px] font-bold text-emerald-400 truncate">
                {"// JSON Array Source"}
              </span>
              {jsonDirty && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-black uppercase border border-amber-500/30">
                  Edited
                </span>
              )}
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              {jsonDirty && (
                <button
                  type="button"
                  onClick={syncJsonFromEditor}
                  className="text-[11px] font-bold text-amber-300 hover:text-amber-200 flex items-center gap-1"
                  title="Discard JSON edits and reload current paper from Editor"
                >
                  <i className="ti ti-refresh"></i> Sync from Editor
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const sample = [
                    {
                      type: "mcq",
                      text: "What is the molecular formula of Benzene?",
                      figureType: "smiles",
                      figureData: "c1ccccc1",
                      marks: 4,
                      options: ["C6H6", "C6H12", "C7H8", "CH4"],
                      correct: [0],
                      section: "Chemistry",
                    },
                    {
                      type: "integer",
                      text: "Evaluate: $\\int_{0}^{2} 3x^2\\,dx$",
                      marks: 4,
                      correctInt: 8,
                      section: "Mathematics",
                    },
                  ];
                  setJsonEditorText(JSON.stringify(sample, null, 2));
                  setJsonDirty(true);
                  setJsonImportMode("append");
                  setSmartJsonErrors([]);
                  setDetailedJsonDiagnostics(null);
                }}
                className="text-xs font-bold text-indigo-400 hover:text-indigo-300"
              >
                Paste Sample
              </button>
            </div>
          </div>

          <div className="flex-1 flex overflow-hidden min-h-0">
            <div
              ref={gutterRef}
              className="w-10 sm:w-12 py-3.5 select-none bg-slate-900/60 text-slate-600 text-right pr-2 sm:pr-3 font-mono text-[11px] leading-relaxed border-r border-slate-900 overflow-hidden hidden sm:block"
            >
              {gutterElements}
            </div>

            <textarea
              value={jsonEditorText}
              onScroll={(e) => {
                if (gutterRef.current) {
                  gutterRef.current.scrollTop = e.currentTarget.scrollTop;
                }
              }}
              onChange={(e) => {
                setJsonEditorText(e.target.value);
                setJsonDirty(true);
                if (smartJsonErrors.length > 0) setSmartJsonErrors([]);
                if (detailedJsonDiagnostics) setDetailedJsonDiagnostics(null);
              }}
              placeholder={`Paste or write JSON here...\n[\n  {\n    "type": "mcq",\n    "text": "Question text...",\n    "options": ["A", "B", "C", "D"],\n    "correct": [0],\n    "marks": 4\n  }\n]`}
              className="flex-1 p-3 sm:p-3.5 bg-transparent text-emerald-400 outline-none resize-none font-mono text-xs leading-relaxed custom-scrollbar selection:bg-indigo-600 selection:text-white"
              spellCheck={false}
            />
          </div>
        </div>

        {/* Right: Live Visual Questions Card Preview (Unmounted on Mobile Editor Mode) */}
        {shouldRenderPreviewDom && (
          <div className="bg-white rounded-2xl sm:rounded-3xl overflow-hidden shadow-xl border border-slate-200 flex flex-col h-full">
            <div className="px-3.5 sm:px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs shrink-0">
              <span className="font-black text-slate-700">
                Live Assessment Preview
              </span>
              <span className="text-[11px] font-bold text-blue-600">
                {parsedQuestionCount > 0
                  ? `${parsedQuestionCount} Question${parsedQuestionCount > 1 ? "s" : ""}`
                  : "Real-time Parser"}
              </span>
            </div>

            <div className="flex-1 p-3.5 sm:p-4 overflow-y-auto custom-scrollbar space-y-3 bg-slate-50/50">
              {previewState.status === "empty" && (
                <div className="p-8 text-center text-xs text-slate-400 font-medium">
                  Paste JSON on the left to see live question cards render here.
                </div>
              )}

              {previewState.status === "syntax-error" && (
                <div className="p-8 text-center text-xs text-rose-500 font-medium">
                  Fix JSON syntax error on the left to restore live visual
                  preview.
                </div>
              )}

              {previewState.status === "no-questions" && (
                <div className="p-8 text-center text-xs text-amber-600 font-medium">
                  JSON must contain a list of questions.
                </div>
              )}

              {previewState.status === "ok" && (
                <>
                  {visiblePreviewList.map((item, idx) => (
                    <PreviewQuestionCard key={idx} item={item} idx={idx} />
                  ))}
                  {parsedQuestionCount > visiblePreviewLimit && (
                    <div className="bg-white border border-indigo-200 rounded-2xl p-3 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-600">
                        Showing {visiblePreviewList.length} of{" "}
                        {parsedQuestionCount} questions (windowed for smooth UI)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewBatchState({
                              total: parsedQuestionCount,
                              limit: visiblePreviewLimit + INITIAL_PREVIEW_BATCH,
                            })
                          }
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-colors"
                        >
                          Load +{Math.min(INITIAL_PREVIEW_BATCH, parsedQuestionCount - visiblePreviewLimit)} More
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewBatchState({
                              total: parsedQuestionCount,
                              limit: parsedQuestionCount,
                            })
                          }
                          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-colors"
                        >
                          Show All
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Action Ribbon with Explicit Replace vs Append Selector */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-md flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl border border-slate-200/80 w-full md:w-auto">
          <button
            type="button"
            onClick={() => setJsonImportMode("replace")}
            className={`flex-1 md:flex-initial px-3 py-1.5 rounded-lg text-[11px] font-black transition-all ${
              jsonImportMode === "replace"
                ? "bg-white text-indigo-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Replace Current Paper
          </button>
          <button
            type="button"
            onClick={() => setJsonImportMode("append")}
            className={`flex-1 md:flex-initial px-3 py-1.5 rounded-lg text-[11px] font-black transition-all ${
              jsonImportMode === "append"
                ? "bg-white text-emerald-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            + Append to Paper
          </button>
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <button
            type="button"
            onClick={onBackToEditor}
            className="flex-1 md:flex-initial px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-colors text-center"
          >
            Back to Editor
          </button>
          <button
            type="button"
            onClick={handleSmartImport}
            className="flex-2 md:flex-initial px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black text-xs sm:text-sm rounded-xl shadow-md shadow-emerald-600/20 transition-all flex items-center justify-center gap-2 active:scale-95"
          >
            <i className="ti ti-check text-base"></i>
            <span>
              {jsonImportMode === "replace"
                ? "Validate & Replace Paper"
                : "Validate & Append Questions"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
