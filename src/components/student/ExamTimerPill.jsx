// src/components/student/ExamTimerPill.jsx
"use client";
import { memo, useEffect, useRef, useState } from "react";
import { formatExamTime } from "../../lib/examEngine";

/**
 * Isolated 1-second exam countdown timer in ExamiTop Ocean-Blue Paper-Calm tokens.
 * Syncs immediately on visibilitychange resume so sleeping/backgrounded tabs never delay expiry.
 */
const ExamTimerPill = memo(function ExamTimerPill({
  getRemainingSeconds,
  isActive = true,
  onTimeExpired,
  variant = "topbar",
}) {
  const [seconds, setSeconds] = useState(() =>
    typeof getRemainingSeconds === "function" ? getRemainingSeconds() : 0,
  );
  const expiredFiredRef = useRef(false);
  const onExpiredRef = useRef(onTimeExpired);
  const getterRef = useRef(getRemainingSeconds);

  useEffect(() => {
    onExpiredRef.current = onTimeExpired;
    getterRef.current = getRemainingSeconds;
  });

  useEffect(() => {
    if (!isActive) return undefined;
    expiredFiredRef.current = false;

    const syncTick = () => {
      const next =
        typeof getterRef.current === "function" ? getterRef.current() : 0;
      setSeconds(next);
      if (next <= 0 && !expiredFiredRef.current) {
        expiredFiredRef.current = true;
        onExpiredRef.current?.();
      }
    };

    const handleWake = () => {
      if (document.visibilityState === "visible") {
        syncTick();
      }
    };

    const initFrame = Promise.resolve().then(syncTick);
    const id = setInterval(syncTick, 1000);
    document.addEventListener("visibilitychange", handleWake);
    window.addEventListener("focus", syncTick);
    return () => {
      void initFrame;
      clearInterval(id);
      document.removeEventListener("visibilitychange", handleWake);
      window.removeEventListener("focus", syncTick);
    };
  }, [isActive]);

  if (variant === "modal") {
    return (
      <div className="text-xl sm:text-2xl font-black text-[#0F4378] font-mono tabular-nums">
        {formatExamTime(seconds)}
      </div>
    );
  }

  const isCritical = seconds <= 300;
  return (
    <div
      className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-black font-mono tracking-tight transition-colors border ${
        isCritical
          ? "bg-rose-50 text-rose-700 border-rose-300 shadow-2xs"
          : "bg-[#E8F1FA] text-[#0F4378] border-[#B6D2EE]"
      }`}
      title="Remaining Assessment Time"
    >
      <i
        className={`ti ti-clock text-sm sm:text-base ${
          isCritical ? "text-rose-600 animate-pulse" : "text-[#185FA5]"
        }`}
      ></i>
      <span className="tabular-nums">{formatExamTime(seconds)}</span>
    </div>
  );
});

ExamTimerPill.displayName = "ExamTimerPill";
export default ExamTimerPill;
