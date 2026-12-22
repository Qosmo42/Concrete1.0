import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { auth, googleProvider, testFirestoreConnection } from '../lib/firebase';
import { ensureUserProfile } from '../services/firestoreService';
import { UserProfile } from '../types';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  loadingAction: boolean;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (params: {
    displayName: string;
    className?: string;
    email: string;
    password: string;
  }) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setLocalProfile: (updater: (prev: UserProfile | null) => UserProfile | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Địa chỉ email không đúng định dạng.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email hoặc mật khẩu không chính xác.';
    case 'auth/email-already-in-use':
      return 'Email này đã được đăng ký tài khoản.';
    case 'auth/weak-password':
      return 'Mật khẩu quá yếu. Vui lòng nhập ít nhất 6 ký tự.';
    case 'auth/too-many-requests':
      return 'Bạn thao tác quá nhiều lần. Vui lòng thử lại sau ít phút.';
    case 'auth/popup-closed-by-user':
      return 'Cửa sổ đăng nhập Google đã được đóng trước khi hoàn tất.';
    case 'auth/popup-blocked':
      return 'Trình duyệt đã chặn cửa sổ bật lên. Vui lòng cho phép popup rồi thử lại.';
    case 'auth/operation-not-allowed':
      return 'Phương thức Email/Mật khẩu chưa được bật trên Firebase Console. Vui lòng đăng nhập bằng Google hoặc bật Email/Password trong Firebase Authentication.';
    case 'auth/network-request-failed':
      return 'Lỗi kết nối mạng. Vui lòng kiểm tra Internet và thử lại.';
    default:
      return err instanceof Error ? err.message : 'Xác thực thất bại. Vui lòng thử lại.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingAction, setLoadingAction] = useState(false);

  const loadProfileForUser = useCallback(async (user: User, overrides?: { displayName?: string; className?: string }) => {
    try {
      const prof = await ensureUserProfile({
        uid: user.uid,
        email: user.email || '',
        displayName: overrides?.displayName || user.displayName || user.email?.split('@')[0] || 'Học sinh',
        photoURL: user.photoURL || '',
        className: overrides?.className,
        emailVerified: user.emailVerified,
      });
      setProfile(prof);
    } catch (err) {
      console.error('Failed to sync profile:', err);
      // Still expose minimal profile from verified auth token so UI never deadlocks
      setProfile({
        uid: user.uid,
        email: user.email || '',
        displayName: overrides?.displayName || user.displayName || user.email?.split('@')[0] || 'Học sinh',
        role:
          user.emailVerified && user.email?.toLowerCase() === 'lethanhngoc5129@gmail.com'
            ? 'teacher'
            : 'student',
        className: overrides?.className || '',
        photoURL: user.photoURL || '',
        xp: 0,
        streak: 0,
        totalCompleted: 0,
        correctCount: 0,
      });
    }
  }, []);

  useEffect(() => {
    testFirestoreConnection();
    setPersistence(auth, browserLocalPersistence).catch(() => {});

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await loadProfileForUser(user);
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [loadProfileForUser]);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    setLoadingAction(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      await loadProfileForUser(cred.user);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    } finally {
      setLoadingAction(false);
    }
  }, [loadProfileForUser]);

  const registerWithEmail = useCallback(
    async ({
      displayName,
      className,
      email,
      password,
    }: {
      displayName: string;
      className?: string;
      email: string;
      password: string;
    }) => {
      setLoadingAction(true);
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: displayName.trim() });
        await loadProfileForUser(cred.user, { displayName: displayName.trim(), className: className?.trim() });
      } catch (err) {
        throw new Error(mapFirebaseAuthError(err));
      } finally {
        setLoadingAction(false);
      }
    },
    [loadProfileForUser],
  );

  const loginWithGoogle = useCallback(async () => {
    setLoadingAction(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await loadProfileForUser(cred.user);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    } finally {
      setLoadingAction(false);
    }
  }, [loadProfileForUser]);

  const sendResetEmail = useCallback(async (email: string) => {
    setLoadingAction(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    } finally {
      setLoadingAction(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setLoadingAction(true);
    try {
      await signOut(auth);
      setProfile(null);
      setFirebaseUser(null);
    } finally {
      setLoadingAction(false);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (auth.currentUser) {
      await loadProfileForUser(auth.currentUser);
    }
  }, [loadProfileForUser]);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        loadingAction,
        loginWithEmail,
        registerWithEmail,
        loginWithGoogle,
        sendResetEmail,
        logout,
        refreshProfile,
        setLocalProfile: setProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
