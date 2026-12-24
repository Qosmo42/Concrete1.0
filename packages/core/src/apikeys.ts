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
import { isPermission } from "@openmodmail/permissions";
import { type Actor, authorize } from "./actor";
import { audit } from "./audit";
import { AppError, notFound } from "./errors";

const hash = (raw: string) => createHash("sha256").update(raw).digest("hex");

/** Returns the plaintext key exactly once. Only a SHA-256 hash is stored (keys are high-entropy). */
export async function createApiKey(actor: Actor, input: { name: string; scopes: string[] }) {
  authorize(actor, "integrations.manage");
  const scopes = [...new Set(input.scopes)];
  if (scopes.length === 0 || scopes.some((s) => !isPermission(s)))
    throw new AppError("bad_request", "Invalid scopes");
  if (actor.kind !== "system" && scopes.some((s) => !actor.permissions.includes(s)))
    throw new AppError("forbidden", "You cannot grant scopes you do not hold");
  const prefix = randomBytes(4).toString("hex");
  const secret = randomBytes(24).toString("base64url");
  const raw = `omk_${prefix}_${secret}`;
  const key = await prisma.apiKey.create({
    data: {
      workspaceId: actor.workspaceId,
      name: input.name.trim().slice(0, 60),
      prefix,
      keyHash: hash(raw),
      scopes,
      createdById: actor.userId,
    },
    select: { id: true, name: true, prefix: true, scopes: true, createdAt: true },
  });
  await audit(actor, "apikey.created", key.id, { name: key.name });
  return { ...key, key: raw };
}

export async function listApiKeys(actor: Actor) {
  authorize(actor, "integrations.manage");
  return prisma.apiKey.findMany({
    where: { workspaceId: actor.workspaceId, revokedAt: null },
    select: { id: true, name: true, prefix: true, scopes: true, lastUsedAt: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function revokeApiKey(actor: Actor, id: string) {
  authorize(actor, "integrations.manage");
  const res = await prisma.apiKey.updateMany({
    where: { id, workspaceId: actor.workspaceId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (res.count === 0) throw notFound("API key");
  await audit(actor, "apikey.revoked", id);
}

export async function actorFromApiKey(raw: string): Promise<Actor | null> {
  if (!raw.startsWith("omk_")) return null;
  const key = await prisma.apiKey.findUnique({ where: { keyHash: hash(raw) } });
  if (!key || key.revokedAt) return null;
  // Record usage at most once a minute: a write on every request would put the hottest path
  // of an integration straight onto the database for a purely informational field.
  if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > 60_000) {
    void prisma.apiKey
      .update({ where: { id: key.id }, data: { lastUsedAt: new Date() } })
      .catch(() => undefined);
  }
  return {
    kind: "apiKey",
    workspaceId: key.workspaceId,
    permissions: key.scopes,
    name: key.name,
    apiKeyId: key.id,
  };
}
