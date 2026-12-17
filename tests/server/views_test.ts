/** What assistants are shown: the right numbers, and nothing from a section that isn't shared. */
import assert from 'node:assert/strict';
import { type Section, SECTIONS } from '../../server/connections.ts';
import { dayIn, describeRepeat, occurrences } from '../../server/dates.ts';
import { type Library, type Rec, sectionOf } from '../../server/library.ts';
import { blocksToMarkdown, toMarkdown } from '../../server/markdown.ts';
import * as views from '../../server/views.ts';
import { ROOT } from './util.ts';

const NOW = new Date('2026-12-17T19:00:00Z');
const TODAY = '2026-12-17'; // a Thursday
const OLD = NOW.getTime() - 20 * 86_400_000;
const rec = (col: string, id: string, f: Record<string, unknown>): Rec => ({
  col,
  id,
  updatedAt: OLD,
  createdAt: OLD,
  ...f,
});
const task = (id: string, f: Record<string, unknown> = {}) =>
  rec('tasks', id, { title: `tasktitle-${id}`, status: 'Next', priority: 'Medium', ...f });
const weekly = { freq: 'weekly', interval: 1, days: [4], until: '' };
const ALL: Rec[] = [
  rec('projects', 'p1', {
    name: 'projname Garden',
    status: 'Active',
    outcome: 'projname outcome',
    links: [{ id: 'l', url: 'https://projname.test', title: '' }],
  }),
  rec('projects', 'p2', {
    name: 'projname Garage',
    status: 'Active',
    nextActionId: 't3',
    taskId: 't1',
    updatedAt: NOW.getTime() - 1000,
  }),
  rec('projects', 'p3', { name: 'projname Idle', status: 'Paused' }),
  task('t1', { plannedDate: TODAY, projectId: 'p1' }),
  task('t2', { dueDate: '2026-12-10', projectId: 'p1', priority: 'High', notes: 'tasktitle plain notes' }),
  task('t3', { projectId: 'p2', plannedDate: '2026-12-30' }),
  task('t4', { projectId: 'p2', plannedDate: '2026-12-20' }),
  task('t5', { status: 'Done', plannedDate: '2026-12-01', projectId: 'p1', completedAt: OLD }),
  task('t6', { focusDate: TODAY, status: 'Inbox' }),
  task('t7', { plannedDate: '2026-11-05', recur: weekly }),
  task('t8', { plannedDate: '2026-11-05', recur: weekly, doneDates: [TODAY] }),
  task('t9', { plannedDate: '2026-11-05', recur: weekly, ex: { [TODAY]: { skip: true } } }),
  task('t10', {
    plannedDate: '2026-11-05',
    recur: weekly,
    ex: { '2026-12-24': { date: TODAY }, [TODAY]: { date: '2026-12-18' } },
  }),
  task('t11', { plannedDate: '2026-12-16', recur: { freq: 'daily', interval: 2 } }),
  task('t12', { plannedDate: '2026-09-17', recur: { freq: 'monthly', interval: 3 } }),
  task('t13', { plannedDate: '2024-12-17', recur: { freq: 'yearly', interval: 2, until: '2026-12-16' } }),
  task('t14', { plannedDate: '2026-12-03', recur: { freq: 'weekly', interval: 2, days: [] } }),
  task('t15', { dueDate: TODAY }),
  rec('notes', 'n1', {
    title: 'notetitle one',
    type: 'Idea',
    projectId: 'p1',
    tags: ['notetitle-tag'],
    doc: { v: 1, blocks: [{ type: 'p', html: 'notetitle body' }] },
  }),
  rec('notes', 'n2', { title: 'diarytitle one', type: 'Journal', projectId: 'p1', content: 'diarytitle secret' }),
  rec('notes', 'n3', { title: 'mosquetitle one', type: 'Idea', area: 'islam', projectId: 'p1' }),
  rec('transactions', 'x1', { description: 'moneytitle', amount: 5 }),
];
/** As server/library.ts builds it, for a key with these sections. */
const library = (sections: readonly Section[], from = ALL, tz = 'America/Edmonton'): Library => {
  const mine = from.filter((r) => {
    const s = sectionOf(r);
    return s && sections.includes(s);
  });
  const of = (c: string) => mine.filter((r) => r.col === c);
  return { sections: new Set(sections), tz, projects: of('projects'), tasks: of('tasks'), notes: of('notes') };
};
const every = library(SECTIONS);
const refused = (f: () => unknown, code: string) => assert.throws(f, (e: { code?: string }) => e.code === code);
// deno-lint-ignore no-explicit-any
const any = (v: unknown) => v as any;

