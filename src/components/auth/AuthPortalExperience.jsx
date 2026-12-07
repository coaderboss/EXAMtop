// src/components/auth/AuthPortalExperience.jsx
"use client";
import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "../../context/AuthContext";
import {
  evaluatePasswordPolicy,
  PASSWORD_MIN_LEN,
  PASSWORD_MAX_LEN,
} from "../../lib/passwordPolicy";

const PORTAL_THEMES = {
  student: {
    eyebrow: "Student Examination Terminal",
    headline: "Step Into a Focused, Distraction-Free Exam Space.",
    subtext:
      "Join live tests from your educators, practice daily in AI Arena, and review instant scorecards with zero Wi-Fi panic.",
    canvasBg: "from-[#0a162e] via-[#102d63] to-[#185FA5]",
    glowOne: "bg-sky-400/25",
    glowTwo: "bg-indigo-400/20",
    pillBadge: "bg-sky-400/15 text-sky-200 border-sky-300/30",
    btnClass: "bg-[#185FA5] hover:bg-[#0C447C] shadow-[#185FA5]/30",
    focusClass: "focus:border-[#185FA5]",
    linkClass: "text-[#185FA5]",
    icon: "ti-school",
    liveCardTitle: "Sunday Physics & Optics Mock",
    liveCardBadge: "EXT-1TIR • Live Radar",
    liveCardMeta: "75 Questions • Auto-Saved Offline",
    stats: [
      { label: "Formats", val: "MCQ · MSQ · Numeric" },
      { label: "Offline Safe", val: "Auto-Sync Queue" },
      { label: "Results", val: "Instant Ranks" },
    ],
  },
  examiner: {
    eyebrow: "Examiner & Coaching Command",
    headline: "Create, Proctor & Grade Exams Like a Top Institute.",
    subtext:
      "Author papers with math & physics diagrams in minutes, block tab-switching cheating, and publish verified merit lists.",
    canvasBg: "from-[#041712] via-[#093328] to-[#047857]",
    glowOne: "bg-emerald-400/25",
    glowTwo: "bg-teal-300/20",
    pillBadge: "bg-emerald-400/15 text-emerald-200 border-emerald-300/30",
    btnClass: "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/30",
    focusClass: "focus:border-emerald-600",
    linkClass: "text-emerald-700",
    icon: "ti-briefcase",
    liveCardTitle: "Anti-Cheat Sentinel Armed",
    liveCardBadge: "EXT-AUTO Radar ID",
    liveCardMeta: "Tab Traps · Server Timer Lock · Key Shield",
    stats: [
      { label: "Builder", val: "TikZ · SMILES · JSON" },
      { label: "Security", val: "Tab & Clock Lock" },
      { label: "Grading", val: "1-Click Regrade" },
    ],
  },
};

