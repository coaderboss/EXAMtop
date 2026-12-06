// src/components/landing/SideBySideRolesAndPortals.jsx
"use client";
import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  EXAMINER_HIGHLIGHTS,
  STUDENT_HIGHLIGHTS,
  FAQS,
} from "./LandingData";

const CURRENT_YEAR = new Date().getFullYear();

export default function SideBySideRolesAndPortals({
  onOpenExaminer,
  onOpenStudent,
  onOpenOffline,
  showOfflineModal,
  onCloseOffline,
  onSelectOfflineRoute,
}) {
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <>
      {/* ================================================================= */}
      {/* SIDE-BY-SIDE ROLE VALUE (Swipe-Friendly on Mobile + Staggered)    */}
      {/* ================================================================= */}
      <motion.section
        id="roles"
        initial={{ opacity: 0, y: 26 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.1 }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        className="py-16 sm:py-28 px-4 sm:px-6 lg:px-8 bg-white border-b border-slate-200"
      >
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-14">
            <span className="text-[#185FA5] text-[10px] sm:text-xs font-black tracking-[0.2em] uppercase bg-blue-50 border border-blue-200 px-3 py-1 rounded-full inline-block mb-3">
              Built For Both Sides
            </span>
            <h2 className="text-2xl sm:text-4xl md:text-5xl font-black text-slate-900 tracking-tight mb-3">
              One Platform. Zero Friction.
            </h2>
            <p className="text-xs sm:text-base text-slate-600 font-medium">
              Complete control for coaching institutes and teachers; speed and clarity for students.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
            {/* Examiner Side */}
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.6 }}
              className="rounded-3xl p-5 sm:p-8 bg-gradient-to-br from-emerald-50/75 via-white to-teal-50/50 border border-emerald-200/80 shadow-sm"
            >
              <div className="flex items-center gap-3.5 pb-4 sm:pb-5 mb-5 sm:mb-6 border-b border-emerald-200/60">
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-700 text-white flex items-center justify-center text-xl sm:text-2xl shadow-md shadow-emerald-600/20 shrink-0">
                  <i className="ti ti-briefcase"></i>
                </div>
                <div>
                  <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-emerald-700">
                    For Coaching & Teachers
                  </div>
                  <h3 className="text-lg sm:text-2xl font-black text-slate-900">
                    Examiner Command Center
                  </h3>
                </div>
              </div>

              <div className="space-y-3 sm:space-y-4">
                {EXAMINER_HIGHLIGHTS.map((item, idx) => (
                  <motion.div
                    key={item.title}
                    initial={{ opacity: 0, y: 12 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.35, delay: idx * 0.08 }}
                    whileHover={{ x: 4 }}
                    className="p-3.5 sm:p-4 rounded-2xl bg-white/95 border border-emerald-100 flex items-start gap-3 sm:gap-3.5 shadow-xs"
                  >
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center text-lg shrink-0">
                      <i className={`ti ${item.icon}`}></i>
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-black text-slate-900">{item.title}</div>
                      <p className="text-[11px] sm:text-xs text-slate-600 font-medium leading-relaxed mt-0.5">
                        {item.desc}
                      </p>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>

            {/* Student Side */}
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.6 }}
              className="rounded-3xl p-5 sm:p-8 bg-gradient-to-br from-blue-50/75 via-white to-indigo-50/50 border border-blue-200/80 shadow-sm"
            >
              <div className="flex items-center gap-3.5 pb-4 sm:pb-5 mb-5 sm:mb-6 border-b border-blue-200/60">
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-[#185FA5] to-[#0C447C] text-white flex items-center justify-center text-xl sm:text-2xl shadow-md shadow-[#185FA5]/20 shrink-0">
                  <i className="ti ti-school"></i>
                </div>
                <div>
                  <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-[#185FA5]">
                    For Students & Aspirants
                  </div>
                  <h3 className="text-lg sm:text-2xl font-black text-slate-900">
                    Student Exam Terminal
                  </h3>
                </div>
              </div>

              <div className="space-y-3 sm:space-y-4">
                {STUDENT_HIGHLIGHTS.map((item, idx) => (
                  <motion.div
                    key={item.title}
                    initial={{ opacity: 0, y: 12 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.35, delay: idx * 0.08 }}
                    whileHover={{ x: 4 }}
                    className="p-3.5 sm:p-4 rounded-2xl bg-white/95 border border-blue-100 flex items-start gap-3 sm:gap-3.5 shadow-xs"
                  >
                    <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#185FA5] border border-blue-200 flex items-center justify-center text-lg shrink-0">
                      <i className={`ti ${item.icon}`}></i>
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-black text-slate-900">{item.title}</div>
                      <p className="text-[11px] sm:text-xs text-slate-600 font-medium leading-relaxed mt-0.5">
                        {item.desc}
                      </p>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </div>
        </div>
      </motion.section>

      {/* ================================================================= */}
      {/* LOGIN GATEWAYS (#portals)                                         */}
      {/* ================================================================= */}
      <motion.section
        id="portals"
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.1 }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        className="py-16 sm:py-28 px-4 sm:px-6 lg:px-8 bg-gradient-to-b from-slate-50 to-white border-b border-slate-200 relative overflow-hidden"
      >
        <div className="max-w-5xl mx-auto relative z-10">
          <div className="text-center mb-10 sm:mb-14">
            <span className="text-[#185FA5] text-[10px] sm:text-xs font-black tracking-[0.2em] uppercase bg-blue-50 border border-blue-200 px-3 py-1 rounded-full inline-block mb-3">
              Ready In Seconds
            </span>
            <h2 className="text-2xl sm:text-5xl font-black text-slate-900 tracking-tight mb-3">
              Choose Your Portal.
            </h2>
            <p className="text-xs sm:text-base text-slate-600 font-medium max-w-xl mx-auto">
              Sign in with Google or email to start conducting or attempting assessments immediately.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
            {/* Soft Frosted Examiner Card */}
            <motion.div
              whileHover={{ y: -6 }}
              transition={{ duration: 0.25 }}
              className="relative overflow-hidden rounded-[28px] sm:rounded-[32px] p-6 sm:p-9 bg-gradient-to-br from-emerald-50/90 via-white/95 to-teal-50/85 backdrop-blur-2xl border border-emerald-200/75 hover:border-emerald-300 shadow-[0_24px_60px_-20px_rgba(16,185,129,0.2)] flex flex-col justify-between transition-all"
            >
              <div className="absolute -top-12 -right-12 w-40 h-40 rounded-full bg-emerald-300/20 blur-2xl pointer-events-none" />
              <div className="relative z-10">
                <div className="flex items-center justify-between gap-3 mb-6">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-100/90 text-emerald-700 border border-emerald-200/80 flex items-center justify-center text-2xl shadow-xs">
                    <i className="ti ti-briefcase"></i>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-white/90 border border-emerald-200/70 text-[10px] font-black uppercase tracking-wider text-emerald-700 shadow-2xs">
                    Teachers & Institutes
                  </span>
                </div>

                <h3 className="text-2xl sm:text-3xl font-black text-slate-900 mb-2.5">
                  Examiner Vault
                </h3>
                <p className="text-slate-600 text-xs sm:text-sm font-medium leading-relaxed mb-5">
                  Create papers with math & diagrams, activate anti-cheat protection, push mocks via Educator Radar, and publish ranks effortlessly.
                </p>

                <div className="flex flex-wrap gap-2 mb-7">
                  {["60s Exam Builder", "Educator Radar", "Cheat Audits"].map((chip) => (
                    <span
                      key={chip}
                      className="px-2.5 py-1 rounded-xl bg-white/85 border border-emerald-100 text-[11px] font-bold text-emerald-800"
                    >
                      {chip}
                    </span>
                  ))}
                </div>
              </div>

              <motion.button
                whileHover={{ scale: 1.015 }}
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={onOpenExaminer}
                className="relative z-10 w-full py-3.5 sm:py-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-black text-sm sm:text-base transition-all flex justify-center items-center gap-2.5 shadow-[0_14px_30px_-8px_rgba(5,150,105,0.45)] cursor-pointer"
              >
                <span>Enter Examiner Vault</span>
                <i className="ti ti-arrow-right text-base"></i>
              </motion.button>
            </motion.div>

            {/* Soft Frosted Student Card */}
            <motion.div
              whileHover={{ y: -6 }}
              transition={{ duration: 0.25 }}
              className="relative overflow-hidden rounded-[28px] sm:rounded-[32px] p-6 sm:p-9 bg-gradient-to-br from-sky-50/90 via-white/95 to-indigo-50/85 backdrop-blur-2xl border border-blue-200/75 hover:border-blue-300 shadow-[0_24px_60px_-20px_rgba(24,95,165,0.2)] flex flex-col justify-between transition-all"
            >
              <div className="absolute -top-12 -right-12 w-40 h-40 rounded-full bg-sky-300/20 blur-2xl pointer-events-none" />
              <div className="relative z-10">
                <div className="flex items-center justify-between gap-3 mb-6">
                  <div className="w-14 h-14 rounded-2xl bg-blue-100/90 text-[#185FA5] border border-blue-200/80 flex items-center justify-center text-2xl shadow-xs">
                    <i className="ti ti-school"></i>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-white/90 border border-blue-200/70 text-[10px] font-black uppercase tracking-wider text-[#185FA5] shadow-2xs">
                    Students & Aspirants
                  </span>
                </div>

                <h3 className="text-2xl sm:text-3xl font-black text-slate-900 mb-2.5">
                  Student Terminal
                </h3>
                <p className="text-slate-600 text-xs sm:text-sm font-medium leading-relaxed mb-5">
                  Attempt live mock exams from your educators, practice daily in AI Arena, and check instant percentile ranks cleanly.
                </p>

                <div className="flex flex-wrap gap-2 mb-7">
                  {["Live Radar Feed", "AI Practice Arena", "Offline Safe"].map((chip) => (
                    <span
                      key={chip}
                      className="px-2.5 py-1 rounded-xl bg-white/85 border border-blue-100 text-[11px] font-bold text-[#185FA5]"
                    >
                      {chip}
                    </span>
                  ))}
                </div>
              </div>

              <div className="relative z-10 flex flex-col sm:flex-row gap-2.5">
                <motion.button
                  whileHover={{ scale: 1.015 }}
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={onOpenStudent}
                  className="flex-1 py-3.5 sm:py-4 bg-[#185FA5] hover:bg-[#0C447C] text-white rounded-2xl font-black text-sm sm:text-base transition-all flex justify-center items-center gap-2.5 shadow-[0_14px_30px_-8px_rgba(24,95,165,0.45)] cursor-pointer"
                >
                  <span>Student Login</span>
                  <i className="ti ti-arrow-right text-base"></i>
                </motion.button>
                <button
                  type="button"
                  disabled
                  title="Guest mode is temporarily locked"
                  className="w-full sm:w-auto px-4 py-3.5 sm:py-4 bg-white/75 border border-slate-200/90 text-slate-400 rounded-2xl font-black text-xs sm:text-sm cursor-not-allowed flex items-center justify-center gap-1.5 select-none"
                >
                  <i className="ti ti-lock"></i>
                  <span>Guest</span>
                  <span className="text-[9px] uppercase font-black bg-slate-100 text-slate-500 px-2 py-0.5 rounded-md">
                    Soon
                  </span>
                </button>
              </div>
            </motion.div>
          </div>
        </div>
      </motion.section>

      {/* ================================================================= */}
      {/* FAQ ACCORDION (#faq)                                              */}
      {/* ================================================================= */}
      <section id="faq" className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 bg-white">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-10 sm:mb-12">
            <span className="text-[#185FA5] text-[10px] sm:text-xs font-black tracking-[0.2em] uppercase bg-blue-50 border border-blue-200 px-3 py-1 rounded-full inline-block mb-3">
              FAQ
            </span>
            <h2 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight mb-2">
              Common Questions, Clear Answers.
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 font-medium">
              Everything educators and students ask before getting started.
            </p>
          </div>

          <div className="space-y-3">
            {FAQS.map((faq, i) => {
              const isOpen = openFaq === i;
              return (
                <div
                  key={faq.q}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 overflow-hidden shadow-xs"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : i)}
                    className="w-full p-4 sm:p-6 text-left flex justify-between items-center gap-4 cursor-pointer"
                  >
                    <span className="font-black text-slate-900 text-xs sm:text-base">
                      {faq.q}
                    </span>
                    <i
                      className={`ti ${isOpen ? "ti-chevron-up" : "ti-chevron-down"} text-slate-500 shrink-0`}
                    ></i>
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.24 }}
                        className="px-4 sm:px-6 pb-4 sm:pb-5 text-xs sm:text-sm text-slate-600 font-medium leading-relaxed border-t border-slate-100 pt-3"
                      >
                        {faq.a}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* ENTERPRISE FOOTER                                                 */}
      {/* ================================================================= */}
      <footer className="bg-[#070B14] pt-14 pb-8 px-4 sm:px-6 lg:px-8 border-t border-slate-800 text-slate-400">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-8 mb-10 sm:mb-12">
            <div className="col-span-2 lg:col-span-1">
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-8 h-8 bg-[#185FA5] text-white rounded-lg flex items-center justify-center font-black text-lg">
                  E
                </div>
                <span className="text-xl font-black text-white">
                  Exami<span className="text-[#38bdf8]">Top</span>
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed font-medium mb-3">
                High-stakes online and offline examination platform engineered for zero-cheating integrity and instant results.
              </p>
              <div className="text-[10px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-800/80 px-2.5 py-1 rounded-full inline-block">
                ● Anti-Cheat Proctoring Ready
              </div>
            </div>

            <div>
              <h4 className="text-white font-black uppercase tracking-widest text-[11px] mb-3">
                Platform
              </h4>
              <ul className="space-y-2 text-xs font-medium">
                <li>
                  <a href="#anti-cheat" className="hover:text-white transition-colors">
                    Anti-Cheat Shield
                  </a>
                </li>
                <li>
                  <a href="#authoring" className="hover:text-white transition-colors">
                    60s Exam Builder
                  </a>
                </li>
                <li>
                  <a href="#sandbox" className="hover:text-white transition-colors">
                    Try Live Terminal
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onOpenOffline}
                    className="hover:text-white transition-colors text-left cursor-pointer"
                  >
                    Offline Mode
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="text-white font-black uppercase tracking-widest text-[11px] mb-3">
                Policies
              </h4>
              <ul className="space-y-2 text-xs font-medium">
                <li>
                  <a href="/privacy" className="hover:text-white transition-colors">
                    Privacy Policy
                  </a>
                </li>
                <li>
                  <a href="/terms" className="hover:text-white transition-colors">
                    Terms of Service
                  </a>
                </li>
                <li>
                  <a href="/refund" className="hover:text-white transition-colors">
                    Refund Policy
                  </a>
                </li>
                <li>
                  <a href="/contact" className="hover:text-white transition-colors">
                    Contact Support
                  </a>
                </li>
              </ul>
            </div>

            <div className="col-span-2 lg:col-span-1">
              <h4 className="text-white font-black uppercase tracking-widest text-[11px] mb-3">
                Support
              </h4>
              <div className="text-xs space-y-1.5">
                <div className="text-slate-300">support.examitop@gmail.com</div>
                <div className="text-slate-500">ExamiTop &bull; Uttar Pradesh, India</div>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-800 pt-6 text-center sm:text-left text-[11px] font-mono text-slate-500">
            &copy; {CURRENT_YEAR} EXAMITOP. BUILT FOR TRUSTED EXAMINATIONS.
          </div>
        </div>
      </footer>

      {/* ================================================================= */}
      {/* OFFLINE EXECUTION MODAL                                           */}
      {/* ================================================================= */}
      <AnimatePresence>
        {showOfflineModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] flex items-center justify-center px-4 bg-slate-900/70 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.94, y: 15 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.94, opacity: 0 }}
              className="bg-white border-2 border-slate-200 rounded-3xl w-full max-w-md shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                <span className="text-xs font-black text-slate-600 flex items-center gap-1.5 uppercase tracking-wider">
                  <i className="ti ti-server-off text-[#854F0B]"></i> Offline Exam Mode
                </span>
                <button
                  type="button"
                  onClick={onCloseOffline}
                  className="w-7 h-7 flex items-center justify-center rounded-full bg-slate-200 text-slate-600 hover:bg-slate-300 transition-colors cursor-pointer"
                >
                  <i className="ti ti-x text-sm"></i>
                </button>
              </div>

              <div className="p-6">
                <p className="text-xs text-amber-900 font-medium bg-amber-50 p-3 rounded-xl border border-amber-200 mb-4 leading-relaxed">
                  Papers and responses stay safely stored inside this device&apos;s local memory — zero active internet needed.
                </p>

                <div className="space-y-2.5">
                  {[
                    {
                      label: "Create Offline Exam",
                      sub: "Author tests locally",
                      route: "/create",
                      icon: "ti-pencil",
                      col: "text-[#185FA5] bg-blue-50",
                    },
                    {
                      label: "Open Student Terminal",
                      sub: "Attempt saved offline paper",
                      route: "/student",
                      icon: "ti-school",
                      col: "text-emerald-700 bg-emerald-50",
                    },
                    {
                      label: "Open Offline Vault",
                      sub: "Manage local exam records",
                      route: "/tests",
                      icon: "ti-database",
                      col: "text-amber-700 bg-amber-50",
                    },
                  ].map((btn) => (
                    <button
                      key={btn.route}
                      type="button"
                      onClick={() => onSelectOfflineRoute(btn.route)}
                      className="w-full p-3.5 rounded-2xl bg-white hover:bg-slate-50 border-2 border-slate-200 text-left transition-all flex items-center gap-3.5 shadow-xs cursor-pointer"
                    >
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg ${btn.col}`}>
                        <i className={`ti ${btn.icon}`}></i>
                      </div>
                      <div>
                        <span className="font-black text-sm text-slate-900 block leading-tight">
                          {btn.label}
                        </span>
                        <span className="text-[10px] text-slate-400 font-bold">
                          {btn.sub}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
