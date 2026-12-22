/* Service worker: the game also starts without a connection. The build fills in the list of files. */
const NAME = 'kayuh-%VERSION%';
const FILES = JSON.parse('%FILES%');

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((all) => Promise.all(all.filter((n) => n !== NAME).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // The page itself comes fresh when there is a connection; everything else has a name that changes with its content.
  if (e.request.mode === 'navigate') e.respondWith(quick(e.request).catch(() => caches.match('/')));
  else e.respondWith(caches.match(e.request, { ignoreVary: true }).then((hit) => hit ?? fetch(e.request)));
});

/** A connection that hardly works should not keep anybody waiting. */
function quick(request) {
  return Promise.race([fetch(request), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]);
}
