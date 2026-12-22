import { APP_NAME, APP_ID } from '../config';
import { brandById } from '../data/brands';
import { categoryLabel } from '../data/categories';
import type { Card } from '../types';
import { passBarcodeFormat, symbologyLabel } from './barcode';
import { displayNumber, monogramFor } from './cards';
import { cardColor, contrastText, formatNumber, rgba, shade, toRgbString } from './utils';

export interface PassFiles {
  passJson: Record<string, unknown>;
  images: Record<string, string>;
}

export interface SignedPass {
  blob: Blob;
  filename: string;
}

const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

function dataUrlToBase64(dataUrl: string): string {
  return dataUrl.replace(/^data:image\/png;base64,/, '');
}

function makeCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  return ctx ? { canvas, ctx } : null;
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, startSize: number, weight = '700'): number {
  let size = startSize;
  do {
    ctx.font = `${weight} ${size}px ${FONT}`;
    if (ctx.measureText(text).width <= maxWidth) return size;
    size -= 1;
  } while (size > 8);
  return size;
}

function paintGradient(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, accent?: string): void {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, color);
  grad.addColorStop(1, shade(color, -0.3));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  if (accent) {
    const glow = ctx.createRadialGradient(w * 0.86, h * 0.1, 0, w * 0.86, h * 0.1, Math.max(w, h) * 0.75);
    glow.addColorStop(0, rgba(accent, 0.6));
    glow.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  }
}

function drawIcon(color: string, fg: string, accent: string | undefined, monogram: string, scale: number): string {
  const logical = 29;
  const size = logical * scale;
  const made = makeCanvas(size, size);
  if (!made) return '';
  const { canvas, ctx } = made;
  ctx.scale(scale, scale);
  paintGradient(ctx, logical, logical, color, accent);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fontSize = fitFont(ctx, monogram, logical * 0.8, 15, '800');
  ctx.font = `800 ${fontSize}px ${FONT}`;
  ctx.fillText(monogram, logical / 2, logical / 2 + 0.5);
  return dataUrlToBase64(canvas.toDataURL('image/png'));
}

function drawLogo(name: string, fg: string, scale: number): string {
  const logicalW = 160;
  const logicalH = 50;
  const made = makeCanvas(logicalW * scale, logicalH * scale);
  if (!made) return '';
  const { canvas, ctx } = made;
  ctx.scale(scale, scale);
  ctx.clearRect(0, 0, logicalW, logicalH);
  ctx.fillStyle = fg;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const fontSize = fitFont(ctx, name, logicalW - 6, 24, '800');
  ctx.font = `800 ${fontSize}px ${FONT}`;
  ctx.fillText(name, 2, logicalH / 2 + 1);
  return dataUrlToBase64(canvas.toDataURL('image/png'));
}

function drawStrip(color: string, fg: string, accent: string | undefined, monogram: string, scale: number): string {
  const logicalW = 375;
  const logicalH = 123;
  const made = makeCanvas(logicalW * scale, logicalH * scale);
  if (!made) return '';
  const { canvas, ctx } = made;
  ctx.scale(scale, scale);
  paintGradient(ctx, logicalW, logicalH, color, accent);
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = fg;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.font = `800 104px ${FONT}`;
  ctx.fillText(monogram, logicalW - 14, logicalH / 2 + 8);
  ctx.restore();
  return dataUrlToBase64(canvas.toDataURL('image/png'));
}

export function buildPassImages(card: Card): Record<string, string> {
  const color = cardColor(card);
  const fg = contrastText(color);
  const accent = card.brandId ? brandAccentColor(card.brandId) : undefined;
  const monogram = monogramFor(card);
  return {
    'icon.png': drawIcon(color, fg, accent, monogram, 1),
    'icon@2x.png': drawIcon(color, fg, accent, monogram, 2),
    'logo.png': drawLogo(card.name, fg, 1),
    'logo@2x.png': drawLogo(card.name, fg, 2),
    'strip.png': drawStrip(color, fg, accent, monogram, 1),
    'strip@2x.png': drawStrip(color, fg, accent, monogram, 2)
  };
}

function brandAccentColor(brandId: string): string | undefined {
  return brandById(brandId)?.accent;
}

