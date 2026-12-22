// All environment variables are read and checked here, once, at startup.
import 'dotenv/config';

function fail(message) {
  console.error(`[Config] ${message}`);
  process.exit(1);
}

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) fail(`Missing ${name} in .env`);
  return value;
}

function optional(name) {
  return process.env[name]?.trim() || undefined;
}

// Express "trust proxy": set when running behind nginx / a load balancer so
// req.ip and secure cookies use the client's real address and protocol.
function parseTrustProxy(value) {
  if (value === undefined) return false;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return /^\d+$/.test(value) ? Number(value) : value;
}

// Customer messages arrive only by webhook, so Telegram must be able to reach this app.
const webhookUrl = required('WEBHOOK_URL').replace(/\/+$/, '');
if (!webhookUrl.startsWith('https://')) fail('WEBHOOK_URL must start with https:// (Telegram requires HTTPS)');

const webhookSecret = required('TELEGRAM_WEBHOOK_SECRET');
if (!/^[A-Za-z0-9_-]{16,256}$/.test(webhookSecret)) {
  fail('TELEGRAM_WEBHOOK_SECRET must be 16-256 characters of A-Z, a-z, 0-9, _ or - (try: openssl rand -hex 32)');
}

export const config = {
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT) || 3000,
  trustProxy: parseTrustProxy(optional('TRUST_PROXY')),

  telegram: {
    token: required('TELEGRAM_BOT_TOKEN'),
    // Only for a self-hosted Bot API server; Telegram's own API by default.
    apiRoot: optional('TELEGRAM_API_ROOT') ?? 'https://api.telegram.org',
    // Public HTTPS base URL; Telegram posts customer messages to <webhookUrl>/telegram/webhook
    webhookUrl,
    webhookSecret,
    adminTelegramId: optional('ADMIN_TELEGRAM_ID'),
  },
};
