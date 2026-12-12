/* ===== hard75.js ===== */
/* 75 Hard: 75 days in a row of the same daily tasks. Miss one and (by the rules) you start again.
   Today's checklist, a 75-square journey board, progress photos, and every rule editable. */
'use strict';

/* the lists to start from: the classic rules, and a fuller morning and night routine */
const H75_CLASSIC = [
  { id: 'diet', kind: 'check', label: 'Follow your diet', sub: 'No cheat meals, no alcohol' },
  { id: 'w1', kind: 'workout', label: 'Workout 1', sub: '45 minutes' },
  { id: 'w2', kind: 'workout', label: 'Workout 2 — outdoors', sub: '45 minutes, outside' },
  { id: 'water', kind: 'water', label: 'Drink water', target: 3.8, sub: 'about a gallon' },
  { id: 'read', kind: 'pages', label: 'Read non-fiction', target: 10, sub: 'pages' },
  { id: 'photo', kind: 'photo', label: 'Progress photo' },
];
const H75_ROUTINE = [
  ['morning', ['6:00am', 'Make Bed', 'Lymphatic Stretches', 'Fasted Weigh-In', 'Water', 'Walk 20 mins (dhikr)', 'Deep Tissue Stretch (10 mins)', '20 Push-Ups', '20 Pull-Ups', '20 Squats', 'Cold Shower', 'Tahajjud', 'Quran 10 mins', 'Read 30 mins', 'Fajr']],
  ['night', ['9:00pm', 'Stretch', 'Read 20 mins', 'Journal/Daily Reflection', 'Pray 2 Nafl', 'Quran (Mulk)', 'Skincare', 'Dua List', '10:00pm Sleep']],
];
const H75_TEMPLATES = {
  classic: { label: 'Classic 75 Hard', desc: 'Diet, two workouts, water, reading and a photo', groups: [{ id: 'day', name: 'Every day', time: '' }], tasks: H75_CLASSIC.map(t => Object.assign({ group: 'day' }, t)) },
  winter: { label: 'Winter morning & night routine', desc: '24 small steps, with prayer and Quran', groups: [{ id: 'morning', name: 'Winter Morning Routine', time: '06:00' }, { id: 'night', name: 'Winter Night Routine', time: '21:00' }], tasks: H75_ROUTINE.flatMap(([g, labels]) => labels.map((label, i) => ({ id: `${g[0]}${i + 1}`, kind: 'check', label, group: g }))) },
};
const H75 = {
  cfg() {
    const s = Store.single('hard75'); const groups = Array.isArray(s.groups) && s.groups.length ? s.groups : JSON.parse(JSON.stringify(H75_TEMPLATES.classic.groups));
    const tasks = (Array.isArray(s.tasks) && s.tasks.length ? s.tasks : JSON.parse(JSON.stringify(H75_TEMPLATES.classic.tasks))).map(t => groups.some(g => g.id === t.group) ? t : Object.assign({}, t, { group: groups[0].id }));
    return { attempts: Array.isArray(s.attempts) ? s.attempts : [], groups, tasks, strict: s.strict !== false, length: s.length || 75, routine: s.routine || '' };
  },
  save(c) { Store.setSingle('hard75', { attempts: c.attempts, groups: c.groups, tasks: c.tasks, strict: c.strict, length: c.length, routine: c.routine || '' }); },
  /* Switch to another list from today, keeping past days scored on the tasks they had. */
  useTemplate(k) {
    const tpl = JSON.parse(JSON.stringify(H75_TEMPLATES[k])); const c = H75.cfg(); const today = D.today();
    const started = c.attempts.some(a => a.start < today);
    const keep = started ? c.tasks.filter(t => !t.from || t.from < today).map(t => Object.assign({}, t, { until: t.until && t.until < today ? t.until : today, group: tpl.groups[0].id })) : [];
    const taken = new Set(keep.map(t => t.id));
    c.tasks = keep.concat(tpl.tasks.map(t => Object.assign(t, taken.has(t.id) ? { id: uid() } : {}, started ? { from: today } : {})));
    c.groups = tpl.groups; H75.save(c);
  },
  live(t, date) { return (!t.from || date >= t.from) && (!t.until || date < t.until); },
  current() { return H75.cfg().attempts.find(a => a.status === 'active') || null; },
  days(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); },
  dayNo(att, date) { return H75.days(att.start, date) + 1; },
  dateOf(att, n) { return D.add(att.start, n - 1); },
  id(att, date) { return `${att.id}|${date}`; },
  day(att, date) { return Store.get('hard75days', H75.id(att, date)) || { id: H75.id(att, date), attemptId: att.id, date, done: {}, notes: {}, water: 0, pages: 0 }; },
  patch(att, date, fields) { const cur = H75.day(att, date); return Store.put('hard75days', Object.assign({}, cur, fields, { id: cur.id, attemptId: att.id, date })); },
  taskDone(t, d) { if (t.kind === 'water') return (d.water || 0) >= (t.target || 3.8) - 1e-9; if (t.kind === 'pages') return (d.pages || 0) >= (t.target || 10); if (t.kind === 'photo') return !!d.photoId; return !!(d.done || {})[t.id]; },
  tasksFor(date) { const c = H75.cfg(); return c.tasks.filter(t => H75.live(t, date)).sort((a, b) => c.groups.findIndex(g => g.id === a.group) - c.groups.findIndex(g => g.id === b.group)); },
  editable() { const t = D.today(); return H75.cfg().tasks.filter(x => !x.until || x.until > t); },
  progress(att, date) { const tasks = H75.tasksFor(date); const d = Store.get('hard75days', H75.id(att, date)); const n = d ? tasks.filter(t => H75.taskDone(t, d)).length : 0; return { n, total: tasks.length, complete: n === tasks.length && tasks.length > 0 }; },
  state(att, date, today = D.today()) { if (date > today) return 'future'; const p = H75.progress(att, date); if (p.complete) return 'done'; if (date === today) return p.n ? 'partial' : 'today'; return p.n ? 'partial-past' : 'missed'; },
  missed(att, today = D.today()) { const out = []; for (let k = 0; k < Math.min(H75.days(att.start, today), H75.cfg().length); k++) { const d = D.add(att.start, k); if (!H75.progress(att, d).complete) out.push(d); } return out; },
  stats(att) {
    const today = D.today(); const L = H75.cfg().length; let done = 0, streak = 0, best = 0, run = 0, water = 0, pages = 0, workouts = 0;
    for (let k = 0; k < L; k++) { const d = D.add(att.start, k); if (d > today) break; const p = H75.progress(att, d); const r = Store.get('hard75days', H75.id(att, d)); if (r) { water += r.water || 0; pages += r.pages || 0; workouts += H75.tasksFor(d).filter(t => t.kind === 'workout' && (r.done || {})[t.id]).length; } if (p.complete) { done++; run++; best = Math.max(best, run); } else if (d !== today) run = 0; }
    for (let k = H75.days(att.start, today); k >= 0; k--) { const d = D.add(att.start, k); if (d > D.add(att.start, L - 1)) continue; if (H75.progress(att, d).complete) streak++; else if (d !== today) break; }
    return { done, streak, best, water, pages, workouts };
  },
  photos(att) { return Store.all('hard75days').filter(d => d.attemptId === att.id && d.photoId && Store.get('media', d.photoId)).sort(byKey('date')); },
};

