import { handleApi } from './api.ts';
import { handleAuth } from './auth_proxy.ts';
import { serveFeed } from './calendar.ts';
import { type Config, loadConfig } from './config.ts';
import { handleMcp } from './mcp.ts';
import { loadStatic } from './static.ts';
import { ApiError } from './supabase.ts';
import { handleV1 } from './v1.ts';

const TURNSTILE = 'https://challenges.cloudflare.com';
/** Video sites the Gym section can show inside the app (Embed in js/gym.js). */
const EMBEDS = 'https://www.instagram.com https://www.tiktok.com https://www.youtube.com';

const CSP = [
  "default-src 'none'",
  `script-src 'self' ${TURNSTILE}`,
  "style-src 'self' 'unsafe-inline'", // the app sets style="" attributes; scripts are never inline
  "img-src 'self' https: data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  `frame-src ${TURNSTILE} ${EMBEDS}`,
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

function secure(res: Response): Response {
  const headers = new Headers(res.headers);
  headers.set('content-security-policy', CSP);
  headers.set('x-content-type-options', 'nosniff');
  headers.set('referrer-policy', 'no-referrer');
  return new Response(res.body, { status: res.status, headers });
}

export async function createHandler(cfg: Config, root: string): Promise<(req: Request) => Promise<Response>> {
  const files = await loadStatic(root);
  const publicConfig = {
    turnstileSiteKey: cfg.turnstileSiteKey,
    googleEnabled: cfg.googleEnabled,
    version: files.version,
  };

  async function route(req: Request): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (pathname === '/healthz') return new Response('ok');
    if (pathname === '/config.json') return Response.json(publicConfig, { headers: { 'cache-control': 'no-store' } });
    if (pathname.startsWith('/api/')) return await handleApi(req, cfg);
    if (pathname.startsWith('/auth/')) return await handleAuth(req, cfg);
    if (pathname.startsWith('/v1/')) return await handleV1(req, cfg);
    if (pathname === '/mcp') return await handleMcp(req, cfg);
    if (pathname.startsWith('/cal/')) return await serveFeed(req, cfg);
    return await files.serve(req);
  }

  return async (req) => {
    try {
      return secure(await route(req));
    } catch (e) {
      if (e instanceof ApiError) return secure(e.toResponse());
      // The kind of error only: messages can quote what someone sent.
      console.error('request failed:', e instanceof Error ? e.name : 'unknown');
      return secure(Response.json({ error: 'Something went wrong.', code: 'unavailable' }, { status: 503 }));
    }
  };
}

if (import.meta.main) {
  const cfg = await loadConfig(Deno.env.toObject());
  const root = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
  const handler = await createHandler(cfg, root);
  Deno.serve({ port: Number(Deno.env.get('PORT') ?? 8080), hostname: '0.0.0.0' }, handler);
}
