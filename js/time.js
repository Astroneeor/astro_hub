/* ===== time.js ===== */
/* Time tracker (Toggl-style): one running timer, entries tagged with a life area,
   a day/week timesheet, and a report with totals, a bar chart, a donut and a breakdown. */
'use strict';

const TT_AREAS = AREAS.map(a => ({ value: a.id, label: a.label })).concat([{ value: 'other', label: 'Other' }]);
const TT = {
  all() { return Store.all('timeEntries').filter(e => e.startMs); },
  running() { return TT.all().find(e => !e.endMs) || null; },
  dur(e) { return Math.max(0, (e.endMs || Date.now()) - e.startMs); },
  dateOf(ms) { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; },
  timeOf(ms) { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; },
  ms(date, time) { const [y, m, d] = date.split('-').map(Number); const [h, mi] = (time || '00:00').split(':').map(Number); return new Date(y, m - 1, d, h, mi).getTime(); },
  on(date) { return TT.all().filter(e => TT.dateOf(e.startMs) === date).sort((a, b) => b.startMs - a.startMs); },
  between(a, b) { return TT.all().filter(e => { const d = TT.dateOf(e.startMs); return d >= a && d <= b; }); },
  sum(list) { return list.reduce((s, e) => s + TT.dur(e), 0); },
  clock(ms) { const s = Math.floor(ms / 1000); return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; },
  hm(ms) { const m = Math.round(ms / 60000); const h = Math.floor(m / 60); return h ? `${h}h ${pad(m % 60)}m` : `${m}m`; },
  start(desc, area) { const r = TT.running(); if (r) Store.patch('timeEntries', r.id, { endMs: Date.now() }); Store.put('timeEntries', { description: desc || '', area: area || 'other', startMs: Date.now(), endMs: null }); Settings.set({ ttLastArea: area || 'other' }); },
  stop() { const r = TT.running(); if (!r) return; if (Date.now() - r.startMs < 1000) { Store.remove('timeEntries', r.id); return; } Store.patch('timeEntries', r.id, { endMs: Date.now() }); },
};

