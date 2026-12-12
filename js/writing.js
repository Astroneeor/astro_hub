/* ===== writing.js ===== */
/* Substack & Writing: one content system from idea to published */
'use strict';

const STAGES = ['Idea', 'Outline', 'Drafting', 'Editing', 'Ready', 'Published'];
const EDIT_CHECKLIST = ['Opening earns the next sentence', 'One clear thread; cut tangents', 'Each section ends with a reason to continue', 'Read aloud once', 'Headline and subtitle checked', 'Sources attributed', 'Images chosen and credited'];
Schemas.pieces = {
  label: 'Piece', titleKey: 'title', size: 'wide',
  defaults: () => ({ stage: 'Idea', checklist: EDIT_CHECKLIST.map(t => ({ text: t, done: false })) }),
  fields: rec => [
    { key: 'title', label: 'Title', required: true },
    { key: 'stage', label: 'Stage', type: 'select', options: STAGES },
    { key: 'theme', label: 'Theme', placeholder: 'e.g. faith and science, Calgary winters', more: true },
    { key: 'publishDate', label: 'Intended publication date', type: 'date' },
    { key: 'q1', label: 'What am I trying to say?', type: 'textarea', rows: 2, more: true },
    { key: 'q2', label: 'Why does it matter to me?', type: 'textarea', rows: 2, more: true },
    { key: 'q3', label: 'What should the reader leave with?', type: 'textarea', rows: 2, more: true },
    { key: 'q4', label: 'What is the opening idea?', type: 'textarea', rows: 2, more: true },
    { key: 'outline', label: 'Outline', type: 'textarea', rows: 5, more: true },
    { key: 'url', label: 'Published URL', type: 'url', more: true },
    { key: 'relatedNotes', label: 'Related notes & ideas', type: 'textarea', rows: 2, more: true, placeholder: 'Links to notes, references, who to credit' },
    { key: 'checklist', label: 'Editing checklist', type: 'custom', more: true, render: v => `<div class="stack-s" id="pcl">${(v || []).map((c, i) => `<label class="check"><input type="checkbox" name="cl_${i}" ${c.done ? 'checked' : ''}> ${esc(c.text)}</label>`).join('')}</div>`, read: form => (rec.checklist || []).map((c, i) => ({ text: c.text, done: !!(form.querySelector(`[name="cl_${i}"]`) || {}).checked })) },
  ],
  doc: true, docLabel: false, docFontDefault: 'serif', docClear: ['draft'], docFrom: r => r.draft ? Blocks.fromText(r.draft) : null,
  docPlaceholder: "Write freely. Press '/' for headings, quotes, images, links…",
  beforeSave(m, prev) { if (m.stage === 'Published' && !m.publishedAt) m.publishedAt = Date.now(); },
  menu(p) { return [{ label: 'Open full-screen editor', icon: 'pen', act: () => openEditor(p.id) }, { label: 'Add photo', icon: 'image', act: () => pickImage(d => { Store.put('media', { ownerCol: 'pieces', ownerId: p.id, kind: 'image', dataUrl: d }); toast('Photo added'); }, 1000) }]; },
};
Schemas.inspiration = {
  label: 'Inspiration', titleKey: 'text',
  defaults: () => ({ kind: 'Poetry', date: D.today() }),
  fields: () => [{ key: 'kind', label: 'Kind', type: 'select', options: ['Poetry', 'Photography', 'Observation', 'Other'] }, { key: 'text', label: 'Lines, image idea, or observation', type: 'textarea', rows: 4 }, { key: 'caption', label: 'Caption / where it came from', more: true }],
  menu(i) { return [{ label: 'Attach photo', icon: 'image', act: () => pickImage(d => { Store.patch('inspiration', i.id, { dataUrl: d }); }, 900) }, { label: 'Turn into a piece', icon: 'pen', act: () => openRecord('pieces', null, { title: (i.text || '').split('\n')[0].slice(0, 60), q4: i.text }) }]; },
};
Schemas.sourceNotes = { label: 'Source note', titleKey: 'attribution', fields: () => [{ key: 'text', label: 'Note or quotation', type: 'textarea', rows: 3, required: true }, { key: 'attribution', label: 'Attributed to', required: true, placeholder: 'Author, title, year' }, { key: 'url', label: 'Link', type: 'url', more: true }, { key: 'pieceId', label: 'For piece', type: 'select', blank: '— any —', options: () => Store.all('pieces').map(p => ({ value: p.id, label: p.title })), more: true }] };

