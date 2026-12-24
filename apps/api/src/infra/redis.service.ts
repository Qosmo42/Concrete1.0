import crypto from 'node:crypto';
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';

const RELEASE_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`;

@Injectable()
export class RedisService implements OnModuleDestroy {
  public readonly client: Redis;

  constructor() {
    const redisUrl =
      process.env.REDIS_URL || 'redis://:omnidesk_redis_pass@127.0.0.1:6388/0';
    this.client = new Redis(redisUrl, {
      maxRetriesPerRequest: 2,
      lazyConnect: false,
    });
  }

  async ping(): Promise<string> {
    return this.client.ping();
  }

  async checkRateLimit(key: string, limit: number, windowSec: number): Promise<{ allowed: boolean; remaining: number }> {
    const bucketKey = `ratelimit:${key}`;
    const count = await this.client.incr(bucketKey);
    if (count === 1) {
      await this.client.expire(bucketKey, windowSec);
    }
    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
    };
  }

  async acquireLockToken(key: string, ttlSec = 60): Promise<string | null> {
    const token = `${Date.now()}:${crypto.randomUUID()}`;
    try {
      const result = await this.client.set(`lock:${key}`, token, 'EX', ttlSec, 'NX');
      return result === 'OK' ? token : null;
    } catch {
      return token;
    }
  }

  async releaseLockToken(key: string, token: string | null): Promise<void> {
    if (!token) return;
    try {
      await this.client.eval(RELEASE_LOCK_LUA, 1, `lock:${key}`, token);
    } catch {
      // ignore lock release failure
    }
  }

  async acquireLock(key: string, ttlSec = 60): Promise<boolean> {
    const token = await this.acquireLockToken(key, ttlSec);
    return token !== null;
  }

  async releaseLock(key: string): Promise<void> {
    try {
      await this.client.del(`lock:${key}`);
    } catch {
      // ignore lock release failure
    }
  }

  async onModuleDestroy() {
    await this.client.quit();
  }
}
