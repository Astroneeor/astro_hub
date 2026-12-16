// Station is nobody's in particular: no leftovers from the app it grew out of, and the personal parts are add-ons.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { launch, startStation, signIn, watchErrors, PAGES, ROOT } from './helpers.mjs';
import { TABBED, tabsOf, openTab } from './look-audit.mjs';

let browser, app;
before(async () => { browser = await launch(); app = await startStation(); });
after(async () => { await browser?.close(); await app?.close(); });

const ZONE = 'Pacific/Auckland'; // unlike the machine's own and unlike the old app's
const profile = async (who, setup) => { const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: ZONE }); const page = await ctx.newPage(); const errors = watchErrors(page); await signIn(page, app, who, setup); return { ctx, page, errors }; };
const fresh = async (setup) => profile(await app.account(), setup);
const settle = (page) => page.waitForFunction(() => !Store.dirty.size && !Supa.busy);
const go = (page, id) => page.evaluate((p) => { App.go(p); App.renderPage(); }, id);
const addon = async (page, id, on) => { await go(page, 'settings'); await page.click('#content [data-act="addonLibrary"]'); const card = page.locator(`.modal .lib-card:has([data-id="${id}"])`); await card.locator(on ? '[data-act="addonAdd"]' : '[data-act="addonRemove"]').click(); if (!on) await page.click('.modal [data-ok]'); await card.locator(on ? '[data-act="addonRemove"]' : '[data-act="addonAdd"]').waitFor(); await page.evaluate(() => Modal.closeAll()); }; // through the library, as a person would
const nav = (page) => page.locator('#navgroups').innerText();
const PERSONAL = /Saahim|Life Hub|MSc|multiple sclerosis|MRI|Substack|claude\.ai/;

test('a new account has no 75 Hard or Islam anywhere', async () => {
  const { ctx, page, errors } = await fresh(); const NOT = /75 Hard|Islam|Qur|zakat|salah/i;
  assert.doesNotMatch(await nav(page), NOT);
  assert.doesNotMatch(await page.locator('#content').innerText(), NOT, 'Home');
  await page.evaluate(() => QuickCapture.open()); assert.doesNotMatch(await page.locator('.modal').innerText(), NOT, 'Capture'); await page.keyboard.press('Escape');
  for (const col of ['tasks', 'events', 'notes', 'projects', 'goals']) {
    await page.evaluate((c) => openRecord(c, null), col); await page.waitForTimeout(50);
    assert.doesNotMatch(await page.evaluate(() => [...document.querySelectorAll('option')].map((o) => o.textContent).join('|')), NOT, col);
    await page.evaluate(() => Modal.closeAll());
  }
  for (const p of ['tasks', 'time', 'habits', 'goals', 'projects']) { await go(page, p); assert.doesNotMatch(await page.locator('#content').evaluate((e) => e.innerHTML), NOT, p); }
  await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => App.moreSheet());
  assert.doesNotMatch(await page.evaluate(() => document.querySelector('.overlay').innerText), NOT, 'More');
  assert.deepEqual(errors, []); await ctx.close();
});

test('Islam: on adds its section, checklist and habit; off hides them; on again brings back the same ones', async () => {
  const { ctx, page } = await fresh();
  const habits = () => page.evaluate(() => Habits.all().map((h) => h.name).filter((n) => /Qur/.test(n)));
  const zakat = () => page.evaluate(() => Store.all('checklist').filter((c) => c.group === 'zakat').length);
  assert.deepEqual(await habits(), []);
  await addon(page, 'islam', true);
  assert.match(await nav(page), /Islam/); assert.deepEqual(await habits(), ["Qur'an reading"]); const n = await zakat(); assert.ok(n >= 8);
  await page.evaluate(() => { Store.put('duas', { id: 'd1', title: 'Kept words' }); const h = Habits.all().find((x) => /Qur/.test(x.name)); Habits.setDay(D.today(), { habits: { [h.id]: 'done' } }); });
  await addon(page, 'islam', false);
  assert.doesNotMatch(await nav(page), /Islam/); assert.deepEqual(await habits(), []);
  assert.equal(await page.evaluate(() => SearchSources.flatMap((s) => s('kept words')).length), 0, 'not in search either');
  await addon(page, 'islam', true);
  assert.deepEqual(await habits(), ["Qur'an reading"]); assert.equal(await zakat(), n); assert.equal(await page.evaluate(() => Store.get('duas', 'd1').title), 'Kept words');
  assert.equal(await page.evaluate(() => Object.values(Habits.day(D.today()).habits)[0]), 'done');
  await ctx.close();
});

