/* ===== hobbies.js ===== */
/* Hobbies: gallery of life-area cards with notes, practice logs and collections */
'use strict';

const HOBBY_STATUS = ['Active', 'Occasional', 'Paused', 'Want to Try'];
const TRACK_STYLES = [{ value: 'notes', label: 'Just notes' }, { value: 'sessions', label: 'Practice sessions' }, { value: 'count', label: 'Count things (books, poems, outings…)' }];
Schemas.hobbies = {
  label: 'Hobby', titleKey: 'name',
  defaults: () => ({ status: 'Active', tracking: 'notes', icon: 'sparkle' }),
  fields: () => [
    { key: 'name', label: 'Hobby', required: true },
    { key: 'status', label: 'Status', type: 'select', options: HOBBY_STATUS },
    { key: 'why', label: 'Why I enjoy it', type: 'textarea', rows: 2 },
    { key: 'intention', label: 'Intention or goal (optional)', placeholder: 'e.g. one outing a month' },
    { key: 'coverUrl', label: 'Cover image URL (optional)', type: 'url', more: true, help: 'Or upload a photo from the hobby page' },
  ],
  menu(h) { return [{ label: 'Open hobby', icon: 'eye', act: () => Actions.hobbyOpen({ id: h.id }) }, { label: 'Upload cover photo', icon: 'image', act: () => Actions.hobbyCover({ id: h.id }) }]; },
  customOpen: (rec, defaults) => { if (rec) Actions.hobbyOpen({ id: rec.id }); else Actions.hobbyNew(defaults || {}); return true; },
};
Schemas.hobbyLogs = {
  label: 'Log entry', titleKey: 'note',
  defaults: () => ({ date: D.today() }),
  fields: rec => { const h = Store.get('hobbies', rec.hobbyId) || {}; return [
    { key: 'date', label: 'Date', type: 'date', required: true },
    { key: 'note', label: 'What did you do?', type: 'textarea', rows: 3, placeholder: 'Shot the river at sunset, read 40 pages, wrote a poem…' },
    { key: 'minutes', label: 'Minutes (optional)', type: 'number', step: 5, min: 0 },
    { key: 'count', label: h.countLabel || 'Amount (optional)', type: 'number', step: 1, min: 0, help: 'Photos taken, pages read, poems written — anything you like counting' },
  ]; },
};
Schemas.explore = { label: 'Idea to try', titleKey: 'title', fields: () => [{ key: 'title', label: 'Something new to try', required: true }, { key: 'note', label: 'Why it appeals', more: true }] };
Schemas.media = { label: 'Item', titleKey: 'caption', fields: () => [{ key: 'caption', label: 'Caption / title' }, { key: 'text', label: 'Text (for writing)', type: 'textarea', rows: 6 }] };

