import { cap, locale, plural, tr } from './i18n.js';

export { cap, plural, tr };

const DAY = 86400000;
const STYLES = {
  long: { weekday: 'long', day: 'numeric', month: 'long' },
  short: { weekday: 'short', day: 'numeric', month: 'short' },
  weekday: { weekday: 'long' },
  letters: { weekday: 'short' },
  month: { month: 'long', year: 'numeric' },
};
const made = new Map();
function show(day, style) {
  const key = `${locale()} ${style}`;
  if (!made.has(key)) made.set(key, new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...STYLES[style] }));
  return made.get(key).format(day * DAY);
}

/** Monday to Sunday. Day 4 was a Monday. */
export const weekdays = () => [0, 1, 2, 3, 4, 5, 6].map((i) => show(4 + i, 'letters'));
export const weekday = (day) => (day + 3) % 7;
export const dayNumber = (day) => new Date(day * DAY).getUTCDate();
export const weekdayName = (i) => show(4 + i, 'weekday');
export const longDate = (day) => show(day, 'long');
export const monthName = (day) => show(day, 'month');
/** The first day of the month that is `step` months away. */
export function firstOfMonth(day, step = 0) {
  const date = new Date(day * DAY);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + step, 1) / DAY;
}
/** The same weekday in another month: from the first Saturday to the first Saturday. */
export function inMonth(day, step) {
  const first = firstOfMonth(day, step);
  const target = first + ((weekday(day) - weekday(first) + 7) % 7) + 7 * Math.floor((dayNumber(day) - 1) / 7);
  return target < firstOfMonth(day, step + 1) ? target : target - 7;
}
export const toInput = (day) => new Date(day * DAY).toISOString().slice(0, 10);
export const fromInput = (value) => (value ? Math.round(Date.parse(`${value}T00:00:00Z`) / DAY) : null);

// The texts below fit in the middle of a sentence. Use cap() at the start of one.
export function relativeDay(day, today) {
  const d = day - today;
  if (d === 0) return tr('today');
  if (d === -1) return tr('yesterday');
  if (d === 1) return tr('tomorrow');
  return show(day, d > 0 && d < 7 ? 'weekday' : 'short');
}
export function dueText(task) {
  if (task.pendingDay != null) return tr('waiting for approval');
  if (task.once && task.start == null) return tr('whenever it fits');
  if (task.dueIn < 0) return tr('{days} late', { days: plural(-task.dueIn, 'day') });
  if (task.dueIn === 0) return tr('due today');
  if (task.dueIn === 1) return tr('due tomorrow');
  return tr('due in {n} days', { n: task.dueIn });
}

export const UNITS = [['day', 1], ['week', 7], ['month', 30], ['year', 365]];
export function splitInterval(every) {
  const [unit, size] = [...UNITS].reverse().find(([, n]) => every % n === 0);
  return { count: every / size, unit };
}
export const NTHS = [[1, 'first'], [2, 'second'], [3, 'third'], [4, 'fourth'], [5, 'last']];
export const monthsIn = (every) => Math.max(1, Math.round((every * 12) / 365));
export function everyText({ every, weekday: on, nth, once }) {
  if (once) return tr('Once');
  if (on != null) {
    const n = nth == null ? Math.max(1, Math.round(every / 7)) : monthsIn(every);
    const gaps = { n, weekday: weekdayName(on), nth: nth && tr(NTHS[nth - 1][1]) };
    if (nth == null) return tr(n === 1 ? 'Every {weekday}' : 'Every {n} weeks on {weekday}', gaps);
    return tr(n === 1 ? 'Every {nth} {weekday} of the month' : 'Every {n} months on the {nth} {weekday}', gaps);
  }
  const { count, unit } = splitInterval(every);
  return count === 1 ? tr(`Every ${unit}`) : tr(`Every {n} ${unit}s`, { n: count });
}

export const level = (clean) => (clean == null ? 'none' : clean >= 0.7 ? 'good' : clean >= 0.45 ? 'fair' : 'poor');
const LEVEL_TEXT = { none: 'No tasks yet', good: 'Dust-free', fair: 'Getting dusty', poor: 'Bunny alert' };
export const levelText = (clean) => tr(LEVEL_TEXT[level(clean)]);
export const timeOf = (ms) => new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(ms);
