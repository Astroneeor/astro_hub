/**
 * Access keys for assistants and scripts.
 *
 * A signed-in person makes, lists and turns off keys through /api/connections.  /v1 and /mcp then accept the key and
 * nothing else.  The database keeps only a hash of it; its name and sections are locked with the account's own key.
 */
import type { Config } from './config.ts';
import { fromBase64, lock, toBase64, unlock, unwrapUserKey, type UserKey } from './crypto.ts';
import { forget } from './library.ts';
import { ApiError, expectOk, readBody, type Session } from './supabase.ts';

export const SECTIONS = ['projects', 'tasks', 'notes', 'journal'] as const;
export type Section = typeof SECTIONS[number];

export interface Row {
  id: string;
  data: string;
  synced_at: string;
  more: boolean;
}
/** An encrypted item to save.  `was`: the edit time of the version it replaces, or null for something new. */
export interface Saved {
  id: string;
  data: string;
  updated_at: number;
  was: number | null;
}
/** What a checked key opens. */
export interface Access {
  id: string;
  userId: string;
  key: UserKey;
  name: string;
  sections: Set<Section>;
  write: boolean;
  save(items: Saved[]): Promise<void>;
  page(afterAt: string, afterId: string): Promise<Row[]>;
}

const KEY = /^stn_[\w-]{43}$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const MINUTE = 60_000;
const PER_MINUTE = 60;
const BAD_PER_MINUTE = 20;
const COLUMNS = 'id,sealed,created_at,last_used_at,expires_at';

export const assistantsOn = (cfg: Config, userId: string) =>
  cfg.assistantUsers.includes('all') || cfg.assistantUsers.includes(userId);

const utf8 = (s: string) => new TextEncoder().encode(s);
const aad = (userId: string, id: string) => `connection|${userId}|${id}`;
async function hashOf(key: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(key)));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}

interface Sealed {
  name: string;
  sections: Section[];
  /** Only decides what is offered.  The database has its own note of it, and refuses to save without that. */
  write: boolean;
}
async function unseal(key: UserKey, userId: string, id: string, sealed: string): Promise<Sealed> {
  const { name, sections, write } = JSON.parse(
    new TextDecoder().decode(await unlock(key.enc, aad(userId, id), fromBase64(sealed))),
  );
  return { name, sections: SECTIONS.filter((s) => sections.includes(s)), write: write === true };
}

/* ---------- making, listing and turning off (signed in) ---------- */

interface Stored {
  id: string;
  sealed: string;
  created_at: string;
  last_used_at: string | null;
  expires_at: string | null;
}
const show = async (s: Session, r: Stored) => ({
  id: r.id,
  ...await unseal(s.key, s.userId, r.id, r.sealed),
  createdAt: r.created_at,
  lastUsedAt: r.last_used_at,
  expiresAt: r.expires_at,
});
function needOn(s: Session, cfg: Config) {
  if (!assistantsOn(cfg, s.userId)) throw new ApiError('not_found', 'Nothing here.');
}

export async function listConnections(s: Session, cfg: Config): Promise<Response> {
  if (!assistantsOn(cfg, s.userId)) return Response.json({ on: false, connections: [] });
  const r = await s.rest(`/connections?select=${COLUMNS}&user_id=eq.${s.userId}&order=created_at.desc`);
  if (!r.ok) await expectOk(r);
  const rows: Stored[] = await r.json();
  return Response.json({ on: true, connections: await Promise.all(rows.map((row) => show(s, row))) });
}

