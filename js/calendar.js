/* ===== calendar.js ===== */
/* Calendar: events, task occurrences, deadlines; day/week/month/agenda; reminders */
'use strict';

const EVENT_TYPES = ['Appointment', 'Activity', 'Workout', 'Study session', 'Meeting', 'Social', 'Prayer / worship', 'Other'];
Schemas.events = {
  label: 'Event', titleKey: 'title',
  defaults: () => ({ area: 'personal', type: 'Appointment', date: D.today() }),
  fields: rec => [
    { key: 'title', label: 'Title', required: true },
    { key: 'date', label: 'Date', type: 'date', required: true },
    { key: 'startTime', label: 'Start', type: 'time' },
    { key: 'endTime', label: 'End', type: 'time' },
    { key: 'allDay', label: 'All day', type: 'check', text: 'All-day item' },
    { key: 'area', label: 'Area', type: 'select', options: r => areaOptions(r && r.area) },
    { key: 'type', label: 'Type', type: 'select', options: EVENT_TYPES, more: true },
    { key: 'location', label: 'Location', more: true },
    ...Recur.fields(),
    ...reminderFields(),
  ],
  doc: true, docLabel: 'Notes', docClear: ['notes'], docFrom: r => r.notes ? Blocks.fromText(r.notes) : null,
  loadValues: r => Recur.toForm(r),
  validate(m) { if (m.startTime && m.endTime && m.endTime < m.startTime) return 'End time is before start time'; return null; },
  beforeSave(m, prev) { Recur.fromForm(m, prev); if (m.allDay) { m.startTime = ''; m.endTime = ''; } if (prev && (reminderMinutes(m) !== reminderMinutes(prev) || m.date !== prev.date || m.startTime !== prev.startTime)) m.reminderState = null; },
  menu(e) { return [{ label: 'Add to Google Calendar', icon: 'calendar', act: () => window.open(gcalLink(itemFromEvent(e, e.date)), '_blank', 'noopener') }, { label: 'Copy as .ics', icon: 'download', act: () => exportIcs([itemFromEvent(e, e.date)], e.title) }]; },
};

/* ---------- unified calendar items ---------- */
function itemFromEvent(e, date) { return { kind: 'event', id: e.id, baseId: e.baseId || e.id, occKey: e.occKey || date, date: e.occDate || date, startTime: e.allDay ? '' : e.startTime, endTime: e.allDay ? '' : e.endTime, allDay: !!e.allDay || !e.startTime, title: e.title, area: e.area, rec: e, recurring: Recur.active(e), notes: e.notes ? e.notes : docText(e, 'notes'), location: e.location, reminder: reminderMinutes(e) }; }
function calendarItems(from, to, opts = {}) {
  const items = [];
  if (!opts.noExt && typeof ExtCal !== 'undefined') ExtCal.items(from, to).forEach(it => items.push(it));
  Store.all('events').forEach(e => { if (e.archived) return; Recur.expand(e, from, to).forEach(inst => items.push(itemFromEvent(inst, inst.occDate))); });
  Tasks.all().forEach(t => {
    if (Recur.active(t)) { if (t.plannedDate) Recur.expand(Object.assign({}, t, { date: t.plannedDate }), from, to).forEach(inst => items.push({ kind: 'task', id: t.id, baseId: t.id, occKey: inst.occKey, date: inst.occDate, startTime: inst.startTime, endTime: inst.endTime, allDay: !inst.startTime, title: t.title, area: t.area, rec: t, recurring: true, done: Tasks.isDoneOn(inst, inst.occKey), reminder: reminderMinutes(t) })); }
    else {
      const sameDay = t.plannedDate && t.plannedDate === t.dueDate; // planned on its deadline day: show it once, marked as due
      if (t.plannedDate && t.plannedDate >= from && t.plannedDate <= to) items.push({ kind: 'task', id: t.id, baseId: t.id, date: t.plannedDate, startTime: t.startTime, endTime: t.endTime, allDay: !t.startTime, title: t.title, area: t.area, rec: t, done: t.status === 'Done', reminder: reminderMinutes(t), dueToo: sameDay && t.status !== 'Done' });
      if (!sameDay && t.dueDate && t.dueDate >= from && t.dueDate <= to && t.status !== 'Done') items.push({ kind: 'due', id: t.id, baseId: t.id, date: t.dueDate, allDay: true, title: 'Due: ' + t.title, area: t.area, rec: t });
    }
  });
  if (!hiddenModule('writing')) Store.all('pieces').forEach(p => { if (p.publishDate && p.publishDate >= from && p.publishDate <= to && p.stage !== 'Published') items.push({ kind: 'publish', id: p.id, baseId: p.id, date: p.publishDate, allDay: true, title: 'Publish: ' + p.title, area: 'writing', rec: p }); });
  return items.sort((a, b) => a.date === b.date ? ((a.allDay ? '' : a.startTime) > (b.allDay ? '' : b.startTime) ? 1 : -1) : (a.date > b.date ? 1 : -1));
}
function itemLabel(it) { return `${it.allDay || !it.startTime ? '' : D.fmtTime(it.startTime) + ' '}${it.title}`; }
function canDrag(it) { return it.kind === 'event' || it.kind === 'task'; }
function itemTip(it) { if (it.kind === 'ext') return `${it.title} — ${it.calName} (read-only)`; return `${it.title} — ${areaLabel(it.area)}${it.dueToo ? ' · due today' : ''}`; }
function chipHtml(it) { return `<div class="evchip ${it.kind} ${it.done ? 'done' : ''} ${it.dueToo ? 'duetoo' : ''}" draggable="${canDrag(it)}" ${canDrag(it) ? `data-dragid="${it.kind}|${it.baseId}|${it.occKey || it.date}"` : ''} data-act="calOpen" data-kind="${it.kind}" data-id="${esc(it.id)}" data-base="${esc(it.baseId)}" data-date="${it.date}" data-key="${it.occKey || it.date}" title="${esc(itemTip(it))}">${esc(itemLabel(it))}</div>`; }

