/** Access keys: making, listing and turning them off, and what the database will and won't do with one. */
import assert from 'node:assert/strict';
import { openAccess } from '../../server/connections.ts';
import { call, env, makeUser, ready, sql, type User } from './stack.ts';
import { testApp, testConfig } from './util.ts';

await ready();
const urls = { authUrl: env('AUTH_URL'), restUrl: env('REST_URL'), storageUrl: env('STORAGE_URL') };
const app = await testApp({ ...urls, assistantUsers: ['all'] });
const cfg = await testConfig({ ...urls, assistantUsers: ['all'] });
const opts = { sanitizeResources: false, sanitizeOps: false };

const api = (u: User, method: string, path = '', body?: unknown, on = app, origin = 'https://station.test') =>
  on('/api/connections' + path, {
    method,
    headers: { origin, authorization: 'Bearer ' + u.token },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const make = async (u: User, over = {}) => {
  const r = await api(u, 'POST', '', { name: 'zebra-lantern laptop', sections: ['projects', 'tasks'], ...over });
  assert.equal(r.status, 201);
  return await r.json();
};
const list = async (u: User) => (await (await api(u, 'GET')).json()).connections;
const status = async (r: Response | Promise<Response>) => {
  const x = await r;
  await x.body?.cancel();
  return x.status;
};
/** 'ok', or the code it was refused with */
const attempt = async (key: string, ip: string = crypto.randomUUID(), c = cfg) => {
  try {
    await openAccess(
      new Request('https://station.test/v1/x', { headers: { authorization: 'Bearer ' + key, 'cf-connecting-ip': ip } }),
      c,
    );
    return 'ok';
  } catch (e) {
    return (e as { code: string }).code;
  }
};

Deno.test('a key is shown once, works, and stops when turned off', opts, async () => {
  const u = await makeUser();
  const made = await make(u);
  assert.match(made.key, /^stn_[\w-]{43}$/);
  assert.deepEqual([made.name, made.sections, made.expiresAt], ['zebra-lantern laptop', ['projects', 'tasks'], null]);
  const before = await list(u);
  assert.equal(before.length, 1);
  assert.equal(before[0].lastUsedAt, null);
  assert.ok(!('key' in before[0]));
  assert.equal(await attempt(made.key), 'ok');
  assert.ok((await list(u))[0].lastUsedAt, 'last use is noted');
  assert.equal(await status(api(u, 'DELETE', '/' + made.id)), 204);
  assert.equal(await attempt(made.key), 'signed_out');
  assert.deepEqual(await list(u), []);
});

Deno.test('neither the key nor its name can be read in the database', opts, async () => {
  const u = await makeUser();
  const { key } = await make(u);
  const rows = await sql`select * from public.connections where user_id = ${u.id}`;
  const dump = JSON.stringify(rows);
  assert.equal(rows.length, 1);
  for (const secret of [key, key.slice(4), 'zebra', 'projects']) assert.ok(!dump.includes(secret), secret);
});

Deno.test('unknown, expired and misshapen keys are all refused the same way', opts, async () => {
  const u = await makeUser();
  const { key, id, expiresAt } = await make(u, { days: 30 });
  assert.ok(Math.abs(Date.parse(expiresAt) - Date.now() - 30 * 86_400_000) < 60_000);
  assert.equal(await attempt(key), 'ok');
  await sql`update public.connections set expires_at = now() - interval '1 second' where id = ${id}`;
  for (const k of [key, 'stn_' + 'a'.repeat(43), 'stn_short', '', u.token]) {
    assert.equal(await attempt(k), 'signed_out', k);
  }
  const r = await call('REST_URL', '/rpc/connection_records', null, {
    method: 'POST',
    json: {
      hash: (await sql`select token_hash h from public.connections where id = ${id}`)[0].h,
      after_at: '1970-01-01',
      after_id: '',
    },
  });
  assert.deepEqual(await r.json(), [], 'an expired key reads nothing from the database either');
});

Deno.test('a key is no use as a sign-in', opts, async () => {
  const { key } = await make(await makeUser());
  for (const p of ['/api/records', '/api/connections', '/api/usage']) {
    assert.equal(await status(app(p, { headers: { authorization: 'Bearer ' + key } })), 401, p);
  }
});

Deno.test('other accounts can’t see, turn off or change a connection', opts, async () => {
  const [a, b] = [await makeUser(), await makeUser()];
  const { id, key } = await make(a);
  assert.deepEqual(await list(b), []);
  await status(api(b, 'DELETE', '/' + id));
  assert.equal(await attempt(key), 'ok');
  // straight at the database, past the server
  const rest = (path: string, tok: string | null, init = {}) => status(call('REST_URL', path, tok, init));
  assert.deepEqual(await (await call('REST_URL', '/connections?select=id', b.token)).json(), []);
  assert.notEqual(await rest('/connections?select=id', null), 200, 'no sign-in');
  assert.notEqual(await rest('/connections?select=token_hash', a.token), 200, 'the hash can’t be read back');
  assert.notEqual(
    await rest(`/connections?id=eq.${id}`, a.token, { method: 'PATCH', json: { can_write: true } }),
    204,
    'nobody can make a key writable',
  );
  const row = { id: crypto.randomUUID(), user_id: a.id, token_hash: 'a'.repeat(64), sealed: 'x' };
  assert.notEqual(await rest('/connections', b.token, { method: 'POST', json: row }), 201, 'for someone else');
  assert.notEqual(
    await rest('/connections', a.token, { method: 'POST', json: { ...row, can_write: true } }),
    201,
    'writable from the start',
  );
  assert.equal((await sql`select can_write w from public.connections where id = ${id}`)[0].w, false);
});

Deno.test('ten each, even when made at the same moment', opts, async () => {
  const u = await makeUser();
  const body = { name: 'x', sections: ['tasks'] };
  const got = await Promise.all(Array.from({ length: 14 }, () => status(api(u, 'POST', '', body))));
  assert.deepEqual(got.sort(), [...Array(10).fill(201), ...Array(4).fill(409)]);
  await status(api(u, 'DELETE', '/' + (await list(u))[0].id));
  assert.equal(await status(api(u, 'POST', '', body)), 201);
});

Deno.test('nonsense and other websites are refused', opts, async () => {
  const u = await makeUser();
  const good = { name: 'x', sections: ['tasks'] };
  for (
    const bad of [
      null,
      'x',
      {},
      { ...good, name: ' ' },
      { ...good, name: 'x'.repeat(61) },
      { ...good, sections: [] },
      {
        ...good,
        sections: ['tasks', 'finances'],
      },
      { ...good, sections: 'tasks' },
      { ...good, days: 0 },
      { ...good, days: 1.5 },
      { ...good, days: '30' },
    ]
  ) assert.equal(await status(api(u, 'POST', '', bad)), 400, JSON.stringify(bad));
  assert.equal(await status(api(u, 'POST', '', good, app, 'https://evil.test')), 403);
  assert.equal(await status(api(u, 'DELETE', '/not-an-id')), 404);
  assert.deepEqual(await list(u), []);
});

Deno.test('deleting the account removes its connections', opts, async () => {
  const u = await makeUser();
  const { key } = await make(u);
  const headers = { origin: 'https://station.test', authorization: 'Bearer ' + u.token };
  assert.equal(await status(app('/api/account', { method: 'DELETE', headers })), 204);
  assert.equal(await attempt(key), 'signed_out');
  assert.equal((await sql`select count(*)::int n from public.connections where user_id = ${u.id}`)[0].n, 0);
});

Deno.test('off means off, and it can be on for one account', opts, async () => {
  const [a, b] = [await makeUser(), await makeUser()];
  const { key } = await make(b);
  const off = await testApp(urls);
  const shown = async (u: User, on: typeof app) => await (await api(u, 'GET', '', undefined, on)).json();
  assert.deepEqual(await shown(b, off), { on: false, connections: [] });
  assert.equal(await status(api(b, 'POST', '', { name: 'x', sections: ['tasks'] }, off)), 404);
  const onlyA = { ...urls, assistantUsers: [a.id] };
  const some = await testApp(onlyA);
  assert.deepEqual(await shown(a, some), { on: true, connections: [] });
  assert.deepEqual(await shown(b, some), { on: false, connections: [] });
  assert.equal(await attempt(key, 'x', await testConfig(onlyA)), 'signed_out', 'a key made earlier stops too');
});

Deno.test('guessing is slowed down, without stopping a key that works from the same address', opts, async () => {
  const { key } = await make(await makeUser());
  const ip = '203.0.113.50';
  assert.equal(await attempt(key, ip), 'ok');
  const guess = () => 'stn_' + crypto.randomUUID().replaceAll('-', '').padEnd(43, 'x');
  for (let i = 0; i < 20; i++) assert.equal(await attempt(guess(), ip), 'signed_out');
  assert.equal(await attempt(guess(), ip), 'slow_down');
  assert.equal(await attempt(key, ip), 'ok');
  assert.equal(await attempt(guess(), '203.0.113.51'), 'signed_out', 'other addresses aren’t affected');
});
