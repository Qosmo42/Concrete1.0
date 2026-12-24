/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { Prisma, prisma, type TicketPriority, type TicketStatus } from "@openmodmail/database";
import { type Actor, actorRef, authorize, can, systemActor } from "./actor";
import { AppError, forbidden, notFound } from "./errors";
import { emitEvent } from "./events";
import { notifyUsers, usersWithPermission } from "./notifications";

export interface TicketFilters {
  status?: TicketStatus[];
  priority?: TicketPriority;
  assignee?: string; // user id | "me" | "unassigned"
  teamId?: string;
  categoryId?: string;
  customerId?: string;
  tag?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

const ticketInclude = {
  customer: { select: { id: true, username: true, discordId: true, avatarUrl: true } },
  assignee: { select: { id: true, displayName: true, avatarUrl: true } },
  category: { select: { id: true, name: true } },
  team: { select: { id: true, name: true } },
} satisfies Prisma.TicketInclude;

export async function recordTicketEvent(
  ticketId: string,
  actor: Actor,
  type: string,
  data: Prisma.InputJsonObject = {},
  tx: Prisma.TransactionClient = prisma,
) {
  const { actorType, actorId } = actorRef(actor);
  await tx.ticketEvent.create({ data: { ticketId, actorType, actorId, type, data } });
}

/** Creates a ticket with a per-workspace sequential number, atomically. */
export async function createTicket(
  workspaceId: string,
  input: {
    customerId: string;
    subject: string;
    categoryId?: string | null;
    formData?: Prisma.InputJsonObject;
    guildId?: string | null;
    discordChannelId?: string | null;
    priority?: TicketPriority;
  },
  actor: Actor = systemActor(workspaceId),
) {
  const ticket = await prisma.$transaction(async (tx) => {
    const ws = await tx.workspace.update({
      where: { id: workspaceId },
      data: { ticketCounter: { increment: 1 } },
      select: { ticketCounter: true },
    });
    if (input.categoryId) {
      const cat = await tx.category.findFirst({ where: { id: input.categoryId, workspaceId } });
      if (!cat) throw new AppError("bad_request", "Unknown category");
    }
    const t = await tx.ticket.create({
      data: {
        workspaceId,
        number: ws.ticketCounter,
        customerId: input.customerId,
        subject: input.subject.slice(0, 200),
        categoryId: input.categoryId ?? null,
        formData: input.formData ?? {},
        guildId: input.guildId ?? null,
        discordChannelId: input.discordChannelId ?? null,
        priority: input.priority ?? "NORMAL",
      },
      include: ticketInclude,
    });
    await recordTicketEvent(t.id, actor, "created", {}, tx);
    return t;
  });
  await emitEvent({
    type: "ticket.created",
    workspaceId,
    ticketId: ticket.id,
    data: { number: ticket.number, subject: ticket.subject, customer: ticket.customer.username },
  });
  const staff = await usersWithPermission(workspaceId, "tickets.reply");
  await notifyUsers(workspaceId, staff, {
    type: "ticket.created",
    title: `New thread #${ticket.number}`,
    body: ticket.subject,
    data: { ticketId: ticket.id },
    dedupeKey: `ticket.created:${ticket.id}`,
  });
  return ticket;
}

export async function listTickets(actor: Actor, f: TicketFilters = {}) {
  authorize(actor, "tickets.read");
  const page = Math.max(1, f.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, f.pageSize ?? 25));
  const where: Prisma.TicketWhereInput = {
    workspaceId: actor.workspaceId,
    ...(f.status?.length ? { status: { in: f.status } } : {}),
    ...(f.priority ? { priority: f.priority } : {}),
    ...(f.teamId ? { teamId: f.teamId } : {}),
    ...(f.categoryId ? { categoryId: f.categoryId } : {}),
    ...(f.customerId ? { customerId: f.customerId } : {}),
    ...(f.tag ? { tags: { has: f.tag } } : {}),
    ...(f.assignee === "unassigned"
      ? { assigneeId: null }
      : f.assignee === "me"
        ? { assigneeId: actor.userId ?? "__none__" }
        : f.assignee
          ? { assigneeId: f.assignee }
          : {}),
  };
  if (f.q) {
    const num = /^#?(\d+)$/.exec(f.q.trim());
    where.OR = [
      { subject: { contains: f.q, mode: "insensitive" } },
      { customer: { username: { contains: f.q, mode: "insensitive" } } },
      {
        messages: { some: { isInternal: false, content: { contains: f.q, mode: "insensitive" } } },
      },
      ...(num ? [{ number: Number(num[1]) }] : []),
    ];
  }
  const [rows, total] = await Promise.all([
    prisma.ticket.findMany({
      where,
      orderBy: { lastMessageAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        ...ticketInclude,
        readStates: actor.userId ? { where: { userId: actor.userId } } : false,
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { content: true, authorType: true, isInternal: true },
        },
      },
    }),
    prisma.ticket.count({ where }),
  ]);
  const items = rows.map(({ readStates, messages, ...t }) => {
    const read = readStates?.[0]?.lastReadAt;
    return { ...t, lastMessage: messages[0] ?? null, unread: !read || read < t.lastMessageAt };
  });
  return { items, total, page, pageSize };
}

