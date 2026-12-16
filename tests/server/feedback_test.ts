/** Feature requests: sent by email to support, through Resend, for signed-in people only. */
import assert from 'node:assert/strict';
import { env, makeUser, ready, token } from './stack.ts';
import { testApp } from './util.ts';

await ready();
const logs: string[] = [];
for (const k of ['log', 'info', 'warn', 'error', 'debug'] as const) {
  const real = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    logs.push(a.map(String).join(' '));
    real(...a);
  };
}
const opts = { sanitizeResources: false, sanitizeOps: false };
const ORIGIN = 'https://station.test';

// A stand-in for Resend that keeps what it was sent.
const sent: { auth: string | null; body: Record<string, unknown> }[] = [];
let resendStatus = 200;
const resend = Deno.serve({ port: 0, hostname: '0.0.0.0', onListen() {} }, async (req) => {
  sent.push({ auth: req.headers.get('authorization'), body: await req.json() });
  return Response.json({ id: 'x' }, { status: resendStatus });
});
const resendUrl = `http://127.0.0.1:${resend.addr.port}/emails`;
const base = { authUrl: env('AUTH_URL'), restUrl: env('REST_URL'), storageUrl: env('STORAGE_URL') };
const app = await testApp({ ...base, resendKey: 're_test_key', resendUrl });

const emailToken = (id: string, email: string) => token(id, { claims: { email } });
const send = (tok: string | null, body: unknown, origin = ORIGIN, to = app) =>
  to('/api/feedback', {
    method: 'POST',
    headers: { origin, ...(tok ? { authorization: 'Bearer ' + tok } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const code = async (r: Response) => [r.status, (await r.json()).code];
const request = (over: Record<string, unknown> = {}) => ({
  kind: 'addon',
  title: 'Scholarship tracker',
  details: 'Keep my scholarship applications in one place with their deadlines.',
  tracks: 'Name, amount, deadline, status, essay prompt',
  connects: 'My university portal',
  often: 'weekly',
  reply: true,
  context: { version: 'abc123', theme: 'lifehub', addons: ['hard75'], device: 'iPhone, Safari', page: 'settings' },
  ...over,
});

Deno.test('a request reaches support with everything the person wrote, and a way to reply', opts, async () => {
  const u = await makeUser();
  sent.length = 0;
  const r = await send(await emailToken(u.id, u.email), request());
  assert.equal(r.status, 204);
  assert.equal(sent.length, 1);
  const { auth, body } = sent[0];
  assert.equal(auth, 'Bearer re_test_key');
  assert.deepEqual(body.to, ['support@neeorlab.dev']);
  assert.match(String(body.from), /<requests@neeorlab\.dev>$/);
  assert.equal(body.reply_to, u.email);
  assert.equal(body.subject, '[Station] New add-on: Scholarship tracker');
  const text = String(body.text);
  for (
    const part of [
      'Scholarship tracker',
      'Keep my scholarship applications',
      'Name, amount, deadline, status, essay prompt',
      'My university portal',
      'Every week',
      u.email,
      'abc123',
      'lifehub',
      'hard75',
      'iPhone, Safari',
    ]
  ) assert.ok(text.includes(part), part);
  assert.ok(String(body.html).includes('Scholarship tracker'));
});

Deno.test('without “reply”, the email address stays out', opts, async () => {
  const u = await makeUser();
  sent.length = 0;
  assert.equal((await send(await emailToken(u.id, u.email), request({ reply: false }))).status, 204);
  assert.equal(sent[0].body.reply_to, undefined);
  assert.ok(!JSON.stringify(sent[0].body).includes(u.email));
});

Deno.test('what someone types cannot turn into HTML or extra email headers', opts, async () => {
  const u = await makeUser();
  sent.length = 0;
  await send(await emailToken(u.id, u.email), request({ title: 'Grades\r\nBcc: someone@evil.test <b>x</b>' }));
  const { body } = sent[0];
  assert.ok(!/[\r\n]/.test(String(body.subject)), 'one line');
  assert.ok(!String(body.html).includes('<b>x</b>'));
  assert.ok(String(body.html).includes('&lt;b&gt;x&lt;/b&gt;'));
});

Deno.test('requests need a sign-in, come from Station and make sense', opts, async () => {
  const u = await makeUser();
  const t = await emailToken(u.id, u.email);
  sent.length = 0;
  for (const bad of [null, 'junk', await token(u.id, { exp: -120 })]) {
    assert.deepEqual(await code(await send(bad, request())), [401, 'signed_out']);
  }
  assert.equal((await send(t, request(), 'https://evil.test')).status, 403);
  for (
    const body of [
      request({ kind: 'spam' }),
      request({ title: '' }),
      request({ details: '' }),
      request({ details: 'x'.repeat(5001) }),
      request({ title: 'x'.repeat(121) }),
      request({ often: 'hourly' }),
      'not json',
    ]
  ) assert.deepEqual(await code(await send(t, body)), [400, 'bad_request'], JSON.stringify(body).slice(0, 60));
  assert.equal(sent.length, 0);
});

Deno.test('five a day per account', opts, async () => {
  const u = await makeUser();
  const t = await emailToken(u.id, u.email);
  for (let i = 0; i < 5; i++) assert.equal((await send(t, request({ title: 'Idea ' + i }))).status, 204);
  assert.deepEqual(await code(await send(t, request())), [429, 'slow_down']);
  const other = await makeUser();
  assert.equal((await send(await emailToken(other.id, other.email), request())).status, 204, 'others still can');
});

Deno.test(
  'when email isn’t set up or Resend fails, the person is told, and nothing is lost silently',
  opts,
  async () => {
    const u = await makeUser();
    const t = await emailToken(u.id, u.email);
    const bare = await testApp(base);
    assert.deepEqual(await code(await send(t, request(), ORIGIN, bare)), [503, 'unavailable']);
    resendStatus = 500;
    try {
      assert.deepEqual(await code(await send(t, request())), [503, 'unavailable']);
    } finally {
      resendStatus = 200;
    }
  },
);

Deno.test('nothing anyone wrote was logged', opts, async () => {
  const all = logs.join('\n');
  assert.ok(
    !/Scholarship|scholarship|university portal|re_test_key|@station\.test/.test(all),
    'log contains private data',
  );
  await resend.shutdown();
});
