import assert from 'node:assert/strict';
import { call, env, makeUser, ready, sql, token } from './stack.ts';

const rest = (path: string, tok: string | null, init: Parameters<typeof call>[3] = {}) =>
  call('REST_URL', path, tok, init);
const UPSERT = { prefer: 'resolution=merge-duplicates,return=minimal' };
const rec = (user: string, id: string, data: string, at: number) => ({ user_id: user, id, data, updated_at: at });
const put = async (tok: string | null, row: unknown) => {
  const r = await rest('/records?on_conflict=user_id,id', tok, { method: 'POST', headers: UPSERT, json: row });
  await r.body?.cancel();
  return r.status;
};
const read = async (tok: string, q = '') => (await rest('/records?select=*' + q, tok)).json();
const denied = (s: number) => assert.ok([401, 403, 404].includes(s), `expected a refusal, got ${s}`);
const status = async (r: Promise<Response>) => {
  const x = await r;
  await x.body?.cancel();
  return x.status;
};

await ready();
const A = await makeUser();
const B = await makeUser();
const opts = { sanitizeResources: false, sanitizeOps: false };

Deno.test('people reach only their own records', opts, async () => {
  assert.equal(await put(A.token, rec(A.id, 'r1', 'a-data', 1)), 201);
  assert.deepEqual((await read(A.token)).map((r: { data: string }) => r.data), ['a-data']);
  assert.deepEqual(await read(B.token), []);
  assert.deepEqual(await read(B.token, `&user_id=eq.${A.id}`), []);
  denied(await put(B.token, rec(A.id, 'r2', 'forged', 5)));
  denied(await put(B.token, rec(A.id, 'r1', 'forged', 5)));
  await status(rest(`/records?user_id=eq.${A.id}`, B.token, { method: 'PATCH', json: { data: 'x', updated_at: 9 } }));
  denied(await status(rest(`/records?user_id=eq.${A.id}`, B.token, { method: 'DELETE' })));
  // handing your own row to someone else
  await put(B.token, rec(B.id, 'mine', 'b', 1));
  denied(await status(rest('/records?id=eq.mine', B.token, { method: 'PATCH', json: { user_id: A.id } })));
  assert.deepEqual((await read(A.token)).map((r: { data: string }) => r.data), ['a-data']);
});

Deno.test('signed-out visitors and bad tokens get nothing', opts, async () => {
  for (const tok of [null, env('TEST_ANON_TOKEN')]) {
    for (const t of ['records', 'user_keys']) denied(await status(rest('/' + t, tok)));
    denied(await put(tok, rec(A.id, 'x', 'x', 1)));
    for (const f of ['file_bytes', 'delete_account', 'purge_unconfirmed', 'hook_before_user_created']) {
      denied(await status(rest('/rpc/' + f, tok, { method: 'POST', json: {} })));
    }
  }
  denied(await status(rest('/records', await token(A.id, { secret: 'f'.repeat(64) }))));
  denied(await status(rest('/records', await token(A.id, { exp: -120 }))));
});

Deno.test('an older edit never replaces a newer one, and the server sets the sync time', opts, async () => {
  await put(A.token, rec(A.id, 'w', 'new', 100));
  const [first] = await read(A.token, '&id=eq.w');
  assert.equal(await put(A.token, rec(A.id, 'w', 'old', 99)), 200); // accepted quietly, changes nothing
  assert.deepEqual((await read(A.token, '&id=eq.w'))[0], first);
  await put(A.token, rec(A.id, 'w', 'same', 100));
  const [second] = await read(A.token, '&id=eq.w');
  assert.equal(second.data, 'same');
  assert.ok(second.synced_at > first.synced_at);
  await put(A.token, rec(A.id, 'w', 'newer', 101));
  assert.equal((await read(A.token, '&id=eq.w'))[0].data, 'newer');
  await put(A.token, { ...rec(A.id, 'w', 'z', 102), synced_at: '2000-01-01' });
  assert.ok((await read(A.token, '&id=eq.w'))[0].synced_at > '2020');
});

