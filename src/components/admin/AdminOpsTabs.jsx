// src/components/admin/AdminOpsTabs.jsx
"use client";
import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import {
  Radio,
  Search,
  AlertTriangle,
  History,
  CheckCircle2,
  Trash2,
  Ban,
  RefreshCw,
  Eye,
  EyeOff,
  UserMinus,
  X,
} from "./AdminIcons";
import { authFetchJson } from "@/lib/authFetch";
import { parseTimestampSafe } from "@/lib/adminEngine";

export function AdminRadarTab({
  examinersSummary = [],
  publicRadarTests = [],
  liveRooms = [],
  busyAction,
  refreshNonce = 0,
  onToggleRadar,
  onDisconnectEducatorFollower,
  onDisconnectSession,
  onRefresh,
}) {
  const [searchInput, setSearchInput] = useState("");
  const [targetQuery, setTargetQuery] = useState("");
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState(null);
  const [inspection, setInspection] = useState({
    matches: [],
    educator: null,
    followers: [],
    tests: [],
  });

  const abortRef = useRef(null);

  const quickExaminers = useMemo(() => {
    return [...(examinersSummary || [])]
      .sort(
        (a, b) =>
          (b.followerCount || 0) - (a.followerCount || 0) ||
          (b.radarCount || 0) - (a.radarCount || 0)
      )
      .slice(0, 8);
  }, [examinersSummary]);

  const inspectEducator = useCallback(async (queryStr) => {
    const clean = String(queryStr || "").trim();
    if (!clean) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setInspectLoading(true);
    setInspectError(null);
    try {
      const { res, data } = await authFetchJson(
        "/api/admin/radar/inspect",
        { query: clean },
        { signal: controller.signal }
      );
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Failed to inspect educator radar.");
      }
      setInspection({
        matches: Array.isArray(data.matches) ? data.matches : [],
        educator: data.educator || null,
        followers: Array.isArray(data.followers) ? data.followers : [],
        tests: Array.isArray(data.tests) ? data.tests : [],
      });
    } catch (err) {
      if (err?.name === "AbortError") return;
      setInspectError(err?.message || "Radar lookup failed.");
    } finally {
      if (abortRef.current === controller) {
        setInspectLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!targetQuery) return undefined;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) inspectEducator(targetQuery);
    });
    return () => {
      cancelled = true;
    };
  }, [targetQuery, refreshNonce, inspectEducator]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (!searchInput.trim()) return;
    setTargetQuery(searchInput.trim());
  };

  return (
    <div className="space-y-5">
      {/* 1. Target Educator Search & Radar Ops */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#185FA5] border border-blue-200 flex items-center justify-center shrink-0">
              <Radio className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 m-0">
                Educator Radar Control &amp; Follower Manager
              </h2>
              <p className="text-xs text-slate-500 m-0">
                Server-indexed lookup by Name, Email, UID, or Examiner Code (scales cleanly across 50,000+ users)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync Radar
          </button>
        </div>

        <form
          onSubmit={handleSearchSubmit}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Enter Educator UID, Email, Name, or Examiner Code..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-[#185FA5]"
            />
          </div>
          <button
            type="submit"
            disabled={inspectLoading || !searchInput.trim()}
            className="px-5 py-2.5 rounded-xl text-xs font-bold bg-[#185FA5] hover:bg-[#134d87] text-white disabled:opacity-50 cursor-pointer shrink-0"
          >
            {inspectLoading ? "Locating..." : "Locate Examiner"}
          </button>
        </form>

        {/* Disambiguation matches if search matched multiple users */}
        {inspection.matches.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-500">
              Matched Profiles:
            </span>
            {inspection.matches.map((m) => (
              <button
                key={m.uid}
                type="button"
                onClick={() => setTargetQuery(m.uid)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  inspection.educator?.uid === m.uid
                    ? "bg-[#185FA5] text-white border-[#185FA5]"
                    : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                }`}
              >
                {m.name} ({m.email || m.uid.slice(0, 8)})
              </button>
            ))}
          </div>
        )}

        {/* Quick Select Top Educators */}
        {quickExaminers.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-500">
              Quick Select:
            </span>
            {quickExaminers.map((edu) => (
              <button
                key={edu.uid}
                type="button"
                onClick={() => {
                  setSearchInput(edu.email || edu.uid);
                  setTargetQuery(edu.uid);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  inspection.educator?.uid === edu.uid
                    ? "bg-[#185FA5] text-white border-[#185FA5]"
                    : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                }`}
              >
                <span>{edu.name}</span>
                <span className="opacity-75">
                  · {edu.followerCount || 0}f / {edu.radarCount || 0}r
                </span>
              </button>
            ))}
          </div>
        )}

        {inspectError && (
          <p className="text-xs font-semibold text-rose-600 m-0">{inspectError}</p>
        )}
        {targetQuery && !inspectLoading && !inspection.educator && !inspectError && (
          <p className="text-xs font-semibold text-rose-600 m-0">
            No educator matches &quot;{targetQuery}&quot;.
          </p>
        )}
      </div>

      {/* 2. Target Educator Ops Card */}
      {inspection.educator && (
        <div className="bg-white border-2 border-[#185FA5] rounded-2xl p-5 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-extrabold text-slate-900 m-0">
                  {inspection.educator.name}
                </h3>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-blue-50 text-[#185FA5] border border-blue-200">
                  {inspection.educator.role}
                </span>
              </div>
              <p className="text-xs font-mono text-slate-500 mt-0.5 m-0 break-all">
                {inspection.educator.email} ·{" "}
                {inspection.educator.examinerId || inspection.educator.uid}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-extrabold text-[#185FA5]">
                {inspection.followers.length} Connected Followers
              </span>
              <button
                type="button"
                onClick={() => {
                  setTargetQuery("");
                  setInspection({ matches: [], educator: null, followers: [], tests: [] });
                }}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                aria-label="Clear selected educator"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 space-y-2.5">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 m-0">
                Followers on Radar ({inspection.followers.length})
              </h4>
              {inspection.followers.length === 0 ? (
                <p className="text-xs text-slate-500 p-4 rounded-xl bg-slate-50 border border-slate-200 text-center m-0">
                  No students currently follow this educator.
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {inspection.followers.map((follower) => (
                    <div
                      key={follower.uid}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate m-0">
                          {follower.name}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 truncate m-0">
                          {follower.email}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() =>
                          onDisconnectEducatorFollower(follower, inspection.educator)
                        }
                        title="Remove student from educator's radar"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 shrink-0 cursor-pointer"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-7 space-y-2.5">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 m-0">
                Educator&apos;s Exams &amp; Radar Visibility ({inspection.tests.length})
              </h4>
              {inspection.tests.length === 0 ? (
                <p className="text-xs text-slate-500 p-4 rounded-xl bg-slate-50 border border-slate-200 text-center m-0">
                  This educator has not created any exams yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {inspection.tests.map((t) => {
                    const isVisible =
                      t.radarVisible === true || t.radarActive === true;
                    return (
                      <div
                        key={t.id}
                        className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                          isVisible
                            ? "bg-emerald-50 border-emerald-200"
                            : "bg-slate-50 border-slate-200"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 truncate m-0">
                            {t.title || t.name}
                          </p>
                          <p className="text-[11px] font-mono text-slate-600 m-0">
                            {t.code} · {t.isDeletedByExaminer ? "TRASH" : t.isActive ? "LIVE" : "CLOSED"} ·{" "}
                            {t.submissionCount} Subs
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyAction || t.isDeletedByExaminer}
                          onClick={() => onToggleRadar(t)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border disabled:opacity-45 shrink-0 cursor-pointer ${
                            isVisible
                              ? "bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          {isVisible ? (
                            <>
                              <Eye className="w-3.5 h-3.5" /> Visible on Radar
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3.5 h-3.5" /> Add to Radar
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. Global Public Radar Directory Overview */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
        <h3 className="text-sm font-extrabold text-slate-900 m-0">
          Currently Visible on Public Radar ({publicRadarTests.length})
        </h3>
        {publicRadarTests.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center m-0">
            No exams currently have Radar visibility enabled.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {publicRadarTests.map((t) => (
              <div
                key={t.id}
                className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-900 truncate m-0">
                    {t.title || t.name}
                  </p>
                  <p className="text-[11px] text-slate-600 truncate m-0">
                    <span className="font-mono font-bold text-[#185FA5]">
                      {t.code}
                    </span>{" "}
                    · {t.creatorName}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => onToggleRadar(t)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 shrink-0 cursor-pointer"
                >
                  Hide from Radar
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. Active Exam Room Heartbeat Monitor (`live_sessions`) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
        <h3 className="text-sm font-extrabold text-slate-900 m-0">
          Live Candidate Heartbeat Rooms ({liveRooms.length})
        </h3>

        {liveRooms.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center m-0">
            No candidates have an active live session heartbeat right now.
          </p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {liveRooms.map((room) => (
              <div
                key={room.testId}
                className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                  <div className="min-w-0">
                    <h4 className="text-xs font-extrabold text-slate-900 truncate m-0">
                      {room.testName}
                    </h4>
                    <p className="text-[11px] font-mono font-bold text-[#185FA5] m-0">
                      Code: {room.testCode}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                    {room.candidates.length} Online
                  </span>
                </div>

                <div className="space-y-2 max-h-52 overflow-y-auto">
                  {room.candidates.map((c) => (
                    <div
                      key={c.sessionId}
                      className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate m-0">
                          {c.name} {c.rollNo ? `(${c.rollNo})` : ""}
                        </p>
                        <p className="text-[11px] text-slate-500 m-0">
                          Status: {c.status} · Violations: {c.violations}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => onDisconnectSession(room.testId, c.sessionId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer shrink-0"
                      >
                        <Ban className="w-3 h-3" /> Kick
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminErrorsTab({
  systemErrors,
  busyAction,
  onToggleResolveError,
  onPurgeResolved,
}) {
  const [onlyUnresolved, setOnlyUnresolved] = useState(true);

  const visible = useMemo(() => {
    if (!onlyUnresolved) return systemErrors;
    return systemErrors.filter((e) => e.resolved !== true);
  }, [systemErrors, onlyUnresolved]);

  const resolvedCount = useMemo(
    () => systemErrors.filter((e) => e.resolved === true).length,
    [systemErrors]
  );

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 flex items-center justify-center">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 m-0">
              System Error Telemetry
            </h2>
            <p className="text-xs text-slate-500 m-0">
              Showing {visible.length} of {systemErrors.length} captured client/API reports
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyUnresolved((v) => !v)}
            className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 cursor-pointer"
          >
            {onlyUnresolved ? "Show Resolved Too" : "Show Unresolved Only"}
          </button>

          {resolvedCount > 0 && (
            <button
              type="button"
              disabled={busyAction}
              onClick={onPurgeResolved}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Purge {resolvedCount} Resolved
            </button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-1.5">
          <p className="text-sm font-bold text-emerald-700 m-0">
            Zero Unresolved Incidents
          </p>
          <p className="text-xs text-slate-500 m-0">
            All platform runtime checkpoints are healthy.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((err) => {
            const ts = parseTimestampSafe(err.timestamp || err.createdAt);
            return (
              <div
                key={err.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                        err.resolved
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-rose-50 text-rose-700 border-rose-200"
                      }`}
                    >
                      {err.resolved ? "RESOLVED" : "OPEN"}
                    </span>
                    <span className="text-xs font-extrabold text-slate-900">
                      {err.route || err.context || err.source || "Runtime Error"}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {ts ? new Date(ts).toLocaleString() : ""}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 m-0 break-words">
                    {err.message || "Unknown error"}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => onToggleResolveError(err.id, !err.resolved)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-50 hover:bg-blue-100 text-[#185FA5] border border-blue-200 shrink-0 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {err.resolved ? "Reopen" : "Mark Resolved"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function AdminAuditTab({ auditLogs }) {
  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#185FA5] border border-blue-200 flex items-center justify-center">
          <History className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-sm font-extrabold text-slate-900 m-0">
            Immutable Admin Audit Trail
          </h2>
          <p className="text-xs text-slate-500 m-0">
            Last {auditLogs.length} server-verified privileged operations
          </p>
        </div>
      </div>

      {auditLogs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          No audit log entries recorded yet.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="divide-y divide-slate-100">
            {auditLogs.map((entry) => (
              <div
                key={entry.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-[#185FA5] border border-blue-200 text-[10px] font-bold uppercase tracking-wider">
                      {entry.action}
                    </span>
                    <span className="font-semibold text-slate-700">
                      {entry.adminEmail || entry.adminUid}
                    </span>
                    {entry.targetId && (
                      <span className="font-mono text-[11px] text-slate-400">
                        Target: {entry.targetId}
                      </span>
                    )}
                  </div>
                  <p className="text-slate-800 font-medium m-0">{entry.summary}</p>
                </div>

                <span className="text-[11px] text-slate-400 shrink-0">
                  {entry.createdAt
                    ? new Date(entry.createdAt).toLocaleString()
                    : ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
