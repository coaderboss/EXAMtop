// src/components/student/radar/RadarFeedList.jsx
"use client";
import { motion } from "framer-motion";
import {
  getRadarExamStatus,
  formatRadarCountdown,
  parseRadarTimestampMs,
} from "../../../lib/radarEngine";

const STATUS_BADGE_MAP = {
  live: {
    stripe: "bg-emerald-500",
    pill: "bg-emerald-50 text-emerald-700 border-emerald-200",
    label: "Live Now",
  },
  upcoming: {
    stripe: "bg-amber-400",
    pill: "bg-amber-50 text-amber-700 border-amber-200",
    label: "Upcoming",
  },
  closed: {
    stripe: "bg-slate-300",
    pill: "bg-slate-100 text-slate-500 border-slate-200",
    label: "Closed",
  },
};

function getSubjectBadge(subject) {
  const s = String(subject || "").toLowerCase();
  if (s.includes("phys")) {
    return {
      bg: "bg-blue-50 text-blue-700 border-blue-200",
      icon: "ti ti-atom-2",
      label: subject || "Physics",
    };
  }
  if (s.includes("chem")) {
    return {
      bg: "bg-emerald-50 text-emerald-700 border-emerald-200",
      icon: "ti ti-flask",
      label: subject || "Chemistry",
    };
  }
  if (s.includes("math")) {
    return {
      bg: "bg-purple-50 text-purple-700 border-purple-200",
      icon: "ti ti-math-symbols",
      label: subject || "Mathematics",
    };
  }
  if (s.includes("bio")) {
    return {
      bg: "bg-rose-50 text-rose-700 border-rose-200",
      icon: "ti ti-dna",
      label: subject || "Biology",
    };
  }
  return {
    bg: "bg-slate-50 text-slate-700 border-slate-200",
    icon: "ti ti-book",
    label: subject || "General",
  };
}

