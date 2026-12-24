interface BucketEntry {
  timestamps: number[];
}

/**
 * High-speed Sliding Window Rate Limiter per key (socketId or salted ipHash).
 * Prevents chat flooding, queue spam, and WebRTC signaling storms.
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, BucketEntry>();

  public allow(key: string, maxRequests: number, windowMs: number): boolean {
    const now = Date.now();
    const cutoff = now - windowMs;
    let entry = this.buckets.get(key);
    if (!entry) {
      entry = { timestamps: [now] };
      this.buckets.set(key, entry);
      return true;
    }

    // Evict expired timestamps in O(k)
    let firstValid = 0;
    while (
      firstValid < entry.timestamps.length &&
      entry.timestamps[firstValid] <= cutoff
    ) {
      firstValid += 1;
    }
    if (firstValid > 0) {
      entry.timestamps.splice(0, firstValid);
    }

    if (entry.timestamps.length >= maxRequests) {
      return false;
    }
    entry.timestamps.push(now);
    return true;
  }

  public prune(olderThanMs = 60_000): void {
    const cutoff = Date.now() - olderThanMs;
    for (const [key, entry] of this.buckets.entries()) {
      const latest = entry.timestamps[entry.timestamps.length - 1] ?? 0;
      if (latest < cutoff) {
        this.buckets.delete(key);
      }
    }
  }
}
