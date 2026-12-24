function cacheUnlockedShell(): void {
  void navigator.serviceWorker.ready.then((registration) => {
    registration.active?.postMessage({ type: 'CACHE_APP_SHELL' })
  })
}

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || typeof window === 'undefined' || !('serviceWorker' in navigator)) return

  const start = () => {
    void navigator.serviceWorker
      .register('/sw.js')
      .then(() => cacheUnlockedShell())
      .catch(() => {
        // Registration can fail in unsupported or restricted contexts; the app still works online.
      })
  }

  if (document.readyState === 'complete') start()
  else window.addEventListener('load', start, { once: true })
}