/* ---------- timer bar ---------- */
function ttBar() {
  const r = TT.running(); const area = r ? r.area : (Settings.get().ttLastArea || 'other');
  return `<div class="card tt-bar ${r ? 'on' : ''}">
    <input class="input tt-desc" id="ttDesc" value="${esc(r ? r.description || '' : '')}" placeholder="What are you working on?" aria-label="What are you working on?" autocomplete="off">
    <select class="select tt-area" id="ttArea" aria-label="Life area">${optList(TT_AREAS, area)}</select>
    <div class="tt-clock num" ${r ? `data-tt-live="${r.startMs}"` : ''}>${r ? TT.clock(TT.dur(r)) : '0:00:00'}</div>
    <button type="button" class="tt-go" data-act="${r ? 'ttStop' : 'ttStart'}" aria-label="${r ? 'Stop timer' : 'Start timer'}">${r ? '<span class="sq"></span>' : icon('play')}</button>
  </div>`;
}
function ttRow(e) {
  const run = !e.endMs;
  return `<div class="tt-row ${run ? 'run' : ''}">
    <button type="button" class="tt-main" data-act="ttEdit" data-id="${e.id}"><span class="tt-d ${e.description ? '' : 'faint'}">${esc(e.description || 'No description')}</span>${areaChip(e.area || 'other')}</button>
    <button type="button" class="tt-span small muted" data-act="ttEdit" data-id="${e.id}">${D.fmtTime(TT.timeOf(e.startMs))} – ${run ? 'now' : D.fmtTime(TT.timeOf(e.endMs))}</button>
    <span class="tt-len num" ${run ? `data-tt-live="${e.startMs}"` : ''}>${TT.clock(TT.dur(e))}</span>
    ${run ? `<button type="button" class="btn icon ghost sm" data-act="ttStop" aria-label="Stop">${icon('x')}</button>` : `<button type="button" class="btn icon ghost sm tt-again" data-act="ttAgain" data-id="${e.id}" aria-label="Start this again" title="Start this again">${icon('play')}</button>`}
  </div>`;
}
function ttDayGroup(date, list) {
  return `<section class="card tt-day"><div class="tt-dh"><b>${esc(D.rel(date) === 'Today' || D.rel(date) === 'Yesterday' ? D.rel(date) : D.fmt(date, 'long'))}</b><span class="num muted">${TT.clock(TT.sum(list))}</span></div>${list.map(ttRow).join('')}</section>`;
}
/* where the hours went this week/day, as one bar split by area */
function ttAreaBar(list) {
  const tot = TT.sum(list); if (!tot) return '';
  const by = {}; list.forEach(e => { const k = e.area || 'other'; by[k] = (by[k] || 0) + TT.dur(e); });
  const rows = Object.entries(by).sort((a, b) => b[1] - a[1]); const C = Charts.SERIES;
  return `<div class="tt-abar">${rows.map(([k, ms], i) => { const f = ms / tot; return `<div style="flex:${f}" data-tip="${esc(areaLabel(k))}|${TT.hm(ms)}"><span class="tt-al truncate">${f >= 0.1 ? esc(areaLabel(k)) : ''}</span><i class="${Charts.mark(i < C.length ? C[i] : 'var(--c-other)')}" style="background:${i < C.length ? C[i] : 'var(--c-other)'}"></i></div>`; }).join('')}</div>`;
}
/* lay overlapping entries side by side */
function ttLanes(list) {
  const items = list.map(e => ({ e, s: e.startMs, f: e.endMs || Date.now() })).sort((a, b) => a.s - b.s);
  let group = [], ends = [], gEnd = 0; const out = [];
  const flush = () => { const n = ends.length || 1; group.forEach(x => { x.n = n; out.push(x); }); group = []; ends = []; };
  items.forEach(x => { if (group.length && x.s >= gEnd) flush(); let lane = ends.findIndex(t => t <= x.s); if (lane < 0) { lane = ends.length; ends.push(x.f); } else ends[lane] = x.f; x.lane = lane; group.push(x); gEnd = Math.max(gEnd, x.f); });
  flush(); return out;
}
function ttBlock(x, date, hh) {
  const e = x.e; const day0 = TT.ms(date, '00:00'); const m0 = Math.max(0, (e.startMs - day0) / 6e4); const m1 = Math.min(1440, ((e.endMs || Date.now()) - day0) / 6e4);
  const top = m0 * hh / 60, h = Math.max(16, (m1 - m0) * hh / 60); const run = !e.endMs; const a = e.area || 'other';
  return `<button type="button" class="tc-b ${run ? 'run' : ''} ${h < 40 ? 'tiny-b' : h < 62 ? 'mid-b' : ''}" data-act="ttEdit" data-id="${e.id}" style="top:${top}px;height:${h}px;left:calc(${x.lane / x.n * 100}% + 2px);width:calc(${100 / x.n}% - 4px);--tb:var(--t-${esc(a)})" ${run ? `data-tt-grow="${e.startMs}" data-hh="${hh}" data-m0="${m0}"` : ''} title="${esc((e.description || 'No description') + ' · ' + areaLabel(a))}">
    <b class="truncate">${esc(e.description || 'No description')}</b><span class="tc-a truncate">${esc(areaLabel(a))}</span><span class="tc-t num" ${run ? `data-tt-live="${e.startMs}"` : ''}>${TT.clock(TT.dur(e))}</span></button>`;
}
function ttCalendar(days) {
  const hh = UI.get('ttZoom') || 48; const today = D.today(); const nowMin = (Date.now() - TT.ms(today, '00:00')) / 6e4;
  const head = `<div class="tc-row tc-head"><div class="tc-zoom"><button class="btn icon ghost sm" type="button" data-act="ttZoom" data-n="-1" aria-label="Zoom out" ${hh <= 32 ? 'disabled' : ''}>${icon('minus')}</button><button class="btn icon ghost sm" type="button" data-act="ttZoom" data-n="1" aria-label="Zoom in" ${hh >= 96 ? 'disabled' : ''}>${icon('plus')}</button></div>
    ${days.map(d => `<button type="button" class="tc-dh ${d === today ? 'today' : ''}" data-act="ttDay" data-date="${d}"><span class="tc-n">${+d.slice(8)}</span><span class="tc-w"><b>${D.fmt(d, 'dayname').toUpperCase()}</b><span class="num">${TT.clock(TT.sum(TT.on(d)))}</span></span></button>`).join('')}</div>`;
  const hours = Array.from({ length: 24 }, (_, h) => `<span style="top:${h * hh}px">${h === 0 ? '' : D.fmtTime(`${pad(h)}:00`).replace(':00', '')}</span>`).join('');
  const cols = days.map(d => `<div class="tc-col ${d === today ? 'today' : ''}" data-tc-date="${d}">${ttLanes(TT.on(d)).map(x => ttBlock(x, d, hh)).join('')}${d === today ? `<div class="tc-now" style="top:${nowMin * hh / 60}px"></div>` : ''}</div>`).join('');
  return `<div class="card tc ${days.length === 1 ? 'one' : ''}" style="--hh:${hh}px;--cols:${days.length}"><div class="tc-in">${head}<div class="tc-scroll" id="tcScroll"><div class="tc-row tc-body" style="height:${24 * hh}px"><div class="tc-hours">${hours}</div>${cols}</div></div></div></div>
    <p class="tiny faint tc-hint">Tap an empty spot to add time there. Tap a block to edit it.</p>`;
}
function ttTimer() {
  const view = UI.get('ttView') || (window.innerWidth < 640 ? 'day' : 'week'); const anchor = UI.get('ttDate') || D.today();
  const isDay = view === 'day'; const ws = D.weekStart(anchor); const days = isDay ? [anchor] : D.range(ws, D.add(ws, 6));
  const list = TT.between(days[0], days[days.length - 1]); const tot = TT.sum(list);
  const thu = D.add(ws, 3); const wk = Math.floor(D.diff(thu, `${thu.slice(0, 4)}-01-01`) / 7) + 1;
  const label = isDay ? D.fmt(anchor, 'long') : `${ws === D.weekStart(D.today()) ? 'This week' : `Week of ${D.fmt(ws, 'short')}`} <span class="faint">· W${wk}</span>`;
  const nav = `<div class="tt-range"><button class="btn icon ghost sm" type="button" data-act="ttNav" data-n="${isDay ? -1 : -7}" aria-label="Back">${icon('chevronl')}</button><b>${label}</b><button class="btn icon ghost sm" type="button" data-act="ttNav" data-n="${isDay ? 1 : 7}" aria-label="Forward">${icon('chevron')}</button></div>`;
  let body;
  if (view === 'list') {
    const dl = D.range(ws, D.add(ws, 6)); const t7 = dl.map(d => TT.sum(TT.on(d))); const max = Math.max(3600e3, ...t7);
    body = `<div class="card tt-week">${dl.map((d, i) => `<button type="button" class="tt-wd ${d === D.today() ? 'today' : ''}" data-act="ttDay" data-date="${d}"><span class="tiny muted">${D.fmt(d, 'dayname')} ${+d.slice(8)}</span><span class="tt-wbar"><i style="height:${Math.round(t7[i] / max * 100)}%"></i></span><span class="small num">${t7[i] ? TT.hm(t7[i]) : '—'}</span></button>`).join('')}</div>
      ${dl.slice().reverse().map(d => { const l = TT.on(d); return l.length ? ttDayGroup(d, l) : ''; }).join('') || emptyState('Nothing tracked this week yet. Type what you\'re doing above and hit play.')}`;
  } else body = ttCalendar(days);
  return `<div class="stack-l">${ttBar()}
    <div class="tt-tools">${nav}<span class="small muted tt-total">${isDay ? 'Day' : 'Week'} total <b class="num">${TT.clock(tot)}</b></span><span class="grow"></span>
      <div class="segmented" role="group" aria-label="View">${[['week', 'Week'], ['day', 'Day'], ['list', 'List']].map(([k, l]) => `<button type="button" data-act="setUi" data-k="ttView" data-v="${k}" aria-pressed="${view === k}">${l}</button>`).join('')}</div>
      <button class="btn sm" type="button" data-act="ttAdd" data-date="${isDay ? anchor : D.today()}">${icon('plus')} Add time</button></div>
    ${ttAreaBar(list)}
    ${body}</div>`;
}

