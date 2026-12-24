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
import { audit } from "./audit";
import { notFound } from "./errors";
import { assertSafeWebhookUrl, newWebhookSecret } from "./webhooks";

export const WEBHOOK_EVENTS = [
  "ticket.created",
  "ticket.updated",
  "ticket.assigned",
  "ticket.closed",
  "ticket.deleted",
  "message.created",
] as const;

export async function createWebhook(actor: Actor, input: { url: string; events: string[] }) {
  authorize(actor, "integrations.manage");
  await assertSafeWebhookUrl(input.url);
  const secret = newWebhookSecret();
  const hook = await prisma.webhook.create({
    data: { workspaceId: actor.workspaceId, url: input.url, events: input.events, secret },
    select: { id: true, url: true, events: true, active: true, createdAt: true },
  });
  await audit(actor, "webhook.created", hook.id);
  return { ...hook, secret }; // secret is only shown at creation
}

export async function listWebhooks(actor: Actor) {
  authorize(actor, "integrations.manage");
  return prisma.webhook.findMany({
    where: { workspaceId: actor.workspaceId },
    select: { id: true, url: true, events: true, active: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function updateWebhook(
  actor: Actor,
  id: string,
  patch: { url?: string; events?: string[]; active?: boolean },
) {
  authorize(actor, "integrations.manage");
  if (patch.url) await assertSafeWebhookUrl(patch.url);
  const res = await prisma.webhook.updateMany({
    where: { id, workspaceId: actor.workspaceId },
    data: patch,
  });
  if (res.count === 0) throw notFound("Webhook");
}

export async function deleteWebhook(actor: Actor, id: string) {
  authorize(actor, "integrations.manage");
  const res = await prisma.webhook.deleteMany({ where: { id, workspaceId: actor.workspaceId } });
  if (res.count === 0) throw notFound("Webhook");
  await audit(actor, "webhook.deleted", id);
}

export async function listWebhookDeliveries(actor: Actor, webhookId: string) {
  authorize(actor, "integrations.manage");
  const hook = await prisma.webhook.findFirst({
    where: { id: webhookId, workspaceId: actor.workspaceId },
  });
  if (!hook) throw notFound("Webhook");
  return prisma.webhookDelivery.findMany({
    where: { webhookId },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      event: true,
      status: true,
      attempts: true,
      responseCode: true,
      lastError: true,
      createdAt: true,
    },
  });
}
