/* ===== boot.js ===== */
/* Boot: load local store, seed starters and labelled examples once, start the app and sync */
'use strict';

function seedData() {
  const s = Settings.get(); if (s.demoSeeded) return;
  const today = D.today(); const put = (col, rec) => { if (!Store.raw(col, rec.id)) Store.put(col, Object.assign({ updatedAt: 1, createdAt: 1 }, rec), { silent: true, keepTime: true }); };
  /* starters (editable, not examples) */
  [['photography', 'Photography', 'sessions', '', 'camera'], ['poetry', 'Poetry', 'count', 'Poems written', 'pen'], ['reading', 'Reading', 'count', 'Books finished', 'book'], ['soccer', 'Soccer', 'sessions', '', 'activity'], ['badminton', 'Badminton', 'sessions', '', 'activity'], ['travel', 'Travel', 'notes', '', 'compass']].forEach(([id, name, tracking, countLabel, ic], i) => put('hobbies', { id: 'seed-hobby-' + id, name, status: id === 'travel' ? 'Occasional' : 'Active', tracking, countLabel, icon: ic, why: '', ideas: '' }));
  [["Qur'an reading", 'daily'], ['Movement', 'daily'], ['Focused research', 'days'], ['Reading', 'daily'], ['Sleep routine', 'daily']].forEach(([name, type], i) => put('habits', { id: 'seed-habit-' + slug(name), name, schedule: { type, days: type === 'days' ? [1, 2, 3, 4, 5] : [], times: 3 }, order: i, createdDate: today }));
  [['Emergency fund'], ['Travel'], ['Education'], ['Major purchase']].forEach(([name]) => put('savings', { id: 'seed-savings-' + slug(name), name, target: null, allocated: 0, targetDate: '', note: '' }));
  ZAKAT_DEFAULTS.forEach((t, i) => put('checklist', { id: 'seed-zakat-' + i, group: 'zakat', text: t, done: false, order: i }));
  /* clearly labelled examples (removable in Settings) */
  put('tasks', { id: 'ex-task-1', demo: true, title: 'Example: look over last experiment’s results', area: 'research', status: 'Next', priority: 'Medium', plannedDate: today, effort: '30 min' });
  put('tasks', { id: 'ex-task-2', demo: true, title: 'Example: renew library card', area: 'personal', category: 'Renewal', status: 'Next', priority: 'Low', dueDate: D.add(today, 10) });
  put('projects', { id: 'ex-proj-1', demo: true, name: 'Example: thesis chapter — methods', area: 'research', kind: 'Thesis chapter', status: 'Active', outcome: 'A complete, reviewed methods chapter', nextActionId: 'ex-task-3' });
  put('tasks', { id: 'ex-task-3', demo: true, title: 'Example: outline the methods chapter', area: 'research', status: 'Next', priority: 'High', projectId: 'ex-proj-1' });
  put('notes', { id: 'ex-note-1', demo: true, title: 'Example: a post about learning to rest', type: 'Idea', area: 'writing', date: today, content: 'Notes capture anything. From a note you can create a task or a project, and the link back is kept.' });
  put('events', { id: 'ex-event-1', demo: true, title: 'Example: supervisor meeting', area: 'research', type: 'Meeting', date: D.add(today, 1), startTime: '10:00', endTime: '10:30' });
  put('transactions', { id: 'ex-tx-1', demo: true, type: 'Expense', amount: 42.18, category: 'Groceries', date: today, description: 'Example: weekly groceries' });
  put('bills', { id: 'ex-bill-1', demo: true, name: 'Example: streaming subscription', amount: 12.99, frequency: 'Monthly', nextDate: D.add(today, 12), category: 'Subscriptions', active: true, reviewDate: D.add(today, 60) });
  put('experiments', { id: 'ex-exp-1', demo: true, name: 'Example: exp-001 baseline', status: 'Done', date: D.add(today, -3), question: 'Does the baseline reproduce the reported result? (placeholder — replace with yours)', cohort: 'cohort-name-v1', model: 'baseline model', preproc: 'preproc v1', split: '5-fold CV, patient-level', metrics: 'Dice 0.00 (placeholder)', changed: 'Nothing; first run.', why: 'Establish a reference point.', happened: 'Replace with what actually happened.', interpretation: '', nextStep: 'Try the first change you have in mind.' });
  put('papers', { id: 'ex-paper-1', demo: true, title: 'Example: a paper on MS lesion segmentation', authors: 'Author et al.', year: 2024, topic: 'lesion segmentation', status: 'To read', relevance: 'High', finding: 'Replace with the paper’s main finding.' });
  put('recipes', { id: 'ex-recipe-1', demo: true, name: 'Example: chicken and rice', servings: 4, prepTime: '40 min', tags: ['High-Protein'], reliable: true, ingredients: [{ qty: 600, unit: 'g', name: 'chicken thighs', group: 'Protein' }, { qty: 2, unit: 'cup', name: 'basmati rice', group: 'Grains' }, { qty: 1, unit: '', name: 'onion', group: 'Produce' }, { qty: 2, unit: 'tbsp', name: 'olive oil', group: 'Pantry' }, { qty: 1, unit: 'tsp', name: 'cumin', group: 'Pantry' }], instructions: 'Brown the chicken, soften the onion with cumin, add rinsed rice and water, cover and cook until done.' });
  put('workoutTemplates', { id: 'ex-wt-1', demo: true, name: 'Example: full body A', type: 'Strength', exercises: [{ name: 'Squat', sets: [{ reps: 5, weight: '' }, { reps: 5, weight: '' }, { reps: 5, weight: '' }] }, { name: 'Bench press', sets: [{ reps: 8, weight: '' }, { reps: 8, weight: '' }, { reps: 8, weight: '' }] }, { name: 'Row', sets: [{ reps: 8, weight: '' }, { reps: 8, weight: '' }, { reps: 8, weight: '' }] }] });
  put('pieces', { id: 'ex-piece-1', demo: true, title: 'Example: why I keep a notebook', stage: 'Idea', theme: 'attention', q1: 'Replace with what you are trying to say.', checklist: EDIT_CHECKLIST.map(t => ({ text: t, done: false })) });
  put('goals', { id: 'ex-goal-1', demo: true, title: 'Example: submit one manuscript this year', area: 'research', horizon: 'This year', status: 'Active', why: 'Replace with your own goal and why it matters.', success: 'Manuscript submitted and acknowledged.', featured: true });
  Store.put('singles', Object.assign({ id: 'settings', updatedAt: 1, createdAt: 1 }, Store.single('settings'), { id: 'settings', demoSeeded: true }), { silent: true, keepTime: true });
}
/* One-time upgrades for existing data. Fixed ids + old timestamps, so another device's copy always wins. */
function migrate() {
  // 75 Hard routine switch: with cloud sync it waits until after the first pull, so another device's progress isn't overwritten
  try { if (typeof H75 !== 'undefined' && !(typeof Supa !== 'undefined' && Supa.signedIn())) H75.applyRoutine(); } catch (e) { console.warn(e); }
  try { if (typeof migrateProjectDocs !== 'undefined' && !(typeof Supa !== 'undefined' && Supa.signedIn())) migrateProjectDocs(); } catch (e) { console.warn(e); }
  // Finances: "Fitness" became "Sports & fitness"
  try {
    const st = Settings.get(); const custom = Array.isArray(st.categories) ? st.categories : null;
    if (custom && custom.includes('Fitness') && !custom.includes('Sports & fitness')) Settings.set({ categories: custom.map(c => c === 'Fitness' ? 'Sports & fitness' : c) });
    if (!custom || custom.includes('Fitness') || custom.includes('Sports & fitness')) {
      Store.all('transactions').filter(t => t.category === 'Fitness').forEach(t => Store.put('transactions', Object.assign({}, t, { category: 'Sports & fitness' }), { silent: true }));
      Store.all('budgets').filter(b => b.category === 'Fitness').forEach(b => { Store.put('budgets', Object.assign({}, b, { id: b.month + '_' + slug('Sports & fitness'), category: 'Sports & fitness' }), { silent: true }); Store.remove('budgets', b.id, { silent: true }); });
    }
  } catch (e) { console.warn('categories', e); }
  const today = D.today(); const old = { updatedAt: 1, createdAt: 1 }; const quiet = { silent: true, keepTime: true };
  // Stretching joins the daily check-in
  if (!Store.all('habits').some(h => /stretch/i.test(h.name || '')) && !Store.raw('habits', 'seed-habit-stretching')) {
    const order = Store.all('habits').reduce((m, h) => Math.max(m, h.order || 0), -1) + 1;
    Store.put('habits', Object.assign({ id: 'seed-habit-stretching', name: 'Stretching', schedule: { type: 'daily', days: [], times: 3 }, order, createdDate: today, why: 'A few minutes keeps the body loose.' }, old), quiet);
  }
  // The gym plan starts from any workout templates you saved before
  if (!Store.raw('singles', 'gymPlan')) {
    const days = Store.all('workoutTemplates').filter(t => (t.exercises || []).some(e => e.name)).map(t => ({
      id: 'day-' + t.id, name: t.name || 'Workout', weekdays: t.demo ? [1, 4] : [], demo: !!t.demo,
      exercises: t.exercises.filter(e => e.name).map((e, i) => { const sets = (e.sets || []).length || 3; const reps = Number(e.sets && e.sets[0] && e.sets[0].reps) || 8; const w = (e.sets || []).map(x => Number(x.weight)).find(x => x > 0); return { id: `x-${t.id}-${i}`, name: e.name, sets, repMin: reps, repMax: reps <= 6 ? reps + 2 : reps + 4, inc: 2.5, start: w || null }; }),
    }));
    if (days.length) Store.put('singles', Object.assign({ id: 'gymPlan', days, notes: (Store.single('program') || {}).text || '' }, old), quiet);
  }
  const gp = Store.raw('singles', 'gymPlan');
  if (!(gp && (gp.days || []).some(d => !d.demo)) && !(gp && gp.seededTen)) {
    const names = ['Upper Back + Triceps + Forearms', 'Functional Leg Day', 'Chest + Biceps + Shoulders', 'Abs + Functional + Forearms', 'SARMS', 'Legs', 'Functional Cardio + Rest', 'Lats + Triceps + Forearms', 'Abs + Cardio', 'Chest + Biceps + Shoulders'];
    Store.put('singles', Object.assign({}, gp || {}, { id: 'gymPlan', days: names.map((name, i) => ({ id: 'rot-' + (i + 1), name, exercises: [] })), notes: (gp && gp.notes) || '', seededTen: true }, old), quiet);
  }
}
(async function boot() {
  if (!await Account.start()) return;
  try { await Store.load(); } catch (e) { console.error(e); }
  try { seedData(); } catch (e) { console.error('seed', e); }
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
  Sync.init();
  try { CalFeed.boot(); } catch (e) { console.warn(e); }
  setTimeout(() => { try { ExtCal.refresh(); } catch (e) {} }, 2500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { try { ExtCal.refresh(); } catch (e) {} } });
})();

