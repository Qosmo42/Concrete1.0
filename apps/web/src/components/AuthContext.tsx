'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { getSupabaseClient, isSupabaseConfigured, type UserProfile, type UserRole } from '@/lib/supabase';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  cloudEnabled: boolean;
  signInWithPassword: (email: string, password: string) => Promise<{ error?: string }>;
  signUpWithPassword: (email: string, password: string, displayName: string) => Promise<{ error?: string; needsConfirm?: boolean }>;
  signInWithMagicLink: (email: string) => Promise<{ error?: string }>;
  signInWithGoogle: () => Promise<{ error?: string }>;
  signInDemo: (role: UserRole, displayName?: string) => void;
  signOut: () => Promise<void>;
}

const DEMO_USER_STORAGE_KEY = 'hkbarbell_demo_user_v1';

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const cloudEnabled = isSupabaseConfigured();

  useEffect(() => {
    const supabase = getSupabaseClient();

    if (!supabase) {
      // Load local demo session if present
      try {
        const raw = localStorage.getItem(DEMO_USER_STORAGE_KEY);
        if (raw) setUser(JSON.parse(raw) as UserProfile);
      } catch {
        // ignore
      }
      setLoading(false);
      return;
    }

    let active = true;

    const loadProfile = async (uid: string, email: string, fallbackName?: string) => {
      const { data } = await supabase
        .from('profiles')
        .select('id, email, display_name, role, preferred_unit, preferred_locale')
        .eq('id', uid)
        .maybeSingle();

      if (!active) return;

      const resolvedName = fallbackName || email.split('@')[0];

      if (data) {
        setUser({
          id: data.id,
          email: data.email || email,
          display_name: data.display_name || resolvedName,
          role: (data.role as UserRole) || 'member',
          preferred_unit: data.preferred_unit,
          preferred_locale: data.preferred_locale,
        });
      } else {
        setUser({
          id: uid,
          email,
          display_name: resolvedName,
          role: 'member',
        });
      }
    };

    const extractName = (meta?: Record<string, unknown>) => {
      if (!meta) return undefined;
      const val = meta.display_name || meta.full_name || meta.name;
      return typeof val === 'string' && val.trim() ? val.trim() : undefined;
    };

    supabase.auth.getSession().then(({ data }) => {
      const sessionUser = data.session?.user;
      if (sessionUser && sessionUser.email) {
        loadProfile(sessionUser.id, sessionUser.email, extractName(sessionUser.user_metadata)).finally(() => {
          if (active) setLoading(false);
        });
      } else {
        if (active) setLoading(false);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const sessionUser = session?.user;
      if (sessionUser && sessionUser.email) {
        loadProfile(sessionUser.id, sessionUser.email, extractName(sessionUser.user_metadata));
      } else {
        setUser(null);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const signInWithPassword = async (email: string, password: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { error: '尚未設定 Supabase 環境變數，請使用下方 Demo 模式體驗。' };
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return error ? { error: error.message } : {};
  };

  const signUpWithPassword = async (email: string, password: string, displayName: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { error: '尚未設定 Supabase 環境變數，請使用下方 Demo 模式體驗。' };
    }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { display_name: displayName || email.split('@')[0] },
      },
    });
    if (error) return { error: error.message };
    return { needsConfirm: !data.session };
  };

  const signInWithMagicLink = async (email: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { error: '尚未設定 Supabase 環境變數，請使用下方 Demo 模式體驗。' };
    }
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
      },
    });
    return error ? { error: error.message } : {};
  };

  const signInWithGoogle = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { error: '尚未設定 Supabase 環境變數，請使用下方 Demo 模式體驗。' };
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    return error ? { error: error.message } : {};
  };

  const signInDemo = (role: UserRole, displayName?: string) => {
    const demo: UserProfile = {
      id: role === 'admin' ? 'demo-admin-001' : 'demo-member-001',
      email: role === 'admin' ? 'admin@hkbarbell.hk' : 'lifter@hkbarbell.hk',
      display_name: displayName || (role === 'admin' ? 'HKBarbell 審核員' : 'Alex (83kg)'),
      role,
    };
    setUser(demo);
    try {
      localStorage.setItem(DEMO_USER_STORAGE_KEY, JSON.stringify(demo));
    } catch {
      // ignore
    }
  };

  const signOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    try {
      localStorage.removeItem(DEMO_USER_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        cloudEnabled,
        signInWithPassword,
        signUpWithPassword,
        signInWithMagicLink,
        signInWithGoogle,
        signInDemo,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
