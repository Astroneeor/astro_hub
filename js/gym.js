/* ===== gym.js ===== */
/* Gym & Movement — your plan by day, today's workout logged right on the page, automatic progressive
   overload (double progression), strength and body-weight charts. Weights are stored in kg and shown
   in kg or lb. Nothing here is a prescription: every number is yours to change. */
'use strict';

const WORKOUT_TYPES = ['Strength', 'Soccer', 'Badminton', 'Cardio', 'Mobility', 'Stretching', 'Rest'];
const LB = 0.45359237;
const Units = {
  u() { return Settings.get().gymUnit === 'lb' ? 'lb' : 'kg'; },
  toD(kg) { if (kg == null || kg === '' || isNaN(kg)) return ''; const v = this.u() === 'lb' ? kg / LB : kg; return Math.round(v * 2) / 2; },
  fromD(x) { if (x === '' || x == null) return null; const v = Number(String(x).replace(',', '.')); if (isNaN(v)) return null; return this.u() === 'lb' ? v * LB : v; },
  fmt(kg) { const v = this.toD(kg); return v === '' ? 'bodyweight' : `${v} ${this.u()}`; },
  step() { return this.u() === 'lb' ? 5 : 2.5; },
  stepKg() { return this.u() === 'lb' ? 5 * LB : 2.5; },
};
/* Starting points only: every day, exercise and number can be changed. [name, sets, rep min, rep max, bigger jumps?] */
/* exercise kinds: lifts (weight × reps), timed (holds, carries, planks), cardio (stairmaster, treadmill, bike…) */
const EX_KINDS = [{ value: 'weights', label: 'Weights & reps' }, { value: 'time', label: 'Timed' }, { value: 'cardio', label: 'Cardio' }];
const Secs = {
  parse(v) { v = String(v ?? '').trim().toLowerCase(); if (!v) return ''; let m = v.match(/^(\d+):(\d{1,2})$/); if (m) return (+m[1]) * 60 + (+m[2]); m = v.match(/^(?:(\d+(?:\.\d+)?)\s*m(?:in)?)?\s*(?:(\d+)\s*s(?:ec)?)?$/); if (m && (m[1] || m[2])) return Math.round((+m[1] || 0) * 60 + (+m[2] || 0)); const n = parseFloat(v); return isNaN(n) ? '' : Math.round(n); },
  fmt(n) { n = Number(n) || 0; if (!n) return ''; return n >= 60 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : `${n}s`; },
  input(n) { n = Number(n) || 0; return n ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : ''; },
};
const Dist = { u() { return Units.u() === 'lb' ? 'mi' : 'km'; } };
/* Instagram / TikTok / YouTube links play right inside the hub */
const Embed = {
  of(url) {
    let u; try { u = new URL(url); } catch (e) { return null; } const h = u.hostname.replace(/^www\.|^m\./, '');
    let m;
    if (/instagram\.com$/.test(h) && (m = u.pathname.match(/^\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]+)/))) return { src: `https://www.instagram.com/${m[1] === 'reels' ? 'reel' : m[1]}/${m[2]}/embed/`, tall: true, site: 'Instagram' };
    if (/tiktok\.com$/.test(h) && (m = u.pathname.match(/\/video\/(\d+)/))) return { src: `https://www.tiktok.com/embed/v2/${m[1]}`, tall: true, site: 'TikTok' };
    if (/tiktok\.com$/.test(h)) return { site: 'TikTok' };
    if (h === 'youtu.be' && (m = u.pathname.match(/^\/([\w-]{6,})/))) return { src: `https://www.youtube.com/embed/${m[1]}`, site: 'YouTube' };
    if (/youtube\.com$/.test(h)) { const id = u.searchParams.get('v') || ((u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/) || [])[1]); if (id) return { src: `https://www.youtube.com/embed/${id}`, tall: /\/shorts\//.test(u.pathname), site: 'YouTube' }; }
    return { site: h };
  },
  site(url) { const e = Embed.of(url); return e ? e.site : 'link'; },
};
const GYM_PRESETS = {
  ten: { label: 'My 10-day split', days: [
    ['Upper Back + Triceps + Forearms', []], ['Functional Leg Day', []], ['Chest + Biceps + Shoulders', []], ['Abs + Functional + Forearms', []], ['SARMS', []],
    ['Legs', []], ['Functional Cardio + Rest', []], ['Lats + Triceps + Forearms', []], ['Abs + Cardio', []], ['Chest + Biceps + Shoulders', []]] },
  ppl: { label: 'Push / Pull / Legs', days: [
    ['Push', [['Bench press', 3, 6, 10], ['Overhead press', 3, 8, 12], ['Incline dumbbell press', 3, 8, 12], ['Lateral raise', 3, 12, 15], ['Triceps pushdown', 3, 10, 15]]],
    ['Pull', [['Deadlift', 3, 5, 8, 1], ['Pull-up', 3, 6, 10], ['Barbell row', 3, 8, 12], ['Face pull', 3, 12, 15], ['Biceps curl', 3, 10, 15]]],
    ['Legs', [['Squat', 3, 6, 10, 1], ['Romanian deadlift', 3, 8, 12, 1], ['Leg press', 3, 10, 15, 1], ['Leg curl', 3, 10, 15], ['Calf raise', 3, 12, 20]]]] },
  ul: { label: 'Upper / Lower', days: [
    ['Upper', [['Bench press', 3, 6, 10], ['Barbell row', 3, 8, 12], ['Overhead press', 3, 8, 12], ['Pull-up', 3, 6, 10], ['Biceps curl', 2, 10, 15]]],
    ['Lower', [['Squat', 3, 6, 10, 1], ['Romanian deadlift', 3, 8, 12, 1], ['Leg press', 3, 10, 15, 1], ['Calf raise', 3, 12, 20]]]] },
  fb: { label: 'Full body', days: [
    ['Full body', [['Squat', 3, 6, 10, 1], ['Bench press', 3, 6, 10], ['Barbell row', 3, 8, 12], ['Overhead press', 2, 8, 12], ['Hanging leg raise', 3, 8, 15]]]] },
};
/* Turn pasted lines ("Day 1 | Upper Back + Triceps", "• Legs", "3. Abs") into day names */
function parseDayLines(text) { return String(text || '').split(/\n+/).map(l => l.replace(/^[\s•▸▶►\-*–—]+/, '').replace(/^(day\s*)?\d+\s*[|:.)\-–—]\s*/i, '').replace(/^day\s*\d+\s*$/i, '').trim()).filter(Boolean); }
const presetDay = ([name, exs]) => ({ id: uid(), name, exercises: (exs || []).map(([n, sets, lo, hi, big]) => ({ id: uid(), name: n, sets, repMin: lo, repMax: hi, inc: big ? Units.stepKg() * 2 : Units.stepKg(), start: null })) });
const e1rm = (w, r) => (w > 0 && r > 0) ? w * (1 + Math.min(r, 12) / 30) : 0;
const Gym = {
  plan() { const p = Store.single('gymPlan'); return { days: Array.isArray(p.days) ? p.days : [], notes: p.notes || '', perWeek: p.perWeek || null, pointer: p.pointer || null }; },
  savePlan(plan, quiet) { Store.setSingle('gymPlan', { days: plan.days, notes: plan.notes, perWeek: plan.perWeek || null, pointer: plan.pointer || null }, quiet ? { silent: true } : undefined); if (quiet) { Sync.schedule(); SaveStatus.saving(); } },
  /* Your plan is a rotation: Day 1, Day 2 … Day N, then back to Day 1. "Up next" is the day after the last one you did. */
  dayNo(day) { return Gym.plan().days.findIndex(d => d.id === (day && day.id)) + 1; },
  dayLabel(day) { const n = Gym.dayNo(day); return n ? `Day ${n}` : ''; },
  next(today = D.today()) {
    const pl = Gym.plan(); const days = pl.days; if (!days.length) return { day: null, doneToday: null };
    const last = Gym.sessions().find(w => w.dayId && days.some(d => d.id === w.dayId));
    const doneToday = last && last.date === today ? days.find(d => d.id === last.dayId) : null;
    const lastAt = last ? (last.finishedAt || last.updatedAt || 0) : 0;
    if (pl.pointer && days.some(d => d.id === pl.pointer.dayId) && pl.pointer.at > lastAt) return { day: days.find(d => d.id === pl.pointer.dayId), doneToday, chosen: true };
    if (!last) return { day: days[0], doneToday };
    return { day: days[(days.findIndex(d => d.id === last.dayId) + 1) % days.length], doneToday };
  },
  upcoming(n) { // one rotation day per calendar day, starting today (or tomorrow if today's is done)
    const days = Gym.plan().days; if (!days.length) return []; const t = D.today(); const nx = Gym.next(t); const i = days.findIndex(d => d.id === nx.day.id); const start = nx.doneToday ? D.add(t, 1) : t;
    return Array.from({ length: n }, (_, k) => ({ date: D.add(start, k), day: days[(i + k) % days.length] }));
  },
  dayFor(date) { const u = Gym.upcoming(14).find(x => x.date === date); return u ? [u.day] : []; },
  perWeek() { const p = Gym.plan(); return p.perWeek || Math.min(6, p.days.length) || 3; },
  sessions() { return Store.all('workouts').filter(w => w.status !== 'active').sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.finishedAt || b.updatedAt || 0) - (a.finishedAt || a.updatedAt || 0)); },
  active() { return Store.all('workouts').filter(w => w.status === 'active').sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0))[0] || null; },
  dayFor(date) { const dow = D.dow(date); return Gym.plan().days.filter(d => (d.weekdays || []).includes(dow)); },
  key(name) { return String(name || '').trim().toLowerCase(); },
  kindOf(x) { if (x && x.kind) return x.kind; const name = typeof x === 'string' ? x : x && x.name; const px = Gym.plan().days.flatMap(d => d.exercises || []).find(p => Gym.key(p.name) === Gym.key(name)); if (px && px.kind) return px.kind; const sets = x && x.sets && Array.isArray(x.sets) ? x.sets : []; if (sets.some(t => Number(t.secs) > 0)) return 'time'; if (sets.some(t => Number(t.mins) > 0 || Number(t.dist) > 0)) return 'cardio'; return 'weights'; },
  planEx(e) { const all = Gym.plan().days.flatMap(d => d.exercises || []); return (e.exId && all.find(p => p.id === e.exId)) || all.find(p => Gym.key(p.name) === Gym.key(e.name)) || null; },
  linkOf(e) { if (e.link) return e.link; const px = Gym.planEx(e); return px && px.link || ''; },
  hasData(t) { return Number(t.reps) > 0 || Number(t.secs) > 0 || Number(t.mins) > 0 || Number(t.dist) > 0 || Number(t.cal) > 0; },
  doneSets(ex) { return (ex.sets || []).filter(t => (t.done || t.done == null) && Gym.hasData(t)); },
  history(name, excludeId) { const k = Gym.key(name); const out = []; Gym.sessions().forEach(w => { if (w.id === excludeId) return; const ex = (w.exercises || []).find(e => Gym.key(e.name) === k); if (ex) { const sets = Gym.doneSets(ex).map(t => ({ reps: Number(t.reps) || 0, weight: t.weight === '' || t.weight == null ? 0 : Number(t.weight), secs: Number(t.secs) || 0, mins: Number(t.mins) || 0, dist: Number(t.dist) || 0, cal: Number(t.cal) || 0, note: t.note || '' })); if (sets.length) out.push({ date: w.date, sets, wid: w.id, dayId: w.dayId, kind: ex.kind || Gym.kindOf(ex) }); } }); return out; },
  top(h) { const w = Math.max(0, ...h.sets.map(t => t.weight)); const atW = h.sets.filter(t => t.weight === w); return { w, reps: Math.max(0, ...atW.map(t => t.reps)), e1: Math.max(0, ...h.sets.map(t => e1rm(t.weight, t.reps))), secs: Math.max(0, ...h.sets.map(t => t.secs || 0)), wsecs: Math.max(0, ...atW.map(t => t.secs || 0)), mins: h.sets.reduce((n, t) => n + (t.mins || 0), 0), dist: Math.round(h.sets.reduce((n, t) => n + (t.dist || 0), 0) * 100) / 100, cal: h.sets.reduce((n, t) => n + (t.cal || 0), 0) }; },
  /* a single number to compare two sessions by, per kind */
  score(h, kind) { const t = Gym.top(h); if (kind === 'time') return t.w * 10000 + t.wsecs; if (kind === 'cardio') return t.dist ? t.dist * 1000 + t.mins : t.mins; return t.e1; },
  exerciseNames() { const s = new Set(); Gym.plan().days.forEach(d => (d.exercises || []).forEach(e => e.name && s.add(e.name.trim()))); Store.all('workouts').forEach(w => (w.exercises || []).forEach(e => e.name && s.add(e.name.trim()))); return Array.from(s).sort((a, b) => a.localeCompare(b)); },
  setsText(sets, kind) {
    if (kind === 'cardio') return (sets || []).map(t => [t.mins ? `${t.mins} min` : '', t.dist ? `${t.dist} ${Dist.u()}` : '', t.cal ? `${t.cal} cal` : '', t.note || ''].filter(Boolean).join(' · ')).join(' + ');
    if (kind === 'time') return (sets || []).map(t => `${t.weight > 0 ? Units.toD(t.weight) + '×' : ''}${Secs.fmt(t.secs) || '—'}`).join(', ');
    return (sets || []).map(t => `${t.weight > 0 ? Units.toD(t.weight) : 'bw'}×${t.reps}`).join(', ');
  },
  topText(h, kind) { const t = Gym.top(h); if (kind === 'cardio') return [t.mins ? `${t.mins} min` : '', t.dist ? `${t.dist} ${Dist.u()}` : ''].filter(Boolean).join(' · ') || '—'; if (kind === 'time') return `${t.w > 0 ? Units.toD(t.w) + ' ' + Units.u() + ' × ' : ''}${Secs.fmt(t.wsecs || t.secs)}`; return `${t.w > 0 ? Units.toD(t.w) + ' ' + Units.u() : 'bw'} × ${t.reps}`; },
  /* build a session exercise from a plan exercise, with today's targets */
  makeEx(px, wid) {
    const kind = px.kind || 'weights'; const sg = Gym.suggest(px, wid); const base = { exId: px.id, name: px.name, kind, link: px.link || '', target: { sets: sg.sets, repMin: px.repMin, repMax: px.repMax, weight: sg.weight, reps: sg.reps, secs: sg.secs, mins: sg.mins, kind: sg.kind, why: sg.why } };
    if (kind === 'cardio') return Object.assign(base, { sets: [{ mins: sg.mins || '', dist: '', cal: '', note: px.detail || '', done: false }] });
    if (kind === 'time') return Object.assign(base, { sets: Array.from({ length: sg.sets }, () => ({ weight: sg.weight == null ? '' : sg.weight, secs: sg.secs || '', done: false })) });
    return Object.assign(base, { sets: Array.from({ length: sg.sets }, () => ({ weight: sg.weight == null ? '' : sg.weight, reps: sg.reps, done: false })) });
  },
  /* double progression: hit the top of the rep range on every set -> add weight; otherwise add reps */
  suggest(px, excludeId) {
    const kind = px.kind || 'weights';
    if (kind === 'time') { const sets = Math.max(1, px.sets || 3); const last = Gym.history(px.name, excludeId)[0]; if (!last) return { sets, weight: px.start != null && px.start !== '' ? px.start : null, secs: px.secs || '', kind: 'start', why: px.secs ? `Aim for ${Secs.fmt(px.secs)} per set` : 'First time — time each set' }; const t = Gym.top(last); const goal = px.secs || 0; const hit = goal && last.sets.length >= sets && last.sets.every(x => x.secs >= goal); return hit && t.w > 0 ? { sets, weight: t.w + (px.inc > 0 ? px.inc : Units.stepKg()), secs: goal, kind: 'up', why: `You held ${Secs.fmt(goal)} on every set at ${Units.fmt(t.w)}. Go a little heavier today.` } : { sets, weight: t.w > 0 ? t.w : null, secs: Math.max(goal, t.wsecs || t.secs), kind: 'reps', why: `Last time ${Gym.topText(last, 'time')} — try to beat it.` }; }
    if (kind === 'cardio') { const last = Gym.history(px.name, excludeId)[0]; if (!last) return { sets: 1, mins: px.mins || '', kind: 'start', why: px.detail ? px.detail : (px.mins ? `${px.mins} minutes` : 'Log your time, distance or level') }; const t = Gym.top(last); const ln = last.sets.map(x => x.note).filter(Boolean)[0]; return { sets: 1, mins: px.mins || t.mins || '', kind: 'reps', why: `Last time: ${Gym.topText(last, 'cardio')}${ln ? ' · ' + ln : ''}` }; }
    const sets = Math.max(1, px.sets || 3), lo = Math.max(1, px.repMin || 8), hi = Math.max(lo, px.repMax || lo), inc = px.inc > 0 ? px.inc : Units.stepKg();
    const hist = Gym.history(px.name, excludeId); const last = hist[0];
    const roundKg = kg => Units.fromD(Math.round(Units.toD(kg) / Units.step()) * Units.step());
    if (!last) return { weight: px.start != null && px.start !== '' ? px.start : null, reps: lo, sets, kind: 'start', why: px.start ? 'Starting weight from your plan' : `First time: choose a weight you can lift for ${lo}–${hi} clean reps` };
    const topW = Math.max(...last.sets.map(s => s.weight));
    if (!(topW > 0)) { const minR = Math.min(...last.sets.map(s => s.reps)); if (last.sets.length >= sets && last.sets.every(s => s.reps >= hi)) return { weight: null, reps: hi, sets, kind: 'up', why: `You reached ${hi} reps on every set. Add weight or a harder variation.` }; const t = Math.min(hi, minR + 1); return { weight: null, reps: t, sets, kind: 'reps', why: `Aim for ${t} reps per set (last time ${last.sets.map(s => s.reps).join(', ')})` }; }
    const atTop = last.sets.filter(s => s.weight >= topW - 0.01);
    if (atTop.length >= sets && atTop.slice(0, sets).every(s => s.reps >= hi)) return { weight: topW + inc, reps: lo, sets, kind: 'up', why: `You hit ${hi} reps on every set at ${Units.fmt(topW)}. Up ${Units.toD(inc)} ${Units.u()} today.` };
    const prev = hist[1];
    if (prev) { const pTop = Math.max(...prev.sets.map(s => s.weight)); const tough = h => Math.min(...h.sets.filter(s => s.weight >= topW - 0.01).map(s => s.reps)) < lo; if (Math.abs(pTop - topW) < 0.01 && tough(last) && tough(prev)) return { weight: roundKg(topW * 0.9), reps: lo, sets, kind: 'down', why: `Two sessions in a row under ${lo} reps at ${Units.fmt(topW)}. Try about 10% lighter and build back up.` }; }
    const minR = Math.min(...atTop.map(s => s.reps)); const t = Math.min(hi, Math.max(lo, minR + 1));
    return { weight: topW, reps: t, sets, kind: 'reps', why: `Same weight, aim for ${t} reps per set (last time ${atTop.map(s => s.reps).join(', ')})` };
  },
};
Schemas.measurements = {
  label: 'Body log', titleKey: 'note', titleOptional: true,
  defaults: () => ({ date: D.today() }),
  fields: () => [{ key: 'note', label: 'Note', placeholder: 'Optional note' }, { key: 'date', label: 'Date', type: 'date', required: true }, { key: 'weightD', label: `Body weight (${Units.u()})`, type: 'number', step: 0.1 }, { key: 'waist', label: 'Waist (cm)', type: 'number', step: 0.5, more: true }, { key: 'recovery', label: 'Recovery notes', type: 'textarea', rows: 2, placeholder: 'Sleep, soreness, energy…' }],
  loadValues: m => ({ weightD: m.weight != null ? Math.round((Units.u() === 'lb' ? m.weight / LB : m.weight) * 10) / 10 : '' }),
  beforeSave(m) { m.weight = m.weightD == null || m.weightD === '' ? null : (Units.u() === 'lb' ? Number(m.weightD) * LB : Number(m.weightD)); delete m.weightD; },
};
Schemas.workouts = { label: 'Workout', titleKey: 'type', fields: () => [], customOpen: w => openWorkoutEditor(w || {}), menu(w) { return [{ label: 'Edit this workout', icon: 'edit', act: () => openWorkoutEditor(w) }, { label: 'Repeat it today', icon: 'copy', act: () => Actions.gymRepeat({ id: w.id }) }]; } };
Schemas.workoutTemplates = { label: 'Template', titleKey: 'name', fields: () => [{ key: 'name', label: 'Template name', required: true }] };

