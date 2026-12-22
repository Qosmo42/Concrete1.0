import IORedis from 'ioredis';
import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import { env } from '../config/env';

// Separate client: gives up quickly instead of waiting forever
const limiterRedis = new IORedis(env.redisUrl, {
  tls: env.redisUrl.includes('upstash.io') ? {} : undefined,
  maxRetriesPerRequest: 1,
  commandTimeout: 3000,
  keepAlive: 10000,
});
limiterRedis.on('error', (err) => console.error('Limiter Redis error:', err.message));

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  passOnStoreError: true, // if Redis is down, let the request through
  message: { message: 'Too many attempts, please try again in 15 minutes' },
  store: new RedisStore({
    sendCommand: (command: string, ...args: string[]) =>
      limiterRedis.call(command, ...args) as Promise<any>,
  }),
});