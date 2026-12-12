/* ===== addons.js ===== */
/* Add-ons: optional parts of Station that start off. Turning one off hides it; nothing it holds is deleted. */
'use strict';

const QURAN_HABIT = 'seed-habit-qur-an-reading';
const Addons = {
  list: [
    {
      id: 'hard75', label: '75 Hard', page: 'hard75', desc: '75 days of the same daily tasks, with a board and progress photos.',
      install() {},
      usedBy: r => r.col === 'hard75days' || (r.col === 'singles' && r.id === 'hard75' && (r.attempts || []).length > 0),
    },
    {
      id: 'islam', label: 'Islam', page: 'islam', desc: "Qur'an notes, du'a, learning, Ramadan and zakat preparation, and a Qur'an reading habit.",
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
      id: 'gymRotation', label: '10-day gym rotation', desc: 'A ten-day split to start your gym plan from. It only fills an empty plan.',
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
Object.assign(Actions, {
  addonToggle(d, el) { Addons.set(d.id, !!el.checked); App.renderNav(); bump(); },
});
function addonsCard() {
  return `<div class="card stack"><h3>Add-ons</h3><p class="small muted">Optional parts. Turning one off hides it and keeps its data.</p><div class="stack-s">${Addons.list.map(a => `<label class="check tall"><input type="checkbox" ${Addons.on(a.id) ? 'checked' : ''} data-act="addonToggle" data-id="${a.id}"><span>${esc(a.label)}<br><span class="tiny muted">${esc(a.desc)}</span></span></label>`).join('')}</div></div>`;
}
