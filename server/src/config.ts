import crypto from 'node:crypto';

export const CONFIG = {
  port: Number(process.env.PORT || 4000),
  host: process.env.HOST || '0.0.0.0',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  hashSalt:
    process.env.HASH_SALT || crypto.randomBytes(32).toString('hex'),
  evidenceKey:
    process.env.EVIDENCE_KEY || crypto.randomBytes(32).toString('hex'),
  redisUrl: process.env.REDIS_URL || '',
  turnUrls: (process.env.TURN_URLS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  turnSecret: process.env.TURN_SECRET || '',
  maxWsPayloadBytes: 96 * 1024, // 96 KB cap (allows compressed chat photo preview safely)
  maxChatTextLen: 1000,
  heartbeatMs: 25_000,
};
