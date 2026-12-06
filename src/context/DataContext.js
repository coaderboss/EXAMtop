// src/context/DataContext.js
"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { database } from "../lib/firebase";
import {
  ref,
  get,
  onValue,
  query,
  orderByChild,
  equalTo,
} from "firebase/database";
import { useAuth } from "./AuthContext";
import {
  beginSync,
  endSync,
  getSwrCache,
  setSwrCache,
  hasCollectionChanged,
  runCoalesced,
  broadcastCacheInvalidation,
  useSilentRefreshHandler,
} from "../lib/silentCache";

const DataContext = createContext();

const examinerInflightFetches = new Map();
const LEGACY_EMPTY_MARKER_KEY = "examitop_legacy_empty_v1";
const LEGACY_EMPTY_TTL_MS = 10 * 60 * 1000;

const testFingerprint = (t) =>
  `${t?.id ?? ""}|${t?.title ?? ""}|${t?.submissionCount ?? 0}|${Boolean(t?.released)}|${t?.isActive !== false}|${t?.totalMarks ?? ""}|${t?.questionCount ?? 0}|${t?.resultVis ?? ""}|${t?.radarVisible ? 1 : 0}|${t?.expiryDate ?? ""}|${t?.passingMode ?? ""}|${t?.passingValue ?? ""}|${t?.ranksPublished ? 1 : 0}|${t?.scoreVis ?? ""}|${t?.negMarking ?? 0}|${t?.openDate ?? ""}|${t?.closeDate ?? ""}|${t?.isPhase3 ? 1 : 0}|${t?.isDeletedByExaminer ? 1 : 0}`;

