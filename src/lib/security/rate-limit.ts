import { createHash } from "crypto";

interface RateLimitEntry {
  timestamps: number[];
}

const rateLimitStore = new Map<string, RateLimitEntry>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  retryAfterSeconds: number;
}

export function extractClientIp(headers: Headers): string {
  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0].trim();
  }
  const realIp = headers.get("x-real-ip");
  if (realIp) {
    return realIp.trim();
  }
  return "127.0.0.1";
}

export function hashIp(ip: string): string {
  return createHash("sha256").update(ip).digest("hex").slice(0, 16);
}

/**
 * Sliding-window per-IP rate limiter.
 * Also supports resetting in unit tests.
 */
export function checkRateLimit(
  bucketKey: string,
  limit: number,
  windowMs: number,
  nowMs: number = Date.now()
): RateLimitResult {
  const cutoff = nowMs - windowMs;
  const existing = rateLimitStore.get(bucketKey)?.timestamps ?? [];
  const active = existing.filter((ts) => ts > cutoff);

  if (active.length >= limit) {
    const oldest = active[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - nowMs) / 1000)
    );
    rateLimitStore.set(bucketKey, { timestamps: active });
    return {
      allowed: false,
      remaining: 0,
      limit,
      retryAfterSeconds,
    };
  }

  active.push(nowMs);
  rateLimitStore.set(bucketKey, { timestamps: active });

  return {
    allowed: true,
    remaining: Math.max(0, limit - active.length),
    limit,
    retryAfterSeconds: 0,
  };
}

export function resetRateLimiterForTests(): void {
  rateLimitStore.clear();
}