test('something filed under an add-on keeps its area when edited with the add-on off', async () => {
  const { ctx, page } = await fresh();
  await page.evaluate(() => { Store.put('events', { id: 'e1', title: 'Jumuah', area: 'islam', date: D.today() }); openRecord('events', 'e1'); });
  assert.equal(await page.locator('select[name="area"]').inputValue(), 'islam');
  await ctx.close();
});

test('75 Hard starts with the classic list and offers the winter routine', async () => {
  const { ctx, page } = await fresh({ addons: ['hard75'] });
  const tasks = () => page.evaluate(() => H75.tasksFor(D.today()).map((t) => t.label));
  const classic = await tasks(); assert.equal(classic.length, 6); assert.ok(classic.includes('Progress photo'));
  await go(page, 'hard75'); await page.click('[data-act="h75Begin"]'); await page.evaluate(() => Supa.sync());
  assert.deepEqual(await tasks(), classic, 'syncing does not swap the list');
  await page.evaluate(() => { const c = H75.cfg(); c.attempts[0].start = D.add(D.today(), -1); H75.save(c); const a = H75.current(), y = D.add(D.today(), -1), done = {}; H75.tasksFor(y).forEach((t) => { done[t.id] = true; }); H75.patch(a, y, { done, water: 9, pages: 99 }); });
  const yesterday = () => page.evaluate(() => H75.progress(H75.current(), D.add(D.today(), -1)).total);
  await page.evaluate(() => { UI.set('hard75', 'setup'); App.renderPage(); }); await page.click('[data-act="h75Template"][data-k="winter"]'); await page.click('.modal .btn:has-text("Use this list")');
  await page.waitForFunction(() => H75.tasksFor(D.today()).length === 24); assert.ok((await tasks()).includes('Cold Shower')); assert.equal(await yesterday(), 6, 'yesterday keeps its own list');
  await page.waitForTimeout(80); await page.click('[data-act="h75Template"][data-k="classic"]'); await page.click('.modal .btn:has-text("Use this list")');
  await page.waitForFunction(() => H75.tasksFor(D.today()).length === 6); assert.equal(await yesterday(), 6);
  assert.equal(await page.evaluate(() => new Set(H75.cfg().tasks.map((t) => t.id)).size === H75.cfg().tasks.length), true, 'every task can be told apart');
  await ctx.close();
});

test('the gym rotation fills an empty plan and leaves a real one alone', async () => {
  const { ctx, page } = await fresh(); const days = () => page.evaluate(() => Gym.plan().days.map((d) => d.name));
  assert.deepEqual(await days(), []);
  await go(page, 'gym'); assert.doesNotMatch(await page.locator('#content').evaluate((e) => e.innerHTML), /10-day/);
  await addon(page, 'gymRotation', true); assert.equal((await days()).length, 10);
  await addon(page, 'gymRotation', false); assert.equal((await days()).length, 10, 'turning it off never removes days');
  await page.evaluate(() => { const p = Gym.plan(); p.days = [presetDay(['My own day', []])]; Gym.savePlan(p); });
  await addon(page, 'gymRotation', true); assert.deepEqual(await days(), ['My own day']);
  await ctx.close();
});

