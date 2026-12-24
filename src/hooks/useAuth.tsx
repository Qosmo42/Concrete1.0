import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { Profile, UserRole } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { DEFAULT_ROLE_PERMISSIONS } from '../lib/permissions';

interface AuthContextType {
  user: Profile | null;
  loading: boolean;
  error: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, name: string, role: UserRole) => Promise<void>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  hasPermission: (permission: string) => boolean;
  hasAnyPermission: (permissions: string[]) => boolean;
  hasAllPermissions: (permissions: string[]) => boolean;
  isDemo: boolean;
  switchDemoUser: (role: UserRole) => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

// Demo profiles for when Supabase is not configured
const DEMO_PROFILES: Record<UserRole, Profile> = {
  super_admin: {
    id: 'demo-sa-1', user_id: 'demo-sa-1', full_name: 'Abebe Kebede', email: 'admin@alischool.et',
    phone: '+251911234567', role: 'super_admin', is_active: true,
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z',
  },
  school_admin: {
    id: 'demo-admin-1', user_id: 'demo-admin-1', full_name: 'Tigist Haile', email: 'admin2@alischool.et',
    phone: '+251911234568', role: 'school_admin', is_active: true,
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z',
  },
  teacher: {
    id: 'demo-teacher-1', user_id: 'demo-teacher-1', full_name: 'Dawit Mekonnen', email: 'teacher@alischool.et',
    phone: '+251911234569', role: 'teacher', is_active: true,
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z',
  },
  student: {
    id: 'demo-student-1', user_id: 'demo-student-1', full_name: 'Ahmed Mohammed', email: 'student@alischool.et',
    phone: '+251911234570', role: 'student', is_active: true,
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z',
  },
  guardian: {
    id: 'demo-guardian-1', user_id: 'demo-guardian-1', full_name: 'Fatima Ali', email: 'parent@alischool.et',
    phone: '+251911234571', role: 'guardian', is_active: true,
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z',
  },
  registrar: {
    id: 'demo-registrar-1', user_id: 'demo-registrar-1', full_name: 'Meron Tesfaye', email: 'registrar@alischool.et',
    phone: '+251911234572', role: 'registrar', is_active: true,
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z',
  },
  accountant: {
    id: 'demo-accountant-1', user_id: 'demo-accountant-1', full_name: 'Yonas Bekele', email: 'accountant@alischool.et',
    phone: '+251911234573', role: 'accountant', is_active: true,
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z',
  },
  academic_coordinator: {
    id: 'demo-coord-1', user_id: 'demo-coord-1', full_name: 'Sara Girma', email: 'coordinator@alischool.et',
    phone: '+251911234574', role: 'academic_coordinator', is_active: true,
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z',
  },
  department_head: {
    id: 'demo-head-1', user_id: 'demo-head-1', full_name: 'Henok Assefa', email: 'head@alischool.et',
    phone: '+251911234575', role: 'department_head', is_active: true,
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z',
  },
  librarian: {
    id: 'demo-lib-1', user_id: 'demo-lib-1', full_name: 'Hanna Worku', email: 'librarian@alischool.et',
    phone: '+251911234576', role: 'librarian', is_active: true,
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z',
  },
  staff: {
    id: 'demo-staff-1', user_id: 'demo-staff-1', full_name: 'Bereket Tadesse', email: 'staff@alischool.et',
    phone: '+251911234577', role: 'staff', is_active: true,
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z',
  },
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isDemo, setIsDemo] = useState(!isSupabaseConfigured());

  useEffect(() => {
    checkSession();
  }, []);

  const checkSession = async () => {
    try {
      if (isSupabaseConfigured()) {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          await loadProfile(session.user.id);
        }
      } else {
        // Demo mode - check localStorage
        const saved = localStorage.getItem('ali_school_user');
        if (saved) {
          setUser(JSON.parse(saved));
        }
      }
    } catch (err) {
      console.error('Session check error:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadProfile = async (userId: string) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('user_id', userId)
      .single();
    
    if (error) {
      console.error('Profile load error:', error);
      return;
    }
    if (data) {
      setUser(data as Profile);
    }
  };

  const signIn = async (email: string, password: string) => {
    setError(null);
    try {
      if (isSupabaseConfigured()) {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        if (data.user) {
          await loadProfile(data.user.id);
        }
      } else {
        // Demo mode
        await new Promise((r) => setTimeout(r, 800));
        const demoUser = Object.values(DEMO_PROFILES).find((p) => p.email === email);
        if (demoUser) {
          setUser(demoUser);
          localStorage.setItem('ali_school_user', JSON.stringify(demoUser));
        } else {
          // Default to super_admin for demo
          setUser(DEMO_PROFILES.super_admin);
          localStorage.setItem('ali_school_user', JSON.stringify(DEMO_PROFILES.super_admin));
        }
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Sign in failed';
      setError(message);
      throw err;
    }
  };

  const signUp = async (email: string, password: string, name: string, role: UserRole) => {
    setError(null);
    try {
      if (isSupabaseConfigured()) {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        if (data.user) {
          const { error: profileError } = await supabase.from('profiles').insert({
            user_id: data.user.id,
            full_name: name,
            email,
            role,
            is_active: true,
          });
          if (profileError) throw profileError;
          await loadProfile(data.user.id);
        }
      } else {
        await new Promise((r) => setTimeout(r, 800));
        const newProfile: Profile = {
          id: `demo-${Date.now()}`,
          user_id: `demo-${Date.now()}`,
          full_name: name,
          email,
          role,
          is_active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        setUser(newProfile);
        localStorage.setItem('ali_school_user', JSON.stringify(newProfile));
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Sign up failed';
      setError(message);
      throw err;
    }
  };

  const signOut = async () => {
    try {
      if (isSupabaseConfigured()) {
        await supabase.auth.signOut();
      }
      setUser(null);
      localStorage.removeItem('ali_school_user');
    } catch (err) {
      console.error('Sign out error:', err);
    }
  };

  const resetPassword = async (email: string) => {
    setError(null);
    try {
      if (isSupabaseConfigured()) {
        const { error } = await supabase.auth.resetPasswordForEmail(email);
        if (error) throw error;
      } else {
        await new Promise((r) => setTimeout(r, 500));
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Password reset failed';
      setError(message);
      throw err;
    }
  };

  const switchDemoUser = useCallback((role: UserRole) => {
    const profile = DEMO_PROFILES[role];
    setUser(profile);
    localStorage.setItem('ali_school_user', JSON.stringify(profile));
  }, []);

  const hasPermission = useCallback((permission: string): boolean => {
    if (!user) return false;
    const rolePerms = DEFAULT_ROLE_PERMISSIONS[user.role];
    return rolePerms?.includes(permission) ?? false;
  }, [user]);

  const hasAnyPermission = useCallback((permissions: string[]): boolean => {
    return permissions.some((p) => hasPermission(p));
  }, [hasPermission]);

  const hasAllPermissions = useCallback((permissions: string[]): boolean => {
    return permissions.every((p) => hasPermission(p));
  }, [hasPermission]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        error,
        signIn,
        signUp,
        signOut,
        resetPassword,
        hasPermission,
        hasAnyPermission,
        hasAllPermissions,
        isDemo,
        switchDemoUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
