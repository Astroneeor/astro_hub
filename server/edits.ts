/**
 * What an assistant or script may change, with a key whose owner allowed it.  /v1 and /mcp both use these.
 *
 * They add and edit projects, tasks and notes, following the app's own rules for saving (js/tasks.js), and never
 * delete.  Writing in a task or note is added to, not replaced.  An edit changes only the fields it names, on the
 * newest version; if the app saves the same item at that moment, it is done again on top of that.
 */
import { type Args, type Given } from './args.ts';
import type { Access, Saved, Section } from './connections.ts';
import { rowId, seal, toBase64 } from './crypto.ts';
import { dayIn, isDay, occurrences, repeats } from './dates.ts';
import { type Library, loadLibrary, type Rec, sectionOf } from './library.ts';
import { markdownToBlocks } from './markdown.ts';
import { ApiError } from './supabase.ts';
import {
  choice,
  day,
  findProject,
  getNote,
  getProject,
  isOpen,
  need,
  NOTE_TYPES,
  PROJECT_STATUS,
  same,
  TASK_STATUS,
  taskView,
} from './views.ts';

const MAX_RECORD = 4 * 1024 * 1024;
/** Items an account's connections may add or change in an hour: plenty for setting up, not for a runaway assistant. */
const MAX_HOURLY = 500;
const HOUR = 3_600_000;
const PRIORITY = ['High', 'Medium', 'Low'];
const EFFORT = ['15 min', '30 min', '1 h', '2 h', 'Half day', 'Full day'];
const REPEAT = ['daily', 'weekly', 'monthly', 'yearly'];
/** Life areas (AREAS in js/core.js).  Not `islam`: notes there aren't shared with assistants. */
const AREA = [
  'personal',
  'finance',
  'research',
  'hobbies',
  'gym',
  'hard75',
  'food',
  'habits',
  'writing',
  'goals',
  'other',
];
const bad = (message: string) => new ApiError('bad_request', message);

/** Changes being put together.  The library it holds already includes them, so answers show the result. */
class Draft {
  readonly changes = new Map<string, { rec: Rec; old?: Rec }>();
  constructor(readonly l: Library, readonly by: string, readonly now: Date) {}
  get today() {
    return dayIn(this.l.tz, this.now);
  }
  private keep(rec: Rec, old?: Rec): Rec {
    const section = sectionOf(rec);
    if (!section) throw bad('That can’t be shared with this connection.');
    need(this.l, section);
    const list = this.l[rec.col as 'projects' | 'tasks' | 'notes'];
    const at = list.findIndex((r) => r.id === rec.id);
    if (at < 0) list.push(rec);
    else list[at] = rec;
    const key = `${rec.col}/${rec.id}`;
    this.changes.set(key, { rec, old: this.changes.has(key) ? this.changes.get(key)!.old : old });
    return rec;
  }
  add(col: string, fields: Record<string, unknown>): Rec {
    const at = this.now.getTime();
    const id = 'a' + crypto.randomUUID().replaceAll('-', '');
    return this.keep({ ...fields, col, id, via: this.by, createdAt: at, updatedAt: at });
  }
  patch(old: Rec, fields: Record<string, unknown>): Rec {
    const at = Math.max(this.now.getTime(), (old.updatedAt || 0) + 1);
    // Shown in the app until the person changes it themselves (viaTag in js/core.js).
    return this.keep({ ...old, ...fields, editedBy: { name: this.by, at }, updatedAt: at } as Rec, old);
  }
}

const none = (v: string) => same(v, 'none');
function line(v: string, max: number, what: string): string {
  const s = v.replace(/\s+/g, ' ').trim();
  if (!s) throw bad(`${what} can’t be empty.`);
  if (s.length > max) throw bad(`${what} can be up to ${max} characters.`);
  return s;
}
function long(v: string, what: string, max = 5000): string {
  if (v.length > max) throw bad(`${what} can be up to ${max} characters.`);
  return v.trim();
}
function time(v: string, what: string): string {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw bad(`${what} must be a time like 09:30.`);
  return v;
}
const written = (text: string) => ({ v: 1, blocks: markdownToBlocks(long(text, 'The text', 50_000)) });

