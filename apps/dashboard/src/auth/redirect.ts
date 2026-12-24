/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

/** Only same-origin absolute paths are valid post-login destinations (prevents open redirects). */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (next.startsWith("/login") || next.startsWith("/register") || next.startsWith("/auth/"))
    return "/";
  return next;
}

export function loginUrl(from: string): string {
  const next = safeNext(from);
  return next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`;
}
