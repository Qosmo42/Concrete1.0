// HTTP server: Telegram webhook, web view API, and the web view itself.
import express from 'express';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { createWebhookRouter } from './bot/webhook.js';
import { createApiRouter } from './api/index.js';
import { jsonReplacer } from './api/http.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public', import.meta.url));

// The page loads only its own files: no inline scripts, no third-party code,
// and it cannot be framed by another site.
const PAGE_SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
};

export function createApp({ bot }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.set('json replacer', jsonReplacer);

  app.get('/healthz', (_req, res) => res.json({ ok: true }));

  app.use(createWebhookRouter(bot, { secret: config.telegram.webhookSecret }));
  app.use('/api', createApiRouter({ bot }));

  // Web view (public/): a single page; login state comes from GET /api/auth/me.
  app.use((req, res, next) => {
    res.set(PAGE_SECURITY_HEADERS);
    next();
  });
  app.use(express.static(PUBLIC_DIR, { index: 'index.html' }));

  return app;
}

/** Starts listening; resolves with the http.Server once the port is open. */
export function listen(app, port) {
  return new Promise((resolve, reject) => {
    const server = app.listen(port);
    server.once('listening', () => resolve(server));
    server.once('error', reject); // e.g. port already in use
  });
}
