import { deleteFeed, importCalendar, putFeed } from './calendar.ts';
import type { Config } from './config.ts';
import { endConnection, listConnections, makeConnection } from './connections.ts';
import { sendFeedback } from './feedback.ts';
import { deleteAccount, handleFile, usage } from './files.ts';
import { getRecords, postRecords } from './records.ts';
import { ApiError, openSession } from './supabase.ts';

export async function handleApi(req: Request, cfg: Config): Promise<Response> {
  try {
    const url = new URL(req.url);
    const path = url.pathname.slice('/api'.length);
    const route = `${req.method} ${path.replace(/^\/(files|connections)\/[^/]+$/, '/$1/:id')}`;
    const run = {
      'GET /records': (s) => getRecords(s, url),
      'POST /records': (s) => postRecords(s, req),
      'GET /usage': usage,
      'GET /files/:id': (s) => handleFile(s, req, path.slice(7)),
      'PUT /files/:id': (s) => handleFile(s, req, path.slice(7)),
      'DELETE /files/:id': (s) => handleFile(s, req, path.slice(7)),
      'DELETE /account': deleteAccount,
      'PUT /calendar-feed': (s) => putFeed(s, req),
      'DELETE /calendar-feed': deleteFeed,
      'GET /calendar-import': (s) => importCalendar(s, url),
      'GET /connections': (s) => listConnections(s, cfg),
      'POST /connections': (s) => makeConnection(s, req, cfg),
      'DELETE /connections/:id': (s) => endConnection(s, path.slice(13), cfg),
      'POST /feedback': (s) => sendFeedback(s, req, cfg),
    } as Record<string, (s: Awaited<ReturnType<typeof openSession>>) => Promise<Response>>;
    if (!Object.hasOwn(run, route)) throw new ApiError('not_found', 'Nothing here.');
    if (req.method !== 'GET' && req.headers.get('origin') !== cfg.publicUrl) {
      throw new ApiError('forbidden', 'This request didn’t come from Station.');
    }
    const res = await run[route](await openSession(req, cfg));
    res.headers.set('cache-control', 'no-store');
    return res;
  } catch (e) {
    if (e instanceof ApiError) return e.toResponse();
    throw e;
  }
}