/* ---------- starting / finishing a session ---------- */
function newSession(day, opts = {}) {
  const exercises = (day ? day.exercises || [] : []).filter(x => x.name).map(px => Gym.makeEx(px));
  return Store.put('workouts', { date: opts.date || D.today(), type: 'Strength', status: 'active', dayId: day ? day.id : null, dayName: day ? day.name : (opts.name || 'Workout'), exercises, startedAt: Date.now(), notes: '' });
}
Object.assign(Actions, {
  gymStart(d) { const cur = Gym.active(); if (cur) { toast('Finish or discard the workout in progress first'); UI.set('gym', 'today'); bump(); return; } const day = Gym.plan().days.find(x => x.id === d.day) || null; newSession(day, { name: d.name }); UI.set('gym', 'today'); if (App.route !== 'gym') App.go('gym'); else bump(); setTimeout(() => { const f = $('.ws .set:not(.done) .set-ok'); if (f) f.scrollIntoView({ block: 'center' }); }, 60); },
  gymRepeat(d) { const w = Store.get('workouts', d.id); if (!w) return; if (Gym.active()) { toast('Finish the workout in progress first'); return; } const day = { id: w.dayId, name: w.dayName || w.type, exercises: (w.exercises || []).map(e => { const px = (Gym.plan().days.flatMap(x => x.exercises || [])).find(p => Gym.key(p.name) === Gym.key(e.name)); return px || { id: uid(), name: e.name, sets: Math.max(1, (e.sets || []).length), repMin: 8, repMax: 12 }; }) }; newSession(day); UI.set('gym', 'today'); App.go('gym'); },
  gymFinish() {
    const w = Gym.active(); if (!w) return; const ex = (w.exercises || []).map(e => Object.assign({}, e, { sets: (e.sets || []).filter(s => s.done) })).filter(e => e.sets.length);
    if (!ex.length) { toast('Tick at least one set first, or discard the workout'); return; }
    let prs = 0; ex.forEach(e => { if ((e.kind || 'weights') !== 'weights') return; const hist = Gym.history(e.name, w.id); const best = hist.length ? Math.max(...hist.map(h => Gym.top(h).e1)) : 0; const now = Math.max(...e.sets.map(s => e1rm(Number(s.weight) || 0, Number(s.reps) || 0))); if (hist.length && now > best + 0.01) prs++; });
    const mins = Math.max(1, Math.round((Date.now() - (w.startedAt || Date.now())) / 60000));
    Store.put('workouts', Object.assign({}, w, { status: 'done', exercises: ex, finishedAt: Date.now(), duration: w.duration || (mins < 300 ? mins : null) }));
    toast(prs ? `Workout saved · ${plural(prs, 'new best', 'new bests')}` : 'Workout saved');
  },
  async gymDiscard() { const w = Gym.active(); if (!w) return; const ok = await confirmDialog({ title: 'Discard this workout?', text: 'The sets you logged in this session will be removed.', confirmLabel: 'Discard' }); if (!ok) return; Store.remove('workouts', w.id); toast('Workout discarded', { undo: () => Store.put('workouts', w) }); },
  gymAddSet(d) { const w = Gym.active(); if (!w) return; const ex = w.exercises[+d.ex]; if (!ex) return; const last = ex.sets[ex.sets.length - 1] || { weight: ex.target && ex.target.weight != null ? ex.target.weight : '', reps: (ex.target && ex.target.reps) || 8 }; ex.sets.push(ex.kind === 'cardio' ? { mins: '', dist: '', cal: '', note: last.note || '', done: false } : ex.kind === 'time' ? { weight: last.weight, secs: last.secs, done: false } : { weight: last.weight, reps: last.reps, done: false }); Store.put('workouts', w); },
  gymDelSet(d) { const w = Gym.active(); if (!w) return; const ex = w.exercises[+d.ex]; if (!ex) return; ex.sets.splice(+d.set, 1); if (!ex.sets.length) w.exercises.splice(+d.ex, 1); Store.put('workouts', w); },
  gymExMenu(d, el) { const w = Gym.active(); if (!w) return; const i = +d.ex; openMenu(el, [{ label: 'Move up', icon: 'up', act: () => { if (i > 0) { const t = w.exercises[i - 1]; w.exercises[i - 1] = w.exercises[i]; w.exercises[i] = t; Store.put('workouts', w); } } }, { label: 'Move down', icon: 'down', act: () => { if (i < w.exercises.length - 1) { const t = w.exercises[i + 1]; w.exercises[i + 1] = w.exercises[i]; w.exercises[i] = t; Store.put('workouts', w); } } }, { hr: true }, { label: 'Remove exercise', icon: 'trash', danger: true, act: () => { const removed = w.exercises.splice(i, 1)[0]; Store.put('workouts', w); toast('Exercise removed', { undo: () => { const w2 = Gym.active(); if (w2) { w2.exercises.splice(i, 0, removed); Store.put('workouts', w2); } } }); } }]); },
  gymAddEx(d, el) {
    const inp = el.tagName === 'INPUT' ? el : $('#gymAddEx'); const name = (inp && inp.value || '').trim(); if (!name) return; const w = Gym.active(); if (!w) return;
    const px = Gym.plan().days.flatMap(x => x.exercises || []).find(p => Gym.key(p.name) === Gym.key(name)) || { id: uid(), name, sets: 3, repMin: 8, repMax: 12, kind: Gym.kindOf(name) };
    w.exercises.push(Object.assign(Gym.makeEx(px, w.id), { name: px.name || name }));
    Store.put('workouts', w); setTimeout(() => { const n = $('#gymAddEx'); if (n) n.focus(); }, 50);
  },
  gymUnit(d) { Settings.set({ gymUnit: d.u }); toast(`Showing weights in ${d.u}`); },
  gymQuickType(d) { UI.set('gymQuick', d.type); bump(); },
  gymQuickSave() {
    const type = UI.get('gymQuick'); if (!type) return; const mins = Number(($('#gqMin') || {}).value) || null; const note = (($('#gqNote') || {}).value || '').trim(); const date = ($('#gqDate') || {}).value || D.today();
    const r = Store.put('workouts', { date, type, status: 'done', duration: mins, notes: note, exercises: [], finishedAt: Date.now() }); UI.set('gymQuick', null); toast(`${type} logged`, { undo: () => Store.remove('workouts', r.id) });
  },
  gymLogPast() { openWorkoutEditor({ date: D.add(D.today(), -1), type: 'Strength', exercises: [{ name: '', sets: [{ weight: '', reps: '' }] }] }); },
  gymBody() { const v = ($('#bwIn') || {}).value; const kg = Units.fromD(v); if (!(kg > 0)) { toast('Enter your weight first'); return; } const date = ($('#bwDate') || {}).value || D.today(); const existing = Store.all('measurements').find(m => m.date === date && m.weight != null); if (existing) Store.patch('measurements', existing.id, { weight: kg }); else Store.put('measurements', { date, weight: kg }); toast('Body weight saved'); },
  gymPick(d) { UI.set('gymEx', d.name); bump(); },
  gymMetric(d) { UI.set('gymMetric', d.m); bump(); },
  // plan editing
  async gpPreset(d) {
    const preset = GYM_PRESETS[d.k]; if (!preset) return; const p = Gym.plan(); const own = p.days.filter(x => !x.demo);
    if (own.length && !(await confirmDialog({ title: `Use "${preset.label}"?`, text: `This replaces your current ${plural(own.length, 'day')} with ${plural(preset.days.length, 'day')}. Your workout history and progress charts stay.`, confirmLabel: 'Replace my days' }))) return;
    const old = p.days; p.days = preset.days.map(presetDay); p.pointer = null; Gym.savePlan(p);
    toast(`${preset.label} set — rename, reorder or add exercises any time`, { undo: () => { const q = Gym.plan(); q.days = old; Gym.savePlan(q); } });
  },
  gpPaste() {
    const ta = $('#gpPaste'); const names = parseDayLines(ta && ta.value); if (!names.length) { toast('Paste one day per line first'); return; }
    const p = Gym.plan(); p.days = p.days.filter(x => !x.demo).concat(names.map(n => presetDay([n, []]))); Gym.savePlan(p); toast(`${plural(names.length, 'day')} added`);
  },
  gpJump(d) { // scroll the whole day card into view (below the top bar) and highlight it briefly
    const el = document.getElementById('gpd_' + d.day); if (!el) return;
    const bar = $('.topbar'); const top = el.getBoundingClientRect().top + window.scrollY - ((bar && bar.offsetHeight) || 56) - 12;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  },
  gpMoveDay(d) { const p = Gym.plan(); const i = p.days.findIndex(x => x.id === d.day); const j = i + Number(d.n); if (i < 0 || j < 0 || j >= p.days.length) return; const t = p.days[i]; p.days[i] = p.days[j]; p.days[j] = t; Gym.savePlan(p); },
  gpNext(d) { const p = Gym.plan(); if (!p.days.some(x => x.id === d.day)) return; p.pointer = { dayId: d.day, at: Date.now() }; Gym.savePlan(p); toast(`${Gym.dayLabel({ id: d.day })} is up next`); },
  gymSkip() { const p = Gym.plan(); const nx = Gym.next(); if (!nx.day) return; const i = p.days.findIndex(x => x.id === nx.day.id); const to = p.days[(i + 1) % p.days.length]; p.pointer = { dayId: to.id, at: Date.now() }; Gym.savePlan(p); toast(`Skipped — ${Gym.dayLabel(to)} is up next`, { undo: () => { const q = Gym.plan(); q.pointer = null; Gym.savePlan(q); } }); },
  gymWatch(d) { const url = d.url || ''; if (!url) return; const em = Embed.of(url) || {}; if (!em.src) { window.open(url, '_blank', 'noopener'); return; }
    Modal.open({ title: d.name || em.site, size: em.tall ? '' : 'wide', html: `<div class="emb ${em.tall ? 'tall' : ''}"><iframe src="${esc(em.src)}" title="${esc(d.name || em.site)}" allow="autoplay; encrypted-media; picture-in-picture; clipboard-write" allowfullscreen loading="lazy"></iframe></div>`, foot: `<a class="btn ghost" href="${esc(url)}" target="_blank" rel="noopener">${icon('arrow')} Open in ${esc(em.site)}</a><button class="btn primary" type="button" data-close>Close</button>` }); },
  gpLink(d) {
    const p = Gym.plan(); const day = p.days.find(x => x.id === d.day); const x = day && (day.exercises || []).find(e => e.id === d.ex); if (!x) return;
    formModal({ title: x.name ? `Link for ${x.name}` : 'Exercise link', submitLabel: 'Save', fields: [{ key: 'link', label: 'Instagram, TikTok or YouTube link (or any web page)', type: 'url', placeholder: 'https://www.instagram.com/reel/…', help: 'It plays right here in the Life Hub — tap ▶ next to the exercise.' }], values: { link: x.link || '' },
      onSave: v => { const q = Gym.plan(); const dd = q.days.find(y => y.id === d.day); const xx = dd && dd.exercises.find(e => e.id === d.ex); if (!xx) return; const pl = v.link ? Space.parseLink(v.link) : null; xx.link = pl ? pl.url : ''; Gym.savePlan(q); toast(xx.link ? 'Link saved' : 'Link removed'); } });
  },
  gymMarkDone(d) { const day = Gym.plan().days.find(x => x.id === d.day); if (!day) return; const w = Store.put('workouts', { date: D.today(), type: day.name, status: 'done', dayId: day.id, dayName: day.name, exercises: [], startedAt: Date.now(), finishedAt: Date.now(), notes: '' }); toast(`${Gym.dayLabel(day)} done`, { undo: () => Store.remove('workouts', w.id) }); },
  gpPerWeek(d, el) { const p = Gym.plan(); const v = parseInt(el.value, 10); p.perWeek = v > 0 && v <= 14 ? v : null; Gym.savePlan(p, true); },
  gpAddDay() { const p = Gym.plan(); p.days.push({ id: uid(), name: '', exercises: [{ id: uid(), name: '', sets: 3, repMin: 8, repMax: 12, inc: Units.stepKg(), start: null }] }); Gym.savePlan(p); setTimeout(() => { const ins = $$('.gp-day .gp-name'); if (ins.length) ins[ins.length - 1].select(); }, 60); },
  gpDelDay(d) { const p = Gym.plan(); const i = p.days.findIndex(x => x.id === d.day); if (i < 0) return; const removed = p.days.splice(i, 1)[0]; Gym.savePlan(p); toast(`${removed.name || 'Day'} removed`, { undo: () => { const q = Gym.plan(); q.days.splice(i, 0, removed); Gym.savePlan(q); } }); },
  gpDupDay(d) { const p = Gym.plan(); const i = p.days.findIndex(x => x.id === d.day); if (i < 0) return; const c = JSON.parse(JSON.stringify(p.days[i])); c.id = uid(); c.demo = false; (c.exercises || []).forEach(e => { e.id = uid(); }); p.days.splice(i + 1, 0, c); Gym.savePlan(p); },
  gpAddEx(d) { const p = Gym.plan(); const day = p.days.find(x => x.id === d.day); if (!day) return; day.exercises = day.exercises || []; day.exercises.push({ id: uid(), name: '', sets: 3, repMin: 8, repMax: 12, inc: Units.stepKg(), start: null }); Gym.savePlan(p); setTimeout(() => { const ins = $$(`.gp-day[data-day="${d.day}"] .gp-exname`); if (ins.length) ins[ins.length - 1].focus(); }, 60); },
  gpExMove(d) { const p = Gym.plan(); const day = p.days.find(x => x.id === d.day); if (!day) return; const i = day.exercises.findIndex(e => e.id === d.ex); const j = i + Number(d.n); if (i < 0 || j < 0 || j >= day.exercises.length) return; const t = day.exercises[i]; day.exercises[i] = day.exercises[j]; day.exercises[j] = t; Gym.savePlan(p); },
  gpExDel(d) { const p = Gym.plan(); const day = p.days.find(x => x.id === d.day); if (!day) return; const i = day.exercises.findIndex(e => e.id === d.ex); if (i < 0) return; const removed = day.exercises.splice(i, 1)[0]; Gym.savePlan(p); toast('Exercise removed', { undo: () => { const q = Gym.plan(); const dd = q.days.find(x => x.id === d.day); if (dd) { dd.exercises.splice(i, 0, removed); Gym.savePlan(q); } } }); },
});

