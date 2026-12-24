/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { prisma } from "@openmodmail/database";

/**
 * ticketId -> Discord channel id. `ticket.deleted` fires after the row is gone, so the bot
 * remembers channels itself. (Core change request: include discordChannelId in that event.)
 */
const channels = new Map<string, string>();

export const rememberChannel = (ticketId: string, channelId: string): void =>
  void channels.set(ticketId, channelId);
export const forgetChannel = (ticketId: string): string | undefined => {
  const id = channels.get(ticketId);
  channels.delete(ticketId);
  return id;
};

export async function loadChannelCache(): Promise<void> {
  const rows = await prisma.ticket.findMany({
    where: { discordChannelId: { not: null } },
    select: { id: true, discordChannelId: true },
  });
  for (const r of rows) if (r.discordChannelId) channels.set(r.id, r.discordChannelId);
}
