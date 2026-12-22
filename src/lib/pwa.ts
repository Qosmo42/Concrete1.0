import { registerSW } from 'virtual:pwa-register';

let started = false;

/** Регистрирует service worker. При обновлении новый кэш применяется сразу. */
export function initPWA(): void {
  if (started || !('serviceWorker' in navigator)) return;
  started = true;
  if (import.meta.env.DEV && !import.meta.env.VITE_PWA_DEV) return;
  try {
    registerSW({
      immediate: true,
      onRegisteredSW(_url, registration) {
        if (!registration) return;
        window.setInterval(() => {
          if (document.visibilityState === 'visible') void registration.update().catch(() => undefined);
        }, 60 * 60 * 1000);
      },
      onRegisterError(err) {
        console.warn('Не удалось зарегистрировать service worker', err);
      }
    });
  } catch (e) {
    console.warn('Не удалось запустить офлайн-режим', e);
  }
}
