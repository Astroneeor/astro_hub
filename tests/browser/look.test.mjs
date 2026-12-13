// The themes, measured on every page: contrast, focus, tap size, no sideways scroll, and no hue in Locked In.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { launch, serveDir, PAGES, ROOT } from './helpers.mjs';
import { THEMES, WIDTHS, SCENES, TABBED, tabsOf, openTab, openApp, go, unfold, overflow, contrastProblems, hueProblems, focusProblems, tapProblems } from './look-audit.mjs';

// Controls allowed to be under 40px on a phone, each with the reason. Links inside a sentence are skipped in look-audit.mjs.
const TAP_EXEMPT = [
  { selector: '.cal-month .evchip, .cal-month .btn', reason: 'Seven days share a phone width, so a month cell is 42px wide and holds several things. Day and Agenda view offer each of them at full size.' },
  { selector: '.cal-week:not(.day) .allday .evchip, .cal-week:not(.day) .allday .btn', reason: 'Week view gives each day 40px of width. Same full-size alternatives in Day and Agenda view.' },
  { selector: '.evblock', reason: 'Its height is how long the event lasts. Agenda view lists the same events at full size.' },
  { selector: '.tc-b', reason: 'Its height is the time tracked. The time List view has the same entries at full size.' },
];

let browser, app;
before(async () => { browser = await launch(); app = await serveDir(ROOT); });
after(async () => { await browser?.close(); await app?.close(); });

async function measure(page, theme, width, root = 'body') {
  const out = [];
  out.push(...(await overflow(page)).map((x) => 'sideways scroll: ' + x));
  await unfold(page);
  const c = await contrastProblems(page, root); assert.ok(c.count > 0, 'found text to measure'); out.push(...c.bad.map((x) => 'contrast: ' + x));
  if (theme === 'locked') out.push(...(await hueProblems(page, root)).map((x) => 'colour: ' + x));
  if (width < 700) out.push(...(await tapProblems(page, TAP_EXEMPT.map((e) => e.selector), root)).bad.map((x) => 'tap: ' + x));
  out.push(...(await focusProblems(page, root)).bad.map((x) => 'focus: ' + x));
  return out;
}

for (const theme of THEMES) for (const width of WIDTHS) {
  describe(`${theme} at ${width}px`, () => {
    let page;
    before(async () => { page = await openApp(browser, app.url, { theme, width }); });
    after(async () => { await page?.context().close(); });
    for (const id of PAGES) test(id, async () => {
      await go(page, id);
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme.split('-')[0]);
      const out = await measure(page, theme, width);
      assert.equal(out.length, 0, `\n${out.join('\n')}`);
    });
    test('no script errors', () => assert.deepEqual(page.errors, []));
  });
  describe(`${theme} at ${width}px, other screens`, () => {
    let page;
    before(async () => { page = await openApp(browser, app.url, { theme, width }); });
    after(async () => { await page?.context().close(); });
    for (const [name, open] of Object.entries(SCENES)) test(name, async () => {
      const root = await open(page); await page.waitForTimeout(120);
      const out = await measure(page, theme, width, root);
      await page.evaluate(() => { document.querySelectorAll('.menu,.search-box').forEach((n) => n.remove()); Modal.closeAll(); if (RecordView.current) RecordView.close(); document.querySelector('#toasts').innerHTML = ''; });
      assert.equal(out.length, 0, `\n${out.join('\n')}`);
    });
    test('no script errors', () => assert.deepEqual(page.errors, []));
  });
}

// Each page's other tabs, so charts, boards and forms that aren't on the first tab are measured too.
for (const theme of THEMES) for (const width of WIDTHS) describe(`${theme} at ${width}px, tabs`, () => {
  let page;
  before(async () => { page = await openApp(browser, app.url, { theme, width }); });
  after(async () => { await page?.context().close(); });
  for (const id of TABBED) test(id, async () => {
    const out = [];
    for (const label of await tabsOf(page, id)) { await openTab(page, id, label); out.push(...(await measure(page, theme, width)).map((x) => `[${label}] ${x}`)); }
    assert.equal(out.length, 0, `\n${out.join('\n')}`);
  });
});

test('locked: the text colours and highlights a person can pick in notes still differ from each other', async () => {
  const page = await openApp(browser, app.url, { theme: 'locked', width: 1280 });
  for (const kind of ['tc', 'hl']) {
    const looks = await page.evaluate((k) => [null, 'gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'].map((c) => {
      const n = document.createElement('span'); n.textContent = 'word'; if (c) n.className = `${k}-${c}`; const be = document.createElement('div'); be.className = 'be'; be.append(n); document.querySelector('#content').append(be);
      const s = getComputedStyle(n); const look = [s.color, s.backgroundColor, s.fontWeight, s.textDecorationLine, s.textDecorationStyle, s.textDecorationThickness, s.borderTop, s.borderBottom, s.outline, s.backgroundImage, s.boxShadow].join(' '); be.remove(); return look;
    }), kind);
    assert.equal(new Set(looks).size, looks.length, looks.join('\n'));
  }
  await page.context().close();
});

