/* ===== tasks.js ===== */
/* Tasks, projects, notes — the shared record system used by every section */
'use strict';

/* ---------- recurrence (shared by tasks and calendar events) ---------- */
const Recur = {
  freqOptions: [{ value: '', label: 'Does not repeat' }, { value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }],
  active(r) { return r && r.recur && r.recur.freq; },
  describe(r) {
    if (!Recur.active(r)) return ''; const rc = r.recur; const n = rc.interval > 1 ? `every ${rc.interval} ` : 'every ';
    const unit = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[rc.freq];
    let s = n + unit + (rc.interval > 1 ? 's' : '');
    if (rc.freq === 'weekly' && rc.days && rc.days.length) s += ' on ' + rc.days.map(d => DAYS[d].slice(0, 3)).join(', ');
    if (rc.until) s += ' until ' + D.fmt(rc.until); return s;
  },
  occursOn(rec, date) {
    const start = rec.date || rec.plannedDate; if (!start || !D.valid(start)) return false;
    if (!Recur.active(rec)) return date === start;
    const rc = rec.recur; const iv = Math.max(1, rc.interval || 1);
    if (date < start) return false; if (rc.until && date > rc.until) return false;
    if (rec.ex && rec.ex[date] && (rec.ex[date].skip || (rec.ex[date].date && rec.ex[date].date !== date))) return false;
    if (rc.freq === 'daily') return D.diff(date, start) % iv === 0;
    if (rc.freq === 'weekly') { const days = rc.days && rc.days.length ? rc.days : [D.dow(start)]; if (!days.includes(D.dow(date))) return false; const w = Math.floor(D.diff(D.weekStart(date), D.weekStart(start)) / 7); return w % iv === 0; }
    if (rc.freq === 'monthly') { if (date.slice(8) !== start.slice(8)) return false; const m = (+date.slice(0, 4) - +start.slice(0, 4)) * 12 + (+date.slice(5, 7) - +start.slice(5, 7)); return m % iv === 0; }
    if (rc.freq === 'yearly') { if (date.slice(5) !== start.slice(5)) return false; return (+date.slice(0, 4) - +start.slice(0, 4)) % iv === 0; }
    return false;
  },
  /* occurrence object for a date, applying one-off overrides */
  instance(rec, date) { const ov = rec.ex && rec.ex[date] && !rec.ex[date].skip ? rec.ex[date] : {}; const inst = Object.assign({}, rec, ov, { occDate: ov.date || date, occKey: date, baseId: rec.id }); if (rec.plannedDate && ov.date) inst.plannedDate = ov.date; return inst; },
  expand(rec, from, to) {
    const out = []; if (!Recur.active(rec)) { const d = rec.date || rec.plannedDate; if (d && d >= from && d <= to) out.push(Recur.instance(rec, d)); return out; }
    let d = from; while (d <= to) { if (Recur.occursOn(rec, d)) out.push(Recur.instance(rec, d)); d = D.add(d, 1); }
    Object.keys(rec.ex || {}).forEach(k => { const o = rec.ex[k]; if (o && !o.skip && o.date && o.date !== k && o.date >= from && o.date <= to && (!rec.recur.until || k <= rec.recur.until)) out.push(Recur.instance(rec, k)); });
    return out.sort(byKey('occDate'));
  },
  fields(prefix = '') { return [
    { key: 'recur_freq', label: 'Repeats', type: 'select', options: Recur.freqOptions, more: true },
    { key: 'recur_interval', label: 'Every (n)', type: 'number', min: 1, step: 1, more: true, help: 'e.g. 2 = every second week' },
    { key: 'recur_days', label: 'Weekdays (weekly)', type: 'multiselect', options: [1, 2, 3, 4, 5, 6, 0].map(d => ({ value: String(d), label: DAYS[d].slice(0, 3) })), more: true },
    { key: 'recur_until', label: 'Repeat until', type: 'date', more: true },
  ]; },
  fromForm(vals, existing) {
    const recur = vals.recur_freq ? { freq: vals.recur_freq, interval: Math.max(1, Number(vals.recur_interval) || 1), days: (vals.recur_days || []).map(Number), until: vals.recur_until || '' } : null;
    ['recur_freq', 'recur_interval', 'recur_days', 'recur_until'].forEach(k => delete vals[k]);
    vals.recur = recur; if (!recur) { vals.ex = null; }
    return vals;
  },
  toForm(rec) { const rc = rec.recur || {}; return { recur_freq: rc.freq || '', recur_interval: rc.interval || 1, recur_days: (rc.days || []).map(String), recur_until: rc.until || '' }; },
  /* split a series: original ends the day before `date`, new series starts at `date` with changes */
  splitFuture(col, rec, date, changes) {
    const until = D.add(date, -1);
    if (until < (rec.date || rec.plannedDate)) { Store.put(col, Object.assign({}, rec, changes, { date: rec.date ? (changes.date || date) : undefined, plannedDate: rec.plannedDate ? (changes.plannedDate || date) : undefined })); return; }
    Store.patch(col, rec.id, { recur: Object.assign({}, rec.recur, { until }) });
    const next = Object.assign({}, rec, { id: undefined, ex: null, doneDates: [] }, changes);
    if (rec.date) next.date = changes.date || date; if (rec.plannedDate) next.plannedDate = changes.plannedDate || date;
    next.recur = Object.assign({}, rec.recur, { until: rec.recur.until || '' });
    Store.put(col, next);
  },
  setException(col, rec, date, override) { const ex = Object.assign({}, rec.ex || {}); ex[date] = override; Store.patch(col, rec.id, { ex }); },
};

