/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { type DomainEvent } from "@openmodmail/core";
import { prisma } from "@openmodmail/database";
import { brandEmbed } from "../logic/branding";
import { formatMirrorEmbed, formatNotification, formatTicketOpenedEmbed } from "../logic/format";
import { getBranding, scheduleBranding } from "./branding";
import { wakeDelivery } from "./delivery";
import { log } from "../log";
import type { BotContext } from "./context";
import { forgetChannel, rememberChannel } from "./channelCache";
import { mirrored } from "./dm";
import { createTicketChannel, fetchTicketChannel, setChannelClosed } from "./ticketChannels";

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/** A ticket that is younger than this is still being set up by the DM handler, which creates its channel. */
const NEW_TICKET_GRACE_MS = 30_000;
const BACKFILL_MESSAGES = 10;
const creating = new Map<string, Promise<string | null>>();

/**
 * An open ticket can have no channel (it was opened before a category or the Manage Channels
 * permission was set, or channel creation failed). When its customer writes again, create the
 * channel, post the recent history and continue from there. Concurrent messages share one creation.
 */
function ensureChannel(
  ctx: BotContext,
  t: { id: string; number: number; customerId: string },
): Promise<string | null> {
  const running = creating.get(t.id);
  if (running) return running;
  const job = (async () => {
    const fresh = await prisma.ticket.findUnique({
      where: { id: t.id },
      select: { discordChannelId: true, customer: { select: { username: true } } },
    });
    if (fresh?.discordChannelId) return fresh.discordChannelId;
    const channel = await createTicketChannel(ctx, t.id, t.number);
    if (!channel) return null;
    await channel.send({
      embeds: [formatTicketOpenedEmbed(t.number, fresh?.customer.username ?? "Customer")],
    });
    const history = await prisma.message.findMany({
      where: { ticketId: t.id },
      orderBy: { createdAt: "desc" },
      take: BACKFILL_MESSAGES,
      include: { attachments: true },
    });
    for (const h of history.reverse()) {
      if (!mirrored.add(h.id)) continue;
      await channel.send({
        embeds: [formatMirrorEmbed({ ...h, authorName: h.authorName ?? h.authorUserId })],
        allowedMentions: { parse: [] },
      });
    }
    return channel.id;
  })()
    .catch((e: unknown) => {
      log.error(`could not create channel for ticket ${t.number}`, e);
      return null;
    })
    .finally(() => creating.delete(t.id));
  creating.set(t.id, job);
  return job;
}

async function onMessageCreated(ctx: BotContext, messageId: string): Promise<void> {
  const m = await prisma.message.findUnique({
    where: { id: messageId },
    include: { attachments: true, ticket: true },
  });
  if (!m) return;
  if (m.authorType === "STAFF" && m.source === "DISCORD") return; // already in the channel
  let channelId = m.ticket.discordChannelId;
  if (channelId) rememberChannel(m.ticketId, channelId);
  if (
    !channelId &&
    m.authorType === "CUSTOMER" &&
    m.ticket.status !== "CLOSED" &&
    Date.now() - m.ticket.createdAt.getTime() > NEW_TICKET_GRACE_MS
  )
    channelId = await ensureChannel(ctx, m.ticket);
  if (!channelId) return; // a brand-new ticket: the DM handler creates the channel and posts the first message
  if (!mirrored.add(m.id)) return;
  const channel = await fetchTicketChannel(ctx, channelId);
  if (!channel) return;
  await channel.send({
    embeds: [formatMirrorEmbed({ ...m, authorName: m.authorName ?? m.authorUserId })],
    allowedMentions: { parse: [] },
  });
}

async function onTicketState(ctx: BotContext, ticketId: string, closed: boolean): Promise<void> {
  const t = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: { number: true, discordChannelId: true },
  });
  if (!t?.discordChannelId) return;
  const channel = await fetchTicketChannel(ctx, t.discordChannelId);
  if (channel) await setChannelClosed(channel, t.number, closed);
}

async function onTicketDeleted(
  ctx: BotContext,
  ticketId: string,
  fromEvent: string | undefined,
): Promise<void> {
  const channelId = forgetChannel(ticketId) ?? fromEvent;
  if (!channelId) return;
  const channel = await fetchTicketChannel(ctx, channelId);
  if (channel) await channel.delete("Thread deleted");
}

async function dmUsers(
  ctx: BotContext,
  discordIds: string[],
  title: string,
  body: string,
): Promise<void> {
  for (const id of discordIds) {
    try {
      const user = await ctx.client.users.fetch(id);
      await user.send({
        embeds: [brandEmbed(formatNotification(title, body), getBranding(), { footer: true })],
      });
    } catch {
      // DMs closed or user unknown: best effort.
    }
  }
}

export async function handleEvent(ctx: BotContext, event: DomainEvent): Promise<void> {
  if (event.workspaceId !== ctx.workspaceId) return;
  try {
    switch (event.type) {
      case "message.created": {
        const id = str(event.data.messageId);
        if (id) await onMessageCreated(ctx, id);
        // A staff reply is waiting for delivery: send it now instead of waiting for the next poll.
        if (event.data.authorType !== "CUSTOMER" && event.data.isInternal !== true) wakeDelivery();
        break;
      }
      case "ticket.closed":
        if (event.ticketId) await onTicketState(ctx, event.ticketId, true);
        break;
      case "ticket.updated":
        if (event.ticketId && event.data.change === "reopened")
          await onTicketState(ctx, event.ticketId, false);
        break;
      case "workspace.branding_updated":
        scheduleBranding(ctx);
        break;
      case "ticket.deleted":
        if (event.ticketId)
          await onTicketDeleted(ctx, event.ticketId, str(event.data.discordChannelId));
        break;
      case "notification.created": {
        const ids = Array.isArray(event.data.discordIds)
          ? event.data.discordIds.filter((x): x is string => typeof x === "string")
          : [];
        if (ids.length > 0)
          await dmUsers(
            ctx,
            ids,
            str(event.data.title) ?? "Notification",
            str(event.data.body) ?? "",
          );
        break;
      }
      default:
        break;
    }
  } catch (e) {
    log.error(`event ${event.type} failed`, e);
  }
}
