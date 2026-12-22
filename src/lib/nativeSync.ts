import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import { categoryLabel } from '../data/categories';
import type { Card, CardCode, Settings } from '../types';
import { favoritesSorted, getDefaultCard, maskedCardNumber, monogramFor } from './cards';
import { contrastText, parseHex } from './utils';

export interface QuickCard {
  id: string;
  name: string;
  color: string;
  foreground: string;
  monogram: string;
  category: string;
  maskedNumber: string;
  barcodePng?: string;
}

export interface QuickAccessPayload {
  defaultCardId: string | null;
  favorites: string[];
  cards: QuickCard[];
}

const FORMAT_MAP: Record<string, string> = {
  ean13: 'EAN13',
  ean8: 'EAN8',
  code128: 'CODE128',
  code39: 'CODE39',
  itf: 'ITF'
};

/** Рисует код карты в PNG (base64) для виджетов и ярлыков. */
export async function renderBarcodePng(code: CardCode): Promise<string | null> {
  try {
    const canvas = document.createElement('canvas');
    if (code.sym === 'qr') {
      await QRCode.toCanvas(canvas, code.value, {
        width: 560,
        margin: 4,
        errorCorrectionLevel: 'M',
        color: { dark: '#000000', light: '#ffffff' }
      });
    } else {
      JsBarcode(canvas, code.sym === 'code39' ? code.value.toUpperCase() : code.value, {
        format: FORMAT_MAP[code.sym] ?? 'CODE128',
        width: 4,
        height: 160,
        displayValue: false,
        margin: 28,
        background: '#ffffff',
        lineColor: '#000000'
      });
    }
    return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
  } catch (e) {
    console.warn('Не удалось подготовить код для виджета', e);
    return null;
  }
}

function quickCardMeta(card: Card): QuickCard {
  const { r, g, b } = parseHex(card.color || '#34343A');
  const color = `rgb(${r}, ${g}, ${b})`;
  return {
    id: card.id,
    name: card.name,
    color,
    foreground: contrastText(card.color || '#34343A'),
    monogram: monogramFor(card),
    category: categoryLabel(card.category),
    maskedNumber: maskedCardNumber(card)
  };
}

/** Собирает данные для Android-виджетов/плитки/ярлыков и iOS App Intents/виджетов. */
export async function buildQuickAccessPayload(cards: Card[], settings: Settings): Promise<QuickAccessPayload> {
  const def = getDefaultCard(cards, settings);
  const favs = favoritesSorted(cards);
  const selected: Card[] = [];
  const add = (card: Card | null | undefined) => {
    if (card && !selected.some((c) => c.id === card.id)) selected.push(card);
  };
  add(def);
  for (const fav of favs) add(fav);
  const top = selected.slice(0, 5);

  const quickCards: QuickCard[] = [];
  for (const card of top) {
    const meta = quickCardMeta(card);
    const png = await renderBarcodePng(card.code);
    if (png) meta.barcodePng = png;
    quickCards.push(meta);
  }

  return {
    defaultCardId: def?.id ?? null,
    favorites: favs.map((c) => c.id),
    cards: quickCards
  };
}
