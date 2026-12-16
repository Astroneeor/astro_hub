/* ===== applecal.js ===== */
/* Apple Calendar, both ways, through Station's own server:
   - Station → Apple Calendar: a private link (/cal/….ics) that calendar apps subscribe to. Any signed-in device
     with the link on sends a fresh copy a few seconds after calendar changes.
   - Apple Calendar → Station: shared (public) iCloud, Google or Outlook calendar links, shown read-only. */
'use strict';

function newLinkToken() { const a = crypto.getRandomValues(new Uint8Array(32)); return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
const FEED_KINDS = [['tasks', 'Planned tasks'], ['due', 'Deadlines'], ['publish', 'Publish dates'], ['notes', 'Include notes']];

const CalFeed = {
  timer: null, busy: false, again: false,
  cfg() { const c = Settings.get().calFeed || {}; return { token: typeof c.token === 'string' ? c.token : '', include: Object.assign({ tasks: true, due: true, publish: true, notes: false }, c.include || {}) }; },
  set(fields) { Settings.set({ calFeed: Object.assign({}, Settings.get().calFeed || {}, fields) }); },
  on() { return !!this.cfg().token; },
  url(scheme) { const u = `${location.origin}/cal/${this.cfg().token}.ics`; return scheme === 'webcal' ? u.replace(/^https?:/, 'webcal:') : u; },
  status() { return Local.get('calFeed') || {}; },
  setStatus(st) { Local.set('calFeed', st); },
  /* what goes in: two months back, a year ahead; never other people's shared calendars */
  items() {
    const inc = this.cfg().include; const t = D.today(); let to = D.add(t, 365);
    let list = calendarItems(D.add(t, -60), to, { noExt: true });
    if (list.length > 4000) { to = D.add(t, 150); list = list.filter(it => it.date <= to); }
    return list.filter(it => it.kind === 'event' || (it.kind === 'task' && inc.tasks) || (it.kind === 'due' && inc.due) || (it.kind === 'publish' && inc.publish))
      .map(it => inc.notes ? it : Object.assign({}, it, { notes: '', rec: null }));
  },
  text() { return icsText(this.items(), { name: 'Station' }); },
  schedule(ms = 5000) { if (!this.on()) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.publish(), ms); },
  /* replace: make `token` the account's link (a new link, or turning it on); otherwise only update the current one */
  async publish({ token = this.cfg().token, replace = false } = {}) {
    if (!token) return false;
    if (this.busy) { this.again = true; return false; }
    this.busy = true; let ok = false;
    try {
      await Supa.api('PUT', '/calendar-feed', { token, ics: this.text(), replace });
      this.setStatus({ at: Date.now(), error: '' }); ok = true;
    } catch (e) {
      const moved = e.code === 'conflict' || e.code === 'not_found';
      this.setStatus(Object.assign(this.status(), { error: moved && !replace ? 'The link was changed or turned off on another device.' : e.message || 'Couldn’t update the calendar link.', tried: Date.now() }));
      if (replace) toast(e.message || 'Couldn’t make the calendar link');
      // another device changed the link: wait for its settings to arrive, then carry on with the new link
      else if (moved) this.catchUp(token);
    }
    this.busy = false; if (this.again) { this.again = false; this.schedule(1500); }
    refreshApplePanel(); return ok;
  },
  async catchUp(old, tries = 6) {
    for (let i = 0; i < tries; i++) {
      await Supa.sync().catch(() => {});
      const now = this.cfg().token; if (now !== old) { if (now) this.schedule(500); else { this.setStatus({}); refreshApplePanel(); } return; }
      await new Promise(ok => setTimeout(ok, 10000));
    }
  },
  async create() { const token = newLinkToken(); if (await this.publish({ token, replace: true })) { this.set({ token }); refreshApplePanel(); toast('Calendar link ready'); } },
  async off() {
    try { await Supa.api('DELETE', '/calendar-feed'); } catch (e) { toast(e.message || 'Couldn’t turn the link off'); return false; }
    this.set({ token: '' }); this.setStatus({}); refreshApplePanel(); return true;
  },
  boot() {
    Store.listeners.push(c => { if (c === 'events' || c === 'tasks' || c === 'pieces') this.schedule(); });
    window.addEventListener('online', () => { if (this.status().error) this.schedule(2000); });
    // the link covers "from two months ago", so refresh it now and then even without edits
    if (this.on()) { const st = this.status(); if (!st.at || Date.now() - st.at > 6 * 3600000 || st.error) this.schedule(8000); }
  },
};

