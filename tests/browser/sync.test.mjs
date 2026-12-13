// The browser is a cache: what one device saves reaches the others, and nothing is lost or left behind.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, startStation, signIn, setUp, watchErrors } from './helpers.mjs';

let browser, app;
before(async () => { browser = await launch(); app = await startStation(); });
after(async () => { await browser?.close(); await app?.close(); });

const profile = async (who) => { const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage(); if (who) await signIn(page, app, who); return { ctx, page }; };
const sync = (page) => page.evaluate(() => Supa.sync());
const put = (page, id, title, more = {}) => page.evaluate(([i, t, m]) => { Store.put('notes', { id: i, title: t, ...m }); }, [id, title, more]);
const title = (page, id) => page.evaluate((i) => Store.get('notes', i)?.title ?? null, id);
const pending = (page) => page.evaluate(() => Array.from(Store.dirty));
const settle = (page) => page.waitForFunction(() => !Store.dirty.size && !Supa.busy);
const inApp = (page) => page.waitForSelector('#content > *');
const left = (page, id) => page.evaluate(async (u) => ({
  dbs: (await indexedDB.databases()).map((d) => d.name).filter((n) => n.includes(u)),
  keys: Object.entries(localStorage).filter(([k, v]) => k.includes(u) || v.includes(u)).map(([k]) => k),
}), id);
const expire = (page) => page.evaluate(async () => { const s = JSON.parse(localStorage.getItem('station.session')); s.exp = 0; s.refresh = 'not-a-real-token'; localStorage.setItem('station.session', JSON.stringify(s)); await Account.token().catch(() => {}); });

test('edits, deletions and offline work reach the other device', async () => {
  const who = await app.account(); const a = await profile(who), b = await profile(who); const errors = watchErrors(b.page);
  await put(a.page, 'n1', 'from A'); await sync(a.page); await sync(b.page);
  assert.equal(await title(b.page, 'n1'), 'from A');
  await b.page.evaluate(() => { Store.remove('notes', 'n1'); }); await sync(b.page); await sync(a.page); await sync(a.page);
  assert.equal(await title(a.page, 'n1'), null);
  assert.deepEqual(errors, []);
  await a.ctx.setOffline(true); await put(a.page, 'n2', 'made offline'); await sync(a.page);
  assert.deepEqual(await pending(a.page), ['notes/n2']);
  await a.ctx.setOffline(false); await settle(a.page); await sync(b.page);
  assert.equal(await title(b.page, 'n2'), 'made offline');
  await a.ctx.close(); await b.ctx.close();
});

test('starter items appear once, not again on a second device', async () => {
  const who = await app.account(); const a = await profile(who); await settle(a.page);
  const count = (p) => p.evaluate(() => ['habits', 'hobbies', 'tasks'].map((c) => Store.all(c).length));
  const first = await count(a.page); assert.ok(first[0] > 0);
  await a.page.evaluate(() => { const h = Store.all('habits')[0]; Store.patch('habits', h.id, { name: 'Renamed' }); }); await sync(a.page);
  const b = await profile(who);
  assert.deepEqual(await count(b.page), first);
  assert.ok(await b.page.evaluate(() => Store.all('habits').some((h) => h.name === 'Renamed')));
  await a.ctx.close(); await b.ctx.close();
});

test('a connection that drops mid-upload loses nothing and doubles nothing', async () => {
  const who = await app.account(); const { ctx, page } = await profile(who); await settle(page);
  const rows = () => Number(app.sql(`select count(*) from records where user_id='${who.id}'`)); const before = rows();
  let dropped = 0; await page.route('**/api/records', async (r) => { if (r.request().method() !== 'POST') return r.continue(); dropped++; await r.fetch(); await r.abort(); }); // it arrives, the answer doesn't
  await page.evaluate(() => { for (let i = 0; i < 5; i++) Store.put('notes', { id: 'd' + i, title: 'drop ' + i }); }); await sync(page);
  assert.ok(dropped >= 1); assert.equal((await pending(page)).length, 5);
  await page.reload(); await inApp(page); assert.equal((await pending(page)).length, 5, 'still remembered after closing the app');
  await page.unroute('**/api/records'); await sync(page); await settle(page);
  assert.equal(rows() - before, 5);
  const b = await profile(who); for (let i = 0; i < 5; i++) assert.equal(await title(b.page, 'd' + i), 'drop ' + i);
  await ctx.close(); await b.ctx.close();
});

