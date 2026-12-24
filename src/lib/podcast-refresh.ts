import { dailyMixDay } from "./daily-mix";

export function podcastRefreshWindow(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" }).format(now));
  return { due: hour === 6, day: dailyMixDay(now) };
}