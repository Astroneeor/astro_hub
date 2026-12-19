/**
 * What an assistant or script gets back.  /v1 and /mcp both answer with these.
 *
 * Every field is listed by hand, so something new in the app stays private until it is added here.  A view only ever
 * has the records its key allows (server/library.ts); it also says which parts are missing because they aren't shared.
 */
import type { Section } from './connections.ts';
import { dayIn, describeRepeat, isDay, occurrences, repeats } from './dates.ts';
import type { Library, Rec } from './library.ts';
import { toMarkdown } from './markdown.ts';
import { ApiError } from './supabase.ts';

export interface Paging {
  limit?: number | string;
  cursor?: string;
}

export const TASK_STATUS = ['Inbox', 'Next', 'In Progress', 'Waiting', 'Done'];
export const PROJECT_STATUS = ['Planned', 'Active', 'Paused', 'Completed'];
export const NOTE_TYPES = ['Idea', 'Meeting', 'Journal', 'Reference', 'Other'];
const STALE = 7 * 86_400_000;
const NAMES: Record<Section, string> = {
  projects: 'projects',
  tasks: 'tasks',
  notes: 'notes',
  journal: 'journal notes',
};
const bad = (message: string) => new ApiError('bad_request', message);

const has = (l: Library, s: Section) => l.sections.has(s);
export function need(l: Library, ...any: Section[]) {
  if (!any.some((s) => has(l, s))) {
    throw new ApiError('forbidden', `This connection can’t see ${NAMES[any[0]]}. Its owner can share them in Station.`);
  }
}
const missing = (l: Library, ...parts: Section[]) => {
  const out = parts.filter((s) => !has(l, s));
  return out.length ? out : undefined;
};
const when = (ms: unknown) => typeof ms === 'number' && ms > 0 && ms < 8.64e15 ? new Date(ms).toISOString() : undefined;
const say = (v: unknown) => typeof v === 'string' && v.trim() ? v : undefined;
const short = (s: string, max: number) => s.length > max ? s.slice(0, max).trimEnd() + '…' : s;
export const same = (a: unknown, b: string) => String(a ?? '').trim().toLowerCase() === b.trim().toLowerCase();

/** One of the app's own choices, however it is capitalised. */
export function choice(value: string, options: string[], what: string): string {
  const found = options.find((o) => same(o, value));
  if (!found) throw bad(`Unknown ${what}. Use one of: ${options.join(', ')}.`);
  return found;
}
export function day(value: string, l: Library, now: Date, what: string): string {
  if (same(value, 'today')) return dayIn(l.tz, now);
  if (!isDay(value)) throw bad(`${what} must be a day like 2026-01-31, or "today".`);
  return value;
}
function page<T>(all: T[], { limit, cursor }: Paging): { total: number; items: T[]; next_cursor?: string } {
  const size = limit === undefined ? 50 : Number(limit);
  if (!Number.isInteger(size) || size < 1 || size > 200) throw bad('limit must be a whole number from 1 to 200.');
  if (cursor !== undefined && !/^\d{1,9}$/.test(cursor)) {
    throw bad('Unknown cursor. Use next_cursor from the last answer.');
  }
  const from = Number(cursor ?? 0);
  const next = from + size;
  return {
    total: all.length,
    items: all.slice(from, next),
    next_cursor: next < all.length ? String(next) : undefined,
  };
}

/* ---------- tasks ---------- */

export const isOpen = (t: Rec) => t.status !== 'Done';
const dates = (t: Rec) => [t.plannedDate, t.dueDate].filter(isDay).sort();
const isOverdue = (t: Rec, today: string) => isOpen(t) && !repeats(t) && dates(t).some((d) => d < today);
const RANK: Record<string, number> = { High: 0, Medium: 1, Low: 2 };
const bySoonest = (a: Rec, b: Rec) =>
  (dates(a)[0] ?? '9').localeCompare(dates(b)[0] ?? '9') || (RANK[a.priority] ?? 1) - (RANK[b.priority] ?? 1) ||
  a.id.localeCompare(b.id);

