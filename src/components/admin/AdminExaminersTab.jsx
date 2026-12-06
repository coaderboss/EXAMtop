// src/components/admin/AdminExaminersTab.jsx
"use client";
import { useMemo, useState } from "react";
import {
  Search,
  Award,
  Crown,
  Coins,
  FolderKanban,
  ArrowLeft,
  Receipt,
  Copy,
  Trash2,
} from "./AdminIcons";
import { resolveTokenBuckets } from "@/lib/adminEngine";

function TransactionCard({ txn, onCopyId, onSelectUser }) {
  const isRazorpay = String(txn.source || "")
    .toLowerCase()
    .includes("razorpay");
  const idToShow = txn.paymentId || txn.txnId || "TXN-LEGACY";
  const dateLabel = txn.date
    ? new Date(txn.date).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";

  return (
    <div className="p-3.5 sm:p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-3">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs sm:text-sm font-extrabold text-slate-900">
            {txn.plan}
          </span>
          <span
            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
              isRazorpay
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-amber-50 text-amber-700 border-amber-200"
            }`}
          >
            {txn.source}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
          <button
            type="button"
            onClick={() => onCopyId(idToShow)}
            title="Copy Transaction / Payment ID"
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white border border-slate-200 font-mono font-bold text-[#185FA5] hover:border-[#185FA5] cursor-pointer"
          >
            <span>{idToShow}</span>
            <Copy className="w-3 h-3" />
          </button>

          {onSelectUser && txn.userEmail && (
            <button
              type="button"
              onClick={() => onSelectUser(txn.userUid)}
              className="font-semibold text-slate-700 hover:text-[#185FA5] hover:underline cursor-pointer truncate max-w-[220px]"
            >
              {txn.userName} ({txn.userEmail})
            </button>
          )}

          <span>{dateLabel}</span>
        </div>
      </div>

      <div className="flex items-center justify-between md:justify-end gap-3 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-slate-200">
        {txn.amount !== null && txn.amount !== undefined && (
          <span className="text-sm sm:text-base font-black text-slate-900">
            ₹{txn.amount}
          </span>
        )}
        {txn.type === "Revoke" ? (
          <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
            Access Revoked
          </span>
        ) : txn.type === "Subscription" ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
            <Crown className="w-3 h-3" /> 1 Year Pro
          </span>
        ) : (
          <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            {Number(txn.tokensAdded || 0) >= 0 ? "+" : ""}
            {txn.tokensAdded || 0} Tokens
          </span>
        )}
      </div>
    </div>
  );
}

export function AdminExaminersTab({
  examinersSummary = [],
  transactions = [],
  busyAction,
  onUpgradeUser,
  onOpenExaminerVault,
  onCopyText,
}) {
  const [subView, setSubView] = useState("examiners"); // "examiners" | "transactions"
  const [search, setSearch] = useState("");
  const [txnSearch, setTxnSearch] = useState("");
  const [txnSourceFilter, setTxnSourceFilter] = useState("all");
  const [selectedUid, setSelectedUid] = useState(null);
  const [customTokens, setCustomTokens] = useState("");
  const [overrideNote, setOverrideNote] = useState("");

  const txnsByUserUid = useMemo(() => {
    const map = new Map();
    for (const t of transactions || []) {
      if (!t?.userUid) continue;
      let bucket = map.get(t.userUid);
      if (!bucket) {
        bucket = [];
        map.set(t.userUid, bucket);
      }
      bucket.push(t);
    }
    return map;
  }, [transactions]);

  const examinerRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (examinersSummary || [])
      .map((ex) => ({
        ...ex,
        buckets: resolveTokenBuckets(ex),
        history: txnsByUserUid.get(ex.uid) || [],
      }))
      .filter((r) => {
        if (!q) return true;
        return `${r.name} ${r.email} ${r.uid} ${r.examinerId || ""}`
          .toLowerCase()
          .includes(q);
      });
  }, [examinersSummary, txnsByUserUid, search]);

  const selectedExaminer = useMemo(
    () => examinerRows.find((e) => e.uid === selectedUid) || null,
    [examinerRows, selectedUid]
  );

  const filteredTxns = useMemo(() => {
    const q = txnSearch.trim().toLowerCase();
    return (transactions || []).filter((t) => {
      if (txnSourceFilter === "razorpay") {
        if (!String(t.source || "").toLowerCase().includes("razorpay")) return false;
      } else if (txnSourceFilter === "admin") {
        if (!String(t.source || "").toLowerCase().includes("admin")) return false;
      }
      if (!q) return true;
      const hay = `${t.txnId || ""} ${t.paymentId || ""} ${t.plan || ""} ${t.userName || ""} ${t.userEmail || ""} ${t.userUid || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [transactions, txnSearch, txnSourceFilter]);

  if (selectedExaminer) {
    const history = selectedExaminer.history || [];
    const { freeTokens, premiumTokens, totalTokens, isUnlimited } =
      selectedExaminer.buckets;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSelectedUid(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-50 hover:bg-blue-100 text-[#185FA5] border border-blue-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Examiners
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {selectedExaminer.trashCount > 0 && (
              <button
                type="button"
                onClick={() => onOpenExaminerVault(selectedExaminer.uid, "trash")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Inspect {selectedExaminer.trashCount} Deleted (Trash)
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenExaminerVault(selectedExaminer.uid, "all")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 cursor-pointer"
            >
              <FolderKanban className="w-3.5 h-3.5" />
              Open Vault ({selectedExaminer.activeVaultCount})
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm text-center space-y-3">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-blue-50 text-[#185FA5] border border-blue-200 flex items-center justify-center text-2xl font-black">
                {selectedExaminer.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 m-0">
                  {selectedExaminer.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 m-0 break-all">
                  {selectedExaminer.email}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onCopyText(selectedExaminer.uid, "Examiner UID")}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[10px] font-mono font-bold text-slate-700 cursor-pointer"
                >
                  UID: {selectedExaminer.uid.slice(0, 10)}...
                  <Copy className="w-3 h-3" />
                </button>
                {selectedExaminer.examinerId && (
                  <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[10px] font-mono font-bold text-[#185FA5]">
                    {selectedExaminer.examinerId}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 text-center shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 m-0">
                  Exams Created
                </p>
                <p className="text-2xl font-black text-slate-900 mt-1 m-0">
                  {selectedExaminer.testCount}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5 m-0">
                  {selectedExaminer.trashCount} in Trash
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4 text-center shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 m-0">
                  Token Balance
                </p>
                <p className="text-2xl font-black text-[#185FA5] mt-1 m-0">
                  {isUnlimited ? "∞" : totalTokens}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5 m-0">
                  Free: {freeTokens} · Prem: {premiumTokens}
                </p>
              </div>
            </div>

            {selectedExaminer.last_upgrade_date && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 m-0">
                  Last Plan Upgrade
                </p>
                <p className="text-xs font-extrabold text-slate-900 m-0">
                  {selectedExaminer.last_upgrade_plan || "Manual Admin Override"}
                </p>
                <p className="text-[11px] font-mono text-slate-600 m-0">
                  {new Date(selectedExaminer.last_upgrade_date).toLocaleString(
                    "en-IN",
                    { dateStyle: "medium", timeStyle: "short" }
                  )}
                </p>
              </div>
            )}
          </div>

          <div className="lg:col-span-8 space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-slate-900 m-0">
                  Plan &amp; Quota Billing Override
                </h3>
                {isUnlimited && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <Crown className="w-3.5 h-3.5" />
                    PRO Unlimited Active
                    {selectedExaminer.unlimited_expiry_date
                      ? ` (till ${new Date(
                          selectedExaminer.unlimited_expiry_date
                        ).toLocaleDateString("en-IN")})`
                      : ""}
                  </span>
                )}
              </div>

              {isUnlimited ? (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() =>
                    onUpgradeUser({
                      targetUid: selectedExaminer.uid,
                      mode: "revoke_unlimited",
                      planName: "Unlimited Access Revoked",
                      note: overrideNote || "Admin downgrade",
                    })
                  }
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                >
                  Revoke 1-Year Unlimited Access
                </button>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      onUpgradeUser({
                        targetUid: selectedExaminer.uid,
                        mode: "grant_tokens",
                        amount: 10,
                        planName: "Starter Pack (Admin Gift)",
                        note: overrideNote || "Admin Starter Gift",
                      })
                    }
                    className="p-3 rounded-xl text-left bg-blue-50 hover:bg-blue-100 border border-blue-200 cursor-pointer"
                  >
                    <div className="text-sm font-black text-[#185FA5]">+10 Tokens</div>
                    <div className="text-[11px] text-slate-600">Starter Pack</div>
                  </button>

                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      onUpgradeUser({
                        targetUid: selectedExaminer.uid,
                        mode: "grant_tokens",
                        amount: 30,
                        planName: "Growth Pack (Admin Gift)",
                        note: overrideNote || "Admin Growth Gift",
                      })
                    }
                    className="p-3 rounded-xl text-left bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 cursor-pointer"
                  >
                    <div className="text-sm font-black text-emerald-700">+30 Tokens</div>
                    <div className="text-[11px] text-slate-600">Growth Pack</div>
                  </button>

                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      onUpgradeUser({
                        targetUid: selectedExaminer.uid,
                        mode: "set_unlimited",
                        planName: "1 Year Unlimited PRO (Admin Override)",
                        note: overrideNote || "Admin 1-Year PRO override",
                      })
                    }
                    className="p-3 rounded-xl text-left bg-amber-50 hover:bg-amber-100 border border-amber-200 cursor-pointer"
                  >
                    <div className="text-sm font-black text-amber-700 flex items-center gap-1">
                      <Crown className="w-3.5 h-3.5" /> 1-Year PRO
                    </div>
                    <div className="text-[11px] text-slate-600">Unlimited Exams</div>
                  </button>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <input
                  type="number"
                  value={customTokens}
                  onChange={(e) => setCustomTokens(e.target.value)}
                  placeholder="Custom tokens (e.g. 25 or -5)"
                  className="sm:w-44 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#185FA5]"
                />
                <input
                  type="text"
                  value={overrideNote}
                  onChange={(e) => setOverrideNote(e.target.value)}
                  placeholder="Optional billing audit note..."
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-[#185FA5]"
                />
                <button
                  type="button"
                  disabled={busyAction || !Number(customTokens)}
                  onClick={() => {
                    const amt = Math.trunc(Number(customTokens));
                    if (!amt) return;
                    onUpgradeUser({
                      targetUid: selectedExaminer.uid,
                      mode: "grant_tokens",
                      amount: amt,
                      planName: `Custom Injection (${amt >= 0 ? "+" : ""}${amt} Tokens)`,
                      note: overrideNote,
                    });
                    setCustomTokens("");
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-[#185FA5] hover:bg-[#134d87] text-white disabled:opacity-50 cursor-pointer"
                >
                  Inject Tokens
                </button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3.5">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[#185FA5]" />
                <h3 className="text-sm font-extrabold text-slate-900 m-0">
                  Transaction &amp; Billing History ({history.length})
                </h3>
              </div>

              {history.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center m-0 bg-slate-50 rounded-xl border border-slate-200">
                  No Razorpay or Admin override transactions found for this examiner.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                  {history.map((txn, idx) => (
                    <TransactionCard
                      key={`${txn.txnId}-${idx}`}
                      txn={txn}
                      onCopyId={(id) => onCopyText(id, "Transaction ID")}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubView("examiners")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              subView === "examiners"
                ? "bg-[#185FA5] text-white shadow-sm"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            Examiners ({examinerRows.length})
          </button>

          <button
            type="button"
            onClick={() => setSubView("transactions")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              subView === "transactions"
                ? "bg-[#185FA5] text-white shadow-sm"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            All Transactions ({transactions.length})
          </button>
        </div>

        {subView === "examiners" ? (
          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, examiner code, UID..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-[#185FA5]"
            />
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={txnSearch}
                onChange={(e) => setTxnSearch(e.target.value)}
                placeholder="Search payment/TXN ID, email, plan..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-[#185FA5]"
              />
            </div>
            <select
              value={txnSourceFilter}
              onChange={(e) => setTxnSourceFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800"
            >
              <option value="all">All Sources</option>
              <option value="razorpay">Razorpay Gateway</option>
              <option value="admin">Admin Override</option>
            </select>
          </div>
        )}
      </div>

      {subView === "transactions" ? (
        filteredTxns.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
            No matching transactions found.
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2.5">
            {filteredTxns.map((txn) => (
              <TransactionCard
                key={txn.rowKey}
                txn={txn}
                onCopyId={(id) => onCopyText(id, "Transaction ID")}
                onSelectUser={(uid) => {
                  const found = examinerRows.find((e) => e.uid === uid);
                  if (found) setSelectedUid(found.uid);
                }}
              />
            ))}
          </div>
        )
      ) : examinerRows.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          No matching examiners found.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {examinerRows.map((ex, idx) => (
            <div
              key={ex.uid}
              className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                        #{idx + 1}
                      </span>
                      <h3 className="text-sm font-extrabold text-slate-900 truncate m-0">
                        {ex.name}
                      </h3>
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-0.5 m-0">
                      {ex.email}
                    </p>
                  </div>

                  {ex.buckets.isUnlimited ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                      <Crown className="w-3 h-3" /> Unlimited
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-blue-50 text-[#185FA5] border border-blue-200 shrink-0">
                      <Coins className="w-3 h-3" /> {ex.buckets.totalTokens}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-center">
                    <p className="text-[10px] font-bold text-slate-500 m-0">Vault</p>
                    <p className="text-sm font-black text-slate-900 m-0">
                      {ex.activeVaultCount}
                    </p>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-center">
                    <p className="text-[10px] font-bold text-slate-500 m-0">Subs</p>
                    <p className="text-sm font-black text-[#185FA5] m-0">
                      {ex.submissionCount}
                    </p>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-center">
                    <p className="text-[10px] font-bold text-slate-500 m-0">Txns</p>
                    <p className="text-sm font-black text-emerald-700 m-0">{ex.txnCount}</p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedUid(ex.uid)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#185FA5] hover:bg-[#134d87] text-white cursor-pointer"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  Billing &amp; Txns
                </button>
                <button
                  type="button"
                  onClick={() => onOpenExaminerVault(ex.uid, "all")}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 cursor-pointer"
                >
                  Exams
                </button>
                {ex.trashCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onOpenExaminerVault(ex.uid, "trash")}
                    className="px-2.5 py-2 rounded-xl text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer"
                    title="View examiner's deleted tests in Trash"
                  >
                    {ex.trashCount} Trash
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
