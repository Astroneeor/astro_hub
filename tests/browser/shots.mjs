// Takes pictures for a person to look at: node shots.mjs [theme] [width] [name filter]. Saved in shots/, which git ignores.
import fs from 'node:fs';
import path from 'node:path';
import { launch, serveDir, PAGES, ROOT } from './helpers.mjs';
import { THEMES, WIDTHS, SCENES, TABBED, tabsOf, openTab, openApp, go, unfold } from './look-audit.mjs';

const [theme, width, filter = ''] = process.argv.slice(2); const out = path.join(ROOT, 'shots'); fs.mkdirSync(out, { recursive: true });
const browser = await launch(); const app = await serveDir(ROOT);
for (const t of theme && theme !== 'all' ? [theme] : THEMES) for (const w of width && width !== 'all' ? [+width] : WIDTHS) {
  let page = await openApp(browser, app.url, { theme: t, width: w });
  const snap = async (name) => { await page.waitForTimeout(120); await page.screenshot({ path: path.join(out, `${t}-${w}-${name.replace(/\W+/g, '-')}.png`), animations: 'disabled' }); };
  for (const id of PAGES) if (id.includes(filter)) { await go(page, id); await unfold(page); await snap(id); }
  for (const id of TABBED) for (const label of await tabsOf(page, id)) if (`tab ${id}`.includes(filter)) { await openTab(page, id, label); await unfold(page); await snap(`t-${id}-${label}`); }
  await page.context().close(); page = await openApp(browser, app.url, { theme: t, width: w });
  for (const [name, open] of Object.entries(SCENES)) {
    const root = await open(page); await page.waitForTimeout(120);
    if (name.includes(filter)) { if (root === 'body') await unfold(page); await snap('x-' + name); }
    await page.evaluate(() => { document.querySelectorAll('.menu,.search-box').forEach((n) => n.remove()); Modal.closeAll(); if (RecordView.current) RecordView.close(); document.querySelector('#toasts').innerHTML = ''; });
  }
  await page.context().close();
}
await browser.close(); await app.close();
