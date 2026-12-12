/* ===== core.js ===== */
/* Saahim's Life Hub — core: utilities, dates, storage, sync, UI primitives, router */
'use strict';

/* ---------------- utilities ---------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = n => String(n).padStart(2, '0');
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';
const clone = o => JSON.parse(JSON.stringify(o));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const num = v => { const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return isNaN(n) ? 0 : n; };
const CAD = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const money = n => CAD.format(Number(n) || 0);
const plural = (n, s, p) => `${n} ${n === 1 ? s : (p || s + 's')}`;
const byKey = (k, dir = 1) => (a, b) => ((a[k] ?? '') > (b[k] ?? '') ? dir : (a[k] ?? '') < (b[k] ?? '') ? -dir : 0);
const nl2p = s => esc(s).replace(/\n/g, '<br>');
const linkify = s => esc(s).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>').replace(/\n/g, '<br>');

/* ---------------- dates (YYYY-MM-DD strings, timezone-aware "today") ---------------- */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const D = {
  tz() { return (Store.ready && Settings.get().tz) || 'America/Edmonton'; },
  parts(date = new Date()) {
    try {
      const f = new Intl.DateTimeFormat('en-CA', { timeZone: D.tz(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
      const o = {}; f.formatToParts(date).forEach(p => { o[p.type] = p.value; });
      return { date: `${o.year}-${o.month}-${o.day}`, time: `${o.hour === '24' ? '00' : o.hour}:${o.minute}` };
    } catch (e) { return { date: D.fromDate(date), time: `${pad(date.getHours())}:${pad(date.getMinutes())}` }; }
  },
  today() { return D.parts().date; },
  nowTime() { return D.parts().time; },
  fromDate(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; },
  valid(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || ''); },
  parse(s) { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); },
  utcStr(t) { const d = new Date(t); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; },
  add(s, n) { return D.utcStr(D.parse(s) + n * 86400000); },
  diff(a, b) { return Math.round((D.parse(a) - D.parse(b)) / 86400000); },
  dow(s) { return new Date(D.parse(s)).getUTCDay(); },
  weekStart(s) { const d = (D.dow(s) + 6) % 7; return D.add(s, -d); },
  weekKey(s) { return 'w' + D.weekStart(s); },
  monthKey(s) { return s.slice(0, 7); },
  monthStart(k) { return k + '-01'; },
  monthEnd(k) { const [y, m] = k.split('-').map(Number); return D.utcStr(Date.UTC(y, m, 0)); },
  addMonths(k, n) { const [y, m] = k.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}`; },
  monthLabel(k) { const [y, m] = k.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; },
  fmt(s, style = 'short') {
    if (!D.valid(s)) return '';
    const d = new Date(D.parse(s)); const y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate(), wd = d.getUTCDay();
    const thisYear = D.today().slice(0, 4) === String(y);
    if (style === 'short') return `${MONTHS[m].slice(0, 3)} ${day}${thisYear ? '' : ', ' + y}`;
    if (style === 'long') return `${DAYS[wd].slice(0, 3)}, ${MONTHS[m].slice(0, 3)} ${day}${thisYear ? '' : ', ' + y}`;
    if (style === 'full') return `${DAYS[wd]}, ${MONTHS[m]} ${day}, ${y}`;
    if (style === 'dayname') return DAYS[wd].slice(0, 3);
    return s;
  },
  rel(s) { if (!D.valid(s)) return ''; const t = D.today(); const diff = D.diff(s, t); if (diff === 0) return 'Today'; if (diff === 1) return 'Tomorrow'; if (diff === -1) return 'Yesterday'; return D.fmt(s, 'short'); },
  fmtTime(t) { if (!t) return ''; const [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'pm' : 'am'; const hh = h % 12 || 12; return `${hh}:${pad(m)} ${ap}`; },
  mins(t) { if (!t) return 0; const [h, m] = t.split(':').map(Number); return h * 60 + m; },
  toTime(mins) { mins = ((mins % 1440) + 1440) % 1440; return `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`; },
  range(a, b) { const out = []; let s = a; while (s <= b) { out.push(s); s = D.add(s, 1); } return out; },
};

/* ---------------- IndexedDB (local persistence) ---------------- */
const IDB = (() => {
  let dbp = null, broken = false;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      try {
        if (!window.indexedDB) return rej(new Error('no idb'));
        const r = indexedDB.open('saahim-life-hub', 1);
        r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains('records')) db.createObjectStore('records', { keyPath: 'key' }); if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' }); };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
        r.onblocked = () => rej(new Error('blocked'));
      } catch (e) { rej(e); }
    });
    dbp.catch(() => { broken = true; });
    return dbp;
  }
  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode); const s = t.objectStore(store); const req = fn(s);
      t.oncomplete = () => res(req && 'result' in req ? req.result : undefined);
      t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  }
  return {
    get broken() { return broken; },
    getAll: () => tx('records', 'readonly', s => s.getAll()),
    put: rec => tx('records', 'readwrite', s => s.put(rec)),
    del: key => tx('records', 'readwrite', s => s.delete(key)),
    clear: () => tx('records', 'readwrite', s => s.clear()),
    metaGet: async key => { const r = await tx('meta', 'readonly', s => s.get(key)); return r ? r.value : undefined; },
    metaPut: (key, value) => tx('meta', 'readwrite', s => s.put({ key, value })),
  };
})();

/* ---------------- Store: in-memory records, local persistence, change tracking ---------------- */
const Store = {
  data: {}, dirty: new Set(), ready: false, local: 'unknown', listeners: [],
  col(c) { if (!this.data[c]) this.data[c] = new Map(); return this.data[c]; },
  all(c, opts = {}) { const out = []; this.col(c).forEach(r => { if (!r.deleted || opts.deleted) out.push(r); }); return out; },
  get(c, id) { const r = this.col(c).get(id); return r && !r.deleted ? r : null; },
  raw(c, id) { return this.col(c).get(id) || null; },
  key(c, id) { return c + '/' + id; },
  async load() {
    const timeout = ms => new Promise((_, rej) => setTimeout(() => rej(new Error('storage timeout')), ms));
    try {
      const rows = await Promise.race([IDB.getAll(), timeout(4000)]);
      rows.forEach(row => { const r = row.rec; if (r && r.col && r.id) this.col(r.col).set(r.id, r); });
      const dirty = await Promise.race([IDB.metaGet('dirty'), timeout(2000)]); if (Array.isArray(dirty)) dirty.forEach(k => this.dirty.add(k));
      this.local = 'ok';
    } catch (e) {
      console.warn('IndexedDB unavailable, falling back to localStorage', e);
      try { const raw = localStorage.getItem('hub.records'); if (raw) JSON.parse(raw).forEach(r => { if (r && r.col && r.id) this.col(r.col).set(r.id, r); }); const d = localStorage.getItem('hub.dirty'); if (d) JSON.parse(d).forEach(k => this.dirty.add(k)); localStorage.setItem('hub.probe', '1'); this.local = 'ls'; }
      catch (e2) { console.warn('No persistent storage', e2); this.local = 'none'; }
    }
    this.ready = true;
  },
  _lsTimer: null,
  _persist(rec) {
    if (this.local === 'ok') {
      IDB.put({ key: this.key(rec.col, rec.id), rec }).catch(e => { console.warn(e); this.local = 'error'; SaveStatus.refresh(); });
      IDB.metaPut('dirty', Array.from(this.dirty)).catch(() => {});
    } else if (this.local === 'ls') {
      clearTimeout(this._lsTimer);
      this._lsTimer = setTimeout(() => { try { const all = []; Object.keys(this.data).forEach(c => this.data[c].forEach(r => all.push(r))); localStorage.setItem('hub.records', JSON.stringify(all)); localStorage.setItem('hub.dirty', JSON.stringify(Array.from(this.dirty))); } catch (e) { console.warn(e); this.local = 'error'; SaveStatus.refresh(); } }, 300);
    }
  },
  put(c, rec, opts = {}) {
    rec = Object.assign({}, rec); rec.col = c; rec.id = rec.id || uid();
    if (!rec.createdAt) rec.createdAt = Date.now();
    rec.updatedAt = opts.keepTime && rec.updatedAt ? rec.updatedAt : Date.now();
    delete rec.deleted;
    this.col(c).set(rec.id, rec);
    this.dirty.add(this.key(c, rec.id)); this._persist(rec);
    if (!opts.silent) { Sync.schedule(); SaveStatus.saving(); bump(); }
    this.listeners.forEach(fn => { try { fn(c, rec); } catch (e) {} });
    return rec;
  },
  patch(c, id, fields, opts) { const r = this.raw(c, id); if (!r) return null; return this.put(c, Object.assign({}, r, fields), opts); },
  remove(c, id, opts = {}) {
    const r = this.raw(c, id); if (!r) return null;
    const dead = Object.assign({}, r, { deleted: true, updatedAt: Date.now() });
    this.col(c).set(id, dead); this.dirty.add(this.key(c, id)); this._persist(dead);
    if (!opts.silent) { Sync.schedule(); SaveStatus.saving(); bump(); }
    this.listeners.forEach(fn => { try { fn(c, dead); } catch (e) {} });
    return r;
  },
  applyRemote(rec) {
    if (!rec || !rec.col || !rec.id) return;
    this.col(rec.col).set(rec.id, rec);
    this.dirty.delete(this.key(rec.col, rec.id));
    this._persist(rec);
  },
  async wipe() { this.data = {}; this.dirty.clear(); try { await IDB.clear(); await IDB.metaPut('dirty', []); } catch (e) {} try { localStorage.removeItem('hub.records'); localStorage.removeItem('hub.dirty'); } catch (e) {} },
  single(name) { return this.get('singles', name) || { col: 'singles', id: name }; },
  setSingle(name, fields, opts) { const cur = this.single(name); return this.put('singles', Object.assign({}, cur, fields, { id: name }), opts); },
};

const Settings = {
  cache: null,
  defaults() { return { name: 'Saahim', tz: 'America/Edmonton', hidden: [], pinned: [], dashboard: ['today', 'week', 'capture', 'areas'], categories: null, salahTracking: false, demoSeeded: false, writingFont: 'sans', gymUnit: 'kg', extCals: [], calFeed: null }; },
  get() { const s = Store.single('settings'); return Object.assign(this.defaults(), s); },
  set(fields) { Store.setSingle('settings', Object.assign({}, Store.single('settings'), fields)); },
};

/* ---------------- Sync: private per-user cloud store (claude.ai db capability) ---------------- */
const Sync = {
  backend: null, coll: null, status: 'off', detail: '', pushing: false, timer: null, unsub: null, started: false,
  standalone() { return !(window.claude && window.claude.use); },
  async init() {
    if (this.standalone()) { if (typeof Supa !== 'undefined' && Supa.signedIn()) { this.backend = 'supa'; return Supa.start(); } this.backend = null; this.status = 'off'; this.detail = 'Your data is saved in this browser on this device only. Turn on Cloud sync in Settings to see the same data on every device.'; SaveStatus.refresh(); return; }
    try {
      const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
      if (!db || !user) { this.status = 'off'; this.detail = 'Saved on this device only. Open this page signed in to claude.ai (as a Contributor or above) to sync across devices.'; SaveStatus.refresh(); return; }
      const id = await user.id();
      if (!id) { this.status = 'off'; this.detail = 'Saved on this device only: no private cloud storage for this visit (not signed in).'; SaveStatus.refresh(); return; }
      this.coll = db.doc('data/users/' + id + '/hub').collection('records');
      this.status = 'syncing'; SaveStatus.refresh();
      await this.pull();
      this.subscribe();
      this.started = true;
      await this.push();
      this.status = this.dirty() ? 'error' : 'synced'; SaveStatus.refresh();
    } catch (e) { console.warn('sync init', e); this.status = 'error'; this.detail = e && e.message ? e.message : 'Could not reach the cloud store.'; SaveStatus.refresh(); }
  },
  dirty() { return Store.dirty.size > 0; },
  async pull() {
    const snap = await this.coll.get();
    let applied = 0;
    snap.docs.forEach(d => {
      const r = d.data(); if (!r || !r.col || !r.id) return;
      const local = Store.raw(r.col, r.id);
      const key = Store.key(r.col, r.id);
      if (!local) { Store.applyRemote(r); applied++; return; }
      if ((r.updatedAt || 0) > (local.updatedAt || 0)) { Store.applyRemote(r); applied++; }
      else if ((r.updatedAt || 0) === (local.updatedAt || 0)) Store.dirty.delete(key);
    });
    if (applied) bump();
  },
  subscribe() {
    try {
      const since = Date.now() - 60000;
      this.unsub = this.coll.where('updatedAt', '>', since).onSnapshot(snap => {
        let changed = 0;
        snap.docChanges().forEach(ch => {
          if (ch.type === 'removed') return;
          const r = ch.doc.data(); if (!r || !r.col) return;
          const local = Store.raw(r.col, r.id);
          if (!local || (r.updatedAt || 0) > (local.updatedAt || 0)) { Store.applyRemote(r); changed++; }
        });
        if (changed) { bump(); toast('Updated from another device'); }
      }, err => { console.warn('sync listener', err); });
    } catch (e) { console.warn(e); }
  },
  schedule() { if (this.backend === 'supa') return Supa.schedule(); if (!this.coll) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.push(), 1500); },
  async push() {
    if (!this.coll || this.pushing) return;
    this.pushing = true; this.status = 'syncing'; SaveStatus.refresh();
    try {
      for (const key of Array.from(Store.dirty)) {
        const i = key.indexOf('/'); const c = key.slice(0, i), id = key.slice(i + 1);
        const rec = Store.raw(c, id); if (!rec) { Store.dirty.delete(key); continue; }
        const docId = (c + '__' + id).replace(/[^A-Za-z0-9_\-.~:@+]/g, '-');
        await this.coll.doc(docId).set(rec);
        Store.dirty.delete(key);
      }
      await IDB.metaPut('dirty', Array.from(Store.dirty)).catch(() => {});
      this.status = 'synced'; this.detail = '';
    } catch (e) {
      console.warn('push', e); this.status = 'error';
      this.detail = (e && e.code === 'quota_exceeded') ? 'Cloud storage is full. Remove large photos or old records.' : (e && e.message) || 'Sync failed; changes are kept on this device and retried later.';
      setTimeout(() => this.schedule(), 20000);
    }
    this.pushing = false; SaveStatus.refresh();
    if (Store.dirty.size && this.status === 'synced') this.schedule();
  },
};

/* ---------------- save status ---------------- */
const SaveStatus = {
  el: null, t: null,
  saving() { clearTimeout(this.t); this.render('busy', 'Saving…'); this.t = setTimeout(() => this.refresh(), 700); },
  refresh() {
    if (Store.local === 'none' || Store.local === 'error') return this.render('err', 'Not saved: storage blocked in this browser');
    if (Sync.status === 'synced') return this.render('ok', 'Saved & synced to your private store');
    if (Sync.status === 'syncing') return this.render('busy', 'Syncing…');
    if (Sync.status === 'error') return this.render('err', 'Saved on this device · sync paused');
    if (Store.local === 'ls') return this.render('ok', 'Saved in this browser (limited storage)');
    return this.render('ok', Sync.standalone() ? 'Saved in this browser' : 'Saved on this device only');
  },
  render(kind, text) { $$('.status-line').forEach(el => { el.className = 'status-line ' + kind; el.innerHTML = `<span class="dot"></span><span>${esc(text)}</span>`; el.title = Sync.detail || text; }); },
};

/* ---------------- undo & toasts ---------------- */
function toast(msg, opts = {}) {
  const wrap = $('#toasts'); const el = document.createElement('div'); el.className = 'toast';
  el.innerHTML = `<span>${esc(msg)}</span>${opts.undo ? '<button type="button">Undo</button>' : ''}`;
  if (opts.undo) el.querySelector('button').onclick = () => { opts.undo(); el.remove(); toast('Undone'); };
  wrap.appendChild(el); setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 200); }, opts.ms || (opts.undo ? 7000 : 2600));
}
function withUndo(label, doIt, revert) { doIt(); toast(label, { undo: revert }); }

/* ---------------- icons ---------------- */
const ICONS = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  tasks: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  wallet: '<path d="M20 7H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z"/><path d="M16 3H6a2 2 0 0 0-2 2v2"/><path d="M16 14h.01"/>',
  flask: '<path d="M9 3h6M10 3v6L4 20a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1L14 9V3"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  utensils: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  life: '<path d="M3 21h18M5 21V7l8-4v18M19 21V11l-6-4"/><path d="M9 9v.01M9 12v.01M9 15v.01M9 18v.01"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  chevron: '<path d="M9 18l6-6-6-6"/>',
  chevronl: '<path d="M15 18l-6-6 6-6"/>',
  edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  archive: '<path d="M21 8v13H3V8M1 3h22v5H1zM10 12h4"/>',
  trash: '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6"/>',
  star: '<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  pin: '<path d="M12 17v5M5 9l7-7 7 7-2 1v4l2 3H5l2-3v-4z"/>',
  note: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>',
  arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  up: '<path d="M18 15l-6-6-6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  menu: '<path d="M3 12h18M3 6h18M3 18h18"/>',
  drag: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
  refresh: '<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  play: '<path d="M5 3l14 9-14 9z"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  compass: '<circle cx="12" cy="12" r="10"/><path d="M16.2 7.8l-2.1 6.3-6.3 2.1 2.1-6.3z"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.8 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  layers: '<path d="M12 2L2 7l10 5 10-5z"/><path d="M2 17l10 5 10-5M2 12l10 5 10-5"/>',
  circle: '<circle cx="12" cy="12" r="7"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
  width: '<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>',
  clip: '<path d="M21 11.5 12.5 20a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9"/>',
  bag: '<path d="M6 7h12l1 13H5L6 7z"/><path d="M9 7V6a3 3 0 0 1 6 0v1"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  gift: '<path d="M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/>',
  dumbbell: '<path d="M6 5v14M18 5v14M3 8v8M21 8v8M6 12h12"/>',
  minus: '<path d="M5 12h14"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
  expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  shrink: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  dleft: '<path d="M11 17l-5-5 5-5M18 17l-5-5 5-5"/>',
  dright: '<path d="M13 17l5-5-5-5M6 17l5-5-5-5"/>',
  stretch: '<circle cx="12" cy="4.5" r="1.8"/><path d="M12 7v6M7 10l5 1.5L17 10M9 21l3-8 3 8"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  droplet: '<path d="M12 2.7s6 6.3 6 11.3a6 6 0 0 1-12 0c0-5 6-11.3 6-11.3z"/>',
  flame: '<path d="M12 2c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5 .3 1.5 1 2.5 2 3 0-3 .5-5.5.5-8z"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
  scale: '<path d="M6 3h12l3 18H3z"/><path d="M12 8l2 3"/>',
  apple: '<path d="M16 3c-1 .2-2.3 1-2.8 2.2-.5 1-.3 2.2-.3 2.2 1.2.1 2.4-.6 3-1.7.5-1 .3-2.7.1-2.7zM12.4 8c-1 0-2-.7-3.2-.7C7 7.3 5 9 5 12.5 5 16.6 7.6 21 9.6 21c1 0 1.6-.6 2.8-.6 1.2 0 1.6.6 2.8.6 1.6 0 3.1-2.6 3.8-4.4-1.6-.7-2.6-2.2-2.6-4 0-1.6.9-2.9 2.2-3.6-.8-1.2-2.2-2-3.6-2-1.2 0-1.8.6-2.6.6z"/>',
};
function icon(name, cls = '') { return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.info}</svg>`; }

/* ---------------- life areas ---------------- */
const AREAS = [
  { id: 'finance', label: 'Finances', icon: 'wallet', page: 'finance', desc: 'Cash flow, budgets, bills, savings' },
  { id: 'research', label: 'MSc & Research', icon: 'flask', page: 'research', desc: 'Experiments, papers, meetings' },
  { id: 'hobbies', label: 'Hobbies', icon: 'camera', page: 'hobbies', desc: 'Photography, poetry, reading, sport' },
  { id: 'gym', label: 'Gym & Movement', icon: 'activity', page: 'gym', desc: 'Log sessions, track progress' },
  { id: 'hard75', label: '75 Hard', icon: 'flame', page: 'hard75', desc: '75 days, no days off' },
  { id: 'food', label: 'Food & Meals', icon: 'utensils', page: 'food', desc: 'Weekly plan, recipes, groceries' },
  { id: 'habits', label: 'Habits & Reflection', icon: 'sun', page: 'habits', desc: 'Daily check-in' },
  { id: 'islam', label: 'Islam', icon: 'moon', page: 'islam', desc: "Worship, Qur'an, du'a, learning" },
  { id: 'writing', label: 'Substack & Writing', icon: 'pen', page: 'writing', desc: 'Ideas to published' },
  { id: 'personal', label: 'Personal & Life Admin', icon: 'life', page: 'personal', desc: 'Appointments, renewals, people' },
  { id: 'goals', label: 'Goals & Reviews', icon: 'target', page: 'goals', desc: 'Weekly and monthly reviews' },
];
const AREA_OPTIONS = AREAS.map(a => ({ value: a.id, label: a.label })).concat([{ value: 'other', label: 'Other' }]);
const areaOf = id => AREAS.find(a => a.id === id);
const areaLabel = id => (areaOf(id) || {}).label || (id === 'other' ? 'Other' : '');
function areaChip(id) { const a = areaOf(id); if (!a && id !== 'other') return ''; return `<span class="pill area" style="background:var(--t-${esc(id)})">${esc(areaLabel(id))}</span>`; }
function hiddenModule(id) { return (Settings.get().hidden || []).includes(id); }

/* ---------------- render loop ---------------- */
let _bump = null;
function bump() { if (_bump) return; _bump = setTimeout(() => { _bump = null; try { if (typeof App !== "undefined" && App.started) App.renderPage(); } catch (e) { console.error(e); } }, 0); }

/* ---------------- modals, confirm, menus ---------------- */
const Modal = {
  stack: [],
  open({ title, html, onMount, foot, size = '', closeLabel = 'Close' }) {
    const ov = document.createElement('div'); ov.className = 'overlay'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = `<div class="modal ${size}"><div class="modal-head"><h3>${esc(title)}</h3><button class="btn icon ghost" type="button" data-close aria-label="${closeLabel}">${icon('x')}</button></div><div class="modal-body">${html}</div>${foot ? `<div class="modal-foot">${foot}</div>` : ''}</div>`;
    const prev = document.activeElement;
    const handle = {
      el: ov, close() { ov.remove(); Modal.stack = Modal.stack.filter(h => h !== handle); if (prev && prev.focus) try { prev.focus(); } catch (e) {} },
    };
    ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('[data-close]')) handle.close(); });
    ov.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.stopPropagation(); handle.close(); }
      if (e.key === 'Tab') { const f = $$('input,select,textarea,button,[tabindex="0"],a[href]', ov).filter(x => !x.disabled && x.offsetParent !== null); if (!f.length) return; const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); } }
    });
    document.body.appendChild(ov); Modal.stack.push(handle);
    if (onMount) onMount(ov, handle);
    const first = $('.modal-body input:not([type=hidden]),.modal-body textarea,.modal-body select,.modal-body button', ov); if (first) setTimeout(() => first.focus(), 30);
    return handle;
  },
  closeAll() { Modal.stack.slice().forEach(h => h.close()); },
};
function confirmDialog({ title = 'Are you sure?', text = '', confirmLabel = 'Confirm', danger = true }) {
  return new Promise(res => {
    const h = Modal.open({ title, size: 'narrow', html: `<p class="muted">${esc(text)}</p>`, foot: `<button class="btn" type="button" data-close>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" type="button" data-ok>${esc(confirmLabel)}</button>` });
    h.el.querySelector('[data-ok]').onclick = () => { h.close(); res(true); };
    h.el.querySelector('[data-close]').addEventListener('click', () => res(false));
    h.el.addEventListener('click', e => { if (e.target === h.el) res(false); });
  });
}
function openMenu(anchor, items) {
  closeMenus();
  const m = document.createElement('div'); m.className = 'menu'; m.setAttribute('role', 'menu');
  m.innerHTML = items.map(it => it.hr ? '<hr>' : `<button type="button" role="menuitem" class="${it.danger ? 'danger' : ''}">${it.icon ? icon(it.icon) : ''}<span>${esc(it.label)}</span></button>`).join('');
  const btns = $$('button', m); let i = 0; items.filter(it => !it.hr).forEach((it, k) => { btns[k].onclick = e => { e.stopPropagation(); closeMenus(); it.act(); }; });
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect(); const mw = m.offsetWidth, mh = m.offsetHeight;
  let left = Math.min(r.left, window.innerWidth - mw - 8), top = r.bottom + 4; if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 4);
  m.style.left = Math.max(8, left) + 'px'; m.style.top = top + 'px';
  m.addEventListener('keydown', e => { if (e.key === 'Escape') { closeMenus(); anchor.focus(); } if (e.key === 'ArrowDown') { i = (i + 1) % btns.length; btns[i].focus(); e.preventDefault(); } if (e.key === 'ArrowUp') { i = (i - 1 + btns.length) % btns.length; btns[i].focus(); e.preventDefault(); } });
  if (btns[0]) btns[0].focus();
  setTimeout(() => { if (m.isConnected) document.addEventListener('click', closeMenus, { once: true }); }, 0);
}
function closeMenus() { $$('.menu').forEach(m => m.remove()); document.removeEventListener('click', closeMenus); }