export function buildPassJson(
  card: Card,
  ids?: { passTypeIdentifier?: string; teamIdentifier?: string }
): Record<string, unknown> {
  const color = cardColor(card);
  const fg = contrastText(color);
  const number = displayNumber(card);
  const altText = number ? formatNumber(number) : card.name;
  const format = passBarcodeFormat(card.code.sym);
  const encoding = /^[\x20-\x7e]*$/.test(card.code.value) ? 'iso-8859-1' : 'utf-8';
  const barcode = {
    format,
    message: card.code.value,
    messageEncoding: encoding,
    altText
  };

  return {
    formatVersion: 1,
    passTypeIdentifier: ids?.passTypeIdentifier || 'pass.app.kartochki.cards',
    teamIdentifier: ids?.teamIdentifier || 'PLACEHOLDER',
    organizationName: APP_NAME,
    serialNumber: card.id,
    description: `Дисконтная карта «${card.name}»`,
    logoText: APP_NAME,
    foregroundColor: toRgbString(fg),
    backgroundColor: toRgbString(color),
    labelColor: toRgbString(fg),
    sharingProhibited: false,
    storeCard: {
      primaryFields: [{ key: 'card', label: 'Карта', value: card.name }],
      secondaryFields: [
        {
          key: 'number',
          label: `${symbologyLabel(card.code.sym)} · номер`,
          value: number ? formatNumber(number) : 'QR-код'
        }
      ],
      auxiliaryFields: [{ key: 'category', label: 'Категория', value: categoryLabel(card.category) }],
      backFields: [
        {
          key: 'hint',
          label: 'Как пользоваться',
          value:
            'Покажите штрих-код или QR-код на кассе. Пасс статический: если вы измените карту в приложении, добавьте её в Wallet заново. Приложение «Карточки» не является официальным приложением магазина.'
        },
        {
          key: 'source',
          label: 'Источник',
          value: `Создано в приложении «${APP_NAME}» (${APP_ID})`
        }
      ]
    },
    barcodes: [barcode],
    barcode
  };
}

export function buildPassFiles(card: Card, ids?: { passTypeIdentifier?: string; teamIdentifier?: string }): PassFiles {
  return {
    passJson: buildPassJson(card, ids),
    images: buildPassImages(card)
  };
}

function safeFileName(name: string): string {
  return (
    name
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, ' ')
      .slice(0, 60) || 'card'
  );
}

function authHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const value = token?.trim();
  if (value) headers.Authorization = `Bearer ${value}`;
  return headers;
}

/** Отправляет пасс локальному сервису подписи и получает готовый .pkpass. */
export async function requestSignedPass(card: Card, serviceUrl: string, token?: string): Promise<SignedPass> {
  const url = serviceUrl.trim().replace(/\/+$/, '');
  if (!url) {
    throw new Error('Не указан адрес сервиса подписи. Откройте «Настройки → Apple Wallet».');
  }
  const files = buildPassFiles(card);
  let response: Response;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    response = await fetch(`${url}/api/pass`, {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify(files),
      signal: controller.signal
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new Error(`Сервис подписи не ответил за 20 секунд (${url}). Проверьте, что он запущен.`);
    }
    throw new Error(
      `Не удалось связаться с сервисом подписи по адресу ${url}.\n\n` +
        'Запустите его на компьютере командой npm run pass:server. Понадобятся сертификат Pass Type ID (.p12), пароль и сертификат Apple WWDR. Подробности — в README.'
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    let detail = '';
    try {
      const data = (await response.json()) as { error?: string; message?: string };
      detail = data.error || data.message || '';
    } catch {
      try {
        detail = (await response.text()).slice(0, 300);
      } catch {
        detail = '';
      }
    }
    throw new Error(detail || `Сервис подписи вернул ошибку ${response.status}.`);
  }

  const blob = await response.blob();
  return { blob, filename: `${safeFileName(card.name)}.pkpass` };
}

export interface PassHealth {
  ok: boolean;
  configured?: boolean;
  error?: string;
}

export async function checkPassService(serviceUrl: string, token?: string): Promise<PassHealth> {
  const url = serviceUrl.trim().replace(/\/+$/, '');
  if (!url) return { ok: false, error: 'Адрес не указан' };
  const headers: Record<string, string> = {};
  const value = token?.trim();
  if (value) headers.Authorization = `Bearer ${value}`;
  try {
    const res = await fetch(`${url}/api/health`, { headers });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const data = (await res.json()) as { error?: string };
        if (data.error) detail = data.error;
      } catch {
        /* тело не JSON */
      }
      return { ok: false, error: detail };
    }
    const data = (await res.json()) as { ok?: boolean; configured?: boolean };
    return { ok: true, configured: data.configured };
  } catch {
    return { ok: false, error: 'Сервис недоступен' };
  }
}
