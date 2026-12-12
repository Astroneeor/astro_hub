// The split app must behave exactly like the single file it came from (commit 911396e).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, serveDir, PAGES, ROOT } from './helpers.mjs';

const BASE = '911396e';
let browser, tmp, original, split;
const show = (f) => execFileSync('git', ['show', `${BASE}:${f}`], { cwd: ROOT, maxBuffer: 1 << 26 });

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'station-split-'));
  for (const f of ['index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon.svg']) fs.writeFileSync(path.join(tmp, f), show(f));
  browser = await launch(); original = await serveDir(tmp); split = await serveDir(ROOT);
});
after(async () => { await browser?.close(); await original?.close(); await split?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

async function capture(url, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, timezoneId: 'America/Edmonton', locale: 'en-CA', serviceWorkers: 'block', reducedMotion: 'reduce' });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
  await page.route((u) => !u.href.startsWith(url), (r) => r.abort());
  await page.clock.setFixedTime(new Date('2026-12-12T15:00:00-07:00'));
  await page.addInitScript(() => { let s = 42; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; });
  await page.goto(url); await page.waitForSelector('#content > *');
  const out = {};
  for (const id of PAGES) {
    await page.evaluate((p) => { App.go(p); }, id);
    await page.waitForTimeout(120);
    out[id] = { route: await page.evaluate(() => App.route), contentHtml: await page.$eval('#content', (e) => e.innerHTML), png: await page.screenshot({ animations: 'disabled' }) };
  }
  await ctx.close();
  return { out, errors };
}

async function pixelDiffRatio(a, b) {
  if (a.equals(b)) return 0;
  const page = await browser.newPage();
  const r = await page.evaluate(async ([x, y]) => {
    const px = async (s) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height); };
    const [p, q] = [await px(x), await px(y)]; if (p.width !== q.width || p.height !== q.height) return 1;
    let n = 0; for (let i = 0; i < p.data.length; i += 4) if (p.data[i] !== q.data[i] || p.data[i + 1] !== q.data[i + 1] || p.data[i + 2] !== q.data[i + 2]) n++;
    return n / (p.data.length / 4);
  }, [a.toString('base64'), b.toString('base64')]);
  await page.close(); return r;
}

test('index.html is only a skeleton', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.length < 8000, `index.html is ${html.length} characters`);
  assert.ok(!/<style|<script>/.test(html), 'no inline styles or scripts');
});

for (const width of [390, 1280]) {
  test(`every page matches the original at ${width}px`, async () => {
    const a = await capture(original.url, width), b = await capture(split.url, width);
    assert.deepEqual(b.errors, []);
    for (const id of PAGES) {
      assert.equal(a.out[id].route, id, `${id} exists`);
      assert.equal(b.out[id].contentHtml, a.out[id].contentHtml, `${id} content`);
      const d = await pixelDiffRatio(a.out[id].png, b.out[id].png);
      assert.ok(d < 0.001, `${id} differs by ${d}`);
    }
  });
}
