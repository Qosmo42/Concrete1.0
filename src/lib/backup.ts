import { isCategoryId } from '../data/categories';
import type { BackupFile, Card, Settings, Symbology } from '../types';
import { SYMBOLOGIES } from './barcode';
import { normalizeDynamicQr } from './dynamicQr';

export const BACKUP_VERSION = 1;

const SYM_IDS = new Set<Symbology>(SYMBOLOGIES.map((s) => s.id));

export function createBackup(cards: Card[], settings?: Settings): BackupFile {
  return {
    app: 'kartochki',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    cards,
    ...(settings ? { settings } : {})
  };
}

export function serializeBackup(cards: Card[], settings?: Settings): string {
  return JSON.stringify(createBackup(cards, settings), null, 2);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanCard(raw: unknown, index: number): Card {
  if (!isRecord(raw)) throw new Error(`Карта №${index + 1}: неверный формат`);
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) throw new Error(`Карта №${index + 1}: не указано название`);
  if (!isCategoryId(raw.category)) throw new Error(`Карта «${name}»: неизвестная категория`);
  const codeRaw = raw.code;
  if (!isRecord(codeRaw)) throw new Error(`Карта «${name}»: нет кода`);
  const sym = codeRaw.sym;
  if (typeof sym !== 'string' || !SYM_IDS.has(sym as Symbology)) {
    throw new Error(`Карта «${name}»: неизвестный формат кода`);
  }
  const value = typeof codeRaw.value === 'string' ? codeRaw.value.trim() : '';
  if (!value) throw new Error(`Карта «${name}»: пустой код`);

  const now = Date.now();
  const createdAt = typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : now;
  const updatedAt = typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : createdAt;

  const card: Card = {
    id: id || `imported-${index}-${now.toString(36)}`,
    name,
    category: raw.category,
    code: { sym: sym as Symbology, value },
    favorite: Boolean(raw.favorite),
    favoriteOrder:
      typeof raw.favoriteOrder === 'number' && Number.isFinite(raw.favoriteOrder)
        ? raw.favoriteOrder
        : raw.favorite
          ? index + 1
          : 0,
    createdAt,
    updatedAt
  };
  if (typeof raw.brandId === 'string' && raw.brandId.trim()) card.brandId = raw.brandId.trim();
  if (typeof raw.number === 'string' && raw.number.trim()) card.number = raw.number.trim();
  if (typeof raw.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color)) card.color = raw.color;
  if (typeof raw.lastUsedAt === 'number' && Number.isFinite(raw.lastUsedAt)) card.lastUsedAt = raw.lastUsedAt;
  if (typeof raw.useCount === 'number' && Number.isFinite(raw.useCount) && raw.useCount >= 0) {
    card.useCount = Math.floor(raw.useCount);
  }
  if (sym === 'qr') {
    const dynamicQr = normalizeDynamicQr(raw.dynamicQr);
    if (dynamicQr) card.dynamicQr = dynamicQr;
  }
  return card;
}

export interface ParsedBackup {
  cards: Card[];
  settings?: Partial<Settings>;
}

export function parseBackup(text: string): ParsedBackup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Файл не является корректным JSON');
  }
  if (!isRecord(data)) throw new Error('Неверный формат резервной копии');
  if (data.app !== 'kartochki') throw new Error('Это не резервная копия «Карточек»');
  if (data.version !== BACKUP_VERSION) throw new Error('Неподдерживаемая версия резервной копии');
  if (!Array.isArray(data.cards)) throw new Error('В файле нет списка карт');

  const seen = new Set<string>();
  const cards: Card[] = [];
  data.cards.forEach((raw, index) => {
    const card = cleanCard(raw, index);
    while (seen.has(card.id)) card.id = `${card.id}-${index}-${Date.now().toString(36)}`;
    seen.add(card.id);
    cards.push(card);
  });

  const result: ParsedBackup = { cards };
  if (isRecord(data.settings)) {
    const s = data.settings;
    const settings: Partial<Settings> = {};
    if (s.theme === 'light' || s.theme === 'dark' || s.theme === 'system') settings.theme = s.theme;
    if (typeof s.brightnessBoost === 'boolean') settings.brightnessBoost = s.brightnessBoost;
    if (typeof s.keepAwake === 'boolean') settings.keepAwake = s.keepAwake;
    if (typeof s.haptics === 'boolean') settings.haptics = s.haptics;
    if (typeof s.defaultCardId === 'string') settings.defaultCardId = s.defaultCardId;
    if (s.homeMode === 'frequent' || s.homeMode === 'favorites' || s.homeMode === 'custom') {
      settings.homeMode = s.homeMode;
    }
    if (Array.isArray(s.homeCardIds)) {
      const ids = s.homeCardIds.filter(
        (id): id is string => typeof id === 'string' && Boolean(id.trim())
      );
      settings.homeCardIds = [...new Set(ids)].slice(0, 3);
    }
    result.settings = settings;
  }
  return result;
}

/** Объединяет импортированные карты с текущими: при совпадении id побеждает импорт. */
export function mergeCards(current: Card[], imported: Card[]): Card[] {
  const map = new Map(current.map((c) => [c.id, c]));
  for (const card of imported) map.set(card.id, card);
  return [...map.values()];
}
