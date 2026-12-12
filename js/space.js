/* ===== space.js ===== */
/* Spaces: the shared building blocks for free-form pages (projects, hobbies):
   an always-open notes canvas, a links list, and small inline editors. */
'use strict';

const SPACE_COLORS = ['#6f8f73', '#c26f45', '#5f93b5', '#b0739e', '#c9a03d', '#7a7fc0', '#4f9c94', '#a3685a'];
const Space = {
  editors: {},           // key -> { host, ed, timer }
  key(col, id) { return `${col}:${id}`; },
  /* a placeholder the page's mount() swaps for a live editor (kept alive across re-renders) */
  docSlot(col, id, placeholder) { return `<div class="space-doc" data-doc-slot="${col}|${id}" data-ph="${esc(placeholder || '')}"></div>`; },
  mountDocs(root) {
    const live = new Set();
    $$('[data-doc-slot]', root).forEach(slot => {
      const [col, id] = slot.dataset.docSlot.split('|'); const k = Space.key(col, id); const rec = Store.get(col, id); if (!rec) return; live.add(k);
      let e = Space.editors[k];
      if (!e) {
        const host = document.createElement('div'); host.className = 'space-doc-host';
        const doc = rec.doc || ((Schemas[col] && Schemas[col].docFrom && Schemas[col].docFrom(rec)) || null);
        e = Space.editors[k] = { host, col, id, timer: null, json: JSON.stringify(rec.doc || null) };
        e.ed = Blocks.mount(host, { doc, font: rec.docFont, ownerCol: col, ownerId: id, placeholder: slot.dataset.ph || "Write anything — press '/' for headings, to-dos, images…", onChange: () => Space.schedule(k) });
      } else if (!e.host.contains(document.activeElement)) {
        const now = JSON.stringify(rec.doc || null); if (rec.doc && now !== e.json) { e.ed.setDoc(rec.doc); e.json = now; } // changed elsewhere
      }
      slot.appendChild(e.host);
      // a background re-render can pull the editor out from under the caret; put the caret back
      if (e.focused && e.sel && (!document.activeElement || document.activeElement === document.body)) { try { const ce = (e.sel.fn.nodeType === 1 ? e.sel.fn : e.sel.fn.parentElement).closest('[contenteditable]'); if (ce && e.host.contains(ce)) { ce.focus({ preventScroll: true }); const r = document.createRange(); r.setStart(e.sel.an, e.sel.ao); r.setEnd(e.sel.fn, e.sel.fo); const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); } } catch (x) {} }
    });
    Object.keys(Space.editors).forEach(k => { if (!live.has(k)) Space.drop(k); });
  },
  schedule(k) { const e = Space.editors[k]; if (!e) return; SaveStatus.saving(); clearTimeout(e.timer); e.timer = setTimeout(() => Space.save(k), 600); },
  save(k) { const e = Space.editors[k]; if (!e) return; clearTimeout(e.timer); e.timer = null; const doc = e.ed.getDoc(); e.json = JSON.stringify(doc); if (!Store.get(e.col, e.id)) return; const patch = { doc }; ((Schemas[e.col] || {}).docClear || []).forEach(f => { patch[f] = ''; }); Store.patch(e.col, e.id, patch, { silent: true }); Sync.schedule(); },
  drop(k) { const e = Space.editors[k]; if (!e) return; if (e.timer) Space.save(k); try { e.ed.destroy(); } catch (x) {} delete Space.editors[k]; },
  flushAll() { Object.keys(Space.editors).forEach(k => { if (Space.editors[k].timer) Space.save(k); }); },

  /* links: [{ id, title, url }] on the record */
  host(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return url; } },
  linksHtml(col, rec, opts = {}) {
    const links = Array.isArray(rec.links) ? rec.links : [];
    return `<div class="card stack-s sp-links"><div class="row-nw between"><h3>${icon('link')} Links</h3><span class="faint small num">${links.length || ''}</span></div>
      ${links.length ? `<div class="sp-ll">${links.map(l => `<div class="sp-link"><a href="${esc(l.url)}" target="_blank" rel="noopener" class="sp-la"><span class="sp-fav">${esc((Space.host(l.url)[0] || '?').toUpperCase())}</span><span class="sp-lt"><b class="truncate">${esc(l.title || Space.host(l.url))}</b><small class="truncate">${esc(Space.host(l.url))}</small></span></a><button type="button" class="btn icon ghost sm" data-act="spLinkMenu" data-col="${col}" data-id="${rec.id}" data-lid="${l.id}" aria-label="Link options">${icon('more')}</button></div>`).join('')}</div>` : `<p class="small muted">${esc(opts.empty || 'Docs, references, sites — paste a link below.')}</p>`}
      <div class="quickadd sm"><input class="input sm" id="spl_${rec.id}" placeholder="Paste a link (optionally: Title https://…)" data-enter="spLinkAdd" data-col="${col}" data-id="${rec.id}" autocomplete="off"><button class="btn sm" type="button" data-act="spLinkAdd" data-col="${col}" data-id="${rec.id}" aria-label="Add link">${icon('plus')}</button></div></div>`;
  },
  parseLink(v) { v = (v || '').trim(); const m = v.match(/(https?:\/\/\S+|www\.\S+)/i); if (!m) { if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(v)) return { url: 'https://' + v, title: '' }; return null; } const url = /^www\./i.test(m[1]) ? 'https://' + m[1] : m[1]; const title = v.replace(m[1], '').replace(/[\s\-–—:|]+$/, '').replace(/^[\s\-–—:|]+/, '').trim(); return { url, title }; },
};
Object.assign(Actions, {
  spLinkAdd(d, el) {
    const input = el.tagName === 'INPUT' ? el : $('input', el.closest('.quickadd')); const p = Space.parseLink(input.value); if (!p) { if (input.value.trim()) toast('That doesn’t look like a link'); return; }
    const rec = Store.get(d.col, d.id); if (!rec) return; const links = (rec.links || []).concat({ id: uid(), url: p.url, title: p.title }); input.value = ''; Store.patch(d.col, d.id, { links });
    setTimeout(() => { const n = $('#' + CSS.escape(input.id)); if (n) n.focus(); }, 60);
  },
  spLinkMenu(d, el) {
    const rec = Store.get(d.col, d.id); if (!rec) return; const l = (rec.links || []).find(x => x.id === d.lid); if (!l) return;
    openMenu(el, [
      { label: 'Open', icon: 'arrow', act: () => window.open(l.url, '_blank', 'noopener') },
      { label: 'Rename / edit', icon: 'edit', act: () => formModal({ title: 'Edit link', submitLabel: 'Save', fields: [{ key: 'title', label: 'Name' }, { key: 'url', label: 'Link', type: 'url', required: true }], values: { title: l.title || '', url: l.url }, onSave: v => { const r = Store.get(d.col, d.id); Store.patch(d.col, d.id, { links: (r.links || []).map(x => x.id === l.id ? Object.assign({}, x, { title: v.title.trim(), url: Space.parseLink(v.url) ? Space.parseLink(v.url).url : v.url }) : x) }); } }) },
      { label: 'Move up', icon: 'up', act: () => { const r = Store.get(d.col, d.id); const a = (r.links || []).slice(); const i = a.findIndex(x => x.id === l.id); if (i > 0) { [a[i - 1], a[i]] = [a[i], a[i - 1]]; Store.patch(d.col, d.id, { links: a }); } } },
      { label: 'Remove', icon: 'trash', danger: true, act: () => { const r = Store.get(d.col, d.id); const before = r.links || []; Store.patch(d.col, d.id, { links: before.filter(x => x.id !== l.id) }); toast('Link removed', { undo: () => Store.patch(d.col, d.id, { links: before }) }); } },
    ]);
  },
});
/* small inline editors used in page headers: <input data-sp="col|id|field"> saves on change */
document.addEventListener('change', e => {
  const el = e.target.closest && e.target.closest('[data-sp]'); if (!el) return; const [col, id, field] = el.dataset.sp.split('|'); const rec = Store.get(col, id); if (!rec) return;
  let v = el.type === 'checkbox' ? el.checked : el.value; if (typeof v === 'string' && el.tagName !== 'TEXTAREA' && el.tagName !== 'SELECT') v = v.trim();
  if (field === (Schemas[col] || {}).titleKey && !v) { el.value = rec[field] || ''; return; }
  Store.patch(col, id, { [field]: v });
});
document.addEventListener('keydown', e => { const el = e.target.closest && e.target.closest('input[data-sp]'); if (el && e.key === 'Enter') { e.preventDefault(); el.blur(); } });
window.addEventListener('pagehide', () => Space.flushAll());
document.addEventListener('selectionchange', () => { const sel = window.getSelection(); if (!sel || !sel.anchorNode) return; Object.values(Space.editors).forEach(e => { if (e.host.contains(sel.anchorNode) && e.host.isConnected) e.sel = { an: sel.anchorNode, ao: sel.anchorOffset, fn: sel.focusNode, fo: sel.focusOffset }; }); });
['pointerdown', 'focusin'].forEach(t => document.addEventListener(t, e => { Object.values(Space.editors).forEach(x => { if (x.host.isConnected) x.focused = x.host.contains(e.target); }); }, true));
document.addEventListener('visibilitychange', () => { if (document.hidden) Space.flushAll(); });
