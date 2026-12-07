// src/components/student/radar/RadarConnectBar.jsx
"use client";
import { AnimatePresence, motion } from "framer-motion";

export default function RadarConnectBar({
  searchId,
  onChangeSearchId,
  onSearch,
  onClear,
  isSearching,
  searchResult,
  isAlreadyFollowed,
  isConnecting,
  onFollow,
}) {
  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-3 sm:p-4 shadow-sm mb-3.5 sm:mb-5">
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <i className="ti ti-hash absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm sm:text-base pointer-events-none"></i>
          <input
            type="text"
            placeholder="Teacher EXT Code (e.g. EXT-2041)"
            value={searchId}
            onChange={(e) => onChangeSearchId(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === "Enter") onSearch();
            }}
            aria-label="Educator EXT Code"
            className="w-full min-h-[42px] pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-semibold text-slate-800 uppercase outline-none focus:border-indigo-500 focus:bg-white transition-all"
          />
          {searchId && (
            <button
              type="button"
              onClick={onClear}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 flex items-center justify-center cursor-pointer"
            >
              <i className="ti ti-x text-sm"></i>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onSearch}
          disabled={isSearching || !searchId.trim()}
          className="min-h-[42px] px-3.5 sm:px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs sm:text-sm transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shrink-0"
        >
          {isSearching ? (
            <>
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
              <span className="hidden sm:inline">Searching...</span>
            </>
          ) : (
            <>
              <i className="ti ti-user-search text-sm"></i>
              <span>Find</span>
              <span className="hidden sm:inline">Teacher</span>
            </>
          )}
        </button>
      </div>

      {/* Verified Server Non-PII Preview Card */}
      <AnimatePresence>
        {searchResult && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="mt-3 p-3 rounded-xl bg-blue-50/75 border border-blue-200 flex items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center text-sm font-black shrink-0 shadow-sm">
                {String(searchResult.name || "E").charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5 truncate">
                  <span className="truncate">{searchResult.name}</span>
                  <i className="ti ti-circle-check-filled text-blue-600 text-xs shrink-0"></i>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap text-[10px] sm:text-[11px] font-semibold text-slate-600 mt-0.5">
                  <span className="font-mono font-bold text-blue-700">
                    {searchResult.code}
                  </span>
                  {searchResult.college && (
                    <span className="truncate text-slate-500">
                      • {searchResult.college}
                    </span>
                  )}
                  {Number(searchResult.followerCount) > 0 && (
                    <span className="hidden sm:inline text-slate-500">
                      • {searchResult.followerCount} followers
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isAlreadyFollowed ? (
                <span className="px-3 py-1.5 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs flex items-center gap-1">
                  <i className="ti ti-check text-xs"></i>
                  Connected
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onFollow}
                  disabled={isConnecting}
                  className="px-3.5 sm:px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-xs transition-all active:scale-95 cursor-pointer shadow-sm"
                >
                  {isConnecting ? "Connecting..." : "Connect"}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
