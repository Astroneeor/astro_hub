import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, startStation, signIn, watchErrors } from './helpers.mjs';

let browser, app;
before(async () => { browser = await launch(); app = await startStation({ env: { ASSISTANT_USERS: 'all' } }); });
after(async () => { await browser?.close(); await app?.close(); });

const open = async (who) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } }); const page = await ctx.newPage();
  const errors = watchErrors(page); await signIn(page, app, who); return { ctx, page, errors };
};
const settings = (page) => page.evaluate(() => App.go('settings'));
const ask = (key, path) => fetch(app.url + path, { headers: { authorization: 'Bearer ' + key } });

test('make a key, use it, and turn it off', async () => {
  const { ctx, page, errors } = await open(await app.account());
  await page.evaluate(() => { Store.put('projects', { name: 'Garden', status: 'Active', area: 'personal' }); return Supa.sync(); });
  await settings(page); const card = page.locator('#connectCard');
  await card.getByText('A cloud assistant receives what you share with it. A local model keeps it on your computer.').waitFor();
  await card.getByRole('button', { name: 'Create access key' }).click();
  const ticked = await page.$$eval('.modal [name="sections"]:checked', (l) => l.map((x) => x.value));
  assert.deepEqual(ticked, ['projects', 'tasks', 'notes'], 'journal notes start unticked');
  await page.getByRole('button', { name: 'Create key' }).click(); // no name yet
  assert.equal(await page.locator('#ckKey').count(), 0);
  await page.fill('.modal [name="name"]', 'Qwen <b>laptop</b>'); await page.getByRole('button', { name: 'Create key' }).click();
  const key = await page.locator('#ckKey').inputValue();
  assert.match(key, /^stn_/);
  assert.equal(await page.locator('#ckUrl').inputValue(), app.url + '/mcp');
  const lm = JSON.parse(await page.locator('#ckLm').inputValue()).mcpServers.station;

  const r = await ask(key, '/v1/projects'); assert.equal(r.status, 200);
  assert.ok((await r.json()).projects.some((p) => p.name === 'Garden'));
  // exactly what LM Studio would be given
  const m = await fetch(lm.url, { method: 'POST', headers: { ...lm.headers, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_project', arguments: { project: 'garden' } } }) });
  assert.equal(JSON.parse((await m.json()).result.content[0].text).name, 'Garden');

  await page.getByRole('button', { name: 'Done' }).click();
  await card.getByText('Qwen <b>laptop</b>').waitFor();
  assert.ok(!(await page.content()).includes(key), 'the key is gone once closed');
  assert.ok(!(await page.evaluate(() => JSON.stringify([...Object.values(localStorage), ...Object.values(Store.data).flatMap((c) => [...c.values()])]))).includes(key), 'and is not kept on the device');
  await page.reload(); await page.waitForSelector('#content > *'); await settings(page);
  await card.getByText(/Projects, Tasks, Notes · last used/).waitFor();
  await card.getByRole('button', { name: /^Turn off/ }).click();
  await page.locator('.modal [data-ok]').click();
  await page.waitForFunction(() => !document.querySelector('#connectCard .item'));
  assert.equal((await ask(key, '/v1/projects')).status, 401);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(wide <= 0, 'fits a phone');
  assert.deepEqual(errors, []); await ctx.close();
});

test('where it is turned off there is no card', async () => {
  const { ctx, page } = await open(await app.account());
  await page.route('**/api/connections', (r) => r.fulfill({ json: { on: false, connections: [] } }));
  const answered = page.waitForResponse('**/api/connections'); await settings(page); await answered;
  await page.getByRole('heading', { name: 'Storage & backup' }).waitFor();
  assert.equal(await page.locator('#connectCard').isVisible(), false);
  await ctx.close();
});
