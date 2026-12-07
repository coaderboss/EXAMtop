// src/app/admin/page.js
"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "next/navigation";
import { auth } from "@/lib/firebase";
import { authFetchJson } from "@/lib/authFetch";
import {
  beginSync,
  endSync,
  getSwrCache,
  setSwrCache,
} from "@/lib/silentCache";
import {
  AdminLoadingSkeleton,
  AdminCommandHeader,
  AdminTabRail,
  AdminToastStack,
  AdminErrorBanner,
} from "@/components/admin/AdminShell";
import { AdminPulseTab } from "@/components/admin/AdminPulseTab";
import { AdminAnalyticsTab } from "@/components/admin/AdminAnalyticsTab";
import { AdminUsersTab } from "@/components/admin/AdminUsersTab";
import { AdminExaminersTab } from "@/components/admin/AdminExaminersTab";
import { AdminVaultTab } from "@/components/admin/AdminVaultTab";
import {
  AdminRadarTab,
  AdminErrorsTab,
  AdminAuditTab,
} from "@/components/admin/AdminOpsTabs";
import { BulkProvisionModal } from "@/components/admin/BulkProvisionModal";
import { SubmissionInspectorModal } from "@/components/admin/SubmissionInspectorModal";
import {
  AdminConfirmDialog,
  AdminRenameDialog,
} from "@/components/admin/AdminDialogs";

const EMPTY_TELEMETRY = {
  totalUsers: 0,
  studentCount: 0,
  examinerCount: 0,
  adminCount: 0,
  blockedCount: 0,
  unlimitedCount: 0,
  totalTokenPool: 0,
  totalTests: 0,
  activeTests: 0,
  archivedTests: 0,
  activeRadarTests: 0,
  liveCandidatesCount: 0,
  liveTestRoomsCount: 0,
  totalQuestions: 0,
  totalSubmissions: 0,
  unresolvedErrors: 0,
  totalErrors: 0,
  dailySeries: [],
  topExaminers: [],
};

const EMPTY_VAULT_COUNTS = {
  total: 0,
  all: 0,
  live: 0,
  closed: 0,
  radar: 0,
  trash: 0,
  archived: 0,
};

