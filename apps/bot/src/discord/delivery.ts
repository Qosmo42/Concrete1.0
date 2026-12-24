/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { claimPendingDeliveries, markDelivered, markDeliveryFailed } from "@openmodmail/core";
import { brandEmbed } from "../logic/branding";
import { getBranding } from "./branding";
import { formatCustomerDelivery } from "../logic/format";
import { log } from "../log";
import type { BotContext } from "./context";

/**
 * Replies wake the worker immediately (see wakeDelivery), so this poll is only a safety net for
 * retries, lease expiry and missed events. A long idle interval keeps an idle bot from querying
 * the database every couple of seconds.
 */
const IDLE_INTERVAL_MS = 10_000;
/** Messages are sent a few at a time: one slow Discord call no longer holds up the rest of a batch. */
const CONCURRENCY = 3;
const BATCH_SIZE = 10;

type Claimed = Awaited<ReturnType<typeof claimPendingDeliveries>>[number];

async function deliverBatch(ctx: BotContext): Promise<number> {
  const batch = await claimPendingDeliveries(BATCH_SIZE);
  for (let i = 0; i < batch.length; i += CONCURRENCY)
    await Promise.all(batch.slice(i, i + CONCURRENCY).map((m) => deliverOne(ctx, m)));
  return batch.length;
}

async function deliverOne(ctx: BotContext, m: Claimed): Promise<void> {
  try {
    if (m.isInternal) throw new Error("refusing to deliver an internal note");
    const user = await ctx.client.users.fetch(m.ticket.customer.discordId);
    await user.send({
      embeds: [
        brandEmbed(
          formatCustomerDelivery({
            staffName: m.publicName ?? m.authorName,
            content: m.content,
            attachments: m.attachments,
          }),
          getBranding(),
          { footer: true },
        ),
      ],
      allowedMentions: { parse: [] },
    });
    await markDelivered(m.id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "delivery failed";
    await markDeliveryFailed(m.id, msg).catch((err: unknown) =>
      log.error("could not record delivery failure", err),
    );
  }
}

let wake: (() => void) | undefined;
/** Ask the worker to run now (called when a reply is created). Cheap and safe to call often. */
export const wakeDelivery = (): void => wake?.();

/**
 * Delivers pending outbound messages. It runs when woken by an event and otherwise every
 * IDLE_INTERVAL_MS; while a batch was full it keeps going without waiting. Returns a stop function.
 */
export function startDeliveryWorker(ctx: BotContext): () => void {
  let stopped = false;
  let running = false;
  let again = false;
  let timer: NodeJS.Timeout | undefined;
  const schedule = (ms: number): void => {
    if (stopped) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void tick(), ms);
  };
  const tick = async (): Promise<void> => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    let delay = IDLE_INTERVAL_MS;
    try {
      const sent = await deliverBatch(ctx);
      if (sent >= BATCH_SIZE) delay = 0; // more may be waiting
    } catch (e) {
      log.error("delivery loop error", e);
    }
    running = false;
    if (again) {
      again = false;
      delay = 0;
    }
    schedule(delay);
  };
  wake = () => schedule(25); // small debounce so a burst of replies is one batch
  void tick();
  return () => {
    stopped = true;
    wake = undefined;
    if (timer) clearTimeout(timer);
  };
}
