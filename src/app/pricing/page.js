// src/app/pricing/page.js
"use client";
import { Suspense, useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "../../context/AuthContext";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence } from "framer-motion";
import { authFetchJson } from "../../lib/authFetch";
import {
  resolveExaminerTokenState,
  formatBillingLogEntry,
} from "../../lib/billingEngine";
import {
  getSwrCache,
  setSwrCache,
  invalidateSwrKeys,
  broadcastCacheInvalidation,
  triggerSilentRefresh,
} from "../../lib/silentCache";
import PricingCommandHero from "../../components/pricing/PricingCommandHero";
import PricingPlansGrid from "../../components/pricing/PricingPlansGrid";
import PricingBillingLogs from "../../components/pricing/PricingBillingLogs";
import PricingReceiptModal from "../../components/pricing/PricingReceiptModal";

function PricingStudioContent() {
  const { currentUser, userRole, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [activeView, setActiveView] = useState("plans"); // 'plans' | 'logs'
  const [tokenState, setTokenState] = useState(() =>
    resolveExaminerTokenState(currentUser),
  );
  const [logs, setLogs] = useState([]);
  const [profileMeta, setProfileMeta] = useState({
    name: currentUser?.displayName || "Examiner",
    email: currentUser?.email || "",
    examinerId: currentUser?.examinerId || null,
  });

  const [loadingLedger, setLoadingLedger] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [recoveredNotice, setRecoveredNotice] = useState("");
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);

  const [sysAlert, setSysAlert] = useState(null);
  const [canCloseModal, setCanCloseModal] = useState(true);
  const closeCooldownRef = useRef(null);
  const abortRef = useRef(null);

  const openAlert = useCallback((payload) => {
    clearTimeout(closeCooldownRef.current);
    setCanCloseModal(false);
    setSysAlert(payload);
    closeCooldownRef.current = setTimeout(() => {
      setCanCloseModal(true);
    }, 1500);
  }, []);

  useEffect(() => {
    return () => {
      clearTimeout(closeCooldownRef.current);
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (
      !authLoading &&
      (!currentUser || (userRole !== "examiner" && userRole !== "admin"))
    ) {
      router.replace("/");
    }
  }, [currentUser, userRole, authLoading, router]);

  // Honor deep-link ?tab=logs cleanly without synchronous setState in effect
  useEffect(() => {
    const requestedTab = searchParams.get("tab");
    if (requestedTab === "logs" || requestedTab === "plans") {
      Promise.resolve().then(() => setActiveView(requestedTab));
    }
  }, [searchParams]);

  const userUid = currentUser?.uid || null;

  const syncGlobalTokenState = useCallback((uid) => {
    if (!uid) return;
    const keys = [
      "dashboard_profile",
      "create_quota",
      "pricing_billing_summary",
      "examiner_tests",
    ];
    invalidateSwrKeys(uid, keys);
    broadcastCacheInvalidation(uid, keys, "payment_settled");
    void triggerSilentRefresh("force");
  }, []);

  const fetchBillingSummary = useCallback(
    async ({ reconcilePending = true, showRecoveryBanner = false } = {}) => {
      if (!userUid) return;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setIsSyncing(true);

      try {
        const { res, data } = await authFetchJson(
          "/api/billing/summary",
          { reconcilePending },
          { signal: controller.signal },
        );

        if (!res.ok || !data?.success) {
          throw new Error(data?.error || "Could not refresh billing summary.");
        }

        if (data.tokenState) {
          setTokenState(data.tokenState);
        }
        if (Array.isArray(data.logs)) {
          setLogs(data.logs);
        }
        if (data.profileMeta) {
          setProfileMeta(data.profileMeta);
        }

        setSwrCache(userUid, "pricing_billing_summary", {
          tokenState: data.tokenState,
          logs: Array.isArray(data.logs) ? data.logs : [],
          profileMeta: data.profileMeta || null,
        });

        if (data.recoveredCount > 0) {
          syncGlobalTokenState(userUid);
          setRecoveredNotice(
            `Recovered ${data.recoveredCount} pending Razorpay payment${
              data.recoveredCount > 1 ? "s" : ""
            } and credited your Premium account balance.`,
          );
        } else if (showRecoveryBanner) {
          setRecoveredNotice("Account balance and payment logs are up to date.");
        }
      } catch (err) {
        if (err?.name === "AbortError") return;
        console.warn("Billing summary sync warning:", err?.message || err);
      } finally {
        if (abortRef.current === controller) {
          setLoadingLedger(false);
          setIsSyncing(false);
        }
      }
    },
    [userUid, syncGlobalTokenState],
  );

  // Hydrate cached balance + fetch live authoritative server ledger
  useEffect(() => {
    if (!currentUser?.uid || (userRole !== "examiner" && userRole !== "admin")) {
      return undefined;
    }

    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      const cached = getSwrCache(currentUser.uid, "pricing_billing_summary");
      if (cached?.tokenState) {
        setTokenState(cached.tokenState);
        if (Array.isArray(cached.logs)) setLogs(cached.logs);
        if (cached.profileMeta) setProfileMeta(cached.profileMeta);
        setLoadingLedger(false);
      } else {
        setTokenState(resolveExaminerTokenState(currentUser));
      }
      fetchBillingSummary({ reconcilePending: true });
    });

    return () => {
      cancelled = true;
    };
  }, [currentUser, userRole, fetchBillingSummary]);

  const loadRazorpayScript = (src) => {
    if (typeof window !== "undefined" && window.Razorpay) {
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(ok);
      };
      const timer = setTimeout(() => done(false), 12000);
      const script = document.createElement("script");
      script.src = src;
      script.onload = () => done(true);
      script.onerror = () => done(false);
      document.body.appendChild(script);
    });
  };

  const handleSelectPlan = async (plan) => {
    if (!plan || !currentUser?.uid || isProcessingPayment) return;

    if (
      typeof window !== "undefined" &&
      localStorage.getItem("isOfflineMode") === "true"
    ) {
      openAlert({
        title: "Offline Mode Active",
        msg: "Payments require an active internet connection.",
        type: "warning",
      });
      return;
    }

    setIsProcessingPayment(true);
    setRecoveredNotice("");

    try {
      const { res: orderRes, data: orderData } = await authFetchJson(
        "/api/razorpay",
        {
          planId: plan.id,
          userId: currentUser.uid,
        },
      );

      if (!orderRes.ok || !orderData?.id) {
        throw new Error(orderData?.error || "Failed to initialize payment order.");
      }

      const sdkLoaded = await loadRazorpayScript(
        "https://checkout.razorpay.com/v1/checkout.js",
      );
      if (!sdkLoaded || typeof window.Razorpay !== "function") {
        openAlert({
          title: "Gateway Unavailable",
          msg: "Failed to load Razorpay Checkout. Check your network and retry.",
          type: "error",
        });
        setIsProcessingPayment(false);
        return;
      }

      const options = {
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
        amount: plan.amountPaise,
        currency: "INR",
        name: "ExamiTop Engine",
        description: plan.name,
        image: "/logo.png",
        order_id: orderData.id,
        handler: async function (response) {
          try {
            const verifyPayload = {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              userId: currentUser.uid,
              planId: plan.id,
            };

            let { res: verifyRes, data: verifyData } = await authFetchJson(
              "/api/verify",
              verifyPayload,
            );
            if (!verifyRes.ok && verifyRes.status >= 500) {
              await new Promise((r) => setTimeout(r, 900));
              const retryRes = await authFetchJson("/api/verify", verifyPayload);
              verifyRes = retryRes.res;
              verifyData = retryRes.data;
            }

            if (!verifyRes.ok || !verifyData?.success) {
              await fetchBillingSummary({
                reconcilePending: true,
                showRecoveryBanner: false,
              }).catch(() => {});
              throw new Error(
                verifyData?.error ||
                  "Payment signature verification failed. Use Sync Payment if debited.",
              );
            }

            if (verifyData.tokenState) {
              setTokenState(verifyData.tokenState);
            }

            const normalizedReceipt = formatBillingLogEntry(
              verifyData.receipt || {
                paymentId: response.razorpay_payment_id,
                orderId: response.razorpay_order_id,
                plan: plan.name,
                amount: plan.amountInr,
                tokensAdded: plan.tokens,
                type: plan.isUnlimited ? "Subscription" : "Tokens",
                date: new Date().toISOString(),
              },
            );

            if (normalizedReceipt) {
              setLogs((prev) => {
                const filtered = prev.filter(
                  (l) => l.txId !== normalizedReceipt.txId,
                );
                return [normalizedReceipt, ...filtered];
              });
            }

            syncGlobalTokenState(currentUser.uid);
            setIsProcessingPayment(false);
            openAlert({
              title: "Payment Verified & Credited!",
              msg: `Transaction ID: ${response.razorpay_payment_id}. Your ${
                plan.isUnlimited
                  ? "1-Month Unlimited PRO plan is active."
                  : `${plan.tokens} Premium Tokens have been credited.`
              }`,
              type: "success",
              receiptData: normalizedReceipt,
              action: () => router.push("/tests"),
            });
          } catch (err) {
            console.error("Verify Handler Error:", err);
            setIsProcessingPayment(false);
            openAlert({
              title: "Verification Needs Sync",
              msg:
                err?.message ||
                "We could not confirm automatically. Tap Sync Payment above if money was debited.",
              type: "error",
            });
          }
        },
        prefill: {
          name: profileMeta.name || currentUser?.displayName || "Educator",
          email: profileMeta.email || currentUser?.email || "",
        },
        theme: { color: "#185FA5" },
        modal: {
          ondismiss: function () {
            setIsProcessingPayment(false);
          },
        },
      };

      const paymentObject = new window.Razorpay(options);
      paymentObject.open();
    } catch (error) {
      console.error("Checkout Initialization Error:", error);
      openAlert({
        title: "Order Initialization Failed",
        msg: error?.message || "Could not start secure checkout. Please retry.",
        type: "error",
      });
      setIsProcessingPayment(false);
    }
  };

  if (authLoading || !currentUser) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 px-4">
        <div className="w-16 h-16 rounded-2xl bg-[#185FA5]/10 border border-[#185FA5]/20 flex items-center justify-center text-[#185FA5] text-3xl mb-4 animate-pulse">
          <i className="ti ti-crown"></i>
        </div>
        <h2 className="text-base sm:text-lg font-black text-slate-800 tracking-wide m-0">
          Loading Billing &amp; Plans...
        </h2>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-16 overflow-x-hidden">
      <PricingCommandHero
        tokenState={tokenState}
        activeView={activeView}
        logsCount={logs.length}
        isSyncing={isSyncing}
        recoveredNotice={recoveredNotice}
        onSelectView={(v) => {
          setActiveView(v);
          router.replace(`/pricing?tab=${v}`, { scroll: false });
        }}
        onSyncBilling={() =>
          fetchBillingSummary({ reconcilePending: true, showRecoveryBanner: true })
        }
        onGoVault={() => router.push("/tests")}
      />

      <main className="max-w-5xl mx-auto px-3.5 sm:px-6 space-y-8">
        <AnimatePresence mode="wait">
          {activeView === "plans" ? (
            <PricingPlansGrid
              isProcessingPayment={isProcessingPayment}
              onSelectPlan={handleSelectPlan}
            />
          ) : (
            <PricingBillingLogs
              logs={logs}
              profileMeta={profileMeta}
              loadingLogs={loadingLedger}
              isSyncing={isSyncing}
              onSyncBilling={() =>
                fetchBillingSummary({
                  reconcilePending: true,
                  showRecoveryBanner: true,
                })
              }
              onJumpPlans={() => setActiveView("plans")}
            />
          )}
        </AnimatePresence>

        {/* Trust Bar */}
        <footer className="pt-6 border-t border-slate-200 text-center space-y-3">
          <div className="flex flex-wrap justify-center items-center gap-5 sm:gap-10 text-slate-600 text-xs sm:text-sm font-bold">
            <span className="inline-flex items-center gap-1.5">
              <i className="ti ti-shield-check text-emerald-600 text-lg"></i>
              256-bit HMAC Verification
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="ti ti-receipt text-[#185FA5] text-lg"></i>
              Instant PDF Invoices
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="ti ti-refresh text-amber-600 text-lg"></i>
              Auto UPI Recovery
            </span>
          </div>
          <p className="text-xs font-semibold text-slate-400 m-0">
            {isProcessingPayment
              ? "Opening encrypted Razorpay Checkout..."
              : "End-to-end verified by Razorpay & ExamiTop Ledger"}
          </p>
        </footer>
      </main>

      <PricingReceiptModal
        sysAlert={sysAlert}
        profileMeta={profileMeta}
        canCloseModal={canCloseModal}
        onViewLogs={() => setActiveView("logs")}
        onClose={() => setSysAlert(null)}
      />
    </div>
  );
}

export default function PricingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50">
          <div className="w-12 h-12 rounded-2xl border-2 border-[#185FA5] border-t-transparent animate-spin" />
        </div>
      }
    >
      <PricingStudioContent />
    </Suspense>
  );
}
