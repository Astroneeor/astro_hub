/* ===== boot.js ===== */
/* Boot: load the local copy, set up a new account (name, add-ons, starters, labelled examples), start the app and sync */
'use strict';

function seedData() {
  const today = D.today(); const put = (col, rec) => { if (!Store.raw(col, rec.id)) Store.put(col, Object.assign({ updatedAt: 1, createdAt: 1 }, rec), { silent: true, keepTime: true }); };
  /* starters (editable, not examples) */
  [['photography', 'Photography', 'sessions', '', 'camera'], ['reading', 'Reading', 'count', 'Books finished', 'book'], ['sport', 'Sport', 'sessions', '', 'activity'], ['travel', 'Travel', 'notes', '', 'compass']].forEach(([id, name, tracking, countLabel, ic]) => put('hobbies', { id: 'seed-hobby-' + id, name, status: id === 'travel' ? 'Occasional' : 'Active', tracking, countLabel, icon: ic, why: '', ideas: '' }));
  [['Movement', 'daily'], ['Focused work', 'days'], ['Reading', 'daily'], ['Sleep routine', 'daily']].forEach(([name, type], i) => put('habits', { id: 'seed-habit-' + slug(name), name, schedule: { type, days: type === 'days' ? [1, 2, 3, 4, 5] : [], times: 3 }, order: i, createdDate: today }));
  [['Emergency fund'], ['Travel'], ['Education'], ['Major purchase']].forEach(([name]) => put('savings', { id: 'seed-savings-' + slug(name), name, target: null, allocated: 0, targetDate: '', note: '' }));
  /* clearly labelled examples (removable in Settings) */
  put('tasks', { id: 'ex-task-1', demo: true, title: 'Example: book a dentist appointment', area: 'personal', status: 'Next', priority: 'Medium', plannedDate: today, effort: '10 min' });
  put('tasks', { id: 'ex-task-2', demo: true, title: 'Example: renew library card', area: 'personal', category: 'Renewal', status: 'Next', priority: 'Low', dueDate: D.add(today, 10) });
  put('projects', { id: 'ex-proj-1', demo: true, name: 'Example: repaint the bedroom', area: 'personal', status: 'Active', outcome: 'Two coats up and the furniture back in place', nextActionId: 'ex-task-3' });
  put('tasks', { id: 'ex-task-3', demo: true, title: 'Example: pick a colour', area: 'personal', status: 'Next', priority: 'High', projectId: 'ex-proj-1' });
  put('notes', { id: 'ex-note-1', demo: true, title: 'Example: a post about learning to rest', type: 'Idea', area: 'writing', date: today, content: 'Notes capture anything. From a note you can create a task or a project, and the link back is kept.' });
  put('events', { id: 'ex-event-1', demo: true, title: 'Example: coffee with a friend', area: 'personal', type: 'Social', date: D.add(today, 1), startTime: '10:00', endTime: '11:00' });
  put('transactions', { id: 'ex-tx-1', demo: true, type: 'Expense', amount: 42.18, category: 'Groceries', date: today, description: 'Example: weekly groceries' });
  put('bills', { id: 'ex-bill-1', demo: true, name: 'Example: streaming subscription', amount: 12.99, frequency: 'Monthly', nextDate: D.add(today, 12), category: 'Subscriptions', active: true, reviewDate: D.add(today, 60) });
  put('experiments', { id: 'ex-exp-1', demo: true, name: 'Example: exp-001 baseline', status: 'Done', date: D.add(today, -3), question: 'Does the simplest approach already work? (placeholder, replace with yours)', cohort: 'data-v1', model: 'baseline', preproc: 'v1', split: '80/20 split', metrics: 'Score 0.00 (placeholder)', changed: 'Nothing; first run.', why: 'Establish a reference point.', happened: 'Replace with what actually happened.', interpretation: '', nextStep: 'Try the first change you have in mind.' });
  put('papers', { id: 'ex-paper-1', demo: true, title: 'Example: a paper you want to read', authors: 'Author et al.', year: 2024, topic: 'your topic', status: 'To read', relevance: 'High', finding: 'Replace with the paper’s main finding.' });
  put('recipes', { id: 'ex-recipe-1', demo: true, name: 'Example: chicken and rice', servings: 4, prepTime: '40 min', tags: ['High-Protein'], reliable: true, ingredients: [{ qty: 600, unit: 'g', name: 'chicken thighs', group: 'Protein' }, { qty: 2, unit: 'cup', name: 'basmati rice', group: 'Grains' }, { qty: 1, unit: '', name: 'onion', group: 'Produce' }, { qty: 2, unit: 'tbsp', name: 'olive oil', group: 'Pantry' }, { qty: 1, unit: 'tsp', name: 'cumin', group: 'Pantry' }], instructions: 'Brown the chicken, soften the onion with cumin, add rinsed rice and water, cover and cook until done.' });
  put('pieces', { id: 'ex-piece-1', demo: true, title: 'Example: why I keep a notebook', stage: 'Idea', theme: 'attention', q1: 'Replace with what you are trying to say.', checklist: EDIT_CHECKLIST.map(t => ({ text: t, done: false })) });
  put('goals', { id: 'ex-goal-1', demo: true, title: 'Example: read twelve books this year', area: 'hobbies', horizon: 'This year', status: 'Active', why: 'Replace with your own goal and why it matters.', success: 'Twelve finished books on the list.', featured: true });
  Store.put('singles', Object.assign({ id: 'settings', updatedAt: 1, createdAt: 1 }, Store.single('settings'), { id: 'settings', demoSeeded: true }), { silent: true, keepTime: true });
}
/* One-time upgrades for existing data. Fixed ids + old timestamps, so another device's copy always wins. */
function migrate() {
  // Finances: "Fitness" became "Sports & fitness"
  try {
    const st = Settings.get(); const custom = Array.isArray(st.categories) ? st.categories : null;
    if (custom && custom.includes('Fitness') && !custom.includes('Sports & fitness')) Settings.set({ categories: custom.map(c => c === 'Fitness' ? 'Sports & fitness' : c) });
    if (!custom || custom.includes('Fitness') || custom.includes('Sports & fitness')) {
      Store.all('transactions').filter(t => t.category === 'Fitness').forEach(t => Store.put('transactions', Object.assign({}, t, { category: 'Sports & fitness' }), { silent: true }));
      Store.all('budgets').filter(b => b.category === 'Fitness').forEach(b => { Store.put('budgets', Object.assign({}, b, { id: b.month + '_' + slug('Sports & fitness'), category: 'Sports & fitness' }), { silent: true }); Store.remove('budgets', b.id, { silent: true }); });
    }
  } catch (e) { console.warn('categories', e); }
  const old = { updatedAt: 1, createdAt: 1 }; const quiet = { silent: true, keepTime: true };
  // The gym plan starts from any workout templates you saved before
  if (!Store.raw('singles', 'gymPlan')) {
    const days = Store.all('workoutTemplates').filter(t => !t.demo && (t.exercises || []).some(e => e.name)).map(t => ({
      id: 'day-' + t.id, name: t.name || 'Workout', weekdays: [],
      exercises: t.exercises.filter(e => e.name).map((e, i) => { const sets = (e.sets || []).length || 3; const reps = Number(e.sets && e.sets[0] && e.sets[0].reps) || 8; const w = (e.sets || []).map(x => Number(x.weight)).find(x => x > 0); return { id: `x-${t.id}-${i}`, name: e.name, sets, repMin: reps, repMax: reps <= 6 ? reps + 2 : reps + 4, inc: 2.5, start: w || null }; }),
    }));
    if (days.length) Store.put('singles', Object.assign({ id: 'gymPlan', days, notes: (Store.single('program') || {}).text || '' }, old), quiet);
  }
}
(async function boot() {
  if (!await Account.start()) return;
  const me = Account.session().userId;
  Local.use(me); IDB.use(me); FileBlobs.use(me);
  Supa.open(me, await Store.load());
  const empty = () => !Object.keys(Store.data).some(c => Store.col(c).size) && !Supa.unreadable.size;
  if (!Supa.complete || empty()) { // first time on this device, or set-up was never finished: nothing is shown or added until the account's data is here
    Account.show('wait');
    try { await Supa.pull(); } catch (e) { if (!e.signedOut) Account.show('retry', { message: e.message }); return; }
  }
  const fresh = empty(); const picked = fresh ? await Account.setUp() : null;
  Account.hide();
  if (fresh) {
    try { seedData(); } catch (e) { console.error('seed', e); }
    Settings.set({ name: picked.name, tz: deviceZone() }); picked.addons.forEach(id => Addons.set(id, true));
  }
  try { migrate(); } catch (e) { console.error('migrate', e); }
  // Reopen exactly where you were (iPhone closes home-screen apps in the background)
  const sess = Session.read(); const deep = (() => { try { return location.hash.slice(1); } catch (e) { return ''; } })();
  const resume = sess && (!deep || deep === sess.route); // a link to another page wins; our own #page doesn't
  if (resume) { if (sess.ui) Object.assign(UI.s, sess.ui); if (sess.route) App.startRoute = sess.route; }
  App.init();
  if (resume) {
    if (sess.scroll) setTimeout(() => window.scrollTo(0, sess.scroll), 80);
    setTimeout(() => {
      try {
        const r = sess.rv;
        if (r && Schemas[r.col]) { if (r.id) { if (Store.get(r.col, r.id)) RecordView.open(r.col, r.id, {}, { full: r.full, focus: r.focus }); } else if (r.draft) RecordView.open(r.col, null, r.defaults || {}, { full: r.full, focus: r.focus, draft: r.draft }); }
        else if (sess.ci) CheckIn.open(sess.ci);
      } catch (e) { console.warn('restore', e); }
    }, 140);
  }
  SaveStatus.refresh();
  Reminders.start();
  try { Nudge.start(); } catch (e) { console.warn(e); }
  Supa.start(); SignOut.others();
  try { CalFeed.boot(); ExtCal.boot(); } catch (e) { console.warn(e); }
})();

