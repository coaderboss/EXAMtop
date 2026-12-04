// src/lib/smartJsonRepair.js
/**
 * Smart JSON Auto-Repair Engine, Syntax Diagnostic Analyzer & Assessment Export Helpers.
 */

const LATEX_SPECIAL_PREFIX_COMMANDS = new Set([
  "frac",
  "forall",
  "flat",
  "fbox",
  "binom",
  "begin",
  "beta",
  "bar",
  "big",
  "bigcap",
  "bigcup",
  "bmod",
  "bot",
  "bullet",
  "text",
  "textbf",
  "textit",
  "textrm",
  "times",
  "theta",
  "tau",
  "tan",
  "to",
  "top",
  "tilde",
  "triangle",
  "nabla",
  "neq",
  "ne",
  "nu",
  "not",
  "notin",
  "ni",
  "nmid",
  "rightarrow",
  "Rightarrow",
  "rho",
  "right",
  "rfloor",
  "rceil",
  "rm",
]);

function isLatexCommandAt(str, slashIdx) {
  const next = str[slashIdx + 1];
  if (
    next !== "f" &&
    next !== "b" &&
    next !== "t" &&
    next !== "n" &&
    next !== "r"
  ) {
    return false;
  }
  let end = slashIdx + 1;
  while (end < str.length && /[a-zA-Z]/.test(str[end])) end++;
  const word = str.substring(slashIdx + 1, end);
  if (LATEX_SPECIAL_PREFIX_COMMANDS.has(word)) return true;
  // Fallback for less common lowercase LaTeX commands (e.g. \tfrac, \varphi): require 2+ lowercase letters
  return word.length >= 2 && /^[a-z]+$/.test(word);
}