/* ---------------- forms ---------------- */
function optList(options, v) {
  let grp = null; let out = (options || []).map(o => { const val = typeof o === 'object' ? o.value : o; const lab = typeof o === 'object' ? o.label : o; let pre = '';
    if (o && typeof o === 'object' && o.group !== undefined && o.group !== grp) { pre = (grp !== null ? '</optgroup>' : '') + `<optgroup label="${esc(o.group)}">`; grp = o.group; }
    return pre + `<option value="${esc(val)}" ${String(val) === String(v ?? '') ? 'selected' : ''}>${esc(lab)}</option>`; }).join('');
  if (grp !== null) out += '</optgroup>'; return out;
}
/* life areas + active projects in one dropdown; projects carry the value "proj:<id>" */
function areaOrProjectOptions(includeId) { const ps = typeof Store !== 'undefined' ? Store.all('projects').filter(p => !p.archived && (p.status !== 'Completed' || p.id === includeId)).sort((a, b) => (a.name || '').localeCompare(b.name || '')) : []; return AREA_OPTIONS.map(o => Object.assign({}, o, { group: 'Life areas' })).concat(ps.map(p => ({ value: 'proj:' + p.id, label: p.name, group: 'Projects' }))); }
function applyAreaOrProject(m) { const v = String(m.area || ''); if (v.startsWith('proj:')) { const p = Store.get('projects', v.slice(5)); m.projectId = p ? p.id : ''; m.area = p ? (p.area || 'other') : 'other'; } else if (Object.prototype.hasOwnProperty.call(m, '__ap')) { m.projectId = ''; } delete m.__ap; return m; }
function controlHtml(f, v, rec, idPrefix = 'f_') {
  const id = idPrefix + f.key; const req = f.required ? ' required' : '';
  const opts = typeof f.options === 'function' ? f.options(rec) : f.options;
  switch (f.type) {
    case 'textarea': return `<textarea class="textarea autogrow" id="${id}" name="${f.key}" placeholder="${esc(f.placeholder || '')}" rows="${f.rows || 2}"${req}>${esc(v ?? f.default ?? '')}</textarea>`;
    case 'select': return `<select class="select" id="${id}" name="${f.key}"${req}>${f.blank ? `<option value="">${esc(f.blank)}</option>` : ''}${optList(opts, v ?? f.default)}</select>`;
    case 'check': return `<label class="check"><input type="checkbox" id="${id}" name="${f.key}" ${v ? 'checked' : ''}> ${esc(f.text || f.label)}</label>`;
    case 'multiselect': return `<div class="chips" id="${id}">${(opts || []).map(o => { const val = typeof o === 'object' ? o.value : o; const lab = typeof o === 'object' ? o.label : o; return `<label class="chipcheck"><input type="checkbox" name="${f.key}" value="${esc(val)}" ${(v || []).map(String).includes(String(val)) ? 'checked' : ''}><span>${esc(lab)}</span></label>`; }).join('')}</div>`;
    case 'tags': return `<input class="input" id="${id}" name="${f.key}" value="${esc((v || []).join(', '))}" placeholder="${esc(f.placeholder || 'Comma-separated')}">`;
    case 'deadline': { // "No deadline" is the default; the date box only appears when you choose a deadline
      const dv = v || '';
      return `<div class="dl-pick"><div class="segmented" role="group" aria-label="${esc(f.label || 'Deadline')}"><button type="button" data-dl-set="none" aria-pressed="${!dv}">No deadline</button><button type="button" data-dl-set="date" aria-pressed="${!!dv}">Has a deadline</button></div><input class="input" type="date" id="${id}" name="${f.key}" value="${esc(dv)}" aria-label="Deadline date"${dv ? '' : ' hidden'}></div>`;
    }
    case 'date': case 'time': {
      const dv = v ?? (f.type === 'date' ? f.default : '') ?? ''; const word = f.type === 'date' ? 'date' : 'time';
      const input = `<input class="input" type="${f.type}" id="${id}" name="${f.key}" value="${esc(dv)}" placeholder="Add a ${word}"${dv ? '' : ' data-empty'}${req}>`;
      // optional dates get a clear button (iPhone's date picker has no way to remove a date once picked)
      return f.required ? input : `<div class="date-wrap">${input}<button type="button" class="date-clear" data-clear-date aria-label="Remove ${esc((f.label || word).toLowerCase())}" title="Remove"${dv ? '' : ' hidden'}>${icon('x')}</button></div>`;
    }
    case 'number': case 'money': return `<input class="input num" type="number" inputmode="decimal" step="${f.step || (f.type === 'money' ? '0.01' : 'any')}" id="${id}" name="${f.key}" value="${esc(v ?? f.default ?? '')}" placeholder="${esc(f.placeholder || '')}"${req} ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''}>`;
    case 'url': return `<input class="input" type="url" inputmode="url" id="${id}" name="${f.key}" value="${esc(v ?? '')}" placeholder="${esc(f.placeholder || 'https://')}"${req}>`;
    case 'custom': return f.render(v, rec);
    case 'static': return `<div class="small muted">${f.html}</div>`;
    default: return `<input class="input" type="text" id="${id}" name="${f.key}" value="${esc(v ?? f.default ?? '')}" placeholder="${esc(f.placeholder || '')}"${req} ${f.list ? `list="${f.list}"` : ''} autocomplete="off">`;
  }
}
function fieldHtml(f, v, rec) {
  const id = 'f_' + f.key;
  const label = `<label for="${id}">${esc(f.label)}${f.required ? ' <span class="faint">*</span>' : ''}</label>`;
  const help = f.help ? `<span class="help">${esc(f.help)}</span>` : '';
  if (f.type === 'check') return `<div class="field ${f.span ? 'span' : ''}">${f.text ? label : '<span class="label">&nbsp;</span>'}${controlHtml(f, v, rec)}${help}</div>`;
  if (f.type === 'static') return `<div class="field ${f.span ? 'span' : ''}">${label}${controlHtml(f, v, rec)}</div>`;
  return `<div class="field ${f.span || f.type === 'textarea' ? 'span' : ''}">${label}${controlHtml(f, v, rec)}${help}</div>`;
}
function autogrow(ta) { if (!ta) return; ta.style.height = 'auto'; ta.style.height = Math.max(ta.scrollHeight, 24) + 'px'; }
function readForm(form, fields) {
  const out = {};
  fields.forEach(f => {
    if (f.type === 'static') return;
    if (f.type === 'custom') { out[f.key] = f.read(form); return; }
    if (f.type === 'check') { const el = form.querySelector(`[name="${f.key}"]`); out[f.key] = !!(el && el.checked); return; }
    if (f.type === 'multiselect') { out[f.key] = $$(`[name="${f.key}"]:checked`, form).map(x => x.value); return; }
    const el = form.querySelector(`[name="${f.key}"]`); if (!el) return;
    let v = el.value;
    if (f.type === 'tags') v = v.split(',').map(s => s.trim()).filter(Boolean);
    else if (f.type === 'number' || f.type === 'money') v = v === '' ? null : Number(v);
    else if (typeof v === 'string') v = v.trim();
    out[f.key] = v;
  });
  return out;
}
function formModal({ title, fields, values = {}, onSave, submitLabel = 'Save', extraFoot = '', size = '', onMount }) {
  const quick = fields.filter(f => !f.more), more = fields.filter(f => f.more);
  const html = `<form id="recform" novalidate><div class="form-grid">${quick.map(f => fieldHtml(f, values[f.key], values)).join('')}</div>
    ${more.length ? `<details class="more-details"><summary>${icon('chevron')} More details</summary><div class="form-grid">${more.map(f => fieldHtml(f, values[f.key], values)).join('')}</div></details>` : ''}
    <button type="submit" class="sr-only">Save</button></form>`;
  const h = Modal.open({ title, html, size, foot: `<div class="left">${extraFoot}</div><button class="btn" type="button" data-close>Cancel</button><button class="btn primary" type="button" data-save>${esc(submitLabel)}</button>` });
  const form = $('#recform', h.el);
  const more_ = $('.more-details', h.el);
  if (more_ && more.some(f => values[f.key] != null && values[f.key] !== '' && !(Array.isArray(values[f.key]) && !values[f.key].length) && values[f.key] !== false)) more_.open = true;
  let busy = false;
  const save = () => {
    if (busy) return;
    const missing = fields.find(f => f.required && !f.more && (() => { const v = readForm(form, [f])[f.key]; return v == null || v === '' || (Array.isArray(v) && !v.length); })());
    if (missing) { const el = form.querySelector(`[name="${missing.key}"]`); if (el) { el.focus(); el.reportValidity && el.reportValidity(); } toast(`${missing.label} is required`); return; }
    busy = true; const vals = readForm(form, fields);
    const r = onSave(vals, h); if (r !== false) h.close(); else busy = false;
  };
  $('[data-save]', h.el).onclick = save;
  form.addEventListener('submit', e => { e.preventDefault(); save(); });
  form.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); save(); } });
  if (onMount) onMount(h.el, h);
  return h;
}

