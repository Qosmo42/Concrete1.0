/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { createHmac, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Prisma, prisma } from "@openmodmail/database";
import { AppError } from "./errors";
import type { DomainEvent } from "./events";

const MAX_ATTEMPTS = 6;

function isPrivateIp(ip: string): boolean {
  if (ip === "::1" || ip.startsWith("fe80:") || ip.startsWith("fc") || ip.startsWith("fd"))
    return true;
  const v4 = ip.replace(/^::ffff:/, "");
  const p = v4.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => Number.isNaN(n))) return false;
  const [a, b] = p as [number, number, number, number];
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

const allowPrivate = () => process.env.ALLOW_PRIVATE_WEBHOOKS === "true";

/** Rejects non-http(s) URLs and, unless allowed, hosts that resolve to private addresses (SSRF guard). */
export async function assertSafeWebhookUrl(raw: string): Promise<void> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AppError("bad_request", "Invalid webhook URL");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:")
    throw new AppError("bad_request", "Webhook URL must be http(s)");
  if (allowPrivate()) return;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host)
    ? [host]
    : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
  if (addrs.length === 0) throw new AppError("bad_request", "Webhook host does not resolve");
  if (addrs.some(isPrivateIp))
    throw new AppError("bad_request", "Webhook URL points to a private address");
}

export const newWebhookSecret = () => `whsec_${randomBytes(24).toString("hex")}`;

export function signPayload(secret: string, body: string, timestamp: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

export async function enqueueWebhooks(event: DomainEvent): Promise<void> {
  const hooks = await prisma.webhook.findMany({
    where: {
      workspaceId: event.workspaceId,
      active: true,
      OR: [{ events: { has: event.type } }, { events: { has: "*" } }],
    },
    select: { id: true },
  });
  if (hooks.length === 0) return;
  const payload = {
    type: event.type,
    ticketId: event.ticketId ?? null,
    data: event.data,
  } as Prisma.InputJsonObject;
  await prisma.webhookDelivery.createMany({
    data: hooks.map((h) => ({ webhookId: h.id, event: event.type, payload })),
  });
}

/** Claim due deliveries with a lease (SKIP LOCKED) so multiple workers never double-send. */
async function claimDue(limit: number): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    UPDATE "WebhookDelivery" SET "nextAttemptAt" = now() + interval '60 seconds'
    WHERE id IN (
      SELECT id FROM "WebhookDelivery"
      WHERE status = 'PENDING' AND "nextAttemptAt" <= now()
      ORDER BY "nextAttemptAt" LIMIT ${limit} FOR UPDATE SKIP LOCKED)
    RETURNING id`);
  return rows.map((r) => r.id);
}

export async function processWebhookDeliveries(limit = 20): Promise<number> {
  const ids = await claimDue(limit);
  for (const id of ids) {
    const d = await prisma.webhookDelivery.findUnique({
      where: { id },
      include: { webhook: true },
    });
    if (!d) continue;
    const attempts = d.attempts + 1;
    try {
      await assertSafeWebhookUrl(d.webhook.url);
      const body = JSON.stringify({ id: d.id, ...(d.payload as object) });
      const ts = Math.floor(Date.now() / 1000).toString();
      const res = await fetch(d.webhook.url, {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
        headers: {
          "content-type": "application/json",
          "user-agent": "OpenModmail-Webhooks/1",
          "x-openmodmail-event": d.event,
          "x-openmodmail-timestamp": ts,
          "x-openmodmail-signature": `sha256=${signPayload(d.webhook.secret, body, ts)}`,
        },
        body,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await prisma.webhookDelivery.update({
        where: { id },
        data: { status: "DELIVERED", attempts, responseCode: res.status, lastError: null },
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const failed = attempts >= MAX_ATTEMPTS;
      await prisma.webhookDelivery.update({
        where: { id },
        data: {
          status: failed ? "FAILED" : "PENDING",
          attempts,
          lastError: message.slice(0, 500),
          nextAttemptAt: new Date(Date.now() + 2 ** attempts * 5_000),
        },
      });
    }
  }
  return ids.length;
}

export function startWebhookWorker(intervalMs = 5_000): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    processWebhookDeliveries()
      .catch((e) => console.error("webhook worker", e))
      .finally(() => (running = false));
  }, intervalMs);
  return () => clearInterval(timer);
}
