import { brandById, detectBrand, type BrandPreset } from '../data/brands';
import type { Card, HomeMode, Settings } from '../types';
import { eanCheckDigit } from './barcode';
import { byName } from './search';
import { cardColor, uid } from './utils';

export function favoritesSorted(cards: Card[]): Card[] {
  return cards
    .filter((c) => c.favorite)
    .sort((a, b) => a.favoriteOrder - b.favoriteOrder || byName(a, b));
}

/** Бренд карты: явно сохранённый или автоматически определённый по названию/коду. */
export function resolveCardBrand(card: Pick<Card, 'brandId' | 'name' | 'code'>): BrandPreset | undefined {
  const explicit = brandById(card.brandId);
  if (explicit) return explicit;
  return detectBrand({ name: card.name, code: card.code?.value });
}

/** Цвет карты с учётом бренда (для старых карт без сохранённого цвета). */
export function resolveCardColor(card: Pick<Card, 'color' | 'brandId' | 'name' | 'code'>): string {
  if (card.color) return card.color;
  const brand = resolveCardBrand(card);
  return brand?.color ?? cardColor(card);
}

export function getDefaultCard(cards: Card[], settings: Settings): Card | null {
  if (settings.defaultCardId) {
    const chosen = cards.find((c) => c.id === settings.defaultCardId);
    if (chosen) return chosen;
  }
  const favs = favoritesSorted(cards);
  if (favs.length) return favs[0];
  const recent = [...cards].sort(
    (a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0) || byName(a, b)
  );
  return recent[0] ?? null;
}

export function monogramFor(card: Pick<Card, 'name' | 'brandId' | 'code'>): string {
  const brand = resolveCardBrand(card);
  if (brand?.monogram) return brand.monogram;
  const letters = card.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? '')
    .join('');
  return letters.toUpperCase() || '?';
}

export function nextFavoriteOrder(cards: Card[]): number {
  return cards.reduce((max, c) => Math.max(max, c.favoriteOrder || 0), 0) + 1;
}

/** Самые часто используемые карты (по useCount, затем по последнему открытию). */
export function frequentCards(cards: Card[], limit = 3): Card[] {
  return [...cards]
    .sort(
      (a, b) =>
        (b.useCount ?? 0) - (a.useCount ?? 0) ||
        (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0) ||
        Number(b.favorite) - Number(a.favorite) ||
        (a.createdAt ?? 0) - (b.createdAt ?? 0) ||
        byName(a, b)
    )
    .slice(0, limit);
}

/** До трёх карт для заметного блока на главной согласно настройке. */
export function homeFeaturedCards(cards: Card[], settings: Settings, limit = 3): Card[] {
  const mode: HomeMode = settings.homeMode ?? 'frequent';
  if (mode === 'custom') {
    const ids = (settings.homeCardIds ?? []).filter((id, index, list) => list.indexOf(id) === index);
    const chosen = ids
      .map((id) => cards.find((c) => c.id === id))
      .filter((c): c is Card => Boolean(c))
      .slice(0, limit);
    return chosen.length ? chosen : frequentCards(cards, limit);
  }
  if (mode === 'favorites') {
    return favoritesSorted(cards).slice(0, limit);
  }
  return frequentCards(cards, limit);
}

export function homeFeaturedTitle(mode: HomeMode | undefined): string {
  if (mode === 'favorites') return 'Избранное';
  if (mode === 'custom') return 'На главной';
  return 'Часто используемые';
}

/** Номер, который можно показать/скопировать для кассира. */
export function displayNumber(card: Pick<Card, 'number' | 'code'>): string {
  if (card.number) return card.number;
  if (/^\d+$/.test(card.code.value)) return card.code.value;
  return '';
}

export function maskedCardNumber(card: Pick<Card, 'number' | 'code'>): string {
  const num = displayNumber(card).replace(/\s+/g, '');
  if (!num) return 'QR-код';
  if (num.length <= 4) return `•••• ${num}`;
  return `•••• ${num.slice(-4)}`;
}

export function brandAccent(card: Pick<Card, 'brandId' | 'name' | 'code'>): string | undefined {
  return resolveCardBrand(card)?.accent;
}

function demoEan(base: string): string {
  return base + eanCheckDigit(base);
}

/** Только для режима разработки: примеры, которые не являются реальными картами. */
export function makeDemoCards(): Card[] {
  const now = Date.now();
  const base = (partial: Partial<Card> & Pick<Card, 'id' | 'name' | 'category' | 'code'>): Card => ({
    favorite: false,
    favoriteOrder: 0,
    createdAt: now,
    updatedAt: now,
    ...partial
  });
  return [
    base({
      id: `demo-${uid()}`,
      name: 'Пятёрочка',
      brandId: 'pyaterochka',
      category: 'food',
      code: { sym: 'ean13', value: demoEan('200000000001') },
      color: '#0B8F45',
      favorite: true,
      favoriteOrder: 1,
      createdAt: now - 5000
    }),
    base({
      id: `demo-${uid()}`,
      name: 'Рив Гош',
      brandId: 'rivegauche',
      category: 'beauty',
      code: { sym: 'qr', value: 'KARTOCHKI-DEMO-RIVE-GAUCHE-4821' },
      number: '48214821',
      color: '#16161A',
      favorite: true,
      favoriteOrder: 2,
      createdAt: now - 4000
    }),
    base({
      id: `demo-${uid()}`,
      name: 'Лента',
      brandId: 'lenta',
      category: 'food',
      code: { sym: 'ean13', value: demoEan('200000000002') },
      color: '#0055A5',
      createdAt: now - 3000
    }),
    base({
      id: `demo-${uid()}`,
      name: 'Ашан',
      brandId: 'auchan',
      category: 'food',
      code: { sym: 'ean13', value: demoEan('200000000003') },
      color: '#E30613',
      createdAt: now - 2000
    }),
    base({
      id: `demo-${uid()}`,
      name: 'Золотое Яблоко',
      brandId: 'goldapple',
      category: 'beauty',
      code: { sym: 'code128', value: 'ZY-000004' },
      number: '90041180',
      color: '#1C1C1E',
      createdAt: now - 1000
    })
  ];
}

export function cardColorSafe(card: Pick<Card, 'color' | 'brandId' | 'name' | 'code'>): string {
  return resolveCardColor(card);
}
