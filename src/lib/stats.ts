/**
 * Анонимная статистика: только по явному согласию пользователя, без идентификаторов,
 * cookie, номеров и названий карт. По умолчанию выключена.
 */

export const STATS_CONSENT_KEY = 'kartochki_stats_consent';

export const STAT_EVENTS = ['app_open', 'card_added', 'card_removed', 'pin_changed', 'profile_created'] as const;
export type StatEvent = (typeof STAT_EVENTS)[number];

export const STATS_URL = ((import.meta.env.VITE_STATS_URL as string | undefined) ?? '').trim();

let appOpenSent = false;

export function statsAvailable(): boolean {
  return !!STATS_URL;
}

export function getStatsConsent(): boolean {
  try {
    return localStorage.getItem(STATS_CONSENT_KEY) === 'granted';
  } catch {
    return false;
  }
}

export function setStatsConsent(enabled: boolean): void {
  try {
    localStorage.setItem(STATS_CONSENT_KEY, enabled ? 'granted' : 'denied');
  } catch {
    /* приватный режим — согласие не сохранится */
  }
}

export function buildStatPayload(event: StatEvent): string {
  return JSON.stringify({ event });
}

/** Отправляет только имя события. Никаких данных карт, id устройства или времени. */
export async function sendStat(
  url: string,
  event: StatEvent,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  if (!url || !STAT_EVENTS.includes(event)) return false;
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: buildStatPayload(event),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
      mode: 'cors'
    });
    return res.ok || res.status === 204;
  } catch {
    return false;
  }
}

/** Вызывается только после согласия; без согласия не делает сетевых запросов. */
export function trackStat(event: StatEvent): void {
  if (!getStatsConsent() || !STATS_URL) return;
  if (event === 'app_open') {
    if (appOpenSent) return;
    appOpenSent = true;
  }
  if (typeof fetch !== 'function') return;
  void sendStat(STATS_URL, event).catch(() => undefined);
}

/** Для тестов: сбросить отметку об отправке app_open. */
export function resetStatSessionForTests(): void {
  appOpenSent = false;
}
