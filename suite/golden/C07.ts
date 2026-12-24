export type Snap = { id: string; priceCents: number | null; inStock: boolean };
export type Event = { id: string; type: string; fromCents?: number; toCents?: number; dropPct?: number };
export function diffSnapshots(prev: Snap[], curr: Snap[], minDropPct: number): Event[] {
  if (typeof minDropPct !== "number" || !Number.isFinite(minDropPct) || minDropPct < 0) throw new RangeError("minDropPct");
  const P = new Map<string, Snap>(), C = new Map<string, Snap>();
  for (const s of prev) P.set(s.id, s);
  for (const s of curr) C.set(s.id, s);
  const out: Event[] = [];
  for (const id of new Set([...P.keys(), ...C.keys()])) {
    const p = P.get(id), c = C.get(id);
    if (!p && c) out.push({ id, type: "NEW" });
    else if (p && !c) out.push({ id, type: "REMOVED" });
    else if (p && c) {
      if (!p.inStock && c.inStock) out.push({ id, type: "BACK_IN_STOCK" });
      if (p.inStock && !c.inStock) out.push({ id, type: "SOLD_OUT" });
      if (c.inStock && p.priceCents !== null && c.priceCents !== null && p.priceCents > 0 && c.priceCents < p.priceCents) {
        const pct = ((p.priceCents - c.priceCents) / p.priceCents) * 100;
        if (pct >= minDropPct) out.push({ id, type: "PRICE_DROP", fromCents: p.priceCents, toCents: c.priceCents, dropPct: Math.round(pct * 100) / 100 });
      }
    }
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.type < b.type ? -1 : a.type > b.type ? 1 : 0));
}
