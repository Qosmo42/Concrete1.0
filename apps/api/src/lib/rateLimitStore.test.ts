/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { describe, expect, it, vi } from "vitest";
import type { Redis } from "ioredis";
import { createRateLimitStore } from "./rateLimitStore";

const incr = (store: { incr: (...a: never[]) => void }, key: string, win = 60_000) =>
  new Promise<{ current: number; ttl: number }>((resolve, reject) =>
    (store.incr as (k: string, cb: (e: Error | null, r?: never) => void, w: number) => void)(
      key,
      (e, r) => (e ? reject(e) : resolve(r as never)),
      win,
    ),
  );

describe("rate limit store", () => {
  it("counts in Redis and namespaces keys per route", async () => {
    const evalFn = vi.fn(async () => [3, 42_000]);
    const Store = createRateLimitStore({ eval: evalFn } as unknown as Redis, vi.fn());
    const store = new Store().child({ routeInfo: { method: "POST", url: "/auth/login" } } as never);
    expect(await incr(store as never, "1.2.3.4")).toEqual({ current: 3, ttl: 42_000 });
    expect(evalFn.mock.calls[0]).toContain("openmodmail:rl:POST/auth/login-1.2.3.4");
  });

  it("falls back to local counting when Redis fails, and keeps enforcing the window", async () => {
    const onError = vi.fn();
    const evalFn = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    });
    const Store = createRateLimitStore({ eval: evalFn } as unknown as Redis, onError);
    const store = new Store();
    const counts: number[] = [];
    for (let i = 0; i < 4; i++) counts.push((await incr(store as never, "ip")).current);
    expect(counts).toEqual([1, 2, 3, 4]); // still counting, so limits still trigger
    expect(onError).toHaveBeenCalledTimes(4);
    expect((await incr(store as never, "other")).current).toBe(1); // separate keys
  });

  it("starts a new local window after it expires", async () => {
    vi.useFakeTimers();
    try {
      const Store = createRateLimitStore(
        {
          eval: async () => {
            throw new Error("down");
          },
        } as unknown as Redis,
        vi.fn(),
      );
      const store = new Store();
      await incr(store as never, "ip", 1000);
      await incr(store as never, "ip", 1000);
      vi.advanceTimersByTime(1500);
      expect((await incr(store as never, "ip", 1000)).current).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
