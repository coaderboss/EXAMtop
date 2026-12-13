// src/components/examiner/DashboardWidgets.jsx
"use client";
import { memo } from "react";
import {
  buildMonthCalendarMatrix,
  getDashboardSubjectStyle,
  selectDashboardPulse,
  toCalendarDayKey,
} from "../../lib/examinerDashboard";

const WEEKDAY_HEADERS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

/**
 * Architectural Ceramic & Cobalt Skeleton aligned with mobile calendar-first order.
 */
export function DashboardSkeleton() {
  return (
    <div className="w-full max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 py-3.5 sm:py-6 space-y-4 sm:space-y-5 animate-pulse">
      <div className="h-32 sm:h-28 bg-slate-100 border border-slate-200 rounded-2xl" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="order-2 lg:order-1 lg:col-span-12 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-28 sm:h-32 bg-slate-100 border border-slate-200 rounded-2xl"
            />
          ))}
        </div>
        <div className="order-1 lg:order-3 lg:col-span-4 h-72 bg-slate-100 border border-slate-200 rounded-2xl" />
        <div className="order-3 lg:order-2 lg:col-span-8 h-64 bg-slate-100 border border-slate-200 rounded-2xl" />
      </div>
    </div>
  );
}

/**
 * Hero Command Bar: Crisp Educator Identity, #EXT code copy pill, and compact 1-row action strip.
 */
export const DashboardCommandHeader = memo(function DashboardCommandHeader({
  displayName,
  greetingText,
  examinerCode,
  copiedCode,
  followersCount,
  radarCount,
  tokens,
  totalTests,
  onCopyCode,
  onNavigate,
}) {
  const firstName = displayName?.trim()?.split(" ")[0] || "Educator";
  const initial = firstName[0]?.toUpperCase() || "E";
  const remainingCredits = tokens.free + tokens.premium;

  return (
    <header className="bg-white border border-slate-200 rounded-2xl shadow-[0_1px_4px_rgba(15,23,42,0.04)] overflow-hidden">
      <div className="h-1 w-full bg-[#185FA5]" />
      <div className="p-3.5 sm:p-5 lg:p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 sm:gap-5">
        {/* Identity & Status Strip */}
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <div className="w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 rounded-xl bg-[#185FA5] text-white flex items-center justify-center text-base sm:text-xl font-black shrink-0 shadow-sm">
            {initial}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-2xl font-black text-slate-900 tracking-tight leading-tight m-0 truncate">
                {greetingText}, {firstName}
              </h1>
              {radarCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {radarCount} Radar
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 mt-1.5 flex-wrap">
              {examinerCode && (
                <button
                  type="button"
                  onClick={onCopyCode}
                  className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg text-[11px] sm:text-xs font-mono font-bold bg-slate-100 hover:bg-blue-50 text-slate-800 hover:text-blue-700 border border-slate-200 hover:border-blue-200 transition-colors cursor-pointer active:scale-95"
                  title="Copy Educator Code for students"
                >
                  <span className="text-slate-400">#</span>
                  <span>{examinerCode}</span>
                  <i
                    className={`ti ${
                      copiedCode
                        ? "ti-check text-emerald-600"
                        : "ti-copy text-slate-400"
                    } text-xs`}
                  />
                  {copiedCode && (
                    <span className="font-sans text-[10px] font-bold text-emerald-600">
                      Copied
                    </span>
                  )}
                </button>
              )}

              <span className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg text-[11px] sm:text-xs font-semibold bg-slate-50 text-slate-700 border border-slate-200 tabular-nums">
                <i className="ti ti-users text-slate-400 text-xs" />
                {followersCount}
                <span className="hidden sm:inline">Followers</span>
              </span>

              <span className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg text-[11px] sm:text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 tabular-nums">
                <i className="ti ti-bolt text-xs" />
                {tokens.unlimited
                  ? "Unlimited"
                  : `${remainingCredits} Credits`}
              </span>
            </div>
          </div>
        </div>

        {/* Single Horizontal Action Bar across Mobile & Desktop */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 pt-2.5 xl:pt-0 border-t xl:border-t-0 border-slate-100 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate("/create")}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white bg-[#185FA5] hover:bg-[#0C447C] transition-colors active:scale-95 cursor-pointer shadow-sm whitespace-nowrap"
          >
            <i className="ti ti-plus text-sm" />
            <span>Create Exam</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("/tests")}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-colors active:scale-95 cursor-pointer whitespace-nowrap"
          >
            <i className="ti ti-folders text-slate-500 text-sm" />
            <span>Vault</span>
            <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-extrabold tabular-nums">
              {totalTests}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("/results")}
            className="inline-flex items-center justify-center gap-1 px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-colors active:scale-95 cursor-pointer whitespace-nowrap"
          >
            <i className="ti ti-trophy text-amber-600 text-sm" />
            <span className="hidden sm:inline">Ranks</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("/pricing")}
            className="inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-xl text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 transition-colors active:scale-95 cursor-pointer shrink-0"
            title="Manage Quota & Plan"
            aria-label="Manage Quota & Plan"
          >
            <i className="ti ti-credit-card text-sm sm:text-base" />
          </button>
        </div>
      </div>
    </header>
  );
});