/* ---------- reminders (offset stored on tasks & events) ---------- */
const REMINDER_OPTIONS = [{ value: '', label: 'No reminder' }, { value: '0', label: 'At the time' }, { value: '30', label: '30 minutes before' }, { value: '1440', label: '1 day before' }, { value: 'custom', label: 'Custom (minutes before)' }];
function reminderFields() { return [
  { key: 'reminder', label: 'Reminder', type: 'select', options: REMINDER_OPTIONS, more: true, help: 'Adding a date does not set a reminder; choose one here.' },
  { key: 'reminderCustom', label: 'Custom minutes before', type: 'number', min: 0, step: 1, more: true },
]; }
function reminderMinutes(r) { if (!r || r.reminder === '' || r.reminder == null) return null; if (r.reminder === 'custom') return Math.max(0, Number(r.reminderCustom) || 0); return Number(r.reminder); }
function reminderPill(r) { const m = reminderMinutes(r); if (m == null) return ''; const st = (r.reminderState || {}); const status = st.status || 'scheduled'; const map = { scheduled: ['Reminder set', ''], delivered: ['Reminder shown', 'ok'], failed: ['Reminder blocked', 'warn'], missed: ['Reminder missed (page was closed)', 'warn'] }; const [lab, cls] = map[status] || map.scheduled; return `<span class="pill ${cls}" title="${esc(lab)}">${icon('bell')} ${m === 0 ? 'at time' : m + 'm before'}</span>`; }

