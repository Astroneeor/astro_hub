/* ===== projects.js ===== */
/* Projects: each project gets its own page — tasks, links and a free-form notes canvas —
   sits in the sidebar next to the life areas, and shows up on Home so it isn't forgotten. */
'use strict';

const PJ_FILTERS = ['Active', 'Planned', 'Paused', 'Completed', 'All'];
function pjAgo(ms) { if (!ms) return ''; const d = Math.floor((Date.now() - ms) / 864e5); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 7 ? `${d} days ago` : d < 30 ? `${Math.floor(d / 7)} week${d < 14 ? '' : 's'} ago` : `${Math.floor(d / 30)} month${d < 60 ? '' : 's'} ago`; }
function pjStale(p) { return p.status === 'Active' && Date.now() - Projects.lastTouched(p) > 7 * 864e5; }

function projectCard(p, opts = {}) {
  const pr = Projects.progress(p); const na = Projects.nextAction(p); const task = p.taskId ? Store.get('tasks', p.taskId) : null; const links = (p.links || []).length;
  return `<div class="card pj-card" style="--pc:${Projects.color(p)}" data-act="projectOpen" data-id="${p.id}" role="link" tabindex="0">
    <div class="pj-ct"><span class="pj-dot"></span><b class="grow truncate">${esc(p.name)}</b>${p.status !== 'Active' ? `<span class="pill">${esc(p.status)}</span>` : ''}${menuBtn('projects', p.id)}</div>
    <div class="row small pj-meta">${opts.hideArea ? '' : areaChip(p.area)}${task ? `<span class="pill">${icon('tasks')} ${esc(task.title)}</span>` : ''}${p.targetDate ? `<span class="pill">${icon('flag')} ${esc(D.rel(p.targetDate))}</span>` : ''}${demoTag(p)}</div>
    ${pr.total ? `<div class="row-nw pj-pr"><div class="grow">${bar(pr.pct)}</div><span class="tiny muted num">${pr.done}/${pr.total}</span></div>` : ''}
    <div class="pj-next">${na ? `<input type="checkbox" class="cb" aria-label="Complete ${esc(na.title)}" data-act="taskToggle" data-id="${na.id}"><span class="truncate"><span class="muted">Next:</span> ${esc(na.title)}</span>` : `<span class="muted small">${pr.total ? 'All tasks done 🎉' : 'No tasks yet'}</span>`}</div>
    <div class="pj-foot tiny ${pjStale(p) ? 'warn-text' : 'faint'}">${pjStale(p) ? `${icon('clock')} Untouched for ${pjAgo(Projects.lastTouched(p)).replace(' ago', '')}` : `Updated ${pjAgo(Projects.lastTouched(p))}`}${links ? ` · ${plural(links, 'link')}` : ''}${Store.all('notes').filter(n => n.projectId === p.id && !n.archived).length ? ` · ${plural(Store.all('notes').filter(n => n.projectId === p.id && !n.archived).length, 'note')}` : ''}</div>
  </div>`;
}

