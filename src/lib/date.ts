export function toDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toDateKey(dt);
}

export function formatShortDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function formatDayHeading(dateKey: string, todayKey: string = toDateKey()): string {
  const short = formatShortDate(dateKey);
  if (dateKey === todayKey) return `Today · ${short}`;
  if (dateKey === shiftDateKey(todayKey, -1)) return `Yesterday · ${short}`;
  if (dateKey === shiftDateKey(todayKey, 1)) return `Tomorrow · ${short}`;
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const weekday = dt.toLocaleDateString("en-US", { weekday: "short" });
  return `${weekday} · ${short}`;
}

export type MealSlot = "Morning" | "Midday/Lunch" | "Afternoon/Dinner" | "Evening" | "Late night";

/** Morning 06:00-11:00, Midday/Lunch 11-15, Afternoon/Dinner 15-19, Evening 19-21:30, Late night 21:30-06. */
export function getMealSlot(hours: number, minutes = 0): MealSlot {
  const t = hours * 60 + minutes;
  if (t >= 360 && t < 660) return "Morning";
  if (t >= 660 && t < 900) return "Midday/Lunch";
  if (t >= 900 && t < 1140) return "Afternoon/Dinner";
  if (t >= 1140 && t < 1290) return "Evening";
  return "Late night";
}

export function getLocalTimeContext(now: Date = new Date()): { localTime: string; timeOfDay: MealSlot } {
  const h = now.getHours();
  const m = now.getMinutes();
  return { localTime: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`, timeOfDay: getMealSlot(h, m) };
}

export function makeId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
