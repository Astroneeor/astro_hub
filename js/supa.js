/* ===== supa.js ===== */
/* Cloud sync for the standalone app: your own private Supabase database.
   Talks to Supabase's REST endpoints directly (no extra library).
   Every row is locked to the signed-in user by row-level security. */
'use strict';

const Supa = {
  KEY: 'hub.supa', SINCE: 'hub.supa.since',
  timer: null, poll: null, busy: false, again: false, lastSync: 0,
  cfg() { try { return JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch (e) { return null; } },
  save(c) { try { localStorage.setItem(this.KEY, JSON.stringify(c)); } catch (e) {} },
  signedIn() { const c = this.cfg(); return !!(c && c.url && c.key && c.refresh); },
  base(c) { return c.url.trim().replace(/\/+$/, ''); },
  async authCall(c, path, body) {
    let r; try { r = await fetch(this.base(c) + '/auth/v1/' + path, { method: 'POST', headers: { apikey: c.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
    catch (e) { throw new Error('Could not reach Supabase. Check the Project URL and your internet connection.'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const msg = j.error_description || j.msg || j.message || j.error || ''; const err = new Error(/invalid api key|no api key/i.test(msg) ? 'Supabase rejected the key. Copy the publishable (or anon) key again.' : /invalid login/i.test(msg) ? 'Email or password is wrong.' : /not confirmed/i.test(msg) ? 'This email is not confirmed yet. Click the link Supabase emailed you, or turn off "Confirm email" (setup step 4), then sign in.' : (msg || 'Supabase said no (' + r.status + ').')); err.status = r.status; throw err; }
    return j;
  },
  setSession(c, s) { c.access = s.access_token; c.refresh = s.refresh_token; c.exp = Date.now() + (s.expires_in || 3600) * 1000; c.userId = (s.user && s.user.id) || c.userId; this.save(c); },
  async signIn({ url, key, email, password, create }) {
    url = (url || '').trim(); key = (key || '').trim(); email = (email || '').trim();
    if (!/^https:\/\/.+/.test(url)) throw new Error('The Project URL should start with https:// (e.g. https://abcd1234.supabase.co).');
    if (!key) throw new Error('Paste the publishable (or anon) key.');
    if (!email || !password) throw new Error('Enter your email and a password.');
    const c = { url, key, email };
    if (create) {
      const s = await this.authCall(c, 'signup', { email, password });
      if (!s.access_token) throw new Error('Account created. Supabase wants the email confirmed first: click the link in the email it sent (or turn off "Confirm email", setup step 4), then tap Sign in.');
      this.setSession(c, s);
    } else this.setSession(c, await this.authCall(c, 'token?grant_type=password', { email, password }));
    try { localStorage.removeItem(this.SINCE); } catch (e) {}
    return c;
  },
  signOut() { const c = this.cfg(); if (c) { delete c.access; delete c.refresh; delete c.exp; this.save(c); } clearInterval(this.poll); Sync.backend = null; Sync.status = 'off'; Sync.detail = 'Signed out of cloud sync. Data stays on this device.'; SaveStatus.refresh(); bump(); },
  async token(force) {
    const c = this.cfg(); if (!c || !c.refresh) throw Object.assign(new Error('Signed out'), { signedOut: true });
    if (!force && c.access && c.exp - 60000 > Date.now()) return c.access;
    try { this.setSession(c, await this.authCall(c, 'token?grant_type=refresh_token', { refresh_token: c.refresh })); return c.access; }
    catch (e) { if (e.status === 400 || e.status === 401) { this.signOut(); throw Object.assign(new Error('Your sign-in expired. Sign in again under Settings → Cloud sync.'), { signedOut: true }); } throw e; }
  },
  async rest(method, pathQuery, body, prefer) {
    const c = this.cfg();
    for (let attempt = 0; attempt < 2; attempt++) {
      const tok = await this.token(attempt > 0);
      const headers = { apikey: c.key, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }; if (prefer) headers.Prefer = prefer;
      let r; try { r = await fetch(this.base(c) + '/rest/v1/' + pathQuery, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }); }
      catch (e) { throw new Error('Offline or Supabase unreachable — changes are kept on this device and sent later.'); }
      if (r.status === 401 && attempt === 0) continue;
      if (!r.ok) { const j = await r.json().catch(() => ({})); const msg = j.message || j.hint || ('HTTP ' + r.status); throw new Error(/relation .*records.* does not exist|Could not find the table/i.test(msg) ? 'The "records" table is missing. Run the setup SQL (step 3) in Supabase.' : msg); }
      return r.status === 204 ? null : r.json().catch(() => null);
    }
  },
  /* Storage (for the Apple Calendar link) */
  publicUrl(path) { return this.base(this.cfg()) + '/storage/v1/object/public/' + path; },
  async storage(method, path, body, headers = {}) {
    const c = this.cfg();
    for (let attempt = 0; attempt < 2; attempt++) {
      const tok = await this.token(attempt > 0);
      let r; try { r = await fetch(this.base(c) + '/storage/v1/object/' + path, { method, headers: Object.assign({ apikey: c.key, Authorization: 'Bearer ' + tok }, headers), body, cache: 'no-store' }); }
      catch (e) { throw new Error('Offline or Supabase unreachable — the calendar link updates when you are back online.'); }
      const j = r.ok ? null : await r.json().catch(() => ({}));
      const msg = j ? String(j.message || j.error || ('HTTP ' + r.status)) : '';
      if (!r.ok && attempt === 0 && (r.status === 401 || /jwt|token.*expired/i.test(msg))) continue;
      if (!r.ok) throw new Error(/bucket not found/i.test(msg) ? 'The "calendar" bucket is missing in Supabase. Run calendar-feed.sql (step A1).' : /row-level security|policy|unauthori[sz]ed/i.test(msg) ? 'Supabase blocked the upload. Run calendar-feed.sql (step A1) in the SQL Editor.' : msg);
      return true;
    }
  },
  upload(path, text, type) { return this.storage('POST', path, text, { 'Content-Type': type, 'x-upsert': 'true', 'cache-control': 'max-age=300' }); },
  removeObject(path) { return this.storage('DELETE', path); },
  /* Reads a calendar link through your own Supabase relay (browsers can't read iCloud links directly). */
  async relayCalendar(url) {
    const c = this.cfg();
    for (let attempt = 0; attempt < 2; attempt++) {
      const tok = await this.token(attempt > 0);
      let r; try { r = await fetch(this.base(c) + '/functions/v1/calendar-proxy', { method: 'POST', headers: { apikey: c.key, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ url }), cache: 'no-store' }); }
      catch (e) { throw new Error('Could not reach the calendar relay. Check your connection, or set it up (step B1).'); }
      const t = await r.text();
      if (r.status === 404) throw new Error('The calendar relay is not set up yet (step B1).');
      if (r.status === 401 && attempt === 0 && !/sign in/i.test(t)) continue;
      if (r.status === 401) throw new Error(/sign in/i.test(t) ? 'Your sign-in expired. Sign in again under Settings → Cloud sync.' : 'The relay refused the request. In Supabase → Edge Functions → calendar-proxy → Settings, turn off "Verify JWT" and save.');
      if (!r.ok) throw new Error((t || '').slice(0, 200) || 'Relay error ' + r.status);
      if (!/BEGIN:VCALENDAR/.test(t)) throw new Error('That link did not return a calendar.');
      return t;
    }
  },
  async pull() {
    let since = ''; try { since = localStorage.getItem(this.SINCE) || ''; } catch (e) {}
    let offset = 0, newest = since, applied = 0;
    for (;;) {
      const filter = since ? '&synced_at=gt.' + encodeURIComponent(new Date(Date.parse(since) - 5000).toISOString()) : '';
      const rows = await this.rest('GET', `records?select=col,id,data,updated_at,synced_at${filter}&order=synced_at.asc,id.asc&limit=500&offset=${offset}`);
      (rows || []).forEach(row => {
        const r = row.data; if (!r || !r.col || !r.id) return;
        const local = Store.raw(r.col, r.id);
        if (!local || (r.updatedAt || 0) > (local.updatedAt || 0)) { Store.applyRemote(r); applied++; }
        else if ((r.updatedAt || 0) === (local.updatedAt || 0)) Store.dirty.delete(Store.key(r.col, r.id));
        if (!newest || row.synced_at > newest) newest = row.synced_at;
      });
      if (!rows || rows.length < 500) break; offset += 500;
    }
    if (newest) try { localStorage.setItem(this.SINCE, newest); } catch (e) {}
    return applied;
  },
  async push() {
    const c = this.cfg(); const keys = Array.from(Store.dirty); if (!keys.length) return 0;
    let batch = [], size = 0, sent = 0;
    const flush = async () => { if (!batch.length) return; await this.rest('POST', 'records?on_conflict=user_id,col,id', batch.map(b => b.row), 'resolution=merge-duplicates,return=minimal'); batch.forEach(b => Store.dirty.delete(b.key)); sent += batch.length; batch = []; size = 0; };
    for (const key of keys) {
      const i = key.indexOf('/'); const rec = Store.raw(key.slice(0, i), key.slice(i + 1));
      if (!rec) { Store.dirty.delete(key); continue; }
      const row = { user_id: c.userId, col: rec.col, id: rec.id, data: rec, updated_at: rec.updatedAt || 0 };
      const n = JSON.stringify(row).length;
      if (size + n > 1500000) await flush();
      batch.push({ key, row }); size += n;
      if (batch.length >= 200) await flush();
    }
    await flush();
    this.saveDirty();
    return sent;
  },
  saveDirty() { if (Store.local === 'ok') IDB.metaPut('dirty', Array.from(Store.dirty)).catch(() => {}); else if (Store.local === 'ls') try { localStorage.setItem('hub.dirty', JSON.stringify(Array.from(Store.dirty))); } catch (e) {} },
  async sync(opts = {}) {
    if (!this.signedIn()) return;
    if (this.busy) { this.again = true; return; }
    this.busy = true; Sync.status = 'syncing'; SaveStatus.refresh();
    try {
      const applied = await this.pull();
      try { if (typeof H75 !== 'undefined') H75.applyRoutine(); } catch (e) { console.warn(e); }
      try { if (typeof migrateProjectDocs !== 'undefined') migrateProjectDocs(); } catch (e) { console.warn(e); }
      try { if (typeof Files !== 'undefined') setTimeout(() => Files.pushAll(), 2000); } catch (e) {}
      await this.push();
      Sync.status = 'synced'; Sync.detail = ''; this.lastSync = Date.now();
      if (applied) { bump(); if (opts.announce) toast(`Updated ${plural(applied, 'item')} from your other devices`); }
    } catch (e) {
      console.warn('cloud sync', e); Sync.status = e.signedOut ? 'off' : 'error'; Sync.detail = e.message || 'Sync failed; changes are kept on this device.';
      if (!e.signedOut) { clearTimeout(this.timer); this.timer = setTimeout(() => this.sync(), 30000); }
    }
    this.busy = false; SaveStatus.refresh();
    if (this.again) { this.again = false; this.schedule(); }
  },
  schedule() { clearTimeout(this.timer); this.timer = setTimeout(() => this.sync(), 1200); },
  start() {
    Sync.backend = 'supa';
    this.sync({ announce: true });
    clearInterval(this.poll);
    this.poll = setInterval(() => { if (!document.hidden) this.sync({ announce: true }); }, 60000);
    if (!this._vis) { this._vis = true; document.addEventListener('visibilitychange', () => { if (!document.hidden && Sync.backend === 'supa') this.sync({ announce: true }); }); window.addEventListener('online', () => { if (Sync.backend === 'supa') this.sync(); }); }
  },
};

/* ---------- Settings card ---------- */
Object.assign(Actions, {
  async supaConnect(d) {
    const v = id => (document.getElementById(id) || {}).value || '';
    const btns = $$('[data-act="supaConnect"]'); btns.forEach(b => b.disabled = true);
    const msg = $('#supaMsg'); if (msg) { msg.className = 'notice'; msg.textContent = d.create ? 'Creating your account…' : 'Signing in…'; msg.hidden = false; }
    try {
      await Supa.signIn({ url: v('supaUrl'), key: v('supaKey'), email: v('supaEmail'), password: v('supaPass'), create: d.create === '1' });
      Object.keys(Store.data).forEach(c => Store.all(c, { deleted: true }).forEach(r => Store.dirty.add(Store.key(r.col, r.id))));
      Supa.start(); toast('Cloud sync is on'); bump();
    } catch (e) { if (msg) { msg.className = 'notice warn'; msg.textContent = e.message; msg.hidden = false; } }
    btns.forEach(b => b.disabled = false);
  },
  supaSyncNow() { Supa.sync({ announce: true }).then(() => { if (Sync.status === 'synced') toast('Synced'); bump(); }); },
  async supaSignOut() { const ok = await confirmDialog({ title: 'Turn off cloud sync on this device?', text: 'Your data stays on this device and in your Supabase database. Other devices keep syncing.', confirmLabel: 'Sign out', danger: false }); if (ok) Supa.signOut(); },
});
function supaCard() {
  if (!Sync.standalone()) return '';
  const c = Supa.cfg() || {};
  if (Supa.signedIn()) {
    const when = Supa.lastSync ? new Date(Supa.lastSync).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—';
    return `<div class="card stack"><h3>Cloud sync</h3><div class="notice ${Sync.status === 'error' ? 'warn' : 'ok'}">${Sync.status === 'error' ? esc(Sync.detail) : `On. Signed in as <strong>${esc(c.email || '')}</strong>. Every device signed in with this account shows the same data.`}</div><div class="small muted">Last synced: ${esc(when)} · checks when you open the app and every minute while it's open.</div><div class="row"><button class="btn" type="button" data-act="supaSyncNow">${icon('refresh')} Sync now</button><button class="btn ghost" type="button" data-act="supaSignOut">Sign out on this device</button></div></div>`;
  }
  return `<div class="card stack"><h3>Cloud sync</h3><p class="small muted">Connect your own free Supabase database so your phone and laptop show the same data. Fill this in once on each device.</p>
    <div class="form-grid"><div class="field span"><label for="supaUrl">Project URL</label><input class="input" id="supaUrl" value="${esc(c.url || '')}" placeholder="https://abcd1234.supabase.co" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
    <div class="field span"><label for="supaKey">Publishable key (or anon key)</label><input class="input" id="supaKey" value="${esc(c.key || '')}" placeholder="sb_publishable_… or eyJhbGci…" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
    <div class="field"><label for="supaEmail">Email</label><input class="input" id="supaEmail" type="email" value="${esc(c.email || '')}" autocomplete="username" autocapitalize="off"></div>
    <div class="field"><label for="supaPass">Password</label><input class="input" id="supaPass" type="password" autocomplete="current-password"></div></div>
    <div class="notice" id="supaMsg" hidden></div>
    <div class="row"><button class="btn primary" type="button" data-act="supaConnect" data-create="0">Sign in</button><button class="btn" type="button" data-act="supaConnect" data-create="1">Create account (first device only)</button></div></div>`;
}

