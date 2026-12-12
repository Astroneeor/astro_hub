/* ===== islam.js ===== */
/* Islam: a quiet space for worship, learning and reflection — private, optional, no scores */
'use strict';

Schemas.quranStudy = {
  label: "Qur'an study note", titleKey: 'surah', size: 'wide',
  defaults: () => ({ date: D.today() }),
  fields: () => [
    { key: 'surah', label: 'Surah', required: true, placeholder: 'e.g. Al-Kahf' },
    { key: 'ayah', label: 'Ayah / range', placeholder: 'e.g. 60–82' },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'source', label: 'Translation or tafsir source', placeholder: 'Which translation or tafsir you read' },
    { key: 'reflection', label: 'Reflection', type: 'textarea', rows: 4 },
    { key: 'questions', label: 'Questions to ask or look up', type: 'textarea', rows: 2 },
    { key: 'lesson', label: 'Practical lesson', type: 'textarea', rows: 2 },
  ],
};
Schemas.duas = {
  label: "Du'a", titleKey: 'title', size: 'wide',
  fields: () => [
    { key: 'title', label: 'Title / when to say it', required: true, placeholder: 'e.g. Before sleeping' },
    { key: 'text', label: 'Text (Arabic and/or transliteration)', type: 'textarea', rows: 3, placeholder: 'Enter the text from a source you trust' },
    { key: 'meaning', label: 'Meaning', type: 'textarea', rows: 2 },
    { key: 'source', label: 'Source (where applicable)', placeholder: 'e.g. collection and number' },
    { key: 'notes', label: 'Personal notes', type: 'textarea', rows: 2, more: true },
  ],
};
Schemas.islamResources = {
  label: 'Resource', titleKey: 'title',
  defaults: () => ({ type: 'Book', status: 'Planned' }),
  fields: () => [
    { key: 'title', label: 'Title', required: true },
    { key: 'type', label: 'Type', type: 'select', options: ['Book', 'Course', 'Lecture', 'Adhkar reference', 'Other'] },
    { key: 'status', label: 'Status', type: 'select', options: ['Planned', 'In progress', 'Done'] },
    { key: 'link', label: 'Link', type: 'url', more: true },
    { key: 'notes', label: 'Notes', type: 'textarea', rows: 2, more: true },
  ],
};
Schemas.charityIntentions = {
  label: 'Charity intention', titleKey: 'title',
  fields: () => [{ key: 'title', label: 'Intention', required: true, placeholder: 'e.g. monthly sadaqah to …' }, { key: 'amount', label: 'Amount (CAD, optional)', type: 'money' }, { key: 'when', label: 'When', placeholder: 'e.g. first Friday of the month' }, { key: 'note', label: 'Note', more: true }],
  menu(c) { return [{ label: 'Record a donation in Finances', icon: 'wallet', act: () => openRecord('transactions', null, { type: 'Expense', category: 'Charity', amount: c.amount || null, description: c.title }) }]; },
};
Schemas.checklist = { label: 'Checklist item', titleKey: 'text', fields: () => [{ key: 'text', label: 'Item', required: true }] };
const ZAKAT_DEFAULTS = ['Confirm my zakat date (lunar year anniversary)', 'List cash and bank balances on that date', 'List gold and silver held', 'List investments and savings', 'List money owed to me that I expect back', 'List debts I owe that are due', 'Check the current nisab from a trusted source', 'Ask a knowledgeable person about anything unclear', 'Decide where the zakat will go', 'Record the payment in Finances (category: Charity)'];
Object.assign(Actions, {
  salahToggle(d) { const day = Habits.day(d.date); const salah = Object.assign({}, day.salah || {}); salah[d.p] = !salah[d.p]; Habits.setDay(d.date, { salah }); },
  salahSetting(d, el) { Settings.set({ salahTracking: !!el.checked }); },
  checkToggle(d, el) { Store.patch('checklist', d.id, { done: !!el.checked }); },
  checkAdd(d, el) { const inp = el.tagName === 'INPUT' ? el : $('input', el.closest('.quickadd')); const t = inp.value.trim(); if (!t) return; Store.put('checklist', { group: d.group, text: t, done: false }); inp.value = ''; },
  zakatReset() { ZAKAT_DEFAULTS.forEach((t, i) => { if (!Store.all('checklist').find(c => c.group === 'zakat' && c.text === t)) Store.put('checklist', { group: 'zakat', text: t, done: false, order: i }, { silent: true }); }); Sync.schedule(); bump(); },
});
registerPage({
  id: 'islam', title: 'Islam', icon: 'moon',
  render() {
    const tab = UI.get('islam') || 'today'; const today = D.today(); const s = Settings.get(); const prof = Store.single('islamProfile'); const day = Habits.day(today);
    const head = `<div class="page-head"><div><h1>Islam</h1><p>Worship, learning and reflection. Everything here is private and optional; there are no scores. Nothing is prefilled — add texts and references from sources you trust.</p></div></div>
      ${tabsHtml('islam', [{ id: 'today', label: 'Today' }, { id: 'quran', label: "Qur'an study" }, { id: 'dua', label: "Du'a" }, { id: 'learning', label: 'Learning' }, { id: 'charity', label: 'Charity' }, { id: 'ramadan', label: 'Ramadan & zakat' }, { id: 'reflections', label: 'Reflections' }], tab)}`;
    let body = '';
    if (tab === 'today') {
      const adhkar = Store.all('islamResources').filter(r => r.type === 'Adhkar reference');
      body = `<div class="grid grid-2">
        <div class="card stack"><div class="card-head"><h3>Salah</h3><label class="check"><input type="checkbox" ${s.salahTracking ? 'checked' : ''} data-act="salahSetting"> Track salah</label></div>${s.salahTracking ? `<div class="chips">${['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].map(p => { const k = p.toLowerCase(); return `<button class="chipbtn" type="button" aria-pressed="${!!(day.salah || {})[k]}" data-act="salahToggle" data-date="${today}" data-p="${k}">${p}</button>`; }).join('')}</div><p class="tiny faint">Prayer times are not shown here; use a source you trust.</p>` : '<p class="muted small">Optional. Turn it on to tick prayers from the daily check-in.</p>'}</div>
        <div class="card stack-s"><h3>Qur'an</h3><div class="form-grid"><div class="field"><label for="qsurah">Current surah</label><input class="input" id="qsurah" data-bind="single|islamProfile|surah" value="${esc(prof.surah || '')}"></div><div class="field"><label for="qayah">Ayah / page</label><input class="input" id="qayah" data-bind="single|islamProfile|ayah" value="${esc(prof.ayah || '')}"></div></div><div class="field"><label for="qint">Reading intention</label><input class="input" id="qint" data-bind="single|islamProfile|intention" value="${esc(prof.intention || '')}" placeholder="e.g. a page after Fajr"></div><button class="btn sm" type="button" data-act="new" data-col="quranStudy" data-surah="${esc(prof.surah || '')}">${icon('plus')} Study note</button></div>
        <div class="card stack-s"><div class="card-head"><h3>Morning & evening adhkar</h3><button class="btn ghost sm" type="button" data-act="new" data-col="islamResources" data-type="Adhkar reference">${icon('plus')} Reference</button></div>${adhkar.length ? `<div class="list">${adhkar.map(r => `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="islamResources" data-id="${r.id}">${esc(r.title)}</div><div class="meta">${r.link ? `<a href="${esc(r.link)}" target="_blank" rel="noopener">open</a>` : ''}${r.notes ? ' ' + esc(r.notes) : ''}</div></div>${menuBtn('islamResources', r.id)}</div>`).join('')}</div>` : '<div class="notice">No references yet. Add links to the adhkar collections you use; this app does not reproduce texts itself.</div>'}</div>
        <div class="card stack-s"><h3>Reflection</h3><p class="small muted">Shared with the daily check-in.</p><div class="field"><label for="refl_i">Today</label><input class="input" id="refl_i" data-bind="days|${today}|reflection" value="${esc(day.reflection || '')}" placeholder="One sentence"></div><button class="btn sm" type="button" data-act="new" data-col="notes" data-area="islam" data-type="Journal">${icon('pen')} Longer reflection</button></div></div>`;
    } else if (tab === 'quran') {
      const list = Store.all('quranStudy').sort(byKey('date', -1));
      body = `<div class="stack"><div class="row between"><p class="small muted">Surah and ayah, the source you read, your reflection, questions and a practical lesson.</p><button class="btn primary sm" type="button" data-act="new" data-col="quranStudy">${icon('plus')} Study note</button></div>${list.length ? `<div class="grid grid-2">${list.map(q => `<div class="card tight stack-s"><div class="row-nw between"><div class="title grow" style="font-weight:600" data-act="edit" data-col="quranStudy" data-id="${q.id}">${esc(q.surah)}${q.ayah ? ' · ' + esc(q.ayah) : ''}</div>${menuBtn('quranStudy', q.id)}</div><div class="small muted">${esc(D.fmt(q.date))}${q.source ? ' · ' + esc(q.source) : ''}</div>${q.reflection ? `<div class="small">${esc(q.reflection)}</div>` : ''}${q.lesson ? `<div class="small"><span class="muted">Lesson:</span> ${esc(q.lesson)}</div>` : ''}</div>`).join('')}</div>` : emptyState('No study notes yet.')}</div>`;
    } else if (tab === 'dua') {
      const list = Store.all('duas').sort(byKey('title'));
      body = `<div class="stack"><div class="row between"><p class="small muted">Your own collection. Add text, meaning and source from references you trust.</p><button class="btn primary sm" type="button" data-act="new" data-col="duas">${icon('plus')} Du'a</button></div>${list.length ? `<div class="grid grid-2">${list.map(d => `<div class="card tight stack-s"><div class="row-nw between"><div class="title grow" style="font-weight:600" data-act="edit" data-col="duas" data-id="${d.id}">${esc(d.title)}</div>${menuBtn('duas', d.id)}</div>${d.text ? `<div class="prewrap" style="font-family:var(--font-serif);font-size:1.05rem">${esc(d.text)}</div>` : ''}${d.meaning ? `<div class="small muted">${esc(d.meaning)}</div>` : ''}${d.source ? `<div class="tiny faint">${esc(d.source)}</div>` : ''}</div>`).join('')}</div>` : emptyState("No du'as saved yet.")}</div>`;
    } else if (tab === 'learning') {
      const list = Store.all('islamResources').filter(r => r.type !== 'Adhkar reference');
      body = `<div class="stack"><div class="row between"><p class="small muted">Books, courses and lectures.</p><button class="btn primary sm" type="button" data-act="new" data-col="islamResources">${icon('plus')} Resource</button></div>${list.length ? `<div class="card list">${list.map(r => `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="islamResources" data-id="${r.id}">${esc(r.title)}</div><div class="meta"><span class="pill">${esc(r.type)}</span>${r.link ? ` <a href="${esc(r.link)}" target="_blank" rel="noopener">open</a>` : ''}${r.notes ? ' · ' + esc(r.notes) : ''}</div></div><select class="select sm" style="width:auto" aria-label="Status" data-bind="islamResources|${r.id}|status">${optList(['Planned', 'In progress', 'Done'], r.status)}</select>${menuBtn('islamResources', r.id)}</div>`).join('')}</div>` : emptyState('Nothing here yet.')}</div>`;
    } else if (tab === 'charity') {
      const intents = Store.all('charityIntentions'); const donations = Store.all('transactions').filter(t => t.category === 'Charity' && t.type === 'Expense').sort(byKey('date', -1));
      body = `<div class="grid grid-2"><div class="card stack-s"><div class="card-head"><h3>Intentions</h3><button class="btn ghost sm" type="button" data-act="new" data-col="charityIntentions">${icon('plus')}</button></div>${intents.length ? `<div class="list">${intents.map(c => `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="charityIntentions" data-id="${c.id}">${esc(c.title)}</div><div class="meta">${c.amount ? money(c.amount) + ' · ' : ''}${esc(c.when || '')}</div></div><button class="btn sm" type="button" data-act="new" data-col="transactions" data-type="Expense" data-category="Charity" data-amount="${c.amount || ''}" data-description="${esc(c.title)}">Record</button>${menuBtn('charityIntentions', c.id)}</div>`).join('')}</div>` : '<p class="muted small">Private intentions for giving.</p>'}</div>
        <div class="card stack-s"><div class="card-head"><h3>Donations recorded</h3><span class="tiny faint">From Finances · category Charity</span></div>${donations.length ? `<div class="list">${donations.map(t => `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="transactions" data-id="${t.id}">${esc(t.description || 'Donation')}</div><div class="meta">${esc(D.fmt(t.date))}</div></div><strong class="num">${money(t.amount)}</strong></div>`).join('')}</div>` : '<p class="muted small">Donations you record in Finances with the Charity category appear here — entered once, shown in both places.</p>'}</div></div>`;
    } else if (tab === 'ramadan') {
      const r = Store.single('ramadan'); const zk = Store.all('checklist').filter(c => c.group === 'zakat').sort((a, b) => (a.order || 0) - (b.order || 0));
      const f = (k, label, ph) => `<div class="field"><label for="rm_${k}">${label}</label>${inlineArea('single', 'ramadan', k, r[k], ph, 2)}</div>`;
      body = `<div class="grid grid-2"><div class="card stack-s"><h3>Ramadan planning</h3><p class="small muted">A plan in your own words, ready before the month starts.</p>${f('intentions', 'Intentions for the month', 'What I hope for this Ramadan')}${f('quranPlan', "Qur'an plan", 'e.g. a juz a day after Fajr and before Isha')}${f('prayerPlan', 'Prayer & night plan', 'Taraweeh, tahajjud, where and when')}${f('mealsPlan', 'Suhoor & iftar plan', 'Simple meals, prep days, invitations')}${f('charityPlan', 'Charity plan', 'When and where to give')}${f('schedule', 'Schedule adjustments', 'Work hours, gym, sleep')}</div>
        <div class="card stack-s"><div class="card-head"><h3>Zakat preparation</h3><button class="btn ghost sm" type="button" data-act="zakatReset">Restore defaults</button></div><div class="notice warn">A preparation checklist only. This app performs no zakat calculation and gives no rulings; confirm the nisab, rates and your situation with a trusted scholar or source.</div>${zk.length ? `<div class="list">${zk.map(c => `<div class="item ${c.done ? 'done' : ''}"><input type="checkbox" class="cb sq" ${c.done ? 'checked' : ''} data-act="checkToggle" data-id="${c.id}" aria-label="${esc(c.text)}"><div class="body"><div class="title" data-act="edit" data-col="checklist" data-id="${c.id}">${esc(c.text)}</div></div>${menuBtn('checklist', c.id)}</div>`).join('')}</div>` : ''}<div class="quickadd"><input class="input sm" id="qa_zakat" placeholder="Add an item…" data-enter="checkAdd" data-group="zakat"><button class="btn sm" type="button" data-act="checkAdd" data-group="zakat">${icon('plus')}</button></div></div></div>`;
    } else {
      const list = Store.all('notes').filter(n => !n.archived && n.area === 'islam').sort(byKey('date', -1));
      body = `<div class="stack"><div class="row between"><p class="small muted">Longer reflections, kept with your notes.</p><button class="btn primary sm" type="button" data-act="new" data-col="notes" data-area="islam" data-type="Journal">${icon('plus')} Reflection</button></div>${list.length ? `<div class="grid grid-3">${list.map(noteCard).join('')}</div>` : emptyState('No reflections yet.')}</div>`;
    }
    return head + body;
  },
});
registerSearch(q => !Addons.on('islam') ? [] : Store.all('duas').filter(d => matchText(q, d.title, d.text, d.meaning)).map(d => ({ kind: "Du'a", title: d.title, open: () => openRecord('duas', d.id) })));
registerSearch(q => !Addons.on('islam') ? [] : Store.all('quranStudy').filter(x => matchText(q, x.surah, x.reflection, x.lesson)).map(x => ({ kind: "Qur'an", title: `${x.surah} ${x.ayah || ''}`, open: () => openRecord('quranStudy', x.id) })));

