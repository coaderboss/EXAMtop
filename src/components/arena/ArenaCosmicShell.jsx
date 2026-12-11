// src/components/arena/ArenaCosmicShell.jsx
"use client";
import { AnimatePresence, motion } from "framer-motion";
import { computeArenaComboMultiplier } from "../../lib/arenaEngine";

const RANK_ACCENT_STYLES = {
  slate: {
    ring: "#94A3B8",
    pill: "bg-slate-800/90 text-slate-200 border-slate-500/40",
    bar: "from-slate-400 to-slate-200",
  },
  blue: {
    ring: "#38BDF8",
    pill: "bg-sky-500/20 text-sky-200 border-sky-400/40",
    bar: "from-sky-400 to-cyan-300",
  },
  indigo: {
    ring: "#818CF8",
    pill: "bg-indigo-500/20 text-indigo-200 border-indigo-400/40",
    bar: "from-indigo-400 to-violet-300",
  },
  emerald: {
    ring: "#34D399",
    pill: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
    bar: "from-emerald-400 to-teal-300",
  },
  amber: {
    ring: "#FBBF24",
    pill: "bg-amber-500/20 text-amber-200 border-amber-400/40",
    bar: "from-amber-400 to-orange-300",
  },
  rose: {
    ring: "#FB7185",
    pill: "bg-rose-500/20 text-rose-200 border-rose-400/40",
    bar: "from-rose-400 to-amber-300",
  },
};

const SPARK_ANGLES = [0, 36, 72, 108, 144, 180, 216, 252, 288, 324];

