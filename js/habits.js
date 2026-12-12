/* ===== habits.js ===== */
/* Habits & Reflection: one daily check-in, a history of every check-in, and gentle progress charts.
   Consistency counts only scheduled days; a blank day is "not recorded", never a miss. */
'use strict';

const MOODS = ['Low', 'Meh', 'Okay', 'Good', 'Great'];
const ENERGY = ['Drained', 'Low', 'Steady', 'Good', 'Charged'];
const Habits = {
  all() { return Store.all('habits').filter(h => !h.archived && (h.id !== QURAN_HABIT || Addons.on('islam'))).sort((a, b) => (a.order || 0) - (b.order || 0)); },
  day(date) { return Store.get('days', date) || { id: date, habits: {} }; },
  setDay(date, fields) { const cur = Store.get('days', date) || { id: date, habits: {} }; Store.put('days', Object.assign({}, cur, fields, { id: date })); },
  scheduleOn(h, date) { const hist = (h.history || []).slice().sort(byKey('until')); for (const e of hist) if (date <= e.until) return e.schedule; return h.schedule || { type: 'daily' }; },
  paused(h, date) { return (h.pauses || []).some(p => date >= p.from && (!p.until || date <= p.until)); },
  scheduled(h, date) { if (h.createdDate && date < h.createdDate) return false; if (Habits.paused(h, date)) return false; const s = Habits.scheduleOn(h, date); if (s.type === 'days') return (s.days || []).includes(D.dow(date)); return true; },
  flexible(h, date) { return Habits.scheduleOn(h, date).type === 'perWeek'; },
  state(h, date) { const r = (Habits.day(date).habits || {})[h.id]; if (!Habits.scheduled(h, date)) return h.createdDate && date < h.createdDate && (r === 'done' || r === 'missed') ? r : 'off'; if (r === 'done' || r === 'missed') return r; if (Habits.flexible(h, date)) return date < D.today() ? 'open' : 'pending'; return date < D.today() ? 'unrecorded' : 'pending'; },
  describe(s) { if (!s) return 'Daily'; if (s.type === 'days') return (s.days || []).map(d => DAYS[d].slice(0, 3)).join(', ') || 'No days'; if (s.type === 'perWeek') return `${s.times || 1}× per week`; return 'Every day'; },
  /* counts over [from, to]; future days and today-not-yet-recorded are left out */
  stats(h, from, to) {
    const today = D.today(); const end = to < today ? to : today; let scheduled = 0, done = 0, missed = 0, unrec = 0;
    if (from > end) return { scheduled, done, missed, unrec, rate: null };
    if (Habits.scheduleOn(h, end).type === 'perWeek') {
      let target = 0; D.range(D.weekStart(from), end).filter((d, i) => i % 7 === 0).forEach(ws => { const days = D.range(ws < from ? from : ws, D.add(ws, 6) < end ? D.add(ws, 6) : end); const t = Habits.scheduleOn(h, ws).times || 1; const got = days.filter(d => (Habits.day(d).habits || {})[h.id] === 'done').length; done += got; target += ws <= end && D.add(ws, 6) <= end ? t : Math.max(got, Math.round(t * days.length / 7)); });
      return { scheduled: target, done, missed: 0, unrec: 0, rate: target ? Math.min(1, done / target) : null, flexible: true };
    }
    D.range(from, end).forEach(d => { const st = Habits.state(h, d); if (st === 'off' || st === 'pending' || st === 'open') return; scheduled++; if (st === 'done') done++; else if (st === 'missed') missed++; else unrec++; });
    return { scheduled, done, missed, unrec, rate: scheduled ? done / scheduled : null };
  },
  dayTotals(date) { let done = 0, missed = 0, unrec = 0, sched = 0; Habits.all().forEach(h => { const st = Habits.state(h, date); if (st === 'off' || st === 'pending') return; if (st === 'open') { return; } sched++; if (st === 'done') done++; else if (st === 'missed') missed++; else unrec++; }); return { done, missed, unrec, sched }; },
  todayProgress(date = D.today()) { const hs = Habits.all().filter(h => Habits.scheduled(h, date)); const done = hs.filter(h => (Habits.day(date).habits || {})[h.id] === 'done').length; return { done, total: hs.length }; },
  hasCheckIn(day) { return !!(day && (day.intention || day.reflection || day.gratitude || day.mood || day.energy || Object.keys(day.habits || {}).length || Object.values(day.salah || {}).some(Boolean))); },
};
Schemas.habits = {
  label: 'Habit', titleKey: 'name',
  defaults: () => ({ scheduleType: 'daily', scheduleDays: ['1', '2', '3', '4', '5'], scheduleTimes: 3 }),
  fields: () => [
    { key: 'name', label: 'Habit', required: true, placeholder: "e.g. Drink more water" },
    { key: 'scheduleType', label: 'Schedule', type: 'select', options: [{ value: 'daily', label: 'Every day' }, { value: 'days', label: 'Selected weekdays' }, { value: 'perWeek', label: 'A number of times per week' }] },
    { key: 'scheduleDays', label: 'Weekdays', type: 'multiselect', options: [1, 2, 3, 4, 5, 6, 0].map(d => ({ value: String(d), label: DAYS[d].slice(0, 3) })), help: 'Used when the schedule is "Selected weekdays"' },
    { key: 'scheduleTimes', label: 'Times per week', type: 'number', min: 1, max: 7, step: 1, help: 'Used when the schedule is "times per week"' },
    { key: 'why', label: 'Why it matters', more: true },
  ],
  loadValues: h => { const s = h.schedule || { type: 'daily' }; return { scheduleType: s.type, scheduleDays: (s.days || []).map(String), scheduleTimes: s.times || 3 }; },
  beforeSave(m, prev) {
    const sched = { type: m.scheduleType || 'daily', days: (m.scheduleDays || []).map(Number), times: Number(m.scheduleTimes) || 1 };
    ['scheduleType', 'scheduleDays', 'scheduleTimes'].forEach(k => delete m[k]);
    const yest = D.add(D.today(), -1);
    if (prev && prev.schedule && JSON.stringify(prev.schedule) !== JSON.stringify(sched)) { const hist = prev.history || []; m.history = hist.some(x => x.until === yest) ? hist : hist.concat({ until: yest, schedule: prev.schedule }); }
    m.schedule = sched; if (!prev) { m.createdDate = D.today(); m.order = Habits.all().length; }
  },
  menu(h) { const today = D.today(); const paused = Habits.paused(h, today); return [paused ? { label: 'Resume from today', icon: 'play', act: () => { const ps = (h.pauses || []).map(p => (!p.until || p.until >= today) && p.from <= today ? Object.assign({}, p, { until: D.add(today, -1) }) : p); Store.patch('habits', h.id, { pauses: ps }); toast('Resumed'); } } : { label: 'Pause from today', icon: 'clock', act: () => { Store.patch('habits', h.id, { pauses: (h.pauses || []).concat({ from: today, until: '' }) }); toast('Paused — history is kept'); } }]; },
};
Object.assign(Actions, {
  habitSet(d) { const day = Habits.day(d.date); const cur = (day.habits || {})[d.id]; const habits = Object.assign({}, day.habits || {}); if (cur === d.state) delete habits[d.id]; else habits[d.id] = d.state; Habits.setDay(d.date, { habits }); },
  habitTap(d) { const day = Habits.day(d.date); const cur = (day.habits || {})[d.id]; const habits = Object.assign({}, day.habits || {}); if (!cur) habits[d.id] = 'done'; else if (cur === 'done') habits[d.id] = 'missed'; else delete habits[d.id]; Habits.setDay(d.date, { habits }); },
  checkIn(d) { CheckIn.open(d.date || D.today()); },
  dayScale(d) { Habits.setDay(d.date, { [d.field]: Number(d.v) === (Habits.day(d.date)[d.field] || 0) ? null : Number(d.v) }); },
  habitWeek(d) { const cur = UI.get('habitWeek') || D.weekStart(D.today()); UI.set('habitWeek', d.to || D.add(cur, 7 * Number(d.n))); bump(); },
  habitMove(d) { const list = Habits.all(); const i = list.findIndex(h => h.id === d.id); const j = i + Number(d.n); if (j < 0 || j >= list.length) return; const a = list[i], b = list[j]; Store.patch('habits', a.id, { order: j }, { silent: true }); Store.patch('habits', b.id, { order: i }); },
  ciPast() { pickDate('Check-in for which day?', D.add(D.today(), -1), date => CheckIn.open(date)); },
});