function projectPage(p) {
  const tasks = Tasks.byProject(p.id).filter(t => !t.archived); const open = tasks.filter(t => t.status !== 'Done'), done = tasks.filter(t => t.status === 'Done');
  const pr = Projects.progress(p); const task = p.taskId ? Store.get('tasks', p.taskId) : null;
  const goals = Store.all('goals').filter(g => !g.archived && (g.status === 'Active' || g.id === p.goalId));
  const taskOpts = Tasks.open().filter(t => t.projectId !== p.id || t.id === p.taskId).map(t => ({ value: t.id, label: t.title })); if (task && !taskOpts.find(o => o.value === task.id)) taskOpts.unshift({ value: task.id, label: task.title });
  const others = Tasks.open().filter(t => t.projectId !== p.id && t.id !== p.taskId && !Recur.active(t));
  return `<div class="pj-page" style="--pc:${Projects.color(p)}">
    <div class="pj-top"><button class="btn ghost sm" type="button" data-act="projectBack">${icon('chevronl')} Projects</button><span class="grow"></span><button class="btn ghost sm" type="button" data-act="projectDetails" data-id="${p.id}">${icon('list')} All details</button>${menuBtn('projects', p.id)}</div>
    <div class="pj-head"><button type="button" class="pj-dot big" data-act="projectColor" data-id="${p.id}" aria-label="Change colour" title="Change colour"></button><input class="pj-name" data-sp="projects|${p.id}|name" value="${esc(p.name)}" aria-label="Project name" autocomplete="off"></div>
    <div class="pj-chips">
      <label class="pj-chip ${p.status === 'Active' ? 'on' : ''}"><span>Status</span><select class="select sm" data-sp="projects|${p.id}|status">${optList(PROJECT_STATUS, p.status)}</select></label>
      <label class="pj-chip"><span>Life area</span><select class="select sm" data-sp="projects|${p.id}|area">${optList(areaOptions(p.area), p.area || 'other')}</select></label>
      <label class="pj-chip wide"><span>Part of task</span><select class="select sm" data-sp="projects|${p.id}|taskId"><option value="">— none —</option>${optList(taskOpts, p.taskId || '')}</select>${task ? `<button type="button" class="btn icon ghost sm" data-act="edit" data-col="tasks" data-id="${task.id}" aria-label="Open that task" title="Open that task">${icon('arrow')}</button>` : ''}</label>
      <label class="pj-chip"><span>Target</span><input class="input sm" type="date" data-sp="projects|${p.id}|targetDate" value="${esc(p.targetDate || '')}"></label>
      ${goals.length ? `<label class="pj-chip wide"><span>Goal</span><select class="select sm" data-sp="projects|${p.id}|goalId"><option value="">— none —</option>${optList(goals.map(g => ({ value: g.id, label: g.title })), p.goalId || '')}</select></label>` : ''}
    </div>
    <input class="pj-outcome" data-sp="projects|${p.id}|outcome" value="${esc(p.outcome || '')}" placeholder="What does “done” look like? (optional)" aria-label="Desired outcome" autocomplete="off">
    <div class="pj-prog">${pr.total ? `<div class="grow">${bar(pr.pct)}</div><span class="small muted num">${pr.done} of ${pr.total} tasks</span>` : '<span class="small muted">No tasks yet — add the first step.</span>'}<span class="small faint">· updated ${pjAgo(Projects.lastTouched(p))}</span></div>
    <div class="pj-grid">
      <div class="pj-main">${projectNotes(p)}</div>
      <div class="pj-side">
        <div class="card stack-s"><div class="row-nw between"><h3>${icon('tasks')} Tasks</h3><span class="faint small num">${open.length ? `${open.length} open` : ''}</span></div>
          <div class="quickadd sm"><input class="input sm" id="qa_proj_${p.id}" placeholder="Add a task… (Enter)" data-enter="taskQuickAdd" data-project="${p.id}" data-area="${esc(p.area || 'other')}" data-status="Next" autocomplete="off"><button class="btn sm primary" type="button" data-act="taskQuickAdd" data-project="${p.id}" data-area="${esc(p.area || 'other')}" data-status="Next" aria-label="Add task">${icon('plus')}</button></div>
          <div class="list pj-tasks">${open.length ? open.map(t => taskRow(t, { hideArea: true, hideProject: true })).join('') : '<p class="small muted">Nothing open here.</p>'}</div>
          ${others.length ? `<select class="select sm pj-attach" data-pj-attach="${p.id}" aria-label="Add an existing task"><option value="">+ Add an existing task…</option>${optList(others.slice(0, 80).map(t => ({ value: t.id, label: t.title })), '')}</select>` : ''}
          ${done.length ? `<details ${UI.get('pjDone') ? 'open' : ''}><summary class="muted small" style="cursor:pointer">${done.length} completed</summary><div class="list">${done.map(t => taskRow(t, { hideArea: true, hideProject: true })).join('')}</div></details>` : ''}</div>
        ${filesCard('projects', p.id)}
        ${Space.linksHtml('projects', p)}
      </div>
    </div></div>`;
}

