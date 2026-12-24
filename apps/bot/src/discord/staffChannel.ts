/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { findTicketByChannel, postStaffMessage } from "@openmodmail/core";
import type { Message } from "discord.js";
import { log } from "../log";
import { buildActor } from "./actor";
import type { BotContext } from "./context";
import { friendlyError } from "./errors";

/** A guild message inside a ticket channel is a staff reply. Returns false if it is not a ticket channel. */
export async function handleStaffMessage(ctx: BotContext, message: Message): Promise<boolean> {
  const ticket = await findTicketByChannel(message.channelId);
  if (!ticket || !message.member) return false;
  const attachments = [...message.attachments.values()].map((a) => ({
    url: a.url,
    filename: a.name,
    contentType: a.contentType,
    size: a.size,
  }));
  if (!message.content.trim() && attachments.length === 0) return true;
  try {
    const actor = await buildActor(message.member, ctx.workspaceId);
    await postStaffMessage(actor, ticket.id, {
      content: message.content,
      source: "DISCORD",
      idempotencyKey: `discord:${message.id}`,
      attachments,
    });
  } catch (e) {
    await message.react("❌").catch(() => undefined);
    const notice = await message
      .reply({ content: friendlyError(e), allowedMentions: { repliedUser: false } })
      .catch(() => null);
    if (notice) setTimeout(() => void notice.delete().catch(() => undefined), 10_000);
    log.warn(`staff reply rejected in ticket ${ticket.number}`);
  }
  return true;
}