test('an edit made while the previous version is uploading still arrives', async () => {
  const who = await app.account(); const { ctx, page } = await profile(who); await settle(page);
  let go; const held = new Promise((ok) => { go = ok; }); let first = true;
  const uploading = page.waitForRequest((r) => /\/api\/records$/.test(r.url()) && r.method() === 'POST');
  await page.route('**/api/records', async (r) => { if (r.request().method() === 'POST' && first) { first = false; await held; } await r.continue(); });
  await put(page, 'e1', 'early'); await uploading; await put(page, 'e1', 'final'); go();
  await settle(page);
  const b = await profile(who); assert.equal(await title(b.page, 'e1'), 'final');
  await ctx.close(); await b.ctx.close();
});

test('editing something saved by a device with a fast clock still counts', async () => {
  const who = await app.account(); const a = await profile(who), b = await profile(who);
  await a.page.evaluate(() => { const real = Date.now; Date.now = () => real() + 3600e3; Store.put('notes', { id: 'c1', title: 'fast clock' }); Date.now = real; }); await sync(a.page); await settle(a.page); await sync(b.page);
  assert.equal(await title(b.page, 'c1'), 'fast clock');
  await put(b.page, 'c1', 'edited after'); await sync(b.page); await sync(a.page);
  assert.equal(await title(a.page, 'c1'), 'edited after');
  await a.ctx.close(); await b.ctx.close();
});

test('two tabs don’t forget each other’s unsent edits', async () => {
  const who = await app.account(); const { ctx, page } = await profile(who); await settle(page);
  const two = await ctx.newPage(); await two.goto(app.url); await inApp(two); await settle(two);
  await ctx.setOffline(true); await put(page, 't1', 'tab one'); await put(two, 't2', 'tab two'); await page.waitForTimeout(300);
  await two.close(); await ctx.setOffline(false); await ctx.setOffline(true); await page.reload(); await inApp(page);
  assert.equal(await title(page, 't1'), 'tab one'); assert.equal(await title(page, 't2'), 'tab two');
  await ctx.setOffline(false); await sync(page); await settle(page);
  const b = await profile(who); assert.equal(await title(b.page, 't1'), 'tab one'); assert.equal(await title(b.page, 't2'), 'tab two');
  await ctx.close(); await b.ctx.close();
});

test('signing out leaves nothing behind for the next person', async () => {
  const a = await app.account(), b = await app.account(); const { ctx, page } = await profile(a);
  await put(page, 's1', 'private-to-a');
  await page.evaluate(() => Files.add([new File(['private-to-a'], 'a.txt', { type: 'text/plain' })], 'general', 'general'));
  await page.evaluate(() => App.go('settings')); await page.click('[data-act="signOut"]');
  await page.waitForSelector('#account #acPass');
  assert.deepEqual(await left(page, a.id), { dbs: [], keys: [] });
  assert.ok(!(await page.content()).includes('private-to-a')); assert.ok(!(await page.content()).includes(a.email));
  assert.ok(!JSON.stringify(await page.evaluate(() => ({ ...localStorage, ...sessionStorage }))).includes(a.email));
  await signIn(page, app, b);
  assert.equal(await title(page, 's1'), null); assert.equal(await page.evaluate(() => Store.all('files').length), 0);
  // what A saved, file included, was sent before leaving
  const again = await profile(a); assert.equal(await title(again.page, 's1'), 'private-to-a');
  assert.equal(await again.page.evaluate(async () => { const f = Store.all('files')[0]; return (await Files.blob(f)).text(); }), 'private-to-a');
  await ctx.close(); await again.ctx.close();
});

test('signing out offline with unsent edits asks first', async () => {
  const who = await app.account(); const { ctx, page } = await profile(who); await settle(page);
  await ctx.setOffline(true); await put(page, 'o1', 'not sent');
  await page.evaluate(() => { window.__out = SignOut.run(); });
  const box = page.locator('.modal').last(); await box.getByRole('button', { name: 'Sign out anyway' }).waitFor();
  for (const name of ['Try again', 'Export a backup', 'Cancel']) assert.equal(await box.getByRole('button', { name }).count(), 1, name);
  const dl = page.waitForEvent('download'); await box.getByRole('button', { name: 'Export a backup' }).click();
  const fs = await import('node:fs'); assert.match(fs.readFileSync(await (await dl).path(), 'utf8'), /not sent/);
  await page.locator('.modal').last().getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await page.evaluate(() => window.__out), 'cancelled');
  assert.equal(await title(page, 'o1'), 'not sent'); assert.deepEqual(await pending(page), ['notes/o1']);
  await page.evaluate(() => { SignOut.run(); }); await page.getByRole('button', { name: 'Sign out anyway' }).click();
  await page.waitForSelector('#account #acPass'); assert.deepEqual(await left(page, who.id), { dbs: [], keys: [] });
  await ctx.close();
});

