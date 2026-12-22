// Service worker for Chloe & Alex.
//
// Strategy: stale-while-revalidate for static assets, network-first
// for API. Two hard rules: never cache a failed response, and never
// serve stale API data as if it were fresh — an offline API call gets
// a clear 503, not an old answer. Navigation requests with no cached
// copy fall back to the offline page instead of a browser error.
//
// Cache version: bump CACHE_NAME whenever the precache list changes,
// so every browser installs the new set instead of serving the old one.

var CACHE_NAME = 'couples-v48';
var OFFLINE_URL = '/offline.html';

// Static assets to precache — keep in sync with what pages actually
// load. Version queries must match the URLs pages use, or one side
// keeps serving the old file.
var PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/app-shell',
  '/offline.html',
  '/widgets.html',
  '/site.webmanifest',
  '/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-512-maskable.png',
  '/assets/css/site-bundle.css?v=5',
  '/assets/css/gallery-media.css',
  '/assets/css/surprises.css?v=2',
  '/assets/js/avatar.js?v=8',
  '/assets/js/together.js?v=3',
  '/assets/js/hub-shell.js?v=1',
  '/assets/js/login.js?v=1',
  '/assets/js/settings.js?v=1',
  '/assets/js/last-known.js?v=3',
  '/assets/js/dialog.js',
  '/assets/js/site-shell.js?v=16',
  '/assets/js/site-shell-guard.js?v=2',
  '/assets/js/site-frame.js?v=2',
  '/assets/js/site-theme.js?v=4',
  '/assets/js/site-reminders.js?v=2',
  '/assets/js/presence.js?v=3',
  '/assets/js/motion.js',
  '/assets/js/surprises.js?v=4',
  '/assets/js/journey.js',
  '/assets/js/secrets.js',
  '/assets/js/special-dates.js',
  '/assets/js/gallery.js?v=13',
  '/assets/js/gallery-load.js?v=6',
  '/assets/js/photo-stickers.js?v=4',
  '/assets/js/google-photos.js?v=2',
  '/assets/js/gallery-videos.js?v=1',
  '/assets/js/vault.js?v=1',
  '/assets/js/stickers-overlay.js?v=4',
  '/assets/js/rules.js?v=2'
];

// Install: precache static assets. Each asset is added on its own so
// one missing file can never fail the whole precache.
self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.allSettled(
        PRECACHE_ASSETS.map(function (url) {
          return cache.add(url).catch(function (err) {
            console.warn('Precache failed for', url, err);
          });
        })
      );
    })
  );
  self.skipWaiting();
});

// Activate: clean up old caches, then take over the pages.
self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (key) { return key !== CACHE_NAME; })
          .map(function (key) { return caches.delete(key); })
      );
    })
  );
  self.clients.claim();
});

function offlineJsonResponse() {
  return new Response(JSON.stringify({ error: 'Offline' }), {
    status: 503,
    headers: { 'content-type': 'application/json' }
  });
}

// Fetch: stale-while-revalidate for static, network-first for API.
self.addEventListener('fetch', function (event) {
  var url = new URL(event.request.url);

  // Skip non-GET requests.
  if (event.request.method !== 'GET') return;

  // Cloudflare redirects .html to the extensionless pretty URL.
  // Following that redirect inside a service worker breaks navigation
  // in Chrome (ERR_FAILED), so fetch the extensionless URL directly.
  // Cloudflare Pages canonicalizes `/index` to `/` with a 308;
  // fetching that redirect as a controlled navigation can fail in
  // some browsers (including Opera). The root URL serves the same
  // index.html without the redirect.
  var fetchTarget = url.pathname === '/index'
    ? new URL('/' + url.search + url.hash, url.origin).toString()
    : url.pathname.endsWith('.html')
    ? new URL(url.pathname.replace(/\.html$/i, '') + url.search + url.hash, url.origin).toString()
    : event.request.url;

  // Skip cross-origin requests (except known CDNs).
  if (url.origin !== location.origin) {
    // Allow ui-avatars.com through (profile pics).
    if (url.hostname === 'ui-avatars.com') {
      event.respondWith(
        caches.open(CACHE_NAME).then(function (cache) {
          return cache.match(event.request).then(function (cached) {
            var fetchPromise = fetch(fetchTarget).then(function (response) {
              if (response.ok) cache.put(event.request, response.clone());
              return response;
            }).catch(function () { return cached; });
            return cached || fetchPromise;
          });
        })
      );
    }
    return;
  }

  // Let the browser handle .html URLs natively (Cloudflare redirects
  // them to the extensionless pretty URL). Intercepting the 308 in a
  // service worker breaks navigation in Chrome (ERR_FAILED).
  if (url.pathname.endsWith('.html')) return;

  // API requests: network-first, never cached. Shared data must never
  // be stale, so an offline API call gets a clear 503 instead of an
  // old answer.
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(fetchTarget).then(function (response) {
        return response;
      }).catch(function () { return offlineJsonResponse(); })
    );
    return;
  }

  // Navigation requests: serve from cache when offline, and fall back
  // to the offline page when there is no cached copy at all.
  var isNavigation = event.request.mode === 'navigate' ||
    (event.request.headers.get('accept') || '').includes('text/html');
  if (isNavigation) {
    // The app shell itself is precached and has no content of its own
    // — its inline login check still runs from a cached copy — so
    // serve it from the cache instantly and revalidate in the
    // background. Every top-level load then paints at once instead of
    // waiting on the network.
    if (url.pathname === '/app-shell') {
      event.respondWith(
        caches.open(CACHE_NAME).then(function (cache) {
          return cache.match('/app-shell').then(function (cached) {
            var fetchPromise = fetch(fetchTarget).then(function (response) {
              if (response.ok) cache.put('/app-shell', response.clone());
              return response;
            }).catch(function () { return cached; });
            return cached || fetchPromise;
          });
        })
      );
      return;
    }
    // Content pages: serve the cached copy instantly when there is
    // one (stale-while-revalidate), so a repeat visit paints at once
    // instead of waiting on the network, and revalidate in the
    // background so the next load is fresh. The pages themselves are
    // mostly static HTML — the live data comes from API calls, which
    // stay network-first — so at most one load can show the previous
    // HTML. No cached copy: fetch from the network, cache a good
    // response, and fall back to the offline page only when offline.
    event.respondWith(
      caches.open(CACHE_NAME).then(function (cache) {
        return cache.match(event.request).then(function (cached) {
          var fetchPromise = fetch(fetchTarget).then(function (response) {
            if (response.ok) cache.put(event.request, response.clone());
            return response;
          }).catch(function () { return cached || cache.match(OFFLINE_URL); });
          return cached || fetchPromise;
        });
      })
    );
    return;
  }

  // Static assets: stale-while-revalidate. Only successful responses
  // are ever written to the cache.
  event.respondWith(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.match(event.request).then(function (cached) {
        var fetchPromise = fetch(fetchTarget).then(function (response) {
          if (response.ok) cache.put(event.request, response.clone());
          return response;
        }).catch(function () { return cached || new Response('Offline', { status: 503 }); });
        return cached || fetchPromise;
      });
    })
  );
});