function pjNoteCard(n) {
  const text = docText(n, 'content').replace(/\s+/g, ' ').trim(); const imgs = docImages(n);
  return `<div class="pn-card" data-act="pjNote" data-id="${n.id}" role="button" tabindex="0">
    <div class="pn-t"><b class="truncate">${esc(n.title || 'Untitled')}</b>${menuBtn('notes', n.id)}</div>
    ${imgs.length ? `<div class="pn-img" style="background-image:url('${esc(imgs[0].dataUrl)}')"></div>` : ''}
    <p class="pn-p">${text ? esc(text.slice(0, 220)) : '<span class="faint">Empty — tap to write</span>'}</p>
    <div class="pn-f tiny faint">${esc(n.type && n.type !== 'Idea' ? n.type + ' · ' : '')}${pjAgo(n.updatedAt || n.createdAt)}${text ? ` · ${plural(Blocks.wordCount(n.doc || Blocks.fromText(text)), 'word')}` : ''}</div></div>`;
}
function ownerNotes(col, rec, opts = {}) {
  const key = col === 'hobbies' ? 'hobbyId' : 'projectId';
  const notes = Store.all('notes').filter(n => n[key] === rec.id && !n.archived).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
  const btn = `data-act="pjNoteNew" data-col="${col}" data-id="${rec.id}"`;
  return `<div class="card pj-notes"><div class="row-nw between"><h3>${icon('note')} Notes <span class="faint small num">${notes.length || ''}</span></h3><button class="btn sm primary" type="button" ${btn}>${icon('plus')} New note</button></div>
    ${notes.length ? `<div class="pn-grid">${notes.map(pjNoteCard).join('')}<button type="button" class="pn-card pn-add" ${btn}>${icon('plus')}<span>New note</span></button></div>` : `<button type="button" class="pn-empty" ${btn}>${icon('note')}<b>Start your first note</b><span>${esc(opts.empty || 'Plans, meeting notes, drafts, research — make as many as you like. Each opens in its own editor, and the ⤢ button makes it full screen.')}</span></button>`}</div>`;
}
function projectNotes(p) { return ownerNotes('projects', p); }
function projectsOverview() {
  const f = UI.get('pjFilter') || 'Active'; const all = Store.all('projects').filter(x => !x.archived);
  const list = all.filter(x => f === 'All' || x.status === f).sort((a, b) => (a.status === b.status ? 0 : PJ_FILTERS.indexOf(a.status) - PJ_FILTERS.indexOf(b.status)) || Projects.lastTouched(b) - Projects.lastTouched(a));
  const count = s => all.filter(x => s === 'All' || x.status === s).length;
  return `<div class="page-head"><div><h1>Projects</h1><p>Anything with more than one step. Each project has its own page for tasks, links and notes.</p></div><button class="btn primary" type="button" data-act="projectNew">${icon('plus')} New project</button></div>
    <div class="chips mb">${PJ_FILTERS.map(s => `<button class="chipbtn" type="button" aria-pressed="${s === f}" data-act="setUi" data-k="pjFilter" data-v="${s}">${s}${count(s) ? `<span class="n">${count(s)}</span>` : ''}</button>`).join('')}</div>
    ${list.length ? `<div class="pj-cards">${list.map(x => projectCard(x)).join('')}</div>` : emptyState(f === 'Active' ? 'No active projects. Start one for anything that takes several steps.' : 'Nothing here.', `<button class="btn primary" type="button" data-act="projectNew">${icon('plus')} New project</button>`)}`;
}

