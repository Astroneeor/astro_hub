/* ===== record.js ===== */
/* Life Hub — record view: one Notion-style window for every record.
   Big title (wraps, never cut off) · key properties · "More details" (closed until you open it) ·
   Notes with the block editor · saves as you type · full-screen writing · font choice. */
'use strict';

const RecordView = (() => {
  let cur = null;
  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const isPhone = () => window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
  const SCHEMA_ICON = { tasks: 'tasks', projects: 'layers', notes: 'note', events: 'calendar', meetings: 'flask', experiments: 'flask', papers: 'book', goals: 'target', pieces: 'pen', hobbies: 'camera', recipes: 'utensils', transactions: 'wallet', bills: 'wallet', savings: 'wallet', accounts: 'wallet', habits: 'sun', quranStudy: 'moon', duas: 'moon' };

  function initialDoc(s, rec, values) {
    if (!s.doc) return null;
    if (values && values.__doc) return Blocks.normalize(values.__doc);
    if (rec && rec.doc && Array.isArray(rec.doc.blocks)) return Blocks.normalize(rec.doc);
    if (rec && s.docFrom) { const d = s.docFrom(rec); if (d) return Blocks.normalize(d); }
    if (!rec && s.docTemplate) return Blocks.template(s.docTemplate);
    return Blocks.normalize(null);
  }
  function fieldsFor(s, values) { return (typeof s.fields === 'function' ? s.fields(values) : s.fields).filter(f => f.key !== (s.titleKey || 'title')); }
  function titleField(s, values) { const all = typeof s.fields === 'function' ? s.fields(values) : s.fields; return all.find(f => f.key === (s.titleKey || 'title')) || { key: s.titleKey || 'title', label: 'Title' }; }

  function propRow(f, v, rec) {
    const id = 'rvf_' + f.key; const wide = f.type === 'textarea' || f.type === 'multiselect' || f.type === 'custom' || f.span;
    const label = `<label class="prop-l" for="${id}">${esc(f.label)}${f.required ? ' <span class="faint">*</span>' : ''}</label>`;
    const help = f.help ? `<span class="prop-help">${esc(f.help)}</span>` : '';
    return `<div class="prop${wide ? ' prop-wide' : ''}" data-key="${esc(f.key)}">${label}<div class="prop-v">${controlHtml(f, v, rec, 'rvf_')}${help}</div></div>`;
  }

  function open(col, id, defaults = {}, opts = {}) {
    const s = Schemas[col]; if (!s) return null;
    if (cur) close({ silent: true });
    const rec = id ? Store.get(col, id) : null;
    if (id && !rec) { toast('That item no longer exists'); return null; }
    const isNew = !rec;
    const values = Object.assign({}, s.defaults ? s.defaults() : {}, rec || {}, rec && s.loadValues ? s.loadValues(rec) : {}, defaults);
    const draft = opts.draft || null; if (draft && draft.values) Object.assign(values, draft.values);
    const recId = rec ? rec.id : (draft && draft.id) || uid();
    const fields = fieldsFor(s, values); const tf = titleField(s, values);
    const quick = fields.filter(f => !f.more), more = fields.filter(f => f.more);
    const doc = initialDoc(s, rec, draft && draft.doc ? { __doc: draft.doc } : values);
    const font = (draft && draft.docFont) || (rec && rec.docFont) || s.docFontDefault || Settings.get().writingFont || 'sans';
    const remembered = lsGet('hub.rvfull.' + col);
    const full = opts.full != null ? !!opts.full : remembered === '1';
    const label = s.label || 'Item';
    const wide = !!Settings.get().wideWriting; const ov = document.createElement('div'); ov.className = 'rv-ov' + (full ? ' full' : '') + (wide ? ' wide' : '') + (opts.focus ? ' focus' : ''); ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', label);
    const titleVal = values[tf.key] ?? '';
    ov.innerHTML = `<div class="rv" data-font="${esc(font)}" tabindex="-1">
      <div class="rv-bar">
        <div class="rv-crumb">${icon(SCHEMA_ICON[col] || 'note')}<span>${esc(opts.crumb || opts.title || (isNew ? 'New ' + label.toLowerCase() : label))}</span><span class="rv-status" aria-live="polite"></span></div>
        <div class="rv-acts">
          ${s.doc ? `<button class="btn ghost sm rv-aa" type="button" data-rv="font" aria-label="Writing font" title="Writing font">Aa</button>` : ''}
          ${s.doc ? `<span class="rv-wc tiny faint" aria-live="off"></span>` : ''}
          ${s.doc ? `<button class="btn icon ghost sm rv-widebtn ${wide ? 'on' : ''}" type="button" data-rv="wide" aria-pressed="${wide}" aria-label="${wide ? 'Narrow page' : 'Full-width page'}" title="${wide ? 'Narrow page' : 'Full width — writing fills the page'}">${icon('width')}</button>` : ''}
          <button class="btn icon ghost sm rv-fullbtn" type="button" data-rv="full" aria-label="${full ? 'Exit full screen' : 'Open full screen'}" title="${full ? 'Exit full screen' : 'Full screen'}">${full ? icon('shrink') : icon('expand')}</button>
          ${isNew ? '' : `<button class="btn icon ghost sm" type="button" data-rv="menu" aria-label="More actions">${icon('more')}</button>`}
          <button class="btn icon ghost sm" type="button" data-rv="close" aria-label="Close">${icon('x')}</button>
        </div>
      </div>
      <div class="rv-scroll">
        <div class="rv-page">
          <textarea class="rv-title" rows="1" placeholder="${esc(tf.placeholder || (s.titlePlaceholder || 'Untitled'))}" aria-label="${esc(tf.label || 'Title')}">${esc(titleVal)}</textarea>
          <form class="rv-props" novalidate autocomplete="off">
            ${opts.focus ? '' : `<div class="rv-quick">${quick.map(f => propRow(f, values[f.key], values)).join('')}</div>`}
            ${(more.length || opts.focus) ? `<button type="button" class="rv-morebtn" data-rv="more" aria-expanded="false">${icon('chevron')}<span>${opts.focus ? 'Details' : 'More details'}</span></button>
            <div class="rv-more" hidden>${opts.focus ? quick.map(f => propRow(f, values[f.key], values)).join('') : ''}${more.map(f => propRow(f, values[f.key], values)).join('')}</div>` : ''}
            <div class="rv-err notice danger" hidden></div>
          </form>
          ${s.doc ? `<div class="rv-docwrap">${s.docLabel === false ? '' : `<div class="rv-doclabel">${esc(s.docLabel || 'Notes')}</div>`}<div class="rv-doc"></div></div>` : ''}
        </div>
      </div>
      <div class="rv-foot">${isNew ? `<button class="btn ghost" type="button" data-rv="cancel">Cancel</button><button class="btn primary" type="button" data-rv="add">${esc(opts.submitLabel || 'Add ' + label.toLowerCase())}</button>` : `<span class="tiny faint rv-hint">Changes save automatically</span><button class="btn" type="button" data-rv="close">Done</button>`}</div>
    </div>`;
    document.body.appendChild(ov); document.body.classList.add('rv-open');
    const prevFocus = document.activeElement;
    cur = { col, id: recId, isNew, s, values, defaults, opts, rec, snapshot: rec ? clone(rec) : null, el: ov, form: $('.rv-props', ov), fields, tf, doc, font, full, prevFocus, editor: null, timer: null, docTimer: null, dirty: false, docDirty: false, closed: false };
    const titleEl = $('.rv-title', ov); autogrow(titleEl);
    $$('textarea.autogrow', ov).forEach(autogrow);
    if (s.doc) {
      cur.editor = Blocks.mount($('.rv-doc', ov), { doc, font, ownerCol: col, ownerId: recId, placeholder: s.docPlaceholder || "Write notes, or press '/' for headings, to-dos, toggles, code…", onChange: d => { cur && (cur.doc = d, cur.docDirty = true, scheduleDoc(), updateWc()); } });
      updateWc();
    }
    if (s.onMount) try { s.onMount(ov, cur); } catch (e) { console.error(e); }
    wire(ov);
    Session.noteRecord();
    setTimeout(() => {
      if (!cur || cur.el !== ov) return;
      if (opts.focusEditor && cur.editor) cur.editor.focus('end');
      else if (isNew || !titleVal) { titleEl.focus(); try { titleEl.setSelectionRange(titleEl.value.length, titleEl.value.length); } catch (e) {} }
      else if (opts.focus && cur.editor) cur.editor.focus('end');
      else $('.rv', ov).focus({ preventScroll: true });
    }, 40);
    return cur;
  }

  function updateWc() { if (!cur || !cur.editor) return; const wc = $('.rv-wc', cur.el); if (wc) { const n = Blocks.wordCount(cur.doc); wc.textContent = n ? plural(n, 'word') : ''; } }
  function setStatus(t, kind) { if (!cur) return; const st = $('.rv-status', cur.el); if (st) { st.textContent = t; st.className = 'rv-status' + (kind ? ' ' + kind : ''); } }
  function showErr(msg) { if (!cur) return; const e = $('.rv-err', cur.el); if (!e) return; e.hidden = !msg; e.textContent = msg || ''; }
  function currentValues() {
    const vals = readForm(cur.form, cur.fields);
    vals[cur.tf.key] = $('.rv-title', cur.el).value.replace(/\s+$/, '');
    return vals;
  }
  function schedule() { if (!cur || cur.isNew) { Session.noteRecord(); return; } cur.dirty = true; setStatus('Saving…', 'busy'); clearTimeout(cur.timer); cur.timer = setTimeout(() => saveProps(), 450); }
  function scheduleDoc() { if (!cur) return; if (cur.isNew) { Session.noteRecord(); return; } setStatus('Saving…', 'busy'); clearTimeout(cur.docTimer); cur.docTimer = setTimeout(() => saveDoc(), 500); }
  function saveProps() {
    if (!cur || cur.isNew || !cur.dirty) return true; clearTimeout(cur.timer); cur.dirty = false;
    const s = cur.s; const stored = Store.get(cur.col, cur.id); if (!stored) return false;
    const vals = currentValues();
    if (!String(vals[cur.tf.key] || '').trim() && cur.tf.required && !s.titleOptional) vals[cur.tf.key] = stored[cur.tf.key] || '';
    const merged = Object.assign({}, stored, vals);
    if (s.validate) { const err = s.validate(merged); if (err) { showErr(err); setStatus('Not saved', 'err'); return false; } }
    showErr('');
    if (s.beforeSave) s.beforeSave(merged, stored);
    const saved = Store.put(cur.col, merged); cur.rec = saved;
    if (s.afterSave) try { s.afterSave(saved, stored); } catch (e) { console.error(e); }
    setStatus('Saved', 'ok'); return true;
  }
  function saveDoc() {
    if (!cur || cur.isNew || !cur.editor) return; clearTimeout(cur.docTimer);
    if (!cur.docDirty) return; cur.docDirty = false;
    const stored = Store.get(cur.col, cur.id); if (!stored) return;
    const patch = { doc: cur.editor.getDoc() };
    (cur.s.docClear || []).forEach(k => { if (stored[k]) patch[k] = ''; });
    Store.patch(cur.col, cur.id, patch, { silent: true }); Sync.schedule(); SaveStatus.saving(); bump();
    setStatus('Saved', 'ok');
  }
  function flush() { if (!cur) return; if (!cur.isNew) { saveProps(); if (cur.editor) { cur.doc = cur.editor.getDoc(); if (cur.docDirty) saveDoc(); } } }

  function add() {
    if (!cur) return false;
    const s = cur.s; const vals = currentValues();
    const title = String(vals[cur.tf.key] || '').trim();
    const titleRequired = !!cur.tf.required && !s.titleOptional;
    if (titleRequired && !title) { const t = $('.rv-title', cur.el); t.focus(); t.classList.add('shake'); setTimeout(() => t.classList.remove('shake'), 400); showErr(`Give the ${(s.label || 'item').toLowerCase()} a ${(cur.tf.label || 'title').toLowerCase()}`); return false; }
    const missing = cur.fields.find(f => f.required && f.key !== cur.tf.key && (vals[f.key] == null || vals[f.key] === ''));
    if (missing) { showErr(`${missing.label} is required`); const el = cur.form.querySelector(`[name="${missing.key}"]`); if (el) { if (el.closest('.rv-more')) { $('.rv-more', cur.el).hidden = false; } el.focus(); } return false; }
    const merged = Object.assign({}, cur.values.__preset || {}, vals, { id: cur.id });
    Object.keys(cur.defaults || {}).forEach(k => { if (merged[k] === undefined) merged[k] = cur.defaults[k]; });
    delete merged.__preset; delete merged.__doc;
    if (cur.editor) { const d = cur.editor.getDoc(); if (Blocks.hasContent(d) || d.blocks.some(b => !Blocks.TYPES[b.type].text)) merged.doc = d; if (cur.font && cur.font !== 'sans') merged.docFont = cur.font; }
    if (s.validate) { const err = s.validate(merged); if (err) { showErr(err); return false; } }
    if (s.beforeSave) s.beforeSave(merged, null);
    const saved = Store.put(cur.col, merged);
    if (s.afterSave) try { s.afterSave(saved, null); } catch (e) { console.error(e); }
    const after = cur.opts.afterSave; const label = s.label || 'Item'; const col = cur.col;
    cur.isNew = false; close({ keepMedia: true, silent: true });
    if (after) after(saved);
    toast(`${label} added`, { undo: () => Store.remove(col, saved.id) });
    return true;
  }
  function hasDraftContent() { if (!cur) return false; const v = currentValues(); return !!String(v[cur.tf.key] || '').trim() || (cur.editor && Blocks.hasContent(cur.editor.getDoc())); }
  function discardMedia() { if (!cur) return; Store.all('media').filter(m => m.ownerId === cur.id && m.ownerCol === cur.col).forEach(m => Store.remove('media', m.id, { silent: true })); }

  function close(o = {}) {
    if (!cur) return; const c = cur;
    if (!o.silent) {
      if (c.isNew) {
        // Never lose writing: a new note-like record with a title is kept when you close it.
        if (c.s.doc && hasDraftContent() && String(currentValues()[c.tf.key] || '').trim()) { if (add()) return; return; }
        if (!o.keepMedia) discardMedia();
      } else flush();
    }
    clearTimeout(c.timer); clearTimeout(c.docTimer);
    if (c.editor) try { c.editor.destroy(); } catch (e) {}
    c.closed = true; c.el.remove(); cur = null; document.body.classList.remove('rv-open'); closeMenus();
    Session.noteRecord();
    if (c.prevFocus && c.prevFocus.isConnected && c.prevFocus.focus) try { c.prevFocus.focus({ preventScroll: true }); } catch (e) {}
    bump();
  }
  function cancel() {
    if (!cur) return; const had = hasDraftContent(); const snap = had ? { col: cur.col, vals: currentValues(), doc: cur.editor ? cur.editor.getDoc() : null, defaults: cur.defaults } : null;
    discardMedia(); close({ silent: true });
    if (snap) toast('Discarded', { undo: () => open(snap.col, null, snap.defaults, { draft: { values: snap.vals, doc: snap.doc } }) });
  }
  function toggleWide() {
    if (!cur) return; const w = !cur.el.classList.contains('wide'); cur.el.classList.toggle('wide', w); Settings.set({ wideWriting: w });
    const b = $('.rv-widebtn', cur.el); if (b) { b.classList.toggle('on', w); b.setAttribute('aria-pressed', w); b.title = w ? 'Narrow page' : 'Full width — writing fills the page'; }
    toast(w ? 'Full width on — for all your notes' : 'Back to a centred page');
  }
  function toggleFull() {
    if (!cur) return; cur.full = !cur.full; cur.el.classList.toggle('full', cur.full); lsSet('hub.rvfull.' + cur.col, cur.full ? '1' : '0');
    const b = $('.rv-fullbtn', cur.el); if (b) { b.innerHTML = cur.full ? icon('shrink') : icon('expand'); b.setAttribute('aria-label', cur.full ? 'Exit full screen' : 'Open full screen'); b.title = cur.full ? 'Exit full screen' : 'Full screen'; }
    $$('textarea', cur.el).forEach(autogrow); Session.noteRecord();
  }
  function fontMenu(anchor) {
    openMenu(anchor, Blocks.FONTS.map(f => ({ label: (cur.font === f.id ? '✓ ' : '') + f.label, act: () => setFont(f.id) })));
  }
  function setFont(f) {
    if (!cur) return; cur.font = f; $('.rv', cur.el).dataset.font = f; if (cur.editor) cur.editor.setFont(f);
    if (!cur.isNew) { Store.patch(cur.col, cur.id, { docFont: f }, { silent: true }); Sync.schedule(); }
    Session.noteRecord();
  }
  function recMenu(anchor) {
    if (!cur || cur.isNew) return; flush(); const r = Store.get(cur.col, cur.id); if (!r) return; const s = cur.s; const col = cur.col, id = cur.id;
    const items = (s.menu ? s.menu(r).filter(x => !x.hr) : []).concat([
      { label: 'Duplicate', icon: 'copy', act: () => { close({ silent: true }); Actions.dup({ col, id }); } },
      { label: r.archived ? 'Restore from archive' : 'Archive', icon: 'archive', act: () => { close({ silent: true }); Actions.archive({ col, id }); } },
      ...(cur.snapshot ? [{ label: 'Undo all changes since opening', icon: 'undo', act: () => { const snap = cur.snapshot; Store.put(col, Object.assign({}, snap), { keepTime: false }); close({ silent: true }); toast('Changes undone'); } }] : []),
      { hr: true },
      { label: 'Delete', icon: 'trash', danger: true, act: () => { close({ silent: true }); Actions.del({ col, id }); } },
    ]);
    openMenu(anchor, items);
  }

  function wire(ov) {
    const titleEl = $('.rv-title', ov);
    titleEl.addEventListener('input', () => { autogrow(titleEl); schedule(); });
    titleEl.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (cur.isNew && !(cur.s.doc && cur.opts.focus)) { add(); return; } if (cur.editor) cur.editor.focusStart(); else titleEl.blur(); }
    });
    ov.addEventListener('input', e => { if (e.target.closest('.rv-props')) { if (e.target.tagName === 'TEXTAREA') autogrow(e.target); schedule(); } });
    ov.addEventListener('change', e => { if (e.target.closest('.rv-props')) schedule(); });
    ov.addEventListener('click', e => {
      if (e.target === ov && !ov.classList.contains('full')) { close(); return; }
      const b = e.target.closest('[data-rv]'); if (!b) return; const act = b.dataset.rv;
      if (act === 'close') close(); else if (act === 'add') add(); else if (act === 'cancel') cancel(); else if (act === 'full') toggleFull(); else if (act === 'wide') toggleWide(); else if (act === 'font') fontMenu(b); else if (act === 'menu') recMenu(b);
      else if (act === 'more') { const m = $('.rv-more', ov); const open_ = m.hidden; m.hidden = !open_; b.setAttribute('aria-expanded', String(open_)); b.classList.toggle('open', open_); if (open_) $$('textarea', m).forEach(autogrow); }
    });
    ov.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !e.defaultPrevented) { if (document.querySelector('.menu')) { closeMenus(); return; } e.preventDefault(); close(); return; }
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.target.closest('.be')) { e.preventDefault(); if (cur && cur.isNew) add(); else close(); return; }
      if (e.key === 'Tab' && !e.target.closest('.be')) { const f = $$('input,select,textarea,button,[contenteditable="true"],a[href]', ov).filter(x => !x.disabled && x.offsetParent !== null); if (!f.length) return; const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); } }
    });
  }

  return {
    open, close, flush, add, cancel, toggleFull,
    get current() { return cur; },
    sessionState() { if (!cur) return null; const st = { col: cur.col, id: cur.isNew ? null : cur.id, full: cur.full, focus: !!cur.opts.focus }; if (cur.isNew) { st.draft = { id: cur.id, values: currentValues(), doc: cur.editor ? cur.editor.getDoc() : null, docFont: cur.font }; st.defaults = cur.defaults; } return st; },
  };
})();

/* Every place that opens a record goes through the record view. */
function openRecord(col, id, defaults = {}, opts = {}) { const s = Schemas[col]; if (s && s.customOpen) return s.customOpen(id ? Store.get(col, id) : null, defaults, opts); return RecordView.open(col, id, defaults, opts); }
function docText(rec, legacyKey) { if (rec && rec.doc && Array.isArray(rec.doc.blocks)) return Blocks.toText(rec.doc); return legacyKey && rec ? String(rec[legacyKey] || '') : ''; }

