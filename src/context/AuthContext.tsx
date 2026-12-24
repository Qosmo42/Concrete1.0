import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api } from '../services/api';
import { User } from '../types';
import {
  STORAGE_KEYS,
  DashboardPrefs,
  clearAuthStorage,
  getRawToken,
  getStorageItem,
  setStorageItem,
} from '../utils/storage';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  theme: 'light' | 'dark';
  prefs: DashboardPrefs;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: { full_name: string; email: string; password: string; phone?: string }) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  toggleTheme: () => void;
  updatePrefs: (next: Partial<DashboardPrefs>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getRawToken());
  const [user, setUser] = useState<User | null>(() => getStorageItem<User | null>(STORAGE_KEYS.USER, null));
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(getRawToken()));
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = getStorageItem<string>(STORAGE_KEYS.THEME, 'light');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [prefs, setPrefs] = useState<DashboardPrefs>(() =>
    getStorageItem<DashboardPrefs>(STORAGE_KEYS.DASHBOARD_PREFS, {
      compactTables: false,
      defaultIntake: 'Fall 2026',
    })
  );

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    setStorageItem(STORAGE_KEYS.THEME, theme);
  }, [theme]);

  const refreshUser = useCallback(async () => {
    const currentToken = getRawToken();
    if (!currentToken) {
      setUser(null);
      setToken(null);
      setIsLoading(false);
      return;
    }
    try {
      const { data } = await api.get<User>('/auth/me');
      setUser(data);
      setToken(currentToken);
      setStorageItem(STORAGE_KEYS.USER, data);
      setStorageItem(STORAGE_KEYS.ROLE, data.role);
    } catch {
      clearAuthStorage();
      setUser(null);
      setToken(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string): Promise<User> => {
    const { data } = await api.post<{ token: string; user: User }>('/auth/login', { email, password });
    setStorageItem(STORAGE_KEYS.TOKEN, data.token);
    setStorageItem(STORAGE_KEYS.USER, data.user);
    setStorageItem(STORAGE_KEYS.ROLE, data.user.role);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const register = async (payload: { full_name: string; email: string; password: string; phone?: string }): Promise<User> => {
    const { data } = await api.post<{ token: string; user: User }>('/auth/register', payload);
    setStorageItem(STORAGE_KEYS.TOKEN, data.token);
    setStorageItem(STORAGE_KEYS.USER, data.user);
    setStorageItem(STORAGE_KEYS.ROLE, data.user.role);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const logout = () => {
    clearAuthStorage();
    setToken(null);
    setUser(null);
  };

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  const updatePrefs = (next: Partial<DashboardPrefs>) => {
    setPrefs((prev) => {
      const merged = { ...prev, ...next };
      setStorageItem(STORAGE_KEYS.DASHBOARD_PREFS, merged);
      return merged;
    });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        theme,
        prefs,
        login,
        register,
        logout,
        refreshUser,
        toggleTheme,
        updatePrefs,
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