/* Home: keep projects in view, stalest first so nothing quietly dies */
function homeProjects() {
  if (hiddenModule('projects')) return ''; const act = Projects.active(); if (!act.length) return '';
  const list = act.slice().sort((a, b) => Projects.lastTouched(a) - Projects.lastTouched(b)).slice(0, 4);
  return `<section class="card hcard"><div class="hc-head"><h2>${icon('layers')} Projects</h2><button class="btn ghost sm" type="button" data-act="nav" data-page="projects">All ${act.length > 4 ? `(${act.length})` : ''} ${icon('chevron')}</button></div>
    <div class="hpj-list">${list.map(p => { const pr = Projects.progress(p); const na = Projects.nextAction(p); const stale = pjStale(p); return `<div class="hpj-row" style="--pc:${Projects.color(p)}"><button type="button" class="hpj-main" data-act="projectOpen" data-id="${p.id}"><span class="pj-dot"></span><span class="hpj-t"><b class="truncate">${esc(p.name)}</b><small class="truncate ${stale ? 'warn-text' : 'muted'}">${stale ? `Still here — untouched for ${pjAgo(Projects.lastTouched(p)).replace(' ago', '')}` : na ? `Next: ${esc(na.title)}` : pr.total ? 'All tasks done' : 'Add a first task'}</small></span></button>${pr.total ? `<span class="hpj-ring" title="${pr.done} of ${pr.total} tasks">${Charts.ring(pr.pct / 100, { size: 30, inner: '', label: `${pr.done} of ${pr.total}` })}</span>` : ''}${na ? `<input type="checkbox" class="cb" data-act="taskToggle" data-id="${na.id}" aria-label="Complete ${esc(na.title)}" title="Tick off: ${esc(na.title)}">` : ''}</div>`; }).join('')}</div></section>`;
}

Object.assign(Actions, {
  pjNote(d) { const n = Store.get('notes', d.id); if (!n) return; const o = (n.projectId && Store.get('projects', n.projectId)) || (n.hobbyId && Store.get('hobbies', n.hobbyId)); RecordView.open('notes', d.id, {}, { crumb: o ? o.name : 'Note' }); },
  pjNoteNew(d) { const col = d.col || 'projects'; const o = Store.get(col, d.id); if (!o) return; const n = Store.put('notes', Object.assign({ title: 'Untitled note', type: 'Idea', area: col === 'hobbies' ? 'hobbies' : (o.area || 'other'), date: D.today() }, col === 'hobbies' ? { hobbyId: o.id } : { projectId: o.id })); RecordView.open('notes', n.id, {}, { crumb: o.name }); setTimeout(() => { const t = $('.rv-title'); if (t) { t.focus(); t.select(); } }, 80); },
  projectOpen(d) { const p = Store.get('projects', d.id); if (!p) return; UI.set('projectOpen', d.id); if (App.route !== 'projects') App.go('projects'); else { bump(); window.scrollTo({ top: 0 }); } },
  projectBack() { UI.set('projectOpen', null); bump(); window.scrollTo({ top: 0 }); },
  projectDetails(d) { RecordView.open('projects', d.id); },
  projectColor(d, el) { const p = Store.get('projects', d.id); openMenu(el, SPACE_COLORS.map((c, i) => ({ label: ['Sage', 'Ember', 'Sky', 'Plum', 'Mustard', 'Iris', 'Teal', 'Clay'][i], icon: 'circle', act: () => Store.patch('projects', d.id, { color: i }) }))); setTimeout(() => $$('.menu button').forEach((b, i) => { const s = b.querySelector('svg'); if (s) { s.dataset.swatch = ''; s.style.color = SPACE_COLORS[i]; s.style.fill = SPACE_COLORS[i]; } }), 0); },
  projectNew(d = {}) {
    const taskOpts = Tasks.open().map(t => ({ value: t.id, label: t.title }));
    formModal({ title: 'New project', submitLabel: 'Create & open', fields: [
      { key: 'name', label: 'Project name', required: true, placeholder: 'e.g. Japan trip, Photo zine, New desk' },
      { key: 'area', label: 'Life area', type: 'select', options: r => areaOptions(r && r.area) },
      { key: 'taskId', label: 'Part of a task (optional)', type: 'select', blank: '— none —', options: taskOpts, help: 'Link it to a bigger task it helps you finish' },
      { key: 'targetDate', label: 'Target date (optional)', type: 'date' },
    ], values: { name: d.name || '', area: d.area || 'other', taskId: d.taskId || '', targetDate: '' },
    onSave(v) {
      const t = v.taskId ? Store.get('tasks', v.taskId) : null; const area = v.area === 'other' && t ? t.area : v.area;
      const p = Store.put('projects', Object.assign({ status: 'Active', outcome: '', links: [] }, d.hobbyId ? { hobbyId: d.hobbyId } : {}, { name: v.name.trim(), area, taskId: v.taskId || '', targetDate: v.targetDate || '' }));
      setTimeout(() => Actions.projectOpen({ id: p.id }), 30);
    } });
  },
  taskMakeProject(d) {
    const ex = Projects.forTask(d.id); if (ex) { Actions.projectOpen({ id: ex.id }); return; } const t = Store.get('tasks', d.id); if (!t) return;
    const p = Store.put('projects', { name: t.title, area: t.area || 'other', status: 'Active', taskId: t.id, targetDate: t.dueDate || '', links: [] });
    toast('Project created from this task'); Actions.projectOpen({ id: p.id });
  },
  taskToProject(d) {
    const t = Store.get('tasks', d.id); const ps = Store.all('projects').filter(p => !p.archived && p.status !== 'Completed'); if (!ps.length) { toast('No projects yet — make one first'); return; }
    formModal({ title: 'Add to a project', submitLabel: 'Add', fields: [{ key: 'projectId', label: 'Project', type: 'select', blank: '— none —', options: ps.map(p => ({ value: p.id, label: p.name })) }], values: { projectId: t.projectId || '' }, onSave: v => { Store.patch('tasks', d.id, { projectId: v.projectId || '' }); const p = v.projectId && Store.get('projects', v.projectId); toast(p ? `Added to ${p.name}` : 'Removed from project'); } });
  },
});
document.addEventListener('change', e => { const s = e.target.closest && e.target.closest('[data-pj-attach]'); if (!s || !s.value) return; const t = Store.get('tasks', s.value); Store.patch('tasks', s.value, { projectId: s.dataset.pjAttach, status: t && t.status === 'Inbox' ? 'Next' : t.status }); toast('Task added to this project'); });
document.addEventListener('toggle', e => { if (e.target.closest && e.target.closest('.pj-side details')) UI.set('pjDone', e.target.open); }, true);
document.addEventListener('keydown', e => { const nc = e.target.closest && e.target.closest('.pn-card[data-act="pjNote"]'); if (nc && e.target === nc && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); Actions.pjNote({ id: nc.dataset.id }); return; } const c = e.target.closest && e.target.closest('.pj-card[data-act]'); if (c && e.target === c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); Actions.projectOpen({ id: c.dataset.id }); } });