/* ---------- pieces ---------- */
function h75Tile(t, d, att, date) {
  const ok = H75.taskDone(t, d); const base = `data-task="${t.id}" data-date="${date}"`;
  let body = '';
  if (t.kind === 'water') {
    const target = t.target || 3.8; const l = d.water || 0; const pct = Math.min(1, l / target);
    body = `<div class="h-water"><div class="h-glass" aria-hidden="true"><i style="height:${Math.round(pct * 100)}%"></i></div><div class="grow"><div class="h-big num">${l.toFixed(2).replace(/\.?0+$/, '') || 0}<small> / ${target} L</small></div><div class="row-nw h-adds"><button type="button" class="chipbtn sm" data-act="h75Water" ${base} data-ml="250">+250 ml</button><button type="button" class="chipbtn sm" data-act="h75Water" ${base} data-ml="500">+500 ml</button><button type="button" class="chipbtn sm" data-act="h75Water" ${base} data-ml="1000">+1 L</button><button type="button" class="btn icon ghost sm" data-act="h75Water" ${base} data-ml="-250" aria-label="Remove 250 ml">${icon('minus')}</button></div></div></div>`;
  } else if (t.kind === 'pages') {
    const target = t.target || 10; const n = d.pages || 0;
    body = `<div class="h-pages"><button type="button" class="btn icon sm" data-act="h75Pages" ${base} data-n="-1" aria-label="One page less">${icon('minus')}</button><div class="h-big num">${n}<small> / ${target} pages</small></div><button type="button" class="btn icon sm" data-act="h75Pages" ${base} data-n="1" aria-label="One more page">${icon('plus')}</button><button type="button" class="chipbtn sm" data-act="h75Pages" ${base} data-n="${Math.max(1, target - n)}" ${n >= target ? 'hidden' : ''}>Done</button></div><input class="input sm inline" data-h75note="book" ${base} value="${esc(d.book || '')}" placeholder="What are you reading?" aria-label="Book">`;
  } else if (t.kind === 'photo') {
    const m = d.photoId && Store.get('media', d.photoId);
    body = m ? `<div class="h-photo"><img src="${m.dataUrl}" alt="Progress photo, day ${H75.dayNo(att, date)}" data-act="h75Photo" ${base}><button type="button" class="btn ghost sm" data-act="h75Photo" ${base}>Retake</button></div>` : `<button type="button" class="btn sm" data-act="h75Photo" ${base}>${icon('camera')} Add today's photo</button>`;
  } else {
    const gym = t.kind === 'workout' && !ok && date === D.today() && typeof Gym !== 'undefined' ? Gym.sessions().find(w => w.date === date) : null;
    body = `<input class="input sm inline" data-h75note="${t.id}" ${base} value="${esc((d.notes || {})[t.id] || '')}" placeholder="${t.kind === 'workout' ? 'What did you do? (optional)' : 'Note (optional)'}" aria-label="${esc(t.label)} note">${gym ? `<button type="button" class="chipbtn sm" data-act="h75Gym" ${base} data-name="${esc(gym.dayName || gym.type)}">${icon('activity')} Count "${esc(gym.dayName || gym.type)}" from Gym</button>` : ''}`;
  }
  const tap = t.kind === 'check' || t.kind === 'workout';
  return `<div class="h-tile ${ok ? 'ok' : ''} k-${t.kind}">
    <${tap ? `button type="button" data-act="h75Toggle" ${base} aria-pressed="${ok}"` : 'div'} class="h-head"><span class="h-check" aria-hidden="true">${ok ? icon('check') : ''}</span><span class="h-label"><b>${esc(t.label)}</b>${t.sub ? `<small>${esc(t.sub)}</small>` : ''}</span></${tap ? 'button' : 'div'}>
    ${body}</div>`;
}
function h75Row(t, d, att, date) {
  const ok = H75.taskDone(t, d); const base = `data-task="${t.id}" data-date="${date}"`;
  const gym = t.kind === 'workout' && !ok && date === D.today() && typeof Gym !== 'undefined' ? Gym.sessions().find(w => w.date === date) : null;
  return `<div class="h-row ${ok ? 'ok' : ''}"><button type="button" class="h-rb" data-act="h75Toggle" ${base} aria-pressed="${ok}"><span class="h-check" aria-hidden="true">${ok ? icon('check') : ''}</span><span class="h-label"><span>${esc(t.label)}</span>${t.sub ? `<small>${esc(t.sub)}</small>` : ''}</span></button>${gym ? `<button type="button" class="chipbtn sm" data-act="h75Gym" ${base} data-name="${esc(gym.dayName || gym.type)}">${icon('activity')} Count gym session</button>` : ''}</div>`;
}
function h75DayHtml(att, date) {
  const cfg = H75.cfg(); const d = H75.day(att, date); const p = H75.progress(att, date); const n = H75.dayNo(att, date); const all = H75.tasksFor(date);
  const secs = cfg.groups.map(g => ({ g, list: all.filter(t => t.group === g.id) })).filter(x => x.list.length);
  return `<div class="h-secs">${secs.map(({ g, list }) => { const done = list.filter(t => H75.taskDone(t, d)).length; const rows = list.filter(t => t.kind === 'check' || t.kind === 'workout'); const tiles = list.filter(t => !(t.kind === 'check' || t.kind === 'workout'));
      return `<section class="card h-sec ${done === list.length ? 'all' : ''}"><div class="h-sh"><div><h3>${esc(g.name)}</h3>${g.time ? `<span class="tiny muted">${icon('clock')} ${esc(D.fmtTime(g.time))}</span>` : ''}</div><span class="h-cnt num">${done}/${list.length}</span></div><div class="h-bar sm" aria-hidden="true"><i style="width:${Math.round(done / list.length * 100)}%"></i></div>
        <div class="h-rows">${rows.map(t => h75Row(t, d, att, date)).join('')}</div>${tiles.length ? `<div class="h-tiles">${tiles.map(t => h75Tile(t, d, att, date)).join('')}</div>` : ''}</section>`; }).join('')}</div>
    <div class="field"><label for="h75note_${date}">How did day ${n} feel?</label><textarea class="textarea" id="h75note_${date}" data-h75note="day" data-date="${date}" rows="2" placeholder="A line for future you…">${esc(d.note || '')}</textarea></div>
    ${p.complete ? `<div class="h-win">${icon('flame')}<b>Day ${n} complete.</b> ${n >= cfg.length ? 'You finished 75 Hard!' : `${cfg.length - n} to go.`}</div>` : ''}`;
}
function h75Board(att) {
  const L = H75.cfg().length; const today = D.today();
  return `<div class="h-board" role="list">${Array.from({ length: L }, (_, k) => { const date = H75.dateOf(att, k + 1); const st = H75.state(att, date, today); const pr = H75.progress(att, date); return `<button type="button" role="listitem" class="h-sq ${st} ${date === today ? 'is-today' : ''}" data-act="h75Open" data-date="${date}" title="Day ${k + 1} · ${esc(D.fmt(date))}${st === 'future' ? '' : ` · ${pr.n}/${pr.total}`}" ${st === 'future' ? 'disabled' : ''}>${st === 'done' ? icon('check') : k + 1}</button>`; }).join('')}</div>
    <div class="h-legend tiny muted"><span><i class="h-sq done"></i>Done</span><span><i class="h-sq partial"></i>In progress</span><span><i class="h-sq missed"></i>Missed</span><span><i class="h-sq future"></i>Ahead</span></div>`;
}

