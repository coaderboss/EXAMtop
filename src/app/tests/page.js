// src/app/tests/page.js
"use client";
import { useState, useEffect, useRef, useMemo, memo } from "react"; //   FIX: memo and useMemo import kiya
import { useAuth } from "../../context/AuthContext";
import { useData } from "../../context/DataContext";
import { useRouter } from "next/navigation";
import { database, auth } from "../../lib/firebase";
import { ref, set, update, remove, get, onValue } from "firebase/database";
import FigureRenderer from "../../components/FigureRenderer";
import SmilesViewer from "../../components/SmilesViewer";
import { sanitizeSvg } from "../../lib/sanitizeSvg";
import { motion, AnimatePresence } from "framer-motion";
import {
  beginSync,
  endSync,
  readRouteUiState,
  writeRouteUiState,
  useSilentRefreshHandler,
} from "../../lib/silentCache";

// THE MASTER FIX: MathJax React Re-render Protector
const StaticMath = memo(({ html, isBlock, style, className }) => {
  if (isBlock)
    return (
      <div
        className={className}
        style={style}
        dangerouslySetInnerHTML={{ __html: html || "" }}
      />
    );
  return (
    <span
      className={className}
      style={style}
      dangerouslySetInnerHTML={{ __html: html || "" }}
    />
  );
});

