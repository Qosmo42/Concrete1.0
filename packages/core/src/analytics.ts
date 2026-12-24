/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { Prisma, prisma } from "@openmodmail/database";
import { type Actor, authorize } from "./actor";

export async function overview(actor: Actor) {
  authorize(actor, "analytics.read");
  const ws = actor.workspaceId;
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [byStatus, unassigned, responseAgg, recent, staffMsgs] = await Promise.all([
    prisma.ticket.groupBy({ by: ["status"], where: { workspaceId: ws }, _count: true }),
    prisma.ticket.count({
      where: { workspaceId: ws, assigneeId: null, status: { not: "CLOSED" } },
    }),
    prisma.$queryRaw<{ avg_ms: number | null }[]>(Prisma.sql`
      SELECT AVG(EXTRACT(EPOCH FROM ("firstResponseAt" - "createdAt")) * 1000) AS avg_ms
      FROM "Ticket" WHERE "workspaceId" = ${ws} AND "firstResponseAt" IS NOT NULL AND "createdAt" >= ${since}`),
    prisma.ticketEvent.findMany({
      where: { ticket: { workspaceId: ws } },
      orderBy: { createdAt: "desc" },
      take: 10,
      include: { ticket: { select: { id: true, number: true, subject: true } } },
    }),
    prisma.message.groupBy({
      by: ["authorUserId"],
      where: {
        authorType: "STAFF",
        authorUserId: { not: null },
        createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) },
        ticket: { workspaceId: ws },
      },
      _count: true,
    }),
  ]);
  const counts = Object.fromEntries(byStatus.map((s) => [s.status, s._count]));
  const users = await prisma.user.findMany({
    where: { id: { in: staffMsgs.map((s) => s.authorUserId as string) } },
    select: { id: true, displayName: true },
  });
  return {
    open: counts.OPEN ?? 0,
    pending: counts.PENDING ?? 0,
    waitingForUser: counts.WAITING_FOR_USER ?? 0,
    resolved: counts.RESOLVED ?? 0,
    closed: counts.CLOSED ?? 0,
    unassigned,
    avgFirstResponseMs: responseAgg[0]?.avg_ms ? Math.round(Number(responseAgg[0].avg_ms)) : null,
    recentActivity: recent,
    staffActivity: staffMsgs.map((s) => ({
      userId: s.authorUserId,
      name: users.find((u) => u.id === s.authorUserId)?.displayName ?? "Unknown",
      messages: s._count,
    })),
  };
}

export async function trends(actor: Actor, days = 30) {
  authorize(actor, "analytics.read");
  const ws = actor.workspaceId;
  const d = Math.min(365, Math.max(1, days));
  const since = new Date(Date.now() - d * 86_400_000);
  const [created, closed, response, resolution, workload, categories] = await Promise.all([
    prisma.$queryRaw<{ day: Date; n: bigint }[]>(
      Prisma.sql`SELECT date_trunc('day', "createdAt") AS day, COUNT(*) AS n FROM "Ticket" WHERE "workspaceId" = ${ws} AND "createdAt" >= ${since} GROUP BY 1 ORDER BY 1`,
    ),
    prisma.$queryRaw<{ day: Date; n: bigint }[]>(
      Prisma.sql`SELECT date_trunc('day', "closedAt") AS day, COUNT(*) AS n FROM "Ticket" WHERE "workspaceId" = ${ws} AND "closedAt" >= ${since} GROUP BY 1 ORDER BY 1`,
    ),
    prisma.$queryRaw<{ day: Date; ms: number }[]>(
      Prisma.sql`SELECT date_trunc('day', "createdAt") AS day, AVG(EXTRACT(EPOCH FROM ("firstResponseAt" - "createdAt")) * 1000) AS ms FROM "Ticket" WHERE "workspaceId" = ${ws} AND "firstResponseAt" IS NOT NULL AND "createdAt" >= ${since} GROUP BY 1 ORDER BY 1`,
    ),
    prisma.$queryRaw<{ day: Date; ms: number }[]>(
      Prisma.sql`SELECT date_trunc('day', "closedAt") AS day, AVG(EXTRACT(EPOCH FROM ("closedAt" - "createdAt")) * 1000) AS ms FROM "Ticket" WHERE "workspaceId" = ${ws} AND "closedAt" >= ${since} GROUP BY 1 ORDER BY 1`,
    ),
    prisma.ticket.groupBy({
      by: ["assigneeId"],
      where: { workspaceId: ws, status: { not: "CLOSED" }, assigneeId: { not: null } },
      _count: true,
    }),
    prisma.ticket.groupBy({
      by: ["categoryId"],
      where: { workspaceId: ws, createdAt: { gte: since } },
      _count: true,
    }),
  ]);
  const [users, cats] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: workload.map((w) => w.assigneeId as string) } },
      select: { id: true, displayName: true },
    }),
    prisma.category.findMany({ where: { workspaceId: ws }, select: { id: true, name: true } }),
  ]);
  const series = <T extends { day: Date }>(rows: T[], f: (r: T) => number) =>
    rows.map((r) => ({ day: r.day.toISOString().slice(0, 10), value: f(r) }));
  return {
    days: d,
    created: series(created, (r) => Number(r.n)),
    closed: series(closed, (r) => Number(r.n)),
    responseMs: series(response, (r) => Math.round(Number(r.ms))),
    resolutionMs: series(resolution, (r) => Math.round(Number(r.ms))),
    workload: workload.map((w) => ({
      name: users.find((u) => u.id === w.assigneeId)?.displayName ?? "Unknown",
      open: w._count,
    })),
    categories: categories.map((c) => ({
      name: cats.find((x) => x.id === c.categoryId)?.name ?? "Uncategorised",
      count: c._count,
    })),
  };
}
