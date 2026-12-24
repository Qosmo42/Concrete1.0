import { dailyMixDay } from "./daily-mix";
/** Both UTC candidates are scheduled; only the Eastern 4 a.m. hour does work. */
export function morningWindow(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" }).format(now));
  return { due: hour === 4, day: dailyMixDay(now) };
}
