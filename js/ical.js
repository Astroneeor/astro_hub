/* ===== ical.js ===== */
/* Life Hub — reading calendar feeds (.ics) such as a shared Apple/iCloud calendar.
   Parses events, repeats (RRULE with EXDATE and moved occurrences), all-day and timed events,
   and converts every time into your Life Hub time zone. Read-only. */
'use strict';

const ICal = (() => {
  const WINZONES = { 'Mountain Standard Time': 'America/Edmonton', 'Pacific Standard Time': 'America/Vancouver', 'Central Standard Time': 'America/Winnipeg', 'Eastern Standard Time': 'America/Toronto', 'Atlantic Standard Time': 'America/Halifax', 'Newfoundland Standard Time': 'America/St_Johns', 'GMT Standard Time': 'Europe/London', 'W. Europe Standard Time': 'Europe/Berlin', 'Romance Standard Time': 'Europe/Paris', 'Arab Standard Time': 'Asia/Riyadh', 'Arabian Standard Time': 'Asia/Dubai', 'Pakistan Standard Time': 'Asia/Karachi', 'India Standard Time': 'Asia/Kolkata', 'Bangladesh Standard Time': 'Asia/Dhaka', 'UTC': 'UTC' };
  const validTz = tz => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch (e) { return false; } };
  function normTz(tz) { if (!tz) return null; tz = String(tz).replace(/^"|"$/g, '').replace(/^\/[^/]+\/[^/]+\//, ''); if (WINZONES[tz]) return WINZONES[tz]; return validTz(tz) ? tz : null; }
  function tzOffset(ms, tz) {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    const p = {}; f.formatToParts(new Date(ms)).forEach(x => { p[x.type] = x.value; });
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
  }
  function wallToUtc(y, mo, d, h, mi, s, tz) { const guess = Date.UTC(y, mo - 1, d, h, mi, s || 0); if (!tz || tz === 'UTC') return guess; let off = tzOffset(guess, tz); let ms = guess - off; const off2 = tzOffset(ms, tz); if (off2 !== off) ms = guess - off2; return ms; }
  function unfold(text) { return String(text || '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, ''); }
  function unescapeText(v) { return String(v || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1'); }
  function parseLine(line) { const m = line.match(/^([^:;]+)((?:;[^:]*)?):(.*)$/); if (!m) return null; const params = {}; (m[2] || '').split(';').filter(Boolean).forEach(p => { const i = p.indexOf('='); if (i > 0) params[p.slice(0, i).toUpperCase()] = p.slice(i + 1); }); return { name: m[1].toUpperCase(), params, value: m[3] }; }
  function parseDT(value, params) {
    const v = String(value || '').trim(); const allDay = (params.VALUE || '').toUpperCase() === 'DATE' || /^\d{8}$/.test(v);
    const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/); if (!m) return null;
    return { y: +m[1], mo: +m[2], d: +m[3], h: +(m[4] || 0), mi: +(m[5] || 0), s: +(m[6] || 0), utc: !!m[7], tz: m[7] ? 'UTC' : normTz(params.TZID), allDay };
  }
  function parseDuration(v) { const m = String(v || '').match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/); if (!m) return null; const sign = m[1] === '-' ? -1 : 1; return sign * (((+m[2] || 0) * 7 + (+m[3] || 0)) * 86400000 + (+m[4] || 0) * 3600000 + (+m[5] || 0) * 60000 + (+m[6] || 0) * 1000); }
  function parse(text) {
    const lines = unfold(text).split('\n'); const events = []; let cur = null, depth = 0, calName = '';
    for (const raw of lines) {
      const line = raw.trimEnd(); if (!line) continue;
      if (/^BEGIN:VEVENT$/i.test(line)) { cur = { exdates: [] }; depth = 0; continue; }
      if (/^END:VEVENT$/i.test(line)) { if (cur && cur.start) events.push(cur); cur = null; continue; }
      if (cur && /^BEGIN:/i.test(line)) { depth++; continue; } if (cur && /^END:/i.test(line)) { depth--; continue; }
      const p = parseLine(line); if (!p) continue;
      if (!cur) { if (p.name === 'X-WR-CALNAME') calName = unescapeText(p.value); continue; }
      if (depth > 0) continue; // skip VALARM etc.
      switch (p.name) {
        case 'UID': cur.uid = p.value; break;
        case 'SUMMARY': cur.title = unescapeText(p.value); break;
        case 'LOCATION': cur.location = unescapeText(p.value); break;
        case 'DESCRIPTION': cur.notes = unescapeText(p.value).slice(0, 400); break;
        case 'STATUS': cur.status = p.value.toUpperCase(); break;
        case 'DTSTART': cur.start = parseDT(p.value, p.params); break;
        case 'DTEND': cur.end = parseDT(p.value, p.params); break;
        case 'DURATION': cur.duration = parseDuration(p.value); break;
        case 'RRULE': cur.rrule = Object.fromEntries(p.value.split(';').map(kv => kv.split('=')).filter(a => a.length === 2).map(([k, v]) => [k.toUpperCase(), v])); break;
        case 'EXDATE': p.value.split(',').forEach(v => { const dt = parseDT(v, p.params); if (dt) cur.exdates.push(dt); }); break;
        case 'RECURRENCE-ID': cur.recurId = parseDT(p.value, p.params); break;
      }
    }
    return { name: calName, events: events.filter(e => e.status !== 'CANCELLED' || e.recurId) };
  }
  const key = dt => `${dt.y}-${String(dt.mo).padStart(2, '0')}-${String(dt.d).padStart(2, '0')}`;
  const dateAdd = (y, mo, d, n) => { const t = new Date(Date.UTC(y, mo - 1, d + n)); return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate() }; };
  const dow = (y, mo, d) => new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  const dim = (y, mo) => new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const WD = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
  function byDays(rr) { return (rr.BYDAY || '').split(',').filter(Boolean).map(x => { const m = x.match(/^([+-]?\d+)?([A-Z]{2})$/); return m ? { n: m[1] ? +m[1] : 0, wd: WD[m[2]] } : null; }).filter(Boolean); }
  function nthWeekday(y, mo, wd, n) { if (n > 0) { const first = dow(y, mo, 1); const d = 1 + ((wd - first + 7) % 7) + (n - 1) * 7; return d <= dim(y, mo) ? d : null; } const last = dim(y, mo); const ld = dow(y, mo, last); const d = last - ((ld - wd + 7) % 7) + (n + 1) * 7; return d >= 1 ? d : null; }
  /* candidate start dates of a recurring event, in its own wall-clock calendar */
  function* candidates(ev, limitKey) {
    const s = ev.start, rr = ev.rrule; const iv = Math.max(1, +rr.INTERVAL || 1); const bd = byDays(rr); const bmd = (rr.BYMONTHDAY || '').split(',').filter(Boolean).map(Number); const bm = (rr.BYMONTH || '').split(',').filter(Boolean).map(Number);
    const startKey = key(s); let guard = 0;
    if (rr.FREQ === 'DAILY') { for (let k = 0; guard++ < 5000; k += iv) { const c = dateAdd(s.y, s.mo, s.d, k); const ck = key(c); if (ck > limitKey) return; if (bm.length && !bm.includes(c.mo)) continue; if (bd.length && !bd.some(b => b.wd === dow(c.y, c.mo, c.d))) continue; yield c; } }
    else if (rr.FREQ === 'WEEKLY') { const wds = bd.length ? bd.map(b => b.wd) : [dow(s.y, s.mo, s.d)]; const off = (dow(s.y, s.mo, s.d) + 6) % 7; const ws = dateAdd(s.y, s.mo, s.d, -off); for (let w = 0; guard++ < 3000; w += iv) { const base = dateAdd(ws.y, ws.mo, ws.d, w * 7); if (key(base) > limitKey) return; const days = wds.map(x => dateAdd(base.y, base.mo, base.d, (x + 6) % 7)).sort((a, b) => key(a) < key(b) ? -1 : 1); for (const c of days) { const ck = key(c); if (ck < startKey) continue; if (ck > limitKey) return; yield c; } } }
    else if (rr.FREQ === 'MONTHLY') { for (let k = 0; guard++ < 1200; k += iv) { const t = new Date(Date.UTC(s.y, s.mo - 1 + k, 1)); const y = t.getUTCFullYear(), mo = t.getUTCMonth() + 1; if (key({ y, mo, d: 1 }) > limitKey) return; let ds = []; if (bmd.length) ds = bmd.map(x => x < 0 ? dim(y, mo) + 1 + x : x).filter(x => x >= 1 && x <= dim(y, mo)); else if (bd.length) bd.forEach(b => { if (b.n) { const d = nthWeekday(y, mo, b.wd, b.n); if (d) ds.push(d); } else for (let d = 1; d <= dim(y, mo); d++) if (dow(y, mo, d) === b.wd) ds.push(d); }); else if (s.d <= dim(y, mo)) ds = [s.d]; ds.sort((a, b) => a - b); for (const d of ds) { const c = { y, mo, d }; const ck = key(c); if (ck < startKey) continue; if (ck > limitKey) return; yield c; } } }
    else if (rr.FREQ === 'YEARLY') { for (let k = 0; guard++ < 200; k += iv) { const y = s.y + k; if (key({ y, mo: 1, d: 1 }) > limitKey) return; const months = bm.length ? bm : [s.mo]; const out = []; months.forEach(mo => { if (bmd.length) bmd.forEach(x => { const d = x < 0 ? dim(y, mo) + 1 + x : x; if (d >= 1 && d <= dim(y, mo)) out.push({ y, mo, d }); }); else if (bd.length) bd.forEach(b => { if (b.n) { const d = nthWeekday(y, mo, b.wd, b.n); if (d) out.push({ y, mo, d }); } }); else if (s.d <= dim(y, mo)) out.push({ y, mo, d: s.d }); }); out.sort((a, b) => key(a) < key(b) ? -1 : 1); for (const c of out) { const ck = key(c); if (ck < startKey) continue; if (ck > limitKey) return; yield c; } } }
    else yield { y: s.y, mo: s.mo, d: s.d };
  }
  /* occurrences overlapping [from, to] (YYYY-MM-DD), times in `userTz` */
  function expand(parsed, from, to, userTz) {
    const out = []; const toPartsUser = ms => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: userTz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); const o = {}; f.formatToParts(new Date(ms)).forEach(p => { o[p.type] = p.value; }); return { date: `${o.year}-${o.month}-${o.day}`, time: `${o.hour === '24' ? '00' : o.hour}:${o.minute}` }; };
    const overrides = {}; parsed.events.filter(e => e.recurId).forEach(e => { (overrides[e.uid] = overrides[e.uid] || {})[key(e.recurId) + 'T' + e.recurId.h + ':' + e.recurId.mi] = e; });
    const lim = (() => { const t = new Date(Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10) + 2)); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`; })();
    const push = (e, c) => {
      const s = e.start; const tz = s.tz || userTz;
      if (s.allDay) { let len = 1; if (e.end && e.end.allDay) len = Math.max(1, Math.round((Date.UTC(e.end.y, e.end.mo - 1, e.end.d) - Date.UTC(s.y, s.mo - 1, s.d)) / 86400000)); else if (e.duration) len = Math.max(1, Math.round(e.duration / 86400000)); for (let i = 0; i < len; i++) { const dd = dateAdd(c.y, c.mo, c.d, i); const dk = key(dd); if (dk >= from && dk <= to) out.push({ uid: e.uid, date: dk, allDay: true, title: e.title || '(No title)', location: e.location || '', notes: e.notes || '', span: len > 1 ? `${i + 1}/${len}` : '' }); } return; }
      const startMs = wallToUtc(c.y, c.mo, c.d, s.h, s.mi, s.s, tz);
      let dur = e.duration != null ? e.duration : (e.end ? (wallToUtc(e.end.y, e.end.mo, e.end.d, e.end.h, e.end.mi, e.end.s, e.end.tz || tz) - wallToUtc(s.y, s.mo, s.d, s.h, s.mi, s.s, tz)) : 3600000);
      if (!(dur >= 0)) dur = 3600000;
      const a = toPartsUser(startMs), b = toPartsUser(startMs + dur);
      if (a.date > to || (b.date < from)) return;
      out.push({ uid: e.uid, date: a.date, startTime: a.time, endTime: b.date === a.date ? b.time : '23:59', allDay: false, title: e.title || '(No title)', location: e.location || '', notes: e.notes || '' });
    };
    parsed.events.filter(e => !e.recurId).forEach(e => {
      if (!e.rrule) { const k = key(e.start); if (k <= lim) push(e, e.start); return; }
      const evTz = e.start.tz || userTz;
      const wall = x => { if (x.utc && evTz !== 'UTC') { const ms = Date.UTC(x.y, x.mo - 1, x.d, x.h, x.mi, x.s); const off = ICal.tzOffset(ms, evTz); const t = new Date(ms + off); return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes() }; } return x; };
      const exk = new Set(e.exdates.filter(x => !x.allDay).map(x => { const w = wall(x); return key(w) + 'T' + w.h + ':' + w.mi; }));
      const exDays = new Set(e.exdates.filter(x => x.allDay).map(key));
      const until = e.rrule.UNTIL ? parseDT(e.rrule.UNTIL, {}) : null; const untilKey = until ? key(until) : null; const count = e.rrule.COUNT ? +e.rrule.COUNT : null;
      let n = 0;
      for (const c of candidates(e, lim)) {
        const ck = key(c); if (untilKey && ck > untilKey) break; n++; if (count && n > count) break;
        const tag = ck + (e.start.allDay ? '' : 'T' + e.start.h + ':' + e.start.mi); if (exk.has(tag) || exDays.has(ck)) continue;
        const ov = overrides[e.uid] && overrides[e.uid][ck + 'T' + e.start.h + ':' + e.start.mi]; if (ov) { if (ov.status !== 'CANCELLED') push(ov, ov.start); continue; }
        if (ck < D.add(from, -40)) continue; push(e, c);
      }
    });
    return out;
  }
  return { parse, expand, wallToUtc, tzOffset, normTz };
})();

/* ---------- your linked calendars (fetched on this device, read-only) ---------- */
const ExtCal = {
  CACHE: 'hub.extcal', busy: false, memo: {},
  list() { return (Settings.get().extCals || []).filter(c => c && c.url); },
  cache() { try { return JSON.parse(localStorage.getItem(this.CACHE) || '{}'); } catch (e) { return {}; } },
  saveCache(c) { try { localStorage.setItem(this.CACHE, JSON.stringify(c)); } catch (e) { /* too big: keep in memory */ this._mem = c; } },
  get(id) { const c = this._mem || this.cache(); return c[id] || null; },
  items(from, to) {
    const out = []; const tz = D.tz();
    this.list().forEach(cal => { if (cal.hidden) return; const c = this.get(cal.id); if (!c || !c.parsed) return; const mk = cal.id + '|' + from + '|' + to + '|' + c.at + '|' + tz; if (!this.memo[mk]) { try { this.memo[mk] = ICal.expand(c.parsed, from, to, tz); } catch (e) { console.warn('calendar expand', e); this.memo[mk] = []; } } this.memo[mk].forEach(o => out.push(Object.assign({ kind: 'ext', id: cal.id + ':' + o.uid + ':' + o.date + (o.startTime || ''), baseId: cal.id, calName: cal.name || 'Apple Calendar', area: 'other', rec: o }, o))); });
    return out;
  },
  async refresh(force) {
    if (this.busy) return; const cals = this.list(); if (!cals.length) return; this.busy = true; const cache = this.cache(); let changed = false;
    for (const cal of cals) {
      const c = cache[cal.id]; if (!force && c) { const last = Math.max(c.at || 0, c.tried || 0); if (Date.now() - last < (c.error ? 5 : 20) * 60000) continue; }
      try { const text = await this.fetchText(cal.url); const parsed = ICal.parse(text); parsed.events.forEach(e => { delete e.notes; }); cache[cal.id] = { at: Date.now(), parsed, count: parsed.events.length, name: parsed.name, error: '' }; changed = true; }
      catch (e) { cache[cal.id] = Object.assign({}, c || {}, { error: e.message || 'Could not load', tried: Date.now() }); changed = true; }
    }
    this.memo = {}; if (changed) { this.saveCache(cache); bump(); } this.busy = false;
  },
  async fetchText(url) {
    const https = String(url).trim().replace(/^webcal:\/\//i, 'https://');
    if (typeof Supa !== 'undefined' && Supa.signedIn()) return Supa.relayCalendar(https);
    try { const r = await fetch(https, { cache: 'no-store' }); if (r.ok) { const t = await r.text(); if (/BEGIN:VCALENDAR/.test(t)) return t; } } catch (e) { /* blocked by the browser (CORS) */ }
    throw new Error('This calendar can only be read through the calendar relay. Turn on Cloud sync and set up the relay (step B2).');
  },
};