/* ---------------- schemas & generic record actions ---------------- */
const Schemas = {};
const Actions = {
  edit(d) { openRecord(d.col, d.id); },
  dup(d) { const r = Store.get(d.col, d.id); if (!r) return; const c = Object.assign({}, r, { id: undefined, createdAt: undefined, completedAt: undefined, demo: false }); const tk = (Schemas[d.col] || {}).titleKey || 'title'; if (c[tk]) c[tk] = c[tk] + ' (copy)'; if (c.status === 'Done') c.status = 'Next'; const s = Store.put(d.col, c); toast('Duplicated', { undo: () => Store.remove(d.col, s.id) }); },
  archive(d) { const r = Store.get(d.col, d.id); if (!r) return; Store.patch(d.col, d.id, { archived: !r.archived }); toast(r.archived ? 'Restored' : 'Archived', { undo: () => Store.patch(d.col, d.id, { archived: !!r.archived }) }); },
  async del(d) { const r = Store.get(d.col, d.id); if (!r) return; const s = Schemas[d.col] || {}; const ok = await confirmDialog({ title: `Delete this ${(s.label || 'record').toLowerCase()}?`, text: 'This removes it permanently. You can undo for a few seconds afterwards.', confirmLabel: 'Delete' }); if (!ok) return; Modal.closeAll(); Store.remove(d.col, d.id); if (s.afterDelete) s.afterDelete(r); toast('Deleted', { undo: () => { Store.put(d.col, r); } }); },
  recMenu(d, el) { const r = Store.get(d.col, d.id); if (!r) return; const s = Schemas[d.col] || {}; const items = (s.menu ? s.menu(r) : []).concat([{ label: 'Duplicate', icon: 'copy', act: () => Actions.dup(d) }, { label: r.archived ? 'Restore from archive' : 'Archive', icon: 'archive', act: () => Actions.archive(d) }, { hr: true }, { label: 'Delete', icon: 'trash', danger: true, act: () => Actions.del(d) }]); openMenu(el, items); },
  nav(d) { App.go(d.page, d); },
  new(d) { const defaults = {}; Object.keys(d).forEach(k => { if (!['act', 'col'].includes(k)) defaults[k] = d[k]; }); openRecord(d.col, null, defaults); },
  capture() { QuickCapture.open(); },
  search() { openSearch(); },
  more() { App.moreSheet(); },
  theme(d) { App.setTheme(d.theme); },
  tab(d) { UI.set(d.scope || App.route, d.tab); bump(); },
  toggleUi(d) { UI.set(d.k, !UI.get(d.k)); bump(); },
  setUi(d) { UI.set(d.k, d.v); bump(); },
  pin(d) { const s = Settings.get(); const p = s.pinned.includes(d.page) ? s.pinned.filter(x => x !== d.page) : s.pinned.concat(d.page); Settings.set({ pinned: p }); toast(s.pinned.includes(d.page) ? 'Unpinned' : 'Pinned to sidebar'); App.renderNav(); },
  openUrl(d) { window.open(d.url, '_blank', 'noopener'); },
  copy(d, el) { const text = d.text != null ? d.text : (d.sel ? ($(d.sel) || {}).value : ''); navigator.clipboard.writeText(text).then(() => toast('Copied')).catch(() => { const ta = $(d.sel); if (ta) { ta.focus(); ta.select(); } toast('Select the text and copy it'); }); },
};
const UI = { s: {}, get(k) { return this.s[k]; }, set(k, v) { this.s[k] = v; if (typeof Session !== 'undefined') Session.save(); } };