/* ---------- inline session logger ---------- */
/* did this set beat the same set last time? more weight, or same weight and more reps */
function cmpSet(s, pv, kind) {
  if (kind === 'time') { const w = Number(s.weight) || 0, t = Number(s.secs) || 0; if (w > pv.weight || (w === pv.weight && t > pv.secs)) return 'up'; if (w < pv.weight || (w === pv.weight && t < pv.secs)) return 'down'; return 'same'; }
  const w = Number(s.weight) || 0, r = Number(s.reps) || 0; if (w > pv.weight || (w === pv.weight && r > pv.reps)) return 'up'; if (w < pv.weight || (w === pv.weight && r < pv.reps)) return 'down'; return 'same'; }
function setRows(w, e, i, last) {
  const u = Units.u(); const kind = e.kind || 'weights'; const okBtn = (s, k) => `<button type="button" class="set-ok" aria-pressed="${!!s.done}" aria-label="${kind === 'cardio' ? 'Done' : `Set ${k + 1} done`}">${icon('check')}</button>`;
  const delBtn = k => `<button type="button" class="set-del" data-act="gymDelSet" data-ex="${i}" data-set="${k}" aria-label="Remove">${icon('x')}</button>`;
  if (kind === 'cardio') return `<div class="sets cardio">${e.sets.map((s, k) => `<div class="set cset ${s.done ? 'done' : ''}" data-set="${k}">
      <label class="cf"><span>Minutes</span><input class="input num" type="text" inputmode="decimal" data-f="mins" value="${esc(s.mins ?? '')}" aria-label="${esc(e.name)} minutes"></label>
      <label class="cf"><span>Distance (${Dist.u()})</span><input class="input num" type="text" inputmode="decimal" data-f="dist" value="${esc(s.dist ?? '')}" aria-label="${esc(e.name)} distance"></label>
      <label class="cf"><span>Calories</span><input class="input num" type="text" inputmode="numeric" data-f="cal" value="${esc(s.cal ?? '')}" aria-label="${esc(e.name)} calories"></label>
      <label class="cf grow"><span>Level / speed / incline</span><input class="input" type="text" data-f="note" value="${esc(s.note || '')}" placeholder="e.g. Level 8 · incline 12" aria-label="${esc(e.name)} details"></label>
      ${okBtn(s, k)}${e.sets.length > 1 ? delBtn(k) : ''}</div>`).join('')}</div>`;
  if (kind === 'time') return `<div class="sets timed"><div class="set set-h tiny faint"><span>Set</span><span>Last time</span><span>${u}</span><span></span><span>Time</span><span></span></div>
      ${e.sets.map((s, k) => `<div class="set ${s.done ? 'done' : ''}" data-set="${k}"><span class="sn">${k + 1}</span>${(() => { const pv = last && last.sets[k]; if (!pv) return '<span class="prev faint">—</span>'; const beat = s.done ? cmpSet(s, pv, 'time') : ''; return `<button type="button" class="prev ${beat}" data-prevw="${pv.weight}" data-prevs="${pv.secs}" title="Last time: tap to use these numbers">${esc((pv.weight > 0 ? Units.toD(pv.weight) + '×' : '') + (Secs.fmt(pv.secs) || '—'))}${beat === 'up' ? ' ' + icon('trend') : ''}</button>`; })()}<input class="input num" type="text" inputmode="decimal" data-f="weight" value="${s.weight === '' || s.weight == null ? '' : Units.toD(Number(s.weight))}" placeholder="—" aria-label="${esc(e.name)} set ${k + 1} weight (optional)"><span class="x">×</span><span class="tm"><input class="input num" type="text" inputmode="numeric" data-f="secs" value="${esc(Secs.input(s.secs))}" placeholder="0:45" aria-label="${esc(e.name)} set ${k + 1} time"><button type="button" class="sw" data-sw title="Stopwatch" aria-label="Start stopwatch">${icon('clock')}</button></span>${okBtn(s, k)}${delBtn(k)}</div>`).join('')}</div>`;
  return null;
}
function sessionHtml(w) {
  const total = w.exercises.reduce((a, e) => a + e.sets.length, 0), done = w.exercises.reduce((a, e) => a + e.sets.filter(s => s.done).length, 0);
  const names = Gym.exerciseNames(); const u = Units.u();
  return `<section class="card ws" data-wid="${w.id}">
    <div class="ws-head"><div class="grow"><div class="eyebrow">In progress · ${esc(D.rel(w.date))}</div><h2>${esc(w.dayName || 'Workout')}</h2></div>${Charts.ring(total ? done / total : 0, { size: 56, inner: `${done}/${total}`, label: 'Sets done', cls: 'ws-ring' })}</div>
    ${w.exercises.length ? '' : `<p class="muted small">Add the first exercise below.</p>`}
    ${(() => { const prevDay = w.dayId ? Gym.sessions().find(x => x.id !== w.id && x.dayId === w.dayId) : null; const pd = w.dayId ? Gym.plan().days.find(d => d.id === w.dayId) : null; return prevDay ? `<div class="ws-prev">${icon('clock')}<span>Last ${esc(pd ? Gym.dayLabel(pd) : 'time')}: <b>${esc(D.fmt(prevDay.date, 'long'))}</b>${(() => { const n = Math.round((Date.parse(D.today()) - Date.parse(prevDay.date)) / 864e5); return n === 0 ? ' (earlier today)' : n === 1 ? ' (yesterday)' : ` (${n} days ago)`; })()}. Your sets from then are beside each row — beat them.</span></div>` : ''; })()}
    <div class="ex-grid">${w.exercises.map((e, i) => { const hist = Gym.history(e.name, w.id); const last = (w.dayId && hist.find(h => h.dayId === w.dayId)) || hist[0]; const tg = e.target || {}; const kind = e.kind || 'weights'; const trend = hist.slice(0, 10).reverse().map(h => Gym.score(h, kind)); const lnk = Gym.linkOf(e); const kindCls = { up: 'up', down: 'down', reps: 'reps', start: 'start' }[tg.kind] || 'reps';
      return `<div class="ex-card" data-ex="${i}">
        <div class="ex-top"><div class="grow" style="min-width:0"><div class="ex-name">${esc(e.name)}</div><div class="tiny faint">${kind === 'weights' && tg.repMin ? `${tg.sets || e.sets.length} × ${tg.repMin}${tg.repMax && tg.repMax !== tg.repMin ? '–' + tg.repMax : ''}` : kind === 'time' ? `${e.sets.length} × ${Secs.fmt(tg.secs) || 'timed'}` : 'Cardio'}${last ? ` · last ${esc(D.rel(last.date).toLowerCase())}: ${esc(Gym.setsText(last.sets, kind))}` : ' · first time'}</div></div>${lnk ? `<button class="btn sm ex-watch" type="button" data-act="gymWatch" data-url="${esc(lnk)}" data-name="${esc(e.name)}" title="Watch the demo">${icon('play')} ${esc(Embed.site(lnk) === 'Instagram' || Embed.site(lnk) === 'TikTok' || Embed.site(lnk) === 'YouTube' ? 'Watch' : 'Open')}</button>` : ''}${trend.length > 1 ? `<div class="ex-spark" title="${kind === 'weights' ? 'Estimated 1-rep max' : kind === 'time' ? 'Longest hold' : 'Distance / time'}, recent sessions">${Charts.spark(trend)}</div>` : ''}<button class="btn icon ghost sm" type="button" data-act="gymExMenu" data-ex="${i}" aria-label="Exercise options">${icon('more')}</button></div>
        ${tg.why ? `<div class="ex-why ${kindCls}">${tg.kind === 'up' ? icon('trend') : tg.kind === 'down' ? icon('down') : icon('target')}<span>${esc(tg.why)}</span></div>` : ''}
        ${setRows(w, e, i, last) || `<div class="sets"><div class="set set-h tiny faint"><span>Set</span><span>Last time</span><span>${u}</span><span></span><span>Reps</span><span></span></div>
          ${e.sets.map((s, k) => `<div class="set ${s.done ? 'done' : ''}" data-set="${k}"><span class="sn">${k + 1}</span>${(() => { const pv = last && last.sets[k]; if (!pv) return '<span class="prev faint">—</span>'; const beat = s.done ? cmpSet(s, pv) : ''; return `<button type="button" class="prev ${beat}" data-prevw="${pv.weight}" data-prevr="${pv.reps}" title="Last time: tap to use these numbers">${esc(pv.weight > 0 ? Units.toD(pv.weight) : 'bw')}×${pv.reps}${beat === 'up' ? ' ' + icon('trend') : ''}</button>`; })()}<input class="input num" type="text" inputmode="decimal" id="w_${w.id}_${i}_${k}" data-f="weight" value="${s.weight === '' || s.weight == null ? '' : Units.toD(Number(s.weight))}" placeholder="${u}" aria-label="${esc(e.name)} set ${k + 1} weight (leave empty for bodyweight)"><span class="x">×</span><input class="input num" type="text" inputmode="numeric" id="r_${w.id}_${i}_${k}" data-f="reps" value="${esc(s.reps ?? '')}" aria-label="${esc(e.name)} set ${k + 1} reps"><button type="button" class="set-ok" aria-pressed="${!!s.done}" aria-label="Set ${k + 1} done">${icon('check')}</button><button type="button" class="set-del" data-act="gymDelSet" data-ex="${i}" data-set="${k}" aria-label="Remove set ${k + 1}">${icon('x')}</button></div>`).join('')}
        </div>`}
        ${(e.kind || 'weights') === 'cardio' ? '' : `<button class="btn ghost sm" type="button" data-act="gymAddSet" data-ex="${i}">${icon('plus')} Add set</button>`}
      </div>`; }).join('')}</div>
    <div class="quickadd"><input class="input" id="gymAddEx" list="gymExNames" placeholder="Add an exercise…" data-enter="gymAddEx" autocomplete="off"><button class="btn" type="button" data-act="gymAddEx">${icon('plus')}</button></div>
    <datalist id="gymExNames">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <details class="more-details" data-ukey="ws-notes" ${openAttr('ws-notes', false)}><summary>${icon('chevron')} Notes & effort</summary><div class="stack-s"><textarea class="textarea autogrow" rows="2" id="wsNotes" data-bind="workouts|${w.id}|notes" placeholder="How did it feel?">${esc(w.notes || '')}</textarea><div class="row-nw small"><span class="muted">Effort</span><select class="select sm" style="width:auto" data-bind="workouts|${w.id}|effort" aria-label="Effort">${optList([{ value: '', label: '—' }].concat([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => ({ value: n, label: n + ' / 10' }))), w.effort || '')}</select></div></div></details>
    <div class="ws-foot"><button class="btn ghost" type="button" data-act="gymDiscard">Discard</button><button class="btn primary big" type="button" data-act="gymFinish">${icon('check')} Finish workout</button></div>
  </section>`;
}
function readField(s, inp) {
  const f = inp.dataset.f, v = inp.value;
  if (f === 'weight') { const kg = Units.fromD(v); s.weight = kg == null ? '' : kg; }
  else if (f === 'reps') s.reps = v === '' ? '' : Math.max(0, parseInt(v, 10) || 0);
  else if (f === 'secs') s.secs = Secs.parse(v);
  else if (f === 'note') s.note = v.trim();
  else if (f === 'mins' || f === 'dist' || f === 'cal') { const n = parseFloat(String(v).replace(',', '.')); s[f] = v === '' || isNaN(n) ? '' : n; }
}
const Stopwatch = { t: null, el: null, start: 0,
  toggle(btn) { const inp = btn.parentElement.querySelector('input'); if (Stopwatch.el === inp) { Stopwatch.stop(); return; } Stopwatch.stop(); Stopwatch.el = inp; Stopwatch.btn = btn; Stopwatch.start = Date.now(); btn.classList.add('on'); Stopwatch.t = setInterval(() => { const n = Math.floor((Date.now() - Stopwatch.start) / 1000); if (!inp.isConnected) { Stopwatch.stop(); return; } inp.value = Secs.input(n) || '0:00'; }, 250); },
  stop() { if (!Stopwatch.el) return; clearInterval(Stopwatch.t); const inp = Stopwatch.el; inp.value = Secs.input(Math.floor((Date.now() - Stopwatch.start) / 1000)); if (Stopwatch.btn) Stopwatch.btn.classList.remove('on'); Stopwatch.el = null; inp.dispatchEvent(new Event('input', { bubbles: true })); if (navigator.vibrate) try { navigator.vibrate(30); } catch (x) {} },
};
function wireSession(root) {
  const ws = $('.ws', root); if (!ws) return;
  const save = debounce(() => { const w = Gym.active(); if (w) { Store.put('workouts', w, { silent: true }); Sync.schedule(); SaveStatus.saving(); } }, 400);
  ws.addEventListener('input', e => {
    const inp = e.target.closest('.set input'); if (!inp) return; const w = Gym.active(); if (!w) return;
    const i = +inp.closest('.ex-card').dataset.ex, k = +inp.closest('.set').dataset.set; const s = w.exercises[i] && w.exercises[i].sets[k]; if (!s) return;
    readField(s, inp);
    save();
  });
  ws.addEventListener('click', e => {
    const sw = e.target.closest('[data-sw]'); if (sw) { Stopwatch.toggle(sw); return; }
    const pvs = e.target.closest('.prev[data-prevs]');
    if (pvs) { const row = pvs.closest('.set'); const wIn = $('[data-f="weight"]', row), tIn = $('[data-f="secs"]', row); wIn.value = Number(pvs.dataset.prevw) > 0 ? Units.toD(Number(pvs.dataset.prevw)) : ''; tIn.value = Secs.input(pvs.dataset.prevs); wIn.dispatchEvent(new Event('input', { bubbles: true })); tIn.dispatchEvent(new Event('input', { bubbles: true })); return; }
    const pv = e.target.closest('.prev[data-prevr]');
    if (pv) { const row = pv.closest('.set'); const wIn = $('[data-f="weight"]', row), rIn = $('[data-f="reps"]', row); wIn.value = Number(pv.dataset.prevw) > 0 ? Units.toD(Number(pv.dataset.prevw)) : ''; rIn.value = pv.dataset.prevr; wIn.dispatchEvent(new Event('input', { bubbles: true })); rIn.dispatchEvent(new Event('input', { bubbles: true })); rIn.focus(); return; }
    const ok = e.target.closest('.set-ok'); if (!ok) return; const w = Gym.active(); if (!w) return;
    const card = ok.closest('.ex-card'), row = ok.closest('.set'); const i = +card.dataset.ex, k = +row.dataset.set; const s = w.exercises[i].sets[k];
    const kind = w.exercises[i].kind || 'weights'; if (Stopwatch.el && row.contains(Stopwatch.el)) Stopwatch.stop();
    $$('[data-f]', row).forEach(inp => readField(s, inp));
    if (!s.done && !Gym.hasData(s)) { const f = $(kind === 'cardio' ? '[data-f="mins"]' : kind === 'time' ? '[data-f="secs"]' : '[data-f="reps"]', row); if (f) f.focus(); toast(kind === 'cardio' ? 'Enter your minutes or distance' : kind === 'time' ? 'Enter how long (e.g. 0:45) — or tap the clock' : 'Enter the reps you did'); return; }
    s.done = !s.done; row.classList.toggle('done', s.done); { const pvb = $('.prev[data-prevr], .prev[data-prevs]', row); if (pvb) { pvb.classList.remove('up', 'down', 'same'); if (s.done) pvb.classList.add(cmpSet(s, { weight: +pvb.dataset.prevw, reps: +pvb.dataset.prevr || 0, secs: +pvb.dataset.prevs || 0 }, kind)); } } ok.setAttribute('aria-pressed', String(s.done));
    // carry the numbers forward to the next untouched set
    if (s.done && kind !== 'cardio') { const nx = w.exercises[i].sets[k + 1]; const nrow = row.nextElementSibling; if (nx && !nx.done && nx.weight === '' && s.weight !== '') { nx.weight = s.weight; if (nrow) $('[data-f="weight"]', nrow).value = Units.toD(s.weight); } if (kind === 'time' && nx && !nx.done && !nx.secs && s.secs) { nx.secs = s.secs; if (nrow) $('[data-f="secs"]', nrow).value = Secs.input(s.secs); } }
    Store.put('workouts', w, { silent: true }); Sync.schedule(); SaveStatus.saving();
    const total = w.exercises.reduce((a, x) => a + x.sets.length, 0), done = w.exercises.reduce((a, x) => a + x.sets.filter(y => y.done).length, 0);
    const ring = $('.ws-ring', ws); if (ring) { ring.style.setProperty('--p', total ? done / total : 0); const sp = $('span', ring); if (sp) sp.textContent = `${done}/${total}`; }
    if (s.done && navigator.vibrate) try { navigator.vibrate(12); } catch (x) {}
  });
}

