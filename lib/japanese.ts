import { romaji } from "./romaji";

const KATAKANA_PATTERN = /[\u30A0-\u30FF\uFF66-\uFF9D]/;

export function containsKatakana(text: string): boolean {
  return KATAKANA_PATTERN.test(text);
}

/**
 * Tambahkan romaji dalam tanda kurung setelah kata Jepang (hiragana)
 * pada teks penjelasan, contoh: "Kata ともだち berarti teman."
 * menjadi "Kata ともだち (tomodachi) berarti teman."
 */
export function withRomaji(text: string): string {
  return text.replace(/[\u3040-\u309f]{2,}/g, (match, offset: number) => {
    const after = text.slice(offset + match.length).trimStart();
    if (/^[（(]/.test(after)) return match;
    return `${match} (${romaji(match)})`;
  });
}