/* ---------- actions ---------- */
Object.assign(Actions, {
  calView(d) { UI.set('calView', d.view); bump(); },
  calNav(d) {
    const view = UI.get('calView') || 'week'; const cur = UI.get('calDate') || D.today(); const n = Number(d.n);
    let next = cur;
    if (d.to) next = d.to; else if (view === 'month') { next = D.monthStart(D.addMonths(D.monthKey(cur), n)); } else if (view === 'week') next = D.add(cur, 7 * n); else next = D.add(cur, n);
    UI.set('calDate', next); bump();
  },
  calOpen(d) {
    if (d.kind === 'ext') return openExtDetail(d);
    if (d.kind === 'task' || d.kind === 'due') return openRecord('tasks', d.id);
    if (d.kind === 'publish') return openRecord('pieces', d.id);
    const e = Store.get('events', d.id); if (!e) return;
    if (!Recur.active(e)) return openEventDetail(e, d.date);
    openEventDetail(e, d.date, d.key);
  },
  calNewAt(d) { openRecord('events', null, { date: d.date }); },
  calDayView(d) { UI.set('calView', 'day'); UI.set('calDate', d.date); bump(); },
  async eventOccScope(d) { return occurrenceScope(d); },
});
function openEventDetail(e, date, occKey) {
  const inst = Recur.active(e) ? Recur.instance(e, occKey || date) : e; const it = itemFromEvent(inst, inst.occDate || date);
  const h = Modal.open({ title: e.title, html: `<div class="stack-s">
    <div class="row small">${areaChip(e.area)}<span class="pill">${esc(e.type || 'Event')}</span>${Recur.active(e) ? `<span class="pill">${icon('refresh')} ${esc(Recur.describe(e))}</span>` : ''}${reminderPill(e)}${demoTag(e)}</div>
    <div><strong>${esc(D.fmt(it.date, 'full'))}</strong>${it.allDay ? ' · all day' : ` · ${D.fmtTime(it.startTime)}${it.endTime ? ' – ' + D.fmtTime(it.endTime) : ''}`}</div>
    ${inst.location ? `<div class="small muted">${esc(inst.location)}</div>` : ''}${inst.notes ? `<div class="small prewrap">${linkify(inst.notes)}</div>` : Blocks.hasContent(e.doc) ? `<div class="doc-preview small">${Blocks.renderStatic(e.doc, { font: e.docFont })}</div>` : ''}
    <div class="row mt"><a class="btn sm" href="${gcalLink(it)}" target="_blank" rel="noopener">${icon('calendar')} Add to Google Calendar</a><button class="btn sm" type="button" data-ics>${icon('download')} .ics file</button></div>
    <p class="tiny faint">${CalFeed.on() ? 'This shows in Apple Calendar through your calendar link, with its reminder.' : 'Reminders only pop up while Station is open. For alerts on your phone, turn on the Apple Calendar link on the Calendar page.'}</p></div>`,
    foot: `<div class="left"><button class="btn ghost" type="button" data-act="recMenu" data-col="events" data-id="${e.id}">${icon('more')}</button></div>${Recur.active(e) ? `<button class="btn" type="button" data-scope="one">Edit this occurrence</button><button class="btn" type="button" data-scope="future">Edit future</button><button class="btn primary" type="button" data-scope="all">Edit series</button>` : `<button class="btn primary" type="button" data-scope="all">Edit</button>`}` });
  $('[data-ics]', h.el).onclick = () => exportIcs([it], e.title);
  h.el.addEventListener('click', ev => { const b = ev.target.closest('[data-scope]'); if (!b) return; h.close(); editEventScope(e, b.dataset.scope, inst.occKey || date); });
}
function editEventScope(e, scope, occKey) {
  if (scope === 'all') return openRecord('events', e.id);
  const inst = Recur.instance(e, occKey);
  const fields = [{ key: 'title', label: 'Title', required: true }, { key: 'date', label: 'Date', type: 'date', required: true }, { key: 'startTime', label: 'Start', type: 'time' }, { key: 'endTime', label: 'End', type: 'time' }, { key: 'location', label: 'Location', more: true }, { key: 'notes', label: 'Notes', type: 'textarea', rows: 3, more: true }];
  formModal({ title: scope === 'one' ? 'Edit this occurrence only' : 'Edit this and future occurrences', fields, values: { title: inst.title, date: inst.occDate, startTime: inst.startTime, endTime: inst.endTime, location: inst.location, notes: inst.notes },
    extraFoot: scope === 'one' ? `<button class="btn danger" type="button" data-skip>Skip this occurrence</button>` : '',
    onSave: vals => { if (scope === 'one') { Recur.setException('events', e, occKey, vals); toast('Occurrence updated'); } else { Recur.splitFuture('events', e, occKey, vals); toast('Future occurrences updated'); } },
    onMount: el => { const s = $('[data-skip]', el); if (s) s.onclick = () => { Recur.setException('events', e, occKey, { skip: true }); Modal.closeAll(); toast('Occurrence skipped', { undo: () => { const ex = Object.assign({}, e.ex || {}); delete ex[occKey]; Store.patch('events', e.id, { ex }); } }); }; },
  });
}
function occurrenceScope(title = 'Move which occurrences?') {
  return new Promise(res => { const h = Modal.open({ title, size: 'narrow', html: '<p class="muted small">This item repeats.</p>', foot: `<button class="btn" type="button" data-s="one">Only this one</button><button class="btn" type="button" data-s="future">This and future</button><button class="btn primary" type="button" data-s="all">Whole series</button>` }); h.el.addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b) { h.close(); res(b.dataset.s); } if (e.target === h.el) res(null); }); });
}
async function moveCalItem(dragId, newDate, newTime) {
  const [kind, id, key] = dragId.split('|'); if (!newDate) return;
  const col = kind === 'task' ? 'tasks' : 'events'; const rec = Store.get(col, id); if (!rec) return;
  const dateField = kind === 'task' ? 'plannedDate' : 'date';
  const timePatch = newTime ? { startTime: newTime, endTime: rec.endTime && rec.startTime ? D.toTime(D.mins(newTime) + (D.mins(rec.endTime) - D.mins(rec.startTime))) : rec.endTime } : {};
  if (!Recur.active(rec)) { if (rec[dateField] === newDate && !newTime) return; const prev = { [dateField]: rec[dateField], startTime: rec.startTime, endTime: rec.endTime }; Store.patch(col, id, Object.assign({ [dateField]: newDate, reminderState: null }, timePatch)); toast(`Moved to ${D.rel(newDate)}`, { undo: () => Store.patch(col, id, prev) }); return; }
  const scope = await occurrenceScope(); if (!scope) return;
  if (scope === 'one') Recur.setException(col, rec, key, Object.assign({ date: newDate }, timePatch));
  else if (scope === 'future') Recur.splitFuture(col, rec, key, Object.assign({ [dateField]: newDate }, timePatch));
  else { const shift = D.diff(newDate, key); Store.patch(col, id, Object.assign({ [dateField]: D.add(rec[dateField], shift), recur: Object.assign({}, rec.recur, { until: rec.recur.until ? D.add(rec.recur.until, shift) : '' }) }, timePatch)); }
  toast('Rescheduled');
}

