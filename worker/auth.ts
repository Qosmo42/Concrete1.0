import type { AuthUser, D1Database, UserRole } from './types.ts';

const PBKDF2_ITERATIONS = 100_000;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 hari

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();
  const out = new Uint8Array(new ArrayBuffer(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function generateId(prefix: string): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `${prefix}_${toHex(bytes)}`;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

export function isValidUserIdentifier(value: string): boolean {
  if (!value || value.length < 3 || value.length > 254) return false;
  if (isValidEmail(value)) return true;
  return /^[a-z0-9._-]{3,50}$/.test(value);
}

export async function hashPassword(password: string, existingSaltHex?: string): Promise<{ hash: string; salt: string }> {
  const encoder = new TextEncoder();
  const saltBytes = existingSaltHex
    ? fromHex(existingSaltHex)
    : crypto.getRandomValues(new Uint8Array(16));

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return {
    hash: toHex(new Uint8Array(derived)),
    salt: toHex(saltBytes),
  };
}

export async function verifyPassword(password: string, storedHash: string, saltHex: string): Promise<boolean> {
  const { hash } = await hashPassword(password, saltHex);
  return timingSafeEqual(hash, storedHash);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return toHex(new Uint8Array(digest));
}

export async function createSession(db: D1Database, userId: string): Promise<{ token: string; expiresAt: string }> {
  const rawToken = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await sha256Hex(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  await db
    .prepare(
      'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
    )
    .bind(tokenHash, userId, expiresAt, now.toISOString())
    .run();

  return { token: rawToken, expiresAt };
}

export async function revokeSession(db: D1Database, request: Request): Promise<void> {
  const token = extractBearerToken(request);
  if (!token) return;
  const tokenHash = await sha256Hex(token);
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
}

export function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length >= 20 ? token : null;
}

interface SessionUserRow {
  id: string;
  email: string;
  display_name: string;
  settings_json: string;
  created_at: string;
  updated_at: string;
  expires_at: string;
}

export async function getAuthenticatedUser(
  db: D1Database,
  request: Request
): Promise<AuthUser | null> {
  const token = extractBearerToken(request);
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare(
      `SELECT u.id, u.email, u.display_name, u.settings_json, u.created_at, u.updated_at, s.expires_at
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?
       LIMIT 1`
    )
    .bind(tokenHash)
    .first<SessionUserRow>();

  if (!row) return null;

  if (row.expires_at <= new Date().toISOString()) {
    await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }

  let parsedSettings: Record<string, unknown> = {};
  try {
    parsedSettings = JSON.parse(row.settings_json || '{}') as Record<string, unknown>;
  } catch {
    parsedSettings = {};
  }

  const role: UserRole = parsedSettings.role === 'admin' ? 'admin' : 'user';

  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role,
    settings: parsedSettings,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
