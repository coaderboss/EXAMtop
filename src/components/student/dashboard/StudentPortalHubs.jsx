// src/components/student/dashboard/StudentPortalHubs.jsx
"use client";

import { memo } from "react";
import { motion } from "framer-motion";

const PORTAL_HUBS = [
  {
    key: "join",
    badge: "Exam Code",
    badgeCls: "bg-blue-50 text-[#185FA5] border-blue-200",
    iconWrap: "bg-gradient-to-br from-[#185FA5] to-sky-500 text-white",
    icon: "ti-key",
    cardTint: "from-white to-blue-50/35 hover:border-blue-300",
    ctaCls: "text-[#185FA5]",
    title: "Enter Test Code",
    desc: "Got an exam code from your coaching or teacher? Enter it here to start your assessment.",
    cta: "Join",
    route: "/student",
  },
  {
    key: "radar",
    badge: "Live Sync",
    badgeDot: true,
    badgeCls: "bg-indigo-50 text-indigo-700 border-indigo-200",
    iconWrap: "bg-gradient-to-br from-indigo-600 to-blue-500 text-white",
    icon: "ti-radar",
    cardTint: "from-white to-indigo-50/35 hover:border-indigo-300",
    ctaCls: "text-indigo-700",
    title: "Educator Radar",
    desc: "Follow coaching educators—scheduled live mocks appear directly on your feed without codes.",
    cta: "Radar",
    route: "/student/radar",
  },
  {
    key: "arena",
    badge: "AI Drills",
    badgeCls: "bg-violet-50 text-violet-700 border-violet-200",
    iconWrap: "bg-gradient-to-br from-violet-600 to-fuchsia-500 text-white",
    icon: "ti-swords",
    cardTint: "from-white to-violet-50/35 hover:border-violet-300",
    ctaCls: "text-violet-700",
    title: "Practice Arena",
    desc: "Build speed with chapter-wise question templates and custom Gemini AI topic mock tests.",
    cta: "Arena",
    route: "/arena",
  },
  {
    key: "results",
    badge: "Full Keys",
    badgeCls: "bg-emerald-50 text-emerald-700 border-emerald-200",
    iconWrap: "bg-gradient-to-br from-emerald-600 to-teal-500 text-white",
    icon: "ti-file-analytics",
    cardTint: "from-white to-emerald-50/35 hover:border-emerald-300",
    ctaCls: "text-emerald-700",
    title: "Results & Solutions",
    desc: "Inspect complete answer keys, LaTeX math solutions, chemical diagrams & question timing.",
    cta: "Open",
    route: "/student-results",
  },
];

export const StudentPortalHubs = memo(function StudentPortalHubs({ onNavigate }) {
  return (
    <section
      aria-label="ExamiTop Student Tools"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5"
    >
      {PORTAL_HUBS.map((hub, idx) => (
        <motion.button
          key={hub.key}
          type="button"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.985 }}
          onClick={() => onNavigate(hub.route)}
          className={`text-left w-full bg-gradient-to-br ${hub.cardTint} border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 shadow-[0_2px_8px_-4px_rgba(15,23,42,0.06)] flex sm:flex-col items-center sm:items-stretch justify-between gap-3 cursor-pointer transition-colors group`}
        >
          {/* Mobile Compact Icon | Desktop Top Header */}
          <div className="flex sm:w-full items-center justify-between gap-2 shrink-0">
            <div
              className={`w-10 h-10 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-base shadow-sm shrink-0 ${hub.iconWrap}`}
            >
              <i className={`ti ${hub.icon}`} />
            </div>
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${hub.badgeCls}`}
            >
              {hub.badgeDot && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              )}
              {hub.badge}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs sm:text-sm font-black text-slate-900 tracking-tight leading-snug m-0 truncate">
                {hub.title}
              </h3>
              <span
                className={`sm:hidden inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase border ${hub.badgeCls}`}
              >
                {hub.badge}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 font-medium leading-snug mt-0.5 mb-0 line-clamp-2">
              {hub.desc}
            </p>
          </div>

          <div className="sm:pt-2 sm:border-t sm:border-slate-200/60 flex items-center justify-end sm:justify-between shrink-0">
            <span className="hidden sm:inline text-[10px] font-semibold text-slate-400">
              Open workspace
            </span>
            <span
              className={`inline-flex items-center gap-1 text-xs font-extrabold ${hub.ctaCls} group-hover:translate-x-0.5 transition-transform`}
            >
              <span className="hidden sm:inline">{hub.cta}</span>
              <i className="ti ti-chevron-right sm:ti-arrow-right text-sm sm:text-xs" />
            </span>
          </div>
        </motion.button>
      ))}
    </section>
  );
});
