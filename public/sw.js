const CACHE = 'ski-mama-shell-v3'

const ICON_FILES = [
  'angry.jpg',
  'bath.jpg',
  'bike.jpg',
  'boy.jpg',
  'break.jpg',
  'breathe.jpg',
  'calmcorner.jpg',
  'car.jpg',
  'changeclothes.jpg',
  'church.jpg',
  'cleanup.jpg',
  'comb.jpg',
  'dance.jpg',
  'dentist.jpg',
  'dinner.jpg',
  'doctor.jpg',
  'done.jpg',
  'draw.jpg',
  'eat.jpg',
  'family.jpg',
  'fruit.jpg',
  'girl.jpg',
  'haircut.jpg',
  'happy.jpg',
  'help.jpg',
  'helpmama.jpg',
  'home.jpg',
  'homework.jpg',
  'hug.jpg',
  'hugska.jpg',
  'iamgirl.jpg',
  'lola.jpg',
  'lotion.jpg',
  'mall.jpg',
  'mama.jpg',
  'nap.jpg',
  'outside.jpg',
  'p1.jpg',
  'p2.jpg',
  'p3.jpg',
  'p4.jpg',
  'p5.jpg',
  'p6.jpg',
  'p7.jpg',
  'pajamas.jpg',
  'panty.jpg',
  'play.jpg',
  'playsko.jpg',
  'poop.jpg',
  'pray.jpg',
  'puzzle.jpg',
  'quiet.jpg',
  'read.jpg',
  'rj.jpg',
  'sad.jpg',
  'scared.jpg',
  'school.jpg',
  'shoes.jpg',
  'shorts.jpg',
  'ska.jpg',
  'sko.jpg',
  'sleep.jpg',
  'slippers.jpg',
  'snack.jpg',
  'socks.jpg',
  'sorry.jpg',
  'story.jpg',
  'swim.jpg',
  'tablet.jpg',
  'takeoffshoes.jpg',
  'teeth.jpg',
  'thankyou.jpg',
  'therapy.jpg',
  'tired.jpg',
  'tv.jpg',
  'undershirt.jpg',
  'uniform.jpg',
  'vitamins.jpg',
  'wait.jpg',
  'wake.jpg',
  'walk.jpg',
  'washface.jpg',
  'washhands.jpg',
  'water.jpg',
  'wave.jpg',
  'wiwi.jpg',
]

const PRECACHE = [
  '/manifest.webmanifest',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-512-maskable.png',
  '/favicon.svg',
]

function isSameOrigin(url) {
  return url.origin === self.location.origin
}

function isNavigation(request) {
  return request.mode === 'navigate' || (request.method === 'GET' && (request.headers.get('accept') || '').includes('text/html'))
}

function isStaticAsset(url) {
  return (
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/assets/') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.jpg') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.webmanifest') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.js')
  )
}

function looksLikeAppShell(text) {
  return text.includes('id="root"') && text.includes('Ski & Mama') && !text.includes('Ask Mama to open our day.')
}

async function cacheAppShell() {
  try {
    const response = await fetch('/index.html', { credentials: 'same-origin', redirect: 'manual' })
    if (!response.ok || response.redirected || response.type === 'opaqueredirect') return
    const contentType = response.headers.get('content-type') || ''
    if (!contentType.includes('text/html')) return
    const text = await response.clone().text()
    if (!looksLikeAppShell(text)) return
    const cache = await caches.open(CACHE)
    await cache.put('/index.html', response.clone())
    await cache.put('/', response)
    const assetUrls = [...text.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1])
    await Promise.all(
      [...assetUrls, ...ICON_FILES.map((name) => `/icons/${name}`)].map(async (url) => {
        try {
          const asset = await fetch(url, { credentials: 'same-origin' })
          if (asset.ok && !asset.redirected) await cache.put(url, asset)
        } catch {
          // Keep going so one missing file does not block the rest of the offline cache.
        }
      }),
    )
  } catch {
    // Stay network-only for the shell if the authenticated page cannot be read.
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE)
  const cached = await cache.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok && response.type === 'basic' && !response.redirected) {
    await cache.put(request, response.clone())
  }
  return response
}

async function networkFirstNavigation(request) {
  try {
    const response = await fetch(request)
    // Never write navigation responses into the cache. A sign-in redirect or
    // the password lock page must not replace the offline app shell.
    return response
  } catch {
    const cache = await caches.open(CACHE)
    return (await cache.match('/index.html')) || (await cache.match('/')) || Response.error()
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'CACHE_APP_SHELL') {
    event.waitUntil(cacheAppShell())
  }
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (!isSameOrigin(url) || url.pathname === '/sw.js') return

  if (isNavigation(request)) {
    event.respondWith(networkFirstNavigation(request))
    return
  }

  if (isStaticAsset(url)) {
    event.respondWith(cacheFirst(request))
  }
})
