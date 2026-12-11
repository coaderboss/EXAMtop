// src/components/arena/ArenaAiForgePanel.jsx
"use client";
import { AnimatePresence, motion } from "framer-motion";
import StaticMath from "../student/StaticMath";
import {
  ALLOWED_ARENA_EXAMS,
  EXAM_SUBJECT_MAP,
} from "../../lib/arenaEngine";

const QUICK_TOPICS = {
  Physics: ["Kinematics", "Thermodynamics", "Optics", "Electromagnetism"],
  Chemistry: ["Chemical Bonding", "Organic Reactions", "Electrochemistry"],
  Mathematics: ["Calculus", "Probability", "Coordinate Geometry"],
  Biology: ["Genetics", "Cell Biology", "Human Physiology"],
  "Computer Science": [
    "Data Structures",
    "Dynamic Programming",
    "DBMS & SQL",
    "Operating Systems",
  ],
};

const DIFFICULTY_PILLS = [
  { id: "warmup", label: "Warmup", xp: "+20 XP", badge: "bg-sky-50 text-sky-700 border-sky-200" },
  { id: "standard", label: "Standard", xp: "+25 XP", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  { id: "boss", label: "Boss", xp: "+40 XP", badge: "bg-amber-50 text-amber-700 border-amber-200" },
];

export default function ArenaAiForgePanel({
  gemExam,
  gemSubject,
  gemDifficulty,
  gemChapter,
  gemQ,
  gemLoading,
  gemSubmitting,
  gemError,
  gemSelectedIdx,
  gemResult,
  craftStep,
  isBookmarked,
  onExamChange,
  onSubjectChange,
  onDifficultyChange,
  onChapterChange,
  onForge,
  onAnswer,
  onBookmark,
  onNextProblem,
}) {
  const availableSubjects = EXAM_SUBJECT_MAP[gemExam] || ["Physics"];
  const topicQuickList = QUICK_TOPICS[gemSubject] || [];

  return (
    <motion.section
      key="ai-forge"
      initial={{ opacity: 0, y: 14, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -12, scale: 0.99 }}
      transition={{ type: "spring", stiffness: 300, damping: 26 }}
      className="p-[1.5px] rounded-[28px] bg-gradient-to-br from-emerald-400/75 via-cyan-400/50 to-indigo-500/75 shadow-2xl"
    >
      <div className="w-full rounded-[26px] bg-white/[0.98] text-slate-900 p-4 sm:p-7">
        <AnimatePresence mode="wait">
          {/* 1. AI FORGE COCKPIT */}
          {!gemQ && !gemLoading && (
            <motion.div
              key="ai-config"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="max-w-2xl mx-auto"
            >
              <div className="text-center mb-5 sm:mb-6">
                <motion.div
                  initial={{ scale: 0.9 }}
                  animate={{ scale: 1 }}
                  transition={{ type: "spring", stiffness: 320, damping: 20 }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] sm:text-[11px] font-black uppercase tracking-widest mb-2.5"
                >
                  <i className="ti ti-sparkles text-emerald-600"></i>
                  Gemini 2.5 Neural Crucible
                </motion.div>
                <h1 className="text-xl sm:text-3xl font-black text-slate-900 tracking-tight mb-1.5">
                  Forge Competitive Exam Problems
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 font-medium max-w-lg mx-auto m-0 leading-relaxed">
                  Target any syllabus topic with calibrated difficulty, protected LaTeX rendering, and instant proof verification.
                </p>
              </div>

              {/* Exam Track + Subject */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                    Exam Track
                  </label>
                  <select
                    value={gemExam}
                    onChange={onExamChange}
                    className="w-full min-h-[44px] bg-slate-50 border-2 border-slate-200 text-slate-900 font-bold text-xs sm:text-sm rounded-xl px-3.5 py-2.5 outline-none focus:border-emerald-500 focus:bg-white transition-all cursor-pointer"
                  >
                    {ALLOWED_ARENA_EXAMS.map((exam) => (
                      <option key={exam} value={exam}>
                        {exam}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                    Subject Stream
                  </label>
                  <select
                    value={gemSubject}
                    onChange={(e) => onSubjectChange(e.target.value)}
                    className="w-full min-h-[44px] bg-slate-50 border-2 border-slate-200 text-slate-900 font-bold text-xs sm:text-sm rounded-xl px-3.5 py-2.5 outline-none focus:border-emerald-500 focus:bg-white transition-all cursor-pointer"
                  >
                    {availableSubjects.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Difficulty Segmented Pills */}
              <div className="mb-4">
                <span className="block text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mb-1.5">
                  Challenge Tier
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {DIFFICULTY_PILLS.map((tier) => {
                    const active = gemDifficulty === tier.id;
                    return (
                      <motion.button
                        key={tier.id}
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={() => onDifficultyChange(tier.id)}
                        className={`py-2.5 px-2 rounded-xl border-2 text-center transition-all cursor-pointer ${
                          active
                            ? "bg-emerald-600 border-emerald-600 text-white shadow-md"
                            : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        <div className="text-xs font-black">{tier.label}</div>
                        <div
                          className={`text-[10px] font-extrabold ${
                            active ? "text-emerald-100" : "text-slate-400"
                          }`}
                        >
                          {tier.xp}
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              {/* Syllabus Chapter Focus */}
              <div className="flex flex-col gap-1.5 mb-4">
                <label className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                  Topic / Chapter Focus
                </label>
                <div className="relative">
                  <i className="ti ti-search absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-base pointer-events-none"></i>
                  <input
                    type="text"
                    maxLength={100}
                    value={gemChapter}
                    onChange={(e) => onChapterChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") onForge();
                    }}
                    placeholder={
                      gemExam === "College (CSE)"
                        ? "e.g. Dynamic Programming, Virtual Memory, SQL Joins"
                        : "e.g. Rotational Dynamics, Electrochemistry, Integration"
                    }
                    className="w-full min-h-[46px] bg-slate-50 border-2 border-slate-200 text-slate-900 font-bold text-xs sm:text-sm rounded-xl pl-10 pr-4 py-3 outline-none focus:border-emerald-500 focus:bg-white transition-all placeholder:text-slate-400 placeholder:font-normal"
                  />
                </div>
              </div>

              {/* Quick Topic Chips */}
              {topicQuickList.length > 0 && (
                <div className="mb-5">
                  <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                    Quick Pick Topic:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {topicQuickList.map((topic) => (
                      <motion.button
                        key={topic}
                        type="button"
                        whileTap={{ scale: 0.95 }}
                        onClick={() => onChapterChange(topic)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          gemChapter === topic
                            ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                            : "bg-emerald-50/70 border-emerald-200 text-emerald-800 hover:bg-emerald-100"
                        }`}
                      >
                        {topic}
                      </motion.button>
                    ))}
                  </div>
                </div>
              )}

              {gemError && (
                <motion.div
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2"
                >
                  <i className="ti ti-alert-circle text-base shrink-0"></i>
                  <span>{gemError}</span>
                </motion.div>
              )}

              <motion.button
                type="button"
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.985 }}
                onClick={onForge}
                className="w-full min-h-[48px] py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white font-black text-sm shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <i className="ti ti-bolt text-lg"></i>
                <span>Forge AI Challenge</span>
              </motion.button>
            </motion.div>
          )}

          {/* 2. HOLOGRAPHIC ASTROLABE LOADER */}
          {gemLoading && (
            <motion.div
              key="ai-loader"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              className="py-12 sm:py-16 text-center max-w-md mx-auto"
            >
              <div className="relative w-28 h-28 mx-auto mb-6 flex items-center justify-center">
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 2.2, repeat: Number.POSITIVE_INFINITY, ease: "linear" }}
                  className="absolute inset-0 rounded-full border-2 border-dashed border-emerald-500"
                />
                <motion.div
                  animate={{ rotate: -360 }}
                  transition={{ duration: 3.4, repeat: Number.POSITIVE_INFINITY, ease: "linear" }}
                  className="absolute inset-2.5 rounded-full border-2 border-cyan-500/60 border-t-transparent"
                />
                <motion.div
                  animate={{ scale: [1, 1.12, 1] }}
                  transition={{ duration: 1.2, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" }}
                  className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-emerald-600 to-cyan-500 flex items-center justify-center text-white text-2xl shadow-lg"
                >
                  <i className="ti ti-cpu"></i>
                </motion.div>
              </div>

              <h3 className="text-base sm:text-lg font-black text-slate-900 mb-1">
                {craftStep === 0 && "Analyzing Syllabus Specifications..."}
                {craftStep === 1 && "Synthesizing Conceptual Distractors..."}
                {craftStep === 2 && "Sealing Encrypted Challenge..."}
              </h3>
              <p className="text-xs text-slate-500 font-medium mb-5">
                {gemExam} • {gemSubject} • {gemDifficulty.toUpperCase()}
              </p>

              <div className="flex justify-center gap-2">
                {[0, 1, 2].map((s) => (
                  <motion.span
                    key={s}
                    animate={{ width: craftStep === s ? 32 : 8 }}
                    transition={{ type: "spring", stiffness: 300, damping: 24 }}
                    className={`h-1.5 rounded-full ${
                      craftStep === s ? "bg-emerald-600" : "bg-emerald-200"
                    }`}
                  />
                ))}
              </div>
            </motion.div>
          )}

          {/* 3. LUMINOUS ACTIVE PROBLEM CARD */}
          {gemQ && !gemLoading && (
            <motion.div
              key={gemQ.challengeId || "ai-card"}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
              className="w-full max-w-2xl mx-auto"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3.5 border-b border-slate-100">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-black uppercase tracking-wider">
                    <i className="ti ti-sparkles"></i> AI Crucible
                  </span>
                  <span className="px-2.5 py-1 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold">
                    {gemQ.examTarget} • {gemQ.subject} • {gemQ.chapter}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={onNextProblem}
                  className="text-xs font-bold text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                >
                  <i className="ti ti-adjustments-horizontal"></i>
                  <span>Change Topic</span>
                </button>
              </div>

              <div className="w-full overflow-hidden mb-5">
                <StaticMath
                  html={gemQ.question}
                  isBlock
                  className="text-base sm:text-lg font-bold text-slate-900 leading-relaxed break-words"
                />
              </div>

              {/* Staggered 4 Option Cards */}
              <div className="flex flex-col gap-2.5">
                {gemQ.options.map((opt, i) => {
                  const isSelected = gemSelectedIdx === i;
                  const isRevealed = gemResult !== null;
                  const isCorrectOpt = isRevealed && i === gemResult.correctIndex;

                  let tileStyle =
                    "bg-white border-slate-200 text-slate-800 hover:border-emerald-400 hover:bg-emerald-50/40 shadow-sm";
                  let badgeStyle =
                    "bg-slate-100 border-slate-200 text-slate-600";

                  if (isRevealed) {
                    if (isCorrectOpt) {
                      tileStyle =
                        "bg-emerald-50 border-emerald-500 text-emerald-950 shadow-md";
                      badgeStyle = "bg-emerald-600 border-emerald-600 text-white";
                    } else if (isSelected && !isCorrectOpt) {
                      tileStyle = "bg-rose-50 border-rose-500 text-rose-950 shadow-sm";
                      badgeStyle = "bg-rose-600 border-rose-600 text-white";
                    } else {
                      tileStyle = "bg-slate-50 border-slate-200 text-slate-400 opacity-55";
                    }
                  } else if (isSelected) {
                    tileStyle = "bg-emerald-50 border-emerald-500 text-emerald-950";
                    badgeStyle = "bg-emerald-600 border-emerald-600 text-white";
                  }

                  return (
                    <motion.button
                      key={`${gemQ.challengeId}_${i}`}
                      type="button"
                      initial={{ opacity: 0, y: 12 }}
                      animate={
                        isRevealed && isSelected && !isCorrectOpt
                          ? { opacity: 1, y: 0, x: [0, -7, 7, -5, 5, 0] }
                          : isRevealed && isCorrectOpt
                            ? { opacity: 1, y: 0, scale: [1, 1.02, 1] }
                            : { opacity: 1, y: 0, x: 0 }
                      }
                      transition={{
                        opacity: { delay: i * 0.045, duration: 0.2 },
                        y: { delay: i * 0.045, type: "spring", stiffness: 360, damping: 24 },
                        x: { duration: 0.35 },
                      }}
                      whileHover={!isRevealed ? { y: -2 } : undefined}
                      whileTap={!isRevealed ? { scale: 0.985 } : undefined}
                      onClick={() => onAnswer(i)}
                      disabled={gemSelectedIdx !== null || gemSubmitting}
                      className={`w-full flex items-start gap-3 p-3.5 sm:p-4 rounded-2xl border-2 text-left transition-colors cursor-pointer ${tileStyle}`}
                    >
                      <div
                        className={`w-8 h-8 rounded-xl border flex items-center justify-center font-black text-xs shrink-0 mt-0.5 ${badgeStyle}`}
                      >
                        {String.fromCharCode(65 + i)}
                      </div>
                      <div className="flex-1 min-w-0 pt-0.5 overflow-x-auto">
                        <StaticMath
                          html={opt}
                          className="text-sm sm:text-base font-semibold block break-words text-inherit"
                        />
                      </div>
                    </motion.button>
                  );
                })}
              </div>

              {gemError && (
                <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {gemError}
                </div>
              )}

              <AnimatePresence>
                {gemResult && (
                  <motion.div
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ type: "spring", stiffness: 300, damping: 26 }}
                    className="mt-6 space-y-4"
                  >
                    <div className="rounded-2xl bg-indigo-50/80 border border-indigo-200 p-4 sm:p-5">
                      <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
                        <h4 className="text-xs sm:text-sm font-black text-indigo-950 uppercase tracking-wider flex items-center gap-1.5 m-0">
                          <i className="ti ti-bulb text-amber-500"></i>
                          Master Concept Proof
                        </h4>

                        <button
                          type="button"
                          onClick={onBookmark}
                          disabled={isBookmarked}
                          className={`px-3 py-1 rounded-xl text-[11px] font-bold border inline-flex items-center gap-1 cursor-pointer transition-all ${
                            isBookmarked
                              ? "bg-indigo-600 border-indigo-600 text-white"
                              : "bg-white hover:bg-indigo-100 border-indigo-200 text-indigo-800"
                          }`}
                        >
                          <i className={`ti ${isBookmarked ? "ti-bookmark-filled" : "ti-bookmark"} text-xs`}></i>
                          <span>{isBookmarked ? "Saved in Vault" : "Save to Vault"}</span>
                        </button>
                      </div>

                      <StaticMath
                        html={gemResult.solution}
                        isBlock
                        className="text-indigo-950 text-xs sm:text-sm font-medium leading-relaxed block break-words"
                      />
                    </div>

                    <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
                      <div className="flex flex-col gap-1">
                        <div className="text-xs font-black">
                          {gemResult.isCorrect ? (
                            <span className="text-emerald-600 flex items-center gap-1.5">
                              <i className="ti ti-circle-check text-base"></i>
                              Solved! +{gemResult.xpAwarded} XP Verified
                            </span>
                          ) : (
                            <span className="text-rose-600 flex items-center gap-1.5">
                              <i className="ti ti-alert-triangle text-base"></i>
                              Review the proof above before your next challenge.
                            </span>
                          )}
                        </div>
                        <span className="hidden sm:inline-flex items-center gap-1.5 text-[10px] font-bold text-slate-400">
                          Shortcuts: 1-4 / A-D Answer · B Bookmark · Enter Next
                        </span>
                      </div>

                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={onForge}
                        className="w-full sm:w-auto px-6 py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs sm:text-sm shadow-md cursor-pointer"
                      >
                        Forge Same Topic →
                      </motion.button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}