/* ---------- report ---------- */
function ttRange() {
  const kind = UI.get('ttRange') || 'week'; const off = UI.get('ttOff') || 0; const t = D.today();
  if (kind === 'week') { const a = D.add(D.weekStart(t), off * 7); return { kind, a, b: D.add(a, 6), label: off === 0 ? 'This week' : off === -1 ? 'Last week' : `Week of ${D.fmt(a, 'short')}` }; }
  if (kind === 'month') { const k = D.addMonths(D.monthKey(t), off); return { kind, a: D.monthStart(k), b: D.monthEnd(k), label: off === 0 ? 'This month' : off === -1 ? 'Last month' : D.monthLabel(k) }; }
  const y = +t.slice(0, 4) + off; return { kind, a: `${y}-01-01`, b: `${y}-12-31`, label: off === 0 ? 'This year' : String(y) };
}
function ttReport() {
  const r = ttRange(); const list = TT.between(r.a, r.b); const total = TT.sum(list); const t = D.today();
  const daysSoFar = Math.max(1, D.diff(t < r.b ? (t < r.a ? r.a : t) : r.b, r.a) + 1);
  const byArea = {}; list.forEach(e => { const k = e.area || 'other'; (byArea[k] = byArea[k] || []).push(e); });
  const rows = Object.entries(byArea).map(([k, l]) => ({ k, l, ms: TT.sum(l) })).sort((a, b) => b.ms - a.ms);
  const COLORS = Charts.SERIES; const colorOf = i => i < COLORS.length ? COLORS[i] : 'var(--c-other)';
  // bars: by day for week/month, by month for year
  let x, vals, xLabel, xTip;
  if (r.kind === 'year') { x = Array.from({ length: 12 }, (_, i) => `${r.a.slice(0, 4)}-${pad(i + 1)}`); vals = x.map(m => TT.sum(list.filter(e => TT.dateOf(e.startMs).startsWith(m))) / 36e5); xLabel = m => D.monthLabel(m).slice(0, 3); xTip = m => D.monthLabel(m); }
  else { x = D.range(r.a, r.b); vals = x.map(d => TT.sum(list.filter(e => TT.dateOf(e.startMs) === d)) / 36e5); xLabel = r.kind === 'week' ? (d => D.fmt(d, 'dayname')) : (d => (+d.slice(8) % 5 === 1 ? String(+d.slice(8)) : '')); xTip = d => D.fmt(d, 'long'); }
  const hFmt = v => v >= 10 ? Math.round(v) + 'h' : (Math.round(v * 10) / 10) + 'h';
  const donutItems = rows.slice(0, COLORS.length).map((x, i) => ({ label: areaLabel(x.k), value: x.ms / 36e5, color: colorOf(i) }));
  if (rows.length > COLORS.length) donutItems.push({ label: 'Everything else', value: rows.slice(COLORS.length).reduce((s, x) => s + x.ms, 0) / 36e5, color: 'var(--c-other)' });
  const head = `<div class="row-nw wrap tt-rhead"><div class="tt-range"><button class="btn icon ghost sm" type="button" data-act="ttOff" data-n="-1" aria-label="Earlier">${icon('chevronl')}</button><b>${esc(r.label)}</b><button class="btn icon ghost sm" type="button" data-act="ttOff" data-n="1" aria-label="Later" ${(UI.get('ttOff') || 0) >= 0 ? 'disabled' : ''}>${icon('chevron')}</button></div>
    <div class="segmented" role="group" aria-label="Period">${[['week', 'Week'], ['month', 'Month'], ['year', 'Year']].map(([k, l]) => `<button type="button" data-act="ttRangeSet" data-v="${k}" aria-pressed="${r.kind === k}">${l}</button>`).join('')}</div></div>`;
  if (!list.length) return `<div class="stack-l">${head}${emptyState('No time tracked in this period yet.')}</div>`;
  const top = rows[0];
  const hrs = Array.from({ length: 24 }, (_, h) => h); const byHour = hrs.map(() => 0);
  list.forEach(e => { let t = e.startMs; const end = e.endMs || Date.now(); while (t < end) { const d = new Date(t); const next = Math.min(end, new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime()); byHour[d.getHours()] += (next - t) / 36e5; t = next; } });
  const part = h => h < 5 ? 'late at night' : h < 12 ? 'in the morning' : h < 17 ? 'in the afternoon' : h < 21 ? 'in the evening' : 'late at night';
  const pk = byHour.indexOf(Math.max(...byHour)); const peak = `You do most of your tracked work ${part(pk)} — busiest hour is ${D.fmtTime(`${pad(pk)}:00`)}.`;
  return `<div class="stack-l">${head}
    <div class="tiles"><div class="tile"><div class="l">Total time</div><div class="v num">${TT.clock(total)}</div></div><div class="tile"><div class="l">Daily average</div><div class="v">${(total / 36e5 / daysSoFar).toFixed(2)}<small class="muted"> hours</small></div></div><div class="tile"><div class="l">Most time on</div><div class="v tt-top">${esc(areaLabel(top.k))}</div></div><div class="tile"><div class="l">Sessions</div><div class="v">${list.length}</div></div></div>
    <div class="tt-charts"><div class="card"><div class="card-head"><h3>Time by ${r.kind === 'year' ? 'month' : 'day'}</h3></div>${Charts.bars({ x, series: [{ name: 'Time', values: vals, color: 'var(--accent)' }], height: 290, padL: 40, xLabel, xTip, yFmt: hFmt, tipFmt: v => TT.hm(v * 36e5), label: 'Time tracked' })}</div>
      <div class="card"><div class="card-head"><h3>By life area</h3></div>${Charts.donut(donutItems, { fmt: v => TT.hm(v * 36e5), centerValue: TT.hm(total), centerLabel: 'tracked', label: 'Time by life area' })}</div></div>
    <div class="card"><div class="card-head"><h3>When you work</h3><span class="tiny faint">total time in each hour of the day</span></div>${Charts.bars({ x: hrs, series: [{ name: 'Time', values: byHour, color: 'var(--c3)' }], height: 180, padL: 40, xLabel: h => (h % 3 === 0 ? D.fmtTime(`${pad(h)}:00`).replace(':00', '') : ''), xTip: h => `${D.fmtTime(`${pad(h)}:00`)} – ${D.fmtTime(`${pad((h + 1) % 24)}:00`)}`, yFmt: hFmt, tipFmt: v => TT.hm(v * 36e5), label: 'Time by hour of day' })}
      <p class="small muted">${peak}</p></div>
    <div class="card"><div class="card-head"><h3>Breakdown</h3><span class="tiny faint">tap an area to see each session and when it happened</span></div>
      <div class="tt-bd">${rows.map((x, i) => { const pct = x.ms / total * 100; const byDesc = {}; x.l.forEach(e => { const k = (e.description || '').trim() || 'No description'; const g = byDesc[k] = byDesc[k] || { ms: 0, l: [] }; g.ms += TT.dur(e); g.l.push(e); }); return `<details class="tt-bdr"><summary><span class="tt-dot" style="background:${colorOf(i)}"></span><span class="grow truncate">${esc(areaLabel(x.k))} <span class="faint">(${x.l.length})</span></span><span class="num">${TT.clock(x.ms)}</span><span class="num muted tt-pct">${pct.toFixed(1)}%</span><span class="tt-pbar"><i style="width:${pct.toFixed(1)}%;background:${colorOf(i)}"></i></span></summary>
        <div class="tt-sub">${Object.entries(byDesc).sort((a, b) => b[1].ms - a[1].ms).map(([d, g]) => `<div class="tt-sd"><span></span><span class="grow truncate"><b>${esc(d)}</b> <span class="faint">(${g.l.length})</span></span><span class="num">${TT.clock(g.ms)}</span><span class="num muted tt-pct">${(g.ms / total * 100).toFixed(1)}%</span><span class="tt-pbar"></span></div>
          ${g.l.sort((a, b) => b.startMs - a.startMs).slice(0, 25).map(e => `<button type="button" class="tt-ss" data-act="ttEdit" data-id="${e.id}"><span></span><span class="grow truncate"><span class="tt-sdate">${esc(D.fmt(TT.dateOf(e.startMs), 'long'))}</span><span class="muted">${D.fmtTime(TT.timeOf(e.startMs))} – ${e.endMs ? D.fmtTime(TT.timeOf(e.endMs)) : 'now'}</span></span><span class="num muted">${TT.clock(TT.dur(e))}</span><span></span><span></span></button>`).join('')}${g.l.length > 25 ? `<div class="tt-more tiny faint"><span></span><span>+ ${g.l.length - 25} earlier sessions</span></div>` : ''}`).join('')}</div></details>`; }).join('')}</div></div>
  </div>`;
}

