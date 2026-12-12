import assert from 'node:assert/strict';
import { testApp } from './util.ts';

/** Stands in for GoTrue and records what reaches it. */
async function withAuth(fn: (app: Awaited<ReturnType<typeof testApp>>, seen: Request[]) => Promise<void>) {
  const seen: Request[] = [];
  const server = Deno.serve({ port: 0, hostname: '127.0.0.1', onListen() {} }, (req) => {
    seen.push(req.clone());
    if (new URL(req.url).pathname === '/authorize') {
      return new Response(null, {
        status: 302,
        headers: { location: 'https://accounts.google.com/x', 'set-cookie': 'a=b' },
      });
    }
    return Response.json({ hi: 1 }, { status: 418, headers: { 'x-internal': 'yes' } });
  });
  try {
    await fn(await testApp({ authUrl: `http://127.0.0.1:${server.addr.port}` }), seen);
  } finally {
    await server.shutdown();
  }
}
const opts = { sanitizeResources: false, sanitizeOps: false };

Deno.test('the sign-in requests the app needs go through', opts, () =>
  withAuth(async (app, seen) => {
    const ok: [string, string][] = [
      ['POST', 'signup'],
      ['POST', 'verify'],
      ['POST', 'token?grant_type=password'],
      ['POST', 'token?grant_type=refresh_token'],
      ['POST', 'token?grant_type=pkce'],
      ['POST', 'recover'],
      ['POST', 'resend'],
      ['POST', 'logout?scope=local'],
      ['GET', 'user'],
      ['PUT', 'user'],
      ['GET', 'callback?code=1&state=2'],
    ];
    for (const [method, path] of ok) {
      const r = await app('/auth/v1/' + path, {
        method,
        body: method === 'GET' ? undefined : '{"a":1}',
        headers: { 'cf-connecting-ip': '203.0.113.9', authorization: 'Bearer t', cookie: 'private=1' },
      });
      assert.equal(r.status, 418, path);
      assert.deepEqual(await r.json(), { hi: 1 });
      assert.equal(r.headers.get('x-internal'), null);
      assert.equal(r.headers.get('cache-control'), 'no-store');
      const got = seen.at(-1)!;
      const url = new URL(got.url);
      assert.equal(url.pathname.slice(1) + url.search, path);
      assert.equal(got.headers.get('cf-connecting-ip'), '203.0.113.9');
      assert.equal(got.headers.get('authorization'), 'Bearer t');
      assert.equal(got.headers.get('cookie'), null);
    }
  }));

Deno.test('a redirect to Google is handed to the browser, not followed', opts, () =>
  withAuth(async (app) => {
    const r = await app('/auth/v1/authorize?provider=google');
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), 'https://accounts.google.com/x');
    assert.equal(r.headers.get('set-cookie'), null);
  }));

Deno.test('everything else stays closed', opts, () =>
  withAuth(async (app, seen) => {
    const no: [string, string][] = [
      ['GET', '/auth/v1/admin/users'],
      ['POST', '/auth/v1/admin/users'],
      ['GET', '/auth/v1/../../rest/v1/records'],
      ['GET', '/auth/v1/%2e%2e/%2e%2e/rest/v1/records'],
      ['GET', '/auth/v1//user'],
      ['GET', '/auth//v1/user'],
      ['GET', '/auth/v1/user/'],
      ['GET', '/auth/v1/User'],
      ['GET', '/auth/v1/user%2f..%2fadmin'],
      ['GET', '/auth/v1/settings'],
      ['GET', '/auth/v1/signup'],
      ['DELETE', '/auth/v1/user'],
      ['POST', '/auth/v1/token?grant_type=id_token'],
      ['POST', '/auth/v1/token'],
      ['GET', '/auth/v1/authorize?provider=github'],
      ['POST', '/auth/v1/constructor'],
      ['GET', '/rest/v1/records'],
      ['GET', '/storage/v1/object/list/files'],
    ];
    for (const [method, path] of no) {
      const r = await app(path, { method, body: method === 'GET' ? undefined : '{}' });
      assert.equal(r.status, 404, `${method} ${path}`);
      await r.body?.cancel();
    }
    assert.equal(seen.length, 0);
  }));

Deno.test('huge bodies are refused before they travel on', opts, () =>
  withAuth(async (app, seen) => {
    assert.equal((await app('/auth/v1/signup', { method: 'POST', body: 'x'.repeat(64 * 1024 + 1) })).status, 413);
    assert.equal(seen.length, 0);
  }));

Deno.test('when the sign-in service is down, say so', opts, async () => {
  const app = await testApp({ authUrl: 'http://127.0.0.1:9' });
  const r = await app('/auth/v1/user');
  assert.equal(r.status, 503);
  assert.equal((await r.json()).code, 'unavailable');
});
