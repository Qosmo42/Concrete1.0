/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import type { RouteOptions } from "fastify";
import type { Redis } from "ioredis";

// Atomic fixed-window counter shared by every API replica.
const SCRIPT = `
local c = redis.call('INCR', KEYS[1])
local t = redis.call('PTTL', KEYS[1])
if c == 1 or t < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  t = tonumber(ARGV[1])
end
return {c, t}
`;

type Callback = (err: Error | null, result?: { current: number; ttl: number }) => void;
type ChildOptions = RouteOptions & { routeInfo?: { method?: string | string[]; url?: string } };

/**
 * Rate-limit store for @fastify/rate-limit: counters live in Redis so limits hold across replicas.
 * If Redis is unreachable it counts locally per process instead of switching limiting off, so
 * brute-force protection keeps working (per replica) during a Redis outage.
 */
export function createRateLimitStore(
  redis: Redis,
  onError: (e: unknown) => void,
  prefix = "openmodmail:rl:",
) {
  return class ResilientStore {
    readonly local = new Map<string, { current: number; resetAt: number }>();

    constructor(
      _globalOptions?: unknown,
      readonly keyPrefix: string = prefix,
    ) {}

    incr(key: string, cb: Callback, timeWindow = 60_000): void {
      redis
        .eval(SCRIPT, 1, this.keyPrefix + key, String(timeWindow))
        .then((res) => {
          const [current, ttl] = res as [number, number];
          cb(null, { current, ttl });
        })
        .catch((e: unknown) => {
          onError(e);
          cb(null, this.localIncr(key, timeWindow));
        });
    }

    child(routeOptions: ChildOptions): ResilientStore {
      const m = routeOptions.routeInfo?.method;
      const method = Array.isArray(m) ? m.join(",") : (m ?? "");
      return new ResilientStore(
        undefined,
        `${prefix}${method}${routeOptions.routeInfo?.url ?? ""}-`,
      );
    }

    localIncr(key: string, timeWindow: number) {
      const now = Date.now();
      let entry = this.local.get(key);
      if (!entry || entry.resetAt <= now) {
        if (this.local.size >= 5000) {
          for (const [k, v] of this.local) if (v.resetAt <= now) this.local.delete(k);
          if (this.local.size >= 5000) this.local.clear();
        }
        entry = { current: 0, resetAt: now + timeWindow };
        this.local.set(key, entry);
      }
      entry.current++;
      return { current: entry.current, ttl: Math.max(0, entry.resetAt - now) };
    }
  };
}
