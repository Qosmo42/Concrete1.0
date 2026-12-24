/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@openmodmail/database";

export const SESSION_COOKIE = "om_session";
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export async function createSession(
  userId: string,
  ttlDays: number,
  meta: { ip?: string; userAgent?: string },
) {
  const token = randomBytes(32).toString("base64url");
  const csrfToken = randomBytes(24).toString("base64url");
  const session = await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      csrfToken,
      userId,
      ip: meta.ip,
      userAgent: meta.userAgent?.slice(0, 200),
      expiresAt: new Date(Date.now() + ttlDays * 86_400_000),
    },
  });
  return { token, session };
}

/** Returns the live session for a cookie token, or null if unknown, revoked, or expired. */
export async function findSession(token: string) {
  const s = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!s || s.revokedAt || s.expiresAt < new Date() || !s.user.isActive) return null;
  if (Date.now() - s.lastUsedAt.getTime() > 60_000) {
    void prisma.session
      .update({ where: { id: s.id }, data: { lastUsedAt: new Date() } })
      .catch(() => undefined);
    void prisma.user
      .update({ where: { id: s.userId }, data: { lastSeenAt: new Date() } })
      .catch(() => undefined);
  }
  return s;
}

export const revokeSession = (id: string, userId: string) =>
  prisma.session.updateMany({
    where: { id, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });

export const revokeAllSessions = (userId: string, exceptId?: string) =>
  prisma.session.updateMany({
    where: { userId, revokedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) },
    data: { revokedAt: new Date() },
  });