const ExtCal = {
  busy: false, memo: {}, mem: null,
  list() { return (Settings.get().extCals || []).filter(c => c && c.id && c.url); },
  save(list) { Settings.set({ extCals: list }); },
  cache() { if (this.mem && this.mem.id === Local.id) return this.mem.c; return Local.get('extcal') || {}; },
  saveCache(c) { this.mem = { id: Local.id, c }; Local.set('extcal', c); this.memo = {}; },
  items(from, to) {
    const out = []; const tz = D.tz(); const cache = this.cache();
    this.list().forEach(cal => {
      const c = cache[cal.id]; if (cal.hidden || !c || !c.parsed) return;
      const mk = `${cal.id}|${from}|${to}|${c.at}|${tz}`;
      if (!this.memo[mk]) { try { this.memo[mk] = ICal.expand(c.parsed, from, to, tz); } catch (e) { console.warn('calendar expand', e && e.name); this.memo[mk] = []; } }
      this.memo[mk].forEach(o => out.push(Object.assign({}, o, { kind: 'ext', id: `${cal.id}:${o.uid}:${o.date}${o.startTime || ''}`, baseId: cal.id, calName: cal.name || c.name || 'Shared calendar', allDay: !!o.allDay || !o.startTime, area: '', notes: '' })));
    });
    return out;
  },
  async load(cal) {
    const r = await Supa.api('GET', '/calendar-import?url=' + encodeURIComponent(cal.url));
    const parsed = ICal.parse(await r.text()); parsed.events.forEach(e => { delete e.notes; });
    return parsed;
  },
  async refresh(force) {
    const cals = this.list(); if (this.busy || !cals.length || !Supa.userId) return; this.busy = true;
    const cache = Object.assign({}, this.cache()); let changed = false;
    for (const cal of cals) {
      const c = cache[cal.id];
      if (!force && c) { const last = Math.max(c.at || 0, c.tried || 0); if (Date.now() - last < (c.error ? 5 : 20) * 60000) continue; }
      try { const parsed = await this.load(cal); cache[cal.id] = { at: Date.now(), parsed, count: parsed.events.length, name: parsed.name, error: '' }; }
      catch (e) { if (e.signedOut) break; cache[cal.id] = Object.assign({}, c || {}, { error: e.message || 'Couldn’t load it', tried: Date.now() }); }
      changed = true;
    }
    this.busy = false; if (changed) { this.saveCache(cache); refreshApplePanel(); bump(); }
  },
  async add(name, url) {
    url = String(url || '').trim(); if (!url) return toast('Paste the calendar link first');
    if (this.list().some(c => c.url === url)) return toast('That calendar is already added');
    const cal = { id: uid(), name: String(name || '').trim().slice(0, 60), url };
    let parsed; try { parsed = await this.load(cal); } catch (e) { return toast(e.message || 'Couldn’t read that calendar'); }
    if (!cal.name) cal.name = (parsed.name || 'Shared calendar').slice(0, 60);
    this.save(this.list().concat(cal));
    this.saveCache(Object.assign({}, this.cache(), { [cal.id]: { at: Date.now(), parsed, count: parsed.events.length, name: parsed.name, error: '' } }));
    toast(`Added ${cal.name}`); refreshApplePanel(); bump();
  },
  remove(id) { this.save(this.list().filter(c => c.id !== id)); const c = Object.assign({}, this.cache()); delete c[id]; this.saveCache(c); refreshApplePanel(); bump(); },
  toggle(id) { this.save(this.list().map(c => c.id === id ? Object.assign({}, c, { hidden: !c.hidden }) : c)); this.memo = {}; refreshApplePanel(); bump(); },
  boot() { setTimeout(() => this.refresh(), 6000); document.addEventListener('visibilitychange', () => { if (!document.hidden) this.refresh(); }); },
};

