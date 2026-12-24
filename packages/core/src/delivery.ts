/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { Prisma, prisma } from "@openmodmail/database";

const MAX_ATTEMPTS = 5;
const LEASE_SECONDS = 60;

/**
 * Claim pending outbound messages. Uses FOR UPDATE SKIP LOCKED plus a lease (nextAttemptAt pushed
 * forward) so concurrent workers never pick the same message, and a crashed worker's messages are
 * retried after the lease expires. Delivery is at-least-once; the lease keeps duplicates rare.
 */
export async function claimPendingDeliveries(limit = 10) {
  const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    UPDATE "Message" SET "nextAttemptAt" = now() + make_interval(secs => ${LEASE_SECONDS}),
      "deliveryAttempts" = "deliveryAttempts" + 1
    WHERE id IN (
      SELECT id FROM "Message"
      WHERE "deliveryStatus" = 'PENDING' AND "isInternal" = false AND "nextAttemptAt" <= now()
      ORDER BY "createdAt" LIMIT ${limit} FOR UPDATE SKIP LOCKED)
    RETURNING id`);
  if (rows.length === 0) return [];
  return prisma.message.findMany({
    where: { id: { in: rows.map((r) => r.id) } },
    orderBy: { createdAt: "asc" },
    include: { attachments: true, ticket: { include: { customer: true } } },
  });
}

export async function markDelivered(id: string) {
  await prisma.message.update({
    where: { id },
    data: { deliveryStatus: "DELIVERED", lastError: null, nextAttemptAt: null },
  });
}

export async function markDeliveryFailed(id: string, error: string) {
  const m = await prisma.message.findUniqueOrThrow({
    where: { id },
    select: { deliveryAttempts: true },
  });
  const final = m.deliveryAttempts >= MAX_ATTEMPTS;
  await prisma.message.update({
    where: { id },
    data: {
      deliveryStatus: final ? "FAILED" : "PENDING",
      lastError: error.slice(0, 500),
      nextAttemptAt: final ? null : new Date(Date.now() + 2 ** m.deliveryAttempts * 5_000),
    },
  });
}

export async function retryMessage(id: string) {
  await prisma.message.updateMany({
    where: { id, deliveryStatus: "FAILED", isInternal: false },
    data: { deliveryStatus: "PENDING", deliveryAttempts: 0, nextAttemptAt: new Date() },
  });
}
