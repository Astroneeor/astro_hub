/**
 * Passes the handful of sign-in requests the app makes on to GoTrue.  Anything not on the list, including GoTrue's
 * admin routes, doesn't exist as far as the outside is concerned.
 */
import type { Config } from './config.ts';
import { ApiError, readBody } from './supabase.ts';

const ALLOWED = new Set([
  'POST signup',
  'POST verify',
  'POST token',
  'POST recover',
  'POST resend',
  'POST logout',
  'GET user',
  'PUT user',
  'GET authorize',
  'GET callback',
]);
const GRANTS = new Set(['password', 'refresh_token', 'pkce']);
const MAX_BODY = 64 * 1024;

export async function handleAuth(req: Request, cfg: Config): Promise<Response> {
  try {
    const url = new URL(req.url);
    const name = url.pathname.slice('/auth/v1/'.length);
    const open = ALLOWED.has(`${req.method} ${name}`) &&
      (name !== 'token' || GRANTS.has(url.searchParams.get('grant_type') ?? '')) &&
      (name !== 'authorize' || url.searchParams.get('provider') === 'google');
    if (!open) throw new ApiError('not_found', 'Nothing here.');

    const headers = new Headers();
    // The visitor's address, as Cloudflare reports it, is what GoTrue counts sign-in attempts by.
    for (const h of ['authorization', 'content-type', 'cf-connecting-ip', 'user-agent']) {
      const v = req.headers.get(h);
      if (v) headers.set(h, v);
    }
    const body = req.method === 'GET' ? undefined : await readBody(req, MAX_BODY, 'Too much at once.');
    let res: Response;
    try {
      res = await fetch(`${cfg.authUrl}/${name}${url.search}`, {
        method: req.method,
        headers,
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new ApiError('unavailable', 'Sign-in isn’t reachable right now. Try again in a moment.');
    }
    const out = new Headers({ 'cache-control': 'no-store' });
    for (const h of ['content-type', 'location', 'retry-after']) {
      const v = res.headers.get(h);
      if (v) out.set(h, v);
    }
    return new Response(res.body, { status: res.status, headers: out });
  } catch (e) {
    if (e instanceof ApiError) return e.toResponse();
    throw e;
  }
}
