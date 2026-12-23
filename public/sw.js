const CACHE = 'chess-offline-v1';
const scope = self.registration.scope;
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const response = await fetch(scope, { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not cache chess');
    const html = await response.clone().text();
    const urls = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map(match => new URL(match[1], scope).href).filter(url => url.startsWith(scope));
    const cache = await caches.open(CACHE);
    await cache.put(scope, response);
    await cache.addAll([...new Set(urls)]);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    } catch {
      return (await cache.match(request)) ||
        (request.mode === 'navigate' && await cache.match(scope)) ||
        Response.error();
    }
  })());
});