export default function ManageTests() {
  const { currentUser, userRole, loading: authLoading } = useAuth();
  const { tests, setTests, loadingData, fetchMyTests } = useData();
  const router = useRouter();

  // --- NEW: Local Offline State ---
  const [localTests, setLocalTests] = useState([]);
  const [isOffline, setIsOffline] = useState(false);
  const [isMounted, setIsMounted] = useState(false);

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

  // Subject Badge Helper for Vault
  const getVaultSubjectBadge = (subject) => {
    const s = (subject || "").toLowerCase();
    if (s.includes("phys")) return { bg: "bg-blue-50 text-blue-700 border-blue-200/80", icon: "ti ti-atom-2" };
    if (s.includes("chem")) return { bg: "bg-emerald-50 text-emerald-700 border-emerald-200/80", icon: "ti ti-flask" };
    if (s.includes("math")) return { bg: "bg-purple-50 text-purple-700 border-purple-200/80", icon: "ti ti-math-symbols" };
    if (s.includes("bio")) return { bg: "bg-teal-50 text-teal-700 border-teal-200/80", icon: "ti ti-dna" };
    if (s.includes("java") || s.includes("network") || s.includes("code") || s.includes("comp") || s.includes("tech")) {
      return { bg: "bg-sky-50 text-sky-700 border-sky-200/80", icon: "ti ti-terminal-2" };
    }
    return { bg: "bg-slate-50 text-slate-700 border-slate-200/80", icon: "ti ti-book" };
  };

  const handleCopyTestCode = (e, code, testId) => {
    e.stopPropagation();
    if (!code) return;
    navigator.clipboard.writeText(code);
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
    navigator.clipboard.writeText(link);
    setCopiedLinkId(testId || code);
    setTimeout(() => setCopiedLinkId(null), 1800);
  };

  // --- MODALS & SUB-VIEWS ---
  const [modalType, setModalType] = useState(null); // 'analytics' | 'editKey' | 'audit'
  const [editSettingsData, setEditSettingsData] = useState({});
  const [evaluateSub, setEvaluateSub] = useState(null); // Manual evaluation screen

  // --- EDIT KEY & EVALUATION STATE ---
  const [tempQuestions, setTempQuestions] = useState([]);
  const [evalOverrides, setEvalOverrides] = useState({});
  const [auditReason, setAuditReason] = useState("");
  const [evalFilter, setEvalFilter] = useState("all");
  const [evalSectionFilter, setEvalSectionFilter] = useState("all_sections"); // NAYA: Examiner Section Filter
  const [followerCount, setFollowerCount] = useState(0);
  const [isEvalMathReady, setIsEvalMathReady] = useState(true);
  const [liveCount, setLiveCount] = useState(0);
  const [isActionLoading, setIsActionLoading] = useState(false);

  // --- SYSTEM POPUP STATES ---
  const [sysAlert, setSysAlert] = useState(null); // { title, msg, type }
  const [sysConfirm, setSysConfirm] = useState(null); // { title, msg, action }
  const [showScrollTop, setShowScrollTop] = useState(false);
  const baseTests = useMemo(() => {
    return isOffline ? localTests : [...(tests || []), ...localTests];
  }, [isOffline, localTests, tests]);

  const changeEvalStatus = (newFilter) => {
    if (newFilter !== evalFilter) setEvalFilter(newFilter);
  };

  const changeEvalSection = (newSec) => {
    if (newSec !== evalSectionFilter) setEvalSectionFilter(newSec);
  };

  //  FIX: Press '/' to focus Search Bar automatically
  useEffect(() => {
    const handleSlashKey = (e) => {
      // FIX: Agar koi popup khula hai toh search bar focus mat karo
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
  }, [searchRef, modalType, sysAlert, sysConfirm]);

  const hasRestoredSession = useRef(false);

  // 1. RESTORE SESSION ONCE ON INITIAL MOUNT / WHEN TESTS ARRIVE
  useEffect(() => {
    if (!isMounted || hasRestoredSession.current || baseTests.length === 0) return;

    const savedTestId = sessionStorage.getItem("examitop_activeTestId");
    if (!savedTestId) {
      hasRestoredSession.current = true;
      return;
    }

    const t = baseTests.find((x) => x.id === savedTestId);
    if (t) {
      hasRestoredSession.current = true;
      setSelectedTest(t);
      const savedTab = sessionStorage.getItem("examitop_activeTab");
      if (savedTab) setActiveTab(savedTab);

      const savedEvalIdx = sessionStorage.getItem("examitop_evalSubIdx");
      if (savedEvalIdx && savedEvalIdx !== "null" && t.submissions) {
        setEvaluateSub({
          sub: t.submissions[parseInt(savedEvalIdx)],
          test: t,
          sIdx: parseInt(savedEvalIdx),
        });
      }
    }
  }, [isMounted, baseTests]);

  // 2. SYNC ACTIVE SESSION STATE
  useEffect(() => {
    if (selectedTest) {
      sessionStorage.setItem("examitop_activeTestId", selectedTest.id);
    } else {
      sessionStorage.removeItem("examitop_activeTestId");
    }

    sessionStorage.setItem("examitop_activeTab", activeTab);

    if (evaluateSub) {
      sessionStorage.setItem("examitop_evalSubIdx", evaluateSub.sIdx);
    } else {
      sessionStorage.removeItem("examitop_evalSubIdx");
    }
  }, [selectedTest, activeTab, evaluateSub]);

  // SAFE BACK HANDLER (Zero Bounce & Instant Return to Tests List)
  const handleBackToVault = () => {
    try {
      sessionStorage.removeItem("examitop_activeTestId");
      sessionStorage.removeItem("examitop_activeTab");
      sessionStorage.removeItem("examitop_evalSubIdx");
    } catch (e) {
      /* silent */
    }
    setSelectedTest(null);
    setActiveTab("overview");
    setEvaluateSub(null);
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
        setLocalTests(
          JSON.parse(localStorage.getItem("examitop_offline_tests") || "[]"),
        );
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

  //  THE FIX 1: Sirf apne tests fetch karo (With Anti-Flicker SWR Logic)
  useEffect(() => {
    if (
      isMounted &&
      !isOffline &&
      currentUser?.uid &&
      (userRole === "examiner" || userRole === "admin")
    ) {
      if (tests.length > 0) {
        Promise.resolve().then(() => setIsInitialLoad(false));
      }
      fetchMyTests(currentUser.uid).finally(() => setIsInitialLoad(false));
    } else if (isMounted) {
      Promise.resolve().then(() => setIsInitialLoad(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  // RESET SUBS PAGINATION & LOADING ON TEST SWITCH
  useEffect(() => {
    setSubsVisibleCount(25);
    setIsSubsLoading(false);
  }, [selectedTest?.id]);

  // 1. SAFE QUESTIONS FETCHER (Lightweight & On Test Selection)
  useEffect(() => {
    if (
      !selectedTest ||
      selectedTest.isLocal ||
      selectedTest.isQuestionsLoaded ||
      (selectedTest.questions && selectedTest.questions.length > 0)
    ) {
      return;
    }

    let isCancelled = false;
    const fetchQuestions = async () => {
      try {
        let questions = [];
        try {
          const qSnap = await get(
            ref(database, `test_questions/${selectedTest.id}`),
          );
          if (qSnap.exists()) {
            questions = qSnap.val().questions || [];
          }
        } catch (e) {
          console.warn("Could not read test_questions, fallback applied.");
        }

        if (isCancelled) return;
        setSelectedTest((prev) => {
          if (!prev || prev.id !== selectedTest.id) return prev;
          return {
            ...prev,
            questions: questions.length > 0 ? questions : prev.questions || [],
            isQuestionsLoaded: true,
          };
        });
      } catch (err) {
        console.error("Critical questions fetch error:", err);
      }
    };

    fetchQuestions();
    return () => {
      isCancelled = true;
    };
  }, [selectedTest?.id]);

  // 2. ON-DEMAND SUBMISSIONS FETCHER (Deferred until Subs Tab / Analytics / EditKey / Evaluation)
  useEffect(() => {
    if (!selectedTest || selectedTest.isLocal || selectedTest.isSubsLoaded) {
      return;
    }

    const needSubmissions =
      activeTab === "subs" ||
      modalType === "analytics" ||
      modalType === "editKey" ||
      Boolean(evaluateSub);

    if (!needSubmissions) return;

    let isCancelled = false;
    const fetchSubmissions = async () => {
      setIsSubsLoading(true);
      try {
        let fetchedSubs = [];

        // 1. Fetch Submissions with "Try/Catch" Shield
        try {
          const sSnap = await get(
            ref(database, `test_submissions/${selectedTest.id}`),
          );
          if (sSnap.exists() && sSnap.val().submissions) {
            const subData = sSnap.val().submissions;
            fetchedSubs = Object.keys(subData)
              .map((k) => ({ ...subData[k], fbKey: k }))
              .filter(Boolean);
          }
        } catch (err) {
          console.warn(
            "Permission denied for test_submissions. Expected for legacy tests.",
          );
        }

        // 2. GOD-MODE DATA RECOVERY: If new architecture submissions are empty, recover trapped legacy data!
        const isLegacyCandidate =
          !selectedTest.creatorUid || Boolean(selectedTest.dbKey);

        let recoveredQuestions = null;
        if (fetchedSubs.length === 0 && isLegacyCandidate) {
          try {
            const token = auth.currentUser
              ? await auth.currentUser.getIdToken(true)
              : "";

            const recRes = await fetch("/api/exam/legacy/recover", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                testId: selectedTest.id,
                legacyKey: selectedTest.dbKey || selectedTest.id,
              }),
            });

            if (recRes.ok) {
              const recData = await recRes.json();
              if (recData.success) {
                if (
                  Array.isArray(recData.submissions) &&
                  recData.submissions.length > 0
                ) {
                  fetchedSubs = recData.submissions;
                }
                if (
                  Array.isArray(recData.questions) &&
                  recData.questions.length > 0
                ) {
                  recoveredQuestions = recData.questions;
                }
              }
            }
          } catch (recErr) {
            console.warn("Legacy recovery fetch error:", recErr);
          }
        }

        // 3. Fallback to local selectedTest.submissions if still empty
        if (fetchedSubs.length === 0 && selectedTest.submissions) {
          if (Array.isArray(selectedTest.submissions)) {
            fetchedSubs = selectedTest.submissions
              .map((sub, idx) =>
                sub
                  ? {
                      ...sub,
                      fbKey: sub.fbKey || sub.studentKey || idx.toString(),
                    }
                  : null,
              )
              .filter(Boolean);
          } else {
            fetchedSubs = Object.entries(selectedTest.submissions)
              .map(([k, v]) => (v ? { ...v, fbKey: k } : null))
              .filter(Boolean);
          }
        }

        if (isCancelled) return;
        setSelectedTest((prev) => {
          if (!prev || prev.id !== selectedTest.id) return prev;
          const updated = {
            ...prev,
            submissions: fetchedSubs,
            isSubsLoaded: true,
            isHeavyLoaded: true,
          };
          if (
            recoveredQuestions &&
            (!prev.questions || prev.questions.length === 0)
          ) {
            updated.questions = recoveredQuestions;
            updated.isQuestionsLoaded = true;
          }
          return updated;
        });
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
    selectedTest?.id,
    selectedTest?.isSubsLoaded,
    activeTab,
    modalType,
    Boolean(evaluateSub),
  ]);

  // 2. MathJax Auto-Renderer (ULTIMATE BULLETPROOF FIX WITH FADE-IN)
  useEffect(() => {
    let isSubscribed = true;

    const renderMath = () => {
      if (!isSubscribed) return;
      if (typeof window !== "undefined" && window.MathJax) {
        try {
          if (typeof window.MathJax.typesetClear === "function") {
            window.MathJax.typesetClear();
          }
          if (typeof window.MathJax.typesetPromise === "function") {
            // Promise ke resolve hone ke baad parda uthao
            window.MathJax.typesetPromise()
              .then(() => {
                if (isSubscribed) setIsEvalMathReady(true);
              })
              .catch((err) => {
                console.log("MathJax Error:", err);
                if (isSubscribed) setIsEvalMathReady(true); // Fallback
              });
          } else if (typeof window.MathJax.typeset === "function") {
            window.MathJax.typeset();
            setIsEvalMathReady(true);
          }
        } catch (err) {
          console.error("MathJax Error:", err);
          setIsEvalMathReady(true);
        }
      } else {
        setIsEvalMathReady(true);
      }
    };

    // React ko DOM render karne ka time do, fir MathJax chalao
    const timer1 = setTimeout(() => {
      requestAnimationFrame(renderMath);
    }, 50);

    return () => {
      isSubscribed = false;
      clearTimeout(timer1);
    };
  }, [
    selectedTest,
    evaluateSub,
    evalFilter,
    evalSectionFilter,
    modalType,
    activeTab,
  ]);

  useEffect(() => {
    // 🛡️ SCALE FIX: Replace monolithic onValue socket storm with lightweight interval polling
    if (!selectedTest?.id || isOffline) return;

    let isSubscribed = true;
    const fetchLiveCount = async () => {
      try {
        const snap = await get(
          ref(database, `live_sessions/${selectedTest.id}`),
        );
        if (isSubscribed) {
          setLiveCount(snap.exists() ? Object.keys(snap.val()).length : 0);
        }
      } catch (e) {
        /* silent fail */
      }
    };

    fetchLiveCount(); // Initial fetch
    const interval = setInterval(fetchLiveCount, 15000); // Poll every 15 seconds

    return () => {
      isSubscribed = false;
      clearInterval(interval);
    };
  }, [selectedTest?.id, isOffline]);

  // Fetch Followers Count on Mount (OPTIMIZED & SECURE)
  useEffect(() => {
    if (currentUser?.uid && (userRole === "examiner" || userRole === "admin")) {
      const fetchFollowers = async () => {
        try {
          // 🛡️ PII LEAK FIXED: Direct read from educator's profile, no full DB download!
          const snap = await get(ref(database, `users/${currentUser.uid}`));
          if (snap.exists()) {
            const data = snap.val();
            setFollowerCount(data.followerCount || 0);
          }
        } catch (e) {
          console.error("Error fetching followers", e);
        }
      };
      fetchFollowers();
    }
  }, [currentUser, userRole]);

  useSilentRefreshHandler("vault_page_silent_sync", async () => {
    if (isOffline || !currentUser?.uid) return;
    beginSync("vault_page");
    try {
      const tasks = [];
      if (userRole === "examiner" || userRole === "admin") {
        tasks.push(
          get(ref(database, `users/${currentUser.uid}`)).then((snap) => {
            if (snap.exists()) {
              setFollowerCount(snap.val().followerCount || 0);
            }
          }),
        );
      }
      if (selectedTest?.id && !selectedTest.isLocal) {
        tasks.push(
          get(ref(database, `live_sessions/${selectedTest.id}`)).then((snap) => {
            setLiveCount(snap.exists() ? Object.keys(snap.val()).length : 0);
          }),
        );
        if (selectedTest.isSubsLoaded) {
          tasks.push(
            get(ref(database, `test_submissions/${selectedTest.id}`)).then(
              (sSnap) => {
                if (sSnap.exists() && sSnap.val().submissions) {
                  const subData = sSnap.val().submissions;
                  const freshSubs = Object.keys(subData)
                    .map((k) => ({ ...subData[k], fbKey: k }))
                    .filter(Boolean);
                  setSelectedTest((prev) => {
                    if (!prev || prev.id !== selectedTest.id) return prev;
                    return { ...prev, submissions: freshSubs, isSubsLoaded: true };
                  });
                }
              },
            ),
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
      <div
        style={{
          padding: "2rem 1.5rem",
          maxWidth: "1080px",
          margin: "0 auto",
          width: "100%",
          boxSizing: "border-box",
        }}
      >
        {/* Page Header Skeleton */}
        <div style={{ marginBottom: "1.5rem" }}>
          <div
            className="skeleton"
            style={{
              width: "220px",
              height: "32px",
              marginBottom: "8px",
              borderRadius: "8px",
            }}
          ></div>
          <div
            className="skeleton"
            style={{
              width: "100%",
              maxWidth: "400px",
              height: "20px",
              borderRadius: "6px",
            }}
          ></div>
        </div>

        {/* Search & Sort Panel Skeleton */}
        <div
          style={{
            display: "flex",
            gap: "12px",
            flexWrap: "wrap",
            marginBottom: "1.5rem",
          }}
        >
          <div
            className="skeleton"
            style={{
              flex: "1",
              minWidth: "250px",
              height: "45px",
              borderRadius: "10px",
            }}
          ></div>
          <div
            className="skeleton"
            style={{ width: "160px", height: "45px", borderRadius: "10px" }}
          ></div>
        </div>

        {/* Skeleton Cards List (3 dummy cards dikhayega) */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              style={{
                padding: "1.25rem 1rem",
                background: "var(--color-background-primary)",
                borderRadius: "12px",
                border: "1px solid var(--color-border-secondary)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div style={{ flex: 1 }}>
                {/* Title & Badge */}
                <div
                  style={{ display: "flex", gap: "10px", marginBottom: "12px" }}
                >
                  <div
                    className="skeleton"
                    style={{
                      width: "180px",
                      height: "24px",
                      borderRadius: "6px",
                    }}
                  ></div>
                  <div
                    className="skeleton"
                    style={{
                      width: "60px",
                      height: "24px",
                      borderRadius: "12px",
                    }}
                  ></div>
                </div>
                {/* Meta Info (Qs, Mins) */}
                <div
                  style={{ display: "flex", gap: "15px", marginBottom: "12px" }}
                >
                  <div
                    className="skeleton"
                    style={{ width: "80px", height: "16px" }}
                  ></div>
                  <div
                    className="skeleton"
                    style={{ width: "80px", height: "16px" }}
                  ></div>
                  <div
                    className="skeleton"
                    style={{ width: "80px", height: "16px" }}
                  ></div>
                </div>
                {/* Tags */}
                <div style={{ display: "flex", gap: "10px" }}>
                  <div
                    className="skeleton"
                    style={{
                      width: "100px",
                      height: "24px",
                      borderRadius: "20px",
                    }}
                  ></div>
                  <div
                    className="skeleton"
                    style={{
                      width: "100px",
                      height: "24px",
                      borderRadius: "20px",
                    }}
                  ></div>
                </div>
              </div>
              {/* Right Arrow Skeleton (Hidden on Mobile) */}
              <div
                className="hide-mobile skeleton"
                style={{ width: "38px", height: "38px", borderRadius: "50%" }}
              ></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (
    !isOffline &&
    (!currentUser || (userRole !== "examiner" && userRole !== "admin"))
  ) {
    return (
      <div style={{ textAlign: "center", padding: "4rem", marginTop: "10vh" }}>
        <i
          className="ti ti-shield-x"
          style={{
            fontSize: "64px",
            color: "#A32D2D",
            marginBottom: "1rem",
            animation: "pulse 1s infinite",
          }}
        ></i>
        <h3 style={{ color: "#A32D2D", fontSize: "24px" }}>
          SECURITY CLEARANCE REQUIRED
        </h3>
        <p
          style={{
            fontSize: "16px",
            color: "var(--color-text-secondary)",
            marginBottom: "2rem",
          }}
        >
          Your account does not have Examiner privileges. <br /> Redirecting you
          to the safe zone in 3 seconds...
        </p>
        <div
          className="spinner"
          style={{
            margin: "0 auto",
            borderColor: "#A32D2D",
            borderTopColor: "transparent",
          }}
        ></div>
      </div>
    );
  }

  // Kyunki ab 'tests' me pehle se hi sirf is examiner ke tests hain, humein filter lagane ki zaroorat nahi
  const myTests = baseTests.filter((t) => t.id !== undoData?.test?.id);

  // Vault Micro Telemetry (Plain immediate calculation - Zero hook overhead & strictly obeys Rules of Hooks)
  let vaultLiveCount = 0;
  let vaultScheduledCount = 0;
  let vaultClosedCount = 0;
  let vaultRadarCount = 0;
  let vaultTotalSubsCount = 0;
  const nowVault = Date.now();

  myTests.forEach((t) => {
    if (t.isDeletedByExaminer) return;
    const openTime = t.openDate ? new Date(t.openDate).getTime() : null;
    const closeTime = t.closeDate
      ? new Date(t.closeDate).getTime()
      : t.expiryDate
      ? new Date(t.expiryDate).getTime()
      : null;

    if (t.radarVisible) vaultRadarCount++;

    if (openTime && nowVault < openTime) {
      vaultScheduledCount++;
    } else if (t.isActive === false || (closeTime && nowVault > closeTime)) {
      vaultClosedCount++;
    } else {
      vaultLiveCount++;
    }

    const sCount =
      t.submissionCount ||
      (t.submissions
        ? Array.isArray(t.submissions)
          ? t.submissions.filter(Boolean).length
          : Object.keys(t.submissions).length
        : 0);
    vaultTotalSubsCount += sCount;
  });

  const vaultStats = {
    live: vaultLiveCount,
    scheduled: vaultScheduledCount,
    closed: vaultClosedCount,
    radar: vaultRadarCount,
    totalSubs: vaultTotalSubsCount,
  };

  // SAFE UPDATER
  const updateTestGlobal = async (updatedTest) => {
    if (updatedTest.isLocal) {
      let currentLocal = JSON.parse(
        localStorage.getItem("examitop_offline_tests") || "[]",
      );
      const newLocal = currentLocal.map((x) =>
        x.id === updatedTest.id ? updatedTest : x,
      );
      localStorage.setItem("examitop_offline_tests", JSON.stringify(newLocal));
      setLocalTests(newLocal);
      setSelectedTest(updatedTest);
    } else {
      try {
        const metaPayload = { ...updatedTest };
        delete metaPayload.questions;
        delete metaPayload.submissions;
        delete metaPayload.isHeavyLoaded;
        delete metaPayload.isSubsLoaded;
        delete metaPayload.isQuestionsLoaded;

        // 🔥 FIX 1: Inject questionCount directly into the main object to avoid Firebase ancestor clash
        if (updatedTest.questions) {
          metaPayload.questionCount = updatedTest.questions.length;
        }

        const metaCheckSnap = await get(
          ref(database, `tests_metadata/${updatedTest.id}`),
        );
        const isSplitArchitecture = metaCheckSnap.exists();

        if (!isSplitArchitecture) {
          let legacyKey = updatedTest.dbKey || null;

          if (!legacyKey) {
            try {
              const legacyQ = query(
                ref(database, "tests"),
                orderByChild("code"),
                equalTo(updatedTest.code),
              );
              const snapOld = await get(legacyQ);

              if (snapOld.exists()) {
                legacyKey = Object.keys(snapOld.val())[0];
              } else {
                const snapshot = await get(ref(database, "tests"));
                const allTests = snapshot.val() || {};
                legacyKey = Object.keys(allTests).find(
                  (k) =>
                    allTests[k] &&
                    String(allTests[k].id) === String(updatedTest.id),
                );
              }
            } catch (lookupErr) {
              console.warn(
                "Legacy lookup failed, defaulting to test id:",
                lookupErr,
              );
              legacyKey = updatedTest.id;
            }
          }

          if (legacyKey) {
            const safeLegacyPayload = {
              ...updatedTest,
              creatorUid: updatedTest.creatorUid || currentUser?.uid,
              uid: updatedTest.uid || currentUser?.uid,
            };
            await update(
              ref(database, `tests/${legacyKey}`),
              safeLegacyPayload,
            );
          }
        } else {
          // 🔥 THE FIX: Avoid multi-path collisions if questions haven't changed
          if (!updatedTest.questions) {
            // Sirf metadata update karo, taaki Firebase test_questions block na kare
            await update(
              ref(database, `tests_metadata/${updatedTest.id}`),
              metaPayload,
            );
          } else {
            // Agar questions bhi badle hain tabhi dono ek sath update karo
            const updates = {};
            updates[`tests_metadata/${updatedTest.id}`] = metaPayload;
            updates[`test_questions/${updatedTest.id}/questions`] =
              updatedTest.questions;
            await update(ref(database), updates);
          }
        }

        if (setTests)
          setTests((prev) =>
            prev.map((t) => (t.id === updatedTest.id ? metaPayload : t)),
          );
        setSelectedTest(updatedTest);
      } catch (err) {
        console.error("Global Update Error:", err);
        throw err;
      }
    }
  };

  // --- DASHBOARD ACTIONS ---
  const toggleTestStatus = async (t) => {
    setIsActionLoading(true);
    try {
      const now = Date.now();
      const closeTime = t.closeDate ? new Date(t.closeDate).getTime() : null;
      const openTime = t.openDate ? new Date(t.openDate).getTime() : null;

      let currentStatus = "live";
      if (t.isActive === false || (closeTime && now > closeTime))
        currentStatus = "closed";
      else if (openTime && now < openTime) currentStatus = "upcoming";

      let nextState = currentStatus !== "live";
      let updatedTest = { ...t, isActive: nextState };

      if (nextState) {
        if (closeTime && now > closeTime) updatedTest.closeDate = "";
        if (openTime && now < openTime) updatedTest.openDate = "";
      }

      // 🔥 GOD MODE FIX: Route through Backend API to bypass client security rules
      if (!t.isLocal) {
        const legacyKey = t.dbKey || t.id;
        const token = auth.currentUser
          ? await auth.currentUser.getIdToken(true)
          : "";
        const res = await fetch("/api/exam/legacy/toggle", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            testId: t.id,
            legacyKey: legacyKey,
            isActive: nextState,
            closeDate: updatedTest.closeDate,
            openDate: updatedTest.openDate,
          }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(
            errData.message || "Failed to toggle test status via server",
          );
        }
      }

      // UI force update
      setTests(
        tests.map((testItem) =>
          testItem.id === t.id ? updatedTest : testItem,
        ),
      );
      if (selectedTest && selectedTest.id === t.id)
        setSelectedTest(updatedTest);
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
        handleBackToVault();
        const timeoutId = setTimeout(async () => {
          try {
            if (t.isLocal) {
              let currentLocal = JSON.parse(
                localStorage.getItem("examitop_offline_tests") || "[]",
              );
              let newLocal = currentLocal.filter((x) => x.id !== t.id);
              localStorage.setItem(
                "examitop_offline_tests",
                JSON.stringify(newLocal),
              );
              setLocalTests(newLocal);
            } else {
              // 🔥 GOD MODE FIX: Route through Backend API to bypass client security rules
              const legacyKey = t.dbKey || t.id;
              const token = auth.currentUser
                ? await auth.currentUser.getIdToken(true)
                : "";
              const res = await fetch("/api/exam/legacy/delete", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                  testId: t.id,
                  legacyKey: legacyKey,
                  creatorUid: t.creatorUid || currentUser?.uid,
                  uid: t.uid || currentUser?.uid,
                }),
              });

              if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(
                  errData.message || "Failed to soft-delete test via server",
                );
              }

              if (setTests) {
                setTests((prev) =>
                  prev.map((item) =>
                    item.id === t.id
                      ? { ...item, isDeletedByExaminer: true }
                      : item,
                  ),
                );
              }
            }
            setUndoData(null);
            setSysAlert({
              title: "Moved to Trash",
              msg: "Exam hidden from your dashboard successfully.",
              type: "success",
            });
          } catch (e) {
            console.error("Deletion failed", e);
            setSysAlert({
              title: "Error",
              msg: "Failed to move test to trash.",
              type: "error",
            });
          }
        }, 5000);
        setUndoData({ test: t, timeoutId });
      },
    });
  };

  const handleUndo = () => {
    if (undoData?.timeoutId) clearTimeout(undoData.timeoutId);
    setUndoData(null);
  };

  const publishResults = async (t) => {
    try {
      await updateTestGlobal({ ...t, released: true });
      setSysAlert({
        title: "Published",
        msg: "Results published successfully! Students can now view their papers.",
        type: "success",
      });
    } catch (e) {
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
      );
    if (platform === "telegram")
      window.open(
        "https://t.me/share/url?url=&text=" + encodeURIComponent(shareText),
        "_blank",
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

  const exportToCSV = (t) => {
    const safeSubs = Array.isArray(t.submissions)
      ? t.submissions.filter(Boolean)
      : Object.values(t.submissions || {}).filter(Boolean);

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

    let csv =
      "Student Name,Roll Number,Total Score,Max Marks,Accuracy (%),Correct Qs,Wrong Qs,Skipped Qs,Submission Time\n";
    safeSubs.forEach((s) => {
      const accuracy =
        s.correct + s.wrong > 0
          ? Math.round((s.correct / (s.correct + s.wrong)) * 100)
          : 0;
      const safeName = sanitizeCSV(s.name || "Unknown");
      const safeRoll = sanitizeCSV(s.roll || "N/A");

      csv += `${safeName},${safeRoll},${s.score},${t.totalMarks},${accuracy},${s.correct},${s.wrong},${s.skipped},"${s.time}"\n`;
    });

    const safeTitle = t.title.replace(/[^a-zA-Z0-9]/g, "_");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${safeTitle}_Results.csv`;
    link.click();
  };

  const toggleRankPublish = async (t) => {
    try {
      const newState = !t.ranksPublished;
      await updateTestGlobal({ ...t, ranksPublished: newState });
      setSysAlert({
        title: newState ? "Ranks Published" : "Ranks Hidden",
        msg: newState
          ? "Students can now view their leaderboard rank."
          : "Leaderboard rank is now hidden from students.",
        type: "success",
      });
    } catch (e) {
      setSysAlert({
        title: "Error",
        msg: "Failed to update rank visibility.",
        type: "error",
      });
    }
  };

  const ensureSmilesDrawerLoaded = () => {
    return new Promise((resolve) => {
      if (typeof window === "undefined") return resolve(null);
      if (window.SmilesDrawer) return resolve(window.SmilesDrawer);

      // Fast-poll in case a script tag is already in progress
      let attempts = 0;
      const poll = setInterval(() => {
        attempts++;
        if (window.SmilesDrawer) {
          clearInterval(poll);
          return resolve(window.SmilesDrawer);
        }
        if (attempts > 50) {
          clearInterval(poll);
          resolve(null);
        }
      }, 50);

      const existing = document.querySelector('script[src*="smiles-drawer"]');
      if (existing) {
        existing.addEventListener("load", () => {
          clearInterval(poll);
          resolve(window.SmilesDrawer || null);
        });
        existing.addEventListener("error", () => {
          clearInterval(poll);
          loadFromCdn();
        });
        return;
      }

      loadFromCdn();

      function loadFromCdn() {
        const script = document.createElement("script");
        script.src =
          "https://cdn.jsdelivr.net/npm/smiles-drawer@1.0.10/dist/smiles-drawer.min.js";
        script.async = true;
        script.onload = () => {
          clearInterval(poll);
          resolve(window.SmilesDrawer || null);
        };
        script.onerror = () => {
          // Backup fallback to unpkg
          const script2 = document.createElement("script");
          script2.src =
            "https://unpkg.com/smiles-drawer@1.0.10/dist/smiles-drawer.min.js";
          script2.async = true;
          script2.onload = () => {
            clearInterval(poll);
            resolve(window.SmilesDrawer || null);
          };
          script2.onerror = () => {
            clearInterval(poll);
            resolve(null);
          };
          document.body.appendChild(script2);
        };
        document.body.appendChild(script);
      }
    });
  };

  const smilesToDataUrl = (smilesCode, width = 360, height = 240) => {
    return new Promise((resolve) => {
      if (!window.SmilesDrawer || !smilesCode) return resolve(null);
      try {
        const cleanSmiles = String(smilesCode)
          .trim()
          .replace(/^["']|["']$/g, "");
        if (!cleanSmiles) return resolve(null);

        // Canvas MUST be attached to document.body with fixed offscreen layout,
        // otherwise clientWidth/clientHeight are 0 and SmilesDrawer calculates NaN scale!
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.style.position = "fixed";
        canvas.style.left = "-9999px";
        canvas.style.top = "0";
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        canvas.style.visibility = "hidden";
        canvas.style.pointerEvents = "none";
        document.body.appendChild(canvas);

        const cleanup = () => {
          if (document.body.contains(canvas)) {
            document.body.removeChild(canvas);
          }
        };

        const timer = setTimeout(() => {
          cleanup();
          resolve(null);
        }, 2000);

        const drawer = new window.SmilesDrawer.Drawer({
          width,
          height,
          bondThickness: 1.5,
          compactDrawing: false,
        });

        window.SmilesDrawer.parse(
          cleanSmiles,
          (tree) => {
            clearTimeout(timer);
            try {
              const ctx = canvas.getContext("2d");
              if (ctx) {
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, width, height);
              }
              drawer.draw(tree, canvas, "light", false);
              const dataUrl = canvas.toDataURL("image/png");
              cleanup();
              if (dataUrl && dataUrl.length > 100) {
                resolve(dataUrl);
              } else {
                resolve(null);
              }
            } catch (drawErr) {
              console.warn("SMILES draw error:", drawErr);
              cleanup();
              resolve(null);
            }
          },
          (err) => {
            clearTimeout(timer);
            console.warn("SMILES parse error:", err);
            cleanup();
            resolve(null);
          },
        );
      } catch (e) {
        console.warn("SMILES initialization error:", e);
        resolve(null);
      }
    });
  };

  const printTestPaper = async (t) => {
    setIsActionLoading(true);
    let questions = t.questions || [];
    try {
      if (questions.length === 0 && !t.isLocal) {
        try {
          const qSnap = await get(ref(database, `test_questions/${t.id}`));
          if (qSnap.exists()) {
            questions = qSnap.val().questions || [];
            setSelectedTest((prev) =>
              prev && prev.id === t.id ? { ...prev, questions } : prev,
            );
          }
        } catch (e) {
          console.warn("Could not fetch questions for printing:", e);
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

      const isSmilesOpt = (opt) => /^\s*\[smiles\]/i.test(String(opt || ""));
      const getSmilesOptCode = (opt) =>
        String(opt || "")
          .replace(/^\s*\[smiles\]\s*/i, "")
          .trim()
          .replace(/^["']|["']$/g, "");

      // 🔬 PRE-RENDER SMILES STRUCTURES TO 100% SYNCHRONOUS DATA-URL IMAGES
      const hasSmiles = questions.some(
        (q) =>
          String(q.figureType || "").trim().toLowerCase() === "smiles" ||
          (q.options && q.options.some((o) => isSmilesOpt(o))),
      );

      const smilesMap = new Map();
      if (hasSmiles) {
        await ensureSmilesDrawerLoaded();
        for (const q of questions) {
          if (
            String(q.figureType || "").trim().toLowerCase() === "smiles" &&
            q.figureData
          ) {
            const key = String(q.figureData)
              .trim()
              .replace(/^["']|["']$/g, "");
            if (key && !smilesMap.has(key)) {
              const dataUrl = await smilesToDataUrl(key, 360, 240);
              if (dataUrl) smilesMap.set(key, dataUrl);
            }
          }
          if (q.options) {
            for (const opt of q.options) {
              if (isSmilesOpt(opt)) {
                const code = getSmilesOptCode(opt);
                if (code && !smilesMap.has(code)) {
                  const dataUrl = await smilesToDataUrl(code, 220, 160);
                  if (dataUrl) smilesMap.set(code, dataUrl);
                }
              }
            }
          }
        }
      }

      const secRules = t.sectionRules || {};
      let printHtml = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; padding: 25px; max-width: 820px; margin: 0 auto; color: #1e293b; line-height: 1.5;">
            <div style="text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 20px;">
                <h1 style="margin: 0 0 8px 0; font-size: 24px; text-transform: uppercase; font-weight: 800; color: #0f172a; letter-spacing: 0.5px;">${t.title}</h1>
                <div style="display: flex; justify-content: space-between; font-size: 13px; font-weight: 700; color: #475569; margin-top: 10px;">
                    <span><strong>Subject:</strong> ${t.subject || "General"}</span>
                    <span><strong>Duration:</strong> ${t.duration} Mins</span>
                    <span><strong>Max Marks:</strong> ${t.totalMarks}</span>
                </div>
            </div>
            <div style="margin-bottom: 24px; display: flex; justify-content: space-between; font-size: 14px; background: #f8fafc; padding: 12px 16px; border: 1px solid #e2e8f0; border-radius: 6px;">
                <div><strong>Candidate Name:</strong> ____________________________________</div>
                <div><strong>Roll Number:</strong> ____________________</div>
            </div>`;

      let currentSection = null;

      questions.forEach((q, i) => {
        const qSec = q.section || (t.sections && t.sections[0]) || null;
        if (
          qSec &&
          qSec !== currentSection &&
          t.sections &&
          t.sections.length > 1
        ) {
          currentSection = qSec;
          const limit = Number(secRules[qSec] || 0);
          printHtml += `
            <div style="background: #f1f5f9; padding: 8px 14px; margin: 24px 0 16px 0; border-left: 4px solid #2563eb; font-weight: 800; font-size: 13px; text-transform: uppercase; color: #1e293b; display: flex; justify-content: space-between; align-items: center;">
              <span>Section: ${qSec}</span>
              ${limit > 0 ? `<span style="font-size: 11px; font-weight: 600; color: #475569; text-transform: none;">(Attempt any ${limit} questions)</span>` : ""}
            </div>`;
        }

        printHtml += `<div style="margin-bottom: 24px; page-break-inside: avoid; border-bottom: 1px dashed #e2e8f0; padding-bottom: 16px;">
          <div style="font-weight: 700; margin-bottom: 10px; font-size: 14.5px; color: #0f172a; line-height: 1.6;">
            <span style="display: inline-block; width: 30px;">Q${i + 1}.</span> 
            <span>${q.text}</span>
            <span style="float: right; font-weight: 600; font-size: 12px; color: #64748b; background: #f1f5f9; padding: 2px 8px; border-radius: 4px;">[${q.marks || 1} Marks]</span>
          </div>`;

        // 🖼️ 1. Figures / Images / SVGs / SMILES / TikZ
        if (q.imgUrl) {
          printHtml += `<img src="${q.imgUrl}" style="max-height: 200px; max-width: 100%; display: block; margin: 10px auto; border: 1px solid #cbd5e1; border-radius: 4px;">`;
        } else if (
          (q.figureType === "image" || q.figureType === "url") &&
          q.figureData
        ) {
          printHtml += `<img src="${q.figureData}" style="max-height: 200px; max-width: 100%; display: block; margin: 10px auto; border: 1px solid #cbd5e1; border-radius: 4px;">`;
        } else if (q.figureType === "svg" && q.figureData) {
          printHtml += `<div style="display: flex; justify-content: center; margin: 12px 0; max-width: 100%; overflow: hidden;">${sanitizeSvg(q.figureData)}</div>`;
        } else if (q.figureType === "tikz" && q.figureData) {
          const tikzCode = q.figureData.includes("\\begin{tikzpicture}")
            ? q.figureData
            : `\\begin{tikzpicture}\n${q.figureData}\n\\end{tikzpicture}`;
          printHtml += `<img src="https://i.upmath.me/svg/${encodeURIComponent(tikzCode)}" style="max-height: 200px; max-width: 100%; display: block; margin: 10px auto;">`;
        } else if (
          String(q.figureType || "").trim().toLowerCase() === "smiles" &&
          q.figureData
        ) {
          const cleanSmiles = String(q.figureData)
            .trim()
            .replace(/^["']|["']$/g, "");
          const preRendered = smilesMap.get(cleanSmiles);
          if (preRendered) {
            printHtml += `<div style="text-align: center; margin: 12px 0;"><img src="${preRendered}" alt="Chemical Structure" style="max-height: 200px; max-width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 4px; background: #fff;"></div>`;
          } else {
            printHtml += `<div style="text-align: center; margin: 12px 0;"><canvas data-smiles="${cleanSmiles.replace(/"/g, "&quot;")}" width="260" height="200" style="max-width: 100%; border: 1px solid #e2e8f0; border-radius: 6px; background: #fff;"></canvas></div>`;
          }
        }

        // 📝 2. Question Options / Input Space
        if (q.type === "mcq" || q.type === "msq") {
          printHtml += `<div style="display: grid; grid-template-columns: 1fr; gap: 8px; margin-left: 28px; margin-top: 10px;">`;
          (q.options || []).forEach((opt, j) => {
            if (isSmilesOpt(opt)) {
              const smilesCode = getSmilesOptCode(opt);
              const preRendered = smilesMap.get(smilesCode);
              if (preRendered) {
                printHtml += `
                  <div style="display: flex; align-items: center; gap: 10px; font-size: 13.5px; margin-bottom: 6px;">
                    <span style="font-weight: 700; color: #475569; width: 22px;">(${String.fromCharCode(65 + j)})</span>
                    <img src="${preRendered}" alt="Structure" style="max-height: 120px; max-width: 180px; border: 1px solid #cbd5e1; border-radius: 4px; padding: 2px; background: #fff;">
                  </div>`;
              } else {
                printHtml += `
                  <div style="display: flex; align-items: center; gap: 10px; font-size: 13.5px; margin-bottom: 6px;">
                    <span style="font-weight: 700; color: #475569; width: 22px;">(${String.fromCharCode(65 + j)})</span>
                    <canvas data-smiles="${smilesCode.replace(/"/g, "&quot;")}" width="160" height="120" style="border: 1px solid #e2e8f0; border-radius: 4px; background: #fff;"></canvas>
                  </div>`;
              }
            } else {
              printHtml += `
                <div style="font-size: 13.5px; color: #334155; line-height: 1.5;">
                  <span style="font-weight: 700; color: #475569; width: 22px; display: inline-block;">(${String.fromCharCode(65 + j)})</span>
                  <span>${opt}</span>
                </div>`;
            }
          });
          printHtml += `</div>`;
        } else if (q.type === "integer") {
          printHtml += `<div style="margin-left: 28px; margin-top: 12px; font-size: 13.5px; font-weight: 700; color: #334155;">Answer (Integer): [ &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; ]</div>`;
        } else {
          printHtml += `
            <div style="margin-top: 12px; margin-left: 28px; height: 130px; border: 1px dashed #cbd5e1; border-radius: 6px; background: #fdfdfd; padding: 10px; font-size: 11px; color: #94a3b8;">
              Answer / Working Space
            </div>`;
        }
        printHtml += `</div>`;
      });

      printHtml += `
        <div style="text-align: center; margin-top: 35px; font-size: 11px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 15px;">
          Generated by ExamiTop Platform &bull; High Integrity Evaluation Infrastructure
        </div>
      </div>`;

      const iframe = document.createElement("iframe");
      iframe.style.position = "fixed";
      iframe.style.left = "-9999px";
      iframe.style.top = "0";
      iframe.style.width = "850px";
      iframe.style.height = "1100px";
      iframe.style.border = "0";
      iframe.style.visibility = "hidden";
      document.body.appendChild(iframe);
      const doc = iframe.contentWindow.document;
      doc.open();

      const mathJaxScript = `
          <script>
              window.MathJax = {
                  tex: { 
                      inlineMath: [['$', '$'], ['\\\\(', '\\\\)']], 
                      displayMath: [['$$', '$$'], ['\\\\[', '\\\\]']] 
                  },
                  startup: {
                      pageReady: () => {
                          return MathJax.startup.defaultPageReady().then(() => {
                              const renderCanvases = () => {
                                  const canvases = Array.from(document.querySelectorAll('canvas[data-smiles]'));
                                  if (canvases.length === 0) return Promise.resolve();
                                  
                                  const waitForSmiles = () => {
                                      return new Promise(res => {
                                          if (window.SmilesDrawer) return res();
                                          let tries = 0;
                                          const interval = setInterval(() => {
                                              tries++;
                                              if (window.SmilesDrawer || tries > 40) {
                                                  clearInterval(interval);
                                                  res();
                                              }
                                          }, 50);
                                      });
                                  };

                                  return waitForSmiles().then(() => {
                                      if (!window.SmilesDrawer) return Promise.resolve();
                                      return Promise.all(canvases.map(canvas => {
                                          return new Promise(res => {
                                              try {
                                                  const smiles = canvas.getAttribute('data-smiles');
                                                  if (!smiles) return res();
                                                  const w = Number(canvas.getAttribute('width')) || 260;
                                                  const h = Number(canvas.getAttribute('height')) || 200;
                                                  const ctx = canvas.getContext('2d');
                                                  if (ctx) {
                                                      ctx.fillStyle = '#ffffff';
                                                      ctx.fillRect(0, 0, w, h);
                                                  }
                                                  const drawer = new window.SmilesDrawer.Drawer({ width: w, height: h, bondThickness: 1.5 });
                                                  window.SmilesDrawer.parse(smiles.trim(), function(tree) {
                                                      drawer.draw(tree, canvas, 'light', false);
                                                      res();
                                                  }, function() { res(); });
                                              } catch(e) { res(); }
                                          });
                                      }));
                                  });
                              };

                              return renderCanvases().then(() => {
                                  const images = Array.from(document.images);
                                  return Promise.all(images.map(img => {
                                      if (img.complete) return Promise.resolve();
                                      return new Promise(resolve => { img.onload = img.onerror = resolve; });
                                  }));
                              }).then(() => {
                                  setTimeout(() => { window.print(); }, 500);
                              });
                          });
                      }
                  }
              };
          </script>
          <script src="https://cdn.jsdelivr.net/npm/smiles-drawer@1.0.10/dist/smiles-drawer.min.js"></script>
          <script id="MathJax-script" async src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-svg.js"></script>
      `;

      doc.write(
        "<html><head><title>Print: " +
          (t.title || "Exam Paper") +
          "</title>" +
          mathJaxScript +
          "</head><body>" +
          printHtml +
          "</body></html>",
      );
      doc.close();

      iframe.contentWindow.onafterprint = () => {
        setTimeout(() => {
          if (document.body.contains(iframe)) document.body.removeChild(iframe);
        }, 1000);
      };
      setTimeout(() => {
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 120000);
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
      resultPublishTime: selectedTest.resultPublishTime || "",
      radarVisible: selectedTest.radarVisible || false,
      radarNote: selectedTest.radarNote || "",
      openDate: selectedTest.openDate || "",
      closeDate: selectedTest.closeDate || "",
      //   NAYA: Direct Entry default OFF
      directEntry: selectedTest.directEntry || false,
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

    setIsActionLoading(true); //Loader chalu
    try {
      let updatedTest = {
        ...selectedTest,
        duration: Number(editSettingsData.duration),
        negMarking: Number(editSettingsData.negMarking),
        resultVis: editSettingsData.resultVis,
        resultPublishTime:
          editSettingsData.resultVis === "scheduled"
            ? editSettingsData.resultPublishTime
            : null,
        radarVisible: editSettingsData.radarVisible,
        radarNote: editSettingsData.radarNote,
        openDate: editSettingsData.openDate,
        closeDate: editSettingsData.closeDate,
        directEntry: editSettingsData.directEntry,
      };

      if (new Date(editSettingsData.closeDate) > new Date())
        updatedTest.isActive = true;

      await updateTestGlobal(updatedTest);
      setModalType(null);
      setSysAlert({
        title: "Success",
        msg: "Test config & schedule updated.",
        type: "success",
      });
    } catch (e) {
      setSysAlert({
        title: "Error",
        msg: "Failed to update settings.",
        type: "error",
      });
    } finally {
      setIsActionLoading(false); // 🔥 Loader band
    }
  };

  const saveNewKeyAndReevaluate = async () => {
    setIsActionLoading(true); // 🔥 Loader chalu
    let updatedTest = { ...selectedTest, questions: tempQuestions };

    if (updatedTest.submissions && updatedTest.submissions.length > 0) {
      const neg = Math.abs(Number(updatedTest.negMarking || 0));
      const secRules = updatedTest.sectionRules || {};

      // 🔥 FIX: Deep Copy to prevent Phantom UI Bug
      let safeSubmissions = Array.isArray(updatedTest.submissions)
        ? [...updatedTest.submissions]
        : Object.values(updatedTest.submissions);

      safeSubmissions = safeSubmissions.map((originalSub) => {
        const secAttemptCounts = {};
        let newScore = 0;
        let newCorrect = 0;
        let newWrong = 0;
        let newSkipped = 0;

        const updatedDetails = (originalSub.details || []).map((d, i) => {
          const qIdx = d.q?.index !== undefined ? d.q.index : i;
          const q = tempQuestions[qIdx] || tempQuestions[i] || d.q;
          const ans = d.ans || {};
          const hasVal =
            ans.val !== null &&
            ans.val !== undefined &&
            (!Array.isArray(ans.val) || ans.val.length > 0);

          const qSec =
            q.section ||
            (updatedTest.sections && updatedTest.sections[0]) ||
            "General";
          const secLimit = Number(secRules[qSec] || 0);

          // 1. If not attempted / skipped
          if (!hasVal) {
            if (d.status === "evaluated" || d.isManual) {
              newScore += Number(d.earned || 0);
              if (Number(d.earned || 0) > 0) newCorrect++;
              else newSkipped++;
              return { ...d, q };
            }
            newSkipped++;
            return { ...d, q, status: "skipped", earned: 0 };
          }

          // 2. Optional question limit enforcement (Step 3 Core Fix)
          if (secLimit > 0) {
            secAttemptCounts[qSec] = (secAttemptCounts[qSec] || 0) + 1;
            if (secAttemptCounts[qSec] > secLimit) {
              newSkipped++;
              return { ...d, q, status: "extra_optional_ignored", earned: 0 };
            }
          }

          // 3. Preserve subjective manual evaluation
          if (
            q.type === "subjective" &&
            (d.isManual || d.status === "evaluated")
          ) {
            newScore += Number(d.earned || 0);
            if (Number(d.earned || 0) > 0) newCorrect++;
            else newSkipped++;
            return { ...d, q };
          }

          // 4. Objective Re-grading
          let status = "wrong";
          let earned = -neg;

          if (q.type === "mcq") {
            const correctChoice = Array.isArray(q.correct)
              ? q.correct[0]
              : q.correct;
            if (String(ans.val).trim() === String(correctChoice).trim()) {
              status = "correct";
              earned = Number(q.marks || 0);
              newCorrect++;
            } else {
              status = "wrong";
              earned = -neg;
              newWrong++;
            }
          } else if (q.type === "msq") {
            const userSel = Array.isArray(ans.val)
              ? ans.val.map(String)
              : [String(ans.val)];
            const corrSel = Array.isArray(q.correct)
              ? q.correct.map(String)
              : [];
            const hasWrong = userSel.some((x) => !corrSel.includes(x));
            const correctlySelected = userSel.filter((x) =>
              corrSel.includes(x),
            ).length;

            if (hasWrong) {
              status = "wrong";
              earned = -neg;
              newWrong++;
            } else if (
              correctlySelected === corrSel.length &&
              corrSel.length > 0
            ) {
              status = "correct";
              earned = Number(q.marks || 0);
              newCorrect++;
            } else if (correctlySelected > 0 && corrSel.length > 0) {
              const partial =
                (Number(q.marks || 0) / corrSel.length) * correctlySelected;
              earned = Math.round(partial * 100) / 100;
              status = "partial";
              newCorrect++;
            } else {
              status = "wrong";
              earned = -neg;
              newWrong++;
            }
          } else if (q.type === "integer") {
            const userInt = String(ans.val).trim();
            const correctInt = String(q.correctInt ?? q.correct ?? "").trim();
            if (userInt !== "" && userInt === correctInt) {
              status = "correct";
              earned = Number(q.marks || 0);
              newCorrect++;
            } else {
              status = "wrong";
              earned = -neg;
              newWrong++;
            }
          } else {
            status = "submitted";
            earned = 0;
            newSkipped++;
          }

          newScore += earned;
          return { ...d, q, status, earned };
        });

        const finalScore = Number(newScore.toFixed(2));
        return {
          ...originalSub,
          details: updatedDetails,
          score: finalScore,
          correct: newCorrect,
          wrong: newWrong,
          skipped: newSkipped,
          evaluated: true,
        };
      });

      updatedTest.submissions = safeSubmissions;
    }

    try {
      if (
        !selectedTest.isLocal &&
        updatedTest.submissions &&
        updatedTest.submissions.length > 0
      ) {
        const token = auth.currentUser
          ? await auth.currentUser.getIdToken(true)
          : "";

        // 🛡️ SCALE-05 FIX: Batch processing to prevent 413 Payload Too Large
        const BATCH_SIZE = 250; // Keep payload well under 4.5MB
        const allSubs = updatedTest.submissions;

        for (let i = 0; i < allSubs.length; i += BATCH_SIZE) {
          const batch = allSubs.slice(i, i + BATCH_SIZE);

          const res = await fetch("/api/exam/evaluation/regrade-all", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
              testId: selectedTest.id,
              recalculatedSubmissionsArray: batch,
              isLegacy: !selectedTest.creatorUid,
              legacyKey: selectedTest.dbKey || selectedTest.id,
            }),
          });

          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(
              errData.message ||
                `Failed to persist batch ${i / BATCH_SIZE + 1}`,
            );
          }
        }
      }

      await updateTestGlobal(updatedTest);

      // 🔥 Real-time sync for active evaluation view
      if (evaluateSub && updatedTest.submissions) {
        setEvaluateSub((prev) => {
          if (!prev) return null;
          const targetSub = updatedTest.submissions[prev.sIdx];
          return targetSub
            ? { ...prev, test: updatedTest, sub: targetSub }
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
    if (!auditReason.trim()) {
      setSysAlert({
        title: "Required",
        msg: "Audit reason is mandatory for manual grading.",
        type: "warning",
      });
      return;
    }

    let hasError = false;
    Object.keys(evalOverrides).forEach((qIdx) => {
      if (Number(evalOverrides[qIdx]) > evaluateSub.sub.details[qIdx].q.marks) {
        setSysAlert({
          title: "Invalid Marks",
          msg: `Marks for Q${Number(qIdx) + 1} cannot exceed ${evaluateSub.sub.details[qIdx].q.marks}!`,
          type: "error",
        });
        hasError = true;
      }
    });
    if (hasError) return;

    setIsActionLoading(true); // 🔥 Loader chalu
    let newSub = {
      ...evaluateSub.sub,
      details: evaluateSub.sub.details.map((d) => ({ ...d })),
    };

    Object.keys(evalOverrides).forEach((qIdx) => {
      let awarded = Number(evalOverrides[qIdx]) || 0;
      newSub.details[qIdx].earned = awarded;
      newSub.details[qIdx].status = "evaluated";
      if (!newSub.details[qIdx].auditLogs) newSub.details[qIdx].auditLogs = [];
      newSub.details[qIdx].auditLogs.push({
        date: new Date().toLocaleString("en-IN"),
        examiner: currentUser?.displayName
          ? currentUser.displayName
          : "Examiner",
        reason: auditReason.trim(),
        awarded: awarded,
      });
    });

    let newTotal = 0,
      newCorrect = 0,
      newWrong = 0,
      newSkipped = 0;
    newSub.details.forEach((d) => {
      newTotal += Number(d.earned) || 0;
      if (d.status === "skipped") newSkipped++;
      else if (d.earned > 0) newCorrect++;
      else if (d.earned < 0) newWrong++;
      else {
        if (d.q.type === "subjective") newSkipped++;
        else newWrong++;
      }
    });
    newSub.score = Number(newTotal.toFixed(2));
    newSub.correct = newCorrect;
    newSub.wrong = newWrong;
    newSub.skipped = newSkipped;

    try {
      // 1. Direct Targeted Firebase Update via Secure Admin API
      if (!selectedTest.isLocal) {
        const token = auth.currentUser
          ? await auth.currentUser.getIdToken(true)
          : "";
        const res = await fetch("/api/exam/evaluation/save", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            testId: selectedTest.id,
            studentKey:
              evaluateSub.sub.uid ||
              evaluateSub.sub.studentKey ||
              evaluateSub.sub.roll ||
              null,
            subKey:
              evaluateSub.sub.fbKey ||
              evaluateSub.sub.studentKey ||
              evaluateSub.sIdx?.toString(),
            newSubPayload: newSub,
            isLegacy: !selectedTest.creatorUid,
            legacyKey: selectedTest.dbKey || selectedTest.id,
          }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(
            errData.message || "Failed to save evaluation via API",
          );
        }
      }

      // 2. Safe Local State Update
      let updatedTest = { ...selectedTest };
      let safeSubs = [...updatedTest.submissions];
      safeSubs[evaluateSub.sIdx] = newSub;
      updatedTest.submissions = safeSubs;
      setSelectedTest(updatedTest);
      setEvaluateSub({ ...evaluateSub, sub: newSub });

      setModalType(null);
      setEvalOverrides({});
      setAuditReason("");
      setSysAlert({
        title: "Saved",
        msg: "Marks & Audit Log securely recorded.",
        type: "success",
      });
    } catch (e) {
      setSysAlert({
        title: "Error",
        msg: "Failed to save evaluation.",
        type: "error",
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  //  THE BULLETPROOF MAGIC RECALCULATE ENGINE (Fixed Skipped Logic)
  const triggerMagicRecalculate = async () => {
    let updatedTest = { ...selectedTest };
    if (!updatedTest.submissions || updatedTest.submissions.length === 0) {
      setSysAlert({
        title: "Empty",
        msg: "No submissions to fix yet!",
        type: "warning",
      });
      return;
    }

    const neg = Math.abs(Number(updatedTest.negMarking || 0));

    updatedTest.submissions.forEach((sub) => {
      let newScore = 0,
        newCorrect = 0,
        newWrong = 0,
        newSkipped = 0;

      sub.details.forEach((d) => {
        let q = d.q;
        let ans = d.ans || {};
        let val = ans.val;

        //  ASLI SKIPPED CHECK: null, undefined, khali string, -1, ya khali array = SKIPPED!
        let isSkipped =
          val === null ||
          val === undefined ||
          val === "" ||
          val === -1 ||
          (Array.isArray(val) && val.length === 0);

        if (isSkipped) {
          d.status = "skipped";
          d.earned = 0;
          newSkipped++;
        } else if (q.type === "mcq") {
          if (val === q.correct[0]) {
            newCorrect++;
            d.earned = q.marks;
            newScore += q.marks;
            d.status = "correct";
          } else {
            newWrong++;
            d.earned = -neg;
            newScore -= neg;
            d.status = "wrong";
          }
        } else if (q.type === "msq") {
          let userSel = Array.isArray(val) ? val : [];
          let corrSel = q.correct || [];
          let hasWrongOption = userSel.some((x) => !corrSel.includes(x));
          let correctlySelected = userSel.filter((x) =>
            corrSel.includes(x),
          ).length;

          if (hasWrongOption) {
            newWrong++;
            d.earned = -neg;
            newScore -= neg;
            d.status = "wrong";
          } else if (correctlySelected === corrSel.length) {
            newCorrect++;
            d.earned = q.marks;
            newScore += q.marks;
            d.status = "correct";
          } else if (correctlySelected > 0) {
            let partialMarks = (q.marks / corrSel.length) * correctlySelected;
            d.earned = Math.round(partialMarks * 100) / 100;
            newScore += d.earned;
            newCorrect++;
            d.status = "partial";
          } else {
            newWrong++;
            d.earned = -neg;
            newScore -= neg;
            d.status = "wrong";
          }
        } else if (q.type === "integer") {
          if (val === q.correctInt || String(val) === String(q.correctInt)) {
            newCorrect++;
            d.earned = q.marks;
            newScore += q.marks;
            d.status = "correct";
          } else {
            newWrong++;
            d.earned = -neg;
            newScore -= neg;
            d.status = "wrong";
          }
        } else {
          d.status = "submitted";
          d.earned = 0;
          newSkipped++;
        }
      });
      sub.score = Number(newScore.toFixed(2));
      sub.correct = newCorrect;
      sub.wrong = newWrong;
      sub.skipped = newSkipped;
    });

    try {
      if (
        !selectedTest.isLocal &&
        updatedTest.submissions &&
        updatedTest.submissions.length > 0
      ) {
        const token = auth.currentUser
          ? await auth.currentUser.getIdToken(true)
          : "";
        const res = await fetch("/api/exam/evaluation/regrade-all", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            testId: selectedTest.id,
            recalculatedSubmissionsArray: updatedTest.submissions,
            isLegacy: !selectedTest.creatorUid,
            legacyKey: selectedTest.dbKey || selectedTest.id,
          }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(
            errData.message || "Failed to persist recalculated scores",
          );
        }
      }

      await updateTestGlobal(updatedTest);
      setSysAlert({
        title: "System Restored!",
        msg: `Skipped questions fixed! Scores recalculated for ${updatedTest.submissions.length} students.`,
        type: "success",
      });
    } catch (e) {
      console.error("Recalculate error:", e);
      setSysAlert({
        title: "Error",
        msg: "Failed to recalculate scores.",
        type: "error",
      });
    }
  };

  const getLabel = (type) =>
    ({
      mcq: "Single Correct",
      msq: "Multi Correct",
      integer: "Integer Type",
      subjective: "Subjective",
    })[type] || type;

  const toggleIndividualPublish = async (sIdx, currentStatus) => {
    setIsActionLoading(true);
    try {
      const safeSubmissions = Array.isArray(selectedTest.submissions)
        ? selectedTest.submissions.filter(Boolean)
        : Object.values(selectedTest.submissions || {}).filter(Boolean);
      const targetSub = safeSubmissions[sIdx];
      if (!targetSub) throw new Error("Target submission not found");

      const newStatus = !currentStatus;

      if (!selectedTest.isLocal) {
        const token = auth.currentUser
          ? await auth.currentUser.getIdToken(true)
          : "";
        const res = await fetch("/api/exam/submission/publish", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            testId: selectedTest.id,
            studentKey: targetSub.uid || targetSub.studentKey || null,
            subKey: targetSub.fbKey || targetSub.studentKey || sIdx.toString(),
            isPublished: newStatus,
            isLegacy: !selectedTest.creatorUid,
            legacyKey: selectedTest.dbKey || selectedTest.id,
          }),
        });

        if (!res.ok) throw new Error("API Publish Toggle Failed");
      }

      let updatedTest = { ...selectedTest };
      let safeSubs = [...safeSubmissions];
      safeSubs[sIdx] = { ...targetSub, isPublished: newStatus };
      updatedTest.submissions = safeSubs;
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
        msg: "Failed to update individual publish status.",
        type: "error",
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const deleteSubmission = (sIdx, subName) => {
    setSysConfirm({
      title: "Delete Submission?",
      msg: `Are you sure you want to permanently delete the submission for "${subName}"? (Use this to remove Demo/Dummy tests)`,
      action: async () => {
        setIsActionLoading(true);
        try {
          // Force convert object to array to prevent crashes
          const safeSubmissions = Array.isArray(selectedTest.submissions)
            ? selectedTest.submissions.filter(Boolean)
            : Object.values(selectedTest.submissions || {}).filter(Boolean);
          const targetSub = safeSubmissions[sIdx];
          if (!targetSub) throw new Error("Target submission not found");

          if (!selectedTest.isLocal) {
            // 🔥 THE GOD-MODE FIX: Strictly use the Backend API. Zero Client-side DB calls!
            const token = auth.currentUser
              ? await auth.currentUser.getIdToken(true)
              : "";
            const res = await fetch("/api/exam/submission/delete", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({
                testId: selectedTest.id,
                studentUid: targetSub.uid || targetSub.studentKey || null,
                subKey:
                  targetSub.fbKey || targetSub.studentKey || sIdx.toString(),
                isLegacy: !selectedTest.creatorUid,
                legacyKey: selectedTest.dbKey || selectedTest.id,
              }),
            });

            if (!res.ok) throw new Error("API Delete Failed");
          }

          // Safe Local UI Update
          let updatedTest = { ...selectedTest };
          let safeSubs = [...safeSubmissions];
          safeSubs.splice(sIdx, 1);
          updatedTest.submissions = safeSubs;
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
            msg: "Failed to delete submission.",
            type: "error",
          });
        } finally {
          setIsActionLoading(false);
        }
      },
    });
  };

  // Helper for Time Formatting
  const formatQTime = (seconds) => {
    if (!seconds) return "00s";
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  };

  return (
    <>
      {evaluateSub ? (
        // ==========================================
        // VIEW 3: EVALUATE PAPER
        // ==========================================
        <div className="w-full max-w-[1360px] mx-auto px-4 sm:px-6 md:px-8 py-6 sm:py-8 animate-[fadeIn_0.3s_ease]">
          {/* STATIC PREMIUM EVALUATION NAVBAR */}
          <div className="flex items-center justify-between bg-white p-4 sm:p-5 rounded-2xl border-2 border-slate-100 shadow-[0_4px_20px_rgb(0,0,0,0.03)] mb-2 mt-2">
            <button
              className="group flex items-center gap-2 px-3.5 py-2 sm:px-4 sm:py-2.5 bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 font-bold rounded-xl border border-slate-200/90 hover:border-slate-300 shadow-2xs transition-all active:scale-95 text-xs sm:text-sm cursor-pointer"
              onClick={() => {
                try {
                  sessionStorage.removeItem("examitop_evalSubIdx");
                } catch (e) {}
                setEvaluateSub(null);
                setEvalOverrides({});
                setEvalSectionFilter("all_sections");
                if (typeof window !== "undefined") window.scrollTo(0, 0);
              }}
            >
              <i className="ti ti-arrow-left text-lg"></i>{" "}
              <span className="hidden sm:inline">Back to Vault</span>
            </button>

            <div className="hidden md:flex items-center gap-2 px-4 py-2 bg-blue-50 text-blue-700 rounded-lg font-black text-[11px] uppercase tracking-widest border border-blue-100">
              <i className="ti ti-pencil-check text-base"></i> Evaluation Mode
            </div>

            <button
              className="flex items-center gap-2 px-4 py-2 sm:px-6 sm:py-2.5 bg-emerald-600 text-white font-bold rounded-xl shadow-lg shadow-emerald-600/30 hover:bg-emerald-700 hover:-translate-y-0.5 transition-all active:scale-95"
              onClick={() => setModalType("audit")}
            >
              <i className="ti ti-device-floppy text-lg"></i>{" "}
              <span>
                Save <span className="hidden sm:inline">Evaluation</span>
              </span>
            </button>
          </div>

          {/* EXAMINER PRO DASHBOARD (Ultra-Compact, Data-Driven) */}
          <div className="flex flex-col gap-4 mb-8 mt-2">
            {/* 1. COMPACT HERO CARD */}
            <div className="bg-slate-900 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row justify-between items-center gap-5 shadow-lg border border-slate-800 relative overflow-hidden">
              {/* Subtle Background Glow */}
              <div className="absolute top-0 right-0 w-48 h-48 bg-blue-600/20 rounded-full blur-3xl pointer-events-none -translate-y-1/2 translate-x-1/4"></div>

              {/* Left Info */}
              <div className="w-full sm:w-auto flex flex-col items-center sm:items-start text-center sm:text-left z-10">
                <div className="text-[10px] font-extrabold text-blue-400 uppercase tracking-widest mb-1">
                  Evaluating: {evaluateSub.test.title}
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-white mb-2 leading-tight">
                  {evaluateSub.sub.name}
                </h2>
                <div className="flex flex-wrap justify-center sm:justify-start items-center gap-2 text-xs font-semibold text-slate-300">
                  {evaluateSub.sub.roll && (
                    <span className="bg-slate-800 px-2.5 py-1 rounded-md border border-slate-700">
                      Roll: {evaluateSub.sub.roll}
                    </span>
                  )}
                  <span className="bg-slate-800 px-2.5 py-1 rounded-md border border-slate-700 flex items-center gap-1">
                    <i className="ti ti-clock opacity-70"></i>{" "}
                    {evaluateSub.sub.time}
                  </span>
                </div>
              </div>

              {/* Right Score */}
              <div className="flex items-center gap-4 z-10 w-full sm:w-auto justify-center sm:justify-end">
                <div className="flex flex-col items-end">
                  <div className="text-[10px] font-extrabold text-emerald-400 uppercase tracking-widest mb-1">
                    Total Score
                  </div>
                  <div className="bg-slate-800/80 px-3 py-1 rounded-lg border border-slate-700 flex items-center gap-1.5 shadow-inner">
                    <span className="text-2xl font-black text-white">
                      {evaluateSub.sub.score}
                    </span>
                    <span className="text-sm font-bold text-slate-500">
                      / {evaluateSub.test.totalMarks}
                    </span>
                  </div>
                </div>
                {/* Circular Accuracy Indicator */}
                <div className="w-14 h-14 rounded-full border-4 border-slate-700 flex flex-col items-center justify-center shrink-0 relative bg-slate-800">
                  {/* Green ring based on percentage (Simplified CSS representation) */}
                  <div
                    className="absolute inset-[-4px] rounded-full border-4 border-emerald-500 opacity-50"
                    style={{
                      clipPath: `polygon(0 0, 100% 0, 100% ${(evaluateSub.sub.score / evaluateSub.test.totalMarks) * 100}%, 0 ${(evaluateSub.sub.score / evaluateSub.test.totalMarks) * 100}%)`,
                    }}
                  ></div>
                  <span className="text-[13px] font-black text-white z-10">
                    {(
                      (evaluateSub.sub.score / evaluateSub.test.totalMarks) *
                      100
                    ).toFixed(0)}
                    %
                  </span>
                </div>
              </div>
            </div>

            {/*   2. SLEEK PERFORMANCE & SECTIONS (Replaces Bulky 4-Grid)   */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              {/* Left: One-Line Smart Progress Bar */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-center">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-[11px] font-extrabold text-slate-400 uppercase tracking-widest">
                    <i className="ti ti-chart-bar text-blue-500 text-sm"></i>{" "}
                    Performance Bar
                  </h3>
                  <span className="text-[11px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                    {evaluateSub.test.questions.length} Qs Total
                  </span>
                </div>

                {/* Stacked Bar */}
                <div className="flex h-3.5 rounded-full overflow-hidden mb-4 bg-slate-100 shadow-inner">
                  <div
                    style={{
                      width: `${(evaluateSub.sub.correct / evaluateSub.test.questions.length) * 100}%`,
                    }}
                    className="bg-emerald-500"
                  ></div>
                  <div
                    style={{
                      width: `${(evaluateSub.sub.wrong / evaluateSub.test.questions.length) * 100}%`,
                    }}
                    className="bg-rose-500"
                  ></div>
                  <div
                    style={{
                      width: `${(evaluateSub.sub.skipped / evaluateSub.test.questions.length) * 100}%`,
                    }}
                    className="bg-slate-300"
                  ></div>
                </div>

                {/* Legends */}
                <div className="flex justify-between items-center text-[12px] font-bold">
                  <span className="flex items-center gap-1.5 text-emerald-700">
                    <span className="w-2.5 h-2.5 bg-emerald-500 rounded-full"></span>{" "}
                    {evaluateSub.sub.correct} Correct
                  </span>
                  <span className="flex items-center gap-1.5 text-rose-700">
                    <span className="w-2.5 h-2.5 bg-rose-500 rounded-full"></span>{" "}
                    {evaluateSub.sub.wrong} Wrong
                  </span>
                  <span className="flex items-center gap-1.5 text-slate-500">
                    <span className="w-2.5 h-2.5 bg-slate-300 rounded-full"></span>{" "}
                    {evaluateSub.sub.skipped} Skipped
                  </span>
                </div>
              </div>

              {/* Right: Ultra-Thin Section Marks */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col">
                <h3 className="text-[11px] font-extrabold text-slate-400 uppercase tracking-widest mb-3 flex items-center gap-1.5">
                  <i className="ti ti-category text-indigo-500 text-sm"></i>{" "}
                  Section-Wise Score
                </h3>
                <div className="flex-1 flex flex-col gap-1 overflow-y-auto max-h-[90px] custom-scrollbar pr-1">
                  {(() => {
                    const secStats = {};
                    const sectionsList = evaluateSub.test.sections || [];
                    if (sectionsList.length === 0)
                      secStats["General Paper"] = { earned: 0, total: 0 };
                    else
                      sectionsList.forEach(
                        (s) => (secStats[s] = { earned: 0, total: 0 }),
                      );

                    evaluateSub.sub.details.forEach((d, idx) => {
                      const qIdx = d.q?.index !== undefined ? d.q.index : idx;
                      const masterQ = evaluateSub.test.questions?.[qIdx];
                      const sec =
                        masterQ?.section ||
                        d.q?.section ||
                        sectionsList[0] ||
                        "General Paper";
                      if (!secStats[sec])
                        secStats[sec] = { earned: 0, total: 0 };
                      const qMarks = Number(masterQ?.marks || d.q?.marks || 0);
                      secStats[sec].total += qMarks;
                      secStats[sec].earned += Number(d.earned || 0);
                    });

                    return Object.keys(secStats).map((sec, idx) => {
                      const sData = secStats[sec];
                      const pct =
                        sData.total > 0
                          ? ((sData.earned / sData.total) * 100).toFixed(0)
                          : 0;

                      return (
                        <div
                          key={sec}
                          className={`flex items-center justify-between py-1.5 px-2 rounded hover:bg-slate-50 ${idx !== Object.keys(secStats).length - 1 ? "border-b border-slate-100" : ""}`}
                        >
                          <div className="font-bold text-[12.5px] text-slate-700 truncate mr-2 flex items-center gap-1.5">
                            <i className="ti ti-folder text-slate-400 text-[14px]"></i>{" "}
                            {sec}
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-[12.5px] font-black text-slate-800">
                              {Number(sData.earned.toFixed(2))}{" "}
                              <span className="text-[10px] font-bold text-slate-400">
                                / {sData.total}
                              </span>
                            </div>
                            <div
                              className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded w-10 text-center ${pct >= 75 ? "bg-emerald-100 text-emerald-700" : pct >= 40 ? "bg-amber-100 text-amber-700" : "bg-rose-100 text-rose-700"}`}
                            >
                              {pct}%
                            </div>
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>
            </div>

            {/*   3. SMART PROCTORING SHUTTER (Accordion UI)   */}
            {(() => {
              const logs =
                evaluateSub.sub.cheatLogs ||
                evaluateSub.sub.antiCheatLogs ||
                evaluateSub.sub.logs ||
                evaluateSub.sub.events ||
                evaluateSub.sub.warnings ||
                [];
              const isClean = logs.length === 0;

              // Logic to check if student was auto-kicked (either 3+ warnings or explicit 'auto-submit' string)
              const isKicked =
                logs.length >= 3 ||
                logs.some((l) =>
                  typeof l === "string"
                    ? l.toLowerCase().includes("auto-submit") ||
                      l.toLowerCase().includes("violat")
                    : (l.reason || l.msg || l.event || "")
                        .toLowerCase()
                        .includes("auto-submit"),
                );

              // Dynamic styles based on status
              const sStyle = isClean
                ? {
                    bg: "bg-emerald-50 border-emerald-200",
                    text: "text-emerald-700",
                    icon: "ti-shield-check",
                    badge: "bg-emerald-100 text-emerald-800",
                  }
                : isKicked
                  ? {
                      bg: "bg-rose-50 border-rose-200",
                      text: "text-rose-700",
                      icon: "ti-ban",
                      badge:
                        "bg-rose-600 text-white shadow-sm shadow-rose-500/30",
                    }
                  : {
                      bg: "bg-amber-50 border-amber-200",
                      text: "text-amber-700",
                      icon: "ti-alert-triangle",
                      badge:
                        "bg-amber-500 text-white shadow-sm shadow-amber-500/30",
                    };

              return (
                <details
                  className={`group rounded-2xl border shadow-sm overflow-hidden transition-all duration-300 ${sStyle.bg}`}
                >
                  <summary className="cursor-pointer p-4 flex items-center justify-between select-none hover:bg-black/5 transition-colors list-none [&::-webkit-details-marker]:hidden">
                    <div className="flex flex-wrap items-center gap-3 md:gap-4 w-full md:w-auto">
                      {/*   NAYA: DYNAMIC TIME TAKEN BADGE   */}
                      <div className="flex items-center gap-1.5 text-slate-700 font-bold text-[13px] bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-sm shrink-0">
                        <i className="ti ti-clock text-slate-500"></i>
                        {(() => {
                          let displayTimeStr = evaluateSub.sub.timeTaken || (
                            <span className="opacity-60 text-[11px]">N/A</span>
                          );
                          if (evaluateSub.sub.timeSpentPerQuestion) {
                            let totalSecs = 0;
                            evaluateSub.sub.details.forEach((dt, idx) => {
                              const qIdx =
                                dt.q?.index !== undefined ? dt.q.index : idx;
                              const masterQ =
                                evaluateSub.test.questions?.[qIdx];
                              const sec =
                                masterQ?.section ||
                                dt.q?.section ||
                                evaluateSub.test.sections?.[0] ||
                                "General";
                              if (
                                evalSectionFilter === "all_sections" ||
                                sec === evalSectionFilter
                              ) {
                                totalSecs +=
                                  evaluateSub.sub.timeSpentPerQuestion[
                                    qIdx
                                  ] !== undefined
                                    ? evaluateSub.sub.timeSpentPerQuestion[
                                        qIdx
                                      ]
                                    : evaluateSub.sub.timeSpentPerQuestion[
                                        idx
                                      ] || 0;
                              }
                            });
                            if (totalSecs > 0)
                              displayTimeStr = formatQTime(totalSecs);
                          }
                          return (
                            <>
                              {evalSectionFilter === "all_sections"
                                ? "Total: "
                                : "Section: "}{" "}
                              {displayTimeStr}
                            </>
                          );
                        })()}
                      </div>

                      {/* Dynamic Status Title */}
                      <div
                        className={`flex items-center gap-2 font-black text-[14px] ${sStyle.text}`}
                      >
                        <i className={`ti ${sStyle.icon} text-lg`}></i>
                        {isClean
                          ? "Clean Session (No Flags)"
                          : isKicked
                            ? "AUTO-KICKED / SUBMITTED"
                            : `${logs.length} Warning(s) Recorded`}
                      </div>
                    </div>

                    <div
                      className={`w-8 h-8 rounded-full bg-white flex items-center justify-center ${sStyle.text} border ${sStyle.border} shadow-sm group-open:bg-current group-open:text-white transition-all transform group-open:rotate-180 shrink-0`}
                    >
                      <i className="ti ti-chevron-down"></i>
                    </div>
                  </summary>

                  {/* Shutter Content (Opens smoothly on click) */}
                  <div className={`p-4 border-t bg-white/50 ${sStyle.border}`}>
                    {isClean ? (
                      <div className="text-[13px] font-bold text-emerald-700 flex items-center gap-2">
                        <i className="ti ti-check bg-emerald-200 p-0.5 rounded-full"></i>
                        The system did not detect any tab-switching or
                        suspicious behavior during the exam.
                      </div>
                    ) : (
                      <div className="max-h-[120px] overflow-y-auto custom-scrollbar flex flex-col gap-2 pr-2">
                        {logs.map((log, idx) => {
                          let cleanReason = "Suspicious Activity",
                            cleanTime = "";
                          if (typeof log === "string") {
                            try {
                              const parsed = JSON.parse(log);
                              cleanReason =
                                parsed.reason || parsed.event || log;
                              cleanTime = parsed.time || "";
                            } catch (e) {
                              cleanReason = log;
                            }
                          } else {
                            cleanReason =
                              log.reason ||
                              log.msg ||
                              log.event ||
                              "Alert Recorded";
                            cleanTime = log.time || "";
                          }

                          return (
                            <div
                              key={idx}
                              className="text-[12px] font-bold text-slate-700 flex items-start gap-2 leading-tight bg-white p-2 rounded-lg border border-slate-200 shadow-sm"
                            >
                              <div className="bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded text-[10px] font-black uppercase tracking-wider shrink-0 mt-0.5">
                                #{idx + 1}
                              </div>
                              <span className="flex-1 break-words mt-0.5">
                                {cleanReason}
                              </span>
                              {cleanTime && (
                                <span className="shrink-0 px-2 py-0.5 bg-slate-100 text-slate-600 text-[10px] rounded uppercase font-black tracking-wider border border-slate-200 mt-0.5">
                                  {cleanTime}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </details>
              );
            })()}
          </div>

          {/*   MINIMALIST & ADVANCED FILTERS (Apple/Stripe Style) - EXAMINER MODE   */}
          <div className="mb-6 border-b border-slate-200 pb-5 mt-8">
            <div className="flex flex-col gap-4">
              {/* Header & Status Filters */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <h3 className="text-[17px] font-extrabold text-slate-800 flex items-center gap-2 tracking-tight">
                  <i className="ti ti-adjustments-horizontal text-blue-600 text-xl"></i>{" "}
                  Evaluation Filters
                </h3>

                {(() => {
                  const secDetails = evaluateSub.sub.details.filter(
                    (d, idx) => {
                      const qIdx = d.q?.index !== undefined ? d.q.index : idx;
                      const masterQ = evaluateSub.test.questions?.[qIdx];
                      const sec =
                        masterQ?.section ||
                        d.q?.section ||
                        evaluateSub.test.sections?.[0] ||
                        "General";
                      return (
                        evalSectionFilter === "all_sections" ||
                        sec === evalSectionFilter
                      );
                    },
                  );
                  const countAll = secDetails.length;
                  const countCorrect = secDetails.filter(
                    (d) => d.status === "correct" || d.status === "partial",
                  ).length;
                  const countWrong = secDetails.filter(
                    (d) => d.status === "wrong",
                  ).length;
                  const countSkipped = secDetails.filter(
                    (d) =>
                      d.status === "skipped" ||
                      d.status === "submitted" ||
                      d.status === "evaluated" ||
                      d.status === "extra_optional_ignored",
                  ).length;

                  return (
                    <div className="inline-flex bg-slate-100/80 p-1.5 rounded-xl overflow-x-auto scrollbar-hide -webkit-overflow-scrolling-touch border border-slate-200/60 w-full md:w-auto">
                      <button
                        className={`flex-shrink-0 flex items-center justify-center px-4 py-1.5 rounded-lg text-sm font-bold transition-all duration-200 ${evalFilter === "all" ? "bg-white text-blue-700 shadow-sm ring-1 ring-black/5" : "text-slate-500 hover:text-slate-800"}`}
                        onClick={() => changeEvalStatus("all")}
                      >
                        All{" "}
                        <span
                          className={`ml-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-black ${evalFilter === "all" ? "bg-blue-100 text-blue-700" : "bg-slate-200 text-slate-500"}`}
                        >
                          {countAll}
                        </span>
                      </button>

                      <button
                        className={`flex-shrink-0 flex items-center justify-center px-4 py-1.5 rounded-lg text-sm font-bold transition-all duration-200 ${evalFilter === "correct" ? "bg-white text-emerald-700 shadow-sm ring-1 ring-black/5" : "text-slate-500 hover:text-slate-800"}`}
                        onClick={() => changeEvalStatus("correct")}
                      >
                        Correct{" "}
                        <span
                          className={`ml-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-black ${evalFilter === "correct" ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-500"}`}
                        >
                          {countCorrect}
                        </span>
                      </button>

                      <button
                        className={`flex-shrink-0 flex items-center justify-center px-4 py-1.5 rounded-lg text-sm font-bold transition-all duration-200 ${evalFilter === "wrong" ? "bg-white text-rose-700 shadow-sm ring-1 ring-black/5" : "text-slate-500 hover:text-slate-800"}`}
                        onClick={() => changeEvalStatus("wrong")}
                      >
                        Wrong{" "}
                        <span
                          className={`ml-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold ${evalFilter === "wrong" ? "bg-rose-100 text-rose-700" : "bg-slate-200 text-slate-500"}`}
                        >
                          {countWrong}
                        </span>
                      </button>

                      <button
                        className={`flex-shrink-0 flex items-center justify-center px-4 py-1.5 rounded-lg text-sm font-bold transition-all duration-200 ${evalFilter === "skipped" ? "bg-white text-slate-800 shadow-sm ring-1 ring-black/5" : "text-slate-500 hover:text-slate-800"}`}
                        onClick={() => changeEvalStatus("skipped")}
                      >
                        Pending{" "}
                        <span
                          className={`ml-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-black ${evalFilter === "skipped" ? "bg-slate-200 text-slate-800" : "bg-slate-200 text-slate-500"}`}
                        >
                          {countSkipped}
                        </span>
                      </button>
                    </div>
                  );
                })()}
              </div>

              {/* Section Filters (Sleek Pills) */}
              {evaluateSub.test.sections &&
                evaluateSub.test.sections.length > 0 && (
                  <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide -webkit-overflow-scrolling-touch">
                    <button
                      className={`flex-shrink-0 px-4 py-1.5 rounded-full text-[13px] font-bold transition-all duration-200 border ${evalSectionFilter === "all_sections" ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-500 border-slate-200 hover:border-slate-300 hover:bg-slate-50"}`}
                      onClick={() => changeEvalSection("all_sections")}
                    >
                      All Sections
                    </button>
                    {evaluateSub.test.sections.map((sec, idx) => (
                      <button
                        key={idx}
                        className={`flex-shrink-0 px-4 py-1.5 rounded-full text-[13px] font-bold transition-all duration-200 border ${evalSectionFilter === sec ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-500 border-slate-200 hover:border-slate-300 hover:bg-slate-50"}`}
                        onClick={() => changeEvalSection(sec)}
                      >
                        {sec}
                      </button>
                    ))}
                  </div>
                )}
            </div>
          </div>

          {/*   PREMIUM QUESTION REVIEW CARDS (Examiner Mode - Split Grid)   */}
          <div
            style={{
              minHeight: "50vh",
              opacity: isEvalMathReady ? 1 : 0.85,
              transition: "opacity 0.15s ease-out",
            }}
            className="flex flex-col gap-6"
          >
            {/* CSS Hack for SVGs */}
            <style>{`.svg-eval-container svg { max-width: 100%; height: auto; max-height: 280px; min-height: 100px; }`}</style>

            {evaluateSub.sub.details
              .filter((d, index) => {
                const qIdx = d.q?.index !== undefined ? d.q.index : index;
                const masterQ = evaluateSub.test.questions?.[qIdx];
                const sec =
                  masterQ?.section ||
                  d.q?.section ||
                  evaluateSub.test.sections?.[0] ||
                  "General";
                let secMatch =
                  evalSectionFilter === "all_sections" ||
                  sec === evalSectionFilter;
                let sMatch =
                  evalFilter === "all" ||
                  d.status === evalFilter ||
                  (evalFilter === "skipped" &&
                    (d.status === "submitted" ||
                      d.status === "evaluated" ||
                      d.status === "extra_optional_ignored"));
                return sMatch && secMatch;
              })
              .map((d, index) => {
                const originalQIdx =
                  d.q?.index !== undefined
                    ? d.q.index
                    : evaluateSub.sub.details.indexOf(d);

                // 🛡️ ARCHITECTURE FIX: Fetch full question with options from the master test array!
                const masterQ =
                  evaluateSub.test.questions?.[originalQIdx];
                const q = masterQ || d.q;
                const qSec =
                  masterQ?.section ||
                  d.q?.section ||
                  evaluateSub.test.sections?.[0] ||
                  null;

                const ans = d.ans;

                const statusColors = {
                  correct: {
                    bg: "bg-emerald-50",
                    border: "border-emerald-200",
                    text: "text-emerald-800",
                    icon: "ti-circle-check",
                    header: "bg-emerald-100/50",
                  },
                  wrong: {
                    bg: "bg-rose-50",
                    border: "border-rose-200",
                    text: "text-rose-800",
                    icon: "ti-circle-x",
                    header: "bg-rose-100/50",
                  },
                  partial: {
                    bg: "bg-amber-50",
                    border: "border-amber-200",
                    text: "text-amber-800",
                    icon: "ti-adjustments-alt",
                    header: "bg-amber-100/50",
                  },
                  evaluated: {
                    bg: "bg-blue-50",
                    border: "border-blue-200",
                    text: "text-blue-800",
                    icon: "ti-pencil",
                    header: "bg-blue-100/50",
                  },
                  submitted: {
                    bg: "bg-indigo-50",
                    border: "border-indigo-200",
                    text: "text-indigo-800",
                    icon: "ti-file-search",
                    header: "bg-indigo-100/50",
                  },
                  extra_optional_ignored: {
                    bg: "bg-slate-50",
                    border: "border-slate-300",
                    text: "text-slate-600",
                    icon: "ti-ban",
                    header: "bg-slate-100/60",
                  },
                  skipped: {
                    bg: "bg-slate-50",
                    border: "border-slate-200",
                    text: "text-slate-700",
                    icon: "ti-minus",
                    header: "bg-slate-100/50",
                  },
                };

                const sColor = statusColors[d.status] || statusColors.skipped;
                let userSel = Array.isArray(ans.val)
                  ? ans.val
                  : ans.val !== null
                    ? [ans.val]
                    : [];
                let corrSel = q.correct || [];

                return (
                  <div
                    key={originalQIdx}
                    className={`bg-white rounded-2xl border ${sColor.border} overflow-hidden shadow-sm hover:shadow-md transition-all duration-300 transform hover:-translate-y-1`}
                  >
                    {/* Header Section */}
                    <div
                      className={`px-4 py-3 ${sColor.header} border-b ${sColor.border} flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                    >
                      <div
                        className={`flex items-center gap-2 font-black ${sColor.text} text-[15px]`}
                      >
                        <i className={`ti ${sColor.icon} text-[20px]`}></i>
                        <span>
                          Q{originalQIdx + 1}{" "}
                          <span className="opacity-40 mx-1">|</span>{" "}
                          <span className="font-semibold text-xs uppercase tracking-wide">
                            {getLabel(q.type)}
                          </span>
                        </span>
                      </div>
                      <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                        {qSec && (
                          <span
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200 shadow-sm flex items-center gap-1.5"
                            title={`Section: ${qSec}`}
                          >
                            <i className="ti ti-folder text-purple-500 text-xs"></i>{" "}
                            {qSec}
                          </span>
                        )}
                        {d.status === "extra_optional_ignored" && (
                          <span
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200 shadow-sm flex items-center gap-1.5"
                            title="Question was skipped/ignored because section attempt limit was reached"
                          >
                            <i className="ti ti-info-circle text-amber-600 text-xs"></i>{" "}
                            Optional (Ignored)
                          </span>
                        )}

                        {/*  NAYA: INDIVIDUAL QUESTION TIME BADGE  */}
                        <span
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold bg-white border border-slate-200 text-slate-600 shadow-sm flex items-center gap-1.5"
                          title="Time taken by student on this question"
                        >
                          <i className="ti ti-stopwatch text-slate-400 text-sm"></i>
                          {formatQTime(
                            evaluateSub.sub.timeSpentPerQuestion?.[
                              originalQIdx
                            ],
                          )}
                        </span>

                        <span className="px-3 py-1.5 rounded-lg text-[11px] font-extrabold bg-slate-800 text-white shadow-sm flex items-center gap-1.5">
                          <i className="ti ti-target"></i> Earned:{" "}
                          {d.earned || 0} / {q.marks}
                        </span>
                      </div>
                    </div>

                    {/* Split Grid Body Section */}
                    <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-6 w-full">
                      {/* LEFT COLUMN: Question Text & Universal Figure */}
                      <div className="flex flex-col gap-4">
                        <StaticMath
                          isBlock={true}
                          html={q.text}
                          className="text-[15px] sm:text-[16px] leading-relaxed text-slate-800 font-semibold whitespace-normal break-words"
                        />

                        {q.figureType &&
                          q.figureType !== "none" &&
                          q.figureData && (
                            <div className="flex justify-center w-full bg-slate-50/50 p-2 rounded-xl border border-slate-100">
                              {(q.figureType === "image" ||
                                q.figureType === "url") && (
                                <div className="bg-white p-2 rounded-lg border border-slate-200 shadow-sm">
                                  <img
                                    src={q.figureData}
                                    alt="Figure"
                                    className="max-w-full max-h-[220px] object-contain"
                                    onError={(e) => {
                                      e.target.onerror = null;
                                      e.target.src =
                                        "https://via.placeholder.com/400x150/f8fafc/ef4444?text=Image+Load+Failed";
                                    }}
                                  />
                                </div>
                              )}
                              {q.figureType === "svg" && (
                                <div
                                  className="svg-eval-container w-full bg-white p-3 rounded-lg border border-slate-200 shadow-sm flex justify-center overflow-x-auto"
                                  dangerouslySetInnerHTML={{
                                    __html: sanitizeSvg(q.figureData),
                                  }}
                                />
                              )}
                              {q.figureType === "smiles" && (
                                <div className="bg-white p-2 rounded-lg border border-slate-200 shadow-sm inline-block">
                                  <SmilesViewer
                                    smilesCode={q.figureData}
                                    width={200}
                                    height={200}
                                  />
                                </div>
                              )}
                              {/*   SMART TIKZ FIX   */}
                              {q.figureType === "tikz" && (
                                <div className="hide-scroll max-w-full overflow-x-auto bg-white p-2 rounded-lg border border-slate-200 shadow-sm inline-block">
                                  <img
                                    src={`https://i.upmath.me/svg/${encodeURIComponent(
                                      q.figureData.includes(
                                        "\\begin{tikzpicture}",
                                      )
                                        ? q.figureData
                                        : "\\begin{tikzpicture}\n" +
                                            q.figureData +
                                            "\n\\end{tikzpicture}",
                                    )}`}
                                    alt="Math Graphic"
                                    className="max-w-full max-h-[200px] object-contain"
                                    onError={(e) => {
                                      e.target.onerror = null;
                                      e.target.src =
                                        "https://via.placeholder.com/400x150/f8fafc/ef4444?text=TikZ+Failed";
                                    }}
                                  />
                                </div>
                              )}
                            </div>
                          )}

                        {/* Fallback Legacy Image */}
                        {!q.figureType && q.imgUrl && (
                          <div className="flex justify-center w-full bg-slate-50/50 p-2 rounded-xl border border-slate-100">
                            <img
                              src={q.imgUrl}
                              className="max-w-full max-h-[220px] rounded-lg border border-slate-200 object-contain bg-white shadow-sm"
                              alt="Legacy Figure"
                            />
                          </div>
                        )}
                      </div>

                      {/* RIGHT COLUMN: Options, Logic, Audit & Override */}
                      <div className="flex flex-col gap-4">
                        {/* MCQ / MSQ Options */}
                        {(q.type === "mcq" || q.type === "msq") && (
                          <div className="flex flex-col gap-2.5">
                            {q.options.map((o, j) => {
                              let isUser = userSel.includes(j);
                              let isCorr = corrSel.includes(j);
                              let optBg = "bg-slate-50",
                                optBorder = "border-slate-200",
                                optText = "text-slate-700",
                                iconUi = null;

                              if (isCorr && isUser) {
                                optBg =
                                  "bg-emerald-50 shadow-[0_0_0_1px_#10b981]";
                                optBorder = "border-emerald-500";
                                optText = "text-emerald-900 font-bold";
                                iconUi = (
                                  <i className="ti ti-check text-xl text-emerald-600"></i>
                                );
                              } else if (isCorr && !isUser) {
                                optBg = "bg-white border-dashed border-2";
                                optBorder = "border-emerald-400";
                                optText = "text-emerald-800 font-bold";
                                iconUi = (
                                  <i className="ti ti-check text-xl text-emerald-400 opacity-60"></i>
                                );
                              } else if (!isCorr && isUser) {
                                optBg = "bg-rose-50 shadow-[0_0_0_1px_#ef4444]";
                                optBorder = "border-rose-500";
                                optText = "text-rose-900 font-bold";
                                iconUi = (
                                  <i className="ti ti-x text-xl text-rose-600"></i>
                                );
                              }

                              return (
                                <div
                                  key={j}
                                  className={`flex items-start gap-3 p-3 rounded-xl border-2 ${optBg} ${optBorder} transition-all w-full overflow-hidden`}
                                >
                                  <div
                                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 border-2 bg-white ${isCorr && isUser ? "border-emerald-500 text-emerald-600" : !isCorr && isUser ? "border-rose-500 text-rose-600" : "border-slate-300 text-slate-500"}`}
                                  >
                                    {String.fromCharCode(65 + j)}
                                  </div>
                                  <div className="flex-1 flex flex-col gap-1.5 min-w-0 pt-0.5">
                                    {o.startsWith("[smiles]") ? (
                                      <div className="bg-white p-1.5 rounded-lg border border-slate-200 inline-block w-fit pointer-events-none">
                                        <SmilesViewer
                                          smilesCode={o
                                            .replace("[smiles]", "")
                                            .trim()}
                                          width={120}
                                          height={120}
                                        />
                                      </div>
                                    ) : (
                                      <StaticMath
                                        isBlock={true}
                                        html={o}
                                        className={`text-[14px] sm:text-[14.5px] whitespace-normal break-words ${optText}`}
                                      />
                                    )}
                                    {(isUser || isCorr) && (
                                      <div className="flex gap-2 mt-1">
                                        {isUser && (
                                          <span className="text-[9px] uppercase font-extrabold bg-blue-600 text-white px-1.5 py-0.5 rounded shadow-sm">
                                            <i className="ti ti-hand-click"></i>{" "}
                                            Picked
                                          </span>
                                        )}
                                        {isCorr && (
                                          <span className="text-[9px] uppercase font-extrabold bg-emerald-500 text-white px-1.5 py-0.5 rounded shadow-sm">
                                            <i className="ti ti-key"></i> Key
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                  <div className="shrink-0 mt-0.5">
                                    {iconUi}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Integer Type */}
                        {q.type === "integer" && (
                          <div className="flex gap-3">
                            <div
                              className={`flex-1 p-3 sm:p-4 rounded-xl border-2 flex flex-col justify-center ${d.status === "correct" ? "bg-emerald-50 border-emerald-400 text-emerald-900" : "bg-rose-50 border-rose-400 text-rose-900"}`}
                            >
                              <span className="text-[10px] uppercase font-extrabold opacity-70 mb-0.5">
                                Student Answer
                              </span>
                              <strong className="text-2xl">
                                {ans.val !== null ? ans.val : "—"}
                              </strong>
                            </div>
                            <div className="flex-1 p-3 sm:p-4 rounded-xl border-2 border-emerald-400 bg-white text-emerald-900 flex flex-col justify-center relative overflow-hidden shadow-sm">
                              <i className="ti ti-key absolute -right-2 -bottom-2 text-5xl text-emerald-50"></i>
                              <span className="text-[10px] uppercase font-extrabold opacity-70 mb-0.5 relative z-10">
                                Correct Key
                              </span>
                              <strong className="text-2xl relative z-10">
                                {q.correctInt}
                              </strong>
                            </div>
                          </div>
                        )}

                        {/* Subjective Type */}
                        {q.type === "subjective" && (
                          <div className="flex flex-col gap-3">
                            <div className="p-4 rounded-xl border-2 bg-slate-50 border-slate-200 flex gap-3 items-start">
                              <div className="w-8 h-8 rounded-full bg-white border border-slate-200 flex items-center justify-center shrink-0 shadow-sm">
                                <i className="ti ti-pencil text-slate-700"></i>
                              </div>
                              <div>
                                <span className="text-[10px] uppercase font-extrabold text-slate-500 mb-1 block">
                                  Student Answer
                                </span>
                                <span className="text-[14px] leading-relaxed text-slate-800 font-medium">
                                  {ans.val || (
                                    <em className="text-slate-400">
                                      No answer written.
                                    </em>
                                  )}
                                </span>
                              </div>
                            </div>
                            {q.modelAnswer && (
                              <div className="p-4 rounded-xl border-2 bg-emerald-50 border-emerald-300 flex gap-3 items-start">
                                <div className="w-8 h-8 rounded-full bg-white border border-emerald-200 flex items-center justify-center shrink-0 shadow-sm">
                                  <i className="ti ti-bulb text-emerald-600"></i>
                                </div>
                                <div>
                                  <span className="text-[10px] uppercase font-extrabold text-emerald-700 mb-1 block">
                                    Model Answer
                                  </span>
                                  <span className="text-[14px] leading-relaxed text-emerald-900 font-medium">
                                    {q.modelAnswer}
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Smart Accordion Explanation */}
                        {q.explanation && (
                          <details className="group bg-slate-50 rounded-xl border border-slate-200 overflow-hidden transition-all duration-300">
                            <summary className="cursor-pointer p-3 sm:p-4 font-bold text-slate-700 flex items-center justify-between hover:bg-slate-100 transition-colors select-none">
                              <span className="flex items-center gap-2 text-[13px]">
                                <i className="ti ti-bulb text-lg text-slate-500"></i>{" "}
                                View Solution / Logic
                              </span>
                              <div className="w-7 h-7 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-500 group-open:bg-slate-700 group-open:text-white transition-colors">
                                <i className="ti ti-chevron-down transform group-open:rotate-180 transition-transform duration-300 text-xs"></i>
                              </div>
                            </summary>
                            <div className="p-4 border-t border-slate-200 text-[13.5px] text-slate-700 leading-relaxed font-medium bg-white">
                              <StaticMath
                                isBlock={true}
                                html={q.explanation}
                                className="math-scroll-box"
                              />
                            </div>
                          </details>
                        )}

                        {/* Audit & Overrides Zone */}
                        <div className="mt-auto flex flex-col gap-2.5 pt-4">
                          {d.auditLogs && d.auditLogs.length > 0 && (
                            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 shadow-sm relative overflow-hidden">
                              <div className="absolute top-0 left-0 w-1 h-full bg-amber-500"></div>
                              <div className="text-[10px] uppercase font-extrabold tracking-widest mb-1.5 flex items-center gap-1.5 text-amber-700">
                                <i className="ti ti-history text-sm"></i>{" "}
                                Evaluation Audit Log
                              </div>
                              <div className="flex flex-col gap-1.5 mt-2">
                                {d.auditLogs.map((log, lIdx) => (
                                  <div
                                    key={lIdx}
                                    className="bg-white px-3 py-2 rounded-lg border border-amber-100/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
                                  >
                                    <div className="flex items-center gap-2 text-[12px]">
                                      <span className="bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-black shrink-0">
                                        {log.awarded} Mk
                                      </span>
                                      <span className="text-amber-800/80 truncate max-w-[180px] italic">
                                        "{log.reason}"
                                      </span>
                                    </div>
                                    <div className="text-[9px] font-bold text-amber-500/70 uppercase tracking-wider shrink-0">
                                      {log.examiner} • {log.date.split(",")[0]}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Compact Grade Override Tool */}
                          <div className="bg-blue-50 border border-blue-200 p-3 rounded-xl flex flex-wrap items-center justify-between gap-3 shadow-sm">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0 shadow-inner">
                                <i className="ti ti-wand text-lg"></i>
                              </div>
                              <div className="flex flex-col">
                                <span className="text-[13px] font-bold text-blue-900 leading-none mb-1">
                                  Grade Override
                                </span>
                                <span className="text-[10px] font-semibold text-blue-600/70 leading-none">
                                  Update manual marks
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-blue-200 shadow-inner focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 transition-all ml-auto">
                              <input
                                type="number"
                                max={q.marks}
                                step="0.25"
                                value={
                                  evalOverrides[originalQIdx] !== undefined
                                    ? evalOverrides[originalQIdx]
                                    : d.earned || 0
                                }
                                onChange={(e) =>
                                  setEvalOverrides({
                                    ...evalOverrides,
                                    [originalQIdx]: e.target.value,
                                  })
                                }
                                className="w-14 sm:w-16 text-[15px] font-black text-blue-700 bg-transparent text-center outline-none"
                                style={{
                                  WebkitAppearance: "none",
                                  MozAppearance: "textfield",
                                }}
                              />
                              <div className="w-px h-5 bg-slate-200"></div>
                              <div className="text-[11px] font-extrabold text-slate-400 pr-1 shrink-0">
                                / {q.marks}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>

          {/*   PREMIUM AUDIT MODAL   */}
          {modalType === "audit" && (
            <div
              className="modal-bg flex items-center justify-center p-4"
              style={{
                zIndex: 10000,
                backdropFilter: "blur(8px)",
                background: "rgba(15, 23, 42, 0.7)",
              }}
            >
              <div className="bg-white w-full max-w-lg rounded-3xl overflow-hidden shadow-2xl transform transition-all animate-[popIn_0.3s_cubic-bezier(0.16,1,0.3,1)_forwards]">
                <div className="bg-amber-50 p-6 border-b border-amber-100 flex items-center gap-4">
                  <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center text-2xl shrink-0">
                    <i className="ti ti-shield-check"></i>
                  </div>
                  <div>
                    <h3 className="text-xl font-black text-amber-900 m-0">
                      Evaluation Audit
                    </h3>
                    <p className="text-xs font-bold text-amber-700/70 uppercase tracking-widest mt-1">
                      Transparency Log
                    </p>
                  </div>
                </div>

                <div className="p-6">
                  <p className="text-sm font-semibold text-slate-600 mb-5 leading-relaxed">
                    To ensure platform integrity, please provide a clear
                    justification for these manual overrides. This will be
                    visible in the student's audit trail.
                  </p>

                  <div className="mb-6">
                    <label className="text-[11px] font-extrabold text-slate-500 uppercase tracking-widest mb-2 flex items-center gap-1">
                      Reason for changing marks{" "}
                      <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      value={auditReason}
                      onChange={(e) => setAuditReason(e.target.value)}
                      placeholder="e.g., 'Awarded partial marks for using the correct formula despite calculation error.'"
                      className="w-full min-h-[100px] p-4 bg-slate-50 border-2 border-slate-200 rounded-xl focus:border-amber-400 focus:ring-4 focus:ring-amber-400/20 outline-none transition-all text-[14px] font-medium text-slate-700 resize-y custom-scrollbar"
                    ></textarea>
                  </div>

                  <div className="flex gap-3">
                    <button
                      className="flex-1 py-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-colors active:scale-95"
                      onClick={() => setModalType(null)}
                      disabled={isActionLoading}
                    >
                      Cancel
                    </button>
                    <button
                      className="flex-1 py-3.5 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl shadow-lg shadow-amber-500/30 transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                      onClick={saveEvaluation}
                      disabled={isActionLoading}
                    >
                      {isActionLoading ? (
                        <>
                          <i className="ti ti-loader animate-spin text-lg"></i>{" "}
                          Processing...
                        </>
                      ) : (
                        <>
                          <i className="ti ti-lock"></i> Confirm & Save
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : selectedTest ? (
        // ==========================================
        // VIEW 2: TEST DASHBOARD
        // ==========================================
        <div className="w-full max-w-[1360px] mx-auto px-4 sm:px-6 md:px-8 py-6 sm:py-8 animate-[fadeIn_0.3s_ease]">
          {/*   PREMIUM TEST DASHBOARD HEADER & TABS   */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
            {/* Sleek Breadcrumb Back Button */}
            <button
              className="group flex w-fit items-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 font-bold rounded-xl border border-slate-200/90 hover:border-slate-300 shadow-2xs transition-all active:scale-95 text-xs sm:text-sm cursor-pointer"
              onClick={handleBackToVault}
            >
              <i className="ti ti-arrow-left text-base text-slate-400 group-hover:text-slate-700 group-hover:-translate-x-0.5 transition-all"></i>
              <span>Back to Vault</span>
            </button>

            {/* Modern Segmented Navigation Tabs */}
            <div className="flex bg-slate-100/90 p-1 rounded-xl border border-slate-200/80 w-full sm:w-fit shadow-2xs">
              <button
                className={`flex-1 sm:flex-none flex justify-center items-center gap-2 px-5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all duration-200 cursor-pointer ${
                  activeTab === "overview"
                    ? "bg-white text-blue-700 shadow-2xs border border-slate-200/60 font-black"
                    : "text-slate-500 hover:text-slate-800"
                }`}
                onClick={() => setActiveTab("overview")}
              >
                <i className="ti ti-dashboard text-base"></i>
                <span>Overview</span>
              </button>
              <button
                className={`flex-1 sm:flex-none flex justify-center items-center gap-2 px-5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all duration-200 cursor-pointer ${
                  activeTab === "subs"
                    ? "bg-white text-blue-700 shadow-2xs border border-slate-200/60 font-black"
                    : "text-slate-500 hover:text-slate-800"
                }`}
                onClick={() => setActiveTab("subs")}
              >
                <i className="ti ti-users text-base"></i>
                <span>Subs</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                    activeTab === "subs"
                      ? "bg-blue-100 text-blue-700"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {selectedTest.submissionCount !== undefined
                    ? selectedTest.submissionCount
                    : selectedTest.submissions
                      ? selectedTest.submissions.length
                      : 0}
                </span>
              </button>
            </div>
          </div>

          {/* 🌟 1. EXECUTIVE TEST COMMAND HEADER (Clean Modern White SaaS Architecture) */}
          {!modalType && (() => {
            const stNow = Date.now();
            const stClose = selectedTest.closeDate
              ? new Date(selectedTest.closeDate).getTime()
              : null;
            const stOpen = selectedTest.openDate
              ? new Date(selectedTest.openDate).getTime()
              : null;

            let isLive = !(
              selectedTest.isActive === false ||
              (stClose && stNow > stClose)
            );
            let status = "live";
            if (!isLive) status = "closed";
            else if (stOpen && stNow < stOpen) status = "upcoming";

            const badge = getVaultSubjectBadge(selectedTest.subject);

            return (
              <div className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 border border-slate-200/90 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] mb-6 relative overflow-hidden">
                {/* Top Ambient Accent Line */}
                <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-600 via-indigo-600 to-emerald-500"></div>

                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                  {/* Left: Subject Badge + Title + Identity Chips */}
                  <div className="flex items-start sm:items-center gap-4 min-w-0 flex-1">
                    <div
                      className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center text-xl sm:text-2xl border shrink-0 ${badge.bg} shadow-2xs`}
                    >
                      <i className={badge.icon}></i>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="text-[10px] font-extrabold uppercase tracking-widest bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md border border-slate-200">
                          {selectedTest.subject || "General"}
                        </span>
                        {selectedTest.isLocal && (
                          <span className="text-[10px] font-extrabold uppercase tracking-widest bg-amber-50 text-amber-700 px-2 py-0.5 rounded-md border border-amber-200 flex items-center gap-1">
                            <i className="ti ti-device-floppy"></i> Local
                          </span>
                        )}
                        {selectedTest.radarVisible && (
                          <span className="text-[10px] font-extrabold uppercase tracking-widest bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-md border border-indigo-200 flex items-center gap-1">
                            <i className="ti ti-radar text-xs"></i> Radar Discovery
                          </span>
                        )}
                      </div>

                      <h2 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight leading-snug truncate m-0">
                        {selectedTest.title}
                      </h2>

                      {/* Identity Ribbon: Code copy, Direct Link copy, Duration, Marks */}
                      <div className="flex items-center gap-2 sm:gap-3 mt-2 text-xs font-semibold text-slate-500 flex-wrap">
                        {/* 1-Click Code Copy */}
                        <button
                          onClick={(e) =>
                            handleCopyTestCode(
                              e,
                              selectedTest.code,
                              selectedTest.id,
                            )
                          }
                          className="inline-flex items-center gap-1 font-mono text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-800 px-2 py-0.5 rounded-md border border-slate-200 font-bold transition-all cursor-pointer active:scale-95 shadow-2xs"
                          title="Click to copy test code"
                        >
                          <span className="text-slate-400">#</span>
                          <span>{selectedTest.code}</span>
                          <i
                            className={`ti ${
                              copiedCodeId === selectedTest.id
                                ? "ti-check text-emerald-600"
                                : "ti-copy text-slate-400"
                            } text-[11px]`}
                          ></i>
                        </button>

                        {/* 1-Click Join URL Copy */}
                        <button
                          onClick={(e) =>
                            handleCopyJoinLink(
                              e,
                              selectedTest.code,
                              selectedTest.id,
                            )
                          }
                          className="inline-flex items-center gap-1 text-[11px] bg-blue-50 hover:bg-blue-100 text-blue-700 px-2.5 py-0.5 rounded-md border border-blue-200/80 font-bold transition-all cursor-pointer active:scale-95 shadow-2xs"
                          title="Copy direct join link for students"
                        >
                          <i
                            className={`ti ${
                              copiedLinkId === selectedTest.id
                                ? "ti-check text-emerald-600"
                                : "ti-link"
                            } text-xs`}
                          ></i>
                          <span>
                            {copiedLinkId === selectedTest.id
                              ? "Link Copied! ✓"
                              : "Copy Join Link"}
                          </span>
                        </button>

                        <span className="text-slate-300 hidden sm:inline">
                          •
                        </span>
                        <span className="flex items-center gap-1 text-slate-600 font-medium">
                          <i className="ti ti-clock text-slate-400"></i>
                          {selectedTest.duration}m
                        </span>

                        <span className="text-slate-300 hidden sm:inline">
                          •
                        </span>
                        <span className="flex items-center gap-1 text-slate-600 font-medium">
                          <i className="ti ti-target text-slate-400"></i>
                          {selectedTest.totalMarks} Marks
                        </span>

                        <span className="text-slate-300 hidden sm:inline">
                          •
                        </span>
                        <span className="flex items-center gap-1 text-slate-600 font-medium">
                          <i className="ti ti-list-numbers text-slate-400"></i>
                          {selectedTest.questionCount ||
                            selectedTest.questions?.length ||
                            0}{" "}
                          Qs
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Real-Time Status, Projector Mode & Intake Toggle */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-3 shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                    {/* Live Candidates Badge */}
                    {liveCount > 0 ? (
                      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold shadow-2xs">
                        <span className="relative flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                        </span>
                        <span>{liveCount} Active Now</span>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 text-slate-500 border border-slate-200 text-xs font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                        <span>0 In Exam</span>
                      </div>
                    )}

                    {/* 📽️ Smartboard / Projector Mode Button */}
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => setShowProjectorModal(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs border border-indigo-200/80 transition-all cursor-pointer shadow-2xs"
                    >
                      <i className="ti ti-device-tv text-sm"></i>
                      <span>Smartboard Mode</span>
                    </motion.button>

                    {/* Intake Lock / Open Quick Toggle */}
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => toggleTestStatus(selectedTest)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer ${
                        isLive
                          ? "bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                          : "bg-emerald-600 text-white hover:bg-emerald-700 shadow-emerald-500/20"
                      }`}
                    >
                      <i
                        className={`ti ${isLive ? "ti-lock" : "ti-door-enter"} text-sm`}
                      ></i>
                      <span>{isLive ? "Lock Intake" : "Open Intake"}</span>
                    </motion.button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 🌟 2. OVERVIEW TAB BENTO COMMAND CENTER */}
          {activeTab === "overview" &&
            (() => {
              // ==========================================
              // SPA SUB-VIEW 1: EXAM CONFIGURATION STUDIO
              // ==========================================
              if (modalType === "editSettings") {
                return (
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    className="space-y-6 mb-10"
                  >
                    {/* Studio Header Bar */}
                    <div className="bg-white border border-slate-200/90 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => setModalType(null)}
                          className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0"
                          title="Back to Overview"
                        >
                          <i className="ti ti-arrow-left text-lg"></i>
                        </button>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="text-base sm:text-xl font-black text-slate-900 tracking-tight m-0">
                              Exam Configuration Studio
                            </h2>
                            <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                              Settings & Rules
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 font-medium m-0 mt-0.5">
                            Customize timing, grading penalties, access schedule, and radar visibility.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => setModalType(null)}
                          disabled={isActionLoading}
                          className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm transition-all active:scale-95 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={saveTestSettings}
                          disabled={isActionLoading}
                          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm transition-all shadow-md shadow-blue-500/25 active:scale-95 flex items-center gap-2 cursor-pointer disabled:opacity-60"
                        >
                          {isActionLoading ? (
                            <>
                              <i className="ti ti-loader animate-spin text-sm"></i>
                              <span>Saving...</span>
                            </>
                          ) : (
                            <>
                              <i className="ti ti-check text-sm"></i>
                              <span>Save Configuration</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Bento Grid Form */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                      {/* Card 1: Core Scoring & Time (7 Cols) */}
                      <div className="lg:col-span-7 bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] space-y-5">
                        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                          <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-base border border-blue-200/60">
                            <i className="ti ti-ruler-2"></i>
                          </div>
                          <div>
                            <h3 className="text-sm font-extrabold text-slate-900 m-0">Core Exam Rules</h3>
                            <p className="text-[11px] text-slate-400 font-medium m-0">Timing allowances and scoring penalties</p>
                          </div>
                        </div>

                        <div className="space-y-4">
                          {/* Duration Input */}
                          <div>
                            <label className="text-xs font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                              <span>Assessment Duration (Minutes)</span>
                              <span className="text-[11px] text-slate-400 font-medium">Currently: {editSettingsData.duration || 60} mins</span>
                            </label>
                            <div className="relative mb-2">
                              <i className="ti ti-clock absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-lg"></i>
                              <input
                                type="number"
                                min="1"
                                max="1440"
                                value={editSettingsData.duration || ""}
                                onChange={(e) => setEditSettingsData({ ...editSettingsData, duration: e.target.value })}
                                className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border-2 border-slate-200 rounded-xl text-sm font-bold text-slate-800 outline-none focus:border-blue-400 focus:bg-white transition-all"
                                placeholder="e.g. 60"
                              />
                            </div>
                            {/* Presets */}
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-1">Presets:</span>
                              {[30, 45, 60, 90, 120, 180].map((mins) => (
                                <button
                                  key={mins}
                                  type="button"
                                  onClick={() => setEditSettingsData({ ...editSettingsData, duration: mins })}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                                    Number(editSettingsData.duration) === mins
                                      ? "bg-blue-600 text-white border-blue-600 shadow-2xs"
                                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                                  }`}
                                >
                                  {mins}m
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Negative Marking */}
                          <div>
                            <label className="text-xs font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                              <span>Negative Marking Penalty per Wrong Answer</span>
                              <span className="text-[11px] text-rose-500 font-bold">
                                {Number(editSettingsData.negMarking) > 0 ? `-${editSettingsData.negMarking} Marks` : "No Penalty"}
                              </span>
                            </label>
                            <div className="relative mb-2">
                              <i className="ti ti-minus absolute left-3.5 top-1/2 -translate-y-1/2 text-rose-400 text-lg"></i>
                              <input
                                type="number"
                                step="0.25"
                                min="0"
                                value={editSettingsData.negMarking !== undefined ? editSettingsData.negMarking : 0}
                                onChange={(e) => setEditSettingsData({ ...editSettingsData, negMarking: e.target.value })}
                                className="w-full pl-10 pr-4 py-2.5 bg-rose-50/40 border-2 border-slate-200 rounded-xl text-sm font-bold text-rose-700 outline-none focus:border-rose-400 focus:bg-white transition-all"
                                placeholder="0"
                              />
                            </div>
                            {/* Presets */}
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-1">Presets:</span>
                              {[
                                { label: "0 (Off)", val: 0 },
                                { label: "-0.25", val: 0.25 },
                                { label: "-0.33", val: 0.33 },
                                { label: "-0.50", val: 0.5 },
                                { label: "-1.00", val: 1.0 },
                              ].map((item) => (
                                <button
                                  key={item.label}
                                  type="button"
                                  onClick={() => setEditSettingsData({ ...editSettingsData, negMarking: item.val })}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                                    Number(editSettingsData.negMarking) === item.val
                                      ? "bg-rose-600 text-white border-rose-600 shadow-2xs"
                                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                                  }`}
                                >
                                  {item.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Direct Entry Switch */}
                          <div className="flex items-center justify-between p-4 bg-emerald-50/60 rounded-2xl border border-emerald-200/80">
                            <div className="pr-4">
                              <div className="text-xs font-black text-emerald-950 flex items-center gap-1.5 mb-0.5">
                                <i className="ti ti-bolt text-base text-emerald-600"></i> Direct Join Access
                              </div>
                              <div className="text-[11px] text-emerald-700/80 font-medium leading-relaxed">
                                When enabled, students clicking direct links skip typing test codes and enter instructions immediately.
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setEditSettingsData({ ...editSettingsData, directEntry: !editSettingsData.directEntry })}
                              className={`w-12 h-6 rounded-full cursor-pointer relative transition-colors duration-200 shrink-0 border border-black/5 ${
                                editSettingsData.directEntry ? "bg-emerald-600" : "bg-slate-300"
                              }`}
                            >
                              <div
                                className={`absolute top-[2px] w-5 h-5 bg-white rounded-full shadow-sm transition-transform duration-200 ${
                                  editSettingsData.directEntry ? "left-6" : "left-[2px]"
                                }`}
                              ></div>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Card 2: Schedule & Radar Window (5 Cols) */}
                      <div className="lg:col-span-5 space-y-5">
                        {/* Schedule Window */}
                        <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] space-y-4">
                          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center text-base border border-indigo-200/60">
                              <i className="ti ti-calendar-time"></i>
                            </div>
                            <div>
                              <h3 className="text-sm font-extrabold text-slate-900 m-0">Intake Window</h3>
                              <p className="text-[11px] text-slate-400 font-medium m-0">Automated start and expiry schedule</p>
                            </div>
                          </div>

                          <div className="space-y-3.5">
                            <div>
                              <label className="text-xs font-bold text-slate-700 mb-1 block">
                                Intake Opens (Start Time)
                              </label>
                              <input
                                type="datetime-local"
                                value={editSettingsData.openDate || ""}
                                onChange={(e) => setEditSettingsData({ ...editSettingsData, openDate: e.target.value })}
                                className="w-full px-3.5 py-2 bg-slate-50 border-2 border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-blue-400 focus:bg-white transition-all"
                              />
                            </div>

                            <div>
                              <label className="text-xs font-bold text-slate-700 mb-1 block">
                                Intake Closes (Expiry Time)
                              </label>
                              <input
                                type="datetime-local"
                                value={editSettingsData.closeDate || ""}
                                onChange={(e) => setEditSettingsData({ ...editSettingsData, closeDate: e.target.value })}
                                className="w-full px-3.5 py-2 bg-slate-50 border-2 border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-blue-400 focus:bg-white transition-all"
                              />
                            </div>
                          </div>
                        </div>

                        {/* Radar & Broadcast */}
                        <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] space-y-4">
                          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center text-base border border-purple-200/60">
                                <i className="ti ti-radar"></i>
                              </div>
                              <div>
                                <h3 className="text-sm font-extrabold text-slate-900 m-0">Live Radar Discovery</h3>
                                <p className="text-[11px] text-slate-400 font-medium m-0">Broadcast exam to student radar</p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setEditSettingsData({ ...editSettingsData, radarVisible: !editSettingsData.radarVisible })}
                              className={`w-12 h-6 rounded-full cursor-pointer relative transition-colors duration-200 shrink-0 border border-black/5 ${
                                editSettingsData.radarVisible ? "bg-purple-600" : "bg-slate-300"
                              }`}
                            >
                              <div
                                className={`absolute top-[2px] w-5 h-5 bg-white rounded-full shadow-sm transition-transform duration-200 ${
                                  editSettingsData.radarVisible ? "left-6" : "left-[2px]"
                                }`}
                              ></div>
                            </button>
                          </div>

                          {editSettingsData.radarVisible && (
                            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}>
                              <label className="text-xs font-bold text-slate-700 mb-1 block">
                                Broadcast Note / Room Tag
                              </label>
                              <input
                                type="text"
                                value={editSettingsData.radarNote || ""}
                                onChange={(e) => setEditSettingsData({ ...editSettingsData, radarNote: e.target.value })}
                                placeholder="e.g. Hall 3B • Midterm Exam"
                                className="w-full px-3.5 py-2 bg-slate-50 border-2 border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-purple-400 focus:bg-white transition-all"
                              />
                            </motion.div>
                          )}
                        </div>

                        {/* Results Policy */}
                        <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] space-y-4">
                          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                            <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center text-base border border-teal-200/60">
                              <i className="ti ti-eye"></i>
                            </div>
                            <div>
                              <h3 className="text-sm font-extrabold text-slate-900 m-0">Result Visibility</h3>
                              <p className="text-[11px] text-slate-400 font-medium m-0">Candidate score disclosure policy</p>
                            </div>
                          </div>

                          <div className="space-y-3">
                            <select
                              value={editSettingsData.resultVis || "manual"}
                              onChange={(e) => setEditSettingsData({ ...editSettingsData, resultVis: e.target.value })}
                              className="w-full px-3.5 py-2 bg-slate-50 border-2 border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-teal-400 focus:bg-white transition-all"
                            >
                              <option value="manual">Manual Release (Default)</option>
                              <option value="instant">Instant on Submission</option>
                              <option value="scheduled">Scheduled Auto-Publish</option>
                            </select>

                            {editSettingsData.resultVis === "scheduled" && (
                              <div>
                                <label className="text-xs font-bold text-slate-700 mb-1 block">Publish Date & Time</label>
                                <input
                                  type="datetime-local"
                                  value={editSettingsData.resultPublishTime || ""}
                                  onChange={(e) => setEditSettingsData({ ...editSettingsData, resultPublishTime: e.target.value })}
                                  className="w-full px-3.5 py-2 bg-slate-50 border-2 border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-teal-400 focus:bg-white transition-all"
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                );
              }

              // ==========================================
              // SPA SUB-VIEW 2: CLASS PERFORMANCE ANALYTICS
              // ==========================================
              if (modalType === "analytics") {
                const safeSubs = Array.isArray(selectedTest.submissions)
                  ? selectedTest.submissions.filter(Boolean)
                  : Object.values(selectedTest.submissions || {}).filter(Boolean);

                const totalSubs = safeSubs.length;
                const totalMarks = Number(selectedTest.totalMarks) || 100;
                const scores = safeSubs.map((s) => Number(s.score) || 0);
                const highestScore = scores.length > 0 ? Math.max(...scores) : 0;
                const lowestScore = scores.length > 0 ? Math.min(...scores) : 0;
                const avgScoreVal = scores.length > 0 ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : 0;
                const avgPct = totalMarks > 0 ? Math.min(100, Math.round((Number(avgScoreVal) / totalMarks) * 100)) : 0;

                const passThreshold = totalMarks * 0.4;
                const passCount = scores.filter((s) => s >= passThreshold).length;
                const passRate = totalSubs > 0 ? Math.round((passCount / totalSubs) * 100) : 0;

                // Brackets: 0-25%, 26-50%, 51-75%, 76-100%
                const brackets = [0, 0, 0, 0];
                scores.forEach((s) => {
                  const pct = totalMarks > 0 ? (s / totalMarks) * 100 : 0;
                  if (pct <= 25) brackets[0]++;
                  else if (pct <= 50) brackets[1]++;
                  else if (pct <= 75) brackets[2]++;
                  else brackets[3]++;
                });
                const maxBracketCount = Math.max(...brackets, 1);

                // Toughest & Easiest
                const qStats = (selectedTest.questions || []).map((q, idx) => {
                  let wrongCount = 0;
                  let correctCount = 0;
                  let skippedCount = 0;

                  safeSubs.forEach((sub) => {
                    const detail = (sub.details || []).find((d, dIdx) => (d.q?.index !== undefined ? d.q.index : dIdx) === idx);
                    if (!detail) {
                      skippedCount++;
                    } else if (Number(detail.earned || 0) > 0) {
                      correctCount++;
                    } else if (detail.status === "skipped") {
                      skippedCount++;
                    } else {
                      wrongCount++;
                    }
                  });

                  return {
                    idx,
                    text: q.text || `Question ${idx + 1}`,
                    type: q.type || "mcq",
                    marks: q.marks || 1,
                    wrongCount,
                    correctCount,
                    skippedCount,
                    accuracy: totalSubs > 0 ? Math.round((correctCount / totalSubs) * 100) : 0,
                  };
                });

                const toughestQs = [...qStats].sort((a, b) => b.wrongCount - a.wrongCount).slice(0, 3);
                const easiestQs = [...qStats].sort((a, b) => b.correctCount - a.correctCount).slice(0, 3);

                const leaderboard = [...safeSubs]
                  .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))
                  .slice(0, 5);

                return (
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    className="space-y-6 mb-10"
                  >
                    {/* Analytics Studio Header */}
                    <div className="bg-white border border-slate-200/90 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => setModalType(null)}
                          className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0"
                          title="Back to Overview"
                        >
                          <i className="ti ti-arrow-left text-lg"></i>
                        </button>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="text-base sm:text-xl font-black text-slate-900 tracking-tight m-0">
                              Class Performance Analytics
                            </h2>
                            <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                              Live Studio
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 font-medium m-0 mt-0.5">
                            Comprehensive statistical distribution, item analysis, and student leaderboard.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => exportToCSV(selectedTest)}
                          disabled={totalSubs === 0}
                          className="px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 font-bold text-xs sm:text-sm transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <i className="ti ti-download text-sm"></i>
                          <span>Export CSV</span>
                        </button>
                        <button
                          onClick={() => setModalType(null)}
                          className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm transition-all active:scale-95 cursor-pointer"
                        >
                          Done
                        </button>
                      </div>
                    </div>

                    {totalSubs === 0 ? (
                      <div className="bg-white border border-slate-200/90 rounded-2xl sm:rounded-3xl p-10 text-center shadow-2xs">
                        <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center text-2xl mx-auto mb-3">
                          <i className="ti ti-chart-bar"></i>
                        </div>
                        <h3 className="text-base font-black text-slate-800 m-0 mb-1">No Submissions Recorded Yet</h3>
                        <p className="text-xs text-slate-500 font-medium max-w-md mx-auto mb-4">
                          Analytics and score distribution will automatically activate once candidates submit their responses.
                        </p>
                        <button
                          onClick={() => setModalType(null)}
                          className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-all cursor-pointer"
                        >
                          Return to Overview
                        </button>
                      </div>
                    ) : (
                      <>
                        {/* Row 1: 5 High-Impact KPI Stat Cards */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
                          {/* 1. Submissions */}
                          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                              Submissions
                            </span>
                            <div className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                              {totalSubs}
                            </div>
                            <span className="text-[11px] font-semibold text-blue-600 mt-1 inline-flex items-center gap-1">
                              <i className="ti ti-users text-xs"></i> Total Candidates
                            </span>
                          </div>

                          {/* 2. Average Score */}
                          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                              Class Average
                            </span>
                            <div className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                              {avgScoreVal} <span className="text-xs font-semibold text-slate-400">/ {totalMarks}</span>
                            </div>
                            <span className={`text-[11px] font-semibold mt-1 inline-flex items-center gap-1 ${
                              avgPct >= 60 ? "text-emerald-600" : avgPct >= 40 ? "text-amber-600" : "text-rose-600"
                            }`}>
                              <i className="ti ti-percentage text-xs"></i> {avgPct}% Mean
                            </span>
                          </div>

                          {/* 3. Highest Score */}
                          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                              Highest Score
                            </span>
                            <div className="text-xl sm:text-2xl font-black text-emerald-600 tracking-tight">
                              {highestScore} <span className="text-xs font-semibold text-slate-400">/ {totalMarks}</span>
                            </div>
                            <span className="text-[11px] font-semibold text-emerald-700 mt-1 inline-flex items-center gap-1">
                              <i className="ti ti-trophy text-xs"></i> Top Score
                            </span>
                          </div>

                          {/* 4. Lowest Score */}
                          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                              Lowest Score
                            </span>
                            <div className="text-xl sm:text-2xl font-black text-rose-600 tracking-tight">
                              {lowestScore} <span className="text-xs font-semibold text-slate-400">/ {totalMarks}</span>
                            </div>
                            <span className="text-[11px] font-semibold text-rose-700 mt-1 inline-flex items-center gap-1">
                              <i className="ti ti-flag text-xs"></i> Bottom Mark
                            </span>
                          </div>

                          {/* 5. Pass Rate */}
                          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs col-span-2 sm:col-span-1">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                              Passing Rate
                            </span>
                            <div className="text-xl sm:text-2xl font-black text-indigo-600 tracking-tight">
                              {passRate}%
                            </div>
                            <span className="text-[11px] font-semibold text-indigo-700 mt-1 inline-flex items-center gap-1">
                              <i className="ti ti-check text-xs"></i> {passCount} of {totalSubs} Passed
                            </span>
                          </div>
                        </div>

                        {/* Row 2: Score Distribution Visualizer */}
                        <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)]">
                          <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
                            <div className="flex items-center gap-2">
                              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center text-base border border-indigo-200/60">
                                <i className="ti ti-chart-histogram"></i>
                              </div>
                              <div>
                                <h3 className="text-sm font-extrabold text-slate-900 m-0">Score Distribution Curve</h3>
                                <p className="text-[11px] text-slate-400 font-medium m-0">Candidate concentration across percentiles</p>
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-4 gap-2 sm:gap-4 pt-4">
                            {[
                              { label: "0-25%", tag: "Critical", count: brackets[0], bg: "bg-rose-50", bar: "bg-rose-500", text: "text-rose-700", border: "border-rose-200" },
                              { label: "26-50%", tag: "Developing", count: brackets[1], bg: "bg-amber-50", bar: "bg-amber-500", text: "text-amber-700", border: "border-amber-200" },
                              { label: "51-75%", tag: "Proficient", count: brackets[2], bg: "bg-sky-50", bar: "bg-sky-500", text: "text-sky-700", border: "border-sky-200" },
                              { label: "76-100%", tag: "Excellence", count: brackets[3], bg: "bg-emerald-50", bar: "bg-emerald-500", text: "text-emerald-700", border: "border-emerald-200" },
                            ].map((tier) => {
                              const heightPct = Math.max(12, Math.round((tier.count / maxBracketCount) * 100));
                              const sharePct = totalSubs > 0 ? Math.round((tier.count / totalSubs) * 100) : 0;
                              return (
                                <div key={tier.label} className={`rounded-2xl p-3 sm:p-4 border ${tier.border} ${tier.bg} flex flex-col justify-between text-center`}>
                                  <div className="h-32 sm:h-40 flex items-end justify-center mb-3">
                                    <div className="w-full max-w-[48px] flex flex-col items-center">
                                      <span className="text-[11px] font-extrabold text-slate-700 mb-1">{tier.count}</span>
                                      <div
                                        style={{ height: `${heightPct}%` }}
                                        className={`w-full rounded-t-xl ${tier.bar} transition-all duration-500 shadow-sm min-h-[14px]`}
                                      ></div>
                                    </div>
                                  </div>
                                  <div>
                                    <div className={`text-xs sm:text-sm font-black ${tier.text}`}>{tier.label}</div>
                                    <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{tier.tag}</div>
                                    <div className="text-[10px] font-semibold text-slate-400 mt-0.5">{sharePct}% of class</div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Row 3: Question Deep Dive (Toughest vs Easiest) */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                          {/* Toughest Questions */}
                          <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-2xs space-y-3">
                            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                              <span className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center text-sm border border-rose-200">
                                <i className="ti ti-alert-triangle"></i>
                              </span>
                              <div>
                                <h4 className="text-xs font-black text-rose-900 uppercase tracking-wider m-0">Toughest Questions</h4>
                                <p className="text-[10px] text-slate-400 font-medium m-0">Questions with the highest error/fail rates</p>
                              </div>
                            </div>

                            <div className="space-y-2.5">
                              {toughestQs.map((q) => (
                                <div key={q.idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                                  <div className="flex items-center justify-between mb-1.5">
                                    <span className="font-extrabold text-slate-900">Q{q.idx + 1} ({q.type.toUpperCase()})</span>
                                    <span className="text-[10px] font-extrabold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                                      {q.wrongCount} Failed ({totalSubs > 0 ? Math.round((q.wrongCount / totalSubs) * 100) : 0}%)
                                    </span>
                                  </div>
                                  <div className="text-slate-600 line-clamp-2 font-medium">
                                    <StaticMath isBlock={false} html={q.text} />
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Easiest Questions */}
                          <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-2xs space-y-3">
                            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                              <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center text-sm border border-emerald-200">
                                <i className="ti ti-award"></i>
                              </span>
                              <div>
                                <h4 className="text-xs font-black text-emerald-900 uppercase tracking-wider m-0">Highest Accuracy Questions</h4>
                                <p className="text-[10px] text-slate-400 font-medium m-0">Questions answered correctly by most candidates</p>
                              </div>
                            </div>

                            <div className="space-y-2.5">
                              {easiestQs.map((q) => (
                                <div key={q.idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                                  <div className="flex items-center justify-between mb-1.5">
                                    <span className="font-extrabold text-slate-900">Q{q.idx + 1} ({q.type.toUpperCase()})</span>
                                    <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                      {q.correctCount} Solved ({q.accuracy}%)
                                    </span>
                                  </div>
                                  <div className="text-slate-600 line-clamp-2 font-medium">
                                    <StaticMath isBlock={false} html={q.text} />
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* Row 4: Top 5 Performers Leaderboard */}
                        <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-2xs space-y-3">
                          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                            <div className="flex items-center gap-2">
                              <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center text-sm border border-amber-200">
                                <i className="ti ti-crown"></i>
                              </span>
                              <div>
                                <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider m-0">Top Performers Leaderboard</h4>
                                <p className="text-[10px] text-slate-400 font-medium m-0">Leading candidates in this assessment</p>
                              </div>
                            </div>
                            <button
                              onClick={() => { setActiveTab("subs"); setModalType(null); }}
                              className="text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer flex items-center gap-1"
                            >
                              <span>View All Submissions</span>
                              <i className="ti ti-arrow-right text-xs"></i>
                            </button>
                          </div>

                          <div className="divide-y divide-slate-100">
                            {leaderboard.map((sub, rIdx) => {
                              const subScore = Number(sub.score) || 0;
                              const subPct = totalMarks > 0 ? Math.round((subScore / totalMarks) * 100) : 0;
                              const medals = ["🥇", "🥈", "🥉", "4th", "5th"];
                              return (
                                <div key={sub.id || rIdx} className="py-3 flex items-center justify-between gap-3 text-xs">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <span className="text-base shrink-0 w-7 text-center font-bold text-slate-400">
                                      {medals[rIdx]}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="font-extrabold text-slate-900 truncate">
                                        {sub.name || "Student"}
                                      </div>
                                      <div className="text-[11px] text-slate-400 font-medium">
                                        Roll: {sub.roll || "N/A"} &bull; {sub.submittedAt ? new Date(sub.submittedAt).toLocaleDateString() : ""}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <div className="font-black text-sm text-slate-900">
                                      {subScore} <span className="text-[11px] text-slate-400 font-medium">/ {totalMarks}</span>
                                    </div>
                                    <div className="text-[11px] font-bold text-emerald-600">
                                      {subPct}%
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    )}
                  </motion.div>
                );
              }

              // ==========================================
              // SPA SUB-VIEW 3: SMART ANSWER KEY STUDIO
              // ==========================================
              if (modalType === "editKey") {
                const currentKeyQuestions = tempQuestions.length > 0
                  ? tempQuestions
                  : selectedTest.questions || [];

                return (
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    className="space-y-6 mb-10"
                  >
                    {/* Header Bar */}
                    <div className="bg-white border border-slate-200/90 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => setModalType(null)}
                          className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0"
                          title="Back to Overview"
                        >
                          <i className="ti ti-arrow-left text-lg"></i>
                        </button>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="text-base sm:text-xl font-black text-slate-900 tracking-tight m-0">
                              Smart Answer Key & Auto-Regrade
                            </h2>
                            <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                              Auto-Regrade Engine
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 font-medium m-0 mt-0.5">
                            Fix any incorrect question keys. All candidate scores recalculate instantly upon saving.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => setModalType(null)}
                          disabled={isActionLoading}
                          className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm transition-all active:scale-95 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={saveNewKeyAndReevaluate}
                          disabled={isActionLoading}
                          className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs sm:text-sm transition-all shadow-md shadow-amber-500/25 active:scale-95 flex items-center gap-2 cursor-pointer disabled:opacity-60"
                        >
                          {isActionLoading ? (
                            <>
                              <i className="ti ti-loader animate-spin text-sm"></i>
                              <span>Recalculating...</span>
                            </>
                          ) : (
                            <>
                              <i className="ti ti-recharging text-sm"></i>
                              <span>Save Key & Auto-Regrade</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Info Banner */}
                    <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/90 flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-white text-amber-600 flex items-center justify-center text-lg border border-amber-200 shrink-0 shadow-2xs">
                        <i className="ti ti-info-circle"></i>
                      </div>
                      <div className="text-xs text-amber-900 leading-relaxed font-medium">
                        <strong>Instant Recalculation Notice:</strong> When you save updated keys, all{" "}
                        <strong>{selectedTest.submissions?.length || 0}</strong> existing submissions will be automatically re-graded against the new answers in real-time.
                      </div>
                    </div>

                    {/* Question Cards List */}
                    <div className="space-y-4">
                      {currentKeyQuestions.map((q, i) => {
                        const originalQ = selectedTest.questions && selectedTest.questions[i];
                        const isKeyChanged =
                          originalQ &&
                          (q.type === "integer"
                            ? q.correctInt !== originalQ.correctInt
                            : JSON.stringify(q.correct || []) !== JSON.stringify(originalQ.correct || []));

                        return (
                          <div
                            key={i}
                            className={`bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border transition-all shadow-2xs ${
                              isKeyChanged ? "border-amber-400 ring-2 ring-amber-100" : "border-slate-200/90"
                            }`}
                          >
                            {/* Question Header */}
                            <div className="flex items-center justify-between gap-3 mb-3 pb-2.5 border-b border-slate-100 flex-wrap">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="w-7 h-7 rounded-lg bg-blue-600 text-white font-black text-xs flex items-center justify-center shadow-2xs">
                                  {i + 1}
                                </span>
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                  {q.type.toUpperCase()}
                                </span>
                                {q.section && (
                                  <span className="text-[10px] font-bold text-slate-500 bg-slate-50 px-2 py-0.5 rounded border border-slate-150">
                                    {q.section}
                                  </span>
                                )}
                                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                  +{q.marks || 1} Marks
                                </span>
                              </div>

                              {isKeyChanged && (
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-full border border-amber-300 flex items-center gap-1 animate-pulse">
                                  <i className="ti ti-check"></i> Key Modified
                                </span>
                              )}
                            </div>

                            {/* Question Text */}
                            <div className="text-xs sm:text-sm font-semibold text-slate-800 mb-4 leading-relaxed">
                              <StaticMath isBlock={false} html={q.text} />
                            </div>

                            {/* Option Selector based on type */}
                            {q.type === "mcq" && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                                {(q.options || []).map((opt, j) => {
                                  const isSelected = (q.correct || []).includes(j);
                                  const optLetter = String.fromCharCode(65 + j);
                                  return (
                                    <button
                                      key={j}
                                      type="button"
                                      onClick={() => handleRekeyChange(i, "mcq", j)}
                                      className={`p-3 rounded-xl border text-left transition-all flex items-center gap-2.5 cursor-pointer ${
                                        isSelected
                                          ? "bg-blue-50 border-blue-400 text-blue-900 shadow-2xs ring-1 ring-blue-300"
                                          : "bg-slate-50/60 hover:bg-slate-100 border-slate-200 text-slate-700"
                                      }`}
                                    >
                                      <span
                                        className={`w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center shrink-0 border ${
                                          isSelected
                                            ? "bg-blue-600 text-white border-blue-600"
                                            : "bg-white text-slate-500 border-slate-300"
                                        }`}
                                      >
                                        {optLetter}
                                      </span>
                                      <div className="text-xs font-semibold truncate">
                                        <StaticMath isBlock={false} html={opt.text || opt} />
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {q.type === "msq" && (
                              <div>
                                <div className="text-[11px] font-bold text-slate-400 mb-2 uppercase tracking-wider">
                                  Select all correct choices (Multi-Select):
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                                  {(q.options || []).map((opt, j) => {
                                    const isSelected = (q.correct || []).includes(j);
                                    const optLetter = String.fromCharCode(65 + j);
                                    return (
                                      <button
                                        key={j}
                                        type="button"
                                        onClick={() => handleRekeyChange(i, "msq", j)}
                                        className={`p-3 rounded-xl border text-left transition-all flex items-center gap-2.5 cursor-pointer ${
                                          isSelected
                                            ? "bg-purple-50 border-purple-400 text-purple-900 shadow-2xs ring-1 ring-purple-300"
                                            : "bg-slate-50/60 hover:bg-slate-100 border-slate-200 text-slate-700"
                                        }`}
                                      >
                                        <span
                                          className={`w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center shrink-0 border ${
                                            isSelected
                                              ? "bg-purple-600 text-white border-purple-600"
                                              : "bg-white text-slate-500 border-slate-300"
                                          }`}
                                        >
                                          {isSelected ? "✓" : optLetter}
                                        </span>
                                        <div className="text-xs font-semibold truncate">
                                          <StaticMath isBlock={false} html={opt.text || opt} />
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {q.type === "integer" && (
                              <div className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 w-fit">
                                <span className="text-xs font-bold text-slate-700">Official Correct Integer Value:</span>
                                <input
                                  type="number"
                                  value={q.correctInt !== undefined && q.correctInt !== null ? q.correctInt : ""}
                                  onChange={(e) => handleRekeyChange(i, "integer", Number(e.target.value))}
                                  className="w-24 px-3 py-1.5 bg-white border-2 border-slate-200 rounded-lg text-sm font-black text-slate-800 text-center outline-none focus:border-blue-400"
                                  placeholder="e.g. 42"
                                />
                              </div>
                            )}

                            {q.type === "subjective" && (
                              <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/70 text-xs font-medium text-amber-800 flex items-center gap-2">
                                <i className="ti ti-info-circle text-base text-amber-600"></i>
                                <span>Subjective questions require manual evaluation in the Submissions Ledger.</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Sticky Bottom Save Dock */}
                    <div className="sticky bottom-6 z-40 bg-white/95 backdrop-blur-md p-4 rounded-2xl border border-slate-200/90 shadow-xl flex items-center justify-between gap-4">
                      <div className="text-xs font-semibold text-slate-600">
                        Showing {currentKeyQuestions.length} Questions in Answer Key
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setModalType(null)}
                          disabled={isActionLoading}
                          className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm transition-all cursor-pointer"
                        >
                          Discard
                        </button>
                        <button
                          onClick={saveNewKeyAndReevaluate}
                          disabled={isActionLoading}
                          className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs sm:text-sm transition-all shadow-md shadow-amber-500/25 flex items-center gap-2 cursor-pointer disabled:opacity-60"
                        >
                          {isActionLoading ? (
                            <>
                              <i className="ti ti-loader animate-spin text-sm"></i>
                              <span>Recalculating...</span>
                            </>
                          ) : (
                            <>
                              <i className="ti ti-check text-sm"></i>
                              <span>Save Key & Regrade</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </motion.div>
                );
              }

              const now = Date.now();
              const closeTime = selectedTest.closeDate
                ? new Date(selectedTest.closeDate).getTime()
                : null;
              const openTime = selectedTest.openDate
                ? new Date(selectedTest.openDate).getTime()
                : null;

              let isLive = !(
                selectedTest.isActive === false ||
                (closeTime && now > closeTime)
              );

              return (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-8">
                  {/* LEFT COLUMN: ACTION STUDIO & DISTRIBUTION (8 Cols) */}
                  <div className="lg:col-span-8 space-y-5">
                    {/* Bento Action Studio (4 Primary Examiner Tools) */}
                    <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)]">
                      <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-base border border-blue-200/60">
                            <i className="ti ti-apps"></i>
                          </div>
                          <div>
                            <h3 className="text-sm font-extrabold text-slate-900 tracking-tight m-0">
                              Examiner Action Studio
                            </h3>
                            <p className="text-[11px] text-slate-400 font-medium m-0">
                              Primary evaluation, testing, and assessment utilities
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {/* 1. Student Simulator / Demo Test */}
                        <motion.button
                          whileHover={{ y: -2 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => autoJoinLocalTest(selectedTest.code)}
                          className="p-4 rounded-xl sm:rounded-2xl bg-slate-50/70 hover:bg-blue-50/50 border border-slate-200/80 hover:border-blue-300 transition-all text-left group cursor-pointer shadow-2xs flex flex-col justify-between"
                        >
                          <div className="flex items-center justify-between mb-3">
                            <div className="w-10 h-10 rounded-xl bg-white text-blue-600 flex items-center justify-center text-lg border border-blue-200/60 shadow-2xs group-hover:scale-105 transition-transform">
                              <i className="ti ti-device-laptop"></i>
                            </div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-200/60">
                              Simulator
                            </span>
                          </div>
                          <div>
                            <div className="font-bold text-sm text-slate-800 group-hover:text-blue-700 transition-colors">
                              Student Simulator
                            </div>
                            <div className="text-[11px] text-slate-500 font-medium mt-0.5 line-clamp-1">
                              Experience test & timer as a candidate
                            </div>
                          </div>
                          <div className="mt-3 pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-xs font-bold text-blue-600">
                            <span>Launch Demo</span>
                            <i className="ti ti-arrow-right text-xs group-hover:translate-x-1 transition-transform"></i>
                          </div>
                        </motion.button>

                        {/* 2. Edit Key & Auto-Regrade */}
                        <motion.button
                          whileHover={{ y: -2 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={openEditKey}
                          className="p-4 rounded-xl sm:rounded-2xl bg-slate-50/70 hover:bg-amber-50/50 border border-slate-200/80 hover:border-amber-300 transition-all text-left group cursor-pointer shadow-2xs flex flex-col justify-between"
                        >
                          <div className="flex items-center justify-between mb-3">
                            <div className="w-10 h-10 rounded-xl bg-white text-amber-600 flex items-center justify-center text-lg border border-amber-200/60 shadow-2xs group-hover:scale-105 transition-transform">
                              <i className="ti ti-key"></i>
                            </div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200/60">
                              Auto-Regrade
                            </span>
                          </div>
                          <div>
                            <div className="font-bold text-sm text-slate-800 group-hover:text-amber-700 transition-colors">
                              Edit Answer Key
                            </div>
                            <div className="text-[11px] text-slate-500 font-medium mt-0.5 line-clamp-1">
                              Fix typos & instantly recalculate all marks
                            </div>
                          </div>
                          <div className="mt-3 pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-xs font-bold text-amber-700">
                            <span>Manage Key</span>
                            <i className="ti ti-arrow-right text-xs group-hover:translate-x-1 transition-transform"></i>
                          </div>
                        </motion.button>

                        {/* 3. Class Performance Analytics */}
                        <motion.button
                          whileHover={{ y: -2 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => setModalType("analytics")}
                          className="p-4 rounded-xl sm:rounded-2xl bg-slate-50/70 hover:bg-emerald-50/50 border border-slate-200/80 hover:border-emerald-300 transition-all text-left group cursor-pointer shadow-2xs flex flex-col justify-between"
                        >
                          <div className="flex items-center justify-between mb-3">
                            <div className="w-10 h-10 rounded-xl bg-white text-emerald-600 flex items-center justify-center text-lg border border-emerald-200/60 shadow-2xs group-hover:scale-105 transition-transform">
                              <i className="ti ti-chart-donut-2"></i>
                            </div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200/60">
                              Insights
                            </span>
                          </div>
                          <div>
                            <div className="font-bold text-sm text-slate-800 group-hover:text-emerald-700 transition-colors">
                              Class Analytics
                            </div>
                            <div className="text-[11px] text-slate-500 font-medium mt-0.5 line-clamp-1">
                              Accuracy rate, toppers & question analysis
                            </div>
                          </div>
                          <div className="mt-3 pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-xs font-bold text-emerald-700">
                            <span>View Analytics</span>
                            <i className="ti ti-arrow-right text-xs group-hover:translate-x-1 transition-transform"></i>
                          </div>
                        </motion.button>

                        {/* 4. Print Paper (Offline PDF) */}
                        <motion.button
                          whileHover={{ y: -2 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => printTestPaper(selectedTest)}
                          className="p-4 rounded-xl sm:rounded-2xl bg-slate-50/70 hover:bg-indigo-50/50 border border-slate-200/80 hover:border-indigo-300 transition-all text-left group cursor-pointer shadow-2xs flex flex-col justify-between"
                        >
                          <div className="flex items-center justify-between mb-3">
                            <div className="w-10 h-10 rounded-xl bg-white text-indigo-600 flex items-center justify-center text-lg border border-indigo-200/60 shadow-2xs group-hover:scale-105 transition-transform">
                              <i className="ti ti-printer"></i>
                            </div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200/60">
                              PDF Paper
                            </span>
                          </div>
                          <div>
                            <div className="font-bold text-sm text-slate-800 group-hover:text-indigo-700 transition-colors">
                              Printable Question Paper
                            </div>
                            <div className="text-[11px] text-slate-500 font-medium mt-0.5 line-clamp-1">
                              Export exam with candidate space for offline use
                            </div>
                          </div>
                          <div className="mt-3 pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-xs font-bold text-indigo-700">
                            <span>Print PDF</span>
                            <i className="ti ti-arrow-right text-xs group-hover:translate-x-1 transition-transform"></i>
                          </div>
                        </motion.button>
                      </div>
                    </div>

                    {/* Results Transparency & Evaluation Controller */}
                    <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] flex flex-col sm:flex-row items-center justify-between gap-4">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-xl border border-indigo-200/60 shrink-0">
                          <i className="ti ti-file-certificate"></i>
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="text-sm font-bold text-slate-900 m-0">
                              Assessment Results Release
                            </h4>
                            <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                              {selectedTest.resultVis || "instant"}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 font-medium mt-0.5 m-0">
                            {!selectedTest.released &&
                            (selectedTest.resultVis === "manual" ||
                              selectedTest.resultVis === "hidden")
                              ? "Results are held privately until you choose to publish them."
                              : selectedTest.resultVis === "scheduled" &&
                                !selectedTest.released
                              ? `Auto-release scheduled for ${
                                  selectedTest.resultPublishTime
                                    ? new Date(
                                        selectedTest.resultPublishTime,
                                      ).toLocaleString("en-IN", {
                                        dateStyle: "short",
                                        timeStyle: "short",
                                      })
                                    : "specified time"
                                }.`
                              : "Students can see their marks and question paper review immediately."}
                          </p>
                        </div>
                      </div>

                      <div className="w-full sm:w-auto shrink-0">
                        {!selectedTest.released &&
                        (selectedTest.resultVis === "manual" ||
                          selectedTest.resultVis === "hidden") ? (
                          <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.96 }}
                            onClick={() => publishResults(selectedTest)}
                            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition-all shadow-md shadow-blue-500/25 flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <i className="ti ti-send text-sm"></i>
                            <span>Publish Results Now</span>
                          </motion.button>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold">
                            <i className="ti ti-check text-sm text-emerald-600"></i>
                            <span>Results Published</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Quick Sharing & Distribution Hub */}
                    <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)]">
                      <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center text-base border border-emerald-200/60">
                            <i className="ti ti-share"></i>
                          </div>
                          <h4 className="text-sm font-bold text-slate-900 m-0">
                            Distribute Assessment
                          </h4>
                        </div>
                        <span className="text-[11px] text-slate-400 font-semibold">
                          Multiple student broadcast channels
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {/* Copy Link */}
                        <motion.button
                          whileTap={{ scale: 0.96 }}
                          onClick={(e) =>
                            handleCopyJoinLink(
                              e,
                              selectedTest.code,
                              selectedTest.id,
                            )
                          }
                          className="p-3 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs border border-slate-200 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer"
                        >
                          <i
                            className={`ti ${
                              copiedLinkId === selectedTest.id
                                ? "ti-check text-emerald-600"
                                : "ti-link text-blue-600"
                            } text-xl`}
                          ></i>
                          <span>
                            {copiedLinkId === selectedTest.id
                              ? "Copied! ✓"
                              : "Copy Link"}
                          </span>
                        </motion.button>

                        {/* WhatsApp */}
                        <motion.button
                          whileTap={{ scale: 0.96 }}
                          onClick={() => shareTest(selectedTest, "whatsapp")}
                          className="p-3 rounded-xl bg-emerald-50/60 hover:bg-emerald-100/70 text-emerald-800 font-bold text-xs border border-emerald-200 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer"
                        >
                          <i className="ti ti-brand-whatsapp text-xl text-emerald-600"></i>
                          <span>WhatsApp</span>
                        </motion.button>

                        {/* Telegram */}
                        <motion.button
                          whileTap={{ scale: 0.96 }}
                          onClick={() => shareTest(selectedTest, "telegram")}
                          className="p-3 rounded-xl bg-sky-50/60 hover:bg-sky-100/70 text-sky-800 font-bold text-xs border border-sky-200 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer"
                        >
                          <i className="ti ti-brand-telegram text-xl text-sky-600"></i>
                          <span>Telegram</span>
                        </motion.button>

                        {/* Projector QR */}
                        <motion.button
                          whileTap={{ scale: 0.96 }}
                          onClick={() => setShowProjectorModal(true)}
                          className="p-3 rounded-xl bg-indigo-50/60 hover:bg-indigo-100/70 text-indigo-800 font-bold text-xs border border-indigo-200 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer"
                        >
                          <i className="ti ti-qrcode text-xl text-indigo-600"></i>
                          <span>Show QR</span>
                        </motion.button>
                      </div>
                    </div>
                  </div>

                  {/* RIGHT COLUMN: CONFIG MATRIX & SAFETY (4 Cols) */}
                  <div className="lg:col-span-4 space-y-5">
                    {/* Exam Configuration Matrix */}
                    <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)]">
                      <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <i className="ti ti-adjustments-horizontal text-slate-700 text-lg"></i>
                          <h4 className="text-sm font-extrabold text-slate-900 m-0">
                            Exam Parameters
                          </h4>
                        </div>
                        <button
                          onClick={openEditSettings}
                          className="text-[11px] font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-lg border border-blue-200/60 transition-colors cursor-pointer"
                        >
                          Edit Settings
                        </button>
                      </div>

                      <div className="space-y-2.5 text-xs font-semibold">
                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-150">
                          <span className="text-slate-500 font-medium">
                            Time Limit
                          </span>
                          <span className="font-bold text-slate-800">
                            {selectedTest.duration} Minutes
                          </span>
                        </div>

                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-150">
                          <span className="text-slate-500 font-medium">
                            Negative Marking
                          </span>
                          <span className="font-bold text-rose-600">
                            -{selectedTest.negMarking || 0} Per Incorrect
                          </span>
                        </div>

                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-150">
                          <span className="text-slate-500 font-medium">
                            Results Visibility
                          </span>
                          <span className="font-bold text-slate-800 capitalize">
                            {selectedTest.resultVis || "Instant"}
                          </span>
                        </div>

                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-150">
                          <span className="text-slate-500 font-medium">
                            Radar Discovery
                          </span>
                          {selectedTest.radarVisible ? (
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center gap-1">
                              <i className="ti ti-eye text-[10px]"></i> ON RADAR
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-600 border border-slate-300">
                              DIRECT ONLY
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-150">
                          <span className="text-slate-500 font-medium">
                            Direct Entry Link
                          </span>
                          {selectedTest.directEntry ? (
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                              <i className="ti ti-check text-[10px]"></i> ACTIVE
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200">
                              DISABLED
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-150">
                          <span className="text-slate-500 font-medium">
                            Max Questions
                          </span>
                          <span className="font-bold text-slate-800">
                            {selectedTest.questionCount ||
                              selectedTest.questions?.length ||
                              0}{" "}
                            Questions
                          </span>
                        </div>

                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-150">
                          <span className="text-slate-500 font-medium">
                            Maximum Marks
                          </span>
                          <span className="font-bold text-slate-800">
                            {selectedTest.totalMarks || 100} Marks
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Danger & Archive Zone */}
                    <div className="bg-white p-5 rounded-2xl border border-rose-200 shadow-2xs">
                      <div className="flex items-center gap-2 mb-2 text-rose-600 font-bold text-xs uppercase tracking-wider">
                        <i className="ti ti-trash text-base"></i>
                        <span>Trash & Archive</span>
                      </div>
                      <p className="text-xs text-slate-500 font-medium leading-relaxed mb-4">
                        Remove this exam from your active vault. Past student
                        submissions and grades remain preserved.
                      </p>
                      <button
                        onClick={() => triggerDelete(selectedTest)}
                        className="w-full py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs border border-rose-200 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                      >
                        <i className="ti ti-trash text-sm"></i>
                        <span>Move to Trash</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

          {/* 📽️ SMARTBOARD / PROJECTOR MODE MODAL */}
          {showProjectorModal && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 animate-[fadeIn_0.2s_ease]">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full border border-slate-200 shadow-2xl relative text-center"
              >
                <button
                  onClick={() => setShowProjectorModal(false)}
                  className="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-all cursor-pointer"
                >
                  <i className="ti ti-x text-lg"></i>
                </button>

                {/* Header Badge */}
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-full border border-indigo-200 inline-flex items-center gap-1.5 mb-2">
                  <i className="ti ti-device-tv text-xs"></i> Classroom
                  Smartboard Mode
                </span>
                <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight mb-1 truncate">
                  {selectedTest.title}
                </h2>
                <p className="text-xs text-slate-500 font-medium mb-5">
                  Project this code or QR for student classroom intake.
                </p>

                {/* Big Readable Test Code */}
                <div className="bg-slate-50 border-2 border-dashed border-indigo-200 rounded-2xl p-4 sm:p-5 mb-5">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block mb-1">
                    Student Intake Code
                  </span>
                  <div className="font-mono text-3xl sm:text-5xl font-black text-indigo-600 tracking-widest selection:bg-indigo-100">
                    {selectedTest.code}
                  </div>
                  <button
                    onClick={(e) =>
                      handleCopyTestCode(e, selectedTest.code, selectedTest.id)
                    }
                    className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 bg-white hover:bg-indigo-600 text-slate-700 hover:text-white rounded-lg border border-slate-200 text-xs font-bold transition-all shadow-2xs cursor-pointer"
                  >
                    <i
                      className={`ti ${
                        copiedCodeId === selectedTest.id
                          ? "ti-check text-emerald-500"
                          : "ti-copy"
                      }`}
                    ></i>
                    <span>
                      {copiedCodeId === selectedTest.id
                        ? "Copied! ✓"
                        : "Copy Code"}
                    </span>
                  </button>
                </div>

                {/* Dynamic QR Code */}
                <div className="flex flex-col items-center justify-center mb-5">
                  <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-sm">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(
                        typeof window !== "undefined"
                          ? `${window.location.origin}/student?code=${selectedTest.code}`
                          : `https://examitop.com/student?code=${selectedTest.code}`,
                      )}`}
                      alt="Scan to join exam"
                      className="w-36 h-36 sm:w-44 sm:h-44 object-contain"
                    />
                  </div>
                  <span className="text-[11px] font-semibold text-slate-400 mt-2 flex items-center gap-1">
                    <i className="ti ti-scan text-sm"></i> Students can scan
                    camera to enter directly
                  </span>
                </div>

                {/* Direct Link Copy Button */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={(e) =>
                      handleCopyJoinLink(
                        e,
                        selectedTest.code,
                        selectedTest.id,
                      )
                    }
                    className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm rounded-xl transition-all shadow-md shadow-blue-500/25 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                  >
                    <i
                      className={`ti ${
                        copiedLinkId === selectedTest.id
                          ? "ti-check"
                          : "ti-link"
                      }`}
                    ></i>
                    <span>
                      {copiedLinkId === selectedTest.id
                        ? "Link Copied! ✓"
                        : "Copy Direct Link"}
                    </span>
                  </button>
                  <button
                    onClick={() => setShowProjectorModal(false)}
                    className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm rounded-xl transition-all cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </motion.div>
            </div>
          )}

          {/* 🌟 3. PREMIUM SUBMISSIONS LEDGER (Clean Modern White SaaS Architecture) */}
          {activeTab === "subs" &&
            (() => {
              if (!selectedTest) return null;

              const rawSubs = selectedTest.submissions;
              const safeSubmissions = Array.isArray(rawSubs)
                ? rawSubs.filter(Boolean)
                : Object.values(rawSubs || {}).filter(Boolean);

              if (isSubsLoading && safeSubmissions.length === 0) {
                return (
                  <div className="text-center py-16 px-4 bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] mt-2">
                    <div className="w-12 h-12 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin mx-auto mb-4"></div>
                    <h4 className="text-[17px] font-black text-slate-900 mb-1">
                      Loading Submissions Ledger...
                    </h4>
                    <p className="text-xs text-slate-500 font-semibold max-w-sm mx-auto">
                      Fetching student responses and evaluation records securely.
                    </p>
                  </div>
                );
              }

              if (safeSubmissions.length === 0) {
                return (
                  <div className="text-center py-16 px-4 bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] mt-2">
                    <div className="w-16 h-16 bg-slate-50 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-slate-100 text-slate-300 text-3xl">
                      <i className="ti ti-users"></i>
                    </div>
                    <h4 className="text-lg font-black text-slate-900 mb-1">
                      No Submissions Recorded Yet
                    </h4>
                    <p className="text-xs text-slate-500 font-medium max-w-sm mx-auto mb-5">
                      Submissions and grading records will appear here as soon as candidates submit their tests.
                    </p>
                    <button
                      onClick={() => autoJoinLocalTest(selectedTest.code)}
                      className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-md shadow-blue-500/25 transition-all active:scale-95 cursor-pointer inline-flex items-center gap-2"
                    >
                      <i className="ti ti-device-laptop"></i>
                      <span>Take a Demo Test First</span>
                    </button>
                  </div>
                );
              }

              const totalMarks = Number(selectedTest.totalMarks) || 100;
              const scores = safeSubmissions.map((s) => Number(s.score) || 0);
              const avgScoreVal =
                scores.length > 0
                  ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)
                  : "0";

              const isAutoPublished = Boolean(
                selectedTest.resultVis === "scheduled" &&
                  selectedTest.resultPublishTime &&
                  Date.now() >= new Date(selectedTest.resultPublishTime).getTime()
              );

              const isSubPublished = (s) => {
                if (!s) return false;
                return Boolean(
                  s.evaluated ||
                    selectedTest.released ||
                    selectedTest.resultVis === "instant" ||
                    isAutoPublished ||
                    s.isPublished
                );
              };

              const evaluatedSubs = safeSubmissions.filter(isSubPublished);
              const pendingSubs = safeSubmissions.filter((s) => !isSubPublished(s));

              // Multi-criteria filtering
              let filteredSubs = safeSubmissions;
              if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase().trim();
                filteredSubs = filteredSubs.filter(
                  (s) =>
                    (s?.name || "").toLowerCase().includes(q) ||
                    (s?.roll || "").toLowerCase().includes(q)
                );
              }

              if (subsStatusFilter === "evaluated") {
                filteredSubs = filteredSubs.filter(isSubPublished);
              } else if (subsStatusFilter === "pending") {
                filteredSubs = filteredSubs.filter((s) => !isSubPublished(s));
              }

              return (
                <div className="space-y-5 mb-10 animate-[fadeIn_0.3s_ease]">
                  {/* 1. EXECUTIVE SUBMISSIONS COMMAND DECK */}
                  <div className="bg-white border border-slate-200/90 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)]">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      {/* Left: Icon, Title & Badge */}
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center text-xl shadow-sm shadow-blue-500/25 shrink-0">
                          <i className="ti ti-users-group"></i>
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="text-base sm:text-xl font-black text-slate-900 tracking-tight m-0">
                              Submissions Ledger
                            </h2>
                            <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-md border border-blue-200">
                              {safeSubmissions.length} Candidates
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 font-medium m-0 mt-0.5">
                            Grade student papers, manage rank publishing, and export marks.
                          </p>
                        </div>
                      </div>

                      {/* Right: Quick Action Controls */}
                      <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                        {/* Publish Ranks Toggle */}
                        <button
                          onClick={() => toggleRankPublish(selectedTest)}
                          className={`px-3.5 py-2 sm:px-4 sm:py-2.5 font-bold text-xs rounded-xl transition-all active:scale-95 shadow-2xs whitespace-nowrap border flex items-center gap-1.5 cursor-pointer ${
                            selectedTest.ranksPublished
                              ? "bg-amber-50 text-amber-700 border-amber-300 hover:bg-amber-100"
                              : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                          }`}
                        >
                          <i
                            className={`ti ${
                              selectedTest.ranksPublished ? "ti-eye-off" : "ti-medal"
                            } text-base`}
                          ></i>
                          <span>
                            {selectedTest.ranksPublished ? "Hide Ranks" : "Publish Ranks"}
                          </span>
                        </button>

                        {/* Export CSV Button */}
                        <button
                          onClick={() => exportToCSV(selectedTest)}
                          className="px-3.5 py-2 sm:px-4 sm:py-2.5 bg-emerald-50 text-emerald-700 border border-emerald-200/90 font-bold text-xs rounded-xl hover:bg-emerald-100 transition-all active:scale-95 shadow-2xs whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
                        >
                          <i className="ti ti-file-spreadsheet text-base"></i>
                          <span>Export CSV</span>
                        </button>

                        {/* Open Analytics Studio Shortcut */}
                        <button
                          onClick={() => {
                            if (typeof window !== "undefined") window.scrollTo(0, 0);
                            setModalType("analytics");
                          }}
                          className="px-3.5 py-2 sm:px-4 sm:py-2.5 bg-slate-50 text-slate-700 border border-slate-200 font-bold text-xs rounded-xl hover:bg-slate-100 transition-all active:scale-95 shadow-2xs whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
                        >
                          <i className="ti ti-chart-bar text-base text-blue-600"></i>
                          <span>Analytics Studio</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 2. SUMMARY METRIC MATRIX (4 High-Density KPI Cards) */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                    <div className="bg-white p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border border-slate-200/90 shadow-2xs">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                        Turned In
                      </span>
                      <div className="text-lg sm:text-xl font-black text-slate-900 leading-none">
                        {safeSubmissions.length}
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500 mt-1 inline-block">
                        Total papers
                      </span>
                    </div>

                    <div className="bg-white p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border border-slate-200/90 shadow-2xs">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                        Evaluated
                      </span>
                      <div className="text-lg sm:text-xl font-black text-emerald-600 leading-none">
                        {evaluatedSubs.length}
                      </div>
                      <span className="text-[11px] font-semibold text-emerald-700 mt-1 inline-block">
                        Results ready
                      </span>
                    </div>

                    <div className="bg-white p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border border-slate-200/90 shadow-2xs">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                        Pending
                      </span>
                      <div className="text-lg sm:text-xl font-black text-amber-600 leading-none">
                        {pendingSubs.length}
                      </div>
                      <span className="text-[11px] font-semibold text-amber-700 mt-1 inline-block">
                        Needs grading
                      </span>
                    </div>

                    <div className="bg-white p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border border-slate-200/90 shadow-2xs">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                        Class Average
                      </span>
                      <div className="text-lg sm:text-xl font-black text-blue-600 leading-none">
                        {avgScoreVal} <span className="text-xs font-semibold text-slate-400">/ {totalMarks}</span>
                      </div>
                      <span className="text-[11px] font-semibold text-blue-700 mt-1 inline-block">
                        Mean performance
                      </span>
                    </div>
                  </div>

                  {/* 3. SEARCH & SEGMENT FILTER STRIP */}
                  <div className="bg-white p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
                    {/* Search Input */}
                    <div className="relative flex-1 min-w-0">
                      <i className="ti ti-search absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-base pointer-events-none"></i>
                      <input
                        type="text"
                        placeholder="Search candidates by name or roll number..."
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setSubsVisibleCount(25);
                        }}
                        className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200/80 rounded-xl text-xs sm:text-sm font-semibold text-slate-800 outline-none focus:border-blue-400 focus:bg-white transition-all"
                      />
                      {searchQuery && (
                        <button
                          onClick={() => setSearchQuery("")}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-sm cursor-pointer"
                        >
                          <i className="ti ti-x"></i>
                        </button>
                      )}
                    </div>

                    {/* Segment Filter Pills */}
                    <div className="flex items-center gap-1 bg-slate-100/90 p-1 rounded-xl text-[11px] font-bold shrink-0 overflow-x-auto custom-scrollbar">
                      {[
                        { id: "all", label: "All", count: safeSubmissions.length },
                        { id: "evaluated", label: "Evaluated", count: evaluatedSubs.length },
                        { id: "pending", label: "Pending", count: pendingSubs.length },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          onClick={() => {
                            setSubsStatusFilter(tab.id);
                            setSubsVisibleCount(25);
                          }}
                          className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                            subsStatusFilter === tab.id
                              ? "bg-white text-blue-700 shadow-2xs font-extrabold"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          <span>{tab.label}</span>
                          <span
                            className={`px-1.5 py-0.2 rounded-md text-[10px] ${
                              subsStatusFilter === tab.id
                                ? "bg-blue-100 text-blue-700 font-black"
                                : "bg-slate-200/80 text-slate-500"
                            }`}
                          >
                            {tab.count}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 4. CANDIDATES LIST (Natural Flow, No 60vh trap) */}
                  {filteredSubs.length === 0 ? (
                    <div className="text-center py-12 px-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs">
                      <div className="w-12 h-12 bg-slate-50 rounded-xl flex items-center justify-center mx-auto mb-3 text-slate-300 text-xl border border-slate-100">
                        <i className="ti ti-search"></i>
                      </div>
                      <h4 className="text-sm font-black text-slate-800 mb-1">
                        No Matching Candidates Found
                      </h4>
                      <p className="text-xs text-slate-500 font-medium">
                        Try clearing your search query or switching filter tabs.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredSubs.slice(0, subsVisibleCount).map((s, mapIdx) => {
                        const trueIdx = safeSubmissions.indexOf(s);
                        const targetIdx = trueIdx !== -1 ? trueIdx : mapIdx;

                        return (
                          <div
                            key={targetIdx}
                            className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-blue-300 hover:shadow-sm transition-all duration-200 group"
                          >
                            {/* Left: Student Info */}
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-100 flex items-center justify-center font-black text-blue-700 text-base shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
                                {(s?.name || "S").charAt(0).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <div className="font-extrabold text-sm sm:text-base text-slate-900 truncate group-hover:text-blue-700 transition-colors">
                                  {s?.name || "Candidate"}
                                </div>
                                <div className="text-[11px] font-bold text-slate-400 flex items-center gap-1.5 flex-wrap">
                                  <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded text-[10px]">
                                    <i className="ti ti-id text-xs"></i>
                                    {s?.roll || "N/A"}
                                  </span>
                                  {s?.submittedAt && (
                                    <span className="text-slate-400 font-medium">
                                      &bull; {new Date(s.submittedAt).toLocaleDateString([], {
                                        month: "short",
                                        day: "numeric",
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Right: Score & Actions */}
                            <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-5 w-full sm:w-auto pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                              {/* Status / Score display */}
                              <div className="text-left sm:text-right shrink-0">
                                {(() => {
                                  const isAutoPublished =
                                    selectedTest.resultVis === "scheduled" &&
                                    selectedTest.resultPublishTime &&
                                    Date.now() >=
                                      new Date(selectedTest.resultPublishTime).getTime();

                                  const isScheduledPending =
                                    selectedTest.resultVis === "scheduled" &&
                                    selectedTest.resultPublishTime &&
                                    Date.now() <
                                      new Date(selectedTest.resultPublishTime).getTime();

                                  const showScore = isSubPublished(s);

                                  if (showScore) {
                                    return (
                                      <div className="flex flex-col items-start sm:items-end">
                                        <div className="text-base sm:text-lg font-black text-slate-900 leading-none mb-1">
                                          {s.score}{" "}
                                          <span className="text-[11px] font-bold text-slate-400">
                                            / {totalMarks}
                                          </span>
                                        </div>
                                        <div className="text-[9px] font-extrabold bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded border border-emerald-200 uppercase tracking-widest flex items-center gap-1">
                                          <i className="ti ti-check"></i>{" "}
                                          {s.evaluated
                                            ? "Evaluated"
                                            : isAutoPublished
                                              ? "Auto-Published"
                                              : "Published"}
                                        </div>
                                      </div>
                                    );
                                  } else if (isScheduledPending) {
                                    return (
                                      <div className="flex flex-col items-start sm:items-end">
                                        <div className="text-xs sm:text-sm font-bold text-blue-600 leading-none mb-1 flex items-center gap-1">
                                          <i className="ti ti-clock-play"></i> Scheduled
                                        </div>
                                        <div className="text-[9px] font-extrabold bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded border border-blue-200 uppercase tracking-widest">
                                          {new Date(selectedTest.resultPublishTime).toLocaleTimeString([], {
                                            hour: "2-digit",
                                            minute: "2-digit",
                                          })}
                                        </div>
                                      </div>
                                    );
                                  } else {
                                    return (
                                      <div className="flex flex-col items-start sm:items-end">
                                        <div className="text-xs sm:text-sm font-bold text-amber-600 leading-none mb-1 flex items-center gap-1">
                                          <i className="ti ti-lock"></i> In Review
                                        </div>
                                        <div className="text-[9px] font-extrabold bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded border border-amber-200 uppercase tracking-widest">
                                          Manual Release
                                        </div>
                                      </div>
                                    );
                                  }
                                })()}
                              </div>

                              {/* Action Buttons */}
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  className="px-3.5 py-2 sm:px-4 sm:py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-sm shadow-blue-500/25 active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer"
                                  onClick={() => {
                                    if (typeof window !== "undefined") window.scrollTo(0, 0);
                                    setEvaluateSub({
                                      sub: s,
                                      test: selectedTest,
                                      sIdx: targetIdx,
                                    });
                                    setEvalFilter("all");
                                  }}
                                >
                                  <i className="ti ti-microscope text-sm"></i>
                                  <span>Evaluate</span>
                                </button>

                                {/* Individual Publish Toggle */}
                                {selectedTest.resultVis === "manual" && !selectedTest.released && (
                                  <button
                                    className={`w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-xl border transition-all active:scale-95 shrink-0 cursor-pointer ${
                                      s.isPublished
                                        ? "bg-emerald-50 text-emerald-600 border-emerald-200 hover:bg-emerald-100"
                                        : "bg-slate-50 text-slate-400 border-slate-200 hover:bg-slate-100 hover:text-slate-600"
                                    }`}
                                    title={
                                      s.isPublished
                                        ? "Hide Result"
                                        : "Publish Result Individually"
                                    }
                                    onClick={() =>
                                      toggleIndividualPublish(targetIdx, s.isPublished)
                                    }
                                    disabled={isActionLoading}
                                  >
                                    <i
                                      className={`ti ${
                                        s.isPublished ? "ti-eye" : "ti-eye-off"
                                      } text-base`}
                                    ></i>
                                  </button>
                                )}

                                {/* Demo Test Delete Button */}
                                {(userRole === "admin" ||
                                  s.uid === currentUser?.uid ||
                                  s.email === currentUser?.email) && (
                                  <button
                                    className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-xl bg-white text-rose-500 border border-rose-200 hover:bg-rose-50 hover:text-rose-600 transition-all active:scale-95 shrink-0 cursor-pointer"
                                    title="Delete Demo Submission"
                                    onClick={() => deleteSubmission(targetIdx, s.name)}
                                  >
                                    <i className="ti ti-trash text-base"></i>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {filteredSubs.length > subsVisibleCount && (
                        <div className="pt-4 text-center">
                          <button
                            type="button"
                            onClick={() => setSubsVisibleCount((prev) => prev + 25)}
                            className="px-6 py-2.5 bg-white hover:bg-slate-50 text-blue-600 border border-blue-200 rounded-xl text-xs font-bold shadow-2xs transition-all active:scale-95 hover:border-blue-400 inline-flex items-center gap-2 cursor-pointer"
                          >
                            <i className="ti ti-chevron-down text-sm"></i>
                            <span>
                              Load More Candidates (Showing{" "}
                              {Math.min(subsVisibleCount, filteredSubs.length)} of{" "}
                              {filteredSubs.length})
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

        </div>
      ) : (
        // ==========================================
        // VIEW 1: MASTER VAULT (List of Tests)
        // ==========================================
        <div className="w-full max-w-[1360px] mx-auto px-3 sm:px-6 lg:px-8 xl:px-10 py-3 sm:py-6 pb-24 animate-[fadeIn_0.3s_ease]">
          {/* 🧭 1. COMPACT COMMAND HEADER (Space-Saving & High-Density) */}
          <div className="bg-white border border-slate-200/90 rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.03)] mb-4 sm:mb-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
              {/* Left: Icon, Title & Follower Chip */}
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center text-lg sm:text-xl shadow-sm shadow-blue-500/25 shrink-0">
                  <i className="ti ti-folders"></i>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-xl lg:text-2xl font-black text-slate-900 tracking-tight leading-none m-0 truncate">
                      Tests Vault
                    </h2>
                    <span className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-md text-[10px] sm:text-[11px] font-bold border border-indigo-200/80 shadow-2xs">
                      <i className="ti ti-users text-xs"></i>
                      <span>{followerCount} Followers</span>
                    </span>
                  </div>
                  <p className="text-[11px] sm:text-xs text-slate-500 font-medium mt-1 truncate">
                    Central assessment repository • Control intake windows & monitor grading
                  </p>
                </div>
              </div>

              {/* Right: Quick Micro-Telemetry Badges & Create Action (Space-Saving) */}
              <div className="flex items-center gap-2 justify-between sm:justify-end flex-wrap sm:flex-nowrap pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                <div className="hidden lg:flex items-center gap-1.5 bg-slate-50 p-1 rounded-xl border border-slate-200/80 text-[11px] font-bold text-slate-600">
                  <span className="px-2 py-1 rounded-lg bg-white shadow-2xs text-slate-800">
                    {myTests.length} Total
                  </span>
                  <span className="px-2 py-1 rounded-lg text-emerald-700 bg-emerald-50 border border-emerald-200/60 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    {vaultStats.live} Live
                  </span>
                  <span className="px-2 py-1 rounded-lg text-indigo-700 bg-indigo-50 border border-indigo-200/60 flex items-center gap-1">
                    <i className="ti ti-radar text-xs"></i>
                    {vaultStats.radar} Radar
                  </span>
                  <span className="px-2 py-1 rounded-lg text-slate-700">
                    👥 {vaultStats.totalSubs} Subs
                  </span>
                </div>

                <button
                  onClick={() => router.push("/create")}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:px-4 sm:py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-black text-xs rounded-xl shadow-sm shadow-blue-500/25 active:scale-95 transition-all cursor-pointer whitespace-nowrap"
                >
                  <i className="ti ti-plus text-sm"></i>
                  <span>Create Assessment</span>
                </button>
              </div>
            </div>
          </div>

          {myTests.length === 0 ? (
            /* Empty State UI */
            <div className="bg-white rounded-2xl sm:rounded-3xl p-8 sm:p-14 text-center border-2 border-dashed border-slate-200 shadow-sm flex flex-col items-center justify-center mt-3">
              <div className="w-16 h-16 sm:w-20 sm:h-20 bg-slate-50 rounded-2xl flex items-center justify-center mb-4 border border-slate-100 text-slate-300 text-3xl sm:text-4xl">
                <i className="ti ti-folders-off"></i>
              </div>
              <h3 className="text-base sm:text-xl font-black text-slate-800 mb-1.5 tracking-tight">
                Your Vault is Empty
              </h3>
              <p className="text-slate-500 max-w-sm mx-auto mb-6 text-xs sm:text-sm font-medium leading-relaxed">
                You haven't created any assessments yet. Click below to craft your first test with AI generation or manual authoring.
              </p>
              <button
                className="flex items-center gap-2 px-5 py-2.5 sm:px-6 sm:py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md shadow-blue-600/20 transition-all active:scale-95 cursor-pointer"
                onClick={() => router.push("/create")}
              >
                <i className="ti ti-plus text-base"></i> Create New Test
              </button>
            </div>
          ) : (
            <>
              {/* 🎛️ 2. SMART SEARCH & QUICK SEGMENT TABS BAR (Ultra-Compact & High-Density) */}
              <div className="flex flex-col md:flex-row gap-2 sm:gap-3 mb-4 relative z-20">
                {/* Instant Search Bar */}
                <div className="relative flex-1 group min-w-0">
                  <i className="ti ti-search absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm sm:text-base group-focus-within:text-blue-600 transition-colors pointer-events-none"></i>
                  <input
                    ref={searchRef}
                    type="text"
                    placeholder="Search by title, subject or #code... (Press /)"
                    value={vaultSearchQuery}
                    onChange={(e) => {
                      setVaultSearchQuery(e.target.value);
                      setVisibleCount(8);
                    }}
                    className="w-full pl-9 sm:pl-10 pr-10 py-2 sm:py-2.5 bg-white border border-slate-200/90 rounded-xl text-xs sm:text-sm font-semibold text-slate-800 outline-none focus:border-blue-400 focus:ring-3 focus:ring-blue-100 transition-all shadow-2xs placeholder:text-slate-400"
                  />
                  <div className="absolute right-2.5 top-1/2 -translate-y-1/2 hidden sm:flex items-center text-[10px] font-mono font-bold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 pointer-events-none">
                    /
                  </div>
                </div>

                {/* Quick Status Filter Tabs (Horizontal scroll on mobile) */}
                <div className="flex items-center gap-1 bg-slate-100/90 p-1 rounded-xl text-[11px] sm:text-xs font-bold overflow-x-auto custom-scrollbar shrink-0">
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    onClick={() => {
                      setVaultStatusTab("all");
                      setVisibleCount(8);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                      vaultStatusTab === "all"
                        ? "bg-white text-slate-900 shadow-2xs font-extrabold"
                        : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    All ({myTests.length})
                  </motion.button>
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    onClick={() => {
                      setVaultStatusTab("live");
                      setVisibleCount(8);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                      vaultStatusTab === "live"
                        ? "bg-white text-emerald-700 shadow-2xs font-extrabold"
                        : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    Live ({vaultStats.live})
                  </motion.button>
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    onClick={() => {
                      setVaultStatusTab("radar");
                      setVisibleCount(8);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                      vaultStatusTab === "radar"
                        ? "bg-white text-indigo-700 shadow-2xs font-extrabold"
                        : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    <i className="ti ti-radar text-xs"></i>
                    Radar ({vaultStats.radar})
                  </motion.button>
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    onClick={() => {
                      setVaultStatusTab("scheduled");
                      setVisibleCount(8);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                      vaultStatusTab === "scheduled"
                        ? "bg-white text-amber-700 shadow-2xs font-extrabold"
                        : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    <i className="ti ti-clock text-xs"></i>
                    Scheduled ({vaultStats.scheduled})
                  </motion.button>
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    onClick={() => {
                      setVaultStatusTab("closed");
                      setVisibleCount(8);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                      vaultStatusTab === "closed"
                        ? "bg-white text-slate-700 shadow-2xs font-extrabold"
                        : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    Closed ({vaultStats.closed})
                  </motion.button>
                </div>

                {/* Sort Dropdown (Compact) */}
                <div className="relative shrink-0 w-full sm:w-[130px]">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="w-full pl-3 pr-7 py-2 sm:py-2.5 bg-white border border-slate-200/90 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-blue-400 focus:ring-3 focus:ring-blue-100 transition-all shadow-2xs appearance-none cursor-pointer"
                  >
                    <option value="newest">Newest First</option>
                    <option value="oldest">Oldest First</option>
                    <option value="alphabetical">A to Z</option>
                    <option value="most_subs">Most Subs</option>
                  </select>
                  <i className="ti ti-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none"></i>
                </div>
              </div>

              {/* 💳 3. THE HIGH-DENSITY VAULT LIST ENGINE */}
              <div className="flex flex-col gap-2.5 sm:gap-3">
                {(() => {
                  // Filter Logic
                  let filtered = myTests.filter((t) => {
                    if (t.isDeletedByExaminer) return false;

                    const sq = vaultSearchQuery.toLowerCase();
                    const matchesSearch =
                      !vaultSearchQuery ||
                      t.title?.toLowerCase().includes(sq) ||
                      t.code?.toLowerCase().includes(sq) ||
                      t.subject?.toLowerCase().includes(sq);

                    const now = Date.now();
                    const openTime = t.openDate
                      ? new Date(t.openDate).getTime()
                      : null;
                    const closeTime = t.closeDate
                      ? new Date(t.closeDate).getTime()
                      : t.expiryDate
                      ? new Date(t.expiryDate).getTime()
                      : null;

                    let status = "live";
                    if (openTime && now < openTime) status = "upcoming";
                    else if (
                      t.isActive === false ||
                      (closeTime && now > closeTime)
                    )
                      status = "closed";

                    let matchesTab = true;
                    if (vaultStatusTab === "live") matchesTab = status === "live";
                    else if (vaultStatusTab === "radar")
                      matchesTab = Boolean(t.radarVisible);
                    else if (vaultStatusTab === "scheduled")
                      matchesTab = status === "upcoming";
                    else if (vaultStatusTab === "closed")
                      matchesTab = status === "closed";

                    let matchesSortStatus = true;
                    if (sortBy === "live") matchesSortStatus = status === "live";
                    if (sortBy === "closed")
                      matchesSortStatus = status === "closed";

                    return matchesSearch && matchesTab && matchesSortStatus;
                  });

                  // Sort Logic
                  filtered.sort((a, b) => {
                    if (sortBy === "most_subs") {
                      const subA =
                        a.submissionCount ||
                        (a.submissions
                          ? Array.isArray(a.submissions)
                            ? a.submissions.filter(Boolean).length
                            : Object.keys(a.submissions).length
                          : 0);
                      const subB =
                        b.submissionCount ||
                        (b.submissions
                          ? Array.isArray(b.submissions)
                            ? b.submissions.filter(Boolean).length
                            : Object.keys(b.submissions).length
                          : 0);
                      return subB - subA;
                    }
                    const idA = String(a.id || "");
                    const idB = String(b.id || "");
                    if (
                      sortBy === "newest" ||
                      sortBy === "live" ||
                      sortBy === "closed"
                    ) {
                      return idB.localeCompare(idA);
                    }
                    if (sortBy === "oldest") return idA.localeCompare(idB);
                    if (sortBy === "alphabetical") {
                      return String(a.title || "")
                        .toLowerCase()
                        .localeCompare(String(b.title || "").toLowerCase());
                    }
                    return 0;
                  });

                  // No Results UI
                  if (filtered.length === 0) {
                    return (
                      <div className="bg-white rounded-2xl p-8 sm:p-10 text-center border border-slate-200/90 shadow-2xs flex flex-col items-center mt-2">
                        <div className="w-12 h-12 bg-slate-50 rounded-xl flex items-center justify-center mb-3 border border-slate-100 text-slate-400 text-2xl">
                          <i className="ti ti-search-off"></i>
                        </div>
                        <h4 className="text-sm sm:text-base font-black text-slate-800 mb-1">
                          No matching assessments found
                        </h4>
                        <p className="text-xs text-slate-500 mb-4 max-w-sm">
                          {vaultSearchQuery
                            ? `No tests found matching "${vaultSearchQuery}".`
                            : "No tests matching the selected filter tab."}
                        </p>
                        <button
                          className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-colors cursor-pointer"
                          onClick={() => {
                            setVaultSearchQuery("");
                            setVaultStatusTab("all");
                          }}
                        >
                          Reset Filters
                        </button>
                      </div>
                    );
                  }

                  // Render Clean, Framer-Motion Animated Cards
                  return (
                    <>
                      <AnimatePresence mode="popLayout">
                        {filtered.slice(0, visibleCount).map((t, i) => {
                        const now = Date.now();
                        const closeTime = t.closeDate
                          ? new Date(t.closeDate).getTime()
                          : null;
                        const openTime = t.openDate
                          ? new Date(t.openDate).getTime()
                          : null;

                        let status = "live";
                        if (
                          t.isActive === false ||
                          (closeTime && now > closeTime)
                        )
                          status = "closed";
                        else if (openTime && now < openTime)
                          status = "upcoming";

                        const subCount =
                          t.submissionCount ||
                          (t.submissions
                            ? Array.isArray(t.submissions)
                              ? t.submissions.filter(Boolean).length
                              : Object.keys(t.submissions).length
                            : 0);

                        const badge = getVaultSubjectBadge(t.subject);
                        const isLive = status === "live";
                        const isOnRadar = Boolean(t.radarVisible);

                        // Strict Rule: ONLY Live & Radar get sleek accents. Normal cards stay pure clean white!
                        let cardBorder = "border-slate-200/90 hover:border-slate-300";
                        let leftAccent = "";

                        if (isLive && isOnRadar) {
                          cardBorder = "border-indigo-300 hover:border-indigo-400";
                          leftAccent = "bg-gradient-to-b from-emerald-500 to-indigo-500";
                        } else if (isLive) {
                          cardBorder = "border-emerald-300 hover:border-emerald-400";
                          leftAccent = "bg-emerald-500";
                        } else if (isOnRadar) {
                          cardBorder = "border-indigo-300 hover:border-indigo-400";
                          leftAccent = "bg-indigo-500";
                        }

                        return (
                          <motion.div
                            key={t.id || i}
                            layout
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.97 }}
                            transition={{
                              duration: 0.22,
                              delay: (i > 8 ? 8 : i) * 0.03,
                            }}
                            whileHover={{
                              y: -2,
                              transition: { duration: 0.15 },
                            }}
                            whileTap={{ scale: 0.995 }}
                            onClick={() => setSelectedTest(t)}
                            className={`group relative bg-white rounded-2xl border ${cardBorder} shadow-2xs hover:shadow-md transition-all duration-200 p-3.5 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 cursor-pointer overflow-hidden`}
                          >
                            {/* Sleek 3.5px Left State Accent (ONLY for Live or Radar) */}
                            {leftAccent && (
                              <div
                                className={`absolute left-0 top-3 bottom-3 w-[3.5px] rounded-r-full ${leftAccent}`}
                              ></div>
                            )}

                            {/* Left Block: Subject Icon + Title + Metadata */}
                            <div className="flex items-start sm:items-center gap-3 sm:gap-4 min-w-0 flex-1 pl-0.5">
                              {/* Subject Badge Icon */}
                              <div
                                className={`w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl flex items-center justify-center text-lg sm:text-xl border shrink-0 ${badge.bg} shadow-2xs group-hover:scale-105 transition-transform`}
                              >
                                <i className={badge.icon}></i>
                              </div>

                              <div className="min-w-0 flex-1">
                                {/* Title & Status Pills */}
                                <div className="flex items-center gap-2 flex-wrap mb-1.5">
                                  <h3 className="text-sm sm:text-base font-black text-slate-800 truncate group-hover:text-blue-600 transition-colors leading-tight m-0">
                                    {t.title}
                                  </h3>

                                  {isLive && (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                      Live
                                    </span>
                                  )}
                                  {isOnRadar && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200">
                                      <i className="ti ti-radar text-xs"></i>
                                      Radar
                                    </span>
                                  )}
                                  {status === "upcoming" && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200">
                                      <i className="ti ti-clock text-xs"></i>
                                      Scheduled
                                    </span>
                                  )}
                                  {status === "closed" && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-500 border border-slate-200">
                                      <i className="ti ti-lock text-xs"></i>
                                      Closed
                                    </span>
                                  )}
                                </div>

                                {/* Clean, Readable Metadata Strip */}
                                <div className="flex items-center gap-2 sm:gap-3 text-xs font-semibold text-slate-500 flex-wrap">
                                  <button
                                    onClick={(e) =>
                                      handleCopyTestCode(e, t.code, t.id)
                                    }
                                    className="inline-flex items-center gap-1 font-mono text-[10px] sm:text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-0.5 rounded border border-slate-200 font-bold transition-all cursor-pointer active:scale-95"
                                    title="Click to copy test code"
                                  >
                                    <span className="text-slate-400">#</span>
                                    <span>{t.code}</span>
                                    <i
                                      className={`ti ${
                                        copiedCodeId === t.id
                                          ? "ti-check text-emerald-600"
                                          : "ti-copy text-slate-400"
                                      } text-[10px]`}
                                    ></i>
                                  </button>
                                  <span className="text-slate-300">•</span>
                                  <span className="text-slate-600 font-medium truncate max-w-[140px]">
                                    {t.subject || "General"}
                                  </span>
                                  <span className="text-slate-300">•</span>
                                  <span className="flex items-center gap-1 text-slate-500 font-medium">
                                    <i className="ti ti-clock text-slate-400"></i>
                                    {t.duration || 60}m
                                  </span>
                                  <span className="text-slate-300 hidden sm:inline">
                                    •
                                  </span>
                                  <span className="hidden sm:inline-flex items-center gap-1 text-slate-500 font-medium">
                                    <i className="ti ti-list-numbers text-slate-400"></i>
                                    {t.questionCount ||
                                      t.questions?.length ||
                                      0}{" "}
                                    Qs
                                  </span>
                                  <span className="text-slate-300 hidden sm:inline">
                                    •
                                  </span>
                                  <span className="hidden sm:inline-flex items-center gap-1 text-slate-500 font-medium">
                                    <i className="ti ti-target text-slate-400"></i>
                                    {t.totalMarks || 100} Marks
                                  </span>
                                  <span className="text-slate-300">•</span>
                                  <span
                                    className={`inline-flex items-center gap-1 font-bold ${
                                      subCount > 0
                                        ? "text-emerald-600 font-extrabold"
                                        : "text-slate-400"
                                    }`}
                                  >
                                    <i className="ti ti-users"></i>
                                    {subCount} Subs
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Right Block: Open Action Button */}
                            <div className="flex items-center justify-end border-t md:border-t-0 pt-2.5 md:pt-0 border-slate-100 shrink-0">
                              <motion.button
                                whileHover={{ scale: 1.03 }}
                                whileTap={{ scale: 0.95 }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedTest(t);
                                }}
                                className="w-full sm:w-auto px-4 py-2 sm:px-5 sm:py-2.5 rounded-xl bg-slate-900 hover:bg-blue-600 text-white font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer shadow-2xs group/btn"
                              >
                                <span>Open Studio</span>
                                <i className="ti ti-arrow-right text-xs group-hover/btn:translate-x-1 transition-transform"></i>
                              </motion.button>
                            </div>
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>

                    {/* 🔄 COMPACT PAGINATION LOAD MORE */}
                      {filtered.length > visibleCount && (
                        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 mt-2 border-t border-slate-100 text-xs">
                          <span className="text-slate-400 font-medium">
                            Displaying {Math.min(visibleCount, filtered.length)} of{" "}
                            {filtered.length} assessments
                          </span>
                          <button
                            className="w-full sm:w-auto px-5 py-2 bg-white border border-slate-300 hover:border-blue-500 hover:text-blue-600 text-slate-700 font-bold rounded-xl shadow-2xs transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                            onClick={(e) => {
                              e.stopPropagation();
                              setVisibleCount((prev) => prev + 8);
                            }}
                          >
                            <i className="ti ti-reload"></i> Load 8 More Tests
                          </button>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            </>
          )}
        </div>
      )}

      {/* ROOT LEVEL SYSTEM POPUPS */}

      {undoData && (
        <div
          style={{
            position: "fixed",
            bottom: "30px",
            right: "30px",
            background: "#334155",
            color: "#fff",
            padding: "16px 24px",
            borderRadius: "8px",
            display: "flex",
            alignItems: "center",
            gap: "15px",
            boxShadow: "0 10px 25px rgba(0,0,0,0.2)",
            zIndex: 9999,
            animation: "slideUp 0.3s ease",
          }}
        >
          <div>
            <i className="ti ti-trash"></i> Test moved to trash.
          </div>
          <button
            className="btn btn-sm"
            style={{
              background: "#f59e0b",
              color: "#fff",
              border: "none",
              fontWeight: 700,
            }}
            onClick={handleUndo}
          >
            UNDO
          </button>
        </div>
      )}

      {/*   PREMIUM SYSTEM ALERT MODAL   */}
      {sysAlert && (
        <div
          className="fixed inset-0 flex items-center justify-center p-4"
          style={{
            zIndex: 99999,
            background: "rgba(255, 255, 255, 0.2)", // LIGHT BLUR FIX
            backdropFilter: "blur(8px)",
          }}
        >
          <div className="bg-white w-full max-w-sm rounded-3xl overflow-hidden shadow-[0_25px_50px_-12px_rgba(0,0,0,0.25)] p-6 sm:p-8 text-center animate-[popIn_0.3s_cubic-bezier(0.16,1,0.3,1)] border border-slate-100">
            <div
              className={`w-16 h-16 rounded-full flex items-center justify-center text-3xl mx-auto mb-5 shadow-inner border ${sysAlert.type === "success" ? "bg-emerald-50 text-emerald-500 border-emerald-100" : sysAlert.type === "error" ? "bg-rose-50 text-rose-500 border-rose-100" : "bg-amber-50 text-amber-500 border-amber-100"}`}
            >
              <i
                className={`ti ${sysAlert.type === "success" ? "ti-check" : sysAlert.type === "error" ? "ti-x" : "ti-alert-triangle"}`}
              ></i>
            </div>
            <h3 className="text-xl font-black text-slate-800 mb-2 tracking-tight">
              {sysAlert.title}
            </h3>
            <p className="text-sm font-semibold text-slate-500 mb-6 leading-relaxed">
              {sysAlert.msg}
            </p>
            <button
              className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-[15px] rounded-xl shadow-md shadow-blue-600/20 transition-all active:scale-95"
              onClick={() => setSysAlert(null)}
            >
              Okay, Got it
            </button>
          </div>
        </div>
      )}

      {/*   PREMIUM SYSTEM CONFIRM MODAL   */}
      {sysConfirm && (
        <div
          className="fixed inset-0 flex items-center justify-center p-4"
          style={{
            zIndex: 99999,
            background: "rgba(255, 255, 255, 0.2)", // LIGHT BLUR FIX
            backdropFilter: "blur(8px)",
          }}
        >
          <div className="bg-white w-full max-w-sm rounded-3xl overflow-hidden shadow-[0_25px_50px_-12px_rgba(0,0,0,0.25)] p-6 sm:p-8 text-center animate-[popIn_0.3s_cubic-bezier(0.16,1,0.3,1)] border border-slate-100">
            <div className="w-16 h-16 rounded-full bg-rose-50 text-rose-500 border border-rose-100 flex items-center justify-center text-3xl mx-auto mb-5 shadow-inner">
              <i className="ti ti-alert-circle"></i>
            </div>
            <h3 className="text-xl font-black text-slate-800 mb-2 tracking-tight">
              {sysConfirm.title}
            </h3>
            <p className="text-sm font-semibold text-slate-500 mb-6 leading-relaxed">
              {sysConfirm.msg}
            </p>
            <div className="flex gap-3">
              <button
                className="flex-1 py-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[15px] rounded-xl transition-all active:scale-95"
                onClick={() => setSysConfirm(null)}
                disabled={isActionLoading}
              >
                Cancel
              </button>
              <button
                className="flex-1 py-3.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-[15px] rounded-xl shadow-md shadow-rose-600/20 transition-all active:scale-95 flex justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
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
                  "Yes, Proceed"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/*   NAYA: PREMIUM FLOATING SCROLL TO TOP BUTTON */}
      {showScrollTop && (
        <button
          onClick={scrollToTop}
          title="Back to Top"
          style={{
            position: "fixed",
            bottom: "30px",
            right: "30px",
            zIndex: 9998,
            width: "50px",
            height: "50px",
            borderRadius: "50%",
            background: "linear-gradient(135deg, #185FA5, #3C3489)",
            color: "#fff",
            border: "none",
            boxShadow: "0 10px 25px rgba(24,95,165,0.4)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            transition: "transform 0.2s ease, box-shadow 0.2s ease",
            animation: "fadeIn 0.3s ease",
          }}
          onMouseOver={(e) => {
            e.currentTarget.style.transform = "translateY(-4px)";
            e.currentTarget.style.boxShadow = "0 15px 30px rgba(24,95,165,0.5)";
          }}
          onMouseOut={(e) => {
            e.currentTarget.style.transform = "translateY(0)";
            e.currentTarget.style.boxShadow = "0 10px 25px rgba(24,95,165,0.4)";
          }}
        >
          <i className="ti ti-arrow-up" style={{ fontSize: "24px" }}></i>
        </button>
      )}
    </>
  );
}
