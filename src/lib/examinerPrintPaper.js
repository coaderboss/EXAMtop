// src/lib/examinerPrintPaper.js
import { escapeHtmlText, sanitizeExamHtml } from "./examEngine";
import { sanitizeSvg } from "./sanitizeSvg";
import { isSafeHttpUrl, isSafeImageDataUrl } from "./securityValidators";

function ensureSmilesDrawerLoaded() {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(null);
    if (window.SmilesDrawer) return resolve(window.SmilesDrawer);

    let attempts = 0;
    const poll = setInterval(() => {
      attempts++;
      if (window.SmilesDrawer) {
        clearInterval(poll);
        return resolve(window.SmilesDrawer);
      }
      if (attempts > 50) {
        clearInterval(poll);
        resolve(null);
      }
    }, 50);

    const loadFromCdn = () => {
      const script = document.createElement("script");
      script.src =
        "https://cdn.jsdelivr.net/npm/smiles-drawer@1.0.10/dist/smiles-drawer.min.js";
      script.async = true;
      script.onload = () => {
        clearInterval(poll);
        resolve(window.SmilesDrawer || null);
      };
      script.onerror = () => {
        const script2 = document.createElement("script");
        script2.src =
          "https://unpkg.com/smiles-drawer@1.0.10/dist/smiles-drawer.min.js";
        script2.async = true;
        script2.onload = () => {
          clearInterval(poll);
          resolve(window.SmilesDrawer || null);
        };
        script2.onerror = () => {
          clearInterval(poll);
          resolve(null);
        };
        document.body.appendChild(script2);
      };
      document.body.appendChild(script);
    };

    const existing = document.querySelector('script[src*="smiles-drawer"]');
    if (existing) {
      existing.addEventListener("load", () => {
        clearInterval(poll);
        resolve(window.SmilesDrawer || null);
      });
      existing.addEventListener("error", () => {
        clearInterval(poll);
        loadFromCdn();
      });
      return;
    }

    loadFromCdn();
  });
}

