/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

/**
 * Typed fetch wrapper for the OpenModmail API (/api/v1).
 * - sends the session cookie (same-origin) and the CSRF header on every non-GET request
 * - turns `{error:{code,message,details}}` responses into `ApiError`
 * - reports 401s on protected requests to a registered handler (the AuthProvider), falling back to a redirect
 */
export const API_BASE = "/api/v1";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}

type QueryValue = string | number | boolean | null | undefined | readonly string[];

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  query?: Record<string, QueryValue>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Set false for public endpoints (login, config...). They never trigger the 401 redirect. Default true. */
  protectedRequest?: boolean;
}

let csrfToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export const setCsrfToken = (token: string | null): void => {
  csrfToken = token;
};
export const getCsrfToken = (): string | null => csrfToken;
/** Register what happens on a 401 for protected requests. Pass null to restore the default redirect. */
export const setUnauthorizedHandler = (fn: (() => void) | null): void => {
  unauthorizedHandler = fn;
};

function redirectToLogin(): void {
  const here = window.location.pathname + window.location.search;
  if (window.location.pathname.startsWith("/login")) return;
  window.location.assign(`/login?next=${encodeURIComponent(here)}`);
}

export function buildQuery(query: RequestOptions["query"]): string {
  if (!query) return "";
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === "") continue;
    sp.set(k, Array.isArray(v) ? v.join(",") : String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

async function parseError(res: Response): Promise<ApiError> {
  try {
    const data: unknown = await res.json();
    if (data && typeof data === "object" && "error" in data) {
      const e = (data as { error: { code?: string; message?: string; details?: unknown } }).error;
      return new ApiError(
        res.status,
        e.code ?? `http_${res.status}`,
        e.message ?? res.statusText,
        e.details,
      );
    }
  } catch {
    /* non-JSON error body */
  }
  return new ApiError(res.status, `http_${res.status}`, res.statusText || "Request failed");
}

async function ensureCsrf(): Promise<void> {
  if (csrfToken) return;
  const res = await fetch(`${API_BASE}/auth/me`, {
    credentials: "same-origin",
    headers: { accept: "application/json" },
  });
  if (res.ok) csrfToken = ((await res.json()) as { csrfToken?: string }).csrfToken ?? null;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const method = opts.method ?? "GET";
  const isProtected = opts.protectedRequest !== false;
  const headers: Record<string, string> = { accept: "application/json", ...opts.headers };
  const isForm = typeof FormData !== "undefined" && opts.body instanceof FormData;

  if (method !== "GET") {
    if (isProtected) {
      try {
        await ensureCsrf();
      } catch {
        /* the request below reports the real failure */
      }
    }
    if (csrfToken) headers["x-csrf-token"] = csrfToken;
  }
  if (opts.body !== undefined && !isForm) headers["content-type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}${buildQuery(opts.query)}`, {
      method,
      headers,
      credentials: "same-origin",
      signal: opts.signal,
      body:
        opts.body === undefined
          ? undefined
          : isForm
            ? (opts.body as FormData)
            : JSON.stringify(opts.body),
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(0, "network_error", "Could not reach the server. Check your connection.");
  }

  if (!res.ok) {
    const err = await parseError(res);
    if (res.status === 401 && isProtected) (unauthorizedHandler ?? redirectToLogin)();
    throw err;
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}
