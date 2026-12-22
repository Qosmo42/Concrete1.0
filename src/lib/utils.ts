export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function digitsOnly(value: string): string {
  return value.replace(/\D+/g, '');
}

export function isNumericCode(value: string): boolean {
  return /^\d+$/.test(value.replace(/\s+/g, ''));
}

/** Группирует номер по 4 символа: 4620012345821 → «4620 0123 4582 1». */
export function formatNumber(value: string): string {
  const raw = value.replace(/\s+/g, '');
  if (!/^\d+$/.test(raw)) return value;
  const groups = raw.match(/.{1,4}/g) ?? [raw];
  return groups.join(' ');
}

export function maskedNumber(value: string): string {
  const raw = value.replace(/\s+/g, '');
  if (!raw) return '';
  if (raw.length <= 4) return `•••• ${raw}`;
  return `•••• ${raw.slice(-4)}`;
}

export function formatDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(ts);
  } catch {
    return new Date(ts).toLocaleDateString();
  }
}

export function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} ${one}`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} ${few}`;
  return `${n} ${many}`;
}

/* ---------- Цвета ---------- */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export function parseHex(hex: string): Rgb {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) return { r: 17, g: 17, b: 19 };
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16)
  };
}

export function toHex({ r, g, b }: Rgb): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Смешивает цвет с чёрным (amount < 0) или белым (amount > 0); amount от -1 до 1. */
export function shade(hex: string, amount: number): string {
  const { r, g, b } = parseHex(hex);
  const target = amount < 0 ? 0 : 255;
  const k = Math.abs(amount);
  return toHex({
    r: r + (target - r) * k,
    g: g + (target - g) * k,
    b: b + (target - b) * k
  });
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = parseHex(hex);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastText(hex: string): string {
  return relativeLuminance(hex) > 0.52 ? '#111114' : '#ffffff';
}

export function cardGradient(color: string): string {
  return `linear-gradient(135deg, ${color} 0%, ${shade(color, -0.28)} 100%)`;
}

export function rgbString(r: number, g: number, b: number): string {
  return `rgb(${r}, ${g}, ${b})`;
}

export function toRgbString(hex: string): string {
  const { r, g, b } = parseHex(hex);
  return rgbString(r, g, b);
}

export function rgba(hex: string, alpha: number): string {
  const { r, g, b } = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const DEFAULT_COLOR = '#34343A';

export function cardColor(card: { color?: string; brandId?: string }): string {
  if (card.color) return card.color;
  return DEFAULT_COLOR;
}

export const COLOR_SWATCHES = [
  '#0B8F45',
  '#0055A5',
  '#E30613',
  '#D6001C',
  '#E6007E',
  '#F58220',
  '#E8A200',
  '#16161A',
  '#5B3FD6',
  '#00897B',
  '#8D5524',
  '#34343A'
];