/* ---------- actions ---------- */
function ttForm(e, date, st, en) {
  const isNew = !e; const run = e && !e.endMs;
  const values = isNew ? { description: '', area: Settings.get().ttLastArea || 'other', date, start: st || '09:00', end: en || '10:00' } : { description: e.description, area: e.area || 'other', date: TT.dateOf(e.startMs), start: TT.timeOf(e.startMs), end: run ? '' : TT.timeOf(e.endMs) };
  const fields = [{ key: 'description', label: 'What were you working on?', type: 'text', placeholder: 'e.g. Code for chapter 2' }, { key: 'area', label: 'Life area', type: 'select', options: TT_AREAS }, { key: 'date', label: 'Date', type: 'date', required: true }, { key: 'start', label: 'Start', type: 'time', required: true }];
  if (!run) fields.push({ key: 'end', label: 'End', type: 'time', required: true });
  formModal({ title: isNew ? 'Add time' : 'Edit time entry', fields, values, submitLabel: isNew ? 'Add' : 'Save', extraFoot: isNew ? '' : `<button class="btn ghost danger-text" type="button" data-tt-del>${icon('trash')} Delete</button>`,
    onSave(v) {
      const s = TT.ms(v.date, v.start); let en = run ? null : TT.ms(v.date, v.end); if (en != null && en <= s) en += 864e5;
      if (run && s > Date.now()) { toast('Start can’t be in the future'); return false; }
      const rec = { description: (v.description || '').trim(), area: v.area || 'other', startMs: s, endMs: en };
      if (isNew) Store.put('timeEntries', rec); else Store.patch('timeEntries', e.id, rec);
      toast(isNew ? `Added ${TT.hm(en - s)}` : 'Saved');
    },
    onMount(el, h) { const b = $('[data-tt-del]', el); if (b) b.onclick = () => { const old = Store.get('timeEntries', e.id); Store.remove('timeEntries', e.id); h.close(); toast('Entry deleted', { undo: () => Store.put('timeEntries', Object.assign({}, old, { deleted: false })) }); }; } });
}
Object.assign(Actions, {
  ttStart() { TT.start(($('#ttDesc') || {}).value || '', ($('#ttArea') || {}).value || 'other'); ttPill(); },
  ttStop() { TT.stop(); ttPill(); },
  ttAgain(d) { const e = Store.get('timeEntries', d.id); if (e) { TT.start(e.description, e.area); ttPill(); } },
  ttEdit(d) { const e = Store.get('timeEntries', d.id); if (e) ttForm(e); },
  ttAdd(d) { ttForm(null, d.date || D.today()); },
  ttNav(d) { UI.set('ttDate', D.add(UI.get('ttDate') || D.today(), Number(d.n))); bump(); },
  ttDay(d) { UI.set('ttDate', d.date); UI.set('ttView', 'day'); bump(); },
  ttZoom(d) { const z = [32, 48, 72, 96]; const cur = UI.get('ttZoom') || 48; const i = Math.max(0, Math.min(z.length - 1, z.indexOf(cur) + Number(d.n))); const sc = $('#tcScroll'); const mid = sc ? (sc.scrollTop + sc.clientHeight / 2) / cur : 12; UI.set('ttZoom', z[i]); UI.set('ttScroll', Math.max(0, mid * z[i] - (sc ? sc.clientHeight / 2 : 0))); bump(); },
  ttOff(d) { UI.set('ttOff', Math.min(0, (UI.get('ttOff') || 0) + Number(d.n))); bump(); },
  ttRangeSet(d) { UI.set('ttRange', d.v); UI.set('ttOff', 0); bump(); },
});
/* typing / choosing an area while the timer runs updates it; Enter starts */
document.addEventListener('change', e => {
  if (e.target.id !== 'ttDesc' && e.target.id !== 'ttArea') return; const r = TT.running();
  if (e.target.id === 'ttArea') Settings.set({ ttLastArea: e.target.value });
  if (r) Store.patch('timeEntries', r.id, e.target.id === 'ttDesc' ? { description: e.target.value.trim() } : { area: e.target.value });
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'ttDesc' && !e.isComposing) { e.preventDefault(); if (TT.running()) e.target.blur(); else Actions.ttStart(); } });
/* tap an empty spot in the calendar to add time there */
document.addEventListener('click', e => {
  const col = e.target.closest && e.target.closest('.tc-col'); if (!col || e.target.closest('.tc-b')) return;
  const hh = UI.get('ttZoom') || 48; const y = e.clientY - col.getBoundingClientRect().top; const m = Math.max(0, Math.min(1425, Math.floor(y / hh * 60 / 15) * 15));
  ttForm(null, col.dataset.tcDate, D.toTime(m), D.toTime(Math.min(1439, m + 60)));
});
document.addEventListener('scroll', e => { if (e.target && e.target.id === 'tcScroll') UI.set('ttScroll', e.target.scrollTop); }, true);
/* live clocks + the running pill in the top bar */
function ttPill() {
  const pill = $('#ttPill'); if (!pill || typeof Store === 'undefined' || !Store.ready) return; const r = TT.running();
  if (!r || hiddenModule('time')) { pill.hidden = true; return; } pill.hidden = false; pill.innerHTML = `<span class="dot"></span><span class="num">${TT.clock(TT.dur(r))}</span><span class="truncate tt-pl">${esc(r.description || areaLabel(r.area))}</span>`; pill.title = 'Timer running — tap to open';
}
setInterval(() => {
  $$('[data-tt-live]').forEach(el => { el.textContent = TT.clock(Date.now() - Number(el.dataset.ttLive)); });
  $$('[data-tt-grow]').forEach(el => { const hh = Number(el.dataset.hh); const m = (Date.now() - Number(el.dataset.ttGrow)) / 6e4; el.style.height = Math.max(16, Math.min(1440 - Number(el.dataset.m0), m) * hh / 60) + 'px'; });
  ttPill();
}, 1000);