function hobbyCover(h) { if (h.coverUrl) return h.coverUrl; const m = h.coverId ? Store.get('media', h.coverId) : null; return m ? m.dataUrl : ''; }
Object.assign(Actions, {
  hobbyOpen(d) { UI.set('hobbyOpen', d.id); UI.set('hbAll', null); if (App.route !== 'hobbies') App.go('hobbies'); else { bump(); window.scrollTo({ top: 0 }); } },
  hobbyClose() { UI.set('hobbyOpen', null); bump(); window.scrollTo({ top: 0 }); },
  hobbyCover(d) { pickImage(dataUrl => { const m = Store.put('media', { ownerCol: 'hobbies', ownerId: d.id, kind: 'cover', dataUrl }); Store.patch('hobbies', d.id, { coverId: m.id, coverUrl: '' }); toast('Cover updated'); }, 1200); },
  hobbyLog(d) { openRecord('hobbyLogs', null, { hobbyId: d.id }, { title: 'Log an entry' }); },
  hobbyAddPhoto(d) { pickImage(dataUrl => { Store.put('media', { ownerCol: 'hobbies', ownerId: d.id, kind: 'image', dataUrl, caption: '' }); toast('Added to collection'); }, 1000); },
  hobbyAddText(d) { formModal({ title: 'Add a piece of writing', submitLabel: 'Add', fields: [{ key: 'caption', label: 'Title' }, { key: 'text', label: 'Text', type: 'textarea', rows: 8, required: true }], onSave: v => { Store.put('media', { ownerCol: 'hobbies', ownerId: d.id, kind: 'text', text: v.text, caption: v.caption }); } }); },
  exploreStart(d) { const e = Store.get('explore', d.id); const h = Store.put('hobbies', { name: e.title, status: 'Want to Try', tracking: 'notes', why: e.note || '', links: [] }); Store.remove('explore', d.id); toast(`${e.title} added as a hobby`, { undo: () => { Store.remove('hobbies', h.id); Store.put('explore', e); } }); Actions.hobbyOpen({ id: h.id }); },
  exploreQuick(d, el) { const inp = el.tagName === 'INPUT' ? el : $('input', el.closest('.quickadd')); const t = inp.value.trim(); if (!t) return; Store.put('explore', { title: t }); inp.value = ''; },
});
function hobbyLogLine(l) { const bits = []; if (l.count != null && l.count !== '') bits.push(`<b class="num">${l.count}</b>`); if (l.minutes) bits.push(`${l.minutes} min`); return `<div class="hb-log"><button type="button" class="hb-lb" data-act="edit" data-col="hobbyLogs" data-id="${l.id}"><span class="hb-ld">${esc(D.rel(l.date) === 'Today' || D.rel(l.date) === 'Yesterday' ? D.rel(l.date) : D.fmt(l.date, 'short'))}</span><span class="hb-lt">${bits.length ? bits.join(' · ') + ' · ' : ''}${esc(l.note || 'Logged')}</span></button>${menuBtn('hobbyLogs', l.id)}</div>`; }
/* ---------- hobby page: learn, try, buy, log, keep ---------- */
const HB_STAGES = [{ k: 0, label: 'Want to learn', ic: 'circle' }, { k: 1, label: 'Learning', ic: 'activity' }, { k: 2, label: 'Got it', ic: 'check' }];
function hbList(h, k) { return Array.isArray(h[k]) ? h[k] : []; }
function hbMoney(n) { return n ? money(n).replace(/\.00$/, '') : ''; }
function hbParseBuy(v) { let s = (v || '').trim(); let url = ''; const m = s.match(/(https?:\/\/\S+|www\.\S+)/i); if (m) { url = /^www\./i.test(m[1]) ? 'https://' + m[1] : m[1]; s = s.replace(m[1], ' '); } let price = 0; const pm = s.match(/\$\s?(\d[\d,]*(?:\.\d{1,2})?)|(\d[\d,]*(?:\.\d{1,2})?)\s?\$/); if (pm) { price = parseFloat((pm[1] || pm[2]).replace(/,/g, '')); s = s.replace(pm[0], ' '); } return { name: s.replace(/\s{2,}/g, ' ').replace(/[\s\-–—:|,]+$/, '').trim(), price, url }; }
function hbSkills(h) {
  const list = hbList(h, 'skills'); const got = list.filter(x => x.stage === 2).length; const order = x => x.stage === 1 ? 0 : x.stage === 0 ? 1 : 2;
  const rows = list.slice().sort((a, b) => order(a) - order(b));
  return `<div class="card stack-s hb-box hb-o2"><div class="row-nw between"><h3>${icon('book')} Skills to learn</h3>${list.length ? `<span class="small muted num">${got} of ${list.length} learned</span>` : ''}</div>
    ${list.length ? `<div class="hb-skbar">${list.map(x => `<i class="s${x.stage || 0}"></i>`).join('')}</div>` : ''}
    <div class="hb-rows">${rows.map(x => { const st = HB_STAGES[x.stage || 0]; return `<div class="hb-row hb-sk s${x.stage || 0}"><button type="button" class="hb-stage" data-act="hbSkill" data-hid="${h.id}" data-iid="${x.id}" title="${st.label} — tap to move on">${icon(st.ic)}<span>${st.label}</span></button><input class="hb-in" data-hbi="${h.id}|skills|${x.id}|name" value="${esc(x.name)}" aria-label="Skill"><button type="button" class="btn icon ghost sm" data-act="hbItemMenu" data-hid="${h.id}" data-list="skills" data-iid="${x.id}" aria-label="Options">${icon('more')}</button></div>`; }).join('')}</div>
    <div class="quickadd sm"><input class="input sm" id="hbadd_skills_${h.id}" placeholder="A skill to learn… e.g. Manual exposure (Enter)" data-enter="hbAdd" data-hid="${h.id}" data-list="skills" autocomplete="off"></div></div>`;
}
function hbTries(h) {
  const list = hbList(h, 'tries'); const open = list.filter(x => !x.done), done = list.filter(x => x.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  return `<div class="card stack-s hb-box hb-o3"><div class="row-nw between"><h3>${icon('compass')} Things to try</h3>${done.length ? `<span class="small muted num">${done.length} tried</span>` : ''}</div>
    <div class="hb-rows">${open.map(x => `<div class="hb-row"><input type="checkbox" class="cb" data-act="hbTry" data-hid="${h.id}" data-iid="${x.id}" aria-label="Tried it"><input class="hb-in" data-hbi="${h.id}|tries|${x.id}|text" value="${esc(x.text)}" aria-label="Idea"><button type="button" class="btn icon ghost sm" data-act="hbItemMenu" data-hid="${h.id}" data-list="tries" data-iid="${x.id}" aria-label="Options">${icon('more')}</button></div>`).join('') || (list.length ? '' : '<p class="small muted">Techniques, places, challenges, styles — little experiments.</p>')}</div>
    <div class="quickadd sm"><input class="input sm" id="hbadd_tries_${h.id}" placeholder="Something to try… e.g. Shoot a whole roll at night (Enter)" data-enter="hbAdd" data-hid="${h.id}" data-list="tries" autocomplete="off"></div>
    ${done.length ? `<details data-ukey="hbtried_${h.id}" ${openAttr('hbtried_' + h.id, false)}><summary class="small muted" style="cursor:pointer">Tried (${done.length})</summary><div class="hb-rows">${done.map(x => `<div class="hb-row done"><input type="checkbox" class="cb" checked data-act="hbTry" data-hid="${h.id}" data-iid="${x.id}" aria-label="Not tried yet"><span class="grow">${esc(x.text)}</span><span class="tiny faint">${x.doneAt ? esc(D.fmt(x.doneAt, 'short')) : ''}</span></div>`).join('')}</div></details>` : ''}</div>`;
}
function hbGear(h) {
  const list = hbList(h, 'gear'); const want = list.filter(x => !x.owned), own = list.filter(x => x.owned); const total = want.reduce((s, x) => s + (Number(x.price) || 0), 0);
  return `<div class="card stack-s hb-box hb-o4"><div class="row-nw between"><h3>${icon('bag')} Wishlist</h3>${total ? `<span class="small muted num">${hbMoney(total)} total</span>` : ''}</div>
    <div class="hb-rows">${want.map(x => `<div class="hb-row hb-buy"><input class="hb-in" data-hbi="${h.id}|gear|${x.id}|name" value="${esc(x.name)}" aria-label="Item"><input class="hb-price num" data-hbi="${h.id}|gear|${x.id}|price" value="${x.price ? x.price : ''}" placeholder="$" inputmode="decimal" aria-label="Price">${x.url ? `<a class="btn icon ghost sm" href="${esc(x.url)}" target="_blank" rel="noopener" aria-label="Open link" title="${esc(Space.host(x.url))}">${icon('link')}</a>` : ''}<button type="button" class="chipbtn sm" data-act="hbGot" data-hid="${h.id}" data-iid="${x.id}" title="Bought it — move to My gear">${icon('check')}<span>Got it</span></button><button type="button" class="btn icon ghost sm" data-act="hbItemMenu" data-hid="${h.id}" data-list="gear" data-iid="${x.id}" aria-label="Options">${icon('more')}</button></div>`).join('') || '<p class="small muted">Gear, books, courses, supplies you’d like. Paste a price and link too.</p>'}</div>
    <div class="quickadd sm"><input class="input sm" id="hbadd_gear_${h.id}" placeholder="Something to buy… e.g. 50mm lens $250 https://…" data-enter="hbAdd" data-hid="${h.id}" data-list="gear" autocomplete="off"></div>
    ${own.length ? `<details data-ukey="hbgear_${h.id}" ${openAttr('hbgear_' + h.id, false)}><summary class="small muted" style="cursor:pointer">My gear (${own.length})</summary><div class="hb-rows">${own.map(x => `<div class="hb-row done"><span class="grow">${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>` : esc(x.name)}</span><span class="tiny faint">${x.price ? hbMoney(x.price) + ' · ' : ''}${x.boughtAt ? esc(D.fmt(x.boughtAt, 'short')) : ''}</span><button type="button" class="btn icon ghost sm" data-act="hbItemMenu" data-hid="${h.id}" data-list="gear" data-iid="${x.id}" aria-label="Options">${icon('more')}</button></div>`).join('')}</div></details>` : ''}</div>`;
}
function hobbyPage(h) {
  const logs = Store.all('hobbyLogs').filter(l => l.hobbyId === h.id).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));
  const media = Store.all('media').filter(m => m.ownerCol === 'hobbies' && m.ownerId === h.id && m.kind !== 'cover').sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const projects = Store.all('projects').filter(p => !p.archived && (p.hobbyId === h.id || (p.area === 'hobbies' && (p.name || '').toLowerCase().includes((h.name || '').toLowerCase()))));
  const cover = hobbyCover(h); const mk = D.monthKey(D.today()); const month = logs.filter(l => (l.date || '').startsWith(mk)); const mins = month.reduce((s, l) => s + (Number(l.minutes) || 0), 0);
  const sk = hbList(h, 'skills'), learning = sk.filter(x => x.stage === 1); const wish = hbList(h, 'gear').filter(x => !x.owned);
  return `<div class="pj-page hb-page" style="--pc:var(--accent)">
    <div class="pj-top"><button class="btn ghost sm" type="button" data-act="hobbyClose">${icon('chevronl')} Hobbies</button><span class="grow"></span><button class="btn ghost sm" type="button" data-act="hobbyCover" data-id="${h.id}">${icon('image')} ${cover ? 'Change cover' : 'Add cover'}</button>${menuBtn('hobbies', h.id)}</div>
    ${cover ? `<div class="hb-cover" style="background-image:url('${esc(cover)}')"></div>` : ''}
    <div class="pj-head"><span class="hb-ic">${icon(h.icon || 'sparkle')}</span><input class="pj-name" data-sp="hobbies|${h.id}|name" value="${esc(h.name)}" aria-label="Hobby name" autocomplete="off"></div>
    <div class="pj-chips"><label class="pj-chip"><span>Status</span><select class="select sm" data-sp="hobbies|${h.id}|status">${optList(HOBBY_STATUS, h.status)}</select></label>
      ${learning.length ? `<span class="pj-chip"><span>Learning</span><b class="hb-stat truncate">${esc(learning.map(x => x.name).slice(0, 2).join(', '))}${learning.length > 2 ? ` +${learning.length - 2}` : ''}</b></span>` : ''}
      ${wish.length ? `<span class="pj-chip"><span>Wishlist</span><b class="hb-stat">${wish.length}${wish.some(x => x.price) ? ` · ${hbMoney(wish.reduce((s, x) => s + (Number(x.price) || 0), 0))}` : ''}</b></span>` : ''}
      ${month.length ? `<span class="pj-chip"><span>This month</span><b class="hb-stat">${plural(month.length, 'log')}${mins ? ` · ${mins >= 60 ? (Math.round(mins / 6) / 10) + ' h' : mins + ' min'}` : ''}</b></span>` : ''}</div>
    <input class="pj-outcome" data-sp="hobbies|${h.id}|intention" value="${esc(h.intention || '')}" placeholder="An intention, if you want one — e.g. one photo walk a week (optional)" aria-label="Intention" autocomplete="off">
    ${h.why ? `<p class="small muted">${icon('heart')} ${esc(h.why)}</p>` : ''}
    <div class="pj-grid hb-grid">
      <div class="pj-main stack-l">${hbSkills(h)}${hbTries(h)}<div class="hb-o5">${ownerNotes('hobbies', h, { empty: 'Favourite techniques, places, inspiration, what you learned at a class — one note or fifty. Each opens in its own editor (⤢ for full screen).' })}</div></div>
      <div class="pj-side">
        <div class="card stack-s hb-o1"><div class="row-nw between"><h3>${icon('pen')} Log</h3><span class="faint small num">${logs.length || ''}</span></div>
          <div class="quickadd sm hb-qa"><input class="input sm" id="hbq_${h.id}" placeholder="What did you do? (Enter)" data-enter="hobbyQuickLog" data-id="${h.id}" autocomplete="off"><input class="input sm num" id="hbm_${h.id}" inputmode="numeric" placeholder="min" aria-label="Minutes (optional)" data-enter="hobbyQuickLog" data-id="${h.id}"><button class="btn sm primary" type="button" data-act="hobbyQuickLog" data-id="${h.id}" aria-label="Log it">${icon('plus')}</button></div>
          ${logs.length ? `<div class="hb-logs">${logs.slice(0, UI.get('hbAll') ? 200 : 6).map(hobbyLogLine).join('')}</div>${logs.length > 6 && !UI.get('hbAll') ? `<button class="btn ghost sm" type="button" data-act="setUi" data-k="hbAll" data-v="1">Show all ${logs.length}</button>` : ''}` : '<p class="small muted">No streaks, no pressure — jot it down when you feel like it.</p>'}</div>
        ${hbGear(h)}
        ${filesCard('hobbies', h.id, { cls: 'hb-o6' })}
        <div class="hb-o6">${Space.linksHtml('hobbies', h, { empty: 'Tutorials, shops, creators you follow, places…' })}</div>
        <div class="card stack-s hb-o7"><div class="row-nw between"><h3>${icon('layers')} Projects</h3></div>${projects.length ? `<div class="stack-s">${projects.map(p => `<button type="button" class="hb-proj" style="--pc:${Projects.color(p)}" data-act="projectOpen" data-id="${p.id}"><span class="pj-dot"></span><span class="grow truncate">${esc(p.name)}</span><span class="tiny muted num">${Projects.progress(p).done}/${Projects.progress(p).total}</span></button>`).join('')}</div>` : '<p class="small muted">A zine, an exhibition, a 30-day challenge…</p>'}<button class="btn ghost sm" type="button" data-act="projectNew" data-area="hobbies" data-hobby-id="${h.id}" data-name="${esc(h.name)}: ">${icon('plus')} New project</button></div>
      </div>
    </div>
    <div class="card stack-s"><div class="row-nw between"><h3>${icon('image')} Collection</h3><div class="row"><button class="btn sm" type="button" data-act="hobbyAddPhoto" data-id="${h.id}">${icon('image')} Photo</button><button class="btn sm" type="button" data-act="hobbyAddText" data-id="${h.id}">${icon('pen')} Writing</button></div></div>
      ${media.length ? `<div class="media-grid">${media.map(m => `<div class="media-item">${m.kind === 'image' ? `<img src="${m.dataUrl}" alt="${esc(m.caption || '')}" loading="lazy">` : `<div class="txt">${esc(m.text)}</div>`}${m.caption ? `<div class="cap">${esc(m.caption)}</div>` : ''}<button class="btn icon sm x" type="button" data-act="recMenu" data-col="media" data-id="${m.id}" aria-label="Options">${icon('more')}</button></div>`).join('')}</div>` : '<p class="muted small">Your favourite shots, pieces, finished things. Images are shrunk to keep storage small.</p>'}</div>
  </div>`;
}
function hbPatchList(hid, k, fn) { const h = Store.get('hobbies', hid); if (!h) return; const before = hbList(h, k); const after = fn(before.map(x => Object.assign({}, x))); Store.patch('hobbies', hid, { [k]: after }); return before; }
Object.assign(Actions, {
  hbAdd(d, el) {
    const v = el.value.trim(); if (!v) return; let item;
    if (d.list === 'skills') item = { id: uid(), name: v, stage: 0 };
    else if (d.list === 'tries') item = { id: uid(), text: v, done: false };
    else { const p = hbParseBuy(v); if (!p.name) { toast('Add a name for it'); return; } item = { id: uid(), name: p.name, price: p.price || 0, url: p.url, owned: false }; }
    hbPatchList(d.hid, d.list, a => a.concat(item)); el.value = ''; setTimeout(() => { const n = $('#' + CSS.escape(el.id)); if (n) n.focus(); }, 60);
  },
  hbSkill(d) { let next; hbPatchList(d.hid, 'skills', a => a.map(x => x.id === d.iid ? Object.assign(x, { stage: next = ((x.stage || 0) + 1) % 3 }) : x)); if (next === 2) toast('Skill unlocked 🎉'); },
  hbTry(d) { hbPatchList(d.hid, 'tries', a => a.map(x => x.id === d.iid ? Object.assign(x, { done: !x.done, doneAt: x.done ? '' : D.today() }) : x)); },
  hbGot(d) { const before = hbPatchList(d.hid, 'gear', a => a.map(x => x.id === d.iid ? Object.assign(x, { owned: true, boughtAt: D.today() }) : x)); toast('Moved to My gear', { undo: () => Store.patch('hobbies', d.hid, { gear: before }) }); },
  hbItemMenu(d, el) {
    const h = Store.get('hobbies', d.hid); const it = hbList(h, d.list).find(x => x.id === d.iid); if (!it) return;
    const items = [{ label: 'Move up', icon: 'up', act: () => hbPatchList(d.hid, d.list, a => { const i = a.findIndex(x => x.id === d.iid); if (i > 0) [a[i - 1], a[i]] = [a[i], a[i - 1]]; return a; }) }];
    if (d.list === 'skills') HB_STAGES.filter(s => s.k !== (it.stage || 0)).forEach(s => items.push({ label: `Mark “${s.label}”`, icon: s.ic, act: () => hbPatchList(d.hid, 'skills', a => a.map(x => x.id === d.iid ? Object.assign(x, { stage: s.k }) : x)) }));
    if (d.list === 'gear') { items.push({ label: it.url ? 'Change link' : 'Add a link', icon: 'link', act: () => formModal({ title: it.name, submitLabel: 'Save', fields: [{ key: 'url', label: 'Link', type: 'url' }], values: { url: it.url || '' }, onSave: v => hbPatchList(d.hid, 'gear', a => a.map(x => x.id === d.iid ? Object.assign(x, { url: v.url ? (Space.parseLink(v.url) || { url: v.url }).url : '' }) : x)) }) }); if (it.owned) items.push({ label: 'Back to wishlist', icon: 'bag', act: () => hbPatchList(d.hid, 'gear', a => a.map(x => x.id === d.iid ? Object.assign(x, { owned: false, boughtAt: '' }) : x)) }); else items.push({ label: 'Add as a task (to buy)', icon: 'tasks', act: () => { Store.put('tasks', { title: `Buy: ${it.name}`, area: 'hobbies', status: 'Next', priority: 'Low' }); toast('Added to Tasks'); } }); }
    if (d.list === 'skills' || d.list === 'tries') items.push({ label: 'Make it a task', icon: 'tasks', act: () => { Store.put('tasks', { title: d.list === 'skills' ? `Practise: ${it.name}` : `Try: ${it.text}`, area: 'hobbies', status: 'Next', priority: 'Low' }); toast('Added to Tasks'); } });
    items.push({ label: 'Remove', icon: 'trash', danger: true, act: () => { const before = hbPatchList(d.hid, d.list, a => a.filter(x => x.id !== d.iid)); toast('Removed', { undo: () => Store.patch('hobbies', d.hid, { [d.list]: before }) }); } });
    openMenu(el, items);
  },
});
document.addEventListener('change', e => {
  const el = e.target.closest && e.target.closest('[data-hbi]'); if (!el) return; const [hid, k, iid, field] = el.dataset.hbi.split('|');
  let v = el.value.trim(); if (field === 'price') { v = parseFloat(v.replace(/[$,\s]/g, '')) || 0; } else if (!v) { const h = Store.get('hobbies', hid); const it = h && hbList(h, k).find(x => x.id === iid); el.value = it ? it[field] || '' : ''; return; }
  hbPatchList(hid, k, a => a.map(x => x.id === iid ? Object.assign(x, { [field]: v }) : x));
});
document.addEventListener('keydown', e => { const el = e.target.closest && e.target.closest('input[data-hbi]'); if (el && e.key === 'Enter') { e.preventDefault(); el.blur(); } });
Object.assign(Actions, {
  hobbyQuickLog(d, el) {
    const box = el.closest('.quickadd'); const t = $(`#hbq_${CSS.escape(d.id)}`, box); const m = $(`#hbm_${CSS.escape(d.id)}`, box); const note = t.value.trim(); const mins = parseInt(m.value, 10);
    if (!note && !(mins > 0)) { t.focus(); return; } const l = Store.put('hobbyLogs', Object.assign({ hobbyId: d.id, date: D.today(), note }, mins > 0 ? { minutes: mins } : {})); t.value = ''; m.value = '';
    toast('Logged', { undo: () => Store.remove('hobbyLogs', l.id) }); setTimeout(() => { const n = $('#hbq_' + CSS.escape(d.id)); if (n) n.focus(); }, 60);
  },
  hobbyNew(d = {}) { formModal({ title: 'New hobby', submitLabel: 'Create & open', fields: [{ key: 'name', label: 'Hobby', required: true, placeholder: 'e.g. Film photography, Poetry, Climbing' }, { key: 'status', label: 'Status', type: 'select', options: HOBBY_STATUS }], values: { name: d.name || '', status: d.status || 'Active' }, onSave: v => { const h = Store.put('hobbies', { name: v.name.trim(), status: v.status, icon: 'sparkle', tracking: 'notes', links: [] }); setTimeout(() => Actions.hobbyOpen({ id: h.id }), 30); } }); },
});
registerPage({
  id: 'hobbies', title: 'Hobbies', icon: 'camera',
  render() {
    const openId = UI.get('hobbyOpen'); const h = openId ? Store.get('hobbies', openId) : null;
    if (h && !h.archived) return hobbyPage(h);
    const list = Store.all('hobbies').filter(x => !x.archived).sort((a, b) => HOBBY_STATUS.indexOf(a.status) - HOBBY_STATUS.indexOf(b.status) || a.name.localeCompare(b.name));
    const explore = Store.all('explore');
    return `<div class="page-head"><div><h1>Hobbies</h1><p>Things that make life richer. Each one has a page for skills to learn, things to try, a wishlist, notes and a log.</p></div><button class="btn primary" type="button" data-act="hobbyNew">${icon('plus')} Add hobby</button></div>
      <div class="stack-l">
      ${list.length ? `<div class="gallery">${list.map(x => { const c = hobbyCover(x); const logs = Store.all('hobbyLogs').filter(l => l.hobbyId === x.id).sort(byKey('date', -1)); return `<button class="hobby-card" type="button" data-act="hobbyOpen" data-id="${x.id}"><div class="cover" style="${c ? `background-image:url('${esc(c)}')` : ''}">${c ? '' : icon(x.icon || 'sparkle')}</div><div class="cb-body"><div class="row-nw between"><strong>${esc(x.name)}</strong><span class="pill ${x.status === 'Active' ? 'accent' : ''}">${esc(x.status)}</span></div><span class="small muted">${logs.length ? `Last: ${esc(logs[0].note ? logs[0].note.slice(0, 40) : 'logged')} · ${esc(D.rel(logs[0].date).toLowerCase())}` : x.intention ? esc(x.intention) : 'Tap to open'}</span>${(() => { const l = hbList(x, 'skills').filter(s => s.stage === 1); const w = hbList(x, 'gear').filter(g => !g.owned).length; const t = hbList(x, 'tries').filter(g => !g.done).length; const bits = []; if (l.length) bits.push(`${icon('book')} ${esc(l[0].name)}`); if (t) bits.push(`${icon('compass')} ${t} to try`); if (w) bits.push(`${icon('bag')} ${w}`); return bits.length ? `<span class="hb-mini tiny muted">${bits.join('<i></i>')}</span>` : ''; })()}</div></button>`; }).join('')}</div>` : emptyState('No hobbies yet.', `<button class="btn primary" type="button" data-act="hobbyNew">Add your first</button>`)}
      <div class="card stack-s"><div class="row-nw between"><h3>Explore something new</h3></div><div class="quickadd"><input class="input" id="qa_explore" placeholder="Something I'd like to try…" data-enter="exploreQuick"><button class="btn" type="button" data-act="exploreQuick">${icon('plus')}</button></div>${explore.length ? `<div class="list">${explore.map(e => `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="explore" data-id="${e.id}">${esc(e.title)}</div>${e.note ? `<div class="meta">${esc(e.note)}</div>` : ''}</div><button class="btn sm" type="button" data-act="exploreStart" data-id="${e.id}">Start it</button>${menuBtn('explore', e.id)}</div>`).join('')}</div>` : '<p class="muted small">A list for curiosity: things you might try someday.</p>'}</div></div>`;
  },
  mount(root) { Space.mountDocs(root); },
});
registerSearch(q => Store.all('hobbies').filter(h => matchText(q, h.name, h.why, h.ideas)).map(h => ({ kind: 'Hobby', title: h.name, sub: h.status, open: () => Actions.hobbyOpen({ id: h.id }) })));

