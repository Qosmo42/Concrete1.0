import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildStatPayload,
  sendStat,
  setStatsConsent,
  STAT_EVENTS,
  STATS_CONSENT_KEY
} from '../src/lib/stats';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

async function loadStatsModule(endpoint: string) {
  vi.resetModules();
  vi.stubEnv('VITE_STATS_URL', endpoint);
  return import('../src/lib/stats');
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: new MemoryStorage(),
    configurable: true,
    writable: true
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

afterAll(() => {
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
  else delete (globalThis as { localStorage?: Storage }).localStorage;
});

describe('анонимная статистика на клиенте', () => {
  it('по умолчанию выключена и без адреса сервера не делает запросов', async () => {
    const stats = await loadStatsModule('');
    expect(stats.statsAvailable()).toBe(false);
    expect(stats.getStatsConsent()).toBe(false);

    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    stats.setStatsConsent(true);
    expect(stats.getStatsConsent()).toBe(true);
    stats.trackStat('app_open');
    stats.trackStat('card_added');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('без явного согласия не отправляет события даже при заданном сервере', async () => {
    const stats = await loadStatsModule('https://stats.example/collect');
    expect(stats.statsAvailable()).toBe(true);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    stats.trackStat('app_open');
    stats.trackStat('card_added');
    stats.trackStat('pin_changed');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('с согласием отправляет только имя события, без cookie, referer и повторов app_open', async () => {
    const stats = await loadStatsModule('https://stats.example/collect');
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    stats.setStatsConsent(true);

    stats.trackStat('app_open');
    stats.trackStat('app_open');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://stats.example/collect');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"event":"app_open"}');
    expect(JSON.parse(String(init.body))).toEqual({ event: 'app_open' });
    expect(init.credentials).toBe('omit');
    expect(init.referrerPolicy).toBe('no-referrer');
    expect(init.mode).toBe('cors');
    expect(init.keepalive).toBe(true);
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });

    stats.trackStat('card_added');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe('{"event":"card_added"}');

    stats.setStatsConsent(false);
    expect(stats.getStatsConsent()).toBe(false);
    stats.trackStat('card_removed');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    stats.resetStatSessionForTests();
    stats.setStatsConsent(true);
    stats.trackStat('app_open');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('хранит только отметку согласия и белый список событий', () => {
    expect([...STAT_EVENTS]).toEqual([
      'app_open',
      'card_added',
      'card_removed',
      'pin_changed',
      'profile_created'
    ]);
    setStatsConsent(true);
    expect(localStorage.getItem(STATS_CONSENT_KEY)).toBe('granted');
    setStatsConsent(false);
    expect(localStorage.getItem(STATS_CONSENT_KEY)).toBe('denied');
    expect(buildStatPayload('pin_changed')).toBe('{"event":"pin_changed"}');

    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key) keys.push(key);
    }
    expect(keys).toEqual([STATS_CONSENT_KEY]);
  });

  it('sendStat отклоняет пустой адрес, неизвестное событие и сетевые ошибки', async () => {
    const fetchMock = vi.fn();
    expect(await sendStat('', 'app_open', fetchMock as unknown as typeof fetch)).toBe(false);
    expect(
      await sendStat('https://stats.example/collect', 'unknown' as never, fetchMock as unknown as typeof fetch)
    ).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    const serverError = vi.fn().mockResolvedValue(new Response('err', { status: 500 }));
    expect(
      await sendStat('https://stats.example/collect', 'app_open', serverError as unknown as typeof fetch)
    ).toBe(false);

    const networkError = vi.fn().mockRejectedValue(new Error('offline'));
    expect(
      await sendStat('https://stats.example/collect', 'app_open', networkError as unknown as typeof fetch)
    ).toBe(false);

    const ok = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    expect(await sendStat('https://stats.example/collect', 'app_open', ok as unknown as typeof fetch)).toBe(
      true
    );
  });
});
