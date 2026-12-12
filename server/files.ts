/** /api/files, /api/usage and /api/account: attachments, encrypted whole, and what is needed to remove an account. */
import { open, rowId, seal } from './crypto.ts';
import { ApiError, expectOk, readBody, type Session } from './supabase.ts';

const MAX_FILE = 25 * 1024 * 1024;
const MAX_TOTAL = 1024 * 1024 * 1024;
const notFound = () => new ApiError('not_found', 'That file isn’t here.');

/** Each file is held in memory while it is encrypted, so only a few go through at a time. */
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

async function used(s: Session): Promise<number> {
  const r = await s.rest('/rpc/file_bytes', { method: 'POST', json: {} });
  if (!r.ok) await expectOk(r);
  return await r.json();
}

export const usage = async (s: Session) => Response.json({ fileBytes: await used(s) });

export async function handleFile(s: Session, req: Request, fileId: string): Promise<Response> {
  if (!/^[\w-]{6,64}$/.test(fileId)) throw notFound();
  const name = `${s.userId}/${await rowId(s.key, 'file', fileId)}`;
  const aad = `${s.userId}|file|${fileId}`;

  if (req.method === 'PUT') {
    return await oneOfAFew(async () => {
      const plain = await readBody(req, MAX_FILE, 'Files can be up to 25 MB.');
      if (await used(s) + plain.length > MAX_TOTAL) {
        throw new ApiError('quota', 'Your file space (1 GB) is full. Delete some files first.');
      }
      await expectOk(
        await s.storage(`/object/files/${name}`, {
          method: 'POST',
          headers: { 'content-type': 'application/octet-stream', 'x-upsert': 'true' },
          body: await seal(s.key, aad, plain),
        }),
      );
      return new Response(null, { status: 204 });
    });
  }
  if (req.method === 'DELETE') {
    await removeAll(s, [name]);
    return new Response(null, { status: 204 });
  }
  return await oneOfAFew(async () => {
    const r = await s.storage(`/object/authenticated/files/${name}`);
    if (!r.ok) {
      await r.body?.cancel();
      throw notFound();
    }
    const plain = await open(s.key, aad, new Uint8Array(await r.arrayBuffer()));
    // Never shown directly: the app opens it, so a file can't act as a Station page.
    const headers = { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment' };
    return new Response(plain, { headers });
  });
}

const removeAll = async (s: Session, prefixes: string[]) =>
  await expectOk(await s.storage('/object/files', { method: 'DELETE', json: { prefixes } }));

/** Files first: if that fails the account stays, so nothing is left behind without an owner. */
export async function deleteAccount(s: Session): Promise<Response> {
  for (;;) {
    const r = await s.storage('/object/list/files', { method: 'POST', json: { prefix: s.userId, limit: 500 } });
    if (!r.ok) await expectOk(r);
    const found: { name: string }[] = await r.json();
    if (!found.length) break;
    await removeAll(s, found.map((f) => `${s.userId}/${f.name}`));
  }
  await expectOk(await s.rest('/rpc/delete_account', { method: 'POST', json: {} }));
  return new Response(null, { status: 204 });
}
