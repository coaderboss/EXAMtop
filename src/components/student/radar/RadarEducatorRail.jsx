// src/components/student/radar/RadarEducatorRail.jsx
"use client";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

export default function RadarEducatorRail({
  educatorProfiles,
  educatorStatsMap,
  disconnectStatuses = {},
  totalTestsCount,
  activeTeacher,
  isFetching,
  onSelectTeacher,
  onApplyDisconnect,
}) {
  const [mobileManageOpen, setMobileManageOpen] = useState(false);

  return (
    <>
      {/* PHONE & TABLET (< lg): Horizontal 1-Thumb Chip Rail + Expandable Manage Drawer */}
      <div className="lg:hidden mb-3.5">
        {isFetching ? (
          <div className="flex items-center gap-2 overflow-hidden">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-9 w-28 rounded-xl bg-slate-100 animate-pulse shrink-0"
              ></div>
            ))}
          </div>
        ) : educatorProfiles.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-3 flex items-center gap-2.5 text-xs text-slate-500">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <i className="ti ti-user-plus text-sm"></i>
            </div>
            <span className="font-medium leading-snug">
              No educators connected yet. Enter an{" "}
              <strong className="text-slate-700">EXT code</strong> above to sync
              their live exams.
            </span>
          </div>
        ) : (
          <div className="bg-white border border-slate-200/90 rounded-2xl p-2.5 shadow-sm">
            <div className="flex items-center justify-between gap-2 px-1 mb-2">
              <span className="text-[11px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <i className="ti ti-users text-indigo-600 text-sm"></i>
                Educators ({educatorProfiles.length})
              </span>
              <button
                type="button"
                onClick={() => setMobileManageOpen((prev) => !prev)}
                className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 border border-indigo-100 cursor-pointer"
              >
                <i className={`ti ${mobileManageOpen ? "ti-chevron-up" : "ti-adjustments-horizontal"} text-xs`}></i>
                <span>{mobileManageOpen ? "Close" : "Manage"}</span>
              </button>
            </div>

            {/* Horizontal Swipe Chip Rail */}
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => onSelectTeacher(null)}
                className={`px-3 py-2 rounded-xl border text-xs font-bold whitespace-nowrap flex items-center gap-1.5 shrink-0 transition-all cursor-pointer ${
                  !activeTeacher
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                }`}
              >
                <i className="ti ti-radar text-xs"></i>
                <span>All</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                    !activeTeacher
                      ? "bg-white/20 text-white"
                      : "bg-white text-slate-600 border border-slate-200"
                  }`}
                >
                  {totalTestsCount}
                </span>
              </button>

              {educatorProfiles.map((prof) => {
                const stats = educatorStatsMap?.[prof.uid] || {
                  all: 0,
                  live: 0,
                };
                const isSelected = activeTeacher?.uid === prof.uid;

                return (
                  <button
                    key={prof.uid}
                    type="button"
                    onClick={() => onSelectTeacher(isSelected ? null : prof)}
                    className={`px-3 py-2 rounded-xl border text-xs font-bold whitespace-nowrap flex items-center gap-1.5 shrink-0 transition-all cursor-pointer ${
                      isSelected
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <span className="max-w-[125px] truncate">{prof.name}</span>
                    {stats.live > 0 ? (
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                          isSelected
                            ? "bg-emerald-400/25 text-white"
                            : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        }`}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                        {stats.live}
                      </span>
                    ) : (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${
                          isSelected
                            ? "bg-white/20 text-white"
                            : "bg-white text-slate-500 border border-slate-200"
                        }`}
                      >
                        {stats.all}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Expandable Manage Connections Drawer on Phone */}
            <AnimatePresence initial={false}>
              {mobileManageOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.18, ease: "easeOut" }}
                  className="overflow-hidden"
                >
                  <div className="pt-2.5 mt-2.5 border-t border-slate-100 flex flex-col gap-2">
                    {educatorProfiles.map((prof) => {
                      const stats = educatorStatsMap?.[prof.uid] || {
                        all: 0,
                        live: 0,
                      };
                      const discInfo = disconnectStatuses?.[prof.uid];
                      const isPendingDisc = discInfo?.status === "pending";

                      return (
                        <div
                          key={prof.uid}
                          className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {prof.name}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500 truncate">
                              {prof.code} • {stats.all} exam{stats.all !== 1 ? "s" : ""}
                            </div>
                            {discInfo?.status === "rejected" && discInfo?.adminNote && (
                              <div className="text-[10px] font-semibold text-rose-600 truncate mt-0.5">
                                Admin: {discInfo.adminNote}
                              </div>
                            )}
                          </div>

                          {isPendingDisc ? (
                            <span
                              title="Disconnection request pending Administrator review"
                              className="px-2.5 py-1.5 rounded-lg text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-200 inline-flex items-center gap-1 shrink-0"
                            >
                              <i className="ti ti-clock-hour-4 text-xs"></i>
                              <span>Pending Admin</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) =>
                                onApplyDisconnect(e, prof.uid, prof.name)
                              }
                              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                            >
                              <i className="ti ti-unlink text-xs"></i>
                              <span>Request Disconnect</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* DESKTOP (lg+): Left 4-Col Connected Educators Rail */}
      <div className="hidden lg:flex lg:col-span-4 flex-col gap-4 w-full min-w-0">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-3 pb-2.5 border-b border-slate-100">
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5 m-0">
              <i className="ti ti-users text-indigo-600 text-base"></i>
              My Educators ({educatorProfiles.length})
            </h3>
            {activeTeacher && (
              <button
                type="button"
                onClick={() => onSelectTeacher(null)}
                className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 transition-colors cursor-pointer"
              >
                Show All Tests
              </button>
            )}
          </div>

          <div className="mb-2.5">
            <button
              type="button"
              onClick={() => onSelectTeacher(null)}
              className={`w-full p-2.5 rounded-xl border text-left flex items-center justify-between transition-colors cursor-pointer ${
                !activeTeacher
                  ? "bg-indigo-50/75 border-indigo-300 text-indigo-900 font-bold"
                  : "bg-slate-50/50 border-slate-200/80 text-slate-600 hover:bg-slate-100"
              }`}
            >
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs">
                  <i className="ti ti-radar"></i>
                </div>
                <span className="text-xs font-bold">All Followed Educators</span>
              </div>
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                {totalTestsCount}
              </span>
            </button>
          </div>

          {isFetching ? (
            <div className="flex flex-col gap-2">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-14 bg-slate-100 rounded-xl animate-pulse"
                ></div>
              ))}
            </div>
          ) : educatorProfiles.length === 0 ? (
            <div className="text-center py-6 px-3 border border-dashed border-slate-200 rounded-xl">
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-2 text-lg">
                <i className="ti ti-user-plus"></i>
              </div>
              <h4 className="text-xs font-bold text-slate-700 mb-0.5">
                No Educators Connected
              </h4>
              <p className="text-[11px] text-slate-400 leading-snug m-0">
                Enter an EXT code in the search bar above to follow your teacher.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {educatorProfiles.map((prof) => {
                const stats = educatorStatsMap?.[prof.uid] || {
                  all: 0,
                  live: 0,
                };
                const isSelected = activeTeacher?.uid === prof.uid;
                const discInfo = disconnectStatuses?.[prof.uid];
                const isPendingDisc = discInfo?.status === "pending";

                return (
                  <div
                    key={prof.uid}
                    onClick={() => onSelectTeacher(isSelected ? null : prof)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectTeacher(isSelected ? null : prof);
                      }
                    }}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-2.5 cursor-pointer transition-all ${
                      isSelected
                        ? "bg-blue-50/70 border-blue-400 shadow-sm"
                        : "bg-slate-50/50 border-slate-200/80 hover:bg-slate-100/80"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-black shrink-0">
                        {String(prof.name || "E").charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-slate-800 truncate leading-tight">
                          {prof.name}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 font-semibold mt-0.5 truncate">
                          {prof.code}
                        </div>
                        {discInfo?.status === "rejected" && discInfo?.adminNote && (
                          <div className="text-[10px] font-semibold text-rose-600 truncate mt-0.5">
                            Admin: {discInfo.adminNote}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {stats.live > 0 ? (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                          {stats.live} Live
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-slate-500 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
                          {stats.all} Tests
                        </span>
                      )}

                      {isPendingDisc ? (
                        <span
                          onClick={(e) => e.stopPropagation()}
                          title="Disconnection request pending Administrator review"
                          className="px-2 py-1 rounded-lg text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-200 flex items-center gap-1"
                        >
                          <i className="ti ti-clock-hour-4 text-xs"></i>
                          <span>Pending Admin</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) =>
                            onApplyDisconnect(e, prof.uid, prof.name)
                          }
                          className="px-2 py-1 rounded-lg text-[10px] font-bold text-slate-600 hover:text-amber-700 hover:bg-amber-50 border border-slate-200/80 transition-colors flex items-center gap-1 cursor-pointer"
                          title="Request disconnect (Admin approval required)"
                        >
                          <i className="ti ti-unlink text-xs"></i>
                          <span>Disconnect</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
