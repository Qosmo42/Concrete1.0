/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { receiveCustomerMessage, upsertCustomer } from "@openmodmail/core";
import { prisma } from "@openmodmail/database";
import {
  ActionRowBuilder,
  type DMChannel,
  type Message,
  StringSelectMenuBuilder,
} from "discord.js";
import { brandEmbed } from "../logic/branding";
import {
  buildSelectOptions,
  buildSubject,
  encodeCustomId,
  type FormField,
  formAnswerFields,
} from "../logic/categories";
import { SeenSet } from "../logic/dedupe";
import {
  COLORS,
  formatAcknowledgement,
  formatMirrorEmbed,
  formatTicketOpenedEmbed,
} from "../logic/format";
import { PendingStore, type PendingMessage } from "../logic/pending";
import { log } from "../log";
import { getBranding } from "./branding";
import type { BotContext } from "./context";
import { createTicketChannel } from "./ticketChannels";

/** Message ids already posted into staff channels, shared with the event mirror. */
export const mirrored = new SeenSet();

/** First messages waiting for the customer to pick a category. */
export const pendingStore = new PendingStore();

export interface TicketUser {
  userId: string;
  username: string;
  avatarUrl: string | null;
}

export interface OpenOptions {
  category?: { id: string; name: string };
  formFields?: FormField[];
  answers?: Record<string, string>;
}

/**
 * Create (or append to) the customer's ticket from one or more buffered messages. All state changes go
 * through core's receiveCustomerMessage; only Ticket.formData is written directly.
 */
export async function openTicket(
  ctx: BotContext,
  user: TicketUser,
  messages: PendingMessage[],
  opts: OpenOptions = {},
  dm?: DMChannel,
): Promise<void> {
  const [first, ...rest] = messages;
  if (!first) return;
  const customer = await upsertCustomer(ctx.workspaceId, {
    discordId: user.userId,
    username: user.username,
    avatarUrl: user.avatarUrl,
  });
  const result = await receiveCustomerMessage({
    workspaceId: ctx.workspaceId,
    customerId: customer.id,
    content: first.content.trim() || (first.attachments.length > 0 ? "" : "(empty message)"),
    idempotencyKey: `discord:${first.id}`,
    attachments: first.attachments,
    ...(opts.category
      ? { categoryId: opts.category.id, subject: buildSubject(opts.category.name, first.content) }
      : {}),
  });

  if (!result.duplicate && result.ticketCreated) {
    const answers = opts.answers ?? {};
    if (Object.keys(answers).length > 0)
      await prisma.ticket.update({ where: { id: result.ticketId }, data: { formData: answers } });

    const target =
      dm ??
      (await ctx.client.users
        .fetch(user.userId)
        .then((u) => u.createDM())
        .catch(() => null));
    await target
      ?.send({ embeds: [brandEmbed(formatAcknowledgement(), getBranding(), { footer: true })] })
      .catch((e: unknown) =>
        log.warn(`ack DM failed: ${e instanceof Error ? e.message : "unknown"}`),
      );

    const ticket = await prisma.ticket.findUnique({
      where: { id: result.ticketId },
      select: { number: true },
    });
    const channel = ticket
      ? await createTicketChannel(ctx, result.ticketId, ticket.number).catch((e: unknown) => {
          log.error(`could not create channel for ticket ${ticket.number}`, e);
          return null;
        })
      : null;
    if (channel && ticket) {
      await channel.send({ embeds: [formatTicketOpenedEmbed(ticket.number, customer.username)] });
      if (mirrored.add(result.message.id)) {
        await channel.send({
          embeds: [
            formatMirrorEmbed({
              authorType: result.message.authorType,
              source: result.message.source,
              isInternal: result.message.isInternal,
              authorName: customer.username,
              content: result.message.content,
              attachments: result.message.attachments,
            }),
          ],
        });
      }
      const fields = formAnswerFields(opts.formFields ?? [], answers);
      if (fields.length > 0) {
        await channel.send({
          embeds: [
            {
              color: COLORS.customer,
              title: opts.category ? `Form: ${opts.category.name}` : "Form answers",
              fields,
            },
          ],
        });
      }
    }
  }

  for (const m of rest) {
    await receiveCustomerMessage({
      workspaceId: ctx.workspaceId,
      customerId: customer.id,
      content: m.content.trim() || (m.attachments.length > 0 ? "" : "(empty message)"),
      idempotencyKey: `discord:${m.id}`,
      attachments: m.attachments,
      ticketId: result.ticketId,
    });
  }
}

async function sendCategoryMenu(
  message: Message,
  userId: string,
  options: ReturnType<typeof buildSelectOptions>,
): Promise<boolean> {
  const customId = encodeCustomId("cat", userId);
  if (!customId) return false;
  const menu = new StringSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder("Choose a topic")
    .addOptions(options);
  await (message.channel as DMChannel).send({
    content:
      "Thanks for reaching out! What do you need help with? Pick a topic below and your message will be passed to our team.",
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)],
  });
  return true;
}

export async function handleCustomerDm(ctx: BotContext, message: Message): Promise<void> {
  const user: TicketUser = {
    userId: message.author.id,
    username: message.author.username,
    avatarUrl: message.author.displayAvatarURL(),
  };
  const msg: PendingMessage = {
    id: message.id,
    content: message.content,
    attachments: [...message.attachments.values()].map((a) => ({
      url: a.url,
      filename: a.name,
      contentType: a.contentType,
      size: a.size,
    })),
  };
  const dm = message.channel as DMChannel;

  const open = await prisma.ticket.findFirst({
    where: {
      workspaceId: ctx.workspaceId,
      status: { not: "CLOSED" },
      customer: { discordId: user.userId },
    },
    select: { id: true },
  });
  if (open) {
    await openTicket(ctx, user, [msg], {}, dm);
    return;
  }

  const categories = await prisma.category.findMany({
    where: { workspaceId: ctx.workspaceId },
    orderBy: { name: "asc" },
  });
  if (categories.length === 0) {
    await openTicket(ctx, user, [msg], {}, dm);
    return;
  }
  const [only] = categories;
  if (categories.length === 1 && only) {
    await openTicket(ctx, user, [msg], { category: { id: only.id, name: only.name } }, dm);
    return;
  }

  const state = pendingStore.push(user, msg);
  if (!state) {
    await dm.send(
      "We're receiving a lot of requests right now. Please try again in a few minutes.",
    );
    return;
  }
  if (state.menuSent) return;
  const sent = await sendCategoryMenu(message, user.userId, buildSelectOptions(categories));
  if (sent) state.menuSent = true;
  else {
    pendingStore.delete(user.userId);
    await openTicket(ctx, user, [msg], {}, dm);
  }
}
