import type { ApiResponse, InitialData, PublicConfig } from "@/types/api";
import { devError, devLog, devWarn } from "@/utils/devLogger";
import { ApiError, RawResponseError } from "./errors";
import { unwrapResp, type UnwrapOptions } from "./unwrap";

const defaultPublicConfig: PublicConfig = {
  base_path: "",
  auth_enabled: true,
  challenge_enabled: true,
  android_available: false,
};

export function getInitialData(): InitialData {
  if (typeof window !== "undefined" && window.__INITIAL_DATA__) {
    return window.__INITIAL_DATA__;
  }
  return { config: defaultPublicConfig, user: null };
}

export function getBasePath(): string {
  return getInitialData().config.base_path || "";
}

export function apiUrl(path: string): string {
  return `${getBasePath()}${path}`;
}

export function wsUrl(path: string): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${apiUrl(path)}`;
}

interface RequestOptions extends RequestInit {
  timeoutMs?: number;
  unwrap?: UnwrapOptions;
}

export async function requestApi<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { timeoutMs = 10000, unwrap, headers, signal, ...rest } = options;
  const method = (rest.method ?? "GET").toUpperCase();
  const startAt = performance.now();
  devLog("[api] →", method, path);

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  signal?.addEventListener("abort", onExternalAbort, { once: true });

  const mergedHeaders = new Headers(headers);
  if (!mergedHeaders.has("Accept")) {
    mergedHeaders.set("Accept", "application/json");
  }

  try {
    const response = await fetch(apiUrl(path), {
      credentials: "same-origin",
      headers: mergedHeaders,
      signal: controller.signal,
      ...rest,
    });

    const contentType = response.headers.get("content-type") ?? "";
    const text = await response.text();
    const elapsed = (performance.now() - startAt).toFixed(1);

    if (contentType.includes("text/html") || !contentType.includes("application/json")) {
      devError("[api] ✕", method, path, `${elapsed}ms`, "non-json response");
      throw new RawResponseError(text || `HTTP ${response.status}`);
    }

    let payload: ApiResponse<T>;
    try {
      payload = JSON.parse(text) as ApiResponse<T>;
    } catch {
      throw new RawResponseError(text);
    }

    if (payload.code !== 200) {
      devWarn(
        "[api] ←",
        method,
        path,
        `${elapsed}ms`,
        `code=${payload.code}`,
        payload.message,
      );
    } else {
      devLog("[api] ←", method, path, `${elapsed}ms`);
    }

    return unwrapResp<T>(payload, unwrap);
  } catch (error) {
    if (error instanceof ApiError || error instanceof RawResponseError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === "AbortError") {
      if (signal?.aborted) {
        throw new ApiError(0, "请求已取消");
      }
      throw new ApiError(0, "请求超时，请稍后重试");
    }
    devError("[api] ✕", method, path, error);
    throw new ApiError(0, "网络连接失败，请检查网络");
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", onExternalAbort);
  }
}