export function smartRepairJSON(raw) {
  if (!raw || typeof raw !== "string") {
    return { success: false, error: "Empty input", text: "" };
  }
  let str = raw.trim();

  // 1. Strip Markdown code fences: ```json ... ``` or ``` ... ```
  str = str.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();

  // 2. Normalize smart/curly quotes
  str = str
    .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'");

  // 3. Remove single-line // and multi-line /* */ comments outside strings
  let cleanedComments = "";
  let inStr = false;
  let strChar = "";
  let i = 0;
  while (i < str.length) {
    const ch = str[i];
    if (!inStr) {
      if (ch === '"' || ch === "'") {
        inStr = true;
        strChar = ch;
        cleanedComments += ch;
        i++;
        continue;
      }
      if (ch === "/" && str[i + 1] === "/") {
        while (i < str.length && str[i] !== "\n") i++;
        continue;
      }
      if (ch === "/" && str[i + 1] === "*") {
        i += 2;
        while (i < str.length - 1 && !(str[i] === "*" && str[i + 1] === "/"))
          i++;
        i += 2;
        continue;
      }
      cleanedComments += ch;
      i++;
    } else {
      cleanedComments += ch;
      if (ch === strChar) {
        let bs = 0;
        let j = i - 1;
        while (j >= 0 && str[j] === "\\") {
          bs++;
          j--;
        }
        if (bs % 2 === 0) inStr = false;
      }
      i++;
    }
  }
  str = cleanedComments.trim();

  // 4. Convert single-quoted strings to double-quoted strings (Python dict compatibility)
  let convertedQuotes = "";
  i = 0;
  while (i < str.length) {
    const ch = str[i];
    if (ch === "'") {
      let j = i + 1;
      let content = "";
      while (j < str.length) {
        if (str[j] === "'") {
          let bs = 0;
          let k = j - 1;
          while (k >= i && str[k] === "\\") {
            bs++;
            k--;
          }
          if (bs % 2 === 0) break;
        }
        content += str[j];
        j++;
      }
      const safeContent = content.replace(/(?<!\\)"/g, '\\"');
      convertedQuotes += `"${safeContent}"`;
      i = j + 1;
    } else if (ch === '"') {
      convertedQuotes += ch;
      i++;
      while (i < str.length) {
        convertedQuotes += str[i];
        if (str[i] === '"') {
          let bs = 0;
          let k = i - 1;
          while (k >= 0 && str[k] === "\\") {
            bs++;
            k--;
          }
          if (bs % 2 === 0) {
            i++;
            break;
          }
        }
        i++;
      }
    } else {
      convertedQuotes += ch;
      i++;
    }
  }
  str = convertedQuotes;

  // 5. Token-Aware Structure Scanner: missing commas (objects, arrays, primitive values),
  // unquoted keys, trailing commas, and idempotent LaTeX backslash escapes
  let output = "";
  let expectComma = false;
  i = 0;

  while (i < str.length) {
    const ch = str[i];

    // Preserve whitespace cleanly
    if (/\s/.test(ch)) {
      output += ch;
      i++;
      continue;
    }

    // String literal (key or value)
    if (ch === '"') {
      if (expectComma) output += ", ";
      output += '"';
      i++;
      while (i < str.length) {
        const sc = str[i];
        if (sc === '"') {
          let bs = 0;
          let j = i - 1;
          while (j >= 0 && str[j] === "\\") {
            bs++;
            j--;
          }
          if (bs % 2 === 0) {
            output += '"';
            i++;
            break;
          }
        }
        if (sc === "\\") {
          const next = str[i + 1];
          const isLatex = isLatexCommandAt(str, i);
          if (
            !isLatex &&
            (next === '"' ||
              next === "\\" ||
              next === "/" ||
              next === "b" ||
              next === "f" ||
              next === "n" ||
              next === "r" ||
              next === "t")
          ) {
            output += sc + next;
            i += 2;
            continue;
          }
          if (
            next === "u" &&
            /^[0-9a-fA-F]{4}$/.test(str.substring(i + 2, i + 6))
          ) {
            output += str.substring(i, i + 6);
            i += 6;
            continue;
          }
          output += "\\\\";
          i++;
          continue;
        }
        output += sc;
        i++;
      }

      let look = i;
      while (look < str.length && /\s/.test(str[look])) look++;
      expectComma = str[look] !== ":";
      continue;
    }

    // Trailing comma removal
    if (ch === ",") {
      let k = i + 1;
      while (k < str.length && /\s/.test(str[k])) k++;
      if (k < str.length && (str[k] === "}" || str[k] === "]")) {
        expectComma = false;
        i = k;
        continue;
      }
      output += ",";
      expectComma = false;
      i++;
      continue;
    }

    if (ch === ":") {
      output += ":";
      expectComma = false;
      i++;
      continue;
    }

    if (ch === "{" || ch === "[") {
      if (expectComma) output += ", ";
      output += ch;
      expectComma = false;
      i++;
      continue;
    }

    if (ch === "}" || ch === "]") {
      output += ch;
      expectComma = true;
      i++;
      continue;
    }

    // Numbers (-12, 3.14, 1e-5)
    if (ch === "-" || /[0-9]/.test(ch)) {
      if (expectComma) output += ", ";
      let k = i;
      if (str[k] === "-") k++;
      while (k < str.length && /[0-9.eE+-]/.test(str[k])) {
        if ((str[k] === "+" || str[k] === "-") && !/[eE]/.test(str[k - 1] || "")) {
          break;
        }
        k++;
      }
      output += str.substring(i, k);
      expectComma = true;
      i = k;
      continue;
    }

    // Unquoted key or boolean/null literal
    if (/[a-zA-Z_]/.test(ch)) {
      let k = i;
      while (k < str.length && /[a-zA-Z0-9_-]/.test(str[k])) k++;
      let m = k;
      while (m < str.length && /\s/.test(str[m])) m++;
      const word = str.substring(i, k);

      if (expectComma) output += ", ";
      if (m < str.length && str[m] === ":") {
        output += `"${word}"`;
        expectComma = false;
      } else {
        output += word;
        expectComma = true;
      }
      i = k;
      continue;
    }

    output += ch;
    i++;
  }

  str = output.trim();

  // Auto-wrap root in array if multiple top-level objects exist without outer [ ]
  if (str.startsWith("{") && str.endsWith("}")) {
    let depth = 0;
    let topLevelObjects = 0;
    let inS = false;
    for (let k = 0; k < str.length; k++) {
      const c = str[k];
      if (c === '"') {
        let bs = 0;
        let j = k - 1;
        while (j >= 0 && str[j] === "\\") {
          bs++;
          j--;
        }
        if (bs % 2 === 0) inS = !inS;
        continue;
      }
      if (!inS) {
        if (c === "{") {
          if (depth === 0) topLevelObjects++;
          depth++;
        } else if (c === "}") {
          depth--;
        }
      }
    }
    if (topLevelObjects > 1) {
      str = `[${str}]`;
    }
  }

  // Balance unclosed brackets/braces
  let openBrackets = 0;
  let openBraces = 0;
  inStr = false;
  for (let k = 0; k < str.length; k++) {
    const c = str[k];
    if (c === '"') {
      let bs = 0;
      let j = k - 1;
      while (j >= 0 && str[j] === "\\") {
        bs++;
        j--;
      }
      if (bs % 2 === 0) inStr = !inStr;
      continue;
    }
    if (!inStr) {
      if (c === "[") openBrackets++;
      else if (c === "]") openBrackets--;
      else if (c === "{") openBraces++;
      else if (c === "}") openBraces--;
    }
  }

  while (openBraces > 0) {
    str += "}";
    openBraces--;
  }
  while (openBrackets > 0) {
    str += "]";
    openBrackets--;
  }

  try {
    const parsed = JSON.parse(str);
    const formatted = JSON.stringify(parsed, null, 2);
    return { success: true, text: formatted, parsed };
  } catch (err) {
    return { success: false, error: err.message, text: str };
  }
}

export function findJsonErrorLocation(text, errorMsg) {
  const posMatch = (errorMsg || "").match(/at position (\d+)/i);
  if (posMatch) {
    const pos = parseInt(posMatch[1], 10);
    const lines = text.substring(0, pos).split("\n");
    const line = lines.length;
    const col = lines[lines.length - 1].length + 1;
    return { line, col, pos };
  }
  const lineColMatch = (errorMsg || "").match(/line (\d+) column (\d+)/i);
  if (lineColMatch) {
    return {
      line: parseInt(lineColMatch[1], 10),
      col: parseInt(lineColMatch[2], 10),
    };
  }
  return { line: 1, col: 1 };
}

export function analyzeJsonError(text, errorMsg) {
  const loc = findJsonErrorLocation(text, errorMsg);
  const lines = (text || "").split("\n");
  const errLineText = lines[loc.line - 1] || "";

  let suggestion = "Check syntax and formatting near this line.";

  if (
    /Bad escaped character/i.test(errorMsg) ||
    /\\([a-zA-Z]+)/.test(errLineText)
  ) {
    suggestion = `Unescaped LaTeX backslash found on Line ${loc.line}. In JSON strings, LaTeX commands must use double backslashes (e.g. "\\\\frac", "\\\\alpha"). Click "Auto-Repair & Format" to fix automatically.`;
  } else if (
    /Unexpected token '\}'|Unexpected token '\]'/i.test(errorMsg) ||
    /,\s*[\}\]]/.test(errLineText)
  ) {
    suggestion = `Trailing comma detected before closing bracket on Line ${loc.line}. Remove the trailing comma before '}' or ']'.`;
  } else if (/'[^']*'/.test(errLineText)) {
    suggestion = `Single quotes (') detected on Line ${loc.line}. Standard JSON strictly requires double quotes (") around keys and string values.`;
  } else if (/Unexpected token/i.test(errorMsg) && /\}\s*\{/.test(text)) {
    suggestion = `Missing comma between consecutive questions. Ensure each question object is separated by a comma (",").`;
  } else if (/Unexpected end of JSON/i.test(errorMsg)) {
    suggestion = `Truncated JSON or unclosed brackets. Make sure all open braces '{' and brackets '[' are closed.`;
  } else if (
    /Unexpected string/i.test(errorMsg) ||
    /Unexpected token/i.test(errorMsg)
  ) {
    suggestion = `Syntax mismatch on Line ${loc.line}. Look for an unclosed string quote, missing colon ':', or missing comma.`;
  }

  return {
    ...loc,
    lineText: errLineText.trim(),
    errorMsg: errorMsg || "Invalid JSON syntax",
    suggestion,
  };
}

