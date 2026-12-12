/* Station service worker: always asks the server for the latest version; uses the saved copy only when offline.
   The server fills in the version and the file list, so a new file can't be forgotten here. */
const VERSION = '__VERSION__';
const FILES = __FILES__;
const CACHE = 'station-' + VERSION;
// Sign-in, data and settings from the server are never stored.
const NEVER = /^\/(auth\/|api\/|config\.json$|healthz$)/;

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
  if (url.origin !== location.origin || NEVER.test(url.pathname)) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then((res) => {
      if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
      return res;
    }).catch(async () => {
      const hit = await caches.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      const page = e.request.mode === 'navigate' && await caches.match('/index.html');
      return page || Response.error();
    }),
  );
});