/** Adds to what is written in a task (`notes`) or note (`content`), keeping what is there as it is. */
function addWriting(rec: Rec, field: 'notes' | 'content', text: string): Record<string, unknown> {
  const before = Array.isArray(rec.doc?.blocks) ? rec.doc.blocks : markdownToBlocks(String(rec[field] ?? ''), true);
  return { doc: { ...rec.doc, v: 1, blocks: [...before, ...written(text).blocks] }, [field]: '' };
}

/* ---------- tasks ---------- */

function findTask(l: Library, idOrTitle: string): Rec {
  need(l, 'tasks');
  const byId = l.tasks.find((t) => t.id === idOrTitle);
  if (byId) return byId;
  const found = l.tasks.filter((t) => isOpen(t) && same(t.title, idOrTitle));
  if (found.length === 1) return found[0];
  if (!found.length) throw new ApiError('not_found', 'No open task has that id or title.');
  throw bad(`More than one task has that title. Use an id: ${found.slice(0, 10).map((t) => t.id).join(', ')}.`);
}

/** The fields shared by adding and editing a task. */
function taskFields(d: Draft, a: Given, old?: Rec): Record<string, unknown> {
  const f: Record<string, unknown> = {};
  const at = (v: string, what: string) => none(v) ? '' : day(v, d.l, d.now, what);
  if (a.title !== undefined) f.title = line(a.title, 300, 'The title');
  if (a.priority !== undefined) f.priority = choice(a.priority, PRIORITY, 'priority');
  if (a.effort !== undefined) f.effort = none(a.effort) ? '' : choice(a.effort, EFFORT, 'effort');
  if (a.planned !== undefined) f.plannedDate = at(a.planned, 'planned');
  if (a.due !== undefined) f.dueDate = at(a.due, 'due');
  if (a.start !== undefined) f.startTime = none(a.start) ? '' : time(a.start, 'start');
  if (a.end !== undefined) f.endTime = none(a.end) ? '' : time(a.end, 'end');
  if (a.area !== undefined) f.area = choice(a.area, AREA, 'area');
  if (a.project !== undefined) {
    if (none(a.project)) f.projectId = '';
    else {
      const p = findProject(d.l, a.project);
      f.projectId = p.id;
      f.area = p.area || 'other'; // a task takes its project's area
    }
  }
  if (a.repeats !== undefined) {
    f.recur = none(a.repeats) ? null : { freq: choice(a.repeats, REPEAT, 'repeats'), interval: 1, days: [], until: '' };
    if (!f.recur) f.ex = null;
  }
  const next = { ...old, ...f } as Rec;
  if (repeats(next) && !isDay(next.plannedDate)) {
    if (a.planned !== undefined) throw bad('A repeating task needs a planned day. Set repeats to "none" first.');
    f.plannedDate = d.today;
  }
  return f;
}

function addTask(d: Draft, a: Given, project?: Rec): { task: Rec; was: boolean } {
  need(d.l, 'tasks');
  const f = taskFields(d, project ? { ...a, project: project.id } : a);
  const twin = d.l.tasks.find((t) =>
    isOpen(t) && same(t.title, String(f.title)) && (t.projectId || '') === (f.projectId ?? '') &&
    (t.plannedDate || '') === (f.plannedDate ?? '')
  );
  if (twin) return { task: twin, was: true };
  let status = a.status === undefined ? (f.projectId ? 'Next' : 'Inbox') : choice(a.status, TASK_STATUS, 'status');
  if (status === 'Inbox' && (f.plannedDate || f.dueDate)) status = 'Next';
  if (status === 'Done' && f.recur) throw bad('A repeating task can’t start as done.');
  const task = d.add('tasks', {
    priority: 'Medium',
    area: 'other',
    ...f,
    status,
    ...(status === 'Done' ? { completedAt: d.now.getTime() } : {}),
    ...(a.notes ? { doc: written(a.notes) } : {}),
  });
  return { task, was: false };
}

const finished = (d: Draft, t: Rec) => ({
  status: 'Done',
  prevStatus: t.status,
  completedAt: d.now.getTime(),
  focusDate: null,
});

function updateTask(d: Draft, a: Given): Rec {
  const t = findTask(d.l, a.task);
  const { task: _, add_to_notes, status, ...rest } = a;
  if (!add_to_notes && !status && !Object.keys(rest).length) throw bad('Say what to change.');
  const f = taskFields(d, rest, t);
  if (status) {
    const to = choice(status, TASK_STATUS, 'status');
    if (to === 'Done' && repeats({ ...t, ...f } as Rec)) throw bad('Use complete_task for a repeating task.');
    if (to === 'Done' && isOpen(t)) Object.assign(f, finished(d, t));
    else if (to !== 'Done') Object.assign(f, { status: to, completedAt: null });
  }
  const next = { ...t, ...f } as Rec;
  if (next.status === 'Inbox' && (next.plannedDate || next.dueDate)) f.status = 'Next';
  // A reminder that already went off is set again when the time moves.
  if (next.plannedDate !== t.plannedDate || next.startTime !== t.startTime) f.reminderState = null;
  if (add_to_notes) Object.assign(f, addWriting(t, 'notes', add_to_notes));
  return d.patch(t, f);
}

function completeTask(d: Draft, a: Given): Rec {
  const t = findTask(d.l, a.task);
  if (!repeats(t)) return isOpen(t) ? d.patch(t, finished(d, t)) : t;
  const on = day(a.date ?? 'today', d.l, d.now, 'date');
  const firsts = occurrences(t, on);
  if (!firsts.length) throw bad(`This task repeats, and ${on} isn’t one of its days. Give the date it was for.`);
  const done: string[] = Array.isArray(t.doneDates) ? t.doneDates : [];
  const more = firsts.filter((f) => !done.includes(f));
  return more.length ? d.patch(t, { doneDates: [...done, ...more] }) : t;
}

/* ---------- projects ---------- */

function projectFields(d: Draft, a: Given): Record<string, unknown> {
  const f: Record<string, unknown> = {};
  if (a.name !== undefined) f.name = line(a.name, 200, 'The name');
  if (a.status !== undefined) f.status = choice(a.status, PROJECT_STATUS, 'status');
  if (a.area !== undefined) f.area = choice(a.area, AREA, 'area');
  if (a.target_date !== undefined) {
    f.targetDate = none(a.target_date) ? '' : day(a.target_date, d.l, d.now, 'target_date');
  }
  if (a.outcome !== undefined) f.outcome = long(a.outcome, 'The outcome');
  if (a.purpose !== undefined) f.purpose = long(a.purpose, 'The purpose');
  if (a.definition_of_done !== undefined) f.definitionOfDone = long(a.definition_of_done, 'The definition of done');
  return f;
}

/* ---------- the actions ---------- */

const PROJECT_FIELDS: Args = {
  area: { description: 'Part of life it belongs to. Default other.', enum: AREA },
  outcome: { description: 'What will be true when this is done.' },
  purpose: { description: 'Why it matters.' },
  definition_of_done: { description: 'How to tell it is finished.' },
  target_date: { description: 'YYYY-MM-DD.' },
};
const TASK_FIELDS: Args = {
  priority: { description: 'Default Medium.', enum: PRIORITY },
  planned: { description: 'Day to work on it: YYYY-MM-DD or "today".' },
  due: { description: 'Only for a real deadline: YYYY-MM-DD or "today".' },
  start: { description: 'Start time on the planned day, like 09:30.' },
  end: { description: 'End time, like 10:30.' },
  effort: { description: 'How long it takes.', enum: EFFORT },
  area: { description: 'Part of life, if it isn’t in a project.', enum: AREA },
  repeats: { description: 'Repeats from the planned day.', enum: REPEAT },
};
const NEW_TASK: Args = {
  title: { description: 'What needs doing.' },
  ...TASK_FIELDS,
  status: { description: 'Usually left out.', enum: TASK_STATUS },
  notes: { description: 'Details, as Markdown.' },
};
const clearable = (args: Args): Args =>
  Object.fromEntries(
    Object.entries(args).map(([k, a]) => [
      k,
      ['planned', 'due', 'start', 'end', 'effort', 'repeats', 'target_date'].includes(k)
        ? { ...a, description: `${a.description} "none" clears it.`, ...(a.enum ? { enum: [...a.enum, 'none'] } : {}) }
        : {
          ...a,
          description: a.description.replace(/ Default \w+\./, '').replace(/^Default \w+\.$/, 'New priority.'),
        },
    ]),
  );

