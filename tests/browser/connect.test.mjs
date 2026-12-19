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
  await card.getByText(/Projects, Tasks, Notes · read only · last used/).waitFor();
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

test('an assistant that may edit can set up a project, and it shows up in the app', async () => {
  const { ctx, page, errors } = await open(await app.account()); await settings(page);
  await page.getByRole('button', { name: 'Create access key' }).click();
  assert.equal(await page.locator('.modal [name="write"]').inputValue(), '', 'reading only, unless chosen');
  await page.fill('.modal [name="name"]', 'Helper <i>'); await page.selectOption('.modal [name="write"]', 'yes');
  await page.getByRole('button', { name: 'Create key' }).click();
  const key = await page.locator('#ckKey').inputValue(); assert.match(await page.locator('.modal .notice').innerText(), /read and change what you picked/);
  await page.getByRole('button', { name: 'Done' }).click(); await page.locator('#connectCard').getByText(/can edit/).waitFor();
  const post = async (path, body) => { const r = await fetch(app.url + '/v1' + path, { method: 'POST', headers: { authorization: key }, body: JSON.stringify(body) }); assert.equal(r.status, 201); return r.json(); };
  const { project } = await post('/projects', { name: 'Kitchen <img src=x onerror="window.hacked=1">', tasks: [{ title: 'Measure <b>walls</b>', planned: 'today' }] });
  const { note } = await post('/notes', { title: 'Ideas', project: project.id, text: '## Colours\n**Blue** or <img src=x onerror="window.hacked=1">\n- [ ] Ask Sam' });
  await page.evaluate(() => Supa.sync()); await page.evaluate((id) => Actions.projectOpen({ id }), project.id);
  assert.equal(await page.locator('.pj-name').inputValue(), project.name);
  await page.getByText('Measure <b>walls</b>').waitFor(); await page.getByText('Added by Helper <i>').first().waitFor();
  await page.evaluate((id) => Actions.pjNote({ id }), note.id);
  await page.locator('.blk-h2', { hasText: 'Colours' }).waitFor(); assert.equal(await page.locator('.blk b', { hasText: 'Blue' }).count(), 1);
  assert.equal(await page.locator('.blk-todo').count(), 1);
  assert.equal(await page.evaluate(() => window.hacked), undefined); assert.deepEqual(errors, []); await ctx.close();
});

test('hostile text in every field an assistant can fill stays plain text on every page', async () => {
  const { ctx, page, errors } = await open(await app.account());
  const key = await page.evaluate(async () => (await (await Supa.api('POST', '/connections', { name: '"><xss-mark>', sections: ['projects', 'tasks', 'notes', 'journal'], write: true, days: 1 })).json()).key);
  const x = `"'><xss-mark onclick=hacked=1></xss-mark><img src=x onerror=hacked=1>\${1}</script></textarea></title>&lt;xss-mark&gt;`;
  const send = async (method, path, body) => { const r = await fetch(app.url + '/v1' + path, { method, headers: { authorization: 'Bearer ' + key }, body: JSON.stringify(body) }); const j = await r.json(); assert.ok(r.ok, JSON.stringify(j)); return j; };
  const task = { title: x, notes: `# ${x}\n- [ ] ${x}\n| ${x} | b |\n|---|---|\n\`${x}\`\n[${x}](https://a.test/${encodeURIComponent(x)})\n\`\`\`\n${x}\n\`\`\``, planned: 'today', due: 'today', start: '09:30', end: '10:00', effort: '1 h', priority: 'High' };
  const areas = ['personal', 'finance', 'research', 'hobbies', 'gym', 'hard75', 'food', 'habits', 'writing', 'goals', 'other'];
  const ids = [];
  for (const area of areas) ids.push((await send('POST', '/projects', { name: `${area} ${x}`, area, outcome: x, purpose: x, definition_of_done: x, target_date: 'today', tasks: [task, { ...task, title: `again ${area} ${x}`, repeats: 'daily' }] })).project);
  await send('POST', '/tasks', { tasks: areas.map((area) => ({ ...task, area, title: `${area} loose ${x}` })) });
  for (const type of ['Idea', 'Meeting', 'Journal', 'Reference', 'Other']) await send('POST', '/notes', { title: x, text: task.notes, type, project: ids[0].id });
  await send('PATCH', '/projects/' + ids[0].id, { next_action: `again personal ${x}` });
  await page.evaluate(() => Supa.sync());
  const check = async (where) => { await page.waitForTimeout(60); const n = await page.evaluate(() => [document.querySelectorAll('xss-mark, img[src="x"], [onclick], [onerror]').length, typeof window.hacked]); assert.deepEqual(n, [0, 'undefined'], where); };
  const pages = await page.evaluate(() => Object.keys(Pages)); assert.ok(pages.length > 10);
  for (const p of pages) { await page.evaluate((id) => App.go(id), p); await check(p); }
  for (const p of ids.slice(0, 2)) { await page.evaluate((id) => Actions.projectOpen({ id }), p.id); await check('project'); }
  const made = await page.evaluate(() => ({ tasks: Store.all('tasks').filter((t) => t.via).slice(0, 2).map((t) => t.id), notes: Store.all('notes').filter((t) => t.via).map((t) => t.id) }));
  assert.ok(made.tasks.length && made.notes.length);
  for (const [col, list] of Object.entries(made)) for (const id of list) { await page.evaluate(([c, i]) => RecordView.open(c, i), [col, id]); await check(col); }
  for (const act of ['taskMakeProject', 'taskToProject', 'taskDelete']) { await page.evaluate(([a, id]) => { Modal.close?.(); if (Actions[a]) Actions[a]({ id }); }, [act, made.tasks[0]]); await check(act); }
  await page.evaluate((t) => toast(t), x); await check('toast');
  assert.deepEqual(errors, []); await ctx.close();
});