/* ---------- tabs ---------- */
function h75Start() {
  const cfg = H75.cfg(); const past = cfg.attempts.slice().reverse();
  return `<div class="card h-start stack"><div class="eyebrow">${past.length ? `Attempt ${past.length + 1}` : 'Ready when you are'}</div><h2>75 days. Same routine. No days off.</h2>
    <div class="h-start-secs">${cfg.groups.map(g => { const l = H75.editable().filter(t => t.group === g.id); return l.length ? `<div><div class="eyebrow">${esc(g.name)}${g.time ? ` · ${esc(D.fmtTime(g.time))}` : ''}</div><ul class="h-rules">${l.map(t => `<li>${icon('check')}<span>${esc(t.label)}${t.target ? ` · ${t.target}${t.kind === 'water' ? ' L' : ' pages'}` : ''}</span></li>`).join('')}</ul></div>` : ''; }).join('')}</div>
    <div class="row-nw wrap"><label class="small muted" for="h75Start">Start on</label><input class="input sm" type="date" id="h75Start" value="${D.today()}" style="width:auto"><button class="btn primary" type="button" data-act="h75Begin">${icon('flame')} Start day 1</button><button class="btn ghost" type="button" data-act="tab" data-scope="hard75" data-tab="setup">Change the tasks first</button></div>
    <p class="tiny faint">Already started? Pick the date you began — you can tick off earlier days after.</p></div>
    ${past.length ? `<div class="card"><div class="card-head"><h3>Past attempts</h3></div><div class="list">${past.map(a => { const s = H75.stats(a); return `<div class="item"><div class="body"><div class="title">Started ${esc(D.fmt(a.start, 'long'))}</div><div class="meta">${esc(a.status === 'finished' ? 'Finished all 75 days' : `${s.done} days completed · ${a.status === 'restarted' ? 'restarted' : 'stopped'}${a.end ? ' ' + D.rel(a.end).toLowerCase() : ''}`)}</div></div></div>`; }).join('')}</div></div>` : ''}`;
}
function h75Today(att) {
  const cfg = H75.cfg(); const today = D.today(); const L = cfg.length; const n = Math.min(H75.dayNo(att, today), L); const date = H75.dateOf(att, n); const p = H75.progress(att, date); const s = H75.stats(att);
  const missed = cfg.strict ? H75.missed(att, today) : []; const finish = H75.dateOf(att, L);
  const ahead = H75.dayNo(att, today) < 1;
  return `<div class="stack-l">
    ${missed.length && !ahead ? `<div class="notice warn h-miss"><div><b>Day ${H75.dayNo(att, missed[0])} (${esc(D.fmt(missed[0]))}) isn't complete.</b> By the rules of 75 Hard, a missed day means starting again from day 1.</div><div class="row-nw wrap"><button class="btn sm" type="button" data-act="h75Open" data-date="${missed[0]}">I did it — tick it off</button><button class="btn sm" type="button" data-act="h75Restart">Restart from day 1</button><button class="btn ghost sm" type="button" data-act="h75Soft">Keep going anyway</button></div></div>` : ''}
    <div class="card h-hero"><div class="h-ring">${Charts.ring(ahead ? 0 : n / L, { size: 128, inner: '', label: `Day ${n} of ${L}` })}<div class="h-ring-in"><small>Day</small><b>${ahead ? 0 : n}</b><small>of ${L}</small></div></div>
      <div class="h-hero-t"><div class="eyebrow">${ahead ? `Starts ${esc(D.rel(att.start).toLowerCase())}` : p.complete ? 'Today is done' : `${p.n} of ${p.total} done today`}</div><h2>${ahead ? 'Get ready' : p.complete ? 'Nice. Rest up.' : n === 1 ? 'Day one. Let\'s go.' : n >= L - 5 ? 'Final stretch.' : 'Keep the chain going.'}</h2>
        <div class="h-stats"><span>${icon('flame')} <b>${s.streak}</b> day streak</span><span><b>${Math.max(0, L - s.done)}</b> to go</span><span>Finish <b>${esc(D.fmt(finish, 'short'))}</b></span></div>
        <div class="h-bar" aria-hidden="true"><i style="width:${Math.round(s.done / L * 100)}%"></i></div></div></div>
    ${ahead ? '' : h75DayHtml(att, date)}
  </div>`;
}
function h75Journey(att) {
  const s = H75.stats(att); const L = H75.cfg().length;
  return `<div class="stack-l"><div class="tiles"><div class="tile"><div class="l">Days complete</div><div class="v">${s.done}<small class="muted"> / ${L}</small></div></div><div class="tile"><div class="l">Best streak</div><div class="v">${s.best}</div></div><div class="tile"><div class="l">Water</div><div class="v">${Math.round(s.water)} L</div></div><div class="tile"><div class="l">Pages read</div><div class="v">${s.pages}</div></div><div class="tile"><div class="l">Workouts</div><div class="v">${s.workouts}</div></div></div>
    <div class="card stack"><div class="card-head"><h3>Your 75 days</h3><span class="tiny faint">tap a day to see or change it</span></div>${h75Board(att)}</div></div>`;
}
function h75Photos(att) {
  const ph = H75.photos(att); if (!ph.length) return emptyState('Your progress photos will line up here, day by day. Add one from Today.');
  const a = UI.get('h75A') || ph[0].date, b = UI.get('h75B') || ph[ph.length - 1].date; const pa = ph.find(x => x.date === a) || ph[0], pb = ph.find(x => x.date === b) || ph[ph.length - 1];
  const opt = sel => ph.map(x => `<option value="${x.date}" ${x.date === sel.date ? 'selected' : ''}>Day ${H75.dayNo(att, x.date)} · ${esc(D.fmt(x.date))}</option>`).join('');
  return `<div class="stack-l">${ph.length > 1 ? `<div class="card"><div class="card-head"><h3>Then vs now</h3></div><div class="h-compare">${[[pa, 'h75A'], [pb, 'h75B']].map(([x, k]) => `<figure><img src="${Store.get('media', x.photoId).dataUrl}" alt="Day ${H75.dayNo(att, x.date)}"><figcaption><select class="select sm" data-h75cmp="${k}">${opt(x)}</select></figcaption></figure>`).join('')}</div></div>` : ''}
    <div class="h-gallery">${ph.map(x => `<button type="button" class="h-ph" data-act="h75Open" data-date="${x.date}"><img src="${Store.get('media', x.photoId).dataUrl}" alt="Day ${H75.dayNo(att, x.date)}" loading="lazy"><span>Day ${H75.dayNo(att, x.date)}</span></button>`).join('')}</div></div>`;
}
function h75Setup() {
  const cfg = H75.cfg(); const att = H75.current(); const tasks = H75.editable();
  const kindIcon = t => icon(t.kind === 'water' ? 'droplet' : t.kind === 'pages' ? 'book' : t.kind === 'photo' ? 'camera' : t.kind === 'workout' ? 'activity' : 'check');
  return `<div class="stack-l">${cfg.groups.map((g, gi) => { const list = tasks.filter(t => t.group === g.id); return `<div class="card stack h-gsec" data-gid="${g.id}">
      <div class="h-ghead"><input class="input h-gname" data-h75group="name" value="${esc(g.name)}" aria-label="Section name"><label class="row-nw small muted">${icon('clock')}<input class="input sm" type="time" data-h75group="time" value="${esc(g.time || '')}" aria-label="Section time" style="width:auto"></label>
        <div class="row-nw"><button type="button" class="btn icon ghost sm" data-act="h75GroupMove" data-gid="${g.id}" data-n="-1" ${gi ? '' : 'disabled'} aria-label="Move section up">${icon('up')}</button><button type="button" class="btn icon ghost sm" data-act="h75GroupDel" data-gid="${g.id}" aria-label="Delete section" ${cfg.groups.length < 2 ? 'disabled' : ''}>${icon('trash')}</button></div></div>
      <div class="h-tasks">${list.map(t => `<div class="h-task" data-tid="${t.id}"><span class="h-kind">${kindIcon(t)}</span>
        <input class="input sm" data-h75task="label" value="${esc(t.label)}" aria-label="Item name">
        ${t.kind === 'water' || t.kind === 'pages' ? `<label class="row-nw small muted h-tgt"><input class="input sm num" data-h75task="target" inputmode="decimal" value="${t.target}" aria-label="Daily target">${t.kind === 'water' ? 'L' : 'pages'}</label>` : ''}
        <button type="button" class="btn icon ghost sm" data-act="h75TaskMenu" data-tid="${t.id}" aria-label="More for ${esc(t.label)}">${icon('more')}</div>`).join('') || '<p class="small muted">Nothing in this section yet.</p>'}</div>
      <div class="row-nw wrap"><button class="btn sm" type="button" data-act="h75TaskAdd" data-kind="check" data-gid="${g.id}">${icon('plus')} Add item</button><button class="btn ghost sm" type="button" data-act="h75TaskAdd" data-kind="water" data-gid="${g.id}">${icon('plus')} Water tracker</button><button class="btn ghost sm" type="button" data-act="h75TaskAdd" data-kind="pages" data-gid="${g.id}">${icon('plus')} Pages counter</button><button class="btn ghost sm" type="button" data-act="h75TaskAdd" data-kind="photo" data-gid="${g.id}">${icon('plus')} Progress photo</button></div></div>`; }).join('')}
    <div class="row-nw wrap"><button class="btn" type="button" data-act="h75GroupAdd">${icon('plus')} Add a section</button><span class="tiny faint">e.g. "Morning" or "Afternoon"</span></div>
    <div class="card stack"><div class="card-head"><h3>Start from a list</h3></div><div class="preset-row">${Object.entries(H75_TEMPLATES).map(([k, t]) => `<button type="button" class="preset" data-act="h75Template" data-k="${k}"><b>${esc(t.label)}</b><small>${esc(t.desc)}</small></button>`).join('')}</div></div>
    <div class="card stack"><div class="card-head"><h3>Rules</h3></div>
      <label class="check"><input type="checkbox" data-h75set="strict" ${cfg.strict ? 'checked' : ''}><span>Strict: remind me to restart if I miss a day</span></label>
      <label class="row-nw small">Length <input class="input sm num" style="width:70px" data-h75set="length" inputmode="numeric" value="${cfg.length}"> days</label>
      ${att ? `<div class="row-nw wrap"><label class="small muted" for="h75Date">Started on</label><input class="input sm" type="date" id="h75Date" data-h75set="start" value="${att.start}" style="width:auto"></div><div class="row-nw wrap"><button class="btn sm" type="button" data-act="h75Restart">Restart from day 1</button><button class="btn ghost sm danger-text" type="button" data-act="h75Stop">Stop this attempt</button></div>` : ''}
      <p class="tiny faint">Changes count from today on, so days you've already finished stay finished. Restarting keeps your old attempt in "Past attempts".</p></div></div>`;
}
let h75Modal = null;
function h75OpenDay(date) {
  const att = H75.current(); if (!att) return; const n = H75.dayNo(att, date);
  h75Modal = Modal.open({ title: `Day ${n} · ${D.fmt(date, 'long')}`, size: 'wide', html: `<div class="h75-day">${h75DayHtml(att, date)}</div>`, foot: '<button class="btn primary" type="button" data-close>Done</button>' });
}
function h75Refresh() { if (h75Modal && h75Modal.el.isConnected) { const att = H75.current(); const box = $('.h75-day', h75Modal.el); const date = (box && $('[data-date]', box) || {}).dataset; if (att && date) box.innerHTML = h75DayHtml(att, date.date); } bump(); }

