/** GET and POST /api/records: the sync.  Encrypts on the way in, decrypts on the way out. */
import { fromBase64, open, rowId, seal, toBase64 } from './crypto.ts';
import { ApiError, expectOk, readBody, type Session } from './supabase.ts';

const MAX_RECORD = 4 * 1024 * 1024;
const MAX_BATCH = 200;
const MAX_BODY = 24 * 1024 * 1024;
const CLOCK_SLACK = 5 * 60_000;
/** A row can finish saving slightly after a later one, so each sync looks back a little. */
const OVERLAP = 5000;
const START = '1970-01-01T00:00:00+00:00~';

interface Rec {
  col: string;
  id: string;
  updatedAt: number;
}
const aad = (s: Session, id: string) => `${s.userId}|${id}`;

export async function getRecords(s: Session, url: URL): Promise<Response> {
  const cursor = url.searchParams.get('cursor') || START;
  const m = /^(\d{4}-\d\d-\d\dT[\d:.]+(?:\+00:00|Z))~([\w-]{0,64})$/.exec(cursor);
  if (!m || Number.isNaN(Date.parse(m[1]))) throw new ApiError('bad_request', 'Unknown sync position.');
  let [, at, id] = m;
  if (url.searchParams.get('fresh') && cursor !== START) {
    at = new Date(Date.parse(at) - OVERLAP).toISOString();
    id = '';
  }
  const res = await s.rest('/rpc/records_page', { method: 'POST', json: { after_at: at, after_id: id } });
  if (!res.ok) await expectOk(res);
  const rows: { id: string; data: string; synced_at: string; more: boolean }[] = await res.json();

  const records: unknown[] = [];
  const unreadable: string[] = [];
  for (const row of rows) {
    try {
      const plain = await open(s.key, aad(s, row.id), fromBase64(row.data));
      records.push(JSON.parse(new TextDecoder().decode(plain)));
    } catch {
      unreadable.push(row.id);
    }
  }
  const last = rows.at(-1);
  return Response.json({
    records,
    unreadable,
    cursor: last ? `${last.synced_at}~${last.id}` : cursor,
    more: last?.more ?? false,
  });
}

const isName = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 500;

export async function postRecords(s: Session, req: Request): Promise<Response> {
  const bad = () => new ApiError('bad_request', 'That isn’t something Station can save.');
  let list: unknown;
  try {
    const body = await readBody(req, MAX_BODY, 'Too much at once.');
    list = JSON.parse(new TextDecoder().decode(body))?.records;
  } catch (e) {
    throw e instanceof ApiError ? e : bad();
  }
  if (!Array.isArray(list) || list.length > MAX_BATCH) throw bad();

  const limit = Date.now() + CLOCK_SLACK;
  const rows = new Map<string, { user_id: string; id: string; data: string; updated_at: number }>();
  const saved: Rec[] = [];
  const rejected: { col: unknown; id: unknown; reason: 'too_large' | 'bad_request' }[] = [];
  for (const r of list as (Rec | null)[]) {
    if (!r || !isName(r.col) || !isName(r.id) || !Number.isFinite(r.updatedAt) || r.updatedAt < 0) {
      rejected.push({ col: r?.col ?? null, id: r?.id ?? null, reason: 'bad_request' });
      continue;
    }
    const plain = new TextEncoder().encode(JSON.stringify(r));
    if (plain.length > MAX_RECORD) {
      rejected.push({ col: r.col, id: r.id, reason: 'too_large' });
      continue;
    }
    // A device whose clock runs ahead would otherwise win every conflict until the real time catches up.
    const updatedAt = Math.min(Math.floor(r.updatedAt), limit);
    const body = updatedAt === r.updatedAt ? plain : new TextEncoder().encode(JSON.stringify({ ...r, updatedAt }));
    const id = await rowId(s.key, r.col, r.id);
    saved.push({ col: r.col, id: r.id, updatedAt });
    const twin = rows.get(id);
    if (twin && twin.updated_at > updatedAt) continue;
    const data = toBase64(await seal(s.key, aad(s, id), body));
    rows.set(id, { user_id: s.userId, id, data, updated_at: updatedAt });
  }
  if (rows.size) {
    await expectOk(
      await s.rest('/records?on_conflict=user_id,id', {
        method: 'POST',
        headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
        json: [...rows.values()],
      }),
    );
  }
  return Response.json({ saved, rejected });
}
