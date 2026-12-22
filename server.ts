import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

type EmailAction = 'signup' | 'otp' | 'resend' | 'reset';
const ALLOWED_ACTIONS = new Set<EmailAction>(['signup', 'otp', 'resend', 'reset']);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const PER_ACTION_COOLDOWN_MS = 60_000;
const WINDOW_15_MIN_MS = 15 * 60_000;
const MAX_EMAIL_BURST_PER_15_MIN = 4;
const MAX_IP_REQUESTS_PER_15_MIN = 8;

const actionCooldownMap = new Map<string, number>();
const emailBurstMap = new Map<string, number[]>();
const ipWindowMap = new Map<string, number[]>();

// Periodically prune expired throttle entries to avoid unbounded memory growth
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [k, expiresAt] of actionCooldownMap.entries()) {
    if (expiresAt <= now) actionCooldownMap.delete(k);
  }
  for (const [k, timestamps] of emailBurstMap.entries()) {
    const active = timestamps.filter((t) => now - t < WINDOW_15_MIN_MS);
    if (active.length === 0) emailBurstMap.delete(k);
    else emailBurstMap.set(k, active);
  }
  for (const [k, timestamps] of ipWindowMap.entries()) {
    const active = timestamps.filter((t) => now - t < WINDOW_15_MIN_MS);
    if (active.length === 0) ipWindowMap.delete(k);
    else ipWindowMap.set(k, active);
  }
}, 5 * 60_000);
cleanupTimer.unref();

function getClientIp(req: Request): string {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  return String(ip).slice(0, 64);
}

async function verifySupabaseBearerToken(authHeader: string | undefined): Promise<{ userId: string } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const apiKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  if (!supabaseUrl || !apiKey) return null;

  try {
    const resp = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { id?: string };
    return data?.id ? { userId: data.id } : null;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      timestamp: new Date().toISOString(),
    });
  });

  /**
   * Server-side Auth Email Rate-Limit Guard
   * Validates normalized emails and enforces per-action 60s cooldowns,
   * per-email burst limits, and per-IP sliding-window throttling before
   * client-side or Edge Function email operations run.
   */
  app.post('/api/auth/email-guard', (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      action?: unknown;
      email?: unknown;
    };

    const action = typeof body.action === 'string' ? (body.action.trim() as EmailAction) : null;
    const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!action || !ALLOWED_ACTIONS.has(action)) {
      res.status(400).json({
        code: 'invalid_action',
        error: 'Unsupported authentication email action.',
      });
      return;
    }

    if (!rawEmail || rawEmail.length > 254 || !EMAIL_REGEX.test(rawEmail)) {
      res.status(400).json({
        code: 'invalid_email',
        error: 'Please enter a valid email address.',
      });
      return;
    }

    const now = Date.now();
    const ip = getClientIp(req);

    // 1. Per (action, email) 60s cooldown
    const actionKey = `${action}:${rawEmail}`;
    const existingCooldownExpiry = actionCooldownMap.get(actionKey);
    if (existingCooldownExpiry && existingCooldownExpiry > now) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existingCooldownExpiry - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        code: 'rate_limit_exceeded',
        retryAfterSeconds,
        error: `Please wait ${retryAfterSeconds}s before requesting another email.`,
      });
      return;
    }

    // 2. Per-email 15-minute burst protection
    const recentEmailHits = (emailBurstMap.get(rawEmail) || []).filter((t) => now - t < WINDOW_15_MIN_MS);
    if (recentEmailHits.length >= MAX_EMAIL_BURST_PER_15_MIN) {
      const oldestHit = recentEmailHits[0] || now;
      const retryAfterSeconds = Math.max(60, Math.ceil((oldestHit + WINDOW_15_MIN_MS - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        code: 'email_burst_limit',
        retryAfterSeconds,
        error: 'You have requested too many emails for this address. Please try again later.',
      });
      return;
    }

    // 3. Per-IP 15-minute abuse protection
    const recentIpHits = (ipWindowMap.get(ip) || []).filter((t) => now - t < WINDOW_15_MIN_MS);
    if (recentIpHits.length >= MAX_IP_REQUESTS_PER_15_MIN) {
      const oldestIpHit = recentIpHits[0] || now;
      const retryAfterSeconds = Math.max(60, Math.ceil((oldestIpHit + WINDOW_15_MIN_MS - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        code: 'ip_rate_limit',
        retryAfterSeconds,
        error: 'Too many authentication email requests from this network. Please wait before trying again.',
      });
      return;
    }

    // Record accepted attempt
    actionCooldownMap.set(actionKey, now + PER_ACTION_COOLDOWN_MS);
    emailBurstMap.set(rawEmail, [...recentEmailHits, now]);
    ipWindowMap.set(ip, [...recentIpHits, now]);

    res.json({
      allowed: true,
      cooldownSeconds: PER_ACTION_COOLDOWN_MS / 1000,
    });
  });

  /**
   * Authenticated status endpoint so logged-in admins/users can inspect whether
   * server-side SMTP env vars are populated without exposing any secret values.
   */
  app.get('/api/auth/email-config-status', async (req: Request, res: Response) => {
    const authUser = await verifySupabaseBearerToken(req.headers.authorization);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const customSmtpConfigured = Boolean(
      process.env.SMTP_HOST &&
        process.env.SMTP_PORT &&
        process.env.SMTP_USER &&
        process.env.SMTP_PASS &&
        process.env.SMTP_FROM_EMAIL
    );

    res.json({
      customSmtpConfigured,
      serverThrottleActive: true,
      cooldownSeconds: PER_ACTION_COOLDOWN_MS / 1000,
    });
  });

  app.get('/lifeos-application.zip', (_req: Request, res: Response) => {
    const zipPath = path.resolve(__dirname, 'lifeos-application.zip');
    if (!fs.existsSync(zipPath)) {
      res.status(404).json({ error: 'Application ZIP archive not found.' });
      return;
    }
    res.download(zipPath, 'lifeos-application.zip');
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, ws: { server: httpServer } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`LifeOS server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
