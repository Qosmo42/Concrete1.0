import { addDays, parseISODate } from '../dates.js';

export const SCHEMA_VERSION = 1;
const TOTAL_KEYS = ['commits', 'pullRequests', 'issues', 'reviews'];

function nonNegInt(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * Build the canonical world-data object used by every renderer.
 * Missing days inside [from, to] are filled with 0; days outside are dropped.
 */
export function normalize({ user, isSample, from, to, range, days, totals, generatedAt }) {
  from ??= range?.from;
  to ??= range?.to;
  parseISODate(from);
  parseISODate(to);
  if (from > to) throw new Error('from must be <= to');

  const byDate = new Map();
  for (const d of days ?? []) {
    if (d && typeof d.date === 'string' && d.date >= from && d.date <= to) {
      byDate.set(d.date, (byDate.get(d.date) ?? 0) + nonNegInt(d.count));
    }
  }
  const out = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    out.push({ date, count: byDate.get(date) ?? 0 });
  }

  const t = {};
  for (const k of TOTAL_KEYS) t[k] = nonNegInt(totals?.[k]);

  return {
    schema: SCHEMA_VERSION,
    user: String(user ?? ''),
    isSample: Boolean(isSample),
    generatedAt: generatedAt ?? new Date().toISOString(),
    range: { from, to },
    days: out,
    totals: t,
  };
}
