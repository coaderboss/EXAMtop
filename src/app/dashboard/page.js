// src/app/dashboard/page.js
"use client";
import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useAuth } from "../../context/AuthContext";
import { useData } from "../../context/DataContext";
import { useRouter } from "next/navigation";
import { database } from "../../lib/firebase";
import { ref, get } from "firebase/database";
import { authFetchJson } from "../../lib/authFetch";
import { motion } from "framer-motion";
import {
  beginSync,
  endSync,
  getSwrCache,
  setSwrCache,
  readRouteUiState,
  writeRouteUiState,
  useSilentRefreshHandler,
} from "../../lib/silentCache";
import {
  computeDashboardMetrics,
  copyTextSafe,
  safeSessionSet,
} from "../../lib/examinerDashboard";
import {
  DashboardSkeleton,
  DashboardCommandHeader,
  DashboardActionStrip,
  TelemetryMetricGrid,
  RecentPulsePanel,
  MonthlyScheduleWidget,
  SubjectMatrixWidget,
} from "../../components/examiner/DashboardWidgets";
import { resolveExaminerTokenState } from "../../lib/billingEngine";

export default function ExaminerDashboard() {
  const { currentUser, userRole, loading: authLoading } = useAuth();
  const { fetchMyTests, tests, loadingData } = useData();
  const router = useRouter();

  const [tokens, setTokens] = useState(() => {
    const st = resolveExaminerTokenState(currentUser);
    return {
      free: st.freeTokens,
      premium: st.premiumTokens,
      unlimited: st.isUnlimited,
      daysRemaining: st.daysRemaining,
      unlimitedExpired: st.unlimitedExpired,
    };
  });
  const [followersCount, setFollowersCount] = useState(0);
  const [examinerCode, setExaminerCode] = useState("");
  const [isFetching, setIsFetching] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Calendar state
  const [currentMonthDate, setCurrentMonthDate] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => new Date());

  const copyTimerRef = useRef(null);
  const uiStateHydratedRef = useRef(false);
  const isAuthorized = Boolean(
    currentUser && (userRole === "examiner" || userRole === "admin"),
  );

  // Clean timer unmount + 60s real-time status ticker
  useEffect(() => {
    const clock = setInterval(() => setNowMs(Date.now()), 60000);
    return () => {
      clearTimeout(copyTimerRef.current);
      clearInterval(clock);
    };
  }, []);

  // Strict role bouncer redirect
  useEffect(() => {
    if (!authLoading && !isAuthorized) {
      router.replace(currentUser ? "/student-dashboard" : "/");
    }
  }, [authLoading, isAuthorized, currentUser, router]);

  const syncDashboardProfile = useCallback(async (uid) => {
    if (!uid) return;
    beginSync("dashboard_profile");
    try {
      const rtdbSnapPromise = Promise.race([
        get(ref(database, `users/${uid}`)).catch(() => null),
        new Promise((resolve) => setTimeout(() => resolve(null), 4500)),
      ]);
      const [snap, followerRes] = await Promise.all([
        rtdbSnapPromise,
        authFetchJson("/api/examiner/followers-count", {}).catch(() => null),
      ]);
      if (snap && snap.exists()) {
        const data = snap.val();
        const serverFollowerCount =
          followerRes?.res?.ok &&
          typeof followerRes?.data?.followerCount === "number"
            ? followerRes.data.followerCount
            : null;
        const tokenState = resolveExaminerTokenState(data);
        const profileObj = {
          tokens: {
            free: tokenState.freeTokens,
            premium: tokenState.premiumTokens,
            unlimited: tokenState.isUnlimited,
            daysRemaining: tokenState.daysRemaining,
            unlimitedExpired: tokenState.unlimitedExpired,
          },
          followersCount:
            serverFollowerCount !== null
              ? serverFollowerCount
              : Number(data.followerCount) || 0,
          examinerCode:
            data.examinerId || data.rollNo || data.examinerCode || "",
        };
        setTokens(profileObj.tokens);
        setFollowersCount(profileObj.followersCount);
        setExaminerCode(profileObj.examinerCode);
        setSwrCache(uid, "dashboard_profile", profileObj);
      } else {
        // Server Admin SDK fallback when Client RTDB WebSocket stalls/times out
        const billingRes = await authFetchJson("/api/billing/summary", {
          reconcilePending: false,
        }).catch(() => null);
        if (billingRes?.res?.ok && billingRes?.data?.tokenState) {
          const ts = billingRes.data.tokenState;
          const pm = billingRes.data.profileMeta || {};
          const serverFollowerCount =
            followerRes?.res?.ok &&
            typeof followerRes?.data?.followerCount === "number"
              ? followerRes.data.followerCount
              : null;
          const fallbackProfile = {
            tokens: {
              free: ts.freeTokens,
              premium: ts.premiumTokens,
              unlimited: ts.isUnlimited,
              daysRemaining: ts.daysRemaining,
              unlimitedExpired: ts.unlimitedExpired,
            },
            ...(serverFollowerCount !== null
              ? { followersCount: serverFollowerCount }
              : {}),
            ...(pm.examinerId ? { examinerCode: pm.examinerId } : {}),
          };
          setTokens(fallbackProfile.tokens);
          if (serverFollowerCount !== null) {
            setFollowersCount(serverFollowerCount);
          }
          if (pm.examinerId) {
            setExaminerCode(pm.examinerId);
          }
          setSwrCache(uid, "dashboard_profile", fallbackProfile);
        }
      }
    } catch {
      // Preserve existing cached profile on offline glitches
    } finally {
      endSync("dashboard_profile", true);
    }
  }, []);

  // SWR instant hydration + background revalidation (React 19 pure, zero eslint suppressions)
  useEffect(() => {
    if (!currentUser?.uid || !isAuthorized) return undefined;
    let isCancelled = false;
    let rafId = 0;
    const uid = currentUser.uid;

    // Safety ceiling guarantees Dashboard skeleton never stays stuck forever
    const failsafeTimer = setTimeout(() => {
      if (!isCancelled) setIsFetching(false);
    }, 8500);

    Promise.resolve().then(() => {
      if (isCancelled) return;

      const savedUi = readRouteUiState(`examiner_dashboard::${uid}`);
      if (savedUi) {
        if (savedUi.selectedDateMs) {
          setSelectedDate(new Date(savedUi.selectedDateMs));
        }
        if (savedUi.monthDateMs) {
          setCurrentMonthDate(new Date(savedUi.monthDateMs));
        }
        if (
          typeof window !== "undefined" &&
          Number.isFinite(savedUi.scrollY) &&
          savedUi.scrollY > 0
        ) {
          rafId = window.requestAnimationFrame(() => {
            if (!isCancelled) {
              window.scrollTo({ top: savedUi.scrollY, behavior: "instant" });
            }
          });
        }
      }
      uiStateHydratedRef.current = true;

      const cachedProfile = getSwrCache(uid, "dashboard_profile");
      if (cachedProfile) {
        if (cachedProfile.tokens) setTokens(cachedProfile.tokens);
        if (cachedProfile.followersCount !== undefined) {
          setFollowersCount(cachedProfile.followersCount);
        }
        if (cachedProfile.examinerCode !== undefined) {
          setExaminerCode(cachedProfile.examinerCode);
        }
      }

      const cachedTests = getSwrCache(uid, "examiner_tests");
      if (cachedProfile || Array.isArray(cachedTests)) {
        setIsFetching(false);
      }

      syncDashboardProfile(uid);
      fetchMyTests(uid).finally(() => {
        clearTimeout(failsafeTimer);
        if (!isCancelled) setIsFetching(false);
      });
    });

    return () => {
      isCancelled = true;
      clearTimeout(failsafeTimer);
      if (rafId && typeof window !== "undefined") {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [currentUser?.uid, isAuthorized, fetchMyTests, syncDashboardProfile]);

  // Persist UI calendar state cleanly after initial hydration
  useEffect(() => {
    if (!currentUser?.uid || !uiStateHydratedRef.current) return;
    writeRouteUiState(`examiner_dashboard::${currentUser.uid}`, {
      selectedDateMs: selectedDate.getTime(),
      monthDateMs: currentMonthDate.getTime(),
      scrollY: typeof window !== "undefined" ? window.scrollY : 0,
    });
  }, [currentUser?.uid, selectedDate, currentMonthDate]);

  useEffect(() => {
    if (!currentUser?.uid || typeof window === "undefined") return undefined;
    const uid = currentUser.uid;
    const saveScroll = () => {
      if (!uiStateHydratedRef.current) return;
      writeRouteUiState(`examiner_dashboard::${uid}`, {
        selectedDateMs: selectedDate.getTime(),
        monthDateMs: currentMonthDate.getTime(),
        scrollY: window.scrollY,
      });
    };
    window.addEventListener("pagehide", saveScroll);
    return () => window.removeEventListener("pagehide", saveScroll);
  }, [currentUser?.uid, selectedDate, currentMonthDate]);

  useSilentRefreshHandler("examiner_dashboard", async () => {
    if (!currentUser?.uid || !isAuthorized) return;
    setNowMs(Date.now());
    await Promise.allSettled([
      syncDashboardProfile(currentUser.uid),
      fetchMyTests(currentUser.uid, { force: true }),
    ]);
  });

  // Safe Vault Jump with deep-link support
  const jumpToTestVault = useCallback(
    (testId, targetTab = "overview") => {
      safeSessionSet("examitop_activeTestId", testId);
      safeSessionSet("examitop_activeTab", targetTab);
      try {
        window.sessionStorage.removeItem("examitop_evalSubIdx");
      } catch {
        /* ignore restricted storage */
      }
      router.push("/tests");
    },
    [router],
  );

  const handleNavigate = useCallback(
    (path) => {
      router.push(path);
    },
    [router],
  );

  const handleCopyCode = useCallback(async () => {
    if (!examinerCode) return;
    const ok = await copyTextSafe(examinerCode);
    if (!ok) return;
    setCopiedCode(true);
    clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedCode(false), 2000);
  }, [examinerCode]);

  const greetingText = useMemo(() => {
    const hour = new Date(nowMs).getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  }, [nowMs]);

  // Single O(T) pass across all examiner tests
  const metrics = useMemo(
    () => computeDashboardMetrics(tests, nowMs),
    [tests, nowMs],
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

  // Gate 1: Auth loading or initial hydration
  if (
    authLoading ||
    (isAuthorized && isFetching && loadingData && tests.length === 0)
  ) {
    return <DashboardSkeleton />;
  }

  // Gate 2: Explicit Access Guard prevents unauthorized DOM flashes before redirect completes
  if (!isAuthorized) {
    return (
      <div className="w-full max-w-lg mx-auto px-4 py-16 text-center">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center mx-auto mb-3">
            <i className="ti ti-shield-lock text-xl" />
          </div>
          <h2 className="text-base font-black text-slate-900 mb-1">
            Examiner Clearance Required
          </h2>
          <p className="text-xs text-slate-500 m-0">
            Redirecting you to your workspace...
          </p>
        </div>
      </div>
    );
  }

  return (
    <motion.main
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      className="w-full max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 py-3.5 sm:py-6 space-y-4 sm:space-y-5 overflow-x-hidden"
    >
      <DashboardCommandHeader
        displayName={currentUser?.displayName}
        greetingText={greetingText}
        examinerCode={examinerCode}
        copiedCode={copiedCode}
        followersCount={followersCount}
        radarCount={metrics.radarExams.length}
        tokens={tokens}
        totalTests={metrics.counts.total}
        onCopyCode={handleCopyCode}
        onNavigate={handleNavigate}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 lg:grid-rows-[auto_auto_1fr] gap-4 sm:gap-5 items-start">
        {/* Mobile Order 2 (below Calendar) | Desktop Order 1 Row 1 Full Width */}
        <div className="order-2 lg:order-1 lg:col-span-12 space-y-4 min-w-0">
          <DashboardActionStrip
            pendingEvaluations={metrics.pendingEvaluations}
            tokens={tokens}
            onOpenTestTab={jumpToTestVault}
            onNavigate={handleNavigate}
          />

          <TelemetryMetricGrid
            counts={metrics.counts}
            tokens={tokens}
            followersCount={followersCount}
            radarCount={metrics.radarExams.length}
            examinerCode={examinerCode}
            copiedCode={copiedCode}
            onCopyCode={handleCopyCode}
            onNavigate={handleNavigate}
          />
        </div>

        {/* Mobile Order 1 (immediately below Hero!) | Desktop Row 2 Right 4 Cols */}
        <div className="order-1 lg:order-2 lg:col-span-4 lg:col-start-9 lg:row-start-2 min-w-0">
          <MonthlyScheduleWidget
            currentMonthDate={currentMonthDate}
            selectedDate={selectedDate}
            scheduledByDayKey={metrics.scheduledByDayKey}
            onPrevMonth={handlePrevMonth}
            onNextMonth={handleNextMonth}
            onJumpToday={handleJumpToday}
            onSelectDate={setSelectedDate}
            onSelectTest={(id) => jumpToTestVault(id, "overview")}
          />
        </div>

        {/* Mobile Order 3 | Desktop Row 2–3 Left 8 Cols (Sleek 2 Recent + 1 Optional Radar) */}
        <div className="order-3 lg:order-3 lg:col-span-8 lg:col-start-1 lg:row-start-2 lg:row-span-2 min-w-0">
          <RecentPulsePanel
            validTests={metrics.validTests}
            radarExams={metrics.radarExams}
            totalCount={metrics.counts.total}
            onSelectTest={(id) => jumpToTestVault(id, "overview")}
            onNavigate={handleNavigate}
          />
        </div>

        {/* Mobile Order 4 | Desktop Row 3 Right 4 Cols */}
        <aside className="order-4 lg:order-4 lg:col-span-4 lg:col-start-9 lg:row-start-3 min-w-0">
          <SubjectMatrixWidget
            topSubjects={metrics.topSubjects}
            totalTests={metrics.counts.total}
          />
        </aside>
      </div>
    </motion.main>
  );
}
