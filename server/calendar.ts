/**
 * Calendar links.
 *
 * Out: the app sends a calendar file (.ics) of your events, and Apple Calendar (or any calendar app) subscribes to
 * /cal/<link>.ics.  The file is locked with a key made from the link itself, and the database keeps only a hash of
 * the link, so the stored copy can't be read without the link.  A calendar app can't sign in, so reading goes
 * through one database function that `anon` may call (calendar_feed in the migration).
 *
 * In: shared calendar links (iCloud, Google, Outlook) can't be read by a browser directly, so the server fetches
 * them for a signed-in person, from those sites only.
 */
import { fromBase64, lock, toBase64, unlock } from './crypto.ts';
import type { Config } from './config.ts';
import { ApiError, expectOk, readBody, type Session } from './supabase.ts';

const MAX_FEED = 2 * 1024 * 1024;
const MAX_IMPORT = 5 * 1024 * 1024;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const utf8 = (s: string) => new TextEncoder().encode(s);
const isCalendar = (text: string) => /^﻿?\s*BEGIN:VCALENDAR/i.test(text.slice(0, 1024));

async function linkHash(token: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(token)));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}
async function linkKey(token: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', utf8(token), 'HKDF', false, ['deriveKey']);
  return await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: utf8('station calendar link'), info: new Uint8Array() },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** PUT /api/calendar-feed {token, ics, replace?}.  Without `replace` it only updates the link that is already on. */
export async function putFeed(s: Session, req: Request): Promise<Response> {
  const bad = () => new ApiError('bad_request', 'That isn’t a calendar Station can share.');
  let body: { token?: unknown; ics?: unknown; replace?: unknown };
  try {
    body = JSON.parse(new TextDecoder().decode(await readBody(req, 3 * MAX_FEED, 'That calendar is too big.')));
  } catch (e) {
    throw e instanceof ApiError ? e : bad();
  }
  const { token, ics, replace } = body ?? {};
  if (typeof token !== 'string' || !TOKEN.test(token) || typeof ics !== 'string' || !isCalendar(ics)) throw bad();
  const plain = utf8(ics);
  if (plain.length > MAX_FEED) throw new ApiError('too_large', 'That calendar is too big.');

  const hash = await linkHash(token);
  const found = await s.rest(`/calendar_feeds?select=token_hash&user_id=eq.${s.userId}`);
  if (!found.ok) await expectOk(found);
  const current = ((await found.json()) as { token_hash: string }[])[0];
  if (replace !== true) {
    if (!current) throw new ApiError('not_found', 'The calendar link is turned off.');
    if (current.token_hash !== hash) throw new ApiError('conflict', 'The calendar link was changed on another device.');
  }
  const data = toBase64(await lock(await linkKey(token), hash, plain));
  const r = await s.rest('/calendar_feeds?on_conflict=user_id', {
    method: 'POST',
    headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
    json: { user_id: s.userId, token_hash: hash, data, updated_at: new Date().toISOString() },
  });
  if (r.status === 409) {
    await r.body?.cancel();
    throw new ApiError('conflict', 'That link is already in use. Make a new one.');
  }
  await expectOk(r);
  return new Response(null, { status: 204 });
}

/** DELETE /api/calendar-feed: the link stops working. */
export async function deleteFeed(s: Session): Promise<Response> {
  await expectOk(await s.rest(`/calendar_feeds?user_id=eq.${s.userId}`, { method: 'DELETE' }));
  return new Response(null, { status: 204 });
}

/** GET /cal/<link>.ics, asked by calendar apps with no sign-in. */
export async function serveFeed(req: Request, cfg: Config): Promise<Response> {
  const nothing = () => new Response('Nothing here.', { status: 404, headers: { 'cache-control': 'no-store' } });
  const m = /^\/cal\/([A-Za-z0-9_-]{43})\.ics$/.exec(new URL(req.url).pathname);
  if (!m || (req.method !== 'GET' && req.method !== 'HEAD')) return nothing();
  const token = m[1];
  const hash = await linkHash(token);
  let r: Response;
  try {
    r = await fetch(cfg.restUrl + '/rpc/calendar_feed', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ hash }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new ApiError('unavailable', 'Station can’t reach its database right now.');
  }
  if (!r.ok) await expectOk(r);
  const data: string | null = await r.json();
  if (!data) return nothing();
  let text: string;
  try {
    text = new TextDecoder().decode(await unlock(await linkKey(token), hash, fromBase64(data)));
  } catch {
    return nothing();
  }
  return new Response(req.method === 'HEAD' ? null : text, {
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'cache-control': 'no-store, private',
      'x-robots-tag': 'noindex',
      'content-disposition': 'inline; filename="station.ics"',
    },
  });
}

/* ---------- reading a shared calendar ---------- */

const SITES = 'Station can read shared calendar links from iCloud, Google Calendar and Outlook.';
function allowed(raw: string, base?: URL): URL {
  let u: URL;
  try {
    u = new URL(raw.trim().replace(/^webcal:\/\//i, 'https://'), base);
  } catch {
    throw new ApiError('bad_request', SITES);
  }
  const host = u.hostname.toLowerCase();
  const site = /^p\d+-caldav\.icloud\.com$/.test(host) ||
    ['calendar.google.com', 'outlook.office365.com', 'outlook.live.com'].includes(host);
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !site) throw new ApiError('bad_request', SITES);
  return u;
}

/** Fetches a shared calendar link, following redirects only to the same calendar sites. */
export async function fetchCalendar(raw: string, f: typeof fetch = fetch): Promise<string> {
  let u = allowed(String(raw ?? ''));
  for (let hop = 0; hop < 4; hop++) {
    let r: Response;
    try {
      r = await f(u.href, {
        redirect: 'manual',
        headers: { accept: 'text/calendar, */*;q=0.5' },
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new ApiError('unavailable', 'That calendar didn’t answer. Try again later.');
    }
    const next = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && next) {
      await r.body?.cancel();
      u = allowed(next, u);
      continue;
    }
    if ([401, 403, 404, 410].includes(r.status)) {
      await r.body?.cancel();
      throw new ApiError('not_found', 'That calendar link doesn’t work. It may no longer be shared publicly.');
    }
    if (!r.ok) {
      await r.body?.cancel();
      throw new ApiError('unavailable', 'That calendar didn’t answer. Try again later.');
    }
    const text = new TextDecoder().decode(await readBody(r, MAX_IMPORT, 'That calendar is too big to show.'));
    if (!isCalendar(text)) throw new ApiError('bad_request', 'That link didn’t give a calendar.');
    return text;
  }
  throw new ApiError('bad_request', 'That calendar link keeps redirecting.');
}

/** GET /api/calendar-import?url=… */
export async function importCalendar(_s: Session, url: URL): Promise<Response> {
  const text = await fetchCalendar(url.searchParams.get('url') ?? '');
  return new Response(text, { headers: { 'content-type': 'text/calendar; charset=utf-8' } });
}
