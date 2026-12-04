// src/lib/sanitizeSvg.js
// Hardened DOM-tree SVG Sanitizer (OWASP Top 10 / CWE-79 defense)
// Case-insensitive tag stripping, SMIL/style/external-ref blocking, and URI validation.

const BANNED_SVG_TAGS = new Set([
  "script",
  "iframe",
  "object",
  "embed",
  "link",
  "foreignobject",
  "meta",
  "base",
  "style",
  "animate",
  "animatemotion",
  "animatetransform",
  "animatecolor",
  "set",
  "mpath",
  "use",
  "handler",
  "listener",
  "audio",
  "video",
  "canvas",
]);

export function sanitizeSvg(rawSvg) {
  if (!rawSvg || typeof rawSvg !== "string") return "";
  // Never emit unsanitized SVG markup during SSR
  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    return "";
  }

  try {
    const trimmed = rawSvg.trim();
    if (!trimmed.toLowerCase().includes("<svg")) return "";

    const parser = new DOMParser();
    const doc = parser.parseFromString(trimmed, "image/svg+xml");

    if (doc.querySelector("parsererror") || !doc.documentElement) {
      return "";
    }

    const rootTag = (
      doc.documentElement.localName ||
      doc.documentElement.tagName ||
      ""
    ).toLowerCase();
    if (rootTag !== "svg") return "";

    // Traverse all elements case-insensitively (prevents <SCRIPT> / <foreignObject> XML bypass)
    const allElements = Array.from(doc.querySelectorAll("*"));
    for (const el of allElements) {
      const local = (el.localName || el.tagName || "").toLowerCase();
      if (BANNED_SVG_TAGS.has(local)) {
        el.remove();
        continue;
      }

      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim();
        const lowerVal = val.toLowerCase().replace(/[\s\u0000-\u001F]/g, "");

        if (name.startsWith("on")) {
          el.removeAttribute(attr.name);
          continue;
        }

        // Strip inline style CSS attacks (url(), expression(), @import)
        if (
          name === "style" &&
          /(?:url\s*\(|expression\s*\(|@import|javascript:|vbscript:)/i.test(val)
        ) {
          el.removeAttribute(attr.name);
          continue;
        }

        // Only allow internal fragment references (#id) for href/xlink:href
        if (name === "href" || name === "xlink:href" || name.endsWith(":href")) {
          if (!/^#[a-zA-Z_][\w:-]*$/.test(val)) {
            el.removeAttribute(attr.name);
          }
          continue;
        }

        if (
          lowerVal.startsWith("javascript:") ||
          lowerVal.startsWith("vbscript:") ||
          (lowerVal.startsWith("data:") &&
            !/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(lowerVal))
        ) {
          el.removeAttribute(attr.name);
        }
      }
    }

    return new XMLSerializer().serializeToString(doc.documentElement);
  } catch (err) {
    console.warn("SVG sanitization error:", err);
    return "";
  }
}
