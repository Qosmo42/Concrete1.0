
import "server-only";

import { cookies } from "next/headers";
import { connection } from "next/server";

import {
  createSessionToken,
  verifySessionToken,
  SESSION_COOKIE,
  SESSION_DURATION,
  type UserRole,
} from "@/lib/session-token";

export async function createSession(
  userId: string,
  role: UserRole
) {
  const token = await createSessionToken({
    userId,
    role,
  });

  const cookieStore = await cookies();

  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DURATION,
  });
}

export async function getSession() {
  await connection();

  const cookieStore = await cookies();

  const token = cookieStore.get(
    SESSION_COOKIE
  )?.value;

  if (!token) {
    return null;
  }

  return verifySessionToken(token);
}

export async function deleteSession() {
  const cookieStore = await cookies();

  cookieStore.delete(SESSION_COOKIE);
}
