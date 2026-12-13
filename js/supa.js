/* ===== supa.js ===== */
/* Saving to the account: download what changed, newest edit wins, upload what's waiting. All of it goes through
   Station's own /api, which encrypts it. This browser only keeps a copy. Also: signing out, and the Account card. */
'use strict';

const Supa = {
  MAX_RECORD: 4 * 1024 * 1024, SPACE: 1024 * 1024 * 1024,
  userId: '', cursor: '', complete: false, unreadable: new Set(), refused: new Map(), lastSync: 0, usage: null,
  running: null, next: null, timer: null, poll: null, stopped: false,
  get busy() { return !!this.running; },

  /* what this browser remembers about the last download */
  open(userId, meta) { this.userId = userId; if (meta) { this.cursor = meta.cursor; this.complete = meta.complete; this.unreadable = new Set(meta.unreadable); this.lastSync = meta.lastSync || 0; } },
  meta() { return { cursor: this.cursor, complete: this.complete, unreadable: Array.from(this.unreadable), lastSync: this.lastSync }; },

  /* One request to the server, only ever with this account's own sign-in. */
  async api(method, path, body) {
    const raw = body instanceof Blob;
    for (let attempt = 0; ; attempt++) {
      if (this.stopped) throw Object.assign(new Error('Signed out'), { signedOut: true });
      const tok = await Account.token(attempt > 0, this.userId);
      let r; try { r = await fetch('/api' + path, { method, headers: Object.assign({ Authorization: 'Bearer ' + tok }, body ? { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' } : {}), body: raw ? body : body && JSON.stringify(body), cache: 'no-store' }); }
      catch (e) { throw Object.assign(new Error('You’re offline, or Station can’t be reached.'), { offline: true }); }
      if (r.ok) return r;
      if (r.status === 401 && attempt === 0) continue;
      const j = await r.json().catch(() => ({}));
      if (r.status === 401) { Account.show('expired'); throw Object.assign(new Error('Your sign-in has expired. Sign in again.'), { signedOut: true }); }
      throw Object.assign(new Error(j.error || 'Station isn’t answering right now.'), { status: r.status, code: j.code });
    }
  },

  async pull() {
    let applied = 0, fresh = '&fresh=1';
    for (;;) {
      const page = await (await this.api('GET', `/records?cursor=${encodeURIComponent(this.cursor)}${fresh}`)).json(); fresh = '';
      if (this.stopped) return applied;
      const use = page.records.filter(r => { const have = Store.raw(r.col, r.id); return !have || (r.updatedAt || 0) > (have.updatedAt || 0); });
      use.forEach(r => { Store.applyRemote(r); if (r.col === 'files' && r.deleted) FileBlobs.del(r.id).catch(() => {}); });
      applied += use.length; page.unreadable.forEach(id => this.unreadable.add(id));
      this.cursor = page.cursor; if (!page.more) { this.complete = true; this.lastSync = Date.now(); }
      // If this page can't be kept, later ones mustn't be either: they would move the saved position past it for good.
      if (Store.local === 'ok') await IDB.putRemote(use, this.meta()).catch(e => { if (this.stopped) return; console.warn('local copy', e && e.name); Store.local = 'error'; });
      if (!page.more) return applied;
    }
  },

  async push() {
    let batch = [], size = 0;
    const flush = async () => {
      if (!batch.length) return; const sending = batch; batch = []; size = 0;
      const { saved, rejected } = await (await this.api('POST', '/records', { records: sending })).json();
      const was = new Map(sending.map(r => [Store.key(r.col, r.id), r.updatedAt])); const done = [];
      saved.forEach(s => {
        const key = Store.key(s.col, s.id), sentAt = was.get(key), now = Store.raw(s.col, s.id);
        done.push({ key, sentAt, savedAt: s.updatedAt });
        if (now && now.updatedAt === sentAt) { now.updatedAt = s.updatedAt; Store.dirty.delete(key); } // edited since: stays waiting
      });
      rejected.forEach(r => { const key = Store.key(r.col, r.id); this.refused.set(key, was.get(key)); });
      if (Store.local === 'ok' && !this.stopped) await IDB.sent(done).catch(() => {});
    };
    for (const key of Array.from(Store.dirty)) {
      const i = key.indexOf('/'); const rec = Store.raw(key.slice(0, i), key.slice(i + 1)); if (!rec) { Store.dirty.delete(key); continue; }
      if (this.refused.get(key) === rec.updatedAt) continue;
      const n = new Blob([JSON.stringify(rec)]).size; if (n > this.MAX_RECORD) { this.refused.set(key, rec.updatedAt); continue; }
      if (batch.length >= 200 || size + n > 1500000) await flush();
      batch.push(rec); size += n;
    }
    await flush();
  },

  /* Resolves when a sync that started after this call has finished. Never throws: problems show in Sync.status. */
  sync(opts = {}) {
    if (this.stopped) return Promise.resolve();
    if (this.running) return this.next || (this.next = this.running.then(() => { this.next = null; return this.sync(opts); }));
    return (this.running = this._sync(opts).finally(() => { this.running = null; }));
  },
  async _sync(opts) {
    clearTimeout(this.timer); Sync.status = 'syncing'; SaveStatus.refresh();
    try {
      const applied = await this.pull();
      try { migrateProjectDocs(); } catch (e) { console.warn(e); }
      await this.push();
      const stuck = Array.from(Store.dirty).filter(k => this.refused.has(k)).length;
      if (stuck) { Sync.status = 'error'; Sync.detail = `${plural(stuck, 'item is', 'items are')} too big to save to your account (over 4 MB). A smaller photo usually fixes it.`; }
      else { Sync.status = 'synced'; Sync.detail = ''; }
      if (applied) { bump(); if (opts.announce) toast(`Updated ${plural(applied, 'item')} from your other devices`); }
      if (Store.dirty.size > stuck) this.schedule();
      Files.pushAll().catch(e => console.warn('files', e && e.name));
    } catch (e) {
      Sync.status = e.signedOut ? 'off' : 'error'; Sync.detail = e.message || 'Couldn’t save to your account.';
      if (!e.signedOut && !e.offline) console.warn('sync', e.code || e.name);
      if (!e.signedOut && !this.stopped) this.timer = setTimeout(() => this.sync(), 30000);
    }
    SaveStatus.refresh(); this.drawCard();
  },
  schedule() { if (this.stopped || !this.userId) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.sync(), 1200); },

  start() {
    this.sync({ announce: true });
    this.poll = setInterval(() => { if (!document.hidden) this.sync({ announce: true }); }, 60000);
    window.addEventListener('online', () => this.sync());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (Store.dirty.size) setTimeout(() => this.sync(), 0); return; } // send before the phone puts the app to sleep
      this.checkUser(); this.sync({ announce: true });
    });
    window.addEventListener('storage', e => { if (e.key === 'station.session' || e.key === null) this.checkUser(); });
    if (this.chan) this.chan.onmessage = e => {
      if (e.data.userId !== this.userId) return;
      if (e.data.type === 'flush') saveOpenEditors();
      if (e.data.type === 'bye') { this.stop(); location.replace('/'); }
    };
  },
  chan: 'BroadcastChannel' in window ? new BroadcastChannel('station') : null,
  tell(type) { if (this.chan) this.chan.postMessage({ type, userId: this.userId }); },
  /* Another tab may have signed out, or signed someone else in. */
  checkUser() {
    if (this.stopped) return; const s = Account.session();
    if (s && s.userId !== this.userId) { saveOpenEditors(); Session.write(); setTimeout(() => { this.stop(); location.replace('/'); }, 200); }
    else if (!s && $('#account').hidden) Account.show('expired');
  },
  /* From here on this page neither sends nor stores anything. */
  stop() { this.stopped = true; clearTimeout(this.timer); clearInterval(this.poll); Local.stop(); IDB.stop(); FileBlobs.stop(); },

  async loadUsage() {
    try { this.usage = (await (await this.api('GET', '/usage')).json()).fileBytes; this.drawCard(); } catch (e) { /* shown as unknown */ }
  },
  drawCard() { const el = $('#accountCard'); if (el) el.outerHTML = accountCard(); },
};

/* write out whatever is being typed in an open note or record */
function saveOpenEditors() { try { RecordView.flush(); } catch (e) {} try { Space.flushAll(); } catch (e) {} }

const SignOut = {
  busy: null,
  run() { return this.busy || (this.busy = this._run().finally(() => { this.busy = null; })); },
  async waiting() { return Store.dirty.size + (await Files.unsent()).length + (Local.get('fileDeletes') || []).length; },
  async _run() {
    saveOpenEditors(); Supa.tell('flush'); await new Promise(r => setTimeout(r, 400)); // other tabs save what's being typed there
    for (;;) {
      try { await Store.adopt(); } catch (e) {}
      const h = toastBusy('Saving the last changes…');
      await Supa.sync(); if (Sync.status === 'synced') await Files.pushAll({ retry: true }).catch(() => {}); if (Store.dirty.size && Sync.status === 'synced') await Supa.sync();
      h.remove();
      const n = await this.waiting(); if (!n) break;
      const choice = await this.ask(n); if (choice === 'cancel') return 'cancelled'; if (choice === 'anyway') break;
    }
    await this.leave(); return 'done';
  },
  ask(n) {
    return new Promise(res => {
      let choice = 'cancel';
      const h = Modal.open({ title: 'Some changes aren’t saved to your account yet', size: 'narrow', html: `<p>${esc(plural(n, 'change is', 'changes are'))} only on this device. ${esc(Sync.detail || '')}</p><p class="small muted">Signing out now deletes them. A backup keeps your entries, but not attached files.</p>`,
        foot: `<button class="btn" type="button" data-so="cancel">Cancel</button><button class="btn" type="button" data-so="export">Export a backup</button><button class="btn danger" type="button" data-so="anyway">Sign out anyway</button><button class="btn primary" type="button" data-so="again">Try again</button>` });
      const close = h.close; h.close = () => { close(); res(choice); };
      h.el.addEventListener('click', e => { const b = e.target.closest('[data-so]'); if (!b) return; if (b.dataset.so === 'export') return Actions.exportData(); choice = b.dataset.so; h.close(); });
    });
  },
  /* Remove this account from the browser. */
  async leave() {
    const me = Supa.userId; Supa.stop(); Supa.tell('bye');
    await Promise.all([Account.signOut(), this.wipe(me)]);
    location.replace('/'); await new Promise(() => {});
  },
  async wipe(userId) {
    await Promise.all([IDB.destroy(userId), FileBlobs.destroy(userId)]); Local.forget(userId);
    this.remember(this.known().filter(x => x !== userId));
  },
  /* accounts that have a copy in this browser */
  known() { try { const l = JSON.parse(localStorage.getItem('station.accounts') || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } },
  remember(list) { try { if (list.length) localStorage.setItem('station.accounts', JSON.stringify(list)); else localStorage.removeItem('station.accounts'); } catch (e) {} },
  othersWaiting: false,
  /* Someone else's sign-in expired here: keep their copy only if it holds something unsent. */
  async others() {
    const all = this.known(); if (!all.includes(Supa.userId)) this.remember(all.concat(Supa.userId));
    for (const id of all.filter(x => x !== Supa.userId)) {
      let unsent = true; // if it can't be read, don't delete it
      try { const rows = await IDB.rowsOf(id); const blobs = new Set(await FileBlobs.idsOf(id)); unsent = rows.some(r => r.dirty || (r.rec.col === 'files' && r.rec.status === 'local' && !r.rec.deleted && blobs.has(r.rec.id))); } catch (e) {}
      if (unsent) this.othersWaiting = true; else await this.wipe(id);
    }
    if (this.othersWaiting) { toast('Another account has unsent changes on this device.', { ms: 12000 }); Supa.drawCard(); }
  },
};
function toastBusy(text) { const el = document.createElement('div'); el.className = 'toast'; el.textContent = text; $('#toasts').appendChild(el); return el; }

/* ---------- Settings: Account card ---------- */
function accountCard() {
  const s = Account.session() || {}; const bad = Supa.unreadable.size;
  const when = Supa.lastSync ? new Date(Supa.lastSync).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'not yet';
  const note = Sync.status === 'error' ? `<div class="notice warn">${esc(Sync.detail)} ${Store.local === 'ok' ? 'Your changes are kept on this device until then.' : ''}</div>` : '';
  return `<div class="card stack" id="accountCard"><h3>Account</h3><p>Signed in as <strong>${esc(s.email || '')}</strong></p>${note}
    ${bad ? `<div class="notice warn">${esc(plural(bad, 'item'))} can’t be read, so ${bad === 1 ? 'it isn’t' : 'they aren’t'} shown. Nothing was deleted. Tell Neeor, who runs this Station.</div>` : ''}
    ${SignOut.othersWaiting ? '<div class="notice">Another account has unsent changes on this device. They’re kept until that person signs in again.</div>' : ''}
    <div class="small muted">Last synced: ${esc(when)}<br>Files: ${Supa.usage == null ? '—' : esc(Files.size(Supa.usage))} of 1 GB used</div>
    <div class="row"><button class="btn" type="button" data-act="syncNow">${icon('refresh')} Sync now</button><button class="btn" type="button" data-act="signOut">Sign out</button></div>
    <div class="sep"></div><div class="row between"><span class="small muted">Delete your account and everything in it</span><button class="btn sm danger" type="button" data-act="accountDelete">Delete account</button></div></div>`;
}
Object.assign(Actions, {
  async syncNow() {
    Supa.unreadable.clear(); Supa.cursor = ''; Supa.refused.clear(); // look at everything again, in case this device's copy has a gap
    await Supa.sync(); Supa.loadUsage(); toast(Sync.status === 'synced' ? 'Synced' : Sync.detail);
  },
  signOut() { return SignOut.run(); },
  accountDelete() {
    const email = (Account.session() || {}).email || '';
    const h = Modal.open({ title: 'Delete your account?', size: 'narrow', html: `<div class="stack"><p>This permanently deletes your account, every item and every file, on all your devices. It can’t be undone. Export a backup first if you might want anything back.</p><div class="field"><label for="delEmail">Type <strong>${esc(email)}</strong> to confirm</label><input class="input" id="delEmail" type="email" autocomplete="off" autocapitalize="off" spellcheck="false"></div><div class="notice warn" id="delMsg" role="alert" hidden></div></div>`,
      foot: '<button class="btn" type="button" data-close>Cancel</button><button class="btn danger" type="button" id="delGo" disabled>Delete my account</button>' });
    const input = $('#delEmail', h.el), go = $('#delGo', h.el);
    input.addEventListener('input', () => { go.disabled = input.value.trim().toLowerCase() !== email.toLowerCase(); });
    go.onclick = async () => {
      go.disabled = true;
      try { await Supa.api('DELETE', '/account'); } catch (e) { const m = $('#delMsg', h.el); m.textContent = `${e.message} Your account was not deleted.`; m.hidden = false; go.disabled = false; return; }
      await SignOut.leave();
    };
  },
});
