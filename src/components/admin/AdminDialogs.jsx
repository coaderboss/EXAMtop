// src/components/admin/AdminDialogs.jsx
"use client";
import { useState } from "react";
import { AlertTriangle, X, Edit3 } from "./AdminIcons";

export function AdminConfirmDialog({
  dialog,
  busy,
  onConfirm,
  onClose,
}) {
  const [typedText, setTypedText] = useState("");
  if (!dialog) return null;

  const expected = dialog.requireTypedText || "";
  const canConfirm = !expected || typedText.trim() === expected;
  const isDanger = dialog.tone === "danger";

  return (
    <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isDanger
                  ? "bg-rose-50 text-rose-600 border border-rose-200"
                  : "bg-amber-50 text-amber-600 border border-amber-200"
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 m-0">
                {dialog.title || "Confirm Action"}
              </h3>
              <p className="text-xs text-slate-500 mt-1 m-0 leading-relaxed">
                {dialog.message}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {expected && (
          <div className="px-5 pt-4">
            <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
              Type <span className="font-mono text-rose-600">{expected}</span> to confirm:
            </label>
            <input
              type="text"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder={expected}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono text-slate-900 focus:outline-none focus:border-[#185FA5]"
            />
          </div>
        )}

        <div className="p-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm || busy}
            onClick={() => onConfirm(dialog)}
            className={`px-4 py-2 rounded-xl text-xs font-bold text-white transition-colors disabled:opacity-50 cursor-pointer ${
              isDanger
                ? "bg-rose-600 hover:bg-rose-700"
                : "bg-[#185FA5] hover:bg-[#134d87]"
            }`}
          >
            {busy ? "Processing..." : dialog.confirmLabel || "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AdminRenameDialog({ user, busy, onSave, onClose }) {
  const [name, setName] = useState(user?.name || "");
  if (!user) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave(user.uid, name.trim());
  };

  return (
    <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
      >
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#185FA5] border border-blue-200 flex items-center justify-center">
              <Edit3 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 m-0">
                Rename Account
              </h3>
              <p className="text-[11px] text-slate-500 m-0 truncate max-w-[240px]">
                {user.email || user.uid}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-2">
          <label className="block text-xs font-bold text-slate-700">
            Full Legal / Display Name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            required
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 focus:outline-none focus:border-[#185FA5]"
          />
        </div>

        <div className="px-5 pb-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-[#185FA5] hover:bg-[#134d87] text-white disabled:opacity-50 cursor-pointer"
          >
            {busy ? "Saving..." : "Save Name"}
          </button>
        </div>
      </form>
    </div>
  );
}
