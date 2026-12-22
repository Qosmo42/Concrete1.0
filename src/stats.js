// Pure statistics over a normalised day list (oldest → newest; last day = "today").

/** Longest run of consecutive days with count > 0. Ties keep the most recent run. */
export function longestStreak(days) {
  let best = { length: 0, start: null, end: null };
  let runStart = -1;
  for (let i = 0; i <= days.length; i++) {
    const active = i < days.length && days[i].count > 0;
    if (active && runStart < 0) runStart = i;
    if (!active && runStart >= 0) {
      const len = i - runStart;
      if (len >= best.length) best = { length: len, start: days[runStart].date, end: days[i - 1].date };
      runStart = -1;
    }
  }
  return best;
}

/**
 * Current streak, counted back from the last day. If "today" has no
 * contributions yet the day is not over, so the streak is counted up to
 * yesterday instead of being reset to 0.
 */
export function currentStreak(days) {
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--; // empty today: don't break the streak
  let end = i;
  while (i >= 0 && days[i].count > 0) i--;
  const length = end - i;
  if (length <= 0) return { length: 0, start: null, end: null, includesToday: false };
  return {
    length,
    start: days[i + 1].date,
    end: days[end].date,
    includesToday: end === days.length - 1,
  };
}

export function percentile(sortedAsc, p) {
  if (!sortedAsc.length) return 0;
  const idx = Math.min(sortedAsc.length - 1, Math.max(0, Math.ceil(p * sortedAsc.length) - 1));
  return sortedAsc[idx];
}

export function computeStats(days) {
  let total = 0;
  let activeDays = 0;
  let best = { date: null, count: 0 };
  const nonZero = [];
  for (const d of days) {
    total += d.count;
    if (d.count > 0) { activeDays++; nonZero.push(d.count); }
    if (d.count > best.count) best = { date: d.date, count: d.count }; // first max wins
  }
  nonZero.sort((a, b) => a - b);
  return {
    total,
    activeDays,
    quietDays: days.length - activeDays,
    bestDay: best,
    longestStreak: longestStreak(days),
    currentStreak: currentStreak(days),
    p95: percentile(nonZero, 0.95),
  };
}
