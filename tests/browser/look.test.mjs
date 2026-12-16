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

  test('a new device starts in Life Hub, following the device\'s light or dark', async () => {
    for (const [scheme, bg, bar] of [['light', 'rgb(245, 243, 238)', '#f5f3ee'], ['dark', 'rgb(30, 32, 30)', '#1e201e']]) {
      const page = await openApp(browser, app.url, { width: 1280, scheme });
      const s = await state(page); assert.equal(s.theme, 'lifehub'); assert.equal(s.stored, null); assert.equal(s.bg, bg); assert.deepEqual(s.bar, [bar]); assert.equal(s.scheme, scheme);
      await page.context().close();
    }
  });

  test('an old or unknown stored value falls back to Life Hub', async () => {
    const page = await openApp(browser, app.url, { width: 1280, theme: 'light' });
    assert.equal((await state(page)).theme, 'lifehub'); await page.context().close();
  });

  test('the theme is chosen in Settings, on this device only, and nowhere else', async () => {
    for (const [width, open] of [[1280, () => {}], [390, () => App.moreSheet()]]) {
      const page = await openApp(browser, app.url, { width }); await page.evaluate(open); await page.waitForTimeout(120);
      assert.equal(await page.locator('[data-act="theme"]:visible').count(), 0, `no theme buttons at ${width}px outside Settings`); await page.context().close();
    }
    const page = await openApp(browser, app.url, { width: 390 }); await page.evaluate(() => { Look.setTheme('locked'); App.go('settings'); }); await page.waitForTimeout(120);
    const seg = page.locator('#content [data-act="theme"]'); assert.deepEqual(await seg.allTextContents(), ['Locked In', 'Life Hub']);
    assert.equal(await page.locator('#content [data-act="mode"]:visible').count(), 0, 'only Life Hub has a light version');
    assert.equal(await page.locator('#tintWheel:visible').count(), 0, 'colours are a Life Hub thing');
    await page.locator('#content [data-act="theme"][data-theme="lifehub"]').click(); await page.waitForTimeout(60);
    const s = await state(page); assert.equal(s.theme, 'lifehub'); assert.equal(s.stored, 'lifehub'); assert.equal(s.synced, undefined);
    assert.equal(await page.locator('#content [data-act="theme"][aria-pressed="true"]').getAttribute('data-theme'), 'lifehub', 'the pressed button follows');
    await page.reload(); await page.waitForSelector('#content > *'); assert.equal((await state(page)).theme, 'lifehub');
    await page.context().close();
  });

  test('Mission Control is gone: a device that had it falls back to Life Hub', async () => {
    const page = await openApp(browser, app.url, { width: 1280, theme: 'mission' });
    assert.equal((await state(page)).theme, 'lifehub'); await page.context().close();
  });

  const life = (page) => page.evaluate(() => ({ theme: document.documentElement.dataset.theme, mode: document.documentElement.dataset.mode, bg: getComputedStyle(document.body).backgroundColor, scheme: document.querySelector('meta[name="color-scheme"]').content,
    bar: document.querySelector('meta[name="theme-color"]').content, title: getComputedStyle(document.querySelector('.hh-greet')).fontFamily.split(',')[0], body: getComputedStyle(document.body).fontFamily.split(',')[0] }));
  const LIGHT = { theme: 'lifehub', mode: 'light', bg: 'rgb(245, 243, 238)', scheme: 'light', bar: '#f5f3ee', title: 'Newsreader', body: '"Instrument Sans"' };
  const DARK = { ...LIGHT, mode: 'dark', bg: 'rgb(30, 32, 30)', scheme: 'dark', bar: '#1e201e' };

  for (const [where, width, scope, open] of [['Settings', 390, '#content', () => App.go('settings')]]) {
    test(`Life Hub has its original light, dark and system versions (${where})`, async () => {
      const page = await openApp(browser, app.url, { width }); await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' }); await page.evaluate(open); await page.waitForTimeout(120);
      const look = async () => { await page.evaluate(() => App.go('home')); await page.waitForTimeout(80); const s = await life(page); await page.evaluate(open); await page.waitForTimeout(80); return s; };
      await page.locator(`${scope} [data-act="theme"][data-theme="lifehub"]`).click();
      const modes = page.locator(`${scope} [data-act="mode"]:visible`); assert.deepEqual(await modes.allTextContents(), ['System', 'Light', 'Dark']);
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

test('Life Hub colours: a main colour and up to two in harmony, a gradient, grain, and text stays readable', async () => {
  const b = await launch(); const srv = await serveDir(ROOT);
  try {
    const page = await openApp(b, srv.url, { width: 390, theme: 'lifehub-light' }); await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.evaluate(() => App.go('settings')); await page.waitForTimeout(120);
    const wheel = page.locator('#tintWheel'); await wheel.evaluate((e) => e.scrollIntoView({ block: 'center' })); const box = await wheel.boundingBox(); // clear of the bottom bar
    const at = (deg, r) => [box.x + box.width / 2 + Math.cos(deg * Math.PI / 180) * r * 0.76 * box.width / 2, box.y + box.height / 2 + Math.sin(deg * Math.PI / 180) * r * 0.76 * box.height / 2];
    const look = () => page.evaluate(() => {
      const css = getComputedStyle(document.documentElement); const hex = (v) => v.trim();
      const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
      const lum = (h) => { let x = h.replace('#', ''); if (x.length === 3) x = [...x].map((c) => c + c).join(''); const n = parseInt(x, 16); return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255); };
      const ratio = (a, c) => { const [x, y] = [lum(a), lum(c)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
      const c = Look.colors();
      return { tint: document.documentElement.hasAttribute('data-tint'), colors: Look.tintColors(), pts: c.pts, harmony: c.harmony, grain: c.grain,
        bg: css.getPropertyValue('--tint-bg'), lums: Look.tintColors().map(lum), accent: hex(css.getPropertyValue('--accent')),
        onAccent: ratio(hex(css.getPropertyValue('--accent')), hex(css.getPropertyValue('--on-accent'))), ink: ratio(hex(css.getPropertyValue('--accent-ink')), hex(css.getPropertyValue('--surface'))),
        grainShown: parseFloat(css.getPropertyValue('--grain') || '0'), mode: document.documentElement.dataset.mode };
    });
    const hues = (l) => l.pts.map((p) => Math.round(p[0]));
    let l = await look(); assert.equal(l.tint, false, 'starts as the original'); assert.equal(l.accent, '#607c64');

    // the first tap is the main colour (the big dot); the next two are placed by the harmony, like Zen
    let [x, y] = at(0, 0.8); await page.mouse.click(x, y);
    assert.equal(await page.locator('.tint-dot.tint-main').count(), 1);
    l = await look(); assert.equal(l.pts.length, 1); assert.equal(Math.round(l.pts[0][1] * 10), 8);
    for (const d of [100, 200, 300]) { [x, y] = at(d, 0.5); await page.mouse.click(x, y); }
    assert.equal(await page.locator('.tint-dot').count(), 3, 'three colours at most');
    const big = await page.locator('.tint-dot.tint-main i').boundingBox(), small = await page.locator('.tint-dot:not(.tint-main) i').first().boundingBox();
    assert.ok(big.width > small.width + 8, 'the main colour is the big dot');
    l = await look(); assert.equal(l.harmony, 'split'); assert.deepEqual(hues(l), [0, 150, 210]); assert.ok(l.pts.every((p) => p[1] === l.pts[0][1]), 'followers sit at the main colour\'s strength');
    assert.equal(l.tint, true); assert.match(l.bg, /gradient/); assert.equal(new Set(l.colors).size, 3, 'three different colours on the page');
    assert.ok(l.lums.every((v) => v >= 0.85), 'colours stay light enough for every text colour on the page: ' + l.lums);
    assert.ok(Math.min(...l.lums) < 0.9, 'and are strong enough to see: ' + l.lums);
    assert.ok(l.onAccent >= 4.5 && l.ink >= 4.5, `buttons and links stay readable (${l.onAccent.toFixed(2)}, ${l.ink.toFixed(2)})`);
    assert.notEqual(l.accent, '#607c64', 'the accent follows the main colour');

    assert.ok(await page.evaluate(() => getComputedStyle(document.querySelector('.bottomnav')).backgroundColor.includes('/') || /rgba\(.*, 0\.\d+\)$/.test(getComputedStyle(document.querySelector('.bottomnav')).backgroundColor)), 'the gradient shows through the bottom bar');
    // the harmony button steps through the ones that fit three colours
    await page.click('[data-act="tintHarmony"]'); l = await look(); assert.equal(l.harmony, 'analogous'); assert.deepEqual(hues(l), [0, 50, 310]);
    await page.click('[data-act="tintHarmony"]'); l = await look(); assert.equal(l.harmony, 'triadic'); assert.deepEqual(hues(l), [0, 120, 240]);

    // dragging the main colour swings the others round with it
    const main = page.locator('.tint-dot.tint-main'); let db = await main.boundingBox(); [x, y] = at(90, 0.6);
    await page.mouse.move(db.x + db.width / 2, db.y + db.height / 2); await page.mouse.down(); await page.mouse.move(x, y, { steps: 6 }); await page.mouse.up();
    l = await look(); const h0 = Math.round(l.pts[0][0]); assert.ok(Math.abs(h0 - 90) <= 3, 'main moved: ' + h0);
    assert.deepEqual(hues(l).slice(1), [(h0 + 120) % 360, (h0 + 240) % 360]); assert.ok(l.pts.every((p) => p[1] === l.pts[0][1]));
    await main.focus(); await page.keyboard.press('ArrowRight'); l = await look(); assert.deepEqual(hues(l), [(h0 + 5) % 360, (h0 + 125) % 360, (h0 + 245) % 360]);

    // pulling a follower away sets the colours free; the main one stays put
    const before = l.pts[0]; const f = page.locator('.tint-dot[data-i="2"]'); db = await f.boundingBox(); [x, y] = at(200, 0.3);
    await page.mouse.move(db.x + db.width / 2, db.y + db.height / 2); await page.mouse.down(); await page.mouse.move(x, y, { steps: 6 }); await page.mouse.up();
    l = await look(); assert.equal(l.harmony, 'free'); assert.deepEqual(l.pts[0], before); assert.ok(Math.abs(Math.round(l.pts[2][0]) - 200) <= 3); assert.ok(l.pts[2][1] < 0.4);

    // remove the selected one, then two colours: opposite, neighbour or free
    await page.click('[data-act="tintRemove"]'); l = await look(); assert.equal(l.pts.length, 2);
    await page.click('[data-act="tintHarmony"]'); l = await look(); assert.equal(l.harmony, 'complementary'); assert.equal(Math.round(l.pts[1][0]), (Math.round(l.pts[0][0]) + 180) % 360);

    // grain you can see
    await page.locator('#tintGrain').fill('100'); await page.locator('#tintGrain').dispatchEvent('change');
    l = await look(); assert.equal(l.grain, 1); assert.ok(l.grainShown >= 0.4, 'full grain is strong: ' + l.grainShown);

    // kept on this device
    await page.reload(); await page.waitForSelector('#content > *'); l = await look(); assert.equal(l.pts.length, 2); assert.equal(l.harmony, 'complementary'); assert.equal(l.tint, true);

    // dark: the same colours, kept dark enough for light text
    await page.evaluate(() => App.go('settings')); await page.waitForTimeout(100); await page.locator('#content [data-act="mode"][data-mode="dark"]').click(); await page.waitForTimeout(60);
    l = await look(); assert.equal(l.mode, 'dark'); assert.ok(l.lums.every((v) => v <= 0.03), 'dark enough for every light text colour: ' + l.lums);
    assert.ok(l.onAccent >= 4.5 && l.ink >= 4.5, 'dark buttons and links stay readable');

    // a swatch sets the main colour and the others follow; the first swatch is the original; Locked In ignores the colours
    await page.click('[data-act="tintSwatch"][data-swatch="orange"]'); l = await look(); assert.equal(l.pts.length, 2); assert.equal(Math.round(l.pts[0][0]), 20); assert.equal(Math.round(l.pts[1][0]), 200);
    await page.click('[data-act="tintSwatch"][data-swatch="original"]'); l = await look(); assert.equal(l.tint, false); assert.equal(l.accent, '#8db292');
    await page.click('[data-act="tintSwatch"][data-swatch="sky"]'); l = await look(); assert.equal(l.tint, true); assert.equal(l.pts.length, 1);
    await page.locator('#content [data-act="theme"][data-theme="locked"]').click(); await page.waitForTimeout(60);
    assert.equal((await look()).tint, false); assert.equal(await page.locator('#tintWheel:visible').count(), 0);
    assert.deepEqual(page.errors, []);
  } finally { await b.close(); await srv.close(); }
});

test('each theme uses at most two typefaces, with monospace only for code', async () => {
  const b = await launch(); const srv = await serveDir(ROOT);
  try {
    for (const [theme, want] of [['lifehub-light', ['"Instrument Sans"', 'Newsreader']], ['locked', ['-apple-system', '"Avenir Next Condensed"']]]) {
      const page = await openApp(b, srv.url, { width: 1280, theme }); const seen = new Map();
      for (const p of PAGES) {
        await go(page, p);
        const found = await page.evaluate(() => {
          const out = {};
          for (const el of document.querySelectorAll('#app *')) {
            if (!el.offsetParent || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
            if (el.closest('code,pre,.blk-code,.be[data-font],.ac-code')) continue; // code, and a note's own chosen font
            const f = getComputedStyle(el).fontFamily.split(',')[0].trim(); (out[f] ||= el.tagName.toLowerCase() + '.' + [...el.classList].join('.'));
          }
          return out;
        });
        for (const [f, where] of Object.entries(found)) if (!seen.has(f)) seen.set(f, `${p}: ${where}`);
      }
      const extra = [...seen].filter(([f]) => !want.includes(f));
      assert.deepEqual(extra, [], `${theme} uses only ${want.join(' and ')}`);
      await page.context().close();
    }
  } finally { await b.close(); await srv.close(); }
});
