// src/app/student/page.js
"use client";
import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useMemo,
  useCallback,
  memo,
  Suspense,
} from "react";
import { useAuth } from "../../context/AuthContext";
import { useRouter, useSearchParams } from "next/navigation";
import { database, auth } from "../../lib/firebase";
import {
  ref,
  set,
  update,
  get,
  onDisconnect,
  remove,
  query,
  orderByChild,
  equalTo,
  onValue,
} from "firebase/database";
import SmilesViewer from "../../components/SmilesViewer";
import { sanitizeSvg } from "../../lib/sanitizeSvg";
import { analyzePaperMarks } from "../../lib/studioAlgorithms";
import {
  FREE_TIER_MAX_STUDENTS,
  FREE_TIER_LIMIT_MESSAGE,
} from "../../lib/billingEngine";
import { LIVE_HEARTBEAT_INTERVAL_MS } from "../../lib/livePresenceEngine";
import {
  parseScheduleTimestampMs,
  resolveCloseDateRaw,
} from "../../lib/scheduleEngine";
import {
  isAnswerFilled,
  formatExamTime,
  stripSensitiveTestData,
  readPendingSubmissionsSafe,
  writePendingSubmissionsSafe,
  upsertPendingSubmissionSafe,
  removePendingSubmissionByTestId,
  buildShufflePlan,
  restoreQuestionsFromDraft,
  computeExamStats,
  buildDraftStorageKey,
  decodeDraftPayload,
  writeExamDraft,
  findDraftForTest,
  findPendingResumeDraft,
  removeDraftsForTest,
  normalizeDraftAnswers,
} from "../../lib/examEngine";
import StaticMath, {
  MATH_DELIMITER_RE,
  getCachedMathHtml,
  setCachedMathHtml,
  extractQuestionMathStrings,
} from "../../components/student/StaticMath";
import JoinGatewayView from "../../components/student/JoinGatewayView";
import InstructionsView from "../../components/student/InstructionsView";
import ExamTimerPill from "../../components/student/ExamTimerPill";
import RoughPadWidget from "../../components/student/RoughPadWidget";
import {
  ExamPaletteSidebar,
  ExamPaletteMobileSheet,
} from "../../components/student/ExamPalette";
import SubmitReviewPage from "../../components/student/SubmitReviewPage";
import {
  ExamBlockingOverlay,
  OfflineSavedView,
  FigureZoomModal,
  CheatWarningModal,
  SystemAlertModal,
} from "../../components/student/ExamOverlays";
import {
  readRouteUiState,
  writeRouteUiState,
  invalidateSwrKeys,
  broadcastCacheInvalidation,
} from "../../lib/silentCache";
import { signInAnonymously } from "firebase/auth";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

