/* Ilmova service worker: makes the app installable and lets lessons opened before be read offline.
   - pages: network first, the saved app shell when offline;
   - built files (/assets, hashed names): cache first;
   - PUBLIC course content only (programme, lessons, vocabulary, exercises…): network first, saved copy offline.
   Messages, classes, calls, accounts, uploads and every other API are never stored.
   Web Push (v8): shows the notifications the server sends (encrypted end to end by the browser's
   push service) and opens the right page when one is clicked. */
const VERSION = 'v3'   // v9.1 redesign: fresh app shell
const SHELL = `svt-shell-${VERSION}`
const ASSETS = `svt-assets-${VERSION}`
const CONTENT = 'svt-content' // cleared by the app on logout
const PUBLIC_API = [
  /^\/api\/programme$/, /^\/api\/curriculum$/, /^\/api\/resource-map$/,
  /^\/api\/lessons(\/\d+)?$/, /^\/api\/chapters\/\d+(\/fiche)?$/,
  /^\/api\/terms$/, /^\/api\/exercises(\/\d+)?$/, /^\/api\/flashcards$/,
  /^\/api\/atelier(\/[\w-]+)?$/, /^\/api\/bac-exams$/,
]

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/favicon.svg', '/manifest.webmanifest'])).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== SHELL && key !== ASSETS && key !== CONTENT) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

async function networkFirst(request, cacheName, fallbackUrl) {
  const cache = await caches.open(cacheName)
  try {
    const res = await fetch(request)
    if (res.ok && res.type === 'basic') cache.put(fallbackUrl || request, res.clone())
    return res
  } catch (err) {
    const hit = await cache.match(fallbackUrl || request)
    if (hit) return hit
    throw err
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSETS)
  const hit = await cache.match(request)
  if (hit) return hit
  const res = await fetch(request)
  if (res.ok && res.type === 'basic') cache.put(request, res.clone())
  return res
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  const path = url.pathname
  if (path.startsWith('/uploads') || request.headers.get('accept')?.includes('text/event-stream')) return

  if (request.mode === 'navigate') {
    if (path.startsWith('/api/')) return
    event.respondWith(networkFirst(request, SHELL, '/'))
    return
  }
  if (path.startsWith('/assets/')) { event.respondWith(cacheFirst(request)); return }
  if (/^\/(favicon\.svg|icon-[\w-]+\.png|apple-touch-icon\.png|manifest\.webmanifest)$/.test(path)) {
    event.respondWith(networkFirst(request, SHELL)); return
  }
  if (PUBLIC_API.some((re) => re.test(path)) && !url.search.includes('token')) {
    event.respondWith(networkFirst(request, CONTENT))
  }
})

// --------------------------------------------------------------------------- Web Push (v8)
self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { title: 'Ilmova', body: event.data && event.data.text() } }
  const url = typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/app/notifications'
  event.waitUntil((async () => {
    // a focused tab of the app already shows it in the page (bell + sound): no double alert
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (wins.some((w) => w.focused && w.visibilityState === 'visible') && data.kind !== 'call') return
    await self.registration.showNotification(data.title || 'Ilmova', {
      body: data.body || '', icon: '/icon-192.png', badge: '/icon-192.png', tag: data.tag || undefined,
      renotify: Boolean(data.tag), requireInteraction: data.kind === 'call',
      data: { url }, vibrate: data.kind === 'call' ? [300, 150, 300, 150, 300] : [120],
    })
  })())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/app/notifications'
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const w of wins) {
      if (new URL(w.url).origin === self.location.origin && 'focus' in w) {
        await w.focus()
        if ('navigate' in w) { try { await w.navigate(url) } catch { w.postMessage({ type: 'open', url }) } }
        return
      }
    }
    await self.clients.openWindow(url)
  })())
})

// the browser renewed the subscription by itself: tell the server (the cookie identifies the user)
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    try {
      const cfg = await (await fetch('/api/notifications/push/config', { credentials: 'same-origin' })).json()
      if (!cfg.enabled) return
      const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(cfg.public_key) })
      await fetch('/api/notifications/push/subscribe', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-SVT-Request': '1' }, body: JSON.stringify(sub.toJSON()),
      })
    } catch { /* next app start re-subscribes */ }
  })())
})

function b64ToBytes(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}