/** Whether a task still has something to do on a day.  Repeating tasks are ticked off one day at a time. */
const leftOn = (t: Rec, date: string) =>
  repeats(t)
    ? occurrences(t, date).some((first) => !(t.doneDates ?? []).includes(first))
    : isOpen(t) && (t.plannedDate === date || t.dueDate === date);

export function taskView(l: Library, t: Rec, today: string) {
  const project = t.projectId ? l.projects.find((p) => p.id === t.projectId) : undefined;
  const notes = toMarkdown(t);
  return {
    id: t.id,
    title: String(t.title ?? ''),
    status: t.status,
    priority: t.priority,
    area: say(t.area),
    project: project && { id: project.id, name: project.name },
    planned: say(t.plannedDate),
    due: say(t.dueDate),
    start: say(t.startTime),
    end: say(t.endTime),
    effort: say(t.effort),
    repeats: describeRepeat(t),
    overdue: isOverdue(t, today) || undefined,
    todays_priority: t.focusDate === today || undefined,
    completed: when(t.completedAt),
    notes: notes ? short(notes, 500) : undefined,
  };
}

export function listTasks(
  l: Library,
  q: { project?: string; status?: string; due_before?: string; planned?: string } & Paging,
  now = new Date(),
) {
  need(l, 'tasks');
  const today = dayIn(l.tz, now);
  let list = l.tasks;
  const status = q.status ?? 'open';
  const any = same(status, 'all');
  const open = same(status, 'open');
  const exact = any || open ? '' : choice(status, TASK_STATUS, 'status (or "open" or "all")');
  if (q.project !== undefined) {
    const { id } = findProject(l, q.project);
    list = list.filter((t) => t.projectId === id);
  }
  if (q.due_before !== undefined) {
    const last = day(q.due_before, l, now, 'due_before');
    list = list.filter((t) => isDay(t.dueDate) && t.dueDate <= last);
  }
  if (q.planned !== undefined) {
    const on = day(q.planned, l, now, 'planned');
    const done = (t: Rec, first: string) => (t.doneDates ?? []).includes(first);
    list = list.filter((t) => {
      if (!repeats(t)) return t.plannedDate === on;
      const firsts = occurrences(t, on);
      if (open) return firsts.some((f) => !done(t, f));
      return exact === 'Done' ? firsts.some((f) => done(t, f)) : firsts.length > 0;
    });
    if (exact === 'Done') list = list.filter((t) => repeats(t) || t.status === 'Done');
    else if (!any) list = list.filter((t) => open ? isOpen(t) : t.status === exact);
  } else if (!any) list = list.filter((t) => open ? isOpen(t) : t.status === exact);
  const { items, ...rest } = page([...list].sort(bySoonest), q);
  return { today, ...rest, tasks: items.map((t) => taskView(l, t, today)), not_shared: missing(l, 'projects') };
}

/* ---------- projects ---------- */

/** A project by id, or by name, because small models often pass the name. */
export function findProject(l: Library, idOrName: string): Rec {
  need(l, 'projects');
  const byId = l.projects.find((p) => p.id === idOrName);
  if (byId) return byId;
  const text = idOrName.trim().toLowerCase();
  const exact = l.projects.filter((p) => same(p.name, text));
  const found = exact.length || !text
    ? exact
    : l.projects.filter((p) => String(p.name ?? '').toLowerCase().includes(text));
  if (found.length === 1) return found[0];
  if (!found.length) throw new ApiError('not_found', 'No project has that id or name.');
  const some = found.slice(0, 10).map((p) => `${p.name} (${p.id})`).join('; ');
  throw bad(`More than one project matches. Use an id: ${some}.`);
}

function projectView(l: Library, p: Rec, now: Date) {
  const base = {
    id: p.id,
    name: String(p.name ?? ''),
    status: p.status,
    area: say(p.area),
    outcome: say(p.outcome),
    target_date: say(p.targetDate),
  };
  if (!has(l, 'tasks')) return { ...base, updated: when(p.updatedAt) };
  const tasks = l.tasks.filter((t) => t.projectId === p.id);
  const touched = Math.max(p.updatedAt || 0, p.createdAt || 0, ...tasks.map((t) => t.updatedAt || 0));
  const chosen = p.nextActionId ? l.tasks.find((t) => t.id === p.nextActionId && isOpen(t)) : undefined;
  const next = chosen ??
    tasks.filter(isOpen).sort((a, b) => (a.plannedDate || '9').localeCompare(b.plannedDate || '9'))[0];
  return {
    ...base,
    updated: when(touched),
    stale: p.status === 'Active' && now.getTime() - touched > STALE || undefined,
    tasks_done: tasks.filter((t) => !isOpen(t)).length,
    tasks_total: tasks.length,
    next_action: next && { id: next.id, title: next.title, planned: say(next.plannedDate), due: say(next.dueDate) },
  };
}
const byName = (a: Rec, b: Rec) => String(a.name ?? '').localeCompare(String(b.name ?? '')) || a.id.localeCompare(b.id);

export function listProjects(l: Library, q: { status?: string } & Paging, now = new Date()) {
  need(l, 'projects');
  const status = q.status === undefined || same(q.status, 'all')
    ? ''
    : choice(q.status, PROJECT_STATUS, 'status (or "all")');
  const { items, ...rest } = page(l.projects.filter((p) => !status || p.status === status).sort(byName), q);
  return { ...rest, projects: items.map((p) => projectView(l, p, now)), not_shared: missing(l, 'tasks') };
}

export function getProject(l: Library, idOrName: string, now = new Date()) {
  const p = findProject(l, idOrName);
  const today = dayIn(l.tz, now);
  const mine = l.tasks.filter((t) => t.projectId === p.id)
    .sort((a, b) => Number(!isOpen(a)) - Number(!isOpen(b)) || bySoonest(a, b));
  const notes = l.notes.filter((n) => n.projectId === p.id).sort(byNewest);
  const parent = p.taskId ? l.tasks.find((t) => t.id === p.taskId) : undefined;
  return {
    ...projectView(l, p, now),
    kind: say(p.kind),
    purpose: say(p.purpose),
    definition_of_done: say(p.definitionOfDone),
    part_of_task: parent && { id: parent.id, title: parent.title },
    links: (Array.isArray(p.links) ? p.links : []).filter((x: unknown) => x)
      .map((x: { title?: string; url?: string }) => ({ title: say(x.title), url: say(x.url) })),
    tasks: has(l, 'tasks') ? mine.slice(0, 200).map((t) => taskView(l, t, today)) : undefined,
    notes: has(l, 'notes') || has(l, 'journal') ? notes.slice(0, 50).map((n) => noteView(l, n)) : undefined,
    not_shared: missing(l, 'tasks', 'notes', 'journal'),
  };
}

/* ---------- notes ---------- */

const byNewest = (a: Rec, b: Rec) => (b.updatedAt || 0) - (a.updatedAt || 0) || a.id.localeCompare(b.id);

function noteView(l: Library, n: Rec, whole = false) {
  const project = n.projectId ? l.projects.find((p) => p.id === n.projectId) : undefined;
  const text = toMarkdown(n);
  return {
    id: n.id,
    title: String(n.title ?? ''),
    type: say(n.type),
    area: say(n.area),
    date: say(n.date),
    updated: when(n.updatedAt),
    project: project && { id: project.id, name: project.name },
    tags: Array.isArray(n.tags) && n.tags.length ? n.tags.map(String) : undefined,
    links: whole ? say(n.links) : undefined,
    ...(whole ? { markdown: text } : { excerpt: text ? short(text.replace(/\s+/g, ' '), 200) : undefined }),
  };
}