registerPage({
  id: 'time', title: 'Time tracker', icon: 'clock',
  render() {
    const tab = UI.get('time') || 'timer';
    return `<div class="page-head"><div><h1>Time tracker</h1><p>Track where your hours go, by life area.</p></div></div>
      ${tabsHtml('time', [{ id: 'timer', label: 'Timer' }, { id: 'report', label: 'Report' }], tab)}
      ${tab === 'report' ? ttReport() : ttTimer()}`;
  },
  mount(root) {
    const sc = $('#tcScroll', root); if (!sc) return; const key = `${UI.get('ttView') || '-'}|${UI.get('ttDate') || ''}`;
    if (UI.get('ttScrollKey') === key && UI.get('ttScroll') != null) { sc.scrollTop = UI.get('ttScroll'); return; }
    // first look at this week/day: start an hour before the earliest entry (or 8am)
    const hh = UI.get('ttZoom') || 48; const starts = $$('.tc-b', root).map(b => parseFloat(b.style.top)); const first = starts.length ? Math.min(...starts) : 8 * hh;
    sc.scrollTop = Math.max(0, Math.min(first, 9 * hh) - hh); UI.set('ttScrollKey', key); UI.set('ttScroll', sc.scrollTop);
  },
});
QuickCapture.register({ label: 'Timer', icon: 'clock', desc: 'Start tracking time', module: 'time', act: () => { UI.set('time', 'timer'); App.go('time'); setTimeout(() => { const i = $('#ttDesc'); if (i) i.focus(); }, 120); } });
registerSearch(q => TT.all().filter(e => e.description && matchText(q, e.description)).slice(0, 20).map(e => ({ kind: 'Time', title: e.description, sub: `${areaLabel(e.area)} · ${D.fmt(TT.dateOf(e.startMs), 'short')} · ${TT.hm(TT.dur(e))}`, open: () => { UI.set('time', 'timer'); UI.set('ttView', 'day'); UI.set('ttDate', TT.dateOf(e.startMs)); App.go('time'); } })));
