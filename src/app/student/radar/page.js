// src/app/student/radar/page.js
"use client";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useAuth } from "../../../context/AuthContext";
import { useRouter } from "next/navigation";
import { database } from "../../../lib/firebase";
import { authFetchJson } from "../../../lib/authFetch";
import { ref, get } from "firebase/database";
import {
  computeRadarNextTransitionMs,
  groupRadarByEducator,
  filterRadarFeed,
} from "../../../lib/radarEngine";
import {
  beginSync,
  endSync,
  getSwrCache,
  setSwrCache,
  hasCollectionChanged,
  readRouteUiState,
  writeRouteUiState,
  useSilentRefreshHandler,
} from "../../../lib/silentCache";
import RadarCommandHeader from "../../../components/student/radar/RadarCommandHeader";
import RadarConnectBar from "../../../components/student/radar/RadarConnectBar";
import RadarEducatorRail from "../../../components/student/radar/RadarEducatorRail";
import RadarFeedList from "../../../components/student/radar/RadarFeedList";
import RadarAlertModal from "../../../components/student/radar/RadarAlertModal";

export default function EducatorRadar() {
  const { currentUser, loading: authLoading } = useAuth();
  const router = useRouter();

  const [isMounted, setIsMounted] = useState(false);
  const [isFetching, setIsFetching] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);

  const [followedEducators, setFollowedEducators] = useState([]);
  const [educatorProfiles, setEducatorProfiles] = useState([]);
  const [allRadarTests, setAllRadarTests] = useState([]);
  const [disconnectStatuses, setDisconnectStatuses] = useState({});

  const [activeTeacher, setActiveTeacher] = useState(null);
  const [statusTab, setStatusTab] = useState("all"); // 'all' | 'live' | 'upcoming' | 'closed'
  const [feedSearch, setFeedSearch] = useState("");
  const [guideToggled, setGuideToggled] = useState(null);

  const [searchId, setSearchId] = useState("");
  const [searchResult, setSearchResult] = useState(null);
  const [isSearching, setIsSearching] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [sysAlert, setSysAlert] = useState(null);
  const [nowTick, setNowTick] = useState(0);

  const radarTestsRef = useRef(allRadarTests);
  const radarUiHydratedRef = useRef(false);

  useEffect(() => {
    radarTestsRef.current = allRadarTests;
  }, [allRadarTests]);

  useEffect(() => {
    Promise.resolve().then(() => {
      setIsMounted(true);
      setNowTick(Date.now());
    });
  }, []);

  const fetchRadarData = useCallback(
    async ({ silent = false } = {}) => {
      if (!currentUser?.uid) return;
      const uid = currentUser.uid;
      if (!silent && radarTestsRef.current.length === 0) {
        setIsFetching(true);
      }
      setIsSyncing(true);
      beginSync("student_radar");
      try {
        const { res, data } = await authFetchJson("/api/exam/radar", {});
        if (!res.ok || !data?.success) {
          throw new Error(data?.message || "Failed to fetch radar feed");
        }

        const resolvedProfiles = Array.isArray(data.educators)
          ? data.educators
          : [];
        const followedUids = resolvedProfiles.map((e) => e.uid).filter(Boolean);
        const freshFeed = Array.isArray(data.feed) ? data.feed : [];

        setFollowedEducators(followedUids);
        setEducatorProfiles(resolvedProfiles);
        setDisconnectStatuses(
          data.disconnectStatuses && typeof data.disconnectStatuses === "object"
            ? data.disconnectStatuses
            : {},
        );

        const radarFp = (t) =>
          `${t?.id ?? t?.code ?? ""}|${t?.code ?? ""}|${t?.title ?? ""}|${t?.openDate ?? ""}|${t?.closeDate ?? t?.expiryDate ?? ""}|${t?.status ?? ""}|${t?.directEntry ? "1" : "0"}|${t?.isActive !== false}`;
        if (
          hasCollectionChanged(radarTestsRef.current, freshFeed, radarFp) ||
          freshFeed.length === 0
        ) {
          setAllRadarTests(freshFeed);
        }

        setNowTick(Date.now());

        setSwrCache(uid, "student_radar", {
          followedEducators: followedUids,
          educatorProfiles: resolvedProfiles,
          allRadarTests: freshFeed,
          disconnectStatuses:
            data.disconnectStatuses && typeof data.disconnectStatuses === "object"
              ? data.disconnectStatuses
              : {},
        });
      } catch (error) {
        console.error("Radar Fetch Error:", error);
      } finally {
        setIsFetching(false);
        setIsSyncing(false);
        endSync("student_radar", true);
      }
    },
    [currentUser],
  );

  // Re-sync live radar feed automatically when a scheduled exam hits openDate/closeDate boundary
  useEffect(() => {
    if (!isMounted || nowTick <= 0) return undefined;
    const delayMs = computeRadarNextTransitionMs(allRadarTests, nowTick);
    if (delayMs === null) return undefined;
    const timer = setTimeout(() => {
      setNowTick(Date.now());
      fetchRadarData({ silent: true });
    }, delayMs);
    return () => clearTimeout(timer);
  }, [isMounted, allRadarTests, nowTick, fetchRadarData]);

  useEffect(() => {
    if (!isMounted || authLoading || !currentUser?.uid) return undefined;
    let cancelled = false;
    const uid = currentUser.uid;

    Promise.resolve().then(() => {
      if (cancelled) return;
      const savedUi = readRouteUiState(`student_radar::${uid}`);
      if (savedUi) {
        if (savedUi.activeTeacher !== undefined) {
          setActiveTeacher(savedUi.activeTeacher);
        }
        if (savedUi.statusTab) setStatusTab(savedUi.statusTab);
        if (Number.isFinite(savedUi.scrollY) && savedUi.scrollY > 0) {
          requestAnimationFrame(() =>
            window.scrollTo({ top: savedUi.scrollY, behavior: "instant" }),
          );
        }
      }
      radarUiHydratedRef.current = true;

      const cached = getSwrCache(uid, "student_radar");
      if (cached) {
        if (Array.isArray(cached.followedEducators)) {
          setFollowedEducators(cached.followedEducators);
        }
        if (Array.isArray(cached.educatorProfiles)) {
          setEducatorProfiles(cached.educatorProfiles);
        }
        if (Array.isArray(cached.allRadarTests)) {
          setAllRadarTests(cached.allRadarTests);
        }
        if (cached.disconnectStatuses && typeof cached.disconnectStatuses === "object") {
          setDisconnectStatuses(cached.disconnectStatuses);
        }
        setIsFetching(false);
        fetchRadarData({ silent: true });
      } else {
        fetchRadarData({ silent: false });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isMounted, authLoading, currentUser?.uid, fetchRadarData]);

  useEffect(() => {
    if (!currentUser?.uid || !radarUiHydratedRef.current) return;
    writeRouteUiState(`student_radar::${currentUser.uid}`, {
      activeTeacher,
      statusTab,
      scrollY: typeof window !== "undefined" ? window.scrollY : 0,
    });
  }, [currentUser?.uid, activeTeacher, statusTab]);

  useSilentRefreshHandler("student_radar", async () => {
    if (currentUser?.uid) {
      await fetchRadarData({ silent: true });
    }
  });

  const handleSearchEducator = async () => {
    const cleanInput = searchId.trim();
    if (!cleanInput || isSearching) return;
    setIsSearching(true);
    setSearchResult(null);

    try {
      const { res, data } = await authFetchJson("/api/exam/radar/search", {
        code: cleanInput,
      });

      if (res.ok && data?.success && data.educator) {
        setSearchResult(data.educator);
      } else if (res.status === 404) {
        setSysAlert({
          title: "Educator Not Found",
          msg: "No educator found with this EXT code. Please verify the code with your teacher.",
          type: "error",
        });
      } else {
        setSysAlert({
          title: "Search Error",
          msg: data?.message || "Could not verify educator ID. Please try again.",
          type: "error",
        });
      }
    } catch (error) {
      console.error(error);
      setSysAlert({
        title: "Search Error",
        msg: "Network issue during search. Please try again.",
        type: "error",
      });
    } finally {
      setIsSearching(false);
    }
  };

  const handleFollow = async () => {
    if (!searchResult || !currentUser?.uid || isConnecting) return;

    if (followedEducators.includes(searchResult.uid)) {
      setSysAlert({
        title: "Already Connected",
        msg: `You are already following ${searchResult.name}.`,
        type: "info",
      });
      return;
    }

    setIsConnecting(true);
    try {
      const { res, data } = await authFetchJson("/api/exam/radar/follow", {
        educatorUid: searchResult.uid,
        action: "follow",
      });

      if (!res.ok || !data?.success) {
        throw new Error(
          data?.message || "Failed to connect with educator. Please try again.",
        );
      }

      if (Array.isArray(data.followed)) {
        setFollowedEducators(data.followed);
      }

      const connectedName = searchResult.name;
      setSearchResult(null);
      setSearchId("");
      setSysAlert({
        title: data.alreadyFollowed ? "Already Connected" : "Connected!",
        msg: data.alreadyFollowed
          ? `You are already following ${connectedName}.`
          : `You are now connected with ${connectedName}. Their live & scheduled exams will stream directly to your Radar.`,
        type: data.alreadyFollowed ? "info" : "success",
      });
      fetchRadarData();
    } catch (error) {
      console.error("Follow Error:", error);
      setSysAlert({
        title: "Connection Failed",
        msg: error?.message || "Failed to connect with educator. Please try again.",
        type: "error",
      });
    } finally {
      setIsConnecting(false);
    }
  };

  const submitDisconnectRequest = async (educatorUid, educatorName, reason) => {
    try {
      const { res, data } = await authFetchJson(
        "/api/exam/radar/disconnect-request",
        { educatorUid, reason },
      );

      if (!res.ok || !data?.success) {
        throw new Error(
          data?.message || "Could not submit disconnection request.",
        );
      }

      setDisconnectStatuses((prev) => ({
        ...prev,
        [educatorUid]: {
          status: "pending",
          reason: data.request?.reason || reason || "",
          requestedAt: data.request?.requestedAt || new Date().toISOString(),
        },
      }));

      setSysAlert({
        id: `disc-sent-${educatorUid}`,
        title: data.alreadyPending
          ? "Request Already Pending"
          : "Disconnect Request Sent",
        msg: data.alreadyPending
          ? `Your request to disconnect from ${educatorName} is already awaiting Administrator approval.`
          : `Your request to disconnect from ${educatorName} has been sent to the Administrator portal for review.`,
        type: "success",
      });
    } catch (err) {
      setSysAlert({
        id: `disc-err-${educatorUid}`,
        title: "Request Failed",
        msg:
          err?.message ||
          "Could not submit your disconnection request. Please try again.",
        type: "error",
      });
    }
  };

  const handleApplyDisconnect = (e, educatorUid, educatorName) => {
    e.stopPropagation();
    const existing = disconnectStatuses?.[educatorUid];
    if (existing?.status === "pending") {
      setSysAlert({
        id: `disc-pending-${educatorUid}`,
        title: "Pending Admin Approval",
        msg: `Your disconnection request for ${educatorName} is currently pending review in the Administrator portal.`,
        type: "info",
      });
      return;
    }

    setSysAlert({
      id: `disc-confirm-${educatorUid}`,
      title: `Disconnect from ${educatorName}?`,
      msg: "Self-disconnect is disabled by academy policy. Submitting sends an official disconnection request to the Administrator portal for approval.",
      type: "warning",
      allowReason: true,
      confirmLabel: "Send to Admin",
      cancelLabel: "Keep Connected",
      confirmTone: "amber",
      onConfirm: (reasonText) =>
        submitDisconnectRequest(educatorUid, educatorName, reasonText),
    });
  };

  const handleJoinClick = async (test) => {
    if (test.directEntry) {
      if (currentUser?.isAnonymous) {
        setSysAlert({
          title: "Student Account Required",
          msg: "Guest accounts cannot use Direct Join. Please sign in with your registered student account.",
          type: "warning",
        });
        return;
      }

      try {
        let studentRoll = String(currentUser?.rollNo || "").trim();
        if (!studentRoll && currentUser?.uid) {
          const rollSnap = await get(
            ref(database, `users/${currentUser.uid}/rollNo`),
          );
          studentRoll = String(rollSnap.val() || "").trim();
        }

        if (!studentRoll) {
          setSysAlert({
            title: "Roll Number Required",
            msg: "To use Direct Join, please save your Roll Number in Profile Settings first.",
            type: "warning",
          });
          return;
        }

        let resolvedCode = String(test.code || "").trim();
        if (!resolvedCode && currentUser?.uid) {
          const { res: syncRes, data: syncData } = await authFetchJson(
            "/api/exam/radar",
            {},
          );
          if (syncRes.ok && syncData?.success && Array.isArray(syncData.feed)) {
            setAllRadarTests(syncData.feed);
            const matched = syncData.feed.find(
              (item) =>
                item &&
                ((test.id && item.id === test.id) ||
                  (item.creatorUid === test.creatorUid &&
                    item.title === test.title)),
            );
            if (matched?.code) {
              resolvedCode = String(matched.code).trim();
            }
          }
        }

        if (!resolvedCode) {
          setSysAlert({
            title: "Passcode Entry Needed",
            msg: "Direct Join is locked for this exam. Please use Join with Code on the Student Portal.",
            type: "info",
          });
          return;
        }

        const secretToken = btoa(`${resolvedCode}-EXAMITOP-AUTO-RADAR`);
        router.push(`/student?token=${secretToken}`);
      } catch {
        setSysAlert({
          title: "Verification Error",
          msg: "Failed to verify student profile credentials.",
          type: "error",
        });
      }
    } else {
      router.push("/student");
    }
  };

  const educatorMap = useMemo(() => {
    const map = new Map();
    for (const profile of educatorProfiles) {
      if (profile?.uid) map.set(profile.uid, profile);
    }
    return map;
  }, [educatorProfiles]);

  const effectiveActiveTeacher = useMemo(() => {
    if (!activeTeacher) return null;
    if (educatorProfiles.length === 0) return activeTeacher;
    return educatorMap.get(activeTeacher.uid) || null;
  }, [activeTeacher, educatorProfiles.length, educatorMap]);

  const activeNowMs = nowTick || 0;

  const { byEducator: educatorStatsMap, counts: allRadarCounts } = useMemo(
    () => groupRadarByEducator(allRadarTests, activeNowMs),
    [allRadarTests, activeNowMs],
  );

  const teacherScopedTests = useMemo(() => {
    return effectiveActiveTeacher
      ? allRadarTests.filter((t) => t.creatorUid === effectiveActiveTeacher.uid)
      : allRadarTests;
  }, [allRadarTests, effectiveActiveTeacher]);

  const { counts: teacherCounts } = useMemo(
    () => groupRadarByEducator(teacherScopedTests, activeNowMs),
    [teacherScopedTests, activeNowMs],
  );

  const displayedTests = useMemo(
    () =>
      filterRadarFeed(allRadarTests, {
        educatorUid: effectiveActiveTeacher?.uid || "ALL",
        statusFilter: statusTab,
        searchQuery: feedSearch,
        nowMs: activeNowMs,
      }),
    [allRadarTests, effectiveActiveTeacher, statusTab, feedSearch, activeNowMs],
  );

  if (!isMounted || authLoading) {
    return (
      <div className="w-full max-w-[1500px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-7 animate-pulse">
        <div className="w-full h-20 bg-slate-100 rounded-2xl mb-4"></div>
        <div className="w-full h-16 bg-slate-100 rounded-2xl mb-4"></div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="hidden lg:block lg:col-span-4 h-80 bg-slate-100 rounded-2xl"></div>
          <div className="lg:col-span-8 h-96 bg-slate-100 rounded-2xl"></div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[65vh] text-center px-4 w-full max-w-md mx-auto">
        <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-3xl mb-4 border border-indigo-100 shadow-sm">
          <i className="ti ti-radar"></i>
        </div>
        <h2 className="text-xl sm:text-2xl font-black text-slate-900 mb-1.5 tracking-tight">
          Radar Access Restricted
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 font-medium leading-relaxed mb-6">
          Please sign in to connect with your educators and access your live exam
          radar feed.
        </p>
        <button
          type="button"
          className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-sm transition-all active:scale-95 cursor-pointer"
          onClick={() => router.push("/")}
        >
          Return to Home
        </button>
      </div>
    );
  }

  const showGuide =
    guideToggled !== null
      ? guideToggled
      : !isFetching && educatorProfiles.length === 0;

  return (
    <div className="w-full max-w-[1500px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6">
      <RadarCommandHeader
        educatorCount={educatorProfiles.length}
        liveCount={allRadarCounts.live}
        isSyncing={isSyncing}
        showGuide={showGuide}
        onToggleGuide={() => setGuideToggled(!showGuide)}
        onRefresh={() => fetchRadarData({ silent: true })}
        onGoDashboard={() => router.push("/student-dashboard")}
      />

      <RadarConnectBar
        searchId={searchId}
        onChangeSearchId={(val) => {
          setSearchId(val);
          if (val.trim() === "") setSearchResult(null);
        }}
        onSearch={handleSearchEducator}
        onClear={() => {
          setSearchId("");
          setSearchResult(null);
        }}
        isSearching={isSearching}
        searchResult={searchResult}
        isAlreadyFollowed={
          Boolean(searchResult?.uid) &&
          followedEducators.includes(searchResult.uid)
        }
        isConnecting={isConnecting}
        onFollow={handleFollow}
      />

      {/* Mobile: Chip Rail | Desktop: Left 4-Col Rail + Right 8-Col Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start w-full">
        <RadarEducatorRail
          educatorProfiles={educatorProfiles}
          educatorStatsMap={educatorStatsMap}
          disconnectStatuses={disconnectStatuses}
          totalTestsCount={allRadarTests.length}
          activeTeacher={effectiveActiveTeacher}
          isFetching={isFetching}
          onSelectTeacher={(prof) => setActiveTeacher(prof)}
          onApplyDisconnect={handleApplyDisconnect}
        />

        <RadarFeedList
          displayedTests={displayedTests}
          teacherCounts={teacherCounts}
          totalTeacherScoped={teacherScopedTests.length}
          educatorsCount={educatorProfiles.length}
          educatorMap={educatorMap}
          activeTeacher={effectiveActiveTeacher}
          statusTab={statusTab}
          feedSearch={feedSearch}
          nowTick={activeNowMs}
          isFetching={isFetching}
          onStatusTabChange={setStatusTab}
          onFeedSearchChange={setFeedSearch}
          onClearTeacherFilter={() => setActiveTeacher(null)}
          onJoinClick={handleJoinClick}
        />
      </div>

      <RadarAlertModal sysAlert={sysAlert} onClose={() => setSysAlert(null)} />
    </div>
  );
}
