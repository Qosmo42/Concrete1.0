import type { DynamicQrConfig } from '../types';
import { validateCode } from './barcode';

export const DYNAMIC_PERIOD_MIN = 5;
export const DYNAMIC_PERIOD_MAX = 86_400;
export const DYNAMIC_PERIOD_DEFAULT = 60;
export const DYNAMIC_FETCH_TIMEOUT_MS = 10_000;

const TEMPLATE_MAX = 1024;
const URL_MAX = 2048;
const TOKEN_MAX = 512;
const PLACEHOLDER_RE = /\{(?:value|time|date|slot)\}/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateProviderUrl(value: string): string | null {
  const raw = value.trim();
  if (!raw) return 'Укажите адрес поставщика кода.';
  if (raw.length > URL_MAX) return 'Слишком длинный адрес поставщика кода.';
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return 'Укажите полный адрес поставщика, например https://example.ru/qr.';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return 'Адрес поставщика кода должен работать по HTTPS.';
  }
  if (url.username || url.password) return 'В адресе поставщика не должно быть логина и пароля.';
  if (url.protocol === 'http:') {
    const host = url.hostname.toLowerCase();
    const local = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
    if (!local) return 'По HTTP можно обращаться только к localhost. Для внешнего поставщика нужен HTTPS.';
  }
  return null;
}

/** Приводит период к целому числу секунд в допустимых границах. */
export function normalizeDynamicPeriod(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return DYNAMIC_PERIOD_DEFAULT;
  return Math.min(DYNAMIC_PERIOD_MAX, Math.max(DYNAMIC_PERIOD_MIN, Math.round(n)));
}

export function normalizeDynamicQr(raw: unknown): DynamicQrConfig | undefined {
  if (!isRecord(raw)) return undefined;
  const template = typeof raw.template === 'string' ? raw.template.trim() : '';
  const url = typeof raw.url === 'string' ? raw.url.trim() : '';
  const token = typeof raw.token === 'string' ? raw.token.trim() : '';
  if (!template && !url) return undefined;
  if (template && url) return undefined;
  if (template) {
    if (validateTemplate(template)) return undefined;
    return {
      template,
      periodSec: normalizeDynamicPeriod(raw.periodSec)
    };
  }
  if (validateProviderUrl(url)) return undefined;
  const cfg: DynamicQrConfig = { url };
  if (token) cfg.token = token.slice(0, TOKEN_MAX);
  return cfg;
}

function validateTemplate(template: string): string | null {
  const t = template.trim();
  if (!t) return 'Введите шаблон динамического кода.';
  if (t.length > TEMPLATE_MAX) return 'Слишком длинный шаблон динамического кода.';
  if (!PLACEHOLDER_RE.test(t)) {
    return 'Добавьте в шаблон подстановку: {value}, {time}, {date} или {slot}.';
  }
  const sample = renderDynamicTemplate(t, '0000000000000', DYNAMIC_PERIOD_DEFAULT * 1000, 1_700_000_000_000);
  const codeProblem = validateCode('qr', sample);
  if (codeProblem) return `Шаблон даёт некорректный QR-код: ${codeProblem}`;
  return null;
}

/** Проверяет настройки динамического QR; возвращает текст ошибки или null. */
export function validateDynamicQr(cfg: DynamicQrConfig): string | null {
  const template = cfg.template?.trim() ?? '';
  const url = cfg.url?.trim() ?? '';
  if (!template && !url) return 'Укажите шаблон или адрес поставщика динамического кода.';
  if (template && url) return 'Выберите один способ: шаблон или адрес поставщика.';
  if (template) return validateTemplate(template);
  const urlProblem = validateProviderUrl(url);
  if (urlProblem) return urlProblem;
  const token = cfg.token?.trim() ?? '';
  if (token.length > TOKEN_MAX) return 'Слишком длинный токен поставщика кода.';
  return null;
}

