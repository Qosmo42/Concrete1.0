/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useCallback, useEffect, useMemo, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getMe,
  login as apiLogin,
  logout as apiLogout,
  register as apiRegister,
} from "../api/auth";
import { isApiError, setCsrfToken, setUnauthorizedHandler } from "../api/client";
import { qk } from "../api/queryKeys";
import type { Me } from "../api/types";
import { AuthContext, type AuthValue } from "./context";
import { allows } from "./permissions";

async function fetchMeOrNull(): Promise<Me | null> {
  try {
    return await getMe();
  } catch (e) {
    if (isApiError(e) && e.status === 401) {
      setCsrfToken(null);
      return null;
    }
    throw e;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: qk.me,
    queryFn: fetchMeOrNull,
    retry: false,
    staleTime: 60_000,
  });

  const setMe = useCallback(
    (me: Me | null) => {
      qc.setQueryData(qk.me, me);
    },
    [qc],
  );

  // A 401 on any protected request means the session is gone: drop it and let <RequireAuth> redirect.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setCsrfToken(null);
      qc.setQueryData(qk.me, null);
    });
    return () => setUnauthorizedHandler(null);
  }, [qc]);

  const value = useMemo<AuthValue>(() => {
    const me = query.data ?? null;
    const permissions = me?.permissions ?? [];
    const status: AuthValue["status"] = query.isPending
      ? "loading"
      : me
        ? "authenticated"
        : "anonymous";
    return {
      status,
      me,
      user: me?.user ?? null,
      workspace: me?.workspace ?? null,
      role: me?.role ?? null,
      permissions,
      hasAccess: Boolean(me?.workspace) && permissions.length > 0,
      can: (p) => allows(permissions, p),
      canAny: (ps) => allows(permissions, ps),
      login: async (email, password) => {
        const m = await apiLogin({ email, password });
        setMe(m);
        return m;
      },
      register: async (input) => {
        const m = await apiRegister(input);
        setMe(m);
        return m;
      },
      logout: async () => {
        try {
          await apiLogout();
        } finally {
          qc.clear();
          qc.setQueryData(qk.me, null);
        }
      },
      setMe,
    };
  }, [query.data, query.isPending, qc, setMe]);

  if (query.isError && !query.data) {
    // The API is unreachable or failing: surface it instead of looping on redirects.
    return (
      <div
        style={{
          display: "grid",
          placeItems: "center",
          minHeight: "100%",
          padding: "2rem",
          textAlign: "center",
        }}
        role="alert"
      >
        <div>
          <h1>Can’t reach the OpenModmail API</h1>
          <p className="text-muted">
            {query.error instanceof Error ? query.error.message : "Unknown error"}
          </p>
          <button type="button" className="link" onClick={() => void query.refetch()}>
            Try again
          </button>
        </div>
      </div>
    );
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