export interface Action {
  name: string;
  title: string;
  description: string;
  needs: Section[];
  args: Args;
  required: string[];
  /** Changes something that is already there, as opposed to adding. */
  changes?: boolean;
  run(d: Draft, a: Given, lists: Record<string, Given[]>): unknown;
}
const addAll = (d: Draft, list: Given[], project?: Rec) => {
  const done = list.map((t) => addTask(d, t, project));
  const twins = done.filter((x) => x.was);
  return {
    added: done.length - twins.length,
    tasks: done.filter((x) => !x.was).map((x) => taskView(d.l, x.task, d.today)),
    already_there: twins.length ? twins.map((x) => ({ id: x.task.id, title: x.task.title })) : undefined,
  };
};

export const ACTIONS: Action[] = [
  {
    name: 'add_project',
    title: 'Add a project',
    description: 'Create a project, with its first tasks if you like. If one with this name exists, adds to that one.',
    needs: ['projects'],
    args: {
      name: { description: 'Short name.' },
      ...PROJECT_FIELDS,
      status: { description: 'Default Active.', enum: PROJECT_STATUS },
      tasks: { type: 'array', description: 'Its tasks, up to 50.', items: NEW_TASK, required: ['title'] },
    },
    required: ['name'],
    run(d, a, { tasks = [] }) {
      const f = projectFields(d, a);
      const twin = d.l.projects.find((p) => same(p.name, String(f.name)));
      const p = twin ?? d.add('projects', { status: 'Active', area: 'other', outcome: '', links: [], ...f });
      const { added } = addAll(d, tasks, p);
      return { already_there: twin ? true : undefined, tasks_added: added, project: getProject(d.l, p.id, d.now) };
    },
  },
  {
    name: 'update_project',
    title: 'Edit a project',
    description: 'Change a project. Only what you give changes.',
    needs: ['projects'],
    changes: true,
    args: {
      project: { description: 'The project’s id or name.' },
      name: { description: 'New name.' },
      status: { description: 'New status.', enum: PROJECT_STATUS },
      next_action: { description: 'The task to do next (id or title), from this project. "none" clears it.' },
      ...clearable(PROJECT_FIELDS),
    },
    required: ['project'],
    run(d, { project, next_action, ...a }) {
      const p = findProject(d.l, project);
      const f = projectFields(d, a);
      if (next_action) {
        const t = none(next_action) ? undefined : findTask(d.l, next_action);
        if (t && t.projectId !== p.id) throw bad('The next action must be one of this project’s tasks.');
        f.nextActionId = t?.id ?? '';
      }
      if (!Object.keys(f).length) throw bad('Say what to change.');
      d.patch(p, f);
      return { project: getProject(d.l, p.id, d.now) };
    },
  },
  {
    name: 'add_tasks',
    title: 'Add tasks',
    description:
      'Add one or more tasks. One that is already there, open with the same title, project and day, is skipped.',
    needs: ['tasks'],
    args: {
      tasks: {
        type: 'array',
        description: 'The tasks, up to 50.',
        items: { ...NEW_TASK, project: { description: 'Project to put it in (id or name).' } },
        required: ['title'],
      },
    },
    required: ['tasks'],
    run: (d, _a, { tasks }) => addAll(d, tasks),
  },
  {
    name: 'update_task',
    title: 'Edit a task',
    description: 'Change a task. Only what you give changes.',
    needs: ['tasks'],
    changes: true,
    args: {
      task: { description: 'The task’s id, or exact title.' },
      title: { description: 'New title.' },
      status: { description: 'New status.', enum: TASK_STATUS },
      project: { description: 'Move it to this project (id or name). "none" takes it out.' },
      ...clearable(TASK_FIELDS),
      add_to_notes: { description: 'Markdown to add below its notes.' },
    },
    required: ['task'],
    run: (d, a) => ({ task: taskView(d.l, updateTask(d, a), d.today) }),
  },
  {
    name: 'complete_task',
    title: 'Complete a task',
    description: 'Mark a task done. For a repeating task, only one day is ticked off.',
    needs: ['tasks'],
    changes: true,
    args: {
      task: { description: 'The task’s id, or exact title.' },
      date: { description: 'For a repeating task, the day it was for. Default today.' },
    },
    required: ['task'],
    run: (d, a) => ({ task: taskView(d.l, completeTask(d, a), d.today) }),
  },
  {
    name: 'add_note',
    title: 'Add a note',
    description: 'Write a new note.',
    needs: ['notes', 'journal'],
    args: {
      title: { description: 'Title.' },
      text: { description: 'The note, as Markdown.' },
      project: { description: 'Project it belongs to (id or name).' },
      type: { description: 'Default Idea.', enum: NOTE_TYPES },
      area: { description: 'Part of life, if it isn’t in a project.', enum: AREA },
    },
    required: ['title', 'text'],
    run(d, a) {
      const type = a.type === undefined
        ? (d.l.sections.has('notes') ? 'Idea' : 'Journal')
        : choice(a.type, NOTE_TYPES, 'type');
      need(d.l, type === 'Journal' ? 'journal' : 'notes');
      const p = a.project === undefined ? undefined : findProject(d.l, a.project);
      const area = p
        ? (p.area === 'islam' ? 'other' : p.area || 'other')
        : a.area
        ? choice(a.area, AREA, 'area')
        : 'other';
      const title = line(a.title, 300, 'The title');
      const doc = written(a.text);
      const bare = (x: Rec) => JSON.stringify((x.doc?.blocks ?? []).map(({ id: _, ...b }: { id: string }) => b));
      const twin = d.l.notes.find((n) =>
        same(n.title, title) && (n.projectId || '') === (p?.id ?? '') && n.type === type &&
        bare(n) === bare({ doc } as unknown as Rec)
      );
      const n = twin ??
        d.add('notes', { title, type, area, date: d.today, ...(p ? { projectId: p.id } : {}), doc });
      return { already_there: twin ? true : undefined, note: getNote(d.l, n.id) };
    },
  },
  {
    name: 'append_note',
    title: 'Add to a note',
    description: 'Add text to the end of a note. What is already written stays as it is.',
    needs: ['notes', 'journal'],
    changes: true,
    args: {
      id: { description: 'The note’s id.' },
      text: { description: 'Markdown to add.' },
    },
    required: ['id', 'text'],
    run(d, a) {
      getNote(d.l, a.id); // refuses one that isn't there or isn't shared
      const n = d.l.notes.find((x) => x.id === a.id)!;
      d.patch(n, addWriting(n, 'content', a.text));
      return { note: getNote(d.l, n.id) };
    },
  },
];

