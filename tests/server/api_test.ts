import assert from 'node:assert/strict';
import { env, makeUser, ready, sql, token, type User } from './stack.ts';
import { testApp } from './util.ts';

await ready();
const logs: string[] = [];
for (const k of ['log', 'info', 'warn', 'error', 'debug'] as const) {
  const real = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    logs.push(a.map(String).join(' '));
    if (!String(a[0]).startsWith('request failed')) real(...a);
  };
}
const app = await testApp({ authUrl: env('AUTH_URL'), restUrl: env('REST_URL'), storageUrl: env('STORAGE_URL') });
const opts = { sanitizeResources: false, sanitizeOps: false };
const ORIGIN = 'https://station.test';
const MB = 1024 * 1024;

type Rec = { col: string; id: string; updatedAt: number; [k: string]: unknown };
const api = (u: User | string | null, path: string, method = 'GET', body?: unknown, headers: HeadersInit = {}) => {
  const h = new Headers({ origin: ORIGIN, ...headers as Record<string, string> });
  if (u) h.set('authorization', 'Bearer ' + (typeof u === 'string' ? u : u.token));
  const raw = body instanceof Uint8Array;
  return app('/api' + path, {
    method,
    headers: h,
    body: body === undefined ? undefined : raw ? body as Uint8Array<ArrayBuffer> : JSON.stringify(body),
  });
};
const push = async (u: User, records: unknown[]) => {
  const r = await api(u, '/records', 'POST', { records });
  assert.equal(r.status, 200);
  return await r.json() as { saved: Rec[]; rejected: (Rec & { reason: string })[] };
};
async function pull(u: User, cursor = '', fresh = true) {
  const all = new Map<string, Rec>();
  let unreadable = 0, pages = 0;
  for (;;) {
    const r = await api(u, `/records?cursor=${encodeURIComponent(cursor)}${fresh ? '&fresh=1' : ''}`);
    assert.equal(r.status, 200);
    const p = await r.json();
    for (const x of p.records) all.set(x.col + '/' + x.id, x);
    unreadable += p.unreadable.length;
    cursor = p.cursor;
    fresh = false;
    pages++;
    if (!p.more) return { all, cursor, unreadable, pages };
  }
}
const note = (id: string, over: Partial<Rec> = {}): Rec => ({
  col: 'quietcollection',
  id,
  updatedAt: Date.now(),
  title: 'zebra-lantern',
  ...over,
});
const code = async (r: Response) => [r.status, (await r.json()).code];

Deno.test('records come back exactly as sent, deleted ones too', opts, async () => {
  const u = await makeUser();
  const sent = [
    note('a', { text: 'قرآن — café 🌙\n"quotes"', nested: { list: [1, null, true] } }),
    note('b', { deleted: true }),
    note('with/slash', {}),
  ];
  const { saved, rejected } = await push(u, sent);
  assert.equal(saved.length, 3);
  assert.deepEqual(rejected, []);
  const { all } = await pull(u);
  for (const r of sent) assert.deepEqual(all.get(r.col + '/' + r.id), r);
  assert.deepEqual([...(await pull(await makeUser())).all], []);
});

Deno.test('a later poll brings only what changed', opts, async () => {
  const u = await makeUser();
  await push(u, [note('a'), note('b')]);
  const first = await pull(u);
  assert.equal((await pull(u, first.cursor, false)).all.size, 0);
  await push(u, [note('b', { v: 2, updatedAt: Date.now() + 1 })]);
  const next = await pull(u, first.cursor, false);
  assert.deepEqual([...next.all.values()].map((r) => [r.id, r.v]), [['b', 2]]);
});

Deno.test('a long download misses nothing while things keep changing', opts, async () => {
  const u = await makeUser();
  for (let i = 0; i < 1200; i += 200) {
    await push(u, Array.from({ length: 200 }, (_, j) => note(`n${i + j}`, { v: 1, updatedAt: 1000 })));
  }
  let cursor = '', more = true, page = 0;
  const seen = new Map<string, unknown>();
  while (more) {
    const p = await (await api(u, `/records?cursor=${encodeURIComponent(cursor)}`)).json();
    for (const r of p.records) seen.set(r.id, r.v);
    cursor = p.cursor;
    more = p.more;
    if (page++ < 2) {
      await push(u, Array.from({ length: 25 }, (_, j) => note(`n${page * 100 + j}`, { v: 2, updatedAt: 2000 })));
    }
  }
  assert.equal(seen.size, 1200);
  assert.equal([...seen.values()].filter((v) => v === 2).length, 50);
});

Deno.test('photos are split into pages by size', opts, async () => {
  const u = await makeUser();
  for (let i = 0; i < 6; i++) await push(u, [note('p' + i, { dataUrl: 'x'.repeat(3 * MB) })]);
  const { all, pages } = await pull(u);
  assert.equal(all.size, 6);
  assert.ok(pages >= 2, `${pages} pages`);
});