/* ---------- pages ---------- */
function dayTitle(day) { return `<span class="dnum">${esc(Gym.dayLabel(day))}</span> ${esc(day.name || 'Untitled day')}`; }
function todayTab() {
  const today = D.today(); const active = Gym.active(); const plan = Gym.plan(); const nx = Gym.next(today); const ws = D.weekStart(today);
  const ahead = Gym.upcoming(7); const N = plan.days.length;
  const weekStrip = `<div class="gym-week">${D.range(ws, D.add(ws, 6)).map(d => { const done = Store.all('workouts').filter(w => w.date === d && w.status === 'done'); const up = ahead.find(x => x.date === d); return `<div class="gw ${d === today ? 'today' : ''} ${done.length ? 'did' : ''}"><b>${DAYS[D.dow(d)].slice(0, 3)}</b><span class="gw-dot" aria-hidden="true">${done.length ? icon('check') : ''}</span><span class="tiny ${done.length ? '' : 'faint'}">${esc(done.length ? done.map(w => { const pd = plan.days.find(x => x.id === w.dayId); return pd ? Gym.dayLabel(pd) : (w.dayName || w.type); }).join(', ') : up && d >= today ? Gym.dayLabel(up.day) : '—')}</span></div>`; }).join('')}</div>`;
  if (active) return `<div class="stack-l">${sessionHtml(active)}${weekStrip}</div>`;
  const quick = UI.get('gymQuick');
  let start;
  if (!N) start = `<div class="card start-card"><div class="eyebrow">Your plan</div><h2>Set up your days</h2><p class="muted small">List your days once (Day 1, Day 2…). The Life Hub then tells you which one is up next and suggests your weights.</p><button class="btn primary" type="button" data-act="tab" data-scope="gym" data-tab="plan">${icon('edit')} Build my plan</button></div>`;
  else {
    const day = nx.day; const exs = (day.exercises || []).filter(x => x.name);
    const rows = exs.map(px => { const sg = Gym.suggest(px); const kind = px.kind || 'weights'; const watch = px.link ? `<button class="btn icon ghost sm" type="button" data-act="gymWatch" data-url="${esc(px.link)}" data-name="${esc(px.name)}" aria-label="Watch ${esc(px.name)}" title="Watch the demo">${icon('play')}</button>` : '';
      const plan = kind === 'cardio' ? (px.detail || (px.mins ? `${px.mins} min` : 'cardio')) : kind === 'time' ? `${px.sets || 3} × ${Secs.fmt(px.secs) || 'timed'}` : `${px.sets || 3} × ${px.repMin || 8}${px.repMax && px.repMax !== px.repMin ? '–' + px.repMax : ''}`;
      const sug = kind === 'cardio' ? (sg.mins ? `${sg.mins} min` : '') : kind === 'time' ? `${sg.weight > 0 ? Units.toD(sg.weight) + ' ' + Units.u() + ' × ' : ''}${Secs.fmt(sg.secs) || '—'}` : `${sg.weight != null && sg.weight !== '' ? Units.toD(sg.weight) + ' ' + Units.u() : 'bw'} × ${sg.reps}`;
      return `<div class="pv-row"><span class="grow">${esc(px.name)}</span>${watch}<span class="tiny faint">${esc(plan)}</span>${sug ? `<span class="sugg ${sg.kind}">${esc(sug)}${sg.kind === 'up' ? ' ' + icon('trend') : ''}</span>` : ''}</div>`; }).join('');
    start = `<div class="card start-card">
      ${nx.doneToday ? `<div class="notice ok small">${icon('check')} Done today: ${dayTitle(nx.doneToday)}</div>` : ''}
      <div class="row-nw between"><div><div class="eyebrow">${nx.doneToday ? 'Next time' : 'Up next'} · ${Gym.dayNo(day)} of ${N}</div><h2>${esc(day.name || 'Untitled day')}</h2></div>${demoTag(day)}</div>
      ${exs.length ? `<div class="pv">${rows}</div>` : `<p class="muted small">No exercises on this day yet. Add them in Plan, or just mark it done.</p>`}
      <div class="row">${exs.length ? `<button class="btn primary big grow" type="button" data-act="gymStart" data-day="${day.id}">${icon('play')} Start ${esc(Gym.dayLabel(day))}</button>` : `<button class="btn primary big grow" type="button" data-act="gymMarkDone" data-day="${day.id}">${icon('check')} Mark ${esc(Gym.dayLabel(day))} done</button><button class="btn" type="button" data-act="gymStart" data-day="${day.id}">${icon('play')} Log exercises</button>`}<button class="btn ghost" type="button" data-act="gymSkip" title="Move on to the following day without logging this one">Skip</button></div>
      <details class="disclose small" data-ukey="gymPick" ${openAttr('gymPick', false)}><summary>Do a different day</summary><div class="daypick">${plan.days.map(dd => `<button type="button" class="daychip ${dd.id === day.id ? 'cur' : ''}" data-act="gymStart" data-day="${dd.id}"><b>${esc(Gym.dayLabel(dd))}</b><span>${esc(dd.name || 'Untitled')}</span></button>`).join('')}<button type="button" class="daychip" data-act="gymStart" data-name="Workout"><b>${icon('plus')}</b><span>Empty workout</span></button></div></details>
      ${exs.length ? '<p class="tiny faint">Weights are suggested from your last session. Change any number while you lift.</p>' : ''}
    </div>`;
  }
  const quickForm = `<div class="card"><div class="card-head"><h3>Log other movement</h3></div><div class="chips">${['Soccer', 'Badminton', 'Cardio', 'Mobility', 'Stretching'].map(t => `<button class="chipbtn" type="button" aria-pressed="${quick === t}" data-act="gymQuickType" data-type="${t}">${esc(t)}</button>`).join('')}</div>${quick ? `<div class="row mt"><input class="input sm" type="number" inputmode="numeric" id="gqMin" placeholder="Minutes" style="width:110px" aria-label="Minutes"><input class="input sm" type="date" id="gqDate" value="${today}" style="width:auto" aria-label="Date"><input class="input sm grow" id="gqNote" placeholder="Note (optional)" aria-label="Note"><button class="btn primary sm" type="button" data-act="gymQuickSave">Save ${esc(quick.toLowerCase())}</button></div>` : ''}</div>`;
  const recent = Gym.sessions().slice(0, 3);
  return `<div class="stack-l"><div class="grid grid-2"><div class="stack">${start}</div><div class="stack">${quickForm}<div class="card"><div class="card-head"><h3>Recent</h3><button class="btn ghost sm" type="button" data-act="tab" data-scope="gym" data-tab="history">All</button></div>${recent.length ? `<div class="list">${recent.map(w => { const pd = plan.days.find(x => x.id === w.dayId); return `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="workouts" data-id="${w.id}">${pd ? `<span class="dnum">${esc(Gym.dayLabel(pd))}</span> ` : ''}${esc(w.dayName || w.type)}</div><div class="meta">${esc(D.rel(w.date))}${w.duration ? ` · ${w.duration} min` : ''}${w.exercises && w.exercises.length ? ` · ${plural(w.exercises.length, 'exercise')}` : ''}</div></div>${w.exercises && w.exercises.length ? `<button class="btn sm" type="button" data-act="gymRepeat" data-id="${w.id}">Repeat</button>` : ''}</div>`; }).join('')}</div>` : '<p class="muted small">Nothing logged yet.</p>'}<button class="btn ghost sm mt" type="button" data-act="gymLogPast">${icon('plus')} Log a past workout</button></div></div></div>${weekStrip}</div>`;
}
function planTab() {
  const p = Gym.plan(); const u = Units.u(); const names = Gym.exerciseNames(); const nxId = (Gym.next().day || {}).id;
  return `<div class="stack-l">
    <div class="notice info small"><b>Exercise types.</b> Pick Weights & reps, Timed (farmer’s walk, planks, hangs) or Cardio (stairmaster, treadmill, bike) from the dropdown. Tap 🔗 to add an Instagram, TikTok or YouTube demo — ▶ plays it right here.<br><b>How suggestions work.</b> Give each exercise a rep range. When you reach the top of the range on every set, the next session adds your “increase”. Otherwise it keeps the weight and aims for one more rep. Two tough sessions in a row suggest going about 10% lighter.</div>
    <div class="card stack-s"><div class="row-nw between"><div><h3>Your rotation</h3><p class="small muted">Do the days in order, then start again from Day 1. Missed a day? The next one waits for you — no weekdays to fall behind on.</p></div><label class="row-nw small muted" style="white-space:nowrap">Aim for <input class="input sm num" style="width:56px" type="text" inputmode="numeric" id="gpPer" data-gp="perWeek" value="${esc(p.perWeek || '')}" placeholder="${Gym.perWeek()}" aria-label="Sessions per week"> a week</label></div>
      ${p.days.length ? `<ol class="rot">${p.days.map((d, k) => `<li class="${nxId === d.id ? 'next' : ''}"><button type="button" class="rot-go" data-act="gpJump" data-day="${d.id}"><b>Day ${k + 1}</b> ${esc(d.name || 'Untitled')}</button>${nxId === d.id ? '<span class="pill accent">Up next</span>' : ''}</li>`).join('')}</ol>` : ''}
    </div>
    ${p.days.length ? p.days.map((day, k) => `<section class="card gp-day" data-day="${day.id}" id="gpd_${day.id}">
      <div class="gp-head"><span class="dnum big">Day ${k + 1}</span><input class="input inline display gp-name" id="gpn_${day.id}" data-gp="day|${day.id}|name" value="${esc(day.name || '')}" placeholder="What's this day? e.g. Upper Back + Triceps" aria-label="Day ${k + 1} name">${demoTag(day)}<button class="btn icon ghost sm" type="button" data-act="gpMoveDay" data-day="${day.id}" data-n="-1" aria-label="Move day up" ${k === 0 ? 'disabled' : ''}>${icon('up')}</button><button class="btn icon ghost sm" type="button" data-act="gpMoveDay" data-day="${day.id}" data-n="1" aria-label="Move day down" style="transform:rotate(180deg)" ${k === p.days.length - 1 ? 'disabled' : ''}>${icon('up')}</button><button class="btn icon ghost sm" type="button" data-act="gpDupDay" data-day="${day.id}" aria-label="Duplicate day">${icon('copy')}</button><button class="btn icon ghost sm" type="button" data-act="gpDelDay" data-day="${day.id}" aria-label="Delete day">${icon('trash')}</button></div>
      <div class="row-nw"><button class="btn sm" type="button" data-act="gymStart" data-day="${day.id}">${icon('play')} Start now</button>${nxId === day.id ? '<span class="small muted">Up next</span>' : `<button class="btn ghost sm" type="button" data-act="gpNext" data-day="${day.id}">Make this next</button>`}</div>
      <div class="gp-table">${(day.exercises || []).length ? '' : '<p class="small muted">No exercises yet. Add lifts, timed moves (farmer’s walk, planks) or cardio (stairmaster, treadmill) — or leave it empty for rest days.</p>'}
      ${(day.exercises || []).map((x, k) => { const kind = x.kind || 'weights'; const f = (fld, val, lab, w, mode) => `<label class="gpf"><input class="input sm num" style="width:${w || 52}px" type="text" inputmode="${mode || 'numeric'}" data-gp="ex|${day.id}|${x.id}|${fld}" value="${esc(val)}" aria-label="${esc(lab)}" placeholder="${mode === 'time' ? '0:45' : '—'}">${lab ? `<span>${esc(lab)}</span>` : ''}</label>`;
        const fields = kind === 'cardio'
          ? `${f('mins', x.mins ?? '', 'min', 52)}<label class="gpf grow"><input class="input sm" type="text" data-gp="ex|${day.id}|${x.id}|detail" value="${esc(x.detail || '')}" placeholder="Level, speed, incline… (optional)" aria-label="Cardio details"></label>`
          : kind === 'time'
          ? `${f('sets', x.sets ?? 3, 'sets')}<span class="gpx">×</span>${f('secs', Secs.input(x.secs), 'each', 60, 'time')}<label class="gpf"><input class="input sm num" style="width:56px" type="text" inputmode="decimal" data-gp="ex|${day.id}|${x.id}|start" value="${esc(x.start != null && x.start !== '' ? Units.toD(x.start) : '')}" placeholder="—" aria-label="Weight (optional)"><span>${u}</span></label>`
          : `${f('sets', x.sets ?? 3, 'sets')}<span class="gpx">×</span><label class="gpf"><input class="input sm num" style="width:44px" type="text" inputmode="numeric" data-gp="ex|${day.id}|${x.id}|repMin" value="${esc(x.repMin ?? 8)}" aria-label="Lowest reps"><span>–</span><input class="input sm num" style="width:44px" type="text" inputmode="numeric" data-gp="ex|${day.id}|${x.id}|repMax" value="${esc(x.repMax ?? 12)}" aria-label="Highest reps"><span>reps</span></label><label class="gpf" title="How much to add when you hit the top of the range"><span>+</span><input class="input sm num" style="width:52px" type="text" inputmode="decimal" data-gp="ex|${day.id}|${x.id}|inc" value="${esc(x.inc ? Units.toD(x.inc) : Units.step())}" aria-label="Weight increase"><span>${u}</span></label><label class="gpf" title="Starting weight (optional)"><span>start</span><input class="input sm num" style="width:56px" type="text" inputmode="decimal" data-gp="ex|${day.id}|${x.id}|start" value="${esc(x.start != null && x.start !== '' ? Units.toD(x.start) : '')}" placeholder="—" aria-label="Starting weight"><span>${u}</span></label>`;
        return `<div class="gp-row k-${kind}" data-ex="${x.id}"><div class="gp-top"><input class="input sm gp-exname" list="gpNames" id="gpx_${x.id}" data-gp="ex|${day.id}|${x.id}|name" value="${esc(x.name || '')}" placeholder="Exercise — or paste an Instagram/TikTok link" aria-label="Exercise name"><select class="select sm gp-kind" data-gp="ex|${day.id}|${x.id}|kind" aria-label="Type of exercise">${optList(EX_KINDS, kind)}</select>
          <span class="gp-acts">${x.link ? `<button class="btn icon sm gp-watch" type="button" data-act="gymWatch" data-url="${esc(x.link)}" data-name="${esc(x.name || '')}" aria-label="Watch the demo" title="Watch: ${esc(Embed.site(x.link))}">${icon('play')}</button>` : ''}<button class="btn icon ghost sm ${x.link ? 'has' : ''}" type="button" data-act="gpLink" data-day="${day.id}" data-ex="${x.id}" aria-label="${x.link ? 'Change link' : 'Add a video or link'}" title="${x.link ? 'Change link' : 'Add an Instagram / TikTok / YouTube link'}">${icon('link')}</button><button class="btn icon ghost sm" type="button" data-act="gpExMove" data-day="${day.id}" data-ex="${x.id}" data-n="-1" aria-label="Move up" ${k === 0 ? 'disabled' : ''}>${icon('up')}</button><button class="btn icon ghost sm" type="button" data-act="gpExDel" data-day="${day.id}" data-ex="${x.id}" aria-label="Remove exercise">${icon('x')}</button></span></div>
          <div class="gp-fields">${fields}</div></div>`; }).join('')}
      </div>
      <button class="btn ghost sm gp-addex" type="button" data-act="gpAddEx" data-day="${day.id}">${icon('plus')} Add exercise</button>
    </section>`).join('') : ''}
    <datalist id="gpNames">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <div class="row"><button class="btn primary" type="button" data-act="gpAddDay">${icon('plus')} Add a day</button></div>
    <details class="card disclose" data-ukey="gpMore" ${openAttr('gpMore', !p.days.filter(d => !d.demo).length)}><summary>Paste a list of days, or start from a template</summary>
      <div class="stack-s mt"><label class="small muted" for="gpPaste">Paste one day per line (straight from Notes or Notion works — "Day 1 |" is removed for you)</label><textarea class="textarea" id="gpPaste" rows="4" placeholder="Day 1 | Upper Back + Triceps + Forearms&#10;Day 2 | Functional Leg Day&#10;Day 3 | Chest + Biceps + Shoulders"></textarea><div class="row"><button class="btn" type="button" data-act="gpPaste">${icon('plus')} Add these days</button></div></div>
      <div class="preset-row mt">${Object.entries(GYM_PRESETS).map(([k, v]) => `<button type="button" class="preset" data-act="gpPreset" data-k="${k}"><b>${esc(v.label)}</b><small>${v.days.slice(0, 4).map((x, i) => `Day ${i + 1} · ${esc(x[0])}`).join('<br>')}${v.days.length > 4 ? `<br>+ ${v.days.length - 4} more` : ''}</small></button>`).join('')}</div>
    </details>
    <div class="card stack-s"><h3>Program notes</h3><textarea class="textarea autogrow" rows="3" id="gpNotes" data-gp="notes" placeholder="Anything about your program: focus, deloads, warm-ups…">${esc(p.notes || Store.single('program').text || '')}</textarea></div>
  </div>`;
}
function progressTab() {
  const names = Gym.exerciseNames().filter(n => Gym.history(n).length); const sel = names.includes(UI.get('gymEx')) ? UI.get('gymEx') : names[0]; const u = Units.u();
  let exBlock = '';
  /* how one session compares with the one before: more weight, more reps, same, or less */
  const change = (prev, cur, kind) => {
    if (!prev) return { kind: 'first', text: 'First time' };
    if (kind === 'cardio') { const a = Gym.top(prev), b = Gym.top(cur); const dd = Math.round((b.dist - a.dist) * 100) / 100; if (dd) return { kind: dd > 0 ? 'up' : 'down', text: `${dd > 0 ? '+' : '−'}${Math.abs(dd)} ${Dist.u()}` }; const dm = Math.round((b.mins - a.mins) * 10) / 10; return dm ? { kind: dm > 0 ? 'up' : 'down', text: `${dm > 0 ? '+' : '−'}${Math.abs(dm)} min` } : { kind: 'same', text: 'Same' }; }
    if (kind === 'time') { const a = Gym.top(prev), b = Gym.top(cur); const dw = Math.round((b.w - a.w) * 100) / 100; if (dw) return { kind: dw > 0 ? 'up' : 'down', text: `${dw > 0 ? '+' : '−'}${Units.toD(Math.abs(dw))} ${u}` }; const ds = (b.wsecs || b.secs) - (a.wsecs || a.secs); return ds ? { kind: ds > 0 ? 'up' : 'down', text: `${ds > 0 ? '+' : '−'}${Secs.fmt(Math.abs(ds))}` } : { kind: 'same', text: 'Same' }; }
    const a = Gym.top(prev), b = Gym.top(cur); const dw = Math.round((b.w - a.w) * 100) / 100;
    if (dw > 0) return { kind: 'up', text: `+${Units.toD(dw)} ${u}` };
    if (dw < 0) return { kind: 'down', text: `−${Units.toD(-dw)} ${u}` };
    const dr = b.reps - a.reps; if (dr) return { kind: dr > 0 ? 'up' : 'down', text: `${dr > 0 ? '+' : '−'}${plural(Math.abs(dr), 'rep')}` };
    const tr = cur.sets.reduce((n, x) => n + x.reps, 0) - prev.sets.reduce((n, x) => n + x.reps, 0);
    return tr ? { kind: tr > 0 ? 'up' : 'down', text: `${tr > 0 ? '+' : '−'}${plural(Math.abs(tr), 'rep')} total` } : { kind: 'same', text: 'Same' };
  };
  const badge = c => `<span class="ov ${c.kind}">${c.kind === 'up' ? icon('trend') + ' ' : ''}${esc(c.text)}</span>`;
  const setTxt = t => `${t.w > 0 ? Units.toD(t.w) + ' ' + u : 'bw'} × ${t.reps}`;
  const kindFor = (n, h) => { const px = Gym.plan().days.flatMap(d => d.exercises || []).find(x => Gym.key(x.name) === Gym.key(n)); return (px && px.kind) || (h[0] && h[0].kind) || 'weights'; };
  const glance = names.map(n => { const h = Gym.history(n); const kd = kindFor(n, h); const c = change(h[1], h[0], kd); return `<button type="button" class="ov-row ${n === sel ? 'on' : ''}" data-act="gymPick" data-name="${esc(n)}"><span class="ov-n">${esc(n)}${kd !== 'weights' ? ` <span class="tiny faint">${kd === 'time' ? 'timed' : 'cardio'}</span>` : ''}</span><span class="ov-s">${h[1] ? `<span class="faint">${esc(Gym.topText(h[1], kd))} →</span> ` : ''}<b>${esc(Gym.topText(h[0], kd))}</b></span>${badge(c)}</button>`; }).join('');
  if (sel) {
    const hist = Gym.history(sel).slice(0, 40).reverse(); const tops = hist.map(h => Gym.top(h)); const kd = kindFor(sel, hist.slice().reverse());
    const OPTS = kd === 'time' ? [['time', 'Time'], ['weight', 'Weight'], ['total', 'Total time']] : kd === 'cardio' ? [['mins', 'Minutes'], ['dist', 'Distance'], ['cal', 'Calories']] : [['weight', 'Weight'], ['reps', 'Reps'], ['strength', 'Strength'], ['volume', 'Volume']];
    const metric = OPTS.some(o => o[0] === UI.get('gymMetric')) ? UI.get('gymMetric') : OPTS[0][0];
    const M = { weight: { name: 'Top-set weight', v: (h, t) => t.w > 0 ? Units.toD(t.w) : null, unit: u }, reps: { name: 'Reps at top weight', v: (h, t) => t.reps, unit: 'reps' }, strength: { name: 'Estimated 1-rep max', v: (h, t) => t.e1 > 0 ? Math.round(Units.toD(t.e1)) : null, unit: u }, volume: { name: 'Total volume (weight × reps)', v: h => Math.round(Units.toD(h.sets.reduce((n, x) => n + x.weight * x.reps, 0))) || null, unit: u },
      time: { name: 'Longest set', v: (h, t) => (t.wsecs || t.secs) || null, unit: 'sec' }, total: { name: 'Total time', v: h => h.sets.reduce((n, x) => n + (x.secs || 0), 0) || null, unit: 'sec' },
      mins: { name: 'Minutes', v: (h, t) => t.mins || null, unit: 'min' }, dist: { name: `Distance (${Dist.u()})`, v: (h, t) => t.dist || null, unit: Dist.u() }, cal: { name: 'Calories', v: (h, t) => t.cal || null, unit: 'cal' } }[metric];
    const vals = hist.map((h, i) => M.v(h, tops[i]));
    const chart = Charts.line({ x: hist.map(h => h.date), series: [{ name: M.name, values: vals, color: 'var(--c1)' }], fitY: metric !== 'reps', yMin: metric === 'reps' ? 0 : undefined, area: true, points: true, height: 220, padL: 48, yFmt: v => Math.round(v) + '', tipFmt: v => `${v} ${M.unit}`, xLabel: v => D.fmt(v, 'short'), xTip: v => D.fmt(v, 'long'), label: `${sel}: ${M.name}` }, { title: M.name, sub: `${sel}, each session (${M.unit})` });
    const px = Gym.plan().days.flatMap(d => d.exercises || []).find(x => Gym.key(x.name) === Gym.key(sel)); const sg = px ? Gym.suggest(px) : null;
    const lastT = tops[tops.length - 1], firstT = tops[0];
    const sessions = hist.map((h, i) => ({ h, t: tops[i], c: change(hist[i - 1], h, kd) })).reverse().slice(0, 12);
    const sgTxt = !sg ? '—' : kd === 'cardio' ? (sg.mins ? `${sg.mins} min` : '—') : kd === 'time' ? `${sg.weight > 0 ? Units.toD(sg.weight) + ' ' + u + ' × ' : ''}${Secs.fmt(sg.secs) || '—'}` : `${sg.weight != null && sg.weight !== '' ? Units.toD(sg.weight) + ' ' + u : 'bw'} × ${sg.reps}`;
    const since = hist.length < 2 ? '—' : kd === 'cardio' ? (lastT.dist || firstT.dist ? `${lastT.dist - firstT.dist >= 0 ? '+' : '−'}${Math.abs(Math.round((lastT.dist - firstT.dist) * 100) / 100)} ${Dist.u()}` : `${lastT.mins - firstT.mins >= 0 ? '+' : '−'}${Math.abs(lastT.mins - firstT.mins)} min`) : kd === 'time' && !(lastT.w || firstT.w) ? `${(lastT.secs - firstT.secs) >= 0 ? '+' : '−'}${Secs.fmt(Math.abs(lastT.secs - firstT.secs)) || '0s'}` : `${lastT.w - firstT.w >= 0 ? '+' : '−'}${Units.toD(Math.abs(lastT.w - firstT.w))} ${u}`;
    exBlock = `<div class="tiles">
      <div class="tile"><div class="l">Last time</div><div class="v">${esc(Gym.topText(hist[hist.length - 1], kd))}</div><div class="tiny faint">${esc(D.rel(hist[hist.length - 1].date))}</div></div>
      <div class="tile"><div class="l">Next time</div><div class="v">${esc(sgTxt)}</div><div class="tiny faint">${sg ? esc(kd !== 'weights' ? 'beat last time' : sg.kind === 'up' ? 'weight goes up' : sg.kind === 'down' ? 'a lighter day' : 'aim for one more rep') : 'add it to a day in Plan'}</div></div>
      <div class="tile"><div class="l">Since you started</div><div class="v">${esc(since)}</div><div class="tiny faint">${hist.length > 1 ? esc(`${Gym.topText(hist[0], kd)} → ${Gym.topText(hist[hist.length - 1], kd)}`) : 'after your next session'}</div></div>
      <div class="tile"><div class="l">Sessions</div><div class="v">${hist.length}</div></div></div>
      <div class="card stack"><div class="row-nw between"><div class="segmented" role="group" aria-label="What to chart">${OPTS.map(([k, l]) => `<button type="button" data-act="gymMetric" data-m="${k}" aria-pressed="${k === metric}">${l}</button>`).join('')}</div></div>
        ${hist.length > 1 ? chart : '<p class="muted small">One session so far — the line appears after the next one.</p>'}</div>
      <div class="card stack-s"><div class="card-head"><h3>Session by session</h3><span class="tiny faint">newest first</span></div><div class="sess">${sessions.map(x => `<div class="sess-row"><span class="sess-d">${esc(D.fmt(x.h.date, 'short'))}</span><span class="sess-sets">${esc(Gym.setsText(x.h.sets, kd))}</span>${badge(x.c)}</div>`).join('')}</div></div>`;
  }
  const bw = Store.all('measurements').filter(m => m.weight > 0).sort(byKey('date')); const bwx = bw.map(m => m.date), bwv = bw.map(m => Math.round(Units.toD(m.weight) * 10) / 10);
  const avg = bwv.map((_, i) => { const s = bwv.slice(Math.max(0, i - 6), i + 1); return Math.round(s.reduce((a, b) => a + b, 0) / s.length * 10) / 10; });
  const bwChart = bw.length > 1 ? Charts.line({ x: bwx, series: [{ name: 'Logged', values: bwv, color: 'var(--c-other)', faint: true, points: true }, { name: '7-entry average', values: avg, color: 'var(--c1)' }], fitY: true, area: false, height: 210, padL: 44, yFmt: v => Math.round(v) + '', tipFmt: v => `${v} ${u}`, xLabel: v => D.fmt(v, 'short'), xTip: v => D.fmt(v, 'long'), label: 'Body weight', table: { head: ['Date', { t: `Weight (${u})`, r: 1 }, { t: '7-entry average', r: 1 }], rows: bwx.map((d, i) => [D.fmt(d, 'long'), bwv[i], avg[i]]).reverse() } }, { title: 'Body weight', sub: `Each entry, with a rolling average (${u})` }) : `<p class="muted small">${bw.length ? 'One entry so far. Log another to see the chart.' : 'Log your weight whenever you like; the chart appears after two entries.'}</p>`;
  const recov = Store.all('measurements').filter(m => m.recovery).sort(byKey('date', -1)).slice(0, 5);
  return `<div class="stack-l">
    <section class="stack"><div class="card-head"><h3>Progressive overload</h3><span class="tiny faint">last session vs the one before · tap one for details</span></div>${names.length ? `<div class="card ov-list">${glance}</div>${exBlock}` : emptyState('Finish a workout to see, for each exercise, whether your weight or reps went up.')}</section>
    <section class="card stack"><div class="card-head"><h3>Weight log</h3><span class="tiny faint">${esc(u)}</span></div>
      <div class="row"><input class="input" style="width:130px" type="text" inputmode="decimal" id="bwIn" placeholder="Weight (${u})" aria-label="Body weight in ${u}" data-enter="gymBody"><input class="input" style="width:auto" type="date" id="bwDate" value="${D.today()}" aria-label="Date"><button class="btn primary" type="button" data-act="gymBody">Log weight</button><button class="btn ghost sm" type="button" data-act="new" data-col="measurements">${icon('plus')} Recovery note</button></div>
      ${bwChart}
      ${recov.length ? `<div><div class="eyebrow mb">Recovery notes</div><div class="list">${recov.map(m => `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="measurements" data-id="${m.id}">${esc(m.recovery)}</div><div class="meta">${esc(D.fmt(m.date, 'long'))}</div></div></div>`).join('')}</div></div>` : ''}
    </section></div>`;
}
function historyTab() {
  const list = Gym.sessions();
  return list.length ? `<div class="card list">${list.map(w => `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="workouts" data-id="${w.id}">${esc(w.dayName || w.type)}${w.duration ? ` <span class="faint small">· ${w.duration} min</span>` : ''}${w.effort ? ` <span class="faint small">· effort ${w.effort}/10</span>` : ''}</div><div class="meta">${esc(D.fmt(w.date, 'long'))}${demoTag(w)}</div>${w.exercises && w.exercises.length ? `<div class="small muted" style="margin-top:4px">${w.exercises.map(e => `${esc(e.name)} ${esc(Gym.setsText(Gym.doneSets(e).map(s => ({ weight: Number(s.weight) || 0, reps: Number(s.reps) || 0, secs: Number(s.secs) || 0, mins: Number(s.mins) || 0, dist: Number(s.dist) || 0, cal: Number(s.cal) || 0, note: s.note || '' })), e.kind || Gym.kindOf(e)))}`).join(' · ')}</div>` : ''}${w.notes ? `<div class="small" style="margin-top:4px">${esc(w.notes)}</div>` : ''}</div>${menuBtn('workouts', w.id)}</div>`).join('')}</div>` : emptyState('No sessions yet. Start today’s workout or log a game.', `<button class="btn primary" type="button" data-act="tab" data-scope="gym" data-tab="today">Go to today</button>`);
}
registerPage({
  id: 'gym', title: 'Gym & Movement', icon: 'activity',
  render() {
    const tab = UI.get('gym') || 'today'; const u = Units.u(); const active = Gym.active();
    return `<div class="page-head"><div><h1>Gym & movement</h1><p>Your plan, today's workout and your progress. Suggested weights come from your own last session.</p></div><div class="segmented" role="group" aria-label="Weight unit">${['kg', 'lb'].map(x => `<button type="button" aria-pressed="${u === x}" data-act="gymUnit" data-u="${x}">${x}</button>`).join('')}</div></div>
      ${tabsHtml('gym', [{ id: 'today', label: active ? 'Workout in progress' : 'Today' }, { id: 'plan', label: 'Plan', count: Gym.plan().days.length }, { id: 'progress', label: 'Progress' }, { id: 'history', label: 'History', count: Gym.sessions().length }], tab)}
      ${tab === 'plan' ? planTab() : tab === 'progress' ? progressTab() : tab === 'history' ? historyTab() : todayTab()}`;
  },
  mount(root) {
    wireSession(root);
    const onPlan = (el, quiet, committed) => {
      const parts = el.dataset.gp.split('|'); const p = Gym.plan();
      if (parts[0] === 'notes') { p.notes = el.value; Gym.savePlan(p, true); return; }
      if (parts[0] === 'perWeek') { const v = parseInt(el.value, 10); p.perWeek = v > 0 && v <= 14 ? v : null; Gym.savePlan(p, true); return; }
      const day = p.days.find(d => d.id === parts[1]); if (!day) return;
      if (parts[0] === 'day') { day[parts[2]] = el.value; Gym.savePlan(p, quiet); return; }
      const x = (day.exercises || []).find(e => e.id === parts[2]); if (!x) return; const f = parts[3]; const v = el.value.trim();
      if (f === 'name') { const m = el.value.match(/(https?:\/\/\S+|www\.\S+)/i); if (m && committed) { x.link = (Space.parseLink(m[1]) || { url: m[1] }).url; const rest = el.value.replace(m[1], '').trim(); x.name = rest || `${Embed.site(x.link)} exercise`; Gym.savePlan(p); toast('Link saved — tap ▶ to watch it. Rename the exercise any time.'); return; } if (m) return; x.name = el.value; }
      else if (f === 'kind') { x.kind = v; if (v === 'time' && !x.secs) x.secs = 45; if (v === 'cardio' && !x.mins) x.mins = 20; Gym.savePlan(p); return; }
      else if (f === 'detail') x.detail = el.value;
      else if (f === 'secs') x.secs = Secs.parse(v) || null;
      else if (f === 'mins') x.mins = v === '' ? null : Math.max(0, parseFloat(v) || 0);
      else if (f === 'inc' || f === 'start') x[f] = v === '' ? null : Units.fromD(v); else x[f] = v === '' ? null : Math.max(f === 'sets' ? 1 : 0, parseInt(v, 10) || 0);
      if (f === 'repMin' && x.repMax != null && x.repMin > x.repMax) x.repMax = x.repMin;
      Gym.savePlan(p, quiet);
    };
    if (root._gymPlanWired) return; root._gymPlanWired = true; // #content persists between renders — wire once
    root.addEventListener('input', e => { const el = e.target.closest('[data-gp]'); if (!el) return; clearTimeout(el._t); el._t = setTimeout(() => onPlan(el, true), 400); });
    root.addEventListener('change', e => { const el = e.target.closest('[data-gp]'); if (!el) return; clearTimeout(el._t); onPlan(el, true, true); });
  },
});

