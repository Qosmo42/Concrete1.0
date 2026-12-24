/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { prisma } from "@openmodmail/database";
import { DEFAULT_ROLE_PERMISSIONS, DEFAULT_ROLES } from "@openmodmail/permissions";

export async function createDefaultRoles(workspaceId: string) {
  for (const key of DEFAULT_ROLES) {
    await prisma.role.upsert({
      where: { workspaceId_name: { workspaceId, name: key[0] + key.slice(1).toLowerCase() } },
      update: {},
      create: {
        workspaceId,
        name: key[0] + key.slice(1).toLowerCase(),
        systemKey: key,
        permissions: [...DEFAULT_ROLE_PERMISSIONS[key]],
      },
    });
  }
}

/** The platform is single-workspace by default; the first workspace is created lazily. */
export async function ensureDefaultWorkspace() {
  const existing = await prisma.workspace.findFirst({ orderBy: { createdAt: "asc" } });
  if (existing) return existing;
  const ws = await prisma.workspace.create({ data: { name: "Support", slug: "support" } });
  await createDefaultRoles(ws.id);
  await prisma.category.create({
    data: { workspaceId: ws.id, name: "General", description: "General support" },
  });
  return ws;
}

export async function getWorkspaceSettings(workspaceId: string) {
  const ws = await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
  return ws;
}
