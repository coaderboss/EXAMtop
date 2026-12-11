// src/components/arena/ArenaVaultDrawer.jsx
"use client";
import { useState, useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import StaticMath from "../student/StaticMath";
import { ARENA_RANKS } from "../../lib/arenaEngine";

export default function ArenaVaultDrawer({
  open,
  profile,
  rankInfo,
  bookmarks = [],
  onRemoveBookmark,
  onClose,
}) {
  const [drawerTab, setDrawerTab] = useState("bookmarks"); // 'bookmarks' | 'ranks'
  const [expandedId, setExpandedId] = useState(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const currentRankId = rankInfo?.rank?.id || "initiate";

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm"
        >
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            aria-label="Arena Vault and Career Ranks"
            className="w-full max-w-md h-full bg-[#090F21] border-l border-white/10 text-slate-100 shadow-2xl flex flex-col"
          >
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/30 text-cyan-300 flex items-center justify-center shrink-0">
                  <i className="ti ti-bookmarks text-lg"></i>
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black text-white m-0 truncate">
                    Arena Vault &amp; Telemetry
                  </h2>
                  <p className="text-[11px] text-slate-400 m-0">
                    Saved AI concepts &amp; orbital rank progression
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close vault drawer"
                className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <i className="ti ti-x text-base"></i>
              </button>
            </div>

            {/* Switcher */}
            <div className="px-4 pt-3 pb-2">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white/5 border border-white/10 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setDrawerTab("bookmarks")}
                  className={`py-2 rounded-lg transition-all cursor-pointer ${
                    drawerTab === "bookmarks"
                      ? "bg-cyan-500 text-slate-950 font-black shadow-sm"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  Saved ({bookmarks.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab("ranks")}
                  className={`py-2 rounded-lg transition-all cursor-pointer ${
                    drawerTab === "ranks"
                      ? "bg-indigo-500 text-white font-black shadow-sm"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  Ranks &amp; Stats
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {drawerTab === "bookmarks" ? (
                bookmarks.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/15 bg-white/5 p-6 text-center mt-4">
                    <div className="w-12 h-12 rounded-2xl bg-cyan-500/15 text-cyan-300 flex items-center justify-center text-2xl mx-auto mb-3">
                      <i className="ti ti-bookmark"></i>
                    </div>
                    <h3 className="text-sm font-black text-white mb-1">
                      Vault Is Empty
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed m-0">
                      Solve AI Crucible challenges and tap &quot;Save to Vault&quot; to keep tough formulas and proofs handy here.
                    </p>
                  </div>
                ) : (
                  bookmarks.map((bm) => {
                    const isOpen = expandedId === bm.id;
                    return (
                      <div
                        key={bm.id}
                        className="rounded-2xl bg-white/5 border border-white/10 p-3.5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 text-[10px] font-bold">
                            {bm.examTarget} • {bm.subject}
                          </span>
                          <button
                            type="button"
                            onClick={() => onRemoveBookmark(bm.id)}
                            className="text-[11px] font-bold text-rose-400 hover:text-rose-300 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>

                        {bm.chapter && (
                          <div className="text-[11px] font-semibold text-cyan-300">
                            {bm.chapter}
                          </div>
                        )}

                        <div className="text-xs sm:text-sm font-semibold text-slate-100 leading-relaxed overflow-x-auto">
                          <StaticMath html={bm.question} className="block break-words" />
                        </div>

                        <button
                          type="button"
                          onClick={() => setExpandedId(isOpen ? null : bm.id)}
                          className="text-[11px] font-extrabold text-indigo-300 hover:text-indigo-200 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <i className={`ti ${isOpen ? "ti-chevron-up" : "ti-bulb"} text-xs`}></i>
                          <span>{isOpen ? "Hide Solution Proof" : "Reveal Solution Proof"}</span>
                        </button>

                        {isOpen && (
                          <div className="pt-2 border-t border-white/10 space-y-2">
                            {Array.isArray(bm.options) && bm.options[bm.correctIndex] && (
                              <div className="text-xs font-bold text-emerald-300">
                                Answer ({String.fromCharCode(65 + bm.correctIndex)}):{" "}
                                <StaticMath html={bm.options[bm.correctIndex]} />
                              </div>
                            )}
                            <StaticMath
                              html={bm.solution}
                              className="text-xs text-slate-300 leading-relaxed block break-words"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })
                )
              ) : (
                <div className="space-y-4">
                  {/* Career Stats Grid */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">
                        Total Solved
                      </div>
                      <div className="text-lg font-black text-white mt-0.5">
                        {profile.totalSolved}
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">
                        Accuracy
                      </div>
                      <div className="text-lg font-black text-emerald-300 mt-0.5">
                        {profile.accuracyPct}%
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">
                        Best Streak
                      </div>
                      <div className="text-lg font-black text-amber-300 mt-0.5">
                        {profile.bestStreak} 🔥
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">
                        60s Sprint Best
                      </div>
                      <div className="text-lg font-black text-cyan-300 mt-0.5">
                        {profile.sprintBestScore} hits
                      </div>
                    </div>
                  </div>

                  {/* 6 Rank Tiers */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 m-0">
                      Orbital Rank Ladder
                    </h3>
                    {ARENA_RANKS.map((tier) => {
                      const unlocked = (profile.xp || 0) >= tier.minXp;
                      const isCurrent = tier.id === currentRankId;
                      return (
                        <div
                          key={tier.id}
                          className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                            isCurrent
                              ? "bg-indigo-500/20 border-indigo-400/50"
                              : unlocked
                              ? "bg-emerald-500/10 border-emerald-400/25"
                              : "bg-white/5 border-white/10 opacity-60"
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-lg bg-white/10 text-xs font-black flex items-center justify-center text-white">
                              {tier.badge}
                            </span>
                            <div>
                              <div className="text-xs font-extrabold text-white">
                                {tier.name}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                {tier.minXp} XP required
                              </div>
                            </div>
                          </div>
                          {isCurrent ? (
                            <span className="px-2 py-0.5 rounded-full bg-indigo-500 text-white text-[10px] font-extrabold">
                              Current
                            </span>
                          ) : unlocked ? (
                            <i className="ti ti-circle-check text-emerald-400 text-base"></i>
                          ) : (
                            <i className="ti ti-lock text-slate-500 text-sm"></i>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
