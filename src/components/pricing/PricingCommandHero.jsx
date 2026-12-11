// src/components/pricing/PricingCommandHero.jsx
"use client";
import { motion } from "framer-motion";

export default function PricingCommandHero({
  tokenState,
  activeView,
  logsCount,
  isSyncing,
  recoveredNotice,
  onSelectView,
  onSyncBilling,
  onGoVault,
}) {
  const expiryLabel = tokenState?.unlimitedExpiryDate
    ? new Date(tokenState.unlimitedExpiryDate).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : null;

  return (
    <div className="mb-6 sm:mb-8">
      {/* Cobalt Gradient Hero Band */}
      <div className="bg-gradient-to-br from-[#185FA5] via-[#124B85] to-[#0A2E5C] pt-10 sm:pt-14 pb-24 sm:pb-28 px-4 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-10 pointer-events-none"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(255,255,255,0.6) 1px, transparent 0)",
            backgroundSize: "26px 26px",
          }}
        />
        <div className="w-80 h-80 bg-cyan-400/20 rounded-full absolute -top-20 -right-20 blur-3xl pointer-events-none" />
        <div className="w-72 h-72 bg-indigo-500/20 rounded-full absolute -bottom-12 left-8 blur-3xl pointer-events-none" />

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="max-w-4xl mx-auto text-center relative z-10"
        >
          <div className="w-14 h-14 sm:w-16 sm:h-16 bg-white/10 backdrop-blur-md rounded-2xl border border-white/20 flex items-center justify-center text-3xl sm:text-4xl text-[#FAC775] shadow-lg mx-auto mb-4">
            <i className="ti ti-crown"></i>
          </div>
          <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight mb-2">
            Examiner Billing, Plans &amp; Receipts
          </h1>
          <p className="text-xs sm:text-base text-blue-100 font-medium max-w-2xl mx-auto m-0 leading-relaxed">
            Transparent token buckets, lifetime Premium exam credits, 30-day
            Monthly PRO, and instant verified PDF receipts.
          </p>
        </motion.div>
      </div>

      {/* Floating Balance & Action Telemetry Card */}
      <div className="max-w-5xl mx-auto px-3.5 sm:px-6 -mt-16 relative z-20 space-y-4">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.06, duration: 0.25 }}
          className="bg-white rounded-2xl sm:rounded-3xl shadow-xl border border-slate-200/90 p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1.5">
              <span className="text-[11px] font-extrabold text-slate-400 uppercase tracking-widest">
                Live Account Balance
              </span>
              {tokenState?.unlimitedExpired && !tokenState?.isUnlimited && (
                <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-extrabold">
                  Monthly PRO Expired
                </span>
              )}
            </div>

            {tokenState?.isUnlimited ? (
              <div className="space-y-1">
                <div className="text-xl sm:text-2xl font-black text-amber-600 flex items-center gap-2 flex-wrap">
                  <i className="ti ti-crown text-2xl sm:text-3xl"></i>
                  <span>PRO UNLIMITED ACTIVE</span>
                  {tokenState.daysRemaining > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-200 text-amber-800 text-[11px] font-black">
                      {tokenState.daysRemaining}d left
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 font-medium m-0">
                  Unlimited exam creation &amp; unlimited student intakes
                  {expiryLabel ? ` until ${expiryLabel}` : ""}.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="text-2xl sm:text-3xl font-black text-slate-900 flex items-baseline gap-2">
                  <span>{tokenState?.totalTokens ?? 0}</span>
                  <span className="text-xs sm:text-sm font-bold text-slate-500">
                    Total Available Tokens
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap text-[11px] font-black">
                  <span className="inline-flex items-center gap-1.5 bg-slate-100 text-slate-700 px-2.5 py-1 rounded-lg border border-slate-200">
                    <i className="ti ti-gift text-slate-500"></i>
                    Free: {tokenState?.freeTokens ?? 0}
                    <span className="text-[10px] font-semibold text-slate-500">
                      (Max 10 students/test)
                    </span>
                  </span>

                  <span className="inline-flex items-center gap-1.5 bg-blue-50 text-blue-700 px-2.5 py-1 rounded-lg border border-blue-200">
                    <i className="ti ti-diamond text-blue-600"></i>
                    Premium: {tokenState?.premiumTokens ?? 0}
                    <span className="text-[10px] font-semibold text-blue-600">
                      (Unlimited students)
                    </span>
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={onSyncBilling}
              disabled={isSyncing}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 disabled:opacity-60"
            >
              <i className={`ti ti-refresh text-sm ${isSyncing ? "animate-spin text-blue-600" : ""}`}></i>
              <span>{isSyncing ? "Syncing..." : "Sync Payment"}</span>
            </button>

            <button
              type="button"
              onClick={onGoVault}
              className="flex-1 sm:flex-initial min-h-[42px] px-5 py-2 bg-[#185FA5] hover:bg-[#134d87] text-white font-bold text-xs sm:text-sm rounded-xl shadow-md transition-all active:scale-95 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <i className="ti ti-database text-base"></i>
              <span>Test Vault</span>
            </button>
          </div>
        </motion.div>

        {recoveredNotice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2 shadow-sm">
            <i className="ti ti-circle-check text-base shrink-0"></i>
            <span>{recoveredNotice}</span>
          </div>
        )}

        {/* Framer Motion View Switcher (Plans vs Billing Logs & Receipts) */}
        <div className="flex justify-center">
          <div className="inline-flex p-1.5 rounded-2xl bg-white border border-slate-200 shadow-sm w-full sm:w-auto">
            {[
              { id: "plans", label: "Upgrade Plans", icon: "ti-crown", count: null },
              { id: "logs", label: "Receipts & Logs", icon: "ti-receipt", count: logsCount },
            ].map((tab) => {
              const active = activeView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectView(tab.id)}
                  className={`relative z-10 flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 sm:px-6 py-2.5 rounded-xl text-xs sm:text-sm font-black transition-colors cursor-pointer ${
                    active ? "text-white" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="pricingViewPill"
                      transition={{ type: "spring", stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-xl bg-[#185FA5] shadow-md -z-10"
                    />
                  )}
                  <i className={`ti ${tab.icon} text-base`}></i>
                  <span>{tab.label}</span>
                  {tab.count !== null && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-slate-100 text-slate-700 border border-slate-200"
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
