import { describe, expect, it } from 'vitest';
import {
  BRANDS,
  brandById,
  brandPattern,
  brandPatternBackground,
  detectBrand,
  findBrandByName,
  suggestBrands
} from '../src/data/brands';
import {
  frequentCards,
  homeFeaturedCards,
  homeFeaturedTitle,
  makeDemoCards,
  resolveCardBrand,
  resolveCardColor
} from '../src/lib/cards';
import { CATEGORIES } from '../src/data/categories';
import { DEFAULT_SETTINGS, type Card, type Settings } from '../src/types';

function card(partial: Partial<Card> & Pick<Card, 'id' | 'name'>): Card {
  return {
    category: 'food',
    code: { sym: 'ean13', value: '4600000000018' },
    favorite: false,
    favoriteOrder: 0,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...partial
  };
}

describe('визуальные пресеты брендов', () => {
  it('содержит 30 популярных брендов с уникальными id и корректными цветами', () => {
    expect(BRANDS).toHaveLength(30);
    expect(new Set(BRANDS.map((b) => b.id)).size).toBe(30);
    expect(new Set(BRANDS.map((b) => b.name)).size).toBe(30);
    const categories = new Set(CATEGORIES.map((c) => c.id));
    for (const brand of BRANDS) {
      expect(brand.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(brand.accent).toMatch(/^#[0-9a-f]{6}$/i);
      expect(brand.color.toLowerCase()).not.toBe(brand.accent.toLowerCase());
      expect(brand.monogram.length).toBeGreaterThan(0);
      expect(brand.aliases.length).toBeGreaterThan(0);
      if (brand.defaultSym) expect(brand.defaultSym).toMatch(/^[a-z0-9]+$/);
      expect(categories.has(brand.category)).toBe(true);
      expect(brandById(brand.id)).toBe(brand);
    }
    const names = BRANDS.map((b) => b.name);
    expect(names).toEqual(expect.arrayContaining(['Пятёрочка', 'ВкусВилл', 'Ашан']));
    expect(brandById('нет-такого')).toBeUndefined();
  });

  it('находит бренд по названию, синонимам и подсказкам', () => {
    expect(findBrandByName('пятерочка')?.id).toBe('pyaterochka');
    expect(findBrandByName('Пятёрочка')?.id).toBe('pyaterochka');
    expect(findBrandByName('Вкус Вилл')?.id).toBe('vkusvill');
    expect(findBrandByName('Л’Этуаль')?.id).toBe('letoile');
    expect(findBrandByName('Золотое Яблоко')?.id).toBe('goldapple');
    expect(findBrandByName('Неизвестный магазин')).toBeUndefined();
    expect(suggestBrands('пят', 4).map((b) => b.id)).toContain('pyaterochka');
    expect(suggestBrands('', 4)).toEqual([]);
    expect(suggestBrands('пятёрочка', 4).map((b) => b.id)).not.toContain('pyaterochka');
  });

  it('автоматически определяет бренд по названию, тексту QR и префиксу кода', () => {
    expect(detectBrand({ name: 'Пятёрочка у дома' })?.id).toBe('pyaterochka');
    expect(detectBrand({ name: 'Пятерочка №12' })?.id).toBe('pyaterochka');
    expect(detectBrand({ name: 'Вкус Вилл' })?.id).toBe('vkusvill');
    expect(detectBrand({ name: 'Магнит Косметик' })?.id).toBe('magnitcosmetic');
    expect(detectBrand({ name: 'Магнит' })?.id).toBe('magnit');
    expect(detectBrand({ name: 'Аптека Озерки' })?.id).toBe('ozerki');
    expect(detectBrand({ name: 'Неизвестный магазин' })).toBeUndefined();
    expect(detectBrand({ name: 'Неизвестный магазин', code: 'https://loyalty.example/wildberries/42' })?.id).toBe(
      'wildberries'
    );
    expect(detectBrand({ code: '2000123456789' })?.id).toBe('pyaterochka');
    expect(detectBrand({ code: 'https://example.ru/?brand=ozon&id=1' })?.id).toBe('ozon');
    expect(detectBrand({})).toBeUndefined();
    expect(detectBrand({ name: '', code: '' })).toBeUndefined();
  });

  it('строит узор карточки без внешних изображений и находит его по id', () => {
    const pattern = brandPattern('pyaterochka');
    expect(brandPattern({ id: 'pyaterochka' })).toBe(pattern);
    expect(typeof brandPatternBackground(pattern, '#E30613')).toBe('string');
    expect(brandPatternBackground(pattern, '#E30613')).toContain('#E30613');
    expect(brandPattern('unknown')).toBeTruthy();
    expect(brandPattern()).toBeTruthy();
  });

  it('разрешает бренд и цвет для старых карт без brandId и color', () => {
    const legacy = card({ id: 'old', name: 'Лента' });
    expect(resolveCardBrand(legacy)?.id).toBe('lenta');
    expect(resolveCardColor(legacy)).toBe('#0055A5');

    const brokenBrand = card({ id: 'old2', name: 'Ашан', brandId: 'нет-такого' });
    expect(resolveCardBrand(brokenBrand)?.id).toBe('auchan');
    expect(resolveCardColor(brokenBrand)).toBe('#E30613');

    const explicit = card({ id: 'old3', name: 'Ашан', color: '#123456', brandId: 'auchan' });
    expect(resolveCardColor(explicit)).toBe('#123456');

    const unknown = card({ id: 'old4', name: 'Мой магазин' });
    expect(resolveCardBrand(unknown)).toBeUndefined();
    expect(resolveCardColor(unknown)).toBe('#34343A');

    for (const demo of makeDemoCards()) {
      expect(resolveCardBrand(demo)?.id).toBe(demo.brandId);
      expect(resolveCardColor(demo)).toBe(demo.color);
    }
  });
});

describe('главный экран: три карты и режимы блока', () => {
  const cards = [
    card({ id: 'a', name: 'Альфа', useCount: 2, lastUsedAt: 500, favorite: true, favoriteOrder: 2 }),
    card({ id: 'b', name: 'Бета', useCount: 5, lastUsedAt: 100 }),
    card({ id: 'c', name: 'Гамма', useCount: 5, lastUsedAt: 300, favorite: true, favoriteOrder: 1 }),
    card({ id: 'd', name: 'Дельта', useCount: 1, lastUsedAt: 900 }),
    card({ id: 'e', name: 'Эпсилон', favorite: true, favoriteOrder: 3 })
  ];

  it('сортирует частые карты по числу открытий и свежести', () => {
    expect(frequentCards(cards, 3).map((c) => c.id)).toEqual(['c', 'b', 'a']);
    expect(frequentCards(cards, 10)).toHaveLength(5);
    expect(frequentCards([], 3)).toEqual([]);
  });

  it('переключает режимы «Частые», «Избранное» и «Свои»', () => {
    const settings = (patch: Partial<Settings> = {}): Settings => ({
      ...DEFAULT_SETTINGS,
      ...patch
    });

    expect(homeFeaturedCards(cards, settings()).map((c) => c.id)).toEqual(['c', 'b', 'a']);
    expect(homeFeaturedCards(cards, settings({ homeMode: 'favorites' })).map((c) => c.id)).toEqual([
      'c',
      'a',
      'e'
    ]);
    expect(
      homeFeaturedCards(cards, settings({ homeMode: 'custom', homeCardIds: ['d', 'a'] })).map((c) => c.id)
    ).toEqual(['d', 'a']);
    // Удалённые или чужие id пропускаются, порядок выбора сохраняется.
    expect(
      homeFeaturedCards(cards, settings({ homeMode: 'custom', homeCardIds: ['gone', 'b', 'a', 'c', 'd'] })).map(
        (c) => c.id
      )
    ).toEqual(['b', 'a', 'c']);
    // Если ничего из выбранного не осталось, показываем самые используемые.
    expect(
      homeFeaturedCards(cards, settings({ homeMode: 'custom', homeCardIds: ['gone'] })).map((c) => c.id)
    ).toEqual(['c', 'b', 'a']);
    expect(homeFeaturedCards([], settings(), 3)).toEqual([]);

    expect(homeFeaturedTitle('frequent')).toBe('Часто используемые');
    expect(homeFeaturedTitle('favorites')).toBe('Избранное');
    expect(homeFeaturedTitle('custom')).toBe('На главной');
    expect(homeFeaturedTitle(undefined)).toBe('Часто используемые');
  });
});