registerPage({
  id: 'projects', title: 'Projects', icon: 'layers',
  render() { const id = UI.get('projectOpen'); const p = id ? Store.get('projects', id) : null; if (id && (!p || p.archived)) UI.set('projectOpen', null); return p && !p.archived ? projectPage(p) : projectsOverview(); },
  mount(root) { Space.mountDocs(root); },
});
QuickCapture.register({ label: 'Project', icon: 'layers', desc: 'Its own page', act: () => Actions.projectNew() });

/* the old single notes canvas on a project becomes its first note (same id on every device) */
function migrateProjectDocs() {
  // hobbies: old notes canvas / "ideas" text -> first note
  Store.all('hobbies').forEach(h => { if (Store.get('notes', 'hn-' + h.id)) return; const doc = h.doc && Blocks.hasContent(Blocks.normalize(h.doc)) ? h.doc : (h.ideas && h.ideas.trim() ? Blocks.fromText(h.ideas) : null); if (!doc) return; Store.put('notes', { id: 'hn-' + h.id, title: 'Ideas & resources', type: 'Idea', area: 'hobbies', hobbyId: h.id, date: D.today(), doc }); Store.patch('hobbies', h.id, { doc: null, ideas: '' }); });
  Store.all('projects').forEach(p => { if (!p.doc || !Blocks.hasContent(Blocks.normalize(p.doc)) || Store.get('notes', 'pn-' + p.id)) return; Store.put('notes', { id: 'pn-' + p.id, title: 'Project notes', type: 'Idea', area: p.area || 'other', projectId: p.id, date: D.today(), doc: p.doc }); Store.patch('projects', p.id, { doc: null }); });
}
