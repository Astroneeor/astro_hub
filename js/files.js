/* ===== files.js ===== */
/* Files: attach PDFs, Word docs, slides, spreadsheets, images… to projects, hobbies and life areas.
   The file itself is kept on this device (IndexedDB) and, when cloud sync is on, in a private
   Supabase Storage bucket so it opens on your other devices too. */
'use strict';

const FileBlobs = (() => {
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => { try { const r = indexedDB.open('lifehub-files', 1); r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('blobs')) r.result.createObjectStore('blobs'); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } });
    return dbp;
  }
  const tx = (mode, fn) => db().then(d => new Promise((res, rej) => { const t = d.transaction('blobs', mode); const st = t.objectStore('blobs'); const out = fn(st); t.oncomplete = () => res(out && out.result !== undefined ? out.result : undefined); t.onerror = () => rej(t.error); }));
  return { put: (id, blob) => tx('readwrite', s => { s.put(blob, id); }), get: id => tx('readonly', s => s.get(id)), del: id => tx('readwrite', s => { s.delete(id); }) };
})();

const FILE_KINDS = {
  pdf: { label: 'PDF', color: 'var(--ft-pdf)' }, doc: { label: 'DOC', color: 'var(--ft-doc)' }, sheet: { label: 'XLS', color: 'var(--ft-sheet)' }, slides: { label: 'PPT', color: 'var(--ft-slides)' },
  image: { label: 'IMG', color: 'var(--ft-image)' }, text: { label: 'TXT', color: 'var(--ft-text)' }, media: { label: 'MED', color: 'var(--ft-media)' }, zip: { label: 'ZIP', color: 'var(--ft-zip)' }, link: { label: 'LINK', color: 'var(--ft-link)' }, other: { label: 'FILE', color: 'var(--ft-other)' },
};
const Files = {
  MAX: 25 * 1024 * 1024, BUCKET: 'files', busy: new Set(),
  list(col, id) { return Store.all('files').filter(f => f.ownerCol === col && f.ownerId === id).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)); },
  ext(f) { const m = /\.([a-z0-9]+)$/i.exec(f.name || ''); return m ? m[1].toLowerCase() : ''; },
  kind(f) {
    if (f.url) { const k = Files.linkKind(f.url); return k === 'link' ? (Files.ext(f) ? Files.kind({ name: f.name, type: '' }) : 'link') : k; }
    const t = f.type || '', e = Files.ext(f);
    if (t === 'application/pdf' || e === 'pdf') return 'pdf'; if (/word|rtf|opendocument\.text/.test(t) || ['doc', 'docx', 'rtf', 'odt', 'pages'].includes(e)) return 'doc';
    if (/sheet|excel|csv/.test(t) || ['xls', 'xlsx', 'csv', 'numbers', 'ods'].includes(e)) return 'sheet'; if (/presentation|powerpoint/.test(t) || ['ppt', 'pptx', 'key', 'odp'].includes(e)) return 'slides';
    if (t.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'heic', 'webp', 'svg'].includes(e)) return 'image'; if (t.startsWith('text/') || ['txt', 'md'].includes(e)) return 'text';
    if (t.startsWith('audio/') || t.startsWith('video/')) return 'media'; if (/zip|compressed/.test(t) || ['zip', 'rar', '7z'].includes(e)) return 'zip'; return 'other';
  },
  size(n) { return n >= 1048576 ? (Math.round(n / 104857.6) / 10) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : (n || 0) + ' B'; },
  owner(f) { if (f.ownerCol === 'areas') return { label: areaLabel(f.ownerId), go: () => { const a = AREAS.find(x => x.id === f.ownerId); if (a) App.go(a.page); } }; if (f.ownerCol === 'general') return { label: 'General', go: () => App.go('files') }; const r = Store.get(f.ownerCol, f.ownerId); return { label: r ? r.name || r.title : 'Deleted', go: () => r && (f.ownerCol === 'projects' ? Actions.projectOpen({ id: r.id }) : Actions.hobbyOpen({ id: r.id })) }; },
  cloud() { return typeof Supa !== 'undefined' && Supa.signedIn() && !!(Supa.cfg() || {}).userId; },
  path(f) { const c = Supa.cfg(); return `${c.userId}/${f.id}/${(f.name || 'file').replace(/[^\w.\- ()]+/g, '_')}`; },
  async req(method, path, body, headers = {}) {
    const c = Supa.cfg(); const tok = await Supa.token();
    const r = await fetch(Supa.base(c) + '/storage/v1/object/' + path, { method, headers: Object.assign({ apikey: c.key, Authorization: 'Bearer ' + tok }, headers), body, cache: 'no-store' });
    if (!r.ok) { let msg = ''; try { msg = (await r.json()).message || ''; } catch (e) {} const err = new Error(msg || ('HTTP ' + r.status)); err.missing = /bucket not found/i.test(msg) || r.status === 404 && method === 'POST'; throw err; }
    return r;
  },
  /* add files from a picker or a drop */
  async add(list, col, id) {
    const files = Array.from(list || []); if (!files.length) return; let n = 0;
    for (const file of files) {
      if (file.size > Files.MAX) { toast(`"${file.name}" is over 25 MB — too big to attach`); continue; }
      const rec = Store.put('files', { name: file.name, type: file.type || '', size: file.size, ownerCol: col, ownerId: id, status: 'local' });
      try { await FileBlobs.put(rec.id, file); } catch (e) { Store.remove('files', rec.id); toast(`Couldn't save "${file.name}" on this device`); continue; }
      n++; Files.push(rec.id);
    }
    if (n) toast(n === 1 ? 'File added' : `${n} files added`);
  },
  /* copy a device-only file to the cloud */
  async push(id) {
    const f = Store.get('files', id); if (!f || f.status === 'cloud' || !Files.cloud() || Files.busy.has(id)) return; Files.busy.add(id); bump();
    try {
      const blob = await FileBlobs.get(id); if (!blob) return; const path = Files.path(f);
      await Files.req('POST', `${Files.BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`, blob, { 'Content-Type': f.type || 'application/octet-stream', 'x-upsert': 'true' });
      Store.patch('files', id, { status: 'cloud', cloudPath: path, cloudError: '' });
    } catch (e) { Store.patch('files', id, { cloudError: e.missing ? 'setup' : 'retry' }); if (e.missing && !Files.warned) { Files.warned = true; toast('Files are saved on this device. To sync them to your other devices, run files-storage.sql in Supabase once.', { ms: 9000 }); } }
    finally { Files.busy.delete(id); bump(); Files.refresh(); }
  },
  pushAll() { if (!Files.cloud()) return; Store.all('files').filter(f => f.status !== 'cloud' && f.cloudError !== 'setup').forEach(f => Files.push(f.id)); },
  async blob(f) {
    let b = null; try { b = await FileBlobs.get(f.id); } catch (e) {} if (b) return b;
    if (f.cloudPath && Files.cloud()) { const r = await Files.req('GET', `authenticated/${Files.BUCKET}/${f.cloudPath.split('/').map(encodeURIComponent).join('/')}`); b = await r.blob(); if (f.type && b.type !== f.type) b = new Blob([b], { type: f.type }); try { await FileBlobs.put(f.id, b); } catch (e) {} return b; }
    return null;
  },
  mode() { return Settings.get().fileOpen === 'app' ? 'app' : 'browser'; },
  click(id) { const f = Store.get('files', id); if (f && f.url) { window.open(f.url, '_blank', 'noopener'); return; } if (Files.mode() === 'app') Files.download(id, true); else Files.open(id); },
  linkKind(url) { const u = String(url || '').toLowerCase(); if (/docs\.google\.com\/document|\.docx?(\?|$|#)/.test(u)) return 'doc'; if (/docs\.google\.com\/spreadsheets|\.(xlsx?|csv)(\?|$|#)/.test(u)) return 'sheet'; if (/docs\.google\.com\/presentation|\.pptx?(\?|$|#)/.test(u)) return 'slides'; if (/\.pdf(\?|$|#)/.test(u)) return 'pdf'; if (/\.(png|jpe?g|gif|webp|heic)(\?|$|#)/.test(u)) return 'image'; return 'link'; },
  addLink(col, id) {
    formModal({ title: 'Link a file from Drive, iCloud, OneDrive…', submitLabel: 'Add link', fields: [{ key: 'url', label: 'Share link', type: 'url', required: true, placeholder: 'https://…', help: 'In Google Drive / OneDrive / Dropbox: Share → Copy link. In iCloud Drive (Finder): right-click → Share → Copy Link. It always opens the latest version — nothing to download.' }, { key: 'name', label: 'Name (optional)', placeholder: 'e.g. Thesis draft v3' }],
      onSave: v => { const p = Space.parseLink(v.url); if (!p) { toast('That doesn’t look like a link'); return false; } let name = (v.name || '').trim(); if (!name) { try { const u = new URL(p.url); const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || ''); name = /\.[a-z0-9]{2,5}$/i.test(last) ? last : u.hostname.replace(/^www\./, ''); } catch (e) { name = p.url; } }
        Store.put('files', { name, url: p.url, type: '', size: 0, ownerCol: col, ownerId: id, status: 'link' }); toast('Link added'); } });
  },
  async open(id) {
    const f = Store.get('files', id); if (!f) return; const k = Files.kind(f);
    if (f.url) { window.open(f.url, '_blank', 'noopener'); return; }
    if (k === 'doc' && Files.ext(f) === 'docx') return Files.previewDocx(f);
    if (k === 'sheet' && ['xlsx', 'xls', 'csv', 'ods', 'xlsm'].includes(Files.ext(f))) return Files.previewSheet(f);
    const viewable = ['pdf', 'image', 'text', 'media'].includes(k);
    if (!viewable) return Files.noPreview(f);
    const w = viewable ? window.open('', '_blank') : null; // open now, so it isn't treated as a pop-up
    try {
      const b = await Files.blob(f); if (!b) { if (w) w.close(); toast(f.cloudPath ? 'Sign in to cloud sync to open this file here' : 'This file is only on the device you added it from'); return; }
      const url = URL.createObjectURL(b); setTimeout(() => URL.revokeObjectURL(url), 5 * 60e3);
      if (w) { w.location.href = url; try { w.document.title = f.name; } catch (e) {} } else Files.save(url, f.name);
    } catch (e) { if (w) w.close(); toast('Couldn’t open that file — check your connection'); }
  },
  save(url, name) { const a = document.createElement('a'); a.href = url; a.download = name || 'file'; document.body.appendChild(a); a.click(); a.remove(); },
  async download(id, viaClick) {
    const f = Store.get('files', id); if (!f) return;
    try { const b = await Files.blob(f); if (!b) { toast('This file is only on the device you added it from'); return; } const url = URL.createObjectURL(b); Files.save(url, f.name); setTimeout(() => URL.revokeObjectURL(url), 60e3);
      let seen = '1'; try { seen = localStorage.getItem('hub.fileTip'); localStorage.setItem('hub.fileTip', '1'); } catch (e) {}
      if (viaClick && !seen) { toast('Downloaded — click it in your browser’s downloads to open it in Word, Preview, etc. Tip: in Chrome choose “Always open files of this type”.', { ms: 10000 }); } else if (viaClick) toast(`Opening ${f.name}…`); }
    catch (e) { toast('Couldn’t get that file'); }
  },
  loadMammoth() { if (window.mammoth) return Promise.resolve(window.mammoth); return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/mammoth@1.13.1/mammoth.browser.min.js'; s.onload = () => res(window.mammoth); s.onerror = () => rej(new Error('load')); document.head.appendChild(s); }); },
  noPreview(f) { Modal.open({ title: f.name, html: `<p>${esc(FILE_KINDS[Files.kind(f)].label)} files can’t be shown inside a browser.</p><p class="small muted">Tip: keep the original in iCloud Drive, OneDrive or Google Drive and use <b>Link</b> instead — it opens straight in the right app, always the latest version, with nothing to download.</p>`, foot: `<button class="btn" type="button" data-close>Close</button><button class="btn primary" type="button" data-act="fileDownload" data-id="${f.id}" data-close>${icon('download')} Download to open</button>` }); },
  loadXlsx() { if (window.XLSX) return Promise.resolve(window.XLSX); return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'; s.onload = () => res(window.XLSX); s.onerror = () => rej(new Error('load')); document.head.appendChild(s); }); },
  async previewSheet(f) {
    const h = Modal.open({ title: f.name, size: 'wide', html: '<div class="fl-sheet"><p class="muted small">Opening…</p></div>', foot: `<button class="btn" type="button" data-act="fileDownload" data-id="${f.id}">${icon('download')} Download a copy</button><button class="btn primary" type="button" data-close>Close</button>` });
    try {
      const [b, X] = await Promise.all([Files.blob(f), Files.loadXlsx()]); if (!b) throw new Error('nofile');
      const wb = X.read(new Uint8Array(await b.arrayBuffer()), { type: 'array', cellDates: true }); const box = $('.fl-sheet', h.el); if (!box) return;
      const draw = name => { const rows = X.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: '' }).slice(0, 1000); const C = Math.min(60, Math.max(0, ...rows.map(r => r.length)));
        box.innerHTML = `${wb.SheetNames.length > 1 ? `<div class="chips mb">${wb.SheetNames.map(n => `<button type="button" class="chipbtn" data-sheet="${esc(n)}" aria-pressed="${n === name}">${esc(n)}</button>`).join('')}</div>` : ''}<div class="fl-grid"><table><tbody>${rows.map((r, i) => `<tr><th>${i + 1}</th>${Array.from({ length: C }, (_, k) => `<td>${esc(r[k] == null ? '' : String(r[k]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${rows.length >= 1000 ? '<p class="tiny faint">Showing the first 1,000 rows.</p>' : ''}`; };
      draw(wb.SheetNames[0]); box.addEventListener('click', e => { const t = e.target.closest('[data-sheet]'); if (t) draw(t.dataset.sheet); });
    } catch (e) { const box = $('.fl-sheet', h.el); if (box) box.innerHTML = `<p class="muted">${e.message === 'nofile' ? 'This file is only on the device you added it from.' : 'Couldn’t show this spreadsheet here — use Download to open it in Excel or Numbers.'}</p>`; }
  },
  async previewDocx(f) {
    const h = Modal.open({ title: f.name, size: 'wide', html: '<div class="fl-doc"><p class="muted small">Opening…</p></div>', foot: `<button class="btn" type="button" data-act="fileDownload" data-id="${f.id}">${icon('download')} Download a copy</button><button class="btn primary" type="button" data-close>Close</button>` });
    try {
      const [b, mm] = await Promise.all([Files.blob(f), Files.loadMammoth()]); if (!b) throw new Error('nofile');
      const out = await mm.convertToHtml({ arrayBuffer: await b.arrayBuffer() }); const doc = new DOMParser().parseFromString(out.value, 'text/html');
      doc.querySelectorAll('script,style,iframe,object').forEach(x => x.remove()); doc.querySelectorAll('*').forEach(el => Array.from(el.attributes).forEach(a => { if (/^on/i.test(a.name) || (a.name === 'href' && /^\s*javascript:/i.test(a.value))) el.removeAttribute(a.name); }));
      doc.querySelectorAll('a[href]').forEach(a => { a.target = '_blank'; a.rel = 'noopener'; });
      const box = $('.fl-doc', h.el); if (box) box.innerHTML = doc.body.innerHTML || '<p class="muted">This document looks empty.</p>';
    } catch (e) { const box = $('.fl-doc', h.el); if (box) box.innerHTML = `<p class="muted">${e.message === 'nofile' ? 'This file is only on the device you added it from.' : 'Couldn’t preview this document here — use Download to open it in Word or Pages.'}</p>`; }
  },
  async remove(id) {
    const f = Store.get('files', id); if (!f) return; if (!await confirmDialog({ title: `Delete "${f.name}"?`, text: 'It will be removed from the Life Hub on all your devices.', confirmLabel: 'Delete' })) return;
    Store.remove('files', id); try { await FileBlobs.del(id); } catch (e) {}
    if (f.cloudPath && Files.cloud()) Files.req('DELETE', `${Files.BUCKET}/${f.cloudPath.split('/').map(encodeURIComponent).join('/')}`).catch(() => {});
    toast('File deleted');
  },
  pick(col, id) { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.style.display = 'none'; i.onchange = () => { Files.add(i.files, col, id); i.remove(); }; document.body.appendChild(i); i.click(); },
};

function fileRow(f, opts = {}) {
  const k = FILE_KINDS[Files.kind(f)]; const busy = Files.busy.has(f.id);
  const where = f.url ? `${icon('link')} ${esc(Space.host(f.url))}` : f.status === 'cloud' ? `${icon('check')} synced` : busy ? 'uploading…' : f.cloudError === 'setup' || !Files.cloud() ? 'on this device' : 'waiting to sync';
  return `<div class="fl-row"><button type="button" class="fl-main" data-act="fileOpen" data-id="${f.id}" title="Open ${esc(f.name)}"><span class="fl-ic" style="--fc:${k.color}">${k.label}</span><span class="fl-t"><b class="truncate">${esc(f.name)}</b><small class="truncate">${opts.owner ? `${esc(Files.owner(f).label)} · ` : ''}${f.url ? '' : Files.size(f.size) + ' · '}${esc(D.fmt(new Date(f.createdAt || Date.now()).toISOString().slice(0, 10), 'short'))} · <span class="fl-st ${f.status === 'cloud' || f.url ? 'ok' : ''}">${where}</span></small></span></button><button type="button" class="btn icon ghost sm" data-act="fileMenu" data-id="${f.id}" aria-label="File options">${icon('more')}</button></div>`;
}
function filesCard(col, id, opts = {}) {
  const list = Files.list(col, id);
  return `<div class="card stack-s fl-card ${opts.cls || ''}" data-drop-files="${col}|${id}"><div class="row-nw between"><h3>${icon('clip')} Files <span class="faint small num">${list.length || ''}</span></h3><div class="row-nw"><button class="btn ghost sm" type="button" data-act="fileLink" data-col="${col}" data-id="${id}" title="Link a file that lives in iCloud Drive, OneDrive or Google Drive">${icon('link')} Link</button><button class="btn sm" type="button" data-act="fileUpload" data-col="${col}" data-id="${id}">${icon('upload')} Upload</button></div></div>
    ${list.length ? `<div class="fl-list">${list.map(f => fileRow(f)).join('')}</div>` : ''}
    <button type="button" class="fl-drop" data-act="fileUpload" data-col="${col}" data-id="${id}">${icon('upload')}<span>${list.length ? 'Drop more files here' : 'Drop PDFs, Word docs, slides or images here — or tap to choose'}</span></button></div>`;
}
Object.assign(Actions, {
  fileUpload(d) { Files.pick(d.col, d.id); },
  fileLink(d) { Files.addLink(d.col, d.id); },
  fileOpen(d) { Files.click(d.id); },
  filePreview(d) { Files.open(d.id); },
  fileMode(d) { Settings.set({ fileOpen: d.v }); toast(d.v === 'app' ? 'Clicking a file will download a copy' : 'Clicking a file opens it here — no download'); bump(); },
  fileDownload(d) { Files.download(d.id); },
  fileMenu(d, el) {
    const f = Store.get('files', d.id); if (!f) return;
    if (f.url) { openMenu(el, [{ label: 'Open', icon: 'arrow', act: () => window.open(f.url, '_blank', 'noopener') }, { label: 'Edit link / name', icon: 'edit', act: () => formModal({ title: 'Edit linked file', submitLabel: 'Save', fields: [{ key: 'name', label: 'Name', required: true }, { key: 'url', label: 'Link', type: 'url', required: true }], values: { name: f.name, url: f.url }, onSave: v => { const p = Space.parseLink(v.url); Store.patch('files', f.id, { name: v.name.trim(), url: p ? p.url : v.url }); } }) }, { label: 'Remove link', icon: 'trash', danger: true, act: () => { Store.remove('files', f.id); toast('Link removed', { undo: () => Store.put('files', Object.assign({}, f, { deleted: false })) }); } }]); return; }
    openMenu(el, [{ label: 'View (no download)', icon: 'eye', act: () => Files.open(f.id) }, { label: 'Download a copy', icon: 'download', act: () => Files.download(f.id, true) },
      { label: 'Rename', icon: 'edit', act: () => formModal({ title: 'Rename file', submitLabel: 'Save', fields: [{ key: 'name', label: 'Name', required: true }], values: { name: f.name }, onSave: v => { Store.patch('files', f.id, { name: v.name.trim() }); } }) },
      ...(f.status !== 'cloud' && Files.cloud() ? [{ label: 'Sync to cloud now', icon: 'upload', act: () => { Store.patch('files', f.id, { cloudError: '' }); Files.push(f.id); } }] : []),
      { label: 'Delete', icon: 'trash', danger: true, act: () => Files.remove(f.id) }]);
  },
  filesArea(d) { Modal.open({ title: `${areaLabel(d.id)} files`, size: 'wide', html: `<p class="small muted">Anything for ${esc(areaLabel(d.id))} — forms, statements, guides, syllabi…</p>${filesCard('areas', d.id, { cls: 'flat' })}`, foot: '<button class="btn primary" type="button" data-close>Done</button>' }); },
});
/* drag & drop onto any Files card */
['dragenter', 'dragover'].forEach(t => document.addEventListener(t, e => { const z = e.target.closest && e.target.closest('[data-drop-files]'); if (!z || !e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; z.classList.add('drag'); }));
document.addEventListener('dragleave', e => { const z = e.target.closest && e.target.closest('[data-drop-files]'); if (z && !z.contains(e.relatedTarget)) z.classList.remove('drag'); });
document.addEventListener('drop', e => { const z = e.target.closest && e.target.closest('[data-drop-files]'); if (!z || !e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); z.classList.remove('drag'); const [col, id] = z.dataset.dropFiles.split('|'); Files.add(e.dataTransfer.files, col, id); });
/* keep any Files card inside a pop-up current (pages re-render on their own) */
Files.refresh = () => { $$('.fl-card.flat[data-drop-files]').forEach(el => { const [c, i] = el.dataset.dropFiles.split('|'); const t = document.createElement('div'); t.innerHTML = filesCard(c, i, { cls: 'flat' }); el.replaceWith(t.firstElementChild); }); };
Store.listeners.push(c => { if (c === 'files') setTimeout(Files.refresh, 0); });

/* a Files button on every life-area page */
function decorateAreaFiles(root, route) {
  const a = AREAS.find(x => x.page === route); if (!a || !root) return; const head = $('.page-head', root); if (!head || $('[data-act="filesArea"]', head)) return;
  const n = Files.list('areas', a.id).length; const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn sm fl-headbtn'; btn.dataset.act = 'filesArea'; btn.dataset.id = a.id; btn.innerHTML = `${icon('clip')} Files${n ? ` <span class="n">${n}</span>` : ''}`;
  let box = head.querySelector(':scope > .row, :scope > div:last-child:not(:first-child)'); if (!box) { box = document.createElement('div'); box.className = 'row'; head.appendChild(box); } box.prepend(btn);
}

/* everything in one place */
registerPage({
  id: 'files', title: 'Files', icon: 'clip',
  render() {
    const q = (UI.get('flQ') || '').toLowerCase(); const k = UI.get('flKind') || '';
    const all = Store.all('files').filter(f => (!q || (f.name || '').toLowerCase().includes(q) || Files.owner(f).label.toLowerCase().includes(q)) && (!k || Files.kind(f) === k)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const kinds = ['pdf', 'doc', 'sheet', 'slides', 'image'];
    return `<div class="page-head"><div><h1>Files</h1><p>Every document you've attached — on projects, hobbies and life areas. Open a project to attach files to it.</p></div><div class="row"><button class="btn" type="button" data-act="fileLink" data-col="general" data-id="general">${icon('link')} Link a file</button><button class="btn primary" type="button" data-act="fileUpload" data-col="general" data-id="general">${icon('upload')} Upload</button></div></div>
      <div class="row-nw wrap mb fl-filters"><div class="segmented sm" role="group" aria-label="When I click a file">${[['browser', 'Click to view (no download)'], ['app', 'Click to download']].map(([v, l]) => `<button type="button" data-act="fileMode" data-v="${v}" aria-pressed="${Files.mode() === v}">${l}</button>`).join('')}</div><input class="input" placeholder="Search files…" value="${esc(UI.get('flQ') || '')}" data-fl-q aria-label="Search files"><div class="chips">${[['', 'All']].concat(kinds.map(x => [x, FILE_KINDS[x].label])).map(([v, l]) => `<button class="chipbtn" type="button" aria-pressed="${k === v}" data-act="setUi" data-k="flKind" data-v="${v}">${l}</button>`).join('')}</div></div>
      <div class="card" data-drop-files="general|general">${all.length ? `<div class="fl-list">${all.map(f => fileRow(f, { owner: true })).join('')}</div>` : emptyState(q || k ? 'No files match.' : 'No files yet. Drop one here, or attach files from a project, hobby or life area.')}</div>
      ${!Files.cloud() ? `<p class="tiny faint mt">Files stay on this device until cloud sync is on (Settings → Cloud sync).</p>` : Store.all('files').some(f => f.cloudError === 'setup') ? `<div class="notice warn small mt">Some files are only on this device. To sync files between devices, run <b>files-storage.sql</b> once in Supabase (SQL Editor → paste → Run), then use ⋯ → "Sync to cloud now".</div>` : ''}`;
  },
});
document.addEventListener('input', e => { const s = e.target.closest && e.target.closest('[data-fl-q]'); if (!s) return; clearTimeout(Files.qt); Files.qt = setTimeout(() => { UI.set('flQ', s.value); bump(); setTimeout(() => { const n = $('[data-fl-q]'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 0); }, 250); });
registerSearch(q => Store.all('files').filter(f => matchText(q, f.name)).slice(0, 15).map(f => ({ kind: 'File', title: f.name, sub: `${Files.owner(f).label} · ${Files.size(f.size)}`, open: () => Files.open(f.id) })));
