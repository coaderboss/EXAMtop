// src/components/landing/HeroSection.jsx
"use client";
import { useRef, useState, useEffect } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { HERO_TRUST_BADGES } from "./LandingData";

function formatClockSeconds(totalSecs) {
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function HeroSection({ onOpenOffline }) {
  const stageRef = useRef(null);
  const [clockSecs, setClockSecs] = useState(6135);

  useEffect(() => {
    const id = setInterval(() => {
      setClockSecs((prev) => (prev > 60 ? prev - 1 : 6135));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ["start start", "end start"],
  });

  const floatCardY = useTransform(scrollYProgress, [0, 1], [0, -38]);
  const floatCardScale = useTransform(scrollYProgress, [0, 1], [1, 0.97]);
  const leftPillY = useTransform(scrollYProgress, [0, 1], [0, -56]);
  const rightPillY = useTransform(scrollYProgress, [0, 1], [0, -24]);
  const backdropShiftY = useTransform(scrollYProgress, [0, 1], [0, 50]);

  const scrollTo = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <section
      id="hero"
      ref={stageRef}
      className="relative pt-6 sm:pt-12 pb-16 sm:pb-28 px-4 sm:px-6 lg:px-8 overflow-hidden bg-gradient-to-b from-[#eef5ff] via-white to-slate-50/90"
    >
      {/* Multi-Layered Mesh Glass Glows */}
      <motion.div
        style={{ y: backdropShiftY }}
        className="absolute inset-0 pointer-events-none overflow-hidden"
      >
        <motion.div
          animate={{ x: [0, 45, 0], y: [0, -30, 0], scale: [1, 1.09, 1] }}
          transition={{ duration: 13, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -top-24 left-[6%] w-[300px] sm:w-[540px] h-[300px] sm:h-[540px] rounded-full bg-sky-400/20 blur-[110px]"
        />
        <motion.div
          animate={{ x: [0, -40, 0], y: [0, 35, 0], scale: [1, 1.1, 1] }}
          transition={{ duration: 15, repeat: Infinity, ease: "easeInOut" }}
          className="absolute top-[16%] right-[4%] w-[280px] sm:w-[460px] h-[280px] sm:h-[460px] rounded-full bg-indigo-400/15 blur-[110px]"
        />
        <motion.div
          animate={{ scale: [1, 1.12, 1], opacity: [0.14, 0.22, 0.14] }}
          transition={{ duration: 10, repeat: Infinity, ease: "easeInOut" }}
          className="absolute bottom-4 left-[30%] w-[260px] sm:w-[420px] h-[260px] sm:h-[420px] rounded-full bg-emerald-400/20 blur-[110px]"
        />
      </motion.div>

      <div className="max-w-6xl mx-auto relative z-10 text-center">
        {/* Eyebrow Pill */}
        <motion.div
          initial={{ opacity: 0, y: 14, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/85 backdrop-blur-xl border border-white shadow-[0_8px_22px_-6px_rgba(24,95,165,0.2)] text-[#185FA5] text-[10px] sm:text-[11px] font-black uppercase tracking-widest mb-4 sm:mb-6"
        >
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
          <span>Online & Offline Examination OS</span>
        </motion.div>

        {/* Big Clear Headline */}
        <motion.h1
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
          className="text-[34px] leading-[1.08] sm:text-6xl lg:text-[68px] font-black tracking-tight text-slate-900 sm:leading-[1.05] mb-4 sm:mb-6 max-w-4xl mx-auto"
        >
          Conduct Tests Without{" "}
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#185FA5] via-blue-600 to-emerald-600">
            Cheating, Paperwork, or Chaos.
          </span>
        </motion.h1>

        {/* Clear Value Proposition */}
        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="text-sm sm:text-lg md:text-xl text-slate-600 font-medium max-w-2xl mx-auto mb-6 sm:mb-8 leading-relaxed px-1"
        >
          Create JEE, NEET & university exams with math equations and diagrams in minutes — protected by anti-cheat proctoring, automatic offline backup, and instant rank lists.
        </motion.p>

        {/* Primary Action Row (App-Like Thumb Ergonomics on Mobile) */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col sm:flex-row items-center justify-center gap-3 mb-6 sm:mb-8 max-w-md sm:max-w-none mx-auto"
        >
          <motion.button
            whileHover={{ scale: 1.03, y: -1 }}
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={() => scrollTo("portals")}
            className="w-full sm:w-auto px-8 py-3.5 sm:py-4 rounded-2xl bg-[#185FA5] hover:bg-[#0C447C] text-white font-black text-sm sm:text-base shadow-[0_18px_36px_-10px_rgba(24,95,165,0.5)] flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
          >
            <span>Start For Free</span>
            <i className="ti ti-rocket text-lg"></i>
          </motion.button>

          <div className="grid grid-cols-2 sm:flex gap-2.5 w-full sm:w-auto">
            <motion.button
              whileHover={{ scale: 1.03, y: -1 }}
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={() => scrollTo("anti-cheat")}
              className="px-4 sm:px-6 py-3.5 sm:py-4 rounded-2xl bg-white/90 backdrop-blur-xl hover:bg-white text-slate-800 border border-slate-200/90 shadow-sm font-black text-xs sm:text-base flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer"
            >
              <i className="ti ti-shield-lock text-rose-600 text-base sm:text-lg"></i>
              <span>Anti-Cheat</span>
            </motion.button>

            <motion.button
              whileHover={{ scale: 1.03, y: -1 }}
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={onOpenOffline}
              className="px-4 sm:px-6 py-3.5 sm:py-4 rounded-2xl bg-amber-50/90 hover:bg-amber-100/90 text-amber-900 border border-amber-200 font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer"
            >
              <i className="ti ti-wifi-off text-base"></i>
              <span>Offline Mode</span>
            </motion.button>
          </div>
        </motion.div>

        {/* Horizontal Swipe Pills on Mobile, Centered Row on Desktop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.65, delay: 0.24 }}
          className="flex md:flex-wrap items-center md:justify-center gap-2 overflow-x-auto no-scrollbar pb-2 -mx-4 px-4 md:mx-0 md:px-0 mb-8 sm:mb-14 snap-x"
        >
          {HERO_TRUST_BADGES.map((b) => (
            <div
              key={b.label}
              className={`shrink-0 snap-center px-3.5 py-1.5 rounded-full border backdrop-blur-md text-[11px] sm:text-xs font-bold flex items-center gap-1.5 shadow-xs ${b.tone}`}
            >
              <i className={`ti ${b.icon} text-sm`}></i>
              <span className="whitespace-nowrap">{b.label}</span>
            </div>
          ))}
        </motion.div>

        {/* FLOATING GLASSMORPHISM PRODUCT STAGE (Scroll-Linked Depth + Live Ticking Timer) */}
        <motion.div
          style={{ y: floatCardY, scale: floatCardScale }}
          initial={{ opacity: 0, y: 32, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.85, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="relative max-w-5xl mx-auto"
        >
          {/* Floating Left Glass Badge (Scroll-Parallax + Bobbing) */}
          <motion.div
            style={{ y: leftPillY }}
            animate={{ x: [0, 4, 0] }}
            transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
            className="hidden md:flex items-center gap-3 px-4 py-3 rounded-2xl bg-white/80 backdrop-blur-2xl border border-white shadow-[0_20px_40px_-12px_rgba(225,29,72,0.2)] absolute -left-5 top-8 z-20 text-left"
          >
            <div className="w-10 h-10 rounded-xl bg-rose-500 text-white flex items-center justify-center text-xl shadow-md shadow-rose-500/30">
              <i className="ti ti-shield-lock"></i>
            </div>
            <div>
              <div className="text-xs font-black text-slate-900">Anti-Cheat Shield Armed</div>
              <div className="text-[11px] font-bold text-rose-600 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse"></span>
                Tab Switches Blocked &bull; 0 Flags
              </div>
            </div>
          </motion.div>

          {/* Floating Right Glass Badge */}
          <motion.div
            style={{ y: rightPillY }}
            animate={{ x: [0, -4, 0] }}
            transition={{ duration: 5.8, repeat: Infinity, ease: "easeInOut", delay: 0.5 }}
            className="hidden md:flex items-center gap-3 px-4 py-3 rounded-2xl bg-white/80 backdrop-blur-2xl border border-white shadow-[0_20px_40px_-12px_rgba(16,185,129,0.22)] absolute -right-5 top-16 z-20 text-left"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center text-xl shadow-md shadow-emerald-500/30">
              <i className="ti ti-trophy"></i>
            </div>
            <div>
              <div className="text-xs font-black text-slate-900">Instant Result & Rank</div>
              <div className="text-[11px] font-bold text-emerald-600">
                Qualified &bull; Top 2% Leaderboard
              </div>
            </div>
          </motion.div>

          {/* Frosted Glass Shell */}
          <div className="rounded-[24px] sm:rounded-[34px] p-1.5 sm:p-3 bg-white/65 backdrop-blur-2xl border border-white shadow-[0_28px_72px_-20px_rgba(15,23,42,0.22)]">
            <div className="rounded-[20px] sm:rounded-[26px] bg-white border border-slate-200/80 overflow-hidden text-left">
              {/* Top App Window Bar */}
              <div className="px-4 sm:px-6 py-3 sm:py-3.5 bg-gradient-to-r from-[#185FA5] to-[#0C447C] text-white flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center font-black text-xs shrink-0">
                    E
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-black leading-tight truncate">
                      All-India Physics & Chemistry Mock
                    </div>
                    <div className="text-[10px] text-blue-100 font-medium truncate">
                      Educator Radar Live &bull; Offline Backup On
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-300/30 text-[10px] font-black text-emerald-100">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse"></span>
                    Auto-Saved
                  </span>
                  <span className="px-2.5 sm:px-3 py-1 rounded-lg bg-slate-950/40 font-mono text-[11px] sm:text-xs font-bold tabular-nums">
                    {formatClockSeconds(clockSecs)}
                  </span>
                </div>
              </div>

              {/* Stage Split Content */}
              <div className="p-4 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-center">
                <div className="lg:col-span-7 space-y-3.5 sm:space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#185FA5] border border-blue-200 text-[10px] font-black uppercase">
                      Physics • Ray Optics
                    </span>
                    <span className="text-[11px] sm:text-xs font-bold text-slate-500">+4 / -1 Marks</span>
                  </div>

                  <p className="text-xs sm:text-base font-bold text-slate-800 leading-relaxed">
                    A convex lens of focal length <span className="font-mono text-[#185FA5]">f = 20 cm</span> converges parallel monochromatic rays cleanly as drawn below:
                  </p>

                  {/* Animated Optics SVG */}
                  <div className="p-3 sm:p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row items-center gap-3 sm:gap-4">
                    <svg viewBox="0 0 210 88" className="w-44 sm:w-48 h-16 sm:h-20 shrink-0">
                      <line x1="8" y1="44" x2="202" y2="44" stroke="#94a3b8" strokeWidth="1" strokeDasharray="3 3" />
                      <ellipse cx="105" cy="44" rx="7" ry="34" fill="#185FA5" fillOpacity="0.14" stroke="#185FA5" strokeWidth="2" />
                      <motion.path
                        d="M 12 20 L 105 20 L 175 62"
                        fill="none"
                        stroke="#185FA5"
                        strokeWidth="2.2"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 1.8, repeat: Infinity, repeatDelay: 2 }}
                      />
                      <motion.path
                        d="M 12 68 L 105 68 L 175 26"
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="2.2"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 1.8, delay: 0.25, repeat: Infinity, repeatDelay: 2 }}
                      />
                      <motion.circle
                        animate={{ scale: [1, 1.4, 1] }}
                        transition={{ duration: 1.8, repeat: Infinity }}
                        cx="145"
                        cy="44"
                        r="3.5"
                        fill="#e11d48"
                      />
                    </svg>
                    <div className="text-[11px] sm:text-xs text-slate-600 font-medium text-center sm:text-left">
                      <div className="font-black text-slate-800 mb-0.5">Crisp Vector Diagrams</div>
                      Crystal-clear on phones & laptops — zero heavy blurry screenshots.
                    </div>
                  </div>
                </div>

                {/* Live Telemetry Cards */}
                <div className="lg:col-span-5 grid grid-cols-2 gap-2.5 sm:gap-3">
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200/90">
                    <div className="text-[10px] font-black uppercase text-slate-400 mb-0.5">Proctoring</div>
                    <div className="text-xs sm:text-sm font-black text-slate-900">Focus Locked</div>
                    <div className="text-[10px] sm:text-[11px] font-bold text-rose-600 mt-1 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse"></span>
                      No Tab Escapes
                    </div>
                  </div>
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200/90">
                    <div className="text-[10px] font-black uppercase text-slate-400 mb-0.5">Exam Timer</div>
                    <div className="text-xs sm:text-sm font-black text-slate-900">Server-Locked</div>
                    <div className="text-[10px] sm:text-[11px] font-bold text-[#185FA5] mt-1">
                      Clock Tamper-Proof
                    </div>
                  </div>
                  <div className="col-span-2 p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-black uppercase text-emerald-700">
                          Instant Result & Cutoff Engine
                        </div>
                        <div className="text-xs sm:text-sm font-black text-slate-900 mt-0.5">
                          Rank #1 &bull; 98.4 Percentile
                        </div>
                      </div>
                      <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center text-base shrink-0">
                        <i className="ti ti-trophy"></i>
                      </div>
                    </div>
                    <div className="h-1.5 w-full bg-emerald-100 rounded-full overflow-hidden">
                      <motion.div
                        initial={{ width: "0%" }}
                        animate={{ width: "92%" }}
                        transition={{ duration: 1.4, delay: 0.4, ease: "easeOut" }}
                        className="h-full bg-emerald-600 rounded-full"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
