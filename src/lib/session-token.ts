
import "server-only";

import { SignJWT, jwtVerify } from "jose";

export type UserRole =
  | "BUYER"
  | "VENDOR"
  | "ADMIN";

export type SessionPayload = {
  userId: string;
  role: UserRole;
};

export const SESSION_COOKIE = "campusmart_session";

export const SESSION_DURATION =
  60 * 60 * 24 * 7;

function getSecretKey() {
  const secret = process.env.AUTH_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error(
      "AUTH_SECRET must contain at least 32 characters"
    );
  }

  return new TextEncoder().encode(secret);
}

export async function createSessionToken(
  payload: SessionPayload
): Promise<string> {
  return new SignJWT({
    userId: payload.userId,
    role: payload.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setIssuer("campusmart")
    .setAudience("campusmart")
    .setExpirationTime("7d")
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(
      token,
      getSecretKey(),
      {
        algorithms: ["HS256"],
        issuer: "campusmart",
        audience: "campusmart",
      }
    );

    if (
      typeof payload.userId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        payload.userId
      )
    ) {
      return null;
    }

    if (
      payload.role !== "BUYER" &&
      payload.role !== "VENDOR" &&
      payload.role !== "ADMIN"
    ) {
      return null;
    }

    return {
      userId: payload.userId,
      role: payload.role,
    };
  } catch {
    return null;
  }
}
