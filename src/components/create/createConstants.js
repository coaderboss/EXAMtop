// src/components/create/createConstants.js
export const SMILES_PRESETS = [
  { label: "Benzene", code: "c1ccccc1" },
  { label: "Toluene", code: "Cc1ccccc1" },
  { label: "Phenol", code: "Oc1ccccc1" },
  { label: "Aspirin", code: "CC(=O)Oc1ccccc1C(=O)O" },
  { label: "Paracetamol", code: "CC(=O)Nc1ccc(O)cc1" },
  { label: "Glucose", code: "OC[C@H]1OC(O)[C@H](O)[C@@H](O)[C@@H]1O" },
  { label: "Ethanol", code: "CCO" },
  { label: "Caffeine", code: "Cn1cnc2c1c(=O)n(C)c(=O)n2C" },
];

export const MATH_SYMBOLS = [
  { label: "√x", insert: "$\\sqrt{x}$" },
  { label: "a/b", insert: "$\\frac{a}{b}$" },
  { label: "x²", insert: "$x^2$" },
  { label: "xₙ", insert: "$x_n$" },
  { label: "∫", insert: "$\\int_{a}^{b} f(x)\\,dx$" },
  { label: "∑", insert: "$\\sum_{i=1}^{n} x_i$" },
  { label: "α", insert: "$\\alpha$" },
  { label: "β", insert: "$\\beta$" },
  { label: "θ", insert: "$\\theta$" },
  { label: "π", insert: "$\\pi$" },
  { label: "±", insert: "$\\pm$" },
  { label: "→", insert: "$\\rightarrow$" },
  { label: "Δ", insert: "$\\Delta$" },
  { label: "∞", insert: "$\\infty$" },
  { label: "°C", insert: "$^\\circ\\text{C}$" },
];

export const makeQuestionId = () =>
  `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

export function isQuestionIncomplete(q) {
  if (!q) return true;
  if (!q.text || !q.text.trim()) return true;
  const qMarks = Number(q.marks);
  if (!Number.isFinite(qMarks) || qMarks < 0) return true;

  if (q.type === "mcq" || q.type === "msq") {
    if (!Array.isArray(q.options) || q.options.length < 2) return true;
    if (q.options.some((opt) => !String(opt ?? "").trim())) return true;
    const validCorrect = (q.correct || []).filter(
      (c) => Number.isInteger(c) && c >= 0 && c < q.options.length,
    );
    if (validCorrect.length === 0) return true;
  }

  if (q.type === "integer") {
    if (
      q.correctInt === null ||
      q.correctInt === undefined ||
      q.correctInt === "" ||
      !Number.isFinite(Number(q.correctInt))
    ) {
      return true;
    }
  }

  return false;
}
