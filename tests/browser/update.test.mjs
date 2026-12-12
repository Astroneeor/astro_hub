// Cloudflare tells browsers to keep scripts for hours. A new version must still be all new, never half and half.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { launch, ROOT } from './helpers.mjs';

test('a new version’s offline copy holds only new files, even when the browser was told to keep the old ones', async () => {
  let v = 1; const sw = fs.readFileSync(`${ROOT}/sw.js`, 'utf8');
  const server = http.createServer((q, r) => {
    const send = (type, body, cache = 'max-age=14400') => r.writeHead(200, { 'content-type': type, 'cache-control': cache }).end(body);
    if (q.url === '/sw.js') return send('text/javascript', sw.replace('__VERSION__', 'v' + v).replace('__FILES__', '["/index.html","/js/a.js"]'), 'no-cache');
    if (q.url === '/js/a.js') return send('text/javascript', `window.v = ${v}`);
    return send('text/html', `<title>${v}</title><script src="/js/a.js"></script>`, 'no-cache');
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await launch(); after(async () => { await browser.close(); server.closeAllConnections(); server.close(); }); const page = await browser.newPage();
  const kept = (n) => page.evaluate(async (name) => { for (let i = 0; i < 100; i++) { if ((await navigator.serviceWorker.ready) && (await caches.keys()).join() === 'station-' + name) { const c = await caches.open('station-' + name); return (await c.match('/js/a.js')).text(); } await new Promise((ok) => setTimeout(ok, 50)); } return 'never installed'; }, n);
  await page.goto(url); await page.evaluate(() => navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }));
  assert.equal(await kept('v1'), 'window.v = 1');
  v = 2; await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
  assert.equal(await kept('v2'), 'window.v = 2');
});
