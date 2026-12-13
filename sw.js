/* Station service worker. The app always opens from the copy on the device, so it starts at once and works with no
   connection, a weak one, or a server that is down behind something that still answers. A new version is downloaded
   whole, in the background, and js/pwa.js decides when to switch to it: a page never gets half of each.
   The server fills in the version and the file list, so a new file can't be forgotten here. */
const VERSION = '__VERSION__';
const FILES = __FILES__;
const CACHE = 'station-' + VERSION;
// Everything not in the list (sign-in, data, settings from the server) goes straight to the network and is never stored.
const KNOWN = new Set(FILES);

self.addEventListener('install', (e) => {
  // 'reload' goes past the browser's own cache, which may still hold the old version's files.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const file = url.pathname === '/' ? '/index.html' : url.pathname;
  if (url.origin !== location.origin || !KNOWN.has(file)) return;
  // The browser may have cleared the copy to save space: then, and only then, ask the server.
  e.respondWith(caches.open(CACHE).then((c) => c.match(file)).then((hit) => hit || fetch(e.request, { cache: 'no-cache' })));
});
