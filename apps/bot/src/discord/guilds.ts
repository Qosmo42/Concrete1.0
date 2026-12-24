/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { prisma } from "@openmodmail/database";
import { ChannelType, type Client, type Guild } from "discord.js";
import { parseRoleMapEnv, parseSnowflake } from "../logic/envSetup";
import { log } from "../log";
import type { BotContext } from "./context";

export async function setIntegrationStatus(
  workspaceId: string,
  status: "CONNECTED" | "ERROR",
  lastError: string | null,
): Promise<void> {
  await prisma.integration.upsert({
    where: { workspaceId_type: { workspaceId, type: "discord" } },
    update: { status, lastError },
    create: { workspaceId, type: "discord", status, lastError },
  });
}

/**
 * Optional .env defaults for the Discord channel setup:
 *   DISCORD_TICKET_CATEGORY_ID  category that new ticket channels are created in
 *   DISCORD_ROLE_MAP            "<discordRoleId>:ADMIN,<discordRoleId>:STAFF" (OWNER, ADMIN, STAFF, VIEWER)
 * They only fill in what the dashboard has not set, so dashboard changes are never overwritten.
 */
async function applyEnvSetup(ctx: BotContext, guild: Guild): Promise<void> {
  const categoryId = parseSnowflake(process.env.DISCORD_TICKET_CATEGORY_ID);
  const roleMap = parseRoleMapEnv(process.env.DISCORD_ROLE_MAP);
  if (!categoryId && roleMap.length === 0) return;
  const link = await prisma.guildLink.findUniqueOrThrow({ where: { guildId: guild.id } });
  const data: { ticketCategoryId?: string; roleMappings?: Record<string, string> } = {};

  if (categoryId && !link.ticketCategoryId) {
    const ch = guild.channels.cache.get(categoryId);
    if (ch?.type === ChannelType.GuildCategory) data.ticketCategoryId = categoryId;
    else if (!ch) log.info(`DISCORD_TICKET_CATEGORY_ID is not a channel in ${guild.name}; skipped`);
    else log.warn(`DISCORD_TICKET_CATEGORY_ID in ${guild.name} is not a category; skipped`);
  }

  const existing = link.roleMappings;
  const empty =
    !existing || typeof existing !== "object" || Object.keys(existing as object).length === 0;
  if (roleMap.length > 0 && empty) {
    const roles = await prisma.role.findMany({
      where: { workspaceId: ctx.workspaceId, systemKey: { not: null } },
      select: { id: true, systemKey: true },
    });
    const mapping: Record<string, string> = {};
    for (const e of roleMap) {
      const role = roles.find((r) => r.systemKey === e.key);
      if (role && guild.roles.cache.has(e.discordRoleId)) mapping[e.discordRoleId] = role.id;
    }
    if (Object.keys(mapping).length > 0) data.roleMappings = mapping;
  }

  if (Object.keys(data).length > 0) {
    await prisma.guildLink.update({ where: { guildId: guild.id }, data });
    log.info(`applied .env Discord setup to ${guild.name}`);
  }
}

export async function syncGuild(ctx: BotContext, guild: Guild): Promise<void> {
  try {
    await prisma.guildLink.upsert({
      where: { guildId: guild.id },
      update: { guildName: guild.name },
      create: { workspaceId: ctx.workspaceId, guildId: guild.id, guildName: guild.name },
    });
    await applyEnvSetup(ctx, guild);
    await setIntegrationStatus(ctx.workspaceId, "CONNECTED", null);
  } catch (e) {
    log.error(`failed to sync guild ${guild.id}`, e);
    await setIntegrationStatus(
      ctx.workspaceId,
      "ERROR",
      e instanceof Error ? e.message.slice(0, 500) : "sync failed",
    ).catch(() => undefined);
  }
}

export async function syncAllGuilds(ctx: BotContext, client: Client<true>): Promise<void> {
  for (const guild of client.guilds.cache.values()) await syncGuild(ctx, guild);
}