export default function AdminDashboardPage() {
  const {
    currentUser,
    userRole,
    loading: authLoading,
    isRevalidating,
  } = useAuth();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState("pulse");
  const [vaultCreatorUid, setVaultCreatorUid] = useState("all");
  const [vaultScope, setVaultScope] = useState("all");
  const [refreshNonce, setRefreshNonce] = useState(0);

  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [overviewError, setOverviewError] = useState(null);

  const [telemetry, setTelemetry] = useState(EMPTY_TELEMETRY);
  const [vaultCounts, setVaultCounts] = useState(EMPTY_VAULT_COUNTS);
  const [examinersSummary, setExaminersSummary] = useState([]);
  const [publicRadarTests, setPublicRadarTests] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [liveRooms, setLiveRooms] = useState([]);
  const [systemErrors, setSystemErrors] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [pendingDisconnectCount, setPendingDisconnectCount] = useState(0);
  const [announcement, setAnnouncement] = useState({
    message: "",
    active: false,
    type: "info",
  });

  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const overviewAbortRef = useRef(null);
  const hasLoadedOnceRef = useRef(false);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [renameUser, setRenameUser] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);

  const [inspectedTest, setInspectedTest] = useState(null);
  const [inspectedSubmissions, setInspectedSubmissions] = useState([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [busySubKey, setBusySubKey] = useState(null);

  const adminUid = currentUser?.uid || null;
  const isAdmin = Boolean(adminUid && userRole === "admin");

  const showToast = useCallback((message, type = "success") => {
    clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      clearTimeout(toastTimerRef.current);
      overviewAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (authLoading || isRevalidating || isAdmin) return;
    let cancelled = false;

    const verifyAndRedirect = async () => {
      if (typeof auth?.authStateReady === "function") {
        await auth.authStateReady().catch(() => {});
      }
      await new Promise((r) => setTimeout(r, 120));
      if (cancelled) return;
      router.replace(currentUser ? "/dashboard" : "/");
    };

    verifyAndRedirect();
    return () => {
      cancelled = true;
    };
  }, [authLoading, isRevalidating, isAdmin, currentUser, router]);

  const fetchOverview = useCallback(
    async ({ showSpinner = false, bypassCache = false } = {}) => {
      if (!isAdmin) return;
      overviewAbortRef.current?.abort();
      const controller = new AbortController();
      overviewAbortRef.current = controller;

      beginSync("admin_overview");
      if (showSpinner) {
        await Promise.resolve();
        setIsRefreshing(true);
      }
      try {
        const { res, data } = await authFetchJson(
          "/api/admin/overview",
          {
            slim: true,
            ...(bypassCache ? { bypassCache: true } : {}),
          },
          { signal: controller.signal }
        );
        if (!res.ok || !data?.success) {
          throw new Error(data?.error || "Failed to load admin overview.");
        }
        hasLoadedOnceRef.current = true;
        setOverviewError(null);

        const nextTelemetry = data.telemetry || EMPTY_TELEMETRY;
        const nextVaultCounts = data.vaultCounts || EMPTY_VAULT_COUNTS;
        const nextExaminers = Array.isArray(data.examinersSummary)
          ? data.examinersSummary
          : [];
        const nextPublicRadar = Array.isArray(data.publicRadarTests)
          ? data.publicRadarTests
          : [];
        const nextTransactions = Array.isArray(data.transactions)
          ? data.transactions
          : [];
        const nextLiveRooms = Array.isArray(data.liveRooms) ? data.liveRooms : [];
        const nextErrors = Array.isArray(data.systemErrors)
          ? data.systemErrors
          : [];
        const nextAudit = Array.isArray(data.auditLogs) ? data.auditLogs : [];
        const nextPendingDisc = Math.max(
          0,
          Number(data.pendingDisconnectCount) || 0
        );
        const nextAnnouncement = data.announcement || {
          message: "",
          active: false,
          type: "info",
        };

        setTelemetry(nextTelemetry);
        setVaultCounts(nextVaultCounts);
        setExaminersSummary(nextExaminers);
        setPublicRadarTests(nextPublicRadar);
        setTransactions(nextTransactions);
        setLiveRooms(nextLiveRooms);
        setSystemErrors(nextErrors);
        setAuditLogs(nextAudit);
        setPendingDisconnectCount(nextPendingDisc);
        setAnnouncement(nextAnnouncement);

        const now = Date.now();
        setLastSyncedAt(now);

        if (adminUid) {
          setSwrCache(
            adminUid,
            "admin_overview_slim",
            {
              telemetry: nextTelemetry,
              vaultCounts: nextVaultCounts,
              examinersSummary: nextExaminers,
              publicRadarTests: nextPublicRadar,
              transactions: nextTransactions.slice(0, 100),
              liveRooms: nextLiveRooms,
              systemErrors: nextErrors.slice(0, 100),
              auditLogs: nextAudit.slice(0, 80),
              pendingDisconnectCount: nextPendingDisc,
              announcement: nextAnnouncement,
              syncedAt: now,
            },
            5 * 60 * 1000
          );
        }
        endSync("admin_overview", true);
      } catch (err) {
        if (err?.name === "AbortError") {
          endSync("admin_overview", true);
          return;
        }
        const msg = err?.message || "Sync failed.";
        setOverviewError(msg);
        showToast(msg, "error");
        endSync("admin_overview", false);
      } finally {
        if (overviewAbortRef.current === controller) {
          setLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [isAdmin, adminUid, showToast]
  );

  useEffect(() => {
    if (!isAdmin || authLoading || !adminUid) return;
    let cancelled = false;
    const uid = adminUid;
    Promise.resolve().then(() => {
      if (cancelled) return;
      const cached = getSwrCache(uid, "admin_overview_slim");
      if (cached && cached.telemetry) {
        hasLoadedOnceRef.current = true;
        setTelemetry(cached.telemetry);
        setVaultCounts(cached.vaultCounts || EMPTY_VAULT_COUNTS);
        setExaminersSummary(
          Array.isArray(cached.examinersSummary) ? cached.examinersSummary : []
        );
        setPublicRadarTests(
          Array.isArray(cached.publicRadarTests) ? cached.publicRadarTests : []
        );
        setTransactions(
          Array.isArray(cached.transactions) ? cached.transactions : []
        );
        setLiveRooms(Array.isArray(cached.liveRooms) ? cached.liveRooms : []);
        setSystemErrors(
          Array.isArray(cached.systemErrors) ? cached.systemErrors : []
        );
        setAuditLogs(Array.isArray(cached.auditLogs) ? cached.auditLogs : []);
        if (typeof cached.pendingDisconnectCount === "number") {
          setPendingDisconnectCount(cached.pendingDisconnectCount);
        }
        if (cached.announcement) setAnnouncement(cached.announcement);
        if (cached.syncedAt) setLastSyncedAt(cached.syncedAt);
        setLoading(false);
      }
      fetchOverview({ showSpinner: Boolean(cached) });
    });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, authLoading, adminUid, fetchOverview]);

  const runAdminMutation = useCallback(
    async (url, payload, successMessage) => {
      setBusyAction(true);
      try {
        const { res, data } = await authFetchJson(url, payload);
        if (!res.ok || !data?.success) {
          throw new Error(data?.error || "Operation failed.");
        }
        if (successMessage) showToast(successMessage, "success");
        await fetchOverview({ showSpinner: true, bypassCache: true });
        setRefreshNonce((n) => n + 1);
        return data;
      } catch (err) {
        showToast(err?.message || "Operation failed.", "error");
        return null;
      } finally {
        setBusyAction(false);
      }
    },
    [fetchOverview, showToast]
  );

  const handleSaveAnnouncement = async (payload) => {
    await runAdminMutation(
      "/api/admin/system",
      { action: "update_announcement", ...payload },
      "Global broadcast updated."
    );
  };

  const handleChangeRole = async (targetUid, role) => {
    await runAdminMutation(
      "/api/admin/users/manage",
      { action: "change_role", targetUid, role },
      `Updated user role to ${role}.`
    );
  };

  const handleToggleBlock = async (user) => {
    await runAdminMutation(
      "/api/admin/users/manage",
      {
        action: "toggle_block",
        targetUid: user.uid,
        isBlocked: !user.isBlocked,
      },
      user.isBlocked
        ? `Restored access for ${user.name}.`
        : `Suspended ${user.name} & revoked active sessions.`
    );
  };

  const handleSaveRename = async (targetUid, name) => {
    const res = await runAdminMutation(
      "/api/admin/users/manage",
      { action: "rename", targetUid, name },
      `Updated display name to "${name}".`
    );
    if (res) setRenameUser(null);
  };

  const handleUpgradeUser = async (payload) => {
    await runAdminMutation(
      "/api/admin/users/upgrade",
      payload,
      "Updated user quota / plan tier."
    );
  };

  const handleBulkProvision = async (csvText) => {
    const data = await runAdminMutation(
      "/api/admin/users/bulk-create",
      { csvText },
      null
    );
    if (data) {
      showToast(
        `Created ${data.createdCount || 0} account(s) (${data.failedCount || 0} skipped/failed).`,
        data.createdCount > 0 ? "success" : "info"
      );
    }
    return data;
  };

  const handleToggleRadar = async (test) => {
    const nextVis = !(test.radarVisible === true || test.radarActive === true);
    await runAdminMutation(
      "/api/admin/tests/manage",
      {
        action: "toggle_radar",
        testId: test.id,
        dbKey: test.dbKey,
        radarVisible: nextVis,
      },
      `${nextVis ? "Added" : "Removed"} ${test.code} ${nextVis ? "to" : "from"} Public Radar.`
    );
  };

  const handleToggleArchive = async (test) => {
    const currentlyArchived = Boolean(test.isArchived);
    await runAdminMutation(
      "/api/admin/tests/manage",
      {
        action: "archive",
        testId: test.id,
        dbKey: test.dbKey,
        isArchived: !currentlyArchived,
      },
      `${!currentlyArchived ? "Archived" : "Restored"} exam ${test.code}.`
    );
  };

  const handleRestoreTest = async (test) => {
    await runAdminMutation(
      "/api/admin/tests/manage",
      {
        action: "restore",
        testId: test.id,
        dbKey: test.dbKey,
      },
      `Restored exam ${test.code} back to Examiner dashboard.`
    );
  };

  const handleInspectSubmissions = async (test) => {
    setInspectedTest(test);
    setInspectedSubmissions([]);
    setLoadingSubmissions(true);
    try {
      const { res, data } = await authFetchJson("/api/admin/tests/manage", {
        action: "fetch_submissions",
        testId: test.id,
        dbKey: test.dbKey,
      });
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Failed to load submissions.");
      }
      setInspectedSubmissions(
        Array.isArray(data.submissions) ? data.submissions : []
      );
    } catch (err) {
      showToast(err?.message || "Could not load submissions.", "error");
    } finally {
      setLoadingSubmissions(false);
    }
  };

  const handlePurgeSubmission = async (test, sub) => {
    setBusySubKey(sub.subKey);
    try {
      const { res, data } = await authFetchJson("/api/admin/tests/manage", {
        action: "purge_submission",
        testId: test.id,
        dbKey: test.dbKey,
        subKey: sub.subKey,
        studentUid: sub.studentUid || null,
        roll: sub.roll || sub.rollNo || null,
      });
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Failed to purge submission.");
      }
      setInspectedSubmissions((prev) =>
        prev.filter((item) => item.subKey !== sub.subKey)
      );
      showToast("Purged candidate submission & reset attempt locks.", "success");
      await fetchOverview({ showSpinner: true, bypassCache: true });
      setRefreshNonce((n) => n + 1);
    } catch (err) {
      showToast(err?.message || "Purge failed.", "error");
    } finally {
      setBusySubKey(null);
    }
  };

  const handleDisconnectEducatorFollower = async (follower, educator) => {
    await runAdminMutation(
      "/api/admin/users/manage",
      {
        action: "disconnect_educator_follower",
        followerUid: follower.uid,
        educatorUid: educator.uid,
        examinerId: educator.examinerId || null,
      },
      `Removed ${follower.name || follower.email} from ${educator.name}'s Radar.`
    );
  };

  const handleResolveDisconnectRequest = async (reqItem, action, adminNote = "") => {
    const label =
      action === "approve"
        ? `Approved disconnect for ${reqItem.studentName} from ${reqItem.educatorName}.`
        : `Declined disconnect request from ${reqItem.studentName}.`;
    await runAdminMutation(
      "/api/admin/radar/disconnect-requests",
      {
        action,
        requestId: reqItem.id,
        adminNote,
      },
      label
    );
  };

  const handleCopyText = async (value, label = "Value") => {
    if (!value || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(String(value));
      showToast(`${label} copied: ${value}`, "info");
    } catch {
      showToast(`Could not copy ${label}.`, "error");
    }
  };

  const handleDisconnectSession = async (testId, sessionId) => {
    await runAdminMutation(
      "/api/admin/users/manage",
      { action: "disconnect_radar", testId, sessionId },
      "Disconnected candidate session from live radar."
    );
  };

  const handleToggleResolveError = async (errorId, resolved) => {
    await runAdminMutation(
      "/api/admin/system",
      { action: "resolve_error", errorId, resolved },
      resolved ? "Marked alert as resolved." : "Reopened system alert."
    );
  };

  const handlePurgeResolvedErrors = async () => {
    await runAdminMutation(
      "/api/admin/system",
      { action: "delete_resolved_errors" },
      "Purged resolved system alerts."
    );
  };

  const handleConfirmDialogExecute = async (dialog) => {
    if (!dialog) return;
    if (dialog.kind === "delete_user") {
      const ok = await runAdminMutation(
        "/api/admin/users/manage",
        {
          action: "delete_user",
          targetUid: dialog.target.uid,
          email: dialog.target.email,
        },
        `Deleted user ${dialog.target.email || dialog.target.uid}.`
      );
      if (ok) setConfirmDialog(null);
    } else if (dialog.kind === "wipe_test") {
      const ok = await runAdminMutation(
        "/api/admin/tests/manage",
        {
          action: "wipe",
          testId: dialog.target.id,
          dbKey: dialog.target.dbKey,
        },
        `Permanently wiped test ${dialog.target.code}.`
      );
      if (ok) setConfirmDialog(null);
    }
  };

  if (authLoading || (isRevalidating && !isAdmin)) {
    return <AdminLoadingSkeleton />;
  }

  if (!isAdmin) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-sm w-full text-center shadow-sm">
          <h2 className="text-base font-extrabold text-slate-900 m-0">
            Root Admin Clearance Required
          </h2>
          <p className="text-xs text-slate-500 mt-1.5 m-0">
            Redirecting you to your authorized workspace...
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return <AdminLoadingSkeleton />;
  }

  const triggerManualSync = () => {
    fetchOverview({ showSpinner: true, bypassCache: true }).then(() => {
      setRefreshNonce((n) => n + 1);
    });
  };

  return (
    <main className="w-full max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5 overflow-x-hidden">
      <AdminToastStack toast={toast} onDismiss={() => setToast(null)} />

      <AdminErrorBanner
        error={overviewError}
        retrying={isRefreshing}
        onRetry={triggerManualSync}
      />

      <AdminCommandHeader
        adminName={currentUser?.displayName}
        adminEmail={currentUser?.email}
        telemetry={telemetry}
        isRefreshing={isRefreshing}
        lastSyncedAt={lastSyncedAt}
        onRefresh={triggerManualSync}
        onOpenBulkImport={() => setBulkOpen(true)}
      />

      <AdminTabRail
        activeTab={activeTab}
        onSelectTab={(tabId) => {
          if (tabId !== "vault") {
            setVaultCreatorUid("all");
            setVaultScope("all");
          }
          setActiveTab(tabId);
        }}
        telemetry={telemetry}
        vaultCounts={vaultCounts}
        auditCount={auditLogs.length}
        txnsCount={transactions.length}
        pendingDisconnectCount={pendingDisconnectCount}
      />

      {activeTab === "pulse" && (
        <AdminPulseTab
          key={announcement?.updatedAt || announcement?.message || "pulse"}
          telemetry={telemetry}
          vaultCounts={vaultCounts}
          announcement={announcement}
          auditLogs={auditLogs}
          onSaveAnnouncement={handleSaveAnnouncement}
          onJumpTab={setActiveTab}
          isSavingAnnouncement={busyAction}
        />
      )}

      {activeTab === "analytics" && <AdminAnalyticsTab telemetry={telemetry} />}

      {activeTab === "users" && (
        <AdminUsersTab
          currentAdminUid={currentUser?.uid}
          busyAction={busyAction}
          refreshNonce={refreshNonce}
          onChangeRole={handleChangeRole}
          onToggleBlock={handleToggleBlock}
          onOpenRename={setRenameUser}
          onUpgradeUser={handleUpgradeUser}
          onOpenBulkImport={() => setBulkOpen(true)}
          onRequestDeleteUser={(u) =>
            setConfirmDialog({
              id: `del-user-${u.uid}`,
              kind: "delete_user",
              tone: "danger",
              title: "Delete User Account Permanently",
              message: `This removes ${u.email || u.uid} from Firebase Auth & RTDB and blacklists their email from claiming future free signup tokens.`,
              confirmLabel: "Delete Account",
              target: u,
            })
          }
        />
      )}

      {activeTab === "examiners" && (
        <AdminExaminersTab
          examinersSummary={examinersSummary}
          transactions={transactions}
          busyAction={busyAction}
          onUpgradeUser={handleUpgradeUser}
          onCopyText={handleCopyText}
          onOpenExaminerVault={(uid, scope = "all") => {
            setVaultCreatorUid(uid || "all");
            setVaultScope(scope || "all");
            setActiveTab("vault");
          }}
        />
      )}

      {activeTab === "vault" && (
        <AdminVaultTab
          key={`vault-${vaultCreatorUid}-${vaultScope}`}
          examinersSummary={examinersSummary}
          initialCreatorUid={vaultCreatorUid}
          initialScope={vaultScope}
          busyAction={busyAction}
          refreshNonce={refreshNonce}
          onToggleRadar={handleToggleRadar}
          onToggleArchive={handleToggleArchive}
          onRestoreTest={handleRestoreTest}
          onInspectSubmissions={handleInspectSubmissions}
          onCopyText={handleCopyText}
          onRequestWipeTest={(t) =>
            setConfirmDialog({
              id: `wipe-test-${t.id}`,
              kind: "wipe_test",
              tone: "danger",
              title: `Wipe Exam Vault (${t.code})`,
              message: `This will permanently delete "${t.name}", all questions, submissions, roll locks, and live sessions.`,
              requireTypedText: t.code,
              confirmLabel: "Wipe Exam Forever",
              target: t,
            })
          }
        />
      )}

      {activeTab === "radar" && (
        <AdminRadarTab
          examinersSummary={examinersSummary}
          publicRadarTests={publicRadarTests}
          liveRooms={liveRooms}
          busyAction={busyAction}
          refreshNonce={refreshNonce}
          onToggleRadar={handleToggleRadar}
          onDisconnectEducatorFollower={handleDisconnectEducatorFollower}
          onResolveDisconnectRequest={handleResolveDisconnectRequest}
          onDisconnectSession={handleDisconnectSession}
          onRefresh={triggerManualSync}
        />
      )}

      {activeTab === "errors" && (
        <AdminErrorsTab
          systemErrors={systemErrors}
          busyAction={busyAction}
          onToggleResolveError={handleToggleResolveError}
          onPurgeResolved={handlePurgeResolvedErrors}
        />
      )}

      {activeTab === "audit" && <AdminAuditTab auditLogs={auditLogs} />}

      <BulkProvisionModal
        open={bulkOpen}
        busy={busyAction}
        onSubmitBatch={handleBulkProvision}
        onClose={() => setBulkOpen(false)}
      />

      <SubmissionInspectorModal
        test={inspectedTest}
        submissions={inspectedSubmissions}
        loading={loadingSubmissions}
        busySubKey={busySubKey}
        onPurgeSubmission={handlePurgeSubmission}
        onClose={() => setInspectedTest(null)}
      />

      <AdminRenameDialog
        key={renameUser?.uid || "rename-closed"}
        user={renameUser}
        busy={busyAction}
        onSave={handleSaveRename}
        onClose={() => setRenameUser(null)}
      />

      <AdminConfirmDialog
        key={confirmDialog?.id || "confirm-closed"}
        dialog={confirmDialog}
        busy={busyAction}
        onConfirm={handleConfirmDialogExecute}
        onClose={() => setConfirmDialog(null)}
      />
    </main>
  );
}
