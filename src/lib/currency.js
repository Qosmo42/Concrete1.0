export const MAX_MINOR_UNITS = 2_000_000_000;
const digitMap = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
  "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
  "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
};

export function parseMinorUnits(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const normalized = String(value)
    .replace(/[٠-٩۰-۹]/g, (digit) => digitMap[digit])
    .replace("٫", ".");
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(minor) && minor <= MAX_MINOR_UNITS ? minor : null;
}

export function fromMinorUnits(minorUnits) {
  if (!Number.isSafeInteger(minorUnits) || minorUnits < 0 || minorUnits > MAX_MINOR_UNITS)
    throw new RangeError("Minor units must be a non-negative supported safe integer.");
  return minorUnits / 100;
}

export function formatCurrency(minorUnits, language = "en") {
  const amount = fromMinorUnits(minorUnits);
  return formatILS(amount, language);
}

export function formatAggregateCurrency(minorUnits, language = "en") {
  if (!Number.isSafeInteger(minorUnits) || minorUnits < 0) {
    throw new RangeError("Aggregate minor units must be a non-negative safe integer.");
  }
  return formatILS(minorUnits / 100, language);
}

function formatILS(amount, language) {
  const locale = language === "ar" ? "ar-PS" : "en-IL";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "ILS",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
