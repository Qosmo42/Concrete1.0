export type Symbology = 'ean13' | 'ean8' | 'code128' | 'code39' | 'itf' | 'qr';

export type CategoryId =
  | 'food'
  | 'beauty'
  | 'pharmacy'
  | 'clothes'
  | 'electronics'
  | 'cafe'
  | 'transport'
  | 'other';

export interface CardCode {
  sym: Symbology;
  value: string;
}

export interface DynamicQrConfig {
  /** Шаблон с подстановками {value}, {time}, {date}, {slot}; обновляется офлайн. */
  template?: string;
  /** Период обновления шаблона в секундах (5–86400). */
  periodSec?: number;
  /** HTTPS-адрес поставщика свежего кода (текст или JSON). */
  url?: string;
  /** Необязательный Bearer-токен для url; хранится в зашифрованном хранилище. */
  token?: string;
}

export interface Card {
  id: string;
  name: string;
  brandId?: string;
  category: CategoryId;
  code: CardCode;
  /** Номер для кассира, если он отличается от кода (например, у QR-карты). */
  number?: string;
  /** Базовый цвет карточки, hex. */
  color?: string;
  /** Обновляемый (динамический) QR-код. */
  dynamicQr?: DynamicQrConfig;
  favorite: boolean;
  favoriteOrder: number;
  /** Сколько раз карту открывали на этом устройстве. */
  useCount?: number;
  lastUsedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export type ThemeMode = 'system' | 'light' | 'dark';
export type HomeMode = 'frequent' | 'favorites' | 'custom';

export interface Settings {
  theme: ThemeMode;
  defaultCardId?: string;
  homeMode: HomeMode;
  /** Карты для режима «Выбранные карты» на главной (до 3, в порядке выбора). */
  homeCardIds: string[];
  brightnessBoost: boolean;
  keepAwake: boolean;
  haptics: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  homeMode: 'frequent',
  homeCardIds: [],
  brightnessBoost: true,
  keepAwake: true,
  haptics: true
};

export interface BackupFile {
  app: 'kartochki';
  version: 1;
  exportedAt: string;
  cards: Card[];
  settings?: Partial<Settings>;
}

export interface ScanResult {
  value: string;
  sym: Symbology;
  format: string;
}

export type ToastKind = 'info' | 'success' | 'error';

export interface ToastMessage {
  id: number;
  text: string;
  kind: ToastKind;
}
