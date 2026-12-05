// src/components/student/JoinGatewayView.jsx
"use client";
import { memo } from "react";

const JoinGatewayView = memo(function JoinGatewayView({
  currentUser,
  name,
  roll,
  code,
  joinError,
  isFetchingTest,
  pendingDraftPrompt,
  onChangeName,
  onChangeRoll,
  onChangeCode,
  onKeyDownJoin,
  onJoinTest,
  onResumePendingDraft,
  onDismissPendingDraft,
  onGoLogin,
}) {
  return (
    <div className="relative max-w-[460px] mx-auto mt-4 sm:mt-10 animate-[fadeIn_0.35s_ease]">
      <div className="bg-[#FCFDFE] rounded-3xl shadow-[0_20px_50px_-15px_rgba(15,23,42,0.12)] border border-[#CBD5E1] overflow-hidden p-6 sm:p-8 transition-all">
        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E8F1FA] border border-[#B6D2EE] text-[#0F4378] text-[10.5px] font-extrabold uppercase tracking-widest mb-4">
            <span className="w-2 h-2 rounded-full bg-[#185FA5] animate-pulse"></span>
            ExamiTop Assessment Gateway
          </div>

          <div className="w-14 h-14 bg-[#E8F1FA] border border-[#B6D2EE] text-[#185FA5] rounded-2xl flex items-center justify-center text-2xl font-black mx-auto mb-3.5">
            <i className="ti ti-shield-check"></i>
          </div>
          <h1 className="text-2xl sm:text-[26px] font-black text-slate-900 tracking-tight mb-1.5">
            Join Examination
          </h1>
          <p className="text-xs sm:text-[13px] font-medium text-slate-600 leading-relaxed">
            Enter your roll number and the 6-character code to begin.
          </p>
        </div>

        {currentUser && (
          <div className="mb-5 bg-[#EFF3F8] border border-[#CBD5E1] rounded-2xl p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#185FA5] text-white font-black text-base flex items-center justify-center shrink-0">
                {currentUser.displayName
                  ? currentUser.displayName.charAt(0).toUpperCase()
                  : "S"}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-black text-slate-900 truncate">
                  {currentUser.displayName || "Authenticated Student"}
                </div>
                <div className="text-[11px] font-medium text-slate-500 truncate">
                  {currentUser.email || "Verified Candidate"}
                </div>
              </div>
            </div>
            <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-extrabold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
              <i className="ti ti-circle-check-filled text-emerald-600 text-xs"></i>{" "}
              Verified
            </span>
          </div>
        )}

        <div className="space-y-4 mb-6">
          <div>
            <label className="text-[11px] font-extrabold text-slate-600 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <i className="ti ti-user text-slate-500 text-sm"></i> Full Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => onChangeName(e.target.value)}
              placeholder="e.g. Rahul Kumar"
              disabled={!!currentUser}
              onKeyDown={onKeyDownJoin}
              className={`w-full px-4 py-3 rounded-xl border border-[#CBD5E1] text-sm font-bold text-slate-900 outline-none focus:border-[#185FA5] focus:ring-4 focus:ring-[#185FA5]/10 transition-all ${currentUser ? "bg-[#EFF3F8] text-slate-500 cursor-not-allowed" : "bg-[#FCFDFE]"}`}
            />
          </div>

          <div>
            <label className="text-[11px] font-extrabold text-slate-600 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <i className="ti ti-id text-slate-500 text-sm"></i> Roll Number /
              Candidate ID
            </label>
            <input
              type="text"
              value={roll}
              onChange={(e) => onChangeRoll(e.target.value)}
              placeholder="e.g. 2024CS001"
              onKeyDown={onKeyDownJoin}
              className="w-full px-4 py-3 rounded-xl border border-[#CBD5E1] text-sm font-bold text-slate-900 outline-none focus:border-[#185FA5] focus:ring-4 focus:ring-[#185FA5]/10 transition-all bg-[#FCFDFE]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[11px] font-extrabold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                <i className="ti ti-key text-slate-500 text-sm"></i> 6-Digit
                Test Code
              </label>
              <span
                className={`text-[10px] font-black uppercase tracking-wider ${code.length === 6 ? "text-emerald-700" : "text-slate-500"}`}
              >
                {code.length === 6
                  ? "✓ Ready"
                  : `${code.length}/6 Characters`}
              </span>
            </div>
            <div className="relative">
              <input
                type="text"
                value={code}
                onChange={(e) =>
                  onChangeCode(
                    e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                  )
                }
                placeholder="• • • • • •"
                maxLength="6"
                onKeyDown={onKeyDownJoin}
                className={`w-full px-4 py-3.5 rounded-2xl border-2 text-2xl font-black text-center text-slate-900 tracking-[0.35em] uppercase outline-none transition-all placeholder:tracking-widest placeholder:text-slate-300 ${
                  code.length === 6
                    ? "border-emerald-500 bg-emerald-50/40 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-500/10"
                    : "border-[#CBD5E1] bg-[#EFF3F8] focus:border-[#185FA5] focus:bg-[#FCFDFE] focus:ring-4 focus:ring-[#185FA5]/10"
                }`}
              />
              {code.length === 6 && (
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-emerald-600 text-lg pointer-events-none">
                  <i className="ti ti-check"></i>
                </div>
              )}
            </div>
          </div>
        </div>

        {pendingDraftPrompt && (
          <div className="mb-5 bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-center justify-between gap-3 animate-[fadeIn_0.2s_ease]">
            <div className="min-w-0">
              <div className="text-[11px] font-black text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                <i className="ti ti-history text-amber-600 text-sm"></i>
                Unfinished Draft Saved
              </div>
              <div className="text-xs font-bold text-amber-950 truncate mt-0.5">
                Code: <span className="font-mono">{pendingDraftPrompt.code}</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onResumePendingDraft}
                disabled={isFetchingTest}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-black transition-all cursor-pointer active:scale-95"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={onDismissPendingDraft}
                title="Dismiss saved draft"
                className="p-1.5 rounded-lg text-amber-800 hover:bg-amber-100 cursor-pointer"
              >
                <i className="ti ti-x text-sm"></i>
              </button>
            </div>
          </div>
        )}

        {joinError && (
          <div className="bg-rose-50 text-rose-700 px-4 py-3 rounded-2xl text-[12.5px] font-bold mb-6 border border-rose-200 flex items-center gap-2.5 animate-[fadeIn_0.2s_ease]">
            <i className="ti ti-alert-triangle text-rose-600 text-lg shrink-0"></i>
            <span className="leading-snug">{joinError}</span>
          </div>
        )}

        {!currentUser ? (
          <div className="space-y-3">
            <div className="bg-amber-50 border border-amber-200 text-amber-900 p-3.5 rounded-2xl text-xs font-bold flex items-center gap-2.5">
              <i className="ti ti-lock text-base text-amber-700 shrink-0"></i>
              <span>Please login with your student account to continue.</span>
            </div>
            <button
              type="button"
              className="w-full py-3.5 bg-[#185FA5] hover:bg-[#144E8A] text-white font-black text-[15px] rounded-xl shadow-sm shadow-[#185FA5]/20 transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
              onClick={onGoLogin}
            >
              <i className="ti ti-login text-lg"></i> Login to Take Exam
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="w-full py-3.5 bg-[#185FA5] hover:bg-[#144E8A] text-white font-black text-[15px] rounded-xl shadow-sm shadow-[#185FA5]/20 transition-all active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            onClick={onJoinTest}
            disabled={!name.trim() || !code.trim() || isFetchingTest}
          >
            <span>Enter Assessment Hall</span>
            <i className="ti ti-arrow-right text-lg"></i>
          </button>
        )}

        <div className="mt-6 pt-4 border-t border-[#E2E8F0] flex items-center justify-center gap-2 text-[11px] font-bold text-slate-500">
          <i className="ti ti-shield-lock text-emerald-600 text-sm"></i>
          <span>ExamiTop Verified Hall &bull; Auto-Saved Session</span>
        </div>
      </div>
    </div>
  );
});
JoinGatewayView.displayName = "JoinGatewayView";

export default JoinGatewayView;
