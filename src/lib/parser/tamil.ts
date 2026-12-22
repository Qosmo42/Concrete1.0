// Fixes the usual glyph-mapping damage in Tamil text copied out of textbook PDFs.
const CONS = 'கஙசஞடணதநபமயரலவழளறனஜஷஸஹ'
const C = `[${CONS}]`

export function fixTamil(s: string): string {
  if (!s || !/[\u0B80-\u0BFF]/.test(s)) return s
  s = s.replace(/\ufffd|\u200b/g, '')
  // ப்்பபே -> ப்பே : doubled consonant next to a doubled pulli
  s = s.replace(new RegExp(`(${C})்்(${C})\\2(?=[\\u0BBE-\\u0BCC])`, 'g'), '$1்$2')
  s = s.replace(/்+/g, '்')
  // vowel sign drawn before its consonant: ெச -> செ
  s = s.replace(new RegExp(`(^|[^${CONS}\\u0BCD])([ெேை])(${C})`, 'g'), '$1$3$2')
  // two-part vowels
  s = s.replace(new RegExp(`(${C})ொ`, 'g'), '$1ொ')
  s = s.replace(new RegExp(`(${C})ோ`, 'g'), '$1ோ')
  s = s.replace(new RegExp(`(${C})ௌ`, 'g'), '$1ௌ')
  s = s.replace(/ொா/g, 'ொ').replace(/ோா/g, 'ோ')
  // doubled vowel signs: ாா -> ா
  s = s.replace(/([\u0BBE-\u0BCC])\1+/g, '$1')
  // stray space before a vowel sign or pulli
  s = s.replace(/\s+([\u0BBE-\u0BCD\u0BD7])/g, '$1')
  return s
}

export const hasTamil = (s: string) => /[\u0B80-\u0BFF]/.test(s)
