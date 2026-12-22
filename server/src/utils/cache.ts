import { redis } from '../config/redis';

// The shared Redis client waits forever when Redis is down (BullMQ needs that),
// so every cache call gets a timeout and the app falls back to MongoDB.
function withTimeout<T>(p: Promise<T>, ms = 1500): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('Redis timeout')), ms)),
  ]);
}

export const analyticsKey = (projectId: string) => `analytics:project:${projectId}`;

export async function cached<T>(
  key: string,
  ttlSeconds: number,
  fn: () => Promise<T>
): Promise<{ data: T; hit: boolean }> {
  try {
    const raw = await withTimeout(redis.get(key));
    if (raw) return { data: JSON.parse(raw) as T, hit: true };
  } catch (err: any) {
    console.error('Cache read failed:', err.message);
  }

  const data = await fn();

  withTimeout(redis.set(key, JSON.stringify(data), 'EX', ttlSeconds)).catch((err) =>
    console.error('Cache write failed:', err.message)
  );

  return { data, hit: false };
}

export function invalidate(key: string) {
  withTimeout(redis.del(key)).catch((err) => console.error('Cache invalidate failed:', err.message));
}