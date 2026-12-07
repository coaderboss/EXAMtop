// src/components/student/radar/RadarCommandHeader.jsx
"use client";
import { AnimatePresence, motion } from "framer-motion";

const GUIDE_STEPS = [
  {
    num: "1",
    title: "Connect Educator",
    desc: "Enter your teacher's EXT code (e.g. EXT-XXXX) below to follow them securely.",
    badgeClass: "bg-indigo-100 text-indigo-700",
  },
  {
    num: "2",
    title: "Auto-Sync Feed",
    desc: "Live and scheduled radar tests from your connected teachers stream right here.",
    badgeClass: "bg-emerald-100 text-emerald-700",
  },
  {
    num: "3",
    title: "1-Tap Direct Join",
    desc: "When an exam opens, tap Direct Join to launch immediately or enter via test code.",
    badgeClass: "bg-blue-100 text-blue-700",
  },
];

export default function RadarCommandHeader({
  educatorCount,
  liveCount,
  isSyncing,
  showGuide,
  onToggleGuide,
  onRefresh,
  onGoDashboard,
}) {
  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-5 shadow-sm mb-3.5 sm:mb-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Identity & Live Status */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center text-lg sm:text-xl font-black shadow-sm shrink-0">
            <i className="ti ti-radar"></i>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-xl font-black text-slate-900 tracking-tight leading-tight m-0">
                Educator Radar
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                Live
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 font-medium mt-0.5 truncate">
              {educatorCount} connected educator{educatorCount !== 1 ? "s" : ""} •{" "}
              <span className={liveCount > 0 ? "text-emerald-700 font-bold" : ""}>
                {liveCount} live exam{liveCount !== 1 ? "s" : ""}
              </span>
            </p>
          </div>
        </div>

        {/* Action Controls (App-friendly 36-40px touch height) */}
        <div className="flex items-center gap-2 self-stretch sm:self-auto justify-end">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isSyncing}
            title="Refresh Radar Feed"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-all active:scale-95 cursor-pointer disabled:opacity-60"
          >
            <i className={`ti ti-refresh text-sm ${isSyncing ? "animate-spin text-indigo-600" : ""}`}></i>
            <span className="hidden sm:inline">Sync</span>
          </button>

          <button
            type="button"
            onClick={onToggleGuide}
            aria-expanded={showGuide}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all active:scale-95 cursor-pointer ${
              showGuide
                ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                : "bg-slate-50 text-slate-700 hover:bg-slate-100 border-slate-200"
            }`}
          >
            <i className="ti ti-help-circle text-sm"></i>
            <span>Guide</span>
          </button>

          <button
            type="button"
            onClick={onGoDashboard}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-all active:scale-95 cursor-pointer"
          >
            <i className="ti ti-layout-dashboard text-sm"></i>
            <span>Dashboard</span>
          </button>
        </div>
      </div>

      {/* Collapsible 3-Step Guide (Collapsed by default when already following teachers) */}
      <AnimatePresence initial={false}>
        {showGuide && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="overflow-hidden"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 sm:gap-3 pt-3.5 mt-3.5 border-t border-slate-100">
              {GUIDE_STEPS.map((step) => (
                <div
                  key={step.num}
                  className="p-3 rounded-xl bg-slate-50/90 border border-slate-200/70 flex items-start gap-2.5"
                >
                  <div
                    className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-black shrink-0 ${step.badgeClass}`}
                  >
                    {step.num}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800">
                      {step.title}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug mt-0.5 m-0">
                      {step.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