/**
 * Conditional Action Banner: surfaces pending manual grading or low token credits cleanly.
 */
export const DashboardActionStrip = memo(function DashboardActionStrip({
  pendingEvaluations,
  tokens,
  onOpenTestTab,
  onNavigate,
}) {
  const remainingCredits = tokens.free + tokens.premium;
  const lowQuota = !tokens.unlimited && remainingCredits <= 3;

  if (pendingEvaluations.length === 0 && !lowQuota) return null;

  const firstPending = pendingEvaluations[0];

  return (
    <section
      aria-label="Action Items"
      className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3"
    >
      {pendingEvaluations.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-white border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
              <i className="ti ti-edit text-sm" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-slate-900 truncate">
                {pendingEvaluations.length} Manual{" "}
                {pendingEvaluations.length === 1 ? "Assessment" : "Assessments"}{" "}
                Pending
              </div>
              <div className="text-[11px] font-medium text-amber-700 truncate">
                {firstPending?.title} · {firstPending?._subCount || 0} subs
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              firstPending
                ? onOpenTestTab(firstPending.id, "submissions")
                : onNavigate("/tests")
            }
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#185FA5] hover:bg-[#0C447C] text-white shrink-0 cursor-pointer transition-colors"
          >
            Evaluate
          </button>
        </div>
      )}

      {lowQuota && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-white border border-rose-200 text-rose-700 flex items-center justify-center shrink-0">
              <i className="ti ti-wallet text-sm" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-slate-900 truncate">
                Low Quota ({remainingCredits} left)
              </div>
              <div className="text-[11px] font-medium text-rose-700 truncate">
                Top up credits for new exams
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("/pricing")}
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shrink-0 cursor-pointer transition-colors"
          >
            Top Up
          </button>
        </div>
      )}
    </section>
  );
});

/**
 * 4 Data-Accurate Telemetry Cards (Responsive 2x2 Mobile / 4-Col Desktop).
 */
