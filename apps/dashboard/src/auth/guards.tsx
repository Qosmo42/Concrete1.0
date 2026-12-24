/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import type { ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./context";
import { loginUrl } from "./redirect";
import type { Permission } from "./permissions";
import { FullPageSpinner } from "../components/FullPageSpinner";
import { Forbidden, NoAccess } from "../components/AccessStates";

/** Wrap protected routes. Unauthenticated users go to /login?next=<current path> and return after signing in. */
export function RequireAuth({ children }: { children?: ReactNode }) {
  const { status, hasAccess } = useAuth();
  const location = useLocation();
  if (status === "loading") return <FullPageSpinner />;
  if (status === "anonymous")
    return <Navigate to={loginUrl(location.pathname + location.search + location.hash)} replace />;
  if (!hasAccess) return <NoAccess />;
  return <>{children ?? <Outlet />}</>;
}

/** Page-level permission gate. `permission` as an array means "any of". */
export function RequirePermission({
  permission,
  children,
}: {
  permission: Permission | readonly Permission[];
  children?: ReactNode;
}) {
  const { canAny } = useAuth();
  const list = typeof permission === "string" ? [permission] : permission;
  if (!canAny(list)) return <Forbidden />;
  return <>{children ?? <Outlet />}</>;
}

/** Send already-signed-in users away from /login, /register... to `next` (or /). */
export function RedirectIfAuthenticated({ to, children }: { to: string; children: ReactNode }) {
  const { status } = useAuth();
  if (status === "loading") return <FullPageSpinner />;
  if (status === "authenticated") return <Navigate to={to} replace />;
  return <>{children}</>;
}
