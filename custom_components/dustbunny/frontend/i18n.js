// Texts in the language of the person using the app. The English text is the key.
import { NL } from './nl.js';

const ENGLISH = { locale: 'en-GB', texts: {} };
const LANGUAGES = { nl: { locale: 'nl-NL', texts: NL } };
let current = ENGLISH;

/** Follow Home Assistant. Languages without a translation get English. */
export function setLanguage(tag) {
  current = LANGUAGES[String(tag ?? '').toLowerCase().split('-')[0]] ?? ENGLISH;
}
export const locale = () => current.locale;

/** Translate a text, and fill in its {gaps}. */
export function tr(text, gaps = {}) {
  return (current.texts[text] ?? text).replace(/\{(\w+)\}/g, (gap, name) => gaps[name] ?? gap);
}
/** plural(2, 'chore') uses the text '{n} chores'. */
export const plural = (n, word) => tr(n === 1 ? `{n} ${word}` : `{n} ${word}s`, { n });

/** For the start of a sentence. */
export const cap = (text) => text.charAt(0).toLocaleUpperCase(current.locale) + text.slice(1);
