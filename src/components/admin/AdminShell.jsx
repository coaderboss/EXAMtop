// src/components/admin/AdminShell.jsx
"use client";
import {
  Shield,
  RefreshCw,
  UserPlus,
  Activity,
  BarChart3,
  Users,
  Award,
  FolderKanban,
  Radio,
  AlertTriangle,
  History,
  CheckCircle2,
  XCircle,
  Info,
  X,
} from "./AdminIcons";

export const ADMIN_TABS = [
  { id: "pulse", label: "Pulse", icon: Activity },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "users", label: "Users", icon: Users },
  { id: "examiners", label: "Examiners & Txns", icon: Award },
  { id: "vault", label: "Exam Vault", icon: FolderKanban },
  { id: "radar", label: "Radar Ops", icon: Radio },
  { id: "errors", label: "System Health", icon: AlertTriangle },
  { id: "audit", label: "Audit Log", icon: History },
];

export function AdminLoadingSkeleton() {
  return (
    <div className="w-full max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5 animate-pulse">
      <div className="h-28 rounded-2xl bg-white border border-slate-200 p-5 flex items-center justify-between">
        <div className="space-y-2.5 w-64">
          <div className="h-3 w-28 rounded bg-slate-200" />
          <div className="h-6 w-52 rounded bg-slate-200" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-28 rounded-xl bg-slate-200" />
          <div className="h-9 w-28 rounded-xl bg-slate-200" />
        </div>
      </div>

      <div className="h-12 rounded-xl bg-white border border-slate-200" />

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div
            key={n}
            className="h-28 rounded-2xl bg-white border border-slate-200 p-4 space-y-3"
          >
            <div className="h-3 w-24 rounded bg-slate-200" />
            <div className="h-7 w-16 rounded bg-slate-200" />
          </div>
        ))}
      </div>

      <div className="h-72 rounded-2xl bg-white border border-slate-200" />
    </div>
  );
}

export function AdminCommandHeader({
  adminName,
  adminEmail,
  telemetry,
  isRefreshing,
  lastSyncedAt,
  onRefresh,
  onOpenBulkImport,
}) {
  const syncTimeLabel = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "—";

  return (
    <header className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#185FA5] text-white flex items-center justify-center shrink-0 shadow-sm">
            <Shield className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-blue-50 text-[#185FA5] border border-blue-200">
                Root Command Center
              </span>
              {telemetry.liveCandidatesCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  {telemetry.liveCandidatesCount} Live Now
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                  Radar Standby
                </span>
              )}
              {telemetry.unresolvedErrors > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                  {telemetry.unresolvedErrors} Alerts
                </span>
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight truncate m-0">
              Platform Operations &amp; Security
            </h1>
            <p className="text-xs text-slate-500 truncate mt-0.5 m-0">
              Signed in as <span className="font-semibold text-slate-700">{adminName || "Administrator"}</span>
              {adminEmail ? ` (${adminEmail})` : ""} • Synced {syncTimeLabel}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenBulkImport}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 transition-colors cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Bulk Provision CSV
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-[#185FA5] hover:bg-[#134d87] text-white shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`}
            />
            {isRefreshing ? "Syncing..." : "Sync Telemetry"}
          </button>
        </div>
      </div>
    </header>
  );
}

export function AdminTabRail({
  activeTab,
  onSelectTab,
  telemetry,
  vaultCounts = { all: 0, trash: 0 },
  auditCount,
  txnsCount = 0,
  pendingDisconnectCount = 0,
}) {
  return (
    <nav
      aria-label="Admin sections"
      className="bg-white border border-slate-200 rounded-2xl p-1.5 shadow-sm overflow-x-auto"
    >
      <div className="flex items-center gap-1 min-w-max">
        {ADMIN_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          let badge = null;
          let badgeStyle = "bg-slate-200 text-slate-700";

          if (tab.id === "users") badge = telemetry.totalUsers;
          else if (tab.id === "examiners" && txnsCount > 0) {
            badge = txnsCount;
            badgeStyle = "bg-emerald-50 text-emerald-700 border border-emerald-200";
          } else if (tab.id === "vault") {
            badge =
              vaultCounts.trash > 0
                ? `${vaultCounts.all ?? telemetry.totalTests} · ${vaultCounts.trash} Trash`
                : telemetry.totalTests;
            if (vaultCounts.trash > 0) {
              badgeStyle = "bg-amber-50 text-amber-700 border border-amber-200";
            }
          } else if (tab.id === "radar") {
            if (pendingDisconnectCount > 0) {
              badge = `${pendingDisconnectCount} Req`;
              badgeStyle = "bg-amber-50 text-amber-700 border border-amber-200";
            } else if (telemetry.activeRadarTests > 0) {
              badge = telemetry.activeRadarTests;
              badgeStyle = "bg-emerald-50 text-emerald-700 border border-emerald-200";
            }
          } else if (tab.id === "errors" && telemetry.unresolvedErrors > 0) {
            badge = telemetry.unresolvedErrors;
            badgeStyle = "bg-rose-50 text-rose-700 border border-rose-200";
          } else if (tab.id === "audit" && auditCount > 0) {
            badge = auditCount;
          }

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                isActive
                  ? "bg-[#185FA5] text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
              {badge !== null && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none ${
                    isActive ? "bg-white/20 text-white" : badgeStyle
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export function AdminToastStack({ toast, onDismiss }) {
  if (!toast || !toast.message) return null;
  const styles =
    toast.type === "error"
      ? "bg-rose-50 border-rose-200 text-rose-800"
      : toast.type === "info"
      ? "bg-blue-50 border-blue-200 text-blue-800"
      : "bg-emerald-50 border-emerald-200 text-emerald-800";

  const Icon =
    toast.type === "error"
      ? XCircle
      : toast.type === "info"
      ? Info
      : CheckCircle2;

  return (
    <div className="fixed top-20 right-4 z-[140] max-w-sm w-[calc(100%-2rem)]">
      <div
        role="status"
        className={`flex items-start gap-2.5 p-3.5 rounded-xl border shadow-lg ${styles}`}
      >
        <Icon className="w-4 h-4 shrink-0 mt-0.5" />
        <p className="text-xs font-semibold flex-1 m-0 leading-relaxed">
          {toast.message}
        </p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="p-0.5 rounded hover:bg-black/5 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export function AdminErrorBanner({ error, retrying, onRetry }) {
  if (!error) return null;
  return (
    <div
      role="alert"
      className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="text-xs font-extrabold text-rose-900 m-0">
            Telemetry Sync Interrupted
          </p>
          <p className="text-xs text-rose-700 mt-0.5 m-0 break-words">
            {error}
          </p>
        </div>
      </div>

      <button
        type="button"
        disabled={retrying}
        onClick={onRetry}
        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shrink-0 disabled:opacity-60 cursor-pointer"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${retrying ? "animate-spin" : ""}`} />
        {retrying ? "Retrying..." : "Retry Sync"}
      </button>
    </div>
  );
}
