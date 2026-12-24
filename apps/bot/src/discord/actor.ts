/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import type { Actor } from "@openmodmail/core";
import { prisma } from "@openmodmail/database";
import type { GuildMember } from "discord.js";
import { mappedRoleIds, parseRoleMappings, unionPermissions } from "../logic/permissions";

/** Build the Actor for a guild member from GuildLink.roleMappings and the mapped Roles. */
export async function buildActor(member: GuildMember, workspaceId: string): Promise<Actor> {
  const link = await prisma.guildLink.findUnique({ where: { guildId: member.guild.id } });
  const mappings = parseRoleMappings(link?.roleMappings);
  const roleIds = mappedRoleIds(mappings, member.roles.cache.keys());
  const [roles, user] = await Promise.all([
    roleIds.length > 0
      ? prisma.role.findMany({
          where: { id: { in: roleIds }, workspaceId },
          select: { permissions: true },
        })
      : Promise.resolve([]),
    prisma.user.findUnique({ where: { discordId: member.id }, select: { id: true, alias: true } }),
  ]);
  return {
    kind: "discord",
    workspaceId,
    discordId: member.id,
    name: member.displayName,
    permissions: unionPermissions(roles.map((r) => r.permissions)),
    ...(user ? { userId: user.id } : {}),
    ...(user?.alias ? { alias: user.alias } : {}),
  };
}
