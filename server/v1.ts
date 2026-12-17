/** /v1: the same answers as /mcp, as plain web requests for scripts and shortcuts.  Read-only. */
import type { Config } from './config.ts';
import { openAccess } from './connections.ts';
import { type Library, loadLibrary } from './library.ts';
import { ApiError } from './supabase.ts';
import { getNote, getProject, listNotes, listProjects, listTasks, overview, search } from './views.ts';

type Query = Record<string, string>;
interface Route {
  name: string;
  path: RegExp;
  allowed: string[];
  run(l: Library, q: Query, id: string): unknown;
}
const PAGE = ['limit', 'cursor'];
const ROUTES: Route[] = [
  { name: '/overview', path: /^\/overview$/, allowed: [], run: (l) => overview(l) },
  { name: '/projects', path: /^\/projects$/, allowed: ['status', ...PAGE], run: (l, q) => listProjects(l, q) },
  { name: '/projects/:id', path: /^\/projects\/([^/]+)$/, allowed: [], run: (l, _q, id) => getProject(l, id) },
  {
    name: '/tasks',
    path: /^\/tasks$/,
    allowed: ['project', 'status', 'due_before', 'planned', ...PAGE],
    run: (l, q) => listTasks(l, q),
  },
  { name: '/notes', path: /^\/notes$/, allowed: ['project', 'type', ...PAGE], run: (l, q) => listNotes(l, q) },
  { name: '/notes/:id', path: /^\/notes\/([^/]+)$/, allowed: [], run: (l, _q, id) => getNote(l, id) },
  {
    name: '/search',
    path: /^\/search$/,
    allowed: ['q', ...PAGE],
    run: (l, q) => search(l, { ...q, q: q.q ?? '' }),
  },
];

/** A refusal, with the headers that tell a program what to do about it. */
export function refusal(e: ApiError): Response {
  const res = e.toResponse();
  if (e.code === 'signed_out') res.headers.set('www-authenticate', 'Bearer realm="Station"');
  if (e.code === 'slow_down') res.headers.set('retry-after', '60');
  return res;
}

export async function handleV1(req: Request, cfg: Config): Promise<Response> {
  const started = Date.now();
  let name = '?'; // the kind of request only: addresses can hold a project's name or search words
  let res: Response;
  try {
    if (!cfg.assistantUsers.length) throw new ApiError('not_found', 'Nothing here.');
    const access = await openAccess(req, cfg);
    const url = new URL(req.url);
    const path = url.pathname.slice('/v1'.length);
    const route = ROUTES.find((r) => r.path.test(path));
    if (!route) throw new ApiError('not_found', 'Nothing here.');
    name = route.name;
    if (req.method !== 'GET') {
      res = Response.json({ error: 'This is read-only. Use GET.', code: 'bad_request' }, {
        status: 405,
        headers: { allow: 'GET' },
      });
    } else {
      const unknown = [...url.searchParams.keys()].some((k) => !route.allowed.includes(k));
      if (unknown) {
        throw new ApiError(
          'bad_request',
          route.allowed.length ? `This only takes: ${route.allowed.join(', ')}.` : 'This takes no options.',
        );
      }
      let id = '';
      try {
        id = decodeURIComponent(route.path.exec(path)![1] ?? '');
      } catch {
        throw new ApiError('bad_request', 'That address isn’t written correctly.');
      }
      res = Response.json(route.run(await loadLibrary(access), Object.fromEntries(url.searchParams), id));
    }
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    res = refusal(e);
  }
  res.headers.set('cache-control', 'no-store');
  console.log(`v1 ${name} ${res.status} ${Date.now() - started}ms`);
  return res;
}
