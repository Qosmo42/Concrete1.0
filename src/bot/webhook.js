// Telegram webhook: store each update once, answer fast, process in the background.
import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import { prisma } from '../db.js';

export const WEBHOOK_PATH = '/telegram/webhook';
export const ALLOWED_UPDATES = ['message', 'edited_message'];

const MAX_ATTEMPTS = 3;
const RECOVER_WINDOW_MS = 24 * 60 * 60 * 1000; // don't replay anything older than a day
const KEEP_PROCESSED_MS = 7 * 24 * 60 * 60 * 1000;
const PRUNE_EVERY_MS = 60 * 60 * 1000;

// ── Per-chat queue ──────────────────────────────────────────────────────────
// Updates from one chat run one at a time, in arrival order, so messages are
// stored (and answered) in order. Different chats run in parallel.
// This queue lives in memory: run a single instance of this process.
const chains = new Map();

function chatKeyOf(update) {
  const msg = update.message ?? update.edited_message;
  return msg?.chat?.id != null ? String(msg.chat.id) : 'no-chat';
}

function enqueue(key, task) {
  const run = (chains.get(key) ?? Promise.resolve()).then(task).catch((err) => {
    console.error('[Webhook] Queue task failed:', err);
  });
  chains.set(key, run);
  run.finally(() => {
    if (chains.get(key) === run) chains.delete(key);
  });
}

// ── Processing ──────────────────────────────────────────────────────────────

async function processUpdate(bot, update) {
  const updateId = BigInt(update.update_id);
  try {
    await bot.handleUpdate(update);
    await prisma.telegramUpdate.update({
      where: { updateId },
      data: { status: 'PROCESSED', processedAt: new Date(), attempts: { increment: 1 }, error: null },
    });
  } catch (err) {
    // 403 = the customer blocked the bot; retrying cannot help (already flagged on the customer).
    const blocked = (err?.error ?? err)?.error_code === 403;
    if (!blocked) console.error(`[Webhook] Update ${update.update_id} failed:`, err);
    await prisma.telegramUpdate
      .update({
        where: { updateId },
        data: {
          status: blocked ? 'PROCESSED' : 'FAILED',
          processedAt: blocked ? new Date() : undefined,
          attempts: { increment: 1 },
          error: String(err?.stack ?? err).slice(0, 4000),
        },
      })
      .catch((e) => console.error('[Webhook] Could not mark update failed:', e));
  }
}

function secretMatches(received, expected) {
  if (typeof received !== 'string') return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Express router for Telegram's webhook.
 * 1. Rejects calls without the secret token we registered with setWebhook.
 * 2. Saves the raw update; update_id is the primary key, so Telegram's retries are ignored.
 * 3. Answers 200 right away, so a slow AI reply never makes Telegram retry.
 * 4. Processes the update in the background through the bot's handlers.
 */
export function createWebhookRouter(bot, { secret }) {
  const router = express.Router();

  router.post(WEBHOOK_PATH, express.json({ limit: '1mb' }), async (req, res) => {
    if (!secretMatches(req.get('x-telegram-bot-api-secret-token'), secret)) {
      return res.sendStatus(401);
    }

    const update = req.body;
    if (!Number.isSafeInteger(update?.update_id)) return res.sendStatus(400);

    let count;
    try {
      ({ count } = await prisma.telegramUpdate.createMany({
        data: [{ updateId: BigInt(update.update_id), payload: update }],
        skipDuplicates: true,
      }));
    } catch (err) {
      console.error('[Webhook] Could not store update:', err);
      return res.sendStatus(500); // Telegram will retry later
    }

    res.sendStatus(200);
    if (count === 1) enqueue(chatKeyOf(update), () => processUpdate(bot, update));
  });

  return router;
}

/**
 * Re-runs updates that were saved but not finished, e.g. because the process
 * restarted mid-way. Messages already stored are skipped by the bot, so a
 * customer never gets the same AI reply twice.
 */
export async function recoverUpdates(bot) {
  const rows = await prisma.telegramUpdate.findMany({
    where: {
      status: { in: ['PENDING', 'FAILED'] },
      attempts: { lt: MAX_ATTEMPTS },
      receivedAt: { gte: new Date(Date.now() - RECOVER_WINDOW_MS) },
    },
    orderBy: { updateId: 'asc' },
    take: 1000,
  });
  for (const { payload } of rows) {
    enqueue(chatKeyOf(payload), () => processUpdate(bot, payload));
  }
  if (rows.length) console.log(`[Webhook] Re-processing ${rows.length} unfinished update(s)`);
}

/** Deletes processed updates after a week; the messages themselves are kept. */
export function startPruning() {
  const prune = () =>
    prisma.telegramUpdate
      .deleteMany({
        where: { status: 'PROCESSED', processedAt: { lt: new Date(Date.now() - KEEP_PROCESSED_MS) } },
      })
      .catch((err) => console.error('[Webhook] Prune failed:', err));
  prune();
  setInterval(prune, PRUNE_EVERY_MS).unref();
}
