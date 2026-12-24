/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { Prisma, prisma, type MessageSource } from "@openmodmail/database";
import { type Actor, authorize, systemActor } from "./actor";
import { AppError, notFound } from "./errors";
import { emitEvent } from "./events";
import { createTicket, recordTicketEvent } from "./tickets";
import { notifyUsers, usersWithPermission } from "./notifications";

export interface AttachmentInput {
  filename: string;
  url: string;
  contentType?: string | null;
  size?: number | null;
}

const messageInclude = {
  attachments: true,
  authorUser: { select: { id: true, displayName: true, avatarUrl: true } },
  authorCustomer: { select: { id: true, username: true, avatarUrl: true } },
} satisfies Prisma.MessageInclude;

export type MessageWithRelations = Prisma.MessageGetPayload<{ include: typeof messageInclude }>;

function isUniqueViolation(e: unknown, field: string): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError &&
    e.code === "P2002" &&
    JSON.stringify(e.meta?.target ?? "").includes(field)
  );
}

async function publishMessage(m: MessageWithRelations, workspaceId: string) {
  await emitEvent({
    type: "message.created",
    workspaceId,
    ticketId: m.ticketId,
    data: {
      messageId: m.id,
      authorType: m.authorType,
      source: m.source,
      isInternal: m.isInternal,
      content: m.content,
    },
  });
}

/**
 * The single entry point for staff/API messages. Every interface (dashboard, API, Discord staff
 * channel, integrations) calls this so there is exactly one history per ticket.
 *
 * - Internal notes are never marked deliverable, so they can never reach the Discord user.
 * - `idempotencyKey` makes retries safe: replaying the same key returns the original message.
 */
export async function postStaffMessage(
  actor: Actor,
  ticketId: string,
  input: {
    content: string;
    internal?: boolean;
    source: MessageSource;
    idempotencyKey?: string;
    attachments?: AttachmentInput[];
  },
): Promise<{ message: MessageWithRelations; duplicate: boolean }> {
  const internal = input.internal === true;
  authorize(actor, internal ? "tickets.note" : "tickets.reply");
  const content = input.content.trim();
  if (!content && !input.attachments?.length) throw new AppError("bad_request", "Message is empty");
  if (content.length > 4000) throw new AppError("bad_request", "Message is too long (max 4000)");

  const ticket = await prisma.ticket.findFirst({
    where: { id: ticketId, workspaceId: actor.workspaceId },
  });
  if (!ticket) throw notFound("Thread");
  if (ticket.status === "CLOSED" && !internal)
    throw new AppError("conflict", "Thread is closed. Reopen it before replying.");

  // Scope client-provided keys to the workspace + actor so keys can't collide across tenants.
  const key = input.idempotencyKey
    ? `${input.source.toLowerCase()}:${actor.workspaceId}:${actor.apiKeyId ?? actor.userId ?? actor.discordId ?? "x"}:${input.idempotencyKey}`
    : null;
  if (key) {
    const existing = await prisma.message.findUnique({
      where: { idempotencyKey: key },
      include: messageInclude,
    });
    if (existing) return { message: existing, duplicate: true };
  }

  try {
    const message = await prisma.$transaction(async (tx) => {
      const m = await tx.message.create({
        data: {
          ticketId,
          authorType: actor.kind === "apiKey" ? "API_CLIENT" : "STAFF",
          authorUserId: actor.userId ?? null,
          authorApiKeyId: actor.apiKeyId ?? null,
          authorName: actor.name,
          publicName: actor.alias ?? actor.name,
          content,
          source: input.source,
          isInternal: internal,
          deliveryStatus: internal ? "NOT_APPLICABLE" : "PENDING",
          nextAttemptAt: internal ? null : new Date(),
          idempotencyKey: key,
          attachments: { create: (input.attachments ?? []).slice(0, 10) },
        },
        include: messageInclude,
      });
      const ticketData: Prisma.TicketUpdateInput = { lastMessageAt: m.createdAt };
      if (!internal) {
        if (!ticket.firstResponseAt) ticketData.firstResponseAt = m.createdAt;
        if (ticket.status === "OPEN" || ticket.status === "PENDING")
          ticketData.status = "WAITING_FOR_USER";
      }
      await tx.ticket.update({ where: { id: ticketId }, data: ticketData });
      if (internal) await recordTicketEvent(ticketId, actor, "note_added", {}, tx);
      return m;
    });
    await publishMessage(message, actor.workspaceId);
    return { message, duplicate: false };
  } catch (e) {
    if (key && isUniqueViolation(e, "idempotencyKey")) {
      const existing = await prisma.message.findUniqueOrThrow({
        where: { idempotencyKey: key },
        include: messageInclude,
      });
      return { message: existing, duplicate: true };
    }
    throw e;
  }
}

