// src/app/onboarding/page.js
"use client";
import { useState, useEffect } from "react";
import { useAuth } from "../../context/AuthContext";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";

export default function Onboarding() {
  const { currentUser, userRole, loading, lockUserProfile } = useAuth();
  const router = useRouter();

  const [legalNameOverride, setLegalNameOverride] = useState(null);
  const [identifier, setIdentifier] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const legalName =
    legalNameOverride !== null
      ? legalNameOverride
      : currentUser?.displayName || "";

  useEffect(() => {
    if (loading) return;
    if (!currentUser) {
      router.replace("/");
      return;
    }
    if (currentUser.profileLocked || userRole === "admin") {
      router.replace(
        userRole === "examiner"
          ? "/dashboard"
          : userRole === "admin"
            ? "/admin"
            : "/student-dashboard",
      );
    }
  }, [currentUser, loading, userRole, router]);

  const handleLockProfile = async (e) => {
    e?.preventDefault?.();
    setError("");
    const cleanName = legalName.trim();
    const cleanIdent = identifier.trim();

    if (cleanName.length < 2) {
      setError("Official Full Name is required (at least 2 characters).");
      return;
    }
    if (userRole === "examiner" && cleanIdent.length < 2) {
      setError("Institution / Coaching name is required for Examiners.");
      return;
    }
    if (userRole !== "examiner" && cleanIdent.length < 2) {
      setError("Roll Number / Student ID is required (at least 2 characters).");
      return;
    }

    setIsSaving(true);
    try {
      const res = await lockUserProfile(cleanName, cleanIdent);
      if (!res?.success) {
        setError(res?.error || "Failed to lock profile. Please retry.");
        setIsSaving(false);
        return;
      }

      const finalRole = res.profile?.role || userRole;
      router.replace(finalRole === "examiner" ? "/dashboard" : "/student-dashboard");
    } catch {
      setError("Failed to secure profile. Please try again.");
      setIsSaving(false);
    }
  };

  if (loading || !currentUser) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center bg-slate-50">
        <div className="w-11 h-11 border-[3px] border-[#185FA5] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const isExaminer = userRole === "examiner";
  const previewName = legalName.trim() || "Your Official Name";
  const previewIdent = isExaminer
    ? identifier.trim() || "Your Academy / Institute"
    : identifier.trim().toUpperCase() || "N/A";

  return (
    <div className="min-h-[86vh] px-4 py-8 sm:py-14 flex items-center justify-center bg-gradient-to-b from-[#eef5ff] via-white to-slate-50 relative overflow-hidden">
      {/* Ambient Radial Lights */}
      <div
        className={`absolute -top-24 left-[10%] w-80 h-80 rounded-full blur-[110px] pointer-events-none ${
          isExaminer ? "bg-emerald-400/20" : "bg-sky-400/20"
        }`}
      />
      <div className="absolute bottom-0 right-[8%] w-72 h-72 rounded-full bg-indigo-400/15 blur-[110px] pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-4xl rounded-[28px] sm:rounded-[34px] bg-white/85 backdrop-blur-2xl border border-white shadow-[0_32px_80px_-20px_rgba(15,23,42,0.18)] overflow-hidden grid grid-cols-1 md:grid-cols-12 relative z-10"
      >
        {/* LEFT COLUMN: LIVE DIGITAL IDENTITY CARD PREVIEW */}
        <div
          className={`md:col-span-5 p-6 sm:p-8 flex flex-col justify-between border-b md:border-b-0 md:border-r ${
            isExaminer
              ? "bg-gradient-to-br from-emerald-50/95 via-[#f6fefb] to-teal-50/90 border-emerald-100"
              : "bg-gradient-to-br from-sky-50/95 via-[#f8fbff] to-indigo-50/90 border-blue-100"
          }`}
        >
          <div>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider mb-4 ${
                isExaminer
                  ? "bg-emerald-100/90 text-emerald-700 border-emerald-200"
                  : "bg-blue-100/90 text-[#185FA5] border-blue-200"
              }`}
            >
              <i className={`ti ${isExaminer ? "ti-briefcase" : "ti-shield-check"} text-xs`}></i>
              {isExaminer ? "Examiner Verification" : "Candidate Identity Card"}
            </span>

            <h2 className="text-xl sm:text-2xl font-black text-slate-900 mb-2 leading-tight">
              {isExaminer ? "Set Up Your Educator Profile" : "Lock Your Official Exam Identity"}
            </h2>
            <p className="text-xs text-slate-600 font-medium leading-relaxed mb-6">
              {isExaminer
                ? "We use this to display your institute on live exams and issue your unique Educator Radar ID."
                : "This official name is permanently stamped on your answer scripts, rankings, and scorecards."}
            </p>

            {/* Live Frosted Preview Card */}
            <div className="rounded-2xl p-4 sm:p-5 bg-white/90 border border-white shadow-[0_16px_36px_-14px_rgba(15,23,42,0.16)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center text-white font-black text-sm shrink-0 ${
                      isExaminer ? "bg-emerald-600" : "bg-[#185FA5]"
                    }`}
                  >
                    {previewName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono font-bold text-slate-400 uppercase">
                      {isExaminer ? "Educator Badge" : "Student Record"}
                    </div>
                    <div className="text-sm font-black text-slate-900 truncate">
                      {previewName}
                    </div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[9px] font-black uppercase shrink-0">
                  Preview
                </span>
              </div>

              <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] font-bold">
                <span className="text-slate-500">
                  {isExaminer ? "Academy" : "Roll / ID"}
                </span>
                <span className="text-slate-800 truncate max-w-[165px]">{previewIdent}</span>
              </div>

              {isExaminer && (
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="text-slate-500">Radar ID</span>
                  <span className="font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                    EXT-AUTO
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-200/70 flex items-center gap-2 text-[11px] font-bold text-rose-700">
            <i className="ti ti-lock-bolt text-sm shrink-0"></i>
            <span>Irreversible once locked to prevent impersonation.</span>
          </div>
        </div>

        {/* RIGHT COLUMN: INTERACTIVE FORM */}
        <div className="md:col-span-7 p-6 sm:p-9 flex flex-col justify-center">
          <div className="mb-6">
            <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 mb-1">
              Final Onboarding Step
            </div>
            <h1 className="text-2xl font-black text-slate-900">Confirm Official Details</h1>
          </div>

          {error && (
            <div className="mb-5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-start gap-2">
              <i className="ti ti-alert-triangle text-sm shrink-0 mt-0.5"></i>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLockProfile} className="space-y-4">
            <div>
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                Official Full Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={legalName}
                onChange={(e) => setLegalNameOverride(e.target.value)}
                placeholder="e.g. Rahul Sharma"
                className={`w-full px-4 py-3 rounded-xl border-2 border-slate-200 text-sm font-bold text-slate-900 outline-none transition-colors ${
                  isExaminer ? "focus:border-emerald-600" : "focus:border-[#185FA5]"
                }`}
              />
            </div>

            <div>
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                {isExaminer
                  ? "Coaching / Institution Name"
                  : "Roll Number / Student ID"}{" "}
                <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={isExaminer ? 120 : 40}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={isExaminer ? "e.g. Apex Physics Academy" : "e.g. 2026CS001"}
                className={`w-full px-4 py-3 rounded-xl border-2 border-slate-200 text-sm font-bold text-slate-900 outline-none transition-colors ${
                  !isExaminer
                    ? "uppercase focus:border-[#185FA5]"
                    : "focus:border-emerald-600"
                }`}
              />
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600 font-medium flex items-start gap-2.5">
              <i className="ti ti-info-circle text-[#185FA5] text-base shrink-0 mt-0.5"></i>
              <span>
                Signed in as <strong className="text-slate-800">{currentUser.email}</strong>. After locking, you will be redirected straight to your dashboard.
              </span>
            </div>

            <motion.button
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
              type="submit"
              disabled={isSaving}
              className={`w-full py-4 rounded-2xl text-white font-black text-sm shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer ${
                isExaminer
                  ? "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/25"
                  : "bg-[#185FA5] hover:bg-[#0C447C] shadow-[#185FA5]/25"
              } ${isSaving ? "opacity-75" : ""}`}
            >
              <i className={`ti ${isSaving ? "ti-loader animate-spin" : "ti-lock"} text-base`}></i>
              <span>{isSaving ? "Securing Identity..." : "Confirm & Lock Profile"}</span>
            </motion.button>
          </form>
        </div>
      </motion.div>
    </div>
  );
}
