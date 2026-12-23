const CACHE_NAME = 'todo-list-v2';

// set untuk file yang di tampilkan secara offline (ketika membuak webnya maka page htmlnya di download berserta css dan logicnya)
const urlsToCache = [
    '/todolist.html',
    '/login.html',
    '/history.html',
    '/css/style.css',
    '/js/todo.js',
    '/js/history.js',
    '/js/authCheck.js'
];

//configure ketika service worker pertama kali diinstall
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(urlsToCache);
        })
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((names) =>
            Promise.all(names
                .filter((name) => name !== CACHE_NAME)
                .map((name) => caches.delete(name)))
        )
    );
});

self.addEventListener('fetch' ,(event) => {
    if (event.request.method !== 'GET') {
        return;
    }

    if (event.request.url.includes('/api/')) {
        event.respondWith(fetch(event.request));
        return;
    }

    event.respondWith(
        caches.match(event.request).then((cachedResponse) => {
            return cachedResponse || fetch(event.request);
        })
    );
});