export function listNotes(l: Library, q: { project?: string; type?: string } & Paging) {
  need(l, 'notes', 'journal');
  if (q.type !== undefined) need(l, same(q.type, 'journal') ? 'journal' : 'notes');
  const project = q.project === undefined ? '' : findProject(l, q.project).id;
  const list = l.notes.filter((n) => (!project || n.projectId === project) && (!q.type || same(n.type, q.type)));
  const { items, ...rest } = page(list.sort(byNewest), q);
  return { ...rest, notes: items.map((n) => noteView(l, n)), not_shared: missing(l, 'notes', 'journal') };
}

export function getNote(l: Library, id: string) {
  need(l, 'notes', 'journal');
  const n = l.notes.find((x) => x.id === id);
  // The same answer whether it doesn't exist or isn't shared.
  if (!n) throw new ApiError('not_found', 'No note with that id is shared with this connection.');
  return noteView(l, n, true);
}

/* ---------- everything ---------- */

export function overview(l: Library, now = new Date()) {
  need(l, 'projects', 'tasks');
  const today = dayIn(l.tz, now);
  const out: Record<string, unknown> = { today, time_zone: l.tz || 'UTC' };
  if (has(l, 'tasks')) {
    const views = (list: Rec[]) => [...list].sort(bySoonest).slice(0, 50).map((t) => taskView(l, t, today));
    const todays = l.tasks.filter((t) => leftOn(t, today) || (isOpen(t) && t.focusDate === today));
    const overdue = l.tasks.filter((t) => isOverdue(t, today));
    out.tasks_today = views(todays);
    out.tasks_today_total = todays.length;
    out.tasks_overdue = views(overdue);
    out.tasks_overdue_total = overdue.length;
    out.inbox_total = l.tasks.filter((t) => t.status === 'Inbox').length;
  }
  if (has(l, 'projects')) {
    const active = l.projects.filter((p) => p.status === 'Active').sort(byName);
    out.active_projects = active.slice(0, 50).map((p) => projectView(l, p, now));
    out.active_projects_total = active.length;
  }
  out.not_shared = missing(l, 'projects', 'tasks');
  return out;
}

export function search(l: Library, q: { q: string } & Paging) {
  const words = q.q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) throw bad('Say what to search for.');
  if (q.q.length > 200) throw bad('Search for something shorter.');
  const found: { rec: Rec; type: string; title: string; text: string; first: boolean }[] = [];
  const look = (rec: Rec, type: string, title: unknown, parts: unknown[]) => {
    const name = String(title ?? '');
    const text = parts.filter((p) => typeof p === 'string' && p).join('\n');
    const all = `${name}\n${text}`.toLowerCase();
    if (!words.every((w) => all.includes(w))) return;
    found.push({ rec, type, title: name, text, first: words.every((w) => name.toLowerCase().includes(w)) });
  };
  for (const p of l.projects) look(p, 'project', p.name, [p.outcome, p.purpose, p.definitionOfDone]);
  for (const t of l.tasks) look(t, 'task', t.title, [toMarkdown(t)]);
  for (const n of l.notes) look(n, 'note', n.title, [...(Array.isArray(n.tags) ? n.tags : []), toMarkdown(n)]);
  found.sort((a, b) => Number(b.first) - Number(a.first) || byNewest(a.rec, b.rec));
  const { items, ...rest } = page(found, q);
  return {
    ...rest,
    results: items.map(({ rec, type, title, text }) => {
      const flat = text.replace(/\s+/g, ' ').trim();
      const hits = words.map((w) => flat.toLowerCase().indexOf(w)).filter((i) => i >= 0);
      const from = Math.max(0, Math.min(...hits, flat.length) - 80);
      const part = hits.length ? flat.slice(from, from + 240) : flat.slice(0, 160);
      return {
        type,
        id: rec.id,
        title,
        excerpt: part
          ? (hits.length && from ? '…' : '') + part + (from + part.length < flat.length ? '…' : '')
          : undefined,
      };
    }),
    not_shared: missing(l, 'projects', 'tasks', 'notes', 'journal'),
  };
}