/* ---------------- session: reopen exactly where you left off ---------------- */
const Session = {
  KEY: 'hub.session', t: null,
  save() { clearTimeout(this.t); this.t = setTimeout(() => this.write(), 250); },
  noteRecord() { this.save(); },
  write() {
    try {
      const ui = {}; Object.keys(UI.s).forEach(k => { const v = UI.s[k]; if (v == null || ['string', 'number', 'boolean'].includes(typeof v) || Array.isArray(v)) ui[k] = v; });
      const st = { at: Date.now(), route: App.route, ui, scroll: Math.round(window.scrollY || 0), rv: typeof RecordView !== 'undefined' ? RecordView.sessionState() : null, ci: typeof CheckIn !== 'undefined' ? CheckIn.openDate() : null };
      localStorage.setItem(this.KEY, JSON.stringify(st));
    } catch (e) { /* storage unavailable */ }
  },
  read() { try { const s = JSON.parse(localStorage.getItem(this.KEY) || 'null'); if (s && Date.now() - (s.at || 0) < 21 * 86400000) return s; } catch (e) {} return null; },
};

/* ---------------- router & shell ---------------- */
const Pages = {}; const PageOrder = [];
function registerPage(def) { Pages[def.id] = def; PageOrder.push(def.id); }
const App = {
  started: false, route: 'home', params: {},
  go(page, params = {}) {
    if (!Pages[page]) page = 'home';
    this.params = params; this.route = page; this.renderPage(); window.scrollTo({ top: 0 }); Session.save(); this.peekSidebar(false);
    try { if (location.hash.slice(1) !== page) { if (history.pushState) history.pushState(null, '', '#' + page); else location.hash = page; } } catch (e) { try { location.hash = page; } catch (e2) {} }
  },
  init() {
    this.started = true; this.renderShell();
    window.addEventListener('hashchange', () => { const p = location.hash.slice(1) || 'home'; if (p !== this.route && Pages[p]) { this.route = p; this.params = {}; this.renderPage(); window.scrollTo({ top: 0 }); } });
    window.addEventListener('popstate', () => { const p = location.hash.slice(1) || 'home'; if (p !== this.route && Pages[p]) { this.route = p; this.params = {}; this.renderPage(); } });
    let start = this.startRoute || 'home'; try { if (location.hash.slice(1)) start = location.hash.slice(1); } catch (e) {}
    this.route = Pages[start] ? start : 'home';
    this.renderPage();
    this.wireSidebar();
    document.addEventListener('click', e => {
      const el = e.target.closest('[data-act]'); if (!el) return;
      if (e.target.closest('a[href^="http"]')) return;
      const act = el.dataset.act; if (Actions[act]) { e.preventDefault(); Actions[act](el.dataset, el, e); }
    });
    document.addEventListener('change', e => { const el = e.target.closest('[data-bind]'); if (el) { clearTimeout(el._bt); bindChange(el); } });
    const markEmpty = e => { const t = e.target; if (t && (t.type === 'date' || t.type === 'time')) { t.toggleAttribute('data-empty', !t.value); const x = t.parentElement && t.parentElement.querySelector('[data-clear-date]'); if (x) x.hidden = !t.value; } };
    document.addEventListener('click', e => {
      const b = e.target.closest('[data-dl-set]'); if (!b) return; e.preventDefault(); e.stopPropagation();
      const wrap = b.closest('.dl-pick'); const inp = $('input', wrap); const none = b.dataset.dlSet === 'none';
      $$('[data-dl-set]', wrap).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      inp.hidden = none;
      if (none) { if (inp.value) { inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); } }
      else { inp.focus(); try { if (!inp.value && inp.showPicker) inp.showPicker(); } catch (err) { /* older browsers: the box is there to tap */ } }
    }, true);
    document.addEventListener('click', e => { const x = e.target.closest('[data-clear-date]'); if (!x) return; e.preventDefault(); e.stopPropagation(); const inp = x.parentElement.querySelector('input'); if (!inp || !inp.value) return; inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); }, true);
    document.addEventListener('input', markEmpty, true); document.addEventListener('change', markEmpty, true);
    document.addEventListener('input', e => { const el = e.target.closest && e.target.closest('[data-bind]'); if (!el || el.type === 'checkbox' || el.tagName === 'SELECT') return; clearTimeout(el._bt); el._bt = setTimeout(() => bindChange(el, true), 500); });
    document.addEventListener('toggle', e => { const d = e.target; if (d && d.dataset && d.dataset.ukey) { UI.s['open:' + d.dataset.ukey] = d.open; Session.save(); } }, true);
    document.addEventListener('input', e => { if (e.target.matches && e.target.matches('textarea.autogrow')) autogrow(e.target); });
    let scT = null; window.addEventListener('scroll', () => { clearTimeout(scT); scT = setTimeout(() => Session.save(), 300); }, { passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (typeof RecordView !== 'undefined') RecordView.flush(); Session.write(); } });
    window.addEventListener('pagehide', () => { if (typeof RecordView !== 'undefined') RecordView.flush(); Session.write(); });
    document.addEventListener('keydown', e => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !e.target.closest('.be')) { e.preventDefault(); openSearch(); }
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') { e.preventDefault(); App.setSidebarMode(App.sidebarMode() === 'auto' ? 'pinned' : 'auto'); }
      if (e.key === 'Escape') {
        const hadMenu = !!document.querySelector('.menu'); closeMenus();
        // Escape closes the top window even when focus has wandered outside it
        if (!hadMenu && !e.defaultPrevented) { const top = Modal.stack[Modal.stack.length - 1]; if (top) { if (!top.el.contains(e.target)) top.close(); } else if (typeof RecordView !== 'undefined' && RecordView.current && !RecordView.current.el.contains(e.target)) RecordView.close(); }
      }
      if (e.target.matches('[data-bind]') && e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { e.target.blur(); }
    });
    document.addEventListener('keydown', e => { const el = e.target.closest('[data-enter]'); if (el && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const act = el.dataset.enter; if (Actions[act]) Actions[act](el.dataset, el, e); } });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { bump(); if (typeof Reminders !== "undefined") Reminders.tick(); } });
  },
  sidebarMode() { let m = null; try { m = localStorage.getItem('hub.sidebar'); } catch (e) {} return m === 'auto' ? 'auto' : 'pinned'; },
  setSidebarMode(m) { try { localStorage.setItem('hub.sidebar', m); } catch (e) {} document.body.classList.toggle('sb-auto', m === 'auto'); this.peekSidebar(false); this.renderSidebarToggle(); toast(m === 'auto' ? 'Sidebar hides — move to the left edge to show it' : 'Sidebar pinned open'); },
  renderSidebarToggle() { const b = $('#sbMode'); if (!b) return; const auto = this.sidebarMode() === 'auto'; const peek = $('#sidebar') && $('#sidebar').classList.contains('peek'); b.innerHTML = auto ? icon('dright') : icon('dleft'); b.setAttribute('aria-label', auto ? 'Keep sidebar open' : 'Hide sidebar (shows when you hover the left edge)'); b.title = auto ? 'Keep sidebar open (Ctrl/⌘ \\)' : 'Hide sidebar — it appears when you hover the left edge (Ctrl/⌘ \\)'; },
  peekSidebar(on) { const sb = $('#sidebar'); if (!sb) return; clearTimeout(this._peekT); if (on && this.sidebarMode() === 'auto') sb.classList.add('peek'); else sb.classList.remove('peek'); },
  wireSidebar() {
    const sb = $('#sidebar'), hot = $('#sbHot'), btn = $('#sbPeek'); if (!sb) return;
    document.body.classList.toggle('sb-auto', this.sidebarMode() === 'auto'); this.renderSidebarToggle();
    const show = () => { if (this.sidebarMode() === 'auto') { clearTimeout(this._peekT); sb.classList.add('peek'); } };
    const hideSoon = () => { if (this.sidebarMode() !== 'auto') return; clearTimeout(this._peekT); this._peekT = setTimeout(() => { if (!sb.matches(':hover') && !sb.contains(document.activeElement)) sb.classList.remove('peek'); }, 280); };
    hot.addEventListener('mouseenter', show); hot.addEventListener('mouseleave', hideSoon); sb.addEventListener('mouseenter', show); sb.addEventListener('mouseleave', hideSoon);
    document.addEventListener('mousemove', e => { if (sb.classList.contains('peek') && e.clientX > sb.offsetWidth + 24 && !sb.contains(document.activeElement)) hideSoon(); }, { passive: true });
    if (btn) { btn.addEventListener('mouseenter', show); btn.addEventListener('mouseleave', hideSoon); btn.addEventListener('click', () => { if (sb.classList.contains('peek')) sb.classList.remove('peek'); else { show(); const f = $('.nav-item[aria-current="page"]', sb) || $('.nav-item', sb); if (f) f.focus({ preventScroll: true }); } }); }
    sb.addEventListener('focusout', () => setTimeout(() => { if (!sb.contains(document.activeElement) && !sb.matches(':hover')) sb.classList.remove('peek'); }, 50));
    sb.addEventListener('keydown', e => { if (e.key === 'Escape') { sb.classList.remove('peek'); if (btn) btn.focus(); } });
    document.addEventListener('pointerdown', e => { if (sb.classList.contains('peek') && !sb.contains(e.target) && e.target !== btn && !(btn && btn.contains(e.target))) sb.classList.remove('peek'); });
    $('#sbMode').addEventListener('click', () => this.setSidebarMode(this.sidebarMode() === 'auto' ? 'pinned' : 'auto'));
  },
  renderShell() {
    const root = $('#app');
    root.innerHTML = `
      <div class="sb-hot" id="sbHot" aria-hidden="true"></div>
      <nav class="sidebar" id="sidebar" aria-label="Main">
        <div class="brand"><span class="mark">S</span><span class="grow">Life Hub</span><button class="btn icon ghost sm sb-mode" id="sbMode" type="button"></button></div>
        <div id="navgroups"></div>
        <div class="sidebar-foot">
          <div class="segmented" role="group" aria-label="Theme" id="themeSeg"></div>
          <div class="status-line"><span class="dot"></span><span>Loading…</span></div>
        </div>
      </nav>
      <div class="main" id="main">
        <header class="topbar"><button class="btn icon ghost sb-peek" id="sbPeek" type="button" aria-label="Show sidebar">${icon('menu')}</button><div class="title grow truncate" id="pageTitle"></div><button type="button" class="tt-pill" id="ttPill" data-act="nav" data-page="time" hidden></button><div class="status-line small" id="topStatus"><span class="dot"></span><span></span></div><button class="btn icon ghost" type="button" data-act="search" aria-label="Search (Ctrl+K)">${icon('search')}</button><button class="btn primary sm" type="button" data-act="capture">${icon('plus')}<span>Capture</span></button></header>
        <main class="content" id="content"></main>
      </div>
      <nav class="bottomnav" aria-label="Mobile">
        <button type="button" data-act="nav" data-page="home">${icon('home')}Home</button>
        <button type="button" data-act="nav" data-page="tasks">${icon('tasks')}Tasks</button>
        <button type="button" data-act="nav" data-page="calendar">${icon('calendar')}Calendar</button>
        <button type="button" class="capture" data-act="capture">${icon('plus')}Capture</button>
        <button type="button" data-act="more">${icon('more')}More</button>
      </nav>`;
    this.renderNav();
  },
  navGroups() {
    const s = Settings.get();
    const pinned = (s.pinned || []).filter(p => Pages[p] && !hiddenModule(p));
    const main = ['home', 'tasks', 'projects', 'calendar', 'time', 'files'].filter(p => Pages[p] && !hiddenModule(p));
    const areas = AREAS.map(a => a.page).filter(p => !hiddenModule(p));
    const sys = ['start', 'settings'];
    const projs = typeof Projects !== 'undefined' && !hiddenModule('projects') ? Projects.active().sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(p => ({ proj: p })) : [];
    return [{ label: 'Pinned', items: pinned }, { label: '', items: main }, { label: 'Life areas', items: areas }, { label: 'Projects', items: projs, projects: true }, { label: '', items: sys }].filter(g => g.items.length || g.projects);
  },
  renderNav() {
    const g = $('#navgroups'); if (!g) return;
    g.innerHTML = this.navGroups().map(gr => `<div class="nav-group">${gr.label ? `<div class="nav-label">${esc(gr.label)}${gr.projects ? `<button type="button" class="nav-add" data-act="projectNew" aria-label="New project" title="New project">${icon('plus')}</button>` : ''}</div>` : ''}${gr.items.map(p => { if (p && p.proj) { const x = p.proj; const cur = this.route === 'projects' && UI.get('projectOpen') === x.id; return `<button class="nav-item nav-proj" type="button" data-act="projectOpen" data-id="${x.id}" ${cur ? 'aria-current="page"' : ''} title="${esc(x.name)}"><span class="nav-dot" style="background:${Projects.color(x)}"></span><span>${esc(x.name)}</span></button>`; } const pg = Pages[p]; return `<button class="nav-item" type="button" data-act="nav" data-page="${p}" ${p === this.route ? 'aria-current="page"' : ''} title="${esc(pg.title)}">${icon(pg.icon)}<span>${esc(pg.title)}</span></button>`; }).join('')}</div>`).join('');
    $('#themeSeg').innerHTML = this.themeButtons();
    $$('.bottomnav [data-page]').forEach(b => { if (b.dataset.page === this.route) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  },
  renderPage() {
    const page = Pages[this.route] || Pages.home;
    const content = $('#content'); if (!content) return;
    const y = window.scrollY; const active = document.activeElement; const activeId = active && active.id && content.contains(active) ? active.id : null;
    const keep = activeId && (active.tagName === 'TEXTAREA' || (active.tagName === 'INPUT' && /^(text|search|url|email|number|tel|)$/.test(active.type))) ? { v: active.value, a: active.selectionStart, b: active.selectionEnd } : null;
    $('#pageTitle').textContent = page.title; document.title = `${page.title} · Saahim's Life Hub`;
    if (typeof Charts !== 'undefined') Charts.reset();
    try { content.innerHTML = page.render(this.params); } catch (e) { console.error(e); content.innerHTML = `<div class="notice danger">This section hit an error: ${esc(e.message)}. Reload the page; your data is unaffected.</div>`; }
    if (page.mount) { try { page.mount(content, this.params); } catch (e) { console.error(e); } }
    if (typeof decorateAreaFiles === 'function') { try { decorateAreaFiles(content, this.route); } catch (e) { console.error(e); } }
    if (typeof Charts !== 'undefined') try { Charts.hydrate(content); } catch (e) { console.error(e); }
    this.renderNav();
    if (activeId && $('#' + CSS.escape(activeId))) { const el = $('#' + CSS.escape(activeId)); if (keep && el.value !== keep.v) el.value = keep.v; if (el !== document.activeElement) try { el.focus({ preventScroll: true }); } catch (e) {} if (keep) try { el.setSelectionRange(keep.a, keep.b); } catch (e) {} }
    $$('textarea.autogrow', content).forEach(autogrow);
    window.scrollTo({ top: y });
    SaveStatus.refresh();
  },
  /* kept on this device, never synced; theme-init.js applies it before the first paint */
  THEMES: { locked: { label: 'Locked In', bar: '#050505' }, mission: { label: 'Mission Control', bar: '#0a0e13' } },
  theme() { const t = document.documentElement.getAttribute('data-theme'); return this.THEMES[t] ? t : 'locked'; },
  themeButtons() { return Object.entries(this.THEMES).map(([id, t]) => `<button type="button" data-act="theme" data-theme="${id}" aria-pressed="${id === this.theme()}">${t.label}</button>`).join(''); },
  setTheme(t) {
    if (!this.THEMES[t]) t = 'locked';
    try { localStorage.setItem('station.theme', t); } catch (e) {}
    document.documentElement.setAttribute('data-theme', t); const bar = $('meta[name="theme-color"]'); if (bar) bar.setAttribute('content', this.THEMES[t].bar);
    $$('[data-act="theme"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.theme === t)));
  },
  moreSheet() {
    const groups = this.navGroups();
    const h = Modal.open({ title: 'Go to', html: `<div class="stack">${groups.map(g => `<div>${g.label ? `<div class="eyebrow mb">${esc(g.label)}</div>` : ''}<div class="area-cards">${g.items.map(p => p && p.proj ? `<button class="area-card" type="button" data-act="projectOpen" data-id="${p.proj.id}"><span class="ic" style="background:var(--surface-3)"><span class="pj-dot" style="--pc:${Projects.color(p.proj)}"></span></span><span class="nm">${esc(p.proj.name)}</span></button>` : `<button class="area-card" type="button" data-act="nav" data-page="${p}"><span class="ic" style="background:var(--accent-soft);color:var(--accent-ink)">${icon(Pages[p].icon)}</span><span class="nm">${esc(Pages[p].title)}</span></button>`).join('')}</div></div>`).join('')}
      <div class="row between"><button class="btn" type="button" data-act="search">${icon('search')} Search</button><div class="segmented" role="group" aria-label="Theme">${this.themeButtons()}</div></div>
      <div class="status-line"><span class="dot"></span><span></span></div></div>` });
    SaveStatus.refresh();
    h.el.addEventListener('click', e => { if (e.target.closest('[data-act="nav"],[data-act="search"],[data-act="projectOpen"]')) setTimeout(() => h.close(), 0); });
  },
};
function bindChange(el, quiet) {
  const [col, id, field] = el.dataset.bind.split('|');
  let v = el.type === 'checkbox' ? el.checked : el.value;
  if (el.type === 'number') v = v === '' ? null : Number(v);
  if (quiet && el._lastBound === v) return; el._lastBound = v;
  const opts = quiet ? { silent: true } : undefined;
  if (col === 'single') Store.setSingle(id, { [field]: v }, opts);
  else if (col === 'settings') Store.setSingle('settings', Object.assign({}, Store.single('settings'), { [field]: v }), opts);
  else if (!Store.raw(col, id)) Store.put(col, { id, [field]: v }, opts);
  else Store.patch(col, id, { [field]: v }, opts);
  if (quiet) { Sync.schedule(); SaveStatus.saving(); }
}

/* ---------------- quick capture & search ---------------- */
const QuickCapture = {
  items: [],
  register(item) { this.items.push(item); },
  open() {
    const items = this.items.filter(it => !it.module || !hiddenModule(it.module));
    const h = Modal.open({ title: 'Quick capture', html: `<p class="muted small mb">Jot it down now; sort it later.</p><div class="area-cards">${items.map((it, i) => `<button class="area-card" type="button" data-qc="${i}"><span class="ic" style="background:var(--accent-soft);color:var(--accent-ink)">${icon(it.icon)}</span><span class="nm">${esc(it.label)}</span><span class="sub">${esc(it.desc || '')}</span></button>`).join('')}</div>` });
    h.el.addEventListener('click', e => { const b = e.target.closest('[data-qc]'); if (!b) return; h.close(); items[+b.dataset.qc].act(); });
  },
};
const SearchSources = [];
function registerSearch(fn) { SearchSources.push(fn); }
function openSearch() {
  const ov = document.createElement('div'); ov.className = 'search-box';
  ov.innerHTML = `<div class="search-panel" role="dialog" aria-label="Search"><input class="input" id="globalSearch" placeholder="Search tasks, projects, notes, papers, recipes, writing…" autocomplete="off"><div class="search-results" id="searchResults"><div class="empty small">Type to search everything.</div></div></div>`;
  document.body.appendChild(ov);
  const input = $('#globalSearch', ov), results = $('#searchResults', ov);
  const close = () => ov.remove();
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  ov.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  let hits = [];
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    if (q.length < 2) { results.innerHTML = '<div class="empty small">Type at least two characters.</div>'; return; }
    hits = []; SearchSources.forEach(fn => { try { hits.push(...fn(q)); } catch (e) {} });
    hits = hits.slice(0, 40);
    results.innerHTML = hits.length ? hits.map((h, i) => `<button type="button" data-i="${i}"><span class="k">${esc(h.kind)}</span><span class="grow truncate">${esc(h.title)}</span><span class="small faint">${esc(h.sub || '')}</span></button>`).join('') : '<div class="empty small">No matches.</div>';
  });
  results.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; close(); hits[+b.dataset.i].open(); });
  input.addEventListener('keydown', e => { if (e.key === 'ArrowDown') { const b = $('button', results); if (b) b.focus(); e.preventDefault(); } if (e.key === 'Enter' && hits[0]) { close(); hits[0].open(); } });
  results.addEventListener('keydown', e => { const b = e.target.closest('button'); if (!b) return; if (e.key === 'ArrowDown' && b.nextElementSibling) { b.nextElementSibling.focus(); e.preventDefault(); } if (e.key === 'ArrowUp') { (b.previousElementSibling || input).focus(); e.preventDefault(); } });
  setTimeout(() => input.focus(), 20);
}
function matchText(q, ...fields) { return fields.some(f => String(f || '').toLowerCase().includes(q)); }

