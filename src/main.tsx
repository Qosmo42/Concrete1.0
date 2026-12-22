import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Prevent pinch-to-zoom gestures and fix iOS standalone PWA viewport height bug
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const isIOS =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  const isStandalone = () =>
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone) ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches;

  const syncAppViewportHeight = () => {
    const root = document.documentElement;
    if (isIOS && isStandalone()) {
      root.classList.add('ios-standalone');
      const isLandscape = window.innerWidth > window.innerHeight;
      const screenH = isLandscape
        ? Math.min(window.screen.width, window.screen.height)
        : Math.max(window.screen.width, window.screen.height);
      const innerH = window.innerHeight || screenH;
      const targetH = Math.max(innerH, screenH);
      root.style.setProperty('--app-height', `${targetH}px`);
    } else {
      root.classList.remove('ios-standalone');
      root.style.setProperty('--app-height', '100%');
    }
  };

  syncAppViewportHeight();
  window.addEventListener('resize', syncAppViewportHeight);
  window.addEventListener('pageshow', syncAppViewportHeight);
  window.addEventListener('orientationchange', () => {
    syncAppViewportHeight();
    setTimeout(syncAppViewportHeight, 120);
    setTimeout(syncAppViewportHeight, 350);
  });

  document.addEventListener('touchmove', (e) => {
    if (e.touches && e.touches.length > 1) {
      e.preventDefault();
    }
  }, { passive: false });

  document.addEventListener('gesturestart', (e) => {
    e.preventDefault();
  });

  const isNativeCapacitor =
    window.location.protocol === 'capacitor:' ||
    Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());

  if ('serviceWorker' in navigator && import.meta.env.PROD && !isNativeCapacitor) {
    window.addEventListener('load', () => {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let reloadedForSw = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController && !reloadedForSw) {
          reloadedForSw = true;
          window.location.reload();
        }
      });
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => reg.update())
        .catch(() => {
          // Ignore registration errors in restricted previews
        });
    });
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

