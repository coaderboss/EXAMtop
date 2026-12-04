// src/app/admin/page.js
"use client";
import { useState, useEffect } from "react";
import { useAuth } from "../../context/AuthContext";
import { useRouter } from "next/navigation";
import { database, auth } from "../../lib/firebase";
import { ref, get, update, set, remove, query, limitToLast } from "firebase/database";
import { motion, AnimatePresence } from "framer-motion";
import { getApps, initializeApp } from "firebase/app";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import {
  beginSync,
  endSync,
  readRouteUiState,
  writeRouteUiState,
  useSilentRefreshHandler,
} from "../../lib/silentCache";

//  UTILITY: Safe Array Converter
const safeArray = (data) => {
  if (!data) return [];
  if (Array.isArray(data)) return data.filter(Boolean);
  return Object.values(data).filter(Boolean);
};

//  SIMPLE & CLEAN ANIMATIONS
const fadeUp = {
  hidden: { opacity: 0, y: 15 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4 } },
};
const staggerContainer = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.1 } },
};

export default function GodMode() {
  const { currentUser, userRole, loading: authLoading } = useAuth();
  const router = useRouter();

  // --- STATES ---
  const [activeTab, setActiveTab] = useState("pulse"); // 'pulse', 'analytics', 'users', 'tests'
  const [allUsers, setAllUsers] = useState([]);
  const [allTests, setAllTests] = useState([]);
  const [platformInstalls, setPlatformInstalls] = useState(0);
  const [broadcastMsg, setBroadcastMsg] = useState("");
  const [currentBroadcast, setCurrentBroadcast] = useState("");

  // Modular Loading States
  const [isLoadingTests, setIsLoadingTests] = useState(false);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [isLoadingMisc, setIsLoadingMisc] = useState(false);

  // System Modals & Views
  const [sysAlert, setSysAlert] = useState(null);
  const [sysConfirm, setSysConfirm] = useState(null);
  const [viewingSubsFor, setViewingSubsFor] = useState(null);

  // 1. RADAR STATES
  const [radarSearch, setRadarSearch] = useState("");
  const [radarEducator, setRadarEducator] = useState(null);

  // 4. VAULT STATES
  const [vaultSearch, setVaultSearch] = useState("");
  const [vaultFilter, setVaultFilter] = useState("all"); // 'all', 'live', 'closed'

  // 5. EXAMINER OPS STATES
  const [examinerSearch, setExaminerSearch] = useState("");
  const [examinerPage, setExaminerPage] = useState(1);
  const [selectedExaminer, setSelectedExaminer] = useState(null);

  // NAYA STATE: Error Logs ke liye
  const [systemErrors, setSystemErrors] = useState([]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [nukeConfirm, setNukeConfirm] = useState(null);

  // CUSTOM BULK ADD STATES & FUNCTIONS
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkData, setBulkData] = useState([
    {
      id: 1,
      name: "",
      email: "",
      password: "",
      rollNo: "",
      role: "student",
    },
  ]);
  const [isSubmittingBulk, setIsSubmittingBulk] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ current: 0, total: 0 });
  const [bulkResult, setBulkResult] = useState(null);

  useEffect(() => {
    const handlePopState = () => {
      if (viewingSubsFor) {
        setViewingSubsFor(null);
        window.history.pushState(null, "", "#admin");
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [viewingSubsFor]);

  useEffect(() => {
    if (activeTab === "analytics" && !window.Chart) {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/chart.js";
      script.onload = () => renderCharts();
      document.head.appendChild(script);
    } else if (activeTab === "analytics" && window.Chart) {
      renderCharts();
    }
  }, [activeTab, allTests]);

  // 🟢 1. MODULAR FETCH: TESTS (Phase 4 Scalable Fetching + Silent Revalidation)
  const fetchTestsData = async ({ force = false } = {}) => {
    if (!force && (allTests.length > 0 || isLoadingTests)) return;
    if (allTests.length === 0) setIsLoadingTests(true);
    beginSync("admin_tests");
    try {
      let tData = [];

      // 🛡️ SCALE-04 FIX: Fetch ONLY the 1000 most recent tests to prevent 5GB memory crash
      const testsQuery = query(ref(database, "tests_metadata"), limitToLast(1000));
      const metaSnap = await get(testsQuery);
      if (metaSnap.exists()) {
        const rawMeta = metaSnap.val();
        Object.keys(rawMeta).forEach((key) => {
          tData.push({ ...rawMeta[key], dbKey: key, isPhase3: true });
        });
      }

      // Legacy fallback (Limited as well)
      const legacyQuery = query(ref(database, "tests"), limitToLast(500));
      const testsSnap = await get(legacyQuery);
      if (testsSnap.exists()) {
        const rawTests = testsSnap.val();
        Object.keys(rawTests).forEach((key) => {
          if (!tData.find((t) => t.id === rawTests[key].id)) {
            tData.push({ ...rawTests[key], dbKey: key, isPhase3: false });
          }
        });
      }
      setAllTests(tData.reverse());
    } catch (e) {
      console.error("Tests Data Error:", e);
    } finally {
      setIsLoadingTests(false);
      endSync("admin_tests", true);
    }
  };

  // 🟢 2. MODULAR FETCH: USERS (Phase 4 Scalable Fetching + Silent Revalidation)
  const fetchUsersData = async ({ force = false } = {}) => {
    if (!force && (allUsers.length > 0 || isLoadingUsers)) return;
    if (allUsers.length === 0) setIsLoadingUsers(true);
    beginSync("admin_users");
    try {
      const usersQuery = query(ref(database, "users"), limitToLast(1000));
      const usersSnap = await get(usersQuery);
      if (usersSnap.exists()) {
        const rawUsers = usersSnap.val();
        const uData = Object.keys(rawUsers).map((key) => ({
          uid: key,
          ...rawUsers[key],
        }));
        setAllUsers(uData.sort((a,b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)));
      }
    } catch (e) {
      console.error("Users Data Error:", e);
    } finally {
      setIsLoadingUsers(false);
      endSync("admin_users", true);
    }
  };

  // 🟢 3. MODULAR FETCH: LOGS (On-Demand + Silent Revalidation)
  const fetchLogsData = async ({ force = false } = {}) => {
    if (!force && (systemErrors.length > 0 || isLoadingLogs)) return;
    if (systemErrors.length === 0) setIsLoadingLogs(true);
    beginSync("admin_logs");
    try {
      const errorsSnap = await get(ref(database, "system_errors"));
      let eData = [];
      if (errorsSnap.exists()) {
        const rawErrors = errorsSnap.val();
        Object.keys(rawErrors).forEach((key) => {
          eData.push({ ...rawErrors[key], id: key });
        });
      }
      eData.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
      setSystemErrors(eData);
    } catch (e) {
      console.error("Logs Data Error:", e);
      setSystemErrors([]);
      setSysAlert({
        title: "Access Denied",
        msg: "Firebase Rules blocked access to 'system_errors'.",
        type: "error",
      });
    } finally {
      setIsLoadingLogs(false);
      endSync("admin_logs", true);
    }
  };

  // 🟢 4. MODULAR FETCH: MISC (Stats & Broadcast + Silent Revalidation)
  const fetchMiscData = async ({ force = false } = {}) => {
    if (!force && (platformInstalls > 0 || isLoadingMisc)) return;
    if (platformInstalls === 0) setIsLoadingMisc(true);
    beginSync("admin_misc");
    try {
      const statsSnap = await get(
        ref(database, "platform_stats/total_downloads"),
      );
      setPlatformInstalls(statsSnap.exists() ? statsSnap.val() : 42);
    } catch (err) {}
    try {
      const broadSnap = await get(
        ref(database, "platform_settings/announcement"),
      );
      if (broadSnap.exists()) setCurrentBroadcast(broadSnap.val());
    } catch (err) {}
    setIsLoadingMisc(false);
    endSync("admin_misc", true);
  };

  // Persist & Restore active Admin tab + filters across refresh
  useEffect(() => {
    Promise.resolve().then(() => {
      const saved = readRouteUiState("admin_godmode");
      if (saved) {
        if (saved.activeTab) setActiveTab(saved.activeTab);
        if (saved.vaultFilter) setVaultFilter(saved.vaultFilter);
        if (typeof saved.vaultSearch === "string") setVaultSearch(saved.vaultSearch);
        if (typeof saved.examinerSearch === "string") setExaminerSearch(saved.examinerSearch);
      }
    });
  }, []);

  useEffect(() => {
    writeRouteUiState("admin_godmode", {
      activeTab,
      vaultFilter,
      vaultSearch,
      examinerSearch,
    });
  }, [activeTab, vaultFilter, vaultSearch, examinerSearch]);

  useSilentRefreshHandler("admin_panel", async () => {
    if (userRole !== "admin") return;
    await Promise.allSettled([
      fetchMiscData({ force: true }),
      fetchTestsData({ force: true }),
      fetchUsersData({ force: true }),
      activeTab === "logs" ? fetchLogsData({ force: true }) : Promise.resolve(),
    ]);
  });

  // 🛡️ SMART ON-DEMAND FETCHING ROUTER
  useEffect(() => {
    if (userRole !== "admin") return;

    // Har tab ke hisaab se sirf zaroori data hi fetch hoga!
    if (activeTab === "pulse") {
      fetchMiscData();
      fetchTestsData();
      fetchUsersData();
    } else if (
      activeTab === "analytics" ||
      activeTab === "examiners" ||
      activeTab === "radar"
    ) {
      fetchTestsData();
      fetchUsersData();
    } else if (activeTab === "tests") {
      fetchTestsData();
    } else if (activeTab === "users") {
      fetchUsersData();
    } else if (activeTab === "logs") {
      fetchLogsData();
    }
  }, [activeTab, userRole]);

  //  AUTO-KICK BOUNCER
  useEffect(() => {
    if (!authLoading && (!currentUser || userRole !== "admin")) {
      const kickTimer = setTimeout(() => {
        router.replace("/");
      }, 3000);
      return () => clearTimeout(kickTimer);
    }
  }, [currentUser, userRole, authLoading, router]);

  // ===============================================
  // CHART RENDERING LOGIC (ADVANCED 4-CHART SYSTEM)
  // ===============================================
  function renderCharts() {
    let attempts = 0;

    const checkReady = setInterval(() => {
      attempts++;
      const accCanvas = document.getElementById("accuracyChart");
      const trendCanvas = document.getElementById("trendChart");
      const roleCanvas = document.getElementById("roleChart");
      const integrityCanvas = document.getElementById("integrityChart");

      if (attempts > 20) {
        clearInterval(checkReady);
        return;
      }

      if (
        window.Chart &&
        accCanvas &&
        trendCanvas &&
        roleCanvas &&
        integrityCanvas
      ) {
        clearInterval(checkReady);

        // 1. Data Aggregation
        let totalCorrect = 0,
          totalWrong = 0,
          totalSkipped = 0;
        let testAttempts = {}; // For Engagement & Integrity
        let rolesCount = { student: 0, examiner: 0, admin: 0 };

        // Count Roles
        allUsers.forEach((u) => {
          rolesCount[u.role || "student"]++;
        });

        // Process Tests & Submissions
        allTests.forEach((t) => {
          safeArray(t.submissions).forEach((s) => {
            // Accuracy
            totalCorrect += s.correct || 0;
            totalWrong += s.wrong || 0;
            totalSkipped += s.skipped || 0;

            // Trend & Integrity
            let dateStr = (s.time || "").split(",")[0].trim();
            if (dateStr) {
              if (!testAttempts[dateStr])
                testAttempts[dateStr] = { total: 0, flagged: 0 };
              testAttempts[dateStr].total++;
              if (safeArray(s.cheatLogs).length > 0)
                testAttempts[dateStr].flagged++;
            }
          });
        });

        // Sort Dates
        const dates = Object.keys(testAttempts)
          .sort((a, b) => new Date(a) - new Date(b))
          .slice(-7);
        const trendCounts = dates.map((d) => testAttempts[d].total);
        const cleanCounts = dates.map(
          (d) => testAttempts[d].total - testAttempts[d].flagged,
        );
        const flaggedCounts = dates.map((d) => testAttempts[d].flagged);

        const commonOptions = {
          responsive: true,
          maintainAspectRatio: false,
          color: "#64748b",
          font: { family: "sans-serif", weight: 600 },
        };

        // CHART 1: Accuracy (Doughnut)
        if (window.accChartInstance) window.accChartInstance.destroy();
        window.accChartInstance = new window.Chart(accCanvas.getContext("2d"), {
          type: "doughnut",
          data: {
            labels: ["Correct", "Wrong", "Skipped"],
            datasets: [
              {
                data: [totalCorrect, totalWrong, totalSkipped],
                backgroundColor: ["#10B981", "#ef4444", "#cbd5e1"],
                borderColor: "#ffffff",
                borderWidth: 4,
              },
            ],
          },
          options: {
            ...commonOptions,
            plugins: { legend: { position: "bottom" } },
            cutout: "70%",
          },
        });

        // CHART 2: Engagement Trend (Line)
        if (window.trendChartInstance) window.trendChartInstance.destroy();
        window.trendChartInstance = new window.Chart(
          trendCanvas.getContext("2d"),
          {
            type: "line",
            data: {
              labels: dates.length ? dates : ["No Data"],
              datasets: [
                {
                  label: "Daily Submissions",
                  data: trendCounts.length ? trendCounts : [0],
                  borderColor: "#D4AF37",
                  backgroundColor: "rgba(212, 175, 55, 0.1)",
                  borderWidth: 3,
                  fill: true,
                  tension: 0.4,
                  pointBackgroundColor: "#8B0000",
                  pointRadius: 5,
                },
              ],
            },
            options: {
              ...commonOptions,
              scales: {
                y: { beginAtZero: true, grid: { color: "#f1f5f9" } },
                x: { grid: { display: false } },
              },
              plugins: { legend: { display: false } },
            },
          },
        );

        // CHART 3: Roles Demographics (Pie)
        if (window.roleChartInstance) window.roleChartInstance.destroy();
        window.roleChartInstance = new window.Chart(
          roleCanvas.getContext("2d"),
          {
            type: "pie",
            data: {
              labels: ["Students", "Examiners", "Admins"],
              datasets: [
                {
                  data: [
                    rolesCount.student,
                    rolesCount.examiner,
                    rolesCount.admin,
                  ],
                  backgroundColor: ["#185FA5", "#D4AF37", "#8B0000"],
                  borderColor: "#ffffff",
                  borderWidth: 3,
                },
              ],
            },
            options: {
              ...commonOptions,
              plugins: { legend: { position: "bottom" } },
            },
          },
        );

        // CHART 4: System Integrity (Stacked Bar)
        if (window.integrityChartInstance)
          window.integrityChartInstance.destroy();
        window.integrityChartInstance = new window.Chart(
          integrityCanvas.getContext("2d"),
          {
            type: "bar",
            data: {
              labels: dates.length ? dates : ["No Data"],
              datasets: [
                {
                  label: "Clean Submissions",
                  data: cleanCounts.length ? cleanCounts : [0],
                  backgroundColor: "#10B981",
                  borderRadius: 4,
                },
                {
                  label: "Proctor Flags",
                  data: flaggedCounts.length ? flaggedCounts : [0],
                  backgroundColor: "#8B0000",
                  borderRadius: 4,
                },
              ],
            },
            options: {
              ...commonOptions,
              scales: {
                x: { stacked: true, grid: { display: false } },
                y: {
                  stacked: true,
                  beginAtZero: true,
                  grid: { color: "#f1f5f9" },
                },
              },
              plugins: { legend: { position: "bottom" } },
            },
          },
        );
      }
    }, 100);
  };

  const handleAddBulkRow = () => {
    setBulkData([
      ...bulkData,
      {
        id: Date.now(),
        name: "",
        email: "",
        password: "",
        rollNo: "",
        role: "student",
      },
    ]);
  };

  const handleRemoveBulkRow = (id) => {
    setBulkData(bulkData.filter((row) => row.id !== id));
  };

  const handleBulkChange = (id, field, value) => {
    setBulkData(
      bulkData.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
  };

  // 📝 CSV PARSER FUNCTION
  const handleCSVUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target.result;
      const rows = text.split("\n").filter((row) => row.trim() !== "");

      // Assumes CSV format: Name, Email, Password, RollNo, Role
      const parsedData = rows.slice(1).map((row, index) => {
        const cols = row.split(",").map((c) => c.trim());
        return {
          id: Date.now() + index,
          name: cols[0] || "",
          email: cols[1] || "",
          password: cols[2] || "",
          rollNo: cols[3] || "",
          role: (cols[4] || "student").toLowerCase(),
        };
      });
      setBulkData(parsedData);
      setSysAlert({
        title: "CSV Loaded",
        msg: `${parsedData.length} rows imported successfully.`,
        type: "success",
      });
    };
    reader.readAsText(file);
    e.target.value = null; // Reset input
  };

  // THE MAGIC: BACKGROUND BULK CREATOR (No Logout Hack)
  const executeBulkAdd = async () => {
    // Basic validation
    const validData = bulkData.filter(
      (row) => row.email && row.password && row.name,
    );
    if (validData.length === 0) {
      setSysAlert({
        title: "Validation Error",
        msg: "Please fill at least Name, Email, and Password.",
        type: "error",
      });
      return;
    }

    setIsSubmittingBulk(true);
    setBulkResult(null);

    // Get or Create Secondary Auth Instance
    const secondaryAppName = "ExamiTopBulkLoader";
    let secondaryApp;
    const apps = getApps();
    const existingApp = apps.find((a) => a.name === secondaryAppName);
    if (existingApp) secondaryApp = existingApp;
    else secondaryApp = initializeApp(auth.app.options, secondaryAppName);

    const secondaryAuth = getAuth(secondaryApp);
    let successCount = 0;
    let failedList = [];

    // Loop through each user and create them securely
    for (let i = 0; i < validData.length; i++) {
      const item = validData[i];
      setBulkProgress({ current: i + 1, total: validData.length });

      try {
        // 1. Create Auth Account in Background
        const userCred = await createUserWithEmailAndPassword(
          secondaryAuth,
          item.email,
          item.password,
        );
        const uid = userCred.user.uid;

        // 2. Save full profile to Realtime Database
        await set(ref(database, `users/${uid}`), {
          name: item.name,
          legalName: item.name,
          email: item.email,
          uid: uid,
          role: item.role,
          rollNo: item.rollNo || "N/A",
          profileLocked: true,
          free_tokens: item.role === "examiner" ? 3 : 0, // Initial 3 Free Tokens
          premium_tokens: 0, // 0 Premium initially
          available_quota: item.role === "examiner" ? 3 : 0, // Legacy sync
          is_unlimited: false,
          createdAt: new Date().toISOString(),
        });

        // 3. Clear session so it's ready for the next one
        await signOut(secondaryAuth);
        successCount++;
      } catch (err) {
        failedList.push({ email: item.email, error: err.message });
      }
    }

    setIsSubmittingBulk(false);
    setBulkResult({ success: successCount, failed: failedList });
    fetchUsersData(); // Refresh table automatically
  };

  if (authLoading) {
    return (
      <div className="fixed inset-0 z-[99999] bg-[#0B0F19] flex flex-col items-center justify-center">
        <div className="w-16 h-16 border-4 border-[#D4AF37] border-t-transparent rounded-full animate-spin"></div>
        <div className="text-[#D4AF37] font-bold mt-6 tracking-[2px]">
          AUTHENTICATING ROOT ACCESS...
        </div>
      </div>
    );
  }

  if (!currentUser || userRole !== "admin") {
    return (
      <div className="min-h-screen bg-[#0B0F19] flex flex-col items-center justify-center p-6 text-center text-white">
        <i className="ti ti-shield-x text-[80px] text-red-500 mb-4 animate-pulse"></i>
        <h2 className="text-red-500 font-black text-3xl md:text-4xl tracking-[2px] mb-2">
          SECURITY BREACH DETECTED
        </h2>
        <p className="font-semibold text-slate-400 mb-8">
          Your IP has been logged. Level-1 Admin clearance required.
        </p>
        <button
          className="px-8 py-3 text-base font-black bg-[#8B0000] text-white rounded-lg hover:bg-red-900 transition-colors"
          onClick={() => router.push("/")}
        >
          Evacuate Sector
        </button>
      </div>
    );
  }

  // 2. RADAR SEARCH FUNCTION
  const handleRadarSearch = () => {
    if (!radarSearch.trim()) return;
    const query = radarSearch.toLowerCase().trim();

    // Find educator by UID, Email, or Code
    const educator = allUsers.find(
      (u) =>
        (u.uid && u.uid.toLowerCase() === query) ||
        (u.email && u.email.toLowerCase() === query) ||
        (u.examinerId && u.examinerId.toLowerCase() === query) ||
        (u.rollNo && u.rollNo.toLowerCase() === query),
    );

    if (!educator) {
      setSysAlert({
        title: "Target Not Found",
        msg: "No educator matches this identifier.",
        type: "error",
      });
      setRadarEducator(null);
      return;
    }
    setRadarEducator(educator);
  };

  // 3. TOGGLE RADAR VISIBILITY FUNCTION
  const toggleRadarVisibility = async (test) => {
    const currentVis = test.radarVisible === true;
    setSysConfirm({
      title: currentVis ? "HIDE FROM RADAR?" : "SHOW ON RADAR?",
      msg: `Are you sure you want to ${currentVis ? "remove" : "add"} "${test.title}" ${currentVis ? "from" : "to"} the public radar?`,
      action: async () => {
        try {
          const targetPath = test.isPhase3
            ? `tests_metadata/${test.id}`
            : `tests/${test.dbKey}`;
          await update(ref(database, targetPath), {
            radarVisible: !currentVis,
          });
          setAllTests((prev) =>
            prev.map((t) =>
              t.id === test.id ? { ...t, radarVisible: !currentVis } : t,
            ),
          );
          setSysAlert({
            title: "Success",
            msg: `Radar visibility updated.`,
            type: "success",
          });
        } catch (e) {
          setSysAlert({
            title: "Error",
            msg: "Failed to update radar status.",
            type: "error",
          });
        }
      },
    });
  };

  // 4. DISCONNECT FOLLOWER FUNCTION
  const disconnectCitizen = async (follower, educator) => {
    setSysConfirm({
      title: "SEVER CONNECTION?",
      msg: `Forcibly disconnect ${follower.name} from ${educator.name}'s radar?`,
      action: async () => {
        try {
          const followedList = safeArray(follower.followed);
          // Remove educator's UID and Examiner ID from follower's list
          const updatedList = followedList.filter(
            (id) => id !== educator.uid && id !== educator.examinerId,
          );

          await set(
            ref(database, `users/${follower.uid}/followed`),
            updatedList,
          );

          // Update local state instantly
          setAllUsers((prev) =>
            prev.map((u) =>
              u.uid === follower.uid ? { ...u, followed: updatedList } : u,
            ),
          );
          setSysAlert({
            title: "Connection Severed",
            msg: "Citizen has been removed from the educator's radar.",
            type: "success",
          });
        } catch (e) {
          setSysAlert({
            title: "Error",
            msg: "Failed to sever connection.",
            type: "error",
          });
        }
      },
    });
  };

  // ===============================================
  // REAL-WORLD GOD POWERS
  // ===============================================

  const updateGodVoice = async () => {
    if (!broadcastMsg.trim()) {
      setSysAlert({
        title: "Invalid",
        msg: "Cannot broadcast an empty message.",
        type: "error",
      });
      return;
    }
    try {
      await set(ref(database, "platform_settings/announcement"), broadcastMsg);
      setCurrentBroadcast(broadcastMsg);
      setBroadcastMsg("");
      setSysAlert({
        title: "Broadcast Live",
        msg: "The entire platform will see this message.",
        type: "success",
      });
    } catch (e) {
      setSysAlert({
        title: "Database Locked",
        msg: "Update your Firebase Realtime DB rules.",
        type: "error",
      });
    }
  };

  const changeUserRole = async (uid, newRole, userName) => {
    setSysConfirm({
      title: "Alter Reality?",
      msg: `Grant "${newRole.toUpperCase()}" privileges to ${userName}?`,
      action: async () => {
        try {
          await update(ref(database, `users/${uid}`), { role: newRole });
          setAllUsers((prev) =>
            prev.map((u) => (u.uid === uid ? { ...u, role: newRole } : u)),
          );
          setSysAlert({
            title: "Role Updated",
            msg: `${userName} is now an ${newRole}.`,
            type: "success",
          });
        } catch (e) {
          setSysAlert({
            title: "Error",
            msg: "Failed to update reality.",
            type: "error",
          });
        }
      },
    });
  };

  const toggleUserBlock = async (uid, isCurrentlyBlocked, userName) => {
    const actionTxt = isCurrentlyBlocked ? "UNBLOCK" : "SUSPEND";
    setSysConfirm({
      title: `${actionTxt} USER?`,
      msg: `Are you sure you want to ${actionTxt.toLowerCase()} ${userName}'s account access?`,
      action: async () => {
        try {
          await update(ref(database, `users/${uid}`), {
            isBlocked: !isCurrentlyBlocked,
          });
          setAllUsers((prev) =>
            prev.map((u) =>
              u.uid === uid ? { ...u, isBlocked: !isCurrentlyBlocked } : u,
            ),
          );
          setSysAlert({
            title: "Access Updated",
            msg: `${userName} has been ${actionTxt.toLowerCase()}ed.`,
            type: "success",
          });
        } catch (e) {
          setSysAlert({ title: "Error", msg: "Action failed.", type: "error" });
        }
      },
    });
  };

  const eradicateUser = async (uid, userName) => {
    setSysConfirm({
      title: "WIPE CITIZEN?",
      msg: `NUCLEAR WARNING: This will permanently delete ${userName} from the database. Proceed?`,
      action: async () => {
        try {
          await remove(ref(database, `users/${uid}`));
          setAllUsers((prev) => prev.filter((u) => u.uid !== uid));
          setSysAlert({
            title: "Target Neutralized",
            msg: `${userName} wiped from existence.`,
            type: "success",
          });
        } catch (e) {
          setSysAlert({
            title: "Error",
            msg: "Eradication failed.",
            type: "error",
          });
        }
      },
    });
  };

  const markErrorResolved = async (errorId) => {
    try {
      await update(ref(database, `system_errors/${errorId}`), {
        status: "resolved",
      });
      setSystemErrors((prev) =>
        prev.map((e) => (e.id === errorId ? { ...e, status: "resolved" } : e)),
      );
      setSysAlert({
        title: "Error Resolved",
        msg: "The system error has been marked as resolved.",
        type: "success",
      });
    } catch (e) {
      setSysAlert({
        title: "Failed",
        msg: "Could not update error status.",
        type: "error",
      });
    }
  };

  const adminUpgradeExaminer = async (
    uid,
    planType,
    customTokens = 0,
    planName = "",
  ) => {
    const targetUser = allUsers.find((u) => u.uid === uid);
    if (!targetUser) return;

    let updates = {};
    let msg = "";
    const now = new Date().toISOString();

    // NAYA: TXN ID and Amount generation
    const history = targetUser.billingHistory || [];
    const generateTxnId = () =>
      "TXN" +
      Date.now().toString().slice(-6) +
      Math.random().toString(36).substring(2, 6).toUpperCase();

    // Amount decide karo (Admin override hai isliye actual money nahi katti, par bill jaisa dikhega)
    let estimatedAmount = 0;
    if (planType === "unlimited")
      estimatedAmount = 199; // Unlimited plan price
    else if (planType === "tokens") estimatedAmount = customTokens * 5; // Basic logic: Rs 5 per token

    const newRecord = {
      txnId: generateTxnId(),
      amount: estimatedAmount,
      date: now,
      plan: planName,
      tokensAdded: customTokens,
      type:
        planType === "revoke"
          ? "Revoke"
          : planType === "unlimited"
            ? "Subscription"
            : "Tokens",
      source: "Admin Override",
    };

    if (planType === "unlimited") {
      const expiry = new Date();
      expiry.setFullYear(expiry.getFullYear() + 1); // 1 Year from now
      updates = {
        is_unlimited: true,
        unlimited_expiry_date: expiry.toISOString(),
        last_upgrade_date: now,
        last_upgrade_plan: planName,
        billingHistory: [newRecord, ...history], // Naya record sabse upar
      };
      msg = `Granted 1-Year UNLIMITED PRO to ${targetUser.name || targetUser.email}`;
    } else if (planType === "revoke") {
      updates = {
        is_unlimited: false,
        unlimited_expiry_date: null,
        billingHistory: [newRecord, ...history],
      };
      msg = `Revoked UNLIMITED PRO access from ${targetUser.name || targetUser.email}`;
    } else {
      const currentLegacy = targetUser.available_quota || 0;
      const hasNewBuckets = targetUser.free_tokens !== undefined;

      const currentPremium = hasNewBuckets
        ? targetUser.premium_tokens || 0
        : Math.max(0, currentLegacy - 3);
      const currentFree = hasNewBuckets
        ? targetUser.free_tokens
        : Math.min(3, currentLegacy);

      updates = {
        premium_tokens: currentPremium + customTokens, // Gift hamesha Premium me jayega
        free_tokens: currentFree, // Free tokens permanently fix ho jayenge
        available_quota: currentLegacy + customTokens, // Keep legacy in sync
        last_upgrade_date: now,
        last_upgrade_plan: planName,
        billingHistory: [newRecord, ...history],
      };
      msg = `Added ${customTokens} Premium Tokens to ${targetUser.name || targetUser.email}`;
    }

    setSysConfirm({
      title: "OVERRIDE PLAN?",
      msg: `Execute manual billing override?\nACTION: ${msg}`,
      action: async () => {
        try {
          await update(ref(database, `users/${uid}`), updates);
          // Update Local State instantly
          setAllUsers((prev) =>
            prev.map((u) => (u.uid === uid ? { ...u, ...updates } : u)),
          );
          if (selectedExaminer && selectedExaminer.uid === uid) {
            setSelectedExaminer({ ...selectedExaminer, ...updates });
          }
          setSysAlert({
            title: "Upgrade Successful",
            msg: msg,
            type: "success",
          });
        } catch (e) {
          setSysAlert({
            title: "Error",
            msg: "Failed to force upgrade.",
            type: "error",
          });
        }
      },
    });
  };

  //Smart Nuke & Archive Engine
  const deleteGlobalTest = (t) => {
    setNukeConfirm(t); // Modal open karega
  };

  const executeTotalWipe = async (t) => {
    try {
      if (t.isPhase3) {
        await remove(ref(database, `tests_metadata/${t.id}`));
        await remove(ref(database, `test_questions/${t.id}`));
        await remove(ref(database, `test_submissions/${t.id}`));
      } else {
        await remove(ref(database, `tests/${t.dbKey}`));
      }
      setAllTests((prev) => prev.filter((test) => test.id !== t.id));
      setSysAlert({
        title: "Eradicated",
        msg: "Test wiped from existence permanently.",
        type: "success",
      });
      setViewingSubsFor(null);
      setNukeConfirm(null);
    } catch (e) {
      setSysAlert({ title: "Error", msg: "Failed deletion.", type: "error" });
    }
  };

  const executeStudentArchive = async (t) => {
    try {
      const updates = {
        isDeletedByExaminer: true,
        isArchivedForStudents: true,
      };
      if (t.isPhase3) {
        await update(ref(database, `tests_metadata/${t.id}`), updates);
      } else {
        await update(ref(database, `tests/${t.dbKey}`), updates);
      }
      setAllTests((prev) =>
        prev.map((test) => (test.id === t.id ? { ...test, ...updates } : test)),
      );
      setSysAlert({
        title: "Archived",
        msg: "Student copy preserved. Test hidden from Admin Vault.",
        type: "success",
      });
      setViewingSubsFor(null);
      setNukeConfirm(null);
    } catch (e) {
      setSysAlert({ title: "Error", msg: "Failed to archive.", type: "error" });
    }
  };

  const deleteIndividualSub = (t, s, idx) => {
    const targetUid =
      s?.fbKey ||
      s?.studentKey ||
      s?.uid ||
      (typeof s === "string" ? s : idx.toString());
    const sName = s?.name || "Student";
    setSysConfirm({
      title: "DELETE RECORD?",
      msg: `Erase submission of ${sName} from "${t.title}"?`,
      action: async () => {
        try {
          if (t.isPhase3) {
            // 🛡️ DATA-01 FIX: Direct targeted key deletion. NEVER write an array over the map!
            await remove(
              ref(
                database,
                `test_submissions/${t.id}/submissions/${targetUid}`,
              ),
            );

            // Wipe student receipt if studentKey/uid exists
            const candidateKeys = [s?.uid, s?.studentKey, targetUid].filter(
              Boolean,
            );
            for (const cKey of candidateKeys) {
              await remove(
                ref(database, `user_submissions/${cKey}/${t.id}`),
              ).catch(() => {});
              if (t.dbKey && t.dbKey !== t.id) {
                await remove(
                  ref(database, `user_submissions/${cKey}/${t.dbKey}`),
                ).catch(() => {});
              }
            }

            // Decrement submission count safely
            await update(ref(database, `tests_metadata/${t.id}`), {
              submissionCount: Math.max((t.submissionCount || 1) - 1, 0),
            });
          } else {
            await remove(
              ref(database, `tests/${t.dbKey}/submissions/${targetUid}`),
            );
            const candidateKeys = [s?.uid, s?.studentKey, targetUid].filter(
              Boolean,
            );
            for (const cKey of candidateKeys) {
              await remove(
                ref(database, `user_submissions/${cKey}/${t.id}`),
              ).catch(() => {});
              if (t.dbKey && t.dbKey !== t.id) {
                await remove(
                  ref(database, `user_submissions/${cKey}/${t.dbKey}`),
                ).catch(() => {});
              }
            }
          }

          // 🛡️ FIX: Locally remove from the array state WITHOUT sending that array back to Firebase
          let newSubs = safeArray(t.submissions).filter((sub) => {
            const currentSubUid = sub?.fbKey || sub?.studentKey || sub?.uid;
            return currentSubUid !== targetUid;
          });
          const updatedTest = {
            ...t,
            submissions: newSubs,
            submissionCount: Math.max((t.submissionCount || 1) - 1, 0),
          };
          setViewingSubsFor(updatedTest);
          setAllTests((prev) =>
            prev.map((test) => (test.id === t.id ? updatedTest : test)),
          );
          setSysAlert({
            title: "Deleted",
            msg: `${sName}'s record removed permanently without corrupting database keys.`,
            type: "success",
          });
        } catch (e) {
          console.error("Delete sub error:", e);
          setSysAlert({
            title: "Error",
            msg: "Failed to delete record.",
            type: "error",
          });
        }
      },
    });
  };

  const adminChangeName = async (uid, currentName) => {
    const newName = prompt(
      `Enter new legal name for user (Current: ${currentName || "N/A"}):`,
    );
    if (newName && newName.trim() !== "") {
      try {
        await update(ref(database, `users/${uid}`), {
          legalName: newName.trim(),
        });
        setAllUsers((prev) =>
          prev.map((u) =>
            u.uid === uid ? { ...u, legalName: newName.trim() } : u,
          ),
        );
        setSysAlert({
          title: "Name Updated",
          msg: `User's official name overridden to ${newName.trim()}`,
          type: "success",
        });
      } catch (e) {
        setSysAlert({
          title: "Error",
          msg: "Failed to update name in database.",
          type: "error",
        });
      }
    }
  };

  // ===============================================
  // DERIVED DATA & METRICS (Upgraded Radar Engine)
  // ===============================================
  const liveExams = allTests.filter((t) => t.isActive !== false).length;
  let totalSubsCount = 0;
  let totalQuestionsInSystem = 0;
  let cheatAttemptsCaught = 0;
  let radarFeed = [];

  allTests.forEach((t) => {
    totalQuestionsInSystem += safeArray(t.questions).length;
    const subs = safeArray(t.submissions);
    totalSubsCount += subs.length;

    // 1. Log Submissions
    subs.forEach((s) => {
      cheatAttemptsCaught += safeArray(s.cheatLogs).length;
      if (s.time && s.name) {
        radarFeed.push({
          timestamp: s.timestamp || 0,
          time: s.time,
          msg: `${s.name} submitted test [${t.code}] with score: ${s.score}`,
          type: "sub",
        });
      }
    });

    // 2. Log New Exam Creations
    if (t.createdAt) {
      const cName =
        allUsers.find((u) => u.uid === t.creatorUid)?.name || "An Examiner";
      radarFeed.push({
        timestamp: t.createdAt,
        time: new Date(t.createdAt).toLocaleString("en-IN", {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        msg: `${cName} forged a new exam: ${t.title} [${t.code}]`,
        type: "exam",
      });
    }
  });

  // 3. Log New Citizen Signups
  allUsers.forEach((u) => {
    if (u.createdAt || u.timestamp) {
      const ts = u.createdAt || u.timestamp;
      radarFeed.push({
        timestamp: ts,
        time: new Date(ts).toLocaleString("en-IN", {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        msg: `${u.legalName || u.name || u.email} entered the system.`,
        type: "user",
      });
    }
  });

  // Sort strictly by latest timestamp and take top 15 events
  radarFeed.sort((a, b) => b.timestamp - a.timestamp);
  radarFeed = radarFeed.slice(0, 15);

  // ===============================================
  // VIEW 1: INDIVIDUAL SUBMISSIONS LEDGER (God Mode)
  // ===============================================
  if (viewingSubsFor) {
    const subs = safeArray(viewingSubsFor.submissions);
    return (
      <motion.div
        initial="hidden"
        animate="visible"
        variants={fadeUp}
        className="p-4 md:p-8 max-w-5xl mx-auto font-sans min-h-screen"
      >
        <button
          className="mb-6 px-4 py-2 font-black text-[#D4AF37] bg-[#0B0F19] border border-[#D4AF37] rounded-md hover:bg-slate-900 transition-colors flex items-center gap-2"
          onClick={() => {
            setViewingSubsFor(null);
          }}
        >
          <i className="ti ti-arrow-left"></i> BACK TO VAULT
        </button>

        <div className="bg-white border-2 border-[#8B0000] rounded-xl p-5 md:p-8 shadow-sm">
          <div className="border-b-2 border-slate-200 pb-6 mb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <h2 className="m-0 text-[#0B0F19] font-black text-2xl mb-1">
                {viewingSubsFor.title}
              </h2>
              <p className="m-0 text-slate-500 text-sm font-bold">
                ACCESS CODE:{" "}
                <span className="text-[#A32D2D]">{viewingSubsFor.code}</span>
              </p>
            </div>
            <div className="bg-[#0B0F19] text-[#D4AF37] px-4 py-2 rounded-lg font-black text-sm whitespace-nowrap">
              TOTAL SUBMISSIONS: {subs.length}
            </div>
          </div>

          {subs.length === 0 ? (
            <div className="text-center py-16 px-4 text-slate-400">
              <i className="ti ti-ghost text-6xl block mb-4 opacity-50"></i>
              <p className="font-semibold text-base">
                Vault empty. No submissions exist for this test.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 hide-scrollbar">
              <table className="w-full min-w-[700px] border-collapse text-left">
                <thead>
                  <tr className="bg-[#0B0F19] text-[#D4AF37]">
                    <th className="p-4 font-bold uppercase tracking-wider text-sm">
                      Student Identity
                    </th>
                    <th className="p-4 font-bold uppercase tracking-wider text-sm">
                      Timestamp
                    </th>
                    <th className="p-4 font-bold uppercase tracking-wider text-sm text-center">
                      Score
                    </th>
                    <th className="p-4 font-bold uppercase tracking-wider text-sm text-right">
                      God Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {subs.map((s, idx) => {
                    const pct = viewingSubsFor.totalMarks
                      ? Math.round((s.score / viewingSubsFor.totalMarks) * 100)
                      : 0;
                    const hasCheated = safeArray(s.cheatLogs).length > 0;
                    return (
                      <tr
                        key={idx}
                        className={`border-b border-slate-200 ${hasCheated ? "bg-red-50" : "even:bg-white odd:bg-slate-50"} hover:bg-slate-100 transition-colors`}
                      >
                        <td className="p-4">
                          <div className="font-black text-[#0B0F19] text-[15px] flex items-center gap-1.5">
                            {s.name}
                            {hasCheated && (
                              <i
                                className="ti ti-shield-x text-[#A32D2D]"
                                title="Cheat Attempt Detected"
                              ></i>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 font-semibold mt-1">
                            Roll: {s.roll || "N/A"}
                          </div>
                        </td>
                        <td className="p-4 text-[13px] text-slate-600 font-medium">
                          {s.time}
                        </td>
                        <td className="p-4 text-center">
                          <div className="font-black text-[#185FA5] text-lg leading-none">
                            {s.score}
                          </div>
                          <div className="text-[11px] text-slate-400 font-bold mt-1">
                            {pct}%
                          </div>
                        </td>
                        <td className="p-4 text-right">
                          <button
                            className="px-3 py-2 font-bold bg-[#FCEBEB] text-[#A32D2D] border border-[#F7C1C1] rounded-md hover:bg-red-100 transition-colors text-[13px] flex items-center justify-end gap-1.5 ml-auto"
                            onClick={() =>
                              deleteIndividualSub(viewingSubsFor, s, idx)
                            }
                          >
                            <i className="ti ti-trash-x"></i> Purge
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Inline Confirm Modal */}
        <AnimatePresence>
          {sysConfirm && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[9999] bg-[#0B0F19]/80 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ scale: 0.9 }}
                animate={{ scale: 1 }}
                className="bg-[#0B0F19] border-2 border-[#A32D2D] rounded-2xl p-6 md:p-8 max-w-sm w-full text-center shadow-xl"
              >
                <i className="ti ti-alert-triangle text-5xl text-red-500 mb-4 block"></i>
                <h3 className="text-xl mb-3 text-white font-black">
                  {sysConfirm.title}
                </h3>
                <p className="text-slate-300 mb-8 font-medium leading-relaxed">
                  {sysConfirm.msg}
                </p>
                <div className="flex gap-3">
                  <button
                    className="flex-1 justify-center py-3 bg-slate-800 text-white font-bold rounded-lg hover:bg-slate-700"
                    onClick={() => setSysConfirm(null)}
                  >
                    Abort
                  </button>
                  <button
                    className="flex-1 justify-center py-3 bg-[#8B0000] text-white font-black rounded-lg hover:bg-red-900"
                    onClick={() => {
                      sysConfirm.action();
                      setSysConfirm(null);
                    }}
                  >
                    Execute
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    );
  }

  // ===============================================
  // VIEW 2: MAIN GOD MODE DASHBOARD
  // ===============================================
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={fadeUp}
      className="p-4 md:p-8 max-w-7xl mx-auto font-sans min-h-screen relative"
    >
      {/* 🔥 FLOATING SIDEBAR TOGGLE (SMART APP-STYLE MENU) */}
      <button
        onClick={() => setIsSidebarOpen(true)}
        className={`fixed bottom-6 left-1/2 -translate-x-1/2 sm:translate-x-0 sm:top-32 sm:bottom-auto sm:left-6 z-[90] h-12 sm:w-14 sm:h-14 bg-[#0B0F19] text-[#D4AF37] rounded-full shadow-[0_8px_30px_rgba(212,175,55,0.4)] flex items-center justify-center text-xl sm:text-2xl hover:bg-slate-900 transition-all duration-300 border border-[#D4AF37]/50 group cursor-pointer px-6 sm:px-0 gap-2 ${isSidebarOpen ? "opacity-0 scale-50 pointer-events-none" : "opacity-100 scale-100 hover:scale-105"}`}
        title="Open Admin Tabs"
      >
        <i className="ti ti-menu-2"></i>
        {/* Sirf phone me dikhega 'MENU' text */}
        <span className="font-black text-sm tracking-widest sm:hidden">
          MENU
        </span>
      </button>
      {/* 🔥 SLIDING SIDEBAR WINDOW */}
      <AnimatePresence>
        {isSidebarOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsSidebarOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[70]"
            ></motion.div>

            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed top-0 left-0 h-full w-[280px] bg-[#0B0F19] border-r border-[#D4AF37]/20 z-[80] shadow-[20px_0_50px_rgba(0,0,0,0.5)] flex flex-col px-6 pb-6 pt-16 sm:pt-36"
            >
              <div className="flex justify-between items-center mb-8 pb-4 border-b border-slate-800">
                <div className="text-[#D4AF37] font-black text-xl tracking-widest flex items-center gap-2">
                  <i className="ti ti-crown text-2xl"></i> GOD MODE
                </div>
                <button
                  onClick={() => setIsSidebarOpen(false)}
                  className="text-slate-500 hover:text-white transition-colors bg-slate-800 rounded-full w-8 h-8 flex items-center justify-center"
                >
                  <i className="ti ti-x text-lg"></i>
                </button>
              </div>

              <div className="flex flex-col gap-2 overflow-y-auto hide-scrollbar">
                {[
                  {
                    id: "pulse",
                    icon: "ti-activity-heartbeat",
                    label: "System Pulse",
                  },
                  { id: "analytics", icon: "ti-chart-pie", label: "Analytics" },
                  {
                    id: "users",
                    icon: "ti-users-group",
                    label: "Citizen Matrix",
                  },
                  {
                    id: "examiners",
                    icon: "ti-briefcase",
                    label: "Examiners Ops",
                  },
                  { id: "tests", icon: "ti-database", label: "Global Vault" },
                  { id: "radar", icon: "ti-radar", label: "Radar Ops" },
                  { id: "logs", icon: "ti-bug", label: "System Logs" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => {
                      setActiveTab(tab.id);
                      setIsSidebarOpen(false);
                    }}
                    className={`w-full text-left px-5 py-4 font-black rounded-2xl transition-all flex items-center gap-3 text-[15px] tracking-wide ${activeTab === tab.id ? "bg-gradient-to-r from-[#8B0000] to-red-900 text-white shadow-lg shadow-red-900/40 border border-red-500/30" : "bg-transparent text-slate-400 hover:bg-slate-800 hover:text-slate-200"}`}
                  >
                    <i className={`ti ${tab.icon} text-[22px]`}></i> {tab.label}
                  </button>
                ))}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
      {/* 🔥 PREMIUM HERO CARD (Perfectly Responsive) */}
      <div className="bg-gradient-to-br from-[#0B0F19] to-[#121626] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 md:p-10 text-white mb-8 sm:mb-10 flex flex-col lg:flex-row justify-between lg:items-center gap-5 sm:gap-8 relative overflow-hidden border border-slate-800 shadow-2xl sm:ml-24 pb-6 sm:pb-8">
        {/* Background Glows */}
        <div className="absolute -top-16 -right-16 sm:-top-24 sm:-right-24 w-48 h-48 sm:w-64 sm:h-64 bg-[#D4AF37]/10 blur-[60px] sm:blur-[80px] rounded-full pointer-events-none"></div>
        <div className="absolute -bottom-16 -left-16 sm:-bottom-24 sm:-left-24 w-48 h-48 sm:w-64 sm:h-64 bg-blue-600/10 blur-[60px] sm:blur-[80px] rounded-full pointer-events-none"></div>
        <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-[0.03]"></div>

        {/* Left Content (Logo + Titles) */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6 w-full lg:w-auto z-10">
          {/* Mobile Side-by-Side Wrapper */}
          <div className="flex items-center gap-4 w-full sm:w-auto">
            <div className="w-14 h-14 sm:w-20 sm:h-20 bg-gradient-to-br from-[#1a1c29] to-[#0B0F19] border border-[#D4AF37]/30 rounded-[14px] sm:rounded-2xl flex items-center justify-center text-3xl sm:text-4xl text-[#D4AF37] shadow-[0_0_20px_rgba(212,175,55,0.15)] shrink-0">
              <i className="ti ti-infinity"></i>
            </div>
            <div className="flex flex-col items-start min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 text-[9px] sm:text-[10px] font-black uppercase tracking-widest mb-1 shadow-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping"></span>{" "}
                <span className="truncate">ROOT CLEARANCE</span>
              </div>
              <h2 className="m-0 text-[24px] sm:text-[36px] md:text-[42px] font-black tracking-tight text-white leading-none truncate w-full">
                OMNI-CONTROL
              </h2>
            </div>
          </div>

          {/* UID Badge */}
          <div className="w-full sm:w-auto mt-1 sm:mt-12 sm:-ml-2">
            <div className="text-[11px] sm:text-[12px] text-slate-400 font-mono font-bold tracking-wide bg-black/40 px-3 py-1.5 rounded-lg border border-slate-700/50 inline-flex items-center gap-2">
              <i className="ti ti-fingerprint text-[#D4AF37]"></i> UID:{" "}
              {currentUser.uid.substring(0, 10)}...
            </div>
          </div>
        </div>

        {/* Right Content (Stats Box) */}
        <div className="w-full lg:w-auto z-10 mt-2 lg:mt-0">
          <div className="bg-white/5 backdrop-blur-md px-5 py-4 sm:px-8 sm:py-5 rounded-xl sm:rounded-[20px] border border-white/10 flex items-center justify-between gap-6 shadow-xl relative overflow-hidden group hover:bg-white/10 transition-colors w-full lg:min-w-[250px]">
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000"></div>
            <div>
              <div className="text-3xl sm:text-[42px] font-black text-transparent bg-clip-text bg-gradient-to-r from-[#D4AF37] to-amber-200 leading-none mb-1 filter drop-shadow-lg">
                {platformInstalls}
              </div>
              <div className="text-[10px] sm:text-[11px] font-black text-slate-400 uppercase tracking-[2px]">
                Global Installs
              </div>
            </div>
            <i className="ti ti-world text-4xl sm:text-5xl text-white/10 group-hover:text-white/20 transition-colors"></i>
          </div>
        </div>
      </div>
      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.2 }}
        >
          {/* ============================== */}
          {/* TAB 1: PLATFORM PULSE          */}
          {/* ============================== */}
          {activeTab === "pulse" && (
            <div className="space-y-6 md:space-y-8">
              {/* God Voice */}
              <div className="bg-[#0B0F19] border border-slate-800 p-5 md:p-6 rounded-2xl">
                <div className="flex items-center gap-2 mb-4">
                  <i className="ti ti-speakerphone text-[#D4AF37] text-xl"></i>
                  <h3 className="text-white m-0 text-base font-bold">
                    God Voice (Global Broadcast)
                  </h3>
                </div>
                {currentBroadcast && (
                  <div className="p-3 md:p-4 bg-[#D4AF37]/10 border-l-4 border-[#D4AF37] text-slate-300 text-sm mb-4 italic rounded-r-md">
                    <strong className="mr-1">Current Broadcast:</strong> "
                    {currentBroadcast}"
                  </div>
                )}
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    placeholder="Type an emergency message or system update for all users..."
                    value={broadcastMsg}
                    onChange={(e) => setBroadcastMsg(e.target.value)}
                    className="flex-1 p-3 bg-slate-800 border border-slate-700 text-white rounded-lg outline-none min-w-[200px]"
                  />
                  <button
                    className="px-6 py-3 bg-[#D4AF37] text-[#0B0F19] font-black rounded-lg border-none hover:bg-amber-400 transition-colors"
                    onClick={updateGodVoice}
                  >
                    Send to All
                  </button>
                </div>
              </div>

              {/* Exact Original White Stats Cards */}
              <motion.div
                variants={staggerContainer}
                initial="hidden"
                animate="visible"
                className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6"
              >
                {[
                  {
                    icon: "ti-users",
                    color: "#185FA5",
                    val: allUsers.length || "N/A",
                    label: "Total Citizens",
                  },
                  {
                    icon: "ti-files",
                    color: "#854F0B",
                    val: allTests.length,
                    label: "Exams Forged",
                  },
                  {
                    icon: "ti-device-gamepad",
                    color: "#10B981",
                    val: liveExams,
                    label: "Active Intakes",
                  },
                  {
                    icon: "ti-server",
                    color: "#3C3489",
                    val: totalSubsCount,
                    label: "Total Submissions",
                  },
                ].map((stat, i) => (
                  <motion.div
                    variants={fadeUp}
                    key={i}
                    className="bg-white border border-slate-200 p-6 md:p-8 rounded-2xl text-center"
                  >
                    <i
                      className={`ti ${stat.icon} text-[38px] mb-4 block`}
                      style={{ color: stat.color }}
                    ></i>
                    <div className="text-[32px] md:text-[42px] font-black text-[#0B0F19] leading-none mb-2">
                      {stat.val}
                    </div>
                    <div className="text-[11px] md:text-[13px] font-black text-slate-500 uppercase tracking-widest">
                      {stat.label}
                    </div>
                  </motion.div>
                ))}
              </motion.div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 md:gap-8">
                {/* Live System Radar (Upgraded with Types) */}
                <div className="bg-white rounded-3xl p-6 md:p-8 border border-slate-200 shadow-sm">
                  <h3 className="text-slate-900 m-0 mb-6 text-lg font-black flex items-center gap-2">
                    <i className="ti ti-radar text-[#185FA5]"></i> Live System
                    Radar
                  </h3>
                  <div className="h-[250px] overflow-y-auto pr-2 custom-scrollbar">
                    {radarFeed.length > 0 ? (
                      radarFeed.map((feed, i) => (
                        <div
                          key={i}
                          className={`border-l-4 pl-4 mb-5 relative ${feed.type === "user" ? "border-blue-200" : feed.type === "exam" ? "border-purple-200" : "border-emerald-200"}`}
                        >
                          <div
                            className={`absolute w-3 h-3 border-2 border-white rounded-full -left-[8px] top-0 shadow-sm ${feed.type === "user" ? "bg-blue-500" : feed.type === "exam" ? "bg-purple-500" : "bg-[#10B981]"}`}
                          ></div>
                          <div className="text-[11px] text-slate-400 mb-1 font-black tracking-wide uppercase">
                            [{feed.time}]
                            {feed.type === "user" && (
                              <span className="ml-1 text-blue-500">
                                &bull; NEW CITIZEN
                              </span>
                            )}
                            {feed.type === "exam" && (
                              <span className="ml-1 text-purple-500">
                                &bull; EXAM FORGED
                              </span>
                            )}
                          </div>
                          <div className="text-[14px] text-slate-700 font-semibold leading-relaxed">
                            {feed.msg}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="text-slate-500 text-[14px] font-semibold bg-slate-50 p-4 rounded-xl text-center">
                        No recent activity detected.
                      </div>
                    )}
                  </div>
                </div>

                {/* Analytics blocks (Original colors) */}
                <div className="flex flex-col gap-4 md:gap-6">
                  <div className="bg-[#FCEBEB] border border-[#F7C1C1] rounded-2xl p-5 md:p-6">
                    <div className="flex justify-between items-center mb-3">
                      <h3 className="text-[#A32D2D] m-0 text-base font-bold flex items-center gap-2">
                        <i className="ti ti-shield-x"></i> Proctoring AI Module
                      </h3>
                      <span className="bg-[#A32D2D] text-white px-2.5 py-1 rounded-full text-xs font-black">
                        ACTIVE
                      </span>
                    </div>
                    <div className="text-[36px] font-black text-[#A32D2D] leading-none mb-2">
                      {cheatAttemptsCaught}
                    </div>
                    <div className="text-[13px] text-[#791F1F] font-bold">
                      Total Cheat Violations Intercepted
                    </div>
                  </div>

                  <div className="bg-[#f8fafc] border border-slate-200 rounded-2xl p-5 md:p-6">
                    <h3 className="text-[#0f172a] m-0 mb-4 text-base font-bold flex items-center gap-2">
                      <i className="ti ti-database"></i> Database Quota Health
                    </h3>
                    <div className="flex justify-between text-[13px] text-slate-600 font-bold mb-2">
                      <span>Storage Nodes (Questions)</span>
                      <span>{totalQuestionsInSystem} Units</span>
                    </div>
                    <div className="h-2 bg-slate-200 rounded-full overflow-hidden mb-2">
                      <div
                        className="h-full bg-[#185FA5]"
                        style={{
                          width: `${Math.min(100, (totalQuestionsInSystem / 5000) * 100)}%`,
                        }}
                      ></div>
                    </div>
                    <div className="text-[11px] text-slate-400 text-right font-semibold">
                      Free Tier Limit: ~5000
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ============================== */}
          {/* TAB 2: GRAPHICAL ANALYTICS     */}
          {/* ============================== */}
          {activeTab === "analytics" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 md:gap-8 animate-[fadeIn_0.3s_ease]">
              {/* Box 1: Platform Accuracy */}
              <div className="bg-white border-2 border-slate-100 rounded-3xl p-6 md:p-8 shadow-sm hover:shadow-md transition-shadow">
                <h3 className="text-slate-900 text-lg m-0 mb-2 font-black flex items-center gap-2">
                  <i className="ti ti-target text-[#185FA5] text-2xl"></i>{" "}
                  Platform Accuracy Index
                </h3>
                <p className="text-sm text-slate-500 font-bold mb-6">
                  Aggregate ratio of correct vs incorrect answers.
                </p>
                <div className="h-[280px] relative w-full">
                  <canvas id="accuracyChart"></canvas>
                </div>
              </div>

              {/* Box 2: Engagement Trend */}
              <div className="bg-white border-2 border-slate-100 rounded-3xl p-6 md:p-8 shadow-sm hover:shadow-md transition-shadow">
                <h3 className="text-slate-900 text-lg m-0 mb-2 font-black flex items-center gap-2">
                  <i className="ti ti-activity-heartbeat text-[#D4AF37] text-2xl"></i>{" "}
                  Platform Engagement
                </h3>
                <p className="text-sm text-slate-500 font-bold mb-6">
                  Daily submission volume across all live exams (7 Days).
                </p>
                <div className="h-[280px] relative w-full">
                  <canvas id="trendChart"></canvas>
                </div>
              </div>

              {/* Box 3: Role Demographics */}
              <div className="bg-white border-2 border-slate-100 rounded-3xl p-6 md:p-8 shadow-sm hover:shadow-md transition-shadow">
                <h3 className="text-slate-900 text-lg m-0 mb-2 font-black flex items-center gap-2">
                  <i className="ti ti-users text-[#185FA5] text-2xl"></i>{" "}
                  Citizen Demographics
                </h3>
                <p className="text-sm text-slate-500 font-bold mb-6">
                  Distribution of clearance levels and roles.
                </p>
                <div className="h-[280px] relative w-full">
                  <canvas id="roleChart"></canvas>
                </div>
              </div>

              {/* Box 4: System Integrity (Proctoring) */}
              <div className="bg-white border-2 border-slate-100 rounded-3xl p-6 md:p-8 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden">
                {/* Alert background glow for security box */}
                <div className="absolute top-0 right-0 w-32 h-32 bg-red-50 rounded-bl-full -z-10"></div>

                <h3 className="text-slate-900 text-lg m-0 mb-2 font-black flex items-center gap-2">
                  <i className="ti ti-shield-check text-[#8B0000] text-2xl"></i>{" "}
                  Proctoring Integrity Radar
                </h3>
                <p className="text-sm text-slate-500 font-bold mb-6">
                  Ratio of clean submissions vs intercepted cheat attempts.
                </p>
                <div className="h-[280px] relative w-full">
                  <canvas id="integrityChart"></canvas>
                </div>
              </div>
            </div>
          )}

          {/* ============================== */}
          {/* TAB 3: USER MATRIX             */}
          {/* ============================== */}
          {activeTab === "users" && (
            <motion.div className="bg-white border border-slate-200 p-4 md:p-6 rounded-2xl shadow-sm">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
                <h2 className="text-lg m-0 font-bold text-slate-900">
                  Citizen Registry
                </h2>

                {/* NAYA BUTTON ADD KIYA */}
                <button
                  className="flex items-center justify-center gap-2 px-4 py-2 bg-[#8B0000] text-white font-medium rounded-md hover:bg-red-900 transition-colors text-sm w-full sm:w-auto shadow-md"
                  onClick={() => {
                    setShowBulkModal(true);
                    setBulkResult(null);
                  }}
                >
                  <i className="ti ti-users-plus"></i> Custom Add+
                </button>
                <button
                  className="flex items-center justify-center gap-2 px-4 py-2 bg-[#185FA5] text-white font-medium rounded-md hover:bg-[#0C447C] transition-colors text-sm w-full sm:w-auto disabled:opacity-50"
                  onClick={fetchUsersData}
                  disabled={isLoadingUsers}
                >
                  {isLoadingUsers ? (
                    "Fetching..."
                  ) : (
                    <>
                      <i className="ti ti-download"></i> Load Users Matrix
                    </>
                  )}
                </button>
              </div>

              {isLoadingUsers ? (
                <div className="text-center py-12">
                  <div className="w-8 h-8 border-4 border-[#185FA5] border-t-transparent rounded-full animate-spin mx-auto"></div>
                </div>
              ) : allUsers.length === 0 ? (
                <div className="text-center py-12 text-slate-500 font-medium">
                  Click "Load Users Matrix" to fetch database records.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg hide-scrollbar">
                  <table className="w-full min-w-[900px] text-left border-collapse">
                    <thead>
                      <tr className="bg-[#0B0F19] text-[#D4AF37] text-[13px] uppercase tracking-wide">
                        <th className="p-4 font-bold">Citizen Info</th>
                        <th className="p-4 font-bold">Email & UID</th>
                        <th className="p-4 font-bold text-center">
                          Clearance Level
                        </th>
                        <th className="p-4 font-bold text-right">
                          God Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {allUsers.map((u, i) => (
                        <tr
                          key={u.uid}
                          className={`${u.isBlocked ? "bg-[#fff0f0] opacity-70" : "even:bg-white odd:bg-slate-50"} hover:bg-slate-100 transition-colors`}
                        >
                          <td className="p-4">
                            <div className="font-black text-slate-900 text-base flex items-center gap-2">
                              {u.legalName || u.name || "Unknown Entity"}
                              {u.isBlocked && (
                                <i
                                  className="ti ti-ban text-[#A32D2D]"
                                  title="Account Suspended"
                                ></i>
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-1.5">
                              <span className="text-[12px] text-slate-500 font-bold">
                                {u.rollNo || u.examinerId || "No ID"}
                              </span>
                              {u.profileLocked ? (
                                <span className="bg-[#EAF3DE] text-[#27500A] px-1.5 py-0.5 rounded text-[10px] font-bold border border-[#C0DD97] flex items-center gap-1">
                                  <i className="ti ti-lock"></i> Locked
                                </span>
                              ) : (
                                <span className="bg-[#FAEEDA] text-[#633806] px-1.5 py-0.5 rounded text-[10px] font-bold border border-[#FAC775]">
                                  Unverified
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-4">
                            <div className="text-[14px] text-slate-800 font-bold">
                              {u.email}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono mt-1">
                              {u.uid}
                            </div>
                          </td>
                          <td className="p-4 text-center">
                            {u.uid === currentUser.uid ? (
                              <span className="inline-flex bg-[#0B0F19] text-[#D4AF37] text-[12px] font-black px-3 py-1.5 rounded-md tracking-wider">
                                <i className="ti ti-crown mr-1"></i> SYSTEM
                                OWNER
                              </span>
                            ) : (
                              <select
                                value={u.role || "student"}
                                onChange={(e) =>
                                  changeUserRole(
                                    u.uid,
                                    e.target.value,
                                    u.legalName || u.name || "User",
                                  )
                                }
                                className={`p-2 rounded-lg text-[13px] font-bold border outline-none cursor-pointer text-center ${u.role === "admin" ? "bg-[#FCEBEB] text-[#A32D2D] border-[#F7C1C1]" : u.role === "examiner" ? "bg-[#EAF3DE] text-[#3B6D11] border-[#C0DD97]" : "bg-slate-100 text-slate-600 border-slate-300"}`}
                              >
                                <option value="student">Student</option>
                                <option value="examiner">Examiner</option>
                                <option value="admin">Admin</option>
                              </select>
                            )}
                          </td>
                          <td className="p-4 text-right">
                            {u.uid !== currentUser.uid && (
                              <div className="flex gap-2 justify-end flex-wrap">
                                <button
                                  className="p-2 bg-white text-[#854F0B] border border-[#FAC775] rounded-md hover:bg-[#FAEEDA] transition-colors"
                                  onClick={() =>
                                    adminChangeName(
                                      u.uid,
                                      u.legalName || u.name,
                                    )
                                  }
                                  title="Force Edit Name"
                                >
                                  <i className="ti ti-pencil text-base"></i>
                                </button>
                                <button
                                  className={`p-2 border rounded-md transition-colors ${u.isBlocked ? "bg-[#EAF3DE] text-[#3B6D11] border-[#C0DD97] hover:bg-[#dcefc8]" : "bg-[#fff5f5] text-[#A32D2D] border-[#ffcdd2] hover:bg-[#f8d0d0]"}`}
                                  onClick={() =>
                                    toggleUserBlock(
                                      u.uid,
                                      u.isBlocked,
                                      u.legalName || u.name || "User",
                                    )
                                  }
                                  title={
                                    u.isBlocked
                                      ? "Unblock User"
                                      : "Suspend User"
                                  }
                                >
                                  <i
                                    className={`ti ${u.isBlocked ? "ti-user-check" : "ti-user-off"} text-base`}
                                  ></i>
                                </button>
                                <button
                                  className="p-2 bg-[#8B0000] text-white rounded-md hover:bg-red-800 transition-colors border-none"
                                  onClick={() =>
                                    eradicateUser(
                                      u.uid,
                                      u.legalName || u.name || "User",
                                    )
                                  }
                                  title="Permanently Eradicate"
                                >
                                  <i className="ti ti-trash-x text-base"></i>
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </motion.div>
          )}

          {/* ============================== */}
          {/* TAB 4: GLOBAL VAULT (UPGRADED) */}
          {/* ============================== */}
          {activeTab === "tests" && (
            <div className="space-y-6 md:space-y-8 animate-[fadeIn_0.3s_ease]">
              {/* 🎛️ Smart Control Ribbon */}
              <div className="bg-white border border-slate-200 shadow-sm p-5 md:p-6 rounded-3xl flex flex-col xl:flex-row justify-between items-center gap-6">
                {/* Search Bar */}
                <div className="relative w-full xl:w-[450px]">
                  <i className="ti ti-search absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-lg"></i>
                  <input
                    type="text"
                    placeholder="Search by Exam Title, Code, or Creator UID..."
                    value={vaultSearch}
                    onChange={(e) => setVaultSearch(e.target.value)}
                    className="w-full pl-11 pr-4 py-3.5 bg-slate-50 border-2 border-slate-200 text-slate-900 font-bold rounded-xl outline-none focus:border-[#185FA5] transition-all shadow-inner"
                  />
                  {vaultSearch && (
                    <i
                      className="ti ti-x absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer hover:text-slate-600"
                      onClick={() => setVaultSearch("")}
                    ></i>
                  )}
                </div>

                {/* Quick Filters */}
                <div className="flex bg-slate-100 p-1.5 rounded-xl border border-slate-200 w-full xl:w-auto overflow-x-auto hide-scrollbar shrink-0">
                  {["all", "live", "closed", "deleted"].map((f) => (
                    //DELETED ADD KIYA
                    <button
                      key={f}
                      onClick={() => setVaultFilter(f)}
                      className={`flex-1 xl:flex-none px-5 py-2.5 rounded-lg font-black text-[12px] uppercase tracking-wider transition-all whitespace-nowrap ${vaultFilter === f ? "bg-white text-[#8B0000] shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
                    >
                      {f === "all"
                        ? "All Exams"
                        : f === "live"
                          ? "Live Intakes"
                          : f === "closed"
                            ? "Closed"
                            : "🗑️ Deleted"}
                    </button>
                  ))}
                </div>
              </div>{" "}
              {/* 🔥 YE WALA DIV GAYAB HO GAYA THA! */}
              {/* 📊 Premium Vault Table */}
              <div className="bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden p-0 relative">
                {/* Background Pattern */}
                <div className="absolute top-0 right-0 w-64 h-64 bg-slate-50 rounded-bl-full -z-10 opacity-50"></div>

                <div className="overflow-x-auto custom-scrollbar">
                  <table className="w-full min-w-[1000px] text-left border-collapse">
                    <thead>
                      <tr className="bg-[#0B0F19] text-[#D4AF37] text-[12px] uppercase tracking-widest border-b-4 border-[#8B0000]">
                        <th className="p-5 font-black whitespace-nowrap">
                          Unique Code
                        </th>
                        <th className="p-5 font-black">Exam Profile</th>
                        <th className="p-5 font-black text-center whitespace-nowrap">
                          Data Blocks
                        </th>
                        <th className="p-5 font-black text-center">Status</th>
                        <th className="p-5 font-black text-right">
                          God Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(() => {
                        // Apply Smart Filtering
                        const filteredVault = allTests.filter((t) => {
                          const searchQ = vaultSearch.toLowerCase().trim();
                          const matchesSearch =
                            !searchQ ||
                            t.title?.toLowerCase().includes(searchQ) ||
                            t.code?.toLowerCase().includes(searchQ) ||
                            t.creatorUid?.toLowerCase().includes(searchQ);

                          if (!matchesSearch) return false;

                          // 🔥 NAYA: Agar Student ke liye archive ho gaya, to Admin Vault se gayab!
                          if (t.isArchivedForStudents) return false;

                          // 🔥 NAYA: Deleted tab ka logic
                          if (vaultFilter === "deleted") {
                            return t.isDeletedByExaminer === true;
                          } else {
                            // Baki normal tabs me deleted tests hide rahenge
                            if (t.isDeletedByExaminer) return false;
                          }

                          if (vaultFilter === "live")
                            return t.isActive !== false;
                          if (vaultFilter === "closed")
                            return t.isActive === false;

                          return true;
                        });

                        if (filteredVault.length === 0) {
                          return (
                            <tr>
                              <td colSpan="5" className="p-16 text-center">
                                <i className="ti ti-ghost text-5xl text-slate-300 mb-3 block"></i>
                                <div className="text-slate-500 font-bold text-lg">
                                  No records found in the vault.
                                </div>
                                <div className="text-slate-400 text-sm mt-1">
                                  Try adjusting your search or filters.
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        return filteredVault.map((t, i) => {
                          const subs = safeArray(t.submissions);
                          const isLive = t.isActive !== false;

                          return (
                            <tr
                              key={t.dbKey}
                              className="hover:bg-slate-50 transition-colors group"
                            >
                              {/* Code Column with Smart Copy */}
                              <td className="p-5">
                                <div
                                  className="inline-flex items-center gap-2 bg-[#fff5f5] border border-[#ffcdd2] px-3 py-1.5 rounded-lg group-hover:bg-[#ffebee] transition-colors cursor-pointer"
                                  onClick={() => {
                                    navigator.clipboard.writeText(t.code);
                                    setSysAlert({
                                      title: "Copied!",
                                      msg: `Code ${t.code} copied to clipboard.`,
                                      type: "success",
                                    });
                                  }}
                                  title="Click to Copy Code"
                                >
                                  <span className="font-mono text-[15px] text-[#8B0000] font-black tracking-[2px]">
                                    {t.code}
                                  </span>
                                  <i className="ti ti-copy text-[#A32D2D] text-sm opacity-50 group-hover:opacity-100 transition-opacity"></i>
                                </div>
                              </td>

                              {/* Profile Column with Creator Info */}
                              <td className="p-5">
                                <div className="font-black text-slate-900 text-[16px] mb-1.5 leading-tight">
                                  {t.title}
                                </div>
                                <div className="flex items-center gap-3 text-[11px] font-bold">
                                  <span className="bg-white px-2 py-0.5 rounded border border-slate-200 text-slate-500">
                                    <i className="ti ti-target text-slate-400"></i>{" "}
                                    {t.totalMarks} Marks System
                                  </span>
                                  <span
                                    className="text-slate-400 font-mono flex items-center gap-1"
                                    title="Creator UID"
                                  >
                                    <i className="ti ti-user-edit text-[#D4AF37]"></i>{" "}
                                    {t.creatorUid
                                      ? t.creatorUid.substring(0, 8) + "..."
                                      : "System"}
                                  </span>
                                </div>
                              </td>

                              {/* Data Blocks (Submissions) */}
                              <td className="p-5 text-center">
                                <div className="inline-flex flex-col items-center justify-center bg-blue-50 w-14 h-14 rounded-2xl border border-blue-100">
                                  <span className="font-black text-[#185FA5] text-xl leading-none">
                                    {subs.length}
                                  </span>
                                  <span className="text-[9px] text-blue-500 font-black uppercase tracking-widest mt-1">
                                    Subs
                                  </span>
                                </div>
                              </td>

                              {/* Status Badge */}
                              <td className="p-5 text-center">
                                {isLive ? (
                                  <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#f0fdf4] text-[#166534] border border-[#bbf7d0] text-[11px] font-black rounded-full tracking-wider shadow-sm">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#166534] animate-pulse"></span>{" "}
                                    LIVE
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-100 text-slate-500 border border-slate-300 text-[11px] font-black rounded-full tracking-wider shadow-sm">
                                    <i className="ti ti-lock text-xs"></i>{" "}
                                    CLOSED
                                  </span>
                                )}
                              </td>

                              {/* Actions */}
                              <td className="p-5 text-right">
                                <div className="flex gap-2 justify-end flex-wrap">
                                  <button
                                    className="flex items-center gap-1.5 px-4 py-2 bg-white text-[#D4AF37] border-2 border-[#D4AF37] rounded-xl font-bold text-[13px] hover:bg-[#fff8e7] hover:shadow-md transition-all active:scale-95"
                                    onClick={async () => {
                                      // 🔥 On-Demand Fetch for Phase 3
                                      if (t.isPhase3 && !t.submissions) {
                                        const subSnap = await get(
                                          ref(
                                            database,
                                            `test_submissions/${t.id}/submissions`,
                                          ),
                                        );
                                        if (subSnap.exists()) {
                                          const rawVal = subSnap.val();
                                          t.submissions = Array.isArray(rawVal)
                                            ? rawVal.filter(Boolean)
                                            : Object.entries(rawVal).map(
                                                ([k, v]) => ({
                                                  ...v,
                                                  fbKey: k,
                                                  uid: v?.uid || k,
                                                }),
                                              );
                                        } else {
                                          t.submissions = [];
                                        }
                                      }
                                      setViewingSubsFor(t);
                                    }}
                                  >
                                    <i className="ti ti-microscope text-base"></i>{" "}
                                    View Vault
                                  </button>
                                  <button
                                    className="flex items-center gap-1.5 px-4 py-2 bg-[#8B0000] text-white border-none rounded-xl font-bold text-[13px] hover:bg-red-900 hover:shadow-md hover:shadow-red-900/20 transition-all active:scale-95"
                                    onClick={() => deleteGlobalTest(t)}
                                  >
                                    <i className="ti ti-flame text-base"></i>{" "}
                                    Nuke
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ============================== */}
          {/* TAB 5: RADAR OPS (NEW FEATURE) */}
          {/* ============================== */}
          {activeTab === "radar" && (
            <div className="space-y-6 md:space-y-8 animate-[fadeIn_0.3s_ease]">
              {/* 🔍 Search Panel */}
              <div className="bg-white border border-slate-200 shadow-sm p-6 md:p-8 rounded-3xl">
                <h3 className="text-slate-900 m-0 mb-5 text-lg font-black flex items-center gap-2">
                  <i className="ti ti-radar text-[#D4AF37] text-2xl"></i> Target
                  Educator Search
                </h3>
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <i className="ti ti-search absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-lg"></i>
                    <input
                      type="text"
                      placeholder="Enter Educator's UID, Email, or Code (EXT-XXXX)..."
                      value={radarSearch}
                      onChange={(e) => setRadarSearch(e.target.value)}
                      onKeyDown={(e) =>
                        e.key === "Enter" && handleRadarSearch()
                      }
                      className="w-full pl-12 pr-4 py-4 bg-slate-50 border-2 border-slate-200 text-slate-900 font-bold rounded-xl outline-none focus:border-[#8B0000] transition-colors"
                    />
                  </div>
                  <button
                    className="px-8 py-4 bg-[#8B0000] text-white font-black tracking-wide rounded-xl border-none hover:bg-red-900 transition-colors shadow-lg shadow-red-900/20 active:scale-95"
                    onClick={handleRadarSearch}
                  >
                    Locate Target
                  </button>
                </div>
              </div>

              {/* 🎯 Educator Results Panel */}
              {radarEducator && (
                <div className="bg-white border-2 border-[#D4AF37] rounded-3xl p-6 md:p-8 shadow-xl shadow-[#D4AF37]/10 animate-[fadeIn_0.3s_ease]">
                  {/* Header Info */}
                  <div className="flex flex-col md:flex-row gap-6 md:items-center justify-between border-b-2 border-slate-100 pb-6 mb-6">
                    <div className="flex items-center gap-4">
                      <div className="w-16 h-16 bg-[#fff8e7] text-[#854F0B] border-2 border-[#D4AF37] rounded-2xl flex items-center justify-center text-2xl font-black shadow-inner shrink-0">
                        {radarEducator.name
                          ? radarEducator.name.charAt(0).toUpperCase()
                          : "U"}
                      </div>
                      <div>
                        <h2 className="m-0 text-xl font-black text-slate-900">
                          {radarEducator.legalName || radarEducator.name}
                        </h2>
                        <div className="text-sm text-slate-500 font-bold font-mono mt-1">
                          {radarEducator.email} &bull;{" "}
                          <span className="text-[#8B0000]">
                            {radarEducator.examinerId ||
                              radarEducator.rollNo ||
                              radarEducator.uid}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex gap-4 items-center w-full md:w-auto">
                      <div className="bg-slate-50 px-5 py-2.5 rounded-xl border border-slate-200 text-center shadow-sm shrink-0 flex gap-3 items-center">
                        <div className="text-2xl font-black text-[#8B0000] leading-none">
                          {/*   FIX 1: u.followed property is checked instead of following */}
                          {
                            allUsers.filter((u) => {
                              if (!u.followed) return false;
                              if (Array.isArray(u.followed))
                                return (
                                  u.followed.includes(radarEducator.uid) ||
                                  u.followed.includes(radarEducator.examinerId)
                                );
                              if (typeof u.followed === "object")
                                return (
                                  !!u.followed[radarEducator.uid] ||
                                  !!u.followed[radarEducator.examinerId]
                                );
                              return false;
                            }).length
                          }
                        </div>
                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest text-left">
                          Active
                          <br />
                          Followers
                        </div>
                      </div>

                      <button
                        className="px-5 py-3 bg-slate-100 text-slate-600 font-bold rounded-xl hover:bg-slate-200 transition-colors flex items-center justify-center gap-2 flex-1 md:flex-none h-full"
                        onClick={() => setRadarEducator(null)}
                      >
                        <i className="ti ti-x"></i>{" "}
                        <span className="hidden sm:inline">Clear</span>
                      </button>
                    </div>
                  </div>

                  {/* Detailed Split Layout */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    {/* Column 1: Followers List */}
                    {(() => {
                      //   FIX 1 (Again): Corrected property check to u.followed
                      const followersList = allUsers.filter((u) => {
                        if (!u.followed) return false;
                        if (Array.isArray(u.followed))
                          return (
                            u.followed.includes(radarEducator.uid) ||
                            u.followed.includes(radarEducator.examinerId)
                          );
                        if (typeof u.followed === "object")
                          return (
                            !!u.followed[radarEducator.uid] ||
                            !!u.followed[radarEducator.examinerId]
                          );
                        return false;
                      });

                      return (
                        <div className="max-h-[350px] overflow-y-auto custom-scrollbar pr-2 flex flex-col gap-3">
                          {followersList.length === 0 ? (
                            <div className="text-sm text-slate-400 font-semibold bg-slate-50 p-4 rounded-xl text-center border border-slate-100">
                              No followers yet.
                            </div>
                          ) : (
                            followersList.map((f) => (
                              <div
                                key={f.uid}
                                className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex justify-between items-center gap-3 hover:border-[#D4AF37] transition-colors group"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="w-10 h-10 bg-[#fff8e7] text-[#854F0B] rounded-lg flex items-center justify-center font-black text-sm shrink-0 border border-[#D4AF37]">
                                    {f.name
                                      ? f.name.charAt(0).toUpperCase()
                                      : "U"}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-[13px] font-bold text-slate-800 truncate">
                                      {f.name}
                                    </div>
                                    <div className="text-[11px] font-mono text-slate-500 truncate">
                                      {f.email}
                                    </div>
                                  </div>
                                </div>

                                {/* Disconnect Citizen Action */}
                                <button
                                  className="w-9 h-9 rounded-lg bg-white border border-slate-200 text-slate-400 hover:text-[#8B0000] hover:border-[#ffcdd2] hover:bg-[#fff5f5] flex items-center justify-center transition-all opacity-100 lg:opacity-0 group-hover:opacity-100 shrink-0"
                                  onClick={() =>
                                    disconnectCitizen(f, radarEducator)
                                  }
                                  title="Sever Connection"
                                >
                                  <i className="ti ti-plug-x text-lg"></i>
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      );
                    })()}

                    {/* Column 2: Public Radar Exams */}
                    {(() => {
                      const eduTests = allTests.filter(
                        (t) => t.creatorUid === radarEducator.uid,
                      );

                      return (
                        <div className="lg:col-span-2">
                          <div className="flex justify-between items-center mb-4">
                            <h3 className="text-sm font-black text-slate-800 uppercase tracking-widest m-0">
                              Vault & Radar Exams
                            </h3>
                            <span className="bg-[#185FA5] text-white text-xs font-black px-2.5 py-1 rounded-md">
                              {eduTests.length} Total
                            </span>
                          </div>

                          <div className="max-h-[350px] overflow-y-auto custom-scrollbar pr-2 flex flex-col gap-4">
                            {eduTests.length === 0 ? (
                              <div className="text-sm text-slate-400 font-semibold bg-slate-50 p-6 rounded-xl text-center border border-slate-100 flex flex-col items-center gap-2">
                                <i className="ti ti-ghost text-3xl text-[#8B0000] opacity-50"></i>
                                No exams created by this educator.
                              </div>
                            ) : (
                              eduTests.map((test) => {
                                //   FIX 2: Strict check for radarVisible === true
                                const isVisible = test.radarVisible === true;

                                return (
                                  <div
                                    key={test.dbKey}
                                    className={`p-4 rounded-xl border-2 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 transition-colors ${isVisible ? "bg-[#f0fdf4] border-[#bbf7d0]" : "bg-slate-50 border-slate-200"}`}
                                  >
                                    <div>
                                      <div className="text-[15px] font-black text-slate-900 mb-1">
                                        {test.title}
                                      </div>
                                      <div className="flex items-center gap-3 text-xs font-bold font-mono">
                                        <span className="text-[#8B0000]">
                                          {test.code}
                                        </span>
                                        <span className="text-slate-400">
                                          &bull;
                                        </span>
                                        <span
                                          className={
                                            test.isActive !== false
                                              ? "text-[#166534]"
                                              : "text-slate-500"
                                          }
                                        >
                                          {test.isActive !== false
                                            ? "LIVE"
                                            : "CLOSED"}
                                        </span>
                                      </div>
                                    </div>

                                    <div className="shrink-0 w-full sm:w-auto">
                                      <button
                                        className={`w-full sm:w-auto px-4 py-2.5 rounded-xl font-bold text-[13px] flex items-center justify-center gap-2 transition-colors border-2 ${isVisible ? "bg-white text-[#166534] border-[#bbf7d0] hover:bg-[#dcfce7]" : "bg-white text-slate-500 border-slate-300 hover:bg-slate-100"}`}
                                        onClick={() =>
                                          toggleRadarVisibility(test)
                                        }
                                      >
                                        <i
                                          className={`ti ${isVisible ? "ti-eye" : "ti-eye-off"} text-lg`}
                                        ></i>
                                        {isVisible
                                          ? "Visible on Radar"
                                          : "Add to Radar"}
                                      </button>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ============================== */}
          {/* TAB 6: EXAMINERS OPS (NEW)     */}
          {/* ============================== */}
          {activeTab === "examiners" && (
            <div className="space-y-6 md:space-y-8 animate-[fadeIn_0.3s_ease]">
              {selectedExaminer ? (
                /* --- EXAMINER DETAIL & UPGRADE VIEW --- */
                <div className="bg-white border-2 border-[#185FA5] rounded-3xl p-6 md:p-8 shadow-xl animate-[fadeIn_0.3s_ease]">
                  <button
                    className="mb-6 px-4 py-2 font-black text-[#185FA5] bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors flex items-center gap-2"
                    onClick={() => setSelectedExaminer(null)}
                  >
                    <i className="ti ti-arrow-left"></i> BACK TO EXAMINERS
                  </button>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    {/* Educator Profile & Stats */}
                    <div className="lg:col-span-1 flex flex-col gap-6">
                      <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200 flex flex-col items-center text-center shadow-sm">
                        <div className="w-20 h-20 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center text-3xl font-black shadow-inner mb-4 border border-blue-200">
                          {selectedExaminer.name
                            ? selectedExaminer.name.charAt(0).toUpperCase()
                            : "E"}
                        </div>
                        <h2 className="text-xl font-black text-slate-900 m-0">
                          {selectedExaminer.legalName || selectedExaminer.name}
                        </h2>
                        <div className="text-sm text-slate-500 font-mono font-bold mt-1">
                          {selectedExaminer.email}
                        </div>
                        <div className="mt-4 inline-flex items-center gap-1.5 bg-[#0B0F19] text-[#D4AF37] px-3 py-1.5 rounded-lg text-xs font-black tracking-widest uppercase">
                          <i className="ti ti-id"></i>{" "}
                          {selectedExaminer.uid.substring(0, 8)}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div className="bg-white border border-slate-200 p-4 rounded-xl text-center shadow-sm">
                          <i className="ti ti-files text-2xl text-[#185FA5] mb-2 block"></i>
                          <div className="text-2xl font-black text-slate-800">
                            {
                              allTests.filter(
                                (t) => t.creatorUid === selectedExaminer.uid,
                              ).length
                            }
                          </div>
                          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-1">
                            Exams Created
                          </div>
                        </div>
                        <div className="bg-white border border-slate-200 p-4 rounded-xl text-center shadow-sm">
                          <i className="ti ti-coin text-2xl text-emerald-500 mb-2 block"></i>
                          <div className="text-2xl font-black text-slate-800">
                            {selectedExaminer.is_unlimited
                              ? "∞"
                              : selectedExaminer.free_tokens !== undefined
                                ? selectedExaminer.free_tokens +
                                  (selectedExaminer.premium_tokens || 0)
                                : selectedExaminer.available_quota || 0}
                          </div>
                          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-1">
                            <span className="text-slate-500">
                              Free:{" "}
                              {selectedExaminer.free_tokens !== undefined
                                ? selectedExaminer.free_tokens
                                : Math.min(
                                    3,
                                    selectedExaminer.available_quota || 0,
                                  )}
                            </span>{" "}
                            |{" "}
                            <span className="text-emerald-600">
                              Premium:{" "}
                              {selectedExaminer.premium_tokens !== undefined
                                ? selectedExaminer.premium_tokens
                                : Math.max(
                                    0,
                                    (selectedExaminer.available_quota || 0) - 3,
                                  )}
                            </span>
                          </div>
                        </div>
                      </div>

                      {selectedExaminer.last_upgrade_date && (
                        <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-xl shadow-sm">
                          <div className="text-[11px] font-black text-emerald-600 uppercase tracking-widest mb-2 flex items-center gap-1.5">
                            <i className="ti ti-history"></i> Last Upgrade
                            History
                          </div>
                          <div className="text-sm font-bold text-slate-800">
                            {selectedExaminer.last_upgrade_plan ||
                              "Manual Admin Override"}
                          </div>
                          <div className="text-xs text-slate-500 font-mono mt-1">
                            {new Date(
                              selectedExaminer.last_upgrade_date,
                            ).toLocaleString("en-IN", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Manual Upgrade Panel & Billing History Wrapper */}
                    <div className="lg:col-span-2 flex flex-col gap-6">
                      {/* Admin Billing Override Panel */}
                      <div className="bg-[#0B0F19] rounded-2xl p-6 md:p-8 border border-slate-800 shadow-xl relative overflow-hidden">
                        <div className="absolute top-0 right-0 w-48 h-48 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none"></div>
                        <h3 className="text-[#D4AF37] m-0 mb-6 text-xl font-black flex items-center gap-2">
                          <i className="ti ti-bolt text-2xl"></i> Admin Billing
                          Override
                        </h3>

                        {selectedExaminer.is_unlimited ? (
                          <div className="bg-gradient-to-r from-[#D4AF37]/20 to-[#D4AF37]/5 border border-[#D4AF37]/40 rounded-xl p-5 mb-6">
                            <div className="flex items-center gap-3 text-[#D4AF37] mb-2">
                              <i className="ti ti-crown text-3xl"></i>
                              <div>
                                <div className="font-black text-lg">
                                  PRO UNLIMITED ACTIVE
                                </div>
                                <div className="text-sm opacity-80 font-mono">
                                  Valid until:{" "}
                                  {new Date(
                                    selectedExaminer.unlimited_expiry_date,
                                  ).toLocaleDateString("en-IN")}
                                </div>
                              </div>
                            </div>
                            <button
                              className="mt-4 px-5 py-2.5 bg-[#8B0000] text-white font-bold rounded-lg hover:bg-red-900 transition-colors"
                              onClick={() =>
                                adminUpgradeExaminer(
                                  selectedExaminer.uid,
                                  "revoke",
                                  0,
                                  "Unlimited Access Revoked",
                                )
                              }
                            >
                              Revoke Unlimited Access
                            </button>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                            <button
                              className="bg-slate-800 border border-slate-700 p-5 rounded-xl text-left hover:bg-slate-700 hover:border-blue-500 transition-all group"
                              onClick={() =>
                                adminUpgradeExaminer(
                                  selectedExaminer.uid,
                                  "tokens",
                                  10,
                                  "Starter Pack (Admin Gift)",
                                )
                              }
                            >
                              <div className="text-[#185FA5] font-black text-lg mb-1 group-hover:text-blue-400">
                                +10 Tokens
                              </div>
                              <div className="text-xs text-slate-400 font-semibold">
                                Starter Pack Equiv (Free)
                              </div>
                            </button>
                            <button
                              className="bg-slate-800 border border-slate-700 p-5 rounded-xl text-left hover:bg-slate-700 hover:border-emerald-500 transition-all group"
                              onClick={() =>
                                adminUpgradeExaminer(
                                  selectedExaminer.uid,
                                  "tokens",
                                  30,
                                  "Growth Pack (Admin Gift)",
                                )
                              }
                            >
                              <div className="text-[#10B981] font-black text-lg mb-1 group-hover:text-emerald-400">
                                +30 Tokens
                              </div>
                              <div className="text-xs text-slate-400 font-semibold">
                                Growth Pack Equiv (Free)
                              </div>
                            </button>
                            <button
                              className="bg-slate-800 border border-slate-700 p-5 rounded-xl text-left hover:bg-slate-700 hover:border-[#D4AF37] transition-all group sm:col-span-2"
                              onClick={() =>
                                adminUpgradeExaminer(
                                  selectedExaminer.uid,
                                  "unlimited",
                                  0,
                                  "1 Year Unlimited (Admin Override)",
                                )
                              }
                            >
                              <div className="text-[#D4AF37] font-black text-lg mb-1 flex items-center gap-2">
                                <i className="ti ti-crown"></i> Grant 1-Year
                                Unlimited PRO
                              </div>
                              <div className="text-xs text-slate-400 font-semibold">
                                Full platform access for 365 days.
                              </div>
                            </button>
                          </div>
                        )}

                        {/* Custom Token Injection */}
                        <div className="bg-slate-800/50 p-5 rounded-xl border border-slate-700/50 flex flex-col sm:flex-row gap-4 items-end">
                          <div className="w-full">
                            <label className="text-[11px] font-extrabold text-slate-400 uppercase tracking-widest mb-1.5 block">
                              Custom Token Injection
                            </label>
                            <input
                              type="number"
                              id="customTokensInput"
                              placeholder="E.g., 5"
                              className="w-full p-3 bg-slate-900 border border-slate-700 text-white rounded-lg outline-none focus:border-[#D4AF37]"
                            />
                          </div>
                          <button
                            className="px-6 py-3 bg-[#185FA5] text-white font-black rounded-lg hover:bg-blue-600 transition-colors w-full sm:w-auto"
                            onClick={() => {
                              const val = parseInt(
                                document.getElementById("customTokensInput")
                                  .value,
                              );
                              if (val && val > 0) {
                                adminUpgradeExaminer(
                                  selectedExaminer.uid,
                                  "tokens",
                                  val,
                                  `Custom Injection (${val} Tokens)`,
                                );
                                document.getElementById(
                                  "customTokensInput",
                                ).value = "";
                              }
                            }}
                          >
                            Inject Tokens
                          </button>
                        </div>
                      </div>

                      {/*   NAYA: Billing & Transaction History Panel   */}
                      <div className="bg-white border border-slate-200 rounded-2xl p-6 md:p-8 shadow-sm">
                        <h3 className="text-slate-900 m-0 mb-6 text-lg font-black flex items-center gap-2">
                          <i className="ti ti-receipt text-[#185FA5] text-2xl"></i>{" "}
                          Transaction & Billing History
                        </h3>

                        {!selectedExaminer.billingHistory ||
                        selectedExaminer.billingHistory.length === 0 ? (
                          <div className="text-center py-10 bg-slate-50 border border-slate-100 rounded-xl">
                            <i className="ti ti-ghost text-4xl text-slate-300 mb-3 block"></i>
                            <div className="text-sm font-bold text-slate-500">
                              No transaction history found.
                            </div>
                          </div>
                        ) : (
                          <div className="max-h-[400px] overflow-y-auto custom-scrollbar pr-2 flex flex-col gap-4">
                            {selectedExaminer.billingHistory.map((txn, idx) => (
                              <div
                                key={idx}
                                className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-2xl flex flex-col md:flex-row justify-between md:items-center gap-4 hover:border-[#185FA5] transition-colors"
                              >
                                <div className="flex-1">
                                  <div className="flex flex-wrap items-center gap-2.5 mb-2">
                                    <div className="font-black text-slate-900 text-[15px] sm:text-[16px]">
                                      {txn.plan}
                                    </div>
                                    <span
                                      className={`text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-md shrink-0 ${txn.source === "Admin Override" ? "bg-amber-100 text-amber-700 border border-amber-200" : "bg-emerald-100 text-emerald-700 border border-emerald-200"}`}
                                    >
                                      {txn.source}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-3 text-[11px] sm:text-[12px] font-bold text-slate-500 font-mono bg-white px-3 py-1.5 rounded-lg border border-slate-200 w-fit">
                                    <span className="text-[#185FA5]">
                                      <i className="ti ti-fingerprint"></i>{" "}
                                      {txn.txnId || "TXN-LEGACY"}
                                    </span>
                                    <span className="hidden sm:inline text-slate-300">
                                      |
                                    </span>
                                    <span>
                                      <i className="ti ti-clock"></i>{" "}
                                      {new Date(txn.date).toLocaleString(
                                        "en-IN",
                                        {
                                          dateStyle: "medium",
                                          timeStyle: "short",
                                        },
                                      )}
                                    </span>
                                  </div>
                                </div>

                                <div className="shrink-0 flex items-center justify-between md:justify-end w-full md:w-auto gap-4 pt-3 md:pt-0 border-t border-slate-200 md:border-0 mt-2 md:mt-0">
                                  <div className="text-xl sm:text-2xl font-black text-slate-800">
                                    ₹{txn.amount || 0}
                                  </div>
                                  {txn.type === "Revoke" ? (
                                    <span className="text-rose-600 font-black text-xs sm:text-sm bg-rose-50 px-4 py-2 rounded-xl border border-rose-200">
                                      - Access Revoked
                                    </span>
                                  ) : txn.type === "Subscription" ? (
                                    <span className="text-[#D4AF37] font-black text-xs sm:text-sm bg-[#fff8e7] px-4 py-2 rounded-xl border border-[#D4AF37]/50 flex items-center gap-1.5">
                                      <i className="ti ti-crown text-lg"></i> 1
                                      Year Pro
                                    </span>
                                  ) : (
                                    <span className="text-emerald-600 font-black text-xs sm:text-sm bg-emerald-50 px-4 py-2 rounded-xl border border-emerald-200">
                                      +{txn.tokensAdded} Tokens
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* --- EXAMINERS LIST VIEW --- */
                <div className="bg-white border border-slate-200 shadow-sm p-6 md:p-8 rounded-3xl">
                  <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-6 border-b border-slate-100 pb-6">
                    <h3 className="text-slate-900 m-0 text-xl font-black flex items-center gap-2">
                      <i className="ti ti-briefcase text-[#185FA5]"></i>{" "}
                      Registered Examiners
                    </h3>
                    <div className="relative w-full sm:w-[350px]">
                      <i className="ti ti-search absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"></i>
                      <input
                        type="text"
                        placeholder="Search by Name, Email, or UID..."
                        value={examinerSearch}
                        onChange={(e) => {
                          setExaminerSearch(e.target.value);
                          setExaminerPage(1);
                        }}
                        className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 text-slate-800 font-semibold rounded-xl outline-none focus:border-[#185FA5] transition-colors"
                      />
                    </div>
                  </div>

                  {(() => {
                    const exList = allUsers.filter(
                      (u) => u.role === "examiner" || u.role === "admin",
                    ); // Admins are also examiners
                    const filteredEx = exList.filter((u) => {
                      const q = examinerSearch.toLowerCase().trim();
                      return (
                        !q ||
                        u.name?.toLowerCase().includes(q) ||
                        u.email?.toLowerCase().includes(q) ||
                        u.uid?.toLowerCase().includes(q) ||
                        u.legalName?.toLowerCase().includes(q)
                      );
                    });

                    const itemsPerPage = 8;
                    const totalPages = Math.ceil(
                      filteredEx.length / itemsPerPage,
                    );
                    const paginatedEx = filteredEx.slice(
                      (examinerPage - 1) * itemsPerPage,
                      examinerPage * itemsPerPage,
                    );

                    if (filteredEx.length === 0) {
                      return (
                        <div className="text-center py-10 text-slate-500 font-semibold bg-slate-50 rounded-xl">
                          No examiners found matching your criteria.
                        </div>
                      );
                    }

                    return (
                      <>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                          {paginatedEx.map((ex) => {
                            const examsCreated = allTests.filter(
                              (t) => t.creatorUid === ex.uid,
                            ).length;
                            return (
                              <div
                                key={ex.uid}
                                className="bg-slate-50 border border-slate-200 rounded-2xl p-5 hover:border-[#185FA5] hover:shadow-md transition-all cursor-pointer group flex flex-col"
                                onClick={() => setSelectedExaminer(ex)}
                              >
                                <div className="flex items-start justify-between mb-3">
                                  <div className="w-12 h-12 bg-white text-[#185FA5] rounded-xl flex items-center justify-center font-black text-xl shadow-sm border border-slate-100 group-hover:bg-[#185FA5] group-hover:text-white transition-colors">
                                    {ex.name
                                      ? ex.name.charAt(0).toUpperCase()
                                      : "E"}
                                  </div>
                                  {ex.is_unlimited ? (
                                    <span className="bg-[#fff8e7] text-[#854F0B] border border-[#D4AF37] px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-widest">
                                      <i className="ti ti-crown"></i> PRO
                                    </span>
                                  ) : (
                                    <span className="bg-slate-200 text-slate-600 px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-widest">
                                      {ex.available_quota || 0} Tokens
                                    </span>
                                  )}
                                </div>
                                <div className="font-bold text-slate-900 text-[15px] truncate">
                                  {ex.legalName || ex.name}
                                </div>
                                <div className="text-[11px] font-semibold text-slate-500 truncate mb-4">
                                  {ex.email}
                                </div>
                                <div className="mt-auto pt-3 border-t border-slate-200 flex justify-between items-center text-[11px] font-bold text-slate-400">
                                  <span>
                                    <i className="ti ti-files"></i>{" "}
                                    {examsCreated} Exams
                                  </span>
                                  <span className="text-[#185FA5] opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
                                    Manage <i className="ti ti-arrow-right"></i>
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Pagination */}
                        {totalPages > 1 && (
                          <div className="flex justify-center items-center gap-3 pt-4 border-t border-slate-100">
                            <button
                              disabled={examinerPage === 1}
                              onClick={() =>
                                setExaminerPage((prev) => prev - 1)
                              }
                              className="w-10 h-10 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center hover:bg-slate-200 disabled:opacity-50 transition-colors"
                            >
                              <i className="ti ti-chevron-left"></i>
                            </button>
                            <span className="text-sm font-bold text-slate-600">
                              Page {examinerPage} of {totalPages}
                            </span>
                            <button
                              disabled={examinerPage === totalPages}
                              onClick={() =>
                                setExaminerPage((prev) => prev + 1)
                              }
                              className="w-10 h-10 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center hover:bg-slate-200 disabled:opacity-50 transition-colors"
                            >
                              <i className="ti ti-chevron-right"></i>
                            </button>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
          )}

          {/* ============================== */}
          {/* TAB 7: SYSTEM ERROR LOGS       */}
          {/* ============================== */}
          {activeTab === "logs" && (
            <div className="bg-white border border-slate-200 p-6 md:p-8 rounded-3xl shadow-sm animate-[fadeIn_0.3s_ease]">
              <h3 className="text-slate-900 m-0 mb-6 text-xl font-black flex items-center gap-2">
                <i className="ti ti-bug text-[#A32D2D]"></i> System Error Logs
              </h3>
              {systemErrors.length === 0 ? (
                <div className="text-center py-12 bg-emerald-50 rounded-2xl border border-emerald-100">
                  <i className="ti ti-shield-check text-5xl text-emerald-500 mb-3 block"></i>
                  <div className="font-bold text-emerald-700 text-lg">
                    System is 100% stable. No errors logged.
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-4 max-h-[600px] overflow-y-auto custom-scrollbar pr-2">
                  {systemErrors.map((err) => (
                    <div
                      key={err.id}
                      className={`p-5 rounded-2xl border-l-4 flex flex-col md:flex-row justify-between md:items-center gap-4 ${err.status === "resolved" ? "bg-slate-50 border-emerald-400" : "bg-red-50 border-red-500"}`}
                    >
                      <div className="flex-1 overflow-hidden">
                        <div className="flex items-center gap-3 mb-2">
                          <span
                            className={`text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-md ${err.status === "resolved" ? "bg-emerald-100 text-emerald-700" : "bg-red-500 text-white shadow-sm shadow-red-500/30"}`}
                          >
                            {err.status}
                          </span>
                          <span className="text-xs font-bold text-slate-500">
                            <i className="ti ti-clock"></i>{" "}
                            {new Date(err.timestamp).toLocaleString()}
                          </span>
                        </div>
                        <div className="font-black text-slate-800 text-[15px] mb-1.5 break-words">
                          {err.message}
                        </div>
                        <div className="text-xs text-slate-500 font-mono break-words bg-white/50 p-2 rounded-lg border border-slate-200/50">
                          {err.url}
                        </div>
                      </div>
                      {err.status !== "resolved" && (
                        <button
                          onClick={() => markErrorResolved(err.id)}
                          className="px-5 py-2.5 bg-emerald-100 text-emerald-700 hover:bg-emerald-500 hover:text-white font-black text-xs uppercase tracking-widest rounded-xl transition-all shrink-0 active:scale-95"
                        >
                          <i className="ti ti-check"></i> Mark Resolved
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
      {/* ALERTS & MODALS (Exact original style but animated) */}
      <AnimatePresence>
        {sysAlert && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] bg-white/20 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              className={`bg-white border-2 rounded-3xl p-8 max-w-sm w-full text-center shadow-2xl ${sysAlert.type === "error" ? "border-rose-400" : "border-emerald-400"}`}
            >
              <i
                className={`ti ${sysAlert.type === "error" ? "ti-alert-octagon text-rose-500" : "ti-circle-check text-emerald-500"} text-5xl mb-4 block`}
              ></i>
              <h3 className="text-[20px] text-slate-800 font-black mb-2">
                {sysAlert.title}
              </h3>
              <p className="text-slate-500 mb-8 font-medium text-[15px]">
                {sysAlert.msg}
              </p>
              <button
                className={`w-full py-3 font-black text-white rounded-xl shadow-md transition-all active:scale-95 ${sysAlert.type === "error" ? "bg-rose-600 hover:bg-rose-700" : "bg-emerald-500 hover:bg-emerald-600"}`}
                onClick={() => setSysAlert(null)}
              >
                ACKNOWLEDGE
              </button>
            </motion.div>
          </motion.div>
        )}

        {sysConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] bg-white/20 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              className="bg-white border-2 border-amber-400 rounded-3xl p-8 max-w-sm w-full text-center shadow-2xl"
            >
              <i className="ti ti-alert-triangle text-5xl text-amber-500 mb-4 block"></i>
              <h3 className="text-[20px] text-slate-800 font-black mb-3">
                {sysConfirm.title}
              </h3>
              <p className="text-slate-500 mb-8 font-medium leading-relaxed text-[15px]">
                {sysConfirm.msg}
              </p>
              <div className="flex gap-3">
                <button
                  className="flex-1 py-3 bg-slate-100 text-slate-600 font-bold rounded-xl hover:bg-slate-200 transition-all active:scale-95"
                  onClick={() => setSysConfirm(null)}
                >
                  ABORT
                </button>
                <button
                  className="flex-1 py-3 bg-amber-500 text-white font-black rounded-xl hover:bg-amber-600 shadow-md shadow-amber-500/30 transition-all active:scale-95"
                  onClick={() => {
                    sysConfirm.action();
                    setSysConfirm(null);
                  }}
                >
                  EXECUTE
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* =============================================== */}
      {/* 🚀 CUSTOM BULK ADD MODAL (THE MATRIX UPLOADER)  */}
      {/* =============================================== */}
      <AnimatePresence>
        {showBulkModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[99999] bg-[#0B0F19]/90 backdrop-blur-md flex items-center justify-center p-4 sm:p-8"
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="bg-white rounded-3xl w-full max-w-6xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200"
            >
              {/* HEADER */}
              <div className="bg-[#0B0F19] p-5 md:p-6 flex justify-between items-center shrink-0 border-b-4 border-[#D4AF37]">
                <div>
                  <h2 className="text-xl font-black text-white m-0 flex items-center gap-2">
                    <i className="ti ti-users-plus text-[#D4AF37]"></i> Bulk
                    Citizen Provisioning
                  </h2>
                  <div className="text-slate-400 text-xs font-semibold mt-1">
                    Upload a CSV or manually enter details. Format: Name, Email,
                    Password, RollNo, Role
                  </div>
                </div>
                <div className="flex gap-3">
                  <label className="cursor-pointer px-4 py-2 bg-slate-800 border border-slate-700 text-[#D4AF37] font-bold rounded-lg hover:bg-slate-700 transition-colors flex items-center gap-2 text-sm">
                    <i className="ti ti-upload"></i> Upload CSV
                    <input
                      type="file"
                      accept=".csv"
                      className="hidden"
                      onChange={handleCSVUpload}
                    />
                  </label>
                  <button
                    onClick={() => setShowBulkModal(false)}
                    className="w-9 h-9 rounded-full bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center transition-colors"
                  >
                    <i className="ti ti-x text-lg"></i>
                  </button>
                </div>
              </div>

              {/* TABLE BODY */}
              <div className="flex-1 overflow-y-auto p-6 bg-slate-50 custom-scrollbar">
                {bulkResult ? (
                  // RESULT SCREEN
                  <div className="max-w-2xl mx-auto text-center py-10">
                    <i
                      className={`ti ${bulkResult.failed.length === 0 ? "ti-circle-check text-emerald-500" : "ti-alert-triangle text-[#8B0000]"} text-6xl block mb-4`}
                    ></i>
                    <h3 className="text-2xl font-black text-slate-900 mb-2">
                      Provisioning Complete
                    </h3>
                    <div className="text-lg font-bold text-slate-600 mb-8">
                      <span className="text-emerald-600">
                        {bulkResult.success} Created Successfully
                      </span>{" "}
                      •{" "}
                      <span className="text-red-500">
                        {bulkResult.failed.length} Failed
                      </span>
                    </div>
                    {bulkResult.failed.length > 0 && (
                      <div className="bg-red-50 text-left p-4 rounded-xl border border-red-200 max-h-[300px] overflow-y-auto">
                        <div className="font-black text-red-800 mb-3 text-sm">
                          Error Logs:
                        </div>
                        {bulkResult.failed.map((f, i) => (
                          <div
                            key={i}
                            className="text-xs text-red-600 mb-1 font-mono break-words border-b border-red-100 pb-1"
                          >
                            <strong>{f.email}:</strong> {f.error}
                          </div>
                        ))}
                      </div>
                    )}
                    <button
                      onClick={() => {
                        setShowBulkModal(false);
                        setBulkData([
                          {
                            id: Date.now(),
                            name: "",
                            email: "",
                            password: "",
                            rollNo: "",
                            role: "student",
                          },
                        ]);
                      }}
                      className="mt-8 px-8 py-3 bg-[#0B0F19] text-[#D4AF37] font-black rounded-xl hover:bg-slate-900"
                    >
                      Close Matrix
                    </button>
                  </div>
                ) : isSubmittingBulk ? (
                  // LOADING SCREEN
                  <div className="flex flex-col items-center justify-center h-full text-center">
                    <div className="w-16 h-16 border-4 border-[#185FA5] border-t-transparent rounded-full animate-spin mb-6"></div>
                    <h3 className="text-xl font-black text-slate-900 mb-2">
                      Forging Identities...
                    </h3>
                    <div className="text-sm font-bold text-slate-500 bg-white px-4 py-2 rounded-lg border border-slate-200 shadow-sm">
                      Processing {bulkProgress.current} of {bulkProgress.total}{" "}
                      records
                    </div>
                  </div>
                ) : (
                  // EDITABLE TABLE
                  <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                    <table className="w-full text-left border-collapse min-w-[900px]">
                      <thead>
                        <tr className="bg-slate-100 text-slate-600 text-[11px] uppercase tracking-widest">
                          <th className="p-4 font-black">Full Name *</th>
                          <th className="p-4 font-black">Email ID *</th>
                          <th className="p-4 font-black">Password *</th>
                          <th className="p-4 font-black">Roll No / ID</th>
                          <th className="p-4 font-black">Role</th>
                          <th className="p-4 font-black text-center">
                            <i className="ti ti-settings"></i>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bulkData.map((row, index) => (
                          <tr
                            key={row.id}
                            className="hover:bg-slate-50 transition-colors"
                          >
                            <td className="p-3">
                              <input
                                type="text"
                                value={row.name}
                                onChange={(e) =>
                                  handleBulkChange(
                                    row.id,
                                    "name",
                                    e.target.value,
                                  )
                                }
                                placeholder="Name"
                                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-bold outline-none focus:border-[#185FA5] focus:bg-white transition-all"
                              />
                            </td>
                            <td className="p-3">
                              <input
                                type="email"
                                value={row.email}
                                onChange={(e) =>
                                  handleBulkChange(
                                    row.id,
                                    "email",
                                    e.target.value,
                                  )
                                }
                                placeholder="email@domain.com"
                                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-bold outline-none focus:border-[#185FA5] focus:bg-white transition-all"
                              />
                            </td>
                            <td className="p-3">
                              <input
                                type="text"
                                value={row.password}
                                onChange={(e) =>
                                  handleBulkChange(
                                    row.id,
                                    "password",
                                    e.target.value,
                                  )
                                }
                                placeholder="Min 6 chars"
                                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-bold outline-none focus:border-[#185FA5] focus:bg-white transition-all font-mono"
                              />
                            </td>
                            <td className="p-3">
                              <input
                                type="text"
                                value={row.rollNo}
                                onChange={(e) =>
                                  handleBulkChange(
                                    row.id,
                                    "rollNo",
                                    e.target.value,
                                  )
                                }
                                placeholder="Optional"
                                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-bold outline-none focus:border-[#185FA5] focus:bg-white transition-all"
                              />
                            </td>
                            <td className="p-3">
                              <select
                                value={row.role}
                                onChange={(e) =>
                                  handleBulkChange(
                                    row.id,
                                    "role",
                                    e.target.value,
                                  )
                                }
                                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-bold outline-none focus:border-[#185FA5] cursor-pointer"
                              >
                                <option value="student">Student</option>
                                <option value="examiner">Examiner</option>
                              </select>
                            </td>
                            <td className="p-3 text-center">
                              <button
                                onClick={() =>
                                  handleBulkChange(
                                    row.id,
                                    "password",
                                    Math.random().toString(36).slice(-8),
                                  )
                                }
                                className="p-2 text-slate-400 hover:text-[#185FA5] transition-colors"
                                title="Generate Password"
                              >
                                <i className="ti ti-key"></i>
                              </button>
                              <button
                                onClick={() => handleRemoveBulkRow(row.id)}
                                className="p-2 text-slate-400 hover:text-red-500 transition-colors"
                                title="Delete Row"
                              >
                                <i className="ti ti-trash"></i>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-center">
                      <button
                        onClick={handleAddBulkRow}
                        className="px-5 py-2.5 border-2 border-dashed border-slate-300 text-slate-500 font-bold rounded-xl hover:border-[#185FA5] hover:text-[#185FA5] hover:bg-blue-50 transition-all flex items-center gap-2 text-sm"
                      >
                        <i className="ti ti-plus"></i> Add Empty Row
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* FOOTER (Bulk Modal ka) */}
              {!bulkResult && !isSubmittingBulk && (
                <div className="bg-white p-5 border-t border-slate-200 flex justify-between items-center shrink-0">
                  <div className="text-sm font-bold text-slate-500">
                    Valid Records to Process:{" "}
                    <span className="text-[#185FA5] font-black">
                      {
                        bulkData.filter((r) => r.email && r.name && r.password)
                          .length
                      }
                    </span>
                  </div>
                  <button
                    onClick={executeBulkAdd}
                    className="px-8 py-3.5 bg-[#10B981] text-white font-black rounded-xl hover:bg-[#059669] transition-colors flex items-center gap-2 shadow-lg shadow-emerald-500/20 active:scale-95"
                  >
                    Execute Bulk Import <i className="ti ti-bolt text-lg"></i>
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>{" "}
      {/* 🔥 Bulk Modal yahan close hona chahiye */}
      {/* 🔥 SMART NUKE CONFIRM MODAL */}
      <AnimatePresence>
        {nukeConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] bg-white/20 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="bg-white border border-rose-200 rounded-3xl p-8 max-w-lg w-full text-center shadow-2xl"
            >
              <div className="w-20 h-20 mx-auto bg-rose-50 text-rose-600 rounded-full flex items-center justify-center text-4xl mb-6 shadow-inner border border-rose-100">
                <i className="ti ti-flame"></i>
              </div>
              <h3 className="text-2xl text-slate-900 font-black mb-3">
                Nuke Protocol Initiated
              </h3>
              <p className="text-slate-500 mb-8 font-semibold leading-relaxed text-[15px]">
                You are about to eradicate{" "}
                <strong>"{nukeConfirm.title}"</strong>. <br /> Do you want to
                wipe it completely, or retain a background copy so students can
                still view their reports?
              </p>

              <div className="flex flex-col gap-3">
                <button
                  className="w-full py-4 bg-blue-600 text-white font-black rounded-xl hover:bg-blue-700 transition-colors shadow-md shadow-blue-600/20 flex items-center justify-center gap-2 text-[15px]"
                  onClick={() => executeStudentArchive(nukeConfirm)}
                >
                  <i className="ti ti-archive text-xl"></i> Create Student Copy
                  & Delete
                </button>
                <button
                  className="w-full py-4 bg-rose-600 text-white font-black rounded-xl hover:bg-rose-700 tracking-widest uppercase shadow-md shadow-rose-600/20 flex items-center justify-center gap-2 text-[13px]"
                  onClick={() => executeTotalWipe(nukeConfirm)}
                >
                  <i className="ti ti-trash-x text-xl"></i> Total Nuke (Wipe
                  Everything)
                </button>
                <button
                  className="w-full py-3 mt-3 bg-slate-100 text-slate-600 font-bold rounded-xl hover:bg-slate-200 transition-colors"
                  onClick={() => setNukeConfirm(null)}
                >
                  Cancel Protocol
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <style jsx global>{`
        .hide-scrollbar::-webkit-scrollbar {
          display: none;
        }
        .hide-scrollbar {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #334155;
          border-radius: 4px;
        }
      `}</style>
    </motion.div>
  );
}
