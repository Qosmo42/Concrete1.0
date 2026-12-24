/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { setTicketChannel } from "@openmodmail/core";
import { prisma } from "@openmodmail/database";
import {
  ChannelType,
  type Guild,
  OverwriteType,
  PermissionFlagsBits,
  type TextChannel,
} from "discord.js";
import { closedChannelName, ticketChannelName } from "../logic/channel";
import { parseRoleMappings, staffDiscordRoleIds } from "../logic/permissions";
import { rememberChannel } from "./channelCache";
import type { BotContext } from "./context";

const STAFF_ALLOW = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.AttachFiles,
  PermissionFlagsBits.EmbedLinks,
];

/** Create `modmail-<n>` in the first linked guild that has a ticket category and save it on the ticket. */
export async function createTicketChannel(
  ctx: BotContext,
  ticketId: string,
  number: number,
): Promise<TextChannel | null> {
  const links = await prisma.guildLink.findMany({
    where: { workspaceId: ctx.workspaceId },
    orderBy: { id: "asc" },
  });
  const link =
    links.find((l) => l.ticketCategoryId && ctx.client.guilds.cache.has(l.guildId)) ??
    links.find((l) => ctx.client.guilds.cache.has(l.guildId));
  if (!link) return null;
  const guild = ctx.client.guilds.cache.get(link.guildId);
  const me = guild?.members.me;
  if (!guild || !me) return null;

  const staffRoles = staffDiscordRoleIds(parseRoleMappings(link.roleMappings)).filter((id) =>
    guild.roles.cache.has(id),
  );
  const channel = await guild.channels.create({
    name: ticketChannelName(number),
    type: ChannelType.GuildText,
    ...(link.ticketCategoryId && guild.channels.cache.has(link.ticketCategoryId)
      ? { parent: link.ticketCategoryId }
      : {}),
    permissionOverwrites: [
      { id: guild.id, type: OverwriteType.Role, deny: [PermissionFlagsBits.ViewChannel] },
      {
        id: me.id,
        type: OverwriteType.Member,
        allow: [...STAFF_ALLOW, PermissionFlagsBits.ManageChannels],
      },
      ...staffRoles.map((id) => ({ id, type: OverwriteType.Role, allow: STAFF_ALLOW })),
    ],
  });
  await setTicketChannel(ticketId, guild.id, channel.id);
  rememberChannel(ticketId, channel.id);
  return channel;
}

async function staffRolesFor(guild: Guild): Promise<string[]> {
  const link = await prisma.guildLink.findUnique({ where: { guildId: guild.id } });
  return staffDiscordRoleIds(parseRoleMappings(link?.roleMappings)).filter((id) =>
    guild.roles.cache.has(id),
  );
}

export async function fetchTicketChannel(
  ctx: BotContext,
  channelId: string,
): Promise<TextChannel | null> {
  const ch = await ctx.client.channels.fetch(channelId).catch(() => null);
  return ch && ch.type === ChannelType.GuildText ? ch : null;
}

/** Closed: staff can read but not write, channel renamed. Reopened: restore both. */
export async function setChannelClosed(
  channel: TextChannel,
  number: number,
  closed: boolean,
): Promise<void> {
  for (const roleId of await staffRolesFor(channel.guild)) {
    await channel.permissionOverwrites.edit(roleId, { SendMessages: closed ? false : true });
  }
  await channel.setName(closed ? closedChannelName(number) : ticketChannelName(number));
}
