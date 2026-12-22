import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  baseUrl,
  safeJson,
} from "./app/utils/config";

export async function middleware(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;

  const loginUrl = new URL("/login", request.url);

  if (!token && !refreshToken) {
    return NextResponse.redirect(loginUrl);
  }

  if (!token && refreshToken) {
    try {
      const res = await fetch(`${baseUrl}/auth/token/refresh/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: safeJson(refreshToken),
      });

      if (res.ok) {
        const data = await res.json();
        const response = NextResponse.next();

        response.cookies.set(ACCESS_COOKIE, data.access, {
          httpOnly: true, // ← اگر httpOnly می‌خواهید، true
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          path: "/",
          maxAge: 60 * 60 * 24 * 7,
        });

        if (data.refresh) {
          response.cookies.set(REFRESH_COOKIE, data.refresh, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/",
            maxAge: 60 * 60 * 24 * 7,
          });
        }
        return response;
      } else {
        const response = NextResponse.redirect(loginUrl);
        response.cookies.delete(ACCESS_COOKIE);
        response.cookies.delete(REFRESH_COOKIE);
        return response;
      }
    } catch (error) {
      console.error(error);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard", "/dashboard/:path", "/verify", "/profile"],
};
