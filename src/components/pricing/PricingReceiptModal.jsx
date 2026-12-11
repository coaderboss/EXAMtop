// src/components/pricing/PricingReceiptModal.jsx
"use client";
import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { downloadPaymentReceiptPdf } from "../../lib/receiptPdf";

export default function PricingReceiptModal({
  sysAlert,
  profileMeta,
  canCloseModal,
  onViewLogs,
  onClose,
}) {
  useEffect(() => {
    if (!sysAlert) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape" && canCloseModal) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sysAlert, canCloseModal, onClose]);

  const receipt = sysAlert?.receiptData || null;

  return (
    <AnimatePresence>
      {sysAlert && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={(e) => {
            if (canCloseModal && e.target === e.currentTarget) {
              onClose();
            }
          }}
          className="fixed inset-0 flex items-center justify-center p-4 z-[99999] bg-slate-900/60 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.93, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            role="dialog"
            aria-modal="true"
            className="bg-white w-full max-w-md rounded-3xl p-6 sm:p-7 text-center shadow-2xl border border-slate-100"
          >
            <div
              className={`w-16 h-16 rounded-2xl flex items-center justify-center text-3xl mx-auto mb-4 shadow-sm ${
                sysAlert.type === "success"
                  ? "bg-emerald-50 text-emerald-600 border border-emerald-200"
                  : sysAlert.type === "error"
                    ? "bg-rose-50 text-rose-600 border border-rose-200"
                    : "bg-amber-50 text-amber-600 border border-amber-200"
              }`}
            >
              <i
                className={`ti ${
                  sysAlert.type === "success"
                    ? "ti-circle-check"
                    : sysAlert.type === "error"
                      ? "ti-alert-circle"
                      : "ti-alert-triangle"
                }`}
              ></i>
            </div>

            <h3 className="text-xl font-black text-slate-900 mb-1.5 tracking-tight">
              {sysAlert.title}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 mb-5 font-medium leading-relaxed">
              {sysAlert.msg}
            </p>

            {receipt && (
              <div className="mb-5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-left text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">Receipt No:</span>
                  <span className="font-mono font-bold text-slate-800">
                    {receipt.receiptNo || receipt.txId}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">Plan:</span>
                  <span className="font-bold text-slate-900">{receipt.plan}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">Amount Paid:</span>
                  <span className="font-black text-emerald-700">
                    ₹{receipt.amount} INR
                  </span>
                </div>
                {receipt.balanceAfter !== null && receipt.balanceAfter !== undefined && (
                  <div className="flex justify-between pt-1 border-t border-slate-200">
                    <span className="text-slate-500 font-semibold">New Balance:</span>
                    <span className="font-bold text-[#185FA5]">
                      Free {receipt.freeAfter ?? 0} · Premium{" "}
                      {receipt.premiumAfter ?? 0}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col gap-2.5">
              {sysAlert.type === "success" && receipt && (
                <button
                  type="button"
                  onClick={() => downloadPaymentReceiptPdf(receipt, profileMeta)}
                  className="w-full py-3 text-[#185FA5] font-black text-xs sm:text-sm rounded-xl border-2 border-[#185FA5] hover:bg-blue-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <i className="ti ti-file-download text-lg"></i>
                  <span>Download PDF Receipt</span>
                </button>
              )}

              {sysAlert.type === "success" && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onViewLogs?.();
                  }}
                  className="w-full py-2.5 text-slate-700 bg-slate-100 hover:bg-slate-200 font-bold text-xs rounded-xl transition-colors cursor-pointer"
                >
                  View in Payment Logs
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (sysAlert.action) sysAlert.action();
                  onClose();
                }}
                className={`w-full py-3.5 text-white font-black text-xs sm:text-sm rounded-xl transition-all active:scale-95 shadow-md cursor-pointer ${
                  sysAlert.type === "success"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : sysAlert.type === "error"
                      ? "bg-rose-600 hover:bg-rose-700"
                      : "bg-[#185FA5] hover:bg-[#134d87]"
                }`}
              >
                {sysAlert.type === "success" ? "Continue to Vault" : "Acknowledge"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