test('signing out in one tab signs out the other, which can’t bring the data back', async () => {
  const who = await app.account(); const { ctx, page } = await profile(who); await settle(page);
  const two = await ctx.newPage(); await two.goto(app.url); await inApp(two);
  await put(two, 'w1', 'typed in the other tab');
  await page.evaluate(() => { SignOut.run(); });
  await page.waitForSelector('#account #acPass'); await two.waitForSelector('#account #acPass');
  await two.waitForTimeout(1500);
  assert.deepEqual(await left(two, who.id), { dbs: [], keys: [] });
  const b = await profile(who); assert.equal(await title(b.page, 'w1'), 'typed in the other tab');
  await ctx.close(); await b.ctx.close();
});

test('an expired sign-in keeps unsent edits and sends them after signing in again', async () => {
  const who = await app.account(); const { ctx, page } = await profile(who); await settle(page);
  await ctx.setOffline(true); await put(page, 'x1', 'kept'); await page.waitForTimeout(200); await ctx.setOffline(false); await expire(page);
  await page.waitForSelector('#account #acPass'); assert.equal(await page.locator('#content').isVisible(), false);
  await page.fill('#acPass', who.password); await page.click('#acGo'); await inApp(page); await settle(page);
  const b = await profile(who); assert.equal(await title(b.page, 'x1'), 'kept');
  await ctx.close(); await b.ctx.close();
});

test('someone else signing in is told about unsent changes, sees none, and receives none', async () => {
  const a = await app.account(), b = await app.account(); const { ctx, page } = await profile(a); await settle(page);
  const old = await ctx.newPage(); await old.goto(app.url); await inApp(old); await settle(old); // A's app also open in a second tab
  await ctx.setOffline(true); await put(page, 'z1', 'secret-of-a'); await page.waitForTimeout(200); await ctx.setOffline(false); await expire(page);
  await page.waitForSelector('#account #acPass');
  await page.fill('#acEmail', b.email); await page.fill('#acPass', b.password); await page.click('#acGo'); await setUp(page);
  await page.getByText('Another account has unsent changes on this device.').first().waitFor();
  assert.equal(await title(page, 'z1'), null); assert.ok(!(await page.content()).includes('secret-of-a'));
  await old.waitForFunction((id) => Account.session()?.userId === id && Store.ready, b.id); await settle(page); await settle(old);
  await page.evaluate(() => SignOut.run().catch(() => {})).catch(() => {}); await page.waitForSelector('#account #acPass');
  const clean = await profile(b); assert.equal(await title(clean.page, 'z1'), null, 'nothing of A’s went to B');
  await signIn(page, app, a); await settle(page); const c = await profile(a); assert.equal(await title(c.page, 'z1'), 'secret-of-a');
  await ctx.close(); await clean.ctx.close(); await c.ctx.close();
});

