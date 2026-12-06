// src/components/admin/AdminAnalyticsTab.jsx
"use client";
import { BarChart3, PieChart, Layers, Activity } from "./AdminIcons";

export function AdminAnalyticsTab({ telemetry }) {
  const series = telemetry.dailySeries || [];
  const maxVal = Math.max(
    1,
    ...series.map((d) => Math.max(d.testsCreated || 0, d.usersJoined || 0))
  );

  const totalAccounts = Math.max(1, telemetry.totalUsers || 1);
  const studentPct = Math.round((telemetry.studentCount / totalAccounts) * 100);
  const examinerPct = Math.round((telemetry.examinerCount / totalAccounts) * 100);
  const adminPct = Math.max(0, 100 - studentPct - examinerPct);

  const avgSubsPerTest =
    telemetry.totalTests > 0
      ? (telemetry.totalSubmissions / telemetry.totalTests).toFixed(1)
      : "0.0";
  const avgQsPerTest =
    telemetry.totalTests > 0
      ? (telemetry.totalQuestions / telemetry.totalTests).toFixed(1)
      : "0.0";

  // SVG Donut Arc math (circumference for r=44 is ~276.46)
  const C = 2 * Math.PI * 44;
  const studentLen = (studentPct / 100) * C;
  const examinerLen = (examinerPct / 100) * C;
  const adminLen = Math.max(0, C - studentLen - examinerLen);

  return (
    <div className="space-y-5">
      {/* Pure SVG 14-Day Velocity Chart + Role Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#185FA5] border border-blue-200 flex items-center justify-center">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 m-0">
                  14-Day Growth &amp; Exam Velocity
                </h2>
                <p className="text-xs text-slate-500 m-0">
                  Daily user signups and published tests (UTC buckets)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 text-[11px] font-bold">
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#185FA5]" />
                Tests Created
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                Users Joined
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox="0 0 700 220"
              className="w-full min-w-[460px] h-52"
              role="img"
              aria-label="14 day platform growth chart"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                const y = 180 - step * 145;
                return (
                  <g key={step}>
                    <line
                      x1="34"
                      y1={y}
                      x2="688"
                      y2={y}
                      stroke="var(--color-border-secondary, #E2E8F0)"
                      strokeDasharray={step === 0 ? undefined : "4 4"}
                    />
                    <text
                      x="26"
                      y={y + 4}
                      textAnchor="end"
                      fontSize="10"
                      fill="var(--color-text-secondary, #64748B)"
                    >
                      {Math.round(maxVal * step)}
                    </text>
                  </g>
                );
              })}

              {series.map((d, idx) => {
                const slotW = 650 / Math.max(1, series.length);
                const xBase = 40 + idx * slotW;
                const barW = Math.min(14, slotW * 0.32);
                const testH = Math.max(2, ((d.testsCreated || 0) / maxVal) * 145);
                const userH = Math.max(2, ((d.usersJoined || 0) / maxVal) * 145);

                return (
                  <g key={d.label}>
                    <rect
                      x={xBase + 4}
                      y={180 - testH}
                      width={barW}
                      height={testH}
                      rx="3"
                      fill="#185FA5"
                    >
                      <title>{`${d.label}: ${d.testsCreated} tests`}</title>
                    </rect>
                    <rect
                      x={xBase + 6 + barW}
                      y={180 - userH}
                      width={barW}
                      height={userH}
                      rx="3"
                      fill="#10B981"
                    >
                      <title>{`${d.label}: ${d.usersJoined} users`}</title>
                    </rect>
                    {(idx % 2 === 0 || idx === series.length - 1) && (
                      <text
                        x={xBase + barW + 4}
                        y="200"
                        textAnchor="middle"
                        fontSize="10"
                        fill="var(--color-text-secondary, #64748B)"
                      >
                        {d.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Account Composition SVG Donut */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center">
              <PieChart className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 m-0">
                Account Distribution
              </h2>
              <p className="text-xs text-slate-500 m-0">
                {telemetry.totalUsers.toLocaleString()} Verified Profiles
              </p>
            </div>
          </div>

          <div className="flex items-center justify-center py-2">
            <svg viewBox="0 0 120 120" className="w-36 h-36">
              <circle
                cx="60"
                cy="60"
                r="44"
                fill="none"
                stroke="var(--color-border-secondary, #E2E8F0)"
                strokeWidth="14"
              />
              <circle
                cx="60"
                cy="60"
                r="44"
                fill="none"
                stroke="#185FA5"
                strokeWidth="14"
                strokeDasharray={`${studentLen} ${C}`}
                strokeDashoffset="0"
                transform="rotate(-90 60 60)"
              />
              <circle
                cx="60"
                cy="60"
                r="44"
                fill="none"
                stroke="#10B981"
                strokeWidth="14"
                strokeDasharray={`${examinerLen} ${C}`}
                strokeDashoffset={-studentLen}
                transform="rotate(-90 60 60)"
              />
              <circle
                cx="60"
                cy="60"
                r="44"
                fill="none"
                stroke="#F59E0B"
                strokeWidth="14"
                strokeDasharray={`${adminLen} ${C}`}
                strokeDashoffset={-(studentLen + examinerLen)}
                transform="rotate(-90 60 60)"
              />
              <text
                x="60"
                y="57"
                textAnchor="middle"
                fontSize="16"
                fontWeight="800"
                fill="var(--color-text-primary, #0F172A)"
              >
                {telemetry.totalUsers}
              </text>
              <text
                x="60"
                y="72"
                textAnchor="middle"
                fontSize="9"
                fontWeight="600"
                fill="var(--color-text-secondary, #64748B)"
              >
                ACCOUNTS
              </text>
            </svg>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-slate-700 font-semibold">
                <span className="w-2.5 h-2.5 rounded-full bg-[#185FA5]" />
                Students
              </span>
              <span className="font-bold text-slate-900">
                {telemetry.studentCount} ({studentPct}%)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-slate-700 font-semibold">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                Examiners
              </span>
              <span className="font-bold text-slate-900">
                {telemetry.examinerCount} ({examinerPct}%)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-slate-700 font-semibold">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                Root Admins
              </span>
              <span className="font-bold text-slate-900">
                {telemetry.adminCount} ({adminPct}%)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Throughput Benchmarks */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
            <Layers className="w-3.5 h-3.5 text-[#185FA5]" />
            Avg Questions / Exam
          </div>
          <p className="text-2xl font-black text-slate-900 mt-1.5 m-0">
            {avgQsPerTest}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
            <Activity className="w-3.5 h-3.5 text-emerald-600" />
            Avg Submissions / Exam
          </div>
          <p className="text-2xl font-black text-slate-900 mt-1.5 m-0">
            {avgSubsPerTest}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="text-xs font-bold text-slate-500">
            Active Radar Enabled
          </div>
          <p className="text-2xl font-black text-slate-900 mt-1.5 m-0">
            {telemetry.activeRadarTests}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="text-xs font-bold text-slate-500">
            Suspended Accounts
          </div>
          <p className="text-2xl font-black text-rose-600 mt-1.5 m-0">
            {telemetry.blockedCount}
          </p>
        </div>
      </div>
    </div>
  );
}
