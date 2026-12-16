/** The Apple Calendar link (a private feed of your calendar) and reading other people's shared calendar links. */
import assert from 'node:assert/strict';
import { fetchCalendar } from '../../server/calendar.ts';
import { ApiError } from '../../server/supabase.ts';
import { env, makeUser, ready, sql, token, type User } from './stack.ts';
import { testApp } from './util.ts';

await ready();
const app = await testApp({ authUrl: env('AUTH_URL'), restUrl: env('REST_URL'), storageUrl: env('STORAGE_URL') });
const opts = { sanitizeResources: false, sanitizeOps: false };
const ORIGIN = 'https://station.test';

const newToken = () => {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
};
const ics = (title: string) =>
  `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:a@station\r\nSUMMARY:${title}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
const feed = (u: User | string | null, method: string, body?: unknown, origin = ORIGIN) => {
  const h = new Headers({ origin });
  if (u) h.set('authorization', 'Bearer ' + (typeof u === 'string' ? u : u.token));
  return app('/api/calendar-feed', { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
};
const code = async (r: Response) => [r.status, (await r.json()).code];
const read = async (t: string) => {
  const r = await app(`/cal/${t}.ics`);
  return [r.status, r.status === 200 ? await r.text() : (await r.body?.cancel(), '')];
};

Deno.test('the calendar link shows exactly what the app sent, without signing in', opts, async () => {
  const u = await makeUser();
  const t = newToken();
  assert.equal((await feed(u, 'PUT', { token: t, ics: ics('zebra-lantern one'), replace: true })).status, 204);
  const r = await app(`/cal/${t}.ics`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') ?? '', /^text\/calendar/);
  assert.match(r.headers.get('cache-control') ?? '', /no-store/);
  assert.equal(await r.text(), ics('zebra-lantern one'));
  // later changes replace it
  assert.equal((await feed(u, 'PUT', { token: t, ics: ics('zebra-lantern two') })).status, 204);
  assert.deepEqual(await read(t), [200, ics('zebra-lantern two')]);
  // the database holds neither the words nor the link
  const rows = await sql`select * from public.calendar_feeds where user_id = ${u.id}`;
  assert.equal(rows.length, 1);
  const dump = JSON.stringify(rows);
  assert.ok(!dump.includes('zebra') && !dump.includes(t), 'readable in the database');
});

Deno.test('a new link stops the old one, and a device with an old link cannot bring it back', opts, async () => {
  const u = await makeUser();
  const [a, b] = [newToken(), newToken()];
  await feed(u, 'PUT', { token: a, ics: ics('first'), replace: true });
  assert.equal((await feed(u, 'PUT', { token: b, ics: ics('second'), replace: true })).status, 204);
  assert.deepEqual(await read(a), [404, '']);
  assert.deepEqual(await read(b), [200, ics('second')]);
  // a device that hasn't heard about the new link yet
  assert.deepEqual(await code(await feed(u, 'PUT', { token: a, ics: ics('stale') })), [409, 'conflict']);
  assert.deepEqual(await read(a), [404, '']);
  assert.deepEqual(await read(b), [200, ics('second')]);
});

Deno.test('turning the link off stops it, and an update afterwards does not turn it back on', opts, async () => {
  const u = await makeUser();
  const t = newToken();
  await feed(u, 'PUT', { token: t, ics: ics('x'), replace: true });
  assert.equal((await feed(u, 'DELETE')).status, 204);
  assert.deepEqual(await read(t), [404, '']);
  assert.deepEqual(await code(await feed(u, 'PUT', { token: t, ics: ics('late') })), [404, 'not_found']);
  assert.deepEqual(await read(t), [404, '']);
  assert.equal((await feed(u, 'DELETE')).status, 204, 'turning off twice is fine');
});

Deno.test('someone else’s link cannot be taken over', opts, async () => {
  const [a, b] = [await makeUser(), await makeUser()];
  const t = newToken();
  await feed(a, 'PUT', { token: t, ics: ics('mine'), replace: true });
  const r = await feed(b, 'PUT', { token: t, ics: ics('theirs'), replace: true });
  assert.equal(r.status, 409);
  await r.body?.cancel();
  assert.deepEqual(await read(t), [200, ics('mine')]);
  await feed(b, 'DELETE');
  assert.deepEqual(await read(t), [200, ics('mine')]);
});

Deno.test('the calendar link refuses nonsense', opts, async () => {
  const u = await makeUser();
  const t = newToken();
  for (const bad of [null, 'junk', await token(u.id, { exp: -120 })]) {
    assert.deepEqual(await code(await feed(bad, 'PUT', { token: t, ics: ics('x'), replace: true })), [
      401,
      'signed_out',
    ]);
    assert.deepEqual(await code(await feed(bad, 'DELETE')), [401, 'signed_out']);
  }
  assert.equal((await feed(u, 'PUT', { token: t, ics: ics('x'), replace: true }, 'https://evil.test')).status, 403);
  for (
    const body of [
      { token: 'short', ics: ics('x'), replace: true },
      { token: t, ics: 'not a calendar', replace: true },
      { token: t, replace: true },
      'nonsense',
    ]
  ) assert.deepEqual(await code(await feed(u, 'PUT', body)), [400, 'bad_request'], JSON.stringify(body));
  const big = ics('x'.repeat(3 * 1024 * 1024));
  assert.deepEqual(await code(await feed(u, 'PUT', { token: t, ics: big, replace: true })), [413, 'too_large']);
  for (const p of [`/cal/${t}.ics`, '/cal/short.ics', `/cal/${t}`, `/cal/${t}.ics/x`, '/cal/']) {
    const r = await app(p);
    assert.equal(r.status, 404, p);
    await r.body?.cancel();
  }
});

Deno.test('the database keeps calendar links to their owner', opts, async () => {
  const [a, b] = [await makeUser(), await makeUser()];
  const t = newToken();
  await feed(a, 'PUT', { token: t, ics: ics('mine'), replace: true });
  // with no sign-in, the table can't be read at all
  const anon = await fetch(env('REST_URL') + '/calendar_feeds');
  assert.notEqual(anon.status, 200);
  await anon.body?.cancel();
  // another account sees nothing
  const other = await fetch(env('REST_URL') + '/calendar_feeds', { headers: { authorization: 'Bearer ' + b.token } });
  assert.deepEqual(await other.json(), []);
});

Deno.test('deleting the account removes its calendar link', opts, async () => {
  const u = await makeUser();
  const t = newToken();
  await feed(u, 'PUT', { token: t, ics: ics('x'), replace: true });
  const r = await app('/api/account', {
    method: 'DELETE',
    headers: { origin: ORIGIN, authorization: 'Bearer ' + u.token },
  });
  assert.equal(r.status, 204);
  assert.deepEqual(await read(t), [404, '']);
  assert.equal((await sql`select count(*)::int n from public.calendar_feeds where user_id = ${u.id}`)[0].n, 0);
});

/* ---------- reading a shared calendar link (iCloud, Google, Outlook) ---------- */

const ICLOUD = 'https://p123-caldav.icloud.com/published/2/abc';
type Answer = { status?: number; body?: string; location?: string };
const fake = (answers: Record<string, Answer>) => {
  const asked: string[] = [];
  const f = (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    asked.push(url);
    assert.equal(init?.redirect, 'manual', 'redirects are checked one by one');
    const a = answers[url] ?? { status: 404, body: 'nope' };
    const headers = new Headers(a.location ? { location: a.location } : {});
    return Promise.resolve(new Response(a.body ?? '', { status: a.status ?? 200, headers }));
  };
  return { f: f as typeof fetch, asked };
};
const fails = async (p: Promise<unknown>, c: string) => {
  try {
    await p;
  } catch (e) {
    assert.ok(e instanceof ApiError, String(e));
    assert.equal(e.code, c);
    return;
  }
  assert.fail('expected a refusal');
};

Deno.test('shared calendar links are read from the calendar sites only', async () => {
  const ok = fake({ [ICLOUD]: { body: ics('team') } });
  assert.equal(await fetchCalendar(ICLOUD, ok.f), ics('team'));
  assert.equal(await fetchCalendar(ICLOUD.replace('https', 'webcal'), ok.f), ics('team'));
  for (
    const u of [
      'https://calendar.google.com/calendar/ical/x%40gmail.com/public/basic.ics',
      'https://outlook.office365.com/owa/calendar/x/y/calendar.ics',
      'https://outlook.live.com/owa/calendar/x/y/calendar.ics',
    ]
  ) assert.equal(await fetchCalendar(u, fake({ [u]: { body: ics('t') } }).f), ics('t'), u);

  const never = fake({});
  for (
    const u of [
      'http://p123-caldav.icloud.com/published/2/abc',
      'https://localhost/x.ics',
      'https://127.0.0.1/x.ics',
      'https://[::1]/x.ics',
      'https://rest.invalid/records',
      'https://supabase-station-rest:3000/records',
      'https://icloud.com.evil.test/x.ics',
      'https://evilicloud.com/x.ics',
      'https://p123-caldav.icloud.com:8443/x.ics',
      'https://user:pw@p123-caldav.icloud.com/x.ics',
      'file:///etc/passwd',
      'not a link',
      '',
    ]
  ) await fails(fetchCalendar(u, never.f), 'bad_request');
  assert.deepEqual(never.asked, [], 'nothing was fetched');
});

Deno.test('redirects are followed only to the calendar sites', async () => {
  const moved = 'https://p45-caldav.icloud.com/published/2/abc';
  const ok = fake({ [ICLOUD]: { status: 301, location: moved }, [moved]: { body: ics('moved') } });
  assert.equal(await fetchCalendar(ICLOUD, ok.f), ics('moved'));
  const evil = fake({ [ICLOUD]: { status: 302, location: 'http://127.0.0.1:3000/records' } });
  await fails(fetchCalendar(ICLOUD, evil.f), 'bad_request');
  assert.deepEqual(evil.asked, [ICLOUD]);
  const loop = fake({ [ICLOUD]: { status: 302, location: ICLOUD } });
  await fails(fetchCalendar(ICLOUD, loop.f), 'bad_request');
  assert.ok(loop.asked.length <= 4);
});

Deno.test('answers that aren’t a calendar are refused', async () => {
  await fails(fetchCalendar(ICLOUD, fake({ [ICLOUD]: { status: 404 } }).f), 'not_found');
  await fails(fetchCalendar(ICLOUD, fake({ [ICLOUD]: { body: '<html>sign in</html>' } }).f), 'bad_request');
  const huge = 'BEGIN:VCALENDAR\r\n' + 'X'.repeat(6 * 1024 * 1024);
  await fails(fetchCalendar(ICLOUD, fake({ [ICLOUD]: { body: huge } }).f), 'too_large');
  const down = (() => Promise.reject(new TypeError('network'))) as typeof fetch;
  await fails(fetchCalendar(ICLOUD, down), 'unavailable');
});

Deno.test('reading a shared calendar needs a sign-in', opts, async () => {
  const r = await app('/api/calendar-import?url=' + encodeURIComponent(ICLOUD));
  assert.deepEqual(await code(r), [401, 'signed_out']);
  const u = await makeUser();
  const bad = await app('/api/calendar-import?url=' + encodeURIComponent('https://127.0.0.1/x'), {
    headers: { authorization: 'Bearer ' + u.token },
  });
  assert.deepEqual(await code(bad), [400, 'bad_request']);
});
