// src/app/student-dashboard/page.js
"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useAuth } from "../../context/AuthContext";
import { useRouter } from "next/navigation";
import { database } from "../../lib/firebase";
import { ref, get, onValue } from "firebase/database";
import { MotionConfig } from "framer-motion";
import {
  beginSync,
  endSync,
  getSwrCache,
  setSwrCache,
  hasCollectionChanged,
  readRouteUiState,
  writeRouteUiState,
  useSilentRefreshHandler,
} from "../../lib/silentCache";
import {
  buildStudentHistoryRecord,
  computeStudentTelemetry,
} from "../../lib/studentDashboardEngine";
import { StudentCommandHero } from "../../components/student/dashboard/StudentCommandHero";
import { StudentTelemetryGrid } from "../../components/student/dashboard/StudentTelemetryGrid";
import { StudentTrajectoryChart } from "../../components/student/dashboard/StudentTrajectoryChart";
import { StudentActivityCalendar } from "../../components/student/dashboard/StudentActivityCalendar";
import { StudentPortalHubs } from "../../components/student/dashboard/StudentPortalHubs";
import { StudentDiagnosticsPanel } from "../../components/student/dashboard/StudentDiagnosticsPanel";
import { StudentExamLedger } from "../../components/student/dashboard/StudentExamLedger";

const META_CACHE_TTL_MS = 60_000;
const sessionMetaCache = new Map();

