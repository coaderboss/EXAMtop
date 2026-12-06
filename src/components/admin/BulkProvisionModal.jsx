// src/components/admin/BulkProvisionModal.jsx
"use client";
import { useState, useMemo } from "react";
import { Upload, UserPlus, X, AlertCircle, CheckCircle2 } from "./AdminIcons";
import { parseUsersCsvSafe } from "@/lib/adminEngine";

const SAMPLE_CSV = `name,email,password,role
Aarav Sharma,aarav.sharma@example.com,Pass1234!,student
Dr. Meera Iyer,meera.iyer@example.com,Faculty99#,examiner`;

export function BulkProvisionModal({ open, busy, onSubmitBatch, onClose }) {
  const [csvText, setCsvText] = useState("");
  const [resultSummary, setResultSummary] = useState(null);

  const preview = useMemo(() => {
    if (!csvText.trim()) return { validRows: [], skippedRows: [] };
    return parseUsersCsvSafe(csvText);
  }, [csvText]);

  if (!open) return null;

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setCsvText(String(ev.target?.result || ""));
      setResultSummary(null);
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleProvision = async () => {
    if (preview.validRows.length === 0) return;
    const res = await onSubmitBatch(csvText);
    if (res) {
      setResultSummary(res);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#185FA5] border border-blue-200 flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 m-0">
                Server-Side Bulk Provisioning
              </h3>
              <p className="text-xs text-slate-500 m-0">
                Creates Firebase Auth &amp; RTDB profiles cleanly (student / examiner only, max 100/batch).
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Upload CSV File
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={() => {
                setCsvText(SAMPLE_CSV);
                setResultSummary(null);
              }}
              className="text-xs font-bold text-[#185FA5] hover:underline cursor-pointer"
            >
              Load Sample CSV
            </button>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              CSV Data (columns: name, email, password, role)
            </label>
            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                setResultSummary(null);
              }}
              placeholder={SAMPLE_CSV}
              className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono text-slate-900 focus:outline-none focus:border-[#185FA5]"
            />
          </div>

          {csvText.trim() && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Valid Rows Ready: {preview.validRows.length}
                </div>
                {preview.validRows.slice(0, 4).map((r) => (
                  <p
                    key={r.email}
                    className="text-[11px] text-emerald-700 truncate mt-1 m-0"
                  >
                    {r.name} ({r.email}) — {r.role}
                  </p>
                ))}
              </div>

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Skipped / Invalid: {preview.skippedRows.length}
                </div>
                {preview.skippedRows.slice(0, 3).map((s, idx) => (
                  <p
                    key={`${s.line}-${idx}`}
                    className="text-[11px] text-amber-700 truncate mt-1 m-0"
                  >
                    Line {s.line}: {s.reason}
                  </p>
                ))}
              </div>
            </div>
          )}

          {resultSummary && (
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 space-y-1">
              <p className="font-bold m-0">
                Provisioning Complete: {resultSummary.createdCount || 0} Created,{" "}
                {resultSummary.failedCount || 0} Failed
              </p>
              {Array.isArray(resultSummary.failed) &&
                resultSummary.failed.slice(0, 5).map((f, idx) => (
                  <p key={idx} className="text-[11px] text-rose-700 m-0">
                    {f.email || `Line ${f.line}`}: {f.reason}
                  </p>
                ))}
            </div>
          )}
        </div>

        <div className="p-5 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            disabled={
              busy ||
              preview.validRows.length === 0 ||
              preview.validRows.length > 100
            }
            onClick={handleProvision}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-[#185FA5] hover:bg-[#134d87] text-white disabled:opacity-50 cursor-pointer"
          >
            {busy
              ? "Provisioning..."
              : `Create ${preview.validRows.length} Account${
                  preview.validRows.length === 1 ? "" : "s"
                }`}
          </button>
        </div>
      </div>
    </div>
  );
}
