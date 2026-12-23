"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  api,
  clearTokens,
  getAccessToken,
  getRefreshToken,
  setTokens,
  subscribeAuthFailure,
} from "@/lib/api";
import type { AuthResponse, User, UserRole } from "@/types/api";

interface RegisterInput {
  name: string;
  email: string;
  password: string;
  role: Extract<UserRole, "CUSTOMER" | "SELLER">;
}

interface UpdateProfileInput {
  name?: string;
  avatarUrl?: string | null;
  shippingAddress?: string | null;
}

interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (input: RegisterInput) => Promise<User>;
  logout: () => Promise<void>;
  updateProfile: (input: UpdateProfileInput) => Promise<User>;
  changePassword: (input: ChangePasswordInput) => Promise<User>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const hasToken = Boolean(getAccessToken() || getRefreshToken());
    if (!hasToken) {
      setUser(null);
      setIsLoading(false);
      return;
    }
    try {
      const profile = await api.get<User>("/auth/me");
      setUser(profile);
    } catch {
      clearTokens();
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    return subscribeAuthFailure(() => {
      setUser(null);
    });
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post<AuthResponse>(
      "/auth/login",
      { email, password },
      { skipAuth: true }
    );
    setTokens(res.accessToken, res.refreshToken);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    const res = await api.post<AuthResponse>("/auth/register", input, {
      skipAuth: true,
    });
    setTokens(res.accessToken, res.refreshToken);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = getRefreshToken();
    try {
      if (refreshToken) {
        await api.post("/auth/logout", { refreshToken }, { skipAuth: true });
      }
    } catch {
      // Clear local session regardless of network failure
    } finally {
      clearTokens();
      setUser(null);
    }
  }, []);

  const updateProfile = useCallback(async (input: UpdateProfileInput) => {
    const updated = await api.patch<User>("/auth/me", input);
    setUser(updated);
    return updated;
  }, []);

  const changePassword = useCallback(async (input: ChangePasswordInput) => {
    const res = await api.post<AuthResponse>("/auth/change-password", input);
    setTokens(res.accessToken, res.refreshToken);
    setUser(res.user);
    return res.user;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: Boolean(user),
        login,
        register,
        logout,
        updateProfile,
        changePassword,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
