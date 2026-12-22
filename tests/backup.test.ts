import { describe, expect, it } from 'vitest';
import { favoritesSorted, getDefaultCard, makeDemoCards } from '../src/lib/cards';
import {
  createBackup,
  mergeCards,
  parseBackup,
  serializeBackup
} from '../src/lib/backup';
import { DEFAULT_SETTINGS, type Card, type Settings } from '../src/types';

const NOW = 1_700_000_000_000;

function card(partial: Partial<Card> & Pick<Card, 'id' | 'name'>): Card {
  return {
    category: 'food',
    code: { sym: 'code128', value: 'ABC-1' },
    favorite: false,
    favoriteOrder: 0,
    createdAt: NOW,
    updatedAt: NOW,
    ...partial
  };
}

describe('избранное и карта по умолчанию', () => {
  const cards = [
    card({ id: 'a', name: 'Бета', favoriteOrder: 2, favorite: true, lastUsedAt: NOW }),
    card({ id: 'b', name: 'Альфа', favoriteOrder: 1, favorite: true }),
    card({ id: 'c', name: 'Гамма', lastUsedAt: NOW + 50 }),
    card({ id: 'd', name: 'Дельта', favoriteOrder: 3 })
  ];

  it('сортирует избранные по порядку', () => {
    expect(favoritesSorted(cards).map((c) => c.id)).toEqual(['b', 'a']);
  });

  it('выбирает карту по умолчанию по приоритетам', () => {
    expect(getDefaultCard(cards, DEFAULT_SETTINGS)?.id).toBe('b');
    expect(getDefaultCard(cards, { ...DEFAULT_SETTINGS, defaultCardId: 'c' })?.id).toBe('c');
    expect(getDefaultCard(cards, { ...DEFAULT_SETTINGS, defaultCardId: 'нет-такой' })?.id).toBe('b');
    expect(getDefaultCard([cards[2], cards[3]], DEFAULT_SETTINGS)?.id).toBe('c');
    expect(getDefaultCard([], DEFAULT_SETTINGS)).toBeNull();
  });
});

describe('резервная копия', () => {
  const settings: Settings = { ...DEFAULT_SETTINGS, theme: 'dark', defaultCardId: 'a' };
  const cards = [
    card({ id: 'a', name: 'Пятёрочка', favorite: true, favoriteOrder: 1, brandId: 'pyaterochka', color: '#0B8F45' }),
    card({ id: 'b', name: 'Рив Гош', code: { sym: 'qr', value: 'RIVE-1' }, number: '48214821', category: 'beauty' })
  ];

  it('сериализует и читает обратно', () => {
    const text = serializeBackup(cards, settings);
    const parsed = parseBackup(text);
    expect(parsed.cards).toEqual(cards);
    expect(parsed.settings).toEqual(settings);
    const withoutSettings = parseBackup(serializeBackup(cards));
    expect(withoutSettings.settings).toBeUndefined();
  });

  it('создаёт файл с версией и меткой приложения', () => {
    const backup = createBackup(cards);
    expect(backup.app).toBe('kartochki');
    expect(backup.version).toBe(1);
    expect(typeof backup.exportedAt).toBe('string');
  });

  it('отклоняет чужие и повреждённые файлы', () => {
    expect(() => parseBackup('{')).toThrow('корректным JSON');
    expect(() => parseBackup('[]')).toThrow('Неверный формат');
    expect(() => parseBackup(JSON.stringify({ app: 'other', version: 1, cards: [] }))).toThrow(
      'не резервная копия'
    );
    expect(() => parseBackup(JSON.stringify({ app: 'kartochki', version: 2, cards: [] }))).toThrow(
      'версия'
    );
    expect(() => parseBackup(JSON.stringify({ app: 'kartochki', version: 1 }))).toThrow('списка карт');
  });

  it('отклоняет карты с ошибками и чинит необязательные поля', () => {
    const wrap = (c: unknown) =>
      JSON.stringify({ app: 'kartochki', version: 1, exportedAt: '', cards: [c] });
    expect(() => parseBackup(wrap({ id: 'x', name: '', category: 'food', code: { sym: 'qr', value: '1' } }))).toThrow(
      'название'
    );
    expect(() =>
      parseBackup(wrap({ id: 'x', name: 'X', category: 'bad', code: { sym: 'qr', value: '1' } }))
    ).toThrow('категория');
    expect(() =>
      parseBackup(wrap({ id: 'x', name: 'X', category: 'food', code: { sym: 'bad', value: '1' } }))
    ).toThrow('формат кода');
    expect(() =>
      parseBackup(wrap({ id: 'x', name: 'X', category: 'food', code: { sym: 'qr', value: ' ' } }))
    ).toThrow('пустой код');

    const parsed = parseBackup(
      JSON.stringify({
        app: 'kartochki',
        version: 1,
        cards: [
          {
            name: 'Без id',
            category: 'food',
            code: { sym: 'qr', value: '  ABC  ' },
            color: 'red',
            favorite: true
          }
        ]
      })
    );
    const c = parsed.cards[0];
    expect(c.id).toMatch(/^imported-0-/);
    expect(c.code.value).toBe('ABC');
    expect(c.color).toBeUndefined();
    expect(c.favorite).toBe(true);
    expect(c.favoriteOrder).toBe(1);
    expect(c.createdAt).toBeTypeOf('number');
  });

  it('переименовывает дубли id при импорте', () => {
    const raw = JSON.stringify({
      app: 'kartochki',
      version: 1,
      cards: [
        { id: 'dup', name: 'Первая', category: 'food', code: { sym: 'qr', value: '1' } },
        { id: 'dup', name: 'Вторая', category: 'food', code: { sym: 'qr', value: '2' } }
      ]
    });
    const parsed = parseBackup(raw);
    expect(parsed.cards).toHaveLength(2);
    expect(parsed.cards[0].id).toBe('dup');
    expect(parsed.cards[1].id).not.toBe('dup');
  });

  it('объединяет карты, заменяя совпадающие id', () => {
    const merged = mergeCards(
      [cards[0], cards[1]],
      [card({ id: 'a', name: 'Пятёрочка новая' }), card({ id: 'c', name: 'Новая' })]
    );
    expect(merged.map((c) => c.id).sort()).toEqual(['a', 'b', 'c']);
    expect(merged.find((c) => c.id === 'a')?.name).toBe('Пятёрочка новая');
  });
});

describe('демо-карты', () => {
  it('содержат валидные EAN-13 и уникальные id', () => {
    const demo = makeDemoCards();
    expect(demo.length).toBe(5);
    expect(new Set(demo.map((c) => c.id)).size).toBe(5);
    const eans = demo.filter((c) => c.code.sym === 'ean13');
    expect(eans.length).toBe(3);
    for (const c of eans) {
      const v = c.code.value;
      const sum = [...v.slice(0, 12)].reduce((acc, ch, i) => acc + Number(ch) * (i % 2 === 0 ? 1 : 3), 0);
      expect(String((10 - (sum % 10)) % 10)).toBe(v[12]);
    }
  });
});
