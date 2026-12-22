import { describe, expect, it } from 'vitest';
import {
  DYNAMIC_PERIOD_MAX,
  DYNAMIC_PERIOD_MIN,
  dynamicPeriodMs,
  fetchDynamicQr,
  msUntilNextSlot,
  normalizeDynamicPeriod,
  normalizeDynamicQr,
  renderDynamicTemplate,
  validateDynamicQr,
  validateProviderUrl
} from '../src/lib/dynamicQr';

describe('динамический QR-код', () => {
  const NOW = 1_700_000_000_000;

  it('подставляет значения шаблона и обновляется на границе интервала', () => {
    const ms = dynamicPeriodMs({ template: 'https://pay.test/?t={time}&c={value}&s={slot}', periodSec: 60 });
    expect(ms).toBe(60_000);
    const value = renderDynamicTemplate(
      'https://pay.test/?t={time}&c={value}&s={slot}&d={date}',
      'CARD-1',
      ms,
      NOW
    );
    expect(value).toContain(`t=${Math.floor(NOW / 1000)}`);
    expect(value).toContain('c=CARD-1');
    expect(value).toContain(`s=${Math.floor(NOW / ms)}`);
    const now = new Date(NOW);
    const date = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    expect(value).toContain(`d=${date}`);
    expect(msUntilNextSlot(ms, NOW)).toBe((Math.floor(NOW / ms) + 1) * ms - NOW);
  });

  it('валидирует шаблон, период и адрес поставщика', () => {
    expect(validateDynamicQr({ template: 'https://pay.test/{time}' })).toBeNull();
    expect(validateDynamicQr({ template: 'https://pay.test/без-подстановки' })).toContain('подстановку');
    expect(validateDynamicQr({ url: 'https://example.ru/qr' })).toBeNull();
    expect(validateDynamicQr({ url: 'http://example.ru/qr' })).toContain('HTTPS');
    expect(validateDynamicQr({ url: 'http://localhost:8787/qr' })).toBeNull();
    expect(validateDynamicQr({ url: 'https://user:pass@example.ru/qr' })).toContain('логина');
    expect(validateDynamicQr({ template: 'https://a.test/{time}', url: 'https://b.test/qr' })).toContain('один способ');
    expect(validateDynamicQr({})).not.toBeNull();
    expect(validateProviderUrl('http://example.ru/qr')).toContain('HTTPS');
    expect(normalizeDynamicPeriod(1)).toBe(DYNAMIC_PERIOD_MIN);
    expect(normalizeDynamicPeriod(999_999_999)).toBe(DYNAMIC_PERIOD_MAX);
    expect(normalizeDynamicPeriod('abc')).toBe(60);
  });

  it('нормализует настройки из резервной копии', () => {
    expect(normalizeDynamicQr({ template: 'https://pay.test/{time}', periodSec: 1 })).toEqual({
      template: 'https://pay.test/{time}',
      periodSec: DYNAMIC_PERIOD_MIN
    });
    expect(normalizeDynamicQr({ url: 'https://pay.test/qr', token: ' secret ' })).toEqual({
      url: 'https://pay.test/qr',
      token: 'secret'
    });
    expect(normalizeDynamicQr({ template: 'bad', url: 'https://pay.test/qr' })).toBeUndefined();
    expect(normalizeDynamicQr({ template: 'https://pay.test/static' })).toBeUndefined();
    expect(normalizeDynamicQr({ url: 'http://evil.test/qr' })).toBeUndefined();
    expect(normalizeDynamicQr(null)).toBeUndefined();
  });

  it('запрашивает свежий код у поставщика', async () => {
    let seenUrl = '';
    let seenInit: RequestInit | undefined;
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      seenUrl = String(url);
      seenInit = init;
      return new Response(JSON.stringify({ value: 'FRESH-1', ttl: 90 }), { status: 200 });
    }) as typeof fetch;
    const res = await fetchDynamicQr(
      { url: 'https://pay.test/qr', token: 'tok' },
      { fetchImpl, now: () => NOW }
    );
    expect(res).toEqual({ value: 'FRESH-1', expiresAt: NOW + 90_000 });
    expect(seenUrl).toBe('https://pay.test/qr');
    expect((seenInit?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(seenInit?.credentials).toBe('omit');
  });

  it('разбирает текстовый ответ и сообщает об ошибках поставщика', async () => {
    const textFetch = (async () => new Response('  PLAIN-CODE  ', { status: 200 })) as typeof fetch;
    expect(await fetchDynamicQr({ url: 'https://pay.test/qr' }, { fetchImpl: textFetch, now: () => NOW })).toEqual({
      value: 'PLAIN-CODE',
      expiresAt: null
    });
    const denied = (async () => new Response('no', { status: 401 })) as typeof fetch;
    await expect(
      fetchDynamicQr({ url: 'https://pay.test/qr' }, { fetchImpl: denied, now: () => NOW })
    ).rejects.toThrow('отклонил');
    const empty = (async () => new Response(JSON.stringify({ value: '' }), { status: 200 })) as typeof fetch;
    await expect(
      fetchDynamicQr({ url: 'https://pay.test/qr' }, { fetchImpl: empty, now: () => NOW })
    ).rejects.toThrow('нет поля value');
    const broken = (async () => {
      throw new TypeError('network');
    }) as typeof fetch;
    await expect(
      fetchDynamicQr({ url: 'https://pay.test/qr' }, { fetchImpl: broken, now: () => NOW })
    ).rejects.toThrow('связаться');
  });
});
