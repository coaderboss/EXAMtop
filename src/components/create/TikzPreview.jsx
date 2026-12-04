// src/components/create/TikzPreview.jsx
"use client";
/* eslint-disable @next/next/no-img-element */

import { useState, useEffect } from "react";
import { MAX_TIKZ_LENGTH } from "../../lib/securityValidators";

/**
 * Debounced & Length-Capped TikZ Renderer.
 * Prevents per-keystroke external requests and limits payload leakage to i.upmath.me.
 */
export default function TikzPreview({
  code,
  className = "max-h-48 object-contain",
}) {
  const [debouncedCode, setDebouncedCode] = useState("");
  const [hasError, setHasError] = useState(false);

  const trimmed = (code || "").trim();
  const isOverLimit = trimmed.length > MAX_TIKZ_LENGTH;

  useEffect(() => {
    if (!trimmed || isOverLimit) {
      return;
    }
    const timer = setTimeout(() => {
      setHasError(false);
      setDebouncedCode(trimmed);
    }, 600);
    return () => clearTimeout(timer);
  }, [trimmed, isOverLimit]);

  if (!trimmed) return null;

  if (isOverLimit) {
    return (
      <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-bold text-rose-700 text-center">
        TikZ diagram exceeds {MAX_TIKZ_LENGTH} character safety limit.
      </div>
    );
  }

  if (!debouncedCode) {
    return (
      <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] font-semibold text-slate-400 text-center">
        Rendering TikZ preview...
      </div>
    );
  }

  const wrapped = debouncedCode.includes("\\begin{tikzpicture}")
    ? debouncedCode
    : `\\begin{tikzpicture}\n${debouncedCode}\n\\end{tikzpicture}`;

  return (
    <div className="p-3 bg-white border border-slate-200 rounded-xl flex flex-col items-center justify-center overflow-x-auto shadow-inner gap-1.5">
      {debouncedCode !== trimmed && (
        <span className="text-[10px] font-semibold text-slate-400">
          Syncing preview...
        </span>
      )}
      {hasError ? (
        <span className="text-xs font-semibold text-slate-400">
          Could not render TikZ preview. Check syntax.
        </span>
      ) : (
        <img
          src={`https://i.upmath.me/svg/${encodeURIComponent(wrapped)}`}
          alt="TikZ preview"
          referrerPolicy="no-referrer"
          className={className}
          onError={() => setHasError(true)}
        />
      )}
    </div>
  );
}
