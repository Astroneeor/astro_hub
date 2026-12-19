/** /v1: the same answers as /mcp, as plain web requests for scripts and shortcuts. */
import { readArgs } from './args.ts';
import { cleanJson } from './clean.ts';
import type { Config } from './config.ts';
import { type Access, openAccess } from './connections.ts';
import { act, ACTIONS } from './edits.ts';
import { type Library, loadLibrary } from './library.ts';
import { ApiError, readBody } from './supabase.ts';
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

const json = (x: unknown, status = 200) =>
  new Response(cleanJson(x), { status, headers: { 'content-type': 'application/json' } });

/** Adding and editing: the action, and where the id in the address goes. */
interface Edit {
  method: 'POST' | 'PATCH';
  name: string;
  path: RegExp;
  action: string;
  id?: string;
}
const EDITS: Edit[] = [
  { method: 'POST', name: '/projects', path: /^\/projects$/, action: 'add_project' },
  { method: 'PATCH', name: '/projects/:id', path: /^\/projects\/([^/]+)$/, action: 'update_project', id: 'project' },
  { method: 'POST', name: '/tasks', path: /^\/tasks$/, action: 'add_tasks' },
  { method: 'PATCH', name: '/tasks/:id', path: /^\/tasks\/([^/]+)$/, action: 'update_task', id: 'task' },
  {
    method: 'POST',
    name: '/tasks/:id/complete',
    path: /^\/tasks\/([^/]+)\/complete$/,
    action: 'complete_task',
    id: 'task',
  },
  { method: 'POST', name: '/notes', path: /^\/notes$/, action: 'add_note' },
  { method: 'POST', name: '/notes/:id/append', path: /^\/notes\/([^/]+)\/append$/, action: 'append_note', id: 'id' },
];

function idIn(path: RegExp, from: string): string {
  try {
    return decodeURIComponent(path.exec(from)![1] ?? '');
  } catch {
    throw new ApiError('bad_request', 'That address isn’t written correctly.');
  }
}

async function runEdit(e: Edit, access: Access, req: Request, path: string): Promise<Response> {
  const text = new TextDecoder().decode(await readBody(req, 256 * 1024, 'That’s too much at once.'));
  let body;
  try {
    body = text.trim() ? JSON.parse(text) : {};
  } catch {
    throw new ApiError('bad_request', 'Send the fields as JSON.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError('bad_request', 'Send the fields as JSON.');
  }
  const action = ACTIONS.find((a) => a.name === e.action)!;
  if (e.action === 'add_tasks' && !('tasks' in body)) body = { tasks: [body] }; // one task, on its own
  if (e.id) body = { ...body, [e.id]: idIn(e.path, path) };
  const given = readArgs(e.name, action.args, action.required, body);
  return json(await act(access, action, given), action.name.startsWith('add_') ? 201 : 200);
}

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
    const edits = EDITS.filter((e) => e.path.test(path));
    const edit = edits.find((e) => e.method === req.method);
    if (!route && !edits.length) throw new ApiError('not_found', 'Nothing here.');
    name = `${req.method === 'GET' || edit ? req.method + ' ' : ''}${(edit ?? route ?? edits[0]).name}`;
    if (edit) {
      if (url.search) throw new ApiError('bad_request', 'Send the fields as JSON, not in the address.');
      res = await runEdit(edit, access, req, path);
    } else if (!route || req.method !== 'GET') {
      const allow = [...(route ? ['GET'] : []), ...edits.map((e) => e.method)].join(', ');
      res = Response.json({ error: `This takes ${allow}.`, code: 'bad_request' }, { status: 405, headers: { allow } });
    } else {
      if ([...url.searchParams.keys()].some((k) => !route.allowed.includes(k))) {
        throw new ApiError(
          'bad_request',
          route.allowed.length ? `This only takes: ${route.allowed.join(', ')}.` : 'This takes no options.',
        );
      }
      const id = idIn(route.path, path);
      res = json(route.run(await loadLibrary(access), Object.fromEntries(url.searchParams), id));
    }
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    res = refusal(e);
  }
  res.headers.set('cache-control', 'no-store');
  console.log(`v1 ${name} ${res.status} ${Date.now() - started}ms`);
  return res;
}
