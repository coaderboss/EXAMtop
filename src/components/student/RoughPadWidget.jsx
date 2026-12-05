// src/components/student/RoughPadWidget.jsx
"use client";
import { memo, useState } from "react";

/**
 * Header-docked Scratchpad Drawer (Desktop) / Sheet (Mobile).
 * Uses ExamiTop Ocean-Blue & Porcelain surfaces without overlapping page controls.
 */
const RoughPadWidget = memo(function RoughPadWidget({ isOpen, onClose }) {
  const [roughText, setRoughText] = useState("");

  if (!isOpen) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-[990] bg-slate-900/20 backdrop-blur-[2px] lg:hidden animate-[fadeIn_0.15s_ease]"
        onClick={onClose}
      ></div>

      <div
        className="fixed bottom-0 left-0 right-0 lg:left-auto lg:bottom-20 lg:right-6 z-[995] w-full lg:w-[370px] h-[56vh] lg:h-[390px] bg-[#FCFDFE] border border-[#CBD5E1] rounded-t-3xl lg:rounded-2xl shadow-[0_20px_50px_-12px_rgba(15,23,42,0.18)] flex flex-col overflow-hidden animate-[fadeIn_0.15s_ease]"
        role="dialog"
        aria-label="Scratchpad"
      >
        <div className="px-4 py-3 bg-[#EFF3F8] border-b border-[#CBD5E1] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-[#E8F1FA] border border-[#B6D2EE] text-[#185FA5] flex items-center justify-center text-sm">
              <i className="ti ti-notebook"></i>
            </span>
            <div>
              <div className="text-xs font-extrabold text-slate-900 tracking-wide uppercase">
                Rough Sheet
              </div>
              <div className="text-[10.5px] font-semibold text-slate-500">
                Local scratchpad (not evaluated)
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {roughText.length > 0 && (
              <button
                type="button"
                onClick={() => setRoughText("")}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-600 hover:text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition-colors cursor-pointer"
                title="Clear Scratchpad"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Rough Sheet"
              className="w-8 h-8 rounded-xl bg-[#FCFDFE] hover:bg-slate-200/70 text-slate-600 border border-[#CBD5E1] flex items-center justify-center transition-colors cursor-pointer"
            >
              <i className="ti ti-x text-base"></i>
            </button>
          </div>
        </div>

        <textarea
          value={roughText}
          onChange={(e) => setRoughText(e.target.value)}
          className="flex-1 w-full bg-[#FCFDFE] text-[#0F172A] p-4 text-[14.5px] font-medium leading-relaxed outline-none resize-none placeholder:text-slate-400 custom-scrollbar"
          placeholder="Work out equations, rough values, or formulas here..."
        />
      </div>
    </>
  );
});

RoughPadWidget.displayName = "RoughPadWidget";
export default RoughPadWidget;
