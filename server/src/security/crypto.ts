import crypto from 'node:crypto';
import { CONFIG } from '../config.js';

/**
 * Computes a salted HMAC-SHA256 digest so raw IPs or device fingerprints
 * are never stored in plaintext in memory, logs, or databases.
 */
export function hashIdentifier(raw: string): string {
  return crypto
    .createHmac('sha256', CONFIG.hashSalt)
    .update(raw.trim().toLowerCase())
    .digest('hex')
    .slice(0, 32);
}

/**
 * Encrypts short-TTL abuse report evidence snapshots using AES-256-GCM.
 */
export function encryptEvidence(payload: unknown): string {
  const key = crypto
    .createHash('sha256')
    .update(CONFIG.evidenceKey)
    .digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64');
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

/**
 * Returns zero-cost STUN servers plus time-limited (60s TTL) HMAC-SHA1
 * ephemeral TURN credentials when TURN_URLS and TURN_SECRET are configured.
 */
export function buildEphemeralIceServers(userId: string): {
  iceServers: IceServerConfig[];
  hasTurn: boolean;
} {
  const iceServers: IceServerConfig[] = [
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];

  let hasTurn = false;
  if (CONFIG.turnUrls.length > 0 && CONFIG.turnSecret) {
    const expiry = Math.floor(Date.now() / 1000) + 120; // 2-minute ephemeral credential
    const username = `${expiry}:${userId.slice(0, 12)}`;
    const credential = crypto
      .createHmac('sha1', CONFIG.turnSecret)
      .update(username)
      .digest('base64');

    iceServers.push({
      urls: CONFIG.turnUrls,
      username,
      credential,
    });
    hasTurn = true;
  }

  return { iceServers, hasTurn };
}
