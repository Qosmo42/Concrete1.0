import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

interface PendingStateEntry {
  nonceHash: string;
  userId?: string;
  purpose: 'connect' | 'login';
  expiresAt: number;
}

interface SessionEntry {
  userId: string;
  githubAccessToken?: string;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __deployflowPendingStates?: Map<string, PendingStateEntry>;
  __deployflowSessions?: Map<string, SessionEntry>;
};

const pendingStates = (globalStore.__deployflowPendingStates ??= new Map());
const sessions = (globalStore.__deployflowSessions ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const OAUTH_SESSION_COOKIE_NAME = 'oauth_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  return originHeader === getExpectedOrigin();
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(
  purpose: 'connect' | 'login',
  userId?: string,
): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    userId,
    purpose,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { valid: true; userId?: string; purpose: 'connect' | 'login' } | { valid: false } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return { valid: false };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const match =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);
  if (!match) return { valid: false };
  return { valid: true, userId: entry.userId, purpose: entry.purpose };
}

export function createSession(userId: string, githubAccessToken?: string): string {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  const token = crypto.randomBytes(32).toString('hex');
  const tokenKey = sha256Hex(token);
  sessions.set(tokenKey, {
    userId,
    githubAccessToken,
    expiresAt: now + SESSION_TTL_MS,
  });
  return token;
}

export function getSession(rawToken: string | undefined): SessionEntry | null {
  if (!rawToken) return null;
  const tokenKey = sha256Hex(rawToken);
  const entry = sessions.get(tokenKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(tokenKey);
    return null;
  }
  return entry;
}

export function deleteSession(rawToken: string | undefined): void {
  if (!rawToken) return;
  sessions.delete(sha256Hex(rawToken));
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
  meta?: { purpose?: 'connect' | 'login'; githubLogin?: string },
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', ...meta }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'GitHub authorization successful. This window will close automatically.'
    : 'Authorization could not be completed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>DeployFlow GitHub Callback</title></head>
  <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0;">
    <div style="text-align: center; padding: 24px;">
      <p style="font-size: 15px;">${statusText}</p>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
  </body>
</html>`;
}
