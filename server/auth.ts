import crypto from 'crypto';
import { JARVIS_PIN_ENV } from './config';

interface SessionRecord {
  token: string;
  createdAt: number;
}

// Sessions live strictly in server memory (never written to disk).
const sessions = new Map<string, SessionRecord>();

// If JARVIS_PIN is unset in .env (e.g. preview before secrets are configured),
// allow one-time first-run PIN setup hashed with scrypt in memory.
let claimedPinSalt: Buffer | null = null;
let claimedPinHash: Buffer | null = null;

function sha256(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

export function isPinConfiguredInEnv(): boolean {
  return Boolean(JARVIS_PIN_ENV);
}

export function isPinClaimed(): boolean {
  return Boolean(claimedPinHash && claimedPinSalt);
}

export function needsFirstRunSetup(): boolean {
  return !isPinConfiguredInEnv() && !isPinClaimed();
}

export function setupInitialPin(pin: string): { ok: boolean; error?: string; token?: string } {
  if (isPinConfiguredInEnv()) {
    return { ok: false, error: 'JARVIS_PIN is already configured in .env.' };
  }
  if (isPinClaimed()) {
    return { ok: false, error: 'A session PIN has already been configured. Please sign in.' };
  }
  const clean = String(pin || '').trim();
  if (!/^\d{4,12}$/.test(clean)) {
    return { ok: false, error: 'PIN must be 4 to 12 digits.' };
  }
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(clean, salt, 64);
  claimedPinSalt = salt;
  claimedPinHash = hash;
  return { ok: true, token: createSession() };
}

export function verifyPin(candidate: string): boolean {
  const clean = String(candidate || '').trim();
  if (!clean) return false;

  if (isPinConfiguredInEnv()) {
    return crypto.timingSafeEqual(sha256(clean), sha256(JARVIS_PIN_ENV));
  }

  if (claimedPinSalt && claimedPinHash) {
    const candidateHash = crypto.scryptSync(clean, claimedPinSalt, 64);
    if (candidateHash.length !== claimedPinHash.length) return false;
    return crypto.timingSafeEqual(candidateHash, claimedPinHash);
  }

  return false;
}

export function createSession(): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { token, createdAt: Date.now() });
  return token;
}

export function verifyToken(token: string | undefined | null): boolean {
  if (!token || typeof token !== 'string') return false;
  return sessions.has(token);
}

export function revokeToken(token: string | undefined | null): void {
  if (token) sessions.delete(token);
}

export function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  const parts = headerValue.split(' ');
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return null;
  return parts[1].trim() || null;
}
