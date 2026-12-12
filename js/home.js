/* ===== home.js ===== */
/* Home: a calm overview — today's progress, what's next, check-in, this week, life areas */
'use strict';

function homeNumbers(today) {
  const remaining = Tasks.todayList(today).length;
  const doneToday = Store.all('tasks').filter(t => !t.archived && ((t.status === 'Done' && t.completedAt && D.parts(new Date(t.completedAt)).date === today) || (Recur.active(t) && (t.doneDates || []).includes(today)))).length;
  const hp = Habits.todayProgress(today);
  const ws = D.weekStart(today), we = D.add(ws, 6);
  const moved = Store.all('workouts').filter(w => w.status === 'done' && w.date >= ws && w.date <= we).length;
  let target = 0; try { target = Gym.perWeek(); } catch (e) {}
  return { tasks: { done: doneToday, total: doneToday + remaining }, habits: hp, move: { done: moved, total: target || 3 } };
}
function homeHero(today) {
  const s = Settings.get(); const day = Habits.day(today); const n = homeNumbers(today);
  const hour = +D.nowTime().slice(0, 2); const greet = hour < 5 ? 'Still up' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const ringBtn = (page, frac, inner, label, sub, extra = '') => `<button class="hring" type="button" data-act="nav" data-page="${page}" ${extra}>${Charts.ring(frac, { size: 58, inner, label })}<span class="hr-l">${esc(label)}</span><span class="hr-s">${esc(sub)}</span></button>`;
  const ci = Habits.hasCheckIn(day);
  return `<section class="home-hero">
    <div class="hh-text">
      <div class="hh-date">${esc(D.fmt(today, 'full'))}</div>
      <h1 class="hh-greet">${greet}, ${esc(s.name)}.</h1>
      <label class="hh-intent"><span class="sr-only">Today's intention</span><input class="input inline" id="intention_home" data-bind="days|${today}|intention" value="${esc(day.intention || '')}" placeholder="One line — what would make today good?"></label>
    </div>
    <div class="hh-rings">
      ${ringBtn('tasks', n.tasks.total ? n.tasks.done / n.tasks.total : 0, n.tasks.total ? `${n.tasks.done}/${n.tasks.total}` : '0', 'Tasks', n.tasks.total ? (n.tasks.done === n.tasks.total ? 'All done' : `${n.tasks.total - n.tasks.done} left today`) : 'Nothing planned')}
      ${ringBtn('habits', n.habits.total ? n.habits.done / n.habits.total : 0, n.habits.total ? `${n.habits.done}/${n.habits.total}` : '0', 'Habits', ci ? 'Checked in' : 'Not checked in')}
      ${hiddenModule('gym') ? '' : ringBtn('gym', n.move.done / n.move.total, `${n.move.done}/${n.move.total}`, 'Movement', 'this week')}
    </div>
  </section>`;
}
function homeToday(today) {
  const list = Tasks.todayList(today); const focus = list.filter(t => t.focusDate === today); const rest = list.filter(t => t.focusDate !== today);
  const overdue = Tasks.overdue(today);
  return `<section class="card stack hcard">
    <div class="hc-head"><h2>${icon('tasks')} Today</h2><button class="btn ghost sm" type="button" data-act="nav" data-page="tasks">All tasks ${icon('chevron')}</button></div>
    ${focus.length ? `<div class="hfocus"><div class="eyebrow">Priorities</div><div class="list">${focus.map(t => taskRow(t)).join('')}</div></div>` : `<p class="hint">${icon('star')}<span>Star up to three tasks as today's priorities (task menu → <em>Make today's priority</em>).</span></p>`}
    <div class="quickadd"><input class="input sm" id="qa_home" placeholder="Add a task for today…" data-enter="taskQuickAdd" data-planned="today" data-status="Next" aria-label="Add a task for today"><button class="btn sm primary" type="button" data-act="taskQuickAdd" data-planned="today" data-status="Next" aria-label="Add task">${icon('plus')}</button></div>
    ${rest.length ? `<div class="list">${rest.map(t => taskRow(t)).join('')}</div>` : (focus.length ? '' : '<p class="small muted">Nothing else planned for today.</p>')}
    ${overdue.length ? `<details data-ukey="odOpen" ${openAttr('odOpen', false)} class="overdue"><summary>${icon('alert')} ${plural(overdue.length, 'overdue item')}</summary><div class="list">${overdue.map(t => taskRow(t)).join('')}</div></details>` : ''}
  </section>`;
}
function homeSchedule(today) {
  const items = calendarItems(today, today).filter(it => it.kind !== 'due'); const allDay = items.filter(it => it.allDay && it.kind !== 'task'); const timed = items.filter(it => !it.allDay);
  const now = D.nowTime(); let nowShown = false;
  const color = it => it.kind === 'ext' ? 'var(--c-other)' : it.kind === 'task' ? 'var(--info, var(--c3))' : it.kind === 'publish' ? 'var(--c5)' : 'var(--accent)';
  const row = it => { const end = it.endTime || D.toTime(D.mins(it.startTime) + 60); const past = end <= now; const live = !past && it.startTime <= now;
    let out = '';
    if (!nowShown && it.startTime > now) { nowShown = true; out += `<div class="tl-now"><span>Now · ${D.fmtTime(now)}</span></div>`; }
    if (live) nowShown = true;
    return out + `<button class="tl-item ${past ? 'past' : ''} ${live ? 'live' : ''} ${it.done ? 'done' : ''}" type="button" data-act="calOpen" data-kind="${it.kind}" data-id="${esc(it.id)}" data-date="${it.date}" data-key="${it.occKey || it.date}"><span class="tl-time">${D.fmtTime(it.startTime)}</span><span class="tl-dot" style="--c:${color(it)}"></span><span class="tl-body"><b>${esc(it.title)}</b><small>${it.endTime ? 'until ' + D.fmtTime(it.endTime) + ' · ' : ''}${esc(it.kind === 'ext' ? it.calName : areaLabel(it.area) || (it.kind === 'task' ? 'Task' : 'Event'))}${live ? ' · now' : ''}</small></span></button>`; };
  const timedHtml = timed.map(row).join('');
  return `<section class="card stack hcard">
    <div class="hc-head"><h2>${icon('calendar')} Schedule</h2><div class="row-nw"><button class="btn ghost sm" type="button" data-act="new" data-col="events" aria-label="Add event">${icon('plus')}</button><button class="btn ghost sm" type="button" data-act="nav" data-page="calendar">Calendar ${icon('chevron')}</button></div></div>
    ${allDay.length ? `<div class="tl-allday">${allDay.map(it => `<button type="button" class="tl-chip ${it.kind}" data-act="calOpen" data-kind="${it.kind}" data-id="${esc(it.id)}" data-date="${it.date}" data-key="${it.occKey || it.date}">${esc(it.title)}</button>`).join('')}</div>` : ''}
    ${timed.length ? `<div class="tl">${timedHtml}${nowShown ? '' : `<div class="tl-now end"><span>Now · ${D.fmtTime(now)}</span></div>`}</div>` : `<p class="small muted">${allDay.length ? 'No timed items today.' : 'A clear day — nothing scheduled.'}</p>`}
  </section>`;
}
function homeCheckin(today) {
  const day = Habits.day(today); const hs = Habits.all().filter(h => Habits.scheduled(h, today)); const p = Habits.todayProgress(today); const ci = Habits.hasCheckIn(day);
  const mood = day.mood ? MOODS[day.mood - 1] : ''; const energy = day.energy ? ENERGY[day.energy - 1] : '';
  return `<section class="card stack hcard">
    <div class="hc-head"><h2>${icon('sun')} Check-in</h2><span class="pill ${ci ? 'ok' : ''}">${ci ? `${icon('check')} Started` : 'Not yet'}</span></div>
    ${hs.length ? `<div class="hchips">${hs.map(h => { const st = (day.habits || {})[h.id] || ''; return `<button type="button" class="hchip ${st}" data-act="habitTap" data-id="${h.id}" data-date="${today}" aria-pressed="${st === 'done'}" title="${st === 'done' ? 'Done — tap again to mark missed' : st === 'missed' ? 'Missed — tap again to clear' : 'Tap when done'}"><span class="hc-box" aria-hidden="true">${st === 'done' ? icon('check') : st === 'missed' ? icon('x') : ''}</span>${esc(h.name)}</button>`; }).join('')}</div>
      ${Charts.segbar([{ value: p.done, color: 'var(--accent)', label: 'Done', text: String(p.done) }, { value: Math.max(0, p.total - p.done), color: 'var(--line)', label: 'To go', text: String(p.total - p.done) }], { label: `${p.done} of ${p.total} habits done` })}` : `<p class="small muted">No habits yet. <button class="btn ghost sm" type="button" data-act="new" data-col="habits">Add one</button></p>`}
    ${mood || energy || day.reflection ? `<div class="small muted">${mood ? `Mood: <strong>${esc(mood)}</strong>` : ''}${mood && energy ? ' · ' : ''}${energy ? `Energy: <strong>${esc(energy)}</strong>` : ''}${day.reflection ? `<div class="clamp2 mt-xs">“${esc(day.reflection)}”</div>` : ''}</div>` : ''}
    <div class="row"><button class="btn sm" type="button" data-act="checkIn">${icon('edit')} ${ci ? 'Open check-in' : 'Reflect on today'}</button><button class="btn ghost sm" type="button" data-act="habitsTab" data-tab="history">Past check-ins</button></div>
  </section>`;
}
function homeHard75(today) {
  if (typeof H75 === 'undefined' || hiddenModule('hard75')) return ''; const a = H75.current(); if (!a) return ''; const n = H75.dayNo(a, today); const L = H75.cfg().length; if (n < 1 || n > L) return '';
  const d = H75.day(a, today); const tasks = H75.tasksFor(today); const p = H75.progress(a, today);
  return `<section class="card stack hcard h-home"><div class="hc-head"><h2>${icon('flame')} 75 Hard · Day ${n}</h2><span class="pill ${p.complete ? 'ok' : ''}">${p.complete ? `${icon('check')} Done` : `${p.n}/${p.total}`}</span></div>
    <div class="h-dots">${H75.cfg().groups.map(g => { const l = tasks.filter(t => t.group === g.id); if (!l.length) return ''; const n = l.filter(t => H75.taskDone(t, d)).length; return `<span class="${n === l.length ? 'ok' : ''}">${icon(n === l.length ? 'check' : 'clock')}<small>${esc(g.name.replace(/^winter\s+/i, ''))} ${n}/${l.length}</small></span>`; }).join('')}</div>
    <div class="row"><button class="btn sm" type="button" data-act="nav" data-page="hard75">${p.complete ? 'See your journey' : 'Tick off today'}</button></div></section>`;
}
function homeWeek(today) {
  const ws = D.weekStart(today), we = D.add(ws, 6); const w = Store.get('weeks', 'w' + ws) || {};
  const items = calendarItems(ws, we); const byDate = {}; items.forEach(it => { (byDate[it.date] = byDate[it.date] || []).push(it); });
  const deadlines = Tasks.deadlines(today, D.add(today, 7)).slice(0, 4);
  const pick = UI.get('homeDay'); const sel = pick && pick >= ws && pick <= we ? pick : null;
  const dotC = k => k === 'due' ? 'var(--danger)' : k === 'task' ? 'var(--c3)' : k === 'ext' ? 'var(--c-other)' : k === 'publish' ? 'var(--c5)' : 'var(--accent)';
  return `<section class="card stack hcard">
    <div class="hc-head"><h2>${icon('layers')} This week</h2><button class="btn ghost sm" type="button" data-act="nav" data-page="goals">Review ${icon('chevron')}</button></div>
    <input class="input inline sm" id="focus_home" data-bind="weeks|w${ws}|focus" value="${esc(w.focus || '')}" placeholder="This week's focus…" aria-label="Weekly focus">
    <div class="wk" role="group" aria-label="Days this week">${D.range(ws, we).map(d => { const l = byDate[d] || []; const on = d === sel; return `<button type="button" class="wk-d ${d === today ? 'today' : ''} ${d < today ? 'past' : ''} ${on ? 'sel' : ''}" data-act="homeDay" data-date="${d}" aria-pressed="${on}" title="${esc(D.fmt(d, 'long'))}: ${plural(l.length, 'item')}"><span class="wk-n">${DAYS[D.dow(d)].slice(0, 1)}</span><span class="wk-num">${+d.slice(8)}</span><span class="wk-dots">${l.slice(0, 4).map(it => `<i style="background:${dotC(it.kind)}"></i>`).join('')}</span></button>`; }).join('')}</div>
    ${sel ? homeDayPanel(sel, byDate[sel] || [], dotC) : ''}
    ${deadlines.length ? `<div><div class="eyebrow mb-xs">Due soon</div><div class="stack-s">${deadlines.map(t => `<button type="button" class="due-row" data-act="edit" data-col="tasks" data-id="${t.id}"><span class="due-d ${t.dueDate === today ? 'now' : ''}">${esc(D.rel(t.dueDate))}</span><span class="truncate">${esc(t.title)}</span></button>`).join('')}</div></div>` : '<p class="small muted">No deadlines in the next 7 days.</p>'}
  </section>`;
}
/* Tap a day in "This week" to see what's on it, right inside the card */
function homeDayPanel(d, list, dotC) {
  const when = it => it.kind === 'due' || (it.dueToo && !it.startTime) ? 'Due' : it.allDay || !it.startTime ? 'All day' : D.fmtTime(it.startTime);
  return `<div class="wk-panel">
    <div class="wk-ph"><b>${esc(D.fmt(d, 'long'))}</b><div class="row-nw"><button class="btn ghost sm" type="button" data-act="new" data-col="events" data-date="${d}" aria-label="Add an event on ${esc(D.fmt(d, 'long'))}">${icon('plus')} Event</button><button class="btn ghost sm" type="button" data-act="homeCal" data-date="${d}">Calendar ${icon('chevron')}</button></div></div>
    ${list.length ? `<div class="wk-list">${list.map(it => `<button type="button" class="wk-it ${it.done ? 'done' : ''}" data-act="calOpen" data-kind="${it.kind}" data-id="${esc(it.id)}" data-date="${it.date}" data-key="${it.occKey || it.date}"><i style="background:${dotC(it.kind)}"></i><span class="wk-time">${when(it)}</span><span class="wk-title">${esc(it.kind === 'due' ? it.title.replace(/^Due:\s*/, '') : it.title)}${it.kind === 'ext' ? ` <small>${esc(it.calName)}</small>` : ''}</span></button>`).join('')}</div>` : '<p class="small muted">Nothing planned.</p>'}
  </div>`;
}
function homeCapture() {
  const items = QuickCapture.items.filter(it => !it.module || !hiddenModule(it.module)).slice(0, 8);
  return `<section class="card hcard"><div class="hc-head"><h2>${icon('plus')} Capture</h2></div><div class="cap-grid">${items.map(it => `<button class="cap" type="button" data-act="qcOne" data-i="${QuickCapture.items.indexOf(it)}">${icon(it.icon)}<span>${esc(it.label)}</span></button>`).join('')}</div></section>`;
}
function areaStat(id) {
  try {
    const t = D.today(), ws = D.weekStart(t), we = D.add(ws, 6);
    if (id === 'finance') { const x = Fin.totals(D.monthKey(t)); return x.count ? `${money(x.spending)} spent this month` : 'No spending logged this month'; }
    if (id === 'research') { const next = Store.all('meetings').filter(m => m.date >= t).sort(byKey('date'))[0]; const run = Store.all('experiments').filter(e => e.status === 'Running').length; return next ? `Next meeting ${D.rel(next.date).toLowerCase()}` : run ? `${plural(run, 'experiment')} running` : ''; }
    if (id === 'hobbies') { const n = Store.all('hobbies').filter(h => !h.archived).length; return n ? plural(n, 'hobby', 'hobbies') : ''; }
    if (id === 'gym') { if (Gym.active()) return 'Workout in progress'; const nx = Gym.next(t); const n = Store.all('workouts').filter(w => w.status === 'done' && w.date >= ws && w.date <= we).length; return nx.doneToday ? `Done today · ${plural(n, 'session')} this week` : nx.day ? `Next: ${Gym.dayLabel(nx.day)} · ${nx.day.name}` : `${plural(n, 'session')} this week`; }
    if (id === 'hard75') { const a = H75.current(); if (!a) return 'Not started'; const n = H75.dayNo(a, t); if (n < 1) return `Starts ${D.rel(a.start).toLowerCase()}`; const p = H75.progress(a, t); return `Day ${Math.min(n, H75.cfg().length)} · ${p.complete ? 'done today' : `${p.n} of ${p.total} today`}`; }
    if (id === 'food') { const s = Food.plan('w' + ws).slots[t + '|dinner']; return s ? `Dinner: ${Food.slotLabel(s)}` : ''; }
    if (id === 'habits') { const p = Habits.todayProgress(t); return p.total ? `${p.done} of ${p.total} done today` : ''; }
    if (id === 'islam') { const q = Store.all('quranStudy').sort(byKey('date', -1))[0]; return q && q.date ? `Last Qur'an note ${D.rel(q.date).toLowerCase()}` : ''; }
    if (id === 'writing') { const n = Store.all('pieces').filter(p => !p.archived && ['Drafting', 'Editing', 'Ready'].includes(p.stage)).length; return n ? `${n} in progress` : ''; }
    if (id === 'personal') { const b = Fin.upcomingBills(7).length; return b ? `${plural(b, 'bill')} due this week` : ''; }
    if (id === 'goals') { const g = Store.all('goals').filter(x => !x.archived && x.status === 'Active').length; return g ? plural(g, 'active goal') : ''; }
  } catch (e) { /* a module may be hidden or empty */ }
  return '';
}
function homeAreas() {
  const s = Settings.get();
  return `<section><div class="hc-head mb"><h2>${icon('grid')} Life areas</h2></div><div class="areas2">${AREAS.filter(a => !hiddenModule(a.page)).map(a => { const st = areaStat(a.id); return `<button class="area2" type="button" data-act="nav" data-page="${a.page}"><span class="a2-ic" style="background:var(--t-${a.id})">${icon(a.icon)}</span><span class="a2-t"><span class="a2-n">${esc(a.label)}${s.pinned.includes(a.page) ? ` <span class="faint">${icon('pin')}</span>` : ''}</span><span class="a2-s ${st ? 'live' : ''}">${esc(st || a.desc)}</span></span></button>`; }).join('')}</div></section>`;
}
function homeGoals() {
  const g = Store.all('goals').filter(x => x.featured && x.status === 'Active' && !x.archived).slice(0, 3); if (!g.length) return '';
  return `<section class="card hcard"><div class="hc-head"><h2>${icon('target')} Current goals</h2><button class="btn ghost sm" type="button" data-act="nav" data-page="goals">${icon('chevron')}</button></div><div class="goal-row">${g.map(x => `<button type="button" class="goal-chip" data-act="edit" data-col="goals" data-id="${x.id}"><b>${esc(x.title)}</b><small>${esc(x.horizon || '')}${x.success ? ' · ' + esc(x.success) : ''}</small></button>`).join('')}</div></section>`;
}
Object.assign(Actions, {
  qcOne(d) { const it = QuickCapture.items[+d.i]; if (it) it.act(); },
  habitsTab(d) { UI.set('habitsTab', d.tab); App.go('habits'); },
  homeDay(d) { UI.set('homeDay', UI.get('homeDay') === d.date ? null : d.date); bump(); },
  homeCal(d) { UI.set('calView', 'day'); UI.set('calDate', d.date); App.go('calendar'); },
});
registerPage({
  id: 'home', title: 'Home', icon: 'home',
  render() {
    const today = D.today();
    return `<div class="home">${homeHero(today)}
      <div class="home-grid"><div class="home-main">${homeToday(today)}${homeProjects()}${homeSchedule(today)}</div><div class="home-side">${homeCheckin(today)}${homeHard75(today)}${homeWeek(today)}${homeCapture()}</div></div>
      ${homeGoals()}${homeAreas()}</div>`;
  },
});