test('no page, tab or file names the old app or its owner', async () => {
  const { ctx, page, errors } = await fresh({ addons: ['hard75', 'islam', 'gymRotation'] });
  // The one place the old name belongs: the theme that brings its look back.
  const look = async (where) => { const t = await page.evaluate(() => (document.title + document.querySelector('#app').innerHTML).replaceAll('data-theme="lifehub" aria-pressed="false">Life Hub<', '')); const m = PERSONAL.exec(t); assert.equal(m && t.slice(Math.max(0, m.index - 60), m.index + 60), null, where); };
  for (const p of PAGES) { await go(page, p); await look(p); if (TABBED.includes(p)) for (const t of await tabsOf(page, p)) { await openTab(page, p, t); await look(`${p}/${t}`); } }
  for (const a of ['calReminders', 'nudgeOpen', 'importData']) { await page.evaluate((x) => Actions[x]({}), a); assert.doesNotMatch(await page.evaluate(() => document.body.innerText.replace(/Locked In\s*Mission Control\s*Life Hub/g, '')), PERSONAL, a); await page.keyboard.press('Escape'); }
  for (const f of ['index.html', 'manifest.webmanifest']) assert.doesNotMatch(fs.readFileSync(`${ROOT}/${f}`, 'utf8'), PERSONAL, f);
  assert.deepEqual(errors, []); await ctx.close();
});

test('the greeting uses the name given at sign-up, as plain text, and the clock uses the device zone', async () => {
  const who = await app.account(); const { ctx, page } = await profile(who, { name: '<img src=x onerror=alert(1)>Neeor' });
  assert.match(await page.locator('.hh-greet').innerText(), /, <img src=x onerror=alert\(1\)>Neeor\.$/i); assert.equal(await page.locator('.hh-greet img').count(), 0);
  assert.equal(await page.evaluate(() => D.tz()), ZONE); await settle(page);
  const b = await profile(who); assert.match(await b.page.locator('.hh-greet').innerText(), /Neeor/i, 'asked once, not on every device'); await b.ctx.close(); await ctx.close();
  const c = await fresh({ name: '' }); assert.match(await c.page.locator('.hh-greet').innerText(), /^(good \w+|still up)\.$/i, 'no name, no stray comma'); await c.ctx.close();
});

test('closing the app halfway through set-up asks again and still adds the starters', async () => {
  const who = await app.account(); const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.goto(app.url); await page.fill('#acEmail', who.email); await page.fill('#acPass', who.password); await page.click('#acGo');
  await page.waitForSelector('#account[data-screen="name"]'); await page.reload(); await page.waitForSelector('#account[data-screen="name"]');
  await page.fill('#acName', 'Sam'); await page.click('#acGo'); await page.waitForSelector('#content > *');
  assert.deepEqual(await page.evaluate(() => Settings.get().addons), [], 'nothing added until chosen in the library');
  await page.evaluate(() => { Addons.set('islam', true); App.renderNav(); bump(); });
  assert.match(await nav(page), /Islam/); assert.ok(await page.evaluate(() => Store.all('habits').length > 1)); await ctx.close();
});

