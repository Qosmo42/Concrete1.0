// Date helpers. All dates are plain 'YYYY-MM-DD' strings interpreted in UTC,
// so results never depend on the machine's local timezone.

export function toISODate(d) {
  return d.toISOString().slice(0, 10);
}

export function parseISODate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(`Invalid date: ${JSON.stringify(s)}`);
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || toISODate(d) !== s) throw new Error(`Invalid date: ${JSON.stringify(s)}`);
  return d;
}

export function addDays(iso, n) {
  const d = parseISODate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toISODate(d);
}

/**
 * The window Isleforge shows: 52 weeks, Sunday-aligned like GitHub's graph,
 * ending on `today` (the current, possibly partial, week is the last island).
 */
export function yearWindow(today) {
  const t = parseISODate(today);
  const sunday = addDays(today, -t.getUTCDay());
  return { from: addDays(sunday, -51 * 7), to: today };
}