Deno.test('oversized rows are refused', opts, async () => {
  assert.equal(await put(A.token, rec(A.id, 'big', 'x'.repeat(6_000_000), 1)), 201);
  assert.equal(await put(A.token, rec(A.id, 'big2', 'x'.repeat(6_000_001), 1)), 400);
  assert.equal(await put(A.token, rec(A.id, 'i'.repeat(65), 'x', 1)), 400);
  await sql`delete from records where id = 'big'`;
});

Deno.test('a locked key can be written once and never changed', opts, async () => {
  const add = (tok: string, user: string, wrapped: string) =>
    status(rest('/user_keys?on_conflict=user_id', tok, {
      method: 'POST',
      headers: { prefer: 'resolution=ignore-duplicates,return=minimal' },
      json: { user_id: user, wrapped, key_version: 1 },
    }));
  assert.equal(await add(A.token, A.id, 'k1'), 201);
  await add(A.token, A.id, 'k2');
  denied(await add(B.token, A.id, 'k3'));
  denied(await status(rest(`/user_keys?user_id=eq.${A.id}`, A.token, { method: 'PATCH', json: { wrapped: 'k4' } })));
  denied(await status(rest(`/user_keys?user_id=eq.${A.id}`, A.token, { method: 'DELETE' })));
  assert.deepEqual(await (await rest('/user_keys?select=wrapped', A.token)).json(), [{ wrapped: 'k1' }]);
  assert.deepEqual(await (await rest('/user_keys', B.token)).json(), []);
});

Deno.test('files stay inside their owner’s folder', opts, async () => {
  const store = (path: string, tok: string | null, init: Parameters<typeof call>[3] = {}) =>
    status(call('STORAGE_URL', path, tok, init));
  const up = (tok: string | null, name: string, body = 'secret') =>
    store('/object/files/' + name, tok, {
      method: 'POST',
      body,
      headers: { 'content-type': 'application/octet-stream' },
    });
  assert.equal(await up(A.token, `${A.id}/f1`), 200);
  assert.equal(await store(`/object/authenticated/files/${A.id}/f1`, A.token), 200);
  for (
    const [tok, name] of [[B.token, `${A.id}/f2`], [B.token, `${A.id}/f1`], [null, `${A.id}/f3`], [A.token, 'loose']]
  ) {
    assert.ok(await up(tok, name!) >= 400, `${name}`);
  }
  for (const tok of [B.token, null, env('TEST_ANON_TOKEN')]) {
    for (const way of ['authenticated', 'public']) {
      assert.ok(await store(`/object/${way}/files/${A.id}/f1`, tok) >= 400);
    }
    assert.ok(await store(`/object/files/${A.id}/f1`, tok, { method: 'DELETE' }) >= 400);
  }
  const list = await call('STORAGE_URL', '/object/list/files', B.token, { method: 'POST', json: { prefix: A.id } });
  assert.deepEqual(await list.json(), []);
  assert.equal(await store(`/object/authenticated/files/${A.id}/f1`, A.token), 200);
  const bytes = async (t: string) => (await rest('/rpc/file_bytes', t, { method: 'POST', json: {} })).json();
  assert.equal(await bytes(A.token), 6);
  assert.equal(await bytes(B.token), 0);
});

Deno.test('a password set before the email is proven stops working once it is', opts, async () => {
  const email = `early-${crypto.randomUUID().slice(0, 8)}@station.test`;
  const id = crypto.randomUUID();
  await sql`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, created_at, updated_at)
    values ('00000000-0000-0000-0000-000000000000', ${id}, 'authenticated', 'authenticated', ${email}, 'hash', now(), now())`;
  await sql`update auth.users set email_confirmed_at = now() where id = ${id}`;
  assert.equal((await sql`select encrypted_password p from auth.users where id = ${id}`)[0].p, '');
  await sql`update auth.users set encrypted_password = 'real' where id = ${id}`;
  await sql`update auth.users set email_confirmed_at = now() where id = ${id}`;
  assert.equal((await sql`select encrypted_password p from auth.users where id = ${id}`)[0].p, 'real');
});

