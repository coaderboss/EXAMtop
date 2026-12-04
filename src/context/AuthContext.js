// src/context/AuthContext.js
'use client';
import { createContext, useContext, useState, useEffect, useRef } from 'react';
import { auth, database } from '../lib/firebase';
import { onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail } from 'firebase/auth';
import { ref, get, set } from 'firebase/database';
import { useRouter } from 'next/navigation';
import {
  AUTH_SNAPSHOT_KEY,
  beginSync,
  endSync,
  readAuthSnapshot,
  saveAuthSnapshot,
  clearAuthSnapshot,
  clearAllSessionData,
  setActiveCacheUid,
  initCrossTabSync,
  broadcastAuthChange,
  useSilentRefreshHandler,
} from '../lib/silentCache';

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null);
  const [userRole, setUserRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isRevalidating, setIsRevalidating] = useState(false);
  const router = useRouter();

  const userRoleRef = useRef(userRole);
  const currentUidRef = useRef(null);
  const firebaseResolvedRef = useRef(false);

  useEffect(() => {
    userRoleRef.current = userRole;
  }, [userRole]);

  useEffect(() => {
    currentUidRef.current = currentUser?.uid || null;
  }, [currentUser]);

  const buildSafeUser = (user, userData) => ({
    uid: user.uid,
    email: user.email,
    photoURL: user.photoURL,
    displayName:
      userData?.legalName ||
      user.displayName ||
      (user.email ? user.email.split('@')[0] : 'User'),
    role: userData?.role || 'student',
    profileLocked: userData?.profileLocked || false,
    rollNo: userData?.rollNo || null,
    examinerId: userData?.examinerId || null,
    available_quota:
      userData?.available_quota !== undefined ? userData.available_quota : 3,
    free_tokens: userData?.free_tokens,
    premium_tokens: userData?.premium_tokens,
    is_unlimited: userData?.is_unlimited || false,
  });

  // 0ms-perceived client display rehydration (runs post-mount in microtask -> 0 SSR hydration mismatch)
  // + cross-tab logout listener so signing out in one tab clears all tabs instantly
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled || firebaseResolvedRef.current) return;
      const cached = readAuthSnapshot();
      if (cached) {
        setActiveCacheUid(cached.uid);
        setCurrentUser(cached);
        setUserRole(cached.role);
        setLoading(false);
        setIsRevalidating(true);
      }
    });

    const handleStorage = (e) => {
      if (e.key === AUTH_SNAPSHOT_KEY && !e.newValue) {
        clearAllSessionData();
        setActiveCacheUid(null);
        setCurrentUser(null);
        setUserRole(null);
        setLoading(false);
        setIsRevalidating(false);
      }
    };
    const unsubscribeCrossTab = initCrossTabSync({
      onAuthInvalidated: () => {
        clearAllSessionData();
        setActiveCacheUid(null);
        setCurrentUser(null);
        setUserRole(null);
        setLoading(false);
        setIsRevalidating(false);
      },
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', handleStorage);
    }
    return () => {
      cancelled = true;
      unsubscribeCrossTab();
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorage);
      }
    };
  }, []);

  // Live silent profile/quota revalidation callable by global Sync button or visibility change
  useSilentRefreshHandler('auth_profile', async () => {
    const liveUser = auth.currentUser;
    if (!liveUser || liveUser.isAnonymous) return;
    try {
      const snapshot = await get(ref(database, `users/${liveUser.uid}`));
      if (snapshot.exists()) {
        const safeUser = buildSafeUser(liveUser, snapshot.val());
        setActiveCacheUid(liveUser.uid);
        saveAuthSnapshot(safeUser);
        setUserRole(safeUser.role);
        setCurrentUser(safeUser);
      }
    } catch {
      // Keep current display state intact on transient network failure
    }
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      firebaseResolvedRef.current = true;
      beginSync('auth');

      try {
        if (user) {
          // 🛡️ Security Guard: only @examitop.in bypasses email verification check
          const isOfficialAccount =
            user.email && user.email.toLowerCase().endsWith('@examitop.in');

          if (
            user.providerData.some((p) => p.providerId === 'password') &&
            !user.emailVerified &&
            !isOfficialAccount
          ) {
            clearAuthSnapshot();
            clearAllSessionData();
            setActiveCacheUid(null);
            setCurrentUser(null);
            setUserRole(null);
            setLoading(false);
            setIsRevalidating(false);
            return;
          }

          if (user.isAnonymous) {
            clearAuthSnapshot();
            setActiveCacheUid(user.uid);
            setUserRole('student');
            setCurrentUser({
              uid: user.uid,
              email: null,
              displayName: 'Guest Student',
              role: 'student',
              isAnonymous: true,
            });
            setLoading(false);
            setIsRevalidating(false);
            return;
          }

          if (currentUidRef.current && currentUidRef.current !== user.uid) {
            clearAllSessionData();
            broadcastAuthChange('AUTH_SWITCH', user.uid, 'account_switched');
          }

          try {
            const userRef = ref(database, `users/${user.uid}`);
            const snapshot = await get(userRef);

            if (snapshot.exists()) {
              const safeUser = buildSafeUser(user, snapshot.val());
              setActiveCacheUid(user.uid);
              saveAuthSnapshot(safeUser);
              setUserRole(safeUser.role);
              setCurrentUser(safeUser);
            } else {
              const defaultRole = 'student';
              const defaultName =
                user.displayName ||
                (user.email ? user.email.split('@')[0] : 'User');

              await set(userRef, {
                name: defaultName,
                email: user.email || '',
                uid: user.uid,
                role: defaultRole,
                profileLocked: false,
                available_quota: 3,
                is_unlimited: false,
              });

              const newUserObj = {
                uid: user.uid,
                email: user.email,
                photoURL: user.photoURL,
                displayName: defaultName,
                role: defaultRole,
                profileLocked: false,
                available_quota: 3,
                is_unlimited: false,
              };
              setActiveCacheUid(user.uid);
              saveAuthSnapshot(newUserObj);
              setUserRole(defaultRole);
              setCurrentUser(newUserObj);
            }
          } catch (err) {
            console.error('Error fetching role:', err);
            const cachedSameUser = readAuthSnapshot();
            if (cachedSameUser && cachedSameUser.uid === user.uid) {
              setActiveCacheUid(user.uid);
              setUserRole(cachedSameUser.role);
              setCurrentUser(cachedSameUser);
            } else {
              setUserRole('student');
              setCurrentUser(user);
            }
          }
        } else {
          if (userRoleRef.current !== 'guest') {
            const hadUid = currentUidRef.current;
            clearAuthSnapshot();
            clearAllSessionData();
            setActiveCacheUid(null);
            setCurrentUser(null);
            setUserRole(null);
            if (hadUid) {
              broadcastAuthChange('AUTH_LOGOUT', null, 'firebase_signout');
            }
          }
        }
      } finally {
        setLoading(false);
        setIsRevalidating(false);
        endSync('auth', true);
      }
    });
    return () => unsubscribe();
  }, []);

  // --- GOOGLE LOGIN ---
  const loginWithGoogle = async (intendedRole = 'student') => {
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' }); 
      
      const result = await signInWithPopup(auth, provider);
      const user = result.user;

      const userRef = ref(database, `users/${user.uid}`);
      const snapshot = await get(userRef);
      
      let finalRole = intendedRole;
      let isLocked = false;
      let legalName = null;

     if (!snapshot.exists()) {
        // 🔥 NEW: Zombie Email Check for Google Sign-in
        const safeEmail = user.email.replace(/\./g, ',');
        const emailCheckSnap = await get(ref(database, `claimed_free_tokens/${safeEmail}`));
        const hasClaimedBefore = emailCheckSnap.exists();
        const initialQuota = hasClaimedBefore ? 0 : 3; // Blacklisted ko 0, fresh ko 3

        await set(userRef, {
          name: user.displayName,
          email: user.email,
          uid: user.uid,
          role: intendedRole,
          profileLocked: false,
          available_quota: initialQuota, 
          is_unlimited: false 
        });
      } else {
        const userData = snapshot.val();
        finalRole = userData.role;
        isLocked = userData.profileLocked || false;
        legalName = userData.legalName;
      }

      //  Force Override & cache display snapshot
      const loggedInObj = {
        uid: user.uid,
        email: user.email,
        photoURL: user.photoURL,
        displayName: isLocked ? legalName : user.displayName,
        role: finalRole,
        profileLocked: isLocked,
      };
      if (currentUidRef.current && currentUidRef.current !== user.uid) {
        broadcastAuthChange('AUTH_SWITCH', user.uid, 'google_login_switch');
      }
      setActiveCacheUid(user.uid);
      saveAuthSnapshot(loggedInObj);
      setCurrentUser(loggedInObj);
      setUserRole(finalRole);

      //  SMART REDIRECT: Admin ko aur verify ho chuke logo ko seedha unki jagah bhejo
      setTimeout(() => {
        // Admin ko onboarding nahi dikhana hai
        if (!isLocked && finalRole !== 'guest' && finalRole !== 'admin') {
            router.push('/onboarding');
        } else {
            if (finalRole === 'admin') router.push('/admin');
            else if (finalRole === 'examiner') router.push('/dashboard');
            else router.push('/student-dashboard');
        }
      }, 500);

    } catch (error) {
      if (error.code === 'auth/cancelled-popup-request' || error.code === 'auth/popup-closed-by-user') return;
      console.error("Login Error:", error);
      alert("Login failed. Please try again.");
    }
  };

 // --- MANUAL EMAIL LOGIN (ULTRA CLEAN & CRASH-PROOF) ---
  const loginWithEmail = async (email, password) => {
    try {
      const result = await signInWithEmailAndPassword(auth, email, password);
      
      // Force status check
      await result.user.reload();
      
      // Strictly bypass verification ONLY for @ExamiTop.in
      const isOfficialAccount = email.toLowerCase().endsWith('@examitop.in');
      
      if (!auth.currentUser.emailVerified && !isOfficialAccount) {
        await signOut(auth);
        return { success: false, error: "Email not verified! Please check your inbox/spam." };
      }
      // onAuthStateChanged khud background me kar lega!
      return { success: true };
    } catch (error) {
      console.error("Login Crash:", error);
      if (error.code === 'auth/invalid-credential') return { success: false, error: "Incorrect Email or Password." };
      return { success: false, error: "Error: " + error.message };
    }
  };

  // --- MANUAL EMAIL REGISTRATION (WITH VERIFICATION & NAME LOCK) ---
  const registerWithEmail = async (email, password, name, college, rollNo, role) => {
    try {
      // 🛑 STRICT SECURITY BLOCK: Public users cannot create @ExamiTop.in accounts
      if (email.toLowerCase().endsWith('@examitop.in')) {
       return { 
          success: false, 
          error: "Registration failed: This email domain is restricted. Please use a valid personal email." 
        };
      }

      const result = await createUserWithEmailAndPassword(auth, email, password);
      const user = result.user;

      // 1. Sabse pehle Verification Email bhejo
      await sendEmailVerification(user);

      // 2. Data save karo (With Zombie Email Check)
      const safeEmail = user.email.replace(/\./g, ',');
      const emailCheckSnap = await get(ref(database, `claimed_free_tokens/${safeEmail}`));
      const hasClaimedBefore = emailCheckSnap.exists();
      const initialQuota = hasClaimedBefore ? 0 : 3;

      const userRef = ref(database, `users/${user.uid}`);
      await set(userRef, {
        name: name,
        legalName: name, 
        email: user.email,
        uid: user.uid,
        role: role,
        college: college || "",
        rollNo: rollNo || "",
        profileLocked: true, 
        available_quota: initialQuota,
        is_unlimited: false
      });

      // 3. Shaanti se Logout kar do (ab koi error nahi aayega)
      await signOut(auth);
      return { success: true };
    } catch (error) {
      console.error("Registration Error:", error);
      return { success: false, error: error.message };
    }
  };

  // --- FORGOT PASSWORD ---
  const resetPassword = async (email) => {
    try {
      await sendPasswordResetEmail(auth, email);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const loginAsGuest = () => {
      clearAuthSnapshot();
      clearAllSessionData();
      setActiveCacheUid(null);
      broadcastAuthChange('AUTH_LOGOUT', null, 'guest_session');
      setCurrentUser({ uid: 'guest_' + Date.now(), displayName: 'Guest User', email: 'guest@examitop.local', profileLocked: true });
      setUserRole('guest');
      setTimeout(() => router.push('/student'), 300);
  };

  const logout = async () => {
    clearAuthSnapshot();
    clearAllSessionData();
    setActiveCacheUid(null);
    broadcastAuthChange('AUTH_LOGOUT', null, 'explicit_logout');
    if (userRoleRef.current !== 'guest') await signOut(auth);
    setCurrentUser(null);
    setUserRole(null);
    router.push('/');
  };

  return (
    <AuthContext.Provider value={{ currentUser, userRole, loading, isRevalidating, loginWithGoogle, loginWithEmail, registerWithEmail, resetPassword, loginAsGuest, logout }}>
      {children}
    </AuthContext.Provider>
  );
};