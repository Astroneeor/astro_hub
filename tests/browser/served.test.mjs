// The app as the real server sends it: libraries, fonts and offline use, under the real security policy.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, startStation, signIn, watchErrors } from './helpers.mjs';
import { docx, xlsx, pdf } from './fixtures.mjs';

let browser, app, who;
before(async () => { browser = await launch(); app = await startStation(); who = await app.account(); });
after(async () => { await browser?.close(); await app?.close(); });

async function open() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage(); const errors = watchErrors(page); const outside = [];
  page.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(app.url)) outside.push(r.url()); });
  await signIn(page, app, who);
  return { ctx, page, errors, outside };
}
const addFile = (page, name, type, buf) => page.evaluate(async ([n, t, b]) => {
  const bytes = Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
  await Files.add([new File([bytes], n, { type: t })], 'general', 'general');
  Files.open(Store.all('files').find((f) => f.name === n).id);
}, [name, type, buf.toString('base64')]);

test('Word and Excel files open inside the app, with nothing loaded from elsewhere', async () => {
  const { ctx, page, errors, outside } = await open();
  await addFile(page, 'a.docx', '', docx('Hello from Word'));
  await page.waitForFunction(() => document.querySelector('.fl-doc')?.textContent.includes('Hello from Word'));
  await page.evaluate(() => Modal.closeAll());
  await addFile(page, 'b.xlsx', '', xlsx([['Item', 'Cost'], ['Bread', 4.5]]));
  await page.waitForFunction(() => /Bread/.test(document.querySelector('.fl-sheet')?.textContent || ''));
  assert.deepEqual(errors, []); assert.deepEqual(outside, []);
  await ctx.close();
});

test('a PDF bank statement can be read', async () => {
  const { ctx, page, errors, outside } = await open();
  await page.evaluate(() => { App.go('finance'); openFinImport(); });
  await page.setInputFiles('#fiFile', { name: 'statement.pdf', mimeType: 'application/pdf',
    buffer: pdf(['Statement period 2026-11-01 to 2026-11-30', '2026-11-03 TIM HORTONS 4.25', '2026-11-05 PAYROLL DEPOSIT 900.00']) });
  await page.waitForSelector('.fi-row');
  assert.equal(await page.locator('.fi-row').count(), 2);
  assert.deepEqual(errors, []); assert.deepEqual(outside, []);
  await ctx.close();
});

test('fonts come from Station', async () => {
  const { ctx, page } = await open();
  const ok = await page.evaluate(async () => {
    const want = ['Newsreader', 'Instrument Sans', 'JetBrains Mono', 'Nunito', 'Caveat'];
    const got = await Promise.all(want.map((f) => document.fonts.load(`16px "${f}"`, 'Abc')));
    return got.every((l) => l.length && l[0].status === 'loaded');
  });
  assert.ok(ok); await ctx.close();
});

test('the app reopens with the network off, and unknown files are not faked', async () => {
  const { ctx, page, errors } = await open();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); await page.waitForFunction(() => navigator.serviceWorker.controller);
  errors.length = 0;
  await ctx.setOffline(true);
  await page.reload(); await page.waitForSelector('#content > *');
  await page.evaluate(() => Files.loadXlsx()); // a library never opened before
  assert.equal(await page.evaluate(() => fetch('/js/nope.js').then(() => 'answered', () => 'failed')), 'failed');
  const kept = await page.evaluate(async () => (await (await caches.open((await caches.keys())[0])).keys()).map((r) => new URL(r.url).pathname));
  assert.ok(!kept.some((p) => /^\/(api|auth)\/|config\.json|healthz/.test(p)));
  await ctx.close();
});

test('every page opens without errors, on a phone and a laptop', async () => {
  const { ctx, page, errors, outside } = await open();
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const id of await page.evaluate(() => Object.keys(Pages))) {
      await page.evaluate((p) => App.go(p), id);
      assert.ok(!/This section hit an error/.test(await page.locator('#content').innerText()), id);
    }
  }
  assert.deepEqual(errors, []); assert.deepEqual(outside, []);
  await ctx.close();
});

test('the installed app opens when the server is down but something in front of it still answers', async () => {
  for (const [status, what] of [[502, 'Cloudflare or the home connection'], [404, 'the proxy while Station restarts']]) {
    const { ctx, page } = await open(); await page.evaluate(async () => { await navigator.serviceWorker.ready; }); await page.reload(); await page.waitForFunction(() => navigator.serviceWorker.controller);
    await ctx.route('**/*', (r) => r.fulfill({ status, contentType: 'text/html', body: '<h1>error page</h1>' }));
    await page.reload(); await page.waitForSelector('#content > *', { timeout: 10000 }).catch(() => assert.fail(`${status} from ${what} replaced the app`));
    await ctx.close();
  }
});

test('a connection that never answers doesn’t hold the app up', async () => {
  const { ctx, page } = await open(); await page.evaluate(async () => { await navigator.serviceWorker.ready; }); await page.reload(); await page.waitForFunction(() => navigator.serviceWorker.controller);
  await ctx.route('**/*', () => {}); const at = Date.now(); await page.reload({ waitUntil: 'commit', timeout: 10000 }); await page.waitForSelector('#content > *', { timeout: 10000 }); assert.ok(Date.now() - at < 5000);
  await ctx.unrouteAll({ behavior: 'ignoreErrors' }); await ctx.close();
});