Deno.test('a clock far ahead cannot win forever', opts, async () => {
  const u = await makeUser();
  const now = Date.now();
  const { saved } = await push(u, [note('c', { v: 'wrong clock', updatedAt: now + 86_400_000 })]);
  assert.ok(saved[0].updatedAt <= Date.now() + 300_000);
  assert.equal((await pull(u)).all.get('quietcollection/c')!.updatedAt, saved[0].updatedAt);
  const real = Date.now;
  Date.now = () => real() + 360_000; // six minutes later, from a device with the right time
  try {
    await push(u, [note('c', { v: 'right clock' })]);
  } finally {
    Date.now = real;
  }
  assert.equal((await pull(u)).all.get('quietcollection/c')!.v, 'right clock');
});

Deno.test('an older edit loses to a newer one', opts, async () => {
  const u = await makeUser();
  await push(u, [note('o', { v: 'new', updatedAt: 2000 })]);
  await push(u, [note('o', { v: 'old', updatedAt: 1000 })]);
  assert.equal((await pull(u)).all.get('quietcollection/o')!.v, 'new');
});

Deno.test('two devices starting at once share one key', opts, async () => {
  for (let i = 0; i < 5; i++) {
    const u = await makeUser();
    await Promise.all([push(u, [note('x')]), push(u, [note('y')]), pull(u), push(u, [note('z')])]);
    const { all, unreadable } = await pull(u);
    assert.deepEqual([...all.values()].map((r) => r.id).sort(), ['x', 'y', 'z']);
    assert.equal(unreadable, 0);
    assert.equal((await sql`select count(*)::int n from user_keys where user_id = ${u.id}`)[0].n, 1);
  }
});

Deno.test('the same item twice in one batch keeps the newest', opts, async () => {
  const u = await makeUser();
  await push(u, [note('d', { v: 2, updatedAt: 20 }), note('d', { v: 1, updatedAt: 10 })]);
  assert.equal((await pull(u)).all.get('quietcollection/d')!.v, 2);
});

Deno.test('one damaged row is counted and the rest still load', opts, async () => {
  const u = await makeUser();
  await push(u, [note('1'), note('2'), note('3')]);
  const [row] = await sql`select id, data from records where user_id = ${u.id} limit 1`;
  const [other] = await sql`select id, data from records where user_id = ${u.id} and id <> ${row.id} limit 1`;
  await sql`update records set data = ${other.data} where user_id = ${u.id} and id = ${row.id}`; // swapped in
  const { all, unreadable } = await pull(u);
  assert.equal(all.size, 2);
  assert.equal(unreadable, 1);
});

Deno.test('size limits and nonsense', opts, async () => {
  const u = await makeUser();
  const sized = (id: string, total: number) => {
    const r = note(id, { pad: '' });
    r.pad = 'x'.repeat(total - JSON.stringify(r).length);
    return r;
  };
  const out = await push(u, [sized('fits', 4 * MB), sized('over', 4 * MB + 1), note('ok')]);
  assert.deepEqual(out.saved.map((r) => r.id).sort(), ['fits', 'ok']);
  assert.deepEqual(out.rejected, [{ col: 'quietcollection', id: 'over', reason: 'too_large' }]);
  assert.deepEqual([...(await pull(u)).all.values()].map((r) => r.id).sort(), ['fits', 'ok']);
  const odd = await push(u, [
    { col: 'x' },
    null,
    note('n', { updatedAt: NaN }),
    note('q', { updatedAt: -1 }),
    note('good'),
  ]);
  assert.deepEqual(odd.saved.map((r) => r.id), ['good']);
  assert.equal(odd.rejected.length, 4);
  assert.deepEqual(await code(await api(u, '/records', 'POST', { records: Array(201).fill(note('a')) })), [
    400,
    'bad_request',
  ]);
  assert.deepEqual(await code(await api(u, '/records', 'POST', { nope: 1 })), [400, 'bad_request']);
  assert.deepEqual(await code(await api(u, '/records?cursor=rubbish')), [400, 'bad_request']);
  assert.equal((await api(u, '/nothing')).status, 404);
});