/* ---------- task helpers ---------- */
const TASK_STATUS = ['Inbox', 'Next', 'In Progress', 'Waiting', 'Done'];
const EFFORTS = ['', '15 min', '30 min', '1 h', '2 h', 'Half day', 'Full day'];
const PERSONAL_CATS = ['Appointment', 'Renewal', 'Household', 'Important date', 'Travel', 'Gift', 'Family & social', 'Career', 'Application / exam'];
const RESEARCH_KINDS = ['Thesis', 'Manuscript', 'Abstract', 'Conference', 'Poster', 'Presentation', 'Supervisor', 'Coursework', 'Other'];
const Tasks = {
  all() { return Store.all('tasks').filter(t => !t.archived); },
  open() { return Tasks.all().filter(t => t.status !== 'Done'); },
  byProject(pid) { return Store.all('tasks').filter(t => t.projectId === pid); },
  isDoneOn(t, date) { if (Recur.active(t)) return (t.doneDates || []).includes(t.occKey || date); return t.status === 'Done'; },
  occursOn(t, date) { return t.plannedDate && Recur.occursOn(Object.assign({}, t, { date: t.plannedDate }), date); },
  forDate(date) { const out = []; Tasks.all().forEach(t => { if (Recur.active(t)) { if (t.plannedDate) Recur.expand(Object.assign({}, t, { date: t.plannedDate }), date, date).forEach(i => out.push(i)); } else if (t.plannedDate === date || t.dueDate === date) out.push(t); }); return out; },
  todayList(date = D.today()) { const list = Tasks.forDate(date).filter(t => !Tasks.isDoneOn(t, date)); const focus = Tasks.open().filter(t => t.focusDate === date && !list.find(x => x.id === t.id)); return focus.concat(list); },
  overdue(today = D.today()) { return Tasks.open().filter(t => !Recur.active(t) && ((t.plannedDate && t.plannedDate < today) || (t.dueDate && t.dueDate < today))); },
  deadlines(from, to) { return Tasks.open().filter(t => t.dueDate && t.dueDate >= from && t.dueDate <= to).sort(byKey('dueDate')); },
  toggle(id, date) {
    const t = Store.get('tasks', id); if (!t) return;
    if (Recur.active(t) && date) { const dd = new Set(t.doneDates || []); const was = dd.has(date); if (was) dd.delete(date); else dd.add(date); Store.patch('tasks', id, { doneDates: Array.from(dd) }); if (!was) toast('Done for today', { undo: () => { dd.delete(date); Store.patch('tasks', id, { doneDates: Array.from(dd) }); } }); return; }
    const was = t.status === 'Done'; const prev = t.status;
    Store.patch('tasks', id, { status: was ? (t.prevStatus || 'Next') : 'Done', prevStatus: was ? null : prev, completedAt: was ? null : Date.now(), focusDate: was ? t.focusDate : null });
    if (!was) toast('Completed', { undo: () => Store.patch('tasks', id, { status: prev, completedAt: null }) });
  },
  summary(t) { const bits = []; if (t.plannedDate) bits.push(`Planned ${D.rel(t.plannedDate)}${t.startTime ? ' ' + D.fmtTime(t.startTime) : ''}`); if (t.dueDate) bits.push(`Due ${D.rel(t.dueDate)}`); return bits.join(' · '); },
};
function hasNotes(r) { return !!((r.doc && Blocks.hasContent(r.doc)) || (r.notes && String(r.notes).trim())); }
function taskRow(t, opts = {}) {
  const date = t.occDate || opts.date || D.today();
  const done = Tasks.isDoneOn(t, date);
  const today = D.today();
  const proj = t.projectId ? Store.get('projects', t.projectId) : null;
  const overduePlan = !done && t.plannedDate && !Recur.active(t) && t.plannedDate < today;
  const overdueDue = !done && t.dueDate && t.dueDate < today;
  return `<div class="item ${done ? 'done' : ''}" draggable="${opts.drag ? 'true' : 'false'}" data-dragid="${t.id}">
    <input type="checkbox" class="cb" aria-label="Complete ${esc(t.title)}" data-act="taskToggle" data-id="${t.baseId || t.id}" data-date="${t.occKey || date}" ${done ? 'checked' : ''}>
    <div class="body"><div class="title" data-act="edit" data-col="tasks" data-id="${t.baseId || t.id}">${t.focusDate === today && !done ? icon('star', 'inl') + ' ' : ''}${esc(t.title)}</div>
      <div class="meta"><span class="prio ${t.priority}" title="${esc(t.priority)} priority"></span>${opts.hideArea ? '' : areaChip(t.area)}${proj && !opts.hideProject ? `<button type="button" class="pill proj-pill" data-act="projectOpen" data-id="${proj.id}" title="Open project"><i style="background:${Projects.color(proj)}"></i>${esc(proj.name)}</button>` : ''}${!proj && Projects.forTask(t.baseId || t.id) ? `<button type="button" class="pill proj-pill" data-act="projectOpen" data-id="${Projects.forTask(t.baseId || t.id).id}" title="This task has a project">${icon('layers')} Project</button>` : ''}${t.status !== 'Next' && t.status !== 'Done' ? `<span class="pill">${esc(t.status)}</span>` : ''}
      ${t.plannedDate ? `<span class="pill planned ${overduePlan ? 'danger' : ''}">${Recur.active(t) ? icon('refresh') + ' ' : ''}Planned ${esc(D.rel(t.occDate || t.plannedDate))}${t.startTime ? ' · ' + D.fmtTime(t.startTime) : ''}</span>` : ''}
      ${t.dueDate ? `<span class="pill due ${overdueDue ? '' : ''}">Due ${esc(D.rel(t.dueDate))}${overdueDue ? ' (overdue)' : ''}</span>` : ''}
      ${t.effort ? `<span class="faint">${esc(t.effort)}</span>` : ''}${reminderPill(t)}${hasNotes(t) ? `<span class="faint has-notes" title="Has notes">${icon('note')}</span>` : ''}${demoTag(t)}</div></div>
    ${menuBtn('tasks', t.baseId || t.id)}</div>`;
}
Object.assign(Actions, {
  taskToggle(d) { Tasks.toggle(d.id, d.date); },
  taskQuickAdd(d, el) {
    const input = el.tagName === 'INPUT' ? el : $('input', el.closest('.quickadd')); const title = input.value.trim(); if (!title) return;
    const last = Store.all('tasks').filter(t => t.title === title && Date.now() - t.createdAt < 3000); if (last.length) { input.value = ''; return; }
    const t = { title, area: d.area || 'other', status: d.status || 'Inbox', priority: 'Medium' };
    if (d.qaPick) { const box = el.closest('.quickadd'); const fsel = box && $('[data-qa-for]', box), wsel = box && $('[data-qa-when]', box);
      if (fsel) { t.area = fsel.value; applyAreaOrProject(t); if (!t.projectId) delete t.projectId; }
      const w = wsel ? wsel.value : 'today'; if (w === 'today') { d = Object.assign({}, d, { planned: 'today' }); t.status = 'Next'; } else if (w === 'tomorrow') { d = Object.assign({}, d, { planned: 'tomorrow' }); t.status = 'Next'; } else if (w === 'anytime') t.status = 'Next'; else t.status = 'Inbox'; }
    if (d.planned) t.plannedDate = d.planned === 'today' ? D.today() : d.planned === 'tomorrow' ? D.add(D.today(), 1) : d.planned;
    if (d.project) t.projectId = d.project; if (d.category) t.category = d.category; if (d.kind) t.kind = d.kind;
    if (t.plannedDate && t.status === 'Inbox') t.status = 'Next';
    const saved = Store.put('tasks', t); input.value = ''; toast('Task added', { undo: () => Store.remove('tasks', saved.id) }); setTimeout(() => { const n = $('#' + CSS.escape(input.id)); if (n) n.focus(); }, 60);
  },
  taskFocus(d) { const t = Store.get('tasks', d.id); const today = D.today(); const on = t.focusDate === today; if (!on && Tasks.open().filter(x => x.focusDate === today).length >= 3) { toast('You already have three priorities for today'); return; } Store.patch('tasks', d.id, { focusDate: on ? null : today, status: on ? t.status : (t.status === 'Inbox' ? 'Next' : t.status) }); },
  taskPlan(d) { const t = Store.get('tasks', d.id); if (!t) return; const prev = t.plannedDate; Store.patch('tasks', d.id, { plannedDate: d.date, status: t.status === 'Inbox' ? 'Next' : t.status }); toast(`Planned for ${D.rel(d.date)}`, { undo: () => Store.patch('tasks', d.id, { plannedDate: prev }) }); },
  taskPickDate(d) { pickDate('Reschedule', D.today(), date => Actions.taskPlan({ id: d.id, date })); },
  taskStatus(d) { Store.patch('tasks', d.id, { status: d.status, completedAt: d.status === 'Done' ? Date.now() : null }); },
  taskUnplan(d) { const t = Store.get('tasks', d.id); const prev = { plannedDate: t.plannedDate, startTime: t.startTime, endTime: t.endTime }; Store.patch('tasks', d.id, { plannedDate: '', startTime: '', endTime: '' }); toast('Removed from calendar', { undo: () => Store.patch('tasks', d.id, prev) }); },
});
function pickDate(title, value, onPick) {
  const h = Modal.open({ title, size: 'narrow', html: `<div class="stack"><div class="chips"><button class="chipbtn" type="button" data-d="${D.today()}">Today</button><button class="chipbtn" type="button" data-d="${D.add(D.today(), 1)}">Tomorrow</button><button class="chipbtn" type="button" data-d="${D.add(D.weekStart(D.today()), 7)}">Next Monday</button></div><input type="date" class="input" id="pickDate" value="${esc(value || '')}"></div>`, foot: `<button class="btn" type="button" data-close>Cancel</button><button class="btn primary" type="button" data-ok>Choose</button>` });
  h.el.addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) { h.close(); onPick(b.dataset.d); } });
  $('[data-ok]', h.el).onclick = () => { const v = $('#pickDate', h.el).value; if (!D.valid(v)) { toast('Pick a date'); return; } h.close(); onPick(v); };
}

