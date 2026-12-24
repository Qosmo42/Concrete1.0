/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { prisma } from "@openmodmail/database";
import { emitEvent } from "./events";
import { postSystemMessage } from "./messages";
import { recordTicketEvent } from "./tickets";
import { systemActor } from "./actor";

interface WorkspaceSettings {
  autoCloseDays?: number;
  retentionDays?: number;
  closeMessage?: string;
}

const DAY = 86_400_000;
/** Rows deleted per statement, and the most chunks per run, so cleanup never holds long locks. */
const CHUNK = 500;
const MAX_CHUNKS = 40;

/**
 * Deletes in small primary-key batches (with a short pause between them) instead of one huge
 * statement: big deletes cascade to messages/attachments, bloat WAL and block other writers.
 * Anything left over is picked up by the next hourly run.
 */
async function deleteInChunks(
  find: () => Promise<{ id: string }[]>,
  remove: (ids: string[]) => Promise<{ count: number }>,
): Promise<number> {
  let total = 0;
  for (let i = 0; i < MAX_CHUNKS; i++) {
    const rows = await find();
    if (rows.length === 0) break;
    total += (await remove(rows.map((r) => r.id))).count;
    if (rows.length < CHUNK) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  return total;
}

/**
 * Periodic housekeeping, safe to run on every API start and hourly:
 *  - auto-close tickets that have waited on the customer longer than settings.autoCloseDays
 *  - delete closed tickets older than settings.retentionDays (0 / unset = keep forever)
 *  - purge expired sessions, used or expired reset tokens, and old notifications
 */
export async function runMaintenance(now = new Date()) {
  const result = { autoClosed: 0, deletedTickets: 0 };
  const workspaces = await prisma.workspace.findMany({ select: { id: true, settings: true } });

  for (const ws of workspaces) {
    const s = (ws.settings ?? {}) as WorkspaceSettings;

    if (s.autoCloseDays && s.autoCloseDays > 0) {
      const cutoff = new Date(now.getTime() - s.autoCloseDays * DAY);
      const stale = await prisma.ticket.findMany({
        where: { workspaceId: ws.id, status: "WAITING_FOR_USER", lastMessageAt: { lt: cutoff } },
        select: { id: true },
        take: 200,
      });
      for (const t of stale) {
        // updateMany with the status guard keeps this race-free against a customer reply.
        const res = await prisma.ticket.updateMany({
          where: { id: t.id, status: "WAITING_FOR_USER", lastMessageAt: { lt: cutoff } },
          data: { status: "CLOSED", closedAt: now },
        });
        if (res.count === 0) continue;
        await recordTicketEvent(t.id, systemActor(ws.id), "auto_closed", {
          afterDays: s.autoCloseDays,
        });
        await postSystemMessage(
          ws.id,
          t.id,
          s.closeMessage ||
            "Your modmail thread was closed because we did not hear back. Reply to open a new one.",
          true,
        );
        await emitEvent({
          type: "ticket.closed",
          workspaceId: ws.id,
          ticketId: t.id,
          data: { change: "auto_closed" },
        });
        result.autoClosed++;
      }
    }

    if (s.retentionDays && s.retentionDays > 0) {
      const cutoff = new Date(now.getTime() - s.retentionDays * DAY);
      // The delete repeats the full predicate, so a ticket reopened between the lookup and the
      // delete is skipped instead of destroyed.
      const where = { workspaceId: ws.id, status: "CLOSED" as const, closedAt: { lt: cutoff } };
      result.deletedTickets += await deleteInChunks(
        () => prisma.ticket.findMany({ where, select: { id: true }, take: CHUNK }),
        (ids) => prisma.ticket.deleteMany({ where: { ...where, id: { in: ids } } }),
      );
    }
  }

  await prisma.session.deleteMany({
    where: {
      OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: new Date(now.getTime() - 7 * DAY) } }],
    },
  });
  await prisma.passwordResetToken.deleteMany({
    where: { OR: [{ expiresAt: { lt: now } }, { usedAt: { not: null } }] },
  });
  const oldNotifications = { createdAt: { lt: new Date(now.getTime() - 90 * DAY) } };
  await deleteInChunks(
    () =>
      prisma.notification.findMany({ where: oldNotifications, select: { id: true }, take: CHUNK }),
    (ids) => prisma.notification.deleteMany({ where: { id: { in: ids } } }),
  );
  return result;
}

export function startMaintenance(intervalMs = 3_600_000): () => void {
  const run = () => runMaintenance().catch((e) => console.error("maintenance failed", e));
  void run();
  const timer = setInterval(run, intervalMs);
  return () => clearInterval(timer);
}
