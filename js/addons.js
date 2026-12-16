/* ===== addons.js ===== */
/* Add-ons: optional parts of Station that start off. Turning one off hides it; nothing it holds is deleted. */
'use strict';

const QURAN_HABIT = 'seed-habit-qur-an-reading';
const Addons = {
  list: [
    {
      id: 'hard75', label: '75 Hard', page: 'hard75', icon: 'flame', group: 'Challenge', desc: '75 days of the same daily tasks, with a board and progress photos.',
      adds: ['A 75 Hard page with a daily checklist', 'A journey board and progress photos', 'Ready-made task lists, or your own'],
      install() {},
      usedBy: r => r.col === 'hard75days' || (r.col === 'singles' && r.id === 'hard75' && (r.attempts || []).length > 0),
    },
    {
      id: 'islam', label: 'Islam', page: 'islam', icon: 'moon', group: 'Faith',
      adds: ['An Islam page for Qur’an notes, du’a and learning', 'Ramadan and zakat preparation', 'A Qur’an reading habit'], desc: "Qur'an notes, du'a, learning, Ramadan and zakat preparation, and a Qur'an reading habit.",
      /* Fixed ids and old timestamps: never added twice, and a copy changed on another device wins. */
      install() {
        const put = (col, rec) => { if (!Store.raw(col, rec.id)) Store.put(col, Object.assign({ updatedAt: 1, createdAt: 1 }, rec), { silent: true, keepTime: true }); };
        put('habits', { id: QURAN_HABIT, name: "Qur'an reading", schedule: { type: 'daily', days: [], times: 3 }, order: Habits.all().length, createdDate: D.today() });
        ZAKAT_DEFAULTS.forEach((t, i) => put('checklist', { id: 'seed-zakat-' + i, group: 'zakat', text: t, done: false, order: i }));
      },
      usedBy: r => ['quranStudy', 'duas', 'islamResources', 'charityIntentions'].includes(r.col) || r.area === 'islam'
        || (r.col === 'singles' && (r.id === 'islamProfile' || r.id === 'ramadan')) || (r.col === 'checklist' && r.group === 'zakat' && !!r.done)
        || (r.col === 'days' && (Object.values(r.salah || {}).some(Boolean) || !!(r.habits || {})[QURAN_HABIT])),
    },
    {
      id: 'gymRotation', label: '10-day gym rotation', page: '', icon: 'dumbbell', group: 'Fitness', open: 'gym',
      adds: ['A ten-day split in your gym plan', 'Only fills an empty plan, so yours stays as it is'], desc: 'A ten-day split to start your gym plan from. It only fills an empty plan.',
      install() { const p = Gym.plan(); if (p.days.some(d => !d.demo)) return; p.days = GYM_PRESETS.ten.days.map(presetDay); p.pointer = null; Gym.savePlan(p, true); },
      usedBy: r => r.col === 'singles' && r.id === 'gymPlan' && (r.days || []).some(d => /^rot-/.test(d.id || '')),
    },
  ],
  chosen() { const a = Settings.get().addons; return Array.isArray(a) ? a : []; },
  on(id) { return this.chosen().includes(id); },
  set(id, on) {
    const a = this.list.find(x => x.id === id); if (!a) return;
    Settings.set({ addons: this.chosen().filter(x => x !== id).concat(on ? id : []), hidden: Settings.get().hidden.filter(p => p !== a.page) });
    if (on) a.install();
  },
  /* Is this page part of an add-on that is off? */
  hides(page) { const a = this.list.find(x => x.page === page); return !!a && !this.on(a.id); },
};
/* ---------- the add-on library (Settings → Add-on library) ---------- */
function libraryHtml() {
  return `<div class="stack"><p class="small muted">Add the parts you want. Removing one hides it and keeps everything it holds, so adding it back brings it all back.</p>
    <div class="lib-grid">${Addons.list.map(a => { const on = Addons.on(a.id); return `<div class="lib-card${on ? ' on' : ''}">
      <div class="row-nw"><span class="lib-ic">${icon(a.icon || 'layers')}</span><div class="grow"><h3>${esc(a.label)}</h3><span class="tiny muted">${esc(a.group || '')}</span></div>${on ? '<span class="pill ok">Added</span>' : ''}</div>
      <p class="small">${esc(a.desc)}</p>${(a.adds || []).length ? `<ul class="lib-adds small muted">${a.adds.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      <div class="row">${on ? `${a.page || a.open ? `<button class="btn sm" type="button" data-act="addonOpen" data-id="${a.id}">Open</button>` : ''}<button class="btn ghost sm" type="button" data-act="addonRemove" data-id="${a.id}">Remove</button>` : `<button class="btn primary sm" type="button" data-act="addonAdd" data-id="${a.id}">${icon('plus')} Add</button>`}</div></div>`; }).join('')}
      <div class="lib-card lib-ask"><div class="row-nw"><span class="lib-ic">${icon('sparkle')}</span><h3 class="grow">Don’t see what you need?</h3></div>
        <p class="small">A scholarship tracker, course grades, a reading list… Tell Neeor what you’d want and what it should keep track of.</p>
        <div class="row"><button class="btn sm" type="button" data-act="featureRequest" data-kind="addon">Request an add-on</button></div></div>
    </div></div>`;
}
let libraryPanel = null;
function refreshLibrary() { if (libraryPanel && libraryPanel.el.isConnected) $('.modal-body', libraryPanel.el).innerHTML = libraryHtml(); }
Object.assign(Actions, {
  addonLibrary() { libraryPanel = Modal.open({ title: 'Add-on library', html: libraryHtml(), foot: '<button class="btn primary" type="button" data-close>Done</button>' }); },
  addonAdd(d) { Addons.set(d.id, true); App.renderNav(); refreshLibrary(); bump(); const a = Addons.list.find(x => x.id === d.id); toast(`${a ? a.label : 'Add-on'} added`); },
  async addonRemove(d) {
    const a = Addons.list.find(x => x.id === d.id); if (!a) return;
    if (!await confirmDialog({ title: `Remove ${a.label}?`, text: 'It’s hidden, and everything it holds is kept. Add it again any time to bring it back.', confirmLabel: 'Remove' })) return;
    Addons.set(d.id, false); App.renderNav(); refreshLibrary(); bump();
  },
  addonOpen(d) { const a = Addons.list.find(x => x.id === d.id); if (!a) return; Modal.closeAll(); App.go(a.page || a.open); },
});
function addonsCard() {
  const on = Addons.list.filter(a => Addons.on(a.id));
  return `<div class="card stack"><h3>Add-ons</h3><p class="small muted">${on.length ? `On: ${on.map(a => esc(a.label)).join(', ')}.` : 'None added yet.'} Optional parts you can add from the library, and remove any time without losing anything.</p>
    <div class="row"><button class="btn" type="button" data-act="addonLibrary">${icon('layers')} Add-on library</button><button class="btn ghost" type="button" data-act="featureRequest" data-kind="addon">${icon('sparkle')} Request a feature</button></div></div>`;
}