Schemas.tasks = {
  label: 'Task', titleKey: 'title',
  defaults: () => ({ status: 'Inbox', priority: 'Medium', area: 'other' }),
  fields: rec => [
    { key: 'title', label: 'Task', required: true, placeholder: 'What needs doing?' },
    { key: 'area', label: 'Area or project', type: 'select', options: () => areaOrProjectOptions(rec && rec.projectId, rec && rec.area), help: 'Pick a life area, or one of your projects' },
    { key: 'plannedDate', label: 'Planned date (optional)', type: 'date', help: 'When you mean to work on it' },
    { key: 'dueDate', label: 'Deadline', type: 'deadline', help: 'Only for a real, hard deadline' },
    { key: 'priority', label: 'Priority', type: 'select', options: ['High', 'Medium', 'Low'] },
    { key: 'status', label: 'Status', type: 'select', options: TASK_STATUS },
    { key: 'startTime', label: 'Start time', type: 'time', more: true },
    { key: 'endTime', label: 'End time', type: 'time', more: true },
    { key: 'effort', label: 'Estimated effort', type: 'select', options: EFFORTS, more: true },
    { key: 'focusToday', label: "Today's priority", type: 'check', text: 'Mark as one of today’s three priorities', more: true },
    { key: 'category', label: 'Life admin category', type: 'select', blank: '—', options: PERSONAL_CATS, more: true, help: 'For Personal & Life Admin tasks' },
    { key: 'kind', label: 'Research deadline type', type: 'select', blank: '—', options: RESEARCH_KINDS, more: true, help: 'For Research tasks' },
    ...Recur.fields(),
    ...reminderFields(),
  ],
  doc: true, docLabel: 'Notes', docClear: ['notes'],
  docFrom: r => r.notes && String(r.notes).trim() ? Blocks.fromText(r.notes) : null,
  beforeSave(m, prev) {
    if (String(m.area || '').startsWith('proj:')) applyAreaOrProject(m); else if (prev && prev.projectId && m.area !== undefined && !String(m.area).startsWith('proj:')) { const wasProj = Store.get('projects', prev.projectId); if (wasProj) m.projectId = ''; }
    const today = D.today();
    if (m.focusToday) m.focusDate = today; else if (prev && prev.focusDate === today) m.focusDate = null; delete m.focusToday;
    Recur.fromForm(m, prev);
    if (m.recur && !m.plannedDate) m.plannedDate = today;
    if (m.status === 'Done' && !m.completedAt) m.completedAt = Date.now(); if (m.status !== 'Done') m.completedAt = null;
    if (prev && (reminderMinutes(m) !== reminderMinutes(prev) || m.plannedDate !== prev.plannedDate || m.startTime !== prev.startTime)) m.reminderState = null;
    if (m.status === 'Inbox' && (m.plannedDate || m.dueDate)) m.status = 'Next';
  },
  menu(t) { const today = D.today(); return [
    { label: t.focusDate === today ? "Remove today's priority" : "Make today's priority", icon: 'star', act: () => Actions.taskFocus({ id: t.id }) },
    { label: 'Plan for today', icon: 'calendar', act: () => Actions.taskPlan({ id: t.id, date: today }) },
    { label: 'Plan for tomorrow', icon: 'calendar', act: () => Actions.taskPlan({ id: t.id, date: D.add(today, 1) }) },
    { label: 'Pick a date…', icon: 'calendar', act: () => Actions.taskPickDate({ id: t.id }) },
    ...(t.plannedDate ? [{ label: 'Remove planned date', icon: 'x', act: () => Actions.taskUnplan({ id: t.id }) }] : []),
    { label: 'Move to Waiting', icon: 'clock', act: () => Actions.taskStatus({ id: t.id, status: 'Waiting' }) },
    { label: 'Move to Inbox', icon: 'list', act: () => Actions.taskStatus({ id: t.id, status: 'Inbox' }) },
    { label: 'Add to a project…', icon: 'layers', act: () => Actions.taskToProject({ id: t.id }) },
    { label: Projects.forTask(t.id) ? 'Open its project' : 'Turn into a project', icon: 'layers', act: () => Actions.taskMakeProject({ id: t.id }) },
    { hr: true },
  ]; },
};
Schemas.tasks.loadValues = r => Object.assign(Recur.toForm(r), { focusToday: r.focusDate === D.today() }, r.projectId && Store.get('projects', r.projectId) ? { area: 'proj:' + r.projectId } : {});

