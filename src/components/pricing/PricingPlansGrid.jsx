// src/components/pricing/PricingPlansGrid.jsx
"use client";
import { motion } from "framer-motion";
import { PRICING_PLANS, FREE_TIER_MAX_STUDENTS } from "../../lib/billingEngine";

export default function PricingPlansGrid({
  isProcessingPayment,
  onSelectPlan,
}) {
  const starter = PRICING_PLANS.starter_pack;
  const growth = PRICING_PLANS.growth_pack;
  const pro = PRICING_PLANS.unlimited_vip;

  return (
    <motion.div
      key="pricing-plans-view"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="space-y-8"
    >
      {/* Zero-Split Premium Bucket Guarantee Banner */}
      <div className="p-3.5 sm:p-4 rounded-2xl bg-blue-50/80 border border-blue-200/80 flex items-start sm:items-center gap-3 text-xs text-blue-900 max-w-4xl mx-auto">
        <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
          <i className="ti ti-shield-check text-base"></i>
        </div>
        <p className="m-0 font-medium leading-relaxed">
          <strong className="font-black">100% Premium Bucket Guarantee:</strong>{" "}
          Even at a <strong className="font-bold">0 token</strong> balance, every
          purchased token pack credits strictly into{" "}
          <strong className="font-bold">Premium Tokens</strong> (never split
          into Free tokens), unlocking unlimited students per exam. Free welcome
          tokens remain capped at {FREE_TIER_MAX_STUDENTS} students per test.
        </p>
      </div>

      {/* 3 Plan Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6 items-stretch">
        {/* Starter Pack */}
        <motion.div
          whileHover={{ y: -4 }}
          transition={{ type: "spring", stiffness: 300, damping: 24 }}
          className="bg-white border-2 border-slate-200 hover:border-blue-400 rounded-3xl p-6 sm:p-7 flex flex-col shadow-sm hover:shadow-xl transition-colors"
        >
          <div className="w-12 h-12 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-600 text-2xl mb-4 border border-slate-100">
            <i className="ti ti-rocket"></i>
          </div>
          <div className="text-xs font-black text-slate-400 uppercase tracking-widest mb-1.5">
            {starter.name}
          </div>
          <div className="flex items-end gap-1.5 mb-2">
            <span className="text-4xl sm:text-5xl font-black text-slate-900 leading-none">
              ₹{starter.amountInr}
            </span>
            <span className="text-xs font-bold text-slate-400 mb-1">
              / One-time
            </span>
          </div>
          <p className="text-slate-500 text-xs sm:text-sm font-medium mb-5">
            Ideal for individual teachers running small batches.
          </p>

          <div className="bg-slate-50 rounded-2xl p-4 mb-6 border border-slate-100 space-y-2.5">
            <div className="text-base font-black text-blue-700 flex items-center gap-2">
              <i className="ti ti-coin"></i> +{starter.tokens} Premium Tokens
            </div>
            <ul className="text-xs sm:text-sm text-slate-600 font-medium space-y-2 m-0 pl-0 list-none">
              <li className="flex items-center gap-2">
                <i className="ti ti-check text-blue-600 font-black"></i>
                Publish {starter.tokens} Premium Exams
              </li>
              <li className="flex items-center gap-2">
                <i className="ti ti-check text-blue-600 font-black"></i>
                Unlimited Students Per Exam
              </li>
              <li className="flex items-center gap-2">
                <i className="ti ti-check text-blue-600 font-black"></i>
                Lifetime Token Validity
              </li>
            </ul>
          </div>

          <button
            type="button"
            disabled={isProcessingPayment}
            onClick={() => onSelectPlan(starter)}
            className="w-full min-h-[46px] mt-auto py-3 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-800 font-black text-sm rounded-xl transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            Select Starter
          </button>
        </motion.div>

        {/* Growth Pack */}
        <motion.div
          whileHover={{ y: -4 }}
          transition={{ type: "spring", stiffness: 300, damping: 24 }}
          className="bg-white border-2 border-[#185FA5] rounded-3xl p-6 sm:p-7 flex flex-col relative shadow-lg"
        >
          <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-[#185FA5] text-white text-[10px] font-black uppercase tracking-widest px-3.5 py-1 rounded-full shadow-md whitespace-nowrap">
            Most Popular
          </span>
          <div className="w-12 h-12 bg-blue-50 rounded-2xl flex items-center justify-center text-[#185FA5] text-2xl mb-4 border border-blue-100">
            <i className="ti ti-flame"></i>
          </div>
          <div className="text-xs font-black text-blue-600 uppercase tracking-widest mb-1.5">
            {growth.name}
          </div>
          <div className="flex items-end gap-1.5 mb-2">
            <span className="text-4xl sm:text-5xl font-black text-[#185FA5] leading-none">
              ₹{growth.amountInr}
            </span>
            <span className="text-xs font-bold text-blue-400 mb-1">
              / One-time
            </span>
          </div>
          <p className="text-slate-500 text-xs sm:text-sm font-medium mb-5">
            Best per-exam value for coaching centers and regular test series.
          </p>

          <div className="bg-blue-50/60 rounded-2xl p-4 mb-6 border border-blue-100 space-y-2.5">
            <div className="text-base font-black text-emerald-700 flex items-center gap-2">
              <i className="ti ti-coins"></i> +{growth.tokens} Premium Tokens
            </div>
            <ul className="text-xs sm:text-sm text-slate-700 font-medium space-y-2 m-0 pl-0 list-none">
              <li className="flex items-center gap-2">
                <i className="ti ti-check text-[#185FA5] font-black"></i>
                Publish {growth.tokens} Premium Exams
              </li>
              <li className="flex items-center gap-2">
                <i className="ti ti-check text-[#185FA5] font-black"></i>
                Unlimited Student Intakes
              </li>
              <li className="flex items-center gap-2">
                <i className="ti ti-check text-[#185FA5] font-black"></i>
                Never Expires • Full Analytics
              </li>
            </ul>
          </div>

          <button
            type="button"
            disabled={isProcessingPayment}
            onClick={() => onSelectPlan(growth)}
            className="w-full min-h-[46px] mt-auto py-3 bg-[#185FA5] hover:bg-[#0A2E5C] text-white font-black text-sm rounded-xl shadow-md transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>Select Growth</span>
            <i className="ti ti-arrow-right"></i>
          </button>
        </motion.div>

        {/* 1 Month Unlimited PRO */}
        <motion.div
          whileHover={{ y: -4 }}
          transition={{ type: "spring", stiffness: 300, damping: 24 }}
          className="bg-gradient-to-b from-[#111827] to-[#020617] border-2 border-slate-800 hover:border-[#D4AF37] rounded-3xl p-6 sm:p-7 flex flex-col relative overflow-hidden shadow-xl transition-colors"
        >
          <div className="absolute top-0 right-0 w-36 h-36 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />
          <div className="w-12 h-12 bg-slate-800 rounded-2xl flex items-center justify-center text-[#D4AF37] text-2xl mb-4 border border-slate-700 relative z-10">
            <i className="ti ti-infinity"></i>
          </div>
          <div className="text-xs font-black text-[#D4AF37] uppercase tracking-widest mb-1.5 relative z-10 flex items-center justify-between gap-2">
            <span>Monthly PRO</span>
            <span className="bg-rose-500 text-white text-[9px] px-2 py-0.5 rounded-full font-black">
              30 DAYS
            </span>
          </div>
          <div className="flex items-end gap-1.5 mb-2 relative z-10">
            <span className="text-4xl sm:text-5xl font-black text-white leading-none">
              ₹{pro.amountInr}
            </span>
            <span className="text-xs font-bold text-slate-400 mb-1">
              / Month
            </span>
          </div>
          <p className="text-slate-400 text-xs sm:text-sm font-medium mb-5 relative z-10">
            Unrestricted test creation &amp; removes the 10-student cap across
            every test for 30 days.
          </p>

          <div className="bg-slate-800/60 rounded-2xl p-4 mb-6 border border-slate-700 relative z-10 space-y-2.5">
            <div className="text-base font-black text-[#D4AF37] flex items-center gap-2">
              <i className="ti ti-calendar-star"></i> 1 Month Unlimited
            </div>
            <ul className="text-xs sm:text-sm text-slate-300 font-medium space-y-2 m-0 pl-0 list-none">
              <li className="flex items-center gap-2">
                <i className="ti ti-check text-[#D4AF37] font-black"></i>
                Infinite Exam Publishing
              </li>
              <li className="flex items-center gap-2">
                <i className="ti ti-check text-[#D4AF37] font-black"></i>
                Unlocks All Free-Tier Tests Too
              </li>
              <li className="flex items-center gap-2">
                <i className="ti ti-check text-[#D4AF37] font-black"></i>
                Extends +30 Days on Renewal
              </li>
            </ul>
          </div>

          <button
            type="button"
            disabled={isProcessingPayment}
            onClick={() => onSelectPlan(pro)}
            className="w-full min-h-[46px] mt-auto py-3 bg-[#D4AF37] hover:bg-[#e3be45] text-slate-950 font-black text-sm rounded-xl transition-all active:scale-95 disabled:opacity-50 relative z-10 cursor-pointer"
          >
            Activate 1-Month PRO
          </button>
        </motion.div>
      </div>

      {/* Responsive Comparison: Cards on Mobile, Matrix on Desktop */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-8 shadow-sm">
        <div className="text-center mb-6">
          <h2 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight mb-1">
            Compare Plans &amp; Capacity Rules
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 font-medium m-0">
            Free welcome exams allow up to 10 students; Premium tokens and
            1-Month PRO lift limits completely.
          </p>
        </div>

        {/* Mobile Stacked Comparison (< md) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:hidden">
          {[
            {
              title: "Welcome (Free)",
              tokens: "3 Free Tokens",
              students: "Max 10 Students / Exam",
              validity: "Lifetime",
              cls: "bg-slate-50 border-slate-200 text-slate-800",
            },
            {
              title: "Starter (₹49)",
              tokens: "10 Premium Tokens",
              students: "Unlimited Students",
              validity: "Lifetime",
              cls: "bg-blue-50/50 border-blue-200 text-blue-900",
            },
            {
              title: "Growth (₹99)",
              tokens: "24 Premium Tokens",
              students: "Unlimited Students",
              validity: "Lifetime",
              cls: "bg-indigo-50/60 border-indigo-200 text-indigo-900",
            },
            {
              title: "Unlimited PRO (₹199)",
              tokens: "Infinite Exams",
              students: "Unlimited Across All Exams",
              validity: "30 Days (1 Month)",
              cls: "bg-slate-900 border-slate-800 text-white",
            },
          ].map((row) => (
            <div key={row.title} className={`p-4 rounded-2xl border ${row.cls} space-y-1.5`}>
              <div className="text-sm font-black">{row.title}</div>
              <div className="text-xs font-bold opacity-90">{row.tokens}</div>
              <div className="text-xs opacity-80">{row.students}</div>
              <div className="text-[11px] font-mono opacity-75">
                Validity: {row.validity}
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Comparison Table (md+) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b-2 border-slate-100 text-sm">
                <th className="p-4 font-extrabold text-slate-400 uppercase tracking-wider">
                  Feature
                </th>
                <th className="p-4 font-black text-slate-700 text-center bg-slate-50 rounded-t-xl">
                  Welcome (Free)
                </th>
                <th className="p-4 font-black text-blue-700 text-center bg-blue-50/40 rounded-t-xl">
                  Starter (₹49)
                </th>
                <th className="p-4 font-black text-[#185FA5] text-center bg-blue-50/80 rounded-t-xl">
                  Growth (₹99)
                </th>
                <th className="p-4 font-black text-[#D4AF37] text-center bg-slate-900 rounded-t-xl">
                  Unlimited (₹199)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm font-bold text-slate-700">
              <tr>
                <td className="p-4">Quota / Tokens</td>
                <td className="p-4 text-center bg-slate-50">3 Free</td>
                <td className="p-4 text-center bg-blue-50/40 text-blue-700">
                  10 Premium
                </td>
                <td className="p-4 text-center bg-blue-50/80 text-[#185FA5]">
                  24 Premium
                </td>
                <td className="p-4 text-center bg-slate-900 text-[#D4AF37]">
                  Unlimited
                </td>
              </tr>
              <tr>
                <td className="p-4">Students per Exam</td>
                <td className="p-4 text-center bg-slate-50 text-rose-600">
                  Max 10 (Capped)
                </td>
                <td className="p-4 text-center bg-blue-50/40 text-emerald-600">
                  Unlimited
                </td>
                <td className="p-4 text-center bg-blue-50/80 text-emerald-600">
                  Unlimited
                </td>
                <td className="p-4 text-center bg-slate-900 text-emerald-400">
                  Unlimited (All Exams)
                </td>
              </tr>
              <tr>
                <td className="p-4">Validity</td>
                <td className="p-4 text-center bg-slate-50 rounded-b-xl">Lifetime</td>
                <td className="p-4 text-center bg-blue-50/40 rounded-b-xl">Lifetime</td>
                <td className="p-4 text-center bg-blue-50/80 rounded-b-xl">Lifetime</td>
                <td className="p-4 text-center bg-slate-900 text-white rounded-b-xl">
                  30 Days (1 Month)
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </motion.div>
  );
}
