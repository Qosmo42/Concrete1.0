import type { Dashboard, Instrument, ModelKey, Num, PeerWindow } from "../types/dashboard";

export type Range = { start: string; end: string };

export type Preset = "oos" | "full" | "last1y" | "covid19" | "adani_hindenburg";

/** Inclusive index bounds of [start, end] within sorted ISO dates; null if nothing falls inside. */
export function rangeIndices(dates: string[], r: Range): [number, number] | null {
  let i0 = -1;
  let i1 = -1;
  for (let i = 0; i < dates.length; i++) {
    if (dates[i] >= r.start && dates[i] <= r.end) {
      if (i0 < 0) i0 = i;
      i1 = i;
    }
  }
  return i0 < 0 ? null : [i0, i1];
}

export function slice<T>(xs: T[], idx: [number, number] | null): T[] {
  return idx ? xs.slice(idx[0], idx[1] + 1) : [];
}

export function presetRange(d: Dashboard, inst: Instrument, p: Preset): Range {
  const dates = inst.series.dates;
  if (p === "full") return { start: dates[0], end: dates[dates.length - 1] };
  if (p === "oos") return { start: d.margin.oos_start, end: d.margin.oos_end };
  if (p === "last1y") {
    const end = dates[dates.length - 1];
    const y = String(Number(end.slice(0, 4)) - 1) + end.slice(4);
    return { start: y, end };
  }
  const w = d.margin.stress_windows.find((s) => s.key === p);
  return w ? { start: w.start, end: w.end } : { start: dates[0], end: dates[dates.length - 1] };
}

export function clampRange(dates: string[], r: Range): Range {
  const lo = dates[0];
  const hi = dates[dates.length - 1];
  const start = r.start < lo ? lo : r.start > hi ? hi : r.start;
  const end = r.end > hi ? hi : r.end < lo ? lo : r.end;
  return start <= end ? { start, end } : { start: end, end: start };
}

export function datesInRange(dates: string[], r: Range): string[] {
  return dates.filter((x) => x >= r.start && x <= r.end);
}

export function findInstrument(d: Dashboard, name: string): Instrument {
  return d.margin.instruments.find((i) => i.name === name) ?? d.margin.instruments[0];
}

export function backtestFor(inst: Instrument, model: ModelKey, level: number) {
  return inst.backtests.find((b) => b.model === model && b.level === level);
}

export function countAvailable(xs: Num[]): number {
  return xs.reduce<number>((n, x) => (x === null ? n : n + 1), 0);
}

/** Stock-level search across a peer window: case-insensitive on ticker and sector. */
export function filterMembers(w: PeerWindow, query: string, tier: number | null) {
  const q = query.trim().toLowerCase();
  return w.members.filter(
    (m) =>
      (tier === null || m.tier === tier) &&
      (!q || m.stock.toLowerCase().includes(q) || (m.sector ?? "").toLowerCase().includes(q)),
  );
}

export function sortBy<T>(xs: T[], key: (x: T) => number | string, dir: "asc" | "desc" = "asc"): T[] {
  const s = [...xs].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
  return dir === "asc" ? s : s.reverse();
}

/** Tier history of one stock across all windows (null where the stock was not clustered). */
export function tierPath(d: Dashboard, stock: string): { window: string; tier: number | null; cluster: number | null }[] {
  return d.peer.windows.map((w) => {
    const m = w.members.find((x) => x.stock === stock);
    return { window: w.name, tier: m ? m.tier : null, cluster: m ? m.cluster : null };
  });
}