/* ---------- projects ---------- */
const PROJECT_STATUS = ['Planned', 'Active', 'Paused', 'Completed'];
const Projects = {
  /* a colour someone picked looks the same in every theme; otherwise the theme hands one out */
  color(p) { if (p.color != null) return SPACE_COLORS[p.color % SPACE_COLORS.length]; return `var(--pj-${Math.abs([...String(p.id)].reduce((h, c) => h * 31 + c.charCodeAt(0) | 0, 7)) % SPACE_COLORS.length})`; },
  forTask(tid) { return Store.all('projects').find(p => !p.archived && p.taskId === tid) || null; },
  lastTouched(p) { const t = Math.max(p.updatedAt || 0, p.createdAt || 0, ...Tasks.byProject(p.id).map(t => t.updatedAt || 0)); return t || Date.now(); },
  active() { return Store.all('projects').filter(p => !p.archived && p.status === 'Active'); },
  progress(p) { const ts = Tasks.byProject(p.id).filter(t => !t.archived); const done = ts.filter(t => t.status === 'Done').length; return { total: ts.length, done, pct: ts.length ? done / ts.length * 100 : 0 }; },
  nextAction(p) { if (p.nextActionId) { const t = Store.get('tasks', p.nextActionId); if (t && t.status !== 'Done') return t; } return Tasks.byProject(p.id).filter(t => t.status !== 'Done' && !t.archived).sort((a, b) => (a.plannedDate || '9') > (b.plannedDate || '9') ? 1 : -1)[0] || null; },
};
Schemas.projects = {
  label: 'Project', titleKey: 'name',
  defaults: () => ({ status: 'Active', area: 'other' }),
  fields: rec => [
    { key: 'name', label: 'Project', required: true },
    { key: 'area', label: 'Area', type: 'select', options: r => areaOptions(r && r.area) },
    { key: 'outcome', label: 'Desired outcome', type: 'textarea', rows: 2, placeholder: 'What will be true when this is done?' },
    { key: 'status', label: 'Status', type: 'select', options: PROJECT_STATUS },
    { key: 'targetDate', label: 'Target date (optional)', type: 'date' },
    { key: 'taskId', label: 'Part of a task (optional)', type: 'select', blank: '— none —', options: () => Tasks.open().map(t => ({ value: t.id, label: t.title })) },
    { key: 'nextActionId', label: 'Next action', type: 'select', blank: '— pick from its tasks —', options: () => Tasks.byProject(rec.id).filter(t => t.status !== 'Done').map(t => ({ value: t.id, label: t.title })), more: true },
    { key: 'goalId', label: 'Related goal', type: 'select', blank: '— none —', options: () => Store.all('goals').map(g => ({ value: g.id, label: g.title })), more: true },
    ...(rec.area === 'research' ? [{ key: 'kind', label: 'Research project type', type: 'select', blank: '—', options: ['Experiment series', 'Manuscript', 'Abstract', 'Poster', 'Presentation', 'Thesis chapter', 'Other'], more: true }] : []),
    { key: 'purpose', label: 'Purpose (why this matters)', type: 'textarea', rows: 2, more: true },
    { key: 'definitionOfDone', label: 'Definition of done', type: 'textarea', rows: 2, more: true },
  ],
  doc: true, docLabel: 'Project notes', docClear: ['notes'],
  docFrom: r => r.notes && String(r.notes).trim() ? Blocks.fromText(r.notes) : null,
  menu(p) { return [{ label: 'Open project', icon: 'layers', act: () => Actions.projectOpen({ id: p.id }) }]; },
  customOpen: (rec, defaults) => { if (rec) Actions.projectOpen({ id: rec.id }); else Actions.projectNew(defaults || {}); return true; },
};
/* ---------- notes ---------- */
const NOTE_TYPES = ['Idea', 'Meeting', 'Journal', 'Reference', 'Other'];
Schemas.notes = {
  label: 'Note', titleKey: 'title', size: 'wide',
  defaults: () => ({ type: 'Idea', area: 'other', date: D.today() }),
  fields: rec => [
    { key: 'title', label: 'Title', required: true },
    { key: 'type', label: 'Type', type: 'select', options: NOTE_TYPES },
    { key: 'area', label: 'Area', type: 'select', options: r => areaOptions(r && r.area) },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'projectId', label: 'Project', type: 'select', blank: '— none —', options: () => Store.all('projects').filter(p => !p.archived).map(p => ({ value: p.id, label: p.name })), more: true },
    { key: 'tags', label: 'Tags', type: 'tags', more: true, placeholder: 'e.g. coding, methods' },
    { key: 'links', label: 'Source links (one per line)', type: 'textarea', rows: 2, more: true },
  ],
  doc: true, docLabel: false, docClear: ['content'], docPlaceholder: "Start writing… press '/' for headings, to-dos, toggles, quotes, images",
  docFrom: r => { const d = r.content && String(r.content).trim() ? Blocks.fromText(r.content) : null; const imgs = Store.all('media').filter(m => m.ownerCol === 'notes' && m.ownerId === r.id && m.kind === 'image'); if (!d && !imgs.length) return null; const blocks = d ? d.blocks : []; imgs.forEach(m => blocks.push({ type: 'image', mediaId: m.id, caption: m.caption || '' })); return { blocks }; },
  menu(n) { return [
    { label: 'Create task from note', icon: 'tasks', act: () => openRecord('tasks', null, { title: n.title, area: n.area, noteId: n.id, projectId: n.projectId || '' }) },
    { label: 'Create project from note', icon: 'layers', act: () => openRecord('projects', null, { name: n.title, area: n.area, noteId: n.id, outcome: '' }) },
  ]; },
};
function docImages(r, max = 3) { const ids = r.doc && Array.isArray(r.doc.blocks) ? r.doc.blocks.filter(b => b.type === 'image' && b.mediaId).map(b => b.mediaId) : Store.all('media').filter(x => x.ownerCol === r.col && x.ownerId === r.id && x.kind === 'image').map(m => m.id); return ids.slice(0, max).map(id => Store.get('media', id)).filter(Boolean); }
Object.assign(Actions, {
  mediaDel(d, el) { const m = Store.get('media', d.id); Store.remove('media', d.id); const wrap = el.closest('.media-item'); if (wrap) wrap.remove(); toast('Removed', { undo: () => Store.put('media', m) }); },
});
function noteCard(n) {
  const linked = Store.all('tasks').filter(t => t.noteId === n.id).concat(Store.all('projects').filter(p => p.noteId === n.id));
  const proj = n.projectId ? Store.get('projects', n.projectId) : null; const imgs = docImages(n); const text = docText(n, 'content');
  return `<div class="card tight stack-s note-card"><div class="row-nw between"><div class="title grow" style="font-weight:600;cursor:pointer" data-act="edit" data-col="notes" data-id="${n.id}">${esc(n.title || 'Untitled')}</div>${menuBtn('notes', n.id)}</div>
    <div class="row small"><span class="pill">${esc(n.type)}</span>${areaChip(n.area)}<span class="faint">${esc(D.fmt(n.date))}</span>${proj ? `<span class="pill">${esc(proj.name)}</span>` : ''}${(n.tags || []).map(t => `<span class="pill">${esc(t)}</span>`).join('')}${demoTag(n)}</div>
    ${text ? `<div class="small muted clamp3">${esc(text)}</div>` : ''}
    ${imgs.length ? `<div class="media-grid">${imgs.slice(0, 3).map(x => `<div class="media-item"><img src="${x.dataUrl}" alt=""></div>`).join('')}</div>` : ''}
    ${linked.length ? `<div class="small"><span class="muted">Linked:</span> ${linked.map(l => `<span class="title" style="font-weight:500" data-act="edit" data-col="${l.col}" data-id="${l.id}">${esc(l.title || l.name)}</span>`).join(' · ')}</div>` : ''}
  </div>`;
}

