export interface Rule {
  start: string; freq: "DAILY" | "WEEKLY" | "MONTHLY"; interval?: number; count?: number; until?: string;
  byDay?: string[]; byMonthDay?: number[]; exclude?: string[]; shift?: "NONE" | "NEXT_WORKDAY"; holidays?: string[];
}
const DAY = 86400000;
const NAMES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const toMs = (s: string) => Date.parse(s + "T00:00:00Z");
const toStr = (n: number) => new Date(n).toISOString().slice(0, 10);
const dow = (n: number) => new Date(n).getUTCDay();

export function expandRule(r: Rule, from: string, to: string): string[] {
  const interval = r.interval ?? 1;
  const bad = (c: boolean, m: string) => { if (c) throw new RangeError(m); };
  bad(!Number.isInteger(interval) || interval < 1, "interval");
  bad(r.count !== undefined && (!Number.isInteger(r.count) || r.count < 1), "count");
  bad(r.count !== undefined && r.until !== undefined, "count and until");
  bad(!!r.byDay && !!r.byMonthDay, "byDay and byMonthDay");
  bad(!!r.byMonthDay && r.freq !== "MONTHLY", "byMonthDay");
  const start = toMs(r.start), end = toMs(to), begin = toMs(from);
  const until = r.until === undefined ? Infinity : toMs(r.until);
  const days = (r.byDay ?? []).map((s) => {
    const m = /^(-?[1-5])?(SU|MO|TU|WE|TH|FR|SA)$/.exec(s);
    if (!m || (m[1] && r.freq !== "MONTHLY")) throw new RangeError("byDay");
    return { n: m[1] ? Number(m[1]) : 0, d: NAMES.indexOf(m[2]) };
  });
  const excluded = new Set(r.exclude ?? []), holidays = new Set(r.holidays ?? []);
  const out = new Set<string>();
  let seen = 0;
  const s0 = new Date(start);
  const weekStart = start - ((dow(start) + 6) % 7) * DAY;
  for (let p = 0; ; p += interval) {
    let cand: number[] = [], periodStart: number;
    if (r.freq === "DAILY") {
      periodStart = start + p * DAY;
      if (!r.byDay || days.some((x) => x.d === dow(periodStart))) cand = [periodStart];
    } else if (r.freq === "WEEKLY") {
      periodStart = weekStart + p * 7 * DAY;
      const ds = r.byDay ? days.map((x) => x.d) : [dow(start)];
      cand = ds.map((d) => periodStart + ((d + 6) % 7) * DAY);
    } else {
      periodStart = Date.UTC(s0.getUTCFullYear(), s0.getUTCMonth() + p, 1);
      const next = Date.UTC(s0.getUTCFullYear(), s0.getUTCMonth() + p + 1, 1);
      const len = Math.round((next - periodStart) / DAY);
      if (r.byDay) {
        for (const { n, d } of days) {
          const all: number[] = [];
          for (let k = 0; k < len; k++) if (dow(periodStart + k * DAY) === d) all.push(periodStart + k * DAY);
          if (n === 0) cand.push(...all);
          else { const x = n > 0 ? all[n - 1] : all[all.length + n]; if (x !== undefined) cand.push(x); }
        }
      } else {
        for (const d of r.byMonthDay ?? [s0.getUTCDate()]) {
          const k = d > 0 ? d : len + 1 + d;
          if (k >= 1 && k <= len) cand.push(periodStart + (k - 1) * DAY);
        }
      }
    }
    if (periodStart > end || periodStart > until) break;
    for (const c of [...new Set(cand)].sort((a, b) => a - b)) {
      if (c < start) continue;
      if (c > until || (r.count !== undefined && seen >= r.count)) return finish();
      seen++;
      if (excluded.has(toStr(c))) continue;
      let x = c;
      if (r.shift === "NEXT_WORKDAY") while (dow(x) === 0 || dow(x) === 6 || holidays.has(toStr(x))) x += DAY;
      if (x >= begin && x <= end) out.add(toStr(x));
    }
    if (r.count !== undefined && seen >= r.count) break;
  }
  return finish();
  function finish() { return [...out].sort(); }
}
