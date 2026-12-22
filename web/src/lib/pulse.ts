/** A tiny bus: the live stream announces each scored payment, the background draws it. */
export type Pulse = { decision: string; risk: number };
type Listener = (p: Pulse[]) => void;

const listeners = new Set<Listener>();

export function onPulse(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function emitPulse(p: Pulse[]): void {
  if (p.length) listeners.forEach((fn) => fn(p));
}
