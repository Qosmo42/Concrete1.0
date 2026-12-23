// Installable app (PWA): registers the service worker and keeps the browser's install prompt
// so the app can offer a real "Installer" button (Chrome / Edge / Android). iPhone: Partager › Sur l'écran d'accueil.
import { useEffect, useState } from 'react'

let deferred = null
const listeners = new Set()
const emit = () => listeners.forEach((fn) => fn(!!deferred))

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; emit() })
  window.addEventListener('appinstalled', () => { deferred = null; emit() })
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
  }
}

export function useInstallPrompt() {
  const [can, setCan] = useState(!!deferred)
  useEffect(() => { listeners.add(setCan); return () => listeners.delete(setCan) }, [])
  const install = async () => {
    if (!deferred) return
    deferred.prompt()
    await deferred.userChoice.catch(() => null)
    deferred = null; emit()
  }
  return { canInstall: can, install }
}

export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const up = () => setOnline(true); const down = () => setOnline(false)
    window.addEventListener('online', up); window.addEventListener('offline', down)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down) }
  }, [])
  return online
}

// Saved course pages are cleared at logout, so the next person on a shared phone starts clean.
export const clearSavedContent = () => (typeof caches !== 'undefined' ? caches.delete('svt-content').catch(() => {}) : Promise.resolve())