Object.assign(Actions, {
  h75Begin() { const c = H75.cfg(); const start = ($('#h75Start') || {}).value || D.today(); c.attempts.forEach(a => { if (a.status === 'active') a.status = 'stopped'; }); c.attempts.push({ id: uid(), start, status: 'active' }); H75.save(c); UI.set('hard75', 'today'); toast('Day 1 — you’ve got this'); },
  h75Toggle(d) { const att = H75.current(); if (!att) return; const r = H75.day(att, d.date); const done = Object.assign({}, r.done, { [d.task]: !(r.done || {})[d.task] }); const before = H75.progress(att, d.date).complete; H75.patch(att, d.date, { done }); h75Celebrate(att, d.date, before); h75Refresh(); },
  h75Water(d) { const att = H75.current(); if (!att) return; const r = H75.day(att, d.date); const before = H75.progress(att, d.date).complete; H75.patch(att, d.date, { water: Math.max(0, Math.round(((r.water || 0) + Number(d.ml) / 1000) * 1000) / 1000) }); h75Celebrate(att, d.date, before); h75Refresh(); },
  h75Pages(d) { const att = H75.current(); if (!att) return; const r = H75.day(att, d.date); const before = H75.progress(att, d.date).complete; H75.patch(att, d.date, { pages: Math.max(0, (r.pages || 0) + Number(d.n)) }); h75Celebrate(att, d.date, before); h75Refresh(); },
  h75Photo(d) { const att = H75.current(); if (!att) return; pickImage(dataUrl => { const r = H75.day(att, d.date); const before = H75.progress(att, d.date).complete; if (r.photoId) Store.remove('media', r.photoId, { silent: true }); const m = Store.put('media', { ownerCol: 'hard75days', ownerId: r.id, kind: 'image', dataUrl }); H75.patch(att, d.date, { photoId: m.id }); h75Celebrate(att, d.date, before); h75Refresh(); }, 1100); },
  h75Gym(d) { const att = H75.current(); if (!att) return; const r = H75.day(att, d.date); const before = H75.progress(att, d.date).complete; H75.patch(att, d.date, { done: Object.assign({}, r.done, { [d.task]: true }), notes: Object.assign({}, r.notes, { [d.task]: d.name }) }); h75Celebrate(att, d.date, before); h75Refresh(); },
  h75Open(d) { h75OpenDay(d.date); },
  async h75Restart() { const ok = await confirmDialog({ title: 'Restart from day 1?', text: 'This attempt is saved under "Past attempts" and a new day 1 starts today.', confirmLabel: 'Restart' }); if (!ok) return; const c = H75.cfg(); c.attempts.forEach(a => { if (a.status === 'active') { a.status = 'restarted'; a.end = D.today(); } }); c.attempts.push({ id: uid(), start: D.today(), status: 'active' }); H75.save(c); UI.set('hard75', 'today'); toast('New day 1. Again, stronger.'); },
  async h75Template(d) { const t = H75_TEMPLATES[d.k]; if (!await confirmDialog({ title: `Use “${t.label}”?`, text: 'It replaces your current list from today on. Days you’ve already done stay as they were.', confirmLabel: 'Use this list', danger: false })) return; H75.useTemplate(d.k); toast('List changed'); },
  h75Soft() { const c = H75.cfg(); c.strict = false; H75.save(c); toast('No more restart reminders — change it in Setup any time'); },
  async h75Stop() { const ok = await confirmDialog({ title: 'Stop this attempt?', text: 'It moves to "Past attempts". Nothing is deleted.', confirmLabel: 'Stop' }); if (!ok) return; const c = H75.cfg(); c.attempts.forEach(a => { if (a.status === 'active') { a.status = 'stopped'; a.end = D.today(); } }); H75.save(c); },
  h75TaskAdd(d) { const c = H75.cfg(); const names = { check: 'New item', workout: 'Workout', water: 'Drink water', pages: 'Read', photo: 'Progress photo' }; const t = { id: uid(), group: d.gid || c.groups[0].id, kind: d.kind, label: names[d.kind] || 'New item' }; if (H75.current()) t.from = D.today(); if (d.kind === 'water') t.target = 3.8; if (d.kind === 'pages') t.target = 10; c.tasks.push(t); H75.save(c); setTimeout(() => { const el = $(`[data-tid="${t.id}"] [data-h75task="label"]`); if (el) { el.focus(); el.select(); } }, 60); },
  h75TaskDel(d) { const c = H75.cfg(); const today = D.today(); const t = c.tasks.find(x => x.id === d.tid); if (!t) return; const keepHistory = H75.current() && (!t.from || t.from < today); const before = JSON.parse(JSON.stringify(c.tasks)); if (keepHistory) t.until = today; else c.tasks = c.tasks.filter(x => x.id !== d.tid); H75.save(c); toast(`Removed "${t.label}"`, { undo: () => { const k = H75.cfg(); k.tasks = before; H75.save(k); } }); },
  h75TaskMenu(d, el) {
    const c = H75.cfg(); const t = c.tasks.find(x => x.id === d.tid); if (!t) return;
    openMenu(el, [{ label: 'Move up', icon: 'up', act: () => Actions.h75TaskMove({ tid: t.id, n: -1 }) }, { label: 'Move down', icon: 'down', act: () => Actions.h75TaskMove({ tid: t.id, n: 1 }) }]
      .concat(c.groups.filter(g => g.id !== t.group).map(g => ({ label: `Move to ${g.name}`, icon: 'arrow', act: () => { const k = H75.cfg(); const x = k.tasks.find(y => y.id === t.id); x.group = g.id; k.tasks = k.tasks.filter(y => y.id !== t.id).concat(x); H75.save(k); toast(`Moved to ${g.name}`); } })))
      .concat([{ label: 'Remove', icon: 'trash', danger: true, act: () => Actions.h75TaskDel({ tid: t.id }) }]));
  },
  h75TaskMove(d) { const c = H75.cfg(); const t = c.tasks.find(x => x.id === d.tid); if (!t) return; const sib = H75.editable().filter(x => x.group === t.group); const j = sib.indexOf(sib.find(x => x.id === t.id)) + Number(d.n); if (j < 0 || j >= sib.length) return; const a = c.tasks.indexOf(t), b = c.tasks.findIndex(x => x.id === sib[j].id); [c.tasks[a], c.tasks[b]] = [c.tasks[b], c.tasks[a]]; H75.save(c); },
  h75GroupAdd() { const c = H75.cfg(); const g = { id: uid(), name: 'New section', time: '' }; c.groups.push(g); H75.save(c); setTimeout(() => { const el = $(`[data-gid="${g.id}"] .h-gname`); if (el) { el.focus(); el.select(); } }, 60); },
  h75GroupMove(d) { const c = H75.cfg(); const i = c.groups.findIndex(g => g.id === d.gid); const j = i + Number(d.n); if (i < 0 || j < 0 || j >= c.groups.length) return; [c.groups[i], c.groups[j]] = [c.groups[j], c.groups[i]]; H75.save(c); },
  async h75GroupDel(d) {
    const c = H75.cfg(); if (c.groups.length < 2) return; const g = c.groups.find(x => x.id === d.gid); const n = H75.editable().filter(t => t.group === d.gid).length;
    if (n && !await confirmDialog({ title: `Delete "${g.name}"?`, text: `Its ${plural(n, 'item')} will be removed from today on. Days already done stay done.`, confirmLabel: 'Delete' })) return;
    const k = H75.cfg(); const today = D.today(); const target = k.groups.find(x => x.id !== d.gid).id; const out = [];
    k.tasks.forEach(t => {
      if (t.group !== d.gid) { out.push(t); return; }
      const past = t.until && t.until <= today; const history = H75.current() && (!t.from || t.from < today);
      if (past || history) out.push(Object.assign({}, t, { group: target, until: past ? t.until : today })); // kept only so finished days still add up
    });
    k.tasks = out; k.groups = k.groups.filter(x => x.id !== d.gid); H75.save(k);
  },
});
function h75Celebrate(att, date, before) { const p = H75.progress(att, date); if (!before && p.complete) { const n = H75.dayNo(att, date); const L = H75.cfg().length; toast(n >= L ? '75 Hard — finished. Incredible.' : `Day ${n} complete! ${L - n} to go`); if (n >= L) { const c = H75.cfg(); const a = c.attempts.find(x => x.id === att.id); if (a) { a.status = 'finished'; a.end = date; H75.save(c); } } document.body.classList.remove('h-confetti'); void document.body.offsetWidth; document.body.classList.add('h-confetti'); setTimeout(() => document.body.classList.remove('h-confetti'), 1600); } }
/* typing in notes, targets and settings saves quietly */
document.addEventListener('change', e => {
  const n = e.target.closest('[data-h75note]'); if (n) { const att = H75.current(); if (!att) return; const k = n.dataset.h75note; const r = H75.day(att, n.dataset.date); if (k === 'day') H75.patch(att, n.dataset.date, { note: n.value }); else if (k === 'book') H75.patch(att, n.dataset.date, { book: n.value }); else H75.patch(att, n.dataset.date, { notes: Object.assign({}, r.notes, { [k]: n.value }) }); return; }
  const t = e.target.closest('[data-h75task]'); if (t) { const c = H75.cfg(); const task = c.tasks.find(x => x.id === t.closest('[data-tid]').dataset.tid); if (!task) return; const k = t.dataset.h75task; if (k === 'group') { task.group = t.value; } else if (k === 'target') { const v = parseFloat(t.value); if (v > 0) task.target = v; else t.value = task.target; } else task[k] = t.value.trim(); H75.save(c); return; }
  const gi = e.target.closest('[data-h75group]'); if (gi) { const c = H75.cfg(); const g = c.groups.find(x => x.id === gi.closest('[data-gid]').dataset.gid); if (!g) return; g[gi.dataset.h75group] = gi.dataset.h75group === 'name' ? (gi.value.trim() || g.name) : gi.value; H75.save(c); return; }
  const s = e.target.closest('[data-h75set]'); if (s) { const c = H75.cfg(); const k = s.dataset.h75set; if (k === 'strict') c.strict = s.checked; if (k === 'length') { const v = parseInt(s.value, 10); if (v >= 1 && v <= 365) c.length = v; } if (k === 'start' && s.value) { const a = c.attempts.find(x => x.status === 'active'); if (a) a.start = s.value; } H75.save(c); return; }
  const cmp = e.target.closest('[data-h75cmp]'); if (cmp) { UI.set(cmp.dataset.h75cmp, cmp.value); bump(); }
});

