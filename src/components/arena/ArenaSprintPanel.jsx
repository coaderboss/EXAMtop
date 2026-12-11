// src/components/arena/ArenaSprintPanel.jsx
"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { authFetchJson } from "../../lib/authFetch";
import { computeSprintDebrief } from "../../lib/arenaEngine";

const SPRINT_DURATION_SEC = 60;

export default function ArenaSprintPanel({
  sprintBestScore = 0,
  shortcutsDisabled = false,
  onSyncProfileAndRank,
  onFlashXp,
}) {
  const [phase, setPhase] = useState("lobby"); // 'lobby' | 'loading' | 'active' | 'debrief'
  const [difficulty, setDifficulty] = useState("any");
  const [secondsLeft, setSecondsLeft] = useState(SPRINT_DURATION_SEC);
  const [currentQ, setCurrentQ] = useState(null);
  const [surgeNotice, setSurgeNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [verifyingRemaining, setVerifyingRemaining] = useState(false);

  // Sprint Run Counters (updated live as background queue settles)
  const [answered, setAnswered] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [runStreak, setRunStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [xpEarned, setXpEarned] = useState(0);
  const [tapPulse, setTapPulse] = useState(null); // brief index flash before 110ms slide

  const queueRef = useRef([]);
  const deadlineRef = useRef(0);
  const intervalRef = useRef(null);
  const advanceTimerRef = useRef(null);
  const surgeTimerRef = useRef(null);
  const abortRef = useRef(null);
  const fetchingMoreRef = useRef(false);
  const pendingSubmitsRef = useRef([]);
  const drainingRef = useRef(false);
  const phaseRef = useRef("lobby");
  const runStatsRef = useRef({ correct: 0, streak: 0 });
  const sprintKeyRef = useRef(null);

  const stopAllTimers = useCallback(() => {
    clearInterval(intervalRef.current);
    clearTimeout(advanceTimerRef.current);
    clearTimeout(surgeTimerRef.current);
    abortRef.current?.abort();
  }, []);

  useEffect(() => {
    return () => stopAllTimers();
  }, [stopAllTimers]);

  const topUpSprintQueue = useCallback(async (chosenDiff) => {
    if (fetchingMoreRef.current) return;
    fetchingMoreRef.current = true;
    try {
      const { res, data } = await authFetchJson("/api/arena/blitz", {
        mode: "sprint",
        difficulty: chosenDiff,
      });
      if (res.ok && data?.success && Array.isArray(data.questions)) {
        queueRef.current = [...queueRef.current, ...data.questions];
      }
    } catch {
      // Safe non-fatal top-up retry
    } finally {
      fetchingMoreRef.current = false;
    }
  }, []);

  const recordCompletedSprint = useCallback(
    async (scoreToSave) => {
      if (scoreToSave <= 0) return;
      try {
        const { res, data } = await authFetchJson("/api/arena/progress", {
          action: "record_sprint",
          sprintScore: scoreToSave,
        });
        if (res.ok && data?.success) {
          onSyncProfileAndRank(data.profile, data.rank);
        }
      } catch {
        // Ignore non-critical record failure
      }
    },
    [onSyncProfileAndRank],
  );

  // Serial background verifier so RTDB transactions never collide while UI moves at 0ms lag
  const drainBackgroundSubmits = useCallback(async () => {
    if (drainingRef.current) return;
    drainingRef.current = true;

    try {
      while (pendingSubmitsRef.current.length > 0) {
        const item = pendingSubmitsRef.current.shift();
        if (!item) continue;

        try {
          const { res, data } = await authFetchJson("/api/arena/submit", {
            challengeToken: item.challengeToken,
            selectedIndex: item.selectedIndex,
          });

          if (res.ok && data?.success) {
            const hit = Boolean(data.isCorrect);
            if (hit) {
              runStatsRef.current.correct += 1;
              runStatsRef.current.streak += 1;
              const nextStreak = runStatsRef.current.streak;
              setCorrect((c) => c + 1);
              setRunStreak(nextStreak);
              setMaxStreak((m) => Math.max(m, nextStreak));
              setXpEarned((x) => x + (Number(data.xpAwarded) || 0));
              onFlashXp(data.xpAwarded);

              if (phaseRef.current === "active" && nextStreak % 3 === 0) {
                deadlineRef.current += 3000;
                clearTimeout(surgeTimerRef.current);
                setSurgeNotice(true);
                surgeTimerRef.current = setTimeout(() => setSurgeNotice(false), 1200);
              }
            } else {
              runStatsRef.current.streak = 0;
              setRunStreak(0);
            }

            if (data.profile || data.rank) {
              onSyncProfileAndRank(data.profile, data.rank);
            }
          }
        } catch {
          // Ignore single transient network hiccup so remaining queue finishes cleanly
        }
      }
    } finally {
      drainingRef.current = false;
      setVerifyingRemaining(false);
    }
  }, [onFlashXp, onSyncProfileAndRank]);

  const endSprintRun = useCallback(async () => {
    clearInterval(intervalRef.current);
    clearTimeout(advanceTimerRef.current);
    phaseRef.current = "debrief";
    setPhase("debrief");

    if (pendingSubmitsRef.current.length > 0 || drainingRef.current) {
      setVerifyingRemaining(true);
      await drainBackgroundSubmits();
    }
    recordCompletedSprint(runStatsRef.current.correct);
  }, [drainBackgroundSubmits, recordCompletedSprint]);

  const launchSprint = async () => {
    stopAllTimers();
    pendingSubmitsRef.current = [];
    setErrorMsg("");
    phaseRef.current = "loading";
    setPhase("loading");
    setAnswered(0);
    setCorrect(0);
    setRunStreak(0);
    setMaxStreak(0);
    setXpEarned(0);
    setTapPulse(null);
    setSurgeNotice(false);
    setVerifyingRemaining(false);
    runStatsRef.current = { correct: 0, streak: 0 };

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const { res, data } = await authFetchJson(
        "/api/arena/blitz",
        { mode: "sprint", difficulty },
        { signal: controller.signal },
      );

      if (!res.ok || !data?.success || !Array.isArray(data.questions) || data.questions.length === 0) {
        throw new Error(data?.error || "Unable to launch 60s Sprint deck.");
      }

      const [firstQ, ...rest] = data.questions;
      queueRef.current = rest;
      setCurrentQ(firstQ);
      setSecondsLeft(SPRINT_DURATION_SEC);
      deadlineRef.current = Date.now() + SPRINT_DURATION_SEC * 1000;
      phaseRef.current = "active";
      setPhase("active");

      intervalRef.current = setInterval(() => {
        const remaining = Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000));
        setSecondsLeft(remaining);
        if (remaining <= 0) {
          endSprintRun();
        }
      }, 250);
    } catch (err) {
      if (err?.name === "AbortError") return;
      setErrorMsg(err?.message || "Failed to start Speed Sprint.");
      phaseRef.current = "lobby";
      setPhase("lobby");
    }
  };

  const handleSprintAnswer = (idx) => {
    if (phaseRef.current !== "active" || tapPulse !== null || !currentQ?.challengeToken) {
      return;
    }

    setTapPulse(idx);
    setAnswered((a) => a + 1);

    // Enqueue encrypted token for instant non-blocking background verification
    pendingSubmitsRef.current.push({
      challengeToken: currentQ.challengeToken,
      selectedIndex: idx,
    });
    drainBackgroundSubmits();

    // Advance in 110ms for razor-sharp arcade speed (0ms network wait!)
    clearTimeout(advanceTimerRef.current);
    advanceTimerRef.current = setTimeout(() => {
      setTapPulse(null);
      const list = queueRef.current;
      if (list.length === 0) {
        topUpSprintQueue(difficulty);
        return;
      }
      const [nextQ, ...rest] = list;
      queueRef.current = rest;
      setCurrentQ(nextQ);
      if (rest.length <= 4) {
        topUpSprintQueue(difficulty);
      }
    }, 110);
  };

  useEffect(() => {
    sprintKeyRef.current = {
      disabled: shortcutsDisabled,
      phase,
      hasQ: Boolean(currentQ),
      handleSprintAnswer,
    };
  });

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) {
        return;
      }
      const ctx = sprintKeyRef.current;
      if (!ctx || ctx.disabled || ctx.phase !== "active" || !ctx.hasQ) return;

      const key = String(e.key || "").toLowerCase();
      const idxMap = { "1": 0, "2": 1, "3": 2, "4": 3, a: 0, b: 1, c: 2, d: 3 };
      if (idxMap[key] !== undefined) {
        e.preventDefault();
        ctx.handleSprintAnswer(idxMap[key]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const ringRadius = 22;
  const ringCirc = 2 * Math.PI * ringRadius;
  const timerRatio = Math.min(1, Math.max(0, secondsLeft / SPRINT_DURATION_SEC));
  const timerOffset = ringCirc * (1 - timerRatio);
  const isDangerTime = secondsLeft <= 10;

  const debrief = computeSprintDebrief({
    answered,
    correct,
    maxStreak,
    xpEarned,
    durationSec: SPRINT_DURATION_SEC,
  });

  return (
    <motion.section
      key="sprint-mode"
      initial={{ opacity: 0, y: 14, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -12, scale: 0.99 }}
      transition={{ type: "spring", stiffness: 300, damping: 26 }}
      className="p-[1.5px] rounded-[28px] bg-gradient-to-br from-amber-400/80 via-orange-500/60 to-rose-500/80 shadow-2xl"
    >
      <div className="w-full rounded-[26px] bg-white/[0.98] text-slate-900 p-4 sm:p-7">
        <AnimatePresence mode="wait">
          {phase === "lobby" && (
            <motion.div
              key="sprint-lobby"
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              className="text-center py-6 sm:py-10 max-w-lg mx-auto"
            >
              <motion.div
                animate={{ scale: [1, 1.07, 1], rotate: [0, -3, 3, 0] }}
                transition={{ duration: 2.4, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" }}
                className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-amber-50 to-rose-50 border border-amber-200 text-amber-600 flex items-center justify-center text-3xl mx-auto mb-4 shadow-sm"
              >
                <i className="ti ti-flame"></i>
              </motion.div>
              <h2 className="text-xl sm:text-3xl font-black text-slate-900 mb-2 tracking-tight">
                60s Hyper Speed Sprint
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 font-medium leading-relaxed mb-5">
                Zero-lag pipelined rapid deck. Every 3rd consecutive verified hit
                triggers <strong className="text-amber-600">+3s Time Surge</strong>{" "}
                while combo multipliers climb up to 3x XP.
              </p>

              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900 mb-5">
                <i className="ti ti-trophy text-amber-500"></i>
                <span>Sprint Record:</span>
                <strong className="font-black">{sprintBestScore} hits</strong>
              </div>

              <div className="flex items-center justify-center gap-1.5 mb-5 flex-wrap">
                {[
                  { id: "any", label: "Any Speed" },
                  { id: "easy", label: "Warmup" },
                  { id: "medium", label: "Standard" },
                  { id: "hard", label: "Hard" },
                ].map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDifficulty(d.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      difficulty === d.id
                        ? "bg-amber-600 text-white border-amber-600 font-black shadow-sm"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>

              {errorMsg && (
                <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {errorMsg}
                </div>
              )}

              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                onClick={launchSprint}
                className="w-full sm:w-auto min-h-[48px] px-8 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:from-amber-400 hover:to-rose-400 text-white font-black text-sm shadow-lg inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <i className="ti ti-rocket text-lg"></i>
                <span>Launch 60s Sprint</span>
              </motion.button>
            </motion.div>
          )}

          {phase === "loading" && (
            <motion.div
              key="sprint-loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="py-12 text-center"
            >
              <div className="w-12 h-12 rounded-2xl border-2 border-amber-500 border-t-transparent animate-spin mx-auto mb-4"></div>
              <p className="text-xs sm:text-sm font-black text-amber-700 uppercase tracking-wider">
                Arming 10-Card Hyper Buffer...
              </p>
            </motion.div>
          )}

          {phase === "active" && currentQ && (
            <motion.div
              key="sprint-active"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="max-w-2xl mx-auto"
            >
              {/* Sprint Live HUD + End Button */}
              <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
                    <svg className="w-14 h-14 -rotate-90" viewBox="0 0 52 52">
                      <circle
                        cx="26"
                        cy="26"
                        r={ringRadius}
                        fill="none"
                        stroke="#E2E8F0"
                        strokeWidth="4"
                      />
                      <circle
                        cx="26"
                        cy="26"
                        r={ringRadius}
                        fill="none"
                        stroke={isDangerTime ? "#E11D48" : "#F59E0B"}
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeDasharray={ringCirc}
                        strokeDashoffset={timerOffset}
                        className="transition-all duration-200"
                      />
                    </svg>
                    <span
                      className={`absolute inset-0 flex items-center justify-center text-sm font-black tabular-nums ${
                        isDangerTime ? "text-rose-600 animate-pulse" : "text-slate-900"
                      }`}
                    >
                      {secondsLeft}s
                    </span>
                  </div>

                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-slate-900">
                        {correct} Hits
                      </span>
                      <span className="text-[11px] font-bold text-slate-400">
                        / {answered} Answered
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-black">
                        🔥 {runStreak}
                      </span>
                    </div>
                    <div className="text-[11px] font-bold text-emerald-600">
                      +{xpEarned} Verified XP
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <AnimatePresence>
                    {surgeNotice && (
                      <motion.span
                        initial={{ scale: 0.7, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.9, opacity: 0 }}
                        className="px-3 py-1 rounded-full bg-amber-500 text-white text-xs font-black shadow-md"
                      >
                        +3s TIME SURGE!
                      </motion.span>
                    )}
                  </AnimatePresence>

                  <button
                    type="button"
                    onClick={endSprintRun}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 text-xs font-bold cursor-pointer"
                  >
                    Finish
                  </button>
                </div>
              </div>

              {/* Animated Progress Time Bar */}
              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mb-5">
                <div
                  className={`h-full transition-all duration-200 rounded-full ${
                    isDangerTime
                      ? "bg-rose-500"
                      : "bg-gradient-to-r from-amber-500 to-orange-500"
                  }`}
                  style={{ width: `${Math.round(timerRatio * 100)}%` }}
                />
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={currentQ.challengeId}
                  initial={{ opacity: 0, x: 22 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -22 }}
                  transition={{ duration: 0.11, ease: "easeOut" }}
                >
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-relaxed mb-4 break-words">
                    {currentQ.question}
                  </h3>

                  <div className="flex flex-col gap-2.5">
                    {currentQ.options.map((opt, i) => {
                      const isTapped = tapPulse === i;
                      return (
                        <motion.button
                          key={`${currentQ.challengeId}_${i}`}
                          type="button"
                          whileTap={{ scale: 0.98 }}
                          onClick={() => handleSprintAnswer(i)}
                          disabled={tapPulse !== null}
                          className={`w-full flex items-start gap-3 p-3.5 rounded-2xl border-2 text-left transition-colors cursor-pointer ${
                            isTapped
                              ? "bg-amber-500 border-amber-500 text-white shadow-md"
                              : "bg-white border-slate-200 text-slate-800 hover:border-amber-400 hover:bg-amber-50/40 shadow-sm"
                          }`}
                        >
                          <span
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center text-xs font-black shrink-0 mt-0.5 ${
                              isTapped
                                ? "bg-white/25 border-white/40 text-white"
                                : "bg-slate-100 border-slate-200 text-slate-600"
                            }`}
                          >
                            {String.fromCharCode(65 + i)}
                          </span>
                          <span className="flex-1 min-w-0 text-sm font-semibold pt-0.5 break-words">
                            {opt}
                          </span>
                        </motion.button>
                      );
                    })}
                  </div>
                  <p className="hidden sm:block text-[10px] font-bold text-slate-400 mt-3 mb-0">
                    Sprint Shortcuts: Press 1-4 or A-D for instant rapid-fire selection
                  </p>
                </motion.div>
              </AnimatePresence>
            </motion.div>
          )}

          {phase === "debrief" && (
            <motion.div
              key="sprint-debrief"
              initial={{ opacity: 0, scale: 0.93 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: "spring", stiffness: 320, damping: 24 }}
              className="text-center py-6 max-w-lg mx-auto space-y-5"
            >
              <div>
                <motion.span
                  initial={{ y: -8, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-black uppercase tracking-wider mb-2"
                >
                  <i className="ti ti-award text-amber-500"></i> {debrief.rating}
                </motion.span>
                <h2 className="text-2xl sm:text-3xl font-black text-slate-900 m-0">
                  Sprint Debrief Complete
                </h2>
                {verifyingRemaining && (
                  <p className="text-xs text-slate-500 mt-1 m-0">
                    Finalizing server verification...
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
                  <div className="text-[10px] font-bold text-emerald-700 uppercase">
                    Verified Hits
                  </div>
                  <div className="text-xl font-black text-emerald-900 mt-0.5">
                    {debrief.correct}/{debrief.answered}
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-bold text-slate-500 uppercase">
                    Accuracy
                  </div>
                  <div className="text-xl font-black text-slate-900 mt-0.5">
                    {debrief.accuracyPct}%
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-sky-50 border border-sky-200">
                  <div className="text-[10px] font-bold text-sky-700 uppercase">
                    Pace
                  </div>
                  <div className="text-xl font-black text-sky-900 mt-0.5">
                    {debrief.avgSec}s/Q
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
                  <div className="text-[10px] font-bold text-amber-700 uppercase">
                    XP Earned
                  </div>
                  <div className="text-xl font-black text-amber-900 mt-0.5">
                    +{debrief.xpEarned}
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={launchSprint}
                  className="w-full sm:w-auto px-7 py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-500 text-white font-black text-sm shadow-lg cursor-pointer"
                >
                  Run Sprint Again ↻
                </motion.button>
                <button
                  type="button"
                  onClick={() => {
                    phaseRef.current = "lobby";
                    setPhase("lobby");
                  }}
                  className="w-full sm:w-auto px-6 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 font-bold text-sm cursor-pointer"
                >
                  Back to Briefing
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}
