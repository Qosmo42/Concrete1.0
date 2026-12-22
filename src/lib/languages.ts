import type { LanguageCode } from '../types';

export interface LanguageInfo {
  code: LanguageCode;
  name: string;
  wikiCode: string;
  speechLocale: string;
  instruction: string;
}

export const LANGUAGES: LanguageInfo[] = [
  {
    code: 'auto',
    name: 'Auto-Detect',
    wikiCode: 'en',
    speechLocale: 'en-IN',
    instruction:
      'Detect the user language. If the user writes in Hindi or Hinglish, reply in natural friendly Hinglish (Hindi written in English letters). If the user writes in English, reply in English. If the user writes in another Indian language (Bengali, Tamil, Telugu, Marathi, Kannada, Malayalam, Punjabi, Gujarati, Odia), reply in that same language.',
  },
  {
    code: 'en',
    name: 'English',
    wikiCode: 'en',
    speechLocale: 'en-IN',
    instruction: 'Reply in clear, helpful English.',
  },
  {
    code: 'hi',
    name: 'Hindi',
    wikiCode: 'hi',
    speechLocale: 'hi-IN',
    instruction: 'Reply in natural, friendly Hinglish (Hindi written in English letters) so it is easy to read on all devices.',
  },
  {
    code: 'hinglish',
    name: 'Hinglish',
    wikiCode: 'hi',
    speechLocale: 'hi-IN',
    instruction: 'Reply in natural, friendly Hinglish (Hindi written in English/Roman letters).',
  },
  {
    code: 'bn',
    name: 'Bengali',
    wikiCode: 'bn',
    speechLocale: 'bn-IN',
    instruction: 'Reply in clear Bengali.',
  },
  {
    code: 'ta',
    name: 'Tamil',
    wikiCode: 'ta',
    speechLocale: 'ta-IN',
    instruction: 'Reply in clear Tamil.',
  },
  {
    code: 'te',
    name: 'Telugu',
    wikiCode: 'te',
    speechLocale: 'te-IN',
    instruction: 'Reply in clear Telugu.',
  },
  {
    code: 'mr',
    name: 'Marathi',
    wikiCode: 'mr',
    speechLocale: 'mr-IN',
    instruction: 'Reply in clear Marathi.',
  },
  {
    code: 'kn',
    name: 'Kannada',
    wikiCode: 'kn',
    speechLocale: 'kn-IN',
    instruction: 'Reply in clear Kannada.',
  },
  {
    code: 'ml',
    name: 'Malayalam',
    wikiCode: 'ml',
    speechLocale: 'ml-IN',
    instruction: 'Reply in clear Malayalam.',
  },
  {
    code: 'pa',
    name: 'Punjabi',
    wikiCode: 'pa',
    speechLocale: 'pa-IN',
    instruction: 'Reply in clear Punjabi.',
  },
  {
    code: 'gu',
    name: 'Gujarati',
    wikiCode: 'gu',
    speechLocale: 'gu-IN',
    instruction: 'Reply in clear Gujarati.',
  },
  {
    code: 'or',
    name: 'Odia',
    wikiCode: 'or',
    speechLocale: 'or-IN',
    instruction: 'Reply in clear Odia.',
  },
];

const HINGLISH_MARKERS =
  /\b(kya|hai|hain|kaise|kaisa|kaisi|mera|meri|mere|mujhe|tum|aap|karo|karna|chahiye|nahi|nhi|bhai|yaar|accha|achha|theek|thik|batao|bata|samjhao|samjha|kab|kahan|kyun|kyu|kaun|bohot|bahut|thoda|zyada|pehle|baad|mein|se|ko|ke|ki|ka|aur|lekin|agar|matlab|hota|hoti|raha|rahi|sakta|sakti|wala|wali|wale|namaste|shukriya|dhanyawad|haal)\b/i;

export function detectUserLanguage(text: string, fallback: LanguageCode = 'en'): Exclude<LanguageCode, 'auto'> {
  if (fallback !== 'auto') return fallback;
  const t = text.trim();
  if (!t) return 'en';

  // Unicode script ranges for Indian languages
  if (/[\u0980-\u09FF]/.test(t)) return 'bn';
  if (/[\u0B80-\u0BFF]/.test(t)) return 'ta';
  if (/[\u0C00-\u0C7F]/.test(t)) return 'te';
  if (/[\u0C80-\u0CFF]/.test(t)) return 'kn';
  if (/[\u0D00-\u0D7F]/.test(t)) return 'ml';
  if (/[\u0A00-\u0A7F]/.test(t)) return 'pa';
  if (/[\u0A80-\u0AFF]/.test(t)) return 'gu';
  if (/[\u0B00-\u0B7F]/.test(t)) return 'or';
  if (/[\u0900-\u097F]/.test(t)) {
    if (/\b(आहे|आहेत|नाही|माझे|तुम्ही|मला|कसे|काय|करा|सांगा|मराठी|मध्ये|आणि|पण|किंवा|होते|होता)\b/.test(t) || /ळ/.test(t)) {
      return 'mr';
    }
    return 'hinglish';
  }

  const words = t.toLowerCase().split(/\s+/);
  let hits = 0;
  for (const w of words) {
    if (HINGLISH_MARKERS.test(w)) hits++;
  }
  if (hits >= 2 || (words.length <= 5 && hits >= 1)) {
    return 'hinglish';
  }

  return 'en';
}

export function getLanguageInfo(code: LanguageCode): LanguageInfo {
  return LANGUAGES.find((l) => l.code === code) || LANGUAGES[0];
}