/* ---------------- drag & drop helper ---------------- */
function enableDnD(root, { item, zone, onDrop }) {
  if (!root) return;
  let dragId = null;
  root.addEventListener('dragstart', e => { const it = e.target.closest(item); if (!it) return; dragId = it.dataset.dragid; it.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', dragId); } catch (x) {} });
  root.addEventListener('dragend', e => { const it = e.target.closest(item); if (it) it.classList.remove('dragging'); $$('.over', root).forEach(z => z.classList.remove('over')); });
  root.addEventListener('dragover', e => { const z = e.target.closest(zone); if (!z) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; z.classList.add('over'); });
  root.addEventListener('dragleave', e => { const z = e.target.closest(zone); if (z && !z.contains(e.relatedTarget)) z.classList.remove('over'); });
  root.addEventListener('drop', e => { const z = e.target.closest(zone); if (!z) return; e.preventDefault(); z.classList.remove('over'); const id = dragId || e.dataTransfer.getData('text/plain'); if (id) onDrop(id, z.dataset.zone, z); dragId = null; });
}

/* ---------------- media (images as compressed data URLs) ---------------- */
function readImageFile(file, maxPx = 1000) {
  return new Promise((res, rej) => {
    if (!file || !file.type.startsWith('image/')) return rej(new Error('Choose an image file'));
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let w = img.width, h = img.height; const s = Math.min(1, maxPx / Math.max(w, h)); w = Math.round(w * s); h = Math.round(h * s);
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
      let q = 0.8, out = c.toDataURL('image/jpeg', q);
      while (out.length > 190000 && q > 0.35) { q -= 0.12; out = c.toDataURL('image/jpeg', q); }
      if (out.length > 200000) return rej(new Error('Image is too large even after shrinking; try a smaller one.'));
      res(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Could not read that image')); };
    img.src = url;
  });
}
function pickImage(onReady, maxPx) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = async () => { const f = inp.files[0]; if (!f) return; try { const d = await readImageFile(f, maxPx); onReady(d); } catch (e) { toast(e.message); } };
  inp.click();
}

/* ---------------- shared small renderers ---------------- */
function openAttr(key, dflt) { const v = UI.get('open:' + key); return (v == null ? dflt : v) ? 'open' : ''; }
function emptyState(text, action) { return `<div class="empty">${icon('sparkle')}<p>${esc(text)}</p>${action ? action : ''}</div>`; }
function inlineText(col, id, field, value, placeholder = '', cls = '') { return `<input class="input inline ${cls}" id="in_${col}_${id}_${field}" data-bind="${col}|${id}|${field}" value="${esc(value || '')}" placeholder="${esc(placeholder)}">`; }
function inlineArea(col, id, field, value, placeholder = '', rows = 3) { return `<textarea class="textarea" id="ta_${col}_${id}_${field}" rows="${rows}" data-bind="${col}|${id}|${field}" placeholder="${esc(placeholder)}">${esc(value || '')}</textarea>`; }
function tabsHtml(scope, tabs, current) { return `<div class="tabs" role="tablist">${tabs.map(t => `<button type="button" role="tab" aria-selected="${t.id === current}" data-act="tab" data-scope="${scope}" data-tab="${t.id}">${esc(t.label)}${t.count != null ? ` <span class="faint num">${t.count}</span>` : ''}</button>`).join('')}</div>`; }
function menuBtn(col, id, cls = 'sm') { return `<button class="btn icon ghost ${cls}" type="button" data-act="recMenu" data-col="${col}" data-id="${id}" aria-label="More actions">${icon('more')}</button>`; }
function bar(pct, cls = '') { const p = Math.max(0, Math.min(100, pct || 0)); return `<div class="progress ${cls}" role="progressbar" aria-valuenow="${Math.round(p)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p}%"></i></div>`; }
function demoTag(r) { return r && r.demo ? '<span class="pill">Example</span>' : ''; }
function monthNav(scope, key) { return `<div class="row-nw"><button class="btn icon ghost sm" type="button" data-act="setUi" data-k="${scope}" data-v="${D.addMonths(key, -1)}" aria-label="Previous month">${icon('chevronl')}</button><strong style="min-width:140px;text-align:center">${esc(D.monthLabel(key))}</strong><button class="btn icon ghost sm" type="button" data-act="setUi" data-k="${scope}" data-v="${D.addMonths(key, 1)}" aria-label="Next month">${icon('chevron')}</button>${key !== D.monthKey(D.today()) ? `<button class="btn ghost sm" type="button" data-act="setUi" data-k="${scope}" data-v="${D.monthKey(D.today())}">This month</button>` : ''}</div>`; }

