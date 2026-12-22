import { brandById } from '../data/brands';
import { categoryLabel } from '../data/categories';
import type { Card } from '../types';
import { digitsOnly } from './utils';

const collator = new Intl.Collator('ru', { sensitivity: 'base', numeric: true });

export function byName(a: Card, b: Card): number {
  return collator.compare(a.name, b.name);
}

export function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[b.length];
}

function termScore(term: string, query: string): number {
  if (!term || !query) return 0;
  if (term === query) return 100;
  if (term.startsWith(query)) return 85;
  const words = term.split(' ');
  if (words.some((w) => w.startsWith(query))) return 72;
  if (term.includes(query)) return 56;
  const qWords = query.split(' ');
  if (qWords.length > 1) {
    const scores = qWords.map((qw) => termScore(term, qw));
    if (scores.every((s) => s > 0)) return Math.min(...scores) * 0.8;
    return 0;
  }
  if (query.length >= 3) {
    const wordMatch = words.some((w) => {
      const max = query.length > 5 ? 2 : 1;
      if (Math.abs(w.length - query.length) > max) return false;
      return levenshtein(w, query) <= max;
    });
    if (wordMatch) return 34;
  }
  return 0;
}

export function scoreCard(card: Card, rawQuery: string): number {
  const query = normalizeSearch(rawQuery);
  if (!query) return 0;

  const numericQuery = /^[\d\s\-]+$/.test(rawQuery.trim()) ? digitsOnly(rawQuery) : '';
  if (numericQuery.length >= 2) {
    const source = digitsOnly(card.number || card.code.value);
    if (source === numericQuery) return 120;
    if (source.startsWith(numericQuery)) return 96;
    if (source.includes(numericQuery)) return 80;
    if (source.endsWith(numericQuery)) return 78;
  }

  const brand = brandById(card.brandId);
  const terms = [
    card.name,
    brand?.name ?? '',
    ...(brand?.aliases ?? []),
    categoryLabel(card.category),
    card.number ?? '',
    card.code.value
  ]
    .map(normalizeSearch)
    .filter(Boolean);

  let best = 0;
  for (const term of terms) {
    best = Math.max(best, termScore(term, query));
    if (best >= 100) break;
  }
  return best;
}

/** Ищет карты по названию, синонимам бренда, категории и номеру. */
export function searchCards(cards: Card[], query: string): Card[] {
  if (!query.trim()) return [];
  return cards
    .map((card) => ({ card, score: scoreCard(card, query) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || Number(b.card.favorite) - Number(a.card.favorite) || byName(a.card, b.card))
    .map((x) => x.card);
}
