// src/components/landing/LandingNavbar.jsx
"use client";
import { useState, useEffect } from "react";
import { motion, useScroll, useSpring } from "framer-motion";
import { NAV_SECTIONS } from "./LandingData";

export default function LandingNavbar({ onOpenOffline }) {
  const [activeId, setActiveId] = useState("hero");
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 28,
    restDelta: 0.001,
  });

  useEffect(() => {
    const ids = NAV_SECTIONS.map((s) => s.id);
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter(Boolean);
    if (elements.length === 0) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveId(entry.target.id);
          }
        }
      },
      { rootMargin: "-35% 0px -50% 0px", threshold: 0.01 },
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const scrollToSection = (id) => {
    setActiveId(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <>
      {/* Top Hairline Scroll Progress Bar */}
      <motion.div
        style={{ scaleX }}
        className="fixed top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-[#185FA5] via-sky-400 to-emerald-500 origin-left z-[120] pointer-events-none"
      />

      {/* DESKTOP / TABLET FLOATING GLASS TOP BAR */}
      <div className="hidden md:block sticky top-2.5 z-[90] px-6 pointer-events-none">
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-5xl mx-auto pointer-events-auto rounded-2xl bg-white/75 backdrop-blur-2xl border border-white/90 shadow-[0_14px_40px_-12px_rgba(15,23,42,0.16)] px-3.5 py-2 flex items-center justify-between gap-3"
        >
          <nav aria-label="Page sections" className="flex items-center gap-1 flex-1">
            {NAV_SECTIONS.map((sec) => {
              const isActive = activeId === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => scrollToSection(sec.id)}
                  className={`relative px-3 py-1.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    isActive ? "text-[#185FA5]" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="desktopNavPill"
                      transition={{ type: "spring", stiffness: 380, damping: 32 }}
                      className="absolute inset-0 bg-blue-50/95 border border-blue-200/70 rounded-xl -z-10"
                    />
                  )}
                  {sec.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={onOpenOffline}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50/90 hover:bg-amber-100 text-amber-800 border border-amber-200/80 text-[11px] font-black transition-colors cursor-pointer"
            >
              <i className="ti ti-wifi-off text-xs"></i>
              <span>Offline</span>
            </motion.button>
            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={() => scrollToSection("portals")}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#185FA5] hover:bg-[#0C447C] text-white text-xs font-black shadow-sm shadow-[#185FA5]/25 transition-colors cursor-pointer"
            >
              <span>Get Started</span>
              <i className="ti ti-arrow-right text-xs"></i>
            </motion.button>
          </div>
        </motion.div>
      </div>
    </>
  );
}
