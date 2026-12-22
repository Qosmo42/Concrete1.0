// Entry point: starts the HTTP server and registers the Telegram webhook.
//
// Flow:
//   Customer -> Telegram -> POST /telegram/webhook -> stored -> AI reply (if enabled for the chat)
//   Agent (web view) -> POST /api/conversations/:id/messages -> bot sends to the customer -> stored
import { config } from './src/config.js';
import { prisma } from './src/db.js';
import { bot } from './src/bot/bot.js';
import { WEBHOOK_PATH, ALLOWED_UPDATES, recoverUpdates, startPruning } from './src/bot/webhook.js';
import { startSessionCleanup } from './src/auth/sessions.js';
import { createApp, listen } from './src/server.js';

const { webhookUrl, webhookSecret } = config.telegram;
let server;

async function start() {
  console.log('Starting Telegram AI Customer Support & Order Bot...');
  await bot.init(); // loads the bot's own info; required before handling updates

  // Listen first, so Telegram can deliver as soon as the webhook is registered.
  server = await listen(createApp({ bot }), config.port);
  console.log(`HTTP server listening on port ${config.port}`);

  await bot.api.setWebhook(`${webhookUrl}${WEBHOOK_PATH}`, {
    secret_token: webhookSecret,
    allowed_updates: ALLOWED_UPDATES,
  });
  console.log(`Webhook set to ${webhookUrl}${WEBHOOK_PATH}`);

  await recoverUpdates(bot);
  startPruning();
  startSessionCleanup();
}

// Graceful shutdown. Updates still being processed stay PENDING in the
// database and are picked up again by recoverUpdates() on the next start.
async function stop(signal) {
  console.log(`Received ${signal}, shutting down...`);
  server?.close();
  await prisma.$disconnect();
  process.exit(0);
}

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop(signal));

start().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
