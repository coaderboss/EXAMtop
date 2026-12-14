// src/app/tests/page.js
"use client";
import { useState, useEffect, useRef, useMemo } from "react";
import { useAuth } from "../../context/AuthContext";
import { useData } from "../../context/DataContext";
import { useRouter } from "next/navigation";
import { database } from "../../lib/firebase";
import { ref, get } from "firebase/database";
import { motion } from "framer-motion";
import { authFetchJson } from "../../lib/authFetch";
import { generatePrintableExamPaper } from "../../lib/examinerPrintPaper";
import ExaminerVaultView from "../../components/examiner/ExaminerVaultView";
import ExaminerOverviewView, {
  TestCommandHeader,
} from "../../components/examiner/ExaminerOverviewView";
import {
  ExamSettingsStudio,
  ClassAnalyticsStudio,
  AnswerKeyStudio,
  ProjectorSmartboardModal,
} from "../../components/examiner/ExaminerSubStudios";
import SubmissionsLedgerView from "../../components/examiner/SubmissionsLedgerView";
import EvaluationStudioView from "../../components/examiner/EvaluationStudioView";
import {
  evaluateCutoffStatus,
  extractProctorStats,
  regradeSubmissionsBatch,
  applyManualOverrideToSubmission,
} from "../../lib/examEngine";
import {
  parseScheduleTimestampMs,
  toUtcIsoTimestamp,
  toDateTimeLocalValue,
  resolveCloseDateRaw,
  validateScheduleWindow,
  getUnifiedExamLifecycleStatus,
  computeNextScheduleTransitionMs,
} from "../../lib/scheduleEngine";
import { aggregateLiveSessions } from "../../lib/livePresenceEngine";
import {
  beginSync,
  endSync,
  readRouteUiState,
  writeRouteUiState,
  useSilentRefreshHandler,
} from "../../lib/silentCache";
import {
  normalizeQuestionsList,
  normalizeSubmissionsList,
  mergeStudioBundle,
  withBoundedTimeout,
  getSubmissionIdentityKey,
  findSubmissionIndexByIdentity,
  replaceSubmissionByIdentity,
  removeSubmissionByIdentity,
} from "../../lib/studioBundleEngine";

async function fetchStudioBundleFromServer({
  testId,
  legacyKey,
  includeQuestions = true,
  includeSubmissions = true,
}) {
  try {
    const { res, data } = await authFetchJson("/api/exam/studio-bundle", {
      testId,
      legacyKey: legacyKey || testId,
      includeQuestions,
      includeSubmissions,
    });
    if (res.ok && data?.success) {
      return {
        questions: Array.isArray(data.questions)
          ? normalizeQuestionsList(data.questions)
          : null,
        submissions: Array.isArray(data.submissions)
          ? normalizeSubmissionsList(data.submissions)
          : null,
      };
    }
  } catch (bundleErr) {
    console.warn("Studio bundle API fallback warning:", bundleErr);
  }
  return null;
}

