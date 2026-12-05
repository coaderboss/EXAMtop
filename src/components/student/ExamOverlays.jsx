// src/components/student/ExamOverlays.jsx
"use client";
import { memo } from "react";
import SmilesViewer from "../SmilesViewer";
import { sanitizeSvg } from "../../lib/sanitizeSvg";

/**
 * ExamiTop Signature Light Overlays:
 * - Zero dark cards, calm matte #EAEFF5 canvas & crisp #FCFDFE porcelain cards
 * - Submitting view uses clean 2D isometric stacked answer sheets + falling ExamiTop seal
 *   giving tactile 3D depth without clutter or bloat.
 */
export const ExamBlockingOverlay = memo(function ExamBlockingOverlay({
  isFetchingTest,
  isSubmitting,
}) {
  return (
    <div className="fixed inset-0 flex flex-col items-center justify-center z-[99999] bg-[#EAEFF5] px-4 select-none">
      <style>{`
        @keyframes spinDash { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
        @keyframes shimmerMove { 0% { transform: translateX(-140%); } 100% { transform: translateX(240%); } }
        @keyframes sheetFloatBack {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-4px); }
        }
        @keyframes sheetFloatFront {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-7px); }
        }
        @keyframes stampPress {
          0%, 100% { transform: translateY(-5px) scale(1); }
          45% { transform: translateY(2px) scale(0.95); }
          60% { transform: translateY(0px) scale(1.04); }
        }
        @keyframes stampRing {
          0% { transform: scale(0.7); opacity: 0; }
          50% { opacity: 0.55; }
          100% { transform: scale(1.45); opacity: 0; }
        }
        @keyframes scanLine {
          0% { transform: translateY(0px); opacity: 0.2; }
          50% { opacity: 0.85; }
          100% { transform: translateY(46px); opacity: 0.2; }
        }
      `}</style>

      {isFetchingTest ? (
        <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-3xl shadow-[0_18px_45px_-12px_rgba(15,23,42,0.12)] p-8 sm:p-10 text-center flex flex-col items-center max-w-sm w-full animate-[fadeIn_0.25s_ease]">
          <div className="relative w-20 h-20 mb-5">
            <div className="absolute inset-0 rounded-full border-2 border-[#D5DCE6]"></div>
            <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-[#185FA5] border-r-[#0D9488] animate-[spinDash_1s_linear_infinite]"></div>
            <div className="absolute inset-3 bg-[#E8F1FA] border border-[#B6D2EE] rounded-full flex items-center justify-center text-[#185FA5]">
              <i className="ti ti-file-download text-2xl"></i>
            </div>
          </div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E8F1FA] border border-[#B6D2EE] text-[#0F4378] text-[10px] font-extrabold uppercase tracking-widest mb-3">
            <span className="w-1.5 h-1.5 rounded-full bg-[#185FA5] animate-ping"></span>
            Preparing Assessment
          </div>
          <h2 className="text-xl font-black text-slate-900 mb-1.5 tracking-tight">
            Loading Question Paper
          </h2>
          <p className="text-xs font-medium text-slate-500 mb-5 leading-relaxed">
            Checking session status and loading paper sections...
          </p>
          <div className="w-full h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden relative">
            <div className="absolute inset-y-0 w-2/5 bg-[#185FA5] rounded-full animate-[shimmerMove_1.4s_infinite]"></div>
          </div>
        </div>
      ) : isSubmitting ? (
        <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-3xl shadow-[0_22px_55px_-14px_rgba(15,23,42,0.14)] p-7 sm:p-10 text-center flex flex-col items-center max-w-md w-full animate-[fadeIn_0.25s_ease]">
          {/* Isometric Tactile 2D Answer-Booklet Stack + Seal Stamp (Gives 3D Paper Depth in Light Mode) */}
          <div
            className="relative w-52 h-44 mb-5 flex items-center justify-center"
            style={{ perspective: "900px" }}
          >
            {/* Isometric Paper Stack Container */}
            <div
              className="relative w-36 h-28"
              style={{
                transform: "rotateX(26deg) rotateZ(-14deg)",
                transformStyle: "preserve-3d",
              }}
            >
              {/* Bottom Sheet Shadow Plate */}
              <div className="absolute inset-0 translate-y-3 translate-x-2 rounded-2xl bg-[#CBD5E1] opacity-65"></div>

              {/* Middle Answer Sheet */}
              <div
                className="absolute inset-0 translate-y-1.5 translate-x-1 rounded-2xl bg-[#EFF3F8] border border-[#CBD5E1]"
                style={{ animation: "sheetFloatBack 2.8s ease-in-out infinite" }}
              ></div>

              {/* Top Crisp Porcelain Booklet Sheet */}
              <div
                className="absolute inset-0 rounded-2xl bg-[#FCFDFE] border-2 border-[#185FA5]/35 shadow-md p-3.5 flex flex-col justify-between overflow-hidden"
                style={{ animation: "sheetFloatFront 2.8s ease-in-out infinite" }}
              >
                {/* Mock Printed Answer Lines + Green Verified Ticks */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0"></span>
                    <div className="h-2 w-16 rounded-full bg-[#DCE4EE]"></div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#185FA5] shrink-0"></span>
                    <div className="h-2 w-20 rounded-full bg-[#DCE4EE]"></div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0"></span>
                    <div className="h-2 w-14 rounded-full bg-[#DCE4EE]"></div>
                  </div>
                </div>

                {/* Soft Optical Verification Scan Beam */}
                <div
                  className="absolute left-2 right-2 top-3 h-0.5 bg-gradient-to-r from-transparent via-[#185FA5] to-transparent rounded-full"
                  style={{ animation: "scanLine 2s ease-in-out infinite" }}
                ></div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                  <span className="text-[8px] font-black uppercase tracking-wider text-slate-400">
                    ExamiTop Sheet
                  </span>
                  <span className="text-[8px] font-black text-emerald-700">
                    LOCKED
                  </span>
                </div>
              </div>
            </div>

            {/* Tactile Descending Verification Seal */}
            <div className="absolute right-6 bottom-3 flex items-center justify-center">
              <div
                className="absolute w-14 h-14 rounded-full border-2 border-emerald-400 pointer-events-none"
                style={{ animation: "stampRing 2.2s ease-out infinite" }}
              ></div>
              <div
                className="relative w-12 h-12 rounded-2xl bg-emerald-600 border-2 border-white shadow-[0_8px_18px_rgba(5,150,105,0.35)] text-white flex items-center justify-center"
                style={{ animation: "stampPress 2.2s ease-in-out infinite" }}
              >
                <i className="ti ti-rosette-discount-check text-2xl"></i>
              </div>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10.5px] font-extrabold uppercase tracking-widest mb-2.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse"></span>
            Submitting Answer Booklet
          </div>

          <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight mb-1.5">
            Evaluating &amp; Saving Your Paper
          </h2>
          <p className="text-xs sm:text-[13px] font-medium text-slate-500 leading-relaxed max-w-xs mb-6">
            Your responses are sealed safely and being verified by the server...
          </p>

          {/* Clean Milestone Strip */}
          <div className="w-full bg-[#EFF3F8] border border-[#CBD5E1] rounded-2xl p-3.5 mb-5 grid grid-cols-3 gap-2 text-[11px] font-bold">
            <div className="flex flex-col items-center gap-1 text-emerald-700">
              <i className="ti ti-circle-check-filled text-base"></i>
              <span>Packed</span>
            </div>
            <div className="flex flex-col items-center gap-1 text-[#185FA5]">
              <i className="ti ti-loader animate-spin text-base"></i>
              <span>Grading</span>
            </div>
            <div className="flex flex-col items-center gap-1 text-slate-400">
              <i className="ti ti-award text-base"></i>
              <span>Receipt</span>
            </div>
          </div>

          <div className="w-full h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden relative">
            <div className="absolute inset-y-0 w-2/5 bg-emerald-600 rounded-full animate-[shimmerMove_1.3s_infinite]"></div>
          </div>
        </div>
      ) : (
        <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-3xl shadow-sm p-8 text-center flex flex-col items-center max-w-xs w-full animate-[fadeIn_0.25s_ease]">
          <div className="relative w-16 h-16 mb-5">
            <div className="absolute inset-0 rounded-full border-[3px] border-[#E2E8F0]"></div>
            <div className="absolute inset-0 rounded-full border-[3px] border-transparent border-t-[#185FA5] animate-[spinDash_0.9s_linear_infinite]"></div>
            <div className="absolute inset-2.5 bg-[#E8F1FA] rounded-full flex items-center justify-center text-[#185FA5]">
              <i className="ti ti-shield-lock text-2xl"></i>
            </div>
          </div>
          <h2 className="text-lg font-black text-slate-900 mb-1 tracking-tight">
            Initializing Portal
          </h2>
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
            Please wait
          </p>
        </div>
      )}
    </div>
  );
});
ExamBlockingOverlay.displayName = "ExamBlockingOverlay";

export const OfflineSavedView = memo(function OfflineSavedView({ onReturnHome }) {
  return (
    <div className="min-h-screen w-full bg-[#EAEFF5] flex items-center justify-center px-4">
      <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-3xl shadow-sm p-8 sm:p-10 text-center max-w-md w-full">
        <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center text-3xl mx-auto mb-4">
          <i className="ti ti-wifi-off"></i>
        </div>
        <h2 className="text-xl font-black text-slate-900 mb-2">
          Connection Lost, But You&apos;re Safe!
        </h2>
        <p className="text-sm font-medium text-slate-600 leading-relaxed mb-6">
          Your answers have been securely saved on this device. Please do not
          clear your browser cache. When internet returns, ExamiTop will sync
          your submission automatically.
        </p>
        <button
          type="button"
          className="w-full py-3 px-4 rounded-xl bg-[#185FA5] hover:bg-[#144E8A] text-white font-extrabold text-sm cursor-pointer transition-colors"
          onClick={onReturnHome}
        >
          Return Home
        </button>
      </div>
    </div>
  );
});
OfflineSavedView.displayName = "OfflineSavedView";

export const FigureZoomModal = memo(function FigureZoomModal({
  zoomFigure,
  onClose,
}) {
  if (!zoomFigure) return null;

  return (
    <div
      className="fixed inset-0 z-[999999] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4 animate-[fadeIn_0.2s_ease]"
      onClick={onClose}
    >
      <div
        className="relative max-w-4xl max-h-[90vh] bg-[#FCFDFE] border border-[#CBD5E1] rounded-3xl p-5 sm:p-6 shadow-2xl overflow-auto flex flex-col items-center"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-[#EFF3F8] hover:bg-slate-200 border border-[#CBD5E1] text-slate-600 flex items-center justify-center active:scale-95 transition-all cursor-pointer"
          onClick={onClose}
        >
          <i className="ti ti-x text-lg"></i>
        </button>
        <div className="mt-4 w-full flex justify-center">
          {(zoomFigure.type === "image" || zoomFigure.type === "url") && (
            <img
              src={zoomFigure.data}
              alt="Zoomed Diagram"
              className="max-w-full max-h-[75vh] object-contain rounded-xl"
            />
          )}
          {zoomFigure.type === "svg" && (
            <div
              dangerouslySetInnerHTML={{ __html: sanitizeSvg(zoomFigure.data) }}
              className="w-full flex justify-center overflow-auto"
            />
          )}
          {zoomFigure.type === "smiles" && (
            <SmilesViewer
              smilesCode={zoomFigure.data}
              width={380}
              height={320}
            />
          )}
          {zoomFigure.type === "tikz" && (
            <img
              src={`https://i.upmath.me/svg/${encodeURIComponent(
                zoomFigure.data.includes("\\begin{tikzpicture}")
                  ? zoomFigure.data
                  : `\\begin{tikzpicture}\n${zoomFigure.data}\n\\end{tikzpicture}`,
              )}`}
              alt="Zoomed TikZ Diagram"
              className="max-w-full max-h-[75vh] object-contain rounded-xl"
            />
          )}
        </div>
      </div>
    </div>
  );
});
FigureZoomModal.displayName = "FigureZoomModal";

/**
 * Upgraded Proctoring Alert Modal with visual 3-Strike Meter & clear action recovery.
 */
export const CheatWarningModal = memo(function CheatWarningModal({
  cheatWarning,
  onResume,
}) {
  if (!cheatWarning) return null;

  const strikeCount = cheatWarning.fatal ? 3 : Number(cheatWarning.count || 1);

  return (
    <div className="fixed inset-0 z-[99999] bg-slate-900/40 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-[#FCFDFE] rounded-3xl border-2 border-rose-400 shadow-[0_24px_60px_-15px_rgba(225,29,72,0.28)] overflow-hidden max-w-md w-full animate-[popIn_0.25s_ease]">
        <div className="h-1.5 w-full bg-rose-600"></div>
        <div className="p-6 sm:p-8 text-center">
          <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center text-3xl mx-auto mb-4">
            <i
              className={`ti ${
                cheatWarning.fatal ? "ti-lock-x" : "ti-shield-exclamation"
              }`}
            ></i>
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10.5px] font-extrabold uppercase tracking-widest mb-2.5">
            Proctoring Guard
          </div>

          <h3 className="text-xl sm:text-2xl font-black text-slate-900 mb-2">
            {cheatWarning.fatal
              ? "Assessment Locked & Auto-Submitting"
              : "Focus Violation Detected"}
          </h3>

          <p className="text-sm font-medium text-slate-600 leading-relaxed mb-5">
            {cheatWarning.msg}
          </p>

          {/* Visual 3-Strike Progress Meter */}
          <div className="bg-[#EFF3F8] border border-[#CBD5E1] rounded-2xl p-4 mb-6">
            <div className="flex items-center justify-between text-xs font-extrabold text-slate-700 mb-2">
              <span>Violation Strikes</span>
              <span className="text-rose-700">
                {strikeCount} of 3 {cheatWarning.fatal ? "(Limit Reached)" : ""}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={`h-2.5 rounded-full transition-all ${
                    idx <= strikeCount ? "bg-rose-600" : "bg-slate-200"
                  }`}
                ></div>
              ))}
            </div>
            <div className="text-[11px] font-semibold text-slate-500 mt-2">
              {cheatWarning.fatal
                ? "Maximum warnings reached. Submitting your saved paper automatically..."
                : "Please stay inside this exam window. On the 3rd strike, your paper will submit automatically."}
            </div>
          </div>

          {!cheatWarning.fatal && (
            <button
              type="button"
              className="w-full py-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white font-black text-sm cursor-pointer transition-all shadow-sm flex items-center justify-center gap-2"
              onClick={onResume}
            >
              <i className="ti ti-shield-check text-base"></i>
              <span>I Understand, Resume Exam</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
CheatWarningModal.displayName = "CheatWarningModal";

export const SystemAlertModal = memo(function SystemAlertModal({
  sysModal,
  onClose,
}) {
  if (!sysModal) return null;

  const isError = sysModal.type === "error";
  const isWarning = sysModal.type === "warning";
  const isConfirm = sysModal.type === "confirm";

  return (
    <div className="fixed inset-0 z-[999999] bg-slate-900/35 backdrop-blur-sm flex items-center justify-center p-4">
      <style>{`
        @keyframes popIn { 0% { opacity: 0; transform: scale(0.94) translateY(10px); } 100% { opacity: 1; transform: scale(1) translateY(0); } }
      `}</style>
      <div className="bg-[#FCFDFE] border border-[#CBD5E1] rounded-3xl shadow-2xl max-w-md w-full overflow-hidden p-7 text-center animate-[popIn_0.25s_ease]">
        <div
          className={`w-14 h-14 rounded-2xl mx-auto mb-4 flex items-center justify-center text-2xl border ${
            isError
              ? "bg-rose-50 text-rose-600 border-rose-200"
              : isWarning || isConfirm
                ? "bg-amber-50 text-amber-600 border-amber-200"
                : "bg-emerald-50 text-emerald-600 border-emerald-200"
          }`}
        >
          <i
            className={`ti ${
              isError
                ? "ti-shield-x"
                : isWarning || isConfirm
                  ? "ti-alert-triangle"
                  : "ti-shield-check"
            }`}
          ></i>
        </div>

        <h3 className="text-xl font-black text-slate-900 mb-2">
          {isError
            ? "Security Alert"
            : isConfirm
              ? "Confirm Action"
              : isWarning
                ? "Notice"
                : "Success"}
        </h3>
        <p className="text-sm font-medium text-slate-600 leading-relaxed mb-6">
          {sysModal.msg}
        </p>

        <div className="flex items-center gap-2.5">
          {isConfirm && (
            <button
              type="button"
              className="flex-1 py-3 rounded-xl font-bold text-sm text-slate-700 bg-[#EFF3F8] hover:bg-slate-200/80 border border-[#CBD5E1] cursor-pointer transition-colors"
              onClick={onClose}
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            className={`flex-1 py-3 rounded-xl font-black text-sm text-white cursor-pointer transition-colors ${
              isError
                ? "bg-rose-600 hover:bg-rose-700"
                : isWarning || isConfirm
                  ? "bg-amber-600 hover:bg-amber-700"
                  : "bg-[#185FA5] hover:bg-[#144E8A]"
            }`}
            onClick={() => {
              const action = sysModal.action;
              onClose();
              if (action) action();
            }}
          >
            {isConfirm
              ? "Confirm Exit"
              : isError || isWarning
                ? "Acknowledge"
                : "Continue"}
          </button>
        </div>
      </div>
    </div>
  );
});
SystemAlertModal.displayName = "SystemAlertModal";
