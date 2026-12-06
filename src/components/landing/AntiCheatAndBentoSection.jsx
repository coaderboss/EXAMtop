// src/components/landing/AntiCheatAndBentoSection.jsx
"use client";
import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence, useScroll, useTransform } from "framer-motion";
import { ANTI_CHEAT_FEATURES } from "./LandingData";

export default function AntiCheatAndBentoSection() {
  const [activeShieldIdx, setActiveShieldIdx] = useState(0);
  const [radarBroadcast, setRadarBroadcast] = useState(true);
  const [wifiOnline, setWifiOnline] = useState(false);

  const shieldSectionRef = useRef(null);
  const { scrollYProgress: shieldProgress } = useScroll({
    target: shieldSectionRef,
    offset: ["start end", "end start"],
  });
  const monitorY = useTransform(shieldProgress, [0, 1], [24, -24]);

  useEffect(() => {
    const id = setInterval(() => {
      setActiveShieldIdx((prev) => (prev + 1) % ANTI_CHEAT_FEATURES.length);
    }, 3600);
    return () => clearInterval(id);
  }, []);

  const curShield = ANTI_CHEAT_FEATURES[activeShieldIdx];

  return (
    <>
      {/* ================================================================= */}
      {/* 1. STAR SPOTLIGHT: ANTI-CHEAT & EXAM INTEGRITY CENTER             */}
      {/* ================================================================= */}
      <section
        id="anti-cheat"
        ref={shieldSectionRef}
        className="py-16 sm:py-28 px-4 sm:px-6 lg:px-8 bg-[#070B14] text-white relative overflow-hidden"
      >
        <div className="absolute -top-24 left-[12%] w-[420px] h-[420px] rounded-full bg-rose-600/15 blur-[130px] pointer-events-none" />
        <div className="absolute bottom-0 right-[8%] w-[420px] h-[420px] rounded-full bg-[#185FA5]/20 blur-[130px] pointer-events-none" />
        <div className="absolute inset-0 bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:28px_28px] opacity-40 pointer-events-none" />

        <div className="max-w-7xl mx-auto relative z-10">
          <motion.div
            initial={{ opacity: 0, y: 22 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.65 }}
            className="text-center max-w-3xl mx-auto mb-10 sm:mb-14"
          >
            <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[10px] sm:text-xs font-black uppercase tracking-widest mb-4">
              <span className="w-2 h-2 rounded-full bg-rose-400 animate-ping"></span>
              Anti-Cheat Proctoring Engine
            </span>
            <h2 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight mb-4 leading-tight">
              Cheating Ends the Moment{" "}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-rose-400 via-amber-300 to-emerald-400">
                Your Exam Begins.
              </span>
            </h2>
            <p className="text-xs sm:text-base text-slate-300 font-medium leading-relaxed">
              Ordinary online forms let students switch tabs, change their phone clock, or inspect answers. ExamiTop seals every loophole automatically — with zero extra apps.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-center">
            {/* LEFT 5 Cols: Scroll-Parallax Obsidian Radar Monitor */}
            <motion.div style={{ y: monitorY }} className="lg:col-span-5">
              <div className="rounded-3xl p-5 sm:p-6 bg-white/[0.05] backdrop-blur-2xl border border-white/15 shadow-[0_30px_70px_-15px_rgba(0,0,0,0.75)] relative overflow-hidden">
                <div className="flex items-center justify-between pb-4 mb-5 border-b border-white/10">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center text-lg">
                      <i className="ti ti-shield-lock"></i>
                    </div>
                    <div>
                      <div className="text-xs font-black text-white">Live Proctor Sentinel</div>
                      <div className="text-[10px] font-mono text-emerald-400">Auto-Monitoring Active</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-white/10 text-slate-300">
                    Browser Native
                  </span>
                </div>

                {/* Animated Radar Sweep Conic Cone + Concentric Rings */}
                <div className="relative h-48 rounded-2xl bg-slate-950/95 border border-white/10 flex flex-col items-center justify-center overflow-hidden mb-4 px-4 text-center">
                  {/* Rotating Sweep Cone */}
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ duration: 4.5, repeat: Infinity, ease: "linear" }}
                    className="w-56 h-56 rounded-full absolute opacity-25 pointer-events-none"
                    style={{
                      background:
                        "conic-gradient(from 0deg, rgba(244,63,94,0.6) 0deg, rgba(56,189,248,0.15) 55deg, transparent 90deg, transparent 360deg)",
                    }}
                  />
                  <motion.div
                    animate={{ scale: [0.65, 1.75], opacity: [0.5, 0] }}
                    transition={{ duration: 2.3, repeat: Infinity }}
                    className="w-24 h-24 rounded-full border border-rose-400/50 absolute pointer-events-none"
                  />
                  <motion.div
                    animate={{ scale: [0.65, 1.5], opacity: [0.4, 0] }}
                    transition={{ duration: 2.3, delay: 0.75, repeat: Infinity }}
                    className="w-24 h-24 rounded-full border border-sky-400/40 absolute pointer-events-none"
                  />

                  <AnimatePresence mode="wait">
                    <motion.div
                      key={curShield.id}
                      initial={{ opacity: 0, y: 12, scale: 0.94 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -12, scale: 0.94 }}
                      transition={{ duration: 0.3 }}
                      className="relative z-10 space-y-2"
                    >
                      <div className={`w-11 h-11 rounded-2xl border mx-auto flex items-center justify-center text-xl shadow-lg ${curShield.color}`}>
                        <i className={`ti ${curShield.icon}`}></i>
                      </div>
                      <div className="text-sm font-black text-white">{curShield.eventTitle}</div>
                      <div className="text-[11px] font-mono text-sky-300 bg-white/5 border border-white/10 px-3 py-1 rounded-full inline-block">
                        {curShield.eventMeta}
                      </div>
                    </motion.div>
                  </AnimatePresence>
                </div>

                {/* Live Telemetry Feed Strip */}
                <div className="space-y-2 text-[11px] font-mono">
                  <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10">
                    <span className="text-slate-300">Device Clock Override</span>
                    <span className="text-emerald-400 font-bold">Blocked</span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10">
                    <span className="text-slate-300">Tab Swap / Split Screen</span>
                    <span className="text-rose-400 font-bold">Strike Logged</span>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* RIGHT 7 Cols: Swipeable Card Deck on Phone, 2x2 Grid on Tablet/Desktop */}
            <div className="lg:col-span-7">
              <div className="flex sm:hidden items-center justify-between text-[11px] font-bold text-slate-400 mb-2.5 px-1">
                <span>Anti-Cheat Layers</span>
                <span className="flex items-center gap-1 text-sky-400">
                  Swipe <i className="ti ti-arrows-right text-xs"></i>
                </span>
              </div>

              <div className="flex sm:grid sm:grid-cols-2 gap-3.5 sm:gap-4 overflow-x-auto sm:overflow-visible snap-x snap-mandatory no-scrollbar pb-2 -mx-4 px-4 sm:mx-0 sm:px-0">
                {ANTI_CHEAT_FEATURES.map((feat, idx) => {
                  const isActive = idx === activeShieldIdx;
                  return (
                    <motion.button
                      key={feat.id}
                      type="button"
                      onClick={() => setActiveShieldIdx(idx)}
                      whileHover={{ y: -4 }}
                      whileTap={{ scale: 0.97 }}
                      className={`relative shrink-0 w-[82vw] max-w-[320px] sm:w-auto sm:max-w-none snap-center text-left p-5 sm:p-6 rounded-3xl backdrop-blur-xl border transition-colors cursor-pointer ${
                        isActive
                          ? "bg-white/[0.11] border-white/35 shadow-[0_20px_40px_-15px_rgba(56,189,248,0.22)]"
                          : "bg-white/[0.04] border-white/10 hover:bg-white/[0.07]"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-3.5 sm:mb-4">
                        <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl border flex items-center justify-center text-lg sm:text-xl ${feat.color}`}>
                          <i className={`ti ${feat.icon}`}></i>
                        </div>
                        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-300 bg-white/10 px-2.5 py-1 rounded-full">
                          {feat.badge}
                        </span>
                      </div>
                      <h3 className="text-base sm:text-lg font-black text-white mb-1.5 sm:mb-2">
                        {feat.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-300 font-medium leading-relaxed">
                        {feat.desc}
                      </p>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* 2. PASTE -> READY STEM EXAM MAGIC (#authoring)                    */}
      {/* ================================================================= */}
      <motion.section
        id="authoring"
        initial={{ opacity: 0, y: 26 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.12 }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        className="py-16 sm:py-28 px-4 sm:px-6 lg:px-8 bg-white border-b border-slate-200 relative overflow-hidden"
      >
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-14">
            <span className="text-[#185FA5] text-[10px] sm:text-xs font-black tracking-[0.2em] uppercase bg-blue-50 border border-blue-200 px-3 py-1 rounded-full inline-block mb-3">
              60-Second Exam Builder
            </span>
            <h2 className="text-2xl sm:text-4xl md:text-5xl font-black text-slate-900 tracking-tight mb-3 sm:mb-4">
              From Rough Questions to a Polished STEM Exam — Instantly.
            </h2>
            <p className="text-xs sm:text-base text-slate-600 font-medium">
              Paste questions from Word or AI, auto-repair broken math formatting, and render crisp Physics & Chemistry diagrams cleanly.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-11 gap-4 sm:gap-5 items-center">
            {/* Step 1: Messy Input With Animated Scan Line */}
            <div className="lg:col-span-5 rounded-3xl p-5 sm:p-6 bg-slate-950 text-slate-200 border border-slate-800 shadow-lg relative overflow-hidden">
              <motion.div
                animate={{ y: [-20, 190, -20] }}
                transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
                className="absolute inset-x-0 h-8 bg-gradient-to-b from-transparent via-sky-500/10 to-transparent pointer-events-none"
              />
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pb-3 mb-4 border-b border-slate-800">
                <span>PASTE FROM AI / WORD / NOTES</span>
                <span className="text-amber-400 font-bold">Auto-Repair On</span>
              </div>
              <div className="font-mono text-[11px] sm:text-xs space-y-2.5 text-sky-300 leading-relaxed relative z-10">
                <div className="text-slate-400">{`// Broken slashes? Messy format? Fixed automatically.`}</div>
                <div>{`Q1. Find ∫(0→π) sin(x) dx  [+4 / -1]`}</div>
                <div>{`Diagram: TikZ Pulley + Frictionless Plane`}</div>
                <div>{`Chem: SMILES "Oc1ccccc1" (Phenol)`}</div>
                <div className="pt-2 flex flex-wrap gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-white/10 text-emerald-300 text-[10px]">
                    Attempt Any 5 of 10
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-white/10 text-sky-300 text-[10px]">
                    Auto-Sync Total Marks
                  </span>
                </div>
              </div>
            </div>

            {/* Animated Connector Arrow */}
            <div className="lg:col-span-1 flex items-center justify-center py-1">
              <motion.div
                animate={{ scale: [1, 1.15, 1], boxShadow: ["0 8px 20px rgba(24,95,165,0.25)", "0 12px 30px rgba(16,185,129,0.4)", "0 8px 20px rgba(24,95,165,0.25)"] }}
                transition={{ duration: 2.2, repeat: Infinity }}
                className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-[#185FA5] to-emerald-500 text-white flex items-center justify-center text-xl rotate-90 lg:rotate-0"
              >
                <i className="ti ti-arrow-right"></i>
              </motion.div>
            </div>

            {/* Step 2: Clean Finished Output Card */}
            <div className="lg:col-span-5 rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-blue-50/70 via-white to-indigo-50/60 border border-slate-200 shadow-lg space-y-4">
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-1 rounded-lg bg-[#185FA5] text-white text-[10px] font-black uppercase">
                  Ready To Publish
                </span>
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                  Math + Diagrams Clean
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 space-y-3">
                <div className="text-xs sm:text-sm font-bold text-slate-900">
                  Evaluate definite integral and inspect aromatic structure:
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center">
                    <svg viewBox="0 0 120 65" className="w-24 h-12">
                      <line x1="8" y1="54" x2="112" y2="54" stroke="#64748b" strokeWidth="1.5" />
                      <motion.path
                        d="M 14 54 Q 60 6 106 54"
                        fill="#185FA5"
                        fillOpacity="0.18"
                        stroke="#185FA5"
                        strokeWidth="2.2"
                        initial={{ pathLength: 0 }}
                        whileInView={{ pathLength: 1 }}
                        viewport={{ once: false }}
                        transition={{ duration: 1.5, ease: "easeOut" }}
                      />
                    </svg>
                  </div>
                  <div className="p-2.5 rounded-xl bg-indigo-50/60 border border-indigo-200 flex items-center justify-center">
                    <svg viewBox="0 0 120 65" className="w-24 h-12">
                      <motion.polygon
                        points="60,12 80,23 80,45 60,56 40,45 40,23"
                        fill="none"
                        stroke="#4f46e5"
                        strokeWidth="2.2"
                        initial={{ pathLength: 0 }}
                        whileInView={{ pathLength: 1 }}
                        viewport={{ once: false }}
                        transition={{ duration: 1.4, delay: 0.2, ease: "easeOut" }}
                      />
                      <circle cx="60" cy="34" r="10" fill="none" stroke="#4f46e5" strokeWidth="1.3" strokeDasharray="3 2" />
                    </svg>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-[11px] sm:text-xs font-bold text-slate-700">
                <div className="px-3 py-2 rounded-xl bg-white border border-slate-200 flex items-center gap-2">
                  <i className="ti ti-check text-emerald-600"></i>
                  MCQ, MSQ, Integer
                </div>
                <div className="px-3 py-2 rounded-xl bg-white border border-slate-200 flex items-center gap-2">
                  <i className="ti ti-check text-[#185FA5]"></i>
                  Student Preview
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* ================================================================= */}
      {/* 3. ASYMMETRIC VISUAL BENTO GRID (#bento)                          */}
      {/* ================================================================= */}
      <motion.section
        id="bento"
        initial={{ opacity: 0, y: 26 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.1 }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        className="py-16 sm:py-28 px-4 sm:px-6 lg:px-8 bg-slate-50 border-b border-slate-200"
      >
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-14">
            <span className="text-emerald-700 text-[10px] sm:text-xs font-black tracking-[0.2em] uppercase bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full inline-block mb-3">
              Built for Real Conditions
            </span>
            <h2 className="text-2xl sm:text-4xl md:text-5xl font-black text-slate-900 tracking-tight mb-3">
              Everything Serious Institutes Ask For.
            </h2>
            <p className="text-xs sm:text-base text-slate-600 font-medium">
              Zero bloated menus. Just the capabilities teachers and students actually rely on every exam day.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
            {/* BENTO CARD 1: Targeted Educator Radar */}
            <motion.div
              whileHover={{ y: -4 }}
              transition={{ duration: 0.25 }}
              className="lg:col-span-7 rounded-3xl p-5 sm:p-8 bg-white/85 backdrop-blur-xl border border-slate-200 shadow-sm flex flex-col justify-between"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                    Targeted Educator Radar
                  </span>
                  <h3 className="text-lg sm:text-2xl font-black text-slate-900 mt-3 mb-2">
                    Stop Spamming Test Links in Groups.
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 font-medium max-w-lg">
                    Share your Educator ID (<span className="font-mono font-bold text-[#185FA5]">EXT-1TIR</span>) once. Whenever you toggle Radar ON, every followed student sees the mock live on their home terminal.
                  </p>
                </div>

                <motion.button
                  whileTap={{ scale: 0.94 }}
                  type="button"
                  onClick={() => setRadarBroadcast((v) => !v)}
                  className={`px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
                    radarBroadcast
                      ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/20"
                      : "bg-slate-200 text-slate-700"
                  }`}
                >
                  <i className={`ti ${radarBroadcast ? "ti-broadcast" : "ti-broadcast-off"} text-sm`}></i>
                  <span>{radarBroadcast ? "Radar ON" : "Radar OFF"}</span>
                </motion.button>
              </div>

              <div className="rounded-2xl bg-[#0B1120] p-4 sm:p-5 border border-slate-800 relative overflow-hidden">
                {radarBroadcast && (
                  <>
                    <motion.div
                      animate={{ scale: [0.6, 2], opacity: [0.5, 0] }}
                      transition={{ duration: 2.2, repeat: Infinity }}
                      className="absolute right-6 top-6 w-20 h-20 rounded-full border border-emerald-400/50 pointer-events-none"
                    />
                    <motion.div
                      animate={{ scale: [0.6, 2], opacity: [0.4, 0] }}
                      transition={{ duration: 2.2, delay: 0.9, repeat: Infinity }}
                      className="absolute right-6 top-6 w-20 h-20 rounded-full border border-sky-400/40 pointer-events-none"
                    />
                  </>
                )}
                <AnimatePresence mode="wait">
                  {radarBroadcast ? (
                    <motion.div
                      key="on"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-[10px] font-mono text-emerald-400 font-bold mb-1">
                          ● LIVE ON STUDENT TERMINALS
                        </div>
                        <div className="text-sm font-black text-white">
                          Sunday Physics Major Mock &bull; 180 Mins
                        </div>
                      </div>
                      <span className="px-3 py-1.5 rounded-xl bg-emerald-500 text-white text-xs font-black self-start sm:self-auto">
                        1-Tap Join
                      </span>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="off"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      className="text-xs font-bold text-slate-400 py-2"
                    >
                      Private Mode: Accessible only to students who have your secret 6-digit test code.
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>

            {/* BENTO CARD 2: Wi-Fi Drops */}
            <motion.div
              whileHover={{ y: -4 }}
              transition={{ duration: 0.25 }}
              className="lg:col-span-5 rounded-3xl p-5 sm:p-8 bg-gradient-to-br from-amber-50/85 via-white to-orange-50/50 border border-amber-200/80 shadow-sm flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-4">
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-full">
                    Zero Internet Anxiety
                  </span>
                  <button
                    type="button"
                    onClick={() => setWifiOnline((v) => !v)}
                    className="text-[11px] font-black text-amber-800 underline cursor-pointer"
                  >
                    {wifiOnline ? "Simulate Signal Drop" : "Reconnect Signal"}
                  </button>
                </div>
                <h3 className="text-lg sm:text-2xl font-black text-slate-900 mb-2">
                  Wi-Fi Gone? Exam Keeps Running.
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 font-medium mb-5">
                  Every click saves on the student&apos;s device. If connection drops on submit, responses stay safe and sync automatically once online.
                </p>
              </div>

              <div className="p-3.5 sm:p-4 rounded-2xl bg-white border border-amber-200/90 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg ${
                        wifiOnline
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      <i className={`ti ${wifiOnline ? "ti-cloud-check" : "ti-wifi-off"}`}></i>
                    </div>
                    <div>
                      <div className="text-xs font-black text-slate-900">
                        {wifiOnline ? "Connection Restored" : "Offline Failover Active"}
                      </div>
                      <div className="text-[10px] font-bold text-slate-500">
                        {wifiOnline ? "Queued exam synced cleanly" : "0 Answers Lost • Saved Locally"}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      wifiOnline ? "bg-emerald-500" : "bg-amber-500 animate-pulse"
                    }`}
                  ></span>
                </div>
                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <motion.div
                    animate={{ width: wifiOnline ? "100%" : "68%" }}
                    transition={{ duration: 0.6 }}
                    className={`h-full rounded-full ${wifiOnline ? "bg-emerald-500" : "bg-amber-500"}`}
                  />
                </div>
              </div>
            </motion.div>

            {/* BENTO CARD 3: Instant Ranks & Cutoffs */}
            <motion.div
              whileHover={{ y: -4 }}
              transition={{ duration: 0.25 }}
              className="lg:col-span-6 rounded-3xl p-5 sm:p-8 bg-white/85 backdrop-blur-xl border border-slate-200 shadow-sm flex flex-col justify-between"
            >
              <div className="mb-5">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#185FA5] bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-full">
                  Instant Merit Lists & Re-Evaluation
                </span>
                <h3 className="text-lg sm:text-2xl font-black text-slate-900 mt-3 mb-2">
                  Automated Ranks, Cutoffs & Key Fixes.
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 font-medium">
                  Publish merit leaderboards with custom percentage/marks cutoffs — and fix any answer key once to regrade everyone automatically.
                </p>
              </div>

              <div className="space-y-2">
                {[
                  { rank: "#1", name: "Aarav Verma", score: "276 / 300", badge: "Qualified" },
                  { rank: "#2", name: "Sneha Kulkarni", score: "264 / 300", badge: "Qualified" },
                ].map((row, idx) => (
                  <motion.div
                    key={row.rank}
                    initial={{ opacity: 0, x: -14 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.4, delay: idx * 0.12 }}
                    className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-black text-[#185FA5]">{row.rank}</span>
                      <span className="font-black text-slate-800">{row.name}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-600">{row.score}</span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black">
                        {row.badge}
                      </span>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>

            {/* BENTO CARD 4: AI Practice Arena */}
            <motion.div
              whileHover={{ y: -4 }}
              transition={{ duration: 0.25 }}
              className="lg:col-span-6 rounded-3xl p-5 sm:p-8 bg-gradient-to-br from-indigo-50/75 via-white to-blue-50/70 border border-indigo-200/80 shadow-sm flex flex-col justify-between"
            >
              <div className="mb-5">
                <span className="text-[10px] font-black uppercase tracking-wider text-indigo-700 bg-indigo-100 border border-indigo-200 px-2.5 py-1 rounded-full">
                  Built-In AI Practice Arena
                </span>
                <h3 className="text-lg sm:text-2xl font-black text-slate-900 mt-3 mb-2">
                  Keep Students Active Every Day.
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 font-medium">
                  Between scheduled mock exams, students enter Practice Arena for AI-generated JEE, NEET & GATE topic drills with streak rewards and XP.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 text-center">
                {[
                  { val: "7 Days", label: "Study Streak", col: "text-amber-600" },
                  { val: "+1,250", label: "Practice XP", col: "text-[#185FA5]" },
                  { val: "AI Tutor", label: "Step Solutions", col: "text-emerald-600" },
                ].map((stat, idx) => (
                  <motion.div
                    key={stat.label}
                    initial={{ opacity: 0, scale: 0.9 }}
                    whileInView={{ opacity: 1, scale: 1 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.4, delay: idx * 0.1 }}
                    className="p-3 rounded-2xl bg-white border border-indigo-100 shadow-xs"
                  >
                    <div className={`text-sm sm:text-lg font-black font-mono ${stat.col}`}>{stat.val}</div>
                    <div className="text-[10px] font-bold text-slate-500 mt-0.5">{stat.label}</div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </div>
        </div>
      </motion.section>
    </>
  );
}