export default function StudentDashboard() {
  const { currentUser, loading: authLoading } = useAuth();
  const router = useRouter();

  const [myHistory, setMyHistory] = useState([]);
  const [fetchingResults, setFetchingResults] = useState(true);
  const [animateGraph, setAnimateGraph] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Interactive Controls
  const [analysisMode, setAnalysisMode] = useState("insights");
  const [trendPage, setTrendPage] = useState(0);
  const [currentMonthDate, setCurrentMonthDate] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => new Date());

  const historyRef = useRef(myHistory);
  const uiHydratedRef = useRef(false);

  useEffect(() => {
    historyRef.current = myHistory;
  }, [myHistory]);

  const studentHistFingerprint = (h) =>
    `${h?.testId ?? ""}|${h?.score ?? "null"}|${h?.totalMarks ?? 0}|${Boolean(h?.canShowScore)}|${Boolean(h?.isVisible)}|${Boolean(h?.scoreHidden)}|${h?.resultVis ?? ""}|${h?.resultPublishTime ?? ""}|${Boolean(h?.isPublished)}`;

  useEffect(() => {
    if (!fetchingResults && myHistory.length > 0) {
      const timer = setTimeout(() => setAnimateGraph(true), 120);
      return () => clearTimeout(timer);
    }
  }, [fetchingResults, myHistory]);

  // Privacy-safe RTDB fetch with 60s metadata cache & SWR persistence
  const syncDashboardData = useCallback(async (uid, { silent = false } = {}) => {
    if (!uid) {
      setFetchingResults(false);
      return;
    }
    if (!silent && historyRef.current.length === 0) {
      setFetchingResults(true);
    }
    beginSync("student_dashboard");
    try {
      const historyTemp = [];
      const fetchNowMs = Date.now();
      try {
        const userSubSnap = await get(ref(database, `user_submissions/${uid}`));
        if (userSubSnap.exists()) {
          const userSubs = userSubSnap.val();
          const subPromises = Object.keys(userSubs).map(async (key) => {
            const sub = userSubs[key];
            if (!sub) return null;
            const testId = sub.testId || key;
            if (!testId || testId === "undefined" || sub.score === undefined) {
              return null;
            }

            let meta = null;
            const cachedMeta = sessionMetaCache.get(String(testId));
            if (cachedMeta && fetchNowMs - cachedMeta.fetchedAt < META_CACHE_TTL_MS) {
              meta = cachedMeta.meta;
            } else {
              try {
                const metaSnap = await get(ref(database, `tests_metadata/${testId}`));
                meta = metaSnap.exists() ? metaSnap.val() : null;
                sessionMetaCache.set(String(testId), {
                  meta,
                  fetchedAt: fetchNowMs,
                });
              } catch {
                meta = cachedMeta?.meta || null;
              }
            }

            return buildStudentHistoryRecord({
              testId,
              sub,
              meta,
              nowMs: fetchNowMs,
            });
          });

          const resolvedSubs = await Promise.all(subPromises);
          historyTemp.push(...resolvedSubs.filter(Boolean));
        }
      } catch (error) {
        console.warn("Primary fetch error:", error);
      }

      const uniqueHistory = Array.from(
        new Map(
          historyTemp.map((item) => [
            `${item.testId}_${item.timestamp || 0}`,
            item,
          ]),
        ).values(),
      );
      uniqueHistory.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

      setSwrCache(uid, "student_history_summary", uniqueHistory);
      if (
        hasCollectionChanged(
          historyRef.current,
          uniqueHistory,
          studentHistFingerprint,
        )
      ) {
        setMyHistory(uniqueHistory);
      }
      setNowMs(fetchNowMs);
    } catch (error) {
      console.error("Error fetching dashboard data:", error);
    } finally {
      setFetchingResults(false);
      endSync("student_dashboard", true);
    }
  }, []);

  useEffect(() => {
    const uid = currentUser?.uid;
    if (!uid) {
      Promise.resolve().then(() => setFetchingResults(false));
      return undefined;
    }

    let isCancelled = false;
    Promise.resolve().then(() => {
      if (isCancelled) return;
      const savedUi = readRouteUiState(`student_dashboard::${uid}`);
      if (savedUi) {
        if (savedUi.analysisMode) setAnalysisMode(savedUi.analysisMode);
        if (Number.isInteger(savedUi.trendPage)) setTrendPage(savedUi.trendPage);
        if (Number.isFinite(savedUi.scrollY) && savedUi.scrollY > 0) {
          requestAnimationFrame(() =>
            window.scrollTo({ top: savedUi.scrollY, behavior: "instant" }),
          );
        }
      }
      uiHydratedRef.current = true;

      const cached = getSwrCache(uid, "student_history_summary");
      if (Array.isArray(cached) && cached.length > 0) {
        setMyHistory(cached);
        setFetchingResults(false);
        syncDashboardData(uid, { silent: true });
      } else {
        syncDashboardData(uid, { silent: false });
      }
    });

    let skipInitialEmit = true;
    const unsub = onValue(ref(database, `user_submissions/${uid}`), () => {
      if (skipInitialEmit) {
        skipInitialEmit = false;
        return;
      }
      if (!isCancelled) syncDashboardData(uid, { silent: true });
    });

    return () => {
      isCancelled = true;
      unsub();
    };
  }, [currentUser?.uid, syncDashboardData]);

  useEffect(() => {
    if (!currentUser?.uid || !uiHydratedRef.current) return;
    writeRouteUiState(`student_dashboard::${currentUser.uid}`, {
      analysisMode,
      trendPage,
      scrollY: typeof window !== "undefined" ? window.scrollY : 0,
    });
  }, [currentUser?.uid, analysisMode, trendPage]);

  useEffect(() => {
    if (!currentUser?.uid || typeof window === "undefined") return undefined;
    const uid = currentUser.uid;
    const onHide = () => {
      writeRouteUiState(`student_dashboard::${uid}`, {
        analysisMode,
        trendPage,
        scrollY: window.scrollY,
      });
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [currentUser?.uid, analysisMode, trendPage]);

  useSilentRefreshHandler("student_dashboard", async () => {
    if (currentUser?.uid) {
      await syncDashboardData(currentUser.uid, { silent: true });
    }
  });

  const telemetry = useMemo(
    () =>
      computeStudentTelemetry(myHistory, {
        trendPage,
        trendPageSize: 8,
        nowMs,
      }),
    [myHistory, trendPage, nowMs],
  );

  // Single-shot timer for scheduled result auto-unlock
  useEffect(() => {
    const nextUnlockMs = telemetry.nextScheduledPublishMs;
    if (!nextUnlockMs || !currentUser?.uid) return undefined;
    const delay = Math.max(
      250,
      Math.min(2_147_000_000, nextUnlockMs - Date.now() + 250),
    );
    const timer = setTimeout(() => {
      setNowMs(Date.now());
      syncDashboardData(currentUser.uid, { silent: true });
    }, delay);
    return () => clearTimeout(timer);
  }, [telemetry.nextScheduledPublishMs, currentUser?.uid, syncDashboardData]);

  const handleNavigate = useCallback(
    (route) => {
      router.push(route);
    },
    [router],
  );

  const handleOpenResult = useCallback(
    (testId) => {
      if (testId) {
        router.push(`/student-results?testId=${encodeURIComponent(testId)}`);
      } else {
        router.push("/student-results");
      }
    },
    [router],
  );

  const handlePrevMonth = useCallback(() => {
    setCurrentMonthDate(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1),
    );
  }, []);

  const handleNextMonth = useCallback(() => {
    setCurrentMonthDate(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1),
    );
  }, []);

  const handleJumpToday = useCallback(() => {
    const today = new Date();
    setCurrentMonthDate(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectedDate(today);
  }, []);

  const handleJumpLatestExam = useCallback(() => {
    const latest = telemetry.calendar.latestActiveDate;
    if (!latest) return;
    setCurrentMonthDate(new Date(latest.getFullYear(), latest.getMonth(), 1));
    setSelectedDate(latest);
  }, [telemetry.calendar.latestActiveDate]);

  const handlePrevTrendPage = useCallback(() => {
    if (!telemetry.trendPagination.hasOlder) return;
    setTrendPage((p) => p + 1);
    setAnimateGraph(false);
    setTimeout(() => setAnimateGraph(true), 50);
  }, [telemetry.trendPagination.hasOlder]);

  const handleNextTrendPage = useCallback(() => {
    if (!telemetry.trendPagination.hasNewer) return;
    setTrendPage((p) => Math.max(0, p - 1));
    setAnimateGraph(false);
    setTimeout(() => setAnimateGraph(true), 50);
  }, [telemetry.trendPagination.hasNewer]);

  // Loading Skeleton
  if (authLoading || fetchingResults) {
    return (
      <div className="w-full max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 animate-pulse space-y-4">
        <div className="h-24 bg-slate-100 border border-slate-200 rounded-2xl" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="order-2 lg:order-1 lg:col-span-12 grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-24 bg-slate-100 border border-slate-200 rounded-2xl" />
            ))}
          </div>
          <div className="order-1 lg:order-2 lg:col-span-4 h-72 bg-slate-100 border border-slate-200 rounded-2xl" />
          <div className="order-3 lg:order-3 lg:col-span-8 h-72 bg-slate-100 border border-slate-200 rounded-2xl" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-32 bg-slate-100 border border-slate-200 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  // Unauthorized Friendly Screen
  if (!currentUser) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[68vh] text-center px-4 w-full max-w-md mx-auto">
        <div className="w-16 h-16 rounded-2xl bg-blue-50 text-[#185FA5] flex items-center justify-center text-3xl mb-4 border border-blue-200 shadow-sm">
          <i className="ti ti-lock" />
        </div>
        <h2 className="text-xl sm:text-2xl font-black text-slate-900 mb-1.5 tracking-tight">
          Student Portal Access
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 font-medium leading-relaxed mb-6">
          Sign in to unlock your exam activity calendar, performance trajectory, educator radar, and step-by-step solutions.
        </p>
        <button
          type="button"
          className="px-6 py-3 bg-[#185FA5] hover:bg-[#0C447C] text-white font-black text-xs sm:text-sm rounded-xl shadow-md transition-all active:scale-95 cursor-pointer"
          onClick={() => router.push("/login?role=student")}
        >
          Sign In to Student Portal
        </button>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="w-full max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 py-3.5 sm:py-6 space-y-4 sm:space-y-5">
        {/* 1. Nominal Ceramic Hero Command Header */}
        <StudentCommandHero
          currentUser={currentUser}
          telemetry={telemetry}
          onNavigate={handleNavigate}
        />

        {/* 2. Responsive Bento: Phone scrolls Hero -> Calendar -> KPIs -> Trajectory; Desktop spans 4-Col KPIs -> Calendar (4) + Trajectory (8) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
          <div className="order-2 lg:order-1 lg:col-span-12 min-w-0">
            <StudentTelemetryGrid
              telemetry={telemetry}
              onNavigate={handleNavigate}
            />
          </div>

          <div className="order-1 lg:order-2 lg:col-span-4 min-w-0">
            <StudentActivityCalendar
              currentMonthDate={currentMonthDate}
              selectedDate={selectedDate}
              calendarData={telemetry.calendar}
              streak={telemetry.streak}
              onPrevMonth={handlePrevMonth}
              onNextMonth={handleNextMonth}
              onJumpToday={handleJumpToday}
              onJumpLatestExam={handleJumpLatestExam}
              onSelectDate={setSelectedDate}
              onOpenResult={handleOpenResult}
            />
          </div>

          <div className="order-3 lg:order-3 lg:col-span-8 min-w-0">
            <StudentTrajectoryChart
              trendPagination={telemetry.trendPagination}
              submittedCount={telemetry.submittedCount}
              animateGraph={animateGraph}
              onPrevPage={handlePrevTrendPage}
              onNextPage={handleNextTrendPage}
              onOpenResult={handleOpenResult}
            />
          </div>
        </div>

        {/* 3. ExamiTop Student Portal Feature Hubs (Join Code, Radar, Arena, Solutions) */}
        <StudentPortalHubs onNavigate={handleNavigate} />

        {/* 4. Bottom Bento: Recent Exam Ledger + Diagnostics & Subject Mastery */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
          <div className="lg:col-span-8 min-w-0">
            <StudentExamLedger
              bestTest={telemetry.bestTest}
              recentExams={telemetry.recentExams}
              onOpenResult={handleOpenResult}
              onNavigate={handleNavigate}
            />
          </div>

          <div className="lg:col-span-4 min-w-0">
            <StudentDiagnosticsPanel
              analysisMode={analysisMode}
              onChangeMode={setAnalysisMode}
              smartInsights={telemetry.smartInsights}
              subjectMastery={telemetry.subjectMastery}
            />
          </div>
        </div>
      </div>
    </MotionConfig>
  );
}
