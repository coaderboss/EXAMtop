// src/app/student-results/page.js
"use client";
import { useState, useEffect, useMemo, useRef } from "react";
import { useAuth } from "../../context/AuthContext";
import { useRouter } from "next/navigation";
import { database, auth } from "../../lib/firebase";
import { ref, get, onValue } from "firebase/database";
import ResultDetailView from "../../components/student/ResultDetailView";
import {
  MATH_DELIMITER_RE,
  getCachedMathHtml,
  setCachedMathHtml,
  extractQuestionMathStrings,
} from "../../components/student/StaticMath";
import ResultsVaultView from "../../components/student/ResultsVaultView";
import {
  escapeHtmlText,
  evaluateCutoffStatus,
  isExamResultVisible,
  computeVaultSummary,
  computeResultAnalytics,
} from "../../lib/examEngine";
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

// Short-TTL session metadata cache eliminates N+1 RTDB waterfall on Vault reloads
const META_CACHE_TTL_MS = 60_000;

const formatQTime = (seconds) => {
  if (!seconds) return "00s";
  const m = Math.floor(seconds / 60);
  const sVal = seconds % 60;
  return m > 0 ? `${m}m ${sVal}s` : `${sVal}s`;
};
const sessionMetaCache = new Map();

function getHistoryItemKey(h) {
  return `${h?.test?.id ?? "t"}_${h?.sub?.timestamp || 0}_${h?.sub?.score ?? 0}`;
}

