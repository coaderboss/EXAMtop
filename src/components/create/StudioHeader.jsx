// src/components/create/StudioHeader.jsx
"use client";

function JsonHubDropdown({
  isOpen,
  onClose,
  onOpenStudio,
  onFileUpload,
  onDownloadTemplate,
  onOpenGuide,
  compact = false,
}) {
  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-[140]" onClick={onClose}></div>
      <div
        className={`absolute right-0 top-full mt-2 ${
          compact ? "w-60" : "w-64"
        } bg-white border border-slate-200 shadow-2xl rounded-2xl p-2 z-[150] animate-[fadeIn_0.15s_ease]`}
      >
        <div className="px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-100 mb-1">
          JSON Import &amp; Studio
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenStudio();
          }}
          className="w-full text-left px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 rounded-xl flex items-center gap-2.5 transition-colors"
        >
          <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
            <i className="ti ti-code"></i>
          </div>
          <div>
            <div className="font-bold">Smart JSON Studio</div>
            {!compact && (
              <div className="text-[10px] text-slate-400 font-normal">
                Paste, auto-repair &amp; validate
              </div>
            )}
          </div>
        </button>

        <label className="w-full text-left px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-600 rounded-xl flex items-center gap-2.5 transition-colors cursor-pointer">
          <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
            <i className="ti ti-upload"></i>
          </div>
          <div>
            <div className="font-bold">Upload JSON File</div>
            {!compact && (
              <div className="text-[10px] text-slate-400 font-normal">
                Direct .json file import
              </div>
            )}
          </div>
          <input
            type="file"
            accept=".json"
            onChange={(e) => {
              onClose();
              onFileUpload(e);
            }}
            className="hidden"
          />
        </label>

        <button
          type="button"
          onClick={() => {
            onClose();
            onDownloadTemplate();
          }}
          className="w-full text-left px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-600 rounded-xl flex items-center gap-2.5 transition-colors"
        >
          <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
            <i className="ti ti-download"></i>
          </div>
          <div>
            <div className="font-bold">Download Template</div>
            {!compact && (
              <div className="text-[10px] text-slate-400 font-normal">
                Sample JSON format file
              </div>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenGuide();
          }}
          className="w-full text-left px-3 py-2.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50 rounded-xl flex items-center gap-2.5 transition-colors border-t border-slate-100 mt-1 pt-2"
        >
          <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <i className="ti ti-help-circle"></i>
          </div>
          <div>
            <div className="font-bold">Schema Guide &amp; FAQs</div>
            {!compact && (
              <div className="text-[10px] text-indigo-400 font-normal">
                LaTeX &amp; formatting help
              </div>
            )}
          </div>
        </button>
      </div>
    </>
  );
}

