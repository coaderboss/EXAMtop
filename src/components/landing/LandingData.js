// src/components/landing/LandingData.js

export const NAV_SECTIONS = [
  { id: "hero", label: "Overview" },
  { id: "anti-cheat", label: "Anti-Cheat" },
  { id: "authoring", label: "Exam Builder" },
  { id: "sandbox", label: "Try Terminal" },
  { id: "bento", label: "Why ExamiTop" },
  { id: "roles", label: "For You" },
  { id: "portals", label: "Login" },
];

export const HERO_TRUST_BADGES = [
  { icon: "ti-shield-check", label: "Tab-Switch & Focus Lock", tone: "text-rose-600 bg-rose-50/90 border-rose-200/80" },
  { icon: "ti-clock-bolt", label: "Cheat-Proof Server Timer", tone: "text-emerald-600 bg-emerald-50/90 border-emerald-200/80" },
  { icon: "ti-wifi-off", label: "Runs Offline Automatically", tone: "text-amber-700 bg-amber-50/90 border-amber-200/80" },
  { icon: "ti-trophy", label: "Instant Rank & Merit Lists", tone: "text-[#185FA5] bg-blue-50/90 border-blue-200/80" },
];

export const ANTI_CHEAT_FEATURES = [
  {
    id: "focus",
    title: "Instant Tab-Switch & Blur Trap",
    badge: "Real-Time Detection",
    desc: "The moment a student switches tabs, opens another app, or exits full-screen, ExamiTop logs the exact timestamp and issues a strict strike warning.",
    icon: "ti-eye-exclamation",
    color: "text-rose-400 bg-rose-500/15 border-rose-500/30",
    eventTitle: "Window Focus Lost — Tab Swap",
    eventMeta: "Strike 1/3 • Auto-Logged at 14:18:04",
  },
  {
    id: "clock",
    title: "Tamper-Proof Atomic Exam Timer",
    badge: "Device Clock Ignored",
    desc: "Students cannot gain extra minutes by changing their phone or laptop clock back. Every exam timer stays locked to centralized server time.",
    icon: "ti-clock-shield",
    color: "text-emerald-400 bg-emerald-500/15 border-emerald-500/30",
    eventTitle: "Clock Tamper Attempt Neutralized",
    eventMeta: "Device: 13:40 -> True Time: 14:18",
  },
  {
    id: "keys",
    title: "Zero Answer Leaks Before Results",
    badge: "Sealed Answer Keys",
    desc: "Unlike ordinary quiz sites, answer keys and solutions are never sent to the student's browser until the teacher officially releases results.",
    icon: "ti-lock-check",
    color: "text-sky-400 bg-sky-500/15 border-sky-500/30",
    eventTitle: "Answer Keys Sealed on Server",
    eventMeta: "0 Keys Exposed • Protected Paper",
  },
  {
    id: "shortcuts",
    title: "Copy-Paste & Shortcut Blocking",
    badge: "Locked Exam Browser",
    desc: "Right-click menus, text copying, print shortcuts, and developer inspection tools are automatically blocked inside active assessments.",
    icon: "ti-hand-stop",
    color: "text-amber-400 bg-amber-500/15 border-amber-500/30",
    eventTitle: "Ctrl+C / Inspect Shortcut Blocked",
    eventMeta: "Terminal Sealed • Candidate Alerted",
  },
];

