// src/components/admin/AdminPulseTab.jsx
"use client";
import { useState } from "react";
import {
  Users,
  FolderKanban,
  FileCheck2,
  Radio,
  Coins,
  AlertTriangle,
  Megaphone,
  ArrowUpRight,
  History,
  CheckCircle2,
} from "./AdminIcons";

export function AdminPulseTab({
  telemetry,
  vaultCounts = { all: 0, trash: 0 },
  announcement,
  auditLogs,
  onSaveAnnouncement,
  onJumpTab,
  isSavingAnnouncement,
}) {
  const [msg, setMsg] = useState(announcement?.message || "");
  const [type, setType] = useState(announcement?.type || "info");
  const [active, setActive] = useState(Boolean(announcement?.active));

  const kpiCards = [
    {
      label: "Total Accounts",
      value: telemetry.totalUsers.toLocaleString(),
      sub: `${telemetry.examinerCount} Examiners · ${telemetry.studentCount} Students`,
      icon: Users,
      tone: "bg-blue-50 text-[#185FA5] border-blue-200",
      tab: "users",
    },
    {
      label: "Exam Vault",
      value: telemetry.totalTests.toLocaleString(),
      sub: `${vaultCounts.all ?? telemetry.activeTests} Vault · ${vaultCounts.trash || 0} Examiner Trash · ${telemetry.totalQuestions.toLocaleString()} Qs`,
      icon: FolderKanban,
      tone: "bg-sky-50 text-sky-700 border-sky-200",
      tab: "vault",
    },
    {
      label: "Submissions Logged",
      value: telemetry.totalSubmissions.toLocaleString(),
      sub: `${telemetry.archivedTests} Archived Exams`,
      icon: FileCheck2,
      tone: "bg-emerald-50 text-emerald-700 border-emerald-200",
      tab: "analytics",
    },
    {
      label: "Live Radar Rooms",
      value: telemetry.liveTestRoomsCount.toLocaleString(),
      sub: `${telemetry.liveCandidatesCount} Active Candidates`,
      icon: Radio,
      tone: "bg-teal-50 text-teal-700 border-teal-200",
      tab: "radar",
    },
    {
      label: "Token Economy",
      value: telemetry.totalTokenPool.toLocaleString(),
      sub: `${telemetry.unlimitedCount} Unlimited Plans`,
      icon: Coins,
      tone: "bg-amber-50 text-amber-700 border-amber-200",
      tab: "examiners",
    },
    {
      label: "System Alerts",
      value: telemetry.unresolvedErrors.toLocaleString(),
      sub: `${telemetry.blockedCount} Blocked Users`,
      icon: AlertTriangle,
      tone:
        telemetry.unresolvedErrors > 0
          ? "bg-rose-50 text-rose-700 border-rose-200"
          : "bg-slate-100 text-slate-600 border-slate-200",
      tab: "errors",
    },
  ];

  const handleBroadcastSubmit = (e) => {
    e.preventDefault();
    onSaveAnnouncement({ message: msg, type, active });
  };

  return (
    <div className="space-y-5">
      {/* KPI Matrix */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onJumpTab(card.tab)}
              className="group text-left bg-white border border-slate-200 hover:border-[#185FA5] rounded-2xl p-4 shadow-sm transition-all cursor-pointer"
            >
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${card.tone}`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-300 group-hover:text-[#185FA5] transition-colors" />
              </div>
              <div className="mt-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 m-0">
                  {card.label}
                </p>
                <p className="text-2xl font-black text-slate-900 tracking-tight mt-0.5 m-0">
                  {card.value}
                </p>
                <p className="text-xs text-slate-500 mt-1 m-0 truncate">
                  {card.sub}
                </p>
              </div>
            </button>
          );
        })}
      </section>

      {/* Broadcast + Recent Audit Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <form
          onSubmit={handleBroadcastSubmit}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#185FA5] border border-blue-200 flex items-center justify-center">
                <Megaphone className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 m-0">
                  Global Platform Broadcast
                </h2>
                <p className="text-xs text-slate-500 m-0">
                  Push maintenance notices or announcements across all portals.
                </p>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="w-4 h-4 rounded accent-[#185FA5]"
              />
              Live Visible
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-1">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Severity Tone
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#185FA5]"
              >
                <option value="info">Info (Blue)</option>
                <option value="success">Notice (Emerald)</option>
                <option value="warning">Warning (Amber)</option>
                <option value="alert">Critical (Rose)</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Banner Message
              </label>
              <input
                type="text"
                value={msg}
                onChange={(e) => setMsg(e.target.value)}
                maxLength={500}
                placeholder="e.g., Scheduled database maintenance at 02:00 UTC (zero downtime)..."
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-[#185FA5]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-slate-500">
              {active && msg.trim()
                ? "Banner will display live to connected users."
                : "Broadcast currently muted."}
            </span>
            <button
              type="submit"
              disabled={isSavingAnnouncement}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-[#185FA5] hover:bg-[#134d87] text-white disabled:opacity-60 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {isSavingAnnouncement ? "Publishing..." : "Save Broadcast"}
            </button>
          </div>
        </form>

        {/* Recent Audit Trail Preview */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#185FA5]" />
              <h2 className="text-sm font-extrabold text-slate-900 m-0">
                Recent Admin Actions
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onJumpTab("audit")}
              className="text-xs font-bold text-[#185FA5] hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>

          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center m-0">
              No administrative actions recorded yet.
            </p>
          ) : (
            <ul className="space-y-2.5 m-0 p-0 list-none">
              {auditLogs.slice(0, 5).map((entry) => (
                <li
                  key={entry.id}
                  className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-blue-50 text-[#185FA5] border border-blue-200">
                      {entry.action}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {entry.createdAt
                        ? new Date(entry.createdAt).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : ""}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 m-0 line-clamp-2">
                    {entry.summary}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
