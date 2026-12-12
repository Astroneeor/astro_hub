/* ===== research.js ===== */
/* MSc & Research: priorities, experiments, literature, supervisor meetings, templates, notes */
'use strict';

const EXP_STATUS = ['Planned', 'Running', 'Done', 'Abandoned'];
/* Turn old separate text boxes into one notes page: a heading per section, action lines become to-dos. */
function sectionsDoc(sections) {
  const blocks = [];
  sections.forEach(([label, text, asTodos]) => {
    const t = String(text || '').trim(); if (!t) return;
    blocks.push({ type: 'h3', html: esc(label), indent: 0 });
    if (asTodos) t.split('\n').map(l => l.trim().replace(/^[-*•]\s*/, '').replace(/^\[( |x)\]\s*/i, '')).filter(Boolean).forEach(l => blocks.push({ type: 'todo', html: esc(l), checked: false, indent: 0 }));
    else Blocks.fromText(t).blocks.forEach(b => blocks.push(b));
  });
  return blocks.length ? { v: 1, blocks } : null;
}
const PAPER_STATUS = ['To read', 'Reading', 'Read', 'Skimmed'];
Schemas.experiments = {
  label: 'Experiment', titleKey: 'name', size: 'wide',
  defaults: () => ({ status: 'Planned', date: D.today() }),
  fields: () => [
    { key: 'name', label: 'Experiment name / ID', required: true, placeholder: 'e.g. exp-042 lesion-seg unet-3d' },
    { key: 'status', label: 'Status', type: 'select', options: EXP_STATUS },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'projectId', label: 'Project', type: 'select', blank: '— none —', options: () => Store.all('projects').filter(p => !p.archived && p.area === 'research').map(p => ({ value: p.id, label: p.name })) },
    { key: 'question', label: 'Question or hypothesis', type: 'textarea', rows: 2 },
    { key: 'cohort', label: 'Cohort identifier', placeholder: 'e.g. internal MS cohort v3 (n=…)' },
    { key: 'model', label: 'Model or method' },
    { key: 'preproc', label: 'Preprocessing version' },
    { key: 'split', label: 'Split & validation strategy', placeholder: 'e.g. 5-fold CV, patient-level' },
    { key: 'config', label: 'Configuration / hyperparameters', type: 'textarea', rows: 2, more: true },
    { key: 'changed', label: 'Lab log — What changed?', type: 'textarea', rows: 2, more: true },
    { key: 'why', label: 'Why did I change it?', type: 'textarea', rows: 2, more: true },
    { key: 'metrics', label: 'Results & metrics', type: 'textarea', rows: 2, more: true, placeholder: 'e.g. Dice 0.00 (val), AUC 0.00 — one metric per line' },
    { key: 'happened', label: 'What happened?', type: 'textarea', rows: 2, more: true },
    { key: 'interpretation', label: 'What does it suggest?', type: 'textarea', rows: 2, more: true },
    { key: 'nextStep', label: 'What should I try next?', type: 'textarea', rows: 2, more: true },
    { key: 'commit', label: 'Code commit / version', more: true },
    { key: 'output', label: 'Output location', more: true, placeholder: 'path or link to outputs' },
  ],
  doc: true, docLabel: 'Lab notebook', docPlaceholder: "Running notes, plots, code snippets… press '/' for blocks",
  menu(e) { return [{ label: UI.get('expCompare') && UI.get('expCompare').includes(e.id) ? 'Remove from comparison' : 'Add to comparison', icon: 'layers', act: () => Actions.expCompare({ id: e.id }) }, { label: 'Make next step a task', icon: 'tasks', act: () => openRecord('tasks', null, { title: e.nextStep || `Next step for ${e.name}`, area: 'research', projectId: e.projectId || '' }) }]; },
};
const RN_FIELDS = [['rnQuestion', 'Question'], ['rnMethods', 'Methods'], ['rnFindings', 'Findings'], ['rnLimitations', 'Limitations'], ['rnRelevance', 'Relevance to my work'], ['rnDiscussion', 'Discussion questions']];
Schemas.papers = {
  label: 'Paper', titleKey: 'title', size: 'wide',
  defaults: () => ({ status: 'To read' }),
  doc: true, docLabel: 'Reading notes', docTemplate: 'reading', docClear: RN_FIELDS.map(f => f[0]),
  docFrom: r => sectionsDoc(RN_FIELDS.map(([k, l]) => [l, r[k]])),
  fields: () => [
    { key: 'title', label: 'Title', required: true },
    { key: 'authors', label: 'Authors', placeholder: 'First author et al.' },
    { key: 'year', label: 'Year', type: 'number', step: 1 },
    { key: 'topic', label: 'Topic', placeholder: 'e.g. lesion segmentation' },
    { key: 'url', label: 'DOI / URL', type: 'url' },
    { key: 'status', label: 'Reading status', type: 'select', options: PAPER_STATUS },
    { key: 'relevance', label: 'Relevance', type: 'select', options: ['', 'High', 'Medium', 'Low'] },
    { key: 'projectId', label: 'Related project', type: 'select', blank: '— none —', options: () => Store.all('projects').filter(p => !p.archived).map(p => ({ value: p.id, label: p.name })) },
    { key: 'finding', label: 'Main finding', type: 'textarea', rows: 2 },
  ],
};
Schemas.meetings = {
  label: 'Meeting', titleKey: 'title', size: 'wide',
  defaults: () => ({ date: D.today(), title: 'Supervisor meeting' }),
  doc: true, docLabel: 'Agenda & notes', docTemplate: 'meeting', docClear: ['progress', 'blockers', 'feedback', 'decisions', 'actions'],
  docFrom: r => sectionsDoc([['Progress since last time', r.progress], ['Blockers & questions', r.blockers], ['Feedback', r.feedback], ['Decisions', r.decisions], ['Action items', r.actions, true]]),
  fields: () => [
    { key: 'title', label: 'Meeting', required: true },
    { key: 'date', label: 'Date', type: 'date', required: true },
    { key: 'time', label: 'Time', type: 'time' },
    { key: 'with', label: 'With', placeholder: 'Supervisor, committee…' },
  ],
  menu(m) { return [{ label: 'Create tasks from action items', icon: 'tasks', act: () => Actions.meetingTasks({ id: m.id }) }, { label: 'Copy as next meeting agenda', icon: 'copy', act: () => openRecord('meetings', null, { title: m.title, with: m.with, date: D.add(D.today(), 7) }) }]; },
};
const RESEARCH_TEMPLATES = {
  Manuscript: ['Decide target journal and format', 'Write outline (intro, methods, results, discussion)', 'Draft methods section', 'Produce main figures and tables', 'Draft results', 'Draft introduction and discussion', 'Internal review with supervisor', 'Revise and format references', 'Submit'],
  Abstract: ['Confirm word limit and deadline', 'Draft background and aims', 'Add methods and key results', 'Write conclusion sentence', 'Supervisor review', 'Submit abstract'],
  Poster: ['Confirm poster size and template', 'Choose 3 key figures', 'Draft text blocks', 'Layout and design pass', 'Supervisor review', 'Print poster'],
  Presentation: ['Confirm audience and length', 'Outline the story', 'Build slides', 'Rehearse once with timer', 'Collect feedback and revise'],
  'Thesis chapter': ['Outline chapter sections', 'Draft each section', 'Insert figures and tables', 'Supervisor review', 'Revise and proofread'],
};
Object.assign(Actions, {
  expCompare(d) { const cur = UI.get('expCompare') || []; UI.set('expCompare', cur.includes(d.id) ? cur.filter(x => x !== d.id) : cur.concat(d.id)); UI.set('research', 'experiments'); bump(); },
  expClearCompare() { UI.set('expCompare', []); bump(); },
  meetingTasks(d) { const m = Store.get('meetings', d.id); const existing = new Set(Store.all('tasks').filter(t => t.meetingId === m.id).map(t => t.title)); const lines = (m.doc ? Blocks.todos(m.doc).filter(t => !t.checked).map(t => t.text) : (m.actions || '').split('\n').map(s => s.trim().replace(/^[-*•]\s*/, ''))).filter(Boolean).filter(l => !existing.has(l)); if (!lines.length) { toast('No new to-dos in this meeting'); return; } const made = lines.map(l => Store.put('tasks', { title: l, area: 'research', status: 'Next', priority: 'Medium', meetingId: m.id })); toast(`${made.length} tasks created`, { undo: () => made.forEach(t => Store.remove('tasks', t.id)) }); },
  researchTemplate(d) { const steps = RESEARCH_TEMPLATES[d.kind]; if (!steps) return; formModal({ title: `New ${d.kind.toLowerCase()} project`, submitLabel: 'Create project', fields: [{ key: 'name', label: 'Project name', required: true }, { key: 'targetDate', label: 'Target / deadline', type: 'date' }], values: { name: `${d.kind}: ` }, onSave: v => { const p = Store.put('projects', { name: v.name, area: 'research', kind: d.kind, status: 'Active', targetDate: v.targetDate || '', outcome: '' }); steps.forEach(s => Store.put('tasks', { title: s, area: 'research', status: 'Next', priority: 'Medium', projectId: p.id, kind: d.kind === 'Thesis chapter' ? 'Thesis' : d.kind })); toast(`Project created with ${steps.length} steps`); UI.set('projectOpen', p.id); App.go('tasks', { tab: 'projects' }); } }); },
  researchNote(d) { openRecord('notes', null, { area: 'research', type: 'Reference', tags: [d.tag], title: '' }, { title: `New ${d.tag.toLowerCase()} note` }); },
});
function expCard(e) {
  const sel = (UI.get('expCompare') || []).includes(e.id);
  return `<div class="card tight stack-s"><div class="row-nw between"><label class="check"><input type="checkbox" ${sel ? 'checked' : ''} data-act="expCompare" data-id="${e.id}" aria-label="Compare ${esc(e.name)}"></label><div class="title grow truncate" style="font-weight:600" data-act="edit" data-col="experiments" data-id="${e.id}">${esc(e.name)}</div><span class="pill ${e.status === 'Running' ? 'info' : e.status === 'Done' ? 'ok' : ''}">${esc(e.status)}</span>${menuBtn('experiments', e.id)}</div>
    <div class="row small muted">${e.date ? `<span>${esc(D.fmt(e.date))}</span>` : ''}${e.model ? `<span class="pill">${esc(e.model)}</span>` : ''}${e.cohort ? `<span class="pill">${esc(e.cohort)}</span>` : ''}${demoTag(e)}</div>
    ${e.question ? `<div class="small">${esc(e.question)}</div>` : ''}${e.metrics ? `<div class="small num prewrap muted">${esc(e.metrics)}</div>` : ''}${e.nextStep ? `<div class="small"><span class="muted">Next:</span> ${esc(e.nextStep)}</div>` : ''}</div>`;
}
function compareTable(ids) {
  const exps = ids.map(id => Store.get('experiments', id)).filter(Boolean); if (exps.length < 2) return '';
  const diff = key => new Set(exps.map(e => (e[key] || '').trim())).size > 1;
  const warn = diff('cohort') || diff('split') || diff('preproc');
  const rows = [['status', 'Status'], ['question', 'Question'], ['cohort', 'Cohort'], ['split', 'Split / validation'], ['preproc', 'Preprocessing'], ['model', 'Model'], ['config', 'Config'], ['changed', 'What changed'], ['metrics', 'Metrics'], ['happened', 'What happened'], ['interpretation', 'Suggests'], ['nextStep', 'Next'], ['commit', 'Commit'], ['output', 'Outputs']];
  return `<div class="card stack"><div class="row between"><h3>Side-by-side comparison</h3><button class="btn ghost sm" type="button" data-act="expClearCompare">Clear</button></div>
    ${warn ? `<div class="notice warn">${diff('cohort') ? 'Cohorts differ. ' : ''}${diff('split') ? 'Validation strategies differ. ' : ''}${diff('preproc') ? 'Preprocessing differs. ' : ''}Metrics are <strong>not directly comparable</strong> across these runs.</div>` : '<div class="notice ok">Same cohort, split and preprocessing recorded — metrics can be compared.</div>'}
    <div class="table-wrap"><table class="table"><thead><tr><th></th>${exps.map(e => `<th>${esc(e.name)}</th>`).join('')}</tr></thead><tbody>${rows.map(([k, l]) => `<tr><th>${l}</th>${exps.map(e => `<td class="prewrap small ${diff(k) && ['cohort', 'split', 'preproc'].includes(k) ? '' : ''}" style="${diff(k) && ['cohort', 'split', 'preproc'].includes(k) ? 'background:var(--warn-soft)' : ''}">${esc(e[k] || '—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
}
registerPage({
  id: 'research', title: 'MSc & Research', icon: 'flask',
  render() {
    const tab = UI.get('research') || 'overview'; const today = D.today(); const ws = D.weekStart(today), we = D.add(ws, 6);
    const head = `<div class="page-head"><div><h1>MSc & Research</h1><p>MRI, deep learning and multiple sclerosis. Summaries and links only — no participant data lives here.</p></div><div class="row"><button class="btn primary" type="button" data-act="new" data-col="experiments">${icon('plus')} Experiment</button><button class="btn" type="button" data-act="new" data-col="papers">${icon('plus')} Paper</button><button class="btn" type="button" data-act="new" data-col="meetings">${icon('plus')} Meeting</button></div></div>
      ${tabsHtml('research', [{ id: 'overview', label: 'Overview' }, { id: 'experiments', label: 'Experiments', count: Store.all('experiments').length }, { id: 'literature', label: 'Literature', count: Store.all('papers').length }, { id: 'meetings', label: 'Meetings' }, { id: 'templates', label: 'Templates' }, { id: 'notes', label: 'Notes & development' }], tab)}`;
    let body = '';
    if (tab === 'overview') {
      const pr = Store.single('researchPriorities'); const projects = Store.all('projects').filter(p => !p.archived && p.area === 'research' && p.status === 'Active');
      const meetings = Store.all('meetings').sort(byKey('date')); const upcoming = meetings.filter(m => m.date >= today).slice(0, 3), past = meetings.filter(m => m.date < today).slice(-2).reverse();
      const deadlines = Tasks.open().filter(t => t.area === 'research' && t.dueDate && t.dueDate >= D.add(today, -7)).sort(byKey('dueDate')).slice(0, 8);
      const weekTasks = []; D.range(ws, we).forEach(d => Tasks.forDate(d).forEach(t => { if (t.area === 'research' && !Tasks.isDoneOn(t, d) && !weekTasks.find(x => x.id === t.id)) weekTasks.push(t); }));
      const recent = Store.all('experiments').sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 4);
      body = `<div class="grid grid-2">
        <div class="card stack-s"><h3>Current priorities</h3><p class="small muted">Three things that matter most right now.</p>${[1, 2, 3].map(i => `<input class="input" id="rp${i}" data-bind="single|researchPriorities|p${i}" value="${esc(pr['p' + i] || '')}" placeholder="Priority ${i}">`).join('')}</div>
        <div class="card"><div class="card-head"><h3>Active research projects</h3><button class="btn ghost sm" type="button" data-act="new" data-col="projects" data-area="research">${icon('plus')}</button></div>${projects.length ? `<div class="stack">${projects.map(p => projectCard(p, { hideArea: true })).join('')}</div>` : emptyState('No active research projects.', `<button class="btn" type="button" data-act="tab" data-scope="research" data-tab="templates">Start from a template</button>`)}</div>
        <div class="card"><div class="card-head"><h3>Deadlines</h3><span class="small muted">Thesis, manuscripts, abstracts, conferences</span></div>${deadlines.length ? `<div class="list">${deadlines.map(t => taskRow(t, { hideArea: true })).join('')}</div>` : '<p class="muted small">No research deadlines set. Add a due date (and a type) to a task.</p>'}<button class="btn ghost sm mt" type="button" data-act="new" data-col="tasks" data-area="research">${icon('plus')} Add deadline</button></div>
        <div class="card"><div class="card-head"><h3>Supervisor meetings</h3><button class="btn ghost sm" type="button" data-act="new" data-col="meetings">${icon('plus')}</button></div>${upcoming.length || past.length ? `<div class="list">${upcoming.map(m => `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="meetings" data-id="${m.id}">${esc(m.title)}</div><div class="meta">${esc(D.rel(m.date))}${m.time ? ' ' + D.fmtTime(m.time) : ''}${m.with ? ' · ' + esc(m.with) : ''}</div></div><span class="pill accent">Upcoming</span></div>`).join('')}${past.map(m => `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="meetings" data-id="${m.id}">${esc(m.title)}</div><div class="meta">${esc(D.fmt(m.date))}${m.decisions ? ' · ' + esc(m.decisions.slice(0, 80)) : ''}</div></div></div>`).join('')}</div>` : '<p class="muted small">No meetings logged. The meeting form is a reusable agenda: progress, blockers, feedback, decisions, actions.</p>'}</div>
        <div class="card"><div class="card-head"><h3>This week's research tasks</h3></div><div class="quickadd mb"><input class="input sm" id="qa_research" placeholder="Add a research task for this week…" data-enter="taskQuickAdd" data-area="research" data-planned="today" data-status="Next"><button class="btn sm primary" type="button" data-act="taskQuickAdd" data-area="research" data-planned="today" data-status="Next">${icon('plus')}</button></div>${weekTasks.length ? `<div class="list">${weekTasks.map(t => taskRow(t, { hideArea: true, date: t.occDate })).join('')}</div>` : '<p class="muted small">Nothing planned this week.</p>'}</div>
        <div class="card"><div class="card-head"><h3>Recent experiments</h3><button class="btn ghost sm" type="button" data-act="tab" data-scope="research" data-tab="experiments">All</button></div>${recent.length ? `<div class="stack">${recent.map(expCard).join('')}</div>` : emptyState('No experiments logged yet.', `<button class="btn" type="button" data-act="new" data-col="experiments">Log one</button>`)}</div>
      </div>`;
    } else if (tab === 'experiments') {
      const st = UI.get('expStatus') || 'All'; const list = Store.all('experiments').filter(e => st === 'All' || e.status === st).sort(byKey('date', -1)); const cmp = UI.get('expCompare') || [];
      body = `<div class="stack">${compareTable(cmp)}<div class="row between"><div class="chips">${['All'].concat(EXP_STATUS).map(s => `<button class="chipbtn" type="button" aria-pressed="${s === st}" data-act="setUi" data-k="expStatus" data-v="${s}">${s}</button>`).join('')}</div><span class="small muted">${cmp.length ? `${cmp.length} selected for comparison` : 'Tick two or more to compare'}</span></div>
        ${list.length ? `<div class="grid grid-2">${list.map(expCard).join('')}</div>` : emptyState('No experiments here yet. Each one records what changed, why, what happened, and what to try next.', `<button class="btn primary" type="button" data-act="new" data-col="experiments">Log an experiment</button>`)}</div>`;
    } else if (tab === 'literature') {
      const st = UI.get('paperStatus') || 'All'; const list = Store.all('papers').filter(p => st === 'All' || p.status === st).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      body = `<div class="stack"><div class="chips">${['All'].concat(PAPER_STATUS).map(s => `<button class="chipbtn" type="button" aria-pressed="${s === st}" data-act="setUi" data-k="paperStatus" data-v="${s}">${s}</button>`).join('')}</div>
        ${list.length ? `<div class="list card">${list.map(p => `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="papers" data-id="${p.id}">${esc(p.title)}</div><div class="meta">${p.authors ? esc(p.authors) + ' · ' : ''}${p.year || ''}${p.topic ? ` · <span class="pill">${esc(p.topic)}</span>` : ''}${p.relevance ? ` <span class="pill ${p.relevance === 'High' ? 'accent' : ''}">${esc(p.relevance)}</span>` : ''}${p.url ? ` · <a href="${esc(p.url)}" target="_blank" rel="noopener">link</a>` : ''}${demoTag(p)}</div>${p.finding ? `<div class="small muted mt" style="margin-top:4px">${esc(p.finding)}</div>` : ''}</div><select class="select sm" style="width:auto" aria-label="Status" data-bind="papers|${p.id}|status">${optList(PAPER_STATUS, p.status)}</select>${menuBtn('papers', p.id)}</div>`).join('')}</div>` : emptyState('No papers yet. Track what you read, the main finding, and why it matters.', `<button class="btn primary" type="button" data-act="new" data-col="papers">Add a paper</button>`)}</div>`;
    } else if (tab === 'meetings') {
      const list = Store.all('meetings').sort(byKey('date', -1));
      body = `<div class="stack"><div class="row between"><p class="small muted">A reusable agenda: progress, blockers, feedback, decisions, action items.</p><button class="btn primary sm" type="button" data-act="new" data-col="meetings">${icon('plus')} Meeting</button></div>${list.length ? `<div class="grid grid-2">${list.map(m => `<div class="card tight stack-s"><div class="row-nw between"><div class="title grow" style="font-weight:600" data-act="edit" data-col="meetings" data-id="${m.id}">${esc(m.title)}</div>${menuBtn('meetings', m.id)}</div><div class="small muted">${esc(D.fmt(m.date, 'long'))}${m.time ? ' · ' + D.fmtTime(m.time) : ''}${m.with ? ' · ' + esc(m.with) : ''}</div>${m.decisions ? `<div class="small"><span class="muted">Decisions:</span> ${esc(m.decisions)}</div>` : ''}${m.actions ? `<div class="small"><span class="muted">Actions:</span> ${esc(m.actions.split('\n').filter(Boolean).length)} items · <button class="btn ghost sm" type="button" data-act="meetingTasks" data-id="${m.id}">Create tasks</button></div>` : ''}</div>`).join('')}</div>` : emptyState('No meetings yet.')}</div>`;
    } else if (tab === 'templates') {
      body = `<div class="card stack"><h3>Project templates</h3><p class="small muted">Each creates a research project with the usual steps as tasks. Edit or delete steps freely.</p><div class="area-cards">${Object.keys(RESEARCH_TEMPLATES).map(k => `<button class="area-card" type="button" data-act="researchTemplate" data-kind="${k}"><span class="ic" style="background:var(--t-research)">${icon('layers')}</span><span class="nm">${k}</span><span class="sub">${RESEARCH_TEMPLATES[k].length} steps</span></button>`).join('')}</div></div>`;
    } else {
      const tag = UI.get('rnTag') || 'All'; const list = Store.all('notes').filter(n => !n.archived && n.area === 'research' && (tag === 'All' || (n.tags || []).includes(tag))).sort(byKey('date', -1));
      body = `<div class="stack"><div class="row between"><div class="chips">${['All', 'Coding', 'Methods', 'Professional development'].map(s => `<button class="chipbtn" type="button" aria-pressed="${s === tag}" data-act="setUi" data-k="rnTag" data-v="${s}">${s}</button>`).join('')}</div><div class="row">${['Coding', 'Methods', 'Professional development'].map(s => `<button class="btn sm" type="button" data-act="researchNote" data-tag="${s}">${icon('plus')} ${s}</button>`).join('')}</div></div>
        ${list.length ? `<div class="grid grid-3">${list.map(noteCard).join('')}</div>` : emptyState('A quiet place for coding notes, methods you want to remember, and professional development.')}</div>`;
    }
    return head + body;
  },
});
QuickCapture.register({ label: 'Research paper', icon: 'book', desc: 'Title, link, status', module: 'research', act: () => openRecord('papers', null, {}, { title: 'Add paper' }) });
registerSearch(q => Store.all('papers').filter(p => matchText(q, p.title, p.authors, p.topic, p.finding)).map(p => ({ kind: 'Paper', title: p.title, sub: p.status, open: () => openRecord('papers', p.id) })));
registerSearch(q => Store.all('experiments').filter(e => matchText(q, e.name, e.question, e.model, e.metrics, docText(e))).map(e => ({ kind: 'Experiment', title: e.name, sub: e.status, open: () => openRecord('experiments', e.id) })));
registerSearch(q => Store.all('meetings').filter(m => matchText(q, m.title, docText(m, 'progress'), m.decisions, m.actions)).map(m => ({ kind: 'Meeting', title: m.title, sub: D.fmt(m.date), open: () => openRecord('meetings', m.id) })));