function openEditor(id) { if (!Store.get('pieces', id)) return; openRecord('pieces', id, {}, { full: true, focus: true, crumb: 'Writing' }); }
function pieceWords(p) { return p.doc ? Blocks.wordCount(p.doc) : (p.draft || '').trim().split(/\s+/).filter(Boolean).length; }
Object.assign(Actions, {
  editor(d) { openEditor(d.id); },
  pieceStage(d) { const p = Store.get('pieces', d.id); const prev = p.stage; Store.patch('pieces', d.id, { stage: d.stage, publishedAt: d.stage === 'Published' && !p.publishedAt ? Date.now() : p.publishedAt }); toast(`Moved to ${d.stage}`, { undo: () => Store.patch('pieces', d.id, { stage: prev }) }); },
  pieceMoveMenu(d, el) { openMenu(el, STAGES.map(s => ({ label: s, icon: 'arrow', act: () => Actions.pieceStage({ id: d.id, stage: s }) }))); },
  quickIdea() { formModal({ title: 'Writing idea', submitLabel: 'Capture', fields: [{ key: 'title', label: 'Working title', required: true }, { key: 'q1', label: 'What am I trying to say? (optional)', type: 'textarea', rows: 2 }], onSave: v => { const p = Store.put('pieces', Object.assign(Schemas.pieces.defaults(), v)); toast('Idea captured', { undo: () => Store.remove('pieces', p.id) }); } }); },
  writingMonth(d) { UI.set('wMonth', d.v); bump(); },
});
function pieceCard(p) { const photos = Store.all('media').filter(m => m.ownerCol === 'pieces' && m.ownerId === p.id).length; return `<div class="kcard" draggable="true" data-dragid="${p.id}"><div class="row-nw between"><div class="t grow" style="cursor:pointer" data-act="editor" data-id="${p.id}">${esc(p.title)}</div><button class="btn icon ghost sm" type="button" data-act="pieceMoveMenu" data-id="${p.id}" aria-label="Move to stage">${icon('arrow')}</button>${menuBtn('pieces', p.id)}</div><div class="m">${p.theme ? `<span class="pill">${esc(p.theme)}</span>` : ''}${p.publishDate ? `<span>${icon('calendar')} ${esc(D.fmt(p.publishDate))}</span>` : ''}${pieceWords(p) ? `<span>${plural(pieceWords(p), 'word')}</span>` : ''}${photos ? `<span>${icon('image')} ${photos}</span>` : ''}${demoTag(p)}</div></div>`; }
registerPage({
  id: 'writing', title: 'Substack & Writing', icon: 'pen',
  render() {
    const tab = UI.get('writing') || 'board'; const pieces = Store.all('pieces').filter(p => !p.archived);
    const head = `<div class="page-head"><div><h1>Substack & writing</h1><p>Idea → outline → draft → edit → ready → published. Substack itself isn't connected; this is your own editorial desk.</p></div><div class="row"><button class="btn primary" type="button" data-act="quickIdea">${icon('plus')} Idea</button><button class="btn" type="button" data-act="new" data-col="pieces">${icon('edit')} Full piece</button></div></div>
      ${tabsHtml('writing', [{ id: 'board', label: 'Board', count: pieces.filter(p => p.stage !== 'Published').length }, { id: 'calendar', label: 'Publication calendar' }, { id: 'archive', label: 'Published', count: pieces.filter(p => p.stage === 'Published').length }, { id: 'inspiration', label: 'Inspiration' }, { id: 'sources', label: 'Source notes' }, { id: 'review', label: 'Monthly review' }], tab)}`;
    let body = '';
    if (tab === 'board') body = `<div class="kanban" id="wboard">${STAGES.map(s => { const list = pieces.filter(p => p.stage === s).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)); return `<div class="kcol dropzone" data-zone="${s}"><h4><span>${s}</span><span class="num">${list.length}</span></h4>${list.map(pieceCard).join('')}${!list.length && s === 'Idea' ? `<button class="btn ghost sm" type="button" data-act="quickIdea">${icon('plus')} Idea</button>` : ''}</div>`; }).join('')}</div><p class="tiny faint mt">Drag cards between stages, or use the arrow on a card.</p>`;
    else if (tab === 'calendar') { const mk = UI.get('wMonth') || D.monthKey(D.today()); const start = D.weekStart(D.monthStart(mk)); const end = D.add(start, 41); const byDate = {}; pieces.forEach(p => { if (p.publishDate) (byDate[p.publishDate] = byDate[p.publishDate] || []).push(p); });
      body = `<div class="card stack"><div class="row between">${monthNav('wMonth', mk)}<span class="small muted">Intended dates; set them on each piece.</span></div><div class="cal-month">${[1, 2, 3, 4, 5, 6, 0].map(d => `<div class="cal-dow">${DAYS[d].slice(0, 3)}</div>`).join('')}${D.range(start, end).map(d => `<div class="cal-cell ${D.monthKey(d) !== mk ? 'other' : ''} ${d === D.today() ? 'today' : ''}" style="min-height:70px"><div class="d">${+d.slice(8)}</div>${(byDate[d] || []).map(p => `<div class="evchip ${p.stage === 'Published' ? 'done' : ''}" data-act="edit" data-col="pieces" data-id="${p.id}" style="border-left-color:var(--t-writing)">${esc(p.title)}</div>`).join('')}</div>`).join('')}</div></div>`; }
    else if (tab === 'archive') { const list = pieces.filter(p => p.stage === 'Published').sort((a, b) => (b.publishDate || '') > (a.publishDate || '') ? 1 : -1);
      body = list.length ? `<div class="card list">${list.map(p => `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="pieces" data-id="${p.id}">${esc(p.title)}</div><div class="meta">${p.publishDate ? esc(D.fmt(p.publishDate)) : ''}${p.theme ? ' · ' + esc(p.theme) : ''}${p.url ? ` · <a href="${esc(p.url)}" target="_blank" rel="noopener">read</a>` : ''}</div></div>${menuBtn('pieces', p.id)}</div>`).join('')}</div>` : emptyState('Nothing published yet. Move a piece to Published and add its URL.'); }
    else if (tab === 'inspiration') { const list = Store.all('inspiration').sort(byKey('date', -1));
      body = `<div class="stack"><div class="row between"><p class="small muted">Lines, images and observations to draw from later.</p><button class="btn primary sm" type="button" data-act="new" data-col="inspiration">${icon('plus')} Inspiration</button></div>${list.length ? `<div class="media-grid" style="grid-template-columns:repeat(auto-fill,minmax(200px,1fr))">${list.map(i => `<div class="media-item">${i.dataUrl ? `<img src="${i.dataUrl}" alt="${esc(i.caption || '')}">` : ''}${i.text ? `<div class="txt" style="min-height:0">${esc(i.text)}</div>` : ''}<div class="cap">${esc(i.kind)}${i.caption ? ' · ' + esc(i.caption) : ''}</div><button class="btn icon sm x" type="button" data-act="recMenu" data-col="inspiration" data-id="${i.id}" aria-label="Options">${icon('more')}</button></div>`).join('')}</div>` : emptyState('No inspiration saved yet.')}</div>`; }
    else if (tab === 'sources') { const list = Store.all('sourceNotes').sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      body = `<div class="stack"><div class="row between"><p class="small muted">Every quotation with its attribution, so credit is never lost.</p><button class="btn primary sm" type="button" data-act="new" data-col="sourceNotes">${icon('plus')} Source note</button></div>${list.length ? `<div class="grid grid-2">${list.map(s => { const p = s.pieceId ? Store.get('pieces', s.pieceId) : null; return `<div class="card tight stack-s"><div class="prewrap" style="font-family:var(--font-display)">${esc(s.text)}</div><div class="row-nw between small"><span class="muted">— ${esc(s.attribution)}${s.url ? ` · <a href="${esc(s.url)}" target="_blank" rel="noopener">link</a>` : ''}${p ? ` · for <em>${esc(p.title)}</em>` : ''}</span>${menuBtn('sourceNotes', s.id)}</div></div>`; }).join('')}</div>` : emptyState('No source notes yet.')}</div>`; }
    else { const mk = UI.get('wMonth') || D.monthKey(D.today()); const m = Store.get('months', mk) || {}; const r = m.writing || {}; const pub = pieces.filter(p => p.stage === 'Published' && p.publishDate && D.monthKey(p.publishDate) === mk);
      body = `<div class="card stack"><div class="row between"><h3>Writing review — ${esc(D.monthLabel(mk))}</h3>${monthNav('wMonth', mk)}</div><div class="tiles"><div class="tile"><div class="l">Published</div><div class="v">${pub.length}</div></div><div class="tile"><div class="l">In progress</div><div class="v">${pieces.filter(p => ['Drafting', 'Editing', 'Ready'].includes(p.stage)).length}</div></div><div class="tile"><div class="l">Ideas waiting</div><div class="v">${pieces.filter(p => p.stage === 'Idea').length}</div></div></div><p class="tiny faint">Substack analytics are not connected; add any numbers you care about by hand.</p>
        <div class="form-grid">${[['worked', 'What worked?'], ['readers', 'What did readers respond to? (optional numbers)'], ['change', 'What will I change next month?'], ['next', 'Pieces to prioritise']].map(([k, q]) => `<div class="field span"><label for="wr_${k}">${q}</label><textarea class="textarea" id="wr_${k}" rows="2" data-wreview="${k}">${esc(r[k] || '')}</textarea></div>`).join('')}</div></div>`; }
    return head + body;
  },
  mount(root) {
    enableDnD($('#wboard', root), { item: '.kcard', zone: '.kcol', onDrop: (id, zone) => { const p = Store.get('pieces', id); if (p && p.stage !== zone) Actions.pieceStage({ id, stage: zone }); } });
    root.addEventListener('change', e => { const r = e.target.closest('[data-wreview]'); if (r) { const mk = UI.get('wMonth') || D.monthKey(D.today()); const rec = Store.get('months', mk) || { id: mk }; Store.put('months', Object.assign({}, rec, { writing: Object.assign({}, rec.writing || {}, { [r.dataset.wreview]: r.value }) }), { silent: true }); Sync.schedule(); SaveStatus.saving(); } });
  },
});
QuickCapture.register({ label: 'Writing idea', icon: 'pen', desc: 'A piece to write someday', module: 'writing', act: () => Actions.quickIdea() });
registerSearch(q => Store.all('pieces').filter(p => matchText(q, p.title, p.theme, docText(p, 'draft'), p.outline)).map(p => ({ kind: 'Writing', title: p.title, sub: p.stage, open: () => openEditor(p.id) })));