export default function AuthPortalExperience() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    currentUser,
    userRole,
    loading,
    loginWithGoogle,
    loginWithEmail,
    resendVerificationEmail,
    registerWithEmail,
    resetPassword,
  } = useAuth();

  const urlRole =
    searchParams?.get("role") === "examiner" ? "examiner" : "student";
  const [roleOverride, setRoleOverride] = useState(null);
  const activeRole = roleOverride || urlRole;
  const theme = PORTAL_THEMES[activeRole];

  const [modalView, setModalView] = useState("login"); // 'login' | 'register' | 'forgot'
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [regName, setRegName] = useState("");
  const [regCollege, setRegCollege] = useState("");
  const [regRoll, setRegRoll] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");

  const [loginError, setLoginError] = useState("");
  const [errorCode, setErrorCode] = useState(null);
  const [successMsg, setSuccessMsg] = useState("");
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);

  // Redirect automatically once authenticated
  useEffect(() => {
    if (!loading && currentUser && userRole) {
      if (currentUser.profileLocked === false && userRole !== "admin") {
        router.replace("/onboarding");
      } else if (userRole === "admin") {
        router.replace("/admin");
      } else if (userRole === "examiner") {
        router.replace("/dashboard");
      } else {
        router.replace("/student-dashboard");
      }
    }
  }, [currentUser, userRole, loading, router]);

  const resetMessages = () => {
    setLoginError("");
    setErrorCode(null);
    setSuccessMsg("");
  };

  const handleRoleSwitch = (nextRole) => {
    setRoleOverride(nextRole);
    resetMessages();
    router.replace(`/login?role=${nextRole}`, { scroll: false });
  };

  const switchView = (nextView) => {
    setModalView(nextView);
    resetMessages();
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) {
      setLoginError("Please enter both email address and password.");
      return;
    }
    setIsLoggingIn(true);
    resetMessages();
    try {
      const res = await loginWithEmail(loginEmail, loginPassword);
      if (!res?.success) {
        setErrorCode(res?.code || null);
        setLoginError(res?.error || "Incorrect email or password.");
      } else {
        const loggedRole = res?.profile?.role;
        if (loggedRole && loggedRole !== "admin" && loggedRole !== activeRole) {
          setSuccessMsg(
            `Signed in! Redirecting to your registered ${
              loggedRole === "examiner" ? "Examiner" : "Student"
            } account...`,
          );
        } else {
          setSuccessMsg("Verified! Redirecting to your portal...");
        }
      }
    } catch (err) {
      setLoginError(err?.message || "Login failed.");
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    if (!regName.trim() || !loginEmail.trim() || !loginPassword || !regConfirmPassword) {
      setLoginError("Please fill all required (*) fields.");
      return;
    }
    if (activeRole === "examiner" && regCollege.trim().length < 2) {
      setLoginError("Please enter your Coaching / Institution name.");
      return;
    }
    if (activeRole === "student" && regRoll.trim().length < 2) {
      setLoginError("Please enter your Roll No / Student ID (at least 2 characters).");
      return;
    }
    if (loginPassword !== regConfirmPassword) {
      setLoginError("Passwords do not match.");
      return;
    }
    const pwdCheck = evaluatePasswordPolicy(loginPassword);
    if (!pwdCheck.ok) {
      setLoginError(pwdCheck.error);
      return;
    }

    setIsLoggingIn(true);
    resetMessages();
    try {
      const res = await registerWithEmail(
        loginEmail,
        loginPassword,
        regName,
        regCollege,
        regRoll,
        activeRole,
      );
      if (!res?.success) {
        setLoginError(res?.error || "Registration failed.");
      } else {
        setSuccessMsg(
          "Account created! Verification email sent — check your inbox/spam, verify once, then sign in.",
        );
        setModalView("login");
        setRegConfirmPassword("");
      }
    } catch (err) {
      setLoginError(err?.message || "Could not create account.");
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    if (!loginEmail.trim()) {
      setLoginError("Please enter your registered email address.");
      return;
    }
    setIsLoggingIn(true);
    resetMessages();
    try {
      const res = await resetPassword(loginEmail);
      if (!res?.success) {
        setLoginError(res?.error || "Could not send reset link.");
      } else {
        setSuccessMsg("Password reset link dispatched! Check your inbox and spam folder.");
        setTimeout(() => switchView("login"), 2600);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleClick = async () => {
    setIsGoogleLoading(true);
    resetMessages();
    try {
      const res = await loginWithGoogle(activeRole);
      if (res?.cancelled) return;
      if (!res?.success) {
        setLoginError(res?.error || "Google sign-in failed. Please try again.");
      } else if (
        res?.profile?.role &&
        res.profile.role !== "admin" &&
        res.profile.role !== activeRole
      ) {
        setSuccessMsg(
          `Signed in! Redirecting to your registered ${
            res.profile.role === "examiner" ? "Examiner" : "Student"
          } account...`,
        );
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setIsResending(true);
    try {
      const res = await resendVerificationEmail(loginEmail, loginPassword);
      if (res?.success) {
        setErrorCode(null);
        setLoginError("");
        setSuccessMsg(res.message);
      } else {
        setLoginError(res?.error || "Could not resend verification email.");
      }
    } finally {
      setIsResending(false);
    }
  };

  if (loading || currentUser) {
    return (
      <div className="min-h-[85vh] flex items-center justify-center bg-slate-50">
        <div className="w-11 h-11 border-[3px] border-[#185FA5] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const passwordPolicy = evaluatePasswordPolicy(loginPassword);

  return (
    <div className="min-h-[calc(100vh-65px)] grid grid-cols-1 lg:grid-cols-12 bg-white">
      {/* LEFT HALF: APP-LIKE MOBILE BANNER + FULL-HEIGHT DESKTOP SHOWCASE */}
      <div
        className={`lg:col-span-6 bg-gradient-to-br ${theme.canvasBg} text-white px-5 pt-5 pb-10 sm:p-10 lg:p-14 flex flex-col justify-between relative overflow-hidden`}
      >
        <div className={`absolute -top-20 -left-20 w-80 h-80 rounded-full blur-[120px] pointer-events-none ${theme.glowOne}`} />
        <div className={`absolute bottom-0 right-0 w-96 h-96 rounded-full blur-[130px] pointer-events-none ${theme.glowTwo}`} />
        <div className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:26px_26px] opacity-60 pointer-events-none" />

        {/* Top Bar Inside Showcase */}
        <div className="relative z-10 flex items-center justify-between gap-2.5 mb-5 sm:mb-8 lg:mb-12">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white transition-colors shrink-0"
          >
            <i className="ti ti-arrow-left text-sm"></i>
            <span>Home</span>
          </Link>

          {/* Instant SPA Role Switcher */}
          <div className="inline-flex p-1 rounded-xl bg-black/25 backdrop-blur-md border border-white/15 shrink-0">
            {[
              { id: "student", label: "Student" },
              { id: "examiner", label: "Examiner" },
            ].map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => handleRoleSwitch(r.id)}
                className={`relative px-3.5 py-1.5 rounded-lg text-xs font-black transition-colors cursor-pointer z-10 ${
                  activeRole === r.id ? "text-slate-900" : "text-white/75 hover:text-white"
                }`}
              >
                {activeRole === r.id && (
                  <motion.span
                    layoutId="loginPageRolePill"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className="absolute inset-0 bg-white rounded-lg -z-10 shadow-sm"
                  />
                )}
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {/* Center Editorial Story + Frosted Glass Live Telemetry Card */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeRole}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 max-w-xl space-y-3.5 sm:space-y-6 my-auto"
          >
            <span
              className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[10px] sm:text-[11px] font-black uppercase tracking-widest ${theme.pillBadge}`}
            >
              <i className={`ti ${theme.icon} text-sm`}></i>
              {theme.eyebrow}
            </span>

            <h1 className="text-2xl sm:text-4xl xl:text-5xl font-black tracking-tight leading-[1.12]">
              {theme.headline}
            </h1>

            <p className="hidden sm:block text-sm sm:text-base text-white/80 font-medium leading-relaxed">
              {theme.subtext}
            </p>

            {/* Mobile Compact Feature Chips (No cramped 3-col squishing) */}
            <div className="flex flex-wrap items-center gap-2 sm:hidden pt-0.5">
              {theme.stats.map((st) => (
                <span
                  key={st.label}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-[11px] font-bold text-white/95"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                  {st.val}
                </span>
              ))}
            </div>

            {/* Desktop & Tablet Glass Telemetry Card */}
            <div className="hidden sm:block rounded-3xl p-5 bg-white/[0.08] backdrop-blur-2xl border border-white/15 shadow-2xl space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center text-xl">
                    <i className={`ti ${theme.icon}`}></i>
                  </div>
                  <div>
                    <div className="text-xs font-mono text-white/70 font-bold">
                      {theme.liveCardBadge}
                    </div>
                    <div className="text-sm font-black text-white">
                      {theme.liveCardTitle}
                    </div>
                  </div>
                </div>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
              </div>

              <div className="text-xs font-mono text-white/80 bg-black/20 rounded-xl px-3.5 py-2.5 border border-white/10">
                {theme.liveCardMeta}
              </div>

              <div className="grid grid-cols-3 gap-2.5 pt-1">
                {theme.stats.map((st) => (
                  <div
                    key={st.label}
                    className="p-2.5 rounded-xl bg-white/[0.06] border border-white/10"
                  >
                    <div className="text-[10px] font-bold text-white/60 uppercase">
                      {st.label}
                    </div>
                    <div className="text-[11px] font-black text-white mt-0.5 truncate">
                      {st.val}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Bottom Subtle Note */}
        <div className="relative z-10 hidden lg:flex items-center justify-between text-[11px] font-mono text-white/55 pt-8">
          <span>EXAMT-OS • SECURE AUTHENTICATION</span>
          <span>TAMPER-PROOF SESSIONS</span>
        </div>
      </div>

      {/* RIGHT HALF: CLEAN NATIVE-SHEET ON MOBILE + SPACIOUS SPA FORM ON DESKTOP */}
      <div className="lg:col-span-6 flex items-start lg:items-center justify-center px-5 py-7 sm:p-10 lg:p-14 bg-white -mt-5 lg:mt-0 rounded-t-[28px] lg:rounded-none shadow-[0_-12px_36px_rgba(15,23,42,0.14)] lg:shadow-none relative z-20">
        <div className="w-full max-w-md space-y-5 sm:space-y-6">
          <div>
            <span
              className={`text-[11px] font-black uppercase tracking-widest ${theme.linkClass}`}
            >
              {activeRole === "examiner" ? "Examiner Vault Portal" : "Student Exam Portal"}
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">
              {modalView === "register"
                ? `Create ${activeRole === "examiner" ? "Examiner" : "Student"} Account`
                : modalView === "forgot"
                ? "Recover Password"
                : `Welcome Back`}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 font-medium mt-1.5">
              {modalView === "register"
                ? activeRole === "examiner"
                  ? "Verify your email once to unlock test creation & your EXT Radar ID."
                  : "Verify your email once to join live tests & track ranks."
                : modalView === "forgot"
                ? "Enter your registered email address for a reset link."
                : `Sign in as ${activeRole === "examiner" ? "an Examiner" : "a Student"} using Google or email.`}
            </p>
          </div>

          {modalView !== "forgot" && (
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-100 border border-slate-200/80">
              {[
                { id: "login", label: "Sign In" },
                { id: "register", label: "Create Account" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchView(tab.id)}
                  className={`py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                    modalView === tab.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {loginError && (
            <div className="bg-rose-50 text-rose-700 p-3.5 rounded-2xl text-xs font-bold border border-rose-200 space-y-2">
              <div className="flex items-start gap-2">
                <i className="ti ti-alert-triangle text-sm shrink-0 mt-0.5"></i>
                <span>{loginError}</span>
              </div>
              {errorCode === "EMAIL_NOT_VERIFIED" && (
                <button
                  type="button"
                  disabled={isResending}
                  onClick={handleResendVerification}
                  className="ml-6 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isResending ? "Sending Verification..." : "Resend Verification Email"}
                </button>
              )}
            </div>
          )}

          {successMsg && (
            <div className="bg-emerald-50 text-emerald-700 p-3.5 rounded-2xl text-xs font-bold flex items-start gap-2 border border-emerald-200">
              <i className="ti ti-circle-check text-sm shrink-0 mt-0.5"></i>
              <span>{successMsg}</span>
            </div>
          )}

          {/* SIGN IN VIEW */}
          {modalView === "login" && (
            <div className="space-y-5">
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label className="text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1.5 block">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="you@institution.edu"
                    className={`w-full px-4 py-3.5 rounded-2xl border-2 border-slate-200 text-sm font-bold text-slate-900 outline-none transition-colors ${theme.focusClass}`}
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-[11px] font-black text-slate-500 uppercase tracking-wider block">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => switchView("forgot")}
                      className={`text-xs font-bold cursor-pointer hover:underline ${theme.linkClass}`}
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="••••••••"
                      className={`w-full px-4 py-3.5 pr-11 rounded-2xl border-2 border-slate-200 text-sm font-bold text-slate-900 outline-none transition-colors ${theme.focusClass}`}
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <i className={`ti ${showPassword ? "ti-eye-off" : "ti-eye"} text-lg`}></i>
                    </button>
                  </div>
                </div>

                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  disabled={isLoggingIn || isGoogleLoading}
                  className={`w-full py-4 text-white rounded-2xl font-black text-sm shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 ${theme.btnClass} ${
                    isLoggingIn ? "opacity-80" : ""
                  }`}
                >
                  {isLoggingIn && <i className="ti ti-loader animate-spin text-base"></i>}
                  <span>
                    {isLoggingIn
                      ? "Signing In..."
                      : `Sign In to ${activeRole === "examiner" ? "Examiner Vault" : "Student Terminal"}`}
                  </span>
                </motion.button>
              </form>

              <div className="flex items-center gap-3">
                <div className="flex-1 h-px bg-slate-200"></div>
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  OR CONTINUE WITH GOOGLE
                </span>
                <div className="flex-1 h-px bg-slate-200"></div>
              </div>

              <motion.button
                whileTap={{ scale: 0.98 }}
                type="button"
                disabled={isGoogleLoading || isLoggingIn}
                onClick={handleGoogleClick}
                className="w-full py-3.5 bg-white text-slate-800 border-2 border-slate-200 hover:bg-slate-50 hover:border-slate-300 rounded-2xl font-black text-sm flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-60"
              >
                {isGoogleLoading ? (
                  <i className="ti ti-loader animate-spin text-lg text-slate-600"></i>
                ) : (
                  <i className="ti ti-brand-google text-lg text-rose-500"></i>
                )}
                <span>
                  {isGoogleLoading ? "Connecting Google..." : "Continue with Google"}
                </span>
              </motion.button>
            </div>
          )}

          {/* CREATE ACCOUNT VIEW */}
          {modalView === "register" && (
            <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
              <div>
                <label className="text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1 block">
                  Full Legal Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="e.g. Rahul Sharma"
                  className={`w-full px-4 py-3 rounded-2xl border-2 border-slate-200 text-sm font-bold text-slate-900 outline-none ${theme.focusClass}`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className={activeRole === "examiner" ? "sm:col-span-2" : ""}>
                  <label className="text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1 block">
                    {activeRole === "examiner" ? "Coaching / Institution" : "Institution"}{" "}
                    {activeRole === "examiner" && <span className="text-rose-500">*</span>}
                  </label>
                  <input
                    type="text"
                    required={activeRole === "examiner"}
                    value={regCollege}
                    onChange={(e) => setRegCollege(e.target.value)}
                    placeholder={
                      activeRole === "examiner" ? "e.g. Apex Science Academy" : "Optional"
                    }
                    className={`w-full px-4 py-3 rounded-2xl border-2 border-slate-200 text-sm font-bold text-slate-900 outline-none ${theme.focusClass}`}
                  />
                </div>
                {activeRole === "student" && (
                  <div>
                    <label className="text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1 block">
                      Roll No / Student ID <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={40}
                      value={regRoll}
                      onChange={(e) => setRegRoll(e.target.value)}
                      placeholder="e.g. 2026CS001"
                      className={`w-full px-4 py-3 rounded-2xl border-2 border-slate-200 text-sm font-bold text-slate-900 outline-none uppercase ${theme.focusClass}`}
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1 block">
                  Email Address <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="Valid personal or institutional email"
                  className={`w-full px-4 py-3 rounded-2xl border-2 border-slate-200 text-sm font-bold text-slate-900 outline-none ${theme.focusClass}`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-black text-slate-500 uppercase tracking-wider">
                      Password <span className="text-rose-500">*</span>
                    </label>
                    <span
                      className={`text-[10px] font-mono font-bold ${
                        passwordPolicy.length > PASSWORD_MAX_LEN
                          ? "text-rose-600"
                          : passwordPolicy.ok
                          ? "text-emerald-600"
                          : "text-slate-400"
                      }`}
                    >
                      {loginPassword.length}/{PASSWORD_MAX_LEN}
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={PASSWORD_MIN_LEN}
                      maxLength={PASSWORD_MAX_LEN}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="8–25 chars (A-Z, a-z, 0-9, !@#)"
                      className={`w-full pl-4 pr-11 py-3 rounded-2xl border-2 border-slate-200 text-sm font-bold text-slate-900 outline-none ${theme.focusClass}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                    >
                      <i className={`ti ${showPassword ? "ti-eye-off" : "ti-eye"} text-lg`}></i>
                    </button>
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-black text-slate-500 uppercase tracking-wider">
                      Confirm Password <span className="text-rose-500">*</span>
                    </label>
                    {regConfirmPassword.length > 0 && (
                      <span
                        className={`text-[10px] font-bold ${
                          regConfirmPassword === loginPassword
                            ? "text-emerald-600"
                            : "text-rose-600"
                        }`}
                      >
                        {regConfirmPassword === loginPassword ? "Matches" : "Mismatch"}
                      </span>
                    )}
                  </div>
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={PASSWORD_MIN_LEN}
                    maxLength={PASSWORD_MAX_LEN}
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className={`w-full px-4 py-3 rounded-2xl border-2 text-sm font-bold text-slate-900 outline-none ${
                      regConfirmPassword.length > 0 && regConfirmPassword !== loginPassword
                        ? "border-rose-300 focus:border-rose-500"
                        : `border-slate-200 ${theme.focusClass}`
                    }`}
                  />
                </div>
              </div>

              {/* LIVE STRONG PASSWORD POLICY METER & CHECKLIST */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-2.5">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="text-slate-600">Password Strength</span>
                  <span
                    className={
                      passwordPolicy.ok
                        ? "text-emerald-600"
                        : passwordPolicy.score >= 3
                        ? "text-amber-600"
                        : "text-slate-500"
                    }
                  >
                    {passwordPolicy.strengthLabel}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {[1, 2, 3, 4, 5].map((bar) => (
                    <div
                      key={bar}
                      className={`h-1.5 rounded-full transition-colors ${
                        passwordPolicy.score >= bar
                          ? passwordPolicy.ok
                            ? "bg-emerald-500"
                            : passwordPolicy.score >= 3
                            ? "bg-amber-400"
                            : "bg-rose-400"
                          : "bg-slate-200"
                      }`}
                    />
                  ))}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px] font-bold">
                  {[
                    { ok: passwordPolicy.lengthValid, label: "8–25 chars" },
                    { ok: passwordPolicy.hasUpper, label: "Uppercase (A-Z)" },
                    { ok: passwordPolicy.hasLower, label: "Lowercase (a-z)" },
                    { ok: passwordPolicy.hasNumber, label: "Number (0-9)" },
                    { ok: passwordPolicy.hasSymbol, label: "Symbol (!@#$)" },
                    {
                      ok: loginPassword.length > 0 && passwordPolicy.noWhitespace,
                      label: "No spaces",
                    },
                  ].map((rule) => (
                    <div
                      key={rule.label}
                      className={`flex items-center gap-1.5 ${
                        rule.ok ? "text-emerald-700" : "text-slate-400"
                      }`}
                    >
                      <i
                        className={`ti ${
                          rule.ok ? "ti-circle-check-filled text-emerald-500" : "ti-circle text-slate-300"
                        } text-xs shrink-0`}
                      ></i>
                      <span className="truncate">{rule.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              <motion.button
                whileTap={{ scale: 0.98 }}
                type="submit"
                disabled={isLoggingIn}
                className={`w-full py-4 text-white rounded-2xl font-black text-sm shadow-lg mt-2 transition-all cursor-pointer flex items-center justify-center gap-2 ${theme.btnClass} ${
                  isLoggingIn ? "opacity-80" : ""
                }`}
              >
                {isLoggingIn && <i className="ti ti-loader animate-spin text-base"></i>}
                <span>
                  {isLoggingIn
                    ? "Creating Account..."
                    : `Create ${activeRole === "examiner" ? "Examiner" : "Student"} Account`}
                </span>
              </motion.button>
            </form>
          )}

          {/* FORGOT PASSWORD VIEW */}
          {modalView === "forgot" && (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <div>
                <label className="text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1.5 block">
                  Registered Email Address
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="you@institution.edu"
                  className={`w-full px-4 py-3.5 rounded-2xl border-2 border-slate-200 text-sm font-bold text-slate-900 outline-none ${theme.focusClass}`}
                />
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 text-xs text-slate-600 font-medium flex items-start gap-2.5">
                <i className="ti ti-shield-lock text-base text-slate-700 shrink-0 mt-0.5"></i>
                <span>
                  Your new password must be <strong>8–25 characters</strong> with uppercase, lowercase, number, and symbol.
                </span>
              </div>

              <motion.button
                whileTap={{ scale: 0.98 }}
                type="submit"
                disabled={isLoggingIn}
                className="w-full py-4 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl font-black text-sm shadow-md transition-all cursor-pointer"
              >
                {isLoggingIn ? "Sending Reset Link..." : "Send Reset Link"}
              </motion.button>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => switchView("login")}
                  className="text-xs font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  &larr; Back to Sign In
                </button>
                <Link
                  href="/reset-password"
                  className={`text-xs font-bold hover:underline ${theme.linkClass}`}
                >
                  Have a reset code?
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
