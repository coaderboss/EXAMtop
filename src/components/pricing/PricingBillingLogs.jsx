// src/components/pricing/PricingBillingLogs.jsx
"use client";
import { useState, useMemo } from "react";
import { motion } from "framer-motion";
import { downloadPaymentReceiptPdf } from "../../lib/receiptPdf";

export default function PricingBillingLogs({
  logs = [],
  profileMeta = {},
  loadingLogs,
  isSyncing,
  onSyncBilling,
  onJumpPlans,
}) {
  const [filter, setFilter] = useState("all"); // 'all' | 'razorpay' | 'admin'
  const [copiedId, setCopiedId] = useState(null);

  const filteredLogs = useMemo(() => {
    if (filter === "all") return logs;
    if (filter === "razorpay") {
      return logs.filter(
        (l) => !String(l.source || "").toLowerCase().includes("admin"),
      );
    }
    return logs.filter((l) =>
      String(l.source || "").toLowerCase().includes("admin"),
    );
  }, [logs, filter]);

  const totalSpent = useMemo(() => {
    return logs.reduce((acc, item) => {
      const isAdmin = String(item.source || "").toLowerCase().includes("admin");
      return isAdmin ? acc : acc + (Number(item.amount) || 0);
    }, 0);
  }, [logs]);

  const handleCopyTx = async (txId) => {
    if (!txId || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(txId);
      setCopiedId(txId);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard denial
    }
  };

  return (
    <motion.div
      key="pricing-logs-view"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-7 shadow-sm space-y-5"
    >
      {/* Ledger Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-base sm:text-xl font-black text-slate-900 m-0 flex items-center gap-2">
            <i className="ti ti-receipt text-[#185FA5] text-xl"></i>
            <span>Payment Logs &amp; Official Receipts</span>
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-0.5 m-0">
            {logs.length} transaction{logs.length !== 1 ? "s" : ""} recorded
            {totalSpent > 0 ? ` • ₹${totalSpent} gateway spend` : ""}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200 self-start sm:self-auto">
          {[
            { id: "all", label: "All" },
            { id: "razorpay", label: "Razorpay" },
            { id: "admin", label: "Admin" },
          ].map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`relative z-10 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                  active ? "text-slate-900" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="billingLogFilterPill"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className="absolute inset-0 bg-white rounded-lg shadow-sm -z-10"
                  />
                )}
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Ledger Body */}
      {loadingLogs ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-24 rounded-2xl bg-slate-100"></div>
          ))}
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-[#185FA5] border border-blue-100 flex items-center justify-center text-2xl mx-auto">
            <i className="ti ti-file-invoice"></i>
          </div>
          <h3 className="text-sm sm:text-base font-black text-slate-800 m-0">
            No Payment Receipts Found
          </h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto m-0 leading-relaxed">
            Once you purchase a token pack or 1-Month PRO plan, your verified
            receipts, token bucket logs, and PDF invoices appear here
            automatically.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={onSyncBilling}
              disabled={isSyncing}
              className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              {isSyncing ? "Checking..." : "Sync Pending UPI / Card"}
            </button>
            <button
              type="button"
              onClick={onJumpPlans}
              className="px-4 py-2 rounded-xl bg-[#185FA5] text-white text-xs font-bold hover:bg-[#134d87] cursor-pointer"
            >
              Browse Pro Plans
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredLogs.map((log) => {
            const parsedDate = log.date ? new Date(log.date) : null;
            const dateStr =
              parsedDate && !Number.isNaN(parsedDate.getTime())
                ? parsedDate.toLocaleString("en-IN", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "Recorded";
            const isSub =
              log.tokenBucket === "subscription" || log.type === "Subscription";
            const isAdminSrc = String(log.source || "")
              .toLowerCase()
              .includes("admin");

            return (
              <div
                key={log.id}
                className="p-4 rounded-2xl border border-slate-200/90 bg-slate-50/40 hover:bg-white hover:border-blue-200 transition-all flex flex-col md:flex-row md:items-center justify-between gap-3.5"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-black text-slate-900">
                      {log.plan}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {log.status || "Paid"}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                        isAdminSrc
                          ? "bg-purple-50 text-purple-700 border-purple-200"
                          : "bg-blue-50 text-blue-700 border-blue-200"
                      }`}
                    >
                      {log.source}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5 flex-wrap text-[11px] font-medium text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <i className="ti ti-calendar text-slate-400"></i>
                      {dateStr}
                    </span>
                    <span className="font-mono text-slate-500">
                      Receipt: <strong className="text-slate-700">{log.receiptNo}</strong>
                    </span>
                    {log.txId && (
                      <button
                        type="button"
                        onClick={() => handleCopyTx(log.txId)}
                        className="font-mono text-[11px] text-[#185FA5] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        title="Copy Transaction ID"
                      >
                        <span>ID: {log.txId}</span>
                        <i
                          className={`ti ${
                            copiedId === log.txId ? "ti-check text-emerald-600" : "ti-copy"
                          } text-xs`}
                        ></i>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap text-[11px]">
                    <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 font-bold text-slate-700">
                      {isSub
                        ? "30-Day Unlimited PRO"
                        : `+${log.tokensAdded} Premium Tokens`}
                    </span>
                    {log.balanceAfter !== null && (
                      <span className="text-slate-500 font-semibold">
                        Balance after: Free {log.freeAfter ?? "-"} · Premium{" "}
                        {log.premiumAfter ?? "-"} (Total {log.balanceAfter})
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between md:justify-end gap-3 pt-2.5 md:pt-0 border-t md:border-t-0 border-slate-200/70 shrink-0">
                  <div className="text-left md:text-right">
                    <div className="text-base sm:text-lg font-black text-slate-900">
                      ₹{log.amount}
                    </div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      {log.currency || "INR"}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => downloadPaymentReceiptPdf(log, profileMeta)}
                    className="min-h-[38px] px-3.5 py-2 rounded-xl bg-white hover:bg-blue-50 text-[#185FA5] border border-blue-200 font-bold text-xs inline-flex items-center gap-1.5 shadow-sm transition-all active:scale-95 cursor-pointer"
                  >
                    <i className="ti ti-file-download text-sm"></i>
                    <span>PDF Receipt</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}
