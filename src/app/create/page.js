// src/app/create/page.js
"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { useAuth } from "../../context/AuthContext";
import { useRouter } from "next/navigation";
import { database, auth } from "../../lib/firebase";
import { ref, get } from "firebase/database";
import { getIdToken } from "firebase/auth";
import {
  smartRepairJSON,
  analyzeJsonError,
  hasNakedLatex,
  buildAssessmentExport,
} from "../../lib/smartJsonRepair";
import { sanitizeSvg } from "../../lib/sanitizeSvg";
import {
  ALLOWED_QUESTION_TYPES,
  MAX_EXAM_DURATION,
  MAX_JSON_FILE_BYTES,
  MAX_NEGATIVE_MARKING,
  MAX_QUESTIONS_PER_TEST,
  MIN_EXAM_DURATION,
  validateQuestionFigure,
  validateQuestionItem,
} from "../../lib/securityValidators";
import {
  toUtcIsoTimestamp,
  toDateTimeLocalValue,
  validateScheduleWindow,
} from "../../lib/scheduleEngine";
import {
  makeQuestionId,
  isQuestionIncomplete,
} from "../../components/create/createConstants";
import {
  saveCreatorDraft,
  saveCreatorDraftSyncFallback,
  loadCreatorDraft,
  removeCreatorDraft,
  saveOfflineTestSafe,
} from "../../lib/draftStorage";
import {
  analyzePaperMarks,
  computePaperSummary,
  isStarterPaperUntouched,
} from "../../lib/studioAlgorithms";
import {
  beginSync,
  endSync,
  getSwrCache,
  setSwrCache,
  invalidateSwrKeys,
  broadcastCacheInvalidation,
  readRouteUiState,
  writeRouteUiState,
  triggerSilentRefresh,
  useSilentRefreshHandler,
} from "../../lib/silentCache";
import { authFetchJson } from "../../lib/authFetch";
import StudioHeader from "../../components/create/StudioHeader";
import QuestionSidebar from "../../components/create/QuestionSidebar";
import QuestionEditor from "../../components/create/QuestionEditor";
import ExamSettings from "../../components/create/ExamSettings";
import StudentPreview from "../../components/create/StudentPreview";
import JsonStudioTab from "../../components/create/JsonStudioTab";
import StudioModals from "../../components/create/StudioModals";
import { resolveExaminerTokenState } from "../../lib/billingEngine";

