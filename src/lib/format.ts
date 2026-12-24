import type { FactValue } from '../types';

const PCT_FIELDS = new Set(['fgPct', 'threePct', 'ftPct']);

export function isEmpty(v: FactValue | undefined): boolean {
  return v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
}

export function formatValue(v: FactValue | undefined, field?: string): string {
  if (isEmpty(v)) return '';
  if (Array.isArray(v)) return v.join('; ');
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number' && field && PCT_FIELDS.has(field)) return `${v.toFixed(1)}%`;
  return String(v);
}

/** Parse text typed into an editor back into a FactValue. Lines / semicolons → arrays. */
export function parseValue(text: string, prev: FactValue): FactValue {
  const t = text.trim();
  if (t === '') return null;
  if (Array.isArray(prev) || t.includes('\n')) return t.split(/\n|;/).map((s) => s.trim()).filter(Boolean);
  if (typeof prev === 'number' || (prev === null && /^-?\d+(\.\d+)?$/.test(t))) {
    const n = Number(t);
    if (!Number.isNaN(n)) return n;
  }
  if (t.toLowerCase() === 'yes' && typeof prev === 'boolean') return true;
  if (t.toLowerCase() === 'no' && typeof prev === 'boolean') return false;
  return t;
}

export function fmtDate(iso: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', opts);
}

export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function sample<T>(arr: T[], n: number): T[] {
  return shuffle(arr).slice(0, n);
}

export function pct(n: number, d: number): number {
  return d === 0 ? 0 : Math.round((n / d) * 100);
}
