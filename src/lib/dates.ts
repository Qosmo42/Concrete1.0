import type { Duration, Part, SlotKey } from "../../shared/contract.ts";

// Event dates are plain calendar dates. Reading and writing them as UTC keeps them from shifting.
const parse = (date: string) => new Date(`${date}T00:00:00Z`);

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options });
  return (date: string) => formatter.format(parse(date));
};

/** "Sat 9 Jan" */
export const shortDate = format({ weekday: "short", day: "numeric", month: "short" });
const weekday = format({ weekday: "long" });
const dayMonthYear = format({ day: "numeric", month: "long", year: "numeric" });
/** "Saturday 9 January 2027" (the built-in format adds a comma, which reads badly in a label) */
export const longDate = (date: string) => `${weekday(date)} ${dayMonthYear(date)}`;

export function splitSlot(slot: SlotKey): { date: string; part: string | null } {
  const [date = slot, part = null] = slot.split("/");
  return { date, part };
}

const describe = (slots: SlotKey[], name: (date: string) => string): string => {
  const [first, last] = [slots[0], slots.at(-1)];
  if (!first || !last) return "";
  const { date, part } = splitSlot(first);
  if (part) return `${name(date)} ${part}`;
  return first === last ? name(date) : `${name(date)} to ${name(last)}`;
};

/** "Sat 9 Jan evening" or "Sat 9 Jan to Sun 10 Jan" */
export const shortWindow = (slots: SlotKey[]) => describe(slots, shortDate);
/** "Saturday 9 January 2027 evening" */
export const longWindow = (slots: SlotKey[]) => describe(slots, longDate);

export const PART_LABELS: Record<Part, string> = {
  morning: "Morning",
  afternoon: "Afternoon",
  evening: "Evening",
};

export function durationLabel(duration: NonNullable<Duration>): string {
  const unit = duration.value === 1 ? duration.unit.slice(0, -1) : duration.unit;
  return `About ${duration.value} ${unit}`;
}
