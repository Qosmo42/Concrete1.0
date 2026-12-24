/**
 * Pure offline RFC 6238 TOTP implementation using native Web Crypto API (HMAC-SHA1).
 * Zero external libraries, zero network calls.
 */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateBase32Secret(byteLength = 20): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let bits = 0;
  let value = 0;
  let out = '';

  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

export function base32Decode(secret: string): Uint8Array {
  const cleaned = secret.toUpperCase().replace(/=+$/g, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export function buildOtpAuthUri(secret: string, accountName: string, issuer = 'PhosphorLAN'): string {
  const safeIssuer = encodeURIComponent(issuer);
  const safeAccount = encodeURIComponent(accountName.trim() || 'local-node');
  const cleanSecret = secret.toUpperCase().replace(/\s+/g, '');
  return `otpauth://totp/${safeIssuer}:${safeAccount}?secret=${cleanSecret}&issuer=${safeIssuer}&algorithm=SHA1&digits=6&period=30`;
}

export function formatSecretGroups(secret: string): string {
  return secret.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim();
}

export function getTotpSecondsRemaining(periodSeconds = 30, nowMs = Date.now()): number {
  const sec = Math.floor(nowMs / 1000);
  return periodSeconds - (sec % periodSeconds);
}

export async function generateTotpCode(
  secret: string,
  periodSeconds = 30,
  digits = 6,
  nowMs = Date.now(),
  stepOffset = 0
): Promise<string> {
  const keyBytes = base32Decode(secret);
  if (keyBytes.length === 0) {
    throw new Error('Invalid Base32 secret.');
  }
  const counter = Math.floor(nowMs / 1000 / periodSeconds) + stepOffset;
  const counterBuf = new ArrayBuffer(8);
  const view = new DataView(counterBuf);
  const hi = Math.floor(counter / 0x100000000);
  const lo = counter >>> 0;
  view.setUint32(0, hi, false);
  view.setUint32(4, lo, false);

  const keyCopy = new Uint8Array(keyBytes.length);
  keyCopy.set(keyBytes);

  const key = await crypto.subtle.importKey(
    'raw',
    keyCopy,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );

  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, counterBuf));
  const offset = sig[sig.length - 1] & 0x0f;
  const binary =
    ((sig[offset] & 0x7f) << 24) |
    ((sig[offset + 1] & 0xff) << 16) |
    ((sig[offset + 2] & 0xff) << 8) |
    (sig[offset + 3] & 0xff);

  const otp = binary % 10 ** digits;
  return String(otp).padStart(digits, '0');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyTotpCode(
  secret: string,
  userCode: string,
  windowSteps = 1,
  periodSeconds = 30
): Promise<boolean> {
  const cleaned = userCode.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleaned)) return false;

  const nowMs = Date.now();
  let matched = false;
  for (let step = -windowSteps; step <= windowSteps; step++) {
    const candidate = await generateTotpCode(secret, periodSeconds, 6, nowMs, step);
    if (timingSafeEqual(candidate, cleaned)) {
      matched = true;
    }
  }
  return matched;
}
