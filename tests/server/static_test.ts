import assert from 'node:assert/strict';
import { loadStatic } from '../../server/static.ts';
import { ROOT, testApp } from './util.ts';

Deno.test('serves the app files with types and no-cache', async () => {
  const get = await testApp();
  for (
    const [path, type] of [
      ['/', 'text/html; charset=utf-8'],
      ['/index.html', 'text/html; charset=utf-8'],
      [
        '/js/core.js',
        'text/javascript; charset=utf-8',
      ],
      ['/css/base.css', 'text/css; charset=utf-8'],
      ['/vendor/pdfjs/pdf.min.mjs', 'text/javascript; charset=utf-8'],
      [
        '/manifest.webmanifest',
        'application/manifest+json',
      ],
      ['/icon-192.png', 'image/png'],
    ]
  ) {
    const r = await get(path);
    assert.equal(r.status, 200, path);
    assert.equal(r.headers.get('content-type'), type, path);
    assert.equal(
      r.headers.get('cache-control'),
      /^\/(index\.html)?$/.test(path) ? 'no-cache, no-transform' : 'no-cache',
      path,
    );
    assert.equal(r.headers.get('cloudflare-cdn-cache-control'), 'no-store', path);
    assert.ok((await r.arrayBuffer()).byteLength > 0);
  }
});

Deno.test('unchanged files answer 304, HEAD has no body, other methods are refused', async () => {
  const get = await testApp();
  const etag = (await get('/js/core.js')).headers.get('etag')!;
  assert.ok(etag);
  assert.equal((await get('/js/core.js', { headers: { 'if-none-match': etag } })).status, 304);
  // Cloudflare turns a strong tag into a weak one when it compresses.
  assert.equal((await get('/js/core.js', { headers: { 'if-none-match': 'W/' + etag } })).status, 304);
  const head = await get('/', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal((await get('/', { method: 'POST', body: 'x' })).status, 405);
});

Deno.test('nothing outside the app folders is served', async () => {
  const get = await testApp();
  for (
    const p of [
      '/server/main.ts',
      '/.git/config',
      '/docs/',
      '/js/',
      '/..%2f.env',
      '/js/..%2f..%2f.env',
      '/js/%2e%2e/server/main.ts',
      '/supabase/migrations/0001_station.sql',
      '/deno.json',
      '/README.txt',
      '/%',
      '/js/core.js%00',
    ]
  ) assert.equal((await get(p)).status, 404, p);
});

Deno.test('the service worker lists every app file and its version follows the contents', async () => {
  const dir = await Deno.makeTempDir();
  const write = (p: string, t: string) => Deno.writeTextFile(`${dir}/${p}`, t);
  for (const d of ['js', 'css', 'fonts', 'vendor', 'email']) await Deno.mkdir(`${dir}/${d}`);
  await write('index.html', '<p>');
  await write('sw.js', "const VERSION = '__VERSION__';\nconst FILES = __FILES__;");
  await write('js/a.js', '1');
  const one = await loadStatic(dir);
  await write('js/a.js', '2');
  const two = await loadStatic(dir);
  assert.notEqual(one.version, two.version);
  const real = await loadStatic(ROOT);
  const sw = await (await real.serve(new Request('https://station.test/sw.js'))).text();
  assert.ok(sw.includes(real.version));
  assert.ok(!sw.includes('__'));
  assert.ok(real.files.includes('/js/core.js') && real.files.includes('/css/fonts.css'));
  for (const f of real.files) assert.ok(sw.includes(JSON.stringify(f)), f);
  assert.ok(!real.files.some((f) => f.startsWith('/email/') || f === '/sw.js'));
});

Deno.test('security headers are on every answer', async () => {
  const get = await testApp();
  for (const p of ['/', '/js/core.js', '/nope', '/healthz', '/config.json']) {
    const h = (await get(p)).headers;
    const csp = h.get('content-security-policy')!;
    const script = csp.split('; ').find((d) => d.startsWith('script-src '))!;
    assert.equal(script, "script-src 'self' https://challenges.cloudflare.com", p);
    assert.ok(csp.startsWith("default-src 'none'") && csp.includes("frame-ancestors 'none'"));
    assert.equal(h.get('x-content-type-options'), 'nosniff');
    assert.equal(h.get('referrer-policy'), 'no-referrer');
  }
});

Deno.test('health and public config', async () => {
  const get = await testApp({ turnstileSiteKey: 'site', googleEnabled: true });
  assert.equal(await (await get('/healthz')).text(), 'ok');
  const cfg = await (await get('/config.json')).json();
  assert.deepEqual(Object.keys(cfg).sort(), ['googleEnabled', 'turnstileSiteKey', 'version']);
  assert.equal(cfg.turnstileSiteKey, 'site');
  assert.equal(cfg.googleEnabled, true);
});