/* ---------- the check-in form (inline on the page, or in a window for other days) ---------- */
function scaleHtml(date, field, val, labels) { return `<div class="scale" role="group" aria-label="${field}">${labels.map((m, i) => `<button type="button" aria-pressed="${val === i + 1}" data-act="dayScale" data-date="${date}" data-field="${field}" data-v="${i + 1}" title="${m}"><span>${i + 1}</span></button>`).join('')}</div><span class="help">${val ? labels[val - 1] : `1 ${labels[0].toLowerCase()} · 5 ${labels[4].toLowerCase()}`}</span>`; }
function habitToggles(date) {
  const hs = Habits.all().filter(h => Habits.scheduled(h, date));
  if (!hs.length) return '<p class="muted small">No habits scheduled for this day.</p>';
  return `<div class="hpills">${hs.map(h => { const st = (Habits.day(date).habits || {})[h.id] || ''; return `<div class="hpill ${st}"><button type="button" class="hp-main" data-act="habitSet" data-id="${h.id}" data-date="${date}" data-state="done" aria-pressed="${st === 'done'}"><span class="hp-check" aria-hidden="true">${st === 'done' ? icon('check') : ''}</span><span class="hp-name">${esc(h.name)}</span>${Habits.flexible(h, date) ? `<span class="hp-sub">${esc(Habits.describe(Habits.scheduleOn(h, date)))}</span>` : ''}</button><button type="button" class="hp-miss" data-act="habitSet" data-id="${h.id}" data-date="${date}" data-state="missed" aria-pressed="${st === 'missed'}" title="Mark as missed">Missed</button></div>`; }).join('')}</div>`;
}
function checkInHtml(date) {
  const day = Habits.day(date); const salah = Settings.get().salahTracking && Addons.on('islam');
  return `<div class="ci">
    <div class="field"><label for="intent_${date}">Intention for the day</label><input class="input" id="intent_${date}" data-bind="days|${date}|intention" value="${esc(day.intention || '')}" placeholder="One sentence, e.g. finish the preprocessing run calmly"></div>
    <div><div class="eyebrow mb">Habits</div>${habitToggles(date)}</div>
    ${salah ? `<div><div class="eyebrow mb">Salah (private, optional)</div><div class="chips">${['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].map(p => { const k = p.toLowerCase(); const on = (day.salah || {})[k]; return `<button class="chipbtn" type="button" aria-pressed="${!!on}" data-act="salahToggle" data-date="${date}" data-p="${k}">${p}</button>`; }).join('')}</div></div>` : ''}
    <div class="grid grid-2 ci-scales"><div class="field"><span class="label">Mood</span>${scaleHtml(date, 'mood', day.mood, MOODS)}</div><div class="field"><span class="label">Energy</span>${scaleHtml(date, 'energy', day.energy, ENERGY)}</div></div>
    <div class="field"><label for="grat_${date}">Grateful for</label><input class="input" id="grat_${date}" data-bind="days|${date}|gratitude" value="${esc(day.gratitude || '')}" placeholder="Optional"></div>
    <div class="field"><label for="refl_${date}">One-sentence reflection</label><textarea class="textarea autogrow" rows="1" id="refl_${date}" data-bind="days|${date}|reflection" placeholder="Optional">${esc(day.reflection || '')}</textarea></div></div>`;
}
const CheckIn = (() => {
  let openD = null;
  function open(date) {
    openD = date; Session.save();
    const h = Modal.open({ title: `Check-in · ${D.fmt(date, 'long')}`, size: '', html: `<div id="checkinBody">${checkInHtml(date)}</div>`, foot: `<div class="left"><button class="btn ghost sm" type="button" data-ci="${D.add(date, -1)}" aria-label="Previous day">${icon('chevronl')}</button>${date < D.today() ? `<button class="btn ghost sm" type="button" data-ci="${D.add(date, 1)}" aria-label="Next day">${icon('chevron')}</button>` : ''}</div><button class="btn primary" type="button" data-close>Done</button>` });
    $$('textarea.autogrow', h.el).forEach(autogrow);
    const rerender = () => { const body = $('#checkinBody', h.el); if (!body) return; const act = document.activeElement; if (act && (act.tagName === 'INPUT' || act.tagName === 'TEXTAREA') && body.contains(act)) return; body.innerHTML = checkInHtml(date); $$('textarea.autogrow', body).forEach(autogrow); };
    const fn = c => { if (c === 'days') setTimeout(rerender, 0); }; Store.listeners.push(fn);
    h.el.addEventListener('click', e => { const b = e.target.closest('[data-ci]'); if (b) { h.close(); open(b.dataset.ci); } });
    const origClose = h.close; h.close = () => { Store.listeners = Store.listeners.filter(f => f !== fn); openD = null; Session.save(); origClose(); };
  }
  return { open, openDate: () => openD };
})();
function openCheckIn(date) { CheckIn.open(date); }

/* ---------- history of check-ins ---------- */
function historyCard(day) {
  const d = day.id; const hs = Habits.all(); const done = hs.filter(h => (day.habits || {})[h.id] === 'done'); const missed = hs.filter(h => (day.habits || {})[h.id] === 'missed');
  const salahN = !Addons.on('islam') ? 0 : Object.values(day.salah || {}).filter(Boolean).length;
  const dots = (v, lab) => v ? `<span class="hc-scale" title="${lab}: ${v} of 5">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= v ? 'on' : ''}"></i>`).join('')}</span>` : '';
  return `<article class="card tight hist-card" data-act="checkIn" data-date="${d}" tabindex="0" role="button" aria-label="Open check-in for ${esc(D.fmt(d, 'full'))}">
    <div class="row-nw between"><div><div class="hist-date">${esc(D.fmt(d, 'long'))}</div><div class="tiny faint">${esc(D.rel(d) === D.fmt(d, 'short') ? '' : D.rel(d))}</div></div><div class="row-nw tiny muted">${day.mood ? `<span class="row-nw" style="gap:4px">Mood ${dots(day.mood, 'Mood')}</span>` : ''}${day.energy ? `<span class="row-nw" style="gap:4px">Energy ${dots(day.energy, 'Energy')}</span>` : ''}</div></div>
    ${day.intention ? `<p class="hist-int">${esc(day.intention)}</p>` : ''}
    ${day.reflection ? `<p class="small">${esc(day.reflection)}</p>` : ''}
    ${day.gratitude ? `<p class="small muted"><span class="faint">Grateful for</span> ${esc(day.gratitude)}</p>` : ''}
    ${done.length || missed.length || salahN ? `<div class="chips">${done.map(h => `<span class="pill ok">${icon('check')} ${esc(h.name)}</span>`).join('')}${missed.map(h => `<span class="pill">${esc(h.name)} · missed</span>`).join('')}${salahN ? `<span class="pill">Salah ${salahN}/5</span>` : ''}</div>` : ''}
  </article>`;
}
function renderHistory() {
  const q = (UI.get('histQ') || '').toLowerCase(); const mf = UI.get('histMonth') || 'all';
  const days = Store.all('days').filter(d => D.valid(d.id) && Habits.hasCheckIn(d)).sort((a, b) => a.id < b.id ? 1 : -1);
  const months = Array.from(new Set(days.map(d => d.id.slice(0, 7))));
  const list = days.filter(d => (mf === 'all' || d.id.startsWith(mf)) && (!q || [d.intention, d.reflection, d.gratitude].some(x => String(x || '').toLowerCase().includes(q))));
  const groups = {}; list.forEach(d => { (groups[d.id.slice(0, 7)] = groups[d.id.slice(0, 7)] || []).push(d); });
  return `<div class="stack">
    <div class="row between"><div class="row"><input class="input sm" style="width:min(260px,60vw)" id="histQ" placeholder="Search reflections…" value="${esc(UI.get('histQ') || '')}" data-ui-input="histQ"><select class="select sm" style="width:auto" id="histMonth" aria-label="Month" data-ui="histMonth"><option value="all">All months</option>${months.map(m => `<option value="${m}" ${m === mf ? 'selected' : ''}>${esc(D.monthLabel(m))}</option>`).join('')}</select></div><button class="btn sm" type="button" data-act="ciPast">${icon('plus')} Check in for another day</button></div>
    <p class="tiny faint">${plural(days.length, 'check-in')} saved${list.length !== days.length ? ` · showing ${list.length}` : ''}. Tap a day to read or edit it.</p>
    ${list.length ? Object.keys(groups).map(m => `<section class="stack-s"><h3 class="hist-month">${esc(D.monthLabel(m))} <span class="faint small">${plural(groups[m].length, 'day')}</span></h3><div class="hist-grid">${groups[m].map(historyCard).join('')}</div></section>`).join('') : emptyState(days.length ? 'No check-ins match.' : 'Check-ins you save appear here, newest first.', `<button class="btn primary" type="button" data-act="checkIn">Do today's check-in</button>`)}
  </div>`;
}

/* ---------- progress charts ---------- */
const RANGES = { '4w': { weeks: 4, label: '4 weeks' }, '12w': { weeks: 12, label: '12 weeks' }, '26w': { weeks: 26, label: '6 months' }, '52w': { weeks: 52, label: '1 year' } };
function rangeDates() { const r = RANGES[UI.get('habitRange') || '12w'] || RANGES['12w']; const today = D.today(); const from = D.add(D.weekStart(today), -(r.weeks - 1) * 7); return { from, to: today, weeks: r.weeks, label: r.label }; }
const pct = v => v == null ? '—' : Math.round(v * 100) + '%';
function renderProgress() {
  const { from, to, weeks, label } = rangeDates(); const habits = Habits.all(); const today = D.today();
  const fixed = habits.filter(h => !Habits.flexible(h, to));
  const all = fixed.map(h => Habits.stats(h, from, to)); const tot = all.reduce((a, s) => ({ scheduled: a.scheduled + s.scheduled, done: a.done + s.done, unrec: a.unrec + s.unrec, missed: a.missed + s.missed }), { scheduled: 0, done: 0, unrec: 0, missed: 0 });
  const dayRecs = D.range(from, to).map(d => Habits.day(d)); const checkins = dayRecs.filter(Habits.hasCheckIn).length;
  const moods = dayRecs.map(d => d.mood).filter(Boolean); const avgMood = moods.length ? (moods.reduce((a, b) => a + b, 0) / moods.length) : null;
  // completion chart: daily for 4 weeks, weekly beyond
  const daily = weeks <= 4; let x = [], sDone = [], sMiss = [], sUnrec = [];
  if (daily) D.range(from, to).forEach(d => { const t = Habits.dayTotals(d); x.push(d); sDone.push(t.done); sMiss.push(t.missed); sUnrec.push(t.unrec); });
  else for (let w = 0; w < weeks; w++) { const ws = D.add(from, w * 7); const days = D.range(ws, D.add(ws, 6)).filter(d => d <= to); let a = 0, b = 0, c = 0; days.forEach(d => { const t = Habits.dayTotals(d); a += t.done; b += t.missed; c += t.unrec; }); x.push(ws); sDone.push(a); sMiss.push(b); sUnrec.push(c); }
  const fmtX = v => daily ? `${D.fmt(v, 'dayname').slice(0, 1)} ${+v.slice(8)}` : D.fmt(v, 'short');
  const completion = Charts.bars({ x, stacked: true, height: 210, series: [{ name: 'Done', values: sDone, color: 'var(--accent)' }, { name: 'Missed', values: sMiss, color: 'var(--c-other)' }, { name: 'Not recorded', values: sUnrec, color: 'var(--line-strong)', cls: 'soft' }], xLabel: fmtX, xTip: v => daily ? D.fmt(v, 'long') : `Week of ${D.fmt(v, 'short')}`, yFmt: v => Math.round(v), tipAll: true, label: 'Habits completed per ' + (daily ? 'day' : 'week'), table: { head: [daily ? 'Day' : 'Week of', { t: 'Done', r: 1 }, { t: 'Missed', r: 1 }, { t: 'Not recorded', r: 1 }], rows: x.map((d, i) => [D.fmt(d, 'long'), sDone[i], sMiss[i], sUnrec[i]]) } }, { title: daily ? 'Habits done each day' : 'Habits done each week', sub: 'Not recorded is shown apart and never counted as a miss' });
  // weekly consistency line
  const wx = [], wv = [];
  for (let w = 0; w < weeks; w++) { const ws = D.add(from, w * 7); const we = D.add(ws, 6) < to ? D.add(ws, 6) : to; let s = 0, dn = 0; fixed.forEach(h => { const st = Habits.stats(h, ws, we); s += st.scheduled; dn += st.done; }); wx.push(ws); wv.push(s ? Math.round(dn / s * 100) : null); }
  const consistency = Charts.line({ x: wx, series: [{ name: 'Consistency', values: wv, color: 'var(--accent)' }], yMin: 0, yMax: 100, yFmt: v => Math.round(v) + '%', height: 190, xLabel: v => D.fmt(v, 'short'), xTip: v => `Week of ${D.fmt(v, 'short')}`, label: 'Weekly consistency', table: { head: ['Week of', { t: 'Done of scheduled', r: 1 }], rows: wx.map((d, i) => [D.fmt(d, 'short'), wv[i] == null ? '—' : wv[i] + '%']) } }, { title: 'Consistency by week', sub: 'Share of scheduled habit-days marked done' });
  // mood & energy
  let mx = [], mv = [], ev = [];
  if (weeks <= 12) D.range(from, to).forEach(d => { const r = Habits.day(d); mx.push(d); mv.push(r.mood || null); ev.push(r.energy || null); });
  else for (let w = 0; w < weeks; w++) { const ws = D.add(from, w * 7); const rs = D.range(ws, D.add(ws, 6)).map(d => Habits.day(d)); const avg = k => { const v = rs.map(r => r[k]).filter(Boolean); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10 : null; }; mx.push(ws); mv.push(avg('mood')); ev.push(avg('energy')); }
  const anyMood = mv.some(v => v != null) || ev.some(v => v != null);
  const moodChart = anyMood ? Charts.line({ x: mx, series: [{ name: 'Mood', values: mv, color: 'var(--c1)' }, { name: 'Energy', values: ev, color: 'var(--c2)' }], yMin: 1, yMax: 5, yTicks: 4, yFmt: v => String(Math.round(v)), area: false, height: 190, xLabel: v => D.fmt(v, 'short'), xTip: v => weeks <= 12 ? D.fmt(v, 'long') : `Week of ${D.fmt(v, 'short')}`, tipFmt: v => (Math.round(v * 10) / 10) + ' / 5', label: 'Mood and energy', table: { head: [weeks <= 12 ? 'Day' : 'Week of', { t: 'Mood', r: 1 }, { t: 'Energy', r: 1 }], rows: mx.map((d, i) => [D.fmt(d, 'long'), mv[i] ?? '—', ev[i] ?? '—']).filter(r => r[1] !== '—' || r[2] !== '—') } }, { title: 'Mood & energy', sub: weeks <= 12 ? 'Each day you rated them (1–5)' : 'Weekly average (1–5)' }) : `<div class="empty small">${icon('sun')}<p>Rate mood and energy in your check-in to see them here.</p></div>`;
  // overall heatmap (share of the day's scheduled habits that were done)
  const hmDays = D.range(from, D.add(D.weekStart(to), 6)).map(d => { if (d > today) return { date: d, cls: 'future', title: D.fmt(d, 'long'), tip: '' }; const t = Habits.dayTotals(d); if (!t.sched) return { date: d, cls: 'off', title: D.fmt(d, 'long'), rows: [{ value: 'Nothing scheduled', label: '' }] }; const f = t.done / t.sched; const lvl = t.done === 0 ? (t.unrec === t.sched ? 'unrec' : 'zero') : 'l' + Math.min(5, Math.max(1, Math.ceil(f * 5))); return { date: d, cls: lvl, title: D.fmt(d, 'long'), rows: [{ value: `${t.done} of ${t.sched} done`, label: t.unrec ? `${t.unrec} not recorded` : '', color: 'var(--accent)' }] }; });
  const heat = Charts.heatmap(hmDays, { label: 'Daily habit completion', cell: weeks <= 4 ? 30 : weeks <= 12 ? 22 : weeks <= 26 ? 16 : 12, gap: weeks <= 12 ? 4 : 3 });
  // per-habit small multiples
  const per = habits.map(h => {
    const st = Habits.stats(h, from, to); const hFrom = weeks > 12 ? D.weekStart(D.add(to, -7 * 11)) : from; const hdays = D.range(hFrom, D.add(D.weekStart(to), 6)).map(d => { const s = d > today ? 'future' : Habits.state(h, d); const cls = { done: 'done', missed: 'missed', unrecorded: 'unrec', off: 'off', pending: 'future', open: 'off', future: 'future' }[s]; return { date: d, cls, title: D.fmt(d, 'long'), rows: [{ value: { done: 'Done', missed: 'Missed', unrec: 'Not recorded', off: 'Not scheduled', future: '' }[cls] || '', label: '' }] }; });
    const spk = []; for (let w = Math.max(0, weeks - 12); w < weeks; w++) { const ws = D.add(from, w * 7); const s2 = Habits.stats(h, ws, D.add(ws, 6)); spk.push(s2.rate == null ? null : s2.rate); }
    return `<div class="card tight habit-card"><div class="row-nw between"><div class="grow" style="min-width:0"><div class="title" data-act="edit" data-col="habits" data-id="${h.id}" style="font-weight:600">${esc(h.name)}</div><div class="tiny faint">${esc(Habits.describe(Habits.scheduleOn(h, to)))}${Habits.paused(h, to) ? ' · paused' : ''}</div></div><div class="hc-fig"><b>${pct(st.rate)}</b><span class="tiny faint">${st.flexible ? `${st.done} of ${st.scheduled} target` : `${st.done} of ${st.scheduled} days`}</span></div></div>
      <div class="hc-spark" title="Weekly rate, last ${Math.min(12, weeks)} weeks">${Charts.spark(spk, { min: 0, max: 1, color: 'var(--accent)' })}</div>
      <div class="heat-wrap">${Charts.heatmap(hdays, { cell: weeks <= 4 ? 18 : 12, gap: 2, months: weeks > 4, label: h.name + ' by day' })}</div>${weeks > 12 ? '<div class="tiny faint">Squares show the last 12 weeks</div>' : ''}
      ${st.unrec ? `<div class="tiny faint">${plural(st.unrec, 'day')} not recorded</div>` : ''}</div>`;
  }).join('');
  return `<div class="stack-l">
    <div class="row between"><div class="chips">${Object.keys(RANGES).map(k => `<button class="chipbtn" type="button" aria-pressed="${(UI.get('habitRange') || '12w') === k}" data-act="setUi" data-k="habitRange" data-v="${k}">${RANGES[k].label}</button>`).join('')}</div><span class="tiny faint">${esc(D.fmt(from))} – ${esc(D.fmt(to))}</span></div>
    <div class="tiles">
      <div class="tile"><div class="l">Consistency</div><div class="v">${pct(tot.scheduled ? tot.done / tot.scheduled : null)}</div><div class="tiny faint">${tot.done} of ${tot.scheduled} scheduled habit-days</div></div>
      <div class="tile"><div class="l">Days checked in</div><div class="v">${checkins}</div><div class="tiny faint">in the last ${esc(label)}</div></div>
      <div class="tile"><div class="l">Average mood</div><div class="v">${avgMood ? avgMood.toFixed(1) : '—'}</div><div class="tiny faint">${avgMood ? MOODS[Math.round(avgMood) - 1] + ' · out of 5' : 'Not rated yet'}</div></div>
      <div class="tile"><div class="l">Not recorded</div><div class="v">${tot.unrec}</div><div class="tiny faint">blank days, not counted as misses</div></div>
    </div>
    <div class="card">${completion}</div>
    <div class="grid grid-2"><div class="card">${consistency}</div><div class="card">${moodChart}</div></div>
    <div class="card"><div class="card-head"><h3>Every day at a glance</h3><div class="heat-legend tiny faint"><span>Less</span>${[1, 2, 3, 4, 5].map(i => `<i class="hm-key l${i}"></i>`).join('')}<span>More</span><i class="hm-key unrec"></i><span>Not recorded</span></div></div><div class="heat-wrap">${heat}</div></div>
    <div><div class="card-head"><h3>Each habit</h3></div>${habits.length ? `<div class="grid grid-3">${per}</div>` : emptyState('Add a habit to see its progress.')}</div>
  </div>`;
}

/* ---------- Today tab ---------- */
function weekGrid(ws) {
  const today = D.today(); const days = D.range(ws, D.add(ws, 6)); const habits = Habits.all(); const sym = { done: icon('check'), missed: '–', unrecorded: '', pending: '', open: '', off: '' };
  if (!habits.length) return emptyState('No habits yet. Three to five is plenty.', `<button class="btn primary" type="button" data-act="new" data-col="habits">Add a habit</button>`);
  return `<div class="habit-grid"><div></div>${days.map(d => `<div class="hc tiny ${d === today ? 'today' : 'muted'}">${DAYS[D.dow(d)].slice(0, 1)}<br><span class="num">${+d.slice(8)}</span></div>`).join('')}
    ${habits.map(h => `<div class="small truncate hg-name" title="${esc(h.name)}">${esc(h.name)}</div>${days.map(d => { const st = Habits.state(h, d); return `<div class="hc">${st === 'off' ? '<span class="hstate off" aria-label="not scheduled"></span>' : `<button type="button" class="hstate ${st}" aria-label="${esc(h.name)} ${D.fmt(d, 'long')}: ${st === 'unrecorded' ? 'not recorded' : st}" data-act="habitTap" data-id="${h.id}" data-date="${d}" ${d > today ? 'disabled' : ''}>${sym[st] || ''}</button>`}</div>`; }).join('')}`).join('')}</div>
    <p class="tiny faint mt">Tap a square: done → missed → blank. Blank days are “not recorded”, not misses.</p>`;
}
registerPage({
  id: 'habits', title: 'Habits & Reflection', icon: 'sun',
  render() {
    const today = D.today(); const tab = UI.get('habitsTab') || 'today'; const ws = UI.get('habitWeek') || D.weekStart(today);
    const prog = Habits.todayProgress(today); const habits = Habits.all();
    const head = `<div class="page-head"><div><h1>Habits & reflection</h1><p>One check-in a day, all of them saved, and a calm view of how things are going.</p></div><div class="row"><button class="btn" type="button" data-act="new" data-col="habits">${icon('plus')} Habit</button></div></div>
      ${tabsHtml('habitsTab', [{ id: 'today', label: 'Today' }, { id: 'history', label: 'Check-in history', count: Store.all('days').filter(d => Habits.hasCheckIn(d)).length }, { id: 'progress', label: 'Progress' }, { id: 'manage', label: 'Habits', count: habits.length }], tab)}`;
    let body = '';
    if (tab === 'history') body = renderHistory();
    else if (tab === 'progress') body = renderProgress();
    else if (tab === 'manage') body = `<div class="card">${habits.length ? `<div class="list">${habits.map((h, i) => `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="habits" data-id="${h.id}">${esc(h.name)}</div><div class="meta">${esc(Habits.describe(h.schedule))}${Habits.paused(h, today) ? ' · <span class="pill">Paused</span>' : ''}${h.why ? ' · ' + esc(h.why) : ''}</div></div><button class="btn icon ghost sm" type="button" data-act="habitMove" data-id="${h.id}" data-n="-1" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button><button class="btn icon ghost sm" type="button" data-act="habitMove" data-id="${h.id}" data-n="1" aria-label="Move down" ${i === habits.length - 1 ? 'disabled' : ''}>${icon('down')}</button>${menuBtn('habits', h.id)}</div>`).join('')}</div>` : emptyState('No habits yet.', `<button class="btn primary" type="button" data-act="new" data-col="habits">Add a habit</button>`)}</div>`;
    else body = `<div class="grid grid-2">
        <div class="card"><div class="card-head"><div><h3>Today's check-in</h3><span class="small muted">${esc(D.fmt(today, 'long'))}</span></div>${prog.total ? Charts.ring(prog.done / prog.total, { size: 54, inner: `${prog.done}/${prog.total}`, label: 'Habits done today' }) : ''}</div>${checkInHtml(today)}</div>
        <div class="card"><div class="card-head"><h3>This week</h3><div class="row-nw"><button class="btn icon ghost sm" type="button" data-act="habitWeek" data-n="-1" aria-label="Previous week">${icon('chevronl')}</button><span class="small num">${esc(D.fmt(ws))} – ${esc(D.fmt(D.add(ws, 6)))}</span><button class="btn icon ghost sm" type="button" data-act="habitWeek" data-n="1" aria-label="Next week">${icon('chevron')}</button></div></div>${weekGrid(ws)}
          <div class="row mt"><button class="btn sm" type="button" data-act="tab" data-scope="habitsTab" data-tab="progress">${icon('chart')} See progress</button><button class="btn sm ghost" type="button" data-act="tab" data-scope="habitsTab" data-tab="history">${icon('book')} Past check-ins</button></div></div>
      </div>`;
    return head + body;
  },
  mount(root) {
    root.addEventListener('change', e => { const u = e.target.closest('[data-ui]'); if (u) { UI.set(u.dataset.ui, u.value); bump(); } });
    const qi = $('#histQ', root); if (qi) qi.addEventListener('input', debounce(() => { UI.set('histQ', qi.value); bump(); }, 250));
    root.addEventListener('keydown', e => { const c = e.target.closest('.hist-card'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); CheckIn.open(c.dataset.date); } });
  },
});
registerSearch(q => Store.all('days').filter(d => matchText(q, d.intention, d.reflection, d.gratitude)).slice(0, 10).map(d => ({ kind: 'Check-in', title: d.reflection || d.intention || d.gratitude, sub: D.fmt(d.id, 'long'), open: () => CheckIn.open(d.id) })));

