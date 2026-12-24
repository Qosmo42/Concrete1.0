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
import {
  AppError,
  createDefaultRoles,
  ensureDefaultWorkspace,
  type Actor,
} from "@openmodmail/core";
import { assertPasswordPolicy, burnPasswordCheck, hashPassword, verifyPassword } from "./passwords";

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export async function registerUser(
  input: { email: string; password: string; displayName: string },
  registrationEnabled: boolean,
) {
  const policy = assertPasswordPolicy(input.password);
  if (policy) throw new AppError("bad_request", policy);
  const email = input.email.trim().toLowerCase();
  const passwordHash = await hashPassword(input.password);

  return prisma
    .$transaction(async (tx) => {
      // Serialise first-user bootstrap so two simultaneous registrations cannot both become owner.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(7340211)`;
      const userCount = await tx.user.count();
      if (userCount > 0 && !registrationEnabled)
        throw new AppError("forbidden", "Registration is disabled");
      if (await tx.user.findUnique({ where: { email } }))
        throw new AppError("conflict", "An account with this email already exists");
      const user = await tx.user.create({
        data: { email, passwordHash, displayName: input.displayName.trim().slice(0, 60) },
      });
      if (userCount === 0) {
        const ws =
          (await tx.workspace.findFirst()) ??
          (await tx.workspace.create({ data: { name: "Support", slug: "support" } }));
        return { user, bootstrapWorkspaceId: ws.id };
      }
      return { user, bootstrapWorkspaceId: null };
    })
    .then(async (r) => {
      if (r.bootstrapWorkspaceId) {
        await createDefaultRoles(r.bootstrapWorkspaceId);
        const owner = await prisma.role.findFirstOrThrow({
          where: { workspaceId: r.bootstrapWorkspaceId, systemKey: "OWNER" },
        });
        await prisma.membership.create({
          data: { userId: r.user.id, workspaceId: r.bootstrapWorkspaceId, roleId: owner.id },
        });
        await prisma.category.upsert({
          where: { workspaceId_name: { workspaceId: r.bootstrapWorkspaceId, name: "General" } },
          update: {},
          create: { workspaceId: r.bootstrapWorkspaceId, name: "General" },
        });
      }
      return r.user;
    });
}

export async function loginWithPassword(emailRaw: string, password: string) {
  const email = emailRaw.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  const generic = new AppError("unauthorized", "Invalid email or password");
  if (!user?.passwordHash || !user.isActive) {
    await burnPasswordCheck(password);
    throw generic;
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new AppError("rate_limited", "Too many failed attempts. Try again later.");
  }
  if (!(await verifyPassword(user.passwordHash, password))) {
    const failed = user.failedLogins + 1;
    await prisma.user.update({
      where: { id: user.id },
      data:
        failed >= MAX_FAILED
          ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) }
          : { failedLogins: failed },
    });
    throw generic;
  }
  if (user.failedLogins > 0 || user.lockedUntil) {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLogins: 0, lockedUntil: null },
    });
  }
  return user;
}

export async function changePassword(userId: string, current: string, next: string) {
  const policy = assertPasswordPolicy(next);
  if (policy) throw new AppError("bad_request", policy);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.passwordHash || !(await verifyPassword(user.passwordHash, current)))
    throw new AppError("unauthorized", "Current password is incorrect");
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(next) },
  });
}

const sha = (t: string) => createHash("sha256").update(t).digest("hex");

/** Returns a reset token for the account (or null). The caller must never reveal whether it existed. */
export async function createPasswordReset(emailRaw: string): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { email: emailRaw.trim().toLowerCase() } });
  if (!user || !user.isActive) return null;
  const token = randomBytes(32).toString("base64url");
  await prisma.passwordResetToken.create({
    data: { tokenHash: sha(token), userId: user.id, expiresAt: new Date(Date.now() + 3_600_000) },
  });
  return token;
}

export async function resetPassword(token: string, password: string) {
  const policy = assertPasswordPolicy(password);
  if (policy) throw new AppError("bad_request", policy);
  const row = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha(token) } });
  if (!row || row.usedAt || row.expiresAt < new Date())
    throw new AppError("bad_request", "Reset link is invalid or expired");
  const passwordHash = await hashPassword(password);
  await prisma.$transaction([
    prisma.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    prisma.user.update({
      where: { id: row.userId },
      data: { passwordHash, failedLogins: 0, lockedUntil: null },
    }),
    prisma.session.updateMany({
      where: { userId: row.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
}

/** Resolve the workspace membership for a user into an Actor. */
export async function actorForUser(user: {
  id: string;
  displayName: string;
  alias?: string | null;
}): Promise<{ actor: Actor | null; membership: Awaited<ReturnType<typeof loadMembership>> }> {
  const membership = await loadMembership(user.id);
  if (!membership) return { actor: null, membership: null };
  return {
    membership,
    actor: {
      kind: "user",
      workspaceId: membership.workspaceId,
      permissions: membership.role.permissions,
      name: user.displayName,
      ...(user.alias ? { alias: user.alias } : {}),
      userId: user.id,
    },
  };
}

function loadMembership(userId: string) {
  return prisma.membership.findFirst({
    where: { userId },
    orderBy: { createdAt: "asc" },
    include: {
      role: true,
      workspace: { select: { id: true, name: true, slug: true, branding: true } },
      team: { select: { id: true, name: true } },
    },
  });
}

type DiscordProfile = {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
};
const discordAvatar = (d: DiscordProfile) =>
  d.avatar ? `https://cdn.discordapp.com/avatars/${d.id}/${d.avatar}.png` : null;

/**
 * Sign in (or create an account) by Discord id only. We never match on email: addresses here are
 * unverified, so linking by email would let someone pre-register a victim's address and inherit their account.
 */
export async function upsertDiscordUser(d: DiscordProfile) {
  const avatarUrl = discordAvatar(d);
  const existing = await prisma.user.findUnique({ where: { discordId: d.id } });
  if (existing)
    return prisma.user.update({
      where: { id: existing.id },
      data: { avatarUrl, discordUsername: d.username },
    });
  const first = (await prisma.user.count()) === 0;
  const user = await prisma.user.create({
    data: {
      discordId: d.id,
      displayName: d.global_name ?? d.username,
      discordUsername: d.username,
      avatarUrl,
    },
  });
  if (first) {
    const ws = await ensureDefaultWorkspace();
    const owner = await prisma.role.findFirstOrThrow({
      where: { workspaceId: ws.id, systemKey: "OWNER" },
    });
    await prisma.membership.create({
      data: { userId: user.id, workspaceId: ws.id, roleId: owner.id },
    });
  }
  return user;
}

/** Unlink Discord. Refused when it is the only way to sign in, so the account is never locked out. */
export async function unlinkDiscord(userId: string) {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!u.passwordHash)
    throw new AppError(
      "bad_request",
      "Set a password before unlinking Discord (it is your only sign-in)",
    );
  await prisma.user.update({
    where: { id: userId },
    data: { discordId: null, discordUsername: null },
  });
}

/** Explicitly link Discord to the account that is currently signed in. */
export async function linkDiscord(userId: string, d: DiscordProfile) {
  const taken = await prisma.user.findUnique({ where: { discordId: d.id } });
  if (taken && taken.id !== userId)
    throw new AppError("conflict", "This Discord account is linked to another user");
  await prisma.user.update({
    where: { id: userId },
    data: { discordId: d.id, discordUsername: d.username, avatarUrl: discordAvatar(d) },
  });
}