Deno.test('files round-trip, stay private and respect the limits', opts, async () => {
  const [a, b] = [await makeUser(), await makeUser()];
  const big = new Uint8Array(25 * MB);
  for (let i = 0; i < big.length; i += 65536) crypto.getRandomValues(big.subarray(i, i + 65536));
  big.set(new TextEncoder().encode('zebra-lantern'), 100);
  assert.equal((await api(a, '/files/fileid01', 'PUT', big)).status, 204);
  const back = await api(a, '/files/fileid01');
  assert.equal(back.headers.get('content-type'), 'application/octet-stream');
  assert.deepEqual(new Uint8Array(await back.arrayBuffer()), big);
  assert.equal((await api(b, '/files/fileid01')).status, 404);
  assert.equal((await api(b, '/files/fileid01', 'DELETE')).status, 204);
  assert.equal((await api(a, '/files/fileid01')).status, 200);
  const usage = async (u: User) => (await (await api(u, '/usage')).json()).fileBytes;
  assert.ok(await usage(a) >= 25 * MB);
  assert.equal(await usage(b), 0);
  // sending the same file again after a lost answer is fine
  assert.equal((await api(a, '/files/fileid02', 'PUT', new Uint8Array(5))).status, 204);
  assert.equal((await api(a, '/files/fileid02', 'PUT', new Uint8Array([1, 2]))).status, 204);
  assert.deepEqual(new Uint8Array(await (await api(a, '/files/fileid02')).arrayBuffer()), new Uint8Array([1, 2]));
  assert.deepEqual(await code(await api(a, '/files/fileid03', 'PUT', new Uint8Array(25 * MB + 1))), [413, 'too_large']);
  await sql`update storage.objects set metadata = jsonb_set(metadata, '{size}', to_jsonb(${1024 * MB - 100}::bigint))
    where name like ${a.id + '/%'} and (metadata->>'size')::bigint > 1000000`;
  assert.deepEqual(await code(await api(a, '/files/fileid04', 'PUT', new Uint8Array(200))), [413, 'quota']);
  assert.equal((await api(a, '/files/..%2Fx')).status, 404);
  assert.equal((await api(a, '/files/fileid01', 'DELETE')).status, 204);
  assert.equal((await api(a, '/files/fileid01')).status, 404);
});

Deno.test('only a valid sign-in gets in', opts, async () => {
  const u = await makeUser();
  const bad = [null, 'junk', 'a.b.c', await token(u.id, { exp: -120 }), await token(u.id, { secret: 'e'.repeat(64) })];
  for (const t of bad) {
    for (
      const [p, m, body] of [
        ['/records', 'GET'],
        ['/records', 'POST', { records: [note('a')] }],
        ['/usage', 'GET'],
        ['/files/fileid01', 'GET'],
        ['/files/fileid01', 'PUT', new Uint8Array(3)],
        ['/account', 'DELETE'],
      ] as const
    ) assert.deepEqual(await code(await api(t, p, m, body)), [401, 'signed_out'], `${p} ${m}`);
  }
});

Deno.test('changes from another website are refused', opts, async () => {
  const u = await makeUser();
  for (const origin of ['https://evil.test', 'null', '']) {
    const r = await api(u, '/records', 'POST', { records: [note('a')] }, { origin });
    assert.equal(r.status, 403, origin);
    await r.body?.cancel();
  }
  assert.equal((await pull(u)).all.size, 0);
});

Deno.test('deleting an account removes its files, records and key, and nobody else’s', opts, async () => {
  const [a, b] = [await makeUser(), await makeUser()];
  for (const u of [a, b]) {
    await push(u, [note('a')]);
    for (let i = 0; i < 3; i++) await api(u, `/files/delete${i}x`, 'PUT', new TextEncoder().encode('zebra-lantern'));
  }
  assert.equal((await api(a, '/account', 'DELETE')).status, 204);
  const left = async (u: User) => [
    (await sql`select count(*)::int n from storage.objects where name like ${u.id + '/%'}`)[0].n,
    (await sql`select count(*)::int n from records where user_id = ${u.id}`)[0].n,
    (await sql`select count(*)::int n from user_keys where user_id = ${u.id}`)[0].n,
    (await sql`select count(*)::int n from auth.users where id = ${u.id}`)[0].n,
  ];
  assert.deepEqual(await left(a), [0, 0, 0, 0]);
  assert.deepEqual(await left(b), [3, 1, 1, 1]);
  // a token that outlives its account is simply signed out
  assert.deepEqual(await code(await api(a, '/records', 'POST', { records: [note('a')] })), [401, 'signed_out']);
});

Deno.test('when the database is down the app is told to wait, not to sign out', opts, async () => {
  const down = await testApp({ restUrl: 'http://127.0.0.1:9', storageUrl: 'http://127.0.0.1:9' });
  const u = await makeUser();
  const r = await down('/api/records', { headers: { authorization: 'Bearer ' + u.token } });
  assert.deepEqual(await code(r), [503, 'unavailable']);
});

Deno.test('nothing private was logged', opts, async () => {
  const all = logs.join('\n');
  assert.ok(!/zebra-lantern|eyJ|quietcollection|Bearer/.test(all), 'log contains private data');
  await sql.end();
});