test('a backup from the original app comes in whole, turns on what it uses, and reaches another device', async () => {
  const raw = fs.readFileSync(`${ROOT}/tests/browser/fixtures/life-hub-backup.json`, 'utf8'); const backup = JSON.parse(raw);
  const who = await app.account(); const { ctx, page, errors } = await profile(who, { name: 'Neeor' });
  await go(page, 'settings'); await page.click('[data-act="importData"]'); await page.setInputFiles('#impFile', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(raw) });
  await page.waitForFunction(() => document.querySelector('#impText').value.length > 100); await page.click('#impGo');
  await page.getByText(`Imported ${backup.records.length} records`).waitFor(); await settle(page);
  const check = async (p, where) => {
    const got = await p.evaluate(() => ({ ids: Object.keys(Store.data).flatMap((c) => Store.all(c).map((r) => `${c}/${r.id}`)), addons: Settings.get().addons, name: Settings.get().name, photo: Store.get('media', 'bk-photo').dataUrl, day: H75.progress(H75.current(), '2026-12-02'), rows: H75.tasksFor('2026-12-02').length }));
    assert.deepEqual(backup.records.map((r) => `${r.col}/${r.id}`).filter((k) => !got.ids.includes(k)), [], where + ': nothing missing'); assert.ok(!got.ids.includes('tasks/bk-gone'));
    assert.deepEqual([...got.addons].sort(), ['gymRotation', 'hard75', 'islam'], where); assert.equal(got.name, 'Neeor', where + ': the backup has no name of its own');
    assert.equal(got.photo, backup.records.find((r) => r.id === 'bk-photo').dataUrl); assert.equal(got.day.n, 2); assert.equal(got.rows, 24, 'the attempt keeps the list it was made with');
  };
  await check(page, 'here'); assert.match(await nav(page), /75 Hard[\s\S]*Islam/);
  const b = await profile(who); await check(b.page, 'there'); assert.deepEqual([...errors, ...b.errors], []); await ctx.close(); await b.ctx.close();
});

test('an export is named after Station and can be imported again', async () => {
  const { ctx, page } = await fresh(); const [file, text] = await page.evaluate(async () => { let got; const real = window.offerDownload; window.offerDownload = async (n, t) => { got = [n, t]; }; await Actions.exportData(); window.offerDownload = real; return got; });
  assert.match(file, /^station-backup-\d{4}-\d\d-\d\d\.json$/); assert.equal(JSON.parse(text).app, 'Station'); await ctx.close();
});

test('Privacy says what encryption does not cover', async () => {
  const { ctx, page } = await fresh(); await go(page, 'settings'); const t = await page.locator('.card', { has: page.locator('h3', { hasText: /^Privacy$/ }) }).innerText();
  for (const r of [/Neeor, could technically read/, /took over the whole (computer|server)/, /email address.*how many items.*sizes.*when/s, /when and where you signed in/, /copy on (this|a) (signed-in )?device is not.*encrypted/i]) assert.match(t, r);
  await ctx.close();
});

test('deleting everything and then importing the backup brings it all back, on every device', async () => {
  const who = await app.account(); const { ctx, page } = await profile(who, { name: 'Neeor' });
  await page.evaluate(() => { Store.put('notes', { id: 'keep-1', title: 'worth keeping' }); Store.put('files', { id: 'keep-file', name: 'scan.pdf', size: 10, ownerCol: 'general', ownerId: 'general', status: 'cloud' }); }); await settle(page);
  const text = await page.evaluate(async () => { let got; const real = window.offerDownload; window.offerDownload = async (n, t) => { got = t; }; await Actions.exportData(); window.offerDownload = real; return got; });
  await go(page, 'settings'); await page.click('[data-act="clearAll"]'); await page.getByRole('button', { name: 'Delete all my data' }).click(); await page.getByText('All data deleted').waitFor(); await settle(page);
  assert.equal(await page.evaluate(() => Store.get('notes', 'keep-1')), null);
  await page.evaluate((t) => importRecords(JSON.parse(t).records), text); await settle(page);
  const ids = JSON.parse(text).records.map((r) => `${r.col}/${r.id}`); assert.ok(ids.length > 10);
  const missing = (p) => p.evaluate((list) => list.filter((k) => { const i = k.indexOf('/'); return !Store.get(k.slice(0, i), k.slice(i + 1)); }), ids);
  assert.deepEqual(await missing(page), []); const b = await profile(who); assert.deepEqual(await missing(b.page), []);
  await go(b.page, 'files'); const row = await b.page.locator('.fl-row', { hasText: 'scan.pdf' }).innerText(); assert.match(row, /was not in the backup/i, 'a backup has no files in it, so the row says so'); assert.doesNotMatch(row, /saved/);
  await ctx.close(); await b.ctx.close();
});