export default function ArenaCosmicShell({
  profile,
  rankInfo,
  xpBanner,
  xpBurstKey,
  bookmarksCount,
  onOpenVault,
  children,
}) {
  const rank = rankInfo?.rank || { id: "initiate", name: "Initiate", badge: "I", accent: "slate" };
  const progressPct = Math.max(0, Math.min(100, Number(rankInfo?.progressPct) || 0));
  const rankStyle = RANK_ACCENT_STYLES[rank.accent] || RANK_ACCENT_STYLES.slate;
  const multiplier = computeArenaComboMultiplier(profile?.streak || 0);

  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (progressPct / 100) * circumference;

  return (
    <div className="relative w-full max-w-full min-h-screen overflow-x-hidden bg-[#050816] text-slate-100 pb-28 md:pb-16">
      {/* Living Motion-Graphics Cosmos Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-0"
      >
        {/* Subtle Quantum Coordinate Mesh */}
        <div
          className="absolute inset-0 opacity-[0.09]"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(148,163,184,0.45) 1px, transparent 0)",
            backgroundSize: "32px 32px",
          }}
        />

        {/* Rotating Orbital Astrolabe Geometry */}
        <motion.svg
          viewBox="0 0 600 600"
          animate={{ rotate: 360 }}
          transition={{ duration: 90, repeat: Number.POSITIVE_INFINITY, ease: "linear" }}
          className="absolute -top-40 -right-40 w-[560px] h-[560px] opacity-[0.08] text-cyan-300"
        >
          <circle cx="300" cy="300" r="240" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="8 10" />
          <circle cx="300" cy="300" r="175" fill="none" stroke="currentColor" strokeWidth="1" />
          <polygon points="300,60 508,420 92,420" fill="none" stroke="currentColor" strokeWidth="1" />
        </motion.svg>

        {/* Kinetic Aurora Nebulas */}
        <motion.div
          animate={{ x: [0, 35, -15, 0], y: [0, -25, 20, 0], scale: [1, 1.12, 0.96, 1] }}
          transition={{ duration: 14, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" }}
          className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-indigo-600/30 blur-3xl"
        />
        <motion.div
          animate={{ x: [0, -30, 20, 0], y: [0, 30, -20, 0], scale: [1, 1.18, 1] }}
          transition={{ duration: 16, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" }}
          className="absolute top-1/4 -right-24 w-80 h-80 sm:w-[440px] sm:h-[440px] rounded-full bg-cyan-500/20 blur-3xl"
        />
        <motion.div
          animate={{ scale: [1, 1.15, 1], opacity: [0.18, 0.34, 0.18] }}
          transition={{ duration: 10, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" }}
          className="absolute -bottom-32 left-1/4 w-[420px] h-[420px] rounded-full bg-emerald-500/20 blur-3xl"
        />
      </div>

      {/* Main Stage Container */}
      <div className="relative z-10 w-full max-w-5xl mx-auto px-3 sm:px-6 pt-3.5 sm:pt-6">
        {/* Holographic Telemetry Command Header */}
        <motion.header
          initial={{ opacity: 0, y: -14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 280, damping: 24 }}
          className="rounded-2xl sm:rounded-3xl bg-slate-950/75 backdrop-blur-xl border border-white/15 shadow-2xl p-3 sm:p-4 mb-4 sm:mb-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Animated Orbital Rank Shield & Progress */}
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
                <svg className="w-12 h-12 -rotate-90" viewBox="0 0 44 44">
                  <circle
                    cx="22"
                    cy="22"
                    r={radius}
                    fill="none"
                    stroke="rgba(255,255,255,0.12)"
                    strokeWidth="3.5"
                  />
                  <motion.circle
                    cx="22"
                    cy="22"
                    r={radius}
                    fill="none"
                    stroke={rankStyle.ring}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    initial={{ strokeDashoffset: circumference }}
                    animate={{ strokeDashoffset: dashOffset }}
                    transition={{ type: "spring", stiffness: 120, damping: 18 }}
                  />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-xs font-black text-white">
                  {rank.badge}
                </span>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm sm:text-base font-black tracking-tight text-white">
                    Quantum Arena
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${rankStyle.pill}`}
                  >
                    {rank.name}
                  </span>
                </div>

                {/* Animated Progress Bar */}
                <div className="flex items-center gap-2 mt-1">
                  <div className="w-24 sm:w-36 h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${progressPct}%` }}
                      transition={{ type: "spring", stiffness: 140, damping: 20 }}
                      className={`h-full rounded-full bg-gradient-to-r ${rankStyle.bar}`}
                    />
                  </div>
                  <span className="text-[10px] sm:text-[11px] font-bold text-slate-300 truncate">
                    {rankInfo?.nextRank
                      ? `${rankInfo.xpToNext} XP → ${rankInfo.nextRank.name}`
                      : `Max Tier • ${profile.accuracyPct}% Acc`}
                  </span>
                </div>
              </div>
            </div>

            {/* Live Streak, Multiplier, XP Particle Burst & Vault */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 flex-wrap ml-auto">
              {/* Kinetic Streak Pill */}
              <motion.div
                animate={profile.streak > 0 ? { scale: [1, 1.04, 1] } : { scale: 1 }}
                transition={{ duration: 1.8, repeat: Number.POSITIVE_INFINITY }}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/35"
              >
                <span className="text-amber-400 text-xs sm:text-sm">🔥</span>
                <span className="text-xs font-black text-amber-100 tabular-nums">
                  {profile.streak}
                </span>
                {multiplier > 1 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950 text-[10px] font-black">
                    {multiplier}x
                  </span>
                )}
              </motion.div>

              {/* XP Pill + Particle Starburst Celebration */}
              <div className="relative flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-cyan-500/15 border border-cyan-400/35">
                <span className="text-cyan-300 text-xs font-black">⚡</span>
                <span className="text-xs font-black text-white tabular-nums">
                  {profile.xp}
                </span>
                <span className="text-[10px] font-bold text-cyan-200 uppercase hidden sm:inline">
                  XP
                </span>

                <AnimatePresence>
                  {xpBanner !== null && (
                    <div
                      key={xpBurstKey}
                      className="pointer-events-none absolute inset-0 flex items-center justify-center z-30"
                    >
                      {SPARK_ANGLES.map((deg) => {
                        const rad = (deg * Math.PI) / 180;
                        const tx = Math.cos(rad) * 32;
                        const ty = Math.sin(rad) * 26;
                        return (
                          <motion.span
                            key={deg}
                            initial={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                            animate={{ opacity: 0, x: tx, y: ty, scale: 0.2 }}
                            transition={{ duration: 0.55, ease: "easeOut" }}
                            className="absolute w-1.5 h-1.5 rounded-full bg-emerald-300"
                          />
                        );
                      })}
                      <motion.div
                        initial={{ opacity: 0, y: 4, scale: 0.7 }}
                        animate={{ opacity: 1, y: -28, scale: 1.05 }}
                        exit={{ opacity: 0, y: -42, scale: 0.9 }}
                        transition={{ duration: 0.45, ease: "easeOut" }}
                        className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 text-[11px] font-black shadow-lg whitespace-nowrap"
                      >
                        +{xpBanner} XP!
                      </motion.div>
                    </div>
                  )}
                </AnimatePresence>
              </div>

              {/* Vault Trigger */}
              <button
                type="button"
                onClick={onOpenVault}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-xs font-bold text-white transition-all active:scale-95 cursor-pointer"
              >
                <i className="ti ti-bookmarks text-cyan-300 text-sm"></i>
                <span className="hidden sm:inline">Vault</span>
                <span className="px-1.5 py-0.5 rounded-md bg-cyan-400/20 text-[10px] font-black text-cyan-200">
                  {bookmarksCount}
                </span>
              </button>
            </div>
          </div>
        </motion.header>

        {children}
      </div>
    </div>
  );
}
