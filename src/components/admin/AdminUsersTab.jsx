// src/components/admin/AdminUsersTab.jsx
"use client";
import { useState, useEffect, useRef, useMemo } from "react";
import {
  Search,
  UserPlus,
  Coins,
  Crown,
  Ban,
  Unlock,
  Trash2,
  Edit3,
  ChevronLeft,
  ChevronRight,
  X,
} from "./AdminIcons";
import { authFetchJson } from "@/lib/authFetch";
import { resolveUserTokens } from "@/lib/adminEngine";

function BillingQuotaModal({ user, busy, onUpgrade, onClose }) {
  const [delta, setDelta] = useState("10");
  const [note, setNote] = useState("");
  if (!user) return null;

  const balance = user.isUnlimited ? "Unlimited" : resolveUserTokens(user);
  const history = Array.isArray(user.billingHistory) ? user.billingHistory : [];

  return (
    <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
              <Coins className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-900 truncate m-0">
                Quota &amp; Plan Billing — {user.name}
              </h3>
              <p className="text-xs text-slate-500 truncate m-0">
                {user.email} • Current:{" "}
                <strong className="text-slate-900">{balance}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {[10, 50, 200].map((amt) => (
              <button
                key={amt}
                type="button"
                disabled={busy}
                onClick={() =>
                  onUpgrade({
                    targetUid: user.uid,
                    mode: "grant_tokens",
                    amount: amt,
                    note: note || `Quick +${amt} credit`,
                  })
                }
                className="py-2 px-3 rounded-xl text-xs font-bold bg-blue-50 hover:bg-blue-100 text-[#185FA5] border border-blue-200 cursor-pointer"
              >
                +{amt} Tokens
              </button>
            ))}
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <label className="block text-[11px] font-bold text-slate-600">
              Custom Credit / Debit Delta (negative to deduct)
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                value={delta}
                onChange={(e) => setDelta(e.target.value)}
                className="w-28 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:border-[#185FA5]"
              />
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Audit reason (optional)"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-[#185FA5]"
              />
              <button
                type="button"
                disabled={busy || !Number(delta)}
                onClick={() =>
                  onUpgrade({
                    targetUid: user.uid,
                    mode: "grant_tokens",
                    amount: Number(delta),
                    note,
                  })
                }
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#185FA5] hover:bg-[#134d87] text-white disabled:opacity-50 cursor-pointer"
              >
                Apply
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <p className="text-xs font-bold text-slate-900 m-0">
                Enterprise Unlimited Tier
              </p>
              <p className="text-[11px] text-slate-500 m-0">
                Bypasses per-test creation quota limits server-side.
              </p>
            </div>
            {user.isUnlimited ? (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  onUpgrade({
                    targetUid: user.uid,
                    mode: "revoke_unlimited",
                    amount: 3,
                    note: note || "Downgraded to standard quota",
                  })
                }
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
              >
                Revoke Unlimited
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  onUpgrade({
                    targetUid: user.uid,
                    mode: "set_unlimited",
                    note: note || "Upgraded to Unlimited",
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              >
                <Crown className="w-3.5 h-3.5" />
                Activate Unlimited
              </button>
            )}
          </div>

          {history.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 m-0">
                Recent Transactions &amp; Ledger Entries
              </p>
              <div className="max-h-40 overflow-y-auto space-y-1.5">
                {history.slice(0, 10).map((item, i) => {
                  const idLabel = item.txnId || item.paymentId || "TXN-LEGACY";
                  const planLabel = item.plan || item.action || "Quota Update";
                  const tokenBadge =
                    item.type === "Subscription"
                      ? "1Y Pro"
                      : item.type === "Revoke"
                      ? "Revoked"
                      : item.tokensAdded !== undefined
                      ? `${Number(item.tokensAdded) >= 0 ? "+" : ""}${item.tokensAdded}`
                      : item.amount || "";
                  return (
                    <div
                      key={`${idLabel}-${i}`}
                      className="flex items-center justify-between text-[11px] p-2.5 rounded-lg bg-slate-50 border border-slate-200 gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-800 truncate">
                          {planLabel}
                          {item.source && (
                            <span className="ml-1.5 text-[10px] font-semibold text-slate-500">
                              ({item.source})
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 truncate">
                          {idLabel}
                          {item.date
                            ? ` · ${new Date(item.date).toLocaleDateString("en-IN")}`
                            : ""}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-[#185FA5] shrink-0">
                        {tokenBadge}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AdminUsersTab({
  currentAdminUid,
  busyAction,
  refreshNonce = 0,
  onChangeRole,
  onToggleBlock,
  onOpenRename,
  onRequestDeleteUser,
  onUpgradeUser,
  onOpenBulkImport,
}) {
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [planFilter, setPlanFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [billingUid, setBillingUid] = useState(null);

  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState(null);
  const [pagedData, setPagedData] = useState({
    items: [],
    page: 1,
    totalPages: 1,
    totalItems: 0,
    roleCounts: {
      all: 0,
      student: 0,
      examiner: 0,
      admin: 0,
      blocked: 0,
      unlimited: 0,
    },
  });

  const abortRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    const delayMs = search.trim() ? 220 : 0;

    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setListLoading(true);
      try {
        const { res, data } = await authFetchJson(
          "/api/admin/users/list",
          {
            search,
            roleFilter,
            planFilter,
            page,
            pageSize: 24,
          },
          { signal: controller.signal }
        );
        if (cancelled) return;
        if (!res.ok || !data?.success) {
          throw new Error(data?.error || "Failed to load users.");
        }
        setListError(null);
        setPagedData({
          items: Array.isArray(data.items) ? data.items : [],
          page: data.page || 1,
          totalPages: data.totalPages || 1,
          totalItems: data.totalItems || 0,
          roleCounts: data.roleCounts || {
            all: 0,
            student: 0,
            examiner: 0,
            admin: 0,
            blocked: 0,
            unlimited: 0,
          },
        });
      } catch (err) {
        if (err?.name === "AbortError" || cancelled) return;
        setListError(err?.message || "Could not load user directory.");
      } finally {
        if (!cancelled && abortRef.current === controller) {
          setListLoading(false);
        }
      }
    }, delayMs);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [search, roleFilter, planFilter, page, refreshNonce]);

  const billingUser = useMemo(
    () => pagedData.items.find((u) => u.uid === billingUid) || null,
    [pagedData.items, billingUid]
  );

  const counts = pagedData.roleCounts;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Server search across all accounts (name, email, UID, code)..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-[#185FA5]"
              />
            </div>

            <select
              value={planFilter}
              onChange={(e) => {
                setPlanFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800"
            >
              <option value="all">All Statuses</option>
              <option value="unlimited">Unlimited Plan ({counts.unlimited})</option>
              <option value="free">Standard Quota</option>
              <option value="blocked">Suspended Only ({counts.blocked})</option>
            </select>
          </div>

          <button
            type="button"
            onClick={onOpenBulkImport}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#185FA5] hover:bg-[#134d87] text-white shrink-0 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Bulk Import CSV
          </button>
        </div>

        {/* Role Segmentation Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "all", label: `All Users (${counts.all})` },
            { id: "student", label: `Students (${counts.student})` },
            { id: "examiner", label: `Examiners (${counts.examiner})` },
            { id: "admin", label: `Admins (${counts.admin})` },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => {
                setRoleFilter(pill.id);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                roleFilter === pill.id
                  ? "bg-[#185FA5] text-white border-[#185FA5]"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
              }`}
            >
              {pill.label}
            </button>
          ))}
          {listLoading && (
            <span className="text-[11px] font-semibold text-[#185FA5] ml-auto">
              Querying directory...
            </span>
          )}
        </div>
      </div>

      {listError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
          {listError}
        </div>
      )}

      {/* Mobile Card List (< md) */}
      <div className="grid grid-cols-1 gap-3 md:hidden">
        {listLoading && pagedData.items.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
            Loading accounts...
          </div>
        ) : pagedData.items.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
            No matching user accounts.
          </div>
        ) : (
          pagedData.items.map((u) => {
            const isSelf = u.uid === currentAdminUid;
            const tokensLabel = u.isUnlimited
              ? "Unlimited"
              : `${resolveUserTokens(u)} Tokens`;
            return (
              <div
                key={u.uid}
                className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-extrabold text-slate-900 truncate m-0">
                        {u.legalName || u.name}
                      </p>
                      {u.isBlocked && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                          BLOCKED
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 truncate m-0">{u.email}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                      u.isUnlimited
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-700 border-slate-200"
                    }`}
                  >
                    {tokensLabel}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={u.role}
                    disabled={isSelf || busyAction}
                    onChange={(e) => onChangeRole(u.uid, e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800"
                  >
                    <option value="student">Student</option>
                    <option value="examiner">Examiner</option>
                    <option value="admin">Admin</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => setBillingUid(u.uid)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-blue-50 text-[#185FA5] border border-blue-200 cursor-pointer"
                  >
                    <Coins className="w-3 h-3" /> Quota
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenRename(u)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200 cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" /> Rename
                  </button>

                  {!isSelf && (
                    <>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => onToggleBlock(u)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                          u.isBlocked
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                        }`}
                      >
                        {u.isBlocked ? (
                          <>
                            <Unlock className="w-3 h-3" /> Restore
                          </>
                        ) : (
                          <>
                            <Ban className="w-3 h-3" /> Block
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => onRequestDeleteUser(u)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table (md+) */}
      <div className="hidden md:block bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">User Identity</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Quota / Plan</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {listLoading && pagedData.items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    Loading user directory...
                  </td>
                </tr>
              ) : pagedData.items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    No matching user accounts.
                  </td>
                </tr>
              ) : (
                pagedData.items.map((u) => {
                  const isSelf = u.uid === currentAdminUid;
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-blue-50 text-[#185FA5] border border-blue-200 flex items-center justify-center font-extrabold text-xs shrink-0">
                            {(u.legalName || u.name || "U").charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate m-0">
                              {u.legalName || u.name}{" "}
                              {isSelf && (
                                <span className="text-[10px] text-[#185FA5]">(You)</span>
                              )}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate m-0">
                              {u.email}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <select
                          value={u.role}
                          disabled={isSelf || busyAction}
                          onChange={(e) => onChangeRole(u.uid, e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 disabled:opacity-60"
                        >
                          <option value="student">Student</option>
                          <option value="examiner">Examiner</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>

                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => setBillingUid(u.uid)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                            u.isUnlimited
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-blue-50 text-[#185FA5] border-blue-200"
                          }`}
                        >
                          {u.isUnlimited ? (
                            <>
                              <Crown className="w-3 h-3" /> Unlimited
                            </>
                          ) : (
                            <>
                              <Coins className="w-3 h-3" /> {resolveUserTokens(u)}
                            </>
                          )}
                        </button>
                      </td>

                      <td className="py-3 px-4">
                        {u.isBlocked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            Suspended
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Active
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenRename(u)}
                            title="Rename account"
                            className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent hover:border-slate-200 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {!isSelf && (
                            <>
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => onToggleBlock(u)}
                                title={u.isBlocked ? "Restore account" : "Suspend account"}
                                className={`p-1.5 rounded-lg border cursor-pointer ${
                                  u.isBlocked
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : "bg-amber-50 text-amber-700 border-amber-200"
                                }`}
                              >
                                {u.isBlocked ? (
                                  <Unlock className="w-3.5 h-3.5" />
                                ) : (
                                  <Ban className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => onRequestDeleteUser(u)}
                                title="Delete account permanently"
                                className="p-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Server-Side Pagination */}
      <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
        <span className="text-slate-500 font-semibold">
          Page {pagedData.page} of {pagedData.totalPages} ({pagedData.totalItems.toLocaleString()} matching accounts)
        </span>
        {pagedData.totalPages > 1 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={pagedData.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={pagedData.page >= pagedData.totalPages}
              onClick={() =>
                setPage((p) => Math.min(pagedData.totalPages, p + 1))
              }
              className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      <BillingQuotaModal
        key={billingUser?.uid || "billing-closed"}
        user={billingUser}
        busy={busyAction}
        onUpgrade={onUpgradeUser}
        onClose={() => setBillingUid(null)}
      />
    </div>
  );
}
