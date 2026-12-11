// src/app/arena/page.js
"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "../../context/AuthContext";
import Link from "next/link";
import { AnimatePresence } from "framer-motion";
import { authFetchJson } from "../../lib/authFetch";
import { readRouteUiState, writeRouteUiState } from "../../lib/silentCache";
import {
  ALLOWED_ARENA_EXAMS,
  EXAM_SUBJECT_MAP,
  normalizeArenaProfile,
  computeArenaRank,
} from "../../lib/arenaEngine";
import ArenaCosmicShell from "../../components/arena/ArenaCosmicShell";
import ArenaModeDock from "../../components/arena/ArenaModeDock";
import ArenaAiForgePanel from "../../components/arena/ArenaAiForgePanel";
import ArenaBlitzPanel from "../../components/arena/ArenaBlitzPanel";
import ArenaSprintPanel from "../../components/arena/ArenaSprintPanel";
import ArenaVaultDrawer from "../../components/arena/ArenaVaultDrawer";

const VALID_TABS = new Set(["gemini", "general", "sprint"]);

export default function PracticeArena() {
  const { currentUser, loading } = useAuth();

  const [activeTab, setActiveTab] = useState("gemini"); // 'gemini' | 'general' | 'sprint'
  const [vaultOpen, setVaultOpen] = useState(false);

  // Server-authoritative progression & saved bookmarks
  const [profile, setProfile] = useState(() => normalizeArenaProfile(null));
  const [rankInfo, setRankInfo] = useState(() => computeArenaRank(0));
  const [bookmarks, setBookmarks] = useState([]);
  const [xpBanner, setXpBanner] = useState(null);
  const [xpBurstKey, setXpBurstKey] = useState(0);

  // Blitz Deck state
  const [blitzCategory, setBlitzCategory] = useState("any");
  const [blitzDifficulty, setBlitzDifficulty] = useState("any");
  const [blitzQueue, setBlitzQueue] = useState([]);
  const [genQ, setGenQ] = useState(null);
  const [genLoading, setGenLoading] = useState(false);
  const [genSubmitting, setGenSubmitting] = useState(false);
  const [genError, setGenError] = useState("");
  const [genSelectedIdx, setGenSelectedIdx] = useState(null);
  const [genResult, setGenResult] = useState(null);

  // AI Crucible state
  const [gemExam, setGemExam] = useState("JEE Mains");
  const [gemSubject, setGemSubject] = useState("Physics");
  const [gemDifficulty, setGemDifficulty] = useState("standard");
  const [gemChapter, setGemChapter] = useState("");
  const [gemQ, setGemQ] = useState(null);
  const [gemLoading, setGemLoading] = useState(false);
  const [gemSubmitting, setGemSubmitting] = useState(false);
  const [gemError, setGemError] = useState("");
  const [gemSelectedIdx, setGemSelectedIdx] = useState(null);
  const [gemResult, setGemResult] = useState(null);
  const [craftStep, setCraftStep] = useState(0);

  const arenaUiHydratedRef = useRef(false);
  const blitzAbortRef = useRef(null);
  const blitzToppingUpRef = useRef(false);
  const geminiAbortRef = useRef(null);
  const xpTimerRef = useRef(null);
  const arenaKeyCtxRef = useRef(null);

  const flashXpGain = useCallback((xpAwarded) => {
    if (!xpAwarded || xpAwarded <= 0) return;
    clearTimeout(xpTimerRef.current);
    setXpBanner(xpAwarded);
    setXpBurstKey((k) => k + 1);
    xpTimerRef.current = setTimeout(() => {
      setXpBanner(null);
    }, 1600);
  }, []);

  const syncProfileAndRank = useCallback((nextProf, nextRank) => {
    if (nextProf) {
      const safeProf = normalizeArenaProfile(nextProf);
      setProfile(safeProf);
      setRankInfo(nextRank || computeArenaRank(safeProf.xp));
    } else if (nextRank) {
      setRankInfo(nextRank);
    }
  }, []);

  useEffect(() => {
    return () => {
      clearTimeout(xpTimerRef.current);
      blitzAbortRef.current?.abort();
      geminiAbortRef.current?.abort();
    };
  }, []);

  // Load server-authoritative Arena progression & bookmarks
  useEffect(() => {
    if (!currentUser?.uid) return undefined;
    let cancelled = false;
    const controller = new AbortController();

    authFetchJson(
      "/api/arena/progress",
      { action: "get" },
      { signal: controller.signal },
    )
      .then(({ res, data }) => {
        if (cancelled || !res.ok || !data?.success) return;
        syncProfileAndRank(data.profile, data.rank);
        if (Array.isArray(data.bookmarks)) {
          setBookmarks(data.bookmarks);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [currentUser?.uid, syncProfileAndRank]);

  // Hydrate route UI selections cleanly
  useEffect(() => {
    Promise.resolve().then(() => {
      const saved = readRouteUiState("practice_arena");
      if (saved) {
        if (VALID_TABS.has(saved.activeTab)) setActiveTab(saved.activeTab);
        if (saved.gemExam && ALLOWED_ARENA_EXAMS.includes(saved.gemExam)) {
          setGemExam(saved.gemExam);
        }
        if (saved.gemSubject) setGemSubject(saved.gemSubject);
        if (typeof saved.gemChapter === "string") setGemChapter(saved.gemChapter);
      }
      arenaUiHydratedRef.current = true;
    });
  }, []);

  useEffect(() => {
    if (!arenaUiHydratedRef.current) return;
    writeRouteUiState("practice_arena", {
      activeTab,
      gemExam,
      gemSubject,
      gemChapter,
    });
  }, [activeTab, gemExam, gemSubject, gemChapter]);

  // AI Crafting stepper animation
  useEffect(() => {
    if (!gemLoading) return undefined;
    const interval = setInterval(() => {
      setCraftStep((prev) => (prev + 1) % 3);
    }, 1400);
    return () => clearInterval(interval);
  }, [gemLoading]);

  // BLITZ DECK HANDLERS + Background Seamless Auto-Refill
  const topUpBlitzQueue = useCallback(async (cat, diff) => {
    if (blitzToppingUpRef.current) return;
    blitzToppingUpRef.current = true;
    try {
      const { res, data } = await authFetchJson("/api/arena/blitz", {
        mode: "blitz",
        amount: 5,
        category: cat,
        difficulty: diff,
      });
      if (res.ok && data?.success && Array.isArray(data.questions)) {
        setBlitzQueue((prev) => [...prev, ...data.questions]);
      }
    } catch {
      // Safe non-fatal prefetch
    } finally {
      blitzToppingUpRef.current = false;
    }
  }, []);

  const drawBlitzWithFilters = async (cat, diff) => {
    if (genLoading) return;
    setGenError("");
    setGenSelectedIdx(null);
    setGenResult(null);

    if (blitzQueue.length > 0 && cat === blitzCategory && diff === blitzDifficulty) {
      const [nextQ, ...rest] = blitzQueue;
      setGenQ(nextQ);
      setBlitzQueue(rest);
      if (rest.length <= 1) {
        topUpBlitzQueue(cat, diff);
      }
      return;
    }

    blitzAbortRef.current?.abort();
    const controller = new AbortController();
    blitzAbortRef.current = controller;

    setGenLoading(true);
    setGenQ(null);

    try {
      const { res, data } = await authFetchJson(
        "/api/arena/blitz",
        { mode: "blitz", amount: 5, category: cat, difficulty: diff },
        { signal: controller.signal },
      );

      if (!res.ok || !data?.success || !Array.isArray(data.questions) || data.questions.length === 0) {
        throw new Error(data?.error || "Unable to load Blitz challenge.");
      }

      const [firstQ, ...remaining] = data.questions;
      setGenQ(firstQ);
      setBlitzQueue(remaining);
    } catch (err) {
      if (err?.name === "AbortError") return;
      setGenError(err?.message || "Blitz deck connection failed. Please retry.");
    } finally {
      if (blitzAbortRef.current === controller) {
        setGenLoading(false);
      }
    }
  };

  const handleSelectBlitzCategory = (nextCat) => {
    setBlitzCategory(nextCat);
    setBlitzQueue([]);
    setGenQ(null);
    setGenSelectedIdx(null);
    setGenResult(null);
    setGenError("");
  };

  const handleSelectBlitzDifficulty = (nextDiff) => {
    setBlitzDifficulty(nextDiff);
    setBlitzQueue([]);
    setGenQ(null);
    setGenSelectedIdx(null);
    setGenResult(null);
    setGenError("");
  };

  const handleBlitzAnswer = async (idx) => {
    if (genSelectedIdx !== null || genSubmitting || !genQ?.challengeToken) return;
    setGenSelectedIdx(idx);
    setGenSubmitting(true);

    try {
      const { res, data } = await authFetchJson("/api/arena/submit", {
        challengeToken: genQ.challengeToken,
        selectedIndex: idx,
      });

      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Verification failed.");
      }

      setGenResult({
        isCorrect: data.isCorrect,
        correctIndex: data.correctIndex,
        solution: data.solution,
        xpAwarded: data.xpAwarded,
      });

      syncProfileAndRank(data.profile, data.rank);
      flashXpGain(data.xpAwarded);
    } catch (err) {
      setGenError(err?.message || "Could not verify submission.");
      setGenSelectedIdx(null);
    } finally {
      setGenSubmitting(false);
    }
  };

  // AI CRUCIBLE HANDLERS
  const handleExamChange = (e) => {
    const ex = e.target.value;
    setGemExam(ex);
    const allowedSubjects = EXAM_SUBJECT_MAP[ex] || ["Physics"];
    if (!allowedSubjects.includes(gemSubject)) {
      setGemSubject(allowedSubjects[0]);
    }
  };

  const fetchAIQuestion = async () => {
    if (!gemChapter.trim()) {
      setGemError("Please enter a specific chapter or topic to forge a challenge!");
      return;
    }

    geminiAbortRef.current?.abort();
    const controller = new AbortController();
    geminiAbortRef.current = controller;

    setCraftStep(0);
    setGemLoading(true);
    setGemError("");
    setGemQ(null);
    setGemSelectedIdx(null);
    setGemResult(null);

    try {
      const { res, data } = await authFetchJson(
        "/api/gemini",
        {
          examTarget: gemExam,
          subject: gemSubject,
          difficulty: gemDifficulty,
          chapter: gemChapter.trim(),
        },
        { signal: controller.signal },
      );

      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "AI Crucible failed to generate challenge.");
      }

      setGemQ(data);
    } catch (err) {
      if (err?.name === "AbortError") return;
      setGemError(err?.message || "Error generating AI question. Please retry.");
    } finally {
      if (geminiAbortRef.current === controller) {
        setGemLoading(false);
      }
    }
  };

  const handleGemAns = async (idx) => {
    if (gemSelectedIdx !== null || gemSubmitting || !gemQ?.challengeToken) return;
    setGemSelectedIdx(idx);
    setGemSubmitting(true);

    try {
      const { res, data } = await authFetchJson("/api/arena/submit", {
        challengeToken: gemQ.challengeToken,
        selectedIndex: idx,
      });

      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Failed to verify challenge.");
      }

      setGemResult({
        isCorrect: data.isCorrect,
        correctIndex: data.correctIndex,
        solution: data.solution,
        xpAwarded: data.xpAwarded,
      });

      syncProfileAndRank(data.profile, data.rank);
      flashXpGain(data.xpAwarded);
    } catch (err) {
      setGemError(err?.message || "Could not verify submission.");
      setGemSelectedIdx(null);
    } finally {
      setGemSubmitting(false);
    }
  };

  // BOOKMARK VAULT HANDLERS
  const isCurrentAiBookmarked = Boolean(
    gemQ?.challengeId && bookmarks.some((b) => b.id === gemQ.challengeId),
  );

  const handleBookmarkCurrentAi = async () => {
    if (!gemQ || !gemResult || isCurrentAiBookmarked) return;
    try {
      const { res, data } = await authFetchJson("/api/arena/progress", {
        action: "bookmark_add",
        bookmark: {
          id: gemQ.challengeId,
          examTarget: gemQ.examTarget,
          subject: gemQ.subject,
          chapter: gemQ.chapter,
          question: gemQ.question,
          options: gemQ.options,
          correctIndex: gemResult.correctIndex,
          solution: gemResult.solution,
        },
      });
      if (res.ok && data?.success && Array.isArray(data.bookmarks)) {
        setBookmarks(data.bookmarks);
      }
    } catch {
      // Non-blocking
    }
  };

  const handleRemoveBookmark = async (bookmarkId) => {
    try {
      const { res, data } = await authFetchJson("/api/arena/progress", {
        action: "bookmark_remove",
        bookmarkId,
      });
      if (res.ok && data?.success && Array.isArray(data.bookmarks)) {
        setBookmarks(data.bookmarks);
      }
    } catch {
      // Non-blocking
    }
  };

  // Phase 3 Desktop Keyboard Combat Shortcuts (1-4 / A-D / Enter / N / B)
  useEffect(() => {
    arenaKeyCtxRef.current = {
      vaultOpen,
      activeTab,
      genQ,
      genLoading,
      genSelectedIdx,
      genResult,
      blitzCategory,
      blitzDifficulty,
      gemQ,
      gemLoading,
      gemSelectedIdx,
      gemResult,
      handleBlitzAnswer,
      drawBlitzWithFilters,
      handleGemAns,
      fetchAIQuestion,
      handleBookmarkCurrentAi,
    };
  });

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) {
        return;
      }

      const ctx = arenaKeyCtxRef.current;
      if (!ctx || ctx.vaultOpen) return;

      const key = String(e.key || "").toLowerCase();
      const idxMap = { "1": 0, "2": 1, "3": 2, "4": 3, a: 0, b: 1, c: 2, d: 3 };

      if (ctx.activeTab === "general") {
        if (idxMap[key] !== undefined && ctx.genQ && !ctx.genLoading && ctx.genSelectedIdx === null) {
          e.preventDefault();
          ctx.handleBlitzAnswer(idxMap[key]);
        } else if ((key === "enter" || key === "n") && !ctx.genLoading && (!ctx.genQ || ctx.genResult !== null)) {
          e.preventDefault();
          ctx.drawBlitzWithFilters(ctx.blitzCategory, ctx.blitzDifficulty);
        }
      } else if (ctx.activeTab === "gemini") {
        if (idxMap[key] !== undefined && ctx.gemQ && !ctx.gemLoading && ctx.gemSelectedIdx === null) {
          e.preventDefault();
          ctx.handleGemAns(idxMap[key]);
        } else if ((key === "enter" || key === "n") && ctx.gemQ && !ctx.gemLoading && ctx.gemResult !== null) {
          e.preventDefault();
          ctx.fetchAIQuestion();
        } else if (key === "b" && ctx.gemQ && ctx.gemResult !== null) {
          e.preventDefault();
          ctx.handleBookmarkCurrentAi();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (loading) {
    return (
      <div className="w-full min-h-screen bg-[#060A16] flex flex-col items-center justify-center p-4">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-emerald-500 to-cyan-500 flex items-center justify-center text-slate-950 shadow-2xl mb-4 animate-pulse">
          <i className="ti ti-swords text-2xl"></i>
        </div>
        <p className="text-slate-200 font-black text-xs sm:text-sm tracking-widest uppercase">
          Initializing Orbital Arena...
        </p>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="w-full min-h-screen bg-[#060A16] text-slate-100 flex flex-col items-center justify-center text-center px-4 py-12">
        <div className="w-20 h-20 bg-rose-500/15 border border-rose-400/30 text-rose-300 rounded-3xl flex items-center justify-center mb-6 shadow-2xl">
          <i className="ti ti-shield-lock text-4xl"></i>
        </div>
        <h2 className="text-2xl sm:text-3xl font-black text-white mb-2 tracking-tight">
          Orbital Arena Locked
        </h2>
        <p className="text-slate-400 font-medium max-w-md mb-8 text-sm sm:text-base leading-relaxed">
          Sign in with your student or educator account to unlock verified AI mocks,
          0ms Blitz Trivia, and the 60s Speed Sprint.
        </p>
        <Link
          href="/login"
          className="px-8 py-3.5 bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-black text-sm rounded-2xl shadow-lg transition-all active:scale-95 flex items-center gap-2"
        >
          <i className="ti ti-login text-lg"></i>
          Enter ExamiTop Portal
        </Link>
      </div>
    );
  }

  return (
    <ArenaCosmicShell
      profile={profile}
      rankInfo={rankInfo}
      xpBanner={xpBanner}
      xpBurstKey={xpBurstKey}
      bookmarksCount={bookmarks.length}
      onOpenVault={() => setVaultOpen(true)}
    >
      <ArenaModeDock
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        bookmarksCount={bookmarks.length}
        onOpenVault={() => setVaultOpen(true)}
      />

      <AnimatePresence mode="wait">
        {activeTab === "gemini" && (
          <ArenaAiForgePanel
            gemExam={gemExam}
            gemSubject={gemSubject}
            gemDifficulty={gemDifficulty}
            gemChapter={gemChapter}
            gemQ={gemQ}
            gemLoading={gemLoading}
            gemSubmitting={gemSubmitting}
            gemError={gemError}
            gemSelectedIdx={gemSelectedIdx}
            gemResult={gemResult}
            craftStep={craftStep}
            isBookmarked={isCurrentAiBookmarked}
            onExamChange={handleExamChange}
            onSubjectChange={setGemSubject}
            onDifficultyChange={setGemDifficulty}
            onChapterChange={(val) => {
              setGemChapter(val);
              if (gemError) setGemError("");
            }}
            onForge={fetchAIQuestion}
            onAnswer={handleGemAns}
            onBookmark={handleBookmarkCurrentAi}
            onNextProblem={() => {
              setGemQ(null);
              setGemSelectedIdx(null);
              setGemResult(null);
            }}
          />
        )}

        {activeTab === "general" && (
          <ArenaBlitzPanel
            category={blitzCategory}
            difficulty={blitzDifficulty}
            blitzQueueCount={blitzQueue.length}
            genQ={genQ}
            genLoading={genLoading}
            genSubmitting={genSubmitting}
            genError={genError}
            genSelectedIdx={genSelectedIdx}
            genResult={genResult}
            onSelectCategory={handleSelectBlitzCategory}
            onSelectDifficulty={handleSelectBlitzDifficulty}
            onDrawNext={() => drawBlitzWithFilters(blitzCategory, blitzDifficulty)}
            onAnswer={handleBlitzAnswer}
          />
        )}

        {activeTab === "sprint" && (
          <ArenaSprintPanel
            sprintBestScore={profile.sprintBestScore}
            shortcutsDisabled={vaultOpen}
            onSyncProfileAndRank={syncProfileAndRank}
            onFlashXp={flashXpGain}
          />
        )}
      </AnimatePresence>

      <ArenaVaultDrawer
        open={vaultOpen}
        profile={profile}
        rankInfo={rankInfo}
        bookmarks={bookmarks}
        onRemoveBookmark={handleRemoveBookmark}
        onClose={() => setVaultOpen(false)}
      />
    </ArenaCosmicShell>
  );
}
