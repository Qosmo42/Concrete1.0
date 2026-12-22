import type { CategoryId } from '../types';

export interface Category {
  id: CategoryId;
  label: string;
}

export const CATEGORIES: Category[] = [
  { id: 'food', label: 'Продукты' },
  { id: 'beauty', label: 'Косметика' },
  { id: 'pharmacy', label: 'Аптеки' },
  { id: 'clothes', label: 'Одежда и спорт' },
  { id: 'electronics', label: 'Электроника' },
  { id: 'cafe', label: 'Кафе' },
  { id: 'transport', label: 'Транспорт' },
  { id: 'other', label: 'Другое' }
];

export const DEFAULT_COLLAPSED_CATEGORIES: CategoryId[] = [
  'food',
  'beauty',
  'pharmacy',
  'clothes',
  'electronics',
  'cafe',
  'transport',
  'other'
];

const MAP = new Map(CATEGORIES.map((c) => [c.id, c.label]));

export function categoryLabel(id: CategoryId): string {
  return MAP.get(id) ?? 'Другое';
}

export function isCategoryId(value: unknown): value is CategoryId {
  return typeof value === 'string' && MAP.has(value as CategoryId);
}