/** Everything a key could ask for, with refusals left out. */
const askAll = (l: Library) => {
  const asks = [
    () => views.overview(l, NOW),
    () => views.listProjects(l, {}, NOW),
    ...['p1', 'p2', 'projname Garden'].map((p) => () => views.getProject(l, p, NOW)),
    () => views.listTasks(l, { status: 'all' }, NOW),
    () => views.listTasks(l, { project: 'p1', status: 'all' }, NOW),
    () => views.listNotes(l, {}),
    ...['n1', 'n2', 'n3'].map((n) => () => views.getNote(l, n)),
    ...['title', 'projname', 'one', 'secret', 'outcome'].map((q) => () => views.search(l, { q })),
  ];
  return asks.map((f) => {
    try {
      return JSON.stringify(f());
    } catch (e) {
      return JSON.stringify((e as Error).message);
    }
  }).join('\n');
};

Deno.test('nothing from an unshared section shows anywhere, for every combination', () => {
  const marks: Record<Section, RegExp> = {
    projects: /projname (?!Garden"$)[A-Z]|"p[123]"|projname\.test|projname outcome/,
    tasks: /tasktitle/,
    notes: /notetitle/,
    journal: /diarytitle/,
  };
  for (let bits = 1; bits < 16; bits++) {
    const on = SECTIONS.filter((_, i) => bits & (1 << i));
    const said = askAll(library(on));
    for (const s of SECTIONS) assert.equal(marks[s].test(said), on.includes(s), `${s} with a key for ${on.join(', ')}`);
    assert.ok(!/mosquetitle|moneytitle/.test(said), 'sections that can’t be shared yet');
  }
});

Deno.test('what is missing is named', () => {
  const l = library(['projects']);
  assert.deepEqual(any(views.overview(l, NOW)).not_shared, ['tasks']);
  assert.deepEqual(any(views.getProject(l, 'p1', NOW)).not_shared, ['tasks', 'notes', 'journal']);
  assert.ok(!('tasks_total' in any(views.getProject(l, 'p1', NOW))), 'no progress without tasks');
  assert.equal(any(views.overview(every, NOW)).not_shared, undefined);
  refused(() => views.listTasks(l, {}), 'forbidden');
  refused(() => views.listNotes(library(['notes']), { type: 'Journal' }), 'forbidden');
  refused(() => views.listTasks(library(['tasks']), { project: 'p1' }), 'forbidden');
  refused(() => views.getNote(library(['notes']), 'n2'), 'not_found');
});

/** js/tasks.js itself, run on the same records. */
async function appCode(records: Rec[]) {
  const core = await Deno.readTextFile(ROOT + 'js/core.js');
  const tasks = await Deno.readTextFile(ROOT + 'js/tasks.js');
  const part = (src: string, name: string) => {
    const at = src.search(new RegExp(`^const ${name} = \\{$`, 'm'));
    assert.ok(at >= 0, name);
    return src.slice(at, src.indexOf('\n};', at) + 3);
  };
  const line = (src: string, name: string) => new RegExp(`^const ${name} = .*;$`, 'm').exec(src)![0];
  const src = [
    ...['pad', 'byKey', 'MONTHS', 'DAYS', 'deviceZone'].map((n) => line(core, n)),
    part(core, 'D'),
    part(tasks, 'Recur'),
    part(tasks, 'Tasks'),
    part(tasks, 'Projects'),
    `D.today = () => '${TODAY}';`,
    'return { Recur, Tasks, Projects };',
  ].join('\n');
  const Store = {
    ready: true,
    all: (c: string) => records.filter((r) => r.col === c),
    get: (c: string, id: string) => records.find((r) => r.col === c && r.id === id) ?? null,
  };
  return new Function('Store', 'Settings', src)(Store, { get: () => ({ tz: 'America/Edmonton' }) });
}

Deno.test('the numbers match the app’s own code', async () => {
  const app = await appCode(ALL);
  const ids = (list: { id: string }[]) => list.map((t) => t.id).sort();
  const o = any(views.overview(every, NOW));
  assert.deepEqual(ids(o.tasks_today), ids(app.Tasks.todayList(TODAY)));
  assert.deepEqual(
    ids(o.tasks_today),
    ['t1', 't10', 't12', 't14', 't15', 't6', 't7'].sort(),
    'and the sample covers the cases',
  );
  assert.deepEqual(ids(o.tasks_overdue), ids(app.Tasks.overdue(TODAY)));
  for (const p of ALL.filter((r) => r.col === 'projects')) {
    const mine = any(views.getProject(every, p.id, NOW));
    const pr = app.Projects.progress(p);
    assert.deepEqual([mine.tasks_done, mine.tasks_total], [pr.done, pr.total], p.name);
    assert.equal(mine.next_action?.id, app.Projects.nextAction(p)?.id, p.name);
    assert.equal(Date.parse(mine.updated), app.Projects.lastTouched(p));
  }
  // repeats, a day at a time for over a year
  for (const t of ALL.filter((r) => r.recur)) {
    for (let d = Date.parse('2026-10-01'); d < Date.parse('2028-01-01'); d += 86_400_000) {
      const date = new Date(d).toISOString().slice(0, 10);
      const theirs = app.Recur.expand({ ...t, date: t.plannedDate }, date, date).map((i: { occKey: string }) =>
        i.occKey
      );
      assert.deepEqual(occurrences(t, date).sort(), theirs.sort(), `${t.id} on ${date}`);
    }
  }
});

Deno.test('today is the person’s day, not the server’s', () => {
  const late = new Date('2026-12-18T05:30:00Z'); // 23:30 on the 17th in Edmonton, which is UTC-6 all year since 2026
  assert.equal(dayIn('America/Edmonton', late), TODAY);
  assert.equal(dayIn('Asia/Tokyo', late), '2026-12-18');
  for (const tz of ['', 'Not/AZone', 'nonsense text']) assert.equal(dayIn(tz, late), '2026-12-18');
  assert.equal(any(views.overview(every, late)).today, TODAY);
  assert.ok(any(views.listTasks(every, { planned: 'today' }, late)).tasks.some((t: Rec) => t.id === 't1'));
});

Deno.test('an account with nothing in it gets empty lists', () => {
  const l = library(SECTIONS, [], '');
  assert.deepEqual(any(views.overview(l, NOW)).tasks_today, []);
  assert.deepEqual(any(views.listProjects(l, {})).projects, []);
  assert.deepEqual(any(views.listTasks(l, {})).tasks, []);
  assert.deepEqual(any(views.listNotes(l, {})).notes, []);
  assert.deepEqual(any(views.search(l, { q: 'x' })).results, []);
  refused(() => views.getProject(l, 'x'), 'not_found');
});

Deno.test('records with parts missing or odd don’t break a list', () => {
  const odd = [
    rec('tasks', 'o1', { recur: { freq: 'weekly' }, plannedDate: 'soon', dueDate: 5, title: null }),
    rec('projects', 'o2', { links: [null, {}], name: undefined, status: 'Active', updatedAt: 1e300 }),
    rec('notes', 'o3', { doc: { blocks: [null, { type: 'table' }, { type: 'new-kind', html: 'kept' }] }, tags: 'x' }),
    rec('notes', 'o4', { doc: 'x', content: 5 }),
  ];
  const l = library(SECTIONS, odd);
  views.overview(l, NOW);
  views.listTasks(l, { planned: 'today', status: 'all' }, NOW);
  views.getProject(l, 'o2', NOW);
  views.search(l, { q: 'kept' });
  assert.equal(any(views.getNote(l, 'o3')).markdown, 'kept');
});

Deno.test('projects are found by name, and unclear names list the choices', () => {
  assert.equal(any(views.getProject(every, 'PROJNAME garden ', NOW)).id, 'p1');
  assert.equal(any(views.getProject(every, 'garage', NOW)).id, 'p2');
  assert.throws(() => views.getProject(every, 'gar', NOW), /Garden \(p1\).*Garage \(p2\)/);
  refused(() => views.getProject(every, 'nope', NOW), 'not_found');
  refused(() => views.getProject(every, ' ', NOW), 'not_found');
});

Deno.test('task filters', () => {
  const ids = (q: Parameters<typeof views.listTasks>[1]) =>
    any(views.listTasks(every, q, NOW)).tasks.map((t: Rec) => t.id);
  assert.ok(!ids({}).includes('t5'), 'done ones are left out unless asked for');
  assert.deepEqual(ids({ status: 'done' }), ['t5']);
  assert.deepEqual(ids({ project: 'p1', status: 'all' }).sort(), ['t1', 't2', 't5']);
  assert.deepEqual(ids({ due_before: TODAY }), ['t2', 't15']);
  assert.deepEqual(ids({ planned: 'today' }).sort(), ['t1', 't10', 't12', 't14', 't7']);
  assert.ok(ids({ planned: 'today', status: 'Done' }).includes('t8'));
  for (
    const q of [
      { status: 'finished' },
      { due_before: 'soon' },
      { planned: '2026-02-30' },
      { limit: 0 },
      { limit: 201 },
      { limit: 'x' },
      { cursor: 'x' },
    ]
  ) {
    refused(() => views.listTasks(every, q, NOW), 'bad_request');
  }
});

Deno.test('long lists come in pages that add up to the whole', () => {
  const l = library(SECTIONS, Array.from({ length: 120 }, (_, i) => task('q' + i)));
  const seen: string[] = [];
  let cursor: string | undefined;
  do {
    const r = any(views.listTasks(l, { cursor }, NOW));
    assert.equal(r.total, 120);
    assert.ok(r.tasks.length <= 50);
    seen.push(...r.tasks.map((t: Rec) => t.id));
    cursor = r.next_cursor;
  } while (cursor);
  assert.equal(new Set(seen).size, 120);
  assert.equal(seen.length, 120);
});

Deno.test('search needs every word and shows where it was found', () => {
  const r = any(views.search(every, { q: 'BODY notetitle' }));
  assert.deepEqual(r.results.map((x: Rec) => [x.type, x.id]), [['note', 'n1']]);
  assert.match(r.results[0].excerpt, /notetitle body/);
  refused(() => views.search(every, { q: '  ' }), 'bad_request');
  refused(() => views.search(every, { q: 'x'.repeat(201) }), 'bad_request');
});

Deno.test('notes become Markdown', () => {
  const md = blocksToMarkdown([
    { type: 'h1', html: 'Plan &amp; notes' },
    {
      type: 'p',
      html:
        'A <b>bold</b> <i>idea</i> with <code>x &lt; 1</code> and <a href="https://a.test/?a=1&amp;b=2">a link</a>.<br>Next',
    },
    { type: 'p', html: '<a href="javascript:alert(1)">no link</a><span title="a>b">kept</span>' },
    { type: 'todo', html: 'open' },
    { type: 'todo', html: 'done', checked: true, indent: 1 },
    { type: 'ol', html: 'one' },
    { type: 'ol', html: 'inner', indent: 1 },
    { type: 'ol', html: 'two' },
    { type: 'p', html: 'break' },
    { type: 'ol', html: 'again' },
    { type: 'ul', html: 'dot' },
    { type: 'toggle', html: 'fold' },
    { type: 'quote', html: 'said' },
    { type: 'callout', html: 'look' },
    { type: 'code', text: 'a ``` b' },
    { type: 'divider' },
    { type: 'table', rows: [['a', 'b|c'], ['<b>1</b>']] },
    { type: 'image', caption: 'A cat' },
    { type: 'link', url: 'https://b.test', title: 'B' },
    { type: 'toc' },
  ]);
  assert.equal(
    md,
    [
      '# Plan & notes',
      'A **bold** *idea* with `x < 1` and [a link](https://a.test/?a=1&b=2).\nNext',
      'no linkkept',
      '- [ ] open',
      '  - [x] done',
      '1. one',
      '  1. inner',
      '2. two',
      'break',
      '1. again',
      '- dot',
      '- fold',
      '> said',
      '> look',
      '````\na ``` b\n````',
      '---',
      '| a | b\\|c |\n| --- | --- |\n| **1** |  |',
      '[image: A cat]',
      '[B](https://b.test)',
    ].join('\n'),
  );
  assert.equal(toMarkdown(rec('notes', 'x', { content: ' old text ' })), 'old text');
  assert.equal(
    describeRepeat(task('x', { recur: { freq: 'weekly', interval: 2, days: [1, 3] } })),
    'every 2 weeks on Monday, Wednesday',
  );
});
