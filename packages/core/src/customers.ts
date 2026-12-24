/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { prisma } from "@openmodmail/database";
import { type Actor, authorize } from "./actor";
import { notFound } from "./errors";

export const upsertCustomer = (
  workspaceId: string,
  c: { discordId: string; username: string; avatarUrl?: string | null },
) =>
  prisma.customer.upsert({
    where: { workspaceId_discordId: { workspaceId, discordId: c.discordId } },
    update: { username: c.username, avatarUrl: c.avatarUrl ?? null },
    create: { workspaceId, discordId: c.discordId, username: c.username, avatarUrl: c.avatarUrl },
  });

export async function listCustomers(actor: Actor, q: string | undefined, page = 1, pageSize = 25) {
  authorize(actor, "customers.read");
  const where = {
    workspaceId: actor.workspaceId,
    ...(q
      ? { OR: [{ username: { contains: q, mode: "insensitive" as const } }, { discordId: q }] }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.customer.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { _count: { select: { tickets: true } } },
    }),
    prisma.customer.count({ where }),
  ]);
  return { items, total, page, pageSize };
}

export async function getCustomer(actor: Actor, id: string) {
  authorize(actor, "customers.read");
  const c = await prisma.customer.findFirst({
    where: { id, workspaceId: actor.workspaceId },
    include: {
      tickets: {
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          number: true,
          subject: true,
          status: true,
          priority: true,
          createdAt: true,
        },
      },
    },
  });
  if (!c) throw notFound("Customer");
  return c;
}

export async function updateCustomer(
  actor: Actor,
  id: string,
  patch: { notes?: string; blocked?: boolean },
) {
  authorize(actor, "tickets.note");
  if (patch.blocked !== undefined) authorize(actor, "settings.manage");
  const res = await prisma.customer.updateMany({
    where: { id, workspaceId: actor.workspaceId },
    data: patch,
  });
  if (res.count === 0) throw notFound("Customer");
  return getCustomer(actor, id);
}