export const TelemetryMetricGrid = memo(function TelemetryMetricGrid({
  counts,
  tokens,
  followersCount,
  radarCount,
  examinerCode,
  copiedCode,
  onCopyCode,
  onNavigate,
}) {
  const total = counts.total || 0;
  const livePct = total > 0 ? Math.round((counts.live / total) * 100) : 0;
  const schedPct = total > 0 ? Math.round((counts.upcoming / total) * 100) : 0;
  const closedPct = Math.max(0, 100 - livePct - schedPct);
  const remainingCredits = tokens.free + tokens.premium;

  return (
    <section
      aria-label="Key Metrics"
      className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4"
    >
      {/* 1. Assessments Breakdown */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-5 flex flex-col justify-between shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Assessments
            </span>
            <div className="text-xl sm:text-3xl font-black text-slate-900 mt-0.5 sm:mt-1 tabular-nums leading-none">
              {total}
            </div>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center shrink-0">
            <i className="ti ti-folders text-sm sm:text-lg" />
          </div>
        </div>

        <div className="my-2.5 sm:my-3.5 space-y-1.5">
          <div className="w-full h-1.5 sm:h-2 bg-slate-100 rounded-full overflow-hidden flex">
            {livePct > 0 && (
              <div
                className="h-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${livePct}%` }}
                title={`Live: ${counts.live}`}
              />
            )}
            {schedPct > 0 && (
              <div
                className="h-full bg-amber-400 transition-all duration-500"
                style={{ width: `${schedPct}%` }}
                title={`Scheduled: ${counts.upcoming}`}
              />
            )}
            {total > 0 && closedPct > 0 && (
              <div
                className="h-full bg-slate-300 transition-all duration-500"
                style={{ width: `${closedPct}%` }}
                title={`Closed: ${counts.closed}`}
              />
            )}
          </div>
          <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-semibold text-slate-500 tabular-nums">
            <span>{counts.live} Live</span>
            <span>{counts.upcoming} Sched</span>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] sm:text-xs">
          <span className="text-slate-400 font-medium tabular-nums truncate">
            {counts.totalQuestions} Qs
          </span>
          <button
            type="button"
            onClick={() => onNavigate("/tests")}
            className="font-bold text-blue-700 hover:underline cursor-pointer shrink-0"
          >
            Vault →
          </button>
        </div>
      </div>

      {/* 2. Student Submissions & Release Ratio */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-5 flex flex-col justify-between shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Submissions
            </span>
            <div className="text-xl sm:text-3xl font-black text-slate-900 mt-0.5 sm:mt-1 tabular-nums leading-none">
              {counts.totalSubmissions}
            </div>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
            <i className="ti ti-users-group text-sm sm:text-lg" />
          </div>
        </div>

        <div className="my-2.5 sm:my-3.5 space-y-1.5">
          <div className="w-full h-1.5 sm:h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all duration-500"
              style={{
                width: `${counts.totalSubmissions > 0 ? counts.releasedPct : 0}%`,
              }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-semibold text-slate-500 tabular-nums">
            <span className="truncate">
              {counts.totalSubmissions > 0
                ? `${counts.releasedPct}% Published`
                : "No entries"}
            </span>
            {counts.pendingSubmissions > 0 && (
              <span className="text-amber-700 font-bold shrink-0">
                {counts.pendingSubmissions} Hold
              </span>
            )}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] sm:text-xs">
          <span className="text-slate-400 font-medium truncate">
            Real-time sync
          </span>
          <button
            type="button"
            onClick={() => onNavigate("/tests")}
            className="font-bold text-emerald-700 hover:underline cursor-pointer shrink-0"
          >
            Review →
          </button>
        </div>
      </div>

      {/* 3. Creation Quota & Plan */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-5 flex flex-col justify-between shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Exam Quota
            </span>
            <div className="text-lg sm:text-2xl lg:text-3xl font-black text-slate-900 mt-0.5 sm:mt-1 tabular-nums leading-none truncate">
              {tokens.unlimited ? "Unlimited" : remainingCredits}
            </div>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
            <i className="ti ti-bolt text-sm sm:text-lg" />
          </div>
        </div>

        <div className="my-2.5 sm:my-3.5 space-y-1.5">
          <div className="grid grid-cols-6 gap-1">
            {[1, 2, 3, 4, 5, 6].map((slot) => {
              const filled = tokens.unlimited || remainingCredits >= slot * 2;
              return (
                <div
                  key={slot}
                  className={`h-1.5 sm:h-2 rounded-sm ${
                    filled ? "bg-amber-500" : "bg-slate-100"
                  }`}
                />
              );
            })}
          </div>
          <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-semibold text-slate-500 tabular-nums">
            <span>{tokens.unlimited ? "Unlimited" : "Credits"}</span>
            <span className="text-amber-700 font-bold truncate">
              {tokens.unlimited
                ? tokens.daysRemaining > 0
                  ? `${tokens.daysRemaining}d Pro`
                  : "Pro"
                : tokens.premium > 0
                  ? `${tokens.premium} Paid`
                  : "Free"}
            </span>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] sm:text-xs">
          <span className="text-slate-400 font-medium truncate">
            {tokens.free}F · {tokens.premium}P
          </span>
          <button
            type="button"
            onClick={() => onNavigate("/pricing")}
            className="font-bold text-amber-700 hover:underline cursor-pointer shrink-0"
          >
            <span className="sm:hidden">Plans →</span>
            <span className="hidden sm:inline">Plans &amp; Logs →</span>
          </button>
        </div>
      </div>

      {/* 4. Classroom Radar Reach */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-5 flex flex-col justify-between shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Radar Reach
            </span>
            <div className="text-xl sm:text-3xl font-black text-slate-900 mt-0.5 sm:mt-1 tabular-nums leading-none">
              {followersCount}
            </div>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-teal-50 text-teal-700 border border-teal-200 flex items-center justify-center shrink-0">
            <i className="ti ti-radar text-sm sm:text-lg" />
          </div>
        </div>

        <div className="my-2.5 sm:my-3.5 space-y-1.5">
          <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-semibold">
            <span className="text-slate-500">Broadcast</span>
            {radarCount > 0 ? (
              <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {radarCount} Active
              </span>
            ) : (
              <span className="text-slate-400">Standby</span>
            )}
          </div>
          <div className="w-full h-1.5 sm:h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                radarCount > 0 ? "bg-teal-500 w-full" : "bg-slate-200 w-1/4"
              }`}
            />
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] sm:text-xs">
          <span className="font-mono text-slate-400 truncate">
            {examinerCode ? `#${examinerCode}` : "No Code"}
          </span>
          {examinerCode && (
            <button
              type="button"
              onClick={onCopyCode}
              className="font-bold text-blue-700 hover:underline cursor-pointer shrink-0"
            >
              {copiedCode ? "Copied" : "Copy ID"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
});

/**
 * Sleek Snapshot Panel: Strictly shows max 2 recent tests + 1 optional live Radar test as 3rd slot.
 * Designed as an uncluttered pulse overview (NOT a full Vault replica).
 */
export const RecentPulsePanel = memo(function RecentPulsePanel({
  validTests,
  radarExams,
  totalCount,
  onSelectTest,
  onNavigate,
}) {
  const pulseItems = selectDashboardPulse(validTests, radarExams);

  return (
    <section
      aria-label="Recent Assessments Snapshot"
      className="bg-white border border-slate-200 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden"
    >
      <div className="px-4 py-3 sm:px-5 sm:py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center shrink-0">
            <i className="ti ti-bolt text-sm" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-black text-slate-900 m-0 truncate">
              Recent Activity Snapshot
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("/tests")}
          className="text-[11px] sm:text-xs font-bold text-blue-700 hover:underline flex items-center gap-1 cursor-pointer shrink-0"
        >
          <span>Vault ({totalCount})</span>
          <i className="ti ti-arrow-right text-xs" />
        </button>
      </div>

      {pulseItems.length === 0 ? (
        <div className="p-6 sm:p-8 text-center">
          <p className="text-xs text-slate-500 mb-3">
            No assessments created yet. Launch your first exam to see quick activity here.
          </p>
          <button
            type="button"
            onClick={() => onNavigate("/create")}
            className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#185FA5] hover:bg-[#0C447C] cursor-pointer"
          >
            Create First Exam
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {pulseItems.map((t) => {
            const badge = getDashboardSubjectStyle(t.subject);
            const isRadarSlot = t._pulseKind === "radar";
            const isLive = t._status === "live";
            const isUpcoming = t._status === "upcoming";

            const stripColor = isRadarSlot
              ? "bg-[#185FA5]"
              : isLive
                ? "bg-emerald-500"
                : isUpcoming
                  ? "bg-amber-400"
                  : "bg-slate-300";

            return (
              <button
                key={`${t._pulseKind}-${t.id}`}
                type="button"
                onClick={() => onSelectTest(t.id)}
                className="w-full text-left relative px-4 py-3 sm:px-5 sm:py-3.5 hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 cursor-pointer group"
              >
                <span
                  className={`absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full ${stripColor}`}
                />

                <div className="flex items-center gap-3 min-w-0 flex-1 pl-1">
                  <div
                    className={`w-9 h-9 rounded-xl border flex items-center justify-center text-base shrink-0 ${badge.chip}`}
                  >
                    <i className={badge.icon} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-blue-700 transition-colors truncate">
                        {t.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 mt-0.5 tabular-nums truncate">
                      <span className="font-mono font-bold text-slate-600">
                        #{t.code}
                      </span>
                      <span>·</span>
                      <span className="truncate">{t.subject || "General"}</span>
                      <span>·</span>
                      <span className="shrink-0">
                        {t._subCount} {t._subCount === 1 ? "sub" : "subs"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isRadarSlot ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200">
                      <i className="ti ti-radar text-xs" />
                      On Radar
                    </span>
                  ) : isLive ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Live
                    </span>
                  ) : isUpcoming ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200">
                      Scheduled
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-500 border border-slate-200">
                      Closed
                    </span>
                  )}

                  <i className="ti ti-chevron-right text-sm text-slate-400 group-hover:text-blue-700 group-hover:translate-x-0.5 transition-all" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
});

/**
 * Compact Full 7-Column Interactive Month Calendar & Selected Day Agenda.
 */
export const MonthlyScheduleWidget = memo(function MonthlyScheduleWidget({
  currentMonthDate,
  selectedDate,
  scheduledByDayKey,
  onPrevMonth,
  onNextMonth,
  onJumpToday,
  onSelectDate,
  onSelectTest,
}) {
  const cells = buildMonthCalendarMatrix(currentMonthDate);
  const todayKey = toCalendarDayKey(new Date());
  const selectedKey = toCalendarDayKey(selectedDate);
  const examsOnSelected = scheduledByDayKey.get(selectedKey) || [];

  const monthTitle = currentMonthDate.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });

  return (
    <section
      aria-label="Exam Schedule Calendar"
      className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]"
    >
      <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-100">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center shrink-0">
            <i className="ti ti-calendar-event text-sm" />
          </div>
          <h2 className="text-xs sm:text-sm font-black text-slate-900 truncate m-0">
            {monthTitle}
          </h2>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onJumpToday}
            className="px-2 py-1 rounded-lg text-[10px] font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            onClick={onPrevMonth}
            aria-label="Previous month"
            className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 transition-colors cursor-pointer"
          >
            <i className="ti ti-chevron-left text-xs" />
          </button>
          <button
            type="button"
            onClick={onNextMonth}
            aria-label="Next month"
            className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 transition-colors cursor-pointer"
          >
            <i className="ti ti-chevron-right text-xs" />
          </button>
        </div>
      </div>

      {/* Weekday Header */}
      <div className="grid grid-cols-7 gap-1 mb-1 text-center">
        {WEEKDAY_HEADERS.map((wd) => (
          <div
            key={wd}
            className="text-[10px] font-bold uppercase tracking-wider text-slate-400 py-0.5"
          >
            {wd}
          </div>
        ))}
      </div>

      {/* Full Month 7-Col Matrix */}
      <div className="grid grid-cols-7 gap-1 mb-3">
        {cells.map((cell) => {
          if (cell.type === "empty") {
            return <div key={cell.key} className="h-8 sm:h-9" />;
          }
          const isSelected = cell.dayKey === selectedKey;
          const isToday = cell.dayKey === todayKey;
          const dayExams = scheduledByDayKey.get(cell.dayKey);
          const hasExam = Boolean(dayExams && dayExams.length > 0);

          return (
            <button
              key={cell.key}
              type="button"
              onClick={() => onSelectDate(cell.date)}
              className={`h-8 sm:h-9 rounded-lg flex flex-col items-center justify-center text-[11px] sm:text-xs font-bold tabular-nums transition-colors cursor-pointer relative ${
                isSelected
                  ? "bg-[#185FA5] text-white shadow-sm"
                  : isToday
                    ? "bg-blue-50 text-blue-700 border border-blue-200"
                    : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              <span>{cell.day}</span>
              {hasExam && (
                <span
                  className={`w-1 h-1 rounded-full mt-0.5 ${
                    isSelected ? "bg-white" : "bg-emerald-500"
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Selected Day Schedule */}
      <div className="pt-2.5 border-t border-slate-100">
        <div className="flex items-center justify-between text-[11px] font-bold mb-2">
          <span className="text-slate-500 uppercase tracking-wider">
            {selectedKey === todayKey
              ? "Today's Schedule"
              : selectedDate.toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                })}
          </span>
          <span className="text-blue-700 tabular-nums">
            {examsOnSelected.length}{" "}
            {examsOnSelected.length === 1 ? "Exam" : "Exams"}
          </span>
        </div>

        {examsOnSelected.length === 0 ? (
          <div className="py-2.5 px-3 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-[11px] text-slate-400">
            No exams scheduled on this date.
          </div>
        ) : (
          <div className="space-y-1.5">
            {examsOnSelected.map((t) => {
              const dt = new Date(t.openDate);
              const validDt = Number.isFinite(dt.getTime());
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTest(t.id)}
                  className="w-full text-left p-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 transition-colors flex items-center justify-between gap-2 cursor-pointer group"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate group-hover:text-blue-700">
                      {t.title}
                    </div>
                    <div className="text-[11px] text-slate-500 font-medium flex items-center gap-1.5 mt-0.5 tabular-nums">
                      <span className="text-blue-700 font-bold">
                        {validDt
                          ? dt.toLocaleTimeString("en-IN", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "Scheduled"}
                      </span>
                      <span>·</span>
                      <span className="font-mono">#{t.code}</span>
                    </div>
                  </div>
                  <i className="ti ti-arrow-right text-xs text-slate-400 group-hover:text-blue-700 shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
});

/**
 * Subject Distribution Matrix using crisp horizontal progress bars.
 */
export const SubjectMatrixWidget = memo(function SubjectMatrixWidget({
  topSubjects,
  totalTests,
}) {
  return (
    <section
      aria-label="Subject Distribution"
      className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]"
    >
      <div className="flex items-center gap-2 mb-3 pb-2 border-b border-slate-100">
        <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 flex items-center justify-center shrink-0">
          <i className="ti ti-chart-bar text-sm" />
        </div>
        <h2 className="text-xs sm:text-sm font-black text-slate-900 m-0">
          Subject Breakdown
        </h2>
      </div>

      {topSubjects.length === 0 ? (
        <p className="text-xs text-slate-400 py-2 text-center m-0">
          Subject stats appear once you create exams.
        </p>
      ) : (
        <div className="space-y-2.5">
          {topSubjects.map(([subj, count]) => {
            const pct =
              totalTests > 0 ? Math.round((count / totalTests) * 100) : 0;
            const style = getDashboardSubjectStyle(subj);
            return (
              <div key={subj} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700 flex items-center gap-1.5 truncate pr-2">
                    <i className={`${style.icon} text-slate-400 text-xs`} />
                    <span className="truncate">{subj}</span>
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 tabular-nums shrink-0">
                    {count} ({pct}%)
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${style.bar} rounded-full transition-all duration-500`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
});