const isLegacyKnownEmpty = (uid) => {
  if (!uid || typeof window === "undefined") return false;
  try {
    const raw = window.sessionStorage.getItem(LEGACY_EMPTY_MARKER_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return (
      parsed?.uid === uid &&
      Date.now() - Number(parsed?.ts || 0) < LEGACY_EMPTY_TTL_MS
    );
  } catch {
    return false;
  }
};

const markLegacyEmptyState = (uid, isEmpty) => {
  if (!uid || typeof window === "undefined") return;
  try {
    if (isEmpty) {
      window.sessionStorage.setItem(
        LEGACY_EMPTY_MARKER_KEY,
        JSON.stringify({ uid, ts: Date.now() }),
      );
    } else {
      window.sessionStorage.removeItem(LEGACY_EMPTY_MARKER_KEY);
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
};

function normalizeLegacyTests(list) {
  return list.map((t) => {
    if (t.submissions && !Array.isArray(t.submissions)) {
      return { ...t, submissions: Object.values(t.submissions).filter(Boolean) };
    }
    if (!t.submissions) {
      return { ...t, submissions: [] };
    }
    return t;
  });
}

function mergeExaminerTests(newTests, oldTests) {
  // Priority order: newTests (tests_metadata) override legacy entries cleanly via O(N) Map
  const byId = new Map();
  for (let i = 0; i < oldTests.length; i++) {
    const item = oldTests[i];
    if (item?.id) byId.set(item.id, item);
  }
  for (let i = 0; i < newTests.length; i++) {
    const item = newTests[i];
    if (item?.id) byId.set(item.id, item);
  }
  return Array.from(byId.values());
}

export const DataProvider = ({ children }) => {
  const { currentUser, userRole } = useAuth();
  const [tests, setTests] = useState([]);
  const [loadingData, setLoadingData] = useState(false);

  const testsRef = useRef(tests);
  const legacyTestsRef = useRef([]);
  const activeUidRef = useRef(null);

  useEffect(() => {
    testsRef.current = tests;
  }, [tests]);

  const applyMergedTests = useCallback((uid, merged) => {
    setSwrCache(uid, "examiner_tests", merged);
    if (hasCollectionChanged(testsRef.current, merged, testFingerprint)) {
      setTests(merged);
    }
  }, []);

  const performNetworkFetch = useCallback(
    async (uid, { showBlockingSpinner = false } = {}) => {
      if (!uid) return [];
      return runCoalesced(examinerInflightFetches, uid, async () => {
        if (showBlockingSpinner) setLoadingData(true);
        beginSync("examiner_tests");

        try {
          const qMeta = query(
            ref(database, "tests_metadata"),
            orderByChild("creatorUid"),
            equalTo(uid),
          );

          if (isLegacyKnownEmpty(uid)) {
            const metaSnap = await get(qMeta);
            const newTests = metaSnap.exists()
              ? Object.values(metaSnap.val()).filter(Boolean)
              : [];
            legacyTestsRef.current = [];
            const merged = mergeExaminerTests(newTests, []);
            if (activeUidRef.current === uid) {
              applyMergedTests(uid, merged);
            }
            return merged;
          }

          const qOld = query(
            ref(database, "tests"),
            orderByChild("creatorUid"),
            equalTo(uid),
          );

          const [metaRes, oldRes] = await Promise.allSettled([
            get(qMeta),
            get(qOld),
          ]);

          const newTests =
            metaRes.status === "fulfilled" && metaRes.value.exists()
              ? Object.values(metaRes.value.val()).filter(Boolean)
              : [];

          let oldTests = [];
          if (oldRes.status === "fulfilled") {
            if (oldRes.value.exists()) {
              oldTests = normalizeLegacyTests(
                Object.values(oldRes.value.val()).filter(Boolean),
              );
            }
            markLegacyEmptyState(uid, oldTests.length === 0);
          } else if (oldRes.status === "rejected") {
            console.warn("Legacy tests query bypassed:", oldRes.reason);
          }

          legacyTestsRef.current = oldTests;
          const merged = mergeExaminerTests(newTests, oldTests);
          if (activeUidRef.current === uid) {
            applyMergedTests(uid, merged);
          }
          return merged;
        } catch (error) {
          console.error("Error fetching metadata:", error);
          return testsRef.current;
        } finally {
          if (showBlockingSpinner) setLoadingData(false);
          endSync("examiner_tests", true);
        }
      });
    },
    [applyMergedTests],
  );

  // Realtime Firebase subscription + instant SWR hydration for Examiner/Admin accounts
  useEffect(() => {
    const uid =
      currentUser?.uid &&
      !currentUser.isAnonymous &&
      (userRole === "examiner" || userRole === "admin")
        ? currentUser.uid
        : null;

    activeUidRef.current = uid;
    if (!uid) {
      let cancelled = false;
      Promise.resolve().then(() => {
        if (cancelled) return;
        legacyTestsRef.current = [];
        if (testsRef.current.length > 0) setTests([]);
      });
      return () => {
        cancelled = true;
      };
    }

    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      const cached = getSwrCache(uid, "examiner_tests");
      if (Array.isArray(cached) && cached.length > 0 && testsRef.current.length === 0) {
        setTests(cached);
      }
    });

    const qMeta = query(
      ref(database, "tests_metadata"),
      orderByChild("creatorUid"),
      equalTo(uid),
    );

    const unsubscribe = onValue(
      qMeta,
      (snap) => {
        if (cancelled || activeUidRef.current !== uid) return;
        const liveMeta = snap.exists()
          ? Object.values(snap.val()).filter(Boolean)
          : [];
        const merged = mergeExaminerTests(liveMeta, legacyTestsRef.current);
        applyMergedTests(uid, merged);
      },
      (err) => {
        console.warn("Realtime tests listener warning:", err?.message || err);
      },
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [currentUser?.uid, currentUser?.isAnonymous, userRole, applyMergedTests]);

  // 1. EXAMINER VAULT FETCH (SWR Instant Hit + Background Revalidation)
  const fetchMyTests = useCallback(
    async (uid, { force = false } = {}) => {
      if (!uid) return [];
      activeUidRef.current = uid;

      const cached = !force ? getSwrCache(uid, "examiner_tests") : null;
      if (Array.isArray(cached) && cached.length > 0) {
        if (hasCollectionChanged(testsRef.current, cached, testFingerprint)) {
          setTests(cached);
        }
        // Revalidate quietly in background while returning cached snapshot immediately (<1ms)
        void performNetworkFetch(uid, { showBlockingSpinner: false });
        return cached;
      }

      const showSpinner = testsRef.current.length === 0;
      return performNetworkFetch(uid, { showBlockingSpinner: showSpinner });
    },
    [performNetworkFetch],
  );

  useSilentRefreshHandler("data_context_examiner_tests", async () => {
    const uid = activeUidRef.current;
    if (uid) {
      await performNetworkFetch(uid, { showBlockingSpinner: false });
    }
  });

  // 🛡️ STUDENT JOIN FETCH (100% Secure: Uses Server-Side Stripping API)
  const fetchSingleTest = useCallback(async (code) => {
    beginSync("fetch_single_test");
    try {
      const response = await fetch(
        `/api/exam/fetch?code=${encodeURIComponent(code)}`,
        {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
          },
        },
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        console.error("Test fetch failed:", data.message);
        return null;
      }

      return data.testObj;
    } catch (error) {
      console.error("Error finding test:", error);
      return null;
    } finally {
      endSync("fetch_single_test", true);
    }
  }, []);

  const updateTestsState = useCallback((updater) => {
    const uid = activeUidRef.current;
    setTests((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (uid && Array.isArray(next)) {
        setSwrCache(uid, "examiner_tests", next);
        if (hasCollectionChanged(prev, next, testFingerprint)) {
          queueMicrotask(() => {
            broadcastCacheInvalidation(
              uid,
              ["examiner_tests"],
              "examiner_tests_updated",
            );
          });
        }
      }
      return next;
    });
  }, []);

  return (
    <DataContext.Provider
      value={{
        tests,
        setTests: updateTestsState,
        loadingData,
        fetchMyTests,
        fetchSingleTest,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => useContext(DataContext);
