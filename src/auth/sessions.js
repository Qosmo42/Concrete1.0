// Login sessions: a random token in an httpOnly cookie, only its SHA-256 hash in the database.
import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '../db.js';
import { config } from '../config.js';

const COOKIE_NAME = 'sid';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // sliding: renewed while the agent is active
const RENEW_AFTER_MS = 5 * 60 * 1000; // write lastSeenAt / expiresAt at most every 5 minutes
const CLEANUP_EVERY_MS = 60 * 60 * 1000;

const hashToken = (token) => createHash('sha256').update(token).digest('hex');

// SameSite=Strict: the browser never sends the cookie on requests started by
// another site, which blocks cross-site request forgery against the API.
function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: config.isProduction,
    path: '/',
    maxAge: SESSION_TTL_MS,
  };
}

function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

export async function startSession(res, userId, req) {
  const token = randomBytes(32).toString('base64url');
  await prisma.session.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      ipAddress: req.ip?.slice(0, 45) ?? null,
      userAgent: req.get('user-agent')?.slice(0, 512) ?? null,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });
  res.cookie(COOKIE_NAME, token, cookieOptions());
}

export async function endSession(res, session) {
  if (session) {
    await prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
  }
  res.clearCookie(COOKIE_NAME, { ...cookieOptions(), maxAge: undefined });
}

/** Logs a user out everywhere (e.g. deactivated, password changed), optionally keeping one session. */
export async function revokeUserSessions(userId, { exceptSessionId } = {}) {
  await prisma.session.updateMany({
    where: { userId, revokedAt: null, id: exceptSessionId ? { not: exceptSessionId } : undefined },
    data: { revokedAt: new Date() },
  });
}

/**
 * Middleware: sets req.user and req.session when the cookie holds a valid session.
 * Does not reject anything; use requireAuth for that.
 */
export async function loadSession(req, res, next) {
  const token = readCookie(req, COOKIE_NAME);
  if (!token) return next();

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { select: { id: true, email: true, name: true, role: true, isActive: true } } },
  });
  const now = Date.now();
  if (!session || session.revokedAt || session.expiresAt.getTime() <= now || !session.user.isActive) {
    return next();
  }

  if (now - session.lastSeenAt.getTime() > RENEW_AFTER_MS) {
    await prisma.session.update({
      where: { id: session.id },
      data: { lastSeenAt: new Date(now), expiresAt: new Date(now + SESSION_TTL_MS) },
    });
    res.cookie(COOKIE_NAME, token, cookieOptions());
  }

  req.session = { id: session.id };
  req.user = session.user;
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'unauthenticated' });
  next();
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'ADMIN') return res.status(403).json({ error: 'forbidden' });
  next();
}

/** Deletes expired and revoked sessions every hour. */
export function startSessionCleanup() {
  const cleanup = () =>
    prisma.session
      .deleteMany({ where: { OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { not: null } }] } })
      .catch((err) => console.error('[Sessions] Cleanup failed:', err));
  cleanup();
  setInterval(cleanup, CLEANUP_EVERY_MS).unref();
}
