// Fixed days: a weekday, every few weeks or only the nth of a month. Mirrors logic.py.
import { weekday } from './format.js';

export const LAST = 5;
/** A number of months as days, for `every`. */
export const inMonths = (n) => Math.floor((n * 365) / 12);
const date = (day) => new Date(day * 86400000);
/** How many days early still counts for a fixed day. */
const slack = (nth) => (nth == null ? 3 : 14);

export function fallsOn(day, t) {
  if (weekday(day) !== t.weekday) return false;
  if (t.nth == null) return true;
  if (t.nth === LAST) return date(day + 7).getUTCMonth() !== date(day).getUTCMonth();
  return Math.ceil(date(day).getUTCDate() / 7) === t.nth;
}

/** Days to choose from for the next time: one whole interval, and at least a few. */
export function nextDays(t, today, lastDone) {
  const days = [];
  const count = Math.max(6, Math.round(t.every / (t.nth == null ? 7 : 30.4)) + 1);
  for (let day = lastDone == null ? today : Math.max(today, lastDone + slack(t.nth) + 1); days.length < count; day++) if (fallsOn(day, t)) days.push(day);
  return days;
}

/** The day to propose: the next one that keeps the rhythm. */
export function usualDay(t, today, lastDone) {
  const days = nextDays(t, today, lastDone);
  return (lastDone != null && days.find((day) => day >= lastDone + t.every - slack(t.nth))) || days[0];
}
