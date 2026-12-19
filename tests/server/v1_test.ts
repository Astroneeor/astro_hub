/** /v1: access keys reading real, encrypted records. */
import assert from 'node:assert/strict';
import { app, asApp, newKey, person, save } from './access.ts';
import { env, makeUser, ready, sql } from './stack.ts';
import { testApp } from './util.ts';

await ready();
const opts = { sanitizeResources: false, sanitizeOps: false };
const logs: string[] = [];
for (const k of ['log', 'error', 'warn'] as const) console[k] = (...a: unknown[]) => void logs.push(a.join(' '));

const get = (key: string, path: string, init: RequestInit = {}) =>
  app('/v1' + path, { ...init, headers: { authorization: 'Bearer ' + key } });
const read = async (key: string, path: string) => {
  const r = await get(key, path);
  const body = await r.json();
  assert.equal(r.status, 200, JSON.stringify(body));
  assert.match(r.headers.get('cache-control') ?? '', /no-store/);
  return body;
};
const refused = async (r: Response) => [r.status, (await r.json()).code];
const titles = (list: { title: string }[]) => list.map((x) => x.title).sort();

Deno.test('every address answers with the shared records', opts, async () => {
  const { key } = await newKey(await person());
  const o = await read(key, '/overview');
  assert.equal(o.time_zone, 'America/Edmonton');
  assert.equal(o.active_projects[0].next_action.title, 'zebra-lantern seeds');
  assert.equal((await read(key, '/projects?status=active')).projects[0].name, 'zebra-lantern Garden');
  const p = await read(key, '/projects/p1');
  assert.deepEqual([p.tasks_total, titles(p.tasks), titles(p.notes)], [1, ['zebra-lantern seeds'], [
    'zebra-lantern soil',
  ]]);
  assert.equal((await read(key, '/projects/' + encodeURIComponent('Zebra-lantern garden'))).id, 'p1');
  assert.equal((await read(key, '/tasks?project=p1&limit=5')).tasks[0].id, 't1');
  assert.deepEqual(titles((await read(key, '/notes')).notes), ['zebra-lantern soil']);
  assert.equal((await read(key, '/notes/n1')).markdown, 'Clay.');
  assert.equal((await read(key, '/search?q=zebra-lantern')).total, 3);
  assert.equal((await read(key, '/search?q=private-filename')).total, 0);
});

Deno.test('unshared sections are refused, and one account never sees another', opts, async () => {
  const u = await person();
  const { key } = await newKey(u, ['tasks']);
  for (const p of ['/projects', '/projects/p1', '/notes', '/notes/n1', '/tasks?project=p1']) {
    assert.deepEqual(await refused(await get(key, p)), [403, 'forbidden'], p);
  }
  const { key: journal } = await newKey(u, ['journal']);
  assert.deepEqual(titles((await read(journal, '/notes')).notes), ['private-filename diary']);
  const { key: other } = await newKey(await makeUser());
  assert.equal((await read(other, '/search?q=zebra-lantern')).total, 0);
  assert.deepEqual(await refused(await get(other, '/projects/p1')), [404, 'not_found']);
});

Deno.test('changes in the app show on the next request', opts, async () => {
  const u = await person();
  const { key } = await newKey(u);
  const all = async () => [...titles((await read(key, '/tasks')).tasks), ...titles((await read(key, '/notes')).notes)];
  assert.deepEqual(await all(), ['zebra-lantern seeds', 'zebra-lantern soil']);
  await save(u, { col: 'tasks', id: 't1', title: 'edited', status: 'Next' }, {
    col: 'tasks',
    id: 't2',
    title: 'new',
    status: 'Next',
  });
  assert.deepEqual(await all(), ['edited', 'new', 'zebra-lantern soil']);
  await save(u, { col: 'tasks', id: 't2', title: 'new', status: 'Next', deleted: true });
  assert.deepEqual(await all(), ['edited', 'zebra-lantern soil']);
  await save(u, { col: 'tasks', id: 't1', title: 'edited', status: 'Next', archived: true });
  assert.deepEqual(await all(), ['zebra-lantern soil']);
  // an idea that becomes a journal entry is no longer shared, though it was a moment ago
  await save(u, { col: 'notes', id: 'n1', title: 'zebra-lantern soil', type: 'Journal', content: 'Clay.' });
  assert.deepEqual(await all(), []);
  assert.deepEqual(await refused(await get(key, '/notes/n1')), [404, 'not_found']);
});

Deno.test('more records than fit in one page are all there', opts, async () => {
  const u = await makeUser();
  for (let i = 0; i < 6; i++) {
    await save(
      u,
      ...Array.from({ length: 200 }, (_, j) => ({ col: 'tasks', id: `t${i}-${j}`, title: 'x', status: 'Next' })),
    );
  }
  const { key } = await newKey(u);
  const several = await Promise.all(['/tasks', '/tasks', '/overview'].map((p) => read(key, p)));
  assert.deepEqual([several[0].total, several[1].total, several[2].inbox_total], [1200, 1200, 0]);
  assert.equal((await read(key, '/tasks')).total, 1200);
});

Deno.test('a key that is turned off stops at once, even just after it was used', opts, async () => {
  const u = await person();
  const { key, id } = await newKey(u);
  await read(key, '/overview');
  await (await asApp(u, 'DELETE', '/connections/' + id)).body?.cancel();
  const r = await get(key, '/overview');
  assert.match(r.headers.get('www-authenticate') ?? '', /^Bearer/);
  assert.deepEqual(await refused(r), [401, 'signed_out']);
});

Deno.test('only keys, only reading, only known options', opts, async () => {
  const u = await person();
  const { key } = await newKey(u);
  assert.deepEqual(await refused(await get(u.token, '/projects')), [401, 'signed_out'], 'a normal sign-in');
  assert.deepEqual(await refused(await app('/v1/projects')), [401, 'signed_out']);
  for (const method of ['PUT', 'PATCH', 'DELETE']) {
    const r = await get(key, '/tasks', { method });
    assert.deepEqual([r.status, r.headers.get('allow')], [405, 'GET, POST']);
    await r.body?.cancel();
  }
  for (const p of ['/tasks?state=done', '/overview?x=1', '/tasks?status=finished', '/projects/%E0%A4%A', '/search']) {
    assert.deepEqual(await refused(await get(key, p)), [400, 'bad_request'], p);
  }
  for (const p of ['/nope', '/', '/projects/p1/tasks', '/finance/summary']) {
    assert.deepEqual(await refused(await get(key, p)), [404, 'not_found'], p);
  }
  const off = await testApp({ restUrl: env('REST_URL') });
  for (const p of ['/v1/projects', '/mcp']) {
    assert.deepEqual(
      await refused(await off(p, { headers: { authorization: 'Bearer ' + key } })),
      [404, 'not_found'],
      p,
    );
  }
});

Deno.test('sixty requests a minute for each connection', opts, async () => {
  const u = await makeUser();
  const [{ key }, { key: second }] = [await newKey(u), await newKey(u)];
  for (let i = 0; i < 60; i++) await read(key, '/projects');
  const r = await get(key, '/projects');
  assert.equal(r.headers.get('retry-after'), '60');
  assert.deepEqual(await refused(r), [429, 'slow_down']);
  await read(second, '/projects');
});

Deno.test('nothing private was logged', opts, async () => {
  const all = logs.join('\n');
  assert.match(all, /v1 GET \/projects\/:id 200 \d+ms/);
  assert.ok(!/zebra|garden|quietcollection|private-filename|stn_|Bearer/i.test(all), 'log contains private data');
  await sql.end();
});
