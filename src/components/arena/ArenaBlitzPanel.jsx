// src/components/arena/ArenaBlitzPanel.jsx
"use client";
import { AnimatePresence, motion } from "framer-motion";

const BLITZ_CATEGORIES = [
  { id: "any", label: "All Mix" },
  { id: "science", label: "Science" },
  { id: "computers", label: "CS & Tech" },
  { id: "math", label: "Math" },
  { id: "gk", label: "General" },
];

const BLITZ_DIFFICULTIES = [
  { id: "any", label: "Any" },
  { id: "easy", label: "Easy" },
  { id: "medium", label: "Med" },
  { id: "hard", label: "Hard" },
];

export default function ArenaBlitzPanel({
  category,
  difficulty,
  blitzQueueCount,
  genQ,
  genLoading,
  genSubmitting,
  genError,
  genSelectedIdx,
  genResult,
  onSelectCategory,
  onSelectDifficulty,
  onDrawNext,
  onAnswer,
}) {
  return (
    <motion.section
      key="blitz-deck"
      initial={{ opacity: 0, y: 14, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -12, scale: 0.99 }}
      transition={{ type: "spring", stiffness: 300, damping: 26 }}
      className="p-[1.5px] rounded-[28px] bg-gradient-to-br from-sky-400/75 via-blue-500/55 to-indigo-500/75 shadow-2xl"
    >
      <div className="w-full rounded-[26px] bg-white/[0.98] text-slate-900 p-4 sm:p-7">
        {/* Category + Difficulty Filter Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-5 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {BLITZ_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap border transition-all cursor-pointer shrink-0 ${
                  category === cat.id
                    ? "bg-blue-600 text-white border-blue-600 font-black shadow-sm"
                    : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200 self-start sm:self-auto">
            {BLITZ_DIFFICULTIES.map((diff) => (
              <button
                key={diff.id}
                type="button"
                onClick={() => onSelectDifficulty(diff.id)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition-all cursor-pointer ${
                  difficulty === diff.id
                    ? "bg-white text-blue-700 shadow-sm"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {diff.label}
              </button>
            ))}
          </div>
        </div>

        <AnimatePresence mode="wait">
          {!genQ && !genLoading && !genError && (
            <motion.div
              key="blitz-idle"
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              className="text-center py-8 sm:py-12 max-w-md mx-auto"
            >
              <motion.div
                animate={{ y: [0, -6, 0] }}
                transition={{ duration: 2.6, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" }}
                className="w-16 h-16 rounded-3xl bg-sky-50 border border-sky-200 text-sky-600 flex items-center justify-center text-3xl mx-auto mb-4 shadow-sm"
              >
                <i className="ti ti-bolt"></i>
              </motion.div>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 mb-2 tracking-tight">
                Zero-Latency Blitz Deck
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 font-medium leading-relaxed mb-6">
                Pre-loads 5 sealed questions per deck with unbiased Fisher-Yates
                shuffling and STEM fallbacks for instant zero-lag transitions.
              </p>
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                onClick={onDrawNext}
                className="w-full sm:w-auto min-h-[46px] px-8 py-3.5 rounded-2xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-black text-sm shadow-lg inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <i className="ti ti-player-play text-lg"></i>
                <span>Draw Question (+15 XP)</span>
              </motion.button>
            </motion.div>
          )}

          {genLoading && (
            <motion.div
              key="blitz-loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="py-8 max-w-2xl mx-auto space-y-3 animate-pulse"
            >
              <div className="h-6 w-40 bg-slate-200 rounded-lg"></div>
              <div className="h-5 w-full bg-slate-200 rounded-md"></div>
              {[0, 1, 2, 3].map((n) => (
                <div key={n} className="h-14 bg-slate-100 rounded-2xl border border-slate-200"></div>
              ))}
            </motion.div>
          )}

          {genError && (
            <motion.div
              key="blitz-error"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-center max-w-md mx-auto"
            >
              <h3 className="text-base font-black text-rose-900 mb-1">
                Deck Sync Interrupted
              </h3>
              <p className="text-xs text-rose-700 font-medium mb-4">{genError}</p>
              <button
                type="button"
                onClick={onDrawNext}
                className="px-6 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl cursor-pointer"
              >
                Retry Draw
              </button>
            </motion.div>
          )}

          {genQ && !genLoading && (
            <motion.div
              key={genQ.challengeId || "blitz-card"}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ type: "spring", stiffness: 340, damping: 28 }}
              className="w-full max-w-2xl mx-auto"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 text-[11px] font-black uppercase tracking-wider">
                  <i className="ti ti-category"></i>
                  {genQ.category}
                </span>
                <span className="px-2.5 py-1 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-bold uppercase">
                  {genQ.difficulty}
                  {blitzQueueCount > 0 ? ` • ${blitzQueueCount} buffered` : ""}
                </span>
              </div>

              <h3 className="text-base sm:text-lg md:text-xl font-bold text-slate-900 leading-relaxed mb-5 break-words">
                {genQ.question}
              </h3>

              <div className="flex flex-col gap-2.5">
                {genQ.options.map((opt, i) => {
                  const isSelected = genSelectedIdx === i;
                  const isRevealed = genResult !== null;
                  const isCorrectOpt = isRevealed && i === genResult.correctIndex;

                  let tileStyle =
                    "bg-white border-slate-200 text-slate-800 hover:border-sky-400 hover:bg-sky-50/40 shadow-sm";
                  let badgeStyle =
                    "bg-slate-100 border-slate-200 text-slate-600";

                  if (isRevealed) {
                    if (isCorrectOpt) {
                      tileStyle = "bg-emerald-50 border-emerald-500 text-emerald-950 shadow-md";
                      badgeStyle = "bg-emerald-600 border-emerald-600 text-white";
                    } else if (isSelected && !isCorrectOpt) {
                      tileStyle = "bg-rose-50 border-rose-500 text-rose-950 shadow-sm";
                      badgeStyle = "bg-rose-600 border-rose-600 text-white";
                    } else {
                      tileStyle = "bg-slate-50 border-slate-200 text-slate-400 opacity-55";
                    }
                  } else if (isSelected) {
                    tileStyle = "bg-sky-50 border-sky-500 text-sky-950";
                    badgeStyle = "bg-sky-600 border-sky-600 text-white";
                  }

                  return (
                    <motion.button
                      key={`${genQ.challengeId}_${i}`}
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
                        opacity: { delay: i * 0.04, duration: 0.18 },
                        y: { delay: i * 0.04, type: "spring", stiffness: 360, damping: 24 },
                        x: { duration: 0.35 },
                      }}
                      whileHover={!isRevealed ? { y: -2 } : undefined}
                      whileTap={!isRevealed ? { scale: 0.985 } : undefined}
                      onClick={() => onAnswer(i)}
                      disabled={genSelectedIdx !== null || genSubmitting}
                      className={`w-full flex items-start gap-3 p-3.5 sm:p-4 rounded-2xl border-2 text-left transition-colors cursor-pointer ${tileStyle}`}
                    >
                      <div
                        className={`w-8 h-8 rounded-xl border flex items-center justify-center font-black text-xs shrink-0 mt-0.5 ${badgeStyle}`}
                      >
                        {String.fromCharCode(65 + i)}
                      </div>
                      <div className="flex-1 min-w-0 text-sm sm:text-base font-semibold pt-0.5 break-words">
                        {opt}
                      </div>
                    </motion.button>
                  );
                })}
              </div>

              {genResult && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-5 pt-4 border-t border-slate-100 space-y-3"
                >
                  {genResult.solution && (
                    <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 m-0">
                      {genResult.solution}
                    </p>
                  )}

                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="flex flex-col gap-1">
                      <div className="text-xs font-black">
                        {genResult.isCorrect ? (
                          <span className="text-emerald-600">
                            Verified Hit! +{genResult.xpAwarded} XP Awarded
                          </span>
                        ) : (
                          <span className="text-rose-600">
                            Streak Broken! Correct answer highlighted above.
                          </span>
                        )}
                      </div>
                      <span className="hidden sm:inline-flex items-center gap-1.5 text-[10px] font-bold text-slate-400">
                        Shortcuts: 1-4 / A-D Pick · Enter / N Next Card
                      </span>
                    </div>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={onDrawNext}
                      className="w-full sm:w-auto px-7 py-3 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-black text-xs sm:text-sm shadow-md cursor-pointer"
                    >
                      Next Blitz Card →
                    </motion.button>
                  </div>
                </motion.div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}