Deno.test('Google names and photos are not kept', opts, async () => {
  const u = await makeUser();
  const google = {
    iss: 'https://accounts.google.com',
    sub: '1234',
    name: 'Zebra Person',
    full_name: 'Zebra Person',
    picture: 'https://example.com/zebra.jpg',
    avatar_url: 'https://example.com/zebra.jpg',
    email: 'z@station.test',
    email_verified: true,
    custom_claims: { hd: 'zebra.example' },
  };
  await sql`update auth.users set raw_user_meta_data = ${sql.json(google)} where id = ${u.id}`;
  await sql`insert into auth.identities (id, user_id, provider, provider_id, identity_data)
    values (gen_random_uuid(), ${u.id}, 'google', '1234', ${sql.json(google)})`;
  const kept = { iss: google.iss, sub: '1234', email: 'z@station.test', email_verified: true };
  const [user] = await sql`select raw_user_meta_data as d from auth.users where id = ${u.id}`;
  assert.deepEqual(user.d, kept);
  const [id] =
    await sql`select identity_data as d from auth.identities where provider_id = '1234' and provider = 'google'`;
  assert.deepEqual(id.d, kept);
});

Deno.test('deleting an account removes only that account', opts, async () => {
  const C = await makeUser();
  await put(C.token, rec(C.id, 'c', 'c', 1));
  assert.equal(await status(rest('/rpc/delete_account', C.token, { method: 'POST', json: {} })), 204);
  assert.equal((await sql`select count(*)::int n from auth.users where id = ${C.id}`)[0].n, 0);
  assert.equal((await sql`select count(*)::int n from records where user_id = ${C.id}`)[0].n, 0);
  assert.equal((await sql`select count(*)::int n from auth.users where id in (${A.id}, ${B.id})`)[0].n, 2);
  assert.ok((await read(A.token)).length > 0);
});

Deno.test('sign-ups that never confirmed are cleared after a week', opts, async () => {
  const [old, fresh] = [crypto.randomUUID(), crypto.randomUUID()];
  for (const [id, days] of [[old, 8], [fresh, 6]] as const) {
    await sql`insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
      values ('00000000-0000-0000-0000-000000000000', ${id}, 'authenticated', 'authenticated', ${
      id + '@station.test'
    }, now() - ${days} * interval '1 day', now())`;
  }
  await sql`select purge_unconfirmed()`;
  assert.deepEqual((await sql`select id from auth.users where id in (${old}, ${fresh})`).map((r) => r.id), [fresh]);
  assert.equal((await sql`select count(*)::int n from cron.job where jobname = 'station-purge'`)[0].n, 1);
});

Deno.test('only the intended tables and functions are open', opts, async () => {
  const loose =
    await sql`select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p')
    and not (c.relrowsecurity and c.relforcerowsecurity)`;
  assert.deepEqual([...loose], []);
  const fns = async (role: string) =>
    (await sql`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
      and has_function_privilege(${role}, p.oid, 'EXECUTE') order by 1`).map((r) => r.proname);
  // the calendar link and access keys: locked data only, by the hash of a link or key
  assert.deepEqual(await fns('anon'), ['calendar_feed', 'connection_open', 'connection_records', 'connection_save']);
  assert.deepEqual(await fns('authenticated'), ['delete_account', 'file_bytes', 'records_page']);
  assert.deepEqual(await fns('supabase_auth_admin'), ['hook_before_user_created']);
  const unpinned = await sql`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
    and not coalesce(p.proconfig @> array['search_path=""'], false)`;
  assert.deepEqual([...unpinned], []);
});

// Last: it fills the house.
Deno.test('the 51st account is turned away', opts, async () => {
  const signup = () =>
    call('AUTH_URL', '/signup', null, {
      method: 'POST',
      json: { email: `${crypto.randomUUID()}@station.test`, password: 'long enough password' },
    });
  let n = (await sql`select count(*)::int n from auth.users`)[0].n;
  for (; n < 50; n++) await makeUser();
  const full = await signup();
  assert.equal(full.status, 403);
  assert.match(await full.text(), /Station is full right now\. New accounts are paused\./);
  assert.equal((await sql`select count(*)::int n from auth.users`)[0].n, 50);
  await sql.end();
});
