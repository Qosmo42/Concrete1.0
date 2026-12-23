// In-page browser notifications for an OPEN tab that is hidden (Web Push covers closed tabs:
// see lib/push.js). Shown through the service worker when there is one, because several mobile
// browsers only allow notifications from a service worker.
const KEY = 'svt.notify'

export const notifySupported = () => typeof window !== 'undefined' && 'Notification' in window && window.isSecureContext

export const notifyEnabled = () => notifySupported() && Notification.permission === 'granted' && localStorage.getItem(KEY) !== 'off'

export async function enableNotify() {
  if (!notifySupported()) return false
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
  localStorage.setItem(KEY, perm === 'granted' ? 'on' : 'off')
  return perm === 'granted'
}

export function disableNotify() { localStorage.setItem(KEY, 'off') }

export async function showNotification(title, body, url) {
  if (!notifyEnabled()) return
  const opts = { body, icon: '/icon-192.png', badge: '/icon-192.png', tag: url, data: { url } }
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration('/') : null
    if (reg) { await reg.showNotification(title, opts); return }
    const n = new Notification(title, opts)
    n.onclick = () => { window.focus(); if (url) window.location.assign(url); n.close() }
  } catch { /* not allowed here: the in-page bell still shows it */ }
}
