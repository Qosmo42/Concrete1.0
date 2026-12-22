// Pathwise service worker: makes the site work offline and installable.
// Strategy: the app shell is saved on first visit. Pages, code and data use "network first, cache as backup",
// so visitors always get the newest version when online and the saved one when offline.
// /api is never cached (live AI answers). Google Fonts use "cache first" because they never change.
const VERSION = "pathwise-v1";
const SHELL = [
  "/", "/index.html", "/manifest.webmanifest", "/css/styles.css",
  "/js/app.js", "/js/data.js", "/js/graph.js", "/js/recommend.js", "/js/ml.js", "/js/galaxy.js", "/js/galaxy-data.js", "/js/salary.js", "/js/understand.js", "/js/answer.js", "/js/local-ai.js", "/js/feedback.js", "/js/i18n.js",
  "/icons/icon.svg", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("pathwise-") && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (url.pathname.startsWith("/api/")) return; // live AI: never cached
    e.respondWith(networkFirst(req));
  } else if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(cacheFirst(req));
  }
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    return (await cache.match(req, { ignoreSearch: true })) || (req.mode === "navigate" ? cache.match("/index.html") : Response.error());
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === "opaque") cache.put(req, res.clone());
  return res;
}