/* ---------- saving ---------- */

/** One change at a time for each account, so the same thing sent twice at once isn't added twice. */
const turns = new Map<string, Promise<unknown>>();

const spent = new Map<string, { at: number; n: number }[]>();

async function save(a: Access, d: Draft): Promise<void> {
  if (!d.changes.size) return;
  const now = Date.now();
  for (const [k, list] of spent) if (now - list[list.length - 1].at > HOUR) spent.delete(k);
  const lately = (spent.get(a.userId) ?? []).filter((x) => now - x.at < HOUR);
  if (lately.reduce((sum, x) => sum + x.n, d.changes.size) > MAX_HOURLY) {
    throw new ApiError('slow_down', `Connections can change ${MAX_HOURLY} items an hour. Try again later.`);
  }
  const items: Saved[] = await Promise.all([...d.changes.values()].map(async ({ rec, old }) => {
    const plain = new TextEncoder().encode(JSON.stringify(rec));
    if (plain.length > MAX_RECORD) throw new ApiError('too_large', 'That would make it too long to save.');
    const id = await rowId(a.key, rec.col, rec.id);
    const data = toBase64(await seal(a.key, `${a.userId}|${id}`, plain));
    return { id, data, updated_at: rec.updatedAt, was: old ? old.updatedAt : null };
  }));
  await a.save(items);
  spent.set(a.userId, [...lately, { at: now, n: items.length }]);
}

export async function act(
  a: Access,
  action: Action,
  { values, lists }: { values: Given; lists: Record<string, Given[]> },
): Promise<unknown> {
  if (!a.write) {
    throw new ApiError('forbidden', 'This connection can only read. Its owner can make one that can edit, in Station.');
  }
  const work = async () => {
    for (let tries = 1;; tries++) {
      const d = new Draft(await loadLibrary(a), a.name, new Date());
      const answer = action.run(d, values, lists);
      try {
        await save(a, d);
        return answer;
      } catch (e) {
        if (!(e instanceof ApiError && e.code === 'conflict') || tries === 4) throw e;
      }
    }
  };
  const mine = (turns.get(a.userId) ?? Promise.resolve()).then(work);
  const settled = mine.catch(() => {});
  turns.set(a.userId, settled);
  try {
    return await mine;
  } finally {
    if (turns.get(a.userId) === settled) turns.delete(a.userId);
  }
}
