// src/components/create/ExamSettings.jsx
"use client";

export default function ExamSettings({
  title,
  setTitle,
  subject,
  setSubject,
  sections,
  setSections,
  parsedSectionsArray,
  duration,
  setDuration,
  autoSyncMarks,
  setAutoSyncMarks,
  totalMarks,
  setTotalMarks,
  calculatedExpectedMarks,
  negMarking,
  setNegMarking,
  openDate,
  setOpenDate,
  expiryDate,
  setExpiryDate,
  sectionRules,
  setSectionRules,
  allowNav,
  setAllowNav,
  allowChange,
  setAllowChange,
  showPalette,
  setShowPalette,
  randomOrder,
  setRandomOrder,
  shuffleOpts,
  setShuffleOpts,
  antiCheat,
  setAntiCheat,
  fullScreenMode,
  setFullScreenMode,
  access,
  setAccess,
  resultVis,
  setResultVis,
  resultPublishTime,
  setResultPublishTime,
  scoreVis,
  setScoreVis,
  passingMode = "none",
  setPassingMode,
  passingValue = "",
  setPassingValue,
}) {
  return (
    <div className="max-w-4xl mx-auto space-y-5 animate-[fadeIn_0.2s_ease]">
      {/* 1. GENERAL ASSESSMENT INFORMATION */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
          <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-base font-bold shrink-0">
            <i className="ti ti-file-text"></i>
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 tracking-tight">
              General Assessment Details
            </h3>
            <p className="text-[11px] text-slate-400 font-medium">
              Basic assessment identity, timing, and score configuration
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1.5">
              Assessment Title *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. JEE Main Full Syllabus Mock"
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-blue-500 shadow-2xs"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1.5">
              Subject
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Physics, Chemistry & Math"
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-blue-500 shadow-2xs"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1.5">
              Sections (Comma separated)
            </label>
            <input
              type="text"
              value={sections}
              onChange={(e) => setSections(e.target.value)}
              placeholder="e.g. Physics, Chemistry, Mathematics"
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-blue-500 shadow-2xs"
            />
            {parsedSectionsArray.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {parsedSectionsArray.map((sec, i) => (
                  <span
                    key={i}
                    className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-700"
                  >
                    {sec}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label className="text-xs font-bold text-slate-700">
                Duration (Minutes)
              </label>
              <div className="flex items-center gap-1">
                {[30, 60, 90, 180].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setDuration(mins)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-colors ${
                      Number(duration) === mins
                        ? "bg-blue-600 text-white border-blue-600"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            </div>
            <input
              type="number"
              min="1"
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-blue-500 shadow-2xs"
            />
          </div>

          <div className="sm:col-span-1">
            <div className="flex justify-between items-center mb-1.5">
              <label className="text-xs font-bold text-slate-700">
                Total Marks
              </label>
              <button
                type="button"
                onClick={() => {
                  const next = !autoSyncMarks;
                  setAutoSyncMarks(next);
                  if (next) setTotalMarks(calculatedExpectedMarks);
                }}
                className={`text-[10px] font-bold px-2 py-0.5 rounded-md border transition-all flex items-center gap-1 ${
                  autoSyncMarks
                    ? "bg-emerald-50 text-emerald-700 border-emerald-300 shadow-2xs"
                    : "bg-slate-100 text-slate-600 border-slate-300"
                }`}
              >
                <i
                  className={`ti ${autoSyncMarks ? "ti-check" : "ti-lock"} text-[10px]`}
                ></i>
                <span>{autoSyncMarks ? "Auto-Sync ON" : "Manual"}</span>
              </button>
            </div>
            <input
              type="number"
              disabled={autoSyncMarks}
              value={
                autoSyncMarks
                  ? calculatedExpectedMarks
                  : totalMarks === ""
                    ? ""
                    : totalMarks
              }
              onChange={(e) => {
                const val = e.target.value;
                setTotalMarks(val === "" ? "" : Number(val));
              }}
              className="w-full p-2.5 bg-slate-50 disabled:bg-slate-100/80 disabled:text-slate-500 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-blue-500 shadow-2xs"
            />
            <p className="text-[10px] text-slate-400 mt-1">
              {autoSyncMarks
                ? `Sum of all questions (${calculatedExpectedMarks} marks)`
                : "Manual override enabled"}
            </p>
          </div>

          <div className="sm:col-span-1">
            <div className="flex justify-between items-center mb-1.5">
              <label className="text-xs font-bold text-slate-700">
                Negative Marking
              </label>
              <div className="flex items-center gap-1">
                {[0, 0.25, 0.5, 1].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setNegMarking(val)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-colors ${
                      Number(negMarking) === val
                        ? "bg-rose-600 text-white border-rose-600"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    -{val}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="number"
              step="0.25"
              min="0"
              value={negMarking === "" ? "" : Math.abs(negMarking)}
              onChange={(e) => {
                const val = e.target.value;
                setNegMarking(val === "" ? "" : Math.abs(Number(val)));
              }}
              className="w-full p-2.5 bg-rose-50/50 border border-rose-200 rounded-xl text-xs font-bold text-rose-800 outline-none focus:border-rose-400 shadow-2xs"
            />
          </div>

          <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            {typeof setOpenDate === "function" && (
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">
                  Scheduled Start Time (Optional)
                </label>
                <input
                  type="datetime-local"
                  value={openDate || ""}
                  onChange={(e) => setOpenDate(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-blue-500 shadow-2xs"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Leave empty to open immediately, or pick a future time to
                  list as Upcoming.
                </p>
              </div>
            )}

            <div className={typeof setOpenDate === "function" ? "" : "sm:col-span-2"}>
              <label className="text-xs font-bold text-slate-700 block mb-1.5">
                Hall Intake Deadline (Close Date &amp; Time)
              </label>
              <input
                type="datetime-local"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-blue-500 shadow-2xs"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                New candidates cannot enter after this timestamp. Existing
                candidates have their full duration.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 2. JEE OPTIONAL RULES (IF SECTIONS EXIST) */}
      {parsedSectionsArray.length > 0 && (
        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-base font-bold shrink-0">
              <i className="ti ti-list-check"></i>
            </div>
            <div>
              <h3 className="text-sm font-bold text-indigo-900 tracking-tight">
                Section Attempt Rules
              </h3>
              <p className="text-[11px] text-slate-400 font-medium">
                Attempt Any X of Y questions per section (JEE Pattern)
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {parsedSectionsArray.map((sec) => (
              <div
                key={sec}
                className="p-3 bg-indigo-50/50 rounded-xl border border-indigo-100 flex items-center justify-between"
              >
                <span className="text-xs font-bold text-indigo-900 truncate pr-2">
                  {sec}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] font-bold uppercase text-slate-400">
                    Limit:
                  </span>
                  <input
                    type="number"
                    min="1"
                    placeholder="All"
                    value={sectionRules[sec] || ""}
                    onChange={(e) =>
                      setSectionRules({
                        ...sectionRules,
                        [sec]: e.target.value,
                      })
                    }
                    className="w-14 p-1 text-center bg-white border border-indigo-200 rounded-lg text-xs font-bold text-indigo-700 outline-none shadow-2xs"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. CANDIDATE NAVIGATION & EXAM FLEXIBILITY */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
          <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-base font-bold shrink-0">
            <i className="ti ti-arrows-left-right"></i>
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 tracking-tight">
              Candidate Navigation &amp; Flexibility
            </h3>
            <p className="text-[11px] text-slate-400 font-medium">
              Control whether students can move back, change answers, or view
              the palette
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3.5 bg-slate-50/80 rounded-xl border border-slate-200/70 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-slate-800">
                Free Question Navigation
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {allowNav
                  ? "✓ Candidates can move back & forth freely"
                  : "⚠ Strict Forward-Only mode (No going back)"}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAllowNav((p) => !p)}
              className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 cursor-pointer ${
                allowNav ? "bg-blue-600" : "bg-slate-300"
              }`}
              aria-label="Toggle Free Question Navigation"
            >
              <div
                className={`w-5 h-5 rounded-full bg-white shadow-md transform transition-transform ${
                  allowNav ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          <div className="p-3.5 bg-slate-50/80 rounded-xl border border-slate-200/70 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-slate-800">
                Allow Modifying Answers
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Candidates can change or clear choices before submit
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAllowChange((p) => !p)}
              className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 cursor-pointer ${
                allowChange ? "bg-blue-600" : "bg-slate-300"
              }`}
              aria-label="Toggle Allow Modifying Answers"
            >
              <div
                className={`w-5 h-5 rounded-full bg-white shadow-md transform transition-transform ${
                  allowChange ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          <div className="p-3.5 bg-slate-50/80 rounded-xl border border-slate-200/70 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-slate-800">
                Display Question Palette
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Show interactive numbered question palette grid
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPalette((p) => !p)}
              className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 cursor-pointer ${
                showPalette ? "bg-blue-600" : "bg-slate-300"
              }`}
              aria-label="Toggle Display Question Palette"
            >
              <div
                className={`w-5 h-5 rounded-full bg-white shadow-md transform transition-transform ${
                  showPalette ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          <div className="p-3.5 bg-slate-50/80 rounded-xl border border-slate-200/70 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-slate-800">
                Randomize Questions
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Shuffle question order uniquely per student
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRandomOrder((p) => !p)}
              className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 cursor-pointer ${
                randomOrder ? "bg-blue-600" : "bg-slate-300"
              }`}
              aria-label="Toggle Randomize Questions"
            >
              <div
                className={`w-5 h-5 rounded-full bg-white shadow-md transform transition-transform ${
                  randomOrder ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          <div className="p-3.5 bg-slate-50/80 rounded-xl border border-slate-200/70 flex items-center justify-between gap-3 sm:col-span-2">
            <div>
              <div className="text-xs font-bold text-slate-800">
                Shuffle Option Choices (A/B/C/D)
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Scramble option order uniquely per student to prevent
                screen-peeking
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShuffleOpts((p) => !p)}
              className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 cursor-pointer ${
                shuffleOpts ? "bg-blue-600" : "bg-slate-300"
              }`}
              aria-label="Toggle Shuffle Options"
            >
              <div
                className={`w-5 h-5 rounded-full bg-white shadow-md transform transition-transform ${
                  shuffleOpts ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* 4. SECURITY & ANTI-CHEAT PROCTORING */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-emerald-200/90 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-base font-bold shrink-0">
              <i className="ti ti-shield-lock"></i>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 tracking-tight">
                  Security &amp; Anti-Cheat Proctoring
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200/70">
                  Integrity Guard
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-medium">
                Tab-switch detection, copy-paste block, and fullscreen lock
              </p>
            </div>
          </div>

          <span
            className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 ${
              antiCheat
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : "bg-slate-100 text-slate-500 border border-slate-200"
            }`}
          >
            <i
              className={`ti ${antiCheat ? "ti-shield-check" : "ti-shield-off"}`}
            ></i>
            <span>{antiCheat ? "Protected" : "Disabled"}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div
            className={`p-4 rounded-xl border transition-all ${
              antiCheat
                ? "bg-emerald-50/40 border-emerald-200/80"
                : "bg-slate-50/70 border-slate-200/70 opacity-70"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <i className="ti ti-radar text-emerald-600"></i>
                  <span>Anti-Cheat Sensor Radar</span>
                </div>
                <p className="text-[11px] text-slate-500 font-medium leading-relaxed">
                  Detects tab-switching, window minimization, and off-screen
                  focus changes. Violation counts appear in exam telemetry.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setAntiCheat((p) => !p)}
                className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 cursor-pointer ${
                  antiCheat ? "bg-emerald-600" : "bg-slate-300"
                }`}
                aria-label="Toggle Anti-Cheat Sensor"
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow-md transform transition-transform ${
                    antiCheat ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 mt-3 pt-2.5 border-t border-slate-200/60">
              <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-semibold text-slate-700 flex items-center gap-1 shadow-2xs">
                <i className="ti ti-app-window text-emerald-600"></i> Tab
                Switch Alert
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-semibold text-slate-700 flex items-center gap-1 shadow-2xs">
                <i className="ti ti-copy-off text-emerald-600"></i> Copy/Paste
                Disabled
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-semibold text-slate-700 flex items-center gap-1 shadow-2xs">
                <i className="ti ti-code-off text-emerald-600"></i> DevTools
                Blocked
              </span>
            </div>
          </div>

          <div
            className={`p-4 rounded-xl border transition-all ${
              fullScreenMode
                ? "bg-indigo-50/40 border-indigo-200/80"
                : "bg-slate-50/70 border-slate-200/70 opacity-70"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <i className="ti ti-arrows-maximize text-indigo-600"></i>
                  <span>Strict Full-Screen Lockdown</span>
                </div>
                <p className="text-[11px] text-slate-500 font-medium leading-relaxed">
                  Forces browser into fullscreen mode before starting. Exiting
                  fullscreen prompts a strike warning.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  const next = !fullScreenMode;
                  setFullScreenMode(next);
                  if (next) setAntiCheat(true);
                }}
                className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 cursor-pointer ${
                  fullScreenMode ? "bg-indigo-600" : "bg-slate-300"
                }`}
                aria-label="Toggle Full-Screen Lockdown"
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow-md transform transition-transform ${
                    fullScreenMode ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-slate-200/60">
              <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-600">
                <i className="ti ti-alert-triangle text-amber-500"></i>
                <span>3-Strike Warning Policy</span>
              </div>
              <span className="text-[10px] font-bold text-indigo-600">
                {fullScreenMode ? "Active" : "Optional"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 5. ACCESS & RESULT TRANSPARENCY */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-base font-bold shrink-0">
            <i className="ti ti-eye-check"></i>
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 tracking-tight">
              Access &amp; Result Transparency
            </h3>
            <p className="text-[11px] text-slate-400 font-medium">
              Control exam entry permissions and score publication schedule
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1.5">
              Candidate Entry Mode
            </label>
            <select
              value={access}
              onChange={(e) => setAccess(e.target.value)}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none shadow-2xs"
            >
              <option value="code">Private 6-Digit Code Required</option>
              <option value="open">Radar Broadcast (Nearby Discovery)</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1.5">
              Result Visibility
            </label>
            <select
              value={resultVis}
              onChange={(e) => setResultVis(e.target.value)}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none shadow-2xs"
            >
              <option value="instant">
                Instant (Show score &amp; solutions immediately)
              </option>
              <option value="scheduled">
                Scheduled (Release at designated time)
              </option>
              <option value="manual">
                Manual / Hidden (Only examiner releases)
              </option>
            </select>
          </div>

          {resultVis === "scheduled" && (
            <div className="sm:col-span-2">
              <label className="text-xs font-bold text-slate-700 block mb-1.5">
                Scheduled Result Publish Time
              </label>
              <input
                type="datetime-local"
                value={resultPublishTime}
                onChange={(e) => setResultPublishTime(e.target.value)}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-blue-500 shadow-2xs"
              />
            </div>
          )}

          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1.5">
              Score Transparency
            </label>
            <select
              value={scoreVis}
              onChange={(e) => setScoreVis(e.target.value)}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none shadow-2xs"
            >
              <option value="show">Show Score Breakdown to Candidate</option>
              <option value="hide">Hide Total Marks (Pass/Fail Only)</option>
            </select>
          </div>

          {typeof setPassingMode === "function" && (
            <div className="sm:col-span-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <label className="text-xs font-bold text-slate-800 block">
                    Passing / Qualification Cutoff (Optional)
                  </label>
                  <span className="text-[11px] text-slate-500 font-medium">
                    Leave Off if you don&apos;t need Qualified / Disqualified badges.
                  </span>
                </div>
                <div className="flex bg-white p-1 rounded-xl border border-slate-200 w-fit">
                  {[
                    { id: "none", label: "Off" },
                    { id: "marks", label: "Marks" },
                    { id: "percent", label: "Percent %" },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setPassingMode(m.id);
                        if (m.id === "none" && setPassingValue) {
                          setPassingValue("");
                        }
                      }}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        (passingMode || "none") === m.id
                          ? "bg-blue-600 text-white shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {passingMode && passingMode !== "none" && setPassingValue && (
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <div className="flex items-center gap-1.5 bg-white px-3 py-1.5 rounded-xl border border-slate-200">
                    <input
                      type="number"
                      step="any"
                      min={passingMode === "percent" ? 0 : undefined}
                      max={passingMode === "percent" ? 100 : undefined}
                      value={passingValue ?? ""}
                      onChange={(e) => setPassingValue(e.target.value)}
                      placeholder={passingMode === "percent" ? "e.g. 40" : "e.g. 35"}
                      className="w-24 bg-transparent text-xs font-extrabold text-slate-900 outline-none"
                    />
                    <span className="text-xs font-bold text-slate-500">
                      {passingMode === "percent" ? "%" : "Marks"}
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {passingMode === "percent"
                      ? `Score ≥ ${passingValue || 0}% qualifies (${Math.round(((autoSyncMarks ? calculatedExpectedMarks : Number(totalMarks || 100)) * Number(passingValue || 0)) / 100)} Marks)`
                      : `Score ≥ ${passingValue || 0} Marks qualifies`}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
