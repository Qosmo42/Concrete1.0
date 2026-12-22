// Plain-text descriptions shared by the SVG aria-label and the web page.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2026-04-16' → 'Apr 16, 2026' (or 'Apr 16' when short). Locale-independent. */
export function formatDate(iso, short = false) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return short ? `${MONTHS[m - 1]} ${d}` : `${MONTHS[m - 1]} ${d}, ${y}`;
}

export function describeWorld(world) {
  const s = world.stats;
  const who = world.isSample ? 'Sample data (not a real person)' : `GitHub user ${world.user}`;
  const best = s.bestDay.count ? `best day ${s.bestDay.count} on ${formatDate(s.bestDay.date)}` : 'no best day yet';
  return `Isleforge world for ${who}, ${formatDate(world.range.from)} to ${formatDate(world.range.to)}: `
    + `${s.total} contributions on ${s.activeDays} active days, longest streak ${s.longestStreak.length} days, `
    + `current streak ${s.currentStreak.length} days, ${best}.`;
}