async function findTicket(actor: Actor, id: string) {
  const t = await prisma.ticket.findFirst({ where: { id, workspaceId: actor.workspaceId } });
  if (!t) throw notFound("Thread");
  return t;
}

export async function getTicket(actor: Actor, id: string) {
  authorize(actor, "tickets.read");
  const t = await prisma.ticket.findFirst({
    where: { id, workspaceId: actor.workspaceId },
    include: ticketInclude,
  });
  if (!t) throw notFound("Thread");
  return t;
}

export async function listTicketEvents(actor: Actor, id: string) {
  authorize(actor, "tickets.read");
  await findTicket(actor, id);
  return prisma.ticketEvent.findMany({ where: { ticketId: id }, orderBy: { createdAt: "asc" } });
}

async function applyUpdate(
  actor: Actor,
  id: string,
  data: Prisma.TicketUpdateInput,
  eventType: string,
  eventData: Prisma.InputJsonObject,
  ws: Record<string, unknown> = {},
) {
  const updated = await prisma.$transaction(async (tx) => {
    const t = await tx.ticket.update({ where: { id }, data, include: ticketInclude });
    await recordTicketEvent(id, actor, eventType, eventData, tx);
    return t;
  });
  await emitEvent({
    type: eventType === "closed" ? "ticket.closed" : "ticket.updated",
    workspaceId: actor.workspaceId,
    ticketId: id,
    data: { change: eventType, ...ws },
  });
  return updated;
}

export async function updateTicket(
  actor: Actor,
  id: string,
  patch: {
    priority?: TicketPriority;
    subject?: string;
    tags?: string[];
    categoryId?: string | null;
    status?: TicketStatus;
  },
) {
  authorize(actor, "tickets.reply");
  const t = await findTicket(actor, id);
  if (patch.status && (patch.status === "CLOSED" || t.status === "CLOSED")) {
    return patch.status === "CLOSED"
      ? closeTicket(actor, id)
      : reopenTicket(actor, id, patch.status);
  }
  if (patch.categoryId) {
    const cat = await prisma.category.findFirst({
      where: { id: patch.categoryId, workspaceId: actor.workspaceId },
    });
    if (!cat) throw new AppError("bad_request", "Unknown category");
  }
  const data: Prisma.TicketUpdateInput = {};
  if (patch.priority) data.priority = patch.priority;
  if (patch.subject) data.subject = patch.subject.slice(0, 200);
  if (patch.tags)
    data.tags = [...new Set(patch.tags.map((x) => x.trim().toLowerCase()).filter(Boolean))].slice(
      0,
      20,
    );
  if (patch.status) {
    data.status = patch.status;
    data.closedAt = null;
  }
  if (patch.categoryId !== undefined)
    data.category = patch.categoryId ? { connect: { id: patch.categoryId } } : { disconnect: true };
  return applyUpdate(actor, id, data, "updated", patch as Prisma.InputJsonObject);
}

export async function claimTicket(actor: Actor, id: string) {
  authorize(actor, "tickets.claim");
  if (!actor.userId) throw new AppError("bad_request", "Only staff accounts can claim threads");
  const t = await findTicket(actor, id);
  if (t.status === "CLOSED") throw new AppError("conflict", "Thread is closed");
  const res = await prisma.ticket.updateMany({
    where: { id, workspaceId: actor.workspaceId, assigneeId: null },
    data: { assigneeId: actor.userId },
  });
  if (res.count === 0) throw new AppError("conflict", "Thread is already claimed");
  const full = await getTicket(actor, id);
  await recordTicketEvent(id, actor, "claimed", { userId: actor.userId });
  await emitEvent({
    type: "ticket.assigned",
    workspaceId: actor.workspaceId,
    ticketId: id,
    data: { assigneeId: actor.userId, claimed: true },
  });
  return full;
}

