// src/components/arena/ArenaModeDock.jsx
"use client";
import { motion } from "framer-motion";

const ARENA_MODES = [
  {
    id: "gemini",
    label: "AI Crucible",
    shortLabel: "AI Forge",
    badge: "Gemini",
    icon: "ti ti-sparkles",
    activeBg: "from-emerald-500 to-teal-500",
    activeText: "text-emerald-300",
  },
  {
    id: "general",
    label: "Blitz Deck",
    shortLabel: "Blitz",
    badge: "0ms",
    icon: "ti ti-bolt",
    activeBg: "from-sky-500 to-indigo-500",
    activeText: "text-sky-300",
  },
  {
    id: "sprint",
    label: "60s Sprint",
    shortLabel: "Sprint",
    badge: "Rush",
    icon: "ti ti-flame",
    activeBg: "from-amber-500 to-rose-500",
    activeText: "text-amber-300",
  },
];

export default function ArenaModeDock({
  activeTab,
  onSelectTab,
  bookmarksCount,
  onOpenVault,
}) {
  return (
    <>
      {/* DESKTOP (md+): Floating Frosted Glass Command Switcher */}
      <div className="hidden md:flex justify-center mb-6">
        <div className="inline-flex items-center gap-1.5 p-1.5 rounded-2xl bg-[#0D1428]/90 backdrop-blur-xl border border-white/10 shadow-xl">
          {ARENA_MODES.map((mode) => {
            const isActive = activeTab === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => onSelectTab(mode.id)}
                className={`relative z-10 flex items-center gap-2 px-5 py-2.5 rounded-xl font-black text-xs lg:text-sm tracking-wide transition-colors cursor-pointer ${
                  isActive ? "text-white" : "text-slate-400 hover:text-slate-100"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="arenaModeDesktopPill"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className={`absolute inset-0 rounded-xl bg-gradient-to-r ${mode.activeBg} shadow-lg -z-10`}
                  />
                )}
                <i className={`${mode.icon} text-base`}></i>
                <span>{mode.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-white/5 text-slate-400 border border-white/10"
                  }`}
                >
                  {mode.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* PHONE (< md): Native App-Style Floating Bottom Navigation Dock */}
      <nav
        aria-label="Arena combat modes"
        className="md:hidden fixed bottom-3 left-3 right-3 z-40 rounded-2xl bg-[#0B1224]/95 backdrop-blur-xl border border-white/15 shadow-2xl p-1.5"
      >
        <div className="grid grid-cols-4 gap-1">
          {ARENA_MODES.map((mode) => {
            const isActive = activeTab === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => onSelectTab(mode.id)}
                className={`relative z-10 flex flex-col items-center justify-center py-2 px-1 rounded-xl text-[10px] font-extrabold transition-colors cursor-pointer ${
                  isActive ? "text-white" : "text-slate-400"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="arenaModeMobilePill"
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                    className={`absolute inset-0 rounded-xl bg-gradient-to-tr ${mode.activeBg} shadow-md -z-10`}
                  />
                )}
                <i className={`${mode.icon} text-base mb-0.5`}></i>
                <span className="truncate">{mode.shortLabel}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onOpenVault}
            className="relative flex flex-col items-center justify-center py-2 px-1 rounded-xl text-[10px] font-extrabold text-slate-300 hover:text-white hover:bg-white/5 cursor-pointer"
          >
            <div className="relative">
              <i className="ti ti-bookmarks text-base text-cyan-300"></i>
              {bookmarksCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 px-1 rounded-full bg-cyan-500 text-slate-950 text-[9px] font-black leading-tight">
                  {bookmarksCount}
                </span>
              )}
            </div>
            <span className="mt-0.5">Vault</span>
          </button>
        </div>
      </nav>
    </>
  );
}