export function dynamicPeriodMs(cfg: DynamicQrConfig): number {
  return normalizeDynamicPeriod(cfg.periodSec) * 1000;
}

function ymd(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}${month}${day}`;
}

/**
 * Подставляет в шаблон текущие значения:
 * {value} — базовый код карты, {time} — Unix-время в секундах,
 * {date} — дата ГГГГММДД, {slot} — номер интервала обновления.
 */
export function renderDynamicTemplate(
  template: string,
  baseValue: string,
  periodMs: number,
  now = Date.now()
): string {
  const slot = Math.floor(now / Math.max(1, periodMs));
  return template
    .replace(/\{value\}/g, baseValue)
    .replace(/\{time\}/g, String(Math.floor(now / 1000)))
    .replace(/\{date\}/g, ymd(new Date(now)))
    .replace(/\{slot\}/g, String(slot));
}

/** Миллисекунды до начала следующего интервала шаблона. */
export function msUntilNextSlot(periodMs: number, now = Date.now()): number {
  const period = Math.max(1, periodMs);
  return (Math.floor(now / period) + 1) * period - now;
}

class DynamicQrError extends Error {}

export interface DynamicQrFetchResult {
  value: string;
  expiresAt: number | null;
}

function parseProviderPayload(raw: string, now: number): DynamicQrFetchResult {
  const text = raw.trim();
  if (!text) throw new DynamicQrError('поставщик вернул пустой код');
  let value = text;
  let expiresAt: number | null = null;
  if (text.startsWith('{')) {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      parsed = null;
    }
    if (isRecord(parsed)) {
      const candidate =
        typeof parsed.value === 'string'
          ? parsed.value
          : typeof parsed.code === 'string'
            ? parsed.code
            : typeof parsed.qr === 'string'
              ? parsed.qr
              : '';
      if (!candidate.trim()) throw new DynamicQrError('в ответе поставщика нет поля value с кодом');
      value = candidate.trim();
      if (typeof parsed.expiresAt === 'number' && Number.isFinite(parsed.expiresAt)) {
        expiresAt = parsed.expiresAt < 1e12 ? parsed.expiresAt * 1000 : parsed.expiresAt;
      } else if (typeof parsed.ttl === 'number' && Number.isFinite(parsed.ttl) && parsed.ttl > 0) {
        expiresAt = now + parsed.ttl * 1000;
      }
    }
  }
  value = value.trim();
  const problem = validateCode('qr', value);
  if (problem) throw new DynamicQrError(`поставщик вернул некорректный код: ${problem}`);
  if (expiresAt !== null && expiresAt <= now) expiresAt = null;
  return { value, expiresAt };
}

/** Запрашивает свежий QR-код у HTTPS-поставщика (текст или JSON {value, expiresAt|ttl}). */
export async function fetchDynamicQr(
  cfg: DynamicQrConfig,
  options: { fetchImpl?: typeof fetch; now?: () => number } = {}
): Promise<DynamicQrFetchResult> {
  const url = cfg.url?.trim() ?? '';
  const urlProblem = validateProviderUrl(url);
  if (urlProblem) throw new Error(urlProblem);
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DYNAMIC_FETCH_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = { Accept: 'application/json, text/plain;q=0.9, */*;q=0.1' };
    const token = cfg.token?.trim();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetchImpl(url, {
      method: 'GET',
      headers,
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      mode: 'cors'
    });
    if (!res.ok) {
      throw new DynamicQrError(
        res.status === 401 || res.status === 403
          ? 'поставщик отклонил запрос'
          : `сервер кодов ответил ошибкой ${res.status}`
      );
    }
    return parseProviderPayload(await res.text(), now());
  } catch (error) {
    if (error instanceof DynamicQrError) throw new Error(error.message);
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('сервер кодов не ответил вовремя');
    }
    throw new Error('не удалось связаться с сервером кодов');
  } finally {
    clearTimeout(timer);
  }
}