/* ---------- Tasks page ---------- */
const TASK_VIEWS = [
  { id: 'inbox', label: 'Inbox' }, { id: 'today', label: 'Today' }, { id: 'tomorrow', label: 'Tomorrow' }, { id: 'week', label: 'This week' }, { id: 'deadlines', label: 'Deadlines' }, { id: 'overdue', label: 'Overdue' }, { id: 'unscheduled', label: 'Unscheduled' }, { id: 'waiting', label: 'Waiting' }, { id: 'area', label: 'By area' }, { id: 'completed', label: 'Completed' }, { id: 'archived', label: 'Archived' },
];
function taskViewItems(view) {
  const today = D.today(), tomorrow = D.add(today, 1), ws = D.weekStart(today), we = D.add(ws, 6);
  switch (view) {
    case 'inbox': return Tasks.open().filter(t => t.status === 'Inbox');
    case 'today': return Tasks.todayList(today);
    case 'tomorrow': return Tasks.forDate(tomorrow).filter(t => !Tasks.isDoneOn(t, tomorrow));
    case 'week': { const out = []; D.range(ws, we).forEach(d => Tasks.forDate(d).forEach(t => { if (!out.find(x => (x.baseId || x.id) === (t.baseId || t.id) && x.occDate === t.occDate) && !Tasks.isDoneOn(t, d)) out.push(Object.assign({}, t, { occDate: d })); })); return out.sort((a, b) => (a.occDate || a.plannedDate || a.dueDate) > (b.occDate || b.plannedDate || b.dueDate) ? 1 : -1); }
    case 'deadlines': return Tasks.deadlines(today, D.add(today, 365));
    case 'overdue': return Tasks.overdue(today);
    case 'unscheduled': return Tasks.open().filter(t => !t.plannedDate && !t.dueDate && t.status !== 'Waiting' && t.status !== 'Inbox');
    case 'waiting': return Tasks.open().filter(t => t.status === 'Waiting');
    case 'area': return Tasks.open();
    case 'completed': return Tasks.all().filter(t => t.status === 'Done').sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
    case 'archived': return Store.all('tasks').filter(t => t.archived);
  }
  return [];
}
/* ---------- tasks: one organised list instead of many tabs ---------- */
function taskMatchesFor(t, f) { if (!f) return true; if (f.startsWith('p:')) return t.projectId === f.slice(2); if (f.startsWith('a:')) return (t.area || 'other') === f.slice(2); return true; }
function taskBuckets(f) {
  const today = D.today(), tom = D.add(today, 1), wk = D.add(today, 7); const seen = new Set();
  const take = (list, d) => list.filter(t => taskMatchesFor(t, f)).filter(t => { const base = t.baseId || t.id; const rec = Recur.active(Store.get('tasks', base) || t); const k = rec ? base + '|' + (t.occDate || d || '') : base; if (seen.has(k)) return false; seen.add(k); return true; });
  const B = {};
  B.overdue = take(Tasks.overdue(today));
  B.today = take(Tasks.todayList(today), today).sort((a, b) => (b.focusDate === today) - (a.focusDate === today) || (a.startTime || '99').localeCompare(b.startTime || '99'));
  B.tomorrow = take(Tasks.forDate(tom).filter(t => !Tasks.isDoneOn(t, tom)), tom);
  const week = []; D.range(D.add(today, 2), wk).forEach(d => Tasks.forDate(d).filter(t => !Tasks.isDoneOn(t, d)).forEach(t => week.push(Object.assign({}, t, { occDate: d })))); B.week = take(week).sort((a, b) => a.occDate.localeCompare(b.occDate));
  const open = Tasks.open().filter(t => !Recur.active(t));
  B.later = take(open.filter(t => (t.plannedDate && t.plannedDate > wk) || (!t.plannedDate && t.dueDate && t.dueDate > wk))).map(t => Object.assign({}, t, { occDate: t.plannedDate || t.dueDate })).sort((a, b) => a.occDate.localeCompare(b.occDate));
  B.inbox = take(open.filter(t => t.status === 'Inbox'));
  B.waiting = take(open.filter(t => t.status === 'Waiting'));
  B.anytime = take(open.filter(t => !t.plannedDate && !t.dueDate && t.status !== 'Waiting'));
  return B;
}
const TASK_SECTIONS = [
  { id: 'overdue', label: 'Overdue', icon: 'alert', open: true },
  { id: 'today', label: 'Today', icon: 'sun', open: true, always: true },
  { id: 'tomorrow', label: 'Tomorrow', icon: 'calendar', open: true },
  { id: 'week', label: 'Next 7 days', icon: 'calendar', open: true, dated: true },
  { id: 'later', label: 'Later', icon: 'calendar', open: false, dated: true },
  { id: 'inbox', label: 'Inbox — to sort', icon: 'list', open: true },
  { id: 'anytime', label: 'Anytime (no date)', icon: 'tasks', open: false },
  { id: 'waiting', label: 'Waiting on others', icon: 'clock', open: false },
];
function taskForOptions(v) { const ps = Store.all('projects').filter(p => !p.archived && p.status !== 'Completed').sort((a, b) => (a.name || '').localeCompare(b.name || '')); return `<option value="">Everything</option><optgroup label="Projects">${ps.map(p => `<option value="p:${p.id}" ${v === 'p:' + p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup><optgroup label="Life areas">${areaOptions(String(v || '').slice(2)).map(o => `<option value="a:${o.value}" ${v === 'a:' + o.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</optgroup>`; }
function renderTasksTab() {
  const mode = UI.get('taskMode') || 'upcoming'; const f = UI.get('taskFor') || ''; const today = D.today();
  const fp = f.startsWith('p:') ? f.slice(2) : ''; const fa = f.startsWith('a:') ? f.slice(2) : '';
  const quick = `<div class="quickadd tk-qa"><input class="input" id="qa_tasks" placeholder="Add a task… (Enter)" data-enter="taskQuickAdd" data-qa-pick="1" autocomplete="off">
    <select class="select sm" data-qa-for aria-label="Area or project">${optList(areaOrProjectOptions(fp, fa), fp ? 'proj:' + fp : fa || UI.get('qaFor') || 'other')}</select>
    <select class="select sm" data-qa-when aria-label="When">${optList([{ value: 'today', label: 'Today' }, { value: 'tomorrow', label: 'Tomorrow' }, { value: 'anytime', label: 'No date' }, { value: 'inbox', label: 'Inbox' }], UI.get('qaWhen') || 'today')}</select>
    <button class="btn primary" type="button" data-act="taskQuickAdd" data-qa-pick="1">${icon('plus')} Add</button><button class="btn icon" type="button" data-act="new" data-col="tasks" aria-label="Full form" title="Full form (dates, deadline, repeat…)">${icon('edit')}</button></div>`;
  const head = `<div class="tk-bar"><div class="segmented" role="group" aria-label="View">${[['upcoming', 'By day'], ['groups', 'Area & project'], ['done', 'Done']].map(([k, l]) => `<button type="button" data-act="setUi" data-k="taskMode" data-v="${k}" aria-pressed="${mode === k}">${l}</button>`).join('')}</div>
    ${mode === 'upcoming' ? `<label class="tk-for"><span class="small muted">Show</span><select class="select sm" data-task-for aria-label="Show tasks for">${taskForOptions(f)}</select></label>` : ''}</div>`;
  let body;
  if (mode === 'groups') {
    const open = Tasks.open().filter(t => !Recur.active(t) || t.plannedDate);
    const projs = Store.all('projects').filter(p => !p.archived && p.status === 'Active').sort((a, b) => Tasks.byProject(b.id).filter(t => t.status !== 'Done').length - Tasks.byProject(a.id).filter(t => t.status !== 'Done').length);
    const byArea = {}; open.filter(t => !t.projectId || !Store.get('projects', t.projectId)).forEach(t => { (byArea[t.area || 'other'] = byArea[t.area || 'other'] || []).push(t); });
    const card = (kind, id, title, color, list, extra) => { const sorted = list.slice().sort((a, b) => (a.plannedDate || a.dueDate || '9999').localeCompare(b.plannedDate || b.dueDate || '9999')); const shown = UI.get('tkAll_' + id) ? sorted : sorted.slice(0, 6);
      return `<div class="card tk-group" style="--pc:${color}"><div class="tk-gh">${title}<span class="faint small num">${list.length || ''}</span></div>
        <div class="list">${shown.map(t => taskRow(t, { hideArea: kind === 'a', hideProject: kind === 'p', date: t.plannedDate || t.dueDate })).join('') || '<p class="small muted">Nothing open.</p>'}</div>${sorted.length > 6 ? `<button class="btn ghost sm" type="button" data-act="setUi" data-k="tkAll_${id}" data-v="${UI.get('tkAll_' + id) ? '' : '1'}">${UI.get('tkAll_' + id) ? 'Show less' : `Show all ${sorted.length}`}</button>` : ''}
        <div class="quickadd sm"><input class="input sm" id="qa_g_${id}" placeholder="+ Add" data-enter="taskQuickAdd" ${extra} data-status="Next" autocomplete="off"></div></div>`; };
    body = `<div class="tk-groups">${projs.map(p => card('p', p.id, `<button type="button" class="tk-gt" data-act="projectOpen" data-id="${p.id}"><span class="pj-dot" style="--pc:${Projects.color(p)}"></span>${esc(p.name)}</button>`, Projects.color(p), open.filter(t => t.projectId === p.id), `data-project="${p.id}" data-area="${esc(p.area || 'other')}"`)).join('')}
      ${Object.keys(byArea).sort((a, b) => byArea[b].length - byArea[a].length).map(a => card('a', a, `<span class="tk-gt">${areaChip(a)}</span>`, `var(--t-${a})`, byArea[a], `data-area="${esc(a)}"`)).join('')}</div>
      ${!projs.length && !Object.keys(byArea).length ? emptyState('Nothing open. Enjoy it.') : ''}`;
  } else if (mode === 'done') {
    const done = taskViewItems('completed'); const arch = taskViewItems('archived');
    body = `<div class="card"><div class="list">${done.length ? done.slice(0, UI.get('tkDoneAll') ? 500 : 40).map(t => taskRow(t, { date: t.completedAt ? TT_dateOf(t.completedAt) : '' })).join('') : emptyState('Nothing completed yet.')}</div>${done.length > 40 && !UI.get('tkDoneAll') ? `<button class="btn ghost sm" type="button" data-act="setUi" data-k="tkDoneAll" data-v="1">Show all ${done.length}</button>` : ''}</div>
      ${arch.length ? `<details class="card" data-ukey="tk_arch" ${openAttr('tk_arch', false)}><summary class="small muted" style="cursor:pointer">Archived (${arch.length})</summary><div class="list">${arch.map(t => taskRow(t)).join('')}</div></details>` : ''}`;
  } else {
    const B = taskBuckets(f); const total = TASK_SECTIONS.reduce((n, sct) => n + B[sct.id].length, 0);
    body = `<div class="tk-secs">${TASK_SECTIONS.map(sct => { const list = B[sct.id]; if (!list.length && !sct.always) return ''; const focus = sct.id === 'today' ? list.filter(t => t.focusDate === today).length : 0;
      return `<details class="card tk-sec tk-${sct.id}" data-ukey="tk_${sct.id}" ${openAttr('tk_' + sct.id, sct.open)}><summary><span class="tk-h">${icon(sct.icon)} ${sct.label}${sct.id === 'today' ? ` <span class="tiny muted">${esc(D.fmt(today, 'short'))}</span>` : ''}</span><span class="tk-n num">${list.length || ''}</span></summary>
        <div class="list">${list.length ? list.map(t => taskRow(t, sct.dated ? { date: t.occDate } : {})).join('') : `<p class="small muted tk-empty">${f ? 'Nothing for today here.' : 'Nothing planned for today. Add one above, or pull something in from below.'}</p>`}</div>
        ${focus ? '' : ''}</details>`; }).join('')}</div>
      ${total ? '' : emptyState(f ? 'No open tasks for this.' : 'All clear — nothing to do. 🎉')}`;
  }
  return `<div class="stack">${quick}${head}${body}</div>`;
}
function TT_dateOf(ms) { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
document.addEventListener('change', e => {
  const s = e.target.closest && e.target.closest('[data-task-for]'); if (s) { UI.set('taskFor', s.value); bump(); return; }
  const q = e.target.closest && e.target.closest('[data-qa-for],[data-qa-when]'); if (q) UI.set(q.hasAttribute('data-qa-for') ? 'qaFor' : 'qaWhen', q.value);
});
function renderNotesTab() {
  const type = UI.get('noteType') || 'All';
  const list = Store.all('notes').filter(n => !n.archived && (type === 'All' || n.type === type)).sort(byKey('date', -1));
  return `<div class="stack"><div class="row between"><div class="chips">${['All'].concat(NOTE_TYPES).map(s => `<button class="chipbtn" type="button" aria-pressed="${s === type}" data-act="setUi" data-k="noteType" data-v="${s}">${s}</button>`).join('')}</div><button class="btn primary" type="button" data-act="new" data-col="notes">${icon('plus')} New note</button></div>
    ${list.length ? `<div class="grid grid-3">${list.map(noteCard).join('')}</div>` : emptyState('No notes yet. Ideas, meeting notes, journal entries and references all live here.', `<button class="btn primary" type="button" data-act="new" data-col="notes">Write a note</button>`)}</div>`;
}
registerPage({
  id: 'tasks', title: 'Tasks', icon: 'tasks',
  render(params) {
    if (params && params.tab) { UI.set('tasks', params.tab); App.params = {}; }
    if (params && params.tab === 'projects') { App.go('projects'); return ''; }
    const tab = UI.get('tasks') === 'notes' ? 'notes' : 'tasks';
    return `<div class="page-head"><div><h1>Tasks & notes</h1><p>Everything you need to do, in one place. Projects have their own pages.</p></div><button class="btn sm" type="button" data-act="nudgeOpen" title="To-do reminders">${icon('bell')} ${Nudge.cfg().on ? esc(fmtNudgeTimes()) : 'Reminders off'}</button></div>
      ${tabsHtml('tasks', [{ id: 'tasks', label: 'Tasks', count: Tasks.open().length }, { id: 'notes', label: 'Notes & ideas', count: Store.all('notes').filter(n => !n.archived).length }], tab)}
      ${tab === 'notes' ? renderNotesTab() : renderTasksTab()}`;
  },
});
registerPage({ id: 'notes', title: 'Notes & Ideas', icon: 'note', render() { UI.set('tasks', 'notes'); return Pages.tasks.render({}); } });

QuickCapture.register({ label: 'Task', icon: 'tasks', desc: 'Lands in Inbox', act: () => openRecord('tasks', null, {}, { crumb: 'Quick task', submitLabel: 'Add to inbox' }) });
QuickCapture.register({ label: 'Note or idea', icon: 'note', desc: 'Capture a thought', act: () => openRecord('notes', null, {}, { crumb: 'Quick note', focusEditor: false }) });
registerSearch(q => Tasks.all().filter(t => matchText(q, t.title, docText(t, 'notes'))).map(t => ({ kind: 'Task', title: t.title, sub: Tasks.summary(t) || areaLabel(t.area), open: () => openRecord('tasks', t.id) })));
registerSearch(q => Store.all('projects').filter(p => matchText(q, p.name, p.outcome, docText(p, 'notes'))).map(p => ({ kind: 'Project', title: p.name, sub: p.status, open: () => Actions.projectOpen({ id: p.id }) })));
registerSearch(q => Store.all('notes').filter(n => matchText(q, n.title, docText(n, 'content'), (n.tags || []).join(' '))).map(n => ({ kind: 'Note', title: n.title, sub: n.type, open: () => openRecord('notes', n.id) })));

