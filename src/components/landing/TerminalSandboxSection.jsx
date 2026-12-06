// src/components/landing/TerminalSandboxSection.jsx
"use client";
import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { SANDBOX_QUESTIONS } from "./LandingData";

export default function TerminalSandboxSection() {
  const [curIdx, setCurIdx] = useState(0);
  const [answers, setAnswers] = useState({
    1: 1,
    2: "20",
    3: [0, 1],
  });
  const [markedMap, setMarkedMap] = useState({ 3: true });
  const [sentinelStrikes, setSentinelStrikes] = useState(0);
  const [sentinelBanner, setSentinelBanner] = useState(false);

  const curQ = SANDBOX_QUESTIONS[curIdx];

  const handleMcqSelect = (optIdx) => {
    setAnswers((prev) => ({ ...prev, [curQ.id]: optIdx }));
  };

  const handleMsqToggle = (optIdx) => {
    setAnswers((prev) => {
      const existing = Array.isArray(prev[curQ.id]) ? prev[curQ.id] : [];
      const next = existing.includes(optIdx)
        ? existing.filter((i) => i !== optIdx)
        : [...existing, optIdx];
      return { ...prev, [curQ.id]: next.length > 0 ? next : null };
    });
  };

  const handleKeypad = (key) => {
    setAnswers((prev) => {
      let cur = prev[2] !== null && prev[2] !== undefined ? String(prev[2]) : "";
      if (key === "clear") return { ...prev, 2: null };
      if (key === "back") {
        cur = cur.slice(0, -1);
        return { ...prev, 2: cur || null };
      }
      if (key === "-") {
        cur = cur.startsWith("-") ? cur.slice(1) : "-" + cur;
        return { ...prev, 2: cur };
      }
      if (key === ".") {
        if (cur.includes(".")) return prev;
        cur = cur === "" || cur === "-" ? cur + "0." : cur + ".";
        return { ...prev, 2: cur };
      }
      if (cur.length >= 10) return prev;
      return { ...prev, 2: cur === "0" ? key : cur + key };
    });
  };

  const toggleMark = () => {
    setMarkedMap((prev) => ({ ...prev, [curQ.id]: !prev[curQ.id] }));
  };

  const clearResponse = () => {
    setAnswers((prev) => ({ ...prev, [curQ.id]: null }));
  };

  const triggerSentinelTest = () => {
    setSentinelStrikes((s) => (s >= 3 ? 1 : s + 1));
    setSentinelBanner(true);
  };

  const isAnswered = (qId) => {
    const val = answers[qId];
    if (Array.isArray(val)) return val.length > 0;
    return val !== null && val !== undefined && String(val).trim() !== "";
  };

  return (
    <motion.section
      id="sandbox"
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 bg-slate-50 border-b border-slate-200"
    >
      <div className="max-w-6xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-12">
          <span className="text-[#185FA5] text-[10px] sm:text-xs font-black tracking-[0.2em] uppercase bg-blue-50 border border-blue-200 px-3 py-1 rounded-full inline-block mb-3">
            Interactive Exam Terminal
          </span>
          <h2 className="text-2xl sm:text-4xl md:text-5xl font-black text-slate-900 tracking-tight mb-3">
            Test Drive the Candidate Sandbox.
          </h2>
          <p className="text-xs sm:text-base text-slate-600 font-medium">
            Tap options, try the Numerical Keypad, or tap{" "}
            <strong className="text-rose-700">Simulate Tab Switch</strong> to test live anti-cheat detection.
          </p>
        </div>

        <div className="bg-white rounded-3xl overflow-hidden shadow-[0_24px_60px_-15px_rgba(15,23,42,0.18)] border border-slate-200">
          {/* Terminal Header */}
          <div className="bg-[#185FA5] text-white px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <div className="text-xs sm:text-sm font-black tracking-wide flex items-center gap-2">
                <span>Candidate Exam Screen</span>
                <span className="text-[10px] font-mono bg-white/15 px-2 py-0.5 rounded">
                  Q{curIdx + 1}/{SANDBOX_QUESTIONS.length}
                </span>
              </div>
              <div className="text-[10px] sm:text-xs text-blue-100 font-mono mt-0.5">
                {curQ.subject} &bull; Protected &bull; Auto-Saving
              </div>
            </div>

            <div className="flex items-center gap-2">
              <motion.button
                whileTap={{ scale: 0.92 }}
                type="button"
                onClick={triggerSentinelTest}
                className="px-3 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-[11px] font-black shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <i className="ti ti-shield-exclamation text-sm"></i>
                <span>Simulate Tab Switch</span>
              </motion.button>
              <div className="hidden sm:flex bg-[#0C447C] px-3 py-1.5 rounded-xl text-xs font-mono font-bold items-center gap-1.5">
                <i className="ti ti-clock text-sky-300 animate-pulse"></i>
                <span>01:44:58</span>
              </div>
            </div>
          </div>

          {/* Mobile Quick Q Pill Bar (< lg) */}
          <div className="lg:hidden bg-slate-50 border-b border-slate-200 px-3 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
            {SANDBOX_QUESTIONS.map((q, idx) => {
              const current = curIdx === idx;
              const ans = isAnswered(q.id);
              const marked = Boolean(markedMap[q.id]);
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurIdx(idx)}
                  className={`shrink-0 px-3.5 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                    current
                      ? "bg-[#185FA5] text-white border-[#185FA5]"
                      : marked
                      ? "bg-violet-100 text-violet-800 border-violet-300"
                      : ans
                      ? "bg-blue-50 text-[#185FA5] border-blue-200"
                      : "bg-white text-slate-600 border-slate-200"
                  }`}
                >
                  Q{q.id} ({q.type.toUpperCase()})
                </button>
              );
            })}
          </div>

          {/* Live Anti-Cheat Alert Banner */}
          <AnimatePresence>
            {sentinelBanner && (
              <motion.div
                key={`strike-${sentinelStrikes}`}
                initial={{ height: 0, opacity: 0, x: -6 }}
                animate={{ height: "auto", opacity: 1, x: [0, -5, 5, -3, 3, 0] }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.35 }}
                className="bg-rose-50 border-b border-rose-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 text-rose-800 font-bold">
                  <i className="ti ti-alert-triangle-filled text-rose-600 text-base shrink-0"></i>
                  <span>
                    Proctor Alert: Tab switch trapped! Strike {sentinelStrikes}/3 recorded cleanly.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSentinelBanner(false)}
                  className="text-[11px] font-black text-rose-700 hover:underline cursor-pointer"
                >
                  Dismiss
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Split Body */}
          <div className="flex flex-col lg:flex-row divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="flex-1 p-4 sm:p-8 flex flex-col justify-between min-w-0">
              <AnimatePresence mode="wait">
                <motion.div
                  key={curQ.id}
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  transition={{ duration: 0.22 }}
                >
                  <div className="flex flex-wrap justify-between items-center gap-2 mb-4 pb-3 border-b border-slate-100">
                    <span className="bg-blue-50 text-[#185FA5] border border-blue-200 text-[10px] font-black px-2.5 py-1 rounded uppercase tracking-wider">
                      {curQ.badge}
                    </span>
                    <span className="text-[11px] font-bold text-slate-600 bg-slate-50 px-3 py-1 rounded-lg border border-slate-200">
                      {curQ.marks}
                    </span>
                  </div>

                  <p className="text-slate-900 font-bold text-sm sm:text-base md:text-lg mb-4 leading-relaxed">
                    {curQ.prompt}
                  </p>

                  <div className="mb-5 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200/80 font-mono text-xs sm:text-sm font-bold text-[#0C447C] inline-block max-w-full overflow-x-auto">
                    {curQ.formula}
                  </div>

                  {curQ.id === 2 && (
                    <div className="mb-5 p-3.5 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-center gap-3 sm:gap-4">
                      <svg viewBox="0 0 220 120" className="w-48 h-24 sm:w-52 sm:h-28 shrink-0">
                        <polygon points="20,100 190,100 190,26" fill="#e2e8f0" stroke="#475569" strokeWidth="2" />
                        <g transform="rotate(-23.5 112 60)">
                          <rect x="92" y="42" width="40" height="24" rx="4" fill="#185FA5" />
                          <text x="103" y="58" fill="#fff" fontSize="10" fontWeight="bold">4kg</text>
                        </g>
                        <line x1="115" y1="54" x2="115" y2="96" stroke="#dc2626" strokeWidth="2" strokeDasharray="3 2" />
                        <line x1="115" y1="54" x2="100" y2="20" stroke="#059669" strokeWidth="2" />
                        <text x="122" y="92" fill="#dc2626" fontSize="10" fontWeight="bold">mg</text>
                        <text x="86" y="18" fill="#059669" fontSize="10" fontWeight="bold">N</text>
                        <text x="52" y="94" fill="#0f172a" fontSize="10" fontWeight="bold">30°</text>
                      </svg>
                      <div className="text-xs text-slate-600 font-medium leading-relaxed text-center sm:text-left">
                        <div className="font-black text-slate-800 mb-0.5">Physics Free-Body Diagram</div>
                        Rendered cleanly with crisp vector lines on mobile & desktop.
                      </div>
                    </div>
                  )}

                  {curQ.id === 3 && (
                    <div className="mb-5 p-3.5 sm:p-4 rounded-2xl bg-indigo-50/50 border border-indigo-200/80 flex flex-col sm:flex-row items-center gap-3 sm:gap-4">
                      <svg viewBox="0 0 180 110" className="w-40 h-20 sm:w-44 sm:h-24 shrink-0">
                        <polygon
                          points="90,20 122,38 122,74 90,92 58,74 58,38"
                          fill="#fff"
                          stroke="#4f46e5"
                          strokeWidth="2.5"
                        />
                        <circle cx="90" cy="56" r="18" fill="none" stroke="#4f46e5" strokeWidth="1.8" strokeDasharray="4 3" />
                        <line x1="90" y1="20" x2="90" y2="6" stroke="#059669" strokeWidth="2.5" />
                        <text x="82" y="10" fill="#059669" fontSize="10" fontWeight="bold">OH</text>
                      </svg>
                      <div className="text-xs text-slate-600 font-medium leading-relaxed text-center sm:text-left">
                        <div className="font-black text-indigo-950 mb-0.5">Organic Chemistry Structure</div>
                        Crisp hexagonal bond geometry rendered automatically from SMILES.
                      </div>
                    </div>
                  )}

                  {curQ.type === "mcq" && (
                    <div className="space-y-2.5 mb-6">
                      {curQ.options.map((opt, i) => {
                        const selected = answers[curQ.id] === i;
                        return (
                          <motion.button
                            key={i}
                            whileTap={{ scale: 0.98 }}
                            type="button"
                            onClick={() => handleMcqSelect(i)}
                            className={`w-full p-3.5 rounded-xl flex items-center gap-3 text-left text-xs sm:text-sm font-bold border-2 transition-all cursor-pointer ${
                              selected
                                ? "border-[#185FA5] bg-blue-50/75 text-slate-900 shadow-xs"
                                : "border-slate-200 bg-white hover:border-slate-300 text-slate-700"
                            }`}
                          >
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black shrink-0 ${
                                selected ? "bg-[#185FA5] text-white" : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {selected ? <i className="ti ti-check text-sm"></i> : String.fromCharCode(65 + i)}
                            </span>
                            <span>{opt}</span>
                          </motion.button>
                        );
                      })}
                    </div>
                  )}

                  {curQ.type === "integer" && (
                    <div className="mb-6 bg-slate-50 border border-slate-200 rounded-2xl p-4 max-w-md mx-auto lg:mx-0">
                      <div className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-2">
                        Numerical Entry (Virtual Keypad)
                      </div>
                      <div className="px-4 py-2.5 rounded-xl bg-white border-2 border-[#185FA5]/40 font-mono text-lg font-black text-slate-900 mb-3 min-h-[46px] flex items-center justify-between">
                        <span>{answers[2] ?? <span className="text-slate-300 text-sm">Tap digits below...</span>}</span>
                        {answers[2] && (
                          <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
                            SAVED
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-4 gap-2">
                        {["1", "2", "3", "back", "4", "5", "6", "-", "7", "8", "9", ".", "0", "clear"].map((k) => (
                          <motion.button
                            key={k}
                            whileTap={{ scale: 0.92 }}
                            type="button"
                            onClick={() => handleKeypad(k)}
                            className={`min-h-[44px] py-2.5 rounded-xl text-xs sm:text-sm font-black border transition-colors cursor-pointer ${
                              k === "clear"
                                ? "col-span-3 bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                                : k === "back"
                                ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                                : "bg-white text-slate-800 border-slate-200 hover:border-[#185FA5]"
                            }`}
                          >
                            {k === "back" ? "⌫ Del" : k === "clear" ? "Clear Entry" : k}
                          </motion.button>
                        ))}
                      </div>
                    </div>
                  )}

                  {curQ.type === "msq" && (
                    <div className="space-y-2.5 mb-6">
                      {curQ.options.map((opt, i) => {
                        const arr = Array.isArray(answers[curQ.id]) ? answers[curQ.id] : [];
                        const checked = arr.includes(i);
                        return (
                          <motion.button
                            key={i}
                            whileTap={{ scale: 0.98 }}
                            type="button"
                            onClick={() => handleMsqToggle(i)}
                            className={`w-full p-3.5 rounded-xl flex items-center gap-3 text-left text-xs sm:text-sm font-bold border-2 transition-all cursor-pointer ${
                              checked
                                ? "border-indigo-600 bg-indigo-50/70 text-slate-900"
                                : "border-slate-200 bg-white hover:border-slate-300 text-slate-700"
                            }`}
                          >
                            <span
                              className={`w-6 h-6 rounded-md border-2 flex items-center justify-center text-xs shrink-0 ${
                                checked
                                  ? "bg-indigo-600 border-indigo-600 text-white"
                                  : "border-slate-300 bg-white text-transparent"
                              }`}
                            >
                              <i className="ti ti-check text-xs"></i>
                            </span>
                            <span>{opt}</span>
                          </motion.button>
                        );
                      })}
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-100 text-xs">
                <div className="flex items-center gap-2">
                  <motion.button
                    whileTap={{ scale: 0.94 }}
                    type="button"
                    onClick={toggleMark}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl font-bold border transition-colors cursor-pointer ${
                      markedMap[curQ.id]
                        ? "bg-violet-600 text-white border-violet-600"
                        : "bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100"
                    }`}
                  >
                    <i className="ti ti-bookmark mr-1"></i>
                    {markedMap[curQ.id] ? "Marked" : "Mark"}
                  </motion.button>
                  <motion.button
                    whileTap={{ scale: 0.94 }}
                    type="button"
                    onClick={clearResponse}
                    className="min-h-[40px] px-3 py-2 rounded-xl font-bold bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors cursor-pointer"
                  >
                    Clear
                  </motion.button>
                </div>

                <div className="flex items-center gap-2">
                  <motion.button
                    whileTap={{ scale: 0.94 }}
                    type="button"
                    onClick={() => setCurIdx((i) => Math.max(0, i - 1))}
                    disabled={curIdx === 0}
                    className="min-h-[40px] px-3.5 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-xl font-bold text-slate-700 transition-colors cursor-pointer"
                  >
                    &larr; Prev
                  </motion.button>
                  <motion.button
                    whileTap={{ scale: 0.94 }}
                    type="button"
                    onClick={() => setCurIdx((i) => (i + 1) % SANDBOX_QUESTIONS.length)}
                    className="min-h-[40px] px-4 py-2 bg-[#185FA5] hover:bg-[#0C447C] text-white rounded-xl font-bold shadow-xs transition-colors cursor-pointer"
                  >
                    Save & Next &rarr;
                  </motion.button>
                </div>
              </div>
            </div>

            {/* Desktop Question Palette Sidebar */}
            <div className="hidden lg:flex w-72 bg-slate-50/90 p-6 flex-col justify-between gap-6">
              <div>
                <div className="text-[11px] font-black text-slate-500 uppercase tracking-wider mb-3.5 pb-2 border-b border-slate-200 flex items-center justify-between">
                  <span>Question Palette</span>
                  <span className="font-mono text-[#185FA5]">Live Sync</span>
                </div>

                <div className="grid grid-cols-3 gap-2.5 mb-5">
                  {SANDBOX_QUESTIONS.map((q, idx) => {
                    const current = curIdx === idx;
                    const ans = isAnswered(q.id);
                    const marked = Boolean(markedMap[q.id]);
                    return (
                      <motion.button
                        key={q.id}
                        whileTap={{ scale: 0.93 }}
                        type="button"
                        onClick={() => setCurIdx(idx)}
                        className={`py-3 rounded-xl border-2 font-black text-xs transition-all cursor-pointer ${
                          current
                            ? "border-[#8B0000] ring-2 ring-rose-200 bg-white text-[#8B0000]"
                            : marked
                            ? "bg-violet-600 border-violet-600 text-white"
                            : ans
                            ? "bg-[#185FA5] border-[#185FA5] text-white"
                            : "bg-white border-slate-200 text-slate-500"
                        }`}
                      >
                        Q{q.id}
                        <span className="block text-[9px] font-mono opacity-80 uppercase mt-0.5">
                          {q.type}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>

                <div className="bg-white p-3.5 rounded-2xl border border-slate-200 text-[11px] font-bold text-slate-600 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded bg-[#185FA5]"></span>
                      Answered
                    </span>
                    <span className="font-mono text-slate-900">
                      {SANDBOX_QUESTIONS.filter((q) => isAnswered(q.id)).length}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded bg-violet-600"></span>
                      Marked Review
                    </span>
                    <span className="font-mono text-slate-900">
                      {Object.values(markedMap).filter(Boolean).length}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded bg-rose-600"></span>
                      Sentinel Strikes
                    </span>
                    <span className="font-mono text-rose-700">{sentinelStrikes} / 3</span>
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-slate-500 font-medium leading-relaxed bg-white p-3.5 rounded-2xl border border-slate-200">
                <i className="ti ti-lock text-[#185FA5] mr-1"></i>
                Every tap saves automatically on your device — zero progress lost on refresh.
              </div>
            </div>
          </div>
        </div>
      </div>
    </motion.section>
  );
}