function formatScheduleTime(dateString) {
  const ms = parseRadarTimestampMs(dateString);
  if (!Number.isFinite(ms)) return "Scheduled";
  return new Date(ms).toLocaleDateString("en-IN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function RadarFeedList({
  displayedTests,
  teacherCounts,
  totalTeacherScoped,
  educatorsCount,
  educatorMap,
  activeTeacher,
  statusTab,
  feedSearch,
  nowTick,
  isFetching,
  onStatusTabChange,
  onFeedSearchChange,
  onClearTeacherFilter,
  onJoinClick,
}) {
  const tabs = [
    { key: "all", label: "All", count: totalTeacherScoped, dot: null },
    {
      key: "live",
      label: "Live",
      count: teacherCounts.live,
      dot: "bg-emerald-500",
    },
    {
      key: "upcoming",
      label: "Upcoming",
      count: teacherCounts.upcoming,
      dot: null,
    },
    ...(teacherCounts.closed > 0 || statusTab === "closed"
      ? [{ key: "closed", label: "Closed", count: teacherCounts.closed, dot: null }]
      : []),
  ];

  return (
    <div className="lg:col-span-8 flex flex-col gap-4 w-full min-w-0">
      <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200/90 shadow-sm flex flex-col">
        {/* Feed Header & Animated Status Pill Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3.5 pb-3 border-b border-slate-100">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2 m-0 tracking-tight truncate">
              <i className="ti ti-broadcast text-indigo-600 text-base shrink-0"></i>
              <span className="truncate">
                {activeTeacher
                  ? `Exams by ${activeTeacher.name}`
                  : "Classroom Radar Feed"}
              </span>
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 font-medium mt-0.5 m-0">
              {displayedTests.length} test{displayedTests.length !== 1 ? "s" : ""}{" "}
              matching current view
            </p>
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-[11px] font-bold self-stretch sm:self-auto overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {tabs.map((tab) => {
              const active = statusTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => onStatusTabChange(tab.key)}
                  className={`relative flex-1 sm:flex-initial px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer flex items-center justify-center gap-1.5 z-10 ${
                    active
                      ? tab.key === "live"
                        ? "text-emerald-700"
                        : tab.key === "upcoming"
                          ? "text-amber-700"
                          : "text-slate-900"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="radarStatusPill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 bg-white rounded-lg shadow-sm -z-10"
                    />
                  )}
                  {tab.dot && (
                    <span className={`w-1.5 h-1.5 rounded-full ${tab.dot}`}></span>
                  )}
                  <span>
                    {tab.label} ({tab.count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Local Feed Search (shown cleanly once feed has 4+ exams) */}
        {totalTeacherScoped >= 4 && (
          <div className="relative mb-3">
            <i className="ti ti-search absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
            <input
              type="text"
              value={feedSearch}
              onChange={(e) => onFeedSearchChange(e.target.value)}
              placeholder="Filter feed by title, subject, or educator..."
              className="w-full pl-8 pr-8 py-2 bg-slate-50 border border-slate-200/80 rounded-xl text-xs font-medium text-slate-800 outline-none focus:border-indigo-400 focus:bg-white transition-all"
            />
            {feedSearch && (
              <button
                type="button"
                onClick={() => onFeedSearchChange("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <i className="ti ti-x text-xs"></i>
              </button>
            )}
          </div>
        )}

        {/* Active Educator Filter Banner */}
        {activeTeacher && (
          <div className="mb-3 p-2.5 rounded-xl bg-indigo-50/75 border border-indigo-200/80 flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-indigo-900 truncate">
              Educator: <strong>{activeTeacher.name}</strong> ({activeTeacher.code})
            </span>
            <button
              type="button"
              onClick={onClearTeacherFilter}
              className="font-bold text-indigo-700 hover:text-indigo-900 underline cursor-pointer shrink-0"
            >
              Show all
            </button>
          </div>
        )}

        {/* Exam Feed Body */}
        {isFetching ? (
          <div className="flex flex-col gap-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-32 bg-slate-100 rounded-xl animate-pulse"
              ></div>
            ))}
          </div>
        ) : displayedTests.length === 0 ? (
          <div className="text-center py-10 sm:py-12 px-4 border border-dashed border-slate-200 rounded-xl">
            <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3 text-xl">
              <i className="ti ti-calendar-off"></i>
            </div>
            <h3 className="text-sm font-bold text-slate-800 mb-1">
              {statusTab === "live"
                ? "No Live Exams Right Now"
                : statusTab === "upcoming"
                  ? "No Upcoming Scheduled Exams"
                  : statusTab === "closed"
                    ? "No Closed Exams"
                    : "No Exams on Radar"}
            </h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed m-0">
              {educatorsCount === 0
                ? "Follow your coaching teachers using their EXT code above to stream their live mock tests here."
                : "When your connected educators publish or schedule radar tests, they automatically appear here."}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {displayedTests.map((test) => {
              const status = getRadarExamStatus(test, nowTick);
              const statusMeta =
                STATUS_BADGE_MAP[status] || STATUS_BADGE_MAP.closed;
              const badge = getSubjectBadge(test.subject);
              const creator = educatorMap.get(test.creatorUid);
              const creatorDisplayName = creator?.name || test.creatorName;
              const startsIn =
                status === "upcoming"
                  ? formatRadarCountdown(test.openDate, nowTick)
                  : null;
              const endsIn =
                status === "live"
                  ? formatRadarCountdown(test.closeDate || test.expiryDate, nowTick)
                  : null;

              return (
                <div
                  key={test.id || test.title}
                  className="bg-white rounded-xl border border-slate-200/90 hover:border-indigo-300 hover:shadow-md transition-all overflow-hidden flex flex-col"
                >
                  <div className={`h-1 w-full ${statusMeta.stripe}`}></div>

                  <div className="p-3.5 sm:p-4 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10px] font-bold border ${badge.bg}`}
                          >
                            <i className={badge.icon}></i> {badge.label}
                          </span>
                          {creatorDisplayName && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-medium text-slate-600 bg-slate-100 border border-slate-200">
                              <i className="ti ti-user text-slate-400"></i>{" "}
                              {creatorDisplayName}
                            </span>
                          )}
                        </div>

                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${statusMeta.pill}`}
                        >
                          {status === "live" && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                          )}
                          {status === "upcoming" && (
                            <i className="ti ti-calendar-time text-xs"></i>
                          )}
                          {statusMeta.label}
                        </span>
                      </div>

                      <h3 className="text-sm sm:text-base font-black text-slate-900 m-0 leading-snug">
                        {test.title}
                      </h3>

                      {test.radarNote && (
                        <div className="mt-2 p-2 rounded-lg bg-amber-50/75 border border-amber-200/75 text-[11px] font-medium text-amber-900 flex items-start gap-1.5">
                          <i className="ti ti-pin text-amber-600 mt-0.5 text-xs shrink-0"></i>
                          <span>{test.radarNote}</span>
                        </div>
                      )}

                      <div className="flex items-center gap-3 sm:gap-4 text-[11px] font-semibold text-slate-500 mt-2 flex-wrap">
                        <span className="flex items-center gap-1">
                          <i className="ti ti-clock text-slate-400"></i>{" "}
                          {test.duration || 0} Mins
                        </span>
                        <span className="flex items-center gap-1">
                          <i className="ti ti-target text-slate-400"></i>{" "}
                          {test.totalMarks || 0} Marks
                        </span>
                        {Number(test.questionCount) > 0 && (
                          <span className="flex items-center gap-1">
                            <i className="ti ti-list-check text-slate-400"></i>{" "}
                            {test.questionCount} Qs
                          </span>
                        )}
                        <span className="flex items-center gap-1">
                          <i className="ti ti-key text-blue-500"></i>
                          {test.directEntry
                            ? "Direct Join (No Code)"
                            : "Code Protected"}
                        </span>
                      </div>
                    </div>

                    {/* Footer Bar: Stacks neatly on mobile for comfortable CTA tap */}
                    <div className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div>
                        {status === "upcoming" ? (
                          <span className="text-[11px] font-bold text-amber-700 flex items-center gap-1.5 flex-wrap">
                            <span className="inline-flex items-center gap-1">
                              <i className="ti ti-calendar-time"></i>
                              Opens: {formatScheduleTime(test.openDate)}
                            </span>
                            {startsIn && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-extrabold">
                                Starts in {startsIn}
                              </span>
                            )}
                          </span>
                        ) : status === "live" ? (
                          <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1.5 flex-wrap">
                            <span className="inline-flex items-center gap-1">
                              <i className="ti ti-circle-check"></i>
                              Window Active
                            </span>
                            {endsIn && endsIn !== "Now" && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                                Closes in {endsIn}
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-medium">
                            Intake window expired
                          </span>
                        )}
                      </div>

                      {status === "live" ? (
                        <button
                          type="button"
                          onClick={() => onJoinClick(test)}
                          className={`w-full sm:w-auto min-h-[38px] px-4 py-2 rounded-xl text-xs font-bold transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer shadow-sm ${
                            test.directEntry
                              ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                              : "bg-blue-600 hover:bg-blue-700 text-white"
                          }`}
                        >
                          {test.directEntry ? (
                            <>
                              <i className="ti ti-bolt text-sm"></i>
                              <span>Direct Join</span>
                            </>
                          ) : (
                            <>
                              <i className="ti ti-key text-sm"></i>
                              <span>Join with Code</span>
                            </>
                          )}
                        </button>
                      ) : status === "upcoming" ? (
                        <button
                          type="button"
                          disabled
                          className="w-full sm:w-auto min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 text-slate-400 font-bold text-xs flex items-center justify-center gap-1 cursor-not-allowed"
                        >
                          <i className="ti ti-lock text-xs"></i>
                          <span>Locked Until Start</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