/* ---------- views ---------- */
function renderMonth(anchor) {
  const mk = D.monthKey(anchor); const first = D.monthStart(mk); const start = D.weekStart(first); const end = D.add(start, 41); const items = calendarItems(start, end); const today = D.today();
  const byDate = {}; items.forEach(it => { (byDate[it.date] = byDate[it.date] || []).push(it); });
  return `<div class="cal-month">${[1, 2, 3, 4, 5, 6, 0].map(d => `<div class="cal-dow">${DAYS[d].slice(0, 3)}</div>`).join('')}${D.range(start, end).map(d => { const list = byDate[d] || []; return `<div class="cal-cell dropzone ${D.monthKey(d) !== mk ? 'other' : ''} ${d === today ? 'today' : ''}" data-zone="${d}"><div class="d"><button class="btn ghost sm" type="button" style="padding:0 4px;min-height:22px" data-act="calDayView" data-date="${d}">${+d.slice(8)}</button><button class="btn icon ghost sm" type="button" style="width:22px;height:22px;min-height:22px;min-width:22px" data-act="calNewAt" data-date="${d}" aria-label="Add on ${d}">${icon('plus')}</button></div>${list.slice(0, 3).map(chipHtml).join('')}${list.length > 3 ? `<button class="cal-more btn ghost sm" type="button" style="justify-content:flex-start;padding:0 4px;min-height:20px" data-act="calDayView" data-date="${d}">+${list.length - 3} more</button>` : ''}</div>`; }).join('')}</div>`;
}
function renderTimeGrid(dates) {
  const items = calendarItems(dates[0], dates[dates.length - 1]); const today = D.today(); const H0 = 6, H1 = 23, PX = 44;
  const col = d => items.filter(it => it.date === d);
  return `<div class="cal-week ${dates.length === 1 ? 'day' : ''}"><div class="hdr"></div>${dates.map(d => `<div class="hdr ${d === today ? 'today' : ''}">${DAYS[D.dow(d)].slice(0, 3)} <span class="num">${+d.slice(8)}</span></div>`).join('')}
    <div class="allday" style="font-size:.66rem;color:var(--faint);padding-top:8px">all day</div>${dates.map(d => `<div class="allday dropzone" data-zone="${d}">${col(d).filter(it => it.allDay).map(chipHtml).join('')}<button class="btn ghost sm" type="button" style="min-height:22px;padding:0 4px;justify-content:flex-start;color:var(--faint)" data-act="calNewAt" data-date="${d}">${icon('plus')}</button></div>`).join('')}
    </div><div class="cal-scroll"><div class="cal-week ${dates.length === 1 ? 'day' : ''}" style="border-top:0;border-radius:0 0 10px 10px"><div class="timecol">${Array.from({ length: H1 - H0 }, (_, i) => `<div class="hour">${D.fmtTime(pad(H0 + i) + ':00').replace(':00', '')}</div>`).join('')}</div>
    ${dates.map(d => `<div class="daycol dropzone" data-zone="${d}" data-grid="1">${Array.from({ length: H1 - H0 }, (_, i) => `<div class="hour" data-hour="${H0 + i}"></div>`).join('')}${col(d).filter(it => !it.allDay).map(it => { const s = D.mins(it.startTime), e = it.endTime ? D.mins(it.endTime) : s + 60; const top = Math.max(0, (s - H0 * 60) / 60 * PX), h = Math.max(22, (e - s) / 60 * PX); return `<div class="evblock ${it.kind} ${it.done ? 'done' : ''} ${it.dueToo ? 'duetoo' : ''}" draggable="${canDrag(it)}" ${canDrag(it) ? `data-dragid="${it.kind}|${it.baseId}|${it.occKey || it.date}"` : ''} data-act="calOpen" data-kind="${it.kind}" data-id="${esc(it.id)}" data-base="${esc(it.baseId)}" data-date="${it.date}" data-key="${it.occKey || it.date}" style="top:${top}px;height:${h}px" title="${esc(itemTip(it))}"><strong>${esc(it.title)}</strong><br>${D.fmtTime(it.startTime)}${it.endTime ? '–' + D.fmtTime(it.endTime) : ''} · ${esc(areaLabel(it.area))}</div>`; }).join('')}</div>`).join('')}</div></div>`;
}
function renderAgenda(anchor) {
  const end = D.add(anchor, 20); const items = calendarItems(anchor, end); const byDate = {}; items.forEach(it => { (byDate[it.date] = byDate[it.date] || []).push(it); });
  const dates = Object.keys(byDate).sort();
  return `<div class="card">${dates.length ? dates.map(d => `<div class="agenda-day"><h4>${esc(D.rel(d))} <span class="muted small" style="font-weight:400">${esc(D.fmt(d, 'long'))}</span></h4><div class="stack-s">${byDate[d].map(it => `<div class="row-nw"><span class="pill ${it.kind === 'due' ? 'due' : it.kind === 'task' ? 'planned' : 'accent'}" style="min-width:70px;justify-content:center">${it.allDay ? (it.kind === 'due' ? 'Deadline' : 'All day') : D.fmtTime(it.startTime)}</span><span class="title grow" data-act="calOpen" data-kind="${it.kind}" data-id="${esc(it.id)}" data-base="${esc(it.baseId)}" data-date="${it.date}" data-key="${it.occKey || it.date}" style="cursor:pointer;${it.done ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(it.title)}</span>${it.dueToo ? '<span class="pill due">Due</span>' : ''}${areaChip(it.area)}${it.reminder != null ? icon('bell') : ''}</div>`).join('')}</div></div>`).join('') : emptyState('Nothing scheduled in the next three weeks.', `<button class="btn primary" type="button" data-act="new" data-col="events">Add an event</button>`)}</div>`;
}
registerPage({
  id: 'calendar', title: 'Calendar', icon: 'calendar',
  render() {
    const view = UI.get('calView') || 'week'; const anchor = UI.get('calDate') || D.today();
    let label, body;
    if (view === 'month') { label = D.monthLabel(D.monthKey(anchor)); body = renderMonth(anchor); }
    else if (view === 'week') { const ws = D.weekStart(anchor); label = `${D.fmt(ws)} – ${D.fmt(D.add(ws, 6))}`; body = renderTimeGrid(D.range(ws, D.add(ws, 6))); }
    else if (view === 'day') { label = D.fmt(anchor, 'full'); body = renderTimeGrid([anchor]); }
    else { label = `From ${D.fmt(anchor, 'long')}`; body = renderAgenda(anchor); }
    return `<div class="page-head"><div><h1>Calendar</h1><p class="cal-key"><span><i class="kmk event"></i>Event</span><span><i class="kmk task"></i>Planned task</span><span><i class="kmk due"></i>Deadline</span><span><i class="kmk publish"></i>Publishing</span>${ExtCal.list().length ? '<span><i class="kmk ext"></i>Shared calendar</span>' : ''}<span>Drag to reschedule.</span></p></div><div class="row"><button class="btn primary" type="button" data-act="new" data-col="events">${icon('plus')} Event</button><button class="btn ghost" type="button" data-act="calApple">${icon('link')} Apple Calendar</button><button class="btn ghost" type="button" data-act="calReminders">${icon('bell')} Reminders</button></div></div>
      <div class="row between mb"><div class="row-nw"><button class="btn icon ghost sm" type="button" data-act="calNav" data-n="-1" aria-label="Previous">${icon('chevronl')}</button><strong style="min-width:160px;text-align:center">${esc(label)}</strong><button class="btn icon ghost sm" type="button" data-act="calNav" data-n="1" aria-label="Next">${icon('chevron')}</button><button class="btn ghost sm" type="button" data-act="calNav" data-to="${D.today()}">Today</button></div>
      <div class="segmented">${['day', 'week', 'month', 'agenda'].map(v => `<button type="button" aria-pressed="${v === view}" data-act="calView" data-view="${v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div></div>
      <div id="calBody">${body}</div><p class="tiny faint mt">Times shown in ${esc(D.tz())} (change in Settings).</p>`;
  },
  mount(root) {
    enableDnD($('#calBody', root), { item: '[data-dragid]', zone: '.dropzone', onDrop: (id, zone, zoneEl) => moveCalItem(id, zone, null) });
    const grid = $('#calBody', root);
    grid.addEventListener('drop', e => { const col = e.target.closest('.daycol'); if (!col) return; const id = e.dataTransfer.getData('text/plain'); if (!id) return; const r = col.getBoundingClientRect(); const mins = 6 * 60 + Math.round(((e.clientY - r.top + col.scrollTop) / 44) * 60 / 15) * 15; moveCalItem(id, col.dataset.zone, D.toTime(Math.min(23 * 60, Math.max(6 * 60, mins)))); e.stopImmediatePropagation(); }, true);
  },
});

/* ---------- reminders ---------- */
const Reminders = {
  timer: null,
  support() { if (!('Notification' in window)) return { ok: false, label: 'Not available in this browser or frame', cls: 'warn' }; const p = Notification.permission; if (p === 'granted') return { ok: true, label: 'Allowed in this browser', cls: 'ok' }; if (p === 'denied') return { ok: false, label: 'Blocked by the browser', cls: 'danger' }; return { ok: false, label: 'Permission not asked yet', cls: '' }; },
  start() { clearInterval(this.timer); this.timer = setInterval(() => this.tick(), 30000); this.tick(); },
  tick() {
    if (!Store.ready) return;
    const today = D.today(); const items = calendarItems(D.add(today, -1), D.add(today, 2)).filter(it => it.reminder != null && !it.done);
    const now = Date.now();
    items.forEach(it => {
      const at = this.fireTime(it); if (!at) return;
      const key = it.occKey || it.date; const st = (it.rec.reminderState || {}); if (st.firedKey === key) return;
      if (now >= at && now - at < 3 * 60000) this.fire(it, key);
      else if (now - at >= 3 * 60000) Store.patch(it.rec.col, it.baseId, { reminderState: { status: 'missed', firedKey: key, at: now } }, { silent: true });
    });
  },
  fireTime(it) { const t = it.allDay || !it.startTime ? '09:00' : it.startTime; const [y, m, d] = it.date.split('-').map(Number); const [hh, mm] = t.split(':').map(Number); const local = new Date(y, m - 1, d, hh, mm).getTime(); return local - it.reminder * 60000; },
  fire(it, key) {
    const body = `${it.allDay ? 'Today' : D.fmtTime(it.startTime)} · ${areaLabel(it.area)}`; let status = 'delivered';
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification(it.title, { body, tag: it.baseId + key }); else status = 'failed'; } catch (e) { status = 'failed'; }
    toast(`Reminder: ${it.title} (${body})`, { ms: 12000 });
    Store.patch(it.rec.col, it.baseId, { reminderState: { status, firedKey: key, at: Date.now() } }, { silent: true });
  },
  async request() { if (!('Notification' in window)) { toast('Notifications are not available here'); return; } try { const p = await Notification.requestPermission(); toast(p === 'granted' ? 'Notifications allowed' : 'Notifications not allowed'); } catch (e) { toast('Could not request permission in this frame'); } bump(); },
  test() { try { if ('Notification' in window && Notification.permission === 'granted') { new Notification("Station", { body: 'Test notification — reminders will look like this while the page is open.' }); toast('Test notification sent'); } else toast('Browser notifications are not allowed here; reminders will show as in-app toasts only.'); } catch (e) { toast('Notification failed: ' + e.message); } },
};
Object.assign(Actions, {
  calReminders() {
    const s = Reminders.support(); const today = D.today(); const upcoming = calendarItems(today, D.add(today, 7)).filter(it => it.reminder != null);
    Modal.open({ title: 'Reminders', html: `<div class="stack">
      <div class="notice ${s.cls}"><strong>Browser notifications:</strong> ${esc(s.label)}.</div>
      <div class="row"><button class="btn" type="button" data-act="remAsk">${icon('bell')} Ask permission</button><button class="btn" type="button" data-act="remTest">Send test notification</button></div>
      <div class="notice">Reminders only pop up <strong>while Station is open</strong>. For alerts when it’s closed, ${CalFeed.on() ? 'your Apple Calendar link already carries them (if Remove Alerts is off on your phone).' : 'turn on the <button class="btn sm" type="button" data-act="calApple">Apple Calendar</button> link, or import the file below into your calendar app.'}</div>
      <div class="row"><button class="btn" type="button" data-act="remIcs">${icon('download')} .ics for the next 60 days</button></div>
      <div><div class="eyebrow mb">Reminders in the next 7 days</div>${upcoming.length ? `<div class="list">${upcoming.map(it => `<div class="item"><div class="body"><div class="title" data-act="calOpen" data-kind="${it.kind}" data-id="${it.baseId}" data-date="${it.date}" data-key="${it.occKey || it.date}">${esc(it.title)}</div><div class="meta">${esc(D.rel(it.date))} ${it.startTime ? D.fmtTime(it.startTime) : ''} ${reminderPill(it.rec)}</div></div></div>`).join('')}</div>` : '<p class="muted small">No reminders set. Open any task or event and choose a reminder under More details.</p>'}</div></div>` });
  },
  remAsk() { Reminders.request(); },
  remTest() { Reminders.test(); },
  remIcs() { const t = D.today(); exportIcs(calendarItems(t, D.add(t, 60)), 'station-calendar'); },
});

/* ---------- export: Google Calendar link & ICS ---------- */
function gcalLink(it) {
  const tz = D.tz(); const d = it.date.replace(/-/g, '');
  const dates = it.allDay || !it.startTime ? `${d}/${D.add(it.date, 1).replace(/-/g, '')}` : `${d}T${it.startTime.replace(':', '')}00/${d}T${(it.endTime || D.toTime(D.mins(it.startTime) + 60)).replace(':', '')}00`;
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(it.title)}&dates=${dates}&ctz=${encodeURIComponent(tz)}&details=${encodeURIComponent((it.notes || '') + '\n(from Station)')}${it.location ? '&location=' + encodeURIComponent(it.location) : ''}`;
}
function icsEsc(v) { return String(v || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;'); }
function icsFold(line) {
  if (line.length <= 75 && !/[^\x00-\x7f]/.test(line)) return line;
  const enc = new TextEncoder(); const out = []; let cur = '', bytes = 0;
  for (const ch of line) { const n = enc.encode(ch).length; if (bytes + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; } cur += ch; bytes += n; }
  out.push(cur); return out.join('\r\n ');
}
function icsUtc(ms) { return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''); }
function wallMs(date, time, tz) { const [y, mo, d] = date.split('-').map(Number); const [h, mi] = String(time).split(':').map(Number); return ICal.wallToUtc(y, mo, d, h, mi || 0, 0, tz); }
/* Times are written in UTC, so Apple/Google/Outlook all place them correctly whatever their own time zone. */
function icsText(items, opts = {}) {
  const tz = D.tz(); const stamp = icsUtc(Date.now());
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Station//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  if (opts.name) lines.push(`X-WR-CALNAME:${icsEsc(opts.name)}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT15M', 'X-PUBLISHED-TTL:PT15M');
  items.forEach(it => {
    const d = it.date.replace(/-/g, ''); const title = (it.done ? '✓ ' : '') + it.title;
    lines.push('BEGIN:VEVENT', `UID:${it.kind}-${it.baseId}-${it.occKey || it.date}@station`, `DTSTAMP:${stamp}`, `SUMMARY:${icsEsc(title)}`);
    if (it.allDay || !it.startTime) lines.push(`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${D.add(it.date, 1).replace(/-/g, '')}`, 'TRANSP:TRANSPARENT');
    else { const s0 = wallMs(it.date, it.startTime, tz); let e0 = it.endTime ? wallMs(it.date, it.endTime, tz) : s0 + 3600000; if (!(e0 > s0)) e0 = s0 + 3600000; lines.push(`DTSTART:${icsUtc(s0)}`, `DTEND:${icsUtc(e0)}`); }
    if (it.location) lines.push(`LOCATION:${icsEsc(it.location)}`);
    const notes = (it.notes || (it.rec && it.rec.doc ? docText(it.rec, 'notes') : ''));
    const desc = [it.kind === 'due' ? 'Deadline' : it.kind === 'task' ? (it.dueToo ? 'Planned task — due today' : 'Planned task') : it.kind === 'publish' ? 'Publish date' : '', notes].filter(Boolean).join('\n');
    if (desc) lines.push(`DESCRIPTION:${icsEsc(desc.slice(0, 1500))}`);
    if (it.area) lines.push(`CATEGORIES:${icsEsc(areaLabel(it.area))}`);
    if (it.reminder != null && !it.done) {
      const n = Number(it.reminder) || 0; let trig;
      if (it.allDay || !it.startTime) { const off = 540 - n; trig = off >= 0 ? `PT${off}M` : `-PT${-off}M`; } else trig = n ? `-PT${n}M` : 'PT0M';
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(it.title)}`, `TRIGGER:${trig}`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  });
  lines.push('END:VCALENDAR'); return lines.map(icsFold).join('\r\n') + '\r\n';
}

/* ---------- to-do nudges: 9am, 12pm and 5pm alerts while tasks are still open ---------- */
const Nudge = {
  cfg() { const c = Settings.get().taskNudges || {}; return { on: c.on !== false, times: Array.isArray(c.times) && c.times.length ? c.times.slice().sort() : ['09:00', '12:00', '17:00'], mode: c.mode === 'each' ? 'each' : 'combined', scope: c.scope === 'due' ? 'due' : 'all' }; },
  set(f) { Settings.set({ taskNudges: Object.assign(this.cfg(), f) }); },
  /* the to-dos still open on a given day */
  tasks(date) {
    const scope = this.cfg().scope; const out = [];
    Tasks.all().forEach(t => {
      if (Recur.active(t)) { if (t.plannedDate && Tasks.occursOn(t, date) && !(t.doneDates || []).includes(date)) out.push(t); return; }
      if (t.status === 'Done') return;
      if (t.plannedDate && t.plannedDate > date && !(t.dueDate && t.dueDate <= date)) return; // scheduled for later
      if (scope === 'due' && !((t.plannedDate && t.plannedDate <= date) || (t.dueDate && t.dueDate <= date) || t.focusDate === date)) return;
      out.push(t);
    });
    return out.sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || (a.title || '').localeCompare(b.title || ''));
  },
  label(t, date) { return `${t.title || 'Untitled task'}${t.dueDate ? (t.dueDate < date ? ' (overdue)' : t.dueDate === date ? ' (due today)' : '') : ''}`; },
  summary(list, date) { const names = list.slice(0, 2).map(t => t.title || 'Untitled'); return `${plural(list.length, 'to-do')} left: ${names.join(', ')}${list.length > 2 ? ` +${list.length - 2}` : ''}`; },
  /* while Station is open: a notification at each time */
  tick() {
    if (!Store.ready) return; const c = this.cfg(); if (!c.on) return; const date = D.today(); const now = new Date(); const mins = now.getHours() * 60 + now.getMinutes();
    const fired = Local.get('nudged') || {};
    c.times.forEach(time => {
      const key = `${date}|${time}`; const diff = mins - D.mins(time); if (diff < 0 || diff > 3 || fired[key]) return;
      fired[key] = 1; const list = this.tasks(date); if (!list.length) return; const msg = this.summary(list, date);
      try { if ('Notification' in window && Notification.permission === 'granted') new Notification('To-do reminder', { body: list.slice(0, 6).map(x => '☐ ' + this.label(x, date)).join('\n'), tag: 'nudge-' + key }); } catch (e) {}
      toast(`Reminder · ${msg}`, { ms: 12000 });
    });
    Object.keys(fired).forEach(k => { if (k.slice(0, 10) < D.add(date, -2)) delete fired[k]; });
    Local.set('nudged', fired);
  },
  start() { setInterval(() => { try { this.tick(); } catch (e) { console.warn(e); } }, 30000); setTimeout(() => { try { this.tick(); } catch (e) {} }, 4000); },
};
function nudgePanelHtml() {
  const c = Nudge.cfg(); const list = Nudge.tasks(D.today());
  return `<div class="stack">
    <label class="check"><input type="checkbox" data-nudge="on" ${c.on ? 'checked' : ''}><span><b>Remind me about unfinished to-dos</b></span></label>
    <div class="field"><label>Times</label><div class="nudge-times">${c.times.map((t, i) => `<span class="nudge-t"><input class="input sm" type="time" value="${t}" data-nudge-time="${i}" aria-label="Reminder time ${i + 1}"><button type="button" class="btn icon ghost sm" data-act="nudgeTimeDel" data-i="${i}" aria-label="Remove this time" ${c.times.length < 2 ? 'disabled' : ''}>${icon('x')}</button></span>`).join('')}<button type="button" class="btn ghost sm" data-act="nudgeTimeAdd" ${c.times.length >= 6 ? 'disabled' : ''}>${icon('plus')} Add a time</button></div></div>
    <div class="field"><label>Which to-dos</label><div class="segmented" role="group">${[['all', 'All open to-dos'], ['due', 'Only ones due that day']].map(([k, l]) => `<button type="button" data-act="nudgeSet" data-k="scope" data-v="${k}" aria-pressed="${c.scope === k}">${l}</button>`).join('')}</div></div>
    <div class="field"><label>Alert style</label><div class="segmented" role="group">${[['combined', 'One alert, all listed'], ['each', 'One per to-do']].map(([k, l]) => `<button type="button" data-act="nudgeSet" data-k="mode" data-v="${k}" aria-pressed="${c.mode === k}">${l}</button>`).join('')}</div></div>
    <div class="notice small">These only pop up while Station is open.</div>
    <div><div class="eyebrow mb">Today's reminder would say</div><p class="small">${list.length ? esc(Nudge.summary(list, D.today())) : 'Nothing — all done!'}</p></div>
  </div>`;
}
let nudgePanel = null;
function refreshNudgePanel() { if (nudgePanel && nudgePanel.el.isConnected) nudgePanel.el.querySelector('.modal-body').innerHTML = nudgePanelHtml(); }
Object.assign(Actions, {
  nudgeOpen() {
    nudgePanel = Modal.open({ title: 'To-do reminders', html: nudgePanelHtml(), foot: '<button class="btn primary" type="button" data-close>Done</button>' });
    nudgePanel.el.addEventListener('change', e => {
      const on = e.target.closest('[data-nudge="on"]'); if (on) { Nudge.set({ on: on.checked }); refreshNudgePanel(); bump(); return; }
      const tm = e.target.closest('[data-nudge-time]'); if (tm && tm.value) { const t = Nudge.cfg().times; t[+tm.dataset.nudgeTime] = tm.value; Nudge.set({ times: Array.from(new Set(t)).sort() }); refreshNudgePanel(); bump(); }
    });
  },
  nudgeSet(d) { Nudge.set({ [d.k]: d.v }); refreshNudgePanel(); bump(); },
  nudgeTimeAdd() { const t = Nudge.cfg().times; const last = t[t.length - 1] || '17:00'; let n = D.mins(last) + 120; if (n >= 1440) n = 20 * 60; t.push(D.toTime(n)); Nudge.set({ times: Array.from(new Set(t)).sort() }); refreshNudgePanel(); bump(); },
  nudgeTimeDel(d) { const t = Nudge.cfg().times; if (t.length < 2) return; t.splice(+d.i, 1); Nudge.set({ times: t }); refreshNudgePanel(); bump(); },
});
function fmtNudgeTimes() { return Nudge.cfg().times.map(t => D.fmtTime(t).replace(':00', '')).join(' · '); }
async function exportIcs(items, name) { await offerDownload(`${slug(name)}.ics`, icsText(items), 'Calendar file (.ics)'); }
async function offerDownload(filename, text, label) {
  try { const blob = new Blob([text], { type: filename.endsWith('.ics') ? 'text/calendar' : 'application/json' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 3000); toast(`Downloading ${filename}`); return; } catch (e) { console.warn(e); }
  Modal.open({ title: label || filename, html: `<p class="small muted mb">Direct downloads aren't available here, so copy this text and save it as <code>${esc(filename)}</code>.</p><textarea class="textarea" id="dlText" rows="10" readonly>${esc(text)}</textarea>`, foot: `<button class="btn" type="button" data-close>Close</button><button class="btn primary" type="button" data-act="copy" data-sel="#dlText">${icon('copy')} Copy</button>` });
}

QuickCapture.register({ label: 'Event', icon: 'calendar', desc: 'Appointment or session', act: () => openRecord('events') });
registerSearch(q => Store.all('events').filter(e => matchText(q, e.title, docText(e, 'notes'), e.location)).map(e => ({ kind: 'Event', title: e.title, sub: D.fmt(e.date), open: () => openEventDetail(e, e.date) })));