export const SANDBOX_QUESTIONS = [
  {
    id: 1,
    type: "mcq",
    badge: "Physics MCQ",
    marks: "+4 / -1",
    prompt:
      "A circular coil carries steady current I. By Ampere's Circuital Law, what is the line integral of magnetic field B around a closed path enclosing the total current I?",
    formula: "∮ B · dl = μ₀ I",
    options: [
      "Zero everywhere outside the coil axis",
      "μ₀ I, regardless of the loop path shape",
      "μ₀ I / (2πR), only for concentric paths",
      "Proportional to the coil's resistance",
    ],
  },
  {
    id: 2,
    type: "integer",
    badge: "Numerical + Diagram",
    marks: "+4 / 0",
    prompt:
      "A 4 kg block rests on a smooth 30° incline (g = 10 m/s²). Calculate the normal force divided by √3 (in Newtons) using the interactive keypad.",
    formula: "N = m · g · cos(30°)",
  },
  {
    id: 3,
    type: "msq",
    badge: "Chemistry MSQ",
    marks: "+4 Partial / -2",
    prompt:
      "Select ALL true statements for Electrophilic Substitution of Phenol (aromatic ring shown below):",
    formula: "Phenol • C₆H₅-OH",
    options: [
      "-OH group strongly activates ortho and para positions",
      "Resonance increases electron density at C2, C4, and C6",
      "Meta substitution is the major kinetic pathway",
      "Reacts readily with bromine water under mild conditions",
    ],
  },
];

export const EXAMINER_HIGHLIGHTS = [
  {
    icon: "ti-wand",
    title: "60-Second Exam Creation",
    desc: "Paste bulk questions from AI or Word, auto-fix messy math formatting, and publish cleanly.",
  },
  {
    icon: "ti-radar",
    title: "1-Click Educator Radar",
    desc: "Turn Radar ON and every student following your Educator ID gets the test automatically.",
  },
  {
    icon: "ti-key",
    title: "Fix Key & Regrade Everyone",
    desc: "Need to correct an option after the exam? Edit once and update all student scores in 1 click.",
  },
  {
    icon: "ti-file-analytics",
    title: "Cutoffs, Ranks & Cheat Logs",
    desc: "See merit rankings, qualification badges, tab-switch logs, and export ready-to-share CSVs.",
  },
];

export const STUDENT_HIGHLIGHTS = [
  {
    icon: "ti-layout-board-split",
    title: "Clean Distraction-Free Screen",
    desc: "Crisp math equations, vector physics/chemistry figures, built-in rough pad, and instant palette.",
  },
  {
    icon: "ti-wifi-off",
    title: "Zero Panic on Network Drops",
    desc: "Every answer saves automatically on your device and syncs safely the moment signal returns.",
  },
  {
    icon: "ti-chart-pie",
    title: "Instant Accuracy & Rank Card",
    desc: "Check subject scores, negative-mark impact, percentile rank, and solution explanations.",
  },
  {
    icon: "ti-swords",
    title: "Daily Practice Arena",
    desc: "Sharpen JEE, NEET & GATE skills anytime with practice drills, streaks, and XP.",
  },
];

export const FAQS = [
  {
    q: "How does ExamiTop stop students from cheating during online tests?",
    a: "ExamiTop tracks tab switches, split-screen focus loss, fullscreen exits, right-click copying, and keyboard shortcuts in real time — logging exact timestamps for teachers. Plus, timers anchor to server time so altering device clocks never grants extra minutes.",
  },
  {
    q: "What happens if a student's Wi-Fi or mobile data disconnects mid-exam?",
    a: "Nothing breaks. Answers save continuously on the student's device so they can finish without interruption, and their submission automatically syncs as soon as internet reconnects.",
  },
  {
    q: "How fast can teachers create a Physics, Chemistry, or Math paper?",
    a: "In minutes. Type questions directly, paste AI/bulk JSON with Auto-Repair, render crisp math equations, draw TikZ physics/geometry diagrams, and convert SMILES codes into chemical structures.",
  },
  {
    q: "What is Targeted Educator Radar?",
    a: "Every examiner gets a unique Educator ID (like EXT-1TIR). Students follow their teacher once, and whenever the teacher toggles Radar ON for a mock test, it appears straight on students' dashboards without sharing links everywhere.",
  },
  {
    q: "Can students see answer keys early by inspecting network requests?",
    a: "No. Answer keys and explanations never leave the server during an exam. They are revealed only after results are officially published by the examiner.",
  },
  {
    q: "What if an answer key mistake is found after 200 students have submitted?",
    a: "Open Answer Key Studio, update the correct answer or bonus marks, and hit Save — ExamiTop automatically re-evaluates all submissions and updates ranks cleanly.",
  },
];
