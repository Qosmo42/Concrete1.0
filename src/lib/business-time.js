function formatter(timeZone, withTime = false) {
  return new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" } : {}),
  });
}

function partsForDate(date, timeZone, withTime = false) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new TypeError("A valid Date is required.");
  }
  const parts = Object.fromEntries(
    formatter(timeZone, withTime)
      .formatToParts(date)
      .filter(({ type }) => type !== "literal")
      .map(({ type, value }) => [type, Number(value)]),
  );
  return parts;
}

function keyFromParts({ year, month, day }) {
  return `${String(year).padStart(4, "0")}${String(month).padStart(2, "0")}${String(day).padStart(2, "0")}`;
}

function dateKeyParts(dateKey) {
  if (!/^\d{8}$/.test(dateKey)) throw new RangeError("Business date must use YYYYMMDD.");
  const parts = {
    year: Number(dateKey.slice(0, 4)),
    month: Number(dateKey.slice(4, 6)),
    day: Number(dateKey.slice(6, 8)),
  };
  const check = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  if (
    check.getUTCFullYear() !== parts.year ||
    check.getUTCMonth() + 1 !== parts.month ||
    check.getUTCDate() !== parts.day
  ) {
    throw new RangeError("Business date is invalid.");
  }
  return parts;
}

function zonedMidnightToUtc(parts, timeZone) {
  const target = Date.UTC(parts.year, parts.month - 1, parts.day);
  let candidate = target;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const local = partsForDate(new Date(candidate), timeZone, true);
    const represented = Date.UTC(
      local.year,
      local.month - 1,
      local.day,
      local.hour,
      local.minute,
      local.second,
    );
    const adjustment = target - represented;
    if (adjustment === 0) return new Date(candidate);
    candidate += adjustment;
  }
  const resolved = partsForDate(new Date(candidate), timeZone, true);
  if (resolved.year !== parts.year || resolved.month !== parts.month || resolved.day !== parts.day || resolved.hour !== 0) {
    throw new RangeError("Could not resolve business midnight in the configured time zone.");
  }
  return new Date(candidate);
}

export function getBusinessDateKey(date = new Date(), timeZone = BUSINESS_TIME_ZONE) {
  return keyFromParts(partsForDate(date, timeZone));
}

export function getBusinessDayRangeForKey(dateKey, timeZone = BUSINESS_TIME_ZONE) {
  const startParts = dateKeyParts(dateKey);
  const nextDate = new Date(Date.UTC(startParts.year, startParts.month - 1, startParts.day + 1));
  const endParts = {
    year: nextDate.getUTCFullYear(),
    month: nextDate.getUTCMonth() + 1,
    day: nextDate.getUTCDate(),
  };
  return {
    dateKey,
    start: zonedMidnightToUtc(startParts, timeZone),
    end: zonedMidnightToUtc(endParts, timeZone),
  };
}

export function getBusinessDayRange(date = new Date(), timeZone = BUSINESS_TIME_ZONE) {
  return getBusinessDayRangeForKey(getBusinessDateKey(date, timeZone), timeZone);
}

export function getRecentBusinessDateKeys(date = new Date(), timeZone = BUSINESS_TIME_ZONE, count = 7) {
  if (!Number.isSafeInteger(count) || count < 1 || count > 366) {
    throw new RangeError("Business date count must be between 1 and 366.");
  }
  const today = dateKeyParts(getBusinessDateKey(date, timeZone));
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day - count + index + 1));
    return keyFromParts({
      year: day.getUTCFullYear(),
      month: day.getUTCMonth() + 1,
      day: day.getUTCDate(),
    });
  });
}

export function formatBusinessDateKey(dateKey, language = "en", options = {}) {
  const { year, month, day } = dateKeyParts(dateKey);
  return new Intl.DateTimeFormat(language === "ar" ? "ar-PS" : "en-IL", {
    ...options,
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}

export function formatBusinessDateTime(date, language = "en", timeZone = BUSINESS_TIME_ZONE) {
  return new Intl.DateTimeFormat(language === "ar" ? "ar-PS" : "en-IL", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(new Date(date));
}
import { BUSINESS_TIME_ZONE } from "@/config/business-time";

