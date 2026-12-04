// src/components/create/QuestionSidebar.jsx
"use client";

import { isQuestionIncomplete } from "./createConstants";

export default function QuestionSidebar({
  isSidebarOpen,
  setIsSidebarOpen,
  qListCount,
  navSearchQuery,
  setNavSearchQuery,
  navFilter,
  setNavFilter,
  navViewMode,
  setNavViewMode,
  displayedQuestions,
  incompleteIds,
  activeQIndex,
  setActiveQIndex,
  activeTab,
  setActiveTab,
  duplicateQ,
  rmQ,
  addQ,
}) {
  return (
    <>
      <aside
        className={`fixed inset-y-0 left-0 z-[200] lg:z-20 lg:sticky lg:top-[68px] h-dvh lg:h-[calc(100dvh-76px)] w-[85vw] max-w-[300px] lg:w-64 bg-white border-r border-slate-200/90 flex flex-col min-h-0 transition-transform duration-300 ease-in-out ${
          isSidebarOpen
            ? "translate-x-0 shadow-2xl"
            : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="p-3.5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-slate-600">
              Questions
            </span>
            <span className="bg-blue-100 text-blue-700 text-[11px] font-black px-2 py-0.5 rounded-full">
              {qListCount}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsSidebarOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-slate-600"
          >
            <i className="ti ti-x text-lg"></i>
          </button>
        </div>

        <div className="p-2 border-b border-slate-100 space-y-2 bg-slate-50/50">
          <div className="relative">
            <i className="ti ti-search absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
            <input
              type="text"
              value={navSearchQuery}
              onChange={(e) => setNavSearchQuery(e.target.value)}
              placeholder="Search Q text or #..."
              className="w-full pl-7 pr-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 outline-none focus:border-blue-500 shadow-2xs"
            />
          </div>

          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
              {[
                { key: "all", label: "All" },
                { key: "incomplete", label: "⚠️ Alert" },
                { key: "mcq", label: "MCQ" },
                { key: "msq", label: "MSQ" },
                { key: "integer", label: "Int" },
                { key: "subjective", label: "Subj" },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setNavFilter(f.key)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold transition-all shrink-0 ${
                    navFilter === f.key
                      ? "bg-blue-600 text-white shadow-2xs"
                      : "bg-slate-200/70 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center bg-slate-200/80 rounded-lg p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setNavViewMode("list")}
                className={`p-1 rounded text-xs transition-colors ${
                  navViewMode === "list"
                    ? "bg-white text-blue-600 shadow-2xs"
                    : "text-slate-500"
                }`}
                title="List View"
              >
                <i className="ti ti-list"></i>
              </button>
              <button
                type="button"
                onClick={() => setNavViewMode("grid")}
                className={`p-1 rounded text-xs transition-colors ${
                  navViewMode === "grid"
                    ? "bg-white text-blue-600 shadow-2xs"
                    : "text-slate-500"
                }`}
                title="Grid View"
              >
                <i className="ti ti-layout-grid"></i>
              </button>
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-2.5 custom-scrollbar">
          {navViewMode === "grid" ? (
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5">
              {displayedQuestions.map(({ q, originalIdx }) => {
                const isSelected = originalIdx === activeQIndex;
                const hasAlert = incompleteIds
                  ? incompleteIds.has(q.id)
                  : isQuestionIncomplete(q);

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setActiveQIndex(originalIdx);
                      if (activeTab !== "editor") setActiveTab("editor");
                      setIsSidebarOpen(false);
                    }}
                    className={`relative aspect-square rounded-xl font-black text-xs transition-all flex items-center justify-center border ${
                      isSelected
                        ? "bg-blue-600 text-white border-blue-600 shadow-sm scale-105"
                        : hasAlert
                          ? "bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100"
                          : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                    }`}
                  >
                    {originalIdx + 1}
                    {hasAlert && (
                      <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-1.5">
              {displayedQuestions.map(({ q, originalIdx }) => {
                const isSelected = originalIdx === activeQIndex;
                const hasAlert = incompleteIds
                  ? incompleteIds.has(q.id)
                  : isQuestionIncomplete(q);

                return (
                  <div
                    key={q.id}
                    onClick={() => {
                      setActiveQIndex(originalIdx);
                      if (activeTab !== "editor") setActiveTab("editor");
                      setIsSidebarOpen(false);
                    }}
                    className={`group relative p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      isSelected
                        ? "bg-blue-50/80 border-blue-400 text-blue-900 shadow-xs"
                        : "bg-white hover:bg-slate-50 border-slate-200/80 text-slate-700"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`w-6 h-6 rounded-md flex items-center justify-center font-black text-xs shrink-0 ${
                          isSelected
                            ? "bg-blue-600 text-white shadow-xs"
                            : "bg-slate-100 text-slate-600 group-hover:bg-slate-200"
                        }`}
                      >
                        {originalIdx + 1}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                            {q.type}
                          </span>
                          {q.section && (
                            <span className="text-[10px] font-bold text-indigo-600 truncate max-w-[80px]">
                              {q.section}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {hasAlert && (
                        <span
                          className="w-2 h-2 rounded-full bg-rose-500 animate-pulse"
                          title="Question is incomplete"
                        ></span>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateQ(originalIdx);
                        }}
                        className="opacity-70 lg:opacity-0 lg:group-hover:opacity-100 p-1.5 text-slate-400 hover:text-blue-600 transition-opacity"
                        title="Clone Question"
                      >
                        <i className="ti ti-copy text-xs"></i>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          rmQ(originalIdx);
                        }}
                        className="opacity-70 lg:opacity-0 lg:group-hover:opacity-100 p-1.5 text-slate-400 hover:text-rose-600 transition-opacity"
                        title="Delete Question"
                      >
                        <i className="ti ti-trash text-xs"></i>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="p-3 border-t border-slate-100 bg-slate-50/80">
          <button
            type="button"
            onClick={() => addQ("mcq")}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-sm transition-all active:scale-95 flex items-center justify-center gap-2"
          >
            <i className="ti ti-plus text-sm"></i> Add Question
          </button>
        </div>
      </aside>

      {isSidebarOpen && (
        <div
          onClick={() => setIsSidebarOpen(false)}
          className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs z-[190] lg:hidden"
        ></div>
      )}
    </>
  );
}