async function resolveTokenBounded(user, forceRefresh = false, timeoutMs = 5000) {
  if (!user) return "";
  let timerId = null;
  try {
    return await Promise.race([
      user.getIdToken(forceRefresh),
      new Promise((_, reject) => {
        timerId = setTimeout(
          () => reject(new Error("Auth token timeout")),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    clearTimeout(timerId);
  }
}

async function ensureFirebaseAuthToken(forceRefresh = false, timeoutMs = 4500) {
  if (!auth) return { token: "", user: null, authBlocked: true };
  if (!auth.currentUser && typeof auth.authStateReady === "function") {
    await Promise.race([
      auth.authStateReady(),
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]).catch(() => {});
  }

  let fbUser = auth.currentUser;
  if (!fbUser) {
    try {
      const cred = await Promise.race([
        signInAnonymously(auth),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Guest auth timeout")), timeoutMs),
        ),
      ]);
      fbUser = cred?.user || auth.currentUser;
    } catch (err) {
      return {
        token: "",
        user: null,
        authBlocked: true,
        errorCode: err?.code || "",
      };
    }
  }

  if (!fbUser || typeof fbUser.getIdToken !== "function") {
    return { token: "", user: null, authBlocked: true };
  }

  const token = await resolveTokenBounded(fbUser, forceRefresh, timeoutMs).catch(
    () => "",
  );
  return { token, user: fbUser, authBlocked: !token };
}

// Thundering-Herd Resilient Evaluation POST with AbortController Timeout & Jittered Backoff (429/502/503/504)
async function postEvaluateWithBackoff(
  url,
  payload,
  token,
  maxRetries = 2,
  timeoutMs = 18000,
) {
  let attempt = 0;
  let lastError = null;
  const bodyStr = JSON.stringify(payload);

  while (attempt <= maxRetries) {
    const controller = new AbortController();
    const timerId = setTimeout(() => {
      try {
        controller.abort();
      } catch {
        /* ignore */
      }
    }, timeoutMs);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: bodyStr,
        signal: controller.signal,
      });
      if (
        (response.status === 429 ||
          response.status === 502 ||
          response.status === 503 ||
          response.status === 504) &&
        attempt < maxRetries
      ) {
        const delayMs =
          Math.pow(2, attempt) * 700 + Math.floor(Math.random() * 600);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        attempt += 1;
        continue;
      }
      return response;
    } catch (err) {
      lastError =
        err?.name === "AbortError"
          ? new Error("Submission request timed out.")
          : err;
      if (attempt >= maxRetries) throw lastError;
      const delayMs =
        Math.pow(2, attempt) * 700 + Math.floor(Math.random() * 600);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    } finally {
      clearTimeout(timerId);
    }
  }
  throw lastError || new Error("Network failure during evaluation.");
}

function applySmartShuffle(test) {
  const shouldShuffleQs = test.shuffleQs === true || test.randomOrder === true;
  if (test.shuffleOpts === false && !shouldShuffleQs) return test;

  const clonedTest = JSON.parse(JSON.stringify(test));

  if (!Array.isArray(clonedTest.questions)) {
    clonedTest.questions =
      clonedTest.questions && typeof clonedTest.questions === "object"
        ? Object.values(clonedTest.questions).filter(Boolean)
        : [];
  }

  clonedTest.questions = clonedTest.questions.map((q, idx) => {
    q.originalQIdx = idx;
    return q;
  });

  if (test.shuffleOpts !== false) {
    clonedTest.questions = clonedTest.questions.map((q) => {
      const optArr = Array.isArray(q.options)
        ? q.options
        : q.options && typeof q.options === "object"
          ? Object.values(q.options)
          : null;
      if ((q.type === "mcq" || q.type === "msq") && optArr && optArr.length > 0) {
        q.options = optArr;
        const hasFixedOption = optArr.some((opt) => {
          const lowerOpt = String(opt ?? "")
            .toLowerCase()
            .replace(/<[^>]*>?/gm, "")
            .trim();
          return (
            lowerOpt.includes("all of") ||
            lowerOpt.includes("none of") ||
            lowerOpt.includes("both ") ||
            lowerOpt.includes("only ")
          );
        });

        if (hasFixedOption) return q;

        const standardOpts = optArr.map((opt, idx) => ({
          text: opt,
          originalIdx: idx,
        }));

        for (let i = standardOpts.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [standardOpts[i], standardOpts[j]] = [
            standardOpts[j],
            standardOpts[i],
          ];
        }

        q.options = standardOpts.map((o) => o.text);
        q.optionMap = standardOpts.map((o) => o.originalIdx);

        const newCorrectArray = [];
        if (Array.isArray(q.correct)) {
          q.correct.forEach((cIdx) => {
            const newIdx = standardOpts.findIndex(
              (o) => o.originalIdx === cIdx,
            );
            if (newIdx !== -1) newCorrectArray.push(newIdx);
          });
        }
        q.correct = newCorrectArray;
      }
      return q;
    });
  }

  if (shouldShuffleQs) {
    const shuffleInPlace = (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    };

    const sectionsArr = Array.isArray(clonedTest.sections)
      ? clonedTest.sections
      : clonedTest.sections && typeof clonedTest.sections === "object"
        ? Object.values(clonedTest.sections).filter(Boolean)
        : [];

    if (sectionsArr.length > 0) {
      const uniqueSections = Array.from(new Set(sectionsArr));
      const usedIndices = new Set();
      let finalShuffledQuestions = [];

      uniqueSections.forEach((sec, secIdx) => {
        const sectionQs = [];
        clonedTest.questions.forEach((q, idx) => {
          if (usedIndices.has(idx)) return;
          const belongs = q.section === sec || (!q.section && secIdx === 0);
          if (belongs) {
            usedIndices.add(idx);
            sectionQs.push(q);
          }
        });
        shuffleInPlace(sectionQs);
        finalShuffledQuestions = [...finalShuffledQuestions, ...sectionQs];
      });

      const leftoverQs = clonedTest.questions.filter((_, idx) => !usedIndices.has(idx));
      if (leftoverQs.length > 0) {
        shuffleInPlace(leftoverQs);
        finalShuffledQuestions = [...finalShuffledQuestions, ...leftoverQs];
      }

      clonedTest.questions = finalShuffledQuestions;
    } else {
      shuffleInPlace(clonedTest.questions);
    }
  }

  return clonedTest;
}

function StudentPortalContent() {
  const { currentUser, userRole, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams(); //   NAYA: URL Params Reader

  const [isMounted, setIsMounted] = useState(false);
  const [isFetchingTest, setIsFetchingTest] = useState(false);
  const autoJoinTriggered = useRef(false); //   Prevent infinite loop

  // --- SCREEN STATES ---
  const [step, setStep] = useState("join");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [draftToResume, setDraftToResume] = useState(null);
  const [pendingDraftPrompt, setPendingDraftPrompt] = useState(null);
  const [paletteFilter, setPaletteFilter] = useState("all"); // "all" | "answered" | "marked" | "pending"
  const [visitedQs, setVisitedQs] = useState({ 0: true });
  const [lockedQs, setLockedQs] = useState({});

  // --- FORM STATES ---
  const [name, setName] = useState("");
  const [roll, setRoll] = useState("");
  const [code, setCode] = useState("");
  const [activeTest, setActiveTest] = useState(null);
  const [isDirectJoin, setIsDirectJoin] = useState(false);

  // Role-Verified Examiner Demo Detection (declared AFTER activeTest to avoid TDZ)
  const isPrivilegedRole = userRole === "examiner" || userRole === "admin";
  const isExaminerDemo = Boolean(
    isPrivilegedRole &&
      activeTest &&
      (userRole === "admin" ||
        activeTest.isLocal ||
        (currentUser?.uid && activeTest.creatorUid === currentUser.uid)),
  );

  // --- EXAM ENGINE STATES ---
  const [curQ, setCurQ] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [isMobilePaletteOpen, setIsMobilePaletteOpen] = useState(false);
  const [isRoughPadOpen, setIsRoughPadOpen] = useState(false);

  //   NAYA: Figure Loading State (For TikZ & Images)
  const [imgLoaded, setImgLoaded] = useState(false);
  const [zoomFigure, setZoomFigure] = useState(null);

  // --- CUSTOM POPUPS & ALERTS ---
  const [joinError, setJoinError] = useState("");
  const [cheatWarning, setCheatWarning] = useState(null);
  const [sysModal, setSysModal] = useState(null);
  const [isDeviceOnline, setIsDeviceOnline] = useState(true);
  const [rulesAgreed, setRulesAgreed] = useState(true);

  // --- REFS ---
  const endTimeRef = useRef(null);
  const serverStartTimeRef = useRef(null);
  const serverOffsetRef = useRef(0);
  const warningsRef = useRef(0);
  const cheatLogsRef = useRef([]);
  const lastWarningTimeRef = useRef(0);
  const isActionLockedRef = useRef(false);
  const sessionUidRef = useRef(null);
  const presenceRefTarget = useRef(null);
  const handleFinalSubmitRef = useRef(null);
  const handleJoinTestRef = useRef(null);
  const persistExamDraftRef = useRef(null);
  const draftDebounceTimerRef = useRef(null);
  const shufflePlanRef = useRef(null);
  const qTimeRef = useRef({});
  const activeQEnteredAtRef = useRef(0);
  const activeQIdxRef = useRef(0);
  const shortcutActionsRef = useRef(null);
  const questionAreaRef = useRef(null);
  const qScrollRef = useRef(null);
  const isSyncingOfflineRef = useRef(false);
  const autoSubmitTriggeredRef = useRef(false);
  const submissionInFlightRef = useRef(false);
  const skipDraftFlushRef = useRef(false);
  const autoSubmitTimerRef = useRef(null);
  const isComponentMountedRef = useRef(true);

  useEffect(() => {
    isComponentMountedRef.current = true;
    return () => {
      isComponentMountedRef.current = false;
      clearTimeout(autoSubmitTimerRef.current);
      clearTimeout(draftDebounceTimerRef.current);
    };
  }, []);

  // 🛡️ TRUE SERVER TIME (Google Atomic Clock Sync - Prevents Local Machine Clock Tampering)
  const getTrueNow = () => Date.now() + (serverOffsetRef.current || 0);

  const getRemainingSeconds = useCallback(() => {
    if (!endTimeRef.current) return 0;
    return Math.max(0, Math.floor((endTimeRef.current - getTrueNow()) / 1000));
  }, []);

  const recordActiveQuestionTime = useCallback(() => {
    if (!activeQEnteredAtRef.current) return;
    const elapsedSecs = Math.floor(
      (Date.now() - activeQEnteredAtRef.current) / 1000,
    );
    if (elapsedSecs > 0) {
      const idx = activeQIdxRef.current;
      qTimeRef.current[idx] = (qTimeRef.current[idx] || 0) + elapsedSecs;
      activeQEnteredAtRef.current = Date.now();
    }
  }, []);

  const buildSubmissionPayload = useCallback(
    (options = {}) => {
      const sourceQuestions =
        options?.questions || activeTest?.questions || [];
      const sourceAnswers = options?.answers || answers || [];

      const rawAnswers = sourceAnswers.map((ans, i) => {
        const actualQ = sourceQuestions[i];
        const origQIdx =
          actualQ?.originalQIdx !== undefined ? actualQ.originalQIdx : i;

        let origVal = ans?.val ?? null;
        if (
          origVal !== null &&
          (actualQ?.type === "mcq" || actualQ?.type === "msq") &&
          actualQ?.optionMap
        ) {
          if (Array.isArray(origVal)) {
            origVal = origVal
              .map((v) => actualQ.optionMap[v])
              .filter((v) => v !== undefined);
          } else {
            origVal =
              actualQ.optionMap[origVal] !== undefined
                ? actualQ.optionMap[origVal]
                : null;
          }
        }

        if (typeof origVal === "string") {
          const trimmed = origVal.trim();
          if (
            trimmed === "" ||
            trimmed === "-" ||
            trimmed === "." ||
            trimmed === "-." ||
            trimmed === "-0."
          ) {
            origVal = null;
          }
        }
        return {
          qIndex: origQIdx,
          val: origVal,
        };
      });

      const mappedQTime = {};
      const sourceQTime = options?.qTime || qTimeRef.current || {};
      let qTimeSum = 0;
      Object.keys(sourceQTime).forEach((shuffledIdx) => {
        const secs = Math.max(0, Math.floor(Number(sourceQTime[shuffledIdx]) || 0));
        qTimeSum += secs;
        const origQIdx =
          sourceQuestions[shuffledIdx]?.originalQIdx !== undefined
            ? sourceQuestions[shuffledIdx].originalQIdx
            : shuffledIdx;
        mappedQTime[origQIdx] = (mappedQTime[origQIdx] || 0) + secs;
      });

      // Fallback include current active question delta if caller did not flush first
      if (activeQEnteredAtRef.current > 0) {
        const activeIdx = activeQIdxRef.current;
        const origActiveIdx =
          sourceQuestions[activeIdx]?.originalQIdx !== undefined
            ? sourceQuestions[activeIdx].originalQIdx
            : activeIdx;
        if (!mappedQTime[origActiveIdx]) {
          const liveDelta = Math.max(
            0,
            Math.floor((Date.now() - activeQEnteredAtRef.current) / 1000),
          );
          if (liveDelta > 0) {
            mappedQTime[origActiveIdx] = liveDelta;
            qTimeSum += liveDelta;
          }
        }
      }

      const trueNowMs = getTrueNow();
      const totalSecondsGiven = activeTest?.duration
        ? activeTest.duration * 60
        : 0;
      const exactRemaining = endTimeRef.current
        ? Math.max(0, Math.floor((endTimeRef.current - trueNowMs) / 1000))
        : 0;
      const elapsedByEnd =
        totalSecondsGiven > 0
          ? Math.max(0, totalSecondsGiven - exactRemaining)
          : 0;
      const elapsedByStart = serverStartTimeRef.current
        ? Math.max(0, Math.floor((trueNowMs - serverStartTimeRef.current) / 1000))
        : 0;
      const secondsSpent = Math.max(elapsedByStart, elapsedByEnd, qTimeSum);

      return {
        testId: activeTest?.id,
        student: {
          uid: currentUser?.uid || auth.currentUser?.uid || "anonymous",
          name: name || "Student",
          roll: roll || "",
        },
        answers: rawAnswers,
        timeTaken: formatExamTime(secondsSpent),
        timeSpentPerQuestion: mappedQTime,
        cheatLogs: options?.cheatLogs || cheatLogsRef.current || [],
      };
    },
    [activeTest, answers, currentUser?.uid, name, roll],
  );

  const handleAutoExpireSubmit = useCallback(
    (overrideOptions = {}) => {
      if (autoSubmitTriggeredRef.current || submissionInFlightRef.current) return;
      autoSubmitTriggeredRef.current = true;
      isActionLockedRef.current = true;
      skipDraftFlushRef.current = true;
      clearTimeout(draftDebounceTimerRef.current);

      setCheatWarning(null);
      setSysModal(null);
      setZoomFigure(null);
      setIsMobilePaletteOpen(false);
      setIsRoughPadOpen(false);
      setIsSubmitting(true);
      recordActiveQuestionTime();

      // Immediate pre-jitter backup into Offline Vault so closing tab during 0–6s burst never loses submission!
      const prebuiltPayload = activeTest
        ? buildSubmissionPayload({ ...overrideOptions, isAuto: true })
        : null;
      if (prebuiltPayload && activeTest?.id && !activeTest?.isLocal) {
        upsertPendingSubmissionSafe(activeTest.id, prebuiltPayload);
      }

      // 6-second thundering-herd jitter spreads 10K+ simultaneous auto-submits smoothly
      const randomDelay = Math.floor(Math.random() * 6000);
      clearTimeout(autoSubmitTimerRef.current);
      autoSubmitTimerRef.current = setTimeout(() => {
        if (!isComponentMountedRef.current) return;
        handleFinalSubmitRef.current?.({
          ...overrideOptions,
          isAuto: true,
          prebuiltPayload,
        });
      }, randomDelay);
    },
    [activeTest, buildSubmissionPayload, recordActiveQuestionTime],
  );

  const examStats = useMemo(
    () =>
      computeExamStats(
        activeTest?.questions,
        activeTest?.sections,
        activeTest?.sectionRules,
        answers,
      ),
    [
      activeTest?.questions,
      activeTest?.sections,
      activeTest?.sectionRules,
      answers,
    ],
  );

  const maxAllowedQuestions = examStats.maxAllowedQuestions;

  const getSecRuleLimit = (secName) => {
    const clean = String(secName || "").trim().toLowerCase();
    return clean ? examStats.rulesMap.get(clean) || 0 : 0;
  };

  const paperMarksSummary = useMemo(
    () =>
      analyzePaperMarks(
        activeTest?.questions || [],
        activeTest?.sections || [],
        activeTest?.sectionRules || {},
      ),
    [activeTest],
  );

  const currentQuestion = activeTest?.questions?.[curQ] || null;

  useEffect(() => {
    Promise.resolve().then(() => {
      setIsMounted(true);
      if (typeof navigator !== "undefined") {
        setIsDeviceOnline(navigator.onLine);
      }
      const savedJoin = readRouteUiState("student_join_form");
      if (savedJoin?.code && !searchParams?.get("code") && !searchParams?.get("token")) {
        setCode((prev) => prev || savedJoin.code);
      }
    });
    const handleOnline = () => setIsDeviceOnline(true);
    const handleOffline = () => setIsDeviceOnline(false);
    if (typeof window !== "undefined") {
      window.addEventListener("online", handleOnline);
      window.addEventListener("offline", handleOffline);
    }
    const offsetRef = ref(database, ".info/serverTimeOffset");
    const unsub = onValue(offsetRef, (snap) => {
      serverOffsetRef.current = Number(snap.val()) || 0;
    });
    return () => {
      unsub();
      if (typeof window !== "undefined") {
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
      }
    };
  }, [searchParams]);

  useEffect(() => {
    if (step === "join") {
      writeRouteUiState("student_join_form", { code });
    }
  }, [step, code]);

  //   Profile Details Auto-Fill (async microtask avoids cascading sync effect setState)
  useEffect(() => {
    if (!currentUser) return undefined;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      if (currentUser.displayName) setName(currentUser.displayName);
      if (currentUser.rollNo || currentUser.examinerId) {
        setRoll(currentUser.rollNo || currentUser.examinerId || "");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  // 🛡️ ZERO-TRUST GUEST AUTH: Ensures guest candidates receive cryptographic JWT tokens
  useEffect(() => {
    if (isMounted && !authLoading && !currentUser && !auth.currentUser) {
      signInAnonymously(auth).catch((err) => {
        console.warn("Silent guest auth initialized locally:", err?.message || err);
      });
    }
  }, [isMounted, authLoading, currentUser]);

  //   THE AUTO-JOIN SENSOR (SMART TOKEN DECODER & URL CODE LISTENER)
  useEffect(() => {
    if (!isMounted || authLoading || !searchParams) return undefined;
    const secretToken = searchParams.get("token");
    const urlCode = searchParams.get("code");
    if (!secretToken && !urlCode) return undefined;

    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled || autoJoinTriggered.current) return;

      if (secretToken) {
        try {
          const decoded = atob(secretToken);
          if (decoded.includes("-EXAMITOP-AUTO")) {
            const rawCode = decoded.split("-")[0];
            autoJoinTriggered.current = true;
            setIsDirectJoin(true);

            const immediateName = currentUser?.displayName || name;
            const immediateRoll =
              currentUser?.rollNo || currentUser?.examinerId || roll;

            setCode(rawCode);
            window.history.replaceState({}, document.title, "/student");
            handleJoinTestRef.current?.(rawCode, immediateName, immediateRoll, true);
          }
        } catch {
          console.error("Invalid Security Token");
        }
      } else if (urlCode) {
        const cleanCode = urlCode.trim().toUpperCase();
        const isDemoParam = searchParams.get("demo") === "true";
        setCode(cleanCode);
        if (currentUser) {
          autoJoinTriggered.current = true;
          setIsDirectJoin(true);
          const immediateName =
            currentUser?.displayName ||
            currentUser?.email?.split("@")[0] ||
            name ||
            "Demo Examiner";
          const immediateRoll =
            currentUser?.rollNo || currentUser?.examinerId || roll || "DEMO";
          window.history.replaceState({}, document.title, "/student");
          handleJoinTestRef.current?.(
            cleanCode,
            immediateName,
            immediateRoll,
            true,
            isDemoParam,
          );
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isMounted, authLoading, searchParams, currentUser, name, roll]);

  //EXAM AMNESIA CURE (Remember active exam on Ctrl+R Refresh)
  useEffect(() => {
    if (step === "exam" && activeTest && code) {
      sessionStorage.setItem(
        "examitop_active_exam",
        JSON.stringify({
          code: code,
          name: name,
          roll: roll,
        }),
      );
    }
  }, [step, activeTest, code, name, roll]);

  useEffect(() => {
    if (!isMounted || authLoading || step !== "join" || autoJoinTriggered.current) {
      return undefined;
    }

    const isArenaLanding = searchParams?.get("arena") === "1";
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled || autoJoinTriggered.current) return;

      if (isArenaLanding) {
        sessionStorage.removeItem("examitop_active_exam");
        if (typeof window !== "undefined") {
          window.history.replaceState({}, document.title, "/student");
        }
      } else {
        const savedSession = sessionStorage.getItem("examitop_active_exam");
        if (savedSession) {
          try {
            const parsed = JSON.parse(savedSession);
            if (parsed.code) {
              setCode(parsed.code);
              setName(parsed.name || "");
              setRoll(parsed.roll || "");
              autoJoinTriggered.current = true;
              handleJoinTestRef.current?.(
                parsed.code,
                parsed.name || "Student",
                parsed.roll || "",
                true,
              );
              return;
            }
          } catch {
            // Ignore malformed session marker
          }
        }
      }

      // Non-blocking draft detection: NEVER auto-hijack /student into an old exam!
      try {
        const hit = findPendingResumeDraft();
        if (hit?.draft) {
          const { storageKey, draft } = hit;
          const hasAnswers =
            Array.isArray(draft.answers) &&
            draft.answers.some((a) => isAnswerFilled(a?.val));
          if (hasAnswers) {
            const parts = storageKey.replace(/^exam_draft_/, "").split("_");
            const parsedRoll = parts.length >= 4 ? parts[parts.length - 2] : "";
            const parsedName = parts.length >= 4 ? parts[parts.length - 3] : "";
            const parsedTestId =
              parts.length >= 4
                ? parts.slice(0, parts.length - 3).join("_")
                : parts[0];

            const targetCode = draft.testCode || draft.testId || parsedTestId;
            const targetName =
              draft.name ||
              (parsedName && parsedName !== "guest" ? parsedName : "");
            const targetRoll =
              draft.roll ||
              (parsedRoll && parsedRoll !== "noroll" ? parsedRoll : "");

            if (targetCode) {
              setPendingDraftPrompt({
                testId: draft.testId || parsedTestId,
                storageKey,
                code: targetCode,
                name: targetName || "Student",
                roll: targetRoll || "",
              });
            }
          }
        }
      } catch (storageErr) {
        console.warn("Storage auto-detection error:", storageErr);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isMounted, authLoading, step, searchParams]);

  // 1. Background MathJax Neighbor Pre-Warmer + Cross-Device Top Scroll Reset
  useIsomorphicLayoutEffect(() => {
    if (step !== "exam") return;
    const activeEl =
      typeof document !== "undefined" ? document.activeElement : null;
    if (
      activeEl &&
      activeEl !== document.body &&
      typeof activeEl.blur === "function" &&
      questionAreaRef.current?.contains(activeEl)
    ) {
      activeEl.blur();
    }
    if (qScrollRef.current) {
      qScrollRef.current.scrollTop = 0;
    }
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
    }
  }, [curQ, step]);

  useEffect(() => {
    if (
      (step !== "exam" && step !== "instructions") ||
      !activeTest?.questions?.length ||
      typeof window === "undefined"
    ) {
      return undefined;
    }

    const total = activeTest.questions.length;
    const candidateIndices =
      step === "instructions"
        ? [0, 1].filter((i) => i < total)
        : [curQ + 1, curQ + 2, curQ - 1].filter((i) => i >= 0 && i < total);

    const uniqueSafeHtmls = [];
    const seen = new Set();
    for (let i = 0; i < candidateIndices.length; i++) {
      const strs = extractQuestionMathStrings(activeTest.questions[candidateIndices[i]]);
      for (let j = 0; j < strs.length; j++) {
        const s = strs[j];
        if (
          s &&
          !seen.has(s) &&
          MATH_DELIMITER_RE.test(s) &&
          getCachedMathHtml(s) === null
        ) {
          seen.add(s);
          uniqueSafeHtmls.push(s);
        }
      }
    }

    if (uniqueSafeHtmls.length === 0) return undefined;

    let cancelled = false;
    let idleHandle = null;
    let stageEl = null;

    const runPrewarm = async () => {
      if (cancelled || !window.MathJax?.typesetPromise) return;
      stageEl = document.createElement("div");
      stageEl.setAttribute("aria-hidden", "true");
      stageEl.style.cssText =
        "position:fixed;left:-99999px;top:0;width:800px;visibility:hidden;pointer-events:none;z-index:-1;";

      const slots = uniqueSafeHtmls.map((safeStr) => {
        const node = document.createElement("div");
        node.innerHTML = safeStr;
        stageEl.appendChild(node);
        return { safeStr, node };
      });

      document.body.appendChild(stageEl);
      try {
        await window.MathJax.typesetPromise([stageEl]);
        if (!cancelled) {
          for (let k = 0; k < slots.length; k++) {
            setCachedMathHtml(slots[k].safeStr, slots[k].node.innerHTML);
          }
        }
      } catch {
        // Silent background warmup fallback; foreground StaticMath still handles cache-miss
      } finally {
        try {
          window.MathJax?.typesetClear?.([stageEl]);
        } catch {
          // Ignore MathJax cleanup warning
        }
        if (stageEl?.parentNode) {
          stageEl.parentNode.removeChild(stageEl);
        }
      }
    };

    if (typeof window.requestIdleCallback === "function") {
      idleHandle = window.requestIdleCallback(runPrewarm, { timeout: 250 });
    } else {
      idleHandle = setTimeout(runPrewarm, 50);
    }

    return () => {
      cancelled = true;
      if (
        idleHandle !== null &&
        typeof window.cancelIdleCallback === "function" &&
        typeof window.requestIdleCallback === "function"
      ) {
        window.cancelIdleCallback(idleHandle);
      } else if (idleHandle !== null) {
        clearTimeout(idleHandle);
      }
      if (stageEl?.parentNode) {
        stageEl.parentNode.removeChild(stageEl);
      }
    };
  }, [curQ, step, activeTest]);

  // Hide Global Header & Sub-Navbar during Instructions and Exam
  useEffect(() => {
    const header = document.querySelector(".app-header");
    const subNav = document.getElementById("dynamic-nav-wrapper"); // Sub-navbar (pills) ko bhi target kiya

    if (step === "exam" || step === "instructions" || step === "review") {
      if (header) header.style.display = "none";
      if (subNav) subNav.style.display = "none";
    } else {
      if (header) header.style.display = "";
      if (subNav) subNav.style.display = "";
    }
    // Cleanup: Jab form submit karke page se bahar jaye (Results par), toh sab normal ho jaye
    return () => {
      if (header) header.style.display = "";
      if (subNav) subNav.style.display = "";
    };
  }, [step]);

  // 2. AUTO-SAVE COMPACT DRAFT (~95% smaller via shufflePlan + 300ms debounce + immediate flush hooks)
  const persistExamDraft = useCallback(() => {
    if (
      skipDraftFlushRef.current ||
      (step !== "exam" && step !== "review") ||
      !activeTest ||
      answers.length === 0
    ) {
      return;
    }
    try {
      const safeName = name.trim() || "guest";
      const safeRoll = roll.trim() || "noroll";
      const uidSafe = currentUser?.uid || auth.currentUser?.uid || "nouid";
      const storageKey = buildDraftStorageKey(
        activeTest.id,
        safeName,
        safeRoll,
        uidSafe,
      );
      const draftData = {
        testId: activeTest.id,
        testCode: activeTest.code || code || "",
        name: safeName,
        roll: safeRoll,
        answers,
        curQ,
        visitedQs,
        endTime: endTimeRef.current,
        serverStartTime: serverStartTimeRef.current,
        warnings: warningsRef.current,
        cheatLogs: cheatLogsRef.current || [],
        shufflePlan:
          shufflePlanRef.current || buildShufflePlan(activeTest.questions),
        lockedQs,
      };
      writeExamDraft(activeTest.id, storageKey, draftData);
    } catch (draftErr) {
      console.warn("Draft save skipped:", draftErr?.message || draftErr);
    }
  }, [step, activeTest, answers, code, name, roll, curQ, visitedQs, currentUser, lockedQs]);

  useEffect(() => {
    persistExamDraftRef.current = persistExamDraft;
  }, [persistExamDraft]);

  useEffect(() => {
    if (
      skipDraftFlushRef.current ||
      (step !== "exam" && step !== "review") ||
      !activeTest ||
      answers.length === 0
    ) {
      return undefined;
    }
    clearTimeout(draftDebounceTimerRef.current);
    draftDebounceTimerRef.current = setTimeout(() => {
      persistExamDraft();
    }, 300);
    return () => {
      clearTimeout(draftDebounceTimerRef.current);
    };
  }, [persistExamDraft, step, activeTest, answers.length]);

  useEffect(() => {
    if (step !== "exam" && step !== "review") return undefined;
    const flushNow = () => {
      if (!skipDraftFlushRef.current) {
        persistExamDraftRef.current?.();
      }
    };
    const onVis = () => {
      if (document.hidden) flushNow();
    };
    window.addEventListener("pagehide", flushNow);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      flushNow();
      window.removeEventListener("pagehide", flushNow);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [step]);

  // THE BULLETPROOF LIVE PRESENCE ENGINE (stable across exam <-> review transitions)
  const isInActiveExamSession =
    (step === "exam" || step === "review") && Boolean(activeTest);
  const presenceStepRef = useRef("exam");
  useEffect(() => {
    presenceStepRef.current = step === "review" ? "review" : "exam";
    const target = presenceRefTarget.current;
    if (
      isInActiveExamSession &&
      target &&
      (typeof navigator === "undefined" || navigator.onLine)
    ) {
      update(target, {
        lastPing: Date.now(),
        step: presenceStepRef.current,
      }).catch(() => {});
    }
  }, [step, isInActiveExamSession]);

  useEffect(() => {
    if (!isInActiveExamSession || !activeTest?.id || activeTest.isLocal) return;

    let cancelled = false;
    let heartbeatTimer = null;
    let activePRef = null;
    let useHttpFallback = false;

    const pushHttpHeartbeat = async ({ isInitial = false, remove = false } = {}) => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      try {
        const { token } = await ensureFirebaseAuthToken(false, 4000);
        if (!token) return;
        await fetch("/api/exam/heartbeat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            testId: activeTest.id,
            name: String(name || "Student").slice(0, 120),
            roll: String(roll || "N/A").slice(0, 64),
            step: presenceStepRef.current,
            isInitial,
            remove,
          }),
          keepalive: remove,
        });
      } catch {
        /* non-fatal telemetry fallback */
      }
    };

    const establishPresence = (uid) => {
      if (cancelled || !uid || (typeof navigator !== "undefined" && !navigator.onLine)) {
        return;
      }
      if (useHttpFallback) {
        pushHttpHeartbeat({ isInitial: true });
        return;
      }
      const pRef = ref(database, `live_sessions/${activeTest.id}/${uid}`);
      activePRef = pRef;
      presenceRefTarget.current = pRef;

      set(pRef, {
        name: String(name || "Student").slice(0, 120),
        roll: String(roll || "N/A").slice(0, 64),
        joinedAt: new Date().toISOString(),
        lastPing: Date.now(),
        step: presenceStepRef.current,
      })
        .then(() => {
          onDisconnect(pRef).remove();
        })
        .catch(() => {
          // Seamless fallback to server-authenticated HTTP heartbeat if client RTDB rules/socket fail
          useHttpFallback = true;
          pushHttpHeartbeat({ isInitial: true });
        });
    };

    const sendHeartbeat = () => {
      if (cancelled || (typeof navigator !== "undefined" && !navigator.onLine)) return;
      if (typeof document !== "undefined" && document.hidden) return;

      if (useHttpFallback || !activePRef) {
        pushHttpHeartbeat({ isInitial: false });
        return;
      }
      update(activePRef, {
        lastPing: Date.now(),
        step: presenceStepRef.current,
      }).catch(() => {
        useHttpFallback = true;
        pushHttpHeartbeat({ isInitial: false });
      });
    };

    const onOnline = () => {
      const uid = sessionUidRef.current || currentUser?.uid || auth.currentUser?.uid;
      if (uid) establishPresence(uid);
    };

    const onVisibility = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        sendHeartbeat();
      }
    };

    const bootPresence = async () => {
      let uid = currentUser?.uid || auth.currentUser?.uid || null;
      if (!uid) {
        const res = await ensureFirebaseAuthToken(false, 4000).catch(() => null);
        uid = res?.user?.uid || auth.currentUser?.uid || null;
      }
      if (cancelled || !uid) return;
      sessionUidRef.current = uid;
      establishPresence(uid);
      heartbeatTimer = setInterval(sendHeartbeat, LIVE_HEARTBEAT_INTERVAL_MS);
    };

    bootPresence();
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
      const cleanupRef = activePRef || presenceRefTarget.current;
      presenceRefTarget.current = null;
      if (typeof navigator === "undefined" || navigator.onLine) {
        if (cleanupRef && !useHttpFallback) {
          remove(cleanupRef).catch(() => {});
          onDisconnect(cleanupRef)
            .cancel()
            .catch(() => {});
        }
        if (useHttpFallback) {
          pushHttpHeartbeat({ remove: true });
        }
      }
    };
  }, [isInActiveExamSession, activeTest?.id, activeTest?.isLocal, name, roll, currentUser?.uid]);

  // 3. AUTO-SYNC OFFLINE SUBMISSIONS (Mutex + Safe Storage + Bounded Timeout Retry)
  useEffect(() => {
    const handleOnline = async () => {
      if (isSyncingOfflineRef.current) return;
      const pending = readPendingSubmissionsSafe();
      if (pending.length === 0) return;

      isSyncingOfflineRef.current = true;
      try {
        if (!auth.currentUser && !currentUser?.uid) {
          await signInAnonymously(auth).catch(() => {});
        }
        const remaining = [];
        for (const p of pending) {
          try {
            let token = auth.currentUser
              ? await resolveTokenBounded(auth.currentUser, false, 5000).catch(() => "")
              : "";
            const offlinePayload = { ...p.payload, isOfflineSync: true };
            let response = await postEvaluateWithBackoff(
              "/api/evaluate",
              offlinePayload,
              token,
              1,
              15000,
            );
            if ((response.status === 401 || response.status === 403) && auth.currentUser) {
              token = await resolveTokenBounded(auth.currentUser, true, 5000).catch(() => "");
              if (token) {
                response = await postEvaluateWithBackoff(
                  "/api/evaluate",
                  offlinePayload,
                  token,
                  0,
                  15000,
                );
              }
            }

            const responseText = await response.text();
            let result;
            try {
              result = JSON.parse(responseText);
            } catch {
              result = { success: false };
            }

            if (!response.ok || !result.success) {
              if (response.status !== 403 && response.status !== 404) remaining.push(p);
            }
          } catch (e) {
            console.error("Offline Sync failed", e);
            remaining.push(p);
          }
        }

        if (remaining.length === 0) {
          writePendingSubmissionsSafe([]);
          setSysModal({
            type: "success",
            msg: "Connection restored. Pending offline submissions have been synchronized.",
          });
        } else {
          writePendingSubmissionsSafe(remaining);
          setSysModal({
            type: "warning",
            msg: `Connection restored. ${remaining.length} offline submission(s) pending sync. Will retry shortly.`,
          });
        }
      } finally {
        isSyncingOfflineRef.current = false;
      }
    };

    if (typeof navigator !== "undefined" && navigator.onLine) {
      handleOnline();
    }
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [currentUser?.uid]);

  // 4. ENTERPRISE ANTI-CHEAT ENGINE
  useEffect(() => {
    if ((step !== "exam" && step !== "review") || !activeTest?.antiCheat) return;

    const triggerCheat = (reason) => {
      if (
        isActionLockedRef.current ||
        submissionInFlightRef.current ||
        autoSubmitTriggeredRef.current
      ) {
        return;
      }
      const now = Date.now();
      if (now - lastWarningTimeRef.current < 3000) return;

      lastWarningTimeRef.current = now;
      warningsRef.current += 1;
      cheatLogsRef.current.push({
        time: new Date().toLocaleTimeString("en-IN"),
        reason,
      });
      // Immediately persist strike & cheat log so F5 reload cannot wipe violations
      persistExamDraftRef.current?.();

      if (warningsRef.current >= 3) {
        autoSubmitTriggeredRef.current = true;
        isActionLockedRef.current = true;
        persistExamDraftRef.current?.();
        setCheatWarning({
          fatal: true,
          msg: "SECURITY ALERT: Exam Blocked! Rules violated 3 times. Auto-submitting paper.",
        });
        clearTimeout(autoSubmitTimerRef.current);
        autoSubmitTimerRef.current = setTimeout(() => {
          if (!isComponentMountedRef.current) return;
          if (handleFinalSubmitRef.current) {
            handleFinalSubmitRef.current({ isAuto: true });
          }
        }, 3000);
      } else {
        setCheatWarning({
          fatal: false,
          count: warningsRef.current,
          msg: `${reason} detected! Please do not leave the exam screen.`,
        });
      }
    };

    const handleWindowCheat = (e) => {
      if (e.type === "visibilitychange" && document.hidden)
        triggerCheat("Tab switching / App change");
      else if (e.type === "blur")
        triggerCheat("Opened another window (Focus lost)");
      else if (
        e.type === "fullscreenchange" &&
        !document.fullscreenElement &&
        activeTest.fullScreenMode
      )
        triggerCheat("Exited full-screen mode");
    };

    const handleKeyCheat = (e) => {
      const modKey = e.ctrlKey || e.metaKey;
      const upperKey = (e.key || "").toUpperCase();
      if (
        e.key === "F12" ||
        (modKey && e.shiftKey && ["I", "J", "C"].includes(upperKey)) ||
        (e.metaKey && e.altKey && ["I", "J", "C"].includes(upperKey)) ||
        (modKey && ["P", "U", "S"].includes(upperKey))
      ) {
        e.preventDefault();
        triggerCheat(
          "Developer Tools / Print Shortcuts are strictly prohibited.",
        );
      }
    };

    const blockCopyPaste = (e) => {
      e.preventDefault();
    };

    document.addEventListener("visibilitychange", handleWindowCheat);
    window.addEventListener("blur", handleWindowCheat);
    document.addEventListener("keydown", handleKeyCheat);
    if (activeTest.fullScreenMode)
      document.addEventListener("fullscreenchange", handleWindowCheat);

    document.addEventListener("copy", blockCopyPaste);
    document.addEventListener("cut", blockCopyPaste);
    document.addEventListener("paste", blockCopyPaste);
    document.addEventListener("contextmenu", blockCopyPaste);
    document.body.style.userSelect = "none";

    return () => {
      document.removeEventListener("visibilitychange", handleWindowCheat);
      window.removeEventListener("blur", handleWindowCheat);
      document.removeEventListener("keydown", handleKeyCheat);
      if (activeTest.fullScreenMode)
        document.removeEventListener("fullscreenchange", handleWindowCheat);
      document.removeEventListener("copy", blockCopyPaste);
      document.removeEventListener("cut", blockCopyPaste);
      document.removeEventListener("paste", blockCopyPaste);
      document.removeEventListener("contextmenu", blockCopyPaste);
      document.body.style.userSelect = "";
    };
  }, [step, activeTest]);

  const exitExaminerDemo = useCallback(() => {
    skipDraftFlushRef.current = true;
    clearTimeout(draftDebounceTimerRef.current);
    if (activeTest?.id) {
      const uidSafe = currentUser?.uid || auth.currentUser?.uid || "nouid";
      const safeName = (name || "").trim() || "guest";
      const safeRoll = (roll || "").trim().toLowerCase() || "noroll";
      removeDraftsForTest(
        activeTest.id,
        buildDraftStorageKey(activeTest.id, safeName, safeRoll, uidSafe),
        buildDraftStorageKey(activeTest.id, safeName, safeRoll, "nouid"),
      );
    }
    if (typeof window !== "undefined") {
      sessionStorage.removeItem("examitop_active_exam");
      sessionStorage.removeItem("examitop_demo_examiner");
    }
    router.push("/tests");
  }, [activeTest, currentUser, name, roll, router]);

  // 5. THE ULTIMATE EXAM TRAP
  useEffect(() => {
    if (step !== "exam" && step !== "review") return;

    window.history.pushState(null, "", window.location.href);
    const handlePopState = () => {
      if (step === "review") {
        isActionLockedRef.current = false;
        activeQEnteredAtRef.current = Date.now();
        setStep("exam");
        return;
      }
      window.history.pushState(null, "", window.location.href);
      if (isExaminerDemo) {
        setSysModal({
          type: "confirm",
          msg: "Exit Examiner Demo and return to Tests Vault?",
          action: () => exitExaminerDemo(),
        });
      } else {
        setSysModal({
          type: "error",
          msg: "SECURITY LOCK: You cannot go back during an active exam. You must submit the test to exit.",
        });
      }
    };
    window.addEventListener("popstate", handlePopState);

    let touchStartY = 0;
    const handleTouchStart = (e) => {
      touchStartY = e.touches[0].clientY;
    };
    const handleTouchMove = (e) => {
      const touchY = e.touches[0].clientY;
      const touchDiff = touchY - touchStartY;
      if (touchDiff > 0 && window.scrollY === 0) {
        if (e.cancelable) e.preventDefault();
      }
    };

    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };

    document.addEventListener("touchstart", handleTouchStart, {
      passive: false,
    });
    document.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("popstate", handlePopState);
      document.removeEventListener("touchstart", handleTouchStart);
      document.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [step, isExaminerDemo, exitExaminerDemo]);

  const handleKeyDownJoin = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (name.trim() && code.trim() && !isFetchingTest) {
        handleJoinTestRef.current?.();
      }
    }
  };

  /// --- JOIN LOGIC ---
  //   NAYA: isAutoJoin flag add kiya gaya hai
  const handleJoinTest = async (
    overrideCode = null,
    overrideName = null,
    overrideRoll = null,
    isAutoJoin = false,
    isDemoLaunch = false,
  ) => {
    // Resolve Variables
    const finalCode =
      (typeof overrideCode === "string" ? overrideCode : code) || "";
    const finalName =
      (typeof overrideName === "string" ? overrideName : name) || "";
    const finalRoll =
      (typeof overrideRoll === "string" ? overrideRoll : roll) || "";

    setJoinError("");
    if (!finalName.trim()) {
      setJoinError("Please enter your full name.");
      return;
    }
    if (!finalCode.trim()) {
      setJoinError("Please enter the 6-digit test code.");
      return;
    }

    setIsFetchingTest(true);

    try {
      const codeUpper = finalCode.trim().toUpperCase();
      let t = null;

      // Local offline preview tests allowed ONLY for privileged examiners/admins
      if (isPrivilegedRole) {
        const localTests = JSON.parse(
          localStorage.getItem("examitop_offline_tests") || "[]",
        );
        t = localTests.find((x) => x.code === codeUpper);
      }

      const authRes = await ensureFirebaseAuthToken(false, 4500);
      const activeUser = authRes.user || auth.currentUser;

      // 🚀 SERVER-STRIPPED PAPER FETCH (Auth-Verified, Coalesced 10K+ LRU API + Live Gates)
      if (!t) {
        if (!authRes.token) {
          const authMsg =
            authRes.errorCode === "auth/operation-not-allowed"
              ? "Guest login is disabled. Please sign in with your registered account to enter the exam."
              : "Session verification failed. Please refresh the page or sign in and try again.";
          if (isAutoJoin) setSysModal({ type: "error", msg: authMsg });
          else setJoinError(authMsg);
          setIsFetchingTest(false);
          return;
        }

        try {
          let fetchToken = authRes.token;
          let res = await fetch(
            `/api/exam/fetch?code=${encodeURIComponent(codeUpper)}`,
            { headers: { Authorization: `Bearer ${fetchToken}` } },
          );
          if (res.status === 401) {
            const refreshed = await ensureFirebaseAuthToken(true, 4500);
            if (refreshed.token) {
              fetchToken = refreshed.token;
              res = await fetch(
                `/api/exam/fetch?code=${encodeURIComponent(codeUpper)}`,
                { headers: { Authorization: `Bearer ${fetchToken}` } },
              );
            }
          }
          const textRes = await res.text();

          try {
            const data = JSON.parse(textRes);
            if (data.success && data.testObj) {
              t = data.testObj;
            } else if ((res.status === 403 || res.status === 401 || res.status === 429) && data?.message) {
              if (isAutoJoin) setSysModal({ type: "error", msg: data.message });
              else setJoinError(data.message);
              setIsFetchingTest(false);
              return;
            }
          } catch {
            console.warn("API parse fallback triggered.");
          }
        } catch {
          console.warn("Network Error on API.");
        }
      }

      // 🛡️ PRIVILEGED RTDB FALLBACK ONLY (Prevents students reading raw unstripped legacy 'tests' keys)
      if (!t && isPrivilegedRole) {
        try {
          const metaQuery = query(
            ref(database, "tests_metadata"),
            orderByChild("code"),
            equalTo(codeUpper),
          );
          const metaSnap = await get(metaQuery);
          if (metaSnap.exists()) {
            t = Object.values(metaSnap.val())[0];
          } else {
            const legacyQuery = query(
              ref(database, "tests"),
              orderByChild("code"),
              equalTo(codeUpper),
            );
            const legacySnap = await get(legacyQuery);
            if (legacySnap.exists()) {
              t = Object.values(legacySnap.val())[0];
            }
          }
        } catch (clientErr) {
          console.error("Client Database Fetch Blocked:", clientErr);
        }
      }

      if (!t && isPrivilegedRole) {
        try {
          const directSnap = await get(
            ref(database, `tests_metadata/${finalCode}`),
          );
          if (directSnap.exists()) {
            t = directSnap.val();
          } else {
            const legacyDirectSnap = await get(
              ref(database, `tests/${finalCode}`),
            );
            if (legacyDirectSnap.exists()) {
              t = legacyDirectSnap.val();
            }
          }
        } catch (idErr) {
          console.warn("Direct test ID fetch failed:", idErr);
        }
      }

      // Hydrate split Phase-3 questions if fallback resolved tests_metadata without questions
      if (t && !t.isLocal && (!t.questions || (Array.isArray(t.questions) && t.questions.length === 0))) {
        try {
          const splitQSnap = await get(ref(database, `test_questions/${t.id}`));
          if (splitQSnap.exists() && splitQSnap.val()?.questions) {
            t = { ...t, questions: splitQSnap.val().questions };
          }
        } catch (splitQErr) {
          console.warn("Split questions fallback skipped:", splitQErr);
        }
      }

      // Normalize sparse/object-keyed RTDB questions & options to deterministic arrays
      if (t) {
        const rawQ = t.questions;
        const normalizedQ = Array.isArray(rawQ)
          ? rawQ.filter(Boolean)
          : rawQ && typeof rawQ === "object"
            ? Object.values(rawQ).filter(Boolean)
            : [];
        t = {
          ...t,
          questions: normalizedQ.map((q) =>
            q && q.options && !Array.isArray(q.options) && typeof q.options === "object"
              ? { ...q, options: Object.values(q.options) }
              : q,
          ),
        };
      }

      // 🛡️ Defense-in-depth: strip answer keys even on client RTDB fallback
      if (t && !t.isLocal) {
        t = stripSensitiveTestData(t);
      }

      // 🛡️ Final Check
      if (!t) {
        if (isAutoJoin)
          setSysModal({ type: "error", msg: "Invalid Test Link." });
        else setJoinError("Invalid Test Code. Check and try again.");
        setIsFetchingTest(false);
        return;
      }

      const isOwnerOrAdminDemo =
        isPrivilegedRole &&
        (userRole === "admin" ||
          Boolean(t.isLocal) ||
          Boolean(currentUser?.uid && t.creatorUid === currentUser.uid));
      const hasDemoSession =
        isDemoLaunch ||
        searchParams?.get("demo") === "true" ||
        (typeof window !== "undefined" &&
          sessionStorage.getItem("examitop_demo_examiner") === "true");
      const allowDemoOnPaused = Boolean(
        isOwnerOrAdminDemo && (hasDemoSession || isAutoJoin),
      );

      if (t.isDeletedByExaminer && !allowDemoOnPaused) {
        const deletedMsg = "This examination is no longer available.";
        if (isAutoJoin) setSysModal({ type: "error", msg: deletedMsg });
        else setJoinError(deletedMsg);
        setIsFetchingTest(false);
        return;
      }

      if (t.isActive === false && !allowDemoOnPaused) {
        if (isAutoJoin)
          setSysModal({
            type: "error",
            msg: "Intake Closed: The examiner is no longer accepting new candidate entries.",
          });
        else
          setJoinError(
            "Intake Closed: The examiner is no longer accepting new candidate entries.",
          );
        setIsFetchingTest(false);
        return;
      }

      if (!Array.isArray(t.questions) || t.questions.length === 0) {
        const emptyQMsg =
          "This assessment currently has no playable questions configured.";
        if (isAutoJoin) setSysModal({ type: "error", msg: emptyQMsg });
        else setJoinError(emptyQMsg);
        setIsFetchingTest(false);
        return;
      }

      const safeName = finalName.trim();
      const safeRoll = finalRoll.trim().toLowerCase();

      // O(1) indexed draft check
      const uidSafe = currentUser?.uid || auth.currentUser?.uid || "nouid";
      const primaryDraftKey = buildDraftStorageKey(
        t.id,
        safeName,
        safeRoll,
        uidSafe,
      );
      const fallbackDraftKey =
        uidSafe !== "nouid"
          ? buildDraftStorageKey(t.id, safeName, safeRoll, "nouid")
          : null;
      const detectedDraftStr = findDraftForTest(
        t.id,
        primaryDraftKey,
        fallbackDraftKey,
      );
      const hasLocalDraft = Boolean(detectedDraftStr);

      // 🛡️ INTAKE GATE SCHEDULE & CLOSURE: Prohibit entries before openDate or after closeDate
      const rawClose = resolveCloseDateRaw(t);
      const isCreator = Boolean(
        currentUser?.uid && t.creatorUid === currentUser.uid,
      );
      if (!isCreator && !allowDemoOnPaused && t.openDate) {
        const openTime = parseScheduleTimestampMs(t.openDate);
        if (Number.isFinite(openTime) && getTrueNow() < openTime) {
          const openLabel = new Date(openTime).toLocaleString("en-IN", {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          });
          const msg = `Examination Locked: This assessment is scheduled to open at ${openLabel}.`;
          if (isAutoJoin) setSysModal({ type: "error", msg });
          else setJoinError(msg);
          setIsFetchingTest(false);
          return;
        }
      }
      if (rawClose && !isCreator && !allowDemoOnPaused && !hasLocalDraft) {
        const closeTime = parseScheduleTimestampMs(rawClose);
        if (Number.isFinite(closeTime) && getTrueNow() > closeTime) {
          const msg =
            "Assessment Hall Closed: The intake window for this examination has ended. New candidate entries are no longer permitted.";
          if (isAutoJoin) setSysModal({ type: "error", msg });
          else setJoinError(msg);
          setIsFetchingTest(false);
          return;
        }
      }
      // PHASE 3: Server-Resolved Submission Lockout & Local Fallback
      let existingSub = Boolean(t.alreadySubmitted);
      const safeUserKey = currentUser?.uid || activeUser?.uid || "nouid";
      const safeEmail = currentUser?.email?.toLowerCase() || "";

      // Deep Legacy Array Check (local demo or legacy fallback only)
      if (!existingSub && t.submissions) {
        const legacySubs = Array.isArray(t.submissions)
          ? t.submissions
          : Object.values(t.submissions);

        existingSub = legacySubs.some((s) => {
          if (!s) return false;
          // Block if UID matches, Email matches, OR Roll Number matches
          if (s.uid && s.uid === safeUserKey && safeUserKey !== "nouid")
            return true;
          if (s.email && safeEmail && s.email.toLowerCase() === safeEmail)
            return true;
          if (s.roll && safeRoll && s.roll.toLowerCase() === safeRoll)
            return true;
          return false;
        });
      }

      if (existingSub && !isCreator) {
        const msg =
          "You have already submitted this exam. Multiple attempts are not allowed.";
        if (isAutoJoin) setSysModal({ type: "error", msg });
        else setJoinError(msg);
        setIsFetchingTest(false);
        return;
      }

      // 🛡️ THE BULLETPROOF TIER BOUNCER LOGIC (Uses server-resolved `creatorIsUnlimited`)
      const creatorUid = t.creatorUid;
      if (creatorUid && !isCreator) {
        const currentSubsCount = t.submissionCount || 0;
        const FREE_TIER_LIMIT = FREE_TIER_MAX_STUDENTS;
        const isTestFree = t.tokenType === "free" || !t.tokenType;

        if (isTestFree && currentSubsCount >= FREE_TIER_LIMIT && !t.creatorIsUnlimited) {
          const limitMsg = FREE_TIER_LIMIT_MESSAGE;

          if (isAutoJoin) {
            setSysModal({ type: "error", msg: limitMsg });
          } else {
            setJoinError(limitMsg);
          }
          setIsFetchingTest(false);
          return;
        }
      }

      const draftStr = detectedDraftStr;

      if (draftStr) {
        try {
          const draft = decodeDraftPayload(draftStr);
          const hasAnswers =
            Array.isArray(draft?.answers) &&
            draft.answers.some((a) => isAnswerFilled(a?.val));
          const isExpired = Boolean(
            draft?.endTime && draft.endTime <= getTrueNow(),
          );
          if (draft) draft.isExpired = isExpired;

          const isOwnerOrAdminDemo =
            isCreator || userRole === "admin" || Boolean(t.isLocal);
          const isDeadDemoDraft =
            isOwnerOrAdminDemo &&
            Boolean(draft && (draft.isExpired || (draft.warnings || 0) >= 3));

          if (draft && (!isExpired || hasAnswers) && !isDeadDemoDraft) {
            setDraftToResume(draft);
          } else {
            removeDraftsForTest(t.id, primaryDraftKey, fallbackDraftKey);
          }
        } catch (e) {
          console.error("Corrupt draft data found:", e);
        }
      }

      setActiveTest(t);
      setStep("instructions");
    } catch (error) {
      console.error("Join test error:", error);
      if (isAutoJoin)
        setSysModal({
          type: "error",
          msg: "Network Error. Please try again later.",
        });
      else setJoinError("Network Error. Please try again.");
    } finally {
      setIsFetchingTest(false);
    }
  };

  useEffect(() => {
    handleJoinTestRef.current = handleJoinTest;
  });

  // --- START EXAM LOGIC ---
  const startExam = () => {
    if (!activeTest) return;

    if (activeTest.fullScreenMode) {
      const elem = document.documentElement;
      if (elem.requestFullscreen)
        elem
          .requestFullscreen()
          .catch((err) => console.log("Fullscreen blocked:", err));
    }

    let startedQuestions = activeTest.questions || [];
    let startedAnswers = [];
    const totalDurationMs = (activeTest.duration || 60) * 60 * 1000;
    qTimeRef.current = {};

    if (draftToResume) {
      const restoredQuestions = restoreQuestionsFromDraft(
        activeTest,
        draftToResume,
      );
      const safeAnswers = normalizeDraftAnswers(
        draftToResume.answers,
        restoredQuestions.length,
      );
      startedQuestions = restoredQuestions;
      startedAnswers = safeAnswers;
      const startQ = Math.min(
        Math.max(0, Number(draftToResume.curQ) || 0),
        Math.max(0, restoredQuestions.length - 1),
      );

      setAnswers(safeAnswers);
      setCurQ(startQ);
      activeQIdxRef.current = startQ;
      activeQEnteredAtRef.current = Date.now();
      setLockedQs(draftToResume.lockedQs || {});
      if (draftToResume.visitedQs && typeof draftToResume.visitedQs === "object") {
        setVisitedQs(draftToResume.visitedQs);
      } else {
        setVisitedQs({ [startQ]: true });
      }
      warningsRef.current = draftToResume.warnings || 0;
      cheatLogsRef.current = draftToResume.cheatLogs || [];

      // 🛡️ TRUE ELAPSED RESUME: Anti-tamper calculation using atomic server time
      if (draftToResume.serverStartTime) {
        serverStartTimeRef.current = draftToResume.serverStartTime;
        const elapsed = getTrueNow() - draftToResume.serverStartTime;
        endTimeRef.current =
          getTrueNow() + Math.max(0, totalDurationMs - elapsed);
      } else {
        endTimeRef.current =
          draftToResume.endTime || getTrueNow() + totalDurationMs;
      }

      shufflePlanRef.current =
        draftToResume.shufflePlan || buildShufflePlan(restoredQuestions);
      setActiveTest((prev) => ({
        ...prev,
        questions: restoredQuestions,
      }));

      const isResumeLocked =
        endTimeRef.current <= getTrueNow() ||
        (!isExaminerDemo && (draftToResume.warnings || 0) >= 3);

      if (isResumeLocked) {
        skipDraftFlushRef.current = true;
        autoSubmitTriggeredRef.current = true;
        setIsSubmitting(true);
        isActionLockedRef.current = true;
        handleFinalSubmitRef.current?.({
          isAuto: true,
          answers: safeAnswers,
          questions: restoredQuestions,
          cheatLogs: draftToResume.cheatLogs || [],
        });
        return;
      }
    } else {
      const shuffledTest = applySmartShuffle(activeTest);
      shufflePlanRef.current = buildShufflePlan(shuffledTest.questions);
      setActiveTest(shuffledTest);

      const initialAnswers = shuffledTest.questions.map(() => ({
        val: null,
        marked: false,
      }));
      startedQuestions = shuffledTest.questions;
      startedAnswers = initialAnswers;
      setAnswers(initialAnswers);
      setCurQ(0);
      activeQIdxRef.current = 0;
      activeQEnteredAtRef.current = Date.now();
      setVisitedQs({ 0: true });
      warningsRef.current = 0;
      cheatLogsRef.current = [];
      serverStartTimeRef.current = getTrueNow();
      endTimeRef.current = serverStartTimeRef.current + totalDurationMs;
    }

    // Lock & reconcile immutable server start timestamp for candidates (anti cache-clear / incognito reset)
    if (!activeTest.isLocal && !isExaminerDemo) {
      ensureFirebaseAuthToken(false, 5000)
        .then(async ({ token }) => {
          if (!token) return null;
          let res = await fetch("/api/exam/fetch", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              testId: activeTest.id,
              roll: roll || "",
              name: name || "",
              hasLocalDraft: Boolean(draftToResume),
            }),
          });
          if (res.status === 401) {
            const refreshed = await ensureFirebaseAuthToken(true, 5000);
            if (refreshed.token) {
              res = await fetch("/api/exam/fetch", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${refreshed.token}`,
                },
                body: JSON.stringify({
                  testId: activeTest.id,
                  roll: roll || "",
                  name: name || "",
                  hasLocalDraft: Boolean(draftToResume),
                }),
              });
            }
          }
          return res;
        })
        .then(async (res) => {
          if (!res) return null;
          const data = await res.json().catch(() => null);
          if (!res.ok && (res.status === 403 || res.status === 409) && data?.message) {
            setActiveTest(null);
            setStep("join");
            setJoinError(data.message);
            setSysModal({
              type: "error",
              msg: data.message,
            });
            return null;
          }
          return res.ok ? data : null;
        })
        .then((data) => {
          if (!data?.success || !Number.isFinite(Number(data.startedAt))) return;
          const clockOffset =
            typeof data.serverNow === "number"
              ? data.serverNow - Date.now()
              : serverOffsetRef.current || 0;
          serverOffsetRef.current = clockOffset;
          serverStartTimeRef.current = Number(data.startedAt);
          const serverEndTime = Number(data.startedAt) + totalDurationMs;
          endTimeRef.current = serverEndTime;
          if (serverEndTime <= Date.now() + clockOffset) {
            handleAutoExpireSubmit({
              questions: startedQuestions,
              answers: startedAnswers,
            });
          } else {
            persistExamDraftRef.current?.();
          }
        })
        .catch(() => {});
    }

    skipDraftFlushRef.current = false;
    autoSubmitTriggeredRef.current = false;
    submissionInFlightRef.current = false;
    isActionLockedRef.current = false;
    setIsRoughPadOpen(false);
    setImgLoaded(false);
    setStep("exam");
  };

  const isNavAllowed = activeTest?.allowNav !== false;
  const isChangeAllowed = activeTest?.allowChange !== false;
  const isPaletteShown = activeTest?.showPalette !== false;
  const isQuestionLocked = (qIdx) => !isChangeAllowed && Boolean(lockedQs[qIdx]);

  const changeQuestion = (newIdx) => {
    if (newIdx === curQ) return;
    if (!isNavAllowed && newIdx < curQ) {
      setSysModal({
        type: "warning",
        msg: "Forward-Only Mode: Returning to previous questions is disabled by the examiner.",
      });
      return;
    }

    if (!isChangeAllowed) {
      const curVal = answers[curQ]?.val;
      if (isAnswerFilled(curVal)) {
        setLockedQs((prev) => ({ ...prev, [curQ]: true }));
      }
    }

    recordActiveQuestionTime();
    activeQIdxRef.current = newIdx;
    activeQEnteredAtRef.current = Date.now();

    setImgLoaded(false);
    setVisitedQs((prev) => (prev[newIdx] ? prev : { ...prev, [newIdx]: true }));
    setCurQ(newIdx);
    setIsMobilePaletteOpen(false);
  };

  // --- O(1) QUESTION SELECTION GUARD ---
  const canAttemptQuestion = (qIndex) => {
    if (!activeTest?.sectionRules || !activeTest?.questions) return true;
    const q = activeTest.questions[qIndex];
    if (!q) return true;
    const sec = q.section || (activeTest.sections && activeTest.sections[0]);
    const cleanTargetSec = String(sec || "").trim().toLowerCase();
    if (!cleanTargetSec) return true;

    const secEntry = examStats.sectionCountsByKey.get(cleanTargetSec);
    const limit = secEntry ? secEntry.limit : getSecRuleLimit(cleanTargetSec);
    if (!limit || limit <= 0) return true;

    if (isAnswerFilled(answers[qIndex]?.val)) return true;

    const attemptedCount = secEntry ? secEntry.attemptedCount : 0;
    if (attemptedCount >= limit) {
      setSysModal({
        type: "warning",
        msg: `Section Limit Reached: You have already attempted ${limit} out of ${limit} allowed questions in "${sec}". Please clear an existing response in this section before attempting this question.`,
      });
      return false;
    }
    return true;
  };

  const pickMCQ = (qIndex, optIndex) => {
    if (isQuestionLocked(qIndex)) return;
    if (!canAttemptQuestion(qIndex)) return;
    setAnswers((prev) => {
      const next = [...prev];
      next[qIndex] = { ...next[qIndex], val: optIndex };
      return next;
    });
  };
  const pickMSQ = (qIndex, optIndex) => {
    if (isQuestionLocked(qIndex)) return;
    const existing = answers[qIndex];
    const currentVal = Array.isArray(existing?.val) ? [...existing.val] : [];
    if (currentVal.includes(optIndex)) {
      const filtered = currentVal.filter((v) => v !== optIndex);
      setAnswers((prev) => {
        const next = [...prev];
        next[qIndex] = {
          ...next[qIndex],
          val: filtered.length > 0 ? filtered : null,
        };
        return next;
      });
    } else {
      if (!canAttemptQuestion(qIndex)) return;
      currentVal.push(optIndex);
      setAnswers((prev) => {
        const next = [...prev];
        next[qIndex] = { ...next[qIndex], val: currentVal };
        return next;
      });
    }
  };
  const pickInt = (qIndex, val) => {
    if (isQuestionLocked(qIndex)) return;
    if (val !== "" && val !== null && val !== undefined) {
      if (!canAttemptQuestion(qIndex)) return;
    }
    let clean =
      val === "" || val === null || val === undefined
        ? null
        : String(val).trim();
    if (clean === "NaN" || clean === "null" || clean === "undefined") {
      clean = null;
    }
    setAnswers((prev) => {
      const next = [...prev];
      next[qIndex] = { ...next[qIndex], val: clean };
      return next;
    });
  };
  const pickSubj = (qIndex, val) => {
    if (isQuestionLocked(qIndex)) return;
    if (val.trim() !== "" && !canAttemptQuestion(qIndex)) return;
    setAnswers((prev) => {
      const next = [...prev];
      next[qIndex] = {
        ...next[qIndex],
        val: val.trim() === "" ? null : val,
      };
      return next;
    });
  };
  const toggleMark = (qIndex) => {
    setAnswers((prev) => {
      const next = [...prev];
      next[qIndex] = { ...next[qIndex], marked: !next[qIndex]?.marked };
      return next;
    });
  };
  const clearAns = (qIndex) => {
    if (isQuestionLocked(qIndex)) return;
    setAnswers((prev) => {
      const next = [...prev];
      next[qIndex] = { ...next[qIndex], val: null };
      return next;
    });
  };

  const handleVirtualKey = (key) => {
    let cur = answers[curQ]?.val !== null && answers[curQ]?.val !== undefined ? String(answers[curQ].val) : "";
    if (cur === "NaN" || cur === "undefined" || cur === "null") cur = "";

    if (key === "backspace") {
      cur = cur.slice(0, -1);
      if (cur === "-" || cur === "") {
        pickInt(curQ, "");
      } else {
        pickInt(curQ, cur);
      }
    } else if (key === "clear") {
      clearAns(curQ);
    } else if (key === "-") {
      if (cur.startsWith("-")) {
        cur = cur.slice(1);
      } else {
        cur = "-" + cur;
      }
      pickInt(curQ, cur);
    } else if (key === ".") {
      if (!cur.includes(".")) {
        if (cur === "" || cur === "-") cur = cur + "0.";
        else cur = cur + ".";
        pickInt(curQ, cur);
      }
    } else {
      // Numerical Digits 0-9
      if (cur === "0") cur = key;
      else if (cur === "-0") cur = "-" + key;
      else if (cur.length < 16) cur += key;
      pickInt(curQ, cur);
    }
  };

  const getLabel = (type) =>
    ({
      mcq: "Single Correct",
      msq: "Multi Correct",
      integer: "Integer Type",
      subjective: "Subjective",
    })[type] || type;

  useEffect(() => {
    shortcutActionsRef.current = {
      curQ,
      activeTest,
      currentQuestion,
      changeQuestion,
      toggleMark,
      clearAns,
      handleVirtualKey,
      pickMCQ,
      pickMSQ,
    };
  });

  useEffect(() => {
    if (step !== "exam") return undefined;
    const handleExamShortcuts = (e) => {
      const el = document.activeElement;
      const tag = el?.tagName?.toLowerCase();
      if (tag === "textarea" || tag === "input" || tag === "select" || el?.isContentEditable) {
        return;
      }
      const ctx = shortcutActionsRef.current;
      if (!ctx) return;
      const {
        curQ: qIdx,
        activeTest: testObj,
        currentQuestion: qObj,
        changeQuestion: goToQ,
        toggleMark: doMark,
        clearAns: doClear,
        handleVirtualKey: doKey,
        pickMCQ: doMcq,
        pickMSQ: doMsq,
      } = ctx;

      if (e.key === "ArrowLeft") {
        if (qIdx > 0) goToQ(qIdx - 1);
      } else if (e.key === "ArrowRight") {
        if (qIdx < (testObj?.questions?.length || 1) - 1) goToQ(qIdx + 1);
      } else if (e.key === "m" || e.key === "M") {
        doMark(qIdx);
      } else if (e.key === "x" || e.key === "X") {
        doClear(qIdx);
      } else if (qObj?.type === "integer") {
        if (["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "-", "."].includes(e.key)) {
          e.preventDefault();
          doKey(e.key);
        } else if (e.key === "Backspace") {
          e.preventDefault();
          doKey("backspace");
        } else if (e.key === "Delete") {
          e.preventDefault();
          doKey("clear");
        }
      } else if (["1", "2", "3", "4", "a", "b", "c", "d", "A", "B", "C", "D"].includes(e.key)) {
        const map = { "1": 0, "a": 0, "A": 0, "2": 1, "b": 1, "B": 1, "3": 2, "c": 2, "C": 2, "4": 3, "d": 3, "D": 3 };
        const optIdx = map[e.key];
        if (optIdx !== undefined) {
          if (qObj?.type === "mcq" && qObj.options?.[optIdx] !== undefined) {
            doMcq(qIdx, optIdx);
          } else if (qObj?.type === "msq" && qObj.options?.[optIdx] !== undefined) {
            doMsq(qIdx, optIdx);
          }
        }
      }
    };
    window.addEventListener("keydown", handleExamShortcuts);
    return () => window.removeEventListener("keydown", handleExamShortcuts);
  }, [step]);

  // --- DEDICATED REVIEW PAGE & SUBMISSION PIPELINE ---
  const confirmAndSubmit = () => {
    recordActiveQuestionTime();
    persistExamDraftRef.current?.();
    setIsMobilePaletteOpen(false);
    setIsRoughPadOpen(false);
    setZoomFigure(null);
    setStep("review");
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const returnToPaperFromReview = (qIdx) => {
    isActionLockedRef.current = false;
    if (typeof qIdx === "number" && qIdx >= 0) {
      setImgLoaded(false);
      setVisitedQs((prev) => (prev[qIdx] ? prev : { ...prev, [qIdx]: true }));
      activeQIdxRef.current = qIdx;
      setCurQ(qIdx);
    }
    activeQEnteredAtRef.current = Date.now();
    setStep("exam");
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  // --- SECURE ZERO-DEADLOCK SUBMISSION PIPELINE ---
  const handleFinalSubmit = async (options = {}) => {
    const isAuto = options?.isAuto === true;
    if (!activeTest) return;
    if (step !== "exam" && step !== "review" && !isAuto) return;
    if (submissionInFlightRef.current) return;

    submissionInFlightRef.current = true;
    skipDraftFlushRef.current = true;
    clearTimeout(draftDebounceTimerRef.current);
    clearTimeout(autoSubmitTimerRef.current);
    isActionLockedRef.current = true;
    setCheatWarning(null);
    setZoomFigure(null);
    setIsMobilePaletteOpen(false);
    setIsRoughPadOpen(false);
    setIsSubmitting(true);
    recordActiveQuestionTime();

    const apiPayload =
      options?.prebuiltPayload || buildSubmissionPayload(options);

    const uidSafe = currentUser?.uid || auth.currentUser?.uid || "nouid";
    const safeName = (name || "").trim() || "guest";
    const safeRoll = (roll || "").trim().toLowerCase() || "noroll";
    const clearActiveExamDrafts = () => {
      removeDraftsForTest(
        activeTest.id,
        buildDraftStorageKey(activeTest.id, safeName, safeRoll, uidSafe),
        buildDraftStorageKey(activeTest.id, safeName, safeRoll, "nouid"),
      );
      try {
        sessionStorage.removeItem("examitop_active_exam");
      } catch {
        /* ignore restricted storage */
      }
    };

    // Bounded non-blocking presence teardown (never stalls submission on dead WiFi)
    if (
      presenceRefTarget.current &&
      (typeof navigator === "undefined" || navigator.onLine)
    ) {
      await Promise.race([
        Promise.allSettled([
          remove(presenceRefTarget.current),
          onDisconnect(presenceRefTarget.current).cancel(),
        ]),
        new Promise((resolve) => setTimeout(resolve, 1200)),
      ]).catch(() => {});
    }

    // Immediate safe Offline Vault persistence BEFORE network call (guaranteed zero data loss)
    if (!activeTest.isLocal) {
      upsertPendingSubmissionSafe(activeTest.id, apiPayload);
    }

    if (typeof navigator !== "undefined" && !navigator.onLine && !activeTest.isLocal) {
      clearActiveExamDrafts();
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      setStep("offline_saved");
      setIsSubmitting(false);
      return;
    }

    try {
      if (!activeTest.isLocal) {
        // Wait briefly for Google auth hydration if logged in; only create anonymous user for genuine guests
        if (!auth.currentUser) {
          if (currentUser?.uid) {
            await Promise.race([
              auth.authStateReady?.() || Promise.resolve(),
              new Promise((resolve) => setTimeout(resolve, 2500)),
            ]).catch(() => {});
          } else {
            await signInAnonymously(auth).catch(() => {});
          }
        }
        if (auth.currentUser?.uid) {
          apiPayload.student.uid = auth.currentUser.uid;
        }

        // Cached JWT first + 18s AbortController per attempt + 1 forced-refresh retry on 401/403
        let token = auth.currentUser
          ? await resolveTokenBounded(auth.currentUser, false, 5000).catch(() => "")
          : "";
        let response = await postEvaluateWithBackoff(
          "/api/evaluate",
          apiPayload,
          token,
          2,
          18000,
        );

        if ((response.status === 401 || response.status === 403) && auth.currentUser) {
          const freshToken = await resolveTokenBounded(
            auth.currentUser,
            true,
            5000,
          ).catch(() => "");
          if (freshToken && freshToken !== token) {
            token = freshToken;
            response = await postEvaluateWithBackoff(
              "/api/evaluate",
              apiPayload,
              token,
              0,
              18000,
            );
          }
        }

        const responseText = await response.text();
        let result;
        try {
          result = JSON.parse(responseText);
        } catch {
          console.error(
            "Backend returned non-JSON response:",
            responseText?.slice?.(0, 300),
          );
          throw new Error("Backend evaluation server error.");
        }

        if (!response.ok || !result.success) {
          submissionInFlightRef.current = false;
          setIsSubmitting(false);

          const isPermanentReject = Boolean(
            result.message &&
              (result.message.includes("Duplicate") ||
                result.message.includes("Test not found") ||
                result.message.includes("10-candidate")),
          );

          if (isPermanentReject) {
            removePendingSubmissionByTestId(activeTest.id);
            clearActiveExamDrafts();
          }

          const hasTimeLeft = endTimeRef.current
            ? endTimeRef.current - getTrueNow() > 0
            : true;
          if (hasTimeLeft && !autoSubmitTriggeredRef.current && !isPermanentReject) {
            isActionLockedRef.current = false;
            skipDraftFlushRef.current = false;
          }

          setSysModal({
            type: "error",
            msg: result.message || "Failed to submit exam.",
            action: () => {
              if (result.message && result.message.includes("Duplicate")) {
                if (isExaminerDemo) {
                  exitExaminerDemo();
                } else {
                  router.replace("/student-results");
                }
              } else if (
                result.message &&
                (result.message.includes("Test not found") ||
                  result.message.includes("10-candidate"))
              ) {
                router.replace("/student");
              }
            },
          });
          return;
        }

        // Confirmed 200 OK: safe to clear offline queue entry and exam drafts now!
        removePendingSubmissionByTestId(activeTest.id);
      }

      clearActiveExamDrafts();
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }

      writeRouteUiState("student_join_form", null);
      if (isExaminerDemo) {
        if (typeof window !== "undefined") {
          sessionStorage.removeItem("examitop_demo_examiner");
        }
        router.replace("/tests");
        return;
      }
      if (!activeTest.isLocal && currentUser?.uid) {
        const studentKeys = [
          "student_history_summary",
          "student_results_list",
          "student_radar",
        ];
        invalidateSwrKeys(currentUser.uid, studentKeys);
        broadcastCacheInvalidation(
          currentUser.uid,
          studentKeys,
          "exam_submitted",
        );
      }
      router.replace("/student-results");
      return;
    } catch (error) {
      console.error("Transmission Error:", error);
      submissionInFlightRef.current = false;
      setIsSubmitting(false);

      // Guaranteed Offline Vault backup + safe quota eviction
      if (!activeTest.isLocal) {
        upsertPendingSubmissionSafe(activeTest.id, apiPayload);
        clearActiveExamDrafts();
      }

      const hasTimeLeft = endTimeRef.current
        ? endTimeRef.current - getTrueNow() > 0
        : true;
      if (hasTimeLeft && !autoSubmitTriggeredRef.current) {
        isActionLockedRef.current = false;
      }

      setSysModal({
        type: "error",
        msg: "Connection interrupted or timed out! Your submission is safely backed up in your Offline Vault and will auto-sync as soon as internet returns.",
        action: () => {
          setStep("offline_saved");
        },
      });
    }
  };

  useEffect(() => {
    handleFinalSubmitRef.current = handleFinalSubmit;
  });

  if (!isMounted || authLoading || isSubmitting || isFetchingTest) {
    return (
      <ExamBlockingOverlay
        isFetchingTest={isFetchingTest}
        isSubmitting={isSubmitting}
      />
    );
  }

  if (step === "offline_saved") {
    return <OfflineSavedView onReturnHome={() => router.push("/")} />;
  }

  const answeredQs = examStats.answeredCount;
  const markedQs = examStats.markedCount;
  const remainingQs = examStats.remainingCount;

  return (
    <div className="min-h-screen w-full bg-[#EAEFF5] text-[#0F172A]">
      <div className="w-full max-w-[1400px] mx-auto px-3 sm:px-6 md:px-8 py-4 sm:py-6 animate-[fadeIn_0.3s_ease]">
      {/* STEP 1: MODULAR PAPER-CALM JOIN GATEWAY */}
      {step === "join" && (
        <JoinGatewayView
          currentUser={currentUser}
          name={name}
          roll={roll}
          code={code}
          joinError={joinError}
          isFetchingTest={isFetchingTest}
          pendingDraftPrompt={pendingDraftPrompt}
          onChangeName={setName}
          onChangeRoll={setRoll}
          onChangeCode={setCode}
          onKeyDownJoin={handleKeyDownJoin}
          onJoinTest={handleJoinTest}
          onResumePendingDraft={() => {
            if (!pendingDraftPrompt) return;
            const { code: pCode, name: pName, roll: pRoll } = pendingDraftPrompt;
            setCode(pCode);
            if (pName && !currentUser) setName(pName);
            if (pRoll) setRoll(pRoll);
            setPendingDraftPrompt(null);
            handleJoinTestRef.current?.(
              pCode,
              currentUser?.displayName || pName,
              pRoll,
              false,
            );
          }}
          onDismissPendingDraft={() => {
            if (pendingDraftPrompt?.testId) {
              removeDraftsForTest(
                pendingDraftPrompt.testId,
                pendingDraftPrompt.storageKey,
              );
            }
            setPendingDraftPrompt(null);
          }}
          onGoLogin={() => router.push("/")}
        />
      )}

      {/* STEP 2: MODULAR PRE-EXAM BRIEFING (ZERO DARK CARDS) */}
      {step === "instructions" && activeTest && (
        <InstructionsView
          activeTest={activeTest}
          code={code}
          name={name}
          roll={roll}
          draftToResume={draftToResume}
          paperMarksSummary={paperMarksSummary}
          maxAllowedQuestions={maxAllowedQuestions}
          isDeviceOnline={isDeviceOnline}
          rulesAgreed={rulesAgreed}
          isExaminerDemo={isExaminerDemo}
          onToggleRules={setRulesAgreed}
          onGoBack={() => {
            if (isExaminerDemo) {
              exitExaminerDemo();
            } else if (isDirectJoin) {
              router.push("/student/radar");
            } else {
              setStep("join");
            }
          }}
          onStartExam={startExam}
        />
      )}

      {/* STEP 3: EXAMITOP SIGNATURE PAPER-CALM FOCUS HALL */}
      {step === "exam" &&
        activeTest &&
        currentQuestion &&
        answers.length > 0 && (
          <>
            {/* UNIFIED PAPER-CALM COMMAND BAR + CONTINUOUS PROGRESS BAR */}
            <div className="sticky top-0 z-[100] bg-[#FCFDFE]/95 backdrop-blur-md border border-[#CBD5E1] rounded-2xl shadow-[0_4px_20px_-6px_rgba(15,23,42,0.08)] mb-3 overflow-hidden">
              <div className="px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 sm:gap-4">
                {/* Left Column: Title + Q Pill + Live Attempt Stats */}
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#E8F1FA] border border-[#B6D2EE] text-[#185FA5] flex items-center justify-center font-black text-sm shrink-0">
                    <i className="ti ti-file-text"></i>
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2
                        className="text-xs sm:text-sm font-black text-slate-900 truncate max-w-[120px] sm:max-w-[240px] md:max-w-[340px]"
                        title={activeTest?.title}
                      >
                        {activeTest?.title}
                      </h2>
                      {isExaminerDemo && (
                        <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-extrabold uppercase bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full shrink-0">
                          Demo Mode
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500 mt-0.5">
                      <span className="hidden sm:inline truncate max-w-[120px] text-slate-600">
                        {name} {roll ? `(${roll})` : ""}
                      </span>
                      <span className="hidden sm:inline text-slate-300">&bull;</span>
                      <span className="text-[#0F4378] font-extrabold bg-[#E8F1FA] px-2 py-0.5 rounded-md border border-[#B6D2EE] shrink-0">
                        Q {curQ + 1} / {activeTest?.questions?.length}
                      </span>
                      <span className="hidden md:inline text-slate-300">&bull;</span>
                      <div className="hidden md:flex items-center gap-3 text-[11px] font-bold">
                        <span className="flex items-center gap-1 text-emerald-700">
                          <span className="w-2 h-2 rounded-full bg-emerald-600"></span> {answeredQs} Done
                        </span>
                        <span className="flex items-center gap-1 text-amber-700">
                          <span className="w-2 h-2 rounded-full bg-amber-500"></span> {markedQs} Marked
                        </span>
                        <span className="flex items-center gap-1 text-slate-500">
                          <span className="w-2 h-2 rounded-full bg-slate-300"></span> {remainingQs} Left
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Center Column: Section Switcher Pills (Desktop, O(1) pre-indexed) */}
                {examStats.sections.length > 1 && (
                  <div className="hidden lg:flex items-center gap-1 bg-[#EAEFF5] p-1 rounded-xl border border-[#CBD5E1] max-w-[420px] overflow-x-auto hide-scroll">
                    {examStats.sections.map((sec, idx) => {
                      const firstQIdx = sec.firstQIndex;
                      const currentSecNorm = String(
                        currentQuestion?.section || examStats.sections[0]?.label || "",
                      )
                        .trim()
                        .toLowerCase();
                      const isCurrentSec =
                        currentSecNorm === sec.key ||
                        (!currentQuestion?.section && idx === 0);
                      const isSecBlocked =
                        !isNavAllowed && firstQIdx !== -1 && firstQIdx < curQ;

                      return (
                        <button
                          key={sec.key}
                          type="button"
                          disabled={isSecBlocked}
                          className={`px-3 py-1 rounded-lg text-xs font-extrabold whitespace-nowrap transition-all ${
                            isSecBlocked
                              ? "opacity-45 cursor-not-allowed text-slate-400"
                              : "cursor-pointer"
                          } ${
                            isCurrentSec
                              ? "bg-[#FCFDFE] text-[#0F4378] shadow-xs border border-[#B6D2EE]"
                              : "text-slate-600 hover:text-slate-900 hover:bg-white/70 border border-transparent"
                          }`}
                          onClick={() => {
                            if (firstQIdx > -1) changeQuestion(firstQIdx);
                          }}
                        >
                          {sec.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Right Column: Rough Sheet Toggle + Demo Exit + Timer + Finish */}
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsRoughPadOpen((prev) => !prev)}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      isRoughPadOpen
                        ? "bg-[#E8F1FA] text-[#0F4378] border-[#6BA5DB]"
                        : "bg-[#EFF3F8] hover:bg-[#EAEFF5] text-slate-700 border-[#CBD5E1]"
                    }`}
                    title="Open Scratchpad / Rough Sheet"
                  >
                    <i className="ti ti-notebook text-sm"></i>
                    <span className="hidden xl:inline">Rough Sheet</span>
                  </button>

                  {isExaminerDemo && (
                    <button
                      type="button"
                      className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                      onClick={exitExaminerDemo}
                      title="Exit Demo to Tests Vault"
                    >
                      <i className="ti ti-arrow-left"></i>
                      <span className="hidden sm:inline">Exit Demo</span>
                    </button>
                  )}

                  <ExamTimerPill
                    getRemainingSeconds={getRemainingSeconds}
                    isActive={step === "exam"}
                    onTimeExpired={handleAutoExpireSubmit}
                  />

                  <button
                    type="button"
                    className="px-2.5 sm:px-3.5 py-1.5 bg-[#185FA5] hover:bg-[#144E8A] text-white rounded-xl text-xs sm:text-sm font-black flex items-center gap-1.5 shadow-xs active:scale-95 transition-all cursor-pointer"
                    onClick={confirmAndSubmit}
                    title="Review & Submit Exam"
                  >
                    <i className="ti ti-clipboard-check text-xs sm:text-sm"></i>
                    <span className="hidden sm:inline">Review</span>
                  </button>
                </div>
              </div>

              {/* Mobile / Tablet Compact Section Strip */}
              {examStats.sections.length > 1 && (
                <div className="lg:hidden px-3 pb-2 pt-1.5 border-t border-[#E2E8F0] flex items-center gap-1.5 overflow-x-auto hide-scroll bg-[#F5F8FC]">
                  {examStats.sections.map((sec, idx) => {
                    const firstQIdx = sec.firstQIndex;
                    const currentSecNorm = String(
                      currentQuestion?.section || examStats.sections[0]?.label || "",
                    )
                      .trim()
                      .toLowerCase();
                    const isCurrentSec =
                      currentSecNorm === sec.key ||
                      (!currentQuestion?.section && idx === 0);
                    const isSecBlocked =
                      !isNavAllowed && firstQIdx !== -1 && firstQIdx < curQ;

                    return (
                      <button
                        key={sec.key}
                        type="button"
                        disabled={isSecBlocked}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold whitespace-nowrap transition-all border ${
                          isSecBlocked
                            ? "opacity-45 cursor-not-allowed"
                            : "cursor-pointer"
                        } ${
                          isCurrentSec
                            ? "bg-[#185FA5] text-white border-[#144E8A]"
                            : "bg-[#FCFDFE] text-slate-600 border-[#CBD5E1]"
                        }`}
                        onClick={() => {
                          if (firstQIdx > -1) changeQuestion(firstQIdx);
                        }}
                      >
                        {sec.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Integrated Continuous Progress Line */}
              <div className="h-[3px] w-full bg-[#DCE5F0]">
                <div
                  className="h-full bg-[#185FA5] transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(2, examStats.completionPct))}%` }}
                ></div>
              </div>
            </div>

            <div
              className="split-exam-layout"
              style={!isPaletteShown ? { gridTemplateColumns: "1fr" } : undefined}
            >
              {/* LEFT PANE: TYPOGRAPHY-FIRST QUESTION PAPER SHEET */}
              <div className="q-area-wrapper">
                <div ref={qScrollRef} className="q-area-scroll custom-scrollbar">
                  <div className="bg-[#FCFDFE] rounded-2xl border border-[#CBD5E1] shadow-[0_6px_24px_-6px_rgba(15,23,42,0.07)] p-4 sm:p-7 mb-4 transition-all">
                    {/* Minimal Uncluttered Question Metadata Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2.5 mb-5 pb-3 border-b border-[#E2E8F0]">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-[#E8F1FA] border border-[#B6D2EE] text-[#0F4378] font-mono font-black text-xs sm:text-sm">
                          Q.{curQ + 1}
                        </span>

                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-[#EFF3F8] text-slate-700 border border-[#CBD5E1]">
                          <span className={`w-2 h-2 rounded-full ${
                            currentQuestion?.type === "mcq" ? "bg-[#185FA5]" :
                            currentQuestion?.type === "msq" ? "bg-emerald-600" :
                            currentQuestion?.type === "integer" ? "bg-amber-500" : "bg-[#0F766E]"
                          }`}></span>
                          {getLabel(currentQuestion?.type)}
                        </span>

                        {currentQuestion?.section && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-[#EFF3F8] text-slate-700 border border-[#CBD5E1]">
                            <i className="ti ti-folder text-[#185FA5] text-[11px]"></i> {currentQuestion.section}
                          </span>
                        )}

                        {answers[curQ]?.marked && (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-300 px-2.5 py-1 rounded-lg">
                            <i className="ti ti-bookmark-filled text-amber-600 text-xs"></i>
                            <span>Marked</span>
                          </span>
                        )}

                        {isQuestionLocked(curQ) && (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-800 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
                            <i className="ti ti-lock text-rose-600 text-xs"></i>
                            <span>Locked</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="inline-flex items-center text-xs font-bold bg-[#EFF3F8] border border-[#CBD5E1] rounded-lg px-2.5 py-1">
                          <span className="text-emerald-700 font-extrabold">
                            +{currentQuestion?.marks || 4}
                          </span>
                          {activeTest?.negMarking ? (
                            <>
                              <span className="text-slate-400 mx-1.5">|</span>
                              <span className="text-rose-700 font-extrabold">
                                -{Math.abs(activeTest.negMarking)}
                              </span>
                            </>
                          ) : null}
                          <span className="text-slate-500 font-medium ml-1">marks</span>
                        </div>

                        {(() => {
                          const curSec =
                            currentQuestion?.section ||
                            (activeTest?.sections && activeTest.sections[0]);
                          const secRule = getSecRuleLimit(curSec);
                          if (secRule > 0) {
                            return (
                              <span className="inline-flex items-center gap-1 text-xs font-bold bg-amber-50 text-amber-900 border border-amber-200 px-2.5 py-1 rounded-lg">
                                <i className="ti ti-target text-amber-600 text-xs"></i> Max {secRule}
                              </span>
                            );
                          }
                          return null;
                        })()}
                      </div>
                    </div>

                    {/* 2. QUESTION CONTENT AREA (Maximum Eye-Comfort Typography Focus) */}
                    <div ref={questionAreaRef} className="q-area-content" style={{ flex: 1 }}>
                      <div className="relative px-4 sm:px-6 py-4 my-1 border-l-[4px] border-l-[#185FA5] bg-[#F5F8FC] border border-[#DCE5F0] rounded-r-2xl mb-6">
                        <StaticMath
                          isBlock={true}
                          html={currentQuestion?.text}
                          className="text-[16.5px] sm:text-[18.5px] leading-[1.75] sm:leading-[1.85] text-[#0F172A] font-semibold tracking-[-0.008em]"
                        />
                      </div>

                      {/* 3. UNIVERSAL FIGURE ENGINE */}
                      {currentQuestion?.figureType &&
                        currentQuestion.figureType !== "none" &&
                        currentQuestion.figureData && (
                          <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl overflow-hidden mb-6 max-w-full">
                            <div className="flex items-center justify-between px-4 py-2 bg-[#EFF3F8] border-b border-[#CBD5E1]">
                              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                                <i className="ti ti-chart-dots text-[#185FA5] text-sm"></i>
                                Figure / Diagram
                              </span>
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#0F4378] bg-[#FCFDFE] hover:bg-[#E8F1FA] border border-[#CBD5E1] px-2.5 py-1 rounded-lg transition-all active:scale-95 cursor-pointer"
                                onClick={() => setZoomFigure({ type: currentQuestion.figureType, data: currentQuestion.figureData })}
                              >
                                <i className="ti ti-zoom-in text-xs"></i> Enlarge
                              </button>
                            </div>

                            <div
                              className="p-4 sm:p-6 flex items-center justify-center bg-[#FCFDFE] min-h-[140px] cursor-zoom-in"
                              onClick={() => setZoomFigure({ type: currentQuestion.figureType, data: currentQuestion.figureData })}
                              title="Click to enlarge"
                            >
                              {(currentQuestion.figureType === "image" ||
                                currentQuestion.figureType === "url") && (
                                <div className="relative flex justify-center">
                                  {!imgLoaded && (
                                    <div className="h-32 flex items-center justify-center text-slate-400">
                                      <div className="w-6 h-6 border-2 border-[#185FA5] border-t-transparent rounded-full animate-spin"></div>
                                    </div>
                                  )}
                                  <img
                                    key={`img-${curQ}`}
                                    src={currentQuestion.figureData}
                                    alt="Question Diagram"
                                    className="max-w-full max-h-[280px] object-contain rounded-xl transition-opacity duration-300"
                                    style={{ opacity: imgLoaded ? 1 : 0 }}
                                    onLoad={() => setImgLoaded(true)}
                                    onError={(e) => {
                                      setImgLoaded(true);
                                      e.target.onerror = null;
                                      e.target.src = "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='150'%3E%3Crect width='100%25' height='100%25' fill='%23eff3f8'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23dc2626' font-family='sans-serif' font-weight='bold'%3EImage Load Failed (Offline)%3C/text%3E%3C/svg%3E";
                                    }}
                                  />
                                </div>
                              )}

                              {currentQuestion.figureType === "svg" && (
                                <div
                                  className="w-full flex justify-center items-center overflow-x-auto"
                                  dangerouslySetInnerHTML={{
                                    __html: sanitizeSvg(currentQuestion.figureData),
                                  }}
                                />
                              )}

                              {currentQuestion.figureType === "smiles" && (
                                <div className="flex justify-center items-center">
                                  <SmilesViewer
                                    smilesCode={currentQuestion.figureData}
                                    width={280}
                                    height={220}
                                  />
                                </div>
                              )}

                              {currentQuestion.figureType === "tikz" && (
                                <div className="w-full flex justify-center items-center overflow-x-auto">
                                  <img
                                    key={`tikz-${curQ}`}
                                    src={`https://i.upmath.me/svg/${encodeURIComponent(currentQuestion.figureData.includes("\\begin{tikzpicture}") ? currentQuestion.figureData : "\\begin{tikzpicture}\n" + currentQuestion.figureData + "\n\\end{tikzpicture}")}`}
                                    alt="TikZ Graph"
                                    className="max-w-full max-h-[280px] object-contain"
                                    onError={(e) => {
                                      e.target.onerror = null;
                                      e.target.src = "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='500' height='200'%3E%3Crect width='100%25' height='100%25' fill='%23eff3f8'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23dc2626' font-family='sans-serif' font-weight='bold'%3ETikZ Compilation Failed (Offline)%3C/text%3E%3C/svg%3E";
                                    }}
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                      {/* 4. OPTIONS & INPUTS ARENA */}
                      <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mt-4 mb-2.5 px-1">
                        <span className="flex items-center gap-1.5">
                          <i className="ti ti-list-check text-slate-500"></i>
                          {currentQuestion?.type === "msq"
                            ? "Select all correct options"
                            : currentQuestion?.type === "mcq"
                            ? "Choose the best option"
                            : currentQuestion?.type === "integer"
                            ? "Enter numerical value"
                            : "Write your response"}
                        </span>
                        {currentQuestion?.type === "msq" && (
                          <span className="text-[10px] font-black text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md normal-case tracking-normal">
                            Multiple correct possible
                          </span>
                        )}
                      </div>

                      <div className="flex flex-col gap-3 mt-1 mb-6">
                        {/* MCQ Options */}
                        {currentQuestion?.type === "mcq" &&
                          currentQuestion.options.map((opt, j) => {
                            const isSelected = answers[curQ]?.val === j;
                            return (
                              <button
                                key={j}
                                type="button"
                                className={`group relative flex items-start w-full text-left p-3.5 sm:p-4 rounded-2xl border-2 transition-all duration-150 cursor-pointer active:scale-[0.995] touch-manipulation ${
                                  isSelected
                                    ? "bg-[#E8F1FA] border-[#185FA5] shadow-[0_4px_14px_rgba(24,95,165,0.12)]"
                                    : "bg-[#F5F8FC] border-[#CBD5E1] hover:border-[#6BA5DB] hover:bg-[#FCFDFE]"
                                }`}
                                onClick={() => pickMCQ(curQ, j)}
                              >
                                <div
                                  className={`shrink-0 w-8 h-8 mt-0.5 rounded-full flex items-center justify-center font-black text-sm transition-all ${
                                    isSelected
                                      ? "bg-[#185FA5] text-white"
                                      : "bg-[#FCFDFE] text-slate-700 border border-[#CBD5E1] group-hover:border-[#6BA5DB] group-hover:text-[#0F4378]"
                                  }`}
                                >
                                  {isSelected ? (
                                    <i className="ti ti-check text-base font-black"></i>
                                  ) : (
                                    String.fromCharCode(65 + j)
                                  )}
                                </div>
                                <div className="ml-3.5 flex-1 overflow-x-auto hide-scroll pt-0.5">
                                  {opt.startsWith("[smiles]") ? (
                                    <div style={{ pointerEvents: "none" }}>
                                      <SmilesViewer
                                        smilesCode={opt.replace("[smiles]", "").trim()}
                                        width={160}
                                        height={160}
                                      />
                                    </div>
                                  ) : (
                                    <StaticMath
                                      isBlock={false}
                                      html={opt}
                                      className={`text-[15.5px] sm:text-[16px] leading-[1.6] sm:leading-[1.65] whitespace-normal break-words text-[#0F172A] ${isSelected ? "font-bold" : "font-medium"}`}
                                    />
                                  )}
                                </div>
                              </button>
                            );
                          })}

                        {/* MSQ Options */}
                        {currentQuestion?.type === "msq" &&
                          currentQuestion.options.map((opt, j) => {
                            const isSelected =
                              Array.isArray(answers[curQ]?.val) &&
                              answers[curQ].val.includes(j);
                            return (
                              <button
                                key={j}
                                type="button"
                                className={`group relative flex items-start w-full text-left p-3.5 sm:p-4 rounded-2xl border-2 transition-all duration-150 cursor-pointer active:scale-[0.995] touch-manipulation ${
                                  isSelected
                                    ? "bg-emerald-50/90 border-emerald-600 shadow-[0_4px_16px_rgba(5,150,105,0.12)]"
                                    : "bg-[#F5F8FC] border-[#CBD5E1] hover:border-emerald-400 hover:bg-[#FCFDFE]"
                                }`}
                                onClick={() => pickMSQ(curQ, j)}
                              >
                                <div
                                  className={`shrink-0 w-8 h-8 mt-0.5 rounded-xl flex items-center justify-center font-black text-sm transition-all ${
                                    isSelected
                                      ? "bg-emerald-600 text-white"
                                      : "bg-[#FCFDFE] text-slate-700 border border-[#CBD5E1] group-hover:border-emerald-400 group-hover:text-emerald-700"
                                  }`}
                                >
                                  {isSelected ? (
                                    <i className="ti ti-check text-base font-black"></i>
                                  ) : (
                                    String.fromCharCode(65 + j)
                                  )}
                                </div>
                                <div className="ml-3.5 flex-1 overflow-x-auto hide-scroll pt-0.5">
                                  {opt.startsWith("[smiles]") ? (
                                    <div style={{ pointerEvents: "none" }}>
                                      <SmilesViewer
                                        smilesCode={opt.replace("[smiles]", "").trim()}
                                        width={160}
                                        height={160}
                                      />
                                    </div>
                                  ) : (
                                    <StaticMath
                                      isBlock={false}
                                      html={opt}
                                      className={`text-[15.5px] sm:text-[16px] leading-[1.6] sm:leading-[1.65] whitespace-normal break-words text-[#0F172A] ${isSelected ? "font-bold" : "font-medium"}`}
                                    />
                                  )}
                                </div>
                              </button>
                            );
                          })}

                        {/* Numerical Input with RESPONSIVE DESKTOP/MOBILE PRECISION KEYPAD */}
                        {currentQuestion?.type === "integer" && (
                          <div className="bg-[#EFF3F8] border border-[#CBD5E1] rounded-3xl p-4 sm:p-6 w-full">
                            <div className="flex items-center justify-between mb-3.5">
                              <span className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                                <i className="ti ti-calculator text-[#185FA5] text-sm"></i> Numerical Response
                              </span>
                              <span className="text-[10px] font-extrabold uppercase bg-[#E8F1FA] text-[#0F4378] border border-[#B6D2EE] px-2.5 py-0.5 rounded-full">
                                Precision Keypad
                              </span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
                              {/* Crisp Recessed LCD Readout + Info */}
                              <div className="md:col-span-5 flex flex-col justify-between bg-[#FCFDFE] border-2 border-[#CBD5E1] rounded-2xl p-4 sm:p-5 shadow-inner">
                                <div className="flex items-center justify-between text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                                  <span>Entered Value</span>
                                  {isAnswerFilled(answers[curQ]?.val) ? (
                                    <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                                      Saved
                                    </span>
                                  ) : (
                                    <span>Waiting</span>
                                  )}
                                </div>

                                <div className="text-3xl sm:text-4xl font-black font-mono tracking-wider text-slate-900 min-h-[64px] flex items-center justify-center my-2 break-all">
                                  {answers[curQ]?.val !== null && answers[curQ]?.val !== undefined && String(answers[curQ].val).trim() !== "" ? (
                                    <span className="text-[#185FA5]">{String(answers[curQ].val)}</span>
                                  ) : (
                                    <span className="text-slate-400 font-sans text-sm font-semibold">Tap keypad or type</span>
                                  )}
                                </div>

                                <div className="text-[11px] font-medium text-slate-500 text-center border-t border-[#E2E8F0] pt-2.5">
                                  Supports <code className="font-mono font-bold text-slate-700">0–9</code>, <code className="font-mono font-bold text-slate-700">-</code> &amp; decimal <code className="font-mono font-bold text-slate-700">.</code>
                                </div>
                              </div>

                              {/* Tactile Porcelain Keypad Grid */}
                              <div className="md:col-span-7 flex flex-col gap-2 max-w-[360px] md:max-w-none mx-auto w-full">
                                <div className="grid grid-cols-3 gap-2">
                                  {["1", "2", "3", "4", "5", "6", "7", "8", "9", "-", "0", "."].map((k) => (
                                    <button
                                      key={k}
                                      type="button"
                                      className="min-h-[46px] sm:min-h-[48px] bg-[#FCFDFE] hover:bg-[#E8F1FA] active:bg-[#185FA5] active:text-white text-slate-900 font-black text-xl rounded-xl border border-[#CBD5E1] shadow-[0_2px_0_#CBD5E1] transition-all active:translate-y-[1px] active:shadow-none cursor-pointer touch-manipulation"
                                      onClick={() => handleVirtualKey(k)}
                                    >
                                      {k}
                                    </button>
                                  ))}
                                </div>
                                <div className="grid grid-cols-3 gap-2">
                                  <button
                                    type="button"
                                    className="col-span-1 min-h-[44px] bg-rose-50 hover:bg-rose-100 text-rose-700 font-black text-xs rounded-xl border border-rose-200 shadow-[0_2px_0_#FECDD3] transition-all active:translate-y-[1px] active:shadow-none cursor-pointer flex items-center justify-center gap-1 touch-manipulation"
                                    onClick={() => handleVirtualKey("clear")}
                                  >
                                    <i className="ti ti-trash text-sm"></i> Clear
                                  </button>
                                  <button
                                    type="button"
                                    className="col-span-2 min-h-[44px] bg-amber-50 hover:bg-amber-100 text-amber-800 font-black text-xs rounded-xl border border-amber-200 shadow-[0_2px_0_#FDE68A] transition-all active:translate-y-[1px] active:shadow-none cursor-pointer flex items-center justify-center gap-1.5 touch-manipulation"
                                    onClick={() => handleVirtualKey("backspace")}
                                  >
                                    <i className="ti ti-backspace text-base"></i> Backspace
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Subjective / Descriptive Box */}
                        {currentQuestion?.type === "subjective" && (
                          <div className="bg-[#EFF3F8] border border-[#CBD5E1] rounded-2xl p-4 sm:p-5 flex flex-col">
                            <div className="flex items-center justify-between mb-2.5">
                              <span className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                                <i className="ti ti-writing text-[#185FA5] text-sm"></i> Descriptive Response
                              </span>
                              <span className="text-[11px] font-bold text-[#0F4378] bg-[#E8F1FA] px-2.5 py-0.5 rounded-full border border-[#B6D2EE]">
                                {(answers[curQ]?.val || "").trim().split(/\s+/).filter(Boolean).length} Words &bull; {(answers[curQ]?.val || "").length} Chars
                              </span>
                            </div>
                            <textarea
                              value={answers[curQ]?.val || ""}
                              readOnly={isQuestionLocked(curQ)}
                              onChange={(e) => pickSubj(curQ, e.target.value)}
                              placeholder="Write your clear, step-by-step response here..."
                              className="w-full flex-1 min-h-[220px] bg-[#FCFDFE] border border-[#CBD5E1] text-[16px] font-medium text-slate-900 rounded-xl p-4 outline-none focus:border-[#185FA5] focus:ring-4 focus:ring-[#185FA5]/10 transition-all resize-none leading-relaxed custom-scrollbar"
                            ></textarea>
                            <div className="mt-2 text-right text-[11px] font-semibold text-slate-500">
                              Auto-saved locally
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* ERGONOMIC APP-NATIVE BOTTOM ACTION DOCK */}
                <div className="q-area-footer">
                  <div className="lg:bg-[#FCFDFE]/95 lg:backdrop-blur-md lg:border lg:border-[#CBD5E1] lg:rounded-2xl lg:px-4 lg:py-3 lg:shadow-[0_6px_24px_-6px_rgba(15,23,42,0.08)] flex items-center justify-between gap-2 sm:gap-3 max-w-full">
                    {/* Left: Bookmark & Clear */}
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <button
                        type="button"
                        onClick={() => toggleMark(curQ)}
                        className={`px-3 sm:px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer border touch-manipulation ${
                          answers[curQ]?.marked
                            ? "bg-amber-500 text-white border-amber-600 shadow-xs"
                            : "bg-[#EFF3F8] hover:bg-amber-50 text-slate-700 hover:text-amber-900 border-[#CBD5E1] hover:border-amber-300"
                        }`}
                        title="Mark for review (Shortcut: M)"
                      >
                        <i className={`ti ${answers[curQ]?.marked ? "ti-bookmark-filled" : "ti-bookmark"} text-sm sm:text-base`}></i>
                        <span className="hidden sm:inline">{answers[curQ]?.marked ? "Marked" : "Mark"}</span>
                      </button>

                      {!isQuestionLocked(curQ) && isAnswerFilled(answers[curQ]?.val) && (
                        <button
                          type="button"
                          onClick={() => clearAns(curQ)}
                          className="px-2.5 sm:px-3 py-2.5 rounded-xl bg-[#EFF3F8] hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-[#CBD5E1] hover:border-rose-200 text-xs sm:text-sm font-bold flex items-center gap-1 transition-all active:scale-95 cursor-pointer touch-manipulation"
                          title="Clear Selection (Shortcut: X)"
                        >
                          <i className="ti ti-eraser text-sm sm:text-base"></i>
                          <span className="hidden sm:inline">Clear</span>
                        </button>
                      )}
                    </div>

                    {/* Center on Mobile: Compact Palette Trigger with Live Counter */}
                    {isPaletteShown && (
                      <button
                        type="button"
                        className="lg:hidden px-3 h-10 rounded-xl bg-[#E8F1FA] text-[#0F4378] border border-[#B6D2EE] text-xs font-black flex items-center justify-center gap-1.5 shrink-0 active:scale-95 transition-all cursor-pointer touch-manipulation"
                        onClick={() => setIsMobilePaletteOpen(!isMobilePaletteOpen)}
                        title="Open Question Navigator"
                      >
                        <i className="ti ti-layout-grid text-base"></i>
                        <span className="tabular-nums">{answeredQs}/{maxAllowedQuestions}</span>
                      </button>
                    )}

                    {/* Keyboard Hint (Desktop XL) */}
                    <div className="hidden xl:flex items-center gap-2 text-[11px] font-semibold text-slate-400">
                      <span>←/→ Nav</span>
                      <span>&bull;</span>
                      <span>A–D Pick</span>
                      <span>&bull;</span>
                      <span>M Mark</span>
                      <span>&bull;</span>
                      <span>X Clear</span>
                    </div>

                    {/* Right: Prev & Next/Review */}
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <button
                        type="button"
                        disabled={curQ === 0 || !isNavAllowed}
                        onClick={() => changeQuestion(curQ - 1)}
                        className="px-3 sm:px-4 py-2.5 rounded-xl bg-[#EFF3F8] hover:bg-slate-200/80 border border-[#CBD5E1] disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 font-extrabold text-xs sm:text-sm flex items-center gap-1 transition-all active:scale-95 cursor-pointer touch-manipulation"
                        title={!isNavAllowed ? "Forward-Only Mode" : "Previous Question"}
                      >
                        <i className="ti ti-arrow-left text-sm"></i>
                        <span className="hidden sm:inline">Prev</span>
                      </button>

                      {curQ < (activeTest?.questions?.length || 1) - 1 ? (
                        <button
                          type="button"
                          onClick={() => changeQuestion(curQ + 1)}
                          className="px-3.5 sm:px-5 py-2.5 rounded-xl bg-[#185FA5] hover:bg-[#144E8A] text-white font-black text-xs sm:text-sm flex items-center gap-1.5 shadow-xs active:scale-95 transition-all cursor-pointer touch-manipulation"
                        >
                          <span>Next</span>
                          <i className="ti ti-arrow-right text-sm"></i>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={confirmAndSubmit}
                          className="px-3.5 sm:px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs sm:text-sm flex items-center gap-1.5 shadow-xs active:scale-95 transition-all cursor-pointer touch-manipulation"
                        >
                          <i className="ti ti-clipboard-check text-sm"></i>
                          <span>Review</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* RIGHT PANE: MODULAR QUESTION PALETTE SIDEBAR (O(Q) pre-indexed) */}
              {isPaletteShown && (
                <ExamPaletteSidebar
                  examStats={examStats}
                  visitedQs={visitedQs}
                  curQ={curQ}
                  paletteFilter={paletteFilter}
                  onChangeFilter={setPaletteFilter}
                  isNavAllowed={isNavAllowed}
                  onSelectQuestion={changeQuestion}
                  onRequestSubmit={confirmAndSubmit}
                />
              )}

              {/* MOBILE BOTTOM SHEET PALETTE */}
              {isPaletteShown && (
                <ExamPaletteMobileSheet
                  isOpen={isMobilePaletteOpen}
                  onClose={() => setIsMobilePaletteOpen(false)}
                  examStats={examStats}
                  visitedQs={visitedQs}
                  curQ={curQ}
                  paletteFilter={paletteFilter}
                  onChangeFilter={setPaletteFilter}
                  isNavAllowed={isNavAllowed}
                  onSelectQuestion={changeQuestion}
                  onRequestSubmit={confirmAndSubmit}
                />
              )}
            </div>

            <FigureZoomModal
              zoomFigure={zoomFigure}
              onClose={() => setZoomFigure(null)}
            />

            <RoughPadWidget
              isOpen={isRoughPadOpen}
              onClose={() => setIsRoughPadOpen(false)}
            />
          </>
        )}

      {/* STEP 4: DEDICATED FULL-SCREEN RESPONSIVE SUBMISSION REVIEW PAGE */}
      {step === "review" && activeTest && answers.length > 0 && (
        <SubmitReviewPage
          testTitle={activeTest?.title}
          candidateName={name}
          candidateRoll={roll}
          examStats={examStats}
          visitedQs={visitedQs}
          getRemainingSeconds={getRemainingSeconds}
          isNavAllowed={isNavAllowed}
          isSubmitting={isSubmitting}
          onBackToQuestions={() => returnToPaperFromReview()}
          onJumpToQuestion={(qIdx) => returnToPaperFromReview(qIdx)}
          onTimeExpired={handleAutoExpireSubmit}
          onConfirmSubmit={() => handleFinalSubmit()}
        />
      )}

      <CheatWarningModal
        cheatWarning={cheatWarning}
        onResume={() => {
          setCheatWarning(null);
          if (
            activeTest?.fullScreenMode &&
            document.documentElement.requestFullscreen
          ) {
            document.documentElement
              .requestFullscreen()
              .catch((e) => console.log(e));
          }
        }}
      />

      <SystemAlertModal
        sysModal={sysModal}
        onClose={() => setSysModal(null)}
      />
      </div>
    </div>
  );
}

//   THE VERCEL BUILD FIX: Suspense Boundary Wrapper
export default function StudentPortal() {
  return (
    <Suspense
      fallback={
        <div
          style={{
            height: "100vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            className="spinner"
            style={{ width: "40px", height: "40px", borderWidth: "3px" }}
          ></div>
        </div>
      }
    >
      <StudentPortalContent />
    </Suspense>
  );
}
