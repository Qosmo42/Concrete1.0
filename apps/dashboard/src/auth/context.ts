/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { createContext, useContext } from "react";
import type { Permission } from "@openmodmail/permissions";
import type { Me, RoleRef, SessionUser, WorkspaceInfo } from "../api/types";

export interface AuthValue {
  status: "loading" | "authenticated" | "anonymous";
  me: Me | null;
  user: SessionUser | null;
  workspace: WorkspaceInfo | null;
  role: RoleRef | null;
  permissions: readonly Permission[];
  /** Signed in AND granted workspace access (a role with a workspace). */
  hasAccess: boolean;
  can: (permission: Permission) => boolean;
  canAny: (permissions: readonly Permission[]) => boolean;
  login: (email: string, password: string) => Promise<Me>;
  register: (input: { email: string; password: string; displayName: string }) => Promise<Me>;
  logout: () => Promise<void>;
  setMe: (me: Me | null) => void;
}

export const AuthContext = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error("useAuth must be used inside <AuthProvider>");
  return v;
}
