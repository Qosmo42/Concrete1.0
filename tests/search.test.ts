import { describe, expect, it } from 'vitest';
import { findBrandByName, suggestBrands } from '../src/data/brands';
import type { Card } from '../src/types';
import { normalizeSearch, searchCards } from '../src/lib/search';

function card(partial: Partial<Card> & Pick<Card, 'id' | 'name'>): Card {
  const now = 1000;
  return {
    category: 'other',
    code: { sym: 'code128', value: partial.id },
    favorite: false,
    favoriteOrder: 0,
    createdAt: now,
    updatedAt: now,
    ...partial
  };
}

const CARDS: Card[] = [
  card({
    id: 'pyat',
    name: 'Пятёрочка',
    brandId: 'pyaterochka',
    category: 'food',
    code: { sym: 'ean13', value: '2000000000015' }
  }),
  card({
    id: 'rive',
    name: 'Рив Гош',
    brandId: 'rivegauche',
    category: 'beauty',
    code: { sym: 'qr', value: 'RIVE-GAUCH-4821' },
    number: '48214821'
  }),
  card({
    id: 'auchan',
    name: 'Ашан',
    brandId: 'auchan',
    category: 'food',
    code: { sym: 'ean13', value: '2000000000022' },
    favorite: true,
    favoriteOrder: 1
  }),
  card({
    id: 'custom',
    name: 'Моя карта',
    category: 'other',
    code: { sym: 'code128', value: 'MY-9001' },
    number: '99001122'
  })
];

describe('нормализация поиска', () => {
  it('приводит регистр, ё и лишние символы', () => {
    expect(normalizeSearch('  Пятёрочка! ')).toBe('пятерочка');
    expect(normalizeSearch('Рив-Гош')).toBe('рив гош');
    expect(normalizeSearch('М.Видео')).toBe('м видео');
    expect(normalizeSearch('   ')).toBe('');
  });

  it('находит бренды по названию и синонимам', () => {
    expect(findBrandByName('пятерочка')?.id).toBe('pyaterochka');
    expect(findBrandByName('Пятёрочка')?.id).toBe('pyaterochka');
    expect(findBrandByName('Ашан')?.id).toBe('auchan');
    expect(findBrandByName('лэтуаль')?.id).toBe('letoile');
    expect(findBrandByName('Л’Этуаль')?.id).toBe('letoile');
    expect(findBrandByName('неизвестный магазин')).toBeUndefined();
    expect(suggestBrands('пят', 4).map((b) => b.id)).toContain('pyaterochka');
    expect(suggestBrands('Пятёрочка', 4).map((b) => b.id)).not.toContain('pyaterochka');
  });
});

describe('поиск карт', () => {
  it('находит по названию, синониму и категории', () => {
    expect(searchCards(CARDS, 'пятерочка').map((c) => c.id)).toEqual(['pyat']);
    expect(searchCards(CARDS, 'рив-гош').map((c) => c.id)).toEqual(['rive']);
    expect(searchCards(CARDS, 'продукты').map((c) => c.id).sort()).toEqual(['auchan', 'pyat']);
    expect(searchCards(CARDS, 'косметика').map((c) => c.id)).toEqual(['rive']);
  });

  it('ищет по цифрам номера и кода', () => {
    expect(searchCards(CARDS, '4821').map((c) => c.id)).toEqual(['rive']);
    expect(searchCards(CARDS, '9900 1122').map((c) => c.id)).toEqual(['custom']);
    expect(searchCards(CARDS, '9001').map((c) => c.id)).toEqual(['custom']);
  });

  it('находит при опечатке и не находит лишнего', () => {
    expect(searchCards(CARDS, 'пятирочка').map((c) => c.id)).toContain('pyat');
    expect(searchCards(CARDS, 'зиляр').length).toBe(0);
    expect(searchCards(CARDS, '   ').length).toBe(0);
  });

  it('ставит избранные выше при равном совпадении', () => {
    const cards = [
      card({ id: 'a', name: 'Лента' }),
      card({ id: 'b', name: 'Лента', favorite: true, favoriteOrder: 1 })
    ];
    expect(searchCards(cards, 'лента').map((c) => c.id)).toEqual(['b', 'a']);
  });
});
