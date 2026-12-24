// Language registry. Add a language: create src/i18n/<code>.mjs (copy en.mjs), then register it here.
import es from "./es.mjs";
import en from "./en.mjs";

export const TEXTS = { es, en };
export const DEFAULT_LANGUAGE = "en";

/** Text pack for a project language ("es", "en"…). Unknown codes fall back to English. */
export function getText(code) {
  return TEXTS[code] ?? TEXTS[DEFAULT_LANGUAGE];
}