export async function unclaimTicket(actor: Actor, id: string) {
  authorize(actor, "tickets.claim");
  const t = await findTicket(actor, id);
  if (t.assigneeId && t.assigneeId !== actor.userId && !can(actor, "tickets.assign"))
    throw forbidden("Only the assignee or a manager can unclaim this thread");
  const out = await applyUpdate(actor, id, { assignee: { disconnect: true } }, "unclaimed", {});
  await emitEvent({
    type: "ticket.assigned",
    workspaceId: actor.workspaceId,
    ticketId: id,
    data: { assigneeId: null },
  });
  return out;
}

/** Assign or transfer a ticket to a staff member and/or team. */
export async function assignTicket(
  actor: Actor,
  id: string,
  to: { userId?: string | null; teamId?: string | null },
) {
  authorize(actor, "tickets.assign");
  await findTicket(actor, id);
  const data: Prisma.TicketUpdateInput = {};
  if (to.userId !== undefined) {
    if (to.userId) {
      const m = await prisma.membership.findFirst({
        where: { userId: to.userId, workspaceId: actor.workspaceId },
      });
      if (!m) throw new AppError("bad_request", "User is not a member of this workspace");
      data.assignee = { connect: { id: to.userId } };
    } else data.assignee = { disconnect: true };
  }
  if (to.teamId !== undefined) {
    if (to.teamId) {
      const team = await prisma.team.findFirst({
        where: { id: to.teamId, workspaceId: actor.workspaceId },
      });
      if (!team) throw new AppError("bad_request", "Unknown team");
      data.team = { connect: { id: to.teamId } };
    } else data.team = { disconnect: true };
  }
  const out = await applyUpdate(actor, id, data, "assigned", {
    userId: to.userId ?? null,
    teamId: to.teamId ?? null,
  });
  await emitEvent({
    type: "ticket.assigned",
    workspaceId: actor.workspaceId,
    ticketId: id,
    data: { assigneeId: to.userId ?? null },
  });
  if (to.userId && to.userId !== actor.userId) {
    await notifyUsers(actor.workspaceId, [to.userId], {
      type: "ticket.assigned",
      title: `Thread #${out.number} assigned to you`,
      body: out.subject,
      data: { ticketId: id },
      dedupeKey: `assigned:${id}:${Date.now()}`,
    });
  }
  return out;
}

export async function closeTicket(actor: Actor, id: string) {
  authorize(actor, "tickets.close");
  const t = await findTicket(actor, id);
  if (t.status === "CLOSED") return getTicket(actor, id);
  return applyUpdate(actor, id, { status: "CLOSED", closedAt: new Date() }, "closed", {});
}

export async function reopenTicket(actor: Actor, id: string, status: TicketStatus = "OPEN") {
  authorize(actor, "tickets.close");
  await findTicket(actor, id);
  return applyUpdate(actor, id, { status, closedAt: null }, "reopened", { status });
}

export async function deleteTicket(actor: Actor, id: string) {
  authorize(actor, "tickets.delete");
  const t = await findTicket(actor, id);
  await prisma.ticket.delete({ where: { id } });
  await emitEvent({
    type: "ticket.deleted",
    workspaceId: actor.workspaceId,
    ticketId: id,
    data: { guildId: t.guildId, discordChannelId: t.discordChannelId },
  });
}

export async function markTicketRead(userId: string, workspaceId: string, ticketId: string) {
  const t = await prisma.ticket.findFirst({
    where: { id: ticketId, workspaceId },
    select: { id: true },
  });
  if (!t) throw notFound("Thread");
  await prisma.ticketReadState.upsert({
    where: { userId_ticketId: { userId, ticketId } },
    update: { lastReadAt: new Date() },
    create: { userId, ticketId },
  });
}

export const findTicketByChannel = (discordChannelId: string) =>
  prisma.ticket.findFirst({ where: { discordChannelId }, include: ticketInclude });
export const setTicketChannel = (id: string, guildId: string, discordChannelId: string) =>
  prisma.ticket.update({ where: { id }, data: { guildId, discordChannelId } });
