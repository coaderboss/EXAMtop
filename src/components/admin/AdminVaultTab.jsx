// src/components/admin/AdminVaultTab.jsx
"use client";
import { useState, useEffect, useRef, useMemo } from "react";
import {
  Search,
  Eye,
  Archive,
  Trash2,
  Radio,
  Copy,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  X,
} from "./AdminIcons";
import { authFetchJson } from "@/lib/authFetch";
import { parseTimestampSafe } from "@/lib/adminEngine";

export function AdminVaultTab({
  examinersSummary = [],
  initialCreatorUid = "all",
  initialScope = "all",
  busyAction,
  refreshNonce = 0,
  onToggleRadar,
  onToggleArchive,
  onRestoreTest,
  onInspectSubmissions,
  onRequestWipeTest,
  onCopyText,
}) {
  const [search, setSearch] = useState("");
  const [creatorUid, setCreatorUid] = useState(initialCreatorUid || "all");
  const [scope, setScope] = useState(initialScope || "all");
  const [page, setPage] = useState(1);

  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState(null);
  const [pagedData, setPagedData] = useState({
    items: [],
    page: 1,
    totalPages: 1,
    totalItems: 0,
    scopeCounts: {
      all: 0,
      live: 0,
      closed: 0,
      radar: 0,
      trash: 0,
      archived: 0,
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
          "/api/admin/tests/list",
          {
            search,
            creatorUid,
            scope,
            page,
            pageSize: 24,
          },
          { signal: controller.signal }
        );
        if (cancelled) return;
        if (!res.ok || !data?.success) {
          throw new Error(data?.error || "Failed to load exam vault.");
        }
        setListError(null);
        setPagedData({
          items: Array.isArray(data.items) ? data.items : [],
          page: data.page || 1,
          totalPages: data.totalPages || 1,
          totalItems: data.totalItems || 0,
          scopeCounts: data.scopeCounts || {
            all: 0,
            live: 0,
            closed: 0,
            radar: 0,
            trash: 0,
            archived: 0,
          },
        });
      } catch (err) {
        if (err?.name === "AbortError" || cancelled) return;
        setListError(err?.message || "Could not load vault exams.");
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
  }, [search, creatorUid, scope, page, refreshNonce]);

  const sortedExaminers = useMemo(() => {
    return [...(examinersSummary || [])].filter((e) => e.testCount > 0);
  }, [examinersSummary]);

  const selectedExaminerObj = useMemo(() => {
    if (!creatorUid || creatorUid === "all") return null;
    return sortedExaminers.find((e) => e.uid === creatorUid) || null;
  }, [sortedExaminers, creatorUid]);

  const counts = pagedData.scopeCounts;

  return (
    <div className="space-y-4">
      {/* 1. Examiner Separation & Search Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Server search exam title, code, ID, or creator..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-[#185FA5]"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Filter exams by examiner"
              value={creatorUid}
              onChange={(e) => {
                setCreatorUid(e.target.value);
                setPage(1);
              }}
              className="flex-1 lg:w-72 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800"
            >
              <option value="all">
                All Examiners ({sortedExaminers.length} creators)
              </option>
              {sortedExaminers.map((ex) => (
                <option key={ex.uid} value={ex.uid}>
                  {ex.name} ({ex.activeVaultCount} Vault
                  {ex.trashCount > 0 ? ` · ${ex.trashCount} Trash` : ""})
                </option>
              ))}
            </select>

            {creatorUid !== "all" && (
              <button
                type="button"
                onClick={() => {
                  setCreatorUid("all");
                  setPage(1);
                }}
                title="Clear examiner filter"
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Quick Top Examiner Separation Chips */}
        {sortedExaminers.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="text-[11px] font-bold text-slate-500 shrink-0">
              Examiner:
            </span>
            <button
              type="button"
              onClick={() => {
                setCreatorUid("all");
                setPage(1);
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border shrink-0 cursor-pointer ${
                creatorUid === "all"
                  ? "bg-[#185FA5] text-white border-[#185FA5]"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
              }`}
            >
              Everyone
            </button>
            {sortedExaminers.slice(0, 7).map((ex) => (
              <button
                key={ex.uid}
                type="button"
                onClick={() => {
                  setCreatorUid(ex.uid);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border shrink-0 cursor-pointer ${
                  creatorUid === ex.uid
                    ? "bg-[#185FA5] text-white border-[#185FA5]"
                    : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                }`}
              >
                <span>{ex.name}</span>
                <span className="opacity-75">({ex.activeVaultCount})</span>
                {ex.trashCount > 0 && (
                  <span
                    className={`px-1 rounded text-[10px] ${
                      creatorUid === ex.uid
                        ? "bg-white/20 text-white"
                        : "bg-amber-50 text-amber-700 border border-amber-200"
                    }`}
                  >
                    {ex.trashCount}T
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        {/* Dedicated Lifecycle & Examiner Trash Pills */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
          {[
            { id: "all", label: `Vault Active/Closed (${counts.all})` },
            { id: "live", label: `Live (${counts.live})` },
            { id: "closed", label: `Closed (${counts.closed})` },
            { id: "radar", label: `Public Radar (${counts.radar})` },
            {
              id: "trash",
              label: `Examiner Trash (${counts.trash})`,
              tone: "trash",
            },
            { id: "archived", label: `Archived (${counts.archived})` },
          ].map((pill) => {
            const active = scope === pill.id;
            const isTrashWithItems = pill.tone === "trash" && counts.trash > 0;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => {
                  setScope(pill.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  active
                    ? pill.tone === "trash"
                      ? "bg-rose-600 text-white border-rose-600"
                      : "bg-[#185FA5] text-white border-[#185FA5]"
                    : isTrashWithItems
                    ? "bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200"
                    : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                }`}
              >
                {pill.label}
              </button>
            );
          })}

          {listLoading && (
            <span className="text-[11px] font-semibold text-[#185FA5] ml-auto">
              Fetching page...
            </span>
          )}
        </div>
      </div>

      {selectedExaminerObj && (
        <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-800">
            Showing exams scoped to{" "}
            <strong className="text-[#185FA5]">{selectedExaminerObj.name}</strong> (
            {selectedExaminerObj.email})
          </span>
          <button
            type="button"
            onClick={() => {
              setCreatorUid("all");
              setPage(1);
            }}
            className="font-bold text-[#185FA5] hover:underline cursor-pointer"
          >
            Show All Examiners
          </button>
        </div>
      )}

      {scope === "trash" && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-0.5">
          <p className="font-extrabold m-0">
            Examiner Soft-Delete Queue (Student Results Preserved)
          </p>
          <p className="text-[11px] text-amber-800 m-0">
            These exams were deleted by the Examiner from their dashboard. Students can still access past results, and only Root Admin can{" "}
            <strong>Restore</strong> them back to the examiner or <strong>Wipe Forever</strong>.
          </p>
        </div>
      )}

      {listError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
          {listError}
        </div>
      )}

      {/* Mobile Cards (< md) */}
      <div className="grid grid-cols-1 gap-3 md:hidden">
        {listLoading && pagedData.items.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
            Loading exams...
          </div>
        ) : pagedData.items.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
            No matching exams in this view.
          </div>
        ) : (
          pagedData.items.map((t) => {
            const isRadarOn = t.radarVisible === true || t.radarActive === true;
            const deletedTs = parseTimestampSafe(t.deletedByExaminerAt);
            return (
              <div
                key={t.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900 truncate m-0">
                      {t.title || t.name}
                    </p>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                      <button
                        type="button"
                        onClick={() => onCopyText?.(t.code, "Exam code")}
                        className="inline-flex items-center gap-1 font-mono font-bold text-[#185FA5] cursor-pointer"
                      >
                        {t.code} <Copy className="w-3 h-3" />
                      </button>
                      <span>·</span>
                      <span className="truncate">{t.creatorName}</span>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border shrink-0 ${
                      t.isDeletedByExaminer
                        ? "bg-rose-50 text-rose-700 border-rose-200"
                        : t.isArchived
                        ? "bg-amber-50 text-amber-700 border-amber-200"
                        : t.isActive
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    {t.isDeletedByExaminer
                      ? "Examiner Trash"
                      : t.isArchived
                      ? "Archived"
                      : t.isActive
                      ? "LIVE"
                      : "CLOSED"}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-600">
                  <span>{t.questionCount} Qs</span>
                  <span>·</span>
                  <span className="text-[#185FA5]">{t.submissionCount} Subs</span>
                  <span>·</span>
                  <span>{t.duration}m</span>
                  {deletedTs > 0 && (
                    <span className="text-rose-700">
                      · Trashed {new Date(deletedTs).toLocaleDateString("en-IN")}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onInspectSubmissions(t)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-blue-50 text-[#185FA5] border border-blue-200 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" /> Submissions
                  </button>

                  {!t.isDeletedByExaminer && (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => onToggleRadar(t)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                        isRadarOn
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-slate-100 text-slate-600 border-slate-200"
                      }`}
                    >
                      <Radio className="w-3.5 h-3.5" />
                      {isRadarOn ? "Radar On" : "Radar Off"}
                    </button>
                  )}

                  {t.isDeletedByExaminer || t.isArchived ? (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => onRestoreTest(t)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Restore
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => onToggleArchive(t)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200 cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" /> Archive
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => onRequestWipeTest(t)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Wipe
                  </button>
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
                <th className="py-3 px-4">Exam Title &amp; Code</th>
                <th className="py-3 px-4">Creator</th>
                <th className="py-3 px-4">Questions</th>
                <th className="py-3 px-4">Submissions</th>
                <th className="py-3 px-4">Public Radar</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {listLoading && pagedData.items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Loading vault catalog...
                  </td>
                </tr>
              ) : pagedData.items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No matching exams in this filter.
                  </td>
                </tr>
              ) : (
                pagedData.items.map((t) => {
                  const isRadarOn =
                    t.radarVisible === true || t.radarActive === true;
                  const deletedTs = parseTimestampSafe(t.deletedByExaminerAt);
                  return (
                    <tr
                      key={t.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900 m-0">
                          {t.title || t.name}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5">
                          <button
                            type="button"
                            onClick={() => onCopyText?.(t.code, "Exam code")}
                            title="Copy Exam Code"
                            className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#185FA5] hover:underline cursor-pointer"
                          >
                            {t.code} <Copy className="w-3 h-3" />
                          </button>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                            {t.isPhase3 ? "Phase-3 Split" : "Legacy"}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                              t.isDeletedByExaminer
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : t.isArchived
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : t.isActive
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-slate-100 text-slate-600 border-slate-200"
                            }`}
                          >
                            {t.isDeletedByExaminer
                              ? "Examiner Trash"
                              : t.isArchived
                              ? "Archived"
                              : t.isActive
                              ? "LIVE"
                              : "CLOSED"}
                          </span>
                          {deletedTs > 0 && (
                            <span className="text-[10px] text-rose-600 font-semibold">
                              Deleted {new Date(deletedTs).toLocaleDateString("en-IN")}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => {
                            if (t.creatorUid) {
                              setCreatorUid(t.creatorUid);
                              setPage(1);
                            }
                          }}
                          title="Filter vault to this examiner"
                          className="text-left hover:underline cursor-pointer"
                        >
                          <p className="font-semibold text-slate-800 m-0">
                            {t.creatorName}
                          </p>
                          <p className="text-[11px] text-slate-500 m-0">
                            {t.creatorEmail}
                          </p>
                        </button>
                      </td>

                      <td className="py-3 px-4 font-bold text-slate-800">
                        {t.questionCount}
                      </td>

                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onInspectSubmissions(t)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-50 hover:bg-blue-100 text-[#185FA5] border border-blue-200 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          {t.submissionCount} Inspect
                        </button>
                      </td>

                      <td className="py-3 px-4">
                        <button
                          type="button"
                          disabled={busyAction || t.isDeletedByExaminer}
                          onClick={() => onToggleRadar(t)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border disabled:opacity-45 cursor-pointer ${
                            isRadarOn
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                          }`}
                        >
                          <Radio className="w-3 h-3" />
                          {isRadarOn ? "Radar On" : "Off"}
                        </button>
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {t.isDeletedByExaminer || t.isArchived ? (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => onRestoreTest(t)}
                              title="Restore back to Examiner"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" /> Restore
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => onToggleArchive(t)}
                              title="Archive test (preserve student copy)"
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 cursor-pointer"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => onRequestWipeTest(t)}
                            title="Wipe exam permanently"
                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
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

      {/* Server Pagination Footer */}
      <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
        <span className="text-slate-500 font-semibold">
          Page {pagedData.page} of {pagedData.totalPages} ({pagedData.totalItems.toLocaleString()} matching exams)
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
    </div>
  );
}