test('a page from one account never sends with another account’s sign-in', async () => {
  const a = await app.account(), b = await app.account(); const A = await profile(a), B = await profile(b); await settle(A.page);
  const other = await B.page.evaluate(() => localStorage.getItem('station.session'));
  const sent = []; A.page.on('request', (r) => { if (/\/api\//.test(r.url())) sent.push(r.headers().authorization); });
  const res = await A.page.evaluate(async (s) => { localStorage.setItem('station.session', s); return Supa.api('GET', '/usage').then(() => 'sent', () => 'refused'); }, other).catch(() => 'refused');
  assert.equal(res, 'refused'); assert.deepEqual(sent, []);
  await A.ctx.close(); await B.ctx.close();
});

test('the app opens, takes edits and keeps them with the network off', async () => {
  const who = await app.account(); const { ctx, page } = await profile(who); await settle(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {})); await page.reload(); await page.waitForFunction(() => navigator.serviceWorker.controller);
  await ctx.setOffline(true); await page.reload(); await inApp(page); await put(page, 'f1', 'offline edit'); await page.waitForTimeout(200);
  await page.reload(); await inApp(page); assert.equal(await title(page, 'f1'), 'offline edit');
  await ctx.close();
});

test('a first download that fails says so instead of showing an empty app', async () => {
  const who = await app.account(); const a = await profile(who); await put(a.page, 'p1', 'already there'); await sync(a.page);
  const { ctx, page } = await profile(); await page.route('**/api/records?**', (r) => r.abort());
  await page.goto(app.url); await page.fill('#acEmail', who.email); await page.fill('#acPass', who.password); await page.click('#acGo');
  await page.getByRole('button', { name: 'Try again' }).waitFor(); assert.equal(await page.locator('#content > *').count(), 0);
  await page.unroute('**/api/records?**'); await page.getByRole('button', { name: 'Try again' }).click(); await inApp(page);
  assert.equal(await title(page, 'p1'), 'already there');
  await a.ctx.close(); await ctx.close();
});

test('the account card, files on two devices, and deleting the account', async () => {
  const who = await app.account(); const a = await profile(who), b = await profile(who);
  await a.page.evaluate(() => Files.add([new File(['x'.repeat(3000)], 'f.txt', { type: 'text/plain' })], 'general', 'general'));
  await a.page.waitForFunction(() => Store.all('files')[0]?.status === 'cloud'); await settle(a.page); await sync(b.page);
  assert.equal(await b.page.evaluate(async () => (await Files.blob(Store.all('files')[0])).size), 3000);
  await b.page.evaluate(() => App.go('settings')); const card = b.page.locator('#accountCard');
  await b.page.waitForFunction(() => /3 KB of 1 GB/.test(document.querySelector('#accountCard').innerText));
  assert.ok((await card.innerText()).includes(who.email)); assert.match(await card.innerText(), /Last synced/);
  app.sql(`update records set data = (select data from records where user_id='${who.id}' order by id limit 1), updated_at = updated_at + 1 where user_id='${who.id}' and id = (select id from records where user_id='${who.id}' order by id desc limit 1)`);
  await sync(b.page); assert.match(await card.innerText(), /1 item can’t be read/);
  await b.page.click('[data-act="accountDelete"]'); const ok = b.page.locator('.modal').last().getByRole('button', { name: 'Delete my account' });
  assert.equal(await ok.isDisabled(), true); await b.page.fill('#delEmail', who.email); await ok.click();
  await b.page.waitForSelector('#account #acPass'); assert.deepEqual(await left(b.page, who.id), { dbs: [], keys: [] });
  assert.equal(app.sql(`select count(*) from auth.users where id='${who.id}'`), '0'); assert.equal(app.sql(`select count(*) from storage.objects where name like '${who.id}/%'`), '0');
  await a.ctx.close(); await b.ctx.close();
});

test('a download this device failed to keep comes again after a restart', async () => {
  const who = await app.account(); const a = await profile(who), b = await profile(who); await settle(a.page); await settle(b.page);
  await put(a.page, 'lost-1', 'must not vanish'); await settle(a.page);
  await b.page.evaluate(() => { const real = IDB.putRemote; IDB.putRemote = async (...x) => { IDB.putRemote = real; throw new DOMException('full', 'QuotaExceededError'); }; });
  await sync(b.page); assert.equal(await title(b.page, 'lost-1'), 'must not vanish');
  await a.page.waitForTimeout(6000); // the server looks back 5 seconds, which would hide the gap
  await put(a.page, 'lost-2', 'the next one'); await settle(a.page); await sync(b.page);
  await b.page.reload(); await inApp(b.page); await sync(b.page);
  assert.equal(await title(b.page, 'lost-1'), 'must not vanish'); assert.equal(await title(b.page, 'lost-2'), 'the next one');
  await a.ctx.close(); await b.ctx.close();
});

test('“Sync now” finds items missing from this device’s copy', async () => {
  const who = await app.account(); const { ctx, page } = await profile(who); await put(page, 'gap', 'was missing'); await settle(page); await page.waitForTimeout(6000); await put(page, 'later', 'newer'); await settle(page); await sync(page);
  await page.evaluate(async () => { Store.col('notes').delete('gap'); const name = (await indexedDB.databases()).map((d) => d.name).find((n) => n.startsWith('station-') && n.endsWith(Supa.userId)); await new Promise((ok) => { const r = indexedDB.open(name); r.onsuccess = () => { const t = r.result.transaction('records', 'readwrite'); t.objectStore('records').delete('notes/gap'); t.oncomplete = () => { r.result.close(); ok(); }; }; }); });
  await page.reload(); await inApp(page); await sync(page); assert.equal(await title(page, 'gap'), null);
  await page.evaluate(() => Actions.syncNow()); assert.equal(await title(page, 'gap'), 'was missing'); await ctx.close();
});