function smilesToDataUrl(smilesCode, width = 360, height = 240) {
  return new Promise((resolve) => {
    if (!window.SmilesDrawer || !smilesCode) return resolve(null);
    try {
      const cleanSmiles = String(smilesCode)
        .trim()
        .replace(/^["']|["']$/g, "");
      if (!cleanSmiles) return resolve(null);

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.style.position = "fixed";
      canvas.style.left = "-9999px";
      canvas.style.top = "0";
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      canvas.style.visibility = "hidden";
      canvas.style.pointerEvents = "none";
      document.body.appendChild(canvas);

      const cleanup = () => {
        if (document.body.contains(canvas)) {
          document.body.removeChild(canvas);
        }
      };

      const timer = setTimeout(() => {
        cleanup();
        resolve(null);
      }, 2000);

      const drawer = new window.SmilesDrawer.Drawer({
        width,
        height,
        bondThickness: 1.5,
        compactDrawing: false,
      });

      window.SmilesDrawer.parse(
        cleanSmiles,
        (tree) => {
          clearTimeout(timer);
          try {
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.fillStyle = "#ffffff";
              ctx.fillRect(0, 0, width, height);
            }
            drawer.draw(tree, canvas, "light", false);
            const dataUrl = canvas.toDataURL("image/png");
            cleanup();
            if (dataUrl && dataUrl.length > 100) resolve(dataUrl);
            else resolve(null);
          } catch {
            cleanup();
            resolve(null);
          }
        },
        () => {
          clearTimeout(timer);
          cleanup();
          resolve(null);
        },
      );
    } catch {
      resolve(null);
    }
  });
}

/**
 * Generates an XSS-sanitized printable A4 question paper iframe with SMILES/SVG/TikZ & MathJax support.
 */
export async function generatePrintableExamPaper({ test, questions }) {
  const safeQuestions = Array.isArray(questions) ? questions : [];
  const isSmilesOpt = (opt) => /^\s*\[smiles\]/i.test(String(opt || ""));
  const getSmilesOptCode = (opt) =>
    String(opt || "")
      .replace(/^\s*\[smiles\]\s*/i, "")
      .trim()
      .replace(/^["']|["']$/g, "");

  const hasSmiles = safeQuestions.some(
    (q) =>
      String(q.figureType || "").trim().toLowerCase() === "smiles" ||
      (q.options && q.options.some((o) => isSmilesOpt(o))),
  );

  const smilesMap = new Map();
  if (hasSmiles) {
    await ensureSmilesDrawerLoaded();
    for (const q of safeQuestions) {
      if (
        String(q.figureType || "").trim().toLowerCase() === "smiles" &&
        q.figureData
      ) {
        const key = String(q.figureData).trim().replace(/^["']|["']$/g, "");
        if (key && !smilesMap.has(key)) {
          const dataUrl = await smilesToDataUrl(key, 360, 240);
          if (dataUrl) smilesMap.set(key, dataUrl);
        }
      }
      if (q.options) {
        for (const opt of q.options) {
          if (isSmilesOpt(opt)) {
            const code = getSmilesOptCode(opt);
            if (code && !smilesMap.has(code)) {
              const dataUrl = await smilesToDataUrl(code, 220, 160);
              if (dataUrl) smilesMap.set(code, dataUrl);
            }
          }
        }
      }
    }
  }

  const safePrintUrl = (raw) => {
    const u = String(raw || "").trim();
    return isSafeHttpUrl(u) || isSafeImageDataUrl(u) ? escapeHtmlText(u) : "";
  };

  const secRules = test.sectionRules || {};
  const safeDocTitle = escapeHtmlText(test.title || "Exam Paper");
  const safeSubject = escapeHtmlText(test.subject || "General");

  let printHtml = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; padding: 25px; max-width: 820px; margin: 0 auto; color: #1e293b; line-height: 1.5;">
      <div style="text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 20px;">
        <h1 style="margin: 0 0 8px 0; font-size: 24px; text-transform: uppercase; font-weight: 800; color: #0f172a; letter-spacing: 0.5px;">${safeDocTitle}</h1>
        <div style="display: flex; justify-content: space-between; font-size: 13px; font-weight: 700; color: #475569; margin-top: 10px;">
          <span><strong>Subject:</strong> ${safeSubject}</span>
          <span><strong>Duration:</strong> ${Number(test.duration || 60)} Mins</span>
          <span><strong>Max Marks:</strong> ${Number(test.totalMarks || 100)}</span>
        </div>
      </div>
      <div style="margin-bottom: 24px; display: flex; justify-content: space-between; font-size: 14px; background: #f8fafc; padding: 12px 16px; border: 1px solid #e2e8f0; border-radius: 6px;">
        <div><strong>Candidate Name:</strong> ____________________________________</div>
        <div><strong>Roll Number:</strong> ____________________</div>
      </div>`;

  let currentSection = null;
  safeQuestions.forEach((q, i) => {
    const qSec = q.section || (test.sections && test.sections[0]) || null;
    if (
      qSec &&
      qSec !== currentSection &&
      test.sections &&
      test.sections.length > 1
    ) {
      currentSection = qSec;
      const limit = Number(secRules[qSec] || 0);
      printHtml += `
        <div style="background: #f1f5f9; padding: 8px 14px; margin: 24px 0 16px 0; border-left: 4px solid #2563eb; font-weight: 800; font-size: 13px; text-transform: uppercase; color: #1e293b; display: flex; justify-content: space-between; align-items: center;">
          <span>Section: ${escapeHtmlText(qSec)}</span>
          ${limit > 0 ? `<span style="font-size: 11px; font-weight: 600; color: #475569; text-transform: none;">(Attempt any ${limit} questions)</span>` : ""}
        </div>`;
    }

    printHtml += `<div style="margin-bottom: 24px; page-break-inside: avoid; border-bottom: 1px dashed #e2e8f0; padding-bottom: 16px;">
      <div style="font-weight: 700; margin-bottom: 10px; font-size: 14.5px; color: #0f172a; line-height: 1.6;">
        <span style="display: inline-block; width: 30px;">Q${i + 1}.</span>
        <span>${sanitizeExamHtml(q.text)}</span>
        <span style="float: right; font-weight: 600; font-size: 12px; color: #64748b; background: #f1f5f9; padding: 2px 8px; border-radius: 4px;">[${Number(q.marks || 1)} Marks]</span>
      </div>`;

    if (q.imgUrl) {
      const validImg = safePrintUrl(q.imgUrl);
      if (validImg) {
        printHtml += `<img src="${validImg}" style="max-height: 200px; max-width: 100%; display: block; margin: 10px auto; border: 1px solid #cbd5e1; border-radius: 4px;">`;
      }
    } else if (
      (q.figureType === "image" || q.figureType === "url") &&
      q.figureData
    ) {
      const validFig = safePrintUrl(q.figureData);
      if (validFig) {
        printHtml += `<img src="${validFig}" style="max-height: 200px; max-width: 100%; display: block; margin: 10px auto; border: 1px solid #cbd5e1; border-radius: 4px;">`;
      }
    } else if (q.figureType === "svg" && q.figureData) {
      printHtml += `<div style="display: flex; justify-content: center; margin: 12px 0; max-width: 100%; overflow: hidden;">${sanitizeSvg(q.figureData)}</div>`;
    } else if (q.figureType === "tikz" && q.figureData) {
      const tikzCode = q.figureData.includes("\\begin{tikzpicture}")
        ? q.figureData
        : `\\begin{tikzpicture}\n${q.figureData}\n\\end{tikzpicture}`;
      printHtml += `<img src="https://i.upmath.me/svg/${encodeURIComponent(tikzCode)}" onerror="this.onerror=null;this.src='data:image/svg+xml;charset=UTF-8,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27320%27 height=%2790%27%3E%3Crect width=%27100%25%27 height=%27100%25%27 fill=%27%23f8fafc%27/%3E%3Ctext x=%2750%25%27 y=%2750%25%27 dominant-baseline=%27middle%27 text-anchor=%27middle%27 fill=%27%2364748b%27 font-family=%27sans-serif%27 font-size=%2712%27%3ETikZ unavailable offline%3C/text%3E%3C/svg%3E';" style="max-height: 200px; max-width: 100%; display: block; margin: 10px auto;">`;
    } else if (
      String(q.figureType || "").trim().toLowerCase() === "smiles" &&
      q.figureData
    ) {
      const cleanSmiles = String(q.figureData).trim().replace(/^["']|["']$/g, "");
      const preRendered = smilesMap.get(cleanSmiles);
      if (preRendered) {
        printHtml += `<div style="text-align: center; margin: 12px 0;"><img src="${preRendered}" alt="Chemical Structure" style="max-height: 200px; max-width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 4px; background: #fff;"></div>`;
      } else {
        printHtml += `<div style="text-align: center; margin: 12px 0;"><canvas data-smiles="${escapeHtmlText(cleanSmiles)}" width="260" height="200" style="max-width: 100%; border: 1px solid #e2e8f0; border-radius: 6px; background: #fff;"></canvas></div>`;
      }
    }

    if (q.type === "mcq" || q.type === "msq") {
      printHtml += `<div style="display: grid; grid-template-columns: 1fr; gap: 8px; margin-left: 28px; margin-top: 10px;">`;
      (q.options || []).forEach((opt, j) => {
        if (isSmilesOpt(opt)) {
          const smilesCode = getSmilesOptCode(opt);
          const preRendered = smilesMap.get(smilesCode);
          if (preRendered) {
            printHtml += `
              <div style="display: flex; align-items: center; gap: 10px; font-size: 13.5px; margin-bottom: 6px;">
                <span style="font-weight: 700; color: #475569; width: 22px;">(${String.fromCharCode(65 + j)})</span>
                <img src="${preRendered}" alt="Structure" style="max-height: 120px; max-width: 180px; border: 1px solid #cbd5e1; border-radius: 4px; padding: 2px; background: #fff;">
              </div>`;
          } else {
            printHtml += `
              <div style="display: flex; align-items: center; gap: 10px; font-size: 13.5px; margin-bottom: 6px;">
                <span style="font-weight: 700; color: #475569; width: 22px;">(${String.fromCharCode(65 + j)})</span>
                <canvas data-smiles="${escapeHtmlText(smilesCode)}" width="160" height="120" style="border: 1px solid #e2e8f0; border-radius: 4px; background: #fff;"></canvas>
              </div>`;
          }
        } else {
          printHtml += `
            <div style="font-size: 13.5px; color: #334155; line-height: 1.5;">
              <span style="font-weight: 700; color: #475569; width: 22px; display: inline-block;">(${String.fromCharCode(65 + j)})</span>
              <span>${sanitizeExamHtml(opt)}</span>
            </div>`;
        }
      });
      printHtml += `</div>`;
    } else if (q.type === "integer") {
      printHtml += `<div style="margin-left: 28px; margin-top: 12px; font-size: 13.5px; font-weight: 700; color: #334155;">Answer (Integer): [ &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; ]</div>`;
    } else {
      printHtml += `
        <div style="margin-top: 12px; margin-left: 28px; height: 130px; border: 1px dashed #cbd5e1; border-radius: 6px; background: #fdfdfd; padding: 10px; font-size: 11px; color: #94a3b8;">
          Answer / Working Space
        </div>`;
    }
    printHtml += `</div>`;
  });

  printHtml += `
    <div style="text-align: center; margin-top: 35px; font-size: 11px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 15px;">
      Generated by ExamiTop Platform &bull; High Integrity Evaluation Infrastructure
    </div>
  </div>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.left = "-9999px";
  iframe.style.top = "0";
  iframe.style.width = "850px";
  iframe.style.height = "1100px";
  iframe.style.border = "0";
  iframe.style.visibility = "hidden";
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow.document;
  doc.open();

  const mathJaxScript = `
    <script>
      window.MathJax = {
        tex: {
          inlineMath: [['$', '$'], ['\\\\(', '\\\\)']],
          displayMath: [['$$', '$$'], ['\\\\[', '\\\\]']]
        },
        startup: {
          pageReady: () => {
            return MathJax.startup.defaultPageReady().then(() => {
              const renderCanvases = () => {
                const canvases = Array.from(document.querySelectorAll('canvas[data-smiles]'));
                if (canvases.length === 0) return Promise.resolve();
                const waitForSmiles = () => new Promise(res => {
                  if (window.SmilesDrawer) return res();
                  let tries = 0;
                  const interval = setInterval(() => {
                    tries++;
                    if (window.SmilesDrawer || tries > 40) {
                      clearInterval(interval);
                      res();
                    }
                  }, 50);
                });
                return waitForSmiles().then(() => {
                  if (!window.SmilesDrawer) return Promise.resolve();
                  return Promise.all(canvases.map(canvas => new Promise(res => {
                    try {
                      const smiles = canvas.getAttribute('data-smiles');
                      if (!smiles) return res();
                      const w = Number(canvas.getAttribute('width')) || 260;
                      const h = Number(canvas.getAttribute('height')) || 200;
                      const ctx = canvas.getContext('2d');
                      if (ctx) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
                      const drawer = new window.SmilesDrawer.Drawer({ width: w, height: h, bondThickness: 1.5 });
                      window.SmilesDrawer.parse(smiles.trim(), function(tree) {
                        drawer.draw(tree, canvas, 'light', false);
                        res();
                      }, function() { res(); });
                    } catch(e) { res(); }
                  })));
                });
              };
              return renderCanvases().then(() => {
                const images = Array.from(document.images);
                return Promise.all(images.map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = img.onerror = r; })));
              }).then(() => {
                setTimeout(() => { window.print(); }, 500);
              });
            });
          }
        }
      };
    </script>
    <script src="https://cdn.jsdelivr.net/npm/smiles-drawer@1.0.10/dist/smiles-drawer.min.js"></script>
    <script id="MathJax-script" async src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-svg.js"></script>`;

  doc.write(
    `<html><head><title>Print: ${safeDocTitle}</title>${mathJaxScript}</head><body>${printHtml}</body></html>`,
  );
  doc.close();

  iframe.contentWindow.onafterprint = () => {
    setTimeout(() => {
      if (document.body.contains(iframe)) document.body.removeChild(iframe);
    }, 1000);
  };
  setTimeout(() => {
    if (document.body.contains(iframe)) document.body.removeChild(iframe);
  }, 120000);
}
