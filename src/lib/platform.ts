import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { PUBLIC_URL, URL_SCHEME } from '../config';
import type { QuickAccessPayload } from './nativeSync';

export interface CardsNativePlugin {
  setBrightness(options: { value: number }): Promise<void>;
  setKeepAwake(options: { enabled: boolean }): Promise<void>;
  syncQuickAccess(options: { json: string; images: Record<string, string> }): Promise<void>;
  pinWidget(): Promise<{ pinned: boolean }>;
  openWalletPass?(options: { base64: string; filename: string }): Promise<void>;
}

export const CardsNative = registerPlugin<CardsNativePlugin>('CardsNative');

export type PlatformName = 'web' | 'ios' | 'android';

export function platformName(): PlatformName {
  if (!Capacitor.isNativePlatform()) return 'web';
  const p = Capacitor.getPlatform();
  return p === 'ios' ? 'ios' : 'android';
}

export function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia?.('(display-mode: standalone)').matches || nav.standalone === true;
}

export function platformLabel(): string {
  const p = platformName();
  return p === 'ios' ? 'iPhone' : p === 'android' ? 'Android' : 'Веб-версия';
}

/* ---------- Яркость и пробуждение экрана ---------- */

export async function setBrightness(value: number): Promise<void> {
  if (!isNative()) return;
  try {
    await CardsNative.setBrightness({ value });
  } catch (e) {
    console.warn('setBrightness', e);
  }
}

export async function setNativeKeepAwake(enabled: boolean): Promise<void> {
  if (!isNative()) return;
  try {
    await CardsNative.setKeepAwake({ enabled });
  } catch (e) {
    console.warn('setKeepAwake', e);
  }
}

interface WakeLockSentinelLike {
  release(): Promise<void>;
  released: boolean;
}

let wakeLock: WakeLockSentinelLike | null = null;
let wakeLockWanted = false;

async function acquireWakeLock(): Promise<void> {
  if (!wakeLockWanted || wakeLock) return;
  const nav = navigator as Navigator & {
    wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> };
  };
  if (!nav.wakeLock) return;
  try {
    wakeLock = await nav.wakeLock.request('screen');
  } catch {
    wakeLock = null;
  }
}

async function releaseWakeLock(): Promise<void> {
  const current = wakeLock;
  wakeLock = null;
  if (current) {
    try {
      await current.release();
    } catch {
      /* уже отпущен */
    }
  }
}

/** Включает/выключает блокировку сна экрана. На вебе — Wake Lock API. */
export async function keepAwake(enabled: boolean): Promise<void> {
  wakeLockWanted = enabled;
  if (isNative()) {
    await setNativeKeepAwake(enabled);
    return;
  }
  if (enabled) await acquireWakeLock();
  else await releaseWakeLock();
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (wakeLockWanted && !isNative()) void acquireWakeLock();
    } else {
      wakeLock = null;
    }
  });
}

/* ---------- Тактильная отдача ---------- */

export async function haptic(enabled: boolean, style: 'light' | 'medium' = 'light'): Promise<void> {
  if (!enabled) return;
  if (isNative()) {
    try {
      await Haptics.impact({ style: style === 'light' ? ImpactStyle.Light : ImpactStyle.Medium });
    } catch {
      /* не критично */
    }
    return;
  }
  try {
    navigator.vibrate?.(style === 'light' ? 8 : 16);
  } catch {
    /* не поддерживается */
  }
}

/* ---------- Deep links ---------- */

export function parseDeepLink(url: string): string | null {
  const raw = url.trim();
  if (!raw) return null;
  if (raw.startsWith('/')) return raw;

  const publicHost = (() => {
    try {
      return new URL(PUBLIC_URL).hostname;
    } catch {
      return '';
    }
  })();

  try {
    const parsed = new URL(raw);
    if (parsed.protocol === `${URL_SCHEME}:`) {
      const host = parsed.hostname;
      const path = parsed.pathname.replace(/^\/+/, '');
      if (host === 'c' || host === 'card') return path ? `/c/${path}` : '/';
      if (host === 'fav' || (host === 'open' && path.startsWith('favorite'))) return '/fav';
      if (host === 'add') return '/add';
      if (host === 'settings') return '/settings';
      if (host === 'open' && path) return `/${path}`;
      if (!host && path) return `/${path}`;
      return '/';
    }
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      if (publicHost && parsed.hostname === publicHost) {
        return `${parsed.pathname}${parsed.search}${parsed.hash}`;
      }
    }
  } catch {
    return null;
  }
  return null;
}

/** Подписка на deep links в нативном приложении. Возвращает функцию отписки. */
export function initDeepLinks(handler: (path: string) => void): () => void {
  if (!isNative()) return () => undefined;
  let disposed = false;
  const listener = App.addListener('appUrlOpen', (event) => {
    const path = parseDeepLink(event.url);
    if (path) handler(path);
  });
  App.getLaunchUrl()
    .then((launch) => {
      if (disposed || !launch?.url) return;
      const path = parseDeepLink(launch.url);
      if (path) handler(path);
    })
    .catch(() => undefined);
  return () => {
    disposed = true;
    void listener.then((handle) => handle.remove());
  };
}

export async function syncQuickAccess(payload: QuickAccessPayload): Promise<void> {
  if (!isNative()) return;
  const images: Record<string, string> = {};
  for (const c of payload.cards) {
    if (c.barcodePng) images[c.id] = c.barcodePng;
  }
  const json = JSON.stringify({
    defaultCardId: payload.defaultCardId,
    favorites: payload.favorites,
    cards: payload.cards.map(({ barcodePng: _png, ...rest }) => rest)
  });
  try {
    await CardsNative.syncQuickAccess({ json, images });
  } catch (e) {
    console.warn('syncQuickAccess', e);
  }
}

export async function pinWidget(): Promise<boolean> {
  if (platformName() !== 'android') return false;
  try {
    const res = await CardsNative.pinWidget();
    return res.pinned;
  } catch {
    return false;
  }
}

export async function openWalletPass(base64: string, filename: string): Promise<boolean> {
  if (platformName() !== 'ios') return false;
  try {
    await CardsNative.openWalletPass?.({ base64, filename });
    return true;
  } catch {
    return false;
  }
}
