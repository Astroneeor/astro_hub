/* ===== life.js ===== */
/* Personal & Life Admin, Goals & Reviews, Settings, Start Here */
'use strict';

/* ---------- Personal & life admin ---------- */
Schemas.docLinks = { label: 'Document link', titleKey: 'name', fields: () => [{ key: 'name', label: 'Document', required: true, placeholder: 'e.g. Lease agreement' }, { key: 'url', label: 'Link (secure drive, vault…)', type: 'url' }, { key: 'note', label: 'Note', placeholder: 'Where it is, when it expires', help: 'Never store passwords, ID numbers or card numbers here.' }, { key: 'reviewDate', label: 'Review / expiry date', type: 'date', more: true }] };
const LIFE_TEMPLATES = {
  'Travel plan': { outcome: 'A trip booked and packed without last-minute stress', tasks: ['Confirm dates and budget', 'Book transport', 'Book accommodation', 'Check documents and insurance', 'Plan a loose itinerary', 'Arrange home and pet cover', 'Pack (list)', 'Download maps, tickets, prayer times'] },
  'Gift planning': { outcome: 'A thoughtful gift, ready on time', tasks: ['Decide the budget', 'Note two or three ideas', 'Buy or make the gift', 'Wrap and write a card', 'Deliver or post'] },
  'Application or exam': { outcome: 'Submitted or sat with time to spare', tasks: ['Confirm the deadline or exam date', 'List requirements', 'Gather documents or materials', 'Draft or study plan week by week', 'Get feedback or do a practice run', 'Submit or sit it', 'Follow up'] },
  'Renewal': { outcome: 'Renewed before expiry', tasks: ['Confirm expiry date', 'Check what is required', 'Submit renewal', 'Confirm receipt and file the new document'] },
  'Household reset': { outcome: 'Home running smoothly again', tasks: ['Clear surfaces and bins', 'Laundry and bedding', 'Groceries and pantry check', 'Pay or schedule bills', 'Fix the one thing that has been broken for weeks'] },
};
Object.assign(Actions, {
  lifeTemplate(d) { const t = LIFE_TEMPLATES[d.kind]; if (!t) return; formModal({ title: d.kind, submitLabel: 'Create project', fields: [{ key: 'name', label: 'Project name', required: true }, { key: 'targetDate', label: 'Target date', type: 'date' }], values: { name: `${d.kind}: ` }, onSave: v => { const p = Store.put('projects', { name: v.name, area: 'personal', status: 'Active', targetDate: v.targetDate || '', outcome: t.outcome }); t.tasks.forEach(s => Store.put('tasks', { title: s, area: 'personal', status: 'Next', priority: 'Medium', projectId: p.id, category: d.kind === 'Travel plan' ? 'Travel' : d.kind === 'Gift planning' ? 'Gift' : d.kind === 'Renewal' ? 'Renewal' : d.kind === 'Household reset' ? 'Household' : 'Application / exam' })); toast(`Project created with ${t.tasks.length} tasks`); UI.set('projectOpen', p.id); App.go('tasks', { tab: 'projects' }); } }); },
});
registerPage({
  id: 'personal', title: 'Personal & Life Admin', icon: 'life',
  render() {
    const tab = UI.get('personal') || 'tasks'; const cat = UI.get('lifeCat') || 'All'; const today = D.today();
    const tasks = Tasks.open().filter(t => t.area === 'personal' && (cat === 'All' || t.category === cat)).sort((a, b) => (a.dueDate || a.plannedDate || '9') > (b.dueDate || b.plannedDate || '9') ? 1 : -1);
    const projects = Store.all('projects').filter(p => !p.archived && p.area === 'personal' && p.status !== 'Completed');
    const docs = Store.all('docLinks'); const dates = Tasks.open().filter(t => t.area === 'personal' && t.category === 'Important date' && t.dueDate).sort(byKey('dueDate'));
    const head = `<div class="page-head"><div><h1>Personal & life admin</h1><p>Appointments, renewals, household, important dates, travel, gifts, people, career and applications — all as ordinary tasks and projects.</p></div><div class="row"><button class="btn primary" type="button" data-act="new" data-col="tasks" data-area="personal">${icon('plus')} Task</button><button class="btn" type="button" data-act="new" data-col="projects" data-area="personal">${icon('plus')} Project</button></div></div>
      ${tabsHtml('personal', [{ id: 'tasks', label: 'Tasks', count: tasks.length }, { id: 'projects', label: 'Projects', count: projects.length }, { id: 'templates', label: 'Templates' }, { id: 'docs', label: 'Document links' }], tab)}`;
    let body = '';
    if (tab === 'tasks') body = `<div class="stack"><div class="chips">${['All'].concat(PERSONAL_CATS).map(c => `<button class="chipbtn" type="button" aria-pressed="${c === cat}" data-act="setUi" data-k="lifeCat" data-v="${c}">${c}</button>`).join('')}</div>
      <div class="quickadd"><input class="input" id="qa_personal" placeholder="Add a life-admin task…" data-enter="taskQuickAdd" data-area="personal" ${cat !== 'All' ? `data-category="${cat}"` : ''} data-status="Next"><button class="btn primary" type="button" data-act="taskQuickAdd" data-area="personal" ${cat !== 'All' ? `data-category="${cat}"` : ''} data-status="Next">${icon('plus')}</button></div>
      ${dates.length && cat === 'All' ? `<div class="card tight"><div class="eyebrow mb">Important dates</div><div class="list">${dates.slice(0, 5).map(t => taskRow(t, { hideArea: true })).join('')}</div></div>` : ''}
      <div class="card"><div class="list">${tasks.length ? tasks.map(t => taskRow(t, { hideArea: true })).join('') : emptyState('Nothing here. Old deadlines are never assumed current: add what is real now.')}</div></div></div>`;
    else if (tab === 'projects') body = projects.length ? `<div class="grid grid-3">${projects.map(p => projectCard(p, { hideArea: true })).join('')}</div>` : emptyState('No personal projects. Start one from a template.', `<button class="btn" type="button" data-act="tab" data-scope="personal" data-tab="templates">Templates</button>`);
    else if (tab === 'templates') body = `<div class="card stack"><h3>Planning templates</h3><p class="small muted">Each creates a personal project with the usual steps. Edit anything.</p><div class="area-cards">${Object.keys(LIFE_TEMPLATES).map(k => `<button class="area-card" type="button" data-act="lifeTemplate" data-kind="${k}"><span class="ic" style="background:var(--t-personal)">${icon('layers')}</span><span class="nm">${k}</span><span class="sub">${LIFE_TEMPLATES[k].tasks.length} steps</span></button>`).join('')}</div></div>`;
    else body = `<div class="card stack"><div class="row between"><div><h3>Document links</h3><p class="small muted">Links to where important documents live (a secure drive or vault). No passwords, ID numbers or card details, ever.</p></div><button class="btn primary sm" type="button" data-act="new" data-col="docLinks">${icon('plus')} Link</button></div>${docs.length ? `<div class="list linklist">${docs.map(x => `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="docLinks" data-id="${x.id}">${esc(x.name)}</div><div class="meta">${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.url)}</a>` : ''}${x.note ? ' · ' + esc(x.note) : ''}${x.reviewDate ? ` · <span class="pill ${x.reviewDate < today ? 'danger' : 'warn'}">Review ${esc(D.rel(x.reviewDate))}</span>` : ''}</div></div>${menuBtn('docLinks', x.id)}</div>`).join('')}</div>` : emptyState('No links yet.')}</div>`;
    return head + body;
  },
});

/* ---------- Goals & reviews ---------- */
Schemas.goals = {
  label: 'Goal', titleKey: 'title', size: 'wide',
  defaults: () => ({ status: 'Active', area: 'other', horizon: 'This year' }),
  fields: () => [
    { key: 'title', label: 'Goal', required: true },
    { key: 'area', label: 'Area', type: 'select', options: r => areaOptions(r && r.area) },
    { key: 'horizon', label: 'Time horizon', type: 'select', options: ['This month', 'This quarter', 'This year', 'Longer'] },
    { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Paused', 'Done', 'Dropped'] },
    { key: 'why', label: 'Why it matters', type: 'textarea', rows: 2 },
    { key: 'success', label: 'Success looks like', type: 'textarea', rows: 2 },
    { key: 'featured', label: 'Show prominently', type: 'check', text: 'One of my few current goals', more: true },
  ],
  doc: true, docLabel: 'Notes & progress', docPlaceholder: "Milestones, progress notes, what you've learned… press '/' for to-dos and more",
};
const WEEKLY_STEPS = ['What went well?', 'What felt difficult?', 'Process the inbox', 'Review deadlines & unfinished tasks', "Choose next week's three priorities", 'Plan workouts, meals and personal time', 'Postpone, simplify or stop'];
function weekRec(ws) { return Store.get('weeks', 'w' + ws) || { id: 'w' + ws }; }
Object.assign(Actions, {
  reviewStep(d) { UI.set('reviewStep', Number(d.n)); bump(); },
  weekPriority(d, el) { const ws = d.ws; const w = weekRec(ws); const cur = w.priorities || []; const on = cur.includes(d.id); if (!on && cur.length >= 3) { toast('Three priorities is the limit'); el.checked = false; return; } Store.put('weeks', Object.assign({}, w, { priorities: on ? cur.filter(x => x !== d.id) : cur.concat(d.id) })); },
  reviewDone(d) { const w = weekRec(d.ws); Store.put('weeks', Object.assign({}, w, { reviewedAt: Date.now() })); toast('Weekly review saved. Enjoy the week.'); UI.set('goals', 'overview'); bump(); },
  goalFeature(d) { const g = Store.get('goals', d.id); Store.patch('goals', d.id, { featured: !g.featured }); },
});
function weeklyReview() {
  const today = D.today(); const ws = D.weekStart(today); const nextWs = D.add(ws, 7); const step = UI.get('reviewStep') || 0; const w = weekRec(ws); const nw = weekRec(nextWs);
  const inbox = Tasks.open().filter(t => t.status === 'Inbox'); const overdue = Tasks.overdue(today); const deadlines = Tasks.deadlines(today, D.add(today, 14)); const candidates = Tasks.open().filter(t => t.status !== 'Waiting').sort((a, b) => (a.dueDate || a.plannedDate || '9') > (b.dueDate || b.plannedDate || '9') ? 1 : -1).slice(0, 25);
  const ta = (k, ph) => `<textarea class="textarea" id="wr_${k}" rows="4" data-bind="weeks|w${ws}|${k}" placeholder="${esc(ph)}">${esc(w[k] || '')}</textarea>`;
  const bodies = [
    ta('well', 'Three things, big or small.'),
    ta('hard', 'What drained energy, what got stuck.'),
    `<p class="small muted mb">${inbox.length ? `${inbox.length} items to decide on: give each a status or a date, or let it go.` : 'Inbox is empty.'}</p><div class="list">${inbox.map(t => taskRow(t)).join('')}</div>`,
    `<div class="stack">${overdue.length ? `<div><div class="eyebrow mb">Overdue</div><div class="list">${overdue.map(t => taskRow(t)).join('')}</div></div>` : '<p class="small muted">Nothing overdue.</p>'}<div><div class="eyebrow mb">Deadlines in the next two weeks</div><div class="list">${deadlines.length ? deadlines.map(t => taskRow(t)).join('') : '<p class="small muted">None.</p>'}</div></div></div>`,
    `<p class="small muted mb">Pick up to three for the week of ${esc(D.fmt(nextWs))}. They appear on the home page.</p><div class="field mb"><label for="wf">Weekly focus (one line)</label><input class="input" id="wf" data-bind="weeks|w${nextWs}|focus" value="${esc(nw.focus || '')}" placeholder="e.g. finish experiment write-up, rest properly"></div><div class="list">${candidates.map(t => `<div class="item" style="align-items:center"><input type="checkbox" class="cb sq" ${(nw.priorities || []).includes(t.id) ? 'checked' : ''} data-act="weekPriority" data-id="${t.id}" data-ws="${nextWs}" aria-label="${esc(t.title)}"><div class="body"><div class="title" data-act="edit" data-col="tasks" data-id="${t.id}">${esc(t.title)}</div><div class="meta">${areaChip(t.area)}${t.dueDate ? `<span class="pill due">Due ${esc(D.rel(t.dueDate))}</span>` : ''}</div></div></div>`).join('')}</div>`,
    `<div class="stack"><p class="small muted">Open each planner, then note anything here.</p><div class="row"><button class="btn sm" type="button" data-act="nav" data-page="gym">${icon('activity')} Plan workouts</button><button class="btn sm" type="button" data-act="nav" data-page="food">${icon('utensils')} Plan meals</button><button class="btn sm" type="button" data-act="nav" data-page="calendar">${icon('calendar')} Personal time</button></div>${ta('plan', 'Sessions, meals, people, rest.')}</div>`,
    ta('stop', 'What to postpone, simplify or stop entirely.'),
  ];
  return `<div class="card stack"><div class="row between"><div><h3>Weekly review</h3><p class="small muted">About 15 minutes · week of ${esc(D.fmt(ws))}${w.reviewedAt ? ' · completed ' + new Date(w.reviewedAt).toLocaleDateString() : ''}</p></div></div>
    <div class="steps">${WEEKLY_STEPS.map((s, i) => `<button type="button" aria-current="${i === step ? 'step' : 'false'}" class="${i < step ? 'done' : ''}" data-act="reviewStep" data-n="${i}">${i + 1}. ${s}</button>`).join('')}</div>
    <h4>${step + 1}. ${WEEKLY_STEPS[step]}</h4>${bodies[step]}
    <div class="row between"><button class="btn" type="button" data-act="reviewStep" data-n="${Math.max(0, step - 1)}" ${step === 0 ? 'disabled' : ''}>${icon('chevronl')} Back</button>${step < WEEKLY_STEPS.length - 1 ? `<button class="btn primary" type="button" data-act="reviewStep" data-n="${step + 1}">Next ${icon('chevron')}</button>` : `<button class="btn primary" type="button" data-act="reviewDone" data-ws="${ws}">${icon('check')} Finish review</button>`}</div></div>`;
}
/* ---------- Goals board ---------- */
const GOAL_HORIZONS = ['This month', 'This quarter', 'This year', 'Longer'];
function goalProgress(g) { const ps = Store.all('projects').filter(p => p.goalId === g.id && !p.archived); let done = 0, total = 0; ps.forEach(p => { const pr = Projects.progress(p); done += pr.done; total += pr.total; }); return { ps, done, total, pct: total ? done / total * 100 : (ps.length && ps.every(p => p.status === 'Completed') ? 100 : 0) }; }
function goalCard(g) {
  const pr = goalProgress(g);
  return `<div class="gl-card ${g.status !== 'Active' ? 'muted-card' : ''}" style="--ac:var(--t-${esc(g.area || 'other')})">
    <div class="gl-top"><button type="button" class="gl-star ${g.featured ? 'on' : ''}" data-act="goalFeature" data-id="${g.id}" aria-label="${g.featured ? 'Remove from Home' : 'Show on Home'}" title="${g.featured ? 'Showing on Home' : 'Show on Home'}">${icon('star')}</button><button type="button" class="gl-title" data-act="edit" data-col="goals" data-id="${g.id}">${esc(g.title)}</button>${menuBtn('goals', g.id)}</div>
    ${g.why ? `<p class="gl-why">${esc(g.why)}</p>` : ''}
    <div class="row small">${areaChip(g.area)}${g.status !== 'Active' ? `<span class="pill">${esc(g.status)}</span>` : ''}</div>
    ${pr.ps.length ? `<div class="gl-pr">${pr.total ? `${bar(pr.pct)}<span class="tiny muted num">${pr.done}/${pr.total}</span>` : ''}</div><div class="gl-ps">${pr.ps.map(p => `<button type="button" class="proj-pill pill" data-act="projectOpen" data-id="${p.id}"><i style="background:${Projects.color(p)}"></i>${esc(p.name)}</button>`).join('')}</div>` : ''}
  </div>`;
}
function goalsBoard() {
  const goals = Store.all('goals').filter(g => !g.archived); const live = goals.filter(g => g.status === 'Active'); const rest = goals.filter(g => g.status !== 'Active');
  const mk = D.monthKey(D.today()); const focus = ((Store.get('months', mk) || {}).focus || []).filter(x => x && x.trim());
  return `<div class="stack-l">
    ${focus.length ? `<div class="card gl-focus"><div class="eyebrow">${esc(D.monthLabel(mk))} focus</div><ol>${focus.map(f => `<li>${esc(f)}</li>`).join('')}</ol><button class="btn ghost sm" type="button" data-act="tab" data-scope="goals" data-tab="monthly">Edit in monthly review</button></div>` : ''}
    <div class="gl-board">${GOAL_HORIZONS.map(hz => { const l = live.filter(g => (g.horizon || 'This year') === hz); return `<div class="gl-col"><div class="gl-ch"><h3>${hz}</h3><span class="faint small num">${l.length || ''}</span></div>
      ${l.map(goalCard).join('')}
      <div class="quickadd sm gl-add"><input class="input sm" id="gq_${hz.replace(/\W/g, '')}" placeholder="+ Add a goal" data-enter="goalQuick" data-horizon="${hz}" autocomplete="off"></div></div>`; }).join('')}</div>
    ${rest.length ? `<details class="card"><summary class="small muted" style="cursor:pointer">Done, paused & dropped (${rest.length})</summary><div class="gl-rest">${rest.map(goalCard).join('')}</div></details>` : ''}
    ${goals.length ? '' : `<p class="small muted">Tip: star a goal to keep it on your Home page. Link projects to a goal from the project page to see progress here.</p>`}
  </div>`;
}

/* ---------- Monthly review ---------- */
const MR_LEGACY = { finance: 'finances', research: 'research', gym: 'health', islam: 'faith', personal: 'relationships', hobbies: 'hobbies', writing: 'creative' };
const MR_FACES = ['', 'Rough', 'Meh', 'Okay', 'Good', 'Great'];
function mrStats(mk) {
  const out = []; const inMonth = d => (d || '').startsWith(mk); const msDate = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const tile = (l, v, sub) => out.push({ l, v, sub });
  try { tile('Tasks done', Store.all('tasks').filter(t => t.completedAt && msDate(t.completedAt) === mk).length); } catch (e) {}
  try { tile('Workouts', Store.all('workouts').filter(w => w.status === 'done' && inMonth(w.date)).length); } catch (e) {}
  try { const ms = TT.all().filter(e => TT.dateOf(e.startMs).startsWith(mk)).reduce((s, e) => s + TT.dur(e), 0); if (ms) tile('Hours tracked', Math.round(ms / 36e5 * 10) / 10); } catch (e) {}
  try { const t = Fin.totals(mk); if (t.count) tile('Spent', money(t.spending), t.income ? `${money(t.income)} in` : ''); } catch (e) {}
  try { const n = Store.all('hobbyLogs').filter(l => inMonth(l.date)).length; if (n) tile('Hobby logs', n); } catch (e) {}
  try { const a = !hiddenModule('hard75') && H75.current(); if (a) { let n = 0; D.range(`${mk}-01`, D.monthEnd(mk)).forEach(d => { if (d >= a.start && d <= D.today() && H75.progress(a, d).complete) n++; }); tile('75 Hard days', n); } } catch (e) {}
  return out;
}
function monthlyReview() {
  const mk = UI.get('mrMonth') || D.monthKey(D.today()); const m = Store.get('months', mk) || { id: mk }; const r = m.review || {}; const prev = (Store.get('months', D.addMonths(mk, -1)) || {}).review || {};
  const nk = D.addMonths(mk, 1); const next = (Store.get('months', nk) || {}).focus || [];
  const ratings = r.ratings || {}; const notes = r.areaNotes || {}; const checks = r.goalCheck || {};
  const areas = AREAS.filter(a => a.id !== 'goals' && !hiddenModule(a.page));
  const goals = Store.all('goals').filter(g => !g.archived && (g.status === 'Active' || checks[g.id]));
  const rated = areas.filter(a => ratings[a.id]).length; const stats = mrStats(mk);
  const ta = (k, label, ph, ic) => `<div class="card mr-q"><label for="mr_${k}">${icon(ic)} ${label}</label><textarea class="textarea autogrow" id="mr_${k}" rows="3" data-mr="${k}" placeholder="${esc(ph)}">${esc(r[k] || '')}</textarea></div>`;
  return `<div class="stack-l mr">
    <div class="mr-head"><div class="row-nw">${monthNav('mrMonth', mk)}</div>${r.doneAt ? `<span class="pill ok">${icon('check')} Reviewed ${esc(new Date(r.doneAt).toLocaleDateString())}</span>` : `<span class="small muted">About 10 minutes. Skip anything that doesn’t fit.</span>`}</div>
    ${stats.length ? `<div><div class="eyebrow mb">Your month in numbers</div><div class="tiles">${stats.map(x => `<div class="tile"><div class="l">${esc(x.l)}</div><div class="v num">${esc(String(x.v))}</div>${x.sub ? `<div class="tiny muted">${esc(x.sub)}</div>` : ''}</div>`).join('')}</div></div>` : ''}
    <div><div class="eyebrow mb">1 · Reflect</div><div class="mr-qs">${ta('wins', 'Wins', 'What went well — big or small?', 'star')}${ta('challenges', 'Challenges', 'What was hard, or got stuck?', 'activity')}${ta('lessons', 'Lessons', 'What would you tell yourself at the start of the month?', 'sparkle')}</div></div>
    <div class="card stack-s"><div class="row-nw between"><div><div class="eyebrow">2 · How each area felt</div><p class="small muted">Tap a score. Add a line only if you want to.</p></div><span class="small muted num">${rated}/${areas.length}</span></div>
      <div class="mr-areas">${areas.map(a => { const v = ratings[a.id] || 0; const pv = (prev.ratings || {})[a.id] || 0; const note = notes[a.id] != null ? notes[a.id] : (r[MR_LEGACY[a.id]] || ''); return `<div class="mr-area ${v ? 'rated' : ''}" style="--ac:var(--t-${a.id})"><div class="mr-an"><span class="mr-ic">${icon(a.icon)}</span><b>${esc(a.label)}</b></div>
        <div class="mr-scale" role="group" aria-label="${esc(a.label)} score">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="${v >= n ? 'on' : ''} ${v === n ? 'cur' : ''}" data-act="mrRate" data-area="${a.id}" data-n="${n}" aria-pressed="${v === n}" title="${MR_FACES[n]}">${n}</button>`).join('')}<span class="mr-lbl tiny ${v ? '' : 'faint'}">${v ? MR_FACES[v] : pv ? `last: ${MR_FACES[pv]}` : ''}${v && pv ? (v > pv ? ' ↑' : v < pv ? ' ↓' : ' =') : ''}</span></div>
        <input class="input sm mr-note" data-mr-note="${a.id}" value="${esc(note)}" placeholder="A line about it (optional)" autocomplete="off"></div>`; }).join('')}</div></div>
    <div class="card stack-s"><div class="eyebrow">3 · Goals check-in</div>${goals.length ? `<div class="mr-goals">${goals.map(g => `<div class="mr-goal"><button type="button" class="gl-title" data-act="edit" data-col="goals" data-id="${g.id}">${esc(g.title)}</button><span class="tiny muted">${esc(g.horizon || '')}</span><div class="segmented sm" role="group" aria-label="${esc(g.title)}">${[['on', 'On track'], ['tweak', 'Adjust'], ['pause', 'Pause'], ['done', 'Done']].map(([k, l]) => `<button type="button" data-act="mrGoal" data-id="${g.id}" data-v="${k}" aria-pressed="${checks[g.id] === k}">${l}</button>`).join('')}</div></div>`).join('')}</div>` : `<p class="small muted">No active goals. <button class="btn ghost sm" type="button" data-act="tab" data-scope="goals" data-tab="overview">Add one</button></p>`}</div>
    <div class="card stack-s"><div class="eyebrow">4 · Focus for ${esc(D.monthLabel(nk))}</div><p class="small muted">Up to three. They show at the top of your Goals.</p>${[0, 1, 2].map(i => `<div class="mr-focus"><span class="num">${i + 1}</span><input class="input" data-mr-focus="${i}" data-mk="${nk}" value="${esc(next[i] || '')}" placeholder="${['e.g. Submit the methods chapter draft', 'e.g. Three photo walks', 'e.g. Sleep by 10pm on weeknights'][i]}" autocomplete="off"></div>`).join('')}</div>
    <div class="row between"><span class="small muted">Everything saves as you type.</span><button class="btn primary" type="button" data-act="mrDone">${icon('check')} ${r.doneAt ? 'Update review' : 'Finish review'}</button></div>
  </div>`;
}
function mrSave(mk, fn) { const rec = Store.get('months', mk) || { id: mk }; const review = Object.assign({}, rec.review || {}); fn(review, rec); return Store.put('months', Object.assign({}, rec, { review })); }
Object.assign(Actions, {
  goalQuick(d, el) { const t = el.value.trim(); if (!t) return; Store.put('goals', { title: t, horizon: d.horizon, status: 'Active', area: 'other' }); el.value = ''; toast('Goal added — tap it to add why and an area'); setTimeout(() => { const n = $('#' + CSS.escape(el.id)); if (n) n.focus(); }, 60); },
  mrRate(d) { const mk = UI.get('mrMonth') || D.monthKey(D.today()); mrSave(mk, r => { const x = Object.assign({}, r.ratings || {}); x[d.area] = x[d.area] === Number(d.n) ? 0 : Number(d.n); r.ratings = x; }); },
  mrGoal(d) {
    const mk = UI.get('mrMonth') || D.monthKey(D.today()); const g = Store.get('goals', d.id); if (!g) return; let cur;
    mrSave(mk, r => { const x = Object.assign({}, r.goalCheck || {}); cur = x[d.id] === d.v ? null : d.v; if (cur) x[d.id] = cur; else delete x[d.id]; r.goalCheck = x; });
    if (cur === 'pause' || cur === 'done') { const prev = g.status; Store.patch('goals', d.id, { status: cur === 'pause' ? 'Paused' : 'Done' }); toast(cur === 'done' ? 'Goal marked done 🎉' : 'Goal paused', { undo: () => Store.patch('goals', d.id, { status: prev }) }); }
    else if (g.status !== 'Active' && (cur === 'on' || cur === 'tweak')) Store.patch('goals', d.id, { status: 'Active' });
  },
  mrDone() { const mk = UI.get('mrMonth') || D.monthKey(D.today()); mrSave(mk, r => { r.doneAt = Date.now(); }); toast('Monthly review saved. Nice work.'); },
});
document.addEventListener('change', e => {
  const t = e.target; if (!t.closest) return; const mk = UI.get('mrMonth') || D.monthKey(D.today());
  const q = t.closest('[data-mr]'); if (q) { const rec = Store.get('months', mk) || { id: mk }; Store.put('months', Object.assign({}, rec, { review: Object.assign({}, rec.review || {}, { [q.dataset.mr]: q.value }) }), { silent: true }); Sync.schedule(); SaveStatus.saving(); return; }
  const n = t.closest('[data-mr-note]'); if (n) { const rec = Store.get('months', mk) || { id: mk }; const rv = Object.assign({}, rec.review || {}); rv.areaNotes = Object.assign({}, rv.areaNotes || {}, { [n.dataset.mrNote]: n.value.trim() }); Store.put('months', Object.assign({}, rec, { review: rv }), { silent: true }); Sync.schedule(); SaveStatus.saving(); return; }
  const f = t.closest('[data-mr-focus]'); if (f) { const k = f.dataset.mk; const rec = Store.get('months', k) || { id: k }; const focus = (rec.focus || ['', '', '']).slice(); while (focus.length < 3) focus.push(''); focus[+f.dataset.mrFocus] = f.value.trim(); Store.put('months', Object.assign({}, rec, { focus }), { silent: true }); Sync.schedule(); SaveStatus.saving(); }
});
registerPage({
  id: 'goals', title: 'Goals & Reviews', icon: 'target',
  render() {
    const tab = UI.get('goals') || 'overview';
    const head = `<div class="page-head"><div><h1>Goals & reviews</h1><p>Goals by time horizon, a 15-minute weekly reset, and a monthly look back.</p></div><div class="row"><button class="btn" type="button" data-act="new" data-col="goals">${icon('plus')} Goal</button></div></div>
      ${tabsHtml('goals', [{ id: 'overview', label: 'Goals' }, { id: 'weekly', label: 'Weekly review' }, { id: 'monthly', label: 'Monthly review' }], tab)}`;
    return head + (tab === 'weekly' ? weeklyReview() : tab === 'monthly' ? monthlyReview() : goalsBoard());
  },
});

/* ---------- Settings ---------- */
const TZS = ['America/Edmonton', 'America/Vancouver', 'America/Toronto', 'America/Winnipeg', 'America/Halifax', 'America/St_Johns', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Asia/Dhaka', 'Asia/Karachi', 'Asia/Kolkata', 'Asia/Riyadh', 'Asia/Dubai', 'UTC'];
const DASH_CARDS = { today: 'Today', week: 'This week', capture: 'Quick capture', areas: 'Life areas', goals: 'Current goals' };
Object.assign(Actions, {
  moduleToggle(d, el) { const s = Settings.get(); const hidden = el.checked ? s.hidden.filter(x => x !== d.page) : s.hidden.concat(d.page); Settings.set({ hidden: Array.from(new Set(hidden)) }); App.renderNav(); },
  dashMove(d) { const s = Settings.get(); const order = s.dashboard.slice(); const i = order.indexOf(d.k); const j = i + Number(d.n); if (i < 0 || j < 0 || j >= order.length) return; [order[i], order[j]] = [order[j], order[i]]; Settings.set({ dashboard: order }); },
  async exportData() { const recs = []; Object.keys(Store.data).forEach(c => Store.all(c).forEach(r => recs.push(r))); const text = JSON.stringify({ app: 'Station', version: 1, exportedAt: new Date().toISOString(), records: recs }, null, 1); await offerDownload(`station-backup-${D.today()}.json`, text, 'Backup (JSON)'); },
  importData() { const h = Modal.open({ title: 'Import a backup', html: `<div class="stack"><p class="small muted">Choose a backup file exported from this app, or paste its contents. Items you still have are replaced only if the backup’s copy is newer, and items you deleted come back. Nothing is removed. Attached files aren’t in backups.</p><input type="file" accept="application/json,.json" id="impFile" class="input"><textarea class="textarea" id="impText" rows="6" placeholder="…or paste JSON here"></textarea></div>`, foot: `<button class="btn" type="button" data-close>Cancel</button><button class="btn primary" type="button" id="impGo">Import</button>` });
    $('#impFile', h.el).addEventListener('change', e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => { $('#impText', h.el).value = t; }); });
    $('#impGo', h.el).onclick = () => { let data; try { data = JSON.parse($('#impText', h.el).value); } catch (e) { toast('That is not valid JSON'); return; } const recs = Array.isArray(data) ? data : (data.records || []); const n = importRecords(recs); Sync.schedule(); App.renderNav(); bump(); h.close(); toast(`Imported ${n} records`); };
  },
  async clearDemo() {
    const demo = []; Object.keys(Store.data).forEach(c => Store.all(c).forEach(r => { if (r.demo) demo.push(r); }));
    const plan = Gym.plan(); const demoDays = (plan.days || []).filter(d => d.demo);
    const n = demo.length + demoDays.length; if (!n) { toast('No example records left'); return; }
    const ok = await confirmDialog({ title: `Remove ${n} example records?`, text: 'Only records labelled "Example" are removed. Your own entries stay.', confirmLabel: 'Remove examples' }); if (!ok) return;
    demo.forEach(r => Store.remove(r.col, r.id, { silent: true }));
    if (demoDays.length) Gym.savePlan(Object.assign({}, plan, { days: plan.days.filter(d => !d.demo) }), true);
    Settings.set({ demoSeeded: true }); Sync.schedule(); bump();
    toast('Examples removed', { undo: () => { demo.forEach(r => Store.put(r.col, r)); if (demoDays.length) Gym.savePlan(plan, true); } });
  },
  writingFont(d) { Settings.set({ writingFont: d.font }); toast('Default writing font changed'); },
  sidebarModeSet(d) { App.setSidebarMode(d.mode); bump(); },
  async clearAll() { const ok = await confirmDialog({ title: 'Delete everything?', text: 'This removes every item and file from your account, on all your devices. Your account itself stays. Export a backup first if you might want it back.', confirmLabel: 'Delete all my data' }); if (!ok) return; const all = []; Object.keys(Store.data).forEach(c => Store.all(c).forEach(r => all.push(r))); all.forEach(r => { if (r.col === 'files' && !r.url) Files.forget(r.id); Store.put(r.col, { id: r.id, createdAt: r.createdAt }, { silent: true }); Store.remove(r.col, r.id, { silent: true }); }); Sync.schedule(); if (CalFeed.on()) CalFeed.off(); ExtCal.saveCache({}); bump(); toast('All data deleted'); },
});
/* Brings a backup's records in and returns how many. Newer copies win, except settings, which are combined, and
   deleted items, which come back: that is what a backup is for. */
function importRecords(recs) {
  const good = recs.filter(r => r && r.col && r.id && !r.deleted); let n = 0, wanted = [];
  good.forEach(r => {
    const mine = Store.raw(r.col, r.id); const gone = !mine || mine.deleted, newer = gone || (r.updatedAt || 0) >= (mine.updatedAt || 0);
    if (r.col === 'singles' && r.id === 'settings') {
      const own = Object.assign({}, Store.single('settings')); if (!own.name) delete own.name;
      const { addons, calFeed, extCals, ...theirs } = r; wanted = Array.isArray(addons) ? addons : [];
      Settings.set(Object.assign({}, newer ? own : theirs, newer ? theirs : own, { addons: Addons.chosen() })); n++; return;
    }
    if (newer) { Store.put(r.col, Object.assign({}, r, r.col === 'files' && !r.url && gone ? { status: 'missing', cloudError: '' } : {}, { updatedAt: Math.max(Date.now(), (r.updatedAt || 0) + 1) }), { silent: true }); n++; }
  });
  // Show what the backup actually uses, unless its owner had hidden that section.
  const hidden = Settings.get().hidden;
  Addons.list.filter(a => !Addons.on(a.id) && !hidden.includes(a.page) && (wanted.includes(a.id) || good.some(a.usedBy))).forEach(a => Addons.set(a.id, true));
  return n;
}
registerPage({
  id: 'settings', title: 'Settings', icon: 'settings',
  mount() { Supa.loadUsage(); },
  render() {
    const s = Settings.get(); const sup = Reminders.support(); const demoCount = Object.keys(Store.data).reduce((n, c) => n + Store.all(c).filter(r => r.demo).length, 0) + (Gym.plan().days || []).filter(d => d.demo).length; const sbMode = App.sidebarMode(); 
    const storage = Store.local !== 'ok' ? ['warn', 'This browser can’t keep a copy, so Station needs a connection here. Try a normal (non-private) window.'] : ['', 'Everything is saved to your account. This browser keeps a copy so Station opens fast and works offline. If two devices edit the same item, the latest edit wins. Backups don’t include attached files.'];
    return `<div class="page-head"><div><h1>Settings</h1></div></div><div class="grid grid-2">
      <div class="card stack"><h3>You</h3><div class="field"><label for="setName">Name</label><input class="input" id="setName" data-bind="settings|x|name" value="${esc(s.name)}"></div><div class="field"><label for="setTz">Time zone</label><input class="input" id="setTz" list="tzlist" data-bind="settings|x|tz" value="${esc(s.tz)}"><datalist id="tzlist">${TZS.map(t => `<option value="${t}">`).join('')}</datalist><span class="help">Used for "today" and the calendar. Reminders use your device clock.</span></div>
        <div class="field"><span class="label">Theme</span>${App.themeButtons()}</div></div>
      ${accountCard()}
      <div class="card stack"><h3>Storage & backup</h3><div class="notice ${storage[0]}">${storage[1]}</div><div class="row"><button class="btn" type="button" data-act="exportData">${icon('download')} Export backup</button><button class="btn" type="button" data-act="importData">${icon('upload')} Import</button></div><div class="sep"></div><div class="row between"><span class="small">${demoCount ? `${demoCount} example records in the app` : 'No example records'}</span><button class="btn sm" type="button" data-act="clearDemo" ${demoCount ? '' : 'disabled'}>Clear examples</button></div><div class="row between"><span class="small muted">Delete everything</span><button class="btn sm danger" type="button" data-act="clearAll">Delete all data</button></div></div>
      <div class="card stack"><h3>Modules</h3><p class="small muted">Hide sections you are not using. Their data is kept.</p><div class="stack-s">${AREAS.filter(a => !Addons.list.some(x => x.page === a.page)).map(a => `<label class="check"><input type="checkbox" ${hiddenModule(a.page) ? '' : 'checked'} data-act="moduleToggle" data-page="${a.page}"> ${esc(a.label)}</label>`).join('')}</div></div>
      ${addonsCard()}
      <div class="card stack"><h3>Writing</h3><p class="small muted">The font your notes, tasks and pages open in. You can still change it per page with the <strong>Aa</strong> button.</p><div class="fontpick">${Blocks.FONTS.map(f => `<button type="button" class="fp" data-act="writingFont" data-font="${f.id}" aria-pressed="${(s.writingFont || 'sans') === f.id}"><span class="fp-aa be" data-font="${f.id}">Aa</span><span class="fp-l">${esc(f.label)}</span></button>`).join('')}</div><p class="tiny faint">Writing pieces start in Serif unless you pick a font on the piece itself.</p></div>
      <div class="card stack"><h3>Layout</h3><div class="field"><span class="label">Sidebar</span><div class="segmented"><button type="button" data-act="sidebarModeSet" data-mode="pinned" aria-pressed="${sbMode === 'pinned'}">Always show</button><button type="button" data-act="sidebarModeSet" data-mode="auto" aria-pressed="${sbMode === 'auto'}">Show on hover</button></div><span class="help">"Show on hover" hides the sidebar until you move the mouse to the left edge (or press ☰). Shortcut: Ctrl/⌘ + \\</span></div><p class="small muted">Pinned sections (shown first in the sidebar)</p><div class="chips">${AREAS.filter(a => !hiddenModule(a.page)).map(a => `<button class="chipbtn" type="button" aria-pressed="${s.pinned.includes(a.page)}" data-act="pin" data-page="${a.page}">${icon('pin')} ${esc(a.label)}</button>`).join('')}</div></div>
      <div class="card stack"><h3>Reminders</h3><div class="notice">Reminders only pop up while Station is open.</div><div class="row"><button class="btn" type="button" data-act="nudgeOpen">${icon('bell')} To-do reminders</button></div><p class="tiny faint">${Nudge.cfg().on ? `On at ${esc(fmtNudgeTimes())}` : 'Off'}</p><div class="sep"></div><div class="small muted">Browser notifications: ${esc(sup.label)}.</div><div class="row"><button class="btn sm" type="button" data-act="remAsk">Ask permission</button><button class="btn sm" type="button" data-act="remTest">Test</button></div></div>
      <div class="card stack"><h3>Privacy</h3><p class="small">Your data and files are encrypted in storage. Other users can’t see them. No bank connections, no analytics.</p><p class="small">What encryption doesn’t cover:</p><ul class="small howto"><li>Station’s server holds the key, so the person who runs it, Neeor, could technically read what you store.</li><li>Someone who took over the whole server would get both the data and the key.</li><li>The database itself still shows your email address, how many items you have, their sizes and when they change. It also records when and where you signed in (internet address and browser), and keeps your password only in scrambled form.</li><li>Cloudflare carries the traffic between you and Station, so it could technically see what passes through.</li><li>If you turn on the Apple Calendar link, anyone who has that link can see the calendar items in it.</li><li>The copy on this device is not separately encrypted. Your phone or computer’s own lock protects it.</li></ul><div class="row"><a class="btn sm" href="/privacy.html" target="_blank" rel="noopener">Privacy policy</a><a class="btn sm" href="/terms.html" target="_blank" rel="noopener">Terms of use</a></div></div>
    </div>`;
  },
});

/* ---------- Start here ---------- */
registerPage({
  id: 'start', title: 'Start Here', icon: 'compass',
  render() {
    const card = (ic, title, body) => `<div class="card guide-card"><div class="gc-ic">${icon(ic)}</div><div class="stack-s"><h3>${title}</h3>${body}</div></div>`;
    return `<div class="page-head"><div><h1>Start here</h1><p>A five-minute habit, not another job. This guide stays in the sidebar.</p></div></div>
    <div class="guide-steps">
      <div class="gs"><span class="gs-n">1</span><div><b>Morning</b><p>On Home, write one line of intention and star up to three tasks as today's priorities.</p></div></div>
      <div class="gs"><span class="gs-n">2</span><div><b>During the day</b><p>Press <kbd>Capture</kbd> for anything that pops up — a task, note, expense, meal or idea. Sort it later.</p></div></div>
      <div class="gs"><span class="gs-n">3</span><div><b>Evening</b><p>Tap your habits on Home, then open the check-in to rate mood and energy and write a line.</p></div></div>
    </div>
    <div class="grid grid-2 mt">
      ${card('note', 'Notes inside everything', `<p class="small">Every task, project, note, event, goal, meeting and paper has its own notes page. Click a task to open it — "More details" stays closed until you want it.</p><p class="small">Type <kbd>/</kbd> to insert a block: to-do, heading, bullet or numbered list, toggle, quote, callout, code, image, link or divider. Shortcuts: <kbd>#</kbd> heading · <kbd>-</kbd> bullet · <kbd>[]</kbd> to-do · <kbd>&gt;</kbd> toggle · <kbd>"</kbd> quote · <kbd>\`\`\`</kbd> code · <kbd>---</kbd> divider.</p><p class="small">Press ${icon('expand')} for full screen and <strong>Aa</strong> to change the font.</p>`)}
      ${card('activity', 'Gym in three taps', `<p class="small">List your days once under <strong>Gym → Plan</strong> (Day 1, Day 2… with sets and a rep range). The day that's up next waits for you — tap <strong>Start</strong>, type weight × reps and tick each set.</p><p class="small">Next time the weights are suggested for you: hit the top of the rep range on every set and the weight goes up; otherwise aim for one more rep. Your progress chart and bodyweight log are under <strong>Progress</strong>.</p>`)}
      ${card('calendar', 'Station on your phone', `<p class="small">On iPhone, open Station in Safari, tap <strong>Share → Add to Home Screen</strong>, and it opens like any other app. It also works offline and catches up when you’re back.</p><p class="small">Reminders only pop up while Station is open. For one that rings anyway, open the event and tap <strong>Add to Google Calendar</strong>.</p>`)}
      ${card('chart', 'See your progress', `<p class="small"><strong>Habits → Progress</strong> charts every habit day by day and week by week. <strong>Habits → History</strong> keeps every check-in to reread. <strong>Finances</strong> shows where the money went and came from.</p><p class="small"><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd> searches everything.</p>`)}
      ${card('target', 'Weekly review (15 minutes)', `<p class="small"><strong>Goals & Reviews → Weekly review</strong> walks you through what went well, what was hard, clearing the inbox, deadlines, next week's three priorities, and what to stop.</p>`)}
      ${card('settings', 'Make it yours', `<p class="small">Settings: pick a default writing font, make the sidebar show only when you point at the left edge, pin favourite sections and hide the ones you don't use. 75 Hard, Islam and a gym rotation are there as <strong>Add-ons</strong>.</p><p class="small">Every device you sign in on shows the same data. Example records are marked "Example" and can be cleared in one click.</p>`)}
    </div>`;
  },
});

