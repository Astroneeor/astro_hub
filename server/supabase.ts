/** Calls to PostgREST and Storage, always with the signed-in person's own token. */
import type { Config } from './config.ts';
import { newUserKey, unwrapUserKey, type UserKey, wrapUserKey } from './crypto.ts';

export type ErrorCode =
  | 'signed_out'
  | 'too_large'
  | 'quota'
  | 'bad_request'
  | 'not_found'
  | 'forbidden'
  | 'conflict'
  | 'slow_down'
  | 'unavailable';

const STATUS: Record<ErrorCode, number> = {
  signed_out: 401,
  too_large: 413,
  quota: 413,
  bad_request: 400,
  not_found: 404,
  forbidden: 403,
  conflict: 409,
  slow_down: 429,
  unavailable: 503,
};

/** An answer for the app.  `message` is shown to people, so it never includes anything internal. */
export class ApiError extends Error {
  constructor(readonly code: ErrorCode, message: string) {
    super(message);
  }
  toResponse(): Response {
    return Response.json({ error: this.message, code: this.code }, {
      status: STATUS[this.code],
      headers: { 'cache-control': 'no-store' },
    });
  }
}
const signedOut = () => new ApiError('signed_out', 'Your sign-in has expired. Sign in again.');
const unavailable = () => new ApiError('unavailable', 'Station can’t reach its database right now.');

export interface Session {
  userId: string;
  key: UserKey;
  rest(path: string, init?: RequestInit & { json?: unknown }): Promise<Response>;
  storage(path: string, init?: RequestInit & { json?: unknown }): Promise<Response>;
}

/** The account a token claims to be.  Not proof: every use is followed by a call that checks the token. */
function claimedUser(token: string): string | null {
  try {
    const part = token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
    const sub = JSON.parse(atob(part)).sub;
    return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(sub) ? sub : null;
  } catch {
    return null;
  }
}

async function upstream(base: string, token: string, path: string, init: RequestInit & { json?: unknown } = {}) {
  const { json, ...rest } = init;
  const headers = new Headers(rest.headers);
  headers.set('authorization', `Bearer ${token}`);
  if (json !== undefined) {
    headers.set('content-type', 'application/json');
    rest.body = JSON.stringify(json);
  }
  let res: Response;
  try {
    res = await fetch(base + path, { ...rest, headers, signal: AbortSignal.timeout(60_000) });
  } catch {
    throw unavailable();
  }
  if (res.status === 401 || res.status >= 500) {
    await res.body?.cancel();
    throw res.status === 401 ? signedOut() : unavailable();
  }
  return res;
}

/**
 * Checks the sign-in and opens the account's key, making one on first use.  Reading the key goes through PostgREST,
 * which verifies the token, so nothing after this runs on an unproven identity.
 */
export async function openSession(req: Request, cfg: Config): Promise<Session> {
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  const userId = token && claimedUser(token);
  if (!token || !userId) throw signedOut();
  const rest: Session['rest'] = (path, init) => upstream(cfg.restUrl, token, path, init);
  const storage: Session['storage'] = (path, init) => upstream(cfg.storageUrl, token, path, init);

  const find = async () => {
    const r = await rest(`/user_keys?select=wrapped,key_version&user_id=eq.${userId}`);
    if (!r.ok) {
      await r.body?.cancel();
      throw unavailable();
    }
    return (await r.json())[0] as { wrapped: string; key_version: number } | undefined;
  };
  let row = await find();
  if (!row) {
    // Two devices may do this at once: the first key stored is kept, and both read it back.
    const made = await wrapUserKey(newUserKey(), userId, cfg);
    const r = await rest('/user_keys?on_conflict=user_id', {
      method: 'POST',
      headers: { prefer: 'resolution=ignore-duplicates,return=minimal' },
      json: { user_id: userId, wrapped: made.wrapped, key_version: made.keyVersion },
    });
    await r.body?.cancel();
    if (r.status === 409) throw signedOut(); // the account was deleted but its token hasn't run out yet
    row = await find();
    if (!row) throw unavailable();
  }
  return { userId, key: await unwrapUserKey(row.wrapped, row.key_version, userId, cfg), rest, storage };
}

export async function expectOk(res: Response): Promise<void> {
  await res.body?.cancel();
  if (!res.ok) throw unavailable();
}

/** Reads a request or response body, giving up as soon as it passes the limit. */
export async function readBody(
  req: Request | Response,
  max: number,
  tooLarge: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const fail = () => new ApiError('too_large', tooLarge);
  if (Number(req.headers.get('content-length') ?? 0) > max) throw fail();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const c of req.body ?? []) {
    size += c.length;
    if (size > max) throw fail();
    chunks.push(c);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
