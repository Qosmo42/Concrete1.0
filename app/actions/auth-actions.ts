// app/actions/auth-actions.ts
"use server";

import { cookies } from "next/headers";
import { ACCESS_COOKIE, REFRESH_COOKIE, USER_COOKIE } from "@/app/utils/config";
import type { TokenResponse } from "@/app/types/auth";
import { redirect } from "next/navigation";

const COOKIE_OPTIONS = {
  path: "/",
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: 60 * 60 * 24 * 7, // 7 days
  httpOnly: true,
};

/**
 * ذخیره توکن‌ها و اطلاعات کاربر در کوکی‌ها (Server Action)
 * این تابع از سمت کلاینت بعد از لاگین موفق صدا زده می‌شود.
 */
export async function saveAuthCookies(tokens: TokenResponse) {
  const cookieStore = await cookies();

  cookieStore.set(ACCESS_COOKIE, tokens.access, COOKIE_OPTIONS);
  cookieStore.set(REFRESH_COOKIE, tokens.refresh, COOKIE_OPTIONS);
  redirect("/dashboard");
}

/**
 * پاک کردن کوکی‌های احراز هویت (Server Action)
 * این تابع هنگام خروج (logout) صدا زده می‌شود.
 */
export async function clearAuthCookies() {
  const cookieStore = await cookies();

  cookieStore.delete(ACCESS_COOKIE);
  cookieStore.delete(REFRESH_COOKIE);
  // cookieStore.delete(USER_COOKIE);

  redirect("/");
}
