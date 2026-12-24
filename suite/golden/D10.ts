type Opts<V> = { ttlMs: number; staleMs: number; max: number; now: () => number; load: (key: string) => Promise<V> };
export function makeCache<V>({ ttlMs, staleMs, max, now, load }: Opts<V>) {
  const stored = new Map<string, { value: V; at: number }>();
  const inflight = new Map<string, Promise<V>>();
  const alive = (e: { at: number }) => now() - e.at < ttlMs + staleMs;
  function start(key: string): Promise<V> {
    const pending = inflight.get(key);
    if (pending) return pending;
    const p: Promise<V> = (async () => load(key))().then(
      (value) => {
        if (inflight.get(key) === p) {
          inflight.delete(key);
          for (const [k, e] of stored) if (!alive(e)) stored.delete(k);
          stored.delete(key);
          stored.set(key, { value, at: now() });
          while (stored.size > max) stored.delete(stored.keys().next().value as string);
        }
        return value;
      },
      (err) => { if (inflight.get(key) === p) inflight.delete(key); throw err; });
    inflight.set(key, p);
    return p;
  }
  return {
    get(key: string): Promise<V> {
      const hit = stored.get(key);
      if (!hit || !alive(hit)) { stored.delete(key); return start(key); }
      stored.delete(key);
      stored.set(key, hit);
      if (now() - hit.at >= ttlMs) start(key).catch(() => {});
      return Promise.resolve(hit.value);
    },
    invalidate(key: string) { stored.delete(key); inflight.delete(key); },
    size: () => [...stored.values()].filter(alive).length,
  };
}
