import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { fetchMyStaffProfile } from '../services/cms';
import type { StaffRole, StaffUser } from '../types';
import { BOOTSTRAP_ADMIN_EMAIL } from '../utils/sanitize';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  staffProfile: StaffUser | null;
  role: StaffRole | null;
  isAdmin: boolean;
  isEditor: boolean;
  authError: string;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshRole: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [staffProfile, setStaffProfile] = useState<StaffUser | null>(null);
  const [role, setRole] = useState<StaffRole | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');

  const resolveStaffRole = useCallback(async (firebaseUser: User | null) => {
    if (!firebaseUser) {
      setStaffProfile(null);
      setRole(null);
      return;
    }

    const email = (firebaseUser.email || '').toLowerCase();
    const isVerified = firebaseUser.emailVerified === true;

    if (isVerified && email === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
      setRole('admin');
      const profile = await fetchMyStaffProfile(firebaseUser.uid);
      setStaffProfile(
        profile || {
          id: firebaseUser.uid,
          uid: firebaseUser.uid,
          email: firebaseUser.email || BOOTSTRAP_ADMIN_EMAIL,
          displayName: firebaseUser.displayName || 'Prem Editor Admin',
          role: 'admin',
          active: true,
        }
      );
      return;
    }

    if (isVerified) {
      const profile = await fetchMyStaffProfile(firebaseUser.uid);
      setStaffProfile(profile);
      if (profile && profile.active) {
        setRole(profile.role);
      } else {
        setRole(null);
      }
    } else {
      setStaffProfile(null);
      setRole(null);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      await resolveStaffRole(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, [resolveStaffRole]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      setAuthError(msg.includes('popup-closed-by-user') ? 'Sign-in popup was closed before completing.' : msg);
      throw err;
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError('');
    await signOut(auth);
  }, []);

  const refreshRole = useCallback(async () => {
    await resolveStaffRole(auth.currentUser);
  }, [resolveStaffRole]);

  const isAdmin = role === 'admin';
  const isEditor = role === 'admin' || role === 'editor';

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        staffProfile,
        role,
        isAdmin,
        isEditor,
        authError,
        signInWithGoogle,
        signOutUser,
        refreshRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
