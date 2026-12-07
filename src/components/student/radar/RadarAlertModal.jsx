// src/components/student/radar/RadarAlertModal.jsx
"use client";
import { useState, useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";

const ALERT_TONE_MAP = {
  error: {
    box: "bg-rose-50 text-rose-600 border border-rose-200",
    icon: "ti-alert-circle",
  },
  success: {
    box: "bg-emerald-50 text-emerald-600 border border-emerald-200",
    icon: "ti-circle-check",
  },
  warning: {
    box: "bg-amber-50 text-amber-600 border border-amber-200",
    icon: "ti-alert-triangle",
  },
  info: {
    box: "bg-blue-50 text-blue-600 border border-blue-200",
    icon: "ti-info-circle",
  },
};

function RadarModalInner({ sysAlert, onClose }) {
  const [reasonText, setReasonText] = useState("");
  const tone = ALERT_TONE_MAP[sysAlert?.type] || ALERT_TONE_MAP.info;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 6 }}
        transition={{ type: "spring", stiffness: 380, damping: 28 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        className="bg-white rounded-2xl max-w-sm w-full p-5 sm:p-6 shadow-2xl border border-slate-200 text-center"
      >
        <div
          className={`w-12 h-12 rounded-2xl flex items-center justify-center text-2xl mx-auto mb-3.5 ${tone.box}`}
        >
          <i className={`ti ${tone.icon}`}></i>
        </div>

        <h3 className="text-base font-black text-slate-900 mb-1.5 leading-tight">
          {sysAlert.title}
        </h3>
        <p className="text-xs text-slate-600 leading-relaxed mb-4 m-0">
          {sysAlert.msg}
        </p>

        {sysAlert.allowReason && (
          <div className="mb-4 text-left">
            <label
              htmlFor="radar-disconnect-reason"
              className="block text-[11px] font-bold text-slate-700 mb-1"
            >
              Reason / Clarification for Admin (Optional)
            </label>
            <textarea
              id="radar-disconnect-reason"
              rows={2}
              maxLength={240}
              value={reasonText}
              onChange={(e) => setReasonText(e.target.value)}
              placeholder={
                sysAlert.reasonPlaceholder ||
                "e.g. Batch completed or joined another educator"
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 outline-none focus:border-indigo-400 focus:bg-white resize-none"
            />
          </div>
        )}

        {typeof sysAlert.onConfirm === "function" ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-all cursor-pointer"
            >
              {sysAlert.cancelLabel || "Cancel"}
            </button>
            <button
              type="button"
              onClick={() => {
                const cb = sysAlert.onConfirm;
                const cleanReason = reasonText.trim();
                onClose();
                cb(cleanReason);
              }}
              className={`flex-1 py-2.5 rounded-xl text-white font-bold text-xs shadow-sm transition-all active:scale-95 cursor-pointer ${
                sysAlert.confirmTone === "amber"
                  ? "bg-amber-600 hover:bg-amber-700"
                  : "bg-rose-600 hover:bg-rose-700"
              }`}
            >
              {sysAlert.confirmLabel || "Confirm"}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-sm transition-all active:scale-95 cursor-pointer"
          >
            Got it
          </button>
        )}
      </motion.div>
    </motion.div>
  );
}

export default function RadarAlertModal({ sysAlert, onClose }) {
  useEffect(() => {
    if (!sysAlert) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sysAlert, onClose]);

  return (
    <AnimatePresence>
      {sysAlert && (
        <RadarModalInner
          key={sysAlert.id || sysAlert.title || "modal"}
          sysAlert={sysAlert}
          onClose={onClose}
        />
      )}
    </AnimatePresence>
  );
}
