// src/components/student/StaticMath.jsx
"use client";
import { useEffect, useLayoutEffect, useRef, useMemo, memo } from "react";
import { sanitizeExamHtml } from "../../lib/examEngine";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

// O(1) Bounded LRU Cache for Pre-Typeset MathJax CHTML (Zero raw-TeX flash & zero opacity fade lag)
export const MATH_DELIMITER_RE = /\$|\\\(|\\\[|\\begin\{/;
const MAX_MATH_CACHE_SIZE = 400;
export const renderedMathCache = new Map();

export function getCachedMathHtml(safeHtml) {
  if (!safeHtml || !renderedMathCache.has(safeHtml)) return null;
  const cached = renderedMathCache.get(safeHtml);
  renderedMathCache.delete(safeHtml);
  renderedMathCache.set(safeHtml, cached);
  return cached;
}

export function setCachedMathHtml(safeHtml, renderedHtml) {
  if (!safeHtml || !renderedHtml) return;
  if (renderedMathCache.has(safeHtml)) {
    renderedMathCache.delete(safeHtml);
  } else if (renderedMathCache.size >= MAX_MATH_CACHE_SIZE) {
    const oldestKey = renderedMathCache.keys().next().value;
    renderedMathCache.delete(oldestKey);
  }
  renderedMathCache.set(safeHtml, renderedHtml);
}

export function extractQuestionMathStrings(q, includeExplanation = false) {
  if (!q) return [];
  const items = [];
  if (q.text) items.push(sanitizeExamHtml(q.text));
  if (includeExplanation && q.explanation) {
    items.push(sanitizeExamHtml(q.explanation));
  }
  if (Array.isArray(q.options)) {
    for (let i = 0; i < q.options.length; i++) {
      const opt = q.options[i];
      if (typeof opt === "string" && !opt.startsWith("[smiles]")) {
        items.push(sanitizeExamHtml(opt));
      }
    }
  }
  return items;
}

/**
 * Isolated MathJax DOM Protector with O(1) Pre-Rendered Cache.
 * Preserves rendered <mjx-container> DOM across sibling UI prop updates (e.g. option selection).
 */
const StaticMath = memo(function StaticMath({ html, isBlock, style, className }) {
  const safeHtml = useMemo(() => sanitizeExamHtml(html), [html]);
  const hostRef = useRef(null);
  const renderedKeyRef = useRef(null);

  useIsomorphicLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return undefined;

    if (renderedKeyRef.current === safeHtml) return undefined;
    renderedKeyRef.current = safeHtml;

    const cached = getCachedMathHtml(safeHtml);
    if (cached !== null) {
      el.innerHTML = cached;
      el.style.visibility = "";
      return undefined;
    }

    el.innerHTML = safeHtml;

    if (!MATH_DELIMITER_RE.test(safeHtml) || typeof window === "undefined") {
      el.style.visibility = "";
      return undefined;
    }

    let cancelled = false;
    const hasReadyEngine = Boolean(window.MathJax?.typesetPromise);
    el.style.visibility = hasReadyEngine ? "hidden" : "";

    const typesetNode = async () => {
      try {
        if (!window.MathJax?.typesetPromise) {
          if (window.MathJax?.startup?.promise) {
            await window.MathJax.startup.promise;
          } else {
            return;
          }
        }
        if (cancelled || !el.isConnected || !window.MathJax?.typesetPromise) {
          return;
        }
        if (typeof window.MathJax.typesetClear === "function") {
          window.MathJax.typesetClear([el]);
        }
        await window.MathJax.typesetPromise([el]);
        if (!cancelled && el.isConnected) {
          setCachedMathHtml(safeHtml, el.innerHTML);
          el.style.visibility = "";
        }
      } catch {
        if (!cancelled && el.isConnected) {
          el.style.visibility = "";
        }
      }
    };
    typesetNode();

    return () => {
      cancelled = true;
      el.style.visibility = "";
    };
  }, [safeHtml]);

  if (isBlock) {
    return <div ref={hostRef} className={className} style={style} />;
  }
  return <span ref={hostRef} className={className} style={style} />;
});
StaticMath.displayName = "StaticMath";

export default StaticMath;