function openExtDetail(d) {
  const it = ExtCal.items(d.date, d.date).find(x => x.id === d.id); if (!it) return;
  Modal.open({ title: it.title, html: `<div class="stack-s">
    <div class="row small"><span class="pill">${icon('link')} ${esc(it.calName)}</span></div>
    <div><strong>${esc(D.fmt(it.date, 'full'))}</strong>${it.allDay ? ' · all day' : ` · ${D.fmtTime(it.startTime)}${it.endTime ? ' – ' + D.fmtTime(it.endTime) : ''}`}</div>
    ${it.location ? `<div class="small muted">${esc(it.location)}</div>` : ''}
    <p class="tiny faint">From a shared calendar, so it’s read-only here. Change it in the calendar it comes from.</p></div>`,
    foot: '<button class="btn primary" type="button" data-close>Close</button>' });
}

function applePanelHtml() {
  const c = CalFeed.cfg(); const st = CalFeed.status(); const cals = ExtCal.list(); const cache = ExtCal.cache();
  const when = ms => ms ? new Date(ms).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
  const out = !c.token ? `<p class="small">Makes a private link your iPhone, iPad or Mac can subscribe to. Your events show up in Apple Calendar, with their reminders, even when Station is closed.</p>
      <div class="row"><button class="btn primary" type="button" data-act="feedOn">${icon('link')} Make my calendar link</button></div>` :
    `<div class="notice ${st.error ? 'warn' : 'ok'} small">${st.error ? esc(st.error) : st.at ? `On · updated ${esc(when(st.at))}. Changes go up a few seconds after you make them.` : 'On.'}</div>
      <div class="field"><label for="feedUrl">Your private calendar link</label><div class="row-nw"><input class="input" id="feedUrl" readonly value="${esc(CalFeed.url('webcal'))}"><button class="btn" type="button" data-act="copy" data-sel="#feedUrl">${icon('copy')} Copy</button></div></div>
      <div class="row"><a class="btn primary" href="${esc(CalFeed.url('webcal'))}">Subscribe on this device</a><button class="btn" type="button" data-act="feedNow">${icon('refresh')} Update now</button></div>
      <details class="disclose small"><summary>iPhone: if Subscribe does nothing</summary><ol class="howto"><li>Copy the link above.</li><li>Open <strong>Settings → Apps → Calendar → Calendar Accounts → Add Account → Other → Add Subscribed Calendar</strong>.</li><li>Paste the link, tap <strong>Next</strong>, then <strong>Save</strong>.</li></ol></details>
      <details class="disclose small"><summary>Mac, and getting it on every Apple device</summary><ol class="howto"><li>Calendar app → <strong>File → New Calendar Subscription…</strong> → paste the link.</li><li>Choose <strong>Location: iCloud</strong> so your iPhone gets it too, and the shortest <strong>Auto-refresh</strong>.</li><li>Untick <strong>Remove: Alerts</strong> so reminders ring.</li></ol></details>
      <p class="tiny faint">On iPhone, check Calendar → Calendars → ⓘ next to “Station” → <strong>Remove Alerts</strong> is off. Apple checks the link on its own schedule (often every 15–60 minutes), so edits arrive there with a delay. Apple Calendar can’t edit these events.</p>
      <div class="row small">${FEED_KINDS.map(([k, l]) => `<label class="check"><input type="checkbox" data-feedinc="${k}" ${c.include[k] ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
      <div class="row"><button class="btn ghost sm" type="button" data-act="feedRotate">New link (stops the old one)</button><button class="btn ghost sm" type="button" data-act="feedOff">Turn off</button></div>
      <p class="tiny faint">Anyone who has this link can see what’s in it, so keep it to yourself. Only calendar items go in: events, and the planned tasks, deadlines and publish dates you tick. Nothing else.</p>`;
  const inn = `${cals.length ? `<div class="list">${cals.map(cal => { const k = cache[cal.id] || {}; return `<div class="item"><div class="body"><div class="title">${esc(cal.name || k.name || 'Shared calendar')}</div><div class="meta">${k.error ? `<span class="danger-text">${esc(k.error)}</span>` : k.at ? `${plural(k.count || 0, 'event')} · checked ${esc(when(k.at))}` : 'Not loaded yet'}</div></div><div class="row-nw"><button class="btn ghost sm" type="button" data-act="extToggle" data-id="${esc(cal.id)}">${cal.hidden ? 'Show' : 'Hide'}</button><button class="btn ghost sm" type="button" data-act="extRemove" data-id="${esc(cal.id)}">Remove</button></div></div>`; }).join('')}</div>
      <div class="row"><button class="btn sm" type="button" data-act="extRefresh">${icon('refresh')} Check now</button></div>` : ''}
    <ol class="howto small"><li>On your iPhone: <strong>Calendar → Calendars → ⓘ</strong> next to an iCloud calendar → turn on <strong>Public Calendar</strong> → <strong>Share Link…</strong> → Copy. On a Mac: right-click the calendar → <strong>Share Calendar</strong> → tick <strong>Public Calendar</strong>.</li><li>Paste the link here.</li></ol>
    <div class="form-grid"><div class="field"><label for="extName">Name</label><input class="input" id="extName" placeholder="e.g. Family" maxlength="60"></div><div class="field span"><label for="extUrl">Calendar link</label><input class="input" id="extUrl" placeholder="webcal://p00-caldav.icloud.com/published/2/…" autocomplete="off" autocapitalize="off" spellcheck="false"></div></div>
    <div class="row"><button class="btn primary" type="button" data-act="extAdd">${icon('plus')} Add calendar</button></div>
    <p class="tiny faint">Shown read-only, and checked when you open Station (at most every 20 minutes). Google Calendar and Outlook public links work too. Anyone with a public calendar link can open it, so don’t share it.</p>`;
  return `<div class="stack">
    <section class="stack-s"><div class="eyebrow">Station → Apple Calendar</div>${out}</section><div class="sep"></div>
    <section class="stack-s"><div class="eyebrow">Apple Calendar → Station</div>${inn}</section></div>`;
}
let applePanel = null;
function refreshApplePanel() {
  if (!applePanel || !applePanel.el.isConnected) return;
  const body = applePanel.el.querySelector('.modal-body'); const name = $('#extName', body), url = $('#extUrl', body);
  const keep = [name && name.value, url && url.value]; body.innerHTML = applePanelHtml();
  if (keep[0]) $('#extName', body).value = keep[0]; if (keep[1]) $('#extUrl', body).value = keep[1];
}
Object.assign(Actions, {
  calApple() {
    applePanel = Modal.open({ title: 'Apple Calendar', html: applePanelHtml(), foot: '<button class="btn primary" type="button" data-close>Done</button>' });
    applePanel.el.addEventListener('change', e => { const b = e.target.closest('[data-feedinc]'); if (!b) return; CalFeed.set({ include: Object.assign(CalFeed.cfg().include, { [b.dataset.feedinc]: b.checked }) }); CalFeed.schedule(500); });
    ExtCal.refresh();
  },
  feedOn() { return CalFeed.create(); },
  async feedNow() { if (await CalFeed.publish()) toast('Calendar link updated'); },
  async feedRotate() { if (await confirmDialog({ title: 'Make a new link?', text: 'The old link stops working. Every calendar subscribed to it has to subscribe again with the new one.', confirmLabel: 'Make a new link' })) await CalFeed.create(); },
  async feedOff() { if (await confirmDialog({ title: 'Turn off the calendar link?', text: 'Calendars subscribed to it stop getting updates, and Station’s events disappear from them.', confirmLabel: 'Turn off' }) && await CalFeed.off()) toast('Calendar link turned off'); },
  async extAdd() { const p = applePanel && applePanel.el; if (!p) return; const btn = $('[data-act="extAdd"]', p); btn.disabled = true; try { await ExtCal.add($('#extName', p).value, $('#extUrl', p).value); } finally { btn.disabled = false; } const u = $('#extUrl', p); if (u && ExtCal.list().some(c => c.url === u.value.trim())) { u.value = ''; $('#extName', p).value = ''; } },
  extRemove(d) { ExtCal.remove(d.id); },
  extToggle(d) { ExtCal.toggle(d.id); },
  extRefresh() { return ExtCal.refresh(true); },
});
