// app/lib/api.ts
import { baseUrl, safeJson } from "../utils/config";
import { ACCESS_COOKIE, REFRESH_COOKIE } from "../utils/config";

export class ApiError extends Error {
  status: number;
  data: unknown;
  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
    this.name = "ApiError";
  }
}

interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  token?: string;
  isRetry?: boolean;
}

/**
 * خواندن توکن از کوکی — فقط در کلاینت.
 * در سرور، توکن را از cookies() بگیرید و به عنوان token پاس بدهید.
 */
function getClientTokens(): { access: string | null; refresh: string | null } {
  if (typeof window === "undefined") {
    return { access: null, refresh: null };
  }
  const get = (name: string) => {
    const match = document.cookie.match(new RegExp("(^| )" + name + "=([^;]+)"));
    return match ? decodeURIComponent(match[2]) : null;
  };
  return { access: get(ACCESS_COOKIE), refresh: get(REFRESH_COOKIE) };
}

export async function apiFetch<T>(
  path: string,
  { body, token, headers, isRetry, ...rest }: RequestOptions = {},
): Promise<T> {
  const isFormData = body instanceof FormData;

  // تعیین توکن: اول از آرگومان، بعد از کوکی کلاینت
  let finalToken = token;
  let refreshToken: string | null = null;

  if (!finalToken) {
    const clientTokens = getClientTokens();
    finalToken = clientTokens.access ?? undefined;
    refreshToken = clientTokens.refresh;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...rest,
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(finalToken ? { Authorization: `Bearer ${finalToken}` } : {}),
      ...headers,
    },
    body: body
      ? isFormData
        ? (body as FormData)
        : JSON.stringify(body)
      : undefined,
  });

  const text = await res.text();
  const data = text ? safeJson(text) : null;

  // ─── مدیریت 401 ───
  if (res.status === 401 && !isRetry) {
    if (!refreshToken) {
      const clientTokens = getClientTokens();
      refreshToken = clientTokens.refresh;
    }

    if (refreshToken) {
      try {
        const refreshRes = await fetch(`${baseUrl}/auth/token/refresh/`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh: refreshToken }),
        });

        if (refreshRes.ok) {
          const refreshData = await refreshRes.json();

          // ذخیره توکن جدید در کوکی — فقط در کلاینت
          if (typeof window !== "undefined") {
            const opts = "path=/; max-age=604800; SameSite=Lax";
            document.cookie = `${ACCESS_COOKIE}=${encodeURIComponent(refreshData.access)}; ${opts}`;
            if (refreshData.refresh) {
              document.cookie = `${REFRESH_COOKIE}=${encodeURIComponent(refreshData.refresh)}; ${opts}`;
            }
          }
          // در سرور، توکن جدید را نمی‌توانیم ست کنیم (Next.js Server Component اجازه نمی‌دهد).
          // برای سرور، منطق رفرش باید در middleware.ts باشد (که هست).

          return apiFetch<T>(path, {
            body,
            headers,
            ...rest,
            token: refreshData.access,
            isRetry: true,
          });
        }
      } catch (err) {
        console.error("Refresh token failed:", err);
      }
    }

    throw new ApiError(401, "Unauthorized — please log in again", data);
  }

  if (!res.ok) {
    const msg =
      (data && (data.detail || data.message)) ||
      `خطا در ارتباط با سرور (${res.status})`;
    throw new ApiError(res.status, msg, data);
  }

  return data as T;
}