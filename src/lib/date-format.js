export function formatLocalDate(value, language = "en", options = {}) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new RangeError("A valid date is required.");
  const locale = language === "ar" ? "ar-PS" : "en-IL";
  return new Intl.DateTimeFormat(locale, options).format(date);
}