describe('theme switch', () => {
  const state = (page) => page.evaluate(() => ({ theme: document.documentElement.dataset.theme, stored: localStorage.getItem('station.theme'), synced: (Store.single('settings') || {}).theme,
    bar: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content), scheme: document.querySelector('meta[name="color-scheme"]').content, bg: getComputedStyle(document.body).backgroundColor }));

  test('a new device starts in Locked In, even when the system prefers light', async () => {
    const page = await openApp(browser, app.url, { width: 1280 }); await page.emulateMedia({ colorScheme: 'light' });
    const s = await state(page); assert.equal(s.theme, 'locked'); assert.equal(s.bg, 'rgb(5, 5, 5)'); assert.deepEqual(s.bar, ['#050505']); assert.equal(s.scheme, 'dark');
    await page.context().close();
  });

  test('an old or unknown stored value falls back to Locked In', async () => {
    const page = await openApp(browser, app.url, { width: 1280, theme: 'light' });
    assert.equal((await state(page)).theme, 'locked'); await page.context().close();
  });

  for (const [where, width, open] of [
    ['sidebar', 1280, () => {}], ['More sheet', 390, () => App.moreSheet()], ['Settings', 390, () => App.go('settings')],
  ]) test(`${where} switches it, on this device only`, async () => {
    const page = await openApp(browser, app.url, { width }); await page.evaluate(open); await page.waitForTimeout(120);
    const scope = where === 'sidebar' ? '#themeSeg' : where === 'More sheet' ? '.overlay' : '#content';
    const seg = page.locator(`${scope} [data-act="theme"]`); assert.deepEqual(await seg.allTextContents(), ['Locked In', 'Mission Control', 'Life Hub']);
    assert.equal(await page.locator(`${scope} [data-act="mode"]:visible`).count(), 0, 'only Life Hub has a light version');
    await page.locator(`${scope} [data-act="theme"][data-theme="mission"]`).click(); await page.waitForTimeout(60);
    const s = await state(page); assert.equal(s.theme, 'mission'); assert.equal(s.stored, 'mission'); assert.equal(s.synced, undefined); assert.deepEqual(s.bar, ['#0a0e13']);
    assert.equal(await page.locator(`${scope} [data-act="theme"][aria-pressed="true"]`).getAttribute('data-theme'), 'mission', 'the pressed button follows');
    await page.reload(); await page.waitForSelector('#content > *'); assert.equal((await state(page)).theme, 'mission');
    await page.context().close();
  });

  const life = (page) => page.evaluate(() => ({ theme: document.documentElement.dataset.theme, mode: document.documentElement.dataset.mode, bg: getComputedStyle(document.body).backgroundColor, scheme: document.querySelector('meta[name="color-scheme"]').content,
    bar: document.querySelector('meta[name="theme-color"]').content, title: getComputedStyle(document.querySelector('.hh-greet')).fontFamily.split(',')[0], body: getComputedStyle(document.body).fontFamily.split(',')[0] }));
  const LIGHT = { theme: 'lifehub', mode: 'light', bg: 'rgb(245, 243, 238)', scheme: 'light', bar: '#f5f3ee', title: 'Newsreader', body: '"Instrument Sans"' };
  const DARK = { ...LIGHT, mode: 'dark', bg: 'rgb(30, 32, 30)', scheme: 'dark', bar: '#1e201e' };

  for (const [where, width, scope, open] of [['sidebar', 1280, '#themeSeg', () => {}], ['Settings', 390, '#content', () => App.go('settings')]]) {
    test(`Life Hub has its original light, dark and system versions (${where})`, async () => {
      const page = await openApp(browser, app.url, { width }); await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' }); await page.evaluate(open); await page.waitForTimeout(120);
      const look = async () => { await page.evaluate(() => App.go('home')); await page.waitForTimeout(80); const s = await life(page); await page.evaluate(open); await page.waitForTimeout(80); return s; };
      await page.locator(`${scope} [data-act="theme"][data-theme="lifehub"]`).click();
      const modes = page.locator(`${scope} [data-act="mode"]:visible`); assert.deepEqual(await modes.allTextContents(), ['Light', 'Dark', 'System']);
      const pressed = () => page.locator(`${scope} [data-act="mode"][aria-pressed="true"]`).textContent();
      assert.equal(await pressed(), 'System'); assert.deepEqual(await look(), LIGHT);
      await page.emulateMedia({ colorScheme: 'dark' }); assert.deepEqual(await look(), DARK, 'it follows the device while open');
      await page.locator(`${scope} [data-act="mode"][data-mode="light"]`).click(); assert.equal(await pressed(), 'Light'); assert.deepEqual(await look(), LIGHT, 'a choice beats the device');
      await page.reload(); await page.waitForSelector('#content > *'); assert.deepEqual(await look(), LIGHT, 'and is remembered');
      await page.evaluate(open); await page.waitForTimeout(120); await page.locator(`${scope} [data-act="theme"][data-theme="locked"]`).click();
      assert.equal(await modes.count(), 0); const s = await state(page); assert.equal(s.bg, 'rgb(5, 5, 5)'); assert.equal(s.scheme, 'dark'); assert.equal(s.synced, undefined);
      await page.context().close();
    });
  }

  test('only one place decides light or dark', () => {
    for (const f of fs.readdirSync(path.join(ROOT, 'css')).filter((n) => n.endsWith('.css'))) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'css', f), 'utf8'), /prefers-color-scheme|data-theme="?(dark|light)/, f);
  });
});