/** Customer message arriving from Discord DM. Finds or opens the customer's active ticket. */
export async function receiveCustomerMessage(input: {
  workspaceId: string;
  customerId: string;
  content: string;
  idempotencyKey: string; // e.g. "discord:<discord message id>"
  attachments?: AttachmentInput[];
  ticketId?: string;
  categoryId?: string | null;
  subject?: string;
}): Promise<{
  ticketId: string;
  message: MessageWithRelations;
  ticketCreated: boolean;
  duplicate: boolean;
}> {
  const { workspaceId } = input;
  const existing = await prisma.message.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
    include: messageInclude,
  });
  if (existing)
    return {
      ticketId: existing.ticketId,
      message: existing,
      ticketCreated: false,
      duplicate: true,
    };

  const customer = await prisma.customer.findFirst({
    where: { id: input.customerId, workspaceId },
  });
  if (!customer) throw notFound("Customer");
  if (customer.blocked) throw new AppError("forbidden", "Customer is blocked");

  let ticket = input.ticketId
    ? await prisma.ticket.findFirst({
        where: { id: input.ticketId, workspaceId, customerId: customer.id },
      })
    : await prisma.ticket.findFirst({
        where: { workspaceId, customerId: customer.id, status: { not: "CLOSED" } },
        orderBy: { createdAt: "desc" },
      });
  let ticketCreated = false;
  if (!ticket || ticket.status === "CLOSED") {
    ticket = await createTicket(workspaceId, {
      customerId: customer.id,
      categoryId: input.categoryId,
      subject: input.subject ?? (input.content.trim().slice(0, 80) || "New conversation"),
    });
    ticketCreated = true;
  }
  const ticketId = ticket.id;
  const reopen =
    ticket.status === "RESOLVED" ||
    ticket.status === "WAITING_FOR_USER" ||
    ticket.status === "PENDING";

  try {
    const message = await prisma.$transaction(async (tx) => {
      const m = await tx.message.create({
        data: {
          ticketId,
          authorType: "CUSTOMER",
          authorCustomerId: customer.id,
          authorName: customer.username,
          content: input.content.trim().slice(0, 4000),
          source: "DISCORD",
          idempotencyKey: input.idempotencyKey,
          attachments: { create: (input.attachments ?? []).slice(0, 10) },
        },
        include: messageInclude,
      });
      await tx.ticket.update({
        where: { id: ticketId },
        data: { lastMessageAt: m.createdAt, ...(reopen ? { status: "OPEN", closedAt: null } : {}) },
      });
      if (reopen)
        await recordTicketEvent(ticketId, systemActor(workspaceId), "customer_replied", {}, tx);
      return m;
    });
    await publishMessage(message, workspaceId);
    if (!ticketCreated) {
      const t = await prisma.ticket.findUniqueOrThrow({ where: { id: ticketId } });
      const targets = t.assigneeId
        ? [t.assigneeId]
        : await usersWithPermission(workspaceId, "tickets.reply");
      await notifyUsers(workspaceId, targets, {
        type: "message.created",
        title: `New reply on #${t.number}`,
        body: message.content.slice(0, 140),
        data: { ticketId },
        dedupeKey: `msg:${message.id}`,
      });
    }
    return { ticketId, message, ticketCreated, duplicate: false };
  } catch (e) {
    if (isUniqueViolation(e, "idempotencyKey")) {
      const dup = await prisma.message.findUniqueOrThrow({
        where: { idempotencyKey: input.idempotencyKey },
        include: messageInclude,
      });
      return { ticketId: dup.ticketId, message: dup, ticketCreated: false, duplicate: true };
    }
    throw e;
  }
}

/** System notices (e.g. "your thread was closed"), optionally delivered to the customer. */
export async function postSystemMessage(
  workspaceId: string,
  ticketId: string,
  content: string,
  deliver: boolean,
) {
  const m = await prisma.message.create({
    data: {
      ticketId,
      authorType: "SYSTEM",
      authorName: "System",
      content,
      source: "SYSTEM",
      deliveryStatus: deliver ? "PENDING" : "NOT_APPLICABLE",
      nextAttemptAt: deliver ? new Date() : null,
    },
    include: messageInclude,
  });
  await publishMessage(m, workspaceId);
  return m;
}

export async function listMessages(
  actor: Actor,
  ticketId: string,
  opts: { before?: string; limit?: number } = {},
) {
  authorize(actor, "tickets.read");
  const t = await prisma.ticket.findFirst({
    where: { id: ticketId, workspaceId: actor.workspaceId },
    select: { id: true },
  });
  if (!t) throw notFound("Thread");
  const limit = Math.min(200, Math.max(1, opts.limit ?? 100));
  const rows = await prisma.message.findMany({
    where: { ticketId },
    orderBy: { createdAt: "desc" },
    take: limit,
    ...(opts.before ? { cursor: { id: opts.before }, skip: 1 } : {}),
    include: messageInclude,
  });
  return rows.reverse();
}