export default function CreateTest() {
  const { currentUser, userRole, loading: authLoading } = useAuth();
  const router = useRouter();

  // Navigation & Studio View States
  const [activeTab, setActiveTab] = useState("editor"); // "editor" | "settings" | "preview" | "json"
  const [activeQIndex, setActiveQIndex] = useState(0);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Student Simulator Experience (Preview Mode)
  const [simAnswers, setSimAnswers] = useState({});
  const [simMarkedForReview, setSimMarkedForReview] = useState({});
  const [simPaletteOpen, setSimPaletteOpen] = useState(true);

  // Core Assessment Metadata
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [sections, setSections] = useState("");
  const [duration, setDuration] = useState(60);
  const [totalMarks, setTotalMarks] = useState(300);
  const [autoSyncMarks, setAutoSyncMarks] = useState(true);
  const [negMarking, setNegMarking] = useState(0);
  const [openDate, setOpenDate] = useState("");
  const [expiryDate, setExpiryDate] = useState("");

  // Security, Rules & Experience
  const [access, setAccess] = useState("code");
  const [resultVis, setResultVis] = useState("instant");
  const [scoreVis, setScoreVis] = useState("show");
  const [passingMode, setPassingMode] = useState("none");
  const [passingValue, setPassingValue] = useState("");
  const [resultPublishTime, setResultPublishTime] = useState("");
  const [allowChange, setAllowChange] = useState(true);
  const [showPalette, setShowPalette] = useState(true);
  const [allowNav, setAllowNav] = useState(true);
  const [randomOrder, setRandomOrder] = useState(false);
  const [shuffleOpts, setShuffleOpts] = useState(false);
  const [antiCheat, setAntiCheat] = useState(true);
  const [fullScreenMode, setFullScreenMode] = useState(true);
  const [sectionRules, setSectionRules] = useState({});
  const [starterBannerDismissed, setStarterBannerDismissed] = useState(false);

  // Offline Mode & Quota States
  const [isOffline, setIsOffline] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("isOfflineMode") === "true";
    }
    return false;
  });
  const [userQuota, setUserQuota] = useState(3);
  const [isUnlimited, setIsUnlimited] = useState(false);
  const [isFetchingQuota, setIsFetchingQuota] = useState(false);

  // Questions State
  const [qList, setQList] = useState([]);
  const [pendingDraft, setPendingDraft] = useState(null);

  // Navigator Filtering & Layout View
  const [navSearchQuery, setNavSearchQuery] = useState("");
  const [navFilter, setNavFilter] = useState("all");
  const [navViewMode, setNavViewMode] = useState("list");

  // JSON Hub & Smart Studio State
  const [jsonHubOpen, setJsonHubOpen] = useState(false);
  const [jsonEditorText, setJsonEditorText] = useState("");
  const [jsonDirty, setJsonDirty] = useState(false);
  const [jsonImportMode, setJsonImportMode] = useState("replace"); // "replace" | "append"
  const [smartJsonErrors, setSmartJsonErrors] = useState([]);
  const [detailedJsonDiagnostics, setDetailedJsonDiagnostics] = useState(null);
  const [smartJsonSuccessMsg, setSmartJsonSuccessMsg] = useState("");
  const [jsonMobileView, setJsonMobileView] = useState("editor");

  // In-Page Detailed Guide Modal State
  const [createGuideModalOpen, setCreateGuideModalOpen] = useState(false);
  const [guideActiveTab, setGuideActiveTab] = useState("json");

  // Modals & Pre-Flight Settings Audit
  const [hasReviewedSettings, setHasReviewedSettings] = useState(false);
  const [preFlightModalOpen, setPreFlightModalOpen] = useState(false);
  const [mismatchModal, setMismatchModal] = useState(null);
  const [sysAlert, setSysAlert] = useState(null);
  const [successModal, setSuccessModal] = useState(null);
  const [limitExceededModal, setLimitExceededModal] = useState(false);
  const [isProcessingSave, setIsProcessingSave] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [draftSyncState, setDraftSyncState] = useState("idle"); // "idle" | "saving" | "saved"

  const qTextareaRef = useRef(null);
  const mathContainerRef = useRef(null);
  const toastTimerRef = useRef(null);
  const jsonSuccessTimerRef = useRef(null);
  const symbolFocusTimerRef = useRef(null);
  const autoSaveTimerRef = useRef(null);
  const cursorSaveTimerRef = useRef(null);
  const latestDraftRef = useRef(null);
  const latestCursorRef = useRef(null);
  const draftHydratedRef = useRef(false);
  const isPublishingRef = useRef(false);
  const publishAbortRef = useRef(null);

  useEffect(() => {
    return () => {
      clearTimeout(toastTimerRef.current);
      clearTimeout(jsonSuccessTimerRef.current);
      clearTimeout(symbolFocusTimerRef.current);
      clearTimeout(autoSaveTimerRef.current);
      clearTimeout(cursorSaveTimerRef.current);
      if (publishAbortRef.current) {
        try {
          publishAbortRef.current.abort();
        } catch {
          /* ignore */
        }
      }
      isPublishingRef.current = false;
    };
  }, []);

  const parsedSectionsArray = useMemo(() => {
    return sections
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }, [sections]);

  const addDefaultQuestion = () => {
    setQList([
      {
        id: makeQuestionId(),
        type: "mcq",
        text: "Sample Question Text",
        figureType: "none",
        figureData: "",
        marks: 4,
        options: ["Option A", "Option B", "Option C", "Option D"],
        correct: [0],
        correctInt: null,
        explanation: "",
        section: "",
      },
    ]);
    setActiveQIndex(0);
  };

  const addQ = (type = "mcq", insertAfterIdx = null) => {
    const newQ = {
      id: makeQuestionId(),
      type,
      text: "",
      figureType: "none",
      figureData: "",
      marks: 4,
      options:
        type === "integer" || type === "subjective" ? [] : ["", "", "", ""],
      correct: [],
      correctInt: null,
      explanation: "",
      section: parsedSectionsArray[0] || "",
    };

    const nextList = [...qList];
    const targetIdx =
      insertAfterIdx !== null ? insertAfterIdx + 1 : nextList.length;
    nextList.splice(targetIdx, 0, newQ);
    setQList(nextList);
    setActiveQIndex(targetIdx);
    if (activeTab !== "editor") setActiveTab("editor");
  };

  const marksAnalysis = useMemo(
    () => analyzePaperMarks(qList, parsedSectionsArray, sectionRules),
    [qList, parsedSectionsArray, sectionRules],
  );
  const calculatedExpectedMarks = marksAnalysis.expectedMarks;

  // O(1) completeness lookup shared across displayedQuestions, sidebar list & sidebar grid
  const incompleteIdSet = useMemo(() => {
    const set = new Set();
    for (let i = 0; i < qList.length; i++) {
      if (isQuestionIncomplete(qList[i])) {
        set.add(qList[i].id);
      }
    }
    return set;
  }, [qList]);

  const paperSummary = useMemo(
    () => computePaperSummary(qList, incompleteIdSet),
    [qList, incompleteIdSet],
  );

  const showStarterJsonBanner = useMemo(
    () => !starterBannerDismissed && isStarterPaperUntouched(qList),
    [starterBannerDismissed, qList],
  );

  const displayedQuestions = useMemo(() => {
    const query = navSearchQuery.trim().toLowerCase();
    return qList
      .map((q, originalIdx) => ({ q, originalIdx }))
      .filter(({ q, originalIdx }) => {
        if (query) {
          const qText = (q.text || "").toLowerCase();
          const numMatch = String(originalIdx + 1).includes(query);
          if (!qText.includes(query) && !numMatch) return false;
        }
        if (navFilter === "all") return true;
        if (navFilter === "incomplete") return incompleteIdSet.has(q.id);
        return q.type === navFilter;
      });
  }, [qList, navSearchQuery, navFilter, incompleteIdSet]);

  const showToast = (msg) => {
    setToastMsg(msg);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(""), 3000);
  };

  const triggerJsonSuccess = (msg) => {
    setSmartJsonSuccessMsg(msg);
    clearTimeout(jsonSuccessTimerRef.current);
    jsonSuccessTimerRef.current = setTimeout(
      () => setSmartJsonSuccessMsg(""),
      3500,
    );
  };

  const toggleOffline = () => {
    const next = !isOffline;
    setIsOffline(next);
    localStorage.setItem("isOfflineMode", String(next));
  };

  const openGuideModal = (tab = "json") => {
    setGuideActiveTab(tab);
    setCreateGuideModalOpen(true);
  };

  const syncJsonFromEditor = () => {
    const exportObj = buildAssessmentExport({
      title,
      subject,
      duration,
      totalMarks,
      calculatedExpectedMarks,
      parsedSectionsArray,
      qList,
    });
    setJsonEditorText(JSON.stringify(exportObj, null, 2));
    setJsonDirty(false);
    setJsonImportMode("replace");
    setSmartJsonErrors([]);
    setDetailedJsonDiagnostics(null);
  };

  const openJsonStudio = () => {
    setActiveTab("json");
    if (!jsonDirty || !jsonEditorText.trim()) {
      syncJsonFromEditor();
    }
  };

  const applyDraftToStudio = (draft, cursor = null) => {
    if (!draft) return;
    setTitle(draft.title || "");
    setSubject(draft.subject || "");
    setSections(draft.sections || "");
    setDuration(draft.duration || 60);
    setTotalMarks(draft.totalMarks || 300);
    setNegMarking(draft.negMarking || 0);
    setOpenDate(toDateTimeLocalValue(draft.openDate || ""));
    setExpiryDate(toDateTimeLocalValue(draft.expiryDate || ""));
    setAccess(draft.access || "code");
    setResultVis(draft.resultVis || "instant");
    setScoreVis(draft.scoreVis || "show");
    setPassingMode(draft.passingMode || "none");
    setPassingValue(
      draft.passingValue !== undefined && draft.passingValue !== null
        ? String(draft.passingValue)
        : "",
    );
    setResultPublishTime(toDateTimeLocalValue(draft.resultPublishTime || ""));

    if (draft.toggles) {
      setAllowChange(draft.toggles.change ?? true);
      setShowPalette(draft.toggles.palette ?? true);
      setAllowNav(draft.toggles.nav ?? true);
      setRandomOrder(draft.toggles.rand || false);
      setShuffleOpts(draft.toggles.shuffle || false);
      setAntiCheat(draft.toggles.anticheat ?? true);
      setFullScreenMode(draft.toggles.fullscreen ?? true);
    }

    const restoredList = Array.isArray(draft.qList) ? draft.qList : [];
    if (restoredList.length > 0) {
      setQList(restoredList);
      const boundedIdx =
        cursor && Number.isInteger(cursor.activeQIndex)
          ? Math.min(restoredList.length - 1, Math.max(0, cursor.activeQIndex))
          : 0;
      setActiveQIndex(boundedIdx);
    } else {
      addDefaultQuestion();
    }
    setSectionRules(draft.sectionRules || {});

    if (cursor) {
      if (
        cursor.activeTab &&
        ["editor", "settings", "preview", "json"].includes(cursor.activeTab)
      ) {
        setActiveTab(cursor.activeTab);
      }
      if (cursor.navViewMode === "list" || cursor.navViewMode === "grid") {
        setNavViewMode(cursor.navViewMode);
      }
      if (typeof cursor.navFilter === "string") setNavFilter(cursor.navFilter);
      if (cursor.jsonMobileView === "editor" || cursor.jsonMobileView === "preview") {
        setJsonMobileView(cursor.jsonMobileView);
      }
      if (typeof cursor.hasReviewedSettings === "boolean") {
        setHasReviewedSettings(cursor.hasReviewedSettings);
      }
      if (typeof cursor.autoSyncMarks === "boolean") {
        setAutoSyncMarks(cursor.autoSyncMarks);
      }
      if (cursor.jsonDirty && typeof cursor.jsonEditorText === "string") {
        setJsonEditorText(cursor.jsonEditorText);
        setJsonDirty(true);
        if (cursor.jsonImportMode === "append" || cursor.jsonImportMode === "replace") {
          setJsonImportMode(cursor.jsonImportMode);
        }
      }
      if (typeof window !== "undefined" && Number.isFinite(cursor.scrollY) && cursor.scrollY > 0) {
        requestAnimationFrame(() => {
          window.scrollTo({ top: cursor.scrollY, behavior: "instant" });
        });
      }
    }
  };

  // Seamless Draft + Cursor Recovery on Mount (Silent auto-resume on same-tab reload, prompt only across sessions)
  useEffect(() => {
    let isCancelled = false;
    const offlineStatus =
      typeof window !== "undefined" &&
      localStorage.getItem("isOfflineMode") === "true";
    const userIdent = currentUser
      ? currentUser.uid
      : offlineStatus
        ? "offline_user"
        : "guest";

    const sessionMarker =
      typeof window !== "undefined"
        ? window.sessionStorage.getItem("examitop_studio_active_session")
        : null;
    const cursor = readRouteUiState(`create_studio::${userIdent}`);

    loadCreatorDraft(userIdent).then((draft) => {
      if (isCancelled) return;
      draftHydratedRef.current = true;

      if (draft && ((draft.qList && draft.qList.length > 0) || draft.title)) {
        if (sessionMarker === userIdent) {
          // Same-tab refresh (F5): restore paper + exact tab/Q-index/scroll silently
          applyDraftToStudio(draft, cursor);
          setDraftSyncState("saved");
        } else {
          setPendingDraft(draft);
        }
      } else {
        addDefaultQuestion();
        if (cursor && sessionMarker === userIdent && cursor.activeTab) {
          applyDraftToStudio(
            {
              qList: [],
              toggles: {},
            },
            cursor,
          );
        }
      }
    });

    return () => {
      isCancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.uid]);

  // MathJax typeset (200ms debounced & scoped strictly to main studio container)
  useEffect(() => {
    const container = mathContainerRef.current;
    if (!container) return;
    const timer = setTimeout(() => {
      if (
        typeof window !== "undefined" &&
        window.MathJax &&
        window.MathJax.typesetPromise
      ) {
        window.MathJax.typesetClear([container]);
        window.MathJax.typesetPromise([container]).catch(() => {});
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [qList, activeQIndex, activeTab, jsonEditorText, jsonMobileView]);

  // Ref-backed Debounced Auto-Save (1500ms idle) without interval teardown churn
  useEffect(() => {
    if (pendingDraft || (!title.trim() && qList.length === 0)) {
      latestDraftRef.current = null;
      return;
    }

    const userIdent = currentUser
      ? currentUser.uid
      : isOffline
        ? "offline_user"
        : "guest";
    const draft = {
      title,
      subject,
      sections,
      duration,
      totalMarks,
      negMarking,
      openDate,
      expiryDate,
      access,
      resultVis,
      scoreVis,
      passingMode,
      passingValue,
      resultPublishTime,
      toggles: {
        change: allowChange,
        palette: showPalette,
        nav: allowNav,
        rand: randomOrder,
        shuffle: shuffleOpts,
        anticheat: antiCheat,
        fullscreen: fullScreenMode,
      },
      qList,
      sectionRules,
    };

    latestDraftRef.current = { userIdent, draft };
    if (draftHydratedRef.current && typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem("examitop_studio_active_session", userIdent);
      } catch {
        // Ignore sessionStorage restrictions
      }
    }

    clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      setDraftSyncState("saving");
      Promise.resolve(saveCreatorDraft(userIdent, draft)).finally(() => {
        setDraftSyncState("saved");
      });
    }, 1200);
  }, [
    pendingDraft,
    title,
    subject,
    sections,
    duration,
    totalMarks,
    negMarking,
    openDate,
    expiryDate,
    access,
    resultVis,
    scoreVis,
    passingMode,
    passingValue,
    resultPublishTime,
    allowChange,
    showPalette,
    allowNav,
    randomOrder,
    shuffleOpts,
    antiCheat,
    fullScreenMode,
    qList,
    sectionRules,
    currentUser,
    isOffline,
  ]);

  // Persist lightweight studio cursor (tab, active Q, filters, JSON scratch, scrollY) across F5 reloads
  useEffect(() => {
    if (!draftHydratedRef.current || pendingDraft) return;
    const userIdent = currentUser
      ? currentUser.uid
      : isOffline
        ? "offline_user"
        : "guest";

    const cursorPayload = {
      activeTab,
      activeQIndex,
      navViewMode,
      navFilter,
      jsonMobileView,
      hasReviewedSettings,
      autoSyncMarks,
      jsonDirty,
      jsonImportMode,
      jsonEditorText:
        jsonDirty && jsonEditorText.length <= 65536 ? jsonEditorText : "",
      scrollY: typeof window !== "undefined" ? window.scrollY : 0,
    };
    latestCursorRef.current = { userIdent, cursorPayload };
    clearTimeout(cursorSaveTimerRef.current);
    cursorSaveTimerRef.current = setTimeout(() => {
      writeRouteUiState(`create_studio::${userIdent}`, cursorPayload);
    }, 180);
  }, [
    pendingDraft,
    currentUser,
    isOffline,
    activeTab,
    activeQIndex,
    navViewMode,
    navFilter,
    jsonMobileView,
    hasReviewedSettings,
    autoSyncMarks,
    jsonDirty,
    jsonImportMode,
    jsonEditorText,
  ]);

  // Flush pending draft & scroll position synchronously on tab hide or reload/unload
  useEffect(() => {
    const flushPendingDraft = () => {
      const snap = latestDraftRef.current;
      if (snap) {
        clearTimeout(autoSaveTimerRef.current);
        saveCreatorDraftSyncFallback(snap.userIdent, snap.draft);
      }
      const cSnap = latestCursorRef.current;
      if (cSnap && typeof window !== "undefined") {
        clearTimeout(cursorSaveTimerRef.current);
        writeRouteUiState(`create_studio::${cSnap.userIdent}`, {
          ...cSnap.cursorPayload,
          scrollY: window.scrollY,
        });
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") flushPendingDraft();
    };
    window.addEventListener("pagehide", flushPendingDraft);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("pagehide", flushPendingDraft);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  // Quota check with SWR instant hydration + silent refresh support
  const fetchLiveQuota = async (uid, { silent = true } = {}) => {
    if (!uid || isOffline) return;
    beginSync("create_quota");
    if (!silent) setIsFetchingQuota(true);
    try {
      let tokenState = null;
      try {
        const snap = await Promise.race([
          get(ref(database, `users/${uid}`)),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Quota check timeout")), 4500),
          ),
        ]);
        if (snap.exists()) {
          tokenState = resolveExaminerTokenState(snap.val());
        }
      } catch {
        // Fallback below to server-authoritative /api/billing/summary
      }

      if (!tokenState) {
        const billingRes = await authFetchJson("/api/billing/summary", {
          reconcilePending: false,
        }).catch(() => null);
        if (billingRes?.res?.ok && billingRes?.data?.tokenState) {
          tokenState = billingRes.data.tokenState;
        }
      }

      if (tokenState) {
        const quotaVal = tokenState.totalTokens;
        const unlimitedVal = tokenState.isUnlimited;
        setUserQuota(quotaVal);
        setIsUnlimited(unlimitedVal);
        setSwrCache(uid, "create_quota", {
          quota: quotaVal,
          freeTokens: tokenState.freeTokens,
          premiumTokens: tokenState.premiumTokens,
          isUnlimited: unlimitedVal,
        });
      }
    } catch {
      // Preserve last valid quota state if offline
    } finally {
      setIsFetchingQuota(false);
      endSync("create_quota", true);
    }
  };

  useEffect(() => {
    if (!currentUser || isOffline) return;
    let isMounted = true;
    const uid = currentUser.uid;
    Promise.resolve().then(() => {
      if (!isMounted) return;
      const cached = getSwrCache(uid, "create_quota");
      if (cached) {
        setUserQuota(cached.quota);
        setIsUnlimited(Boolean(cached.isUnlimited));
        fetchLiveQuota(uid, { silent: true });
      } else if (
        currentUser.available_quota !== undefined ||
        currentUser.free_tokens !== undefined ||
        currentUser.premium_tokens !== undefined
      ) {
        const tokenState = resolveExaminerTokenState(currentUser);
        setUserQuota(tokenState.totalTokens);
        setIsUnlimited(tokenState.isUnlimited);
        fetchLiveQuota(uid, { silent: true });
      } else {
        fetchLiveQuota(uid, { silent: false });
      }
    });
    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.uid, isOffline]);

  useSilentRefreshHandler("create_studio_quota", async () => {
    if (currentUser?.uid && !isOffline) {
      await fetchLiveQuota(currentUser.uid, { silent: true });
    }
  });

  const handleRestoreDraft = () => {
    if (!pendingDraft) return;
    const userIdent = currentUser
      ? currentUser.uid
      : isOffline
        ? "offline_user"
        : "guest";
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem("examitop_studio_active_session", userIdent);
      } catch {
        // Ignore
      }
    }
    applyDraftToStudio(pendingDraft);
    setPendingDraft(null);
    setDraftSyncState("saved");
    showToast("✅ Draft restored successfully!");
  };

  const handleDiscardDraft = () => {
    const userIdent = currentUser
      ? currentUser.uid
      : isOffline
        ? "offline_user"
        : "guest";
    removeCreatorDraft(userIdent);
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem("examitop_studio_active_session");
        writeRouteUiState(`create_studio::${userIdent}`, null);
      } catch {
        // Ignore
      }
    }
    addDefaultQuestion();
    setPendingDraft(null);
    setDraftSyncState("idle");
    showToast("Draft discarded");
  };

  const duplicateQ = (idx) => {
    const original = qList[idx];
    if (!original) return;
    const cloned =
      typeof structuredClone === "function"
        ? structuredClone(original)
        : JSON.parse(JSON.stringify(original));
    cloned.id = makeQuestionId();
    const nextList = [...qList];
    nextList.splice(idx + 1, 0, cloned);
    setQList(nextList);
    setActiveQIndex(idx + 1);
    showToast(`Question ${idx + 1} duplicated`);
  };

  const moveQ = (idx, direction) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= qList.length) return;
    const nextList = [...qList];
    const [moved] = nextList.splice(idx, 1);
    nextList.splice(targetIdx, 0, moved);
    setQList(nextList);
    setActiveQIndex(targetIdx);
  };

  const rmQ = (idx) => {
    if (qList.length <= 1) {
      setSysAlert({
        title: "Cannot Delete",
        msg: "The examination must contain at least one question.",
        type: "warning",
      });
      return;
    }
    const nextList = qList.filter((_, i) => i !== idx);
    setQList(nextList);
    setActiveQIndex((prevIdx) => {
      if (idx < prevIdx) return Math.max(0, prevIdx - 1);
      if (idx === prevIdx) return Math.min(idx, nextList.length - 1);
      return prevIdx;
    });
    showToast(`Question ${idx + 1} deleted`);
  };

  const updateQ = (idx, field, value) => {
    setQList((prev) => {
      const next = [...prev];
      if (next[idx]) {
        next[idx] = { ...next[idx], [field]: value };
      }
      return next;
    });
  };

  const changeQuestionType = (idx, newType) => {
    setQList((prev) => {
      const next = [...prev];
      const cur = next[idx];
      if (!cur) return prev;
      const isChoiceType = newType === "mcq" || newType === "msq";
      const nextOptions = isChoiceType
        ? Array.isArray(cur.options) && cur.options.length >= 2
          ? cur.options
          : ["", "", "", ""]
        : [];
      const nextCorrect =
        newType === "mcq"
          ? Array.isArray(cur.correct) && cur.correct.length > 0
            ? [cur.correct[0]]
            : []
          : newType === "msq"
            ? Array.isArray(cur.correct)
              ? cur.correct
              : []
            : [];
      next[idx] = {
        ...cur,
        type: newType,
        options: nextOptions,
        correct: nextCorrect,
        correctInt: newType === "integer" ? cur.correctInt : null,
      };
      return next;
    });
  };

  const updateOption = (qIdx, optIdx, val) => {
    setQList((prev) => {
      const next = [...prev];
      if (next[qIdx]) {
        const nextOpts = [...next[qIdx].options];
        nextOpts[optIdx] = val;
        next[qIdx] = { ...next[qIdx], options: nextOpts };
      }
      return next;
    });
  };

  const addOption = (qIdx) => {
    setQList((prev) => {
      const next = [...prev];
      if (next[qIdx] && next[qIdx].options.length < 6) {
        next[qIdx] = {
          ...next[qIdx],
          options: [...next[qIdx].options, ""],
        };
      }
      return next;
    });
  };

  const removeOption = (qIdx, optIdx) => {
    setQList((prev) => {
      const next = [...prev];
      const q = next[qIdx];
      if (!q || q.options.length <= 2) return prev;

      const nextOpts = q.options.filter((_, i) => i !== optIdx);
      const nextCorrect = q.correct
        .filter((c) => c !== optIdx)
        .map((c) => (c > optIdx ? c - 1 : c));

      next[qIdx] = { ...q, options: nextOpts, correct: nextCorrect };
      return next;
    });
  };

  const setCorrectMCQ = (qIdx, optIdx) => {
    updateQ(qIdx, "correct", [optIdx]);
  };

  const toggleCorrectMSQ = (qIdx, optIdx) => {
    const cur = qList[qIdx]?.correct || [];
    const next = cur.includes(optIdx)
      ? cur.filter((x) => x !== optIdx)
      : [...cur, optIdx];
    updateQ(qIdx, "correct", next);
  };

  const addQRef = useRef(addQ);
  const duplicateQRef = useRef(duplicateQ);

  useEffect(() => {
    addQRef.current = addQ;
    duplicateQRef.current = duplicateQ;
  });

  // Scoped Keyboard Shortcuts + Escape modal dismiss
  const hasModalOrMenuOpen = Boolean(
    jsonHubOpen ||
      sysAlert ||
      createGuideModalOpen ||
      preFlightModalOpen ||
      mismatchModal ||
      limitExceededModal ||
      successModal,
  );

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        if (isProcessingSave) return;
        if (jsonHubOpen) setJsonHubOpen(false);
        else if (sysAlert) setSysAlert(null);
        else if (createGuideModalOpen) setCreateGuideModalOpen(false);
        else if (preFlightModalOpen) setPreFlightModalOpen(false);
        else if (mismatchModal) setMismatchModal(null);
        else if (limitExceededModal) setLimitExceededModal(false);
        return;
      }

      if (hasModalOrMenuOpen) return;
      if (activeTab !== "editor" && activeTab !== "preview") return;

      const tag = e.target.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        e.target.isContentEditable
      ) {
        return;
      }

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setActiveQIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setActiveQIndex((prev) => Math.min(qList.length - 1, prev + 1));
      } else if (e.altKey && (e.key === "n" || e.key === "N")) {
        e.preventDefault();
        addQRef.current?.("mcq");
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "d" || e.key === "D")) {
        e.preventDefault();
        duplicateQRef.current?.(activeQIndex);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    qList.length,
    activeQIndex,
    activeTab,
    hasModalOrMenuOpen,
    jsonHubOpen,
    sysAlert,
    createGuideModalOpen,
    preFlightModalOpen,
    mismatchModal,
    limitExceededModal,
    isProcessingSave,
  ]);

  const insertSymbol = (sym) => {
    const textarea = qTextareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart || 0;
    const end = textarea.selectionEnd || 0;
    const curText = qList[activeQIndex]?.text || "";
    const nextText =
      curText.substring(0, start) + sym + curText.substring(end);
    updateQ(activeQIndex, "text", nextText);

    clearTimeout(symbolFocusTimerRef.current);
    symbolFocusTimerRef.current = setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + sym.length, start + sym.length);
    }, 10);
  };

  const handleImageUpload = (e, qIndex) => {
    const inputEl = e.target;
    const file = inputEl?.files?.[0];
    if (inputEl) inputEl.value = "";
    if (!file) return;

    if (!file.type || !file.type.startsWith("image/")) {
      setSysAlert({
        title: "Invalid File Type",
        msg: "Please upload a valid image file (PNG, JPG, WebP, GIF).",
        type: "warning",
      });
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setSysAlert({
        title: "File Too Large",
        msg: "Please keep diagram images under 10MB.",
        type: "warning",
      });
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      setSysAlert({
        title: "Image Read Failed",
        msg: "Could not read the selected image file.",
        type: "error",
      });
    };
    reader.onload = (evt) => {
      const img = new Image();
      img.onerror = () => {
        setSysAlert({
          title: "Corrupt Image File",
          msg: "The uploaded file could not be decoded as a valid image.",
          type: "warning",
        });
      };
      img.onload = () => {
        try {
          const maxDim = 1200;
          let width = img.width;
          let height = img.height;

          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }

          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            updateQ(qIndex, "figureData", evt.target.result);
            return;
          }

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(img, 0, 0, width, height);

          let compressed = canvas.toDataURL("image/webp", 0.82);
          if (!compressed.startsWith("data:image/webp")) {
            compressed = canvas.toDataURL("image/jpeg", 0.82);
          }
          updateQ(qIndex, "figureData", compressed);
        } catch {
          updateQ(qIndex, "figureData", evt.target.result);
        }
      };
      img.src = evt.target.result;
    };
    reader.readAsDataURL(file);
  };

  const saveTest = (bypassReview = false, bypassMismatch = false) => {
    if (isPublishingRef.current || isProcessingSave) {
      return;
    }

    if (!isOffline && isFetchingQuota) {
      showToast("⏳ Verifying account token balance, please wait...");
      return;
    }

    const hasTokens = isUnlimited || userQuota > 0;
    if (!isOffline && !hasTokens) {
      setLimitExceededModal(true);
      return;
    }

    if (!isOffline && !currentUser) {
      setSysAlert({
        title: "Authentication Required",
        msg: "Please log in to publish assessments to the cloud database.",
        type: "error",
      });
      return;
    }

    if (!title.trim() || title.length > 200) {
      setActiveTab("settings");
      setHasReviewedSettings(true);
      setSysAlert({
        title: "Invalid Assessment Title",
        msg: "Please provide an assessment title (1 to 200 characters) before publishing.",
        type: "warning",
      });
      return;
    }

    if (qList.length === 0 || qList.length > MAX_QUESTIONS_PER_TEST) {
      setSysAlert({
        title: "Invalid Question Count",
        msg: `Assessment must contain between 1 and ${MAX_QUESTIONS_PER_TEST} questions.`,
        type: "warning",
      });
      return;
    }

    const parsedDuration = Number(duration);
    if (
      !Number.isFinite(parsedDuration) ||
      parsedDuration < MIN_EXAM_DURATION ||
      parsedDuration > MAX_EXAM_DURATION
    ) {
      setActiveTab("settings");
      setHasReviewedSettings(true);
      setSysAlert({
        title: "Invalid Duration",
        msg: `Exam duration must be between ${MIN_EXAM_DURATION} and ${MAX_EXAM_DURATION} minutes.`,
        type: "warning",
      });
      return;
    }

    const parsedNeg = Number(negMarking || 0);
    if (
      !Number.isFinite(parsedNeg) ||
      parsedNeg < 0 ||
      parsedNeg > MAX_NEGATIVE_MARKING
    ) {
      setActiveTab("settings");
      setHasReviewedSettings(true);
      setSysAlert({
        title: "Invalid Negative Marking",
        msg: `Negative marking penalty must be between 0 and ${MAX_NEGATIVE_MARKING}.`,
        type: "warning",
      });
      return;
    }

    const scheduleCheck = validateScheduleWindow({
      openDate,
      closeDate: expiryDate,
      requireFutureClose: true,
    });
    if (!scheduleCheck.valid) {
      setActiveTab("settings");
      setHasReviewedSettings(true);
      setSysAlert({
        title: "Invalid Schedule Window",
        msg: scheduleCheck.error,
        type: "warning",
      });
      return;
    }

    let normalizedPubTime = null;
    if (resultVis === "scheduled") {
      normalizedPubTime = toUtcIsoTimestamp(resultPublishTime);
      if (!normalizedPubTime) {
        setActiveTab("settings");
        setHasReviewedSettings(true);
        setSysAlert({
          title: "Schedule Date Missing",
          msg: "Please specify a valid Date & Time for automatic result publication.",
          type: "warning",
        });
        return;
      }
    }

    const cleanPassingMode = passingMode || "none";
    const parsedPassingNum =
      cleanPassingMode === "none" ? null : Number(passingValue);
    if (cleanPassingMode !== "none") {
      if (
        passingValue === "" ||
        passingValue === null ||
        passingValue === undefined ||
        !Number.isFinite(parsedPassingNum)
      ) {
        setActiveTab("settings");
        setHasReviewedSettings(true);
        setSysAlert({
          title: "Invalid Passing Cutoff",
          msg: "Please enter a valid passing cutoff or switch Cutoff to Off.",
          type: "warning",
        });
        return;
      }
      if (
        cleanPassingMode === "percent" &&
        (parsedPassingNum < 0 || parsedPassingNum > 100)
      ) {
        setActiveTab("settings");
        setHasReviewedSettings(true);
        setSysAlert({
          title: "Invalid Cutoff %",
          msg: "Passing percentage must be between 0% and 100%.",
          type: "warning",
        });
        return;
      }
    }

    for (let i = 0; i < qList.length; i++) {
      const q = qList[i];
      const qErr = validateQuestionItem(q, i);
      if (qErr) {
        setActiveQIndex(i);
        setActiveTab("editor");
        setSysAlert({
          title: "Question Validation Issue",
          msg: qErr,
          type: "warning",
        });
        return;
      }

      if (q.figureType === "svg" && q.figureData && !sanitizeSvg(q.figureData)) {
        setActiveQIndex(i);
        setActiveTab("editor");
        setSysAlert({
          title: "Invalid Question Diagram",
          msg: `Question ${i + 1}: Raw SVG markup is malformed or unsafe.`,
          type: "warning",
        });
        return;
      }
    }

    const effectiveTotal = autoSyncMarks
      ? calculatedExpectedMarks
      : Number(totalMarks || 0);
    if (
      !bypassMismatch &&
      !autoSyncMarks &&
      calculatedExpectedMarks !== Number(totalMarks || 0)
    ) {
      setMismatchModal({
        entered: Number(totalMarks || 0),
        actual: calculatedExpectedMarks,
        breakdown: marksAnalysis.breakdown,
        hasOptionalCap: marksAnalysis.hasOptionalCap,
      });
      return;
    }

    if (!bypassReview) {
      setPreFlightModalOpen(true);
      return;
    }

    proceedWithSave(effectiveTotal);
  };

  const proceedWithSave = async (finalMarks) => {
    if (isPublishingRef.current) return;
    isPublishingRef.current = true;
    setIsProcessingSave(true);

    const testId = Date.now().toString();
    const generateCleanCode = () => {
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let res = "";
      for (let i = 0; i < 6; i++) {
        res += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      return res;
    };

    const effectiveSections =
      parsedSectionsArray.length > 0
        ? parsedSectionsArray
        : marksAnalysis.breakdown
            .map((b) => b.section)
            .filter((s) => s && s !== "General");

    const cleanedRules = {};
    for (const [k, v] of Object.entries(sectionRules || {})) {
      const lim = Number(v);
      const ck = String(k || "")
        .trim()
        .replace(/[.#$[\]/]/g, "_");
      if (ck && Number.isFinite(lim) && lim > 0) cleanedRules[ck] = lim;
    }

    const cleanPassingMode = passingMode || "none";
    const parsedPassingNum =
      cleanPassingMode === "none" ? null : Number(passingValue);
    const saveScheduleCheck = validateScheduleWindow({
      openDate,
      closeDate: expiryDate,
      requireFutureClose: true,
    });
    if (!saveScheduleCheck.valid) {
      isPublishingRef.current = false;
      setIsProcessingSave(false);
      setPreFlightModalOpen(false);
      setActiveTab("settings");
      setHasReviewedSettings(true);
      setSysAlert({
        title: "Invalid Schedule Window",
        msg: saveScheduleCheck.error,
        type: "warning",
      });
      return;
    }
    const normalizedPubTime =
      resultVis === "scheduled"
        ? toUtcIsoTimestamp(resultPublishTime) || null
        : null;
    const testCode = generateCleanCode();

    const testMetadata = {
      id: testId,
      code: testCode,
      title,
      subject,
      duration: Number(duration),
      sections: effectiveSections,
      totalMarks: Number(finalMarks),
      negMarking: Number(negMarking),
      openDate: saveScheduleCheck.openIso,
      closeDate: saveScheduleCheck.closeIso,
      expiryDate: saveScheduleCheck.closeIso,
      access,
      resultVis,
      scoreVis,
      passingMode: cleanPassingMode,
      passingValue:
        cleanPassingMode === "none" || !Number.isFinite(parsedPassingNum)
          ? null
          : Number(parsedPassingNum.toFixed(2)),
      resultPublishTime: resultVis === "scheduled" ? normalizedPubTime : null,
      allowChange,
      showPalette,
      allowNav,
      randomOrder,
      shuffleQs: randomOrder,
      shuffleOpts,
      antiCheat,
      fullScreenMode,
      radarVisible: access === "open",
      creatorUid: isOffline ? "offline_creator" : currentUser?.uid,
      released: false,
      isActive: true,
      sectionRules: cleanedRules,
      createdAt: new Date().toISOString(),
      isLocal: isOffline,
      questionCount: qList.length,
      submissionCount: 0,
    };

    const resolveTokenBounded = async (user, forceRefresh = false) => {
      let timerId = null;
      try {
        return await Promise.race([
          getIdToken(user, forceRefresh),
          new Promise((_, reject) => {
            timerId = setTimeout(
              () => reject(new Error("Authentication check timed out. Check your internet and try again.")),
              6000,
            );
          }),
        ]);
      } finally {
        clearTimeout(timerId);
      }
    };

    const postCreateWithTimeout = async (payloadJson, authToken) => {
      const controller = new AbortController();
      publishAbortRef.current = controller;
      const timerId = setTimeout(() => {
        try {
          controller.abort();
        } catch {
          /* ignore */
        }
      }, 25000);

      try {
        return await fetch("/api/tests/create", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: payloadJson,
          signal: controller.signal,
        });
      } catch (fetchErr) {
        if (fetchErr?.name === "AbortError") {
          throw new Error(
            "Publishing timed out (25s). Please check your network connection and try again.",
          );
        }
        throw new Error(
          "Network error while publishing. Please check your connection and retry.",
        );
      } finally {
        clearTimeout(timerId);
        if (publishAbortRef.current === controller) {
          publishAbortRef.current = null;
        }
      }
    };

    try {
      let publishedPayload = null;
      if (isOffline) {
        saveOfflineTestSafe({
          ...testMetadata,
          questions: qList,
          submissions: [],
        });
      } else {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          throw new Error(
            "You appear to be offline. Connect to the internet or switch to Local Offline Mode.",
          );
        }

        const activeUser = auth.currentUser;
        if (!activeUser) {
          throw new Error("Session expired or not signed in. Please refresh and log in again.");
        }

        const payloadJson = JSON.stringify({
          testId,
          testMetadata,
          testQuestions: qList,
        });

        // Serverless hosts reject bodies above ~4.5MB with HTML 413 pages
        if (payloadJson.length > 4200000) {
          throw new Error(
            "Exam payload is too large (>4.2MB) to upload in one request. Reduce heavy embedded images or split questions.",
          );
        }

        let token = await resolveTokenBounded(activeUser, false);
        let response = await postCreateWithTimeout(payloadJson, token);

        if (response.status === 401 || response.status === 403) {
          token = await resolveTokenBounded(activeUser, true);
          response = await postCreateWithTimeout(payloadJson, token);
        }

        const rawText = await response.text();
        let data = {};
        try {
          data = rawText ? JSON.parse(rawText) : {};
        } catch {
          data = {};
        }
        publishedPayload = data;

        if (!response.ok) {
          if (response.status === 402) {
            fetchLiveQuota(activeUser.uid, { silent: true });
            setPreFlightModalOpen(false);
            setMismatchModal(null);
            setLimitExceededModal(true);
            return;
          }
          if (response.status === 413) {
            throw new Error(
              "Assessment payload exceeds upload size limit. Compress large images before publishing.",
            );
          }
          throw new Error(
            data.error || `Server returned HTTP ${response.status}. Failed to publish test.`,
          );
        }
      }

      const userIdent = currentUser
        ? currentUser.uid
        : isOffline
          ? "offline_user"
          : "guest";
      latestDraftRef.current = null;
      latestCursorRef.current = null;
      clearTimeout(autoSaveTimerRef.current);
      clearTimeout(cursorSaveTimerRef.current);

      // Clear local draft markers synchronously & run IndexedDB cleanup non-blockingly so modal/loader never stalls
      if (typeof window !== "undefined") {
        try {
          window.localStorage.removeItem(`exam_draft_creator_${userIdent}`);
          window.sessionStorage.removeItem("examitop_studio_active_session");
          writeRouteUiState(`create_studio::${userIdent}`, null);
        } catch {
          // Ignore storage restrictions
        }
      }
      removeCreatorDraft(userIdent).catch(() => {});
      setDraftSyncState("idle");

      setPreFlightModalOpen(false);
      setMismatchModal(null);
      setSuccessModal({
        code: testCode,
        mode: isOffline ? "Local Device" : "Cloud",
        title: title.trim() || "Untitled Assessment",
        subject: subject.trim(),
        questionCount: qList.length,
        totalMarks: Number(finalMarks),
        duration: Number(duration),
        access,
      });

      if (!isOffline && currentUser?.uid) {
        invalidateSwrKeys(currentUser.uid, [
          "examiner_tests",
          "create_quota",
          "dashboard_profile",
          "pricing_billing_summary",
        ]);
        broadcastCacheInvalidation(
          currentUser.uid,
          [
            "examiner_tests",
            "create_quota",
            "dashboard_profile",
            "pricing_billing_summary",
          ],
          "test_published",
        );
        void triggerSilentRefresh("force");
      }
      if (!isOffline && !isUnlimited) {
        if (typeof publishedPayload?.remainingTokens === "number") {
          setUserQuota(publishedPayload.remainingTokens);
          if (currentUser?.uid) {
            setSwrCache(currentUser.uid, "create_quota", {
              quota: publishedPayload.remainingTokens,
              freeTokens: publishedPayload.freeTokens,
              premiumTokens: publishedPayload.premiumTokens,
              isUnlimited: Boolean(publishedPayload.isUnlimited),
            });
          }
        } else {
          setUserQuota((prev) => {
            const nextQ = Math.max(0, prev - 1);
            if (currentUser?.uid) {
              setSwrCache(currentUser.uid, "create_quota", {
                quota: nextQ,
                isUnlimited: false,
              });
            }
            return nextQ;
          });
        }
      }
    } catch (err) {
      console.error("Save Error:", err);
      setPreFlightModalOpen(false);
      setSysAlert({
        title: "Publish Error",
        msg: err?.message || "Unexpected error while publishing assessment.",
        type: "error",
      });
    } finally {
      isPublishingRef.current = false;
      setIsProcessingSave(false);
    }
  };

  const downloadTemplate = () => {
    const template = {
      title: "Sample Engineering Exam",
      subject: "Science & Engineering",
      duration: 180,
      totalMarks: 16,
      sections: ["Section A", "Section B"],
      sectionRules: { "Section B": 5 },
      questions: [
        {
          type: "mcq",
          section: "Section A",
          marks: 4,
          text: "What is the molecular formula of Benzene?",
          figureType: "smiles",
          figureData: "c1ccccc1",
          options: ["C6H6", "C6H12", "C7H8", "CH4"],
          correct: [0],
          correctInt: null,
          explanation:
            "Benzene has the formula C6H6 with a delocalized aromatic ring.",
        },
        {
          type: "integer",
          section: "Section B",
          marks: 4,
          text: "Calculate the value of $2^5 - 30$.",
          figureType: "none",
          figureData: "",
          options: [],
          correct: [],
          correctInt: 2,
          explanation: "$2^5 = 32$, and $32 - 30 = 2$.",
        },
      ],
    };
    const blob = new Blob([JSON.stringify(template, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "examitop_template.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_JSON_FILE_BYTES) {
      setSysAlert({
        title: "JSON File Too Large",
        msg: `Please keep uploaded JSON files under ${Math.round(MAX_JSON_FILE_BYTES / (1024 * 1024))}MB to prevent browser memory overload.`,
        type: "warning",
      });
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = (evt) => {
      const content = evt.target?.result;
      if (typeof content === "string") {
        setJsonEditorText(content);
        setJsonDirty(true);
        setSmartJsonErrors([]);
        setDetailedJsonDiagnostics(null);
        setActiveTab("json");
        const repairRes = smartRepairJSON(content);
        if (repairRes.success) {
          setJsonEditorText(repairRes.text);
          setJsonImportMode(Array.isArray(repairRes.parsed) ? "append" : "replace");
          triggerJsonSuccess("✨ File loaded and formatted cleanly!");
        } else {
          setJsonImportMode("append");
        }
      }
    };
    reader.onerror = () => {
      setSysAlert({
        title: "File Read Failed",
        msg: "Could not read the selected JSON file. Please check file permissions and try again.",
        type: "error",
      });
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleAutoRepair = () => {
    if (!jsonEditorText.trim()) {
      setSmartJsonErrors(["No JSON content to repair."]);
      setDetailedJsonDiagnostics(null);
      return;
    }
    const res = smartRepairJSON(jsonEditorText);
    if (res.success) {
      setJsonEditorText(res.text);
      setSmartJsonErrors([]);
      setDetailedJsonDiagnostics(null);
      triggerJsonSuccess(
        "✨ Auto-repaired & formatted successfully! Math formulas & quotes secured.",
      );
    } else {
      const diag = analyzeJsonError(jsonEditorText, res.error);
      setDetailedJsonDiagnostics(diag);
      setSmartJsonErrors([
        `Auto-Repair could not resolve Line ${diag.line}, Col ${diag.col}: ${diag.errorMsg}`,
        diag.suggestion,
      ]);
    }
  };

  const handleSmartImport = () => {
    if (!jsonEditorText.trim()) {
      setSmartJsonErrors(["Please paste or type JSON before importing."]);
      setDetailedJsonDiagnostics(null);
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(jsonEditorText);
      setDetailedJsonDiagnostics(null);
    } catch (e) {
      const diag = analyzeJsonError(jsonEditorText, e.message);
      setDetailedJsonDiagnostics(diag);
      setSmartJsonErrors([
        `🚫 IMPORT BLOCKED: Raw JSON contains syntax errors at Line ${diag.line}, Col ${diag.col}.`,
        `Reason: ${diag.errorMsg}`,
        diag.suggestion,
        `👉 Action Required: Click "🪄 Auto-Repair & Format" above, inspect the live preview cards on the right, and then click Import.`,
      ]);
      showToast("❌ Import Blocked: Fix JSON syntax errors first!");
      return;
    }

    const qArray = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.questions)
        ? parsed.questions
        : null;

    if (!qArray || qArray.length === 0) {
      setSmartJsonErrors([
        "Invalid structure. JSON must be a non-empty array of questions or contain a 'questions' array.",
      ]);
      showToast("❌ Import Blocked: Invalid JSON root structure!");
      return;
    }

    if (qArray.length > MAX_QUESTIONS_PER_TEST) {
      setSmartJsonErrors([
        `Import exceeds limit: Maximum ${MAX_QUESTIONS_PER_TEST} questions per assessment allowed (found ${qArray.length}).`,
      ]);
      showToast(`❌ Import Blocked: Exceeds ${MAX_QUESTIONS_PER_TEST} questions limit!`);
      return;
    }

    const errors = [];
    const mapped = [];
    const newSecs = new Set(
      jsonImportMode === "replace" ? [] : parsedSectionsArray,
    );
    if (!Array.isArray(parsed) && Array.isArray(parsed.sections)) {
      parsed.sections.forEach((s) => {
        if (s && String(s).trim()) newSecs.add(String(s).trim());
      });
    }

    qArray.forEach((q, idx) => {
      const qNum = idx + 1;
      if (!q || typeof q !== "object") {
        errors.push(`Question #${qNum}: Must be a valid JSON object.`);
        return;
      }
      if (!q.text?.trim()) {
        errors.push(`Question #${qNum}: Question statement text is empty.`);
      }
      const actualType = q.type || "mcq";
      if (!ALLOWED_QUESTION_TYPES.has(actualType)) {
        errors.push(
          `Question #${qNum}: Invalid type '${q.type}'. Allowed: mcq, msq, integer, subjective.`,
        );
      }
      const qMarks = q.marks === undefined ? 4 : Number(q.marks);
      if (!Number.isFinite(qMarks) || qMarks < 0) {
        errors.push(`Question #${qNum}: Marks must be 0 or a positive number.`);
      }

      const figType = q.figureType || "none";
      const figData = q.figureData || "";
      const figErr = validateQuestionFigure(figType, figData);
      let safeFigureData = figData;
      if (figErr) {
        errors.push(`Question #${qNum}: ${figErr}`);
      } else if (figType === "svg" && figData) {
        safeFigureData = sanitizeSvg(figData);
        if (!safeFigureData) {
          errors.push(`Question #${qNum}: Raw SVG markup failed security sanitization.`);
        }
      }

      if (actualType === "mcq" || actualType === "msq") {
        if (!Array.isArray(q.options) || q.options.length < 2) {
          errors.push(
            `Question #${qNum}: MCQ/MSQ must contain at least 2 options.`,
          );
        } else if (q.options.some((opt) => !String(opt ?? "").trim())) {
          errors.push(`Question #${qNum}: MCQ/MSQ options cannot be empty.`);
        }
        const normalizedCorrect = Array.isArray(q.correct)
          ? q.correct
          : typeof q.correct === "number"
            ? [q.correct]
            : [];
        if (normalizedCorrect.length === 0) {
          errors.push(
            `Question #${qNum}: Missing correct answers array (e.g. "correct": [0]).`,
          );
        } else if (
          Array.isArray(q.options) &&
          normalizedCorrect.some(
            (c) => !Number.isInteger(c) || c < 0 || c >= q.options.length,
          )
        ) {
          errors.push(
            `Question #${qNum}: 'correct' index is out of bounds for options array.`,
          );
        }
      }
      if (
        actualType === "integer" &&
        (q.correctInt === null ||
          q.correctInt === undefined ||
          q.correctInt === "" ||
          !Number.isFinite(Number(q.correctInt)))
      ) {
        errors.push(
          `Question #${qNum}: Missing or invalid 'correctInt' numeric integer answer.`,
        );
      }

      if (hasNakedLatex(q.text)) {
        errors.push(
          `Question #${qNum}: LaTeX formula found without MathJax delimiters ($...$). Wrap equations in $...$ or $$...$$ (e.g. "$$x = \\\\frac{-b \\\\pm \\\\sqrt{D}}{2a}$$") so MathJax can render them correctly.`,
        );
      }
      if (Array.isArray(q.options)) {
        q.options.forEach((opt, oIdx) => {
          if (hasNakedLatex(opt)) {
            errors.push(
              `Question #${qNum} (Option ${String.fromCharCode(65 + oIdx)}): LaTeX formula missing MathJax delimiters ($...$). Wrap in $...$ (e.g. "$\\frac{16}{15}$").`,
            );
          }
        });
      }

      if (q.section) newSecs.add(String(q.section).trim());
      mapped.push({
        id: makeQuestionId() + "_" + idx,
        type: actualType,
        text: q.text || "",
        figureType: figType,
        figureData: safeFigureData,
        marks: Number.isFinite(qMarks) && qMarks >= 0 ? qMarks : 4,
        options:
          q.options ||
          (actualType === "integer" || actualType === "subjective"
            ? []
            : ["", "", "", ""]),
        correct: Array.isArray(q.correct)
          ? q.correct
          : typeof q.correct === "number"
            ? [q.correct]
            : [],
        correctInt:
          q.correctInt !== undefined &&
          q.correctInt !== null &&
          q.correctInt !== ""
            ? Number(q.correctInt)
            : null,
        explanation: q.explanation || "",
        section: q.section ? String(q.section).trim() : "",
      });
    });

    if (errors.length > 0) {
      setSmartJsonErrors(errors);
      showToast(
        `❌ Import Blocked: ${errors.length} validation issue${errors.length > 1 ? "s" : ""} found!`,
      );
      return;
    }

    setSections(Array.from(newSecs).join(", "));
    if (!Array.isArray(parsed)) {
      if (parsed.title) setTitle(String(parsed.title).slice(0, 200));
      if (parsed.subject) setSubject(String(parsed.subject).slice(0, 200));
      if (parsed.duration !== undefined) {
        const d = Number(parsed.duration);
        if (Number.isFinite(d)) {
          setDuration(
            Math.min(MAX_EXAM_DURATION, Math.max(MIN_EXAM_DURATION, Math.round(d))),
          );
        }
      }
      if (parsed.totalMarks !== undefined && Number.isFinite(Number(parsed.totalMarks))) {
        setTotalMarks(Math.max(0, Number(parsed.totalMarks)));
        setAutoSyncMarks(false);
      }
      if (parsed.negMarking !== undefined && Number.isFinite(Number(parsed.negMarking))) {
        setNegMarking(
          Math.min(MAX_NEGATIVE_MARKING, Math.max(0, Math.abs(Number(parsed.negMarking)))),
        );
      }
      if (parsed.sectionRules && typeof parsed.sectionRules === "object") {
        const cleanRules = {};
        for (const [k, v] of Object.entries(parsed.sectionRules)) {
          const cleanSec = String(k || "").trim();
          const lim = Math.floor(Number(v));
          if (cleanSec && Number.isFinite(lim) && lim > 0) {
            cleanRules[cleanSec] = lim;
          }
        }
        setSectionRules(cleanRules);
      }
    }
    if (jsonImportMode === "replace") {
      setQList(mapped);
      setActiveQIndex(0);
    } else {
      setQList((prev) => [...prev, ...mapped]);
    }
    setJsonDirty(false);
    setSmartJsonErrors([]);
    setDetailedJsonDiagnostics(null);
    setJsonEditorText("");
    setActiveTab("editor");
    showToast(
      jsonImportMode === "replace"
        ? `🎉 Paper updated with ${mapped.length} questions!`
        : `🎉 Appended ${mapped.length} questions successfully!`,
    );
  };

  const curQ = qList[activeQIndex] || qList[0];

  if (authLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  const isBlockedAuthenticatedStudent =
    currentUser &&
    userRole &&
    userRole !== "examiner" &&
    userRole !== "admin";

  if (
    isBlockedAuthenticatedStudent ||
    (!isOffline && userRole !== "examiner" && userRole !== "admin")
  ) {
    return (
      <div className="max-w-md mx-auto my-20 p-8 text-center bg-white rounded-3xl border border-slate-200 shadow-xl">
        <div className="w-16 h-16 bg-rose-50 text-rose-500 rounded-2xl flex items-center justify-center text-3xl mx-auto mb-4 border border-rose-100">
          <i className="ti ti-lock"></i>
        </div>
        <h3 className="text-xl font-black text-slate-900 mb-2">
          Access Restricted
        </h3>
        <p className="text-sm font-medium text-slate-500 mb-6">
          Only authorized examiners and administrators can create tests.
        </p>
        <button
          type="button"
          onClick={() => router.push("/")}
          className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-sm transition-all"
        >
          Return Home
        </button>
      </div>
    );
  }

  return (
    <div className="w-full min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans">
      <StudioHeader
        title={title}
        setTitle={setTitle}
        isOffline={isOffline}
        toggleOffline={toggleOffline}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        hasReviewedSettings={hasReviewedSettings}
        setHasReviewedSettings={setHasReviewedSettings}
        setIsSidebarOpen={setIsSidebarOpen}
        openJsonStudio={openJsonStudio}
        jsonHubOpen={jsonHubOpen}
        setJsonHubOpen={setJsonHubOpen}
        handleFileUpload={handleFileUpload}
        downloadTemplate={downloadTemplate}
        openGuideModal={openGuideModal}
        isFetchingQuota={isFetchingQuota}
        isUnlimited={isUnlimited}
        userQuota={userQuota}
        saveTest={saveTest}
        isProcessingSave={isProcessingSave}
        draftSyncState={draftSyncState}
      />

      {pendingDraft && (
        <div className="bg-amber-500 text-white px-4 py-2.5 text-xs font-bold flex flex-wrap items-center justify-between gap-3 animate-[slideDown_0.2s_ease]">
          <div className="flex items-center gap-2">
            <i className="ti ti-history text-lg"></i>
            <span>
              Unsaved draft recovered from local storage (
              {pendingDraft.qList?.length || 0} questions).
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="px-3 py-1 bg-amber-600 hover:bg-amber-700 rounded-lg text-white font-bold transition-colors"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleRestoreDraft}
              className="px-3 py-1 bg-white text-amber-900 hover:bg-amber-50 rounded-lg font-black transition-colors"
            >
              Restore Draft
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 flex max-w-[1700px] w-full mx-auto relative items-start overflow-x-clip">
        <QuestionSidebar
          isSidebarOpen={isSidebarOpen}
          setIsSidebarOpen={setIsSidebarOpen}
          qListCount={qList.length}
          navSearchQuery={navSearchQuery}
          setNavSearchQuery={setNavSearchQuery}
          navFilter={navFilter}
          setNavFilter={setNavFilter}
          navViewMode={navViewMode}
          setNavViewMode={setNavViewMode}
          displayedQuestions={displayedQuestions}
          incompleteIds={incompleteIdSet}
          activeQIndex={activeQIndex}
          setActiveQIndex={setActiveQIndex}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          duplicateQ={duplicateQ}
          rmQ={rmQ}
          addQ={addQ}
        />

        <main
          ref={mathContainerRef}
          className={`flex-1 min-w-0 p-3 sm:p-6 ${
            activeTab === "editor" ? "pb-24 lg:pb-10" : "pb-10"
          }`}
        >
          {activeTab === "editor" && (
            <QuestionEditor
              curQ={curQ}
              activeQIndex={activeQIndex}
              setActiveQIndex={setActiveQIndex}
              qListLength={qList.length}
              parsedSectionsArray={parsedSectionsArray}
              qTextareaRef={qTextareaRef}
              showStarterJsonBanner={showStarterJsonBanner}
              onDismissStarterBanner={() => setStarterBannerDismissed(true)}
              onOpenJsonStudio={openJsonStudio}
              insertSymbol={insertSymbol}
              updateQ={updateQ}
              changeQuestionType={changeQuestionType}
              moveQ={moveQ}
              duplicateQ={duplicateQ}
              rmQ={rmQ}
              addQ={addQ}
              handleImageUpload={handleImageUpload}
              setCorrectMCQ={setCorrectMCQ}
              toggleCorrectMSQ={toggleCorrectMSQ}
              updateOption={updateOption}
              removeOption={removeOption}
              addOption={addOption}
            />
          )}

          {activeTab === "settings" && (
            <ExamSettings
              title={title}
              setTitle={setTitle}
              subject={subject}
              setSubject={setSubject}
              sections={sections}
              setSections={setSections}
              parsedSectionsArray={parsedSectionsArray}
              duration={duration}
              setDuration={setDuration}
              autoSyncMarks={autoSyncMarks}
              setAutoSyncMarks={setAutoSyncMarks}
              totalMarks={totalMarks}
              setTotalMarks={setTotalMarks}
              calculatedExpectedMarks={calculatedExpectedMarks}
              negMarking={negMarking}
              setNegMarking={setNegMarking}
              openDate={openDate}
              setOpenDate={setOpenDate}
              expiryDate={expiryDate}
              setExpiryDate={setExpiryDate}
              sectionRules={sectionRules}
              setSectionRules={setSectionRules}
              allowNav={allowNav}
              setAllowNav={setAllowNav}
              allowChange={allowChange}
              setAllowChange={setAllowChange}
              showPalette={showPalette}
              setShowPalette={setShowPalette}
              randomOrder={randomOrder}
              setRandomOrder={setRandomOrder}
              shuffleOpts={shuffleOpts}
              setShuffleOpts={setShuffleOpts}
              antiCheat={antiCheat}
              setAntiCheat={setAntiCheat}
              fullScreenMode={fullScreenMode}
              setFullScreenMode={setFullScreenMode}
              access={access}
              setAccess={setAccess}
              resultVis={resultVis}
              setResultVis={setResultVis}
              resultPublishTime={resultPublishTime}
              setResultPublishTime={setResultPublishTime}
              scoreVis={scoreVis}
              setScoreVis={setScoreVis}
              passingMode={passingMode}
              setPassingMode={setPassingMode}
              passingValue={passingValue}
              setPassingValue={setPassingValue}
            />
          )}

          {activeTab === "preview" && (
            <StudentPreview
              title={title}
              qList={qList}
              curQ={curQ}
              activeQIndex={activeQIndex}
              setActiveQIndex={setActiveQIndex}
              negMarking={negMarking}
              simPaletteOpen={simPaletteOpen}
              setSimPaletteOpen={setSimPaletteOpen}
              simAnswers={simAnswers}
              setSimAnswers={setSimAnswers}
              simMarkedForReview={simMarkedForReview}
              setSimMarkedForReview={setSimMarkedForReview}
              showToast={showToast}
            />
          )}

          {activeTab === "json" && (
            <JsonStudioTab
              jsonEditorText={jsonEditorText}
              setJsonEditorText={setJsonEditorText}
              jsonDirty={jsonDirty}
              setJsonDirty={setJsonDirty}
              jsonImportMode={jsonImportMode}
              setJsonImportMode={setJsonImportMode}
              syncJsonFromEditor={syncJsonFromEditor}
              smartJsonErrors={smartJsonErrors}
              setSmartJsonErrors={setSmartJsonErrors}
              detailedJsonDiagnostics={detailedJsonDiagnostics}
              setDetailedJsonDiagnostics={setDetailedJsonDiagnostics}
              smartJsonSuccessMsg={smartJsonSuccessMsg}
              jsonMobileView={jsonMobileView}
              setJsonMobileView={setJsonMobileView}
              handleAutoRepair={handleAutoRepair}
              handleFileUpload={handleFileUpload}
              downloadTemplate={downloadTemplate}
              handleSmartImport={handleSmartImport}
              openGuideModal={openGuideModal}
              onBackToEditor={() => setActiveTab("editor")}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Quick-Action Bar (Editor tab only so Settings/JSON stay unobstructed) */}
      {activeTab === "editor" && (
        <div className="fixed bottom-0 inset-x-0 z-[80] lg:hidden bg-white/95 backdrop-blur-md border-t border-slate-200 px-3 py-2 flex items-center justify-between gap-2 shadow-lg">
          <button
            type="button"
            onClick={() => setActiveQIndex((p) => Math.max(0, p - 1))}
            disabled={activeQIndex === 0}
            className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl disabled:opacity-30 transition-all flex items-center gap-1"
          >
            <i className="ti ti-chevron-left"></i> Prev
          </button>

          <button
            type="button"
            onClick={() => setIsSidebarOpen(true)}
            className="flex-1 py-2.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-black text-xs rounded-xl border border-blue-200 transition-all flex items-center justify-center gap-1.5 shadow-2xs"
          >
            <i className="ti ti-layout-grid"></i>
            <span>
              Q{qList.length > 0 ? activeQIndex + 1 : 0} of {qList.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (activeQIndex < qList.length - 1) {
                setActiveQIndex((p) => p + 1);
              } else {
                addQ("mcq");
              }
            }}
            className="px-3.5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl transition-all shadow-xs flex items-center gap-1"
          >
            {activeQIndex < qList.length - 1 ? (
              <>
                Next <i className="ti ti-chevron-right"></i>
              </>
            ) : (
              <>
                <i className="ti ti-plus"></i> Add
              </>
            )}
          </button>
        </div>
      )}

      <StudioModals
        successModal={successModal}
        setSuccessModal={setSuccessModal}
        showToast={showToast}
        onNavigate={(path) => router.push(path)}
        preFlightModalOpen={preFlightModalOpen}
        setPreFlightModalOpen={setPreFlightModalOpen}
        setHasReviewedSettings={setHasReviewedSettings}
        setActiveTab={setActiveTab}
        saveTest={saveTest}
        title={title}
        subject={subject}
        duration={duration}
        totalMarks={
          autoSyncMarks ? calculatedExpectedMarks : Number(totalMarks || 0)
        }
        calculatedExpectedMarks={calculatedExpectedMarks}
        autoSyncMarks={autoSyncMarks}
        onSyncMarks={() => {
          setAutoSyncMarks(true);
          setTotalMarks(calculatedExpectedMarks);
          showToast(`✅ Marks synced to ${calculatedExpectedMarks}`);
        }}
        marksBreakdown={marksAnalysis.breakdown}
        hasOptionalCap={marksAnalysis.hasOptionalCap}
        negMarking={negMarking}
        paperSummary={paperSummary}
        parsedSectionsArray={parsedSectionsArray}
        sectionRules={sectionRules}
        access={access}
        allowNav={allowNav}
        allowChange={allowChange}
        showPalette={showPalette}
        randomOrder={randomOrder}
        shuffleOpts={shuffleOpts}
        antiCheat={antiCheat}
        fullScreenMode={fullScreenMode}
        resultVis={resultVis}
        resultPublishTime={resultPublishTime}
        scoreVis={scoreVis}
        openDate={openDate}
        expiryDate={expiryDate}
        isOffline={isOffline}
        isProcessingSave={isProcessingSave}
        mismatchModal={mismatchModal}
        setMismatchModal={setMismatchModal}
        proceedWithSave={proceedWithSave}
        limitExceededModal={limitExceededModal}
        setLimitExceededModal={setLimitExceededModal}
        createGuideModalOpen={createGuideModalOpen}
        setCreateGuideModalOpen={setCreateGuideModalOpen}
        guideActiveTab={guideActiveTab}
        setGuideActiveTab={setGuideActiveTab}
        onLoadGuideSample={(text) => {
          setJsonEditorText(text);
          setJsonDirty(true);
          setJsonImportMode("append");
          setSmartJsonErrors([]);
          setDetailedJsonDiagnostics(null);
          setActiveTab("json");
          setCreateGuideModalOpen(false);
        }}
        sysAlert={sysAlert}
        setSysAlert={setSysAlert}
      />

      {toastMsg && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-[250] bg-slate-900 text-white px-5 py-2.5 rounded-2xl shadow-xl text-xs font-bold animate-[slideUp_0.2s_ease] ${
            activeTab === "editor" ? "bottom-20 lg:bottom-6" : "bottom-6"
          }`}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
