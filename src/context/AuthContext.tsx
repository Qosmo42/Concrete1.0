import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  isSupabaseConfigured,
  MAX_UPLOAD_MB,
  supabase,
  supabaseConfigError,
} from '../lib/supabase';
import {
  fetchProfile,
  signInWithEmail,
  signInWithGoogle,
  signOut,
  signUpWithEmail,
} from '../services/authService';
import type { AppConfigInfo, UserProfile } from '../types';

export interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  config: AppConfigInfo;
  configError: string | null;
  refreshUser: () => Promise<void>;
  login: (email: string, password: string) => Promise<UserProfile>;
  loginWithGoogle: () => Promise<void>;
  register: (
    displayName: string,
    email: string,
    password: string
  ) => Promise<{ user: UserProfile | null; needsEmailConfirmation: boolean }>;
  logout: () => Promise<void>;
  setUser: (user: UserProfile | null) => void;
  applyTheme: (theme: 'light' | 'dark' | 'system') => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function setHtmlTheme(theme: 'light' | 'dark' | 'system'): void {
  const root = document.documentElement;
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const useDark = theme === 'dark' || (theme === 'system' && prefersDark);
  root.classList.toggle('dark', useDark);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  const config: AppConfigInfo = {
    maxUploadMb: MAX_UPLOAD_MB,
    storageMode: 'supabase',
    aiConfigured: isSupabaseConfigured,
  };

  const applyTheme = useCallback((theme: 'light' | 'dark' | 'system') => {
    try {
      localStorage.setItem('bv_theme', theme);
    } catch {
      // ignore storage errors
    }
    setHtmlTheme(theme);
  }, []);

  const setUser = useCallback(
    (next: UserProfile | null) => {
      setUserState(next);
      if (next?.preferences?.theme) {
        applyTheme(next.preferences.theme);
      }
    },
    [applyTheme]
  );

  const refreshUser = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      setUserState(null);
      return;
    }
    try {
      const profile = await fetchProfile(data.user);
      setUser(profile);
    } catch {
      setUserState(null);
    }
  }, [setUser]);

  useEffect(() => {
    let savedTheme: 'light' | 'dark' | 'system' = 'light';
    try {
      const stored = localStorage.getItem('bv_theme');
      if (stored === 'dark' || stored === 'light' || stored === 'system') {
        savedTheme = stored;
      }
    } catch {
      // ignore
    }
    setHtmlTheme(savedTheme);

    const client = supabase;
    if (!client) {
      setLoading(false);
      return;
    }

    let active = true;

    const loadInitial = async () => {
      try {
        const { data } = await client.auth.getSession();
        if (!active) return;
        if (data.session?.user) {
          const profile = await fetchProfile(data.session.user);
          if (active) setUser(profile);
        } else {
          if (active) setUserState(null);
        }
      } catch {
        if (active) setUserState(null);
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadInitial();

    const { data: listener } = client.auth.onAuthStateChange(async (event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT' || !session?.user) {
        setUserState(null);
        return;
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        try {
          const profile = await fetchProfile(session.user);
          if (active) setUser(profile);
        } catch {
          // keep current session state if transient profile error
        }
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [setUser]);

  const login = useCallback(
    async (email: string, password: string): Promise<UserProfile> => {
      const profile = await signInWithEmail(email, password);
      setUser(profile);
      return profile;
    },
    [setUser]
  );

  const loginWithGoogle = useCallback(async () => {
    await signInWithGoogle();
  }, []);

  const register = useCallback(
    async (displayName: string, email: string, password: string) => {
      const res = await signUpWithEmail(displayName, email, password);
      if (res.user) setUser(res.user);
      return res;
    },
    [setUser]
  );

  const logout = useCallback(async () => {
    try {
      await signOut();
    } finally {
      setUserState(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        config,
        configError: supabaseConfigError,
        refreshUser,
        login,
        loginWithGoogle,
        register,
        logout,
        setUser,
        applyTheme,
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
