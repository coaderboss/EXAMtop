// src/components/admin/SubmissionInspectorModal.jsx
"use client";
import { useState, useMemo } from "react";
import { X, Search, Trash2, Download, Eye } from "./AdminIcons";
import { parseTimestampSafe } from "@/lib/adminEngine";

export function SubmissionInspectorModal({
  test,
  submissions,
  loading,
  busySubKey,
  onPurgeSubmission,
  onClose,
}) {
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (submissions || []).filter((s) => {
      if (!q) return true;
      const hay = `${s.name || ""} ${s.studentName || ""} ${s.roll || ""} ${s.rollNo || ""} ${s.subKey || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [submissions, search]);

  if (!test) return null;

  const handleExportCsv = () => {
    const header = "Name,Roll,Score,MaxScore,Percentage,Violations,SubmittedAt\n";
    const rows = filtered.map((s) => {
      const name = String(s.name || s.studentName || "Candidate").replace(/"/g, '""');
      const roll = String(s.roll || s.rollNo || "").replace(/"/g, '""');
      const score = Number(s.score ?? 0);
      const max = Number(s.totalMarks || s.maxScore || s.total || 0);
      const pct = max > 0 ? Math.round((score / max) * 100) : 0;
      const viol = Number(s.violations || 0);
      const ts = parseTimestampSafe(s.submittedAt || s.timestamp);
      const dateStr = ts ? new Date(ts).toISOString() : "";
      return `"${name}","${roll}",${score},${max},${pct}%,${viol},"${dateStr}"`;
    });
    const blob = new Blob([header + rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${test.code || test.id}-submissions.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#185FA5] border border-blue-200 flex items-center justify-center shrink-0">
              <Eye className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-900 truncate m-0">
                Submissions Inspector — {test.name}
              </h3>
              <p className="text-xs text-slate-500 m-0">
                Code: <span className="font-mono font-bold text-slate-700">{test.code}</span> • Loaded {filtered.length} records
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

        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5 shrink-0 bg-slate-50">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter candidate name or roll number..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-[#185FA5]"
            />
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Fetching verified server submission records...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No submissions found for this exam.
            </div>
          ) : (
            <div className="space-y-2">
              {filtered.map((s) => {
                const ts = parseTimestampSafe(s.submittedAt || s.timestamp);
                const maxScore = Number(s.totalMarks || s.maxScore || s.total || 0);
                const score = Number(s.score ?? 0);
                const isPurging = busySubKey === s.subKey;

                return (
                  <div
                    key={s.subKey}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-extrabold text-slate-900">
                          {s.name || s.studentName || "Candidate"}
                        </span>
                        {(s.roll || s.rollNo) && (
                          <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono font-bold text-slate-700">
                            {s.roll || s.rollNo}
                          </span>
                        )}
                        {Number(s.violations || 0) > 0 && (
                          <span className="px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-[10px] font-bold text-rose-700">
                            {s.violations} Violations
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 m-0">
                        Submitted: {ts ? new Date(ts).toLocaleString() : "Timestamp unavailable"}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <span className="text-sm font-black text-[#185FA5]">
                          {score}
                          {maxScore > 0 ? ` / ${maxScore}` : ""}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={isPurging}
                        onClick={() => onPurgeSubmission(test, s)}
                        title="Purge submission + reset candidate lock"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        {isPurging ? "Purging..." : "Purge"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