registerPage({
  id: 'hard75', title: '75 Hard', icon: 'flame',
  render() {
    const att = H75.current(); const tab = att ? (UI.get('hard75') || 'today') : (UI.get('hard75') === 'setup' ? 'setup' : 'start');
    const n = att ? Math.max(0, Math.min(H75.dayNo(att, D.today()), H75.cfg().length)) : 0;
    const head = `<div class="page-head"><div><h1>75 Hard</h1><p>${att ? `Day ${n} of ${H75.cfg().length} · started ${esc(D.fmt(att.start, 'long'))}` : 'Seventy-five days of the same daily promises to yourself.'}</p></div></div>`;
    const tabs = att ? tabsHtml('hard75', [{ id: 'today', label: 'Today' }, { id: 'journey', label: 'Journey' }, { id: 'photos', label: 'Photos' }, { id: 'setup', label: 'Setup' }], tab) : (tab === 'setup' ? tabsHtml('hard75', [{ id: 'start', label: 'Start' }, { id: 'setup', label: 'Setup' }], tab) : '');
    const body = !att ? (tab === 'setup' ? h75Setup() : h75Start()) : tab === 'journey' ? h75Journey(att) : tab === 'photos' ? h75Photos(att) : tab === 'setup' ? h75Setup() : h75Today(att);
    return head + tabs + body;
  },
});
QuickCapture.register({ label: '75 Hard', icon: 'flame', desc: "Tick off today's tasks", module: 'hard75', act: () => { App.go('hard75'); UI.set('hard75', 'today'); } });
