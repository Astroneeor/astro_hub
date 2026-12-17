/**
 * The records an access key may see.
 *
 * Section names are encrypted, so finding "the tasks" means opening every record.  What a key may see is therefore kept
 * in memory for a few minutes and topped up from the last position on each request.  `sectionOf` is the one place that
 * decides what a record belongs to; anything else is dropped here, before any answer is put together.
 */
import { fromBase64, open } from './crypto.ts';
import type { Access, Section } from './connections.ts';

// deno-lint-ignore no-explicit-any
export type Rec = Record<string, any> & { col: string; id: string; updatedAt: number };
export interface Library {
  sections: Set<Section>;
  tz: string;
  projects: Rec[];
  tasks: Rec[];
  notes: Rec[];
}

const KEEP = 5 * 60_000;
const MAX_BYTES = 64 * 1024 * 1024;
/** A row can finish saving slightly after a later one, so each refresh looks back a little (as server/records.ts does). */
const OVERLAP = 5000;

/** The section a record belongs to, or null for everything a key can't be given. */
export function sectionOf(rec: Rec): Section | null {
  if (rec.col === 'projects') return 'projects';
  if (rec.col === 'tasks') return 'tasks';
  if (rec.col !== 'notes') return null;
  // Notes from the Islam page belong to that section, which can't be shared yet.
  if (rec.area === 'islam') return null;
  return rec.type === 'Journal' ? 'journal' : 'notes';
}

interface Kept {
  userId: string;
  recs: Map<string, { rec: Rec; size: number }>;
  bytes: number;
  tz: string;
  at: string;
  id: string;
  used: number;
  turn: Promise<unknown>;
}
const kept = new Map<string, Kept>();
let timer: ReturnType<typeof setTimeout> | undefined;

function tidy() {
  const now = Date.now();
  for (const [id, k] of kept) if (now - k.used >= KEEP) kept.delete(id);
  const byAge = [...kept].sort((a, b) => a[1].used - b[1].used);
  let total = byAge.reduce((n, [, k]) => n + k.bytes, 0);
  for (const [id, k] of byAge) {
    if (total <= MAX_BYTES) break;
    kept.delete(id);
    total -= k.bytes;
  }
  clearTimeout(timer);
  timer = kept.size ? setTimeout(tidy, KEEP) : undefined;
  if (timer !== undefined) Deno.unrefTimer(timer);
}

/** Drops what is in memory for a connection that was turned off. */
export function forget(userId: string, connectionId: string): void {
  if (kept.get(connectionId)?.userId === userId) kept.delete(connectionId);
}

/** First loads hold whole pages in memory, so only a few run at a time. */
let free = 3;
const waiting: (() => void)[] = [];
async function oneOfAFew<T>(work: () => Promise<T>): Promise<T> {
  if (free > 0) free--;
  else await new Promise<void>((go) => waiting.push(go));
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else free++;
  }
}

async function update(a: Access, k: Kept): Promise<void> {
  let at = k.at;
  let id = k.id;
  if (k.id) {
    at = new Date(Date.parse(at) - OVERLAP).toISOString();
    id = '';
  }
  for (;;) {
    const rows = await a.page(at, id);
    for (const row of rows) {
      const old = k.recs.get(row.id);
      if (old) {
        k.bytes -= old.size;
        k.recs.delete(row.id);
      }
      let rec: Rec;
      let size: number;
      try {
        const plain = await open(a.key, `${a.userId}|${row.id}`, fromBase64(row.data));
        size = plain.length * 2 + 200;
        rec = JSON.parse(new TextDecoder().decode(plain));
      } catch {
        continue; // the app tells its owner about items that can't be opened
      }
      if (rec.col === 'singles' && rec.id === 'settings') k.tz = typeof rec.tz === 'string' ? rec.tz : '';
      const section = sectionOf(rec);
      if (rec.deleted || !section || !a.sections.has(section)) continue;
      k.recs.set(row.id, { rec, size });
      k.bytes += size;
    }
    const last = rows.at(-1);
    if (last) ({ synced_at: k.at, id: k.id } = last);
    if (!last?.more) return;
    at = k.at;
    id = k.id;
  }
}

export async function loadLibrary(a: Access): Promise<Library> {
  let k = kept.get(a.id);
  if (!k || Date.now() - k.used >= KEEP) {
    k = {
      userId: a.userId,
      recs: new Map(),
      bytes: 0,
      tz: '',
      at: '1970-01-01T00:00:00+00:00',
      id: '',
      used: Date.now(),
      turn: Promise.resolve(),
    };
    kept.set(a.id, k);
  }
  const mine = k;
  // One at a time per connection: two requests at once would otherwise both work on the same copy.
  const run = mine.turn.then(() => mine.id ? update(a, mine) : oneOfAFew(() => update(a, mine)));
  mine.turn = run.catch(() => {});
  try {
    await run;
  } catch (e) {
    if (kept.get(a.id) === mine) kept.delete(a.id);
    throw e;
  }
  mine.used = Date.now();
  const all = [...mine.recs.values()].map((x) => x.rec);
  const of = (col: string) => all.filter((r) => r.col === col && !r.archived);
  const lib = { sections: a.sections, tz: mine.tz, projects: of('projects'), tasks: of('tasks'), notes: of('notes') };
  tidy();
  return lib;
}