export async function makeConnection(s: Session, req: Request, cfg: Config): Promise<Response> {
  needOn(s, cfg);
  const bad = () => new ApiError('bad_request', 'Give it a name and pick at least one thing to share.');
  let body: { name?: unknown; sections?: unknown; days?: unknown; write?: unknown };
  try {
    body = JSON.parse(new TextDecoder().decode(await readBody(req, 8 * 1024, 'That’s too long.'))) ?? {};
  } catch (e) {
    throw e instanceof ApiError ? e : bad();
  }
  const name = typeof body.name === 'string' ? body.name.replace(/\s+/g, ' ').trim() : '';
  const picked: unknown[] = Array.isArray(body.sections) ? body.sections : [];
  if (!name || name.length > 60 || !picked.length) throw bad();
  if (picked.some((p) => !(SECTIONS as readonly unknown[]).includes(p))) throw bad();
  const { days, write = false } = body;
  if (typeof write !== 'boolean') throw bad();
  if (write && days === undefined) throw new ApiError('bad_request', 'A key that can edit needs an end date.');
  if (days !== undefined && !(Number.isInteger(days) && (days as number) >= 1 && (days as number) <= 365)) throw bad();

  const id = crypto.randomUUID();
  const random = toBase64(crypto.getRandomValues(new Uint8Array(32)));
  const key = 'stn_' + random.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  const inside: Sealed = { name, sections: SECTIONS.filter((x) => picked.includes(x)), write };
  const r = await s.rest(`/connections?select=${COLUMNS}`, {
    method: 'POST',
    headers: { prefer: 'return=representation' },
    json: {
      id,
      user_id: s.userId,
      token_hash: await hashOf(key),
      sealed: toBase64(await lock(s.key.enc, aad(s.userId, id), utf8(JSON.stringify(inside)))),
      can_write: write,
      expires_at: days ? new Date(Date.now() + (days as number) * 86_400_000).toISOString() : null,
    },
  });
  if (r.status === 409) {
    await r.body?.cancel();
    throw new ApiError('conflict', 'You already have 10 connections. Turn one off first.');
  }
  if (!r.ok) await expectOk(r);
  return Response.json({ ...await show(s, (await r.json())[0]), key }, { status: 201 });
}

export async function endConnection(s: Session, id: string, cfg: Config): Promise<Response> {
  needOn(s, cfg);
  if (!UUID.test(id)) throw new ApiError('not_found', 'That connection isn’t here.');
  await expectOk(await s.rest(`/connections?id=eq.${id}&user_id=eq.${s.userId}`, { method: 'DELETE' }));
  forget(s.userId, id);
  return new Response(null, { status: 204 });
}

/* ---------- checking a key ---------- */

/** When each working key was used, and when each address sent one that doesn't work, over the last minute. */
const used = new Map<string, number[]>();
const failed = new Map<string, number[]>();
function recent(map: Map<string, number[]>, name: string): number[] {
  const now = Date.now();
  if (map.size > 5000) {
    for (const [k, times] of map) if (now - times[times.length - 1] > MINUTE) map.delete(k);
  }
  return (map.get(name) ?? []).filter((t) => now - t < MINUTE);
}

const refused = () => new ApiError('signed_out', 'This access key doesn’t work. It may be turned off or expired.');
const slow = () => new ApiError('slow_down', 'Too many requests. Wait a minute and try again.');

/** Checks the key on a request.  Every request does this, so turning a key off works at once. */
export async function openAccess(req: Request, cfg: Config): Promise<Access> {
  const key = /^(?:Bearer +)?(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1] ?? '';
  if (!KEY.test(key)) throw refused();
  const hash = await hashOf(key);
  const from = req.headers.get('cf-connecting-ip') ?? 'unknown';
  const misses = recent(failed, from);
  // Many people can share one address (a cloud assistant's), so someone's bad keys don't stop a key that was working.
  if (misses.length >= BAD_PER_MINUTE && !used.has(hash)) throw slow();

  const rpc = async (name: string, json: unknown) => {
    let r: Response;
    try {
      r = await fetch(`${cfg.restUrl}/rpc/${name}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(json),
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      throw new ApiError('unavailable', 'Station can’t reach its database right now.');
    }
    if (r.status === 409 || r.status === 403) {
      await r.body?.cancel();
      throw r.status === 409
        ? new ApiError('conflict', 'That was changed at the same moment. Try again.')
        : new ApiError('forbidden', 'This connection can only read.');
    }
    if (!r.ok) await expectOk(r);
    if (r.status === 204) return;
    return await r.json();
  };
  const [row] = await rpc('connection_open', { hash }) as {
    id: string;
    user_id: string;
    sealed: string;
    wrapped: string;
    key_version: number;
  }[];
  if (!row || !assistantsOn(cfg, row.user_id)) {
    used.delete(hash);
    failed.set(from, [...recent(failed, from), Date.now()]);
    throw refused();
  }
  const times = recent(used, hash);
  if (times.length >= PER_MINUTE) throw slow();
  used.set(hash, [...times, Date.now()]);

  const userKey = await unwrapUserKey(row.wrapped, row.key_version, row.user_id, cfg);
  const { name, sections, write } = await unseal(userKey, row.user_id, row.id, row.sealed);
  return {
    id: row.id,
    userId: row.user_id,
    key: userKey,
    name,
    sections: new Set(sections),
    write,
    save: (items) => rpc('connection_save', { hash, items }),
    page: (after_at, after_id) => rpc('connection_records', { hash, after_at, after_id }),
  };
}
