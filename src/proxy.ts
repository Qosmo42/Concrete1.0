
import { NextRequest, NextResponse } from "next/server";

import {
  SESSION_COOKIE,
  verifySessionToken,
  type UserRole,
} from "@/lib/session-token";

import { getDashboardPath } from "@/lib/auth-redirect";

function getRequiredRole(
  pathname: string
): UserRole | null {
  if (
    pathname === "/account" ||
    pathname.startsWith("/account/")
  ) {
    return "BUYER";
  }

  if (
    pathname === "/vendor" ||
    pathname.startsWith("/vendor/")
  ) {
    return "VENDOR";
  }

  if (
    pathname === "/admin" ||
    pathname.startsWith("/admin/")
  ) {
    return "ADMIN";
  }

  return null;
}

export async function proxy(
  request: NextRequest
) {
  const pathname = request.nextUrl.pathname;

  const requiredRole = getRequiredRole(pathname);

  if (!requiredRole) {
    return NextResponse.next();
  }

  const token = request.cookies.get(
    SESSION_COOKIE
  )?.value;

  const session = token
    ? await verifySessionToken(token)
    : null;

  if (!session) {
    const loginUrl = new URL(
      "/login",
      request.url
    );

    loginUrl.searchParams.set(
      "next",
      pathname + request.nextUrl.search
    );

    const response =
      NextResponse.redirect(loginUrl);

    if (token) {
      response.cookies.delete(SESSION_COOKIE);
    }

    return response;
  }

  if (session.role !== requiredRole) {
    return NextResponse.redirect(
      new URL(
        getDashboardPath(session.role),
        request.url
      )
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/account/:path*",
    "/vendor/:path*",
    "/admin/:path*",
  ],
};
