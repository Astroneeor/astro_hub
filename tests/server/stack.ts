/** Helpers for tests that run against the throwaway Supabase from scripts/test-stack.sh. */
import postgres from 'npm:postgres@3.4.5';

export const env = (name: string) => {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`${name} missing: run through scripts/test.sh`);
  return v;
};
export const sql = postgres(env('DB_URL'), { max: 2 });

export interface User {
  id: string;
  email: string;
  token: string;
}
const b64 = (v: Uint8Array | string) =>
  btoa(String.fromCharCode(...(typeof v === 'string' ? new TextEncoder().encode(v) : v)))
    .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

/** A token like GoTrue's, signed with the stack's secret (or a wrong one). */
export async function token(
  sub: string,
  { exp = 3600, secret = env('TEST_JWT_SECRET'), claims = {} as Record<string, unknown> } = {},
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const body = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' })) + '.' +
    b64(JSON.stringify({ sub, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + exp, ...claims }));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return body + '.' + b64(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))));
}

/** A confirmed account, written straight into the auth tables. */
export async function makeUser(): Promise<User> {
  const id = crypto.randomUUID();
  const email = `${id.slice(0, 8)}@station.test`;
  await sql`insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values ('00000000-0000-0000-0000-000000000000', ${id}, 'authenticated', 'authenticated', ${email}, now(), '{}', '{}', now(), now())`;
  return { id, email, token: await token(id) };
}

export function call(base: string, path: string, tok: string | null, init: RequestInit & { json?: unknown } = {}) {
  const headers = new Headers(init.headers);
  if (tok) headers.set('authorization', `Bearer ${tok}`);
  let body = init.body;
  if (init.json !== undefined) {
    body = JSON.stringify(init.json);
    headers.set('content-type', 'application/json');
  }
  return fetch(env(base) + path, { ...init, headers, body });
}

/** PostgREST answers connections a moment after it starts. */
export async function ready() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(env('REST_URL') + '/');
      await r.body?.cancel();
      if (r.status < 500) return;
    } catch { /* not up yet */ }
    await new Promise((ok) => setTimeout(ok, 100));
  }
  throw new Error('PostgREST never came up');
}