const DELIMITED_MATH_REGEX =
  /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?!\s)[^\n$]*?(?<!\\|\s)\$/g;

const NAKED_LATEX_CMD_REGEX =
  /\\(frac|sqrt|int|sum|prod|lim|alpha|beta|gamma|theta|lambda|mu|vec|partial|nabla|infty|pm|times|cdot|leq|geq|neq)\b/;

export function hasNakedLatex(str) {
  if (!str || typeof str !== "string") return false;
  // Strip properly delimited math spans first so partial naked LaTeX elsewhere still gets caught
  const outsideMath = str.replace(DELIMITED_MATH_REGEX, " ");
  return NAKED_LATEX_CMD_REGEX.test(outsideMath);
}

export function buildAssessmentExport({
  title,
  subject,
  duration,
  totalMarks,
  calculatedExpectedMarks,
  parsedSectionsArray,
  qList,
}) {
  return {
    title: title || "Untitled Assessment",
    subject: subject || "General",
    duration: Number(duration) || 60,
    totalMarks: calculatedExpectedMarks || totalMarks,
    sections: parsedSectionsArray,
    questions: (qList || []).map((q) => ({
      type: q.type,
      section: q.section,
      marks: q.marks,
      text: q.text,
      figureType: q.figureType,
      figureData: q.figureData,
      options: q.options,
      correct: q.correct,
      correctInt: q.correctInt,
      explanation: q.explanation,
    })),
  };
}