export default function StudentResults() {
  const { currentUser, loading: authLoading } = useAuth();
  const router = useRouter();

  // --- Local State ---
  const [myHistory, setMyHistory] = useState([]);
  const [fetchingResults, setFetchingResults] = useState(true);

  // View Toggle & Detail Filters
  const [selectedResult, setSelectedResult] = useState(null);
  const [filter, setFilter] = useState("all"); // 'all' | 'correct' | 'wrong' | 'skipped' | 'pending' | 'evaluated'
  const [sectionFilter, setSectionFilter] = useState("all_sections");
  const [showScrollTop, setShowScrollTop] = useState(false);

  const [openCardKey, setOpenCardKey] = useState(null);
  const [openingResultKey, setOpeningResultKey] = useState(null);
  const [uiBanner, setUiBanner] = useState(null);

  // Outer Vault Controls
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all"); // 'all', 'evaluated', 'pending'
  const [selectedSubject, setSelectedSubject] = useState("all");
  const [sortBy, setSortBy] = useState("newest"); // 'newest', 'score'

  const [nowTick, setNowTick] = useState(() => Date.now());
  const [leaderboardData, setLeaderboardData] = useState({
    rank: null,
    totalParticipants: null,
    percentile: null,
    topScore: null,
    avgScore: null,
    loading: false,
  });
  const historyRef = useRef(myHistory);
  const uiHydratedRef = useRef(false);
  const pendingRestoreKeyRef = useRef(null);
  const pendingDeepLinkTestIdRef = useRef(null);

  useEffect(() => {
    historyRef.current = myHistory;
  }, [myHistory]);

  const resultListFingerprint = (item) =>
    `${item?.test?.id ?? ""}|${item?.sub?.score ?? 0}|${Boolean(item?.test?.released)}|${Boolean(item?.sub?.isPublished)}|${item?.test?.resultVis ?? ""}|${item?.test?.scoreVis ?? ""}|${item?.test?.passingMode ?? "none"}|${item?.test?.passingValue ?? ""}`;

  const vaultSummary = useMemo(
    () => computeVaultSummary(myHistory, nowTick),
    [myHistory, nowTick],
  );

  // Precision single-shot timer ONLY when an upcoming scheduled result exists (zero idle polling!)
  useEffect(() => {
    const nextMs = vaultSummary.nextScheduledPublishMs;
    if (!nextMs) return undefined;
    const delayMs = Math.min(2_147_483_647, Math.max(500, nextMs - Date.now() + 250));
    const timer = setTimeout(() => {
      setNowTick(Date.now());
    }, delayMs);
    return () => clearTimeout(timer);
  }, [vaultSummary.nextScheduledPublishMs]);

  useEffect(() => {
    let isSubscribed = true;
    if (!selectedResult || !selectedResult.test?.ranksPublished) {
      Promise.resolve().then(() => {
        if (isSubscribed) {
          setLeaderboardData({
            rank: null,
            totalParticipants: null,
            percentile: null,
            topScore: null,
            avgScore: null,
            loading: false,
          });
        }
      });
      return () => {
        isSubscribed = false;
      };
    }
    const fetchLeaderboardRank = async () => {
      try {
        setLeaderboardData((prev) => ({ ...prev, loading: true }));
        const token = auth.currentUser ? await auth.currentUser.getIdToken(true) : "";
        const res = await fetch("/api/exam/leaderboard", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            testId: selectedResult.test.id,
            studentScore: selectedResult.sub?.score,
          }),
        });

        if (res.ok) {
          const data = await res.json();
          if (data.success && isSubscribed) {
            setLeaderboardData({
              rank: data.rank,
              totalParticipants: data.totalParticipants,
              percentile: data.percentile ?? null,
              topScore: data.topScore ?? null,
              avgScore: data.avgScore ?? null,
              loading: false,
            });
          }
        }
      } catch (err) {
        console.warn("Leaderboard fetch error:", err);
      } finally {
        if (isSubscribed) {
          setLeaderboardData((prev) => ({ ...prev, loading: false }));
        }
      }
    };

    fetchLeaderboardRank();

    return () => {
      isSubscribed = false;
    };
  }, [selectedResult]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleScroll = () => {
      // 400px se zyada scroll hone par arrow popup hoga
      setShowScrollTop(window.scrollY > 400);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // 🚀 BULLETPROOF FETCH WITH SWR CACHE, REALTIME RESULT-UNLOCK SYNC & UI STATE RESUME
  const syncStudentHistory = async (uid, { silent = false } = {}) => {
    if (!uid) {
      setFetchingResults(false);
      return;
    }
    if (!silent && historyRef.current.length === 0) {
      setFetchingResults(true);
    }
    beginSync("student_results");
    try {
      let historyTemp = [];
      try {
        const userSubSnap = await get(ref(database, `user_submissions/${uid}`));
        if (userSubSnap.exists()) {
          const userSubs = userSubSnap.val();
          const historyPromises = Object.keys(userSubs).map(async (key) => {
            const sub = userSubs[key];
            if (!sub) return null;
            const testId = sub.testId || key;
            if (!testId || testId === "undefined" || sub.score === undefined)
              return null;

            let title = sub.testTitle || "";
            let code = sub.testCode || "N/A";
            let totalMarks = sub.totalMarks;
            let subject = sub.subject || "General";

            let tVis = sub.resultVis || "manual";
            let tScoreVis = sub.scoreVis || "show";
            let tReleased = false;
            let tPubTime = sub.resultPublishTime || null;
            let tPassingMode = sub.passingMode || "none";
            let tPassingValue = sub.passingValue ?? null;

            try {
              const cachedMeta = sessionMetaCache.get(testId);
              let m = null;
              if (
                cachedMeta &&
                Date.now() - cachedMeta.fetchedAt < META_CACHE_TTL_MS &&
                !silent
              ) {
                m = cachedMeta.val;
              } else {
                const metaSnap = await get(ref(database, `tests_metadata/${testId}`));
                if (metaSnap.exists()) {
                  m = metaSnap.val();
                  sessionMetaCache.set(testId, { val: m, fetchedAt: Date.now() });
                }
              }

              if (m) {
                title = m.title || title || `Assessment (${code})`;
                code = m.code || code;
                totalMarks = m.totalMarks || totalMarks || 100;
                subject = m.subject || subject || "General";
                tVis = m.resultVis || sub.resultVis || "manual";
                tScoreVis = m.scoreVis || sub.scoreVis || "show";
                tReleased = m.released === true;
                tPubTime = m.resultPublishTime || sub.resultPublishTime || null;
                tPassingMode = m.passingMode || sub.passingMode || "none";
                tPassingValue =
                  m.passingValue !== undefined
                    ? m.passingValue
                    : (sub.passingValue ?? null);
              } else {
                title = title || `Assessment (${code})`;
                totalMarks = totalMarks || 100;
                tVis = sub.resultVis || "manual";
              }
            } catch {
              title = title || `Assessment (${code})`;
              totalMarks = totalMarks || 100;
              tVis = sub.resultVis || "manual";
            }

            return {
              test: {
                id: testId,
                dbKey: key,
                title,
                code,
                subject,
                totalMarks: Number(totalMarks || 100),
                resultVis: tVis,
                scoreVis: tScoreVis,
                released: tReleased,
                resultPublishTime: tPubTime,
                passingMode: tPassingMode,
                passingValue: tPassingValue,
              },
              sub: {
                score: Number(sub.score || 0),
                time:
                  sub.time ||
                  (sub.timestamp
                    ? new Date(sub.timestamp).toLocaleString("en-IN")
                    : "Recent"),
                timestamp: sub.timestamp || 0,
                correct: sub.correct || 0,
                wrong: sub.wrong || 0,
                skipped: sub.skipped || 0,
                isPublished: sub.isPublished === true,
                roll: sub.studentRoll || sub.roll || null,
                studentKey: sub.studentKey || key,
              },
              canView: true,
            };
          });

          const resolvedHistory = await Promise.all(historyPromises);
          historyTemp.push(...resolvedHistory.filter(Boolean));
        }
      } catch (err) {
        console.warn("Fast fetch error:", err);
      }

      const uniqueHistory = Array.from(
        new Map(
          historyTemp.map((item) => [
            `${item.test.id}_${item.sub.timestamp || 0}_${item.sub.score ?? 0}`,
            item,
          ]),
        ).values(),
      );
      uniqueHistory.sort(
        (a, b) => (b.sub.timestamp || 0) - (a.sub.timestamp || 0),
      );

      setSwrCache(uid, "student_results_list", uniqueHistory);
      if (
        hasCollectionChanged(
          historyRef.current,
          uniqueHistory,
          resultListFingerprint,
        )
      ) {
        setMyHistory(uniqueHistory);
      }
    } catch (error) {
      console.error("Error fetching history:", error);
    } finally {
      setFetchingResults(false);
      endSync("student_results", true);
    }
  };

  useEffect(() => {
    const uid = currentUser?.uid;
    if (!uid) {
      Promise.resolve().then(() => setFetchingResults(false));
      return undefined;
    }

    let isCancelled = false;
    Promise.resolve().then(() => {
      if (isCancelled) return;
      const urlTestId =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("testId")
          : null;
      if (urlTestId && urlTestId.trim()) {
        pendingDeepLinkTestIdRef.current = urlTestId.trim();
      }
      const savedUi = readRouteUiState(`student_results::${uid}`);
      if (savedUi) {
        if (typeof savedUi.searchQuery === "string") setSearchQuery(savedUi.searchQuery);
        if (savedUi.statusFilter) setStatusFilter(savedUi.statusFilter);
        if (savedUi.selectedSubject) setSelectedSubject(savedUi.selectedSubject);
        if (savedUi.sortBy) setSortBy(savedUi.sortBy);
        if (savedUi.openCardKey !== undefined) setOpenCardKey(savedUi.openCardKey);
        if (!pendingDeepLinkTestIdRef.current && savedUi.openResultKey) {
          pendingRestoreKeyRef.current = savedUi.openResultKey;
        }
        if (savedUi.filter) setFilter(savedUi.filter);
        if (savedUi.sectionFilter) setSectionFilter(savedUi.sectionFilter);
        if (Number.isFinite(savedUi.scrollY) && savedUi.scrollY > 0 && !savedUi.openResultKey) {
          requestAnimationFrame(() =>
            window.scrollTo({ top: savedUi.scrollY, behavior: "instant" }),
          );
        }
      }
      uiHydratedRef.current = true;

      const cached = getSwrCache(uid, "student_results_list");
      if (Array.isArray(cached) && cached.length > 0) {
        setMyHistory(cached);
        setFetchingResults(false);
        syncStudentHistory(uid, { silent: true });
      } else {
        syncStudentHistory(uid, { silent: false });
      }
    });

    // Live listener detects examiner result publication & new attempts immediately without page reload
    let skipFirst = true;
    const unsub = onValue(ref(database, `user_submissions/${uid}`), () => {
      if (skipFirst) {
        skipFirst = false;
        return;
      }
      sessionMetaCache.clear();
      if (!isCancelled) syncStudentHistory(uid, { silent: true });
    });

    return () => {
      isCancelled = true;
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.uid]);

  useEffect(() => {
    if (!currentUser?.uid || !uiHydratedRef.current) return;
    writeRouteUiState(`student_results::${currentUser.uid}`, {
      searchQuery,
      statusFilter,
      selectedSubject,
      sortBy,
      openCardKey,
      openResultKey: selectedResult
        ? getHistoryItemKey(selectedResult)
        : null,
      filter,
      sectionFilter,
      scrollY: typeof window !== "undefined" ? window.scrollY : 0,
    });
  }, [
    currentUser?.uid,
    searchQuery,
    statusFilter,
    selectedSubject,
    sortBy,
    openCardKey,
    selectedResult,
    filter,
    sectionFilter,
  ]);

  useEffect(() => {
    if (!currentUser?.uid || typeof window === "undefined") return undefined;
    const uid = currentUser.uid;
    const onHide = () => {
      writeRouteUiState(`student_results::${uid}`, {
        searchQuery,
        statusFilter,
        selectedSubject,
        sortBy,
        openCardKey,
        openResultKey: selectedResult
          ? getHistoryItemKey(selectedResult)
          : null,
        filter,
        sectionFilter,
        scrollY: window.scrollY,
      });
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [
    currentUser?.uid,
    searchQuery,
    statusFilter,
    selectedSubject,
    sortBy,
    openCardKey,
    selectedResult,
    filter,
    sectionFilter,
  ]);

  useSilentRefreshHandler("student_results", async () => {
    if (currentUser?.uid) {
      setNowTick(Date.now());
      await syncStudentHistory(currentUser.uid, { silent: true });
    }
  });

  // ⚡ ON-DEMAND HEAVY FETCH (Visibility-Gated, Single-Call Recovery & Crash-Proof)
  const handleOpenReport = async (historyItem, cardKey, e) => {
    e?.stopPropagation?.();
    const itemKey = cardKey || getHistoryItemKey(historyItem);
    setUiBanner(null);

    if (!isExamResultVisible(historyItem?.test, historyItem?.sub, Date.now())) {
      setUiBanner({
        type: "warning",
        msg: "This result is still held or scheduled for future release.",
      });
      return;
    }

    setOpeningResultKey(itemKey);

    try {
      const safeUserKey = currentUser?.uid || "nouid";
      const testId = historyItem.test?.id || historyItem.test?.dbKey;
      const targetScore = Number(historyItem.sub?.score || 0);

      let fullTest = { ...historyItem.test, questions: [] };
      let fullSub = {
        ...historyItem.sub,
        name: currentUser?.displayName || "Student",
        roll: currentUser?.rollNo || historyItem.sub?.roll || "N/A",
        score: targetScore,
        totalMarks: Number(historyItem.test?.totalMarks || 100),
        details: historyItem.sub?.details || [],
      };

      if (testId) {
        // 1. Safely fetch / cache metadata and enforce server visibility lock
        try {
          const metaSnap = await get(ref(database, `tests_metadata/${testId}`));
          if (metaSnap.exists()) {
            const mVal = metaSnap.val();
            sessionMetaCache.set(testId, { val: mVal, fetchedAt: Date.now() });
            fullTest = { ...fullTest, ...mVal };
          }
        } catch {
          console.warn("Meta fetch skipped");
        }

        if (!isExamResultVisible(fullTest, fullSub, Date.now())) {
          setUiBanner({
            type: "warning",
            msg: "Results are not released by the examiner yet.",
          });
          return;
        }

        // 2. Find exact submission (UID / StudentKey / Roll)
        let foundDbSub = null;
        const exactStudentKey = historyItem.sub?.studentKey || safeUserKey;
        const rollKey = currentUser?.rollNo
          ? encodeURIComponent(currentUser.rollNo.trim().toLowerCase()).replace(
              /\./g,
              "_",
            )
          : null;

        const searchKeys = Array.from(
          new Set([exactStudentKey, safeUserKey, rollKey].filter(Boolean)),
        );

        for (const key of searchKeys) {
          if (foundDbSub) break;
          try {
            const subSnap = await get(
              ref(database, `test_submissions/${testId}/submissions/${key}`),
            );
            if (subSnap.exists()) {
              const cand = subSnap.val();
              if (Math.abs(Number(cand.score || 0) - targetScore) < 0.1) {
                foundDbSub = cand;
              }
            }
          } catch {
            /* ignore permission/network errors */
          }
        }

        // 3. Single Unified Recovery Call (only if questions OR submission missing — never double-calls!)
        const needsQuestionsRecovery =
          !Array.isArray(fullTest.questions) ||
          fullTest.questions.length === 0 ||
          (!fullTest.questions[0]?.options &&
            fullTest.questions[0]?.type !== "subjective");

        if (!foundDbSub || needsQuestionsRecovery) {
          try {
            const token = auth.currentUser
              ? await auth.currentUser.getIdToken(true)
              : "";
            const recRes = await fetch("/api/exam/legacy/recover", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({
                testId,
                legacyKey: historyItem.test?.dbKey || testId,
              }),
            });

            if (recRes.ok) {
              const recData = await recRes.json();
              if (recData?.testMetaPatch && typeof recData.testMetaPatch === "object") {
                fullTest = { ...fullTest, ...recData.testMetaPatch };
              }
              if (recData?.questions && Array.isArray(recData.questions)) {
                fullTest.questions = recData.questions;
              }
              if (
                !foundDbSub &&
                recData?.submissions &&
                Array.isArray(recData.submissions)
              ) {
                foundDbSub = recData.submissions.find(
                  (s) =>
                    s &&
                    (s.uid === safeUserKey || s.email === currentUser?.email) &&
                    Math.abs(Number(s.score || 0) - targetScore) < 0.1,
                );
              }
            }
          } catch (err) {
            console.warn("Recovery fetch skipped:", err);
          }
        }

        if (foundDbSub) {
          fullSub = { ...fullSub, ...foundDbSub };
          if (
            (!fullSub.details || fullSub.details.length === 0) &&
            Array.isArray(fullTest.questions) &&
            fullTest.questions.length > 0 &&
            Array.isArray(fullSub.answers)
          ) {
            fullSub.details = fullTest.questions.map((q, qIdx) => {
              const ansObj = fullSub.answers.find(
                (a) => String(a.qIndex) === String(qIdx),
              );
              const val = ansObj ? ansObj.val : "";
              return {
                q,
                ans: { val },
                status: val ? "submitted" : "skipped",
                earned: 0,
              };
            });
          }
        }

        if (
          (!fullTest.questions || fullTest.questions.length === 0) &&
          Array.isArray(fullSub.details) &&
          fullSub.details.length > 0
        ) {
          fullTest.questions = fullSub.details.map((d) => d.q).filter(Boolean);
        }
      }

      fullTest.totalMarks =
        Number(fullTest.totalMarks) || Number(fullSub.totalMarks) || 100;
      fullTest.title = fullTest.title || "Assessment";

      if (Array.isArray(fullTest.questions)) {
        fullTest.questions = fullTest.questions.map((q) => ({
          ...q,
          options: Array.isArray(q.options) ? q.options : [],
        }));
      }

      setSelectedResult({ test: fullTest, sub: fullSub, canView: true });
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    } catch (error) {
      console.error("Unbreakable Catch:", error);
      setUiBanner({
        type: "error",
        msg: "A temporary glitch occurred while opening this report. Please retry in a moment.",
      });
    } finally {
      setOpeningResultKey(null);
    }
  };

  // Auto-open deep-linked ?testId=... report or restore open report after F5 reload
  useEffect(() => {
    if (selectedResult || myHistory.length === 0) return;

    const deepLinkTestId = pendingDeepLinkTestIdRef.current;
    if (deepLinkTestId) {
      const dlMatch = myHistory.find(
        (h) =>
          String(h?.test?.id) === String(deepLinkTestId) ||
          String(h?.test?.dbKey) === String(deepLinkTestId),
      );
      if (dlMatch) {
        pendingDeepLinkTestIdRef.current = null;
        pendingRestoreKeyRef.current = null;
        if (typeof window !== "undefined") {
          window.history.replaceState(null, "", "/student-results");
        }
        if (isExamResultVisible(dlMatch.test, dlMatch.sub, Date.now())) {
          queueMicrotask(() => handleOpenReport(dlMatch, getHistoryItemKey(dlMatch)));
        }
        return;
      }
      if (!fetchingResults) {
        pendingDeepLinkTestIdRef.current = null;
      }
      return;
    }

    const targetKey = pendingRestoreKeyRef.current;
    if (!targetKey) return;
    const match = myHistory.find((h) => getHistoryItemKey(h) === targetKey);
    pendingRestoreKeyRef.current = null;
    if (match && isExamResultVisible(match.test, match.sub, Date.now())) {
      handleOpenReport(match, targetKey);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myHistory, selectedResult, fetchingResults]);

  //  PREMIUM EXAMITOP CERTIFICATE GENERATOR (XSS-Escaped, Cutoff & scoreVis Aware)
  const generateCertificate = () => {
    const { test, sub } = selectedResult;
    const pct =
      test.totalMarks > 0 ? Math.round((sub.score / test.totalMarks) * 100) : 0;
    const dateOnly = sub.time?.split(",")[0] || sub.time || "Recent";
    const cutoffRes = evaluateCutoffStatus(sub.score, test.totalMarks, test);
    const scoreHidden = test.scoreVis === "hide";

    const safeName = escapeHtmlText(sub.name || "Candidate");
    const safeTitle = escapeHtmlText(test.title || "Assessment");
    const safeCode = escapeHtmlText(test.code || "EXAMITOP");
    const safeDate = escapeHtmlText(dateOnly);
    const safeScore = escapeHtmlText(sub.score);
    const safeTotal = escapeHtmlText(test.totalMarks);
    const safePct = escapeHtmlText(pct);
    const safeVerdict = escapeHtmlText(
      cutoffRes ? cutoffRes.label : pct >= 40 ? "Qualified" : "Disqualified",
    );
    const safeSealVal = scoreHidden
      ? escapeHtmlText(
          cutoffRes ? cutoffRes.shortLabel : pct >= 40 ? "PASS" : "FAIL",
        )
      : `${safePct}%`;
    const safeSealTitle = scoreHidden ? "STATUS" : "SCORE";
    const performanceHtml = scoreHidden
      ? `Demonstrating verified qualification with outcome <span class="highlight">${safeVerdict}</span>.`
      : `Demonstrating outstanding academic performance with a score of <span class="highlight">${safeScore} / ${safeTotal}</span> (<span style="color: #185FA5; font-weight: 800; font-size: 20px;">${safePct}%</span>)${cutoffRes ? ` &mdash; <span class="highlight">${safeVerdict}</span>` : ""}.`;
    const safeDocTitle = escapeHtmlText(
      `ExamiTop_Certificate_${sub.roll || sub.name || "Student"}`,
    );

    const printHtml = `
    <html>
      <head>
        <title>${safeDocTitle}</title>
        <style>
          @page { size: A4 landscape; margin: 0; }
          html, body { margin: 0; padding: 0; width: 100%; height: 100vh; display: flex; justify-content: center; align-items: center; background: #fff; -webkit-print-color-adjust: exact; color-adjust: exact; overflow: hidden; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
          .cert-container { width: 100%; height: 100%; padding: 20px; box-sizing: border-box; }
          .cert-box { width: 100%; height: 100%; border: 12px solid #0F172A; box-sizing: border-box; text-align: center; position: relative; background: #fff; outline: 3px solid #D4AF37; outline-offset: -22px; padding: 40px; display: flex; flex-direction: column; justify-content: center; align-items: center; }
          .header { font-family: Georgia, 'Times New Roman', serif; font-size: 46px; color: #0F172A; margin-bottom: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 2px; }
          .sub { font-size: 16px; color: #B45309; margin-bottom: 30px; letter-spacing: 4px; text-transform: uppercase; font-weight: 700; }
          .text { font-family: Georgia, 'Times New Roman', serif; font-size: 20px; color: #475569; margin-bottom: 15px; font-style: italic; }
          .name { font-size: 40px; color: #0F172A; margin-bottom: 25px; font-weight: 800; border-bottom: 2px solid #D4AF37; padding-bottom: 10px; display: inline-block; min-width: 450px; }
          .desc { font-size: 18px; line-height: 1.6; color: #334155; max-width: 85%; margin: 0 auto 40px; }
          .highlight { font-weight: 700; color: #0F172A; }
          .footer { display: flex; justify-content: space-between; width: 85%; position: absolute; bottom: 40px; left: 50%; transform: translateX(-50%); }
          .signature-box { text-align: center; }
          .signature { font-family: Georgia, 'Times New Roman', serif; font-size: 22px; color: #0F172A; font-style: italic; margin-bottom: 5px; }
          .line { border-top: 2px solid #cbd5e1; width: 220px; padding-top: 8px; font-size: 13px; font-weight: 600; color: #64748b; text-transform: uppercase; letter-spacing: 1px; }
          .seal { position: absolute; bottom: 35px; left: 50%; transform: translateX(-50%); width: 120px; height: 120px; background: #fff; border-radius: 50%; display: flex; align-items: center; justify-content: center; text-align: center; border: 2px dashed #D4AF37; box-shadow: 0 0 0 6px #185FA5; color: #0F172A; font-weight: 700; font-size: 12px; flex-direction: column; }
          .seal-score { font-size: 26px; color: #185FA5; margin: 4px 0; }
        </style>
      </head>
      <body>
        <div class="cert-container">
          <div class="cert-box">
            <div class="header">Certificate of Excellence</div>
            <div class="sub">ExamiTop &bull; Verified Assessment Platform</div>
            <div class="text">This is proudly presented to</div>
            <div class="name">${safeName}</div>
            <div class="desc">
              for successfully completing the <span class="highlight">${safeTitle}</span> examination on <span class="highlight">${safeDate}</span>.<br><br>
              ${performanceHtml}
            </div>
            <div class="footer">
              <div class="signature-box">
                <div class="signature" style="font-family: monospace; font-size: 16px; color: #64748b; margin-top: 10px;">${safeCode}</div>
                <div class="line">Verification Hash</div>
              </div>
              <div class="signature-box">
                <div class="signature">ExamiTop Engine</div>
                <div class="line">Authorized System</div>
              </div>
            </div>
            <div class="seal">
              <span>${safeSealTitle}</span>
              <div class="seal-score">${safeSealVal}</div>
              <span style="font-size: 9px; letter-spacing: 1px;">EXAMITOP</span>
            </div>
          </div>
        </div>
        <script>
          window.onload = () => { setTimeout(() => { window.print(); }, 300); };
        </script>
      </body>
    </html>
    `;

    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(printHtml);
    doc.close();
    iframe.contentWindow.onafterprint = () => {
      setTimeout(() => {
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 1000);
    };
  };

  // Zero-Delay Instant Filter Changers (No 300ms opacity blink!)
  const changeStatusFilter = (newFilter) => {
    if (newFilter === filter) return;
    setFilter(newFilter);
  };

  const changeSectionFilter = (newSec) => {
    if (newSec === sectionFilter) return;
    setSectionFilter(newSec);
  };

  // Phase 5: Progressive Full-Paper Idle MathJax Pre-Warmer (0ms instant filter/sort/jump toggling)
  useEffect(() => {
    if (!selectedResult || typeof window === "undefined") return undefined;
    const rawQs = selectedResult.test?.questions || [];
    const detailQs = Array.isArray(selectedResult.sub?.details)
      ? selectedResult.sub.details
      : [];
    const total = Math.min(detailQs.length, 250);
    if (total === 0) return undefined;

    const CHUNK_SIZE = 25;
    let cancelled = false;
    let idleHandle = null;
    const activeStages = new Set();

    const scheduleNext = (fn, delayMs) => {
      if (cancelled) return;
      if (typeof window.requestIdleCallback === "function") {
        idleHandle = window.requestIdleCallback(fn, { timeout: 300 });
      } else {
        idleHandle = setTimeout(fn, delayMs);
      }
    };

    const warmBatch = async (startIdx) => {
      if (cancelled || startIdx >= total) return;
      const endIdx = Math.min(total, startIdx + CHUNK_SIZE);
      const uniqueSafeHtmls = [];
      const seen = new Set();

      for (let i = startIdx; i < endIdx; i++) {
        const d = detailQs[i];
        const masterIdx = d?.q?.index !== undefined ? d.q.index : i;
        const qObj = rawQs[masterIdx] || d?.q;
        const strs = extractQuestionMathStrings(qObj, true);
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

      if (uniqueSafeHtmls.length > 0 && window.MathJax?.typesetPromise) {
        const stageEl = document.createElement("div");
        stageEl.setAttribute("aria-hidden", "true");
        stageEl.style.cssText =
          "position:fixed;left:-99999px;top:0;width:720px;visibility:hidden;pointer-events:none;z-index:-1;";

        const slots = uniqueSafeHtmls.map((safeStr) => {
          const node = document.createElement("div");
          node.innerHTML = safeStr;
          stageEl.appendChild(node);
          return { safeStr, node };
        });
        document.body.appendChild(stageEl);
        activeStages.add(stageEl);

        try {
          await window.MathJax.typesetPromise([stageEl]);
          if (!cancelled) {
            for (let k = 0; k < slots.length; k++) {
              setCachedMathHtml(slots[k].safeStr, slots[k].node.innerHTML);
            }
          }
        } catch {
          // Silent background warmup fallback
        } finally {
          try {
            window.MathJax?.typesetClear?.([stageEl]);
          } catch {
            // Ignore MathJax cleanup warning
          }
          if (stageEl.parentNode) {
            stageEl.parentNode.removeChild(stageEl);
          }
          activeStages.delete(stageEl);
        }
      }

      if (!cancelled && endIdx < total) {
        scheduleNext(() => warmBatch(endIdx), 80);
      }
    };

    scheduleNext(() => warmBatch(0), 40);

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
      activeStages.forEach((stageEl) => {
        if (stageEl?.parentNode) {
          stageEl.parentNode.removeChild(stageEl);
        }
      });
      activeStages.clear();
    };
  }, [selectedResult]);

  const resultAnalytics = useMemo(
    () =>
      selectedResult
        ? computeResultAnalytics(selectedResult.test, selectedResult.sub)
        : null,
    [selectedResult],
  );

  // Signature Porcelain Skeleton Loader
  if (authLoading || fetchingResults) {
    return (
      <div className="min-h-screen w-full bg-[#EAEFF5] py-6 sm:py-8">
        <div className="w-full max-w-[1440px] mx-auto px-3.5 sm:px-6 lg:px-8 space-y-5">
          <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-3xl p-6 space-y-3 animate-pulse">
            <div className="h-6 w-56 bg-[#E2E8F0] rounded-lg"></div>
            <div className="h-4 w-80 max-w-full bg-[#EFF3F8] rounded-md"></div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-2xl p-5 space-y-3 animate-pulse"
              >
                <div className="flex justify-between">
                  <div className="h-5 w-24 bg-[#E8F1FA] rounded-md"></div>
                  <div className="h-5 w-20 bg-[#EFF3F8] rounded-full"></div>
                </div>
                <div className="h-5 w-4/5 bg-[#E2E8F0] rounded-md"></div>
                <div className="h-12 w-full bg-[#EFF3F8] rounded-xl"></div>
                <div className="h-10 w-full bg-[#E8F1FA] rounded-xl"></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="min-h-screen w-full bg-[#EAEFF5] flex items-center justify-center px-4">
        <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-3xl p-8 sm:p-10 text-center max-w-md w-full shadow-[0_14px_40px_-12px_rgba(15,23,42,0.1)]">
          <div className="w-14 h-14 rounded-2xl bg-[#E8F1FA] border border-[#B6D2EE] text-[#185FA5] flex items-center justify-center text-2xl mx-auto mb-4">
            <i className="ti ti-lock"></i>
          </div>
          <h2 className="text-lg font-black text-slate-900 mb-1.5">
            Sign In to Access Results
          </h2>
          <p className="text-xs text-slate-600 font-medium mb-6 leading-relaxed">
            Your verified scorecards, ranks, and official answer keys are linked to your candidate account.
          </p>
          <button
            type="button"
            onClick={() => router.push("/")}
            className="w-full py-3 rounded-xl bg-[#185FA5] hover:bg-[#144E8A] text-white font-black text-sm transition-all active:scale-[0.98] cursor-pointer"
          >
            Go to Login
          </button>
        </div>
      </div>
    );
  }

  // VIEW 1: SIGNATURE OCEAN-BLUE & PORCELAIN RESULTS VAULT
  if (!selectedResult) {
    return (
      <ResultsVaultView
        myHistory={myHistory}
        vaultSummary={vaultSummary}
        nowTick={nowTick}
        uiBanner={uiBanner}
        searchQuery={searchQuery}
        statusFilter={statusFilter}
        selectedSubject={selectedSubject}
        sortBy={sortBy}
        openCardKey={openCardKey}
        openingResultKey={openingResultKey}
        onDismissBanner={() => setUiBanner(null)}
        onSearchChange={setSearchQuery}
        onStatusFilterChange={setStatusFilter}
        onSubjectChange={setSelectedSubject}
        onSortChange={setSortBy}
        onToggleCard={setOpenCardKey}
        onOpenReport={handleOpenReport}
        onResetFilters={() => {
          setSearchQuery("");
          setStatusFilter("all");
          setSelectedSubject("all");
        }}
        onGoDashboard={() => router.push("/student-dashboard")}
        onGoExamArena={() => router.push("/student?arena=1")}
      />
    );
  }

  // VIEW 2: SIGNATURE OCEAN-BLUE & PORCELAIN DETAILED SCORECARD
  const { test: rawTest, sub } = selectedResult;
  const test = {
    ...rawTest,
    totalMarks: rawTest.totalMarks || sub.totalMarks || 100,
  };

  return (
    <ResultDetailView
      key={sub.id || test.code || "result"}
      test={test}
      sub={sub}
      analytics={resultAnalytics || computeResultAnalytics(test, sub)}
      leaderboardData={leaderboardData}
      filter={filter}
      sectionFilter={sectionFilter}
      showScrollTop={showScrollTop}
      uiBanner={uiBanner}
      onDismissBanner={() => setUiBanner(null)}
      onBack={() => {
        setSelectedResult(null);
        setFilter("all");
        setSectionFilter("all_sections");
      }}
      onChangeFilter={changeStatusFilter}
      onChangeSectionFilter={changeSectionFilter}
      onGenerateCertificate={generateCertificate}
      onScrollTop={scrollToTop}
      formatQTime={formatQTime}
    />
  );
}