export default function StudioHeader({
  title,
  setTitle,
  isOffline,
  toggleOffline,
  activeTab,
  setActiveTab,
  hasReviewedSettings,
  setHasReviewedSettings,
  setIsSidebarOpen,
  openJsonStudio,
  jsonHubOpen,
  setJsonHubOpen,
  handleFileUpload,
  downloadTemplate,
  openGuideModal,
  isFetchingQuota,
  isUnlimited,
  userQuota,
  saveTest,
  isProcessingSave,
  draftSyncState = "idle",
}) {
  const isOutOfTokens =
    !isOffline && !isFetchingQuota && !isUnlimited && userQuota <= 0;

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/90 shadow-xs px-3 sm:px-6 py-2 sm:py-3 transition-all">
      <div className="max-w-[1700px] mx-auto">
        {/* DESKTOP & TABLET VIEW (>= 768px) */}
        <div className="max-md:hidden flex items-center justify-between gap-3 lg:gap-4 w-full">
          {/* Left: Brand + Title + Cloud Pill */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setIsSidebarOpen((prev) => !prev)}
              className="lg:hidden p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors shrink-0"
              title="Toggle Questions Drawer"
            >
              <i className="ti ti-layout-sidebar text-base"></i>
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-blue-600/20 shrink-0">
                <i className="ti ti-pencil text-base sm:text-lg"></i>
              </div>
              <div className="min-w-0">
                <div className="text-[9px] sm:text-[10px] font-black tracking-widest uppercase text-slate-400 truncate">
                  Assessment Studio
                </div>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Untitled Assessment..."
                  className="text-sm sm:text-base font-black text-slate-900 bg-transparent border-none outline-none truncate placeholder:text-slate-400 w-[140px] md:w-[180px] lg:w-[240px] xl:w-[300px]"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={toggleOffline}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase tracking-widest border transition-all shrink-0 ${
                isOffline
                  ? "bg-amber-50 text-amber-700 border-amber-200"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
              }`}
              title={
                isOffline
                  ? "Currently in Local Offline Mode"
                  : "Syncing to ExamiTop Cloud"
              }
            >
              <i
                className={`ti ${isOffline ? "ti-wifi-off" : "ti-cloud"} text-xs`}
              ></i>
              <span>{isOffline ? "Offline" : "Cloud"}</span>
            </button>

            {draftSyncState !== "idle" && (
              <span
                className={`max-xl:hidden inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                  draftSyncState === "saving"
                    ? "bg-blue-50 text-blue-600 border-blue-200"
                    : "bg-slate-100 text-slate-500 border-slate-200"
                }`}
                title="Local draft auto-sync status"
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    draftSyncState === "saving"
                      ? "bg-blue-500 animate-pulse"
                      : "bg-emerald-500"
                  }`}
                ></span>
                <span>{draftSyncState === "saving" ? "Saving..." : "Saved"}</span>
              </span>
            )}
          </div>

          {/* Center: View Mode Segmented Controls */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/80 shadow-inner shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("editor")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                activeTab === "editor"
                  ? "bg-white text-blue-600 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <i className="ti ti-edit text-sm"></i>
              <span>Editor</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("settings");
                setHasReviewedSettings(true);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                activeTab === "settings"
                  ? "bg-white text-blue-600 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <i className="ti ti-settings text-sm"></i>
              <span>Settings</span>
              {!hasReviewedSettings && (
                <span
                  className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"
                  title="Settings review recommended"
                ></span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("preview")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                activeTab === "preview"
                  ? "bg-white text-blue-600 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <i className="ti ti-eye text-sm"></i>
              <span>Student View</span>
            </button>
            <button
              type="button"
              onClick={openJsonStudio}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                activeTab === "json"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100 hover:text-indigo-900"
              }`}
            >
              <i className="ti ti-code text-sm"></i>
              <span className="font-black">JSON Studio</span>
            </button>
          </div>

          {/* Right: Guide + JSON Hub + Tokens + Publish */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => openGuideModal("json")}
              className="px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 shadow-2xs cursor-pointer"
              title="Open Assessment & JSON Guide"
            >
              <i className="ti ti-book text-sm text-indigo-600"></i>
              <span className="font-bold">Page Guide</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setJsonHubOpen((prev) => !prev)}
                className={`px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border shadow-2xs cursor-pointer ${
                  jsonHubOpen
                    ? "bg-indigo-600 text-white border-indigo-600"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200"
                }`}
                title="JSON Tools & Smart Studio"
              >
                <i className="ti ti-code text-sm"></i>
                <span className="font-extrabold text-[11px] sm:text-xs">
                  JSON Hub
                </span>
                <i
                  className={`ti ti-chevron-${jsonHubOpen ? "up" : "down"} text-[10px]`}
                ></i>
              </button>

              <JsonHubDropdown
                isOpen={jsonHubOpen}
                onClose={() => setJsonHubOpen(false)}
                onOpenStudio={openJsonStudio}
                onFileUpload={handleFileUpload}
                onDownloadTemplate={downloadTemplate}
                onOpenGuide={() => openGuideModal("json")}
              />
            </div>

            {!isOffline && !isFetchingQuota && (
              <span
                className={`max-xl:hidden inline-flex items-center gap-1 text-[11px] font-black px-2.5 py-1 rounded-lg border ${
                  isUnlimited || userQuota > 0
                    ? "bg-blue-50 text-blue-700 border-blue-200"
                    : "bg-rose-50 text-rose-700 border-rose-200"
                }`}
              >
                <i className="ti ti-coin text-xs"></i>
                {isUnlimited ? "Unlimited" : `${userQuota} Tokens`}
              </span>
            )}

            <button
              type="button"
              onClick={() => saveTest(false)}
              disabled={isProcessingSave}
              className={`px-4 sm:px-5 py-2 sm:py-2.5 text-white font-black text-xs sm:text-sm rounded-xl shadow-md transition-all active:scale-95 flex items-center gap-2 cursor-pointer ${
                isOutOfTokens
                  ? "bg-rose-600 hover:bg-rose-700 shadow-rose-600/20"
                  : "bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-blue-600/25"
              }`}
            >
              {isProcessingSave ? (
                <>
                  <i className="ti ti-loader animate-spin text-base"></i>
                  <span>Publishing...</span>
                </>
              ) : isOutOfTokens ? (
                <>
                  <i className="ti ti-ban text-base"></i>
                  <span>Zero Tokens</span>
                </>
              ) : (
                <>
                  <i className="ti ti-rocket text-base"></i>
                  <span>Publish</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* MOBILE-ONLY HEADER (< 768px) */}
        <div className="md:hidden flex flex-col w-full gap-2">
          <div className="flex items-center justify-between gap-2 w-full">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setIsSidebarOpen((prev) => !prev)}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors shrink-0"
                title="Toggle Questions Drawer"
              >
                <i className="ti ti-layout-sidebar text-base"></i>
              </button>

              <div className="flex items-center gap-1.5 min-w-0">
                <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-blue-600/20 shrink-0">
                  <i className="ti ti-pencil text-sm"></i>
                </div>
                <div className="min-w-0">
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Untitled..."
                    className="text-xs font-black text-slate-900 bg-transparent border-none outline-none truncate placeholder:text-slate-400 max-w-[110px] sm:max-w-[160px]"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => openGuideModal("json")}
                className="p-1.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center border border-slate-200 bg-slate-100 hover:bg-slate-200 text-indigo-700 shadow-2xs w-8 h-8 cursor-pointer"
                title="Open Guide"
              >
                <i className="ti ti-book text-sm"></i>
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setJsonHubOpen((prev) => !prev)}
                  className={`px-2 py-1.5 rounded-xl text-[11px] font-bold transition-all flex items-center gap-1 border shadow-2xs cursor-pointer ${
                    jsonHubOpen
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200"
                  }`}
                  title="JSON Hub"
                >
                  <i className="ti ti-code text-xs"></i>
                  <span>JSON</span>
                  <i
                    className={`ti ti-chevron-${jsonHubOpen ? "up" : "down"} text-[9px]`}
                  ></i>
                </button>

                <JsonHubDropdown
                  isOpen={jsonHubOpen}
                  onClose={() => setJsonHubOpen(false)}
                  onOpenStudio={openJsonStudio}
                  onFileUpload={handleFileUpload}
                  onDownloadTemplate={downloadTemplate}
                  onOpenGuide={() => openGuideModal("json")}
                  compact
                />
              </div>

              <button
                type="button"
                onClick={() => saveTest(false)}
                disabled={isProcessingSave}
                className={`px-3 py-1.5 text-white font-black text-xs rounded-xl shadow-md transition-all active:scale-95 flex items-center gap-1 shrink-0 cursor-pointer ${
                  isOutOfTokens
                    ? "bg-rose-600 hover:bg-rose-700 shadow-rose-600/20"
                    : "bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-blue-600/25"
                }`}
              >
                {isProcessingSave ? (
                  <i className="ti ti-loader animate-spin text-xs"></i>
                ) : (
                  <i className="ti ti-rocket text-xs"></i>
                )}
                <span>Publish</span>
              </button>
            </div>
          </div>

          <div className="flex w-full pt-1.5 border-t border-slate-100">
            <div className="grid grid-cols-4 gap-1 w-full bg-slate-100/90 p-1 rounded-2xl border border-slate-200/70 shadow-inner">
              <button
                type="button"
                onClick={() => setActiveTab("editor")}
                className={`py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 ${
                  activeTab === "editor"
                    ? "bg-white text-blue-600 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <i className="ti ti-edit text-xs"></i>
                <span>Editor</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab("settings");
                  setHasReviewedSettings(true);
                }}
                className={`py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 relative ${
                  activeTab === "settings"
                    ? "bg-white text-blue-600 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <i className="ti ti-settings text-xs"></i>
                <span>Settings</span>
                {!hasReviewedSettings && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"
                    title="Settings review recommended"
                  ></span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("preview")}
                className={`py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 ${
                  activeTab === "preview"
                    ? "bg-white text-blue-600 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <i className="ti ti-eye text-xs"></i>
                <span>Preview</span>
              </button>

              <button
                type="button"
                onClick={openJsonStudio}
                className={`py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 ${
                  activeTab === "json"
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "text-indigo-700 hover:bg-white/60"
                }`}
              >
                <i className="ti ti-code text-xs"></i>
                <span>JSON</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
