// src/context/AuthContext.js
'use client';
import { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { auth, database } from '../lib/firebase';
import {
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  confirmPasswordReset,
  updateProfile,
} from 'firebase/auth';
import { evaluatePasswordPolicy } from '../lib/passwordPolicy';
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

const EXAMINER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function createBrowserExaminerCode() {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const bytes = new Uint8Array(4);
    window.crypto.getRandomValues(bytes);
    return (
      'EXT-' +
      Array.from(bytes, (b) => EXAMINER_ALPHABET[b % EXAMINER_ALPHABET.length]).join('')
    );
  }
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += EXAMINER_ALPHABET[Math.floor(Math.random() * EXAMINER_ALPHABET.length)];
  }
  return 'EXT-' + code;
}

function mapAuthErrorMessage(error) {
  const code = error?.code || '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect email or password.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a couple of minutes and try again.';
  }
  if (code === 'auth/user-disabled') {
    return 'This account has been disabled or suspended.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Please log in instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Password is too weak. Use at least 8 characters with letters and numbers.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error. Please check your internet connection.';
  }
  return error?.message || 'Authentication error. Please try again.';
}

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null);
  const [userRole, setUserRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isRevalidating, setIsRevalidating] = useState(false);
  const router = useRouter();

  const userRoleRef = useRef(userRole);
  const currentUidRef = useRef(null);
  const firebaseResolvedRef = useRef(false);
  const pendingBootstrapMetaRef = useRef(null);
  const bootstrapInflightRef = useRef(new Map());

  useEffect(() => {
    userRoleRef.current = userRole;
  }, [userRole]);

  useEffect(() => {
    currentUidRef.current = currentUser?.uid || null;
  }, [currentUser]);

  const buildSafeUser = useCallback((user, userData) => ({
    uid: user.uid,
    email: user.email,
    photoURL: user.photoURL,
    displayName:
      userData?.legalName ||
      userData?.name ||
      user.displayName ||
      (user.email ? user.email.split('@')[0] : 'User'),
    role: userData?.role || 'student',
    profileLocked: userData?.profileLocked || false,
    rollNo: userData?.rollNo || null,
    examinerId: userData?.examinerId || null,
    college: userData?.college || '',
    available_quota:
      userData?.available_quota !== undefined ? userData.available_quota : 3,
    free_tokens: userData?.free_tokens,
    premium_tokens: userData?.premium_tokens,
    is_unlimited: Boolean(userData?.is_unlimited || userData?.plan === 'unlimited'),
  }), []);

  const clearLocalAuthState = useCallback(() => {
    clearAuthSnapshot();
    clearAllSessionData();
    setActiveCacheUid(null);
    setCurrentUser(null);
    setUserRole(null);
  }, []);

  /**
   * Single-flight server-authoritative profile bootstrap.
   * Prevents popup vs onAuthStateChanged race conditions, checks isBlocked/revocation,
   * and ensures collision-safe examinerId + canonical blacklist quota checks.
   */
  const bootstrapServerProfile = useCallback(
    async (firebaseUser, options = {}) => {
      if (!firebaseUser) {
        return { success: false, error: 'Missing user session.' };
      }

      const action = options.action || 'ensure';
      const inflightKey = `${firebaseUser.uid}:${action}`;
      if (bootstrapInflightRef.current.has(inflightKey)) {
        return bootstrapInflightRef.current.get(inflightKey);
      }

      const promise = (async () => {
        try {
          const idToken = await firebaseUser.getIdToken(Boolean(options.forceRefreshToken));
          const mergedMeta = {
            ...(pendingBootstrapMetaRef.current || {}),
            ...options,
          };

          const res = await fetch('/api/auth/bootstrap', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              action,
              intendedRole: mergedMeta.intendedRole || 'student',
              displayName: mergedMeta.displayName || firebaseUser.displayName || '',
              college: mergedMeta.college || '',
              rollNo: mergedMeta.rollNo || '',
              lockProfileImmediately: Boolean(mergedMeta.lockProfileImmediately),
              legalName: options.legalName,
              identifier: options.identifier,
            }),
          });

          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data?.success) {
            const isHardAuthReject =
              res.status === 401 ||
              res.status === 403 ||
              data?.code === 'ACCOUNT_SUSPENDED' ||
              data?.code === 'ACCOUNT_REVOKED' ||
              data?.code === 'EMAIL_NOT_VERIFIED';

            if (isHardAuthReject && action === 'ensure') {
              clearLocalAuthState();
              await signOut(auth).catch(() => {});
            }
            return {
              success: false,
              code: data?.code || null,
              error: data?.message || 'Authentication rejected by server.',
              hardRejected: isHardAuthReject,
            };
          }

          const profile = data.profile;
          if (profile) {
            setActiveCacheUid(profile.uid);
            saveAuthSnapshot(profile);
            setUserRole(profile.role);
            setCurrentUser(profile);
          }

          return { success: true, profile };
        } catch (netErr) {
          console.warn('Auth bootstrap network fallback triggered:', netErr?.message || netErr);
          if (action !== 'ensure') {
            return { success: false, error: 'Network error. Please retry.' };
          }

          try {
            const snap = await get(ref(database, `users/${firebaseUser.uid}`));
            if (snap.exists()) {
              const userData = snap.val() || {};
              if (userData.isBlocked === true) {
                clearLocalAuthState();
                await signOut(auth).catch(() => {});
                return {
                  success: false,
                  code: 'ACCOUNT_SUSPENDED',
                  error: 'This account has been suspended by administration.',
                  hardRejected: true,
                };
              }
              const safeUser = buildSafeUser(firebaseUser, userData);
              setActiveCacheUid(firebaseUser.uid);
              saveAuthSnapshot(safeUser);
              setUserRole(safeUser.role);
              setCurrentUser(safeUser);
              return { success: true, profile: safeUser };
            }
          } catch {
            // Fall through to cached check
          }

          const cachedSameUser = readAuthSnapshot();
          if (cachedSameUser && cachedSameUser.uid === firebaseUser.uid) {
            setActiveCacheUid(firebaseUser.uid);
            setUserRole(cachedSameUser.role);
            setCurrentUser(cachedSameUser);
            return { success: true, profile: cachedSameUser };
          }
          return { success: false, error: 'Could not load account profile.' };
        } finally {
          bootstrapInflightRef.current.delete(inflightKey);
        }
      })();

      bootstrapInflightRef.current.set(inflightKey, promise);
      return promise;
    },
    [buildSafeUser, clearLocalAuthState],
  );

  // 0ms-perceived client display rehydration + cross-tab logout listener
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
        clearLocalAuthState();
        setLoading(false);
        setIsRevalidating(false);
      }
    };
    const unsubscribeCrossTab = initCrossTabSync({
      onAuthInvalidated: () => {
        clearLocalAuthState();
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
  }, [clearLocalAuthState]);

  // Live silent profile/quota revalidation
  useSilentRefreshHandler('auth_profile', async () => {
    const liveUser = auth.currentUser;
    if (!liveUser || liveUser.isAnonymous) return;
    await bootstrapServerProfile(liveUser, {});
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      firebaseResolvedRef.current = true;
      beginSync('auth');

      try {
        if (user) {
          const isOfficialAccount =
            user.email && user.email.toLowerCase().endsWith('@examitop.in');

          if (
            user.providerData.some((p) => p.providerId === 'password') &&
            !user.emailVerified &&
            !isOfficialAccount
          ) {
            clearLocalAuthState();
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

          await bootstrapServerProfile(user, {});
        } else {
          if (userRoleRef.current !== 'guest') {
            const hadUid = currentUidRef.current;
            clearLocalAuthState();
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
  }, [bootstrapServerProfile, clearLocalAuthState]);

  // --- GOOGLE LOGIN (Race-Free, Structured Return, Inline Error Support) ---
  const loginWithGoogle = async (intendedRole = 'student') => {
    const safeIntended = intendedRole === 'examiner' ? 'examiner' : 'student';
    pendingBootstrapMetaRef.current = { intendedRole: safeIntended };

    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });

      const result = await signInWithPopup(auth, provider);
      const user = result.user;

      if (currentUidRef.current && currentUidRef.current !== user.uid) {
        broadcastAuthChange('AUTH_SWITCH', user.uid, 'google_login_switch');
      }

      const bootRes = await bootstrapServerProfile(user, {
        intendedRole: safeIntended,
      });

      if (!bootRes.success || !bootRes.profile) {
        return {
          success: false,
          code: bootRes.code || null,
          error: bootRes.error || 'Could not sign in with Google.',
        };
      }

      const profile = bootRes.profile;
      const finalRole = profile.role;
      const isLocked = Boolean(profile.profileLocked);

      setTimeout(() => {
        if (!isLocked && finalRole !== 'guest' && finalRole !== 'admin') {
          router.push('/onboarding');
        } else if (finalRole === 'admin') {
          router.push('/admin');
        } else if (finalRole === 'examiner') {
          router.push('/dashboard');
        } else {
          router.push('/student-dashboard');
        }
      }, 300);

      return { success: true, profile };
    } catch (error) {
      if (
        error?.code === 'auth/cancelled-popup-request' ||
        error?.code === 'auth/popup-closed-by-user'
      ) {
        return { success: false, cancelled: true };
      }
      console.error('Google Login Error:', error);
      return { success: false, error: mapAuthErrorMessage(error) };
    } finally {
      pendingBootstrapMetaRef.current = null;
    }
  };

  // --- MANUAL EMAIL LOGIN ---
  const loginWithEmail = async (email, password) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    try {
      const result = await signInWithEmailAndPassword(auth, cleanEmail, password);
      await result.user.reload();

      const isOfficialAccount = cleanEmail.endsWith('@examitop.in');
      const liveUser = auth.currentUser || result.user;

      if (!liveUser.emailVerified && !isOfficialAccount) {
        await signOut(auth);
        return {
          success: false,
          code: 'EMAIL_NOT_VERIFIED',
          error: 'Email not verified yet. Please check your inbox/spam or resend the verification link.',
        };
      }

      const bootRes = await bootstrapServerProfile(liveUser, {});
      if (!bootRes.success) {
        return {
          success: false,
          code: bootRes.code || null,
          error: bootRes.error || 'Unable to verify account status.',
        };
      }

      return { success: true, profile: bootRes.profile };
    } catch (error) {
      console.error('Login Error:', error);
      return { success: false, error: mapAuthErrorMessage(error) };
    }
  };

  // --- RESEND VERIFICATION EMAIL ---
  const resendVerificationEmail = async (email, password) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      return {
        success: false,
        error: 'Enter your registered email and password to resend verification.',
      };
    }

    try {
      const result = await signInWithEmailAndPassword(auth, cleanEmail, password);
      await result.user.reload();
      const liveUser = auth.currentUser || result.user;

      if (liveUser.emailVerified) {
        await bootstrapServerProfile(liveUser, {});
        return {
          success: true,
          alreadyVerified: true,
          message: 'Your email is already verified! Signing you in...',
        };
      }

      await sendEmailVerification(liveUser);
      await signOut(auth);
      return {
        success: true,
        alreadyVerified: false,
        message: 'Fresh verification link sent! Check your inbox and spam folder.',
      };
    } catch (error) {
      await signOut(auth).catch(() => {});
      return { success: false, error: mapAuthErrorMessage(error) };
    }
  };

  // --- MANUAL EMAIL REGISTRATION (WITH VERIFICATION & EXAMINER ID GENERATION) ---
  const registerWithEmail = async (email, password, name, college, rollNo, role) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(name || '').trim().slice(0, 100);
    const cleanCollege = String(college || '').trim().slice(0, 120);
    const cleanRoll = String(rollNo || '').trim().toUpperCase().slice(0, 40);
    const safeRole = role === 'examiner' ? 'examiner' : 'student';

    try {
      if (cleanEmail.endsWith('@examitop.in')) {
        return {
          success: false,
          error: 'Registration failed: This email domain is restricted. Please use a valid personal email.',
        };
      }

      if (safeRole === 'student' && cleanRoll.length < 2) {
        return {
          success: false,
          error: 'Roll Number / Student ID is required (at least 2 characters).',
        };
      }

      const pwdCheck = evaluatePasswordPolicy(password);
      if (!pwdCheck.ok) {
        return {
          success: false,
          error: pwdCheck.error,
        };
      }

      pendingBootstrapMetaRef.current = { intendedRole: safeRole };
      const result = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      const user = result.user;

      if (cleanName) {
        await updateProfile(user, { displayName: cleanName }).catch(() => {});
      }

      await sendEmailVerification(user);

      // Exact single-key blacklist check + initial locked profile (collision-safe ID verified on first login)
      const safeEmailKey = cleanEmail.replace(/\./g, ',');
      let hasClaimedBefore = false;
      try {
        const emailCheckSnap = await get(ref(database, `claimed_free_tokens/${safeEmailKey}`));
        hasClaimedBefore = emailCheckSnap.exists();
      } catch {
        hasClaimedBefore = false;
      }

      const initialQuota = hasClaimedBefore ? 0 : 3;
      const profileRecord = {
        name: cleanName,
        legalName: cleanName,
        email: cleanEmail,
        uid: user.uid,
        role: safeRole,
        college: cleanCollege,
        rollNo: safeRole === 'student' ? cleanRoll || 'N/A' : cleanRoll,
        profileLocked: true,
        available_quota: initialQuota,
        free_tokens: initialQuota,
        premium_tokens: 0,
        is_unlimited: false,
        isBlocked: false,
        createdAt: new Date().toISOString(),
      };

      if (safeRole === 'examiner') {
        profileRecord.examinerId = createBrowserExaminerCode();
      }

      await set(ref(database, `users/${user.uid}`), profileRecord);
      await signOut(auth);
      return { success: true };
    } catch (error) {
      await signOut(auth).catch(() => {});
      console.error('Registration Error:', error);
      return { success: false, error: mapAuthErrorMessage(error) };
    } finally {
      pendingBootstrapMetaRef.current = null;
    }
  };

  // --- ONBOARDING SERVER LOCK ---
  const lockUserProfile = async (legalName, identifier) => {
    const liveUser = auth.currentUser;
    if (!liveUser) {
      return { success: false, error: 'Session expired. Please sign in again.' };
    }
    return bootstrapServerProfile(liveUser, {
      action: 'lock_profile',
      forceRefreshToken: true,
      legalName,
      identifier,
    });
  };

  // --- AUTHORITATIVE ACCOUNT SELF-DELETION ---
  const deleteMyAccount = async () => {
    const liveUser = auth.currentUser;
    if (!liveUser) {
      return { success: false, error: 'Please sign in again before deleting your account.' };
    }
    try {
      const idToken = await liveUser.getIdToken(true);
      const res = await fetch('/api/auth/bootstrap', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ action: 'delete_account' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        return {
          success: false,
          error: data?.message || 'Failed to delete account. Please re-login first.',
        };
      }
      clearLocalAuthState();
      broadcastAuthChange('AUTH_LOGOUT', null, 'account_deleted');
      await signOut(auth).catch(() => {});
      router.push('/');
      return { success: true };
    } catch (err) {
      return { success: false, error: err?.message || 'Account deletion failed.' };
    }
  };

  // --- FORGOT PASSWORD ---
  const resetPassword = async (email) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    try {
      if (typeof window !== 'undefined' && window.location?.origin) {
        try {
          await sendPasswordResetEmail(auth, cleanEmail, {
            url: `${window.location.origin}/reset-password`,
            handleCodeInApp: true,
          });
          return { success: true };
        } catch (actionErr) {
          if (
            actionErr?.code === 'auth/unauthorized-continue-uri' ||
            actionErr?.code === 'auth/invalid-continue-uri'
          ) {
            await sendPasswordResetEmail(auth, cleanEmail);
            return { success: true };
          }
          throw actionErr;
        }
      }
      await sendPasswordResetEmail(auth, cleanEmail);
      return { success: true };
    } catch (error) {
      return { success: false, error: mapAuthErrorMessage(error) };
    }
  };

  const verifyResetCode = async (oobCode) => {
    const cleanCode = String(oobCode || '').trim();
    if (!cleanCode) {
      return { success: false, error: 'Missing password reset code.' };
    }
    try {
      const email = await verifyPasswordResetCode(auth, cleanCode);
      return { success: true, email };
    } catch (error) {
      return { success: false, error: mapAuthErrorMessage(error) };
    }
  };

  const completePasswordReset = async (oobCode, newPassword) => {
    const cleanCode = String(oobCode || '').trim();
    if (!cleanCode) {
      return { success: false, error: 'Missing password reset code.' };
    }
    const pwdCheck = evaluatePasswordPolicy(newPassword);
    if (!pwdCheck.ok) {
      return { success: false, error: pwdCheck.error };
    }
    try {
      await confirmPasswordReset(auth, cleanCode, newPassword);
      return { success: true };
    } catch (error) {
      return { success: false, error: mapAuthErrorMessage(error) };
    }
  };

  const loginAsGuest = () => {
    clearLocalAuthState();
    broadcastAuthChange('AUTH_LOGOUT', null, 'guest_session');
    setCurrentUser({
      uid: 'guest_' + Date.now(),
      displayName: 'Guest User',
      email: 'guest@examitop.local',
      profileLocked: true,
    });
    setUserRole('guest');
    setTimeout(() => router.push('/student'), 300);
  };

  const logout = async () => {
    clearLocalAuthState();
    broadcastAuthChange('AUTH_LOGOUT', null, 'explicit_logout');
    if (userRoleRef.current !== 'guest') await signOut(auth);
    router.push('/');
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        userRole,
        loading,
        isRevalidating,
        loginWithGoogle,
        loginWithEmail,
        resendVerificationEmail,
        registerWithEmail,
        lockUserProfile,
        deleteMyAccount,
        resetPassword,
        verifyResetCode,
        completePasswordReset,
        loginAsGuest,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
