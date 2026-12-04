// src/lib/sanitizeHtml.js
/**
 * MathJax-Preserving DOM HTML Sanitizer (CWE-79 / XSS Defense).
 * Preserves $...$, $$...$$, \(...\), \[...\] LaTeX blocks (HTML-escaped so tags inside
 * math never parse as executable DOM) and allows only safe formatting tags outside math.
 */

const ALLOWED_TAGS = new Set([
  "b",
  "strong",
  "i",
  "em",
  "u",
  "s",
  "sub",
  "sup",
  "br",
  "p",
  "span",
  "div",
  "ul",
  "ol",
  "li",
  "code",
  "pre",
  "hr",
]);

const MATH_TOKEN_REGEX =
  /(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?!\s)[^\n$]*?(?<!\\|\s)\$)/g;

export function escapeHtml(str) {
  if (typeof str !== "string") return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeDomNode(node) {
  if (node.nodeType === 3) {
    return node.ownerDocument.createTextNode(node.nodeValue || "");
  }
  if (node.nodeType !== 1) return null;

  const tag = (node.localName || node.tagName || "").toLowerCase();

  // Drop executable / high-risk containers entirely along with their children
  if (
    tag === "script" ||
    tag === "style" ||
    tag === "iframe" ||
    tag === "object" ||
    tag === "embed" ||
    tag === "svg" ||
    tag === "math" ||
    tag === "link" ||
    tag === "meta" ||
    tag === "base"
  ) {
    return null;
  }

  // Unwrap disallowed tags while sanitizing their text/safe children
  if (!ALLOWED_TAGS.has(tag)) {
    const frag = node.ownerDocument.createDocumentFragment();
    node.childNodes.forEach((child) => {
      const cleanChild = sanitizeDomNode(child);
      if (cleanChild) frag.appendChild(cleanChild);
    });
    return frag;
  }

  const cleanEl = node.ownerDocument.createElement(tag);
  // Only allow safe non-executable class attribute on allowed formatting tags
  const cls = node.getAttribute("class");
  if (cls && /^[a-zA-Z0-9_\-\s]+$/.test(cls)) {
    cleanEl.setAttribute("class", cls);
  }

  node.childNodes.forEach((child) => {
    const cleanChild = sanitizeDomNode(child);
    if (cleanChild) cleanEl.appendChild(cleanChild);
  });

  return cleanEl;
}

export function sanitizeMathHtml(raw) {
  if (raw === null || raw === undefined) return "";
  const input = String(raw);
  if (!input) return "";

  // SSR fallback: strictly escape HTML so raw payloads never reach SSR output
  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    return escapeHtml(input);
  }

  try {
    const mathBlocks = [];
    const tokenized = input.replace(MATH_TOKEN_REGEX, (match) => {
      const idx = mathBlocks.length;
      mathBlocks.push(escapeHtml(match));
      return `@@MATH_BLK_${idx}@@`;
    });

    const parser = new DOMParser();
    const doc = parser.parseFromString(tokenized, "text/html");
    const container = doc.createElement("div");

    doc.body.childNodes.forEach((child) => {
      const clean = sanitizeDomNode(child);
      if (clean) container.appendChild(clean);
    });

    let sanitized = container.innerHTML;
    sanitized = sanitized.replace(/@@MATH_BLK_(\d+)@@/g, (_, idxStr) => {
      const idx = Number(idxStr);
      return mathBlocks[idx] ?? "";
    });

    return sanitized;
  } catch {
    return escapeHtml(input);
  }
}
