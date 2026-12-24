/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { api, setCsrfToken } from "./client";
import type { AuthConfig, Me, SessionInfo, UserPreferences } from "./types";

const pub = { protectedRequest: false } as const;

export const getAuthConfig = () => api<AuthConfig>("/auth/config", pub);

/** Current session. Callers decide what a 401 means, so this never redirects. */
export async function getMe(): Promise<Me> {
  const me = await api<Me>("/auth/me", pub);
  setCsrfToken(me.csrfToken);
  return me;
}

export async function login(body: { email: string; password: string }): Promise<Me> {
  const me = await api<Me>("/auth/login", { ...pub, method: "POST", body });
  setCsrfToken(me.csrfToken);
  return me;
}

export async function register(body: {
  email: string;
  password: string;
  displayName: string;
}): Promise<Me> {
  const me = await api<Me>("/auth/register", { ...pub, method: "POST", body });
  setCsrfToken(me.csrfToken);
  return me;
}

export async function logout(): Promise<void> {
  await api<{ ok: true }>("/auth/logout", { method: "POST" });
  setCsrfToken(null);
}

export const forgotPassword = (email: string) =>
  api<{ ok: true }>("/auth/forgot-password", { ...pub, method: "POST", body: { email } });
export const resetPassword = (token: string, password: string) =>
  api<{ ok: true }>("/auth/reset-password", { ...pub, method: "POST", body: { token, password } });

export const updatePreferences = (prefs: UserPreferences) =>
  api<Me>("/auth/preferences", { method: "PATCH", body: prefs });
export const updateProfile = (displayName: string, alias: string | null) =>
  api<Me>("/auth/profile", { method: "PATCH", body: { displayName, alias } });
export const unlinkDiscord = () => api<Me>("/auth/discord", { method: "DELETE" });
export const changePassword = (currentPassword: string, newPassword: string) =>
  api<{ ok: true }>("/auth/password", { method: "POST", body: { currentPassword, newPassword } });
export const listSessions = () => api<SessionInfo[]>("/auth/sessions");
export const revokeSession = (id: string) =>
  api<{ ok: true }>(`/auth/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });

export const DISCORD_LOGIN_URL = "/api/v1/auth/discord";
