// In-page event log. Events stay in the browser; this is what a team dashboard would receive.
export interface TelemetryEvent {
  t: number;
  name: string;
  plain: string;
  tone: "info" | "good" | "ask" | "bad";
  props: Record<string, string | number | boolean | null>;
}

type Listener = (events: TelemetryEvent[]) => void;
const events: TelemetryEvent[] = [];
const listeners = new Set<Listener>();
const start = performance.now();

let muted = false;
/** The test set mutes the log so it shows only what a visitor did. */
export function setMuted(m: boolean) {
  muted = m;
}

export function track(name: string, plain: string, tone: TelemetryEvent["tone"], props: TelemetryEvent["props"] = {}) {
  if (muted) return;
  events.push({ t: Math.round(performance.now() - start), name, plain, tone, props });
  if (events.length > 400) events.shift();
  const snapshot = [...events];
  listeners.forEach((l) => l(snapshot));
}

export function subscribe(l: Listener) {
  listeners.add(l);
  l([...events]);
  return () => {
    listeners.delete(l);
  };
}