/* ---------- edit a finished workout (or log a past one) ---------- */
function openWorkoutEditor(session) {
  const s = clone(session); if (!s.exercises) s.exercises = []; if (!s.date) s.date = D.today(); if (!s.type) s.type = 'Strength'; const u = Units.u();
  const names = Gym.exerciseNames();
  const inp = (f, v, ph, lab, mode, w) => `<input class="input sm num" ${w ? `style="width:${w}"` : ''} type="text" inputmode="${mode || 'decimal'}" value="${esc(v ?? '')}" placeholder="${esc(ph)}" aria-label="${esc(lab)}" data-f="${f}">`;
  const setRow = (i, k, st, kind) => `<div class="setrow k-${kind}"><span class="tiny muted num">${k + 1}</span>${kind === 'cardio' ? `${inp('mins', st.mins, 'min', 'Minutes')}${inp('dist', st.dist, Dist.u(), 'Distance')}${inp('cal', st.cal, 'cal', 'Calories', 'numeric')}<input class="input sm" type="text" value="${esc(st.note || '')}" placeholder="Level / incline" aria-label="Details" data-f="note">` : `${inp('weight', st.weight === '' || st.weight == null ? '' : Units.toD(Number(st.weight)), u, 'Weight')}${kind === 'time' ? inp('secs', Secs.input(st.secs), '0:45', 'Time', 'numeric') : inp('reps', st.reps, 'reps', 'Reps', 'numeric')}`}<button class="btn icon ghost sm" type="button" data-setdel="${i}-${k}" aria-label="Remove set">${icon('x')}</button></div>`;
  const exHtml = (ex, i) => { const kind = ex.kind || Gym.kindOf(ex); return `<div class="exercise stack-s" data-ex="${i}"><div class="row-nw"><input class="input" list="exnames" value="${esc(ex.name || '')}" placeholder="Exercise" aria-label="Exercise name" data-exname="${i}"><select class="select sm" data-exkind="${i}" aria-label="Type of exercise" style="width:auto">${optList(EX_KINDS, kind)}</select><button class="btn icon ghost sm" type="button" data-exdel="${i}" aria-label="Remove exercise">${icon('x')}</button></div><div class="setrow k-${kind} tiny muted"><span>Set</span>${kind === 'cardio' ? `<span>Min</span><span>${Dist.u()}</span><span>Cal</span><span>Details</span>` : `<span>${u}</span><span>${kind === 'time' ? 'Time' : 'Reps'}</span>`}<span></span></div><div class="stack-s" data-sets="${i}">${(ex.sets && ex.sets.length ? ex.sets : [{}]).map((st, k) => setRow(i, k, st, kind)).join('')}</div><button class="btn sm ghost" type="button" data-addset="${i}">${icon('plus')} ${kind === 'cardio' ? 'Entry' : 'Set'}</button></div>`; };
  const h = Modal.open({ title: s.id ? 'Edit workout' : 'Log a past workout', size: 'wide', html: `<datalist id="exnames">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist><div class="stack"><div class="form-grid"><div class="field"><label for="wdate">Date</label><input class="input" type="date" id="wdate" value="${esc(s.date)}"></div><div class="field"><label for="wtype">Type</label><select class="select" id="wtype">${optList(WORKOUT_TYPES, s.type)}</select></div><div class="field"><label for="wname">Name</label><input class="input" id="wname" value="${esc(s.dayName || '')}" placeholder="e.g. Push"></div><div class="field"><label for="wdur">Minutes</label><input class="input" type="number" id="wdur" min="0" step="5" value="${esc(s.duration ?? '')}"></div></div><div id="exList" class="stack">${s.exercises.map(exHtml).join('')}</div><div class="row"><button class="btn sm" type="button" id="addEx">${icon('plus')} Exercise</button></div><div class="field"><label for="wnotes">Notes</label><textarea class="textarea autogrow" id="wnotes" rows="2">${esc(s.notes || '')}</textarea></div></div>`,
    foot: `<button class="btn" type="button" data-close>Cancel</button><button class="btn primary" type="button" id="wsave">Save workout</button>` });
  const el = h.el; const list = $('#exList', el);
  const read = () => { s.exercises = $$('[data-ex]', list).map((box, i) => { const old = s.exercises[i] || {}; const kind = $('[data-exkind]', box).value; return Object.assign({}, old, { name: $('[data-exname]', box).value.trim(), kind, sets: $$('.setrow', $('[data-sets]', box)).map(r => { const st = { done: true }; $$('[data-f]', r).forEach(x => readField(st, x)); return st; }) }); }); };
  const rerender = () => { read(); list.innerHTML = s.exercises.map(exHtml).join(''); };
  $('#addEx', el).onclick = () => { read(); s.exercises.push({ name: '', kind: 'weights', sets: [{ reps: '', weight: '' }] }); list.innerHTML = s.exercises.map(exHtml).join(''); const last = $$('[data-exname]', list).pop(); if (last) last.focus(); };
  list.addEventListener('change', e => { if (e.target.closest('[data-exkind]')) rerender(); });
  list.addEventListener('click', e => { const add = e.target.closest('[data-addset]'); if (add) { read(); const i = +add.dataset.addset; const sets = s.exercises[i].sets; const ls = sets[sets.length - 1] || {}; sets.push(Object.assign({}, ls, { done: true })); rerender(); return; } const sd = e.target.closest('[data-setdel]'); if (sd) { read(); const [i, k] = sd.dataset.setdel.split('-').map(Number); s.exercises[i].sets.splice(k, 1); rerender(); return; } const ed = e.target.closest('[data-exdel]'); if (ed) { read(); s.exercises.splice(+ed.dataset.exdel, 1); rerender(); } });
  $('#wsave', el).onclick = () => { read(); s.type = $('#wtype', el).value; s.dayName = $('#wname', el).value.trim() || s.type; s.exercises = s.exercises.filter(e => e.name).map(e => Object.assign(e, { sets: e.sets.filter(x => Gym.hasData(x) || (x.weight !== '' && x.weight != null)) })); s.date = $('#wdate', el).value; if (!D.valid(s.date)) { toast('Pick a date'); return; } s.duration = $('#wdur', el).value === '' ? null : Number($('#wdur', el).value); s.notes = $('#wnotes', el).value.trim(); s.status = 'done'; if (!s.finishedAt) s.finishedAt = Date.now(); const saved = Store.put('workouts', s); toast(session.id ? 'Workout updated' : 'Workout saved', session.id ? {} : { undo: () => Store.remove('workouts', saved.id) }); h.close(); };
}
QuickCapture.register({ label: 'Workout', icon: 'activity', desc: 'Start the next day in your plan', module: 'gym', act: () => { const t = Gym.next().day; if (Gym.active() || !t) { UI.set('gym', 'today'); App.go('gym'); } else Actions.gymStart({ day: t.id }); } });
registerSearch(q => Store.all('workouts').filter(w => w.status !== 'active' && matchText(q, w.type, w.dayName, w.notes, (w.exercises || []).map(e => e.name).join(' '))).map(w => ({ kind: 'Workout', title: `${w.dayName || w.type} · ${D.fmt(w.date)}`, sub: (w.exercises || []).map(e => e.name).join(', '), open: () => openWorkoutEditor(w) })));

