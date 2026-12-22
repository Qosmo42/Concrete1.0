import type { SessionUser } from "@/types/api";
import { apiUrl, requestApi } from "./client";

export const authAPI = {
  getMe: () =>
    requestApi<SessionUser | null>("/api/auth/me", { unwrap: { auth: false } }),
  logout: () => requestApi<undefined>("/api/auth/logout", { method: "POST" }),
  oidcLoginUrl: (next = "/receive") => {
    const query = next ? `?next=${encodeURIComponent(next)}` : "";
    return apiUrl(`/api/auth/oidc/login${query}`);
  },
};