export default function ManageTests() {
  const { currentUser, userRole, loading: authLoading } = useAuth();
  const { tests, setTests, loadingData, fetchMyTests } = useData();
  const router = useRouter();

  // --- NEW: Local Offline State ---
  const [localTests, setLocalTests] = useState([]);
  const [isOffline, setIsOffline] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const [isInitialLoad, setIsInitialLoad] = useState(true); //  THE MAKKHAN FIX

  // --- CORE STATE ---
  const [selectedTest, setSelectedTest] = useState(null);
  const [activeTab, setActiveTab] = useState("overview"); // 'overview' | 'subs'
  const [searchQuery, setSearchQuery] = useState("");
  const [undoData, setUndoData] = useState(null); // For Delete Undo timer
  const [vaultSearchQuery, setVaultSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [vaultStatusTab, setVaultStatusTab] = useState("all"); // 'all' | 'live' | 'radar' | 'scheduled' | 'closed'
  const [copiedCodeId, setCopiedCodeId] = useState(null);
  const [copiedLinkId, setCopiedLinkId] = useState(null);
  const [showProjectorModal, setShowProjectorModal] = useState(false);
  const [visibleCount, setVisibleCount] = useState(8);
  const [isSubsLoading, setIsSubsLoading] = useState(false);
  const [subsVisibleCount, setSubsVisibleCount] = useState(25);
  const [subsStatusFilter, setSubsStatusFilter] = useState("all"); // 'all' | 'evaluated' | 'pending'
  const searchRef = useRef(null);

  const copyTextSafe = async (text) => {
    if (!text) return false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* fallback below */
    }
    if (typeof document !== "undefined") {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        return ok;
      } catch {
        return false;
      }
    }
    return false;
  };

  const handleCopyTestCode = (e, code, testId) => {
    e.stopPropagation();
    if (!code) return;
    copyTextSafe(code);
    setCopiedCodeId(testId);
    setTimeout(() => setCopiedCodeId(null), 1800);
  };

  const handleCopyJoinLink = (e, code, testId) => {
    if (e) e.stopPropagation();
    if (!code) return;
    const link =
      typeof window !== "undefined"
        ? `${window.location.origin}/student?code=${code}`
        : `https://examitop.com/student?code=${code}`;
    copyTextSafe(link);
    setCopiedLinkId(testId || code);
    setTimeout(() => setCopiedLinkId(null), 1800);
  };

  // --- MODALS & SUB-VIEWS ---
  const [modalType, setModalType] = useState(null); // 'analytics' | 'editKey' | 'audit'
  const [editSettingsData, setEditSettingsData] = useState({});
  const [evaluateSub, setEvaluateSub] = useState(null); // Manual evaluation screen
  const [pendingEvalIdx, setPendingEvalIdx] = useState(null);
  const [sessionHydrated, setSessionHydrated] = useState(false);

  // --- EDIT KEY & EVALUATION STATE ---
  const [tempQuestions, setTempQuestions] = useState([]);
  const [evalOverrides, setEvalOverrides] = useState({});
  const [auditReason, setAuditReason] = useState("");
  const [evalFilter, setEvalFilter] = useState("all");
  const [evalSectionFilter, setEvalSectionFilter] = useState("all_sections"); // NAYA: Examiner Section Filter
  const [followerCount, setFollowerCount] = useState(0);
  const [liveTelemetry, setLiveTelemetry] = useState({
    testId: null,
    count: 0,
    candidates: [],
  });
  const [isRefreshingLive, setIsRefreshingLive] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);

  const liveCount =
    selectedTest?.id && liveTelemetry.testId === selectedTest.id
      ? liveTelemetry.count
      : 0;
  const liveCandidates =
    selectedTest?.id && liveTelemetry.testId === selectedTest.id
      ? liveTelemetry.candidates
      : [];

  // --- SYSTEM POPUP STATES ---
  const [sysAlert, setSysAlert] = useState(null); // { title, msg, type }
  const [sysConfirm, setSysConfirm] = useState(null); // { title, msg, action }
  const [showScrollTop, setShowScrollTop] = useState(false);
  const baseTests = useMemo(() => {
    return isOffline ? localTests : [...(tests || []), ...localTests];
  }, [isOffline, localTests, tests]);

  // Press '/' to focus Search Bar; Press 'Escape' to close active system popups
  useEffect(() => {
    const handleSlashKey = (e) => {
      if (e.key === "Escape") {
        if (sysAlert) {
          setSysAlert(null);
          return;
        }
        if (sysConfirm && !isActionLoading) {
          setSysConfirm(null);
          return;
        }
        if (modalType === "audit" && !isActionLoading) {
          setModalType(null);
          return;
        }
        if (showProjectorModal) {
          setShowProjectorModal(false);
          return;
        }
      }
      if (modalType || sysAlert || sysConfirm) return;
      if (
        e.key === "/" &&
        document.activeElement.tagName !== "INPUT" &&
        document.activeElement.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        searchRef?.current?.focus();
      }
    };
    window.addEventListener("keydown", handleSlashKey);
    return () => window.removeEventListener("keydown", handleSlashKey);
  }, [searchRef, modalType, sysAlert, sysConfirm, isActionLoading, showProjectorModal]);

  const readOfflineTests = () => {
    if (typeof window === "undefined") return [];
    try {
      const parsed = JSON.parse(
        localStorage.getItem("examitop_offline_tests") || "[]",
      );
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const upsertOfflineTest = (updatedTest) => {
    const newLocal = readOfflineTests().map((x) =>
      x.id === updatedTest.id ? updatedTest : x,
    );
    try {
      localStorage.setItem("examitop_offline_tests", JSON.stringify(newLocal));
    } catch {
      /* ignore quota errors */
    }
    setLocalTests(newLocal);
  };

  const syncUpdatedTestState = (updatedTest) => {
    if (updatedTest.isLocal) {
      upsertOfflineTest(updatedTest);
    } else {
      setTests((prev) =>
        prev.map((x) => (x.id === updatedTest.id ? updatedTest : x)),
      );
    }
  };

  const hasRestoredSession = useRef(false);

  // 1. RESTORE SESSION ONCE ON INITIAL MOUNT / WHEN TESTS ARRIVE (Zero pre-hydration wipe!)
  useEffect(() => {
    if (!isMounted || hasRestoredSession.current) return undefined;

    let savedTestId = null;
    let savedTab = null;
    let savedEvalIdx = null;
    try {
      savedTestId = sessionStorage.getItem("examitop_activeTestId");
      savedTab = sessionStorage.getItem("examitop_activeTab");
      savedEvalIdx = sessionStorage.getItem("examitop_evalSubIdx");
    } catch {
      /* ignore sessionStorage restrictions */
    }

    const dataSettled = !authLoading && !loadingData && !isInitialLoad;
    if (!savedTestId) {
      if (baseTests.length === 0 && !dataSettled) return undefined;
      hasRestoredSession.current = true;
      Promise.resolve().then(() => setSessionHydrated(true));
      return undefined;
    }

    const t = baseTests.find((x) => x.id === savedTestId);
    if (!t) {
      if (!dataSettled) return undefined;
      hasRestoredSession.current = true;
      Promise.resolve().then(() => setSessionHydrated(true));
      return undefined;
    }

    hasRestoredSession.current = true;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      setSelectedTest(t);
      if (savedTab) setActiveTab(savedTab);

      if (savedEvalIdx && savedEvalIdx !== "null") {
        const idxNum = parseInt(savedEvalIdx, 10);
        if (Number.isInteger(idxNum) && idxNum >= 0) {
          if (t.submissions && t.submissions[idxNum]) {
            setEvaluateSub({
              sub: t.submissions[idxNum],
              test: t,
              sIdx: idxNum,
            });
          } else {
            setPendingEvalIdx(idxNum);
          }
        }
      }
      setSessionHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, [isMounted, baseTests, authLoading, loadingData, isInitialLoad]);

  // 1b. Real Auto-Redirect when Security Clearance Fails
  useEffect(() => {
    if (
      authLoading ||
      !isMounted ||
      isOffline ||
      (currentUser && (userRole === "examiner" || userRole === "admin"))
    ) {
      return undefined;
    }
    const timer = setTimeout(() => {
      router.replace(currentUser ? "/student" : "/");
    }, 2500);
    return () => clearTimeout(timer);
  }, [authLoading, isMounted, isOffline, currentUser, userRole, router]);

  // 2. SYNC ACTIVE SESSION STATE (Only after session hydration completes)
  useEffect(() => {
    if (!sessionHydrated) return;
    try {
      if (selectedTest) {
        sessionStorage.setItem("examitop_activeTestId", selectedTest.id);
      } else {
        sessionStorage.removeItem("examitop_activeTestId");
      }

      sessionStorage.setItem("examitop_activeTab", activeTab);

      if (evaluateSub) {
        sessionStorage.setItem("examitop_evalSubIdx", evaluateSub.sIdx);
      } else if (pendingEvalIdx === null) {
        sessionStorage.removeItem("examitop_evalSubIdx");
      }
    } catch {
      /* ignore sessionStorage restrictions */
    }
  }, [sessionHydrated, selectedTest, activeTab, evaluateSub, pendingEvalIdx]);

  // SAFE BACK HANDLER (Full clean state reset across Vault transitions)
  const handleBackToVault = () => {
    try {
      sessionStorage.removeItem("examitop_activeTestId");
      sessionStorage.removeItem("examitop_activeTab");
      sessionStorage.removeItem("examitop_evalSubIdx");
    } catch {
      /* silent */
    }
    setSelectedTest(null);
    setActiveTab("overview");
    setModalType(null);
    setShowProjectorModal(false);
    setPendingEvalIdx(null);
    setEvaluateSub(null);
    setEvalOverrides({});
    setAuditReason("");
    setSearchQuery("");
    setSubsStatusFilter("all");
    setSubsVisibleCount(25);
    if (typeof window !== "undefined") {
      window.scrollTo(0, 0);
    }
  };

  // 1. Fetch Local Tests, Filters & Offline Status on Mount
  const vaultUiHydratedRef = useRef(false);
  useEffect(() => {
    if (typeof window !== "undefined") {
      Promise.resolve().then(() => {
        const offlineStatus = localStorage.getItem("isOfflineMode") === "true";
        setIsOffline(offlineStatus);
        setLocalTests(readOfflineTests());
        const savedFilters = readRouteUiState("tests_vault_filters");
        if (savedFilters) {
          if (typeof savedFilters.vaultSearchQuery === "string") {
            setVaultSearchQuery(savedFilters.vaultSearchQuery);
          }
          if (savedFilters.sortBy) setSortBy(savedFilters.sortBy);
          if (savedFilters.vaultStatusTab) {
            setVaultStatusTab(savedFilters.vaultStatusTab);
          }
          if (Number.isInteger(savedFilters.visibleCount)) {
            setVisibleCount(savedFilters.visibleCount);
          }
          if (
            !sessionStorage.getItem("examitop_activeTestId") &&
            Number.isFinite(savedFilters.scrollY) &&
            savedFilters.scrollY > 0
          ) {
            requestAnimationFrame(() =>
              window.scrollTo({ top: savedFilters.scrollY, behavior: "instant" }),
            );
          }
        }
        vaultUiHydratedRef.current = true;
        setIsMounted(true);
      });
    }
  }, []);

  // Persist Vault filter & scroll state across reload
  useEffect(() => {
    if (!vaultUiHydratedRef.current) return;
    writeRouteUiState("tests_vault_filters", {
      vaultSearchQuery,
      sortBy,
      vaultStatusTab,
      visibleCount,
      scrollY:
        typeof window !== "undefined" && !selectedTest ? window.scrollY : 0,
    });
  }, [vaultSearchQuery, sortBy, vaultStatusTab, visibleCount, selectedTest]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onHide = () => {
      if (!vaultUiHydratedRef.current) return;
      writeRouteUiState("tests_vault_filters", {
        vaultSearchQuery,
        sortBy,
        vaultStatusTab,
        visibleCount,
        scrollY: !selectedTest ? window.scrollY : 0,
      });
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [vaultSearchQuery, sortBy, vaultStatusTab, visibleCount, selectedTest]);

  const fetchMyTestsRef = useRef(fetchMyTests);
  useEffect(() => {
    fetchMyTestsRef.current = fetchMyTests;
  }, [fetchMyTests]);

  const initialTestsCountRef = useRef(tests.length);
  useEffect(() => {
    initialTestsCountRef.current = tests.length;
  }, [tests.length]);

  const undoTimeoutRef = useRef(null);
  const isComponentMountedRef = useRef(true);
  useEffect(() => {
    isComponentMountedRef.current = true;
    return () => {
      isComponentMountedRef.current = false;
      if (undoTimeoutRef.current) {
        clearTimeout(undoTimeoutRef.current);
        undoTimeoutRef.current = null;
      }
    };
  }, []);

  //  THE FIX 1: Sirf apne tests fetch karo (With Anti-Flicker SWR + Failsafe Ceiling)
  useEffect(() => {
    let cancelled = false;
    let failsafeTimer = null;
    if (
      isMounted &&
      !isOffline &&
      currentUser?.uid &&
      (userRole === "examiner" || userRole === "admin")
    ) {
      failsafeTimer = setTimeout(() => {
        if (!cancelled) setIsInitialLoad(false);
      }, 8500);

      if (initialTestsCountRef.current > 0) {
        Promise.resolve().then(() => {
          if (!cancelled) setIsInitialLoad(false);
        });
      }
      fetchMyTestsRef.current(currentUser.uid).finally(() => {
        if (failsafeTimer) clearTimeout(failsafeTimer);
        if (!cancelled) setIsInitialLoad(false);
      });
    } else if (isMounted) {
      Promise.resolve().then(() => {
        if (!cancelled) setIsInitialLoad(false);
      });
    }
    return () => {
      cancelled = true;
      if (failsafeTimer) clearTimeout(failsafeTimer);
    };
  }, [isMounted, isOffline, currentUser?.uid, userRole]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleScroll = () => {
      // Agar 400px se zyada scroll ho gaya hai, toh arrow dikhao
      setShowScrollTop(window.scrollY > 400);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // AUTO-SCROLL ON TEST SWITCH (Instant, No Jerk)
  const prevTestIdRef = useRef(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (selectedTest?.id !== prevTestIdRef.current) {
      prevTestIdRef.current = selectedTest?.id || null;
      window.scrollTo(0, 0);
    }
  }, [selectedTest?.id]);

  // AUTO-SCROLL TO TOP ON SPA SUB-VIEW SWITCH OR TAB CHANGE
  useEffect(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [modalType, activeTab]);

  // RESET SUBS PAGINATION & REFRESH TIMESTAMP ON TEST SWITCH
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      setSubsVisibleCount(25);
      setIsSubsLoading(false);
      setNowTick(Date.now());
    });
    return () => {
      cancelled = true;
    };
  }, [selectedTest?.id]);

  const selectedTestRef = useRef(selectedTest);
  useEffect(() => {
    selectedTestRef.current = selectedTest;
  }, [selectedTest]);

  // 1. SAFE QUESTIONS FETCHER (Bounded RTDB Read + Universal Studio Bundle Fallback)
  const selectedTestId = selectedTest?.id || null;
  const selectedTestIsLocal = Boolean(selectedTest?.isLocal);
  const selectedTestDbKey = selectedTest?.dbKey || null;
  const selectedTestQuestionsLoaded = Boolean(
    selectedTest?.isQuestionsLoaded ||
      (selectedTest?.questions && selectedTest.questions.length > 0),
  );
  useEffect(() => {
    if (
      !selectedTestId ||
      selectedTestIsLocal ||
      selectedTestQuestionsLoaded
    ) {
      return;
    }

    let isCancelled = false;
    const fetchQuestions = async () => {
      try {
        let questions = [];
        try {
          const qSnap = await withBoundedTimeout(
            get(ref(database, `test_questions/${selectedTestId}`)),
            4500,
            "test_questions",
          );
          if (qSnap.exists()) {
            const rawQVal = qSnap.val();
            questions = normalizeQuestionsList(rawQVal?.questions ?? rawQVal);
          }
        } catch {
          console.warn(
            "test_questions direct read skipped; switching to studio-bundle API.",
          );
        }

        if (questions.length === 0 && !isCancelled) {
          const bundle = await fetchStudioBundleFromServer({
            testId: selectedTestId,
            legacyKey: selectedTestDbKey || selectedTestId,
            includeQuestions: true,
            includeSubmissions: false,
          });
          if (bundle?.questions?.length) {
            questions = bundle.questions;
          }
        }

        if (isCancelled) return;
        setSelectedTest((prev) => {
          if (!prev || prev.id !== selectedTestId) return prev;
          return mergeStudioBundle({
            existingTest: prev,
            questions,
            markQuestionsLoaded: true,
          });
        });
      } catch (err) {
        console.error("Critical questions fetch error:", err);
      }
    };

    fetchQuestions();
    return () => {
      isCancelled = true;
    };
  }, [
    selectedTestId,
    selectedTestIsLocal,
    selectedTestDbKey,
    selectedTestQuestionsLoaded,
  ]);

  // 2. ON-DEMAND SUBMISSIONS FETCHER (Bounded RTDB + Universal Split/Legacy Server Fallback)
  const selectedTestSubsLoaded = Boolean(selectedTest?.isSubsLoaded);
  const selectedTestInlineSubs = selectedTest?.submissions || null;
  const loadedSubsLength = Array.isArray(selectedTest?.submissions)
    ? selectedTest.submissions.length
    : 0;
  const hasEvaluateSub = Boolean(evaluateSub);
  const hasPendingEvalRestore = pendingEvalIdx !== null;
  useEffect(() => {
    if (!selectedTestId || selectedTestIsLocal || selectedTestSubsLoaded) {
      return;
    }

    const needSubmissions =
      activeTab === "subs" ||
      modalType === "analytics" ||
      modalType === "editKey" ||
      hasEvaluateSub ||
      hasPendingEvalRestore;

    if (!needSubmissions) return;

    let isCancelled = false;
    const fetchSubmissions = async () => {
      setIsSubsLoading(true);
      try {
        let fetchedSubs = [];

        // 1. Bounded client RTDB read (prevents infinite loading on stalled sockets)
        try {
          const sSnap = await withBoundedTimeout(
            get(ref(database, `test_submissions/${selectedTestId}`)),
            4500,
            "test_submissions",
          );
          if (sSnap.exists() && sSnap.val()?.submissions) {
            fetchedSubs = normalizeSubmissionsList(sSnap.val().submissions);
          }
        } catch {
          console.warn(
            "Direct test_submissions read timed out or failed; resolving via studio-bundle API.",
          );
        }

        // 2. Universal Split + Legacy Server Bundle Fallback (works for BOTH Split & Legacy exams)
        let recoveredQuestions = null;
        if (fetchedSubs.length === 0 && !isCancelled) {
          const bundle = await fetchStudioBundleFromServer({
            testId: selectedTestId,
            legacyKey: selectedTestDbKey || selectedTestId,
            includeQuestions: !selectedTestQuestionsLoaded,
            includeSubmissions: true,
          });
          if (bundle) {
            if (
              Array.isArray(bundle.submissions) &&
              bundle.submissions.length > 0
            ) {
              fetchedSubs = bundle.submissions;
            }
            if (Array.isArray(bundle.questions) && bundle.questions.length > 0) {
              recoveredQuestions = bundle.questions;
            }
          }
        }

        // 3. Fallback to inline selectedTest.submissions if still empty
        if (fetchedSubs.length === 0 && selectedTestInlineSubs) {
          fetchedSubs = normalizeSubmissionsList(selectedTestInlineSubs);
        }

        if (isCancelled) return;

        const targetEvalIdx =
          pendingEvalIdx !== null &&
          Number.isInteger(pendingEvalIdx) &&
          fetchedSubs[pendingEvalIdx]
            ? pendingEvalIdx
            : null;
        const snapshotBeforeUpdate = selectedTestRef.current;

        setSelectedTest((prev) => {
          if (!prev || prev.id !== selectedTestId) return prev;
          return mergeStudioBundle({
            existingTest: prev,
            questions:
              recoveredQuestions &&
              (!prev.questions || prev.questions.length === 0)
                ? recoveredQuestions
                : null,
            submissions: fetchedSubs,
            markQuestionsLoaded: Boolean(recoveredQuestions?.length),
            markSubsLoaded: true,
          });
        });

        if (pendingEvalIdx !== null) {
          setPendingEvalIdx(null);
          if (
            targetEvalIdx !== null &&
            snapshotBeforeUpdate?.id === selectedTestId
          ) {
            const restoredTest = mergeStudioBundle({
              existingTest: snapshotBeforeUpdate,
              questions:
                recoveredQuestions &&
                (!snapshotBeforeUpdate.questions ||
                  snapshotBeforeUpdate.questions.length === 0)
                  ? recoveredQuestions
                  : null,
              submissions: fetchedSubs,
              markQuestionsLoaded: Boolean(recoveredQuestions?.length),
              markSubsLoaded: true,
            });
            setEvaluateSub({
              sub: fetchedSubs[targetEvalIdx],
              test: restoredTest,
              sIdx: targetEvalIdx,
            });
          }
        }
      } catch (e) {
        console.error("Critical heavy data fetch error:", e);
      } finally {
        if (!isCancelled) {
          setIsSubsLoading(false);
        }
      }
    };

    fetchSubmissions();
    return () => {
      isCancelled = true;
    };
  }, [
    selectedTestId,
    selectedTestIsLocal,
    selectedTestSubsLoaded,
    selectedTestQuestionsLoaded,
    selectedTestDbKey,
    selectedTestInlineSubs,
    activeTab,
    modalType,
    hasEvaluateSub,
    hasPendingEvalRestore,
    pendingEvalIdx,
  ]);

  // 2B. AUTO-RECONCILE SUBMISSIONS WHEN LIVE METADATA COUNT CHANGES
  const liveContextSubCount = useMemo(() => {
    if (!selectedTestId) return null;
    const matched = baseTests.find((item) => item.id === selectedTestId);
    return matched && typeof matched.submissionCount === "number"
      ? matched.submissionCount
      : null;
  }, [baseTests, selectedTestId]);
  const syncedSubCountKeyRef = useRef("");

  useEffect(() => {
    if (
      !selectedTestId ||
      selectedTestIsLocal ||
      !selectedTestSubsLoaded ||
      isSubsLoading ||
      liveContextSubCount === null ||
      liveContextSubCount === loadedSubsLength
    ) {
      return;
    }

    const syncKey = `${selectedTestId}:${liveContextSubCount}`;
    if (syncedSubCountKeyRef.current === syncKey) return;
    syncedSubCountKeyRef.current = syncKey;

    let cancelled = false;
    const reconcileSubmissions = async () => {
      let freshSubs = null;
      try {
        const sSnap = await withBoundedTimeout(
          get(ref(database, `test_submissions/${selectedTestId}`)),
          4500,
          "test_submissions_reconcile",
        );
        if (sSnap.exists() && sSnap.val()?.submissions) {
          freshSubs = normalizeSubmissionsList(sSnap.val().submissions);
        }
      } catch {
        /* fallback to server bundle below */
      }

      if ((!freshSubs || freshSubs.length === 0) && !cancelled) {
        const bundle = await fetchStudioBundleFromServer({
          testId: selectedTestId,
          legacyKey: selectedTestDbKey || selectedTestId,
          includeQuestions: false,
          includeSubmissions: true,
        });
        if (bundle?.submissions) {
          freshSubs = bundle.submissions;
        }
      }

      if (!cancelled && Array.isArray(freshSubs)) {
        setSelectedTest((prev) => {
          if (!prev || prev.id !== selectedTestId) return prev;
          return mergeStudioBundle({
            existingTest: prev,
            submissions: freshSubs,
            markSubsLoaded: true,
          });
        });
      }
    };

    reconcileSubmissions();
    return () => {
      cancelled = true;
    };
  }, [
    selectedTestId,
    selectedTestIsLocal,
    selectedTestDbKey,
    selectedTestSubsLoaded,
    isSubsLoading,
    liveContextSubCount,
    loadedSubsLength,
  ]);

  const fetchLiveTelemetryRef = useRef(null);

  useEffect(() => {
    // 🛡️ SCALE + DSA FIX: Scoped live telemetry per selectedTest.id (zero stale carryover),
    // deduplicated by identity + 2m heartbeat TTL, and self-healing server ghost pruning.
    if (!selectedTest?.id || isOffline) {
      fetchLiveTelemetryRef.current = null;
      return;
    }

    let isSubscribed = true;
    const targetId = selectedTest.id;
    const targetLegacyKey = selectedTest.dbKey || selectedTest.id;

    const fetchLiveCount = async ({ forceServer = false } = {}) => {
      if (
        !forceServer &&
        ((typeof document !== "undefined" && document.hidden) || hasEvaluateSub)
      ) {
        return;
      }
      if (forceServer && isSubscribed) setIsRefreshingLive(true);

      try {
        let shouldCallServer = forceServer;
        if (!forceServer) {
          try {
            const snap = await get(ref(database, `live_sessions/${targetId}`));
            const agg = aggregateLiveSessions(
              snap.exists() ? snap.val() : null,
              Date.now(),
            );
            if (isSubscribed) {
              setLiveTelemetry({
                testId: targetId,
                count: agg.liveCount,
                candidates: agg.candidates,
              });
            }
            if (agg.staleKeys.length > 0) {
              shouldCallServer = true;
            }
          } catch {
            // Legacy email-owned test or strict RTDB read denial -> fallback to verified server endpoint
            shouldCallServer = true;
          }
        }

        if (shouldCallServer) {
          const { res, data } = await authFetchJson(
            "/api/exam/live-telemetry",
            {
              testId: targetId,
              legacyKey: targetLegacyKey,
            },
          );
          if (res.ok && data?.success && isSubscribed) {
            setLiveTelemetry({
              testId: targetId,
              count: Number(data.liveCount) || 0,
              candidates: Array.isArray(data.candidates) ? data.candidates : [],
            });
          }
        }
      } catch {
        /* silent fail */
      } finally {
        if (forceServer && isSubscribed) setIsRefreshingLive(false);
      }
    };

    fetchLiveTelemetryRef.current = fetchLiveCount;

    const onVisibilityChange = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        fetchLiveCount();
      }
    };

    fetchLiveCount();
    const interval = setInterval(fetchLiveCount, 15000);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }

    return () => {
      isSubscribed = false;
      fetchLiveTelemetryRef.current = null;
      clearInterval(interval);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
    };
  }, [selectedTest?.id, selectedTest?.dbKey, isOffline, hasEvaluateSub]);

  // Precision single-shot scheduler for upcoming exam open/close/auto-release transitions
  const nextScheduleDelayMs = useMemo(() => {
    return computeNextScheduleTransitionMs(baseTests, nowTick, {
      maxDelayMs: 2_147_483_647,
      includeResultPublish: true,
    });
  }, [baseTests, nowTick]);

  useEffect(() => {
    if (nextScheduleDelayMs === null) return undefined;
    const timer = setTimeout(() => {
      setNowTick(Date.now());
    }, nextScheduleDelayMs);
    return () => clearTimeout(timer);
  }, [nextScheduleDelayMs]);

  // Fetch Followers Count on Mount (PRIVACY-SAFE SERVER RECONCILED + RTDB FALLBACK)
  useEffect(() => {
    if (currentUser?.uid && (userRole === "examiner" || userRole === "admin")) {
      let cancelled = false;
      const fetchFollowers = async () => {
        try {
          const [snap, followerRes] = await Promise.all([
            get(ref(database, `users/${currentUser.uid}`)).catch(() => null),
            !isOffline
              ? authFetchJson("/api/examiner/followers-count", {}).catch(
                  () => null,
                )
              : Promise.resolve(null),
          ]);
          if (cancelled) return;
          if (
            followerRes?.res?.ok &&
            typeof followerRes?.data?.followerCount === "number"
          ) {
            setFollowerCount(followerRes.data.followerCount);
          } else if (snap && snap.exists()) {
            const data = snap.val();
            setFollowerCount(Number(data.followerCount) || 0);
          }
        } catch (e) {
          console.error("Error fetching followers", e);
        }
      };
      fetchFollowers();
      return () => {
        cancelled = true;
      };
    }
    return undefined;
  }, [currentUser, userRole, isOffline]);

  useSilentRefreshHandler("vault_page_silent_sync", async () => {
    if (isOffline || !currentUser?.uid) return;
    beginSync("vault_page");
    try {
      const tasks = [];
      if (userRole === "examiner" || userRole === "admin") {
        tasks.push(
          authFetchJson("/api/examiner/followers-count", {})
            .then(({ res, data }) => {
              if (res?.ok && typeof data?.followerCount === "number") {
                setFollowerCount(data.followerCount);
              }
            })
            .catch(() =>
              get(ref(database, `users/${currentUser.uid}`)).then((snap) => {
                if (snap.exists()) {
                  setFollowerCount(Number(snap.val().followerCount) || 0);
                }
              }),
            ),
        );
      }
      if (selectedTest?.id && !selectedTest.isLocal) {
        const refreshTargetId = selectedTest.id;
        tasks.push(
          fetchLiveTelemetryRef.current
            ? fetchLiveTelemetryRef.current({ forceServer: true })
            : get(ref(database, `live_sessions/${refreshTargetId}`)).then(
                (snap) => {
                  const agg = aggregateLiveSessions(
                    snap.exists() ? snap.val() : null,
                    Date.now(),
                  );
                  setLiveTelemetry({
                    testId: refreshTargetId,
                    count: agg.liveCount,
                    candidates: agg.candidates,
                  });
                },
              ),
        );
        if (selectedTest.isSubsLoaded) {
          tasks.push(
            (async () => {
              let freshSubs = null;
              try {
                const sSnap = await withBoundedTimeout(
                  get(ref(database, `test_submissions/${refreshTargetId}`)),
                  4500,
                  "test_submissions_refresh",
                );
                if (sSnap.exists() && sSnap.val()?.submissions) {
                  freshSubs = normalizeSubmissionsList(sSnap.val().submissions);
                }
              } catch {
                /* fallback to studio-bundle server endpoint below */
              }
              if (!freshSubs || freshSubs.length === 0) {
                const bundle = await fetchStudioBundleFromServer({
                  testId: refreshTargetId,
                  legacyKey: selectedTest.dbKey || refreshTargetId,
                  includeQuestions: false,
                  includeSubmissions: true,
                });
                if (bundle?.submissions) {
                  freshSubs = bundle.submissions;
                }
              }
              if (freshSubs) {
                setSelectedTest((prev) => {
                  if (!prev || prev.id !== refreshTargetId) return prev;
                  return mergeStudioBundle({
                    existingTest: prev,
                    submissions: freshSubs,
                    markSubsLoaded: true,
                  });
                });
              }
            })(),
          );
        }
      }
      await Promise.allSettled(tasks);
    } finally {
      endSync("vault_page", true);
    }
  });

  //  FIX 1: Instant SWR Render when cached tests exist; Skeleton only on empty first load
  if (
    authLoading ||
    (!isMounted && tests.length === 0) ||
    (!isOffline && tests.length === 0 && (loadingData || isInitialLoad))
  ) {
    return (
      <div className="min-h-screen w-full bg-[#EAEFF5] py-8 px-4 sm:px-6">
        <div className="max-w-[1080px] mx-auto w-full space-y-5">
          {/* Header Skeleton */}
          <div className="space-y-2.5">
            <div className="w-56 h-8 rounded-xl bg-[#DFE6EF] animate-pulse" />
            <div className="w-full max-w-md h-4 rounded-lg bg-[#DFE6EF] animate-pulse" />
          </div>

          {/* Search & Sort Panel Skeleton */}
          <div className="flex flex-wrap gap-3">
            <div className="flex-1 min-w-[240px] h-11 rounded-xl bg-[#FCFDFE] border border-[#CBD5E1] animate-pulse" />
            <div className="w-40 h-11 rounded-xl bg-[#FCFDFE] border border-[#CBD5E1] animate-pulse" />
          </div>

          {/* Ceramic Card Skeletons */}
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="p-4 sm:p-5 bg-[#FCFDFE] rounded-2xl border border-[#CBD5E1] flex items-center justify-between gap-4 shadow-2xs"
              >
                <div className="flex-1 space-y-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-48 h-5 rounded-lg bg-[#EFF3F8] animate-pulse" />
                    <div className="w-16 h-5 rounded-full bg-[#E8F1FA] animate-pulse" />
                  </div>
                  <div className="flex gap-3">
                    <div className="w-20 h-3.5 rounded bg-[#EFF3F8] animate-pulse" />
                    <div className="w-20 h-3.5 rounded bg-[#EFF3F8] animate-pulse" />
                    <div className="w-20 h-3.5 rounded bg-[#EFF3F8] animate-pulse" />
                  </div>
                  <div className="flex gap-2">
                    <div className="w-24 h-6 rounded-full bg-[#EFF3F8] animate-pulse" />
                    <div className="w-24 h-6 rounded-full bg-[#EFF3F8] animate-pulse" />
                  </div>
                </div>
                <div className="hidden sm:block w-10 h-10 rounded-full bg-[#EFF3F8] animate-pulse shrink-0" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (
    !isOffline &&
    (!currentUser || (userRole !== "examiner" && userRole !== "admin"))
  ) {
    return (
      <div className="min-h-screen w-full bg-[#EAEFF5] flex items-center justify-center p-4">
        <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-3xl max-w-md w-full overflow-hidden shadow-[0_20px_50px_-15px_rgba(15,23,42,0.16)] text-center">
          <div className="h-1.5 w-full bg-rose-500" />
          <div className="p-7 sm:p-8 space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center text-3xl mx-auto">
              <i className="ti ti-shield-x"></i>
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900 tracking-tight m-0">
                Examiner Clearance Required
              </h3>
              <p className="text-xs sm:text-sm font-semibold text-slate-600 mt-1.5 leading-relaxed m-0">
                Your account does not have Examiner privileges. Redirecting to a
                safe destination...
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              <div className="w-4 h-4 border-2 border-rose-200 border-t-rose-600 rounded-full animate-spin" />
              <span className="text-xs font-bold text-slate-500">
                Redirecting
              </span>
            </div>
            <button
              type="button"
              onClick={() => router.replace(currentUser ? "/student" : "/")}
              className="w-full py-2.5 rounded-xl bg-[#185FA5] hover:bg-[#144E8A] text-white font-bold text-xs cursor-pointer transition-all"
            >
              Return Now
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Kyunki ab 'tests' me pehle se hi sirf is examiner ke tests hain, humein filter lagane ki zaroorat nahi
  const myTests = baseTests.filter((t) => t.id !== undoData?.test?.id);

  // SECURE SERVER-ROUTED UPDATER (Eliminates client DB writes, ReferenceError, & stale server cache)
  const updateTestGlobal = async (
    updatedTest,
    { patchSettings = null, includeQuestions = false } = {},
  ) => {
    if (updatedTest.isLocal) {
      upsertOfflineTest(updatedTest);
      setSelectedTest(updatedTest);
      return;
    }

    try {
      const settingsPayload = patchSettings || {
        duration: updatedTest.duration,
        negMarking: updatedTest.negMarking,
        resultVis: updatedTest.resultVis,
        resultPublishTime: updatedTest.resultPublishTime ?? null,
        radarVisible: updatedTest.radarVisible,
        radarNote: updatedTest.radarNote,
        openDate: updatedTest.openDate,
        closeDate: updatedTest.closeDate,
        expiryDate: updatedTest.expiryDate,
        directEntry: updatedTest.directEntry,
        isActive: updatedTest.isActive,
        released: updatedTest.released,
        ranksPublished: updatedTest.ranksPublished,
        scoreVis: updatedTest.scoreVis,
        passingMode: updatedTest.passingMode || "none",
        passingValue: updatedTest.passingValue ?? null,
      };

      const { res, data: errData } = await authFetchJson(
        "/api/exam/settings/update",
        {
          testId: updatedTest.id,
          legacyKey: updatedTest.dbKey || updatedTest.id,
          code: updatedTest.code || "",
          settings: settingsPayload,
          ...(includeQuestions && Array.isArray(updatedTest.questions)
            ? { questions: updatedTest.questions }
            : {}),
        },
      );

      if (!res.ok) {
        throw new Error(errData?.message || "Failed to persist test updates.");
      }

      const metaPayload = { ...updatedTest };
      delete metaPayload.questions;
      delete metaPayload.submissions;
      delete metaPayload.isHeavyLoaded;
      delete metaPayload.isSubsLoaded;
      delete metaPayload.isQuestionsLoaded;
      if (includeQuestions && Array.isArray(updatedTest.questions)) {
        metaPayload.questionCount = updatedTest.questions.length;
      }

      if (setTests) {
        setTests((prev) =>
          prev.map((t) =>
            t.id === updatedTest.id ? { ...t, ...metaPayload } : t,
          ),
        );
      }
      setSelectedTest(updatedTest);
    } catch (err) {
      console.error("Global Update Error:", err);
      throw err;
    }
  };

  // --- DASHBOARD ACTIONS ---
  const toggleTestStatus = async (t) => {
    setIsActionLoading(true);
    try {
      const now = Date.now();
      const closeTime = parseScheduleTimestampMs(resolveCloseDateRaw(t));
      const openTime = parseScheduleTimestampMs(t.openDate);
      const currentStatus = getUnifiedExamLifecycleStatus(t, now);

      let nextState = currentStatus !== "live";
      let updatedTest = { ...t, isActive: nextState };

      if (nextState) {
        if (Number.isFinite(closeTime) && now > closeTime) {
          updatedTest.closeDate = "";
          updatedTest.expiryDate = "";
        }
        if (Number.isFinite(openTime) && now < openTime) {
          updatedTest.openDate = "";
        }
      }

      if (t.isLocal) {
        upsertOfflineTest(updatedTest);
      } else {
        const legacyKey = t.dbKey || t.id;
        const { res, data: errData } = await authFetchJson(
          "/api/exam/legacy/toggle",
          {
            testId: t.id,
            legacyKey: legacyKey,
            isActive: nextState,
            closeDate: updatedTest.closeDate,
            openDate: updatedTest.openDate,
          },
        );

        if (!res.ok) {
          throw new Error(
            errData?.message || "Failed to toggle test status via server",
          );
        }

        setTests((prev) =>
          prev.map((testItem) =>
            testItem.id === t.id ? updatedTest : testItem,
          ),
        );
      }

      if (selectedTest && selectedTest.id === t.id) {
        setSelectedTest(updatedTest);
      }
    } catch (e) {
      console.error(e);
      setSysAlert({
        title: "Error",
        msg: "Error toggling status.",
        type: "error",
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  // ABSOLUTE SAFE DELETER (Only updates 1 field, touches nothing else)
  const triggerDelete = (t) => {
    setSysConfirm({
      title: "Move to Trash?",
      msg: `Are you sure you want to remove "${t.title}"? This will hide it from your dashboard, but student results will remain safe.`,
      action: () => {
        if (undoTimeoutRef.current) {
          clearTimeout(undoTimeoutRef.current);
          undoTimeoutRef.current = null;
        }
        handleBackToVault();
        const timeoutId = setTimeout(async () => {
          undoTimeoutRef.current = null;
          try {
            if (t.isLocal) {
              const newLocal = readOfflineTests().filter((x) => x.id !== t.id);
              try {
                localStorage.setItem(
                  "examitop_offline_tests",
                  JSON.stringify(newLocal),
                );
              } catch {}
              if (isComponentMountedRef.current) setLocalTests(newLocal);
            } else {
              const legacyKey = t.dbKey || t.id;
              const { res, data: errData } = await authFetchJson(
                "/api/exam/legacy/delete",
                {
                  testId: t.id,
                  legacyKey: legacyKey,
                },
              );

              if (!res.ok) {
                throw new Error(
                  errData?.message || "Failed to soft-delete test via server",
                );
              }

              if (setTests && isComponentMountedRef.current) {
                setTests((prev) =>
                  prev.map((item) =>
                    item.id === t.id
                      ? { ...item, isDeletedByExaminer: true }
                      : item,
                  ),
                );
              }
            }
            if (!isComponentMountedRef.current) return;
            setUndoData(null);
            setSysAlert({
              title: "Moved to Trash",
              msg: "Exam hidden from your dashboard successfully.",
              type: "success",
            });
          } catch (e) {
            console.error("Deletion failed", e);
            if (!isComponentMountedRef.current) return;
            setSysAlert({
              title: "Error",
              msg: "Failed to move test to trash.",
              type: "error",
            });
          }
        }, 5000);
        undoTimeoutRef.current = timeoutId;
        setUndoData({ test: t, timeoutId });
      },
    });
  };

  const handleUndo = () => {
    if (undoTimeoutRef.current) {
      clearTimeout(undoTimeoutRef.current);
      undoTimeoutRef.current = null;
    }
    if (undoData?.timeoutId) clearTimeout(undoData.timeoutId);
    setUndoData(null);
  };

  const publishResults = async (t) => {
    try {
      await updateTestGlobal(
        { ...t, released: true },
        { patchSettings: { released: true } },
      );
      setSysAlert({
        title: "Published",
        msg: "Results published successfully! Students can now view their papers.",
        type: "success",
      });
    } catch {
      setSysAlert({
        title: "Error",
        msg: "Error publishing results.",
        type: "error",
      });
    }
  };

  const shareTest = (t, platform) => {
    const shareLink = `${window.location.origin}/student?code=${t.code}`;
    const shareText = `*${t.title}* is now live!\n\n🕒 *Time:* ${t.duration} Mins\n💯 *Marks:* ${t.totalMarks}\n🔑 *Test Code:* ${t.code}\n\nClick the link below to join directly:\n${shareLink}`;
    if (platform === "whatsapp")
      window.open(
        "https://api.whatsapp.com/send?text=" + encodeURIComponent(shareText),
        "_blank",
        "noopener,noreferrer",
      );
    if (platform === "telegram")
      window.open(
        "https://t.me/share/url?url=&text=" + encodeURIComponent(shareText),
        "_blank",
        "noopener,noreferrer",
      );
  };

  const autoJoinLocalTest = (code) => {
    if (!code) {
      setSysAlert({
        title: "Test Code Missing",
        msg: "Cannot start demo test without a valid test code.",
        type: "warning",
      });
      return;
    }
    if (typeof window !== "undefined") {
      sessionStorage.setItem("examitop_demo_examiner", "true");
    }
    router.push(`/student?code=${code}&demo=true`);
  };

  const exportToCSV = (t, customSubs = null) => {
    const baseSubs = Array.isArray(customSubs)
      ? customSubs
      : Array.isArray(t.submissions)
        ? t.submissions
        : Object.values(t.submissions || {});
    const safeSubs = baseSubs.filter(Boolean);

    if (safeSubs.length === 0) {
      setSysAlert({
        title: "Empty",
        msg: "No submissions available to export yet.",
        type: "warning",
      });
      return;
    }

    // 🔥 P1.1 FIX: Sanitize cells against CSV Formula Injection (CWE-1236)
    const sanitizeCSV = (val) => {
      let str = String(val ?? "").replace(/"/g, '""');
      if (/^[=+@\-\t\r]/.test(str)) str = "'" + str; // Block executable Excel commands
      return `"${str}"`;
    };

    const totalMarksNum = Number(t.totalMarks) || 100;
    const hasCutoffRule = Boolean(evaluateCutoffStatus(0, totalMarksNum, t));

    let csv = hasCutoffRule
      ? "Student Name,Roll Number,Total Score,Max Marks,Qualification Status,Accuracy (%),Correct Qs,Wrong Qs,Skipped Qs,Proctor Strikes,Submission Time\n"
      : "Student Name,Roll Number,Total Score,Max Marks,Accuracy (%),Correct Qs,Wrong Qs,Skipped Qs,Proctor Strikes,Submission Time\n";

    safeSubs.forEach((s) => {
      const accuracy =
        s.correct + s.wrong > 0
          ? Math.round((s.correct / (s.correct + s.wrong)) * 100)
          : 0;
      const safeName = sanitizeCSV(s.name || "Unknown");
      const safeRoll = sanitizeCSV(s.roll || "N/A");
      const strikes = extractProctorStats(s).strikeCount;
      const cutoff = hasCutoffRule
        ? evaluateCutoffStatus(s.score, totalMarksNum, t)
        : null;
      const safeTime = sanitizeCSV(s.time || "");

      csv += hasCutoffRule
        ? `${safeName},${safeRoll},${s.score},${totalMarksNum},${sanitizeCSV(cutoff?.label || "-")},${accuracy},${s.correct},${s.wrong},${s.skipped},${strikes},${safeTime}\n`
        : `${safeName},${safeRoll},${s.score},${totalMarksNum},${accuracy},${s.correct},${s.wrong},${s.skipped},${strikes},${safeTime}\n`;
    });

    const safeTitle = (t.title || "Test").replace(/[^a-zA-Z0-9]/g, "_");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${safeTitle}_Results.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const toggleRankPublish = async (t) => {
    try {
      const newState = !t.ranksPublished;
      await updateTestGlobal(
        { ...t, ranksPublished: newState },
        { patchSettings: { ranksPublished: newState } },
      );
      setSysAlert({
        title: newState ? "Ranks Published" : "Ranks Hidden",
        msg: newState
          ? "Students can now view their leaderboard rank."
          : "Leaderboard rank is now hidden from students.",
        type: "success",
      });
    } catch {
      setSysAlert({
        title: "Error",
        msg: "Failed to update rank visibility.",
        type: "error",
      });
    }
  };

  const printTestPaper = async (t) => {
    setIsActionLoading(true);
    let questions = normalizeQuestionsList(t.questions);
    try {
      if (questions.length === 0 && !t.isLocal) {
        try {
          const qSnap = await withBoundedTimeout(
            get(ref(database, `test_questions/${t.id}`)),
            4500,
            "test_questions_print",
          );
          if (qSnap.exists()) {
            const rawQVal = qSnap.val();
            questions = normalizeQuestionsList(rawQVal?.questions ?? rawQVal);
          }
        } catch (e) {
          console.warn("Could not fetch test_questions directly for printing:", e);
        }

        if (questions.length === 0) {
          const bundle = await fetchStudioBundleFromServer({
            testId: t.id,
            legacyKey: t.dbKey || t.id,
            includeQuestions: true,
            includeSubmissions: false,
          });
          if (bundle?.questions?.length) {
            questions = bundle.questions;
          }
        }

        if (questions.length > 0) {
          setSelectedTest((prev) =>
            prev && prev.id === t.id
              ? mergeStudioBundle({
                  existingTest: prev,
                  questions,
                  markQuestionsLoaded: true,
                })
              : prev,
          );
        }
      }

      if (questions.length === 0) {
        setSysAlert({
          title: "No Questions",
          msg: "No questions found to generate test paper.",
          type: "warning",
        });
        return;
      }

      await generatePrintableExamPaper({ test: t, questions });
    } catch (err) {
      console.error("Print paper error:", err);
      setSysAlert({
        title: "Print Error",
        msg: "Failed to generate print document: " + (err.message || err),
        type: "error",
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const openEditKey = () => {
    if (typeof window !== "undefined") window.scrollTo(0, 0);
    setTempQuestions(JSON.parse(JSON.stringify(selectedTest.questions || [])));
    setModalType("editKey");
  };

  const handleRekeyChange = (i, type, val) => {
    let n = [...tempQuestions];
    if (type === "mcq") n[i].correct = [val];
    else if (type === "msq") {
      if (!n[i].correct) n[i].correct = [];
      if (n[i].correct.includes(val))
        n[i].correct = n[i].correct.filter((x) => x !== val);
      else n[i].correct.push(val);
    } else if (type === "integer") n[i].correctInt = val;
    setTempQuestions(n);
  };

  const openEditSettings = () => {
    if (typeof window !== "undefined") window.scrollTo(0, 0);
    setEditSettingsData({
      duration: selectedTest.duration || 60,
      negMarking: selectedTest.negMarking || 0,
      resultVis:
        selectedTest.resultVis === "hidden"
          ? "manual"
          : selectedTest.resultVis || "manual",
      resultPublishTime: toDateTimeLocalValue(selectedTest.resultPublishTime),
      radarVisible: selectedTest.radarVisible || false,
      radarNote: selectedTest.radarNote || "",
      openDate: toDateTimeLocalValue(selectedTest.openDate),
      closeDate: toDateTimeLocalValue(resolveCloseDateRaw(selectedTest)),
      //   NAYA: Direct Entry default OFF
      directEntry: selectedTest.directEntry || false,
      passingMode: selectedTest.passingMode || "none",
      passingValue:
        selectedTest.passingValue !== undefined &&
        selectedTest.passingValue !== null
          ? selectedTest.passingValue
          : "",
    });
    setModalType("editSettings");
  };

  const saveTestSettings = async () => {
    if (
      editSettingsData.resultVis === "scheduled" &&
      !editSettingsData.resultPublishTime
    ) {
      setSysAlert({
        title: "Action Required",
        msg: "Please set a valid Date & Time for the scheduled result.",
        type: "warning",
      });
      return;
    }

    const pMode = editSettingsData.passingMode || "none";
    const pValNum =
      pMode === "none" ? null : Number(editSettingsData.passingValue);
    if (pMode !== "none") {
      if (
        editSettingsData.passingValue === "" ||
        editSettingsData.passingValue === null ||
        editSettingsData.passingValue === undefined ||
        !Number.isFinite(pValNum)
      ) {
        setSysAlert({
          title: "Invalid Cutoff",
          msg: "Please enter a valid Passing / Qualification threshold or switch Cutoff to Off.",
          type: "warning",
        });
        return;
      }
      if (pMode === "percent" && (pValNum < 0 || pValNum > 100)) {
        setSysAlert({
          title: "Invalid Cutoff %",
          msg: "Passing percentage must be between 0% and 100%.",
          type: "warning",
        });
        return;
      }
    }

    const windowCheck = validateScheduleWindow({
      openDate: editSettingsData.openDate,
      closeDate: editSettingsData.closeDate,
      requireFutureClose: false,
    });
    if (!windowCheck.valid) {
      setSysAlert({
        title: "Invalid Schedule Window",
        msg: windowCheck.error,
        type: "warning",
      });
      return;
    }

    let normalizedResultPub = null;
    if (editSettingsData.resultVis === "scheduled") {
      normalizedResultPub = toUtcIsoTimestamp(
        editSettingsData.resultPublishTime,
      );
      if (!normalizedResultPub) {
        setSysAlert({
          title: "Action Required",
          msg: "Please set a valid Date & Time for the scheduled result.",
          type: "warning",
        });
        return;
      }
    }

    setIsActionLoading(true); //Loader chalu
    try {
      const settingsPatch = {
        duration: Number(editSettingsData.duration),
        negMarking: Number(editSettingsData.negMarking),
        resultVis: editSettingsData.resultVis,
        resultPublishTime: normalizedResultPub,
        radarVisible: editSettingsData.radarVisible,
        radarNote: editSettingsData.radarNote,
        openDate: windowCheck.openIso,
        closeDate: windowCheck.closeIso,
        expiryDate: windowCheck.closeIso,
        directEntry: editSettingsData.directEntry,
        passingMode: pMode,
        passingValue: pMode === "none" ? null : Number(pValNum.toFixed(2)),
      };

      // Reactivate intake automatically whenever an upcoming open or future close schedule is configured
      const nowMs = Date.now();
      if (
        (Number.isFinite(windowCheck.closeMs) && windowCheck.closeMs > nowMs) ||
        (Number.isFinite(windowCheck.openMs) && windowCheck.openMs > nowMs)
      ) {
        settingsPatch.isActive = true;
      }

      const updatedTest = {
        ...selectedTest,
        ...settingsPatch,
      };

      await updateTestGlobal(updatedTest, { patchSettings: settingsPatch });
      setModalType(null);
      setSysAlert({
        title: "Success",
        msg: "Test config, cutoff & schedule updated.",
        type: "success",
      });
    } catch (err) {
      setSysAlert({
        title: "Error",
        msg: err?.message || "Failed to update settings.",
        type: "error",
      });
    } finally {
      setIsActionLoading(false); // 🔥 Loader band
    }
  };

  const persistRegradeBatches = async (testObj, regradedSubs) => {
    if (testObj.isLocal || !regradedSubs || regradedSubs.length === 0) return;
    const BATCH_SIZE = 60;
    for (let i = 0; i < regradedSubs.length; i += BATCH_SIZE) {
      const batch = regradedSubs.slice(i, i + BATCH_SIZE);
      const { res, data: errData } = await authFetchJson(
        "/api/exam/evaluation/regrade-all",
        {
          testId: testObj.id,
          recalculatedSubmissionsArray: batch,
          isLegacy: !testObj.creatorUid,
          legacyKey: testObj.dbKey || testObj.id,
        },
      );
      if (!res.ok) {
        throw new Error(
          errData?.message || `Failed to persist batch ${i / BATCH_SIZE + 1}`,
        );
      }
    }
  };

  const saveNewKeyAndReevaluate = async () => {
    if (isSubsLoading) {
      setSysAlert({
        title: "Syncing Submissions",
        msg: "Please wait a moment while candidate submissions finish loading before re-grading.",
        type: "warning",
      });
      return;
    }
    setIsActionLoading(true);
    let updatedTest = { ...selectedTest, questions: tempQuestions };
    const normalizedCurrentSubs = normalizeSubmissionsList(
      updatedTest.submissions,
    );

    if (normalizedCurrentSubs.length > 0) {
      updatedTest.submissions = regradeSubmissionsBatch({
        testMeta: updatedTest,
        questions: tempQuestions,
        submissions: normalizedCurrentSubs,
      });
    }

    try {
      await persistRegradeBatches(selectedTest, updatedTest.submissions);

      await updateTestGlobal(updatedTest, {
        patchSettings: { questionCount: tempQuestions.length },
        includeQuestions: true,
      });

      // 🔥 Real-time sync for active evaluation view (identity-safe)
      if (evaluateSub && Array.isArray(updatedTest.submissions)) {
        setEvaluateSub((prev) => {
          if (!prev) return null;
          const matchedIdx = findSubmissionIndexByIdentity(
            updatedTest.submissions,
            getSubmissionIdentityKey(prev.sub, ""),
            prev.sIdx,
          );
          const targetSub =
            matchedIdx >= 0 ? updatedTest.submissions[matchedIdx] : null;
          return targetSub
            ? { ...prev, test: updatedTest, sub: targetSub, sIdx: matchedIdx }
            : prev;
        });
      }

      setModalType(null);
      setSysAlert({
        title: "Answer Key Updated",
        msg: `Successfully re-graded ${updatedTest.submissions?.length || 0} student(s).`,
        type: "success",
      });
    } catch (e) {
      console.error("Save new key error:", e);
      setSysAlert({
        title: "Error",
        msg: "Error saving new key.",
        type: "error",
      });
    } finally {
      setIsActionLoading(false); // Loader band
    }
  };

  const saveEvaluation = async () => {
    const result = applyManualOverrideToSubmission({
      sub: evaluateSub.sub,
      questions: selectedTest.questions || [],
      evalOverrides,
      auditReason,
      examinerLabel: currentUser?.displayName || "Examiner",
    });

    if (result.error) {
      const isRangeErr =
        result.error.includes("exceed") ||
        result.error.includes("lower than") ||
        result.error.includes("Invalid numeric");
      setSysAlert({
        title: isRangeErr ? "Invalid Marks" : "Required",
        msg: result.error,
        type: isRangeErr ? "error" : "warning",
      });
      return;
    }

    const identityKey = getSubmissionIdentityKey(
      evaluateSub.sub,
      evaluateSub.sIdx?.toString() || "",
    );
    const newSub = {
      ...result.submission,
      fbKey: evaluateSub.sub?.fbKey || identityKey,
    };
    setIsActionLoading(true); // 🔥 Loader chalu

    try {
      if (!selectedTest.isLocal) {
        const { res, data: errData } = await authFetchJson(
          "/api/exam/evaluation/save",
          {
            testId: selectedTest.id,
            studentKey:
              evaluateSub.sub.uid ||
              evaluateSub.sub.studentKey ||
              evaluateSub.sub.roll ||
              null,
            subKey: identityKey,
            newSubPayload: newSub,
            isLegacy: !selectedTest.creatorUid,
            legacyKey: selectedTest.dbKey || selectedTest.id,
          },
        );
        if (!res.ok) {
          throw new Error(
            errData?.message || "Failed to save evaluation via API",
          );
        }
      }

      const normalizedSubs = normalizeSubmissionsList(selectedTest.submissions);
      const { submissions: nextSubs, index: matchedIdx } =
        replaceSubmissionByIdentity(normalizedSubs, newSub, evaluateSub.sIdx);
      const updatedTest = { ...selectedTest, submissions: nextSubs };
      syncUpdatedTestState(updatedTest);
      setSelectedTest(updatedTest);
      setEvaluateSub({
        ...evaluateSub,
        sub: newSub,
        test: updatedTest,
        sIdx: matchedIdx >= 0 ? matchedIdx : evaluateSub.sIdx,
      });

      setModalType(null);
      setEvalOverrides({});
      setAuditReason("");
      setSysAlert({
        title: "Saved",
        msg: "Marks & Audit Log securely recorded.",
        type: "success",
      });
    } catch {
      setSysAlert({
        title: "Error",
        msg: "Failed to save evaluation.",
        type: "error",
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const toggleIndividualPublish = async (sIdx, currentStatus, subKey) => {
    setIsActionLoading(true);
    try {
      const safeSubmissions = normalizeSubmissionsList(selectedTest?.submissions);
      const matchedIdx = findSubmissionIndexByIdentity(
        safeSubmissions,
        subKey,
        sIdx,
      );
      const targetSub = matchedIdx >= 0 ? safeSubmissions[matchedIdx] : null;
      if (!targetSub) throw new Error("Target submission not found");

      const resolvedSubKey = getSubmissionIdentityKey(
        targetSub,
        matchedIdx.toString(),
      );
      const newStatus = !currentStatus;

      if (!selectedTest.isLocal) {
        const { res, data: errData } = await authFetchJson(
          "/api/exam/submission/publish",
          {
            testId: selectedTest.id,
            studentKey: targetSub.uid || targetSub.studentKey || null,
            subKey: resolvedSubKey,
            isPublished: newStatus,
            isLegacy: !selectedTest.creatorUid,
            legacyKey: selectedTest.dbKey || selectedTest.id,
          },
        );

        if (!res.ok) {
          throw new Error(errData?.message || "API Publish Toggle Failed");
        }
      }

      const { submissions: nextSubs } = replaceSubmissionByIdentity(
        safeSubmissions,
        { ...targetSub, isPublished: newStatus },
        matchedIdx,
      );
      const updatedTest = { ...selectedTest, submissions: nextSubs };
      syncUpdatedTestState(updatedTest);
      setSelectedTest(updatedTest);

      setSysAlert({
        title: newStatus ? "Published" : "Hidden",
        msg: `Result has been ${newStatus ? "published" : "hidden"} for this student.`,
        type: "success",
      });
    } catch (e) {
      console.error("Publish Toggle Error:", e);
      setSysAlert({
        title: "Error",
        msg: e?.message || "Failed to update individual publish status.",
        type: "error",
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const deleteSubmission = (sIdx, subName, subKey) => {
    setSysConfirm({
      title: "Delete Submission?",
      msg: `Are you sure you want to permanently delete the submission for "${subName}"? (Use this to remove Demo/Dummy tests)`,
      action: async () => {
        setIsActionLoading(true);
        try {
          const latestTest = selectedTestRef.current || selectedTest;
          const safeSubmissions = normalizeSubmissionsList(
            latestTest?.submissions,
          );
          const matchedIdx = findSubmissionIndexByIdentity(
            safeSubmissions,
            subKey,
            sIdx,
          );
          const targetSub = matchedIdx >= 0 ? safeSubmissions[matchedIdx] : null;
          if (!targetSub) throw new Error("Target submission not found");

          const resolvedSubKey = getSubmissionIdentityKey(
            targetSub,
            matchedIdx.toString(),
          );

          if (!latestTest.isLocal) {
            const { res, data: errData } = await authFetchJson(
              "/api/exam/submission/delete",
              {
                testId: latestTest.id,
                studentUid: targetSub.uid || targetSub.studentKey || null,
                subKey: resolvedSubKey,
                isLegacy: !latestTest.creatorUid,
                legacyKey: latestTest.dbKey || latestTest.id,
              },
            );

            if (!res.ok) {
              throw new Error(errData?.message || "API Delete Failed");
            }
          }

          const { submissions: safeSubs } = removeSubmissionByIdentity(
            safeSubmissions,
            resolvedSubKey,
            matchedIdx,
          );
          const updatedTest = {
            ...latestTest,
            submissions: safeSubs,
            submissionCount: Math.max(
              0,
              typeof latestTest.submissionCount === "number"
                ? latestTest.submissionCount - 1
                : safeSubs.length,
            ),
          };
          syncUpdatedTestState(updatedTest);
          setSelectedTest(updatedTest);

          setSysAlert({
            title: "Deleted",
            msg: "Submission removed securely.",
            type: "success",
          });
        } catch (e) {
          console.error("Delete Error:", e);
          setSysAlert({
            title: "Error",
            msg: e?.message || "Failed to delete submission.",
            type: "error",
          });
        } finally {
          setIsActionLoading(false);
        }
      },
    });
  };

  const bulkPublishSubmissions = async (items, nextPublished, markReleased = false) => {
    if (!selectedTest || !Array.isArray(items) || items.length === 0) return;
    setIsActionLoading(true);
    try {
      const safeSubmissions = normalizeSubmissionsList(selectedTest.submissions);

      const targets = items.map((item) => ({
        subKey: item.subKey,
        studentKey: item.studentKey,
      }));

      if (!selectedTest.isLocal) {
        const { res, data: err } = await authFetchJson(
          "/api/exam/submission/bulk-publish",
          {
            testId: selectedTest.id,
            legacyKey: selectedTest.dbKey || selectedTest.id,
            code: selectedTest.code,
            isPublished: nextPublished,
            markTestReleased: Boolean(markReleased),
            targets,
          },
        );
        if (!res.ok) {
          throw new Error(err?.message || "Bulk publish request failed");
        }
      }

      const subKeySet = new Set(
        items
          .map((x) => String(x.subKey || x.studentKey || "").trim())
          .filter(Boolean),
      );
      const idxSet = new Set(items.map((x) => x.targetIdx));
      for (let i = 0; i < safeSubmissions.length; i++) {
        const curSub = safeSubmissions[i];
        if (!curSub) continue;
        const curKey = getSubmissionIdentityKey(curSub, "");
        if (
          (subKeySet.size > 0 && subKeySet.has(curKey)) ||
          (subKeySet.size === 0 && idxSet.has(i))
        ) {
          safeSubmissions[i] = { ...curSub, isPublished: nextPublished };
        }
      }

      const updatedTest = {
        ...selectedTest,
        submissions: safeSubmissions,
        ...(markReleased ? { released: nextPublished } : {}),
      };

      syncUpdatedTestState(updatedTest);

      setSelectedTest(updatedTest);
      setSysAlert({
        title: nextPublished ? "Results Published" : "Results Hidden",
        msg: `Updated visibility for ${items.length} candidate paper(s).`,
        type: "success",
      });
    } catch (e) {
      console.error("Bulk Publish Error:", e);
      setSysAlert({
        title: "Bulk Action Failed",
        msg: e?.message || "Could not update selected candidate visibility.",
        type: "error",
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const saveInlineCutoff = async (pMode, pValRaw) => {
    if (!selectedTest) return;
    const mode = pMode || "none";
    const num = mode === "none" ? null : Number(pValRaw);
    if (mode !== "none") {
      if (
        pValRaw === "" ||
        pValRaw === null ||
        pValRaw === undefined ||
        !Number.isFinite(num)
      ) {
        setSysAlert({
          title: "Invalid Cutoff",
          msg: "Enter a numeric passing cutoff or switch Cutoff to Off.",
          type: "warning",
        });
        return;
      }
      if (mode === "percent" && (num < 0 || num > 100)) {
        setSysAlert({
          title: "Invalid Cutoff %",
          msg: "Passing percentage must be between 0% and 100%.",
          type: "warning",
        });
        return;
      }
    }

    setIsActionLoading(true);
    try {
      const settingsPatch = {
        passingMode: mode,
        passingValue: mode === "none" ? null : Number(num.toFixed(2)),
      };
      await updateTestGlobal(
        { ...selectedTest, ...settingsPatch },
        { patchSettings: settingsPatch },
      );
      setSysAlert({
        title: mode === "none" ? "Cutoff Disabled" : "Cutoff Saved",
        msg:
          mode === "none"
            ? "Qualification pass/fail labels are now hidden for this exam."
            : `Updated passing threshold to ${settingsPatch.passingValue}${mode === "percent" ? "%" : " marks"}.`,
        type: "success",
      });
    } catch {
      setSysAlert({
        title: "Error",
        msg: "Could not save qualification cutoff.",
        type: "error",
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const regradeAllFromLedger = () => {
    if (!selectedTest) return;
    const safeSubs = normalizeSubmissionsList(selectedTest.submissions);

    if (safeSubs.length === 0) {
      setSysAlert({
        title: "Nothing to Regrade",
        msg: "There are no candidate submissions recorded yet.",
        type: "warning",
      });
      return;
    }

    setSysConfirm({
      title: "Recalculate All Scores?",
      msg: `Re-evaluate all ${safeSubs.length} submission(s) against the current Answer Key and negative marking rules?`,
      tone: "amber",
      confirmLabel: "Recalculate All",
      action: async () => {
        setIsActionLoading(true);
        try {
          const latestTest = selectedTestRef.current || selectedTest;
          const latestSafeSubs = normalizeSubmissionsList(
            latestTest?.submissions,
          );
          const regradedSubs = regradeSubmissionsBatch({
            testMeta: latestTest,
            questions: latestTest.questions || [],
            submissions: latestSafeSubs,
          });
          await persistRegradeBatches(latestTest, regradedSubs);
          const updatedTest = { ...latestTest, submissions: regradedSubs };
          syncUpdatedTestState(updatedTest);
          setSelectedTest(updatedTest);
          setSysAlert({
            title: "Re-grading Complete",
            msg: `Successfully recalculated ${regradedSubs.length} candidate score(s).`,
            type: "success",
          });
        } catch (e) {
          console.error("Ledger Regrade Error:", e);
          setSysAlert({
            title: "Regrade Error",
            msg: e?.message || "Failed to recalculate submissions.",
            type: "error",
          });
        } finally {
          setIsActionLoading(false);
        }
      },
    });
  };

  const evalCandidates = normalizeSubmissionsList(selectedTest?.submissions);

  const switchEvalCandidate = (nextIdx) => {
    const target = evalCandidates[nextIdx];
    if (!target || !selectedTest) return;
    setEvaluateSub({ sub: target, test: selectedTest, sIdx: nextIdx });
    setEvalOverrides({});
    setAuditReason("");
    setEvalFilter("all");
    if (typeof window !== "undefined") window.scrollTo(0, 0);
  };

  const handleNavigateEvalCandidate = (delta) => {
    if (!evaluateSub) return;
    const nextIdx = (evaluateSub.sIdx || 0) + delta;
    if (nextIdx < 0 || nextIdx >= evalCandidates.length) return;
    if (Object.keys(evalOverrides).length > 0) {
      setSysConfirm({
        title: "Discard Unsaved Marks?",
        msg: "You have unsaved manual grade overrides for this candidate. Switch anyway?",
        tone: "amber",
        confirmLabel: "Switch Candidate",
        action: () => switchEvalCandidate(nextIdx),
      });
      return;
    }
    switchEvalCandidate(nextIdx);
  };

  const handleEvalOverrideChange = (qIdx, val) => {
    setEvalOverrides((prev) => {
      const next = { ...prev };
      if (val === undefined) {
        delete next[qIdx];
      } else {
        next[qIdx] = val;
      }
      return next;
    });
  };

  return (
    <>
      {evaluateSub ? (
        <EvaluationStudioView
          evaluateSub={evaluateSub}
          evalOverrides={evalOverrides}
          evalFilter={evalFilter}
          evalSectionFilter={evalSectionFilter}
          auditReason={auditReason}
          modalType={modalType}
          isActionLoading={isActionLoading}
          totalCandidates={evalCandidates.length}
          canPrevCandidate={(evaluateSub.sIdx || 0) > 0}
          canNextCandidate={(evaluateSub.sIdx || 0) < evalCandidates.length - 1}
          onBack={() => {
            try {
              sessionStorage.removeItem("examitop_evalSubIdx");
            } catch {}
            setEvaluateSub(null);
            setEvalOverrides({});
            setAuditReason("");
            setEvalSectionFilter("all_sections");
            if (typeof window !== "undefined") window.scrollTo(0, 0);
          }}
          onNavigateCandidate={handleNavigateEvalCandidate}
          onChangeEvalFilter={(f) => setEvalFilter(f)}
          onChangeEvalSection={(sec) => setEvalSectionFilter(sec)}
          onOverrideChange={handleEvalOverrideChange}
          onDiscardOverrides={() => setEvalOverrides({})}
          onOpenAuditModal={() => setModalType("audit")}
          onCloseAuditModal={() => setModalType(null)}
          onAuditReasonChange={setAuditReason}
          onSaveEvaluation={saveEvaluation}
        />
      ) : selectedTest ? (
        // ==========================================
        // VIEW 2: TEST DASHBOARD (Matte Canvas + Layered Studios)
        // ==========================================
        <div className="min-h-screen w-full bg-[#EAEFF5] text-[#0F172A]">
          <div className="w-full max-w-[1360px] mx-auto px-3.5 sm:px-6 md:px-8 py-4 sm:py-6 pb-24 sm:pb-12">
            {/* Top Navigation Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-4 sm:mb-5">
              <button
                type="button"
                className="group flex w-fit items-center gap-2 px-3.5 py-2 bg-[#FCFDFE] hover:bg-white text-slate-700 hover:text-slate-950 font-bold rounded-xl border border-[#CBD5E1] shadow-2xs transition-all active:scale-95 text-xs sm:text-sm cursor-pointer"
                onClick={handleBackToVault}
              >
                <i className="ti ti-arrow-left text-base text-slate-400 group-hover:text-[#185FA5] group-hover:-translate-x-0.5 transition-all"></i>
                <span>Back to Vault</span>
              </button>

              {/* Desktop Segmented Navigation */}
              <div className="hidden md:flex bg-[#DFE6EF] p-1 rounded-xl border border-[#CBD5E1] w-fit shadow-inner">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("overview");
                    setModalType(null);
                  }}
                  className={`relative flex items-center gap-2 px-5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                    activeTab === "overview"
                      ? "text-[#185FA5] font-black"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {activeTab === "overview" && (
                    <motion.span
                      layoutId="examinerDesktopTabs"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 bg-[#FCFDFE] rounded-lg border border-[#CBD5E1] shadow-2xs"
                    />
                  )}
                  <i className="ti ti-dashboard text-base relative z-10"></i>
                  <span className="relative z-10">Overview</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("subs");
                    setModalType(null);
                  }}
                  className={`relative flex items-center gap-2 px-5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                    activeTab === "subs"
                      ? "text-[#185FA5] font-black"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {activeTab === "subs" && (
                    <motion.span
                      layoutId="examinerDesktopTabs"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 bg-[#FCFDFE] rounded-lg border border-[#CBD5E1] shadow-2xs"
                    />
                  )}
                  <i className="ti ti-users text-base relative z-10"></i>
                  <span className="relative z-10">Subs</span>
                  <span
                    className={`relative z-10 px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                      activeTab === "subs"
                        ? "bg-[#E8F1FA] text-[#185FA5]"
                        : "bg-white/80 text-slate-600"
                    }`}
                  >
                    {selectedTest.submissionCount !== undefined
                      ? selectedTest.submissionCount
                      : Array.isArray(selectedTest.submissions)
                        ? selectedTest.submissions.filter(Boolean).length
                        : selectedTest.submissions
                          ? Object.keys(selectedTest.submissions).length
                          : 0}
                  </span>
                </button>
              </div>
            </div>

            {/* Executive Test Command Header */}
            {!modalType && (
              <TestCommandHeader
                key={selectedTest.id}
                selectedTest={selectedTest}
                nowTick={nowTick}
                liveCount={liveCount}
                liveCandidates={liveCandidates}
                isRefreshingLive={isRefreshingLive}
                onRefreshLive={() =>
                  fetchLiveTelemetryRef.current?.({ forceServer: true })
                }
                copiedCodeId={copiedCodeId}
                copiedLinkId={copiedLinkId}
                onCopyCode={handleCopyTestCode}
                onCopyLink={handleCopyJoinLink}
                onOpenProjector={() => setShowProjectorModal(true)}
                onToggleStatus={() => toggleTestStatus(selectedTest)}
              />
            )}

            {/* Overview Tab + Sub-Studios */}
            {activeTab === "overview" &&
              (modalType === "editSettings" ? (
                <ExamSettingsStudio
                  selectedTest={selectedTest}
                  editSettingsData={editSettingsData}
                  setEditSettingsData={setEditSettingsData}
                  isActionLoading={isActionLoading}
                  onSave={saveTestSettings}
                  onCancel={() => setModalType(null)}
                />
              ) : modalType === "analytics" ? (
                <ClassAnalyticsStudio
                  selectedTest={selectedTest}
                  onExportCsv={exportToCSV}
                  onViewAllSubs={() => {
                    setActiveTab("subs");
                    setModalType(null);
                  }}
                  onClose={() => setModalType(null)}
                />
              ) : modalType === "editKey" ? (
                <AnswerKeyStudio
                  selectedTest={selectedTest}
                  tempQuestions={tempQuestions}
                  isActionLoading={isActionLoading}
                  isSubsLoading={isSubsLoading}
                  onRekeyChange={handleRekeyChange}
                  onSave={saveNewKeyAndReevaluate}
                  onCancel={() => setModalType(null)}
                />
              ) : (
                <ExaminerOverviewView
                  selectedTest={selectedTest}
                  copiedLinkId={copiedLinkId}
                  onStartDemo={() => autoJoinLocalTest(selectedTest.code)}
                  onOpenEditKey={openEditKey}
                  onOpenAnalytics={() => setModalType("analytics")}
                  onPrintPaper={() => printTestPaper(selectedTest)}
                  onPublishResults={() => publishResults(selectedTest)}
                  onCopyLink={handleCopyJoinLink}
                  onShareTest={shareTest}
                  onOpenProjector={() => setShowProjectorModal(true)}
                  onOpenEditSettings={openEditSettings}
                  onTriggerDelete={() => triggerDelete(selectedTest)}
                />
              ))}

            {/* Smartboard / Projector Modal */}
            {showProjectorModal && (
              <ProjectorSmartboardModal
                selectedTest={selectedTest}
                copiedCodeId={copiedCodeId}
                copiedLinkId={copiedLinkId}
                onCopyCode={handleCopyTestCode}
                onCopyLink={handleCopyJoinLink}
                onClose={() => setShowProjectorModal(false)}
              />
            )}

            {/* 3. Submissions Ledger View */}
            {activeTab === "subs" && (
              <SubmissionsLedgerView
                selectedTest={selectedTest}
                nowTick={nowTick}
                isSubsLoading={isSubsLoading}
                isActionLoading={isActionLoading}
                searchQuery={searchQuery}
                subsStatusFilter={subsStatusFilter}
                subsVisibleCount={subsVisibleCount}
                currentUser={currentUser}
                userRole={userRole}
                onSearchChange={(val) => {
                  setSearchQuery(val);
                  setSubsVisibleCount(25);
                }}
                onStatusFilterChange={(tab) => {
                  setSubsStatusFilter(tab);
                  setSubsVisibleCount(25);
                }}
                onShowMore={(reset) =>
                  setSubsVisibleCount((prev) => (reset ? 25 : prev + 25))
                }
                onEvaluate={(sub, targetIdx, subKey) => {
                  if (typeof window !== "undefined") window.scrollTo(0, 0);
                  const normalizedSubs = normalizeSubmissionsList(
                    selectedTest?.submissions,
                  );
                  const matchedIdx = findSubmissionIndexByIdentity(
                    normalizedSubs,
                    subKey || getSubmissionIdentityKey(sub, ""),
                    targetIdx,
                  );
                  const targetSub =
                    matchedIdx >= 0 ? normalizedSubs[matchedIdx] : sub;
                  setEvaluateSub({
                    sub: targetSub,
                    test: selectedTest,
                    sIdx: matchedIdx >= 0 ? matchedIdx : targetIdx,
                  });
                  setEvalFilter("all");
                }}
                onToggleIndividualPublish={toggleIndividualPublish}
                onBulkPublish={bulkPublishSubmissions}
                onDeleteSubmission={deleteSubmission}
                onToggleRankPublish={() => toggleRankPublish(selectedTest)}
                onExportCsv={(customSubs) => exportToCSV(selectedTest, customSubs)}
                onOpenAnalytics={() => {
                  if (typeof window !== "undefined") window.scrollTo(0, 0);
                  setActiveTab("overview");
                  setModalType("analytics");
                }}
                onOpenEditKey={() => {
                  setActiveTab("overview");
                  openEditKey();
                }}
                onRegradeAll={regradeAllFromLedger}
                onSaveCutoff={saveInlineCutoff}
                onStartDemo={() => autoJoinLocalTest(selectedTest.code)}
              />
            )}

          </div>

          {/* Mobile App-Like Bottom Navigation Dock */}
          <div className="md:hidden fixed bottom-3 inset-x-3 z-[85]">
            <div className="bg-[#FCFDFE]/95 backdrop-blur-md border border-[#CBD5E1] rounded-2xl shadow-[0_12px_32px_-8px_rgba(15,23,42,0.22)] p-1 grid grid-cols-5 gap-1">
              {[
                {
                  id: "overview",
                  label: "Overview",
                  icon: "ti-dashboard",
                  active: activeTab === "overview" && !modalType,
                  onClick: () => {
                    setActiveTab("overview");
                    setModalType(null);
                  },
                },
                {
                  id: "subs",
                  label: "Subs",
                  icon: "ti-users",
                  active: activeTab === "subs",
                  onClick: () => {
                    setActiveTab("subs");
                    setModalType(null);
                  },
                },
                {
                  id: "analytics",
                  label: "Analytics",
                  icon: "ti-chart-donut-2",
                  active: activeTab === "overview" && modalType === "analytics",
                  onClick: () => {
                    setActiveTab("overview");
                    setModalType("analytics");
                  },
                },
                {
                  id: "key",
                  label: "Key",
                  icon: "ti-key",
                  active: activeTab === "overview" && modalType === "editKey",
                  onClick: () => {
                    setActiveTab("overview");
                    openEditKey();
                  },
                },
                {
                  id: "settings",
                  label: "Settings",
                  icon: "ti-settings",
                  active: activeTab === "overview" && modalType === "editSettings",
                  onClick: () => {
                    setActiveTab("overview");
                    openEditSettings();
                  },
                },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className={`relative py-2 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-black transition-colors cursor-pointer touch-manipulation ${
                    item.active ? "text-[#185FA5]" : "text-slate-500"
                  }`}
                >
                  {item.active && (
                    <motion.span
                      layoutId="examinerMobileBottomDock"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 bg-[#E8F1FA] rounded-xl border border-[#B6D2EE]"
                    />
                  )}
                  <i className={`ti ${item.icon} text-base relative z-10`} />
                  <span className="relative z-10 truncate max-w-full">
                    {item.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <ExaminerVaultView
          myTests={myTests}
          followerCount={followerCount}
          nowTick={nowTick}
          vaultSearchQuery={vaultSearchQuery}
          vaultStatusTab={vaultStatusTab}
          sortBy={sortBy}
          visibleCount={visibleCount}
          copiedCodeId={copiedCodeId}
          copiedLinkId={copiedLinkId}
          searchRef={searchRef}
          onSearchChange={(val) => {
            setVaultSearchQuery(val);
            setVisibleCount(8);
          }}
          onStatusTabChange={(tab) => {
            setVaultStatusTab(tab);
            setVisibleCount(8);
          }}
          onSortChange={setSortBy}
          onLoadMore={(e) => {
            if (e) e.stopPropagation();
            setVisibleCount((prev) => prev + 8);
          }}
          onResetFilters={() => {
            setVaultSearchQuery("");
            setVaultStatusTab("all");
          }}
          onSelectTest={setSelectedTest}
          onCopyCode={handleCopyTestCode}
          onCopyLink={handleCopyJoinLink}
          onCreateTest={() => router.push("/create")}
        />
      )}

      {/* ROOT LEVEL SYSTEM POPUPS */}

      {undoData && (
        <div className="fixed bottom-24 md:bottom-6 right-4 sm:right-6 z-[9999] bg-[#0F172A] text-white px-4 py-3 rounded-2xl border border-slate-700/80 shadow-[0_18px_40px_-10px_rgba(15,23,42,0.5)] flex items-center gap-3.5 animate-[slideUp_0.25s_ease]">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
            <span className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center">
              <i className="ti ti-trash text-sm"></i>
            </span>
            <span>Test moved to trash</span>
          </div>
          <button
            type="button"
            onClick={handleUndo}
            className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs tracking-wide transition-all active:scale-95 cursor-pointer"
          >
            UNDO
          </button>
        </div>
      )}

      {/* System Alert Modal (Crisp Layered Scrim & Ceramic Surface) */}
      {sysAlert && (
        <div
          onClick={() => setSysAlert(null)}
          className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FCFDFE] w-full max-w-sm rounded-3xl overflow-hidden shadow-[0_24px_60px_-15px_rgba(15,23,42,0.35)] border border-[#CBD5E1] text-center animate-[popIn_0.25s_cubic-bezier(0.16,1,0.3,1)]"
          >
            <div
              className={`h-1.5 w-full ${
                sysAlert.type === "success"
                  ? "bg-emerald-500"
                  : sysAlert.type === "error"
                    ? "bg-rose-500"
                    : "bg-amber-500"
              }`}
            />
            <div className="p-6 sm:p-7">
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center text-2xl mx-auto mb-4 border shadow-2xs ${
                  sysAlert.type === "success"
                    ? "bg-emerald-50 text-emerald-600 border-emerald-200"
                    : sysAlert.type === "error"
                      ? "bg-rose-50 text-rose-600 border-rose-200"
                      : "bg-amber-50 text-amber-600 border-amber-200"
                }`}
              >
                <i
                  className={`ti ${
                    sysAlert.type === "success"
                      ? "ti-check"
                      : sysAlert.type === "error"
                        ? "ti-x"
                        : "ti-alert-triangle"
                  }`}
                ></i>
              </div>
              <h3 className="text-lg font-black text-slate-900 mb-1.5 tracking-tight">
                {sysAlert.title}
              </h3>
              <p className="text-xs sm:text-sm font-semibold text-slate-600 mb-6 leading-relaxed">
                {sysAlert.msg}
              </p>
              <button
                type="button"
                onClick={() => setSysAlert(null)}
                className="w-full py-3 bg-[#185FA5] hover:bg-[#144E8A] text-white font-extrabold text-sm rounded-xl shadow-md shadow-[#185FA5]/20 transition-all active:scale-95 cursor-pointer"
              >
                Okay, Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {/* System Confirm Modal (Situation-Fit Tone & Crisp Scrim) */}
      {sysConfirm && (
        <div
          onClick={() => !isActionLoading && setSysConfirm(null)}
          className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FCFDFE] w-full max-w-sm rounded-3xl overflow-hidden shadow-[0_24px_60px_-15px_rgba(15,23,42,0.35)] border border-[#CBD5E1] text-center animate-[popIn_0.25s_cubic-bezier(0.16,1,0.3,1)]"
          >
            <div
              className={`h-1.5 w-full ${
                sysConfirm.tone === "amber"
                  ? "bg-amber-500"
                  : sysConfirm.tone === "blue"
                    ? "bg-[#185FA5]"
                    : "bg-rose-500"
              }`}
            />
            <div className="p-6 sm:p-7">
              <div
                className={`w-14 h-14 rounded-2xl border flex items-center justify-center text-2xl mx-auto mb-4 shadow-2xs ${
                  sysConfirm.tone === "amber"
                    ? "bg-amber-50 text-amber-600 border-amber-200"
                    : sysConfirm.tone === "blue"
                      ? "bg-[#E8F1FA] text-[#185FA5] border-[#B6D2EE]"
                      : "bg-rose-50 text-rose-600 border-rose-200"
                }`}
              >
                <i
                  className={`ti ${
                    sysConfirm.tone === "amber"
                      ? "ti-refresh"
                      : sysConfirm.tone === "blue"
                        ? "ti-info-circle"
                        : "ti-alert-circle"
                  }`}
                ></i>
              </div>
              <h3 className="text-lg font-black text-slate-900 mb-1.5 tracking-tight">
                {sysConfirm.title}
              </h3>
              <p className="text-xs sm:text-sm font-semibold text-slate-600 mb-6 leading-relaxed">
                {sysConfirm.msg}
              </p>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  className="flex-1 py-3 bg-[#EFF3F8] hover:bg-slate-200/80 text-slate-700 font-bold text-sm rounded-xl border border-[#CBD5E1] transition-all active:scale-95 cursor-pointer"
                  onClick={() => setSysConfirm(null)}
                  disabled={isActionLoading}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={`flex-1 py-3 text-white font-extrabold text-sm rounded-xl shadow-md transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer ${
                    sysConfirm.tone === "amber"
                      ? "bg-amber-600 hover:bg-amber-700 shadow-amber-600/20"
                      : sysConfirm.tone === "blue"
                        ? "bg-[#185FA5] hover:bg-[#144E8A] shadow-[#185FA5]/20"
                        : "bg-rose-600 hover:bg-rose-700 shadow-rose-600/20"
                  }`}
                  onClick={() => {
                    sysConfirm.action();
                    setSysConfirm(null);
                  }}
                  disabled={isActionLoading}
                >
                  {isActionLoading ? (
                    <>
                      <i className="ti ti-loader animate-spin text-lg"></i>{" "}
                      Processing...
                    </>
                  ) : (
                    sysConfirm.confirmLabel || "Yes, Proceed"
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showScrollTop && (
        <button
          type="button"
          onClick={scrollToTop}
          title="Back to Top"
          className="fixed bottom-20 md:bottom-6 right-5 z-[9998] w-11 h-11 rounded-full bg-[#185FA5] hover:bg-[#144E8A] text-white shadow-[0_10px_25px_rgba(24,95,165,0.35)] flex items-center justify-center transition-all hover:-translate-y-1 cursor-pointer active:scale-95"
        >
          <i className="ti ti-arrow-up text-xl"></i>
        </button>
      )}
    </>
  );
}
