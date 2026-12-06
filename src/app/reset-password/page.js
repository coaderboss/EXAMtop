// src/app/reset-password/page.js
"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { useAuth } from "../../context/AuthContext";
import {
  evaluatePasswordPolicy,
  PASSWORD_MIN_LEN,
  PASSWORD_MAX_LEN,
} from "../../lib/passwordPolicy";

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { verifyResetCode, completePasswordReset } = useAuth();

  const urlCode = (searchParams.get("oobCode") || "").trim();
  const [manualCode, setManualCode] = useState("");
  const activeCode = urlCode || manualCode.trim();

  const [verifiedEmail, setVerifiedEmail] = useState("");
  const [isVerifying, setIsVerifying] = useState(Boolean(urlCode));
  const [verifyError, setVerifyError] = useState("");

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [resetDone, setResetDone] = useState(false);

  useEffect(() => {
    if (!urlCode) return;
    let mounted = true;
    (async () => {
      const res = await verifyResetCode(urlCode);
      if (!mounted) return;
      if (res?.success) {
        setVerifiedEmail(res.email || "");
        setVerifyError("");
      } else {
        setVerifyError(
          res?.error || "This reset link has expired or already been used.",
        );
      }
      setIsVerifying(false);
    })();
    return () => {
      mounted = false;
    };
  }, [urlCode, verifyResetCode]);

  const handleManualVerify = async (e) => {
    e.preventDefault();
    const code = manualCode.trim();
    if (!code) {
      setVerifyError("Please paste the reset code from your email link.");
      return;
    }
    setIsVerifying(true);
    setVerifyError("");
    const res = await verifyResetCode(code);
    if (res?.success) {
      setVerifiedEmail(res.email || "");
      setVerifyError("");
    } else {
      setVerifyError(
        res?.error || "Invalid or expired reset code. Request a fresh link.",
      );
    }
    setIsVerifying(false);
  };

  const passwordPolicy = evaluatePasswordPolicy(newPassword);

  const handleSubmitNewPassword = async (e) => {
    e.preventDefault();
    setSubmitError("");
    if (!activeCode) {
      setSubmitError("Missing password reset code.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setSubmitError("Passwords do not match.");
      return;
    }
    if (!passwordPolicy.ok) {
      setSubmitError(passwordPolicy.error);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await completePasswordReset(activeCode, newPassword);
      if (!res?.success) {
        setSubmitError(res?.error || "Failed to update password.");
      } else {
        setResetDone(true);
        setTimeout(() => {
          router.replace("/login");
        }, 1600);
      }
    } catch (err) {
      setSubmitError(err?.message || "Could not update password.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const showPasswordForm =
    !resetDone && Boolean(verifiedEmail) && !verifyError && !isVerifying;

  return (
    <div className="min-h-[calc(100vh-65px)] flex items-center justify-center px-4 py-8 sm:p-10 bg-gradient-to-br from-slate-950 via-[#0d2247] to-[#185FA5] relative overflow-hidden">
      <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-sky-400/20 blur-[130px] pointer-events-none" />
      <div className="absolute bottom-0 right-0 w-96 h-96 rounded-full bg-indigo-400/20 blur-[130px] pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md bg-white rounded-[28px] shadow-2xl border border-white/60 p-6 sm:p-8 relative z-10 space-y-5"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 text-[#185FA5] border border-sky-200 text-[11px] font-black uppercase tracking-wider">
            <i className="ti ti-shield-lock text-sm"></i>
            Password Recovery
          </span>
          <Link
            href="/login"
            className="text-xs font-bold text-slate-500 hover:text-slate-900"
          >
            Back to Login
          </Link>
        </div>

        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            {resetDone ? "Password Updated" : "Set Strong Password"}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 font-medium mt-1">
            {resetDone
              ? "Redirecting you back to sign in safely..."
              : verifiedEmail
              ? `Resetting credentials for ${verifiedEmail}`
              : "Enforce 8–25 characters with uppercase, lowercase, number, and symbol."}
          </p>
        </div>

        {isVerifying && (
          <div className="py-8 flex flex-col items-center justify-center gap-3 text-slate-600">
            <i className="ti ti-loader animate-spin text-3xl text-[#185FA5]"></i>
            <span className="text-xs font-bold">
              Verifying secure reset token...
            </span>
          </div>
        )}

        {verifyError && !isVerifying && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 space-y-3">
            <div className="flex items-start gap-2.5 text-xs font-bold text-rose-700">
              <i className="ti ti-alert-triangle text-base shrink-0 mt-0.5"></i>
              <span>{verifyError}</span>
            </div>
            <Link
              href="/login"
              className="inline-flex items-center justify-center w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition-colors"
            >
              Request Fresh Reset Link
            </Link>
          </div>
        )}

        {!urlCode && !verifiedEmail && !isVerifying && !resetDone && (
          <form onSubmit={handleManualVerify} className="space-y-4">
            <div>
              <label className="text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1.5 block">
                Reset Code (oobCode)
              </label>
              <input
                type="text"
                required
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Paste reset code from email URL"
                className="w-full px-4 py-3.5 rounded-2xl border-2 border-slate-200 focus:border-[#185FA5] text-sm font-bold text-slate-900 outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full py-3.5 rounded-2xl bg-[#185FA5] hover:bg-[#0C447C] text-white font-black text-sm shadow-lg cursor-pointer transition-colors"
            >
              Verify Reset Code
            </button>
          </form>
        )}

        {resetDone && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-start gap-3 text-emerald-800 text-xs font-bold">
            <i className="ti ti-circle-check-filled text-xl text-emerald-600 shrink-0"></i>
            <div>
              Your password has been upgraded successfully. Taking you to the login portal now.
            </div>
          </div>
        )}

        {showPasswordForm && (
          <form onSubmit={handleSubmitNewPassword} className="space-y-4">
            {submitError && (
              <div className="bg-rose-50 text-rose-700 p-3.5 rounded-2xl text-xs font-bold flex items-start gap-2 border border-rose-200">
                <i className="ti ti-alert-triangle text-sm shrink-0 mt-0.5"></i>
                <span>{submitError}</span>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-black text-slate-500 uppercase tracking-wider">
                  New Password
                </label>
                <span
                  className={`text-[10px] font-mono font-bold ${
                    passwordPolicy.ok ? "text-emerald-600" : "text-slate-400"
                  }`}
                >
                  {newPassword.length}/{PASSWORD_MAX_LEN}
                </span>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={PASSWORD_MIN_LEN}
                  maxLength={PASSWORD_MAX_LEN}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="8–25 chars (A-Z, a-z, 0-9, !@#)"
                  className="w-full pl-4 pr-11 py-3.5 rounded-2xl border-2 border-slate-200 focus:border-[#185FA5] text-sm font-bold text-slate-900 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <i className={`ti ${showPassword ? "ti-eye-off" : "ti-eye"} text-lg`}></i>
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-black text-slate-500 uppercase tracking-wider">
                  Confirm New Password
                </label>
                {confirmPassword.length > 0 && (
                  <span
                    className={`text-[10px] font-bold ${
                      confirmPassword === newPassword ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    {confirmPassword === newPassword ? "Matches" : "Mismatch"}
                  </span>
                )}
              </div>
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={PASSWORD_MIN_LEN}
                maxLength={PASSWORD_MAX_LEN}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full px-4 py-3.5 rounded-2xl border-2 border-slate-200 focus:border-[#185FA5] text-sm font-bold text-slate-900 outline-none"
              />
            </div>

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
              <div className="grid grid-cols-2 gap-1.5 text-[11px] font-bold">
                {[
                  { ok: passwordPolicy.lengthValid, label: "8–25 chars" },
                  { ok: passwordPolicy.hasUpper, label: "Uppercase (A-Z)" },
                  { ok: passwordPolicy.hasLower, label: "Lowercase (a-z)" },
                  { ok: passwordPolicy.hasNumber, label: "Number (0-9)" },
                  { ok: passwordPolicy.hasSymbol, label: "Symbol (!@#$)" },
                  {
                    ok: newPassword.length > 0 && passwordPolicy.noWhitespace,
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
              disabled={isSubmitting}
              className="w-full py-4 rounded-2xl bg-[#185FA5] hover:bg-[#0C447C] text-white font-black text-sm shadow-lg cursor-pointer transition-all flex items-center justify-center gap-2 disabled:opacity-75"
            >
              {isSubmitting && <i className="ti ti-loader animate-spin text-base"></i>}
              <span>{isSubmitting ? "Updating Password..." : "Save Strong Password"}</span>
            </motion.button>
          </form>
        )}
      </motion.div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-950 text-white">
          <i className="ti ti-loader animate-spin text-3xl text-sky-400"></i>
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
