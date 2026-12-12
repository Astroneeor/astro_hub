/* ===== blocks.js ===== */
/* Life Hub — block editor (Notion-style): "/" menu, markdown shortcuts, to-dos, toggles, quotes,
   callouts, code, dividers, images, links, indentation, drag to reorder, undo/redo, fonts. */
'use strict';

const Blocks = (() => {
  const TYPES = {
    p:       { label: 'Text', desc: 'Just start writing', glyph: 'T', keys: 'text paragraph plain normal', text: true },
    h1:      { label: 'Heading 1', desc: 'Big section heading', glyph: 'H1', keys: 'h1 heading title large big', text: true },
    h2:      { label: 'Heading 2', desc: 'Medium section heading', glyph: 'H2', keys: 'h2 heading subtitle medium', text: true },
    h3:      { label: 'Heading 3', desc: 'Small section heading', glyph: 'H3', keys: 'h3 heading small', text: true },
    todo:    { label: 'To-do list', desc: 'Track tasks with a checkbox', glyph: '☐', keys: 'todo to-do checkbox check task tick', text: true, list: true },
    ul:      { label: 'Bulleted list', desc: 'A simple bulleted list', glyph: '•', keys: 'bullet bulleted list ul unordered point', text: true, list: true },
    ol:      { label: 'Numbered list', desc: 'A list with numbering', glyph: '1.', keys: 'number numbered list ol ordered', text: true, list: true },
    toggle:  { label: 'Toggle list', desc: 'Hide and show content inside', glyph: '▸', keys: 'toggle collapse dropdown details fold', text: true },
    quote:   { label: 'Quote', desc: 'Capture a quote', glyph: '❝', keys: 'quote blockquote citation', text: true },
    callout: { label: 'Callout', desc: 'Make a note stand out', glyph: 'i', keys: 'callout note info highlight box tip', text: true },
    code:    { label: 'Code', desc: 'Code in a monospace font', glyph: '</>', keys: 'code snippet monospace pre programming', text: true, code: true },
    divider: { label: 'Divider', desc: 'A line between sections', glyph: '—', keys: 'divider line hr separator rule' },
    image:   { label: 'Image', desc: 'Upload a photo or picture', glyph: 'img', keys: 'image photo picture upload img' },
    link:    { label: 'Link', desc: 'Save a web link as a card', glyph: 'url', keys: 'link bookmark url web website' },
    table:   { label: 'Table', desc: 'Rows and columns you can edit', glyph: '⊞', keys: 'table grid rows columns spreadsheet cells' },
    toc:     { label: 'Table of contents', desc: 'Clickable list of your headings', glyph: '☰', keys: 'toc table contents outline headings index navigation jump' },
  };
  const MENU_ORDER = ['p', 'h1', 'h2', 'h3', 'todo', 'ul', 'ol', 'toggle', 'quote', 'callout', 'table', 'toc', 'code', 'divider', 'image', 'link'];
  const TEXT_TYPES = MENU_ORDER.filter(t => TYPES[t].text);
  const FONTS = [{ id: 'sans', label: 'Default', sample: 'Ag' }, { id: 'serif', label: 'Serif', sample: 'Ag' }, { id: 'mono', label: 'Mono', sample: 'Ag' }, { id: 'round', label: 'Rounded', sample: 'Ag' }, { id: 'hand', label: 'Handwriting', sample: 'Ag' }];
  const PH = { p: "Type '/' for blocks", h1: 'Heading 1', h2: 'Heading 2', h3: 'Heading 3', todo: 'To-do', ul: 'List', ol: 'List', toggle: 'Toggle', quote: 'Quote', callout: 'Callout', code: 'Code' };
  const MAX_INDENT = 6;
  const COLORS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
  const COLOR_RE = /^(tc|hl)-(gray|brown|orange|yellow|green|blue|purple|pink|red)$/;
  const bid = () => 'b' + Math.random().toString(36).slice(2, 10);
  const isTouch = () => window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches;
  const escH = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------- sanitising inline HTML (b, i, u, s, code, a, br) ---------- */
  const TAGMAP = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', STRIKE: 's', DEL: 's', CODE: 'code', A: 'a', BR: 'br' };
  /* turn bare web addresses in block HTML into real links (skips text already inside <a>) */
  const URL_RE = /\b((?:https?:\/\/|www\.)[^\s<>"]*[^\s<>".,;:!?)\]'])/gi;
  function linkify(html) {
    if (!html || !/(https?:\/\/|www\.)/i.test(html)) return html || ''; let inA = 0;
    return String(html).split(/(<[^>]+>)/).map(part => { if (part[0] === '<') { if (/^<a[\s>]/i.test(part)) inA++; else if (/^<\/a>/i.test(part)) inA = Math.max(0, inA - 1); return part; } return inA ? part : part.replace(URL_RE, u => { const href = safeHref(u.replace(/&amp;/g, '&')); return href ? `<a href="${escH(href)}">${u}</a>` : u; }); }).join('');
  }
  function jumpTo(scope, id) { const t = scope && scope.querySelector(`.blk[data-id="${CSS.escape(id)}"]`); if (!t) return; t.scrollIntoView({ behavior: 'smooth', block: 'start' }); t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1400); const tx = t.querySelector('.blk-text[contenteditable]'); if (tx) setTimeout(() => setCaret(tx, vlen(tx)), 350); }
  function safeHref(h) { h = String(h || '').trim(); if (/^(https?:|mailto:|tel:)/i.test(h)) return h; if (/^www\./i.test(h)) return 'https://' + h; return ''; }
  function sanitize(html) {
    if (!html) return '';
    const t = document.createElement('template'); t.innerHTML = html; const out = [];
    const walk = node => node.childNodes.forEach(n => {
      if (n.nodeType === 3) { out.push(escH(n.nodeValue.replace(/​/g, ''))); return; }
      if (n.nodeType !== 1) return;
      const tag = TAGMAP[n.tagName];
      if (tag === 'br') { out.push('<br>'); return; }
      if (tag === 'a') { const href = safeHref(n.getAttribute('href')); if (href) { out.push(`<a href="${escH(href)}">`); walk(n); out.push('</a>'); } else walk(n); return; }
      if (tag) { out.push(`<${tag}>`); walk(n); out.push(`</${tag}>`); return; }
      if (n.tagName === 'SPAN' || n.tagName === 'FONT') {
        const keep = Array.from(n.classList || []).filter(c => COLOR_RE.test(c)).join(' ');
        if (keep) { out.push(`<span class="${keep}">`); walk(n); out.push('</span>'); return; }
        const st = n.style || {}; const w = [];
        if (/bold|[6-9]00/.test(st.fontWeight || '')) w.push('b');
        if ((st.fontStyle || '') === 'italic') w.push('i');
        const deco = (st.textDecorationLine || st.textDecoration || '');
        if (/underline/.test(deco)) w.push('u'); if (/line-through/.test(deco)) w.push('s');
        w.forEach(x => out.push(`<${x}>`)); walk(n); w.slice().reverse().forEach(x => out.push(`</${x}>`)); return;
      }
      if (/^(DIV|P|LI|H[1-6]|BLOCKQUOTE|PRE)$/.test(n.tagName)) { if (out.length && out[out.length - 1] !== '<br>') out.push('<br>'); walk(n); return; }
      walk(n);
    });
    walk(t.content);
    let s = out.join('');
    s = s.replace(/<span class="[^"]*"><\/span>/g, '').replace(/<(b|i|u|s|code)><\/\1>/g, '').replace(/^(<br>)+/, '').replace(/(<br>)+$/, '');
    return s;
  }
  const textOf = html => { const t = document.createElement('template'); t.innerHTML = String(html || '').replace(/<br>/g, '\n'); return t.content.textContent || ''; };

  /* ---------- caret helpers (virtual text: text chars + <br> = 1) ---------- */
  function vlen(el) { let n = 0; const w = node => node.childNodes.forEach(c => { if (c.nodeType === 3) n += c.nodeValue.length; else if (c.nodeName === 'BR') n += 1; else if (c.nodeType === 1) w(c); }); w(el); return n; }
  function offsetOf(el, node, off) {
    let n = 0, found = null;
    const w = cur => { for (let i = 0; i < cur.childNodes.length; i++) { if (found !== null) return; if (cur === node && i === off) { found = n; return; } const c = cur.childNodes[i]; if (c === node && c.nodeType === 3) { found = n + off; return; } if (c.nodeType === 3) n += c.nodeValue.length; else if (c.nodeName === 'BR') n += 1; else if (c.nodeType === 1) w(c); } if (cur === node && off >= cur.childNodes.length && found === null) found = n; };
    if (node.nodeType === 3 && !el.contains(node)) return 0;
    w(el); return found === null ? n : found;
  }
  function getCaret(el) {
    const sel = window.getSelection(); if (!sel || !sel.rangeCount) return null; const r = sel.getRangeAt(0);
    if (!el.contains(r.startContainer)) return null;
    return { start: offsetOf(el, r.startContainer, r.startOffset), end: el.contains(r.endContainer) ? offsetOf(el, r.endContainer, r.endOffset) : vlen(el), collapsed: r.collapsed };
  }
  function pointAt(el, target) {
    let n = 0, res = null;
    const w = cur => { for (let i = 0; i < cur.childNodes.length; i++) { if (res) return; const c = cur.childNodes[i]; if (c.nodeType === 3) { const L = c.nodeValue.length; if (target <= n + L) { res = [c, target - n]; return; } n += L; } else if (c.nodeName === 'BR') { if (target <= n) { res = [cur, i]; return; } n += 1; if (target === n) { res = [cur, i + 1]; return; } } else if (c.nodeType === 1) w(c); } };
    w(el); return res || [el, el.childNodes.length];
  }
  function setCaret(el, start, end) {
    try {
      el.focus({ preventScroll: true });
      const sel = window.getSelection(); const r = document.createRange();
      const [sn, so] = pointAt(el, Math.max(0, start)); r.setStart(sn, so);
      if (end != null && end !== start) { const [en, eo] = pointAt(el, end); r.setEnd(en, eo); } else r.collapse(true);
      sel.removeAllRanges(); sel.addRange(r);
    } catch (e) { /* element detached */ }
  }
  function rangeFor(el, a, b) { const r = document.createRange(); const [sn, so] = pointAt(el, a); const [en, eo] = pointAt(el, b); r.setStart(sn, so); r.setEnd(en, eo); return r; }
  function caretRect() { const sel = window.getSelection(); if (!sel || !sel.rangeCount) return null; const r = sel.getRangeAt(0).cloneRange(); let rect = r.getClientRects()[0]; if (!rect) { const span = document.createElement('span'); span.textContent = '​'; r.insertNode(span); rect = span.getBoundingClientRect(); const p = span.parentNode; span.remove(); if (p) p.normalize(); } return rect; }

  /* ---------- doc helpers ---------- */
  function normalize(doc) {
    let blocks = (doc && Array.isArray(doc.blocks) ? doc.blocks : []).filter(b => b && TYPES[b.type]).map(b => { const x = Object.assign({}, b, { id: b.id || bid(), indent: Math.max(0, Math.min(MAX_INDENT, b.indent | 0)) }); if (x.type === 'table') x.rows = fixRows(x.rows); return x; });
    if (!blocks.length) blocks = [{ id: bid(), type: 'p', html: '', indent: 0 }];
    return { v: 1, blocks };
  }
  function fixRows(rows) { rows = Array.isArray(rows) && rows.length ? rows.map(r => Array.isArray(r) ? r.map(c => String(c ?? '')) : ['']) : [['', '', ''], ['', '', ''], ['', '', '']]; const C = Math.max(1, ...rows.map(r => r.length)); return rows.map(r => r.concat(Array(C - r.length).fill(''))); }
  function tocInner(blocks) { const hs = (blocks || []).filter(x => /^h[123]$/.test(x.type) && textOf(x.html).trim()); return hs.length ? hs.map(h => `<a href="#" class="toc-i toc-${h.type}" data-toc="${h.id}">${escH(textOf(h.html).trim())}</a>`).join('') : '<span class="toc-empty">Add headings (type # and a space) and they’ll show up here.</span>'; }
  function fromText(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n'); const blocks = []; let code = null; let tbl = null;
    const cellsOf = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => escH(c.trim()));
    for (const raw of lines) {
      if (!code && /^\s*\|.*\|\s*$/.test(raw)) { if (/^\s*\|?[\s:|-]*-{3,}[\s:|-]*\|?\s*$/.test(raw)) { if (tbl) tbl.head = true; continue; } if (!tbl) { tbl = { id: bid(), type: 'table', rows: [], head: false, indent: 0 }; blocks.push(tbl); } tbl.rows.push(cellsOf(raw)); continue; }
      tbl = null;
      if (code) { if (/^```/.test(raw.trim())) { blocks.push(code); code = null; } else code.text += (code.text ? '\n' : '') + raw; continue; }
      if (/^```/.test(raw.trim())) { code = { id: bid(), type: 'code', text: '', indent: 0 }; continue; }
      const ind = Math.min(MAX_INDENT, Math.floor((raw.match(/^(\s*)/)[1].replace(/\t/g, '  ').length) / 2)); const line = raw.trim();
      if (!line) { if (blocks.length && blocks[blocks.length - 1].type === 'p' && !blocks[blocks.length - 1].html) continue; blocks.push({ id: bid(), type: 'p', html: '', indent: 0 }); continue; }
      let m;
      if ((m = line.match(/^(#{1,3})\s+(.*)$/))) blocks.push({ id: bid(), type: 'h' + m[1].length, html: escH(m[2]), indent: 0 });
      else if ((m = line.match(/^[-*+]\s+\[( |x|X)?\]\s*(.*)$/)) || (m = line.match(/^\[( |x|X)?\]\s*(.*)$/))) blocks.push({ id: bid(), type: 'todo', html: escH(m[2]), checked: /x/i.test(m[1] || ''), indent: ind });
      else if ((m = line.match(/^[-*•+]\s+(.*)$/))) blocks.push({ id: bid(), type: 'ul', html: escH(m[1]), indent: ind });
      else if ((m = line.match(/^\d+[.)]\s+(.*)$/))) blocks.push({ id: bid(), type: 'ol', html: escH(m[1]), indent: ind });
      else if ((m = line.match(/^>\s?(.*)$/))) blocks.push({ id: bid(), type: 'quote', html: escH(m[1]), indent: 0 });
      else if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) blocks.push({ id: bid(), type: 'divider', indent: 0 });
      else blocks.push({ id: bid(), type: 'p', html: escH(line), indent: ind });
    }
    if (code) blocks.push(code);
    while (blocks.length > 1 && blocks[blocks.length - 1].type === 'p' && !blocks[blocks.length - 1].html) blocks.pop();
    return normalize({ blocks });
  }
  function toText(doc, max) {
    if (!doc || !Array.isArray(doc.blocks)) return '';
    const out = []; let len = 0;
    for (const b of doc.blocks) {
      let t = b.type === 'code' ? (b.text || '') : b.type === 'link' ? (b.title || b.url || '') : b.type === 'image' ? (b.caption || '') : b.type === 'table' ? fixRows(b.rows).map(r => r.map(c => textOf(c).trim()).join(' | ')).join('\n') : b.type === 'toc' ? '' : textOf(b.html);
      if (b.type === 'todo') t = (b.checked ? '[x] ' : '[ ] ') + t; else if (b.type === 'ul') t = '• ' + t;
      if (t) { out.push(t); len += t.length; if (max && len > max) break; }
    }
    const s = out.join('\n'); return max && s.length > max ? s.slice(0, max).replace(/\s+\S*$/, '') + '…' : s;
  }
  function wordCount(doc) { const t = toText(doc).replace(/\[[ x]\]|•/g, ' ').trim(); return t ? t.split(/\s+/).length : 0; }
  function isEmpty(doc) { return !doc || !Array.isArray(doc.blocks) || doc.blocks.every(b => (TYPES[b.type] && TYPES[b.type].text) ? !(b.type === 'code' ? (b.text || '').trim() : textOf(b.html).trim()) : false); }
  function hasContent(doc) { return !isEmpty(doc); }
  function todos(doc) { return (doc && doc.blocks || []).filter(b => b.type === 'todo').map(b => ({ id: b.id, text: textOf(b.html).trim(), checked: !!b.checked })); }
  function template(name) {
    const H = (t, l) => ({ id: bid(), type: 'h3', html: escH(l), indent: 0 }), P = () => ({ id: bid(), type: 'p', html: '', indent: 0 }), T = () => ({ id: bid(), type: 'todo', html: '', checked: false, indent: 0 });
    if (name === 'meeting') return { v: 1, blocks: [H(0, 'Progress since last time'), P(), H(0, 'Blockers & questions'), P(), H(0, 'Feedback'), P(), H(0, 'Decisions'), P(), H(0, 'Action items'), T()] };
    if (name === 'reading') return { v: 1, blocks: [H(0, 'Question'), P(), H(0, 'Methods'), P(), H(0, 'Findings'), P(), H(0, 'Limitations'), P(), H(0, 'Relevance to my work'), P(), H(0, 'Discussion questions'), { id: bid(), type: 'ul', html: '', indent: 0 }] };
    return normalize(null);
  }

  /* ---------- static rendering (previews) ---------- */
  function renderStatic(doc, opts = {}) {
    const d = normalize(doc); let n = 0;
    return `<div class="be be-static" data-font="${escH(opts.font || 'sans')}">${d.blocks.map((b, i) => blockHtml(b, numberFor(d.blocks, i), { readonly: true, all: d.blocks })).join('')}</div>`;
  }
  function numberFor(blocks, i) { const b = blocks[i]; if (b.type !== 'ol') return 0; let n = 1; for (let j = i - 1; j >= 0; j--) { const p = blocks[j]; if (p.indent > b.indent) continue; if (p.indent === b.indent && p.type === 'ol') { n++; continue; } break; } return n; }
  function mediaSrc(id) { const m = id && typeof Store !== 'undefined' ? Store.get('media', id) : null; return m ? m.dataUrl : ''; }
  /* 1, 2, 3 → a, b, c → i, ii, iii as lists nest */
  function listLabel(n, depth) {
    const d = depth % 3; if (d === 0) return String(n);
    if (d === 1) { let s = ''; let k = n; while (k > 0) { k--; s = String.fromCharCode(97 + (k % 26)) + s; k = Math.floor(k / 26); } return s; }
    const R = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]; let s = ''; let k = n; for (const [v, r] of R) while (k >= v) { s += r; k -= v; } return s;
  }
  function blockHtml(b, number, opts = {}) {
    const t = TYPES[b.type] || TYPES.p; const ro = !!opts.readonly; const ce = ro ? '' : (b.type === 'code' ? 'contenteditable="plaintext-only"' : 'contenteditable="true"');
    const cls = ['blk', 'blk-' + b.type]; if (b.type === 'todo' && b.checked) cls.push('checked'); if (b.type === 'toggle' && b.open) cls.push('open');
    let mk = '';
    if (b.type === 'todo') mk = `<span class="blk-mk" contenteditable="false"><input type="checkbox" class="blk-check" ${b.checked ? 'checked' : ''} ${ro ? 'disabled' : ''} aria-label="Done" tabindex="-1"></span>`;
    else if (b.type === 'ul') mk = `<span class="blk-mk blk-bullet d${(b.indent || 0) % 3}" contenteditable="false" aria-hidden="true"><i></i></span>`;
    else if (b.type === 'ol') mk = `<span class="blk-mk blk-num" contenteditable="false" aria-hidden="true">${listLabel(number, b.indent || 0)}.</span>`;
    else if (b.type === 'toggle') mk = `<button class="blk-mk blk-tog" contenteditable="false" type="button" tabindex="-1" aria-expanded="${!!b.open}" aria-label="${b.open ? 'Collapse' : 'Expand'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
    else if (b.type === 'callout') mk = `<span class="blk-mk blk-ci" contenteditable="false" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v5M12 7.6v.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span>`;
    let body;
    if (t.text) {
      const content = b.type === 'code' ? escH(b.text || '') : linkify(b.html || '');
      const empty = b.type === 'code' ? !(b.text || '') : !textOf(b.html);
      body = `<div class="blk-text${empty ? ' is-empty' : ''}" ${ce} ${b.type === 'code' ? 'spellcheck="false"' : ''} data-ph="${escH(PH[b.type] || '')}" ${ro ? '' : 'role="textbox" aria-multiline="true"'}>${content}</div>`;
    } else if (b.type === 'divider') body = `<div class="blk-hr" ${ro ? '' : 'tabindex="0"'} role="separator"></div>`;
    else if (b.type === 'table') { const rows = fixRows(b.rows);
      const al = Array.isArray(b.align) ? b.align : [];
      body = `<div class="blk-tbl" ${ro ? '' : 'contenteditable="false"'}><div class="tbl-scroll"><table class="tbl${b.head ? ' has-head' : ''}" style="min-width:${rows[0].length * 110}px"><tbody>${rows.map((r, ri) => `<tr>${r.map((c, ci) => `<td${al[ci] && al[ci] !== 'left' ? ` style="text-align:${al[ci]}"` : ''}><div class="tbl-cell${textOf(c) ? '' : ' is-empty'}" ${ro ? '' : 'contenteditable="true"'} data-r="${ri}" data-c="${ci}">${linkify(c)}</div></td>`).join('')}</tr>`).join('')}</tbody></table></div>${ro ? '' : `<div class="tbl-bar"><button class="tbl-btn" type="button" tabindex="-1" data-tbl="addrow">+ Row</button><button class="tbl-btn" type="button" tabindex="-1" data-tbl="addcol">+ Column</button><span class="tbl-sep"></span><button class="tbl-btn tbl-al" type="button" tabindex="-1" data-tbl="alignLeft" title="Align column left" aria-label="Align column left"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 10h10M4 14h16M4 18h10"/></svg></button><button class="tbl-btn tbl-al" type="button" tabindex="-1" data-tbl="alignCenter" title="Centre column" aria-label="Centre column"><svg viewBox="0 0 24 24"><path d="M4 6h16M7 10h10M4 14h16M7 18h10"/></svg></button><button class="tbl-btn tbl-al" type="button" tabindex="-1" data-tbl="alignRight" title="Align column right" aria-label="Align column right"><svg viewBox="0 0 24 24"><path d="M4 6h16M10 10h10M4 14h16M10 18h10"/></svg></button><span class="tbl-sep"></span><button class="tbl-btn" type="button" tabindex="-1" data-tbl="menu" aria-label="Table options">⋯ Table</button></div>`}</div>`; }
    else if (b.type === 'toc') body = `<nav class="blk-toc" ${ro ? '' : 'contenteditable="false" tabindex="0"'} aria-label="Table of contents"><div class="toc-h">Contents</div>${tocInner(opts.all || [])}</nav>`;
    else if (b.type === 'image') { const src = mediaSrc(b.mediaId); body = `<figure class="blk-fig" ${ro ? '' : 'tabindex="0"'}>${src ? `<img src="${src}" alt="${escH(b.caption || 'Image')}">` : `<div class="blk-noimg">Image not on this device yet</div>`}<figcaption class="blk-cap${b.caption ? '' : ' is-empty'}" ${ro ? '' : 'contenteditable="true"'} data-ph="Add a caption">${escH(b.caption || '')}</figcaption></figure>`; }
    else if (b.type === 'link') {
      if (!b.url && !ro) body = `<div class="blk-linkin"><input class="blk-urlin" type="url" inputmode="url" placeholder="Paste a link and press Enter" aria-label="Link address"></div>`;
      else { let host = ''; try { host = new URL(b.url).hostname.replace(/^www\./, ''); } catch (e) { host = b.url || ''; } body = `<a class="blk-bm" href="${escH(b.url || '#')}" target="_blank" rel="noopener" ${ro ? '' : 'tabindex="0"'}><span class="bm-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></span><span class="bm-tx"><span class="bm-t">${escH(b.title || host)}</span><span class="bm-u">${escH(b.url || '')}</span></span></a>`; }
    }
    const gutter = ro ? '' : `<div class="blk-gutter" contenteditable="false"><button class="blk-plus" type="button" tabindex="-1" aria-label="Add a block below"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button><button class="blk-grip" type="button" draggable="true" tabindex="-1" aria-label="Drag to move, click for options"><svg viewBox="0 0 24 24"><g fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></g></svg></button></div>`;
    return `<div class="${cls.join(' ')}" data-id="${b.id}" style="--ind:${b.indent || 0}">${gutter}<div class="blk-main">${mk}${body}</div></div>`;
  }

  /* ---------- the editor ---------- */
  function mount(host, opts = {}) {
    const ed = { host, opts, doc: normalize(opts.doc), font: opts.font || 'sans', history: { undo: [], redo: [], last: null, burst: false, timer: null }, menu: null, slash: null, destroyed: false };
    const root = document.createElement('div'); root.className = 'be'; root.dataset.font = ed.font; root.setAttribute('data-editor', '1');
    host.innerHTML = ''; host.appendChild(root); ed.root = root;
    const tail = () => `<div class="be-tail" aria-hidden="true"></div>`;
    const B = () => ed.doc.blocks;
    const idx = id => B().findIndex(b => b.id === id);
    const blockEl = id => root.querySelector(`.blk[data-id="${CSS.escape(id)}"]`);
    const textEl = id => { const el = blockEl(id); return el && el.querySelector('.blk-text'); };
    const snap = () => JSON.stringify(ed.doc);
    ed.history.last = snap();

    function render() {
      if (!ed.keepMulti && ed.multi) { ed.multi = null; root.classList.remove('multi'); }
      const bl = B(); let hideBelow = Infinity;
      ed.rendering = true;
      const html = bl.map((b, i) => {
        let hidden = false;
        if (b.indent > hideBelow) hidden = true; else hideBelow = Infinity;
        if (!hidden && b.type === 'toggle' && !b.open) hideBelow = b.indent;
        const h = blockHtml(b, numberFor(bl, i), { all: bl });
        return hidden ? h.replace('class="blk ', 'class="blk hidden-child ') : h;
      }).join('') + tail();
      try { root.innerHTML = html; } finally { ed.rendering = false; }
      updateEmptyDoc();
    }
    function updateEmptyDoc() { const one = B().length === 1 && B()[0].type === 'p' && !textOf(B()[0].html); root.classList.toggle('doc-empty', one); const first = root.querySelector('.blk .blk-text'); if (first && one) first.dataset.ph = opts.placeholder || "Write something, or press '/' for blocks"; else if (first && B()[0].type === 'p') first.dataset.ph = PH.p; }
    function emit() { if (opts.onChange) try { opts.onChange(ed.doc); } catch (e) { console.error(e); } }

    /* history */
    function pushUndo() { const h = ed.history; if (h.burst) { clearTimeout(h.timer); h.burst = false; } h.undo.push(h.last); if (h.undo.length > 200) h.undo.shift(); h.redo = []; }
    function settle() { ed.history.last = snap(); }
    function beforeStructural() { const h = ed.history; if (h.burst) { clearTimeout(h.timer); h.burst = false; h.last = snap(); } pushUndo(); }
    function typed() { const h = ed.history; if (!h.burst) { h.undo.push(h.last); if (h.undo.length > 200) h.undo.shift(); h.redo = []; h.burst = true; } clearTimeout(h.timer); h.timer = setTimeout(() => { h.burst = false; settle(); }, 700); }
    function restore(state) { ed.doc = normalize(JSON.parse(state)); render(); emit(); }
    function undo() { syncFocused(); const h = ed.history; if (h.burst) { clearTimeout(h.timer); h.burst = false; h.last = snap(); } if (!h.undo.length) return; const cur = snap(); const caret = currentCaret(); h.redo.push(cur); const prev = h.undo.pop(); h.last = prev; restore(prev); refocus(caret); }
    function redo() { syncFocused(); const h = ed.history; if (!h.redo.length) return; const caret = currentCaret(); h.undo.push(snap()); const nx = h.redo.pop(); h.last = nx; restore(nx); refocus(caret); }
    function currentCaret() { const a = document.activeElement; const bl = a && a.closest && a.closest('.blk'); if (!bl || !root.contains(bl)) return null; const t = bl.querySelector('.blk-text'); const c = t ? getCaret(t) : null; return { id: bl.dataset.id, off: c ? c.start : 0 }; }
    function refocus(c) { if (c && idx(c.id) >= 0) focusBlock(c.id, c.off); else { const last = B()[B().length - 1]; if (last) focusBlock(last.id, 'end'); } }

    /* model <-> DOM */
    function syncBlock(id) {
      if (ed.rendering) return;
      const b = B()[idx(id)]; if (!b) return;
      if (b.type === 'table') { const bl = blockEl(id); if (bl) { const rows = fixRows(b.rows); bl.querySelectorAll('.tbl-cell').forEach(c => { const r = +c.dataset.r, k = +c.dataset.c; if (rows[r]) rows[r][k] = sanitize(c.innerHTML); c.classList.toggle('is-empty', !c.textContent.replace(/​/g, '')); }); b.rows = rows; } return; }
      const el = textEl(id);
      if (el) { if (b.type === 'code') b.text = el.innerText.replace(/\n$/, '').replace(/​/g, ''); else b.html = sanitize(el.innerHTML); el.classList.toggle('is-empty', b.type === 'code' ? !b.text : !el.textContent.replace(/​/g, '')); }
    }
    function syncFocused() { const a = document.activeElement; const bl = a && a.closest && a.closest('.blk'); if (bl && root.contains(bl)) syncBlock(bl.dataset.id); }
    function focusBlock(id, pos) {
      const bl = blockEl(id); if (!bl) return; ensureVisible(id);
      const t = bl.querySelector('.blk-text');
      if (t) { const L = vlen(t); setCaret(t, pos === 'end' ? L : pos === 'start' || pos == null ? 0 : Math.min(pos, L)); }
      else if (bl.querySelector('.tbl-cell')) { const cells = bl.querySelectorAll('.tbl-cell'); const c = pos === 'end' ? cells[cells.length - 1] : cells[0]; setCaret(c, pos === 'end' ? vlen(c) : 0); }
      else { const f = bl.querySelector('.blk-urlin, .blk-hr, .blk-fig, .blk-bm, .blk-toc'); if (f) { f.focus({ preventScroll: true }); selectBlock(id); } }
      try { const r = bl.getBoundingClientRect(); const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight; if (r.bottom > vh - 60 || r.top < 60) bl.scrollIntoView({ block: 'nearest' }); } catch (e) {}
    }
    function ensureVisible(id) { const i = idx(id); if (i < 0) return; let ind = B()[i].indent; let changed = false; for (let j = i - 1; j >= 0 && ind > 0; j--) { const p = B()[j]; if (p.indent < ind) { if (p.type === 'toggle' && !p.open) { p.open = true; changed = true; } ind = p.indent; } } if (changed) render(); }
    function selectBlock(id) { root.querySelectorAll('.blk.sel').forEach(x => x.classList.remove('sel')); if (id) { const el = blockEl(id); if (el) el.classList.add('sel'); } }
    function subtreeEnd(i) { const base = B()[i].indent; let j = i + 1; while (j < B().length && B()[j].indent > base) j++; return j; } // exclusive
    function visiblePrev(i) { for (let j = i - 1; j >= 0; j--) if (!blockEl(B()[j].id)?.classList.contains('hidden-child')) return j; return -1; }
    function visibleNext(i) { for (let j = i + 1; j < B().length; j++) if (!blockEl(B()[j].id)?.classList.contains('hidden-child')) return j; return -1; }
    function newBlock(type, extra = {}) { const b = Object.assign({ id: bid(), type, indent: 0 }, extra); if (type === 'table') { b.rows = fixRows(b.rows); if (b.head == null) b.head = true; } if (TYPES[type].code) b.text = b.text || ''; else if (TYPES[type].text) b.html = b.html || ''; if (type === 'todo') b.checked = !!b.checked; if (type === 'toggle') b.open = b.open !== false; return b; }

    /* structural operations */
    function insertAfter(i, b) { B().splice(i + 1, 0, b); }
    function setType(i, type) {
      const b = B()[i]; const wasCode = b.type === 'code', nowCode = type === 'code';
      if (wasCode && !nowCode) { b.html = escH(b.text || '').replace(/\n/g, '<br>'); delete b.text; }
      if (!wasCode && nowCode) { b.text = textOf(b.html); delete b.html; }
      b.type = type; if (type === 'todo' && b.checked == null) b.checked = false; if (type === 'toggle' && b.open == null) b.open = true;
      if (!TYPES[type].list && type !== 'p' && type !== 'toggle' && type !== 'todo') b.indent = b.indent; // keep indentation
    }
    function shiftSubtree(i, delta) { const end = subtreeEnd(i); for (let j = i; j < end; j++) B()[j].indent = Math.max(0, Math.min(MAX_INDENT, B()[j].indent + delta)); }
    function indent(i) { if (i <= 0) return false; const prev = B()[i - 1]; const max = Math.min(MAX_INDENT, prev.indent + 1); if (B()[i].indent >= max) return false; shiftSubtree(i, 1); return true; }
    function outdent(i) { if (B()[i].indent <= 0) return false; shiftSubtree(i, -1); return true; }
    function moveSubtree(i, toIndex) { const end = subtreeEnd(i); const chunk = B().splice(i, end - i); const target = toIndex > i ? toIndex - chunk.length : toIndex; B().splice(target, 0, ...chunk); const prev = B()[target - 1]; const maxInd = prev ? prev.indent + 1 : 0; const delta = Math.min(0, maxInd - chunk[0].indent); if (delta) chunk.forEach(c => { c.indent = Math.max(0, c.indent + delta); }); return target; }
    function moveUp(i) { if (i <= 0) return null; let p = i - 1; const base = B()[i].indent; while (p > 0 && B()[p].indent > base) p--; return moveSubtree(i, p); }
    function moveDown(i) { const end = subtreeEnd(i); if (end >= B().length) return null; const nextEnd = subtreeEnd(end); return moveSubtree(i, nextEnd); }
    function removeAt(i) { B().splice(i, 1); if (!B().length) B().push(newBlock('p')); }

    function commit(focusId, pos) { render(); if (focusId) focusBlock(focusId, pos); settle(); emit(); }

    /* Enter */
    function handleEnter(el, b, i) {
      let c = getCaret(el); if (!c) return false;
      if (b.type === 'code') return false; // plaintext-only inserts a newline natively
      beforeStructural(); syncBlock(b.id);
      if (!c.collapsed) { rangeFor(el, c.start, c.end).deleteContents(); syncBlock(b.id); c = { start: c.start, end: c.start, collapsed: true }; }
      const L = vlen(el); const empty = !textOf(b.html).trim();
      if ((TYPES[b.type].list || b.type === 'toggle' || b.type === 'quote' || b.type === 'callout') && empty) { if (b.indent > 0 && TYPES[b.type].list) outdent(i); else setType(i, 'p'); commit(b.id, 0); return true; }
      if (c.start === 0 && L > 0) { // caret at the very start of a non-empty block: open a fresh line above
        const nb = newBlock(TYPES[b.type].list ? b.type : 'p', { indent: b.indent }); B().splice(i, 0, nb); commit(b.id, 0); return true;
      }
      const r = rangeFor(el, c.start, L); const tmp = document.createElement('div'); tmp.appendChild(r.extractContents());
      b.html = sanitize(el.innerHTML); const after = sanitize(tmp.innerHTML);
      const hasKids = i + 1 < B().length && B()[i + 1].indent > b.indent;
      if (b.type === 'toggle') {
        if (b.open) { const nb = newBlock('p', { indent: b.indent + 1, html: after }); insertAfter(i, nb); commit(nb.id, 0); return true; }
        const nb = newBlock('toggle', { indent: b.indent, html: after, open: false }); B().splice(subtreeEnd(i), 0, nb); commit(nb.id, 0); return true;
      }
      const type = TYPES[b.type].list ? b.type : 'p';
      const nb = newBlock(type, { indent: hasKids ? Math.min(MAX_INDENT, b.indent + 1) : b.indent, html: after });
      insertAfter(i, nb); commit(nb.id, 0); return true;
    }
    /* Backspace at start */
    function handleBackspaceStart(el, b, i) {
      beforeStructural(); syncBlock(b.id);
      if (b.type !== 'p') { setType(i, 'p'); commit(b.id, 0); return true; }
      if (b.indent > 0) { outdent(i); commit(b.id, 0); return true; }
      const pi = visiblePrev(i); if (pi < 0) { ed.history.undo.pop(); return false; }
      const prev = B()[pi];
      if (!TYPES[prev.type].text) { // non-text block above: select it first; remove an empty line
        if (!textOf(b.html)) { removeAt(i); render(); focusBlock(prev.id); settle(); emit(); return true; }
        ed.history.undo.pop(); render(); focusBlock(prev.id); return true;
      }
      if (prev.type === 'code') { const pos = (prev.text || '').length; prev.text = (prev.text || '') + textOf(b.html); removeAt(i); commit(prev.id, pos); return true; }
      const pel = textEl(prev.id); const pos = pel ? vlen(pel) : textOf(prev.html).length;
      prev.html = sanitize((prev.html || '') + (b.html || '')); removeAt(i); commit(prev.id, pos); return true;
    }
    function handleDeleteEnd(el, b, i) {
      const ni = visibleNext(i); if (ni < 0) return false; const nx = B()[ni];
      beforeStructural(); syncBlock(b.id);
      if (!TYPES[nx.type].text) { removeAt(ni); commit(b.id, 'end'); return true; }
      const pos = vlen(el);
      if (b.type === 'code') b.text = (b.text || '') + (nx.type === 'code' ? nx.text || '' : textOf(nx.html)); else b.html = sanitize((b.html || '') + (nx.type === 'code' ? escH(nx.text || '') : nx.html || ''));
      removeAt(ni); commit(b.id, pos); return true;
    }

    /* markdown shortcuts at the start of a block */
    const SHORT = [[/^#\s$/, 'h1'], [/^##\s$/, 'h2'], [/^###\s$/, 'h3'], [/^[-*+•]\s$/, 'ul'], [/^\d+[.)]\s$/, 'ol'], [/^\[\s?\]\s$/, 'todo'], [/^\[[xX]\]\s$/, 'todo', { checked: true }], [/^>\s$/, 'toggle'], [/^["“]\s$/, 'quote'], [/^```$/, 'code'], [/^(—-|---|———|-—)$/, 'divider']];
    function shortcuts(el, b, i) {
      if (b.type === 'code') return false; const c = getCaret(el); if (!c || !c.collapsed) return false;
      const before = (el.textContent || '').replace(/ /g, ' ').slice(0, c.start);
      for (const [re, type, extra] of SHORT) {
        if (!re.test(before)) continue;
        if (type === b.type && !extra) return false;
        if (b.type !== 'p' && !(TYPES[b.type].list && TYPES[type].list)) return false;
        beforeStructural();
        rangeFor(el, 0, c.start).deleteContents(); syncBlock(b.id);
        if (type === 'divider') { B()[i] = newBlock('divider', { indent: 0 }); const nb = newBlock('p', { html: b.html }); insertAfter(i, nb); commit(nb.id, 0); return true; }
        setType(i, type); if (extra) Object.assign(B()[i], extra); commit(b.id, 0); return true;
      }
      return false;
    }
    /* inline markdown: `code` and **bold** */
    function inlineMarks(el, b) {
      if (b.type === 'code') return; const sel = window.getSelection(); if (!sel.rangeCount) return; const r = sel.getRangeAt(0); const node = r.startContainer; if (node.nodeType !== 3 || !r.collapsed) return;
      const txt = node.nodeValue.slice(0, r.startOffset); let m, tag;
      if ((m = txt.match(/`([^`]+)`$/))) tag = 'code'; else if ((m = txt.match(/\*\*([^*]+)\*\*$/))) tag = 'b';
      else if ((m = txt.match(/(?:^|[^*\w])(\*([^*\s](?:[^*]*[^*\s])?)\*)$/))) { m = [m[1], m[2]]; tag = 'i'; }
      else if ((m = txt.match(/(?:^|[^~\w])(~([^~\s](?:[^~]*[^~\s])?)~)$/))) { m = [m[1], m[2]]; tag = 's'; } else return;
      if (node.parentElement && node.parentElement.closest('code')) return;
      const start = r.startOffset - m[0].length; const rr = document.createRange(); rr.setStart(node, start); rr.setEnd(node, r.startOffset);
      rr.deleteContents(); const elx = document.createElement(tag); elx.textContent = m[1]; rr.insertNode(elx);
      const after = document.createTextNode('​'); elx.after(after); const nr = document.createRange(); nr.setStart(after, 1); nr.collapse(true); sel.removeAllRanges(); sel.addRange(nr);
      syncBlock(b.id); emit();
    }

    /* symbol shortcuts while typing; Backspace straight after puts back what you typed */
    const AUTO = [['←>', '↔'], ['≤>', '⇔'], ['->', '→'], ['<-', '←'], ['=>', '⇒'], ['>=', '≥'], ['<=', '≤'], ['!=', '≠'], ['--', '—']];
    function autoReplace(el, b) {
      if (b.type === 'code') return false; const sel = window.getSelection(); if (!sel.rangeCount) return false; const r = sel.getRangeAt(0); const node = r.startContainer;
      if (node.nodeType !== 3 || !r.collapsed || (node.parentElement && node.parentElement.closest('code'))) return false;
      const txt = node.nodeValue.slice(0, r.startOffset);
      for (const [from, to] of AUTO) {
        if (!txt.endsWith(from)) continue;
        const start = r.startOffset - from.length;
        node.nodeValue = node.nodeValue.slice(0, start) + to + node.nodeValue.slice(r.startOffset);
        const nr = document.createRange(); nr.setStart(node, start + to.length); nr.collapse(true); sel.removeAllRanges(); sel.addRange(nr);
        ed.lastAuto = { node, at: start + to.length, from, to }; syncBlock(b.id); return true;
      }
      return false;
    }
    function undoAuto(id) {
      const la = ed.lastAuto; ed.lastAuto = null; if (!la || !la.node.isConnected) return false;
      const sel = window.getSelection(); if (!sel.rangeCount) return false; const r = sel.getRangeAt(0);
      if (!r.collapsed || r.startContainer !== la.node || r.startOffset !== la.at || la.node.nodeValue.slice(la.at - la.to.length, la.at) !== la.to) return false;
      const start = la.at - la.to.length; la.node.nodeValue = la.node.nodeValue.slice(0, start) + la.from + la.node.nodeValue.slice(la.at);
      const nr = document.createRange(); nr.setStart(la.node, start + la.from.length); nr.collapse(true); sel.removeAllRanges(); sel.addRange(nr);
      syncBlock(id); emit(); return true;
    }

    /* slash menu */
    function slashItems(q) {
      q = (q || '').toLowerCase().trim();
      const items = MENU_ORDER.map((t, k) => ({ type: t, k, ...TYPES[t] }));
      if (!q) return items;
      return items.map(it => { const L = it.label.toLowerCase(); const s = L.startsWith(q) ? 4 : it.keys.split(' ').some(w => w.startsWith(q)) ? 3 : L.includes(q) ? 2 : it.keys.includes(q) ? 1 : 0; return { ...it, s }; }).filter(it => it.s).sort((a, b) => b.s - a.s || a.k - b.k);
    }
    function openMenuAt(kind, b, items, anchorRect, onPick, title) {
      if (ed.menu) { ed.menu.el.remove(); ed.menu = null; }
      const m = document.createElement('div'); m.className = 'be-menu'; m.setAttribute('role', 'listbox'); m.dataset.kind = kind;
      document.body.appendChild(m); ed.menu = { el: m, items, sel: 0, onPick, b, title };
      drawMenu(); placeMenu(anchorRect);
      m.addEventListener('mousedown', e => e.preventDefault());
      m.addEventListener('click', e => { const it = e.target.closest('[data-i]'); if (!it) return; pickMenu(+it.dataset.i); });
      m.addEventListener('pointermove', e => { const it = e.target.closest('[data-i]'); if (it && ed.menu && +it.dataset.i !== ed.menu.sel) { ed.menu.sel = +it.dataset.i; drawMenu(true); } });
    }
    function drawMenu(keepScroll) {
      const M = ed.menu; if (!M) return; const st = M.el.scrollTop; const title = M.title;
      M.el.innerHTML = (title ? `<div class="be-menu-h">${escH(title)}</div>` : '') + (M.items.length ? M.items.map((it, k) => `<button type="button" class="be-mi${k === M.sel ? ' on' : ''}" data-i="${k}" role="option" aria-selected="${k === M.sel}"><span class="be-gl gl-${it.type || ''}">${glyphHtml(it)}</span><span class="be-mt"><b>${escH(it.label)}</b>${it.desc ? `<small>${escH(it.desc)}</small>` : ''}</span></button>`).join('') : `<div class="be-menu-empty">No matching blocks</div>`);
      if (keepScroll) M.el.scrollTop = st; else { const on = M.el.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' }); }
    }
    function glyphHtml(it) { if (it.icon) return it.icon; if (it.type === 'image') return `<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="10" r="1.6" fill="currentColor"/><path d="M21 16l-5-5-8 8" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>`; if (it.type === 'link') return `<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`; if (it.type === 'todo') return `<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 12l3 3 5-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`; return escH(it.glyph || ''); }
    function vvBox() { const vv = window.visualViewport; return vv ? { top: vv.offsetTop, left: vv.offsetLeft, width: vv.width, height: vv.height } : { top: 0, left: 0, width: window.innerWidth, height: window.innerHeight }; }
    function placeMenu(rect) {
      const M = ed.menu; if (!M) return; const m = M.el; const v = vvBox();
      const w = Math.min(320, v.width - 16); m.style.width = w + 'px'; m.style.maxHeight = Math.min(340, v.height - 16) + 'px'; const mh = Math.min(m.scrollHeight, 340, v.height - 16);
      const r = rect || { left: v.left + 16, bottom: v.top + 80, top: v.top + 60 };
      const left = Math.min(Math.max(v.left + 8, r.left), v.left + v.width - w - 8);
      let top = r.bottom + 6; if (top + mh > v.top + v.height - 8) top = Math.max(v.top + 8, r.top - mh - 6);
      m.style.left = left + 'px'; m.style.top = top + 'px';
    }
    function closeMenu() { if (ed.menu) { ed.menu.el.remove(); ed.menu = null; } ed.slash = null; }
    function pickMenu(k) { const M = ed.menu; if (!M || !M.items[k]) return; const it = M.items[k]; const cb = M.onPick; const S = ed.slash; M.el.remove(); ed.menu = null; ed.slash = S; cb(it); ed.slash = null; }
    function menuKey(e) {
      const M = ed.menu; if (!M) return false;
      if (e.key === 'ArrowDown') { M.sel = (M.sel + 1) % Math.max(1, M.items.length); drawMenu(); e.preventDefault(); return true; }
      if (e.key === 'ArrowUp') { M.sel = (M.sel - 1 + M.items.length) % Math.max(1, M.items.length); drawMenu(); e.preventDefault(); return true; }
      if (e.key === 'Enter' || (e.key === 'Tab' && M.items.length)) { if (M.items.length) { e.preventDefault(); pickMenu(M.sel); return true; } closeMenu(); return false; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); return true; }
      return false;
    }
    function openSlash(el, b, startOffset) {
      ed.slash = null;
      openMenuAt('slash', b, slashItems(''), caretRect(), it => applySlash(it), 'Basic blocks');
      ed.slash = { id: b.id, start: startOffset };
    }
    function updateSlash() {
      const S = ed.slash; if (!S || !ed.menu) return; const el = textEl(S.id); if (!el || document.activeElement !== el) return closeMenu();
      const c = getCaret(el); if (!c || c.start <= S.start) return closeMenu();
      const full = (el.textContent || ''); if (full[S.start] !== '/') return closeMenu();
      const q = full.slice(S.start + 1, c.start); if (/\s{2}|\n/.test(q) || q.length > 24) return closeMenu();
      const items = slashItems(q); if (!items.length && /\s$/.test(q)) return closeMenu();
      ed.menu.items = items; ed.menu.sel = 0; ed.menu.title = items.length ? 'Basic blocks' : ''; drawMenu(); placeMenu(caretRect());
    }
    function applySlash(it) {
      const S = ed.slash || {}; const id = S.id || (ed.menu && ed.menu.b && ed.menu.b.id); closeMenu();
      const i = idx(id); if (i < 0) return; const b = B()[i]; const el = textEl(id);
      beforeStructural();
      if (el && S.start != null) { const c = getCaret(el); const end = c ? c.start : S.start + 1; rangeFor(el, S.start, Math.max(end, S.start + 1)).deleteContents(); syncBlock(id); }
      insertType(i, it.type);
    }
    function insertType(i, type) {
      const b = B()[i]; const empty = TYPES[b.type].text && !(b.type === 'code' ? (b.text || '').trim() : textOf(b.html).trim());
      if (type === 'image') { pickImageFor(i, empty); return; }
      if (TYPES[type].text) {
        if (empty && b.type !== 'code') { setType(i, type); commit(b.id, 0); return; }
        const nb = newBlock(type, { indent: b.indent }); B().splice(subtreeEnd(i), 0, nb); commit(nb.id, 0); return;
      }
      const nb = newBlock(type, { indent: 0 });
      if (empty) { B()[i] = Object.assign(nb, { id: b.id }); } else B().splice(subtreeEnd(i), 0, nb);
      const at = idx(nb.id); if (type === 'divider' && at === B().length - 1) B().push(newBlock('p'));
      if (type === 'divider') { commit(B()[at + 1].id, 0); return; }
      commit(nb.id); if (type === 'link') { const inp = blockEl(nb.id)?.querySelector('.blk-urlin'); if (inp) inp.focus(); }
    }
    function pickImageFor(i, replace) {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) { ed.history.undo.pop(); return; } await addImageFile(f, i, replace); };
      inp.click();
    }
    async function addImageFile(file, i, replace) {
      try {
        const dataUrl = await readImageFile(file, 1200);
        const m = Store.put('media', { ownerCol: opts.ownerCol || 'docs', ownerId: opts.ownerId || '', kind: 'image', dataUrl });
        const nb = newBlock('image', { mediaId: m.id, caption: '' });
        const b = B()[i];
        if (replace && b) { nb.id = b.id; B()[i] = nb; } else B().splice(i < 0 ? 0 : b ? subtreeEnd(i) : B().length, 0, nb);
        const at = idx(nb.id); if (at === B().length - 1) B().push(newBlock('p'));
        commit(B()[at + 1].id, 0);
      } catch (e) { if (typeof toast === 'function') toast(e.message || 'Could not add that image'); }
    }

    /* block menu (grip click / mobile) */
    function blockMenu(id, anchor) {
      const i = idx(id); if (i < 0) return; const b = B()[i];
      const items = [];
      if (TYPES[b.type].text) items.push({ type: 'turn', label: 'Turn into…', desc: '', icon: '⇄' });
      items.push({ type: 'dup', label: 'Duplicate', icon: '⧉' }, { type: 'up', label: 'Move up', icon: '↑' }, { type: 'down', label: 'Move down', icon: '↓' });
      if (b.indent > 0) items.push({ type: 'outdent', label: 'Move left (outdent)', icon: '⇤' });
      if (i > 0 && B()[i - 1].indent + 1 > b.indent) items.push({ type: 'indent', label: 'Move right (indent)', icon: '⇥' });
      if (b.type === 'link' && b.url) items.push({ type: 'editlink', label: 'Change link', icon: '✎' });
      items.push({ type: 'del', label: 'Delete', icon: '✕' });
      const rect = anchor ? anchor.getBoundingClientRect() : (blockEl(id) || root).getBoundingClientRect();
      openMenuAt('block', b, items.map(x => Object.assign({ glyph: x.icon, desc: '' }, x, { icon: null })), rect, it => blockAction(id, it.type), '');
    }
    function blockAction(id, act) {
      const i = idx(id); if (i < 0) return; const b = B()[i];
      if (act === 'turn') { const rect = (blockEl(id) || root).getBoundingClientRect(); openMenuAt('turn', b, TEXT_TYPES.map(t => ({ type: t, ...TYPES[t] })), rect, it => { beforeStructural(); syncBlock(id); setType(idx(id), it.type); commit(id, 'end'); }, 'Turn into'); return; }
      beforeStructural(); syncBlock(id);
      if (act === 'dup') { const end = subtreeEnd(i); const copy = B().slice(i, end).map(x => Object.assign(clone(x), { id: bid() })); B().splice(end, 0, ...copy); commit(copy[0].id, 'end'); return; }
      if (act === 'up') { if (moveUp(i) == null) { ed.history.undo.pop(); return; } commit(id, 'end'); return; }
      if (act === 'down') { if (moveDown(i) == null) { ed.history.undo.pop(); return; } commit(id, 'end'); return; }
      if (act === 'indent') { indent(i); commit(id, 'end'); return; }
      if (act === 'outdent') { outdent(i); commit(id, 'end'); return; }
      if (act === 'editlink') { b.url = ''; commit(id); const inp = blockEl(id)?.querySelector('.blk-urlin'); if (inp) inp.focus(); return; }
      if (act === 'del') { const pi = visiblePrev(i); const end = subtreeEnd(i); const kids = B().slice(i + 1, end); kids.forEach(k => { k.indent = Math.max(0, k.indent - 1); }); removeAt(i); const target = B()[Math.max(0, pi < 0 ? 0 : (pi >= i ? i - 1 : pi))]; commit(target ? target.id : null, 'end'); return; }
    }
    const clone = o => JSON.parse(JSON.stringify(o));

    /* inline toolbar (bold, italic, …, link) */
    let tb = null;
    function showToolbar() {
      const sel = window.getSelection(); if (!sel || !sel.rangeCount || sel.isCollapsed) return hideToolbar();
      const r = sel.getRangeAt(0); const el = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement;
      const t = el && el.closest && el.closest('.blk-text, .tbl-cell'); if (!t || !root.contains(t) || t.closest('.blk-code')) return hideToolbar();
      if (!tb) {
        tb = document.createElement('div'); tb.className = 'be-tb';
        tb.dataset.colors = '1'; tb.setAttribute('role', 'toolbar'); tb.setAttribute('aria-label', 'Text formatting');
        tb.innerHTML = [['bold', '<b>B</b>', 'Bold (Ctrl/⌘ B)'], ['italic', '<i>I</i>', 'Italic (Ctrl/⌘ I)'], ['underline', '<u>U</u>', 'Underline (Ctrl/⌘ U)'], ['strikeThrough', '<s>S</s>', 'Strikethrough'], ['code', '<span class="mono">&lt;/&gt;</span>', 'Inline code (Ctrl/⌘ E)'], ['link', '<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>', 'Link (Ctrl/⌘ K)']].map(([c, h, l]) => `<button type="button" data-cmd="${c}" title="${l}" aria-label="${l}">${h}</button>`).join('') + `<span class="be-tb-link" hidden><input type="url" placeholder="Paste link, press Enter" aria-label="Link address"><button type="button" data-cmd="unlink" title="Remove link" aria-label="Remove link">✕</button></span>`;
        document.body.appendChild(tb);
        tb.addEventListener('mousedown', e => { if (!e.target.closest('input')) e.preventDefault(); });
        const pal = document.createElement('div'); pal.className = 'be-tb-colors'; pal.hidden = true;
        pal.innerHTML = ['tc', 'hl'].map(k => `<div class="be-pal-row"><span class="be-pal-l">${k === 'tc' ? 'Text' : 'Highlight'}</span><button type="button" class="be-sw ${k}-none" data-color="${k}:none" title="${k === 'tc' ? 'Default colour' : 'No highlight'}">${k === 'tc' ? 'A' : '⌀'}</button>${COLORS.map(c => `<button type="button" class="be-sw ${k}-${c}" data-color="${k}:${c}" title="${c[0].toUpperCase() + c.slice(1)}${k === 'hl' ? ' highlight' : ''}">${k === 'tc' ? 'A' : ''}</button>`).join('')}</div>`).join('');
        tb.appendChild(pal);
        const cbtn = document.createElement('button'); cbtn.type = 'button'; cbtn.className = 'be-tb-b be-tb-color'; cbtn.title = 'Text colour & highlight (⌘⇧H = highlight)'; cbtn.setAttribute('aria-label', 'Text colour and highlight'); cbtn.innerHTML = '<span class="be-A">A</span>'; cbtn.dataset.cmd = 'colors';
        const linkBtn = tb.querySelector('[data-cmd="link"]'); if (linkBtn) linkBtn.parentNode.insertBefore(cbtn, linkBtn); else tb.prepend(cbtn);
        tb.addEventListener('click', e => { const sw = e.target.closest('[data-color]'); if (sw) { const [k, c] = sw.dataset.color.split(':'); colorize(k, c); return; } const b = e.target.closest('[data-cmd]'); if (!b) return; if (b.dataset.cmd === 'colors') { pal.hidden = !pal.hidden; return; } format(b.dataset.cmd); });
        tb.querySelector('input').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); applyLink(e.target.value); } if (e.key === 'Escape') { e.preventDefault(); hideToolbar(); } });
      }
      tb.hidden = false; tb.querySelector('.be-tb-link').hidden = true; tb.classList.remove('linking'); if (!ed.keepPal) { const pl = tb.querySelector('.be-tb-colors'); if (pl) pl.hidden = true; } ed.keepPal = false;
      const rect = r.getBoundingClientRect(); const v = vvBox();
      const w = tb.offsetWidth || 240; let left = rect.left + rect.width / 2 - w / 2; left = Math.max(v.left + 8, Math.min(left, v.left + v.width - w - 8));
      const below = isTouch(); let top = below ? rect.bottom + 10 : rect.top - (tb.offsetHeight || 38) - 8; if (top < v.top + 8) top = rect.bottom + 10;
      tb.style.left = left + 'px'; tb.style.top = top + 'px';
      ed.savedRange = r.cloneRange();
    }
    function hideToolbar() { if (tb && !tb.classList.contains('linking')) tb.hidden = true; }
    function format(cmd) {
      const sel = window.getSelection(); if (ed.savedRange && (!sel.rangeCount || sel.isCollapsed)) { sel.removeAllRanges(); sel.addRange(ed.savedRange); }
      const r = sel.rangeCount ? sel.getRangeAt(0) : null; if (!r) return; const t = (r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement).closest('.blk-text, .tbl-cell'); if (!t) return;
      const id = t.closest('.blk').dataset.id; beforeStructural();
      if (cmd === 'code') toggleWrap(r, 'code');
      else if (cmd === 'link') { tb.classList.add('linking'); const box = tb.querySelector('.be-tb-link'); box.hidden = false; const inp = box.querySelector('input'); const a = (r.startContainer.parentElement || {}).closest ? r.startContainer.parentElement.closest('a') : null; inp.value = a ? a.getAttribute('href') : ''; inp.focus(); ed.history.undo.pop(); return; }
      else if (cmd === 'unlink') { sel.removeAllRanges(); sel.addRange(ed.savedRange || r); document.execCommand('unlink'); tb.classList.remove('linking'); }
      else { try { document.execCommand('styleWithCSS', false, false); } catch (e) {} document.execCommand(cmd); }
      syncBlock(id); settle(); emit(); setTimeout(showToolbar, 0);
    }
    /* text colour / highlight: let the browser split the selection, then swap its inline style for one of our classes */
    function colorize(kind, name) {
      const sel = window.getSelection(); if (ed.savedRange && (!sel.rangeCount || sel.isCollapsed)) { sel.removeAllRanges(); sel.addRange(ed.savedRange); }
      if (!sel.rangeCount || sel.isCollapsed) return; const r = sel.getRangeAt(0); const t = (r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement).closest('.blk-text, .tbl-cell'); if (!t || !root.contains(t)) return;
      const id = t.closest('.blk').dataset.id; beforeStructural();
      const SENT = kind === 'tc' ? 'rgb(1, 2, 3)' : 'rgb(1, 2, 4)';
      try { document.execCommand('styleWithCSS', false, true); document.execCommand(kind === 'tc' ? 'foreColor' : 'hiliteColor', false, kind === 'tc' ? '#010203' : '#010204'); } finally { try { document.execCommand('styleWithCSS', false, false); } catch (e) {} }
      const prop = kind === 'tc' ? 'color' : 'backgroundColor'; let last = null;
      t.querySelectorAll('[style], font[color]').forEach(el => {
        const hit = (el.style && el.style[prop] === SENT) || (el.tagName === 'FONT' && /^#010203$/i.test(el.getAttribute('color') || '') && kind === 'tc');
        if (!hit) return; if (el.style) el.style[prop] = ''; if (el.tagName === 'FONT') el.removeAttribute('color');
        el.querySelectorAll('span').forEach(d => Array.from(d.classList).forEach(c => { if (c.startsWith(kind + '-')) d.classList.remove(c); }));
        Array.from(el.classList || []).forEach(c => { if (c.startsWith(kind + '-')) el.classList.remove(c); });
        if (name !== 'none') el.classList.add(`${kind}-${name}`);
        let span = el; if (el.tagName === 'FONT') { span = document.createElement('span'); span.className = el.className; while (el.firstChild) span.appendChild(el.firstChild); el.replaceWith(span); }
        if (!span.getAttribute('style')) span.removeAttribute('style');
        if (!span.className) { const p = span.parentNode; while (span.firstChild) p.insertBefore(span.firstChild, span); span.remove(); } else last = span;
      });
      if (last) { const nr = document.createRange(); nr.selectNodeContents(last); sel.removeAllRanges(); sel.addRange(nr); }
      syncBlock(id); settle(); emit(); ed.keepPal = true; setTimeout(showToolbar, 0);
    }
    function toggleWrap(r, tag) {
      const anc = (r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement).closest(tag);
      if (anc) { const p = anc.parentNode; while (anc.firstChild) p.insertBefore(anc.firstChild, anc); anc.remove(); p.normalize(); return; }
      const w = document.createElement(tag); try { w.appendChild(r.extractContents()); r.insertNode(w); const sel = window.getSelection(); const nr = document.createRange(); nr.selectNodeContents(w); sel.removeAllRanges(); sel.addRange(nr); } catch (e) {}
    }
    function applyLink(url) {
      const href = safeHref(url); const sel = window.getSelection(); tb.classList.remove('linking'); tb.querySelector('.be-tb-link').hidden = true;
      if (ed.savedRange) { sel.removeAllRanges(); sel.addRange(ed.savedRange); }
      const t = ed.savedRange && (ed.savedRange.commonAncestorContainer.nodeType === 1 ? ed.savedRange.commonAncestorContainer : ed.savedRange.commonAncestorContainer.parentElement).closest('.blk-text'); if (!t) return hideToolbar();
      beforeStructural(); if (href) document.execCommand('createLink', false, href); else document.execCommand('unlink');
      syncBlock(t.closest('.blk').dataset.id); settle(); emit(); hideToolbar(); t.focus();
    }
    /* link popover for links inside text */
    function linkPopover(a) {
      closeMenu(); const href = a.getAttribute('href'); const rect = a.getBoundingClientRect();
      openMenuAt('linkpop', null, [{ type: 'open', label: 'Open link', desc: href, glyph: '↗' }, { type: 'remove', label: 'Remove link', glyph: '✕' }], rect, it => {
        if (it.type === 'open') window.open(href, '_blank', 'noopener');
        else { const t = a.closest('.blk-text'); beforeStructural(); const p = a.parentNode; while (a.firstChild) p.insertBefore(a.firstChild, a); a.remove(); if (t) { syncBlock(t.closest('.blk').dataset.id); } settle(); emit(); }
      }, '');
    }

    /* ---------- events ---------- */
    root.addEventListener('keydown', e => {
      if (e.isComposing || e.keyCode === 229) return;
      const mod = e.metaKey || e.ctrlKey;
      if (ed.menu && menuKey(e)) return;
      if (mod && !e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if (mod && !e.altKey && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
      const bl = e.target.closest('.blk'); if (!bl) return; const id = bl.dataset.id; const i = idx(id); const b = B()[i]; if (!b) return;
      const fk = e.key.toLowerCase();
      if (mod && !e.altKey && !e.shiftKey && (fk === 'b' || fk === 'i' || fk === 'u') && e.target.closest('.blk-text, .tbl-cell') && b.type !== 'code') { e.preventDefault(); ed.savedRange = null; format({ b: 'bold', i: 'italic', u: 'underline' }[fk]); return; }
      if (mod && e.shiftKey && !e.altKey && fk === 'h' && e.target.closest('.blk-text, .tbl-cell')) { e.preventDefault(); ed.savedRange = null; const sel = window.getSelection(); const inHl = sel.rangeCount && sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement).closest('.hl-yellow'); colorize('hl', inHl ? 'none' : 'yellow'); return; }
      const cell = e.target.closest('.tbl-cell'); if (cell) { tableKey(e, cell, b, i); return; }
      if (ed.lastAuto) { if (e.key === 'Backspace' && !mod && undoAuto(id)) { e.preventDefault(); return; } if (e.key !== 'Shift') ed.lastAuto = null; }
      const el = e.target.closest('.blk-text');
      // non-text selected blocks
      if (!el) {
        if (e.target.closest('.blk-urlin')) { if (e.key === 'Enter') { e.preventDefault(); const v = e.target.value.trim(); const href = safeHref(v) || (v ? 'https://' + v.replace(/^\/+/, '') : ''); beforeStructural(); if (!href) { removeAt(i); commit(B()[Math.max(0, i - 1)].id, 'end'); return; } b.url = href; try { b.title = new URL(href).hostname.replace(/^www\./, '') + (new URL(href).pathname.length > 1 ? new URL(href).pathname.replace(/\/$/, '') : ''); } catch (x) {} const nb = newBlock('p'); if (i === B().length - 1) B().push(nb); commit(i === B().length - 2 ? nb.id : B()[i + 1].id, 0); } else if (e.key === 'Escape' || (e.key === 'Backspace' && !e.target.value)) { e.preventDefault(); beforeStructural(); removeAt(i); commit(B()[Math.max(0, i - 1)].id, 'end'); } return; }
        if (e.target.closest('.blk-cap')) { if (e.key === 'Enter') { e.preventDefault(); beforeStructural(); const nb = newBlock('p'); insertAfter(i, nb); commit(nb.id, 0); } return; }
        if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); beforeStructural(); const pi = visiblePrev(i); removeAt(i); const t = pi >= 0 ? B()[pi] : B()[0]; commit(t.id, 'end'); return; }
        if (e.key === 'Enter') { e.preventDefault(); beforeStructural(); const nb = newBlock('p'); insertAfter(i, nb); commit(nb.id, 0); return; }
        if (e.key === 'ArrowUp') { const p = visiblePrev(i); if (p >= 0) { e.preventDefault(); focusBlock(B()[p].id, 'end'); } return; }
        if (e.key === 'ArrowDown') { const n = visibleNext(i); if (n >= 0) { e.preventDefault(); focusBlock(B()[n].id, 0); } return; }
        return;
      }
      if (mod && e.key.toLowerCase() === 'e') { e.preventDefault(); const sel = window.getSelection(); if (sel.rangeCount && !sel.isCollapsed) { ed.savedRange = sel.getRangeAt(0).cloneRange(); format('code'); } return; }
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); e.stopPropagation(); const sel = window.getSelection(); if (sel.rangeCount && !sel.isCollapsed) { showToolbar(); format('link'); } return; }
      if (mod && e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); ed.savedRange = null; format('strikeThrough'); return; }
      if (mod && e.key === 'Enter') { if (b.type === 'todo') { e.preventDefault(); toggleTodo(id); return; } e.preventDefault(); beforeStructural(); syncBlock(id); const nb = newBlock('p', { indent: b.type === 'code' ? b.indent : b.indent }); B().splice(subtreeEnd(i), 0, nb); commit(nb.id, 0); return; }
      if (e.key === 'Enter' && !e.shiftKey && !e.altKey) { if (b.type === 'code') return; e.preventDefault(); handleEnter(el, b, i); return; }
      if (e.key === 'Enter' && e.shiftKey && b.type !== 'code') { e.preventDefault(); document.execCommand('insertLineBreak'); return; }
      if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); if (b.type === 'code' && !e.shiftKey) { document.execCommand('insertText', false, '  '); return; } syncBlock(id); const c = getCaret(el); beforeStructural(); const ok = e.shiftKey ? outdent(i) : indent(i); if (!ok) { ed.history.undo.pop(); return; } commit(id, c ? c.start : 'end'); return; }
      if (e.key === 'Backspace') { const c = getCaret(el); if (c && c.collapsed && c.start === 0) { if (handleBackspaceStart(el, b, i)) e.preventDefault(); } return; }
      if (e.key === 'Delete') { const c = getCaret(el); if (c && c.collapsed && c.start === vlen(el)) { if (handleDeleteEnd(el, b, i)) e.preventDefault(); } return; }
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { const c = getCaret(el); if (!c || !c.collapsed || e.shiftKey) return; const atStart = c.start === 0; const firstLine = e.key === 'ArrowUp' && onFirstLine(el); if ((e.key === 'ArrowLeft' && atStart) || (e.key === 'ArrowUp' && (atStart || firstLine))) { const p = visiblePrev(i); if (p >= 0) { e.preventDefault(); syncBlock(id); focusBlock(B()[p].id, 'end'); } } return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { const c = getCaret(el); if (!c || !c.collapsed || e.shiftKey) return; const L = vlen(el); const atEnd = c.start >= L; const lastLine = e.key === 'ArrowDown' && onLastLine(el); if ((e.key === 'ArrowRight' && atEnd) || (e.key === 'ArrowDown' && (atEnd || lastLine))) { const n = visibleNext(i); if (n >= 0) { e.preventDefault(); syncBlock(id); focusBlock(B()[n].id, 0); } else if (b.type === 'code' && e.key === 'ArrowDown') { e.preventDefault(); beforeStructural(); syncBlock(id); const nb = newBlock('p'); B().push(nb); commit(nb.id, 0); } } return; }
      if (e.key === 'Escape') { if (tb && !tb.hidden) { hideToolbar(); e.stopPropagation(); } }
    });
    /* ---------- tables ---------- */
    function cellEl(id, r, c) { const bl = blockEl(id); return bl && bl.querySelector(`.tbl-cell[data-r="${r}"][data-c="${c}"]`); }
    function focusCell(id, r, c, pos) { const el = cellEl(id, r, c); if (el) setCaret(el, pos === 0 ? 0 : vlen(el)); }
    function tableOp(id, op, r, c) {
      const i = idx(id); if (i < 0) return; const b = B()[i]; syncBlock(id); beforeStructural(); const rows = fixRows(b.rows); const C = rows[0].length; let fr = r, fc = c;
      const al = Array.isArray(b.align) ? b.align.slice() : []; while (al.length < C) al.push('left');
      if (op === 'colLeft') al.splice(c, 0, 'left'); else if (op === 'colRight' || op === 'addcol') al.splice(op === 'addcol' ? C : c + 1, 0, 'left'); else if (op === 'delCol' && C > 1) al.splice(c, 1); b.align = al;
      if (op === 'rowAbove') { rows.splice(r, 0, Array(C).fill('')); }
      else if (op === 'rowBelow' || op === 'addrow') { const at = op === 'addrow' ? rows.length : r + 1; rows.splice(at, 0, Array(C).fill('')); fr = at; fc = op === 'addrow' ? 0 : c; }
      else if (op === 'delRow') { if (rows.length === 1) { ed.history.undo.pop(); return; } rows.splice(r, 1); fr = Math.min(r, rows.length - 1); }
      else if (op === 'colLeft') { rows.forEach(x => x.splice(c, 0, '')); }
      else if (op === 'colRight' || op === 'addcol') { const at = op === 'addcol' ? C : c + 1; rows.forEach(x => x.splice(at, 0, '')); fc = at; fr = op === 'addcol' ? 0 : r; }
      else if (op === 'delCol') { if (C === 1) { ed.history.undo.pop(); return; } rows.forEach(x => x.splice(c, 1)); fc = Math.min(c, C - 2); }
      else if (op === 'head') { b.head = !b.head; }
      else if (/^align(Left|Center|Right)$/.test(op) || op === 'alignAll') { const a = (Array.isArray(b.align) ? b.align.slice() : []); while (a.length < C) a.push('left'); if (op === 'alignAll') { const all = a.every(x => x === 'center'); a.fill(all ? 'left' : 'center'); } else a[c] = op.slice(5).toLowerCase(); b.align = a; }
      else if (op === 'delTable') { const pi = visiblePrev(i); removeAt(i); const t = B()[Math.max(0, pi)] || B()[0]; commit(t.id, 'end'); return; }
      b.rows = rows; render(); settle(); emit(); focusCell(id, Math.max(0, fr), Math.max(0, fc));
    }
    function tableMenu(id, anchor) {
      const cur = ed.tblCell && ed.tblCell.id === id ? ed.tblCell : { r: 0, c: 0 }; const b = B()[idx(id)]; if (!b) return;
      const items = [{ type: 'rowAbove', label: 'Insert row above', glyph: '↑' }, { type: 'rowBelow', label: 'Insert row below', glyph: '↓' }, { type: 'colLeft', label: 'Insert column left', glyph: '←' }, { type: 'colRight', label: 'Insert column right', glyph: '→' },
        { type: 'delRow', label: 'Delete this row', glyph: '✕' }, { type: 'delCol', label: 'Delete this column', glyph: '✕' }, { type: 'alignAll', label: (Array.isArray(b.align) && b.align.length && b.align.every(x => x === 'center')) ? 'Align everything left' : 'Centre the whole table', glyph: '≡' }, { type: 'head', label: b.head ? 'Plain first row' : 'Header row', glyph: 'H' }, { type: 'delTable', label: 'Delete table', glyph: '🗑' }];
      openMenuAt('table', b, items.map(x => Object.assign({ desc: '' }, x)), anchor.getBoundingClientRect(), it => tableOp(id, it.type, cur.r, cur.c), `Row ${cur.r + 1}, column ${cur.c + 1}`);
    }
    function tableKey(e, cell, b, i) {
      const id = b.id; const r = +cell.dataset.r, c = +cell.dataset.c; const rows = fixRows(b.rows); const R = rows.length, C = rows[0].length;
      if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); syncBlock(id); let nr = r, nc = c + (e.shiftKey ? -1 : 1); if (nc >= C) { nc = 0; nr++; } if (nc < 0) { nc = C - 1; nr--; } if (nr < 0) return; if (nr >= R) { tableOp(id, 'addrow', r, c); return; } focusCell(id, nr, nc); return; }
      if (e.key === 'Enter' && !(e.metaKey || e.ctrlKey)) { e.preventDefault(); document.execCommand('insertLineBreak'); return; }
      if (e.key === 'Enter') { e.preventDefault(); syncBlock(id); if (r < R - 1) { focusCell(id, r + 1, c); return; } const ni = i + 1; if (ni < B().length) { focusBlock(B()[ni].id, 0); return; } beforeStructural(); const nb = newBlock('p'); insertAfter(i, nb); commit(nb.id, 0); return; }
      if (e.key === 'ArrowUp' && !e.shiftKey && onFirstLine(cell)) { e.preventDefault(); syncBlock(id); if (r > 0) focusCell(id, r - 1, c); else { const p = visiblePrev(i); if (p >= 0) focusBlock(B()[p].id, 'end'); } return; }
      if (e.key === 'ArrowDown' && !e.shiftKey && onLastLine(cell)) { e.preventDefault(); syncBlock(id); if (r < R - 1) focusCell(id, r + 1, c); else { const n = visibleNext(i); if (n >= 0) focusBlock(B()[n].id, 0); else { beforeStructural(); const nb = newBlock('p'); insertAfter(i, nb); commit(nb.id, 0); } } return; }
      if (e.key === 'Escape') { cell.blur(); }
    }
    function refreshTocs() { root.querySelectorAll('.blk-toc').forEach(nav => { nav.innerHTML = '<div class="toc-h">Contents</div>' + tocInner(B()); }); }
    function onFirstLine(el) { const r = caretRect(); if (!r) return true; const er = el.getBoundingClientRect(); const lh = parseFloat(getComputedStyle(el).lineHeight) || 22; return r.top - er.top < lh * 0.8; }
    function onLastLine(el) { const r = caretRect(); if (!r) return true; const er = el.getBoundingClientRect(); const lh = parseFloat(getComputedStyle(el).lineHeight) || 22; return er.bottom - r.bottom < lh * 0.8; }
    root.addEventListener('beforeinput', e => {
      const t = e.inputType;
      if (t === 'historyUndo') { e.preventDefault(); undo(); return; }
      if (t === 'historyRedo') { e.preventDefault(); redo(); return; }
      const el = e.target.closest && e.target.closest('.blk-text'); if (!el) return; const bl = el.closest('.blk'); const id = bl.dataset.id; const i = idx(id); const b = B()[i]; if (!b) return;
      if (t === 'insertParagraph' && b.type !== 'code') { e.preventDefault(); if (ed.menu) { pickMenu(ed.menu.sel); return; } handleEnter(el, b, i); return; }
      if (t === 'deleteContentBackward') { const c = getCaret(el); if (c && c.collapsed && c.start === 0) { if (handleBackspaceStart(el, b, i)) e.preventDefault(); } }
      if (t === 'insertFromPaste' || t === 'insertFromDrop') { /* handled by paste/drop listeners */ }
    });
    root.addEventListener('input', e => {
      const cap = e.target.closest && e.target.closest('.blk-cap');
      if (cap) { const b = B()[idx(cap.closest('.blk').dataset.id)]; if (b) { typed(); b.caption = cap.textContent; cap.classList.toggle('is-empty', !cap.textContent); emit(); } return; }
      const tcell = e.target.closest && e.target.closest('.tbl-cell'); if (tcell) { const tid = tcell.closest('.blk').dataset.id; typed(); syncBlock(tid); emit(); return; }
      const el = e.target.closest && e.target.closest('.blk-text'); if (!el) return; const bl = el.closest('.blk'); const id = bl.dataset.id; const i = idx(id); const b = B()[i]; if (!b) return;
      typed(); syncBlock(id); if (/^h[123]$/.test(b.type)) refreshTocs();
      if (e.inputType === 'insertText' || e.inputType === 'insertCompositionText' || !e.inputType) {
        if (shortcuts(el, b, i)) { updateEmptyDoc(); return; }
        const c = getCaret(el); const txt = el.textContent || '';
        if (e.data === '/' && c && c.collapsed && b.type !== 'code') { const k = c.start - 1; if (txt[k] === '/' && (k === 0 || /\s/.test(txt[k - 1]))) openSlash(el, b, k); }
        else if (ed.slash) updateSlash();
        if (e.data === '`' || e.data === '*' || e.data === '~') inlineMarks(el, b);
        else if (e.data && /[->=]$/.test(e.data)) autoReplace(el, b);
      } else if (ed.slash) updateSlash();
      updateEmptyDoc(); emit();
    });
    root.addEventListener('click', e => {
      if (ed.multi) return; // the click that ends a drag-selection
      const tl = e.target.closest('[data-toc]'); if (tl) { e.preventDefault(); jumpTo(root, tl.dataset.toc); return; }
      const tbtn = e.target.closest('[data-tbl]'); if (tbtn) { e.preventDefault(); const id = tbtn.closest('.blk').dataset.id; const cur = ed.tblCell && ed.tblCell.id === id ? ed.tblCell : { r: 0, c: 0 }; if (tbtn.dataset.tbl === 'menu') { syncBlock(id); tableMenu(id, tbtn); } else tableOp(id, tbtn.dataset.tbl, cur.r, cur.c); return; }
      const chk = e.target.closest('.blk-check'); if (chk) { setTodo(chk.closest('.blk').dataset.id, chk.checked); return; }
      const tog = e.target.closest('.blk-tog'); if (tog) { e.preventDefault(); const id = tog.closest('.blk').dataset.id; const b = B()[idx(id)]; syncFocused(); beforeStructural(); b.open = !b.open; commit(null); const t = textEl(id); if (t) setCaret(t, vlen(t)); return; }
      const plus = e.target.closest('.blk-plus'); if (plus) { e.preventDefault(); const id = plus.closest('.blk').dataset.id; const i = idx(id); syncFocused(); beforeStructural(); const b = B()[i]; let target = b; const empty = TYPES[b.type].text && b.type === 'p' && !textOf(b.html); if (!empty) { target = newBlock('p', { indent: b.indent }); B().splice(subtreeEnd(i), 0, target); render(); } else ed.history.undo.pop(); const t = textEl(target.id); if (t) { t.focus(); document.execCommand('insertText', false, '/'); } return; }
      const grip = e.target.closest('.blk-grip'); if (grip) { e.preventDefault(); syncFocused(); blockMenu(grip.closest('.blk').dataset.id, grip); return; }
      const a = e.target.closest('.blk-text a'); if (a) { e.preventDefault(); const sel = window.getSelection(); if (sel && !sel.isCollapsed && a.contains(sel.anchorNode)) return; if (e.altKey) linkPopover(a); else window.open(a.href, '_blank', 'noopener'); return; }
      const fig = e.target.closest('.blk-fig, .blk-hr'); if (fig && !e.target.closest('.blk-cap')) { const id = fig.closest('.blk').dataset.id; selectBlock(id); fig.focus({ preventScroll: true }); return; }
      const bm = e.target.closest('.blk-bm'); if (bm) { e.preventDefault(); if (e.metaKey || e.ctrlKey || isTouch()) window.open(bm.href, '_blank', 'noopener'); else { selectBlock(bm.closest('.blk').dataset.id); openMenuAt('linkpop', null, [{ type: 'open', label: 'Open link', desc: bm.href, glyph: '↗' }, { type: 'edit', label: 'Change link', glyph: '✎' }], bm.getBoundingClientRect(), it => { if (it.type === 'open') window.open(bm.href, '_blank', 'noopener'); else blockAction(bm.closest('.blk').dataset.id, 'editlink'); }, ''); } return; }
      if (e.target === root || e.target.classList.contains('be-tail')) { const last = B()[B().length - 1]; if (last.type === 'p' && !textOf(last.html)) focusBlock(last.id, 0); else { syncFocused(); beforeStructural(); const nb = newBlock('p'); B().push(nb); commit(nb.id, 0); } }
    });
    root.addEventListener('mousedown', e => { if (e.target.closest('.blk-tog, .blk-plus, .blk-grip, [data-tbl]')) e.preventDefault(); });
    root.addEventListener('focusin', e => { const fc = e.target.closest && e.target.closest('.tbl-cell'); if (fc) ed.tblCell = { id: fc.closest('.blk').dataset.id, r: +fc.dataset.r, c: +fc.dataset.c }; if (!e.target.closest('.blk-fig, .blk-hr, .blk-bm, .blk-toc')) selectBlock(null); ed.lastFocus = e.target.closest('.blk') ? e.target.closest('.blk').dataset.id : ed.lastFocus; if (ed.mobileBar) ed.mobileBar.show(); });
    root.addEventListener('focusout', e => { const bl = e.target.closest && e.target.closest('.blk'); if (bl) syncBlock(bl.dataset.id); setTimeout(() => { if (!root.contains(document.activeElement) && !(ed.menu && ed.menu.el.contains(document.activeElement))) { if (ed.mobileBar) ed.mobileBar.hide(); } }, 120); });
    root.addEventListener('paste', async e => {
      const pc = e.target.closest && e.target.closest('.tbl-cell');
      if (pc && !ed.multi) { const cd = e.clipboardData; if (!cd) return; e.preventDefault(); const text = (cd.getData('text/plain') || '').replace(/\r/g, ''); const id = pc.closest('.blk').dataset.id; const b = B()[idx(id)];
        if (/\t|\n/.test(text.trim())) { syncBlock(id); beforeStructural(); const grid = text.replace(/\n$/, '').split('\n').map(l => l.split('\t')); const rows = fixRows(b.rows); const r0 = +pc.dataset.r, c0 = +pc.dataset.c; grid.forEach((line, dr) => line.forEach((v, dc) => { while (rows.length <= r0 + dr) rows.push(Array(rows[0].length).fill('')); if (c0 + dc >= rows[0].length) rows.forEach(x => { while (x.length <= c0 + dc) x.push(''); }); rows[r0 + dr][c0 + dc] = linkify(escH(v.trim())); })); b.rows = rows; render(); settle(); emit(); focusCell(id, r0, c0); return; }
        document.execCommand('insertText', false, text); return; }
      const el = e.target.closest && e.target.closest('.blk-text'); if (!el) return; const bl = el.closest('.blk'); const id = bl.dataset.id; const i = idx(id); const b = B()[i]; if (!b) return;
      const cd = e.clipboardData; if (!cd) return;
      const raw = cd.getData('text/x-lifehub-blocks'); let copied = null; if (raw) try { copied = JSON.parse(raw).map(x => Object.assign({}, x, { id: bid() })); } catch (x) {}
      if (ed.multi || (copied && copied.length)) {
        const txt = cd.getData('text/plain') || ''; const incoming = copied && copied.length ? copied : fromText(txt).blocks; if (!incoming.length) return; e.preventDefault(); syncFocused(); beforeStructural();
        let at;
        if (ed.multi) { const ids = multiIds(); at = idx(ids[0]); for (let k = ids.length - 1; k >= 0; k--) B().splice(idx(ids[k]), 1); ed.multi = null; }
        else { at = i + 1; if (b.type === 'p' && !textOf(sanitize(el.innerHTML)).trim()) { B().splice(i, 1); at = i; } }
        B().splice(at, 0, ...incoming); if (!B().length) B().push(newBlock('p'));
        const lastB = incoming[incoming.length - 1]; commit(lastB.id, 'end'); return;
      }
      const files = Array.from(cd.files || []).filter(f => /^image\//.test(f.type));
      if (files.length) { e.preventDefault(); beforeStructural(); syncBlock(id); for (const f of files) await addImageFile(f, idx(id), false); return; }
      const text = cd.getData('text/plain'); if (text == null) return; e.preventDefault();
      { const lines = text.replace(/\r/g, '').replace(/\n$/, '').split('\n'); if (b.type !== 'code' && lines.length > 1 && lines.every(l => l.includes('\t')) && new Set(lines.map(l => l.split('\t').length)).size === 1) { beforeStructural(); syncBlock(id); const nb = newBlock('table', { rows: lines.map(l => l.split('\t').map(v => linkify(escH(v.trim())))), head: true }); const empty = b.type === 'p' && !textOf(b.html).trim(); if (empty) { nb.id = b.id; B()[i] = nb; } else insertAfter(i, nb); commit(nb.id, 'end'); return; } }
      if (b.type !== 'code' && !/\n/.test(text.trim())) {
        const one = text.trim(); const sel = window.getSelection(); const href = /^\S+$/.test(one) ? safeHref(one) : '';
        if (href && sel && !sel.isCollapsed) { beforeStructural(); document.execCommand('createLink', false, href); syncBlock(id); emit(); return; } // paste a link over selected words
        if (/(https?:\/\/|www\.)/i.test(one)) { document.execCommand('insertHTML', false, linkify(escH(text.replace(/\n/g, ' '))) + (href ? '&nbsp;' : '')); return; }
      }
      if (b.type === 'code' || !/\n/.test(text.trim())) { document.execCommand('insertText', false, b.type === 'code' ? text : text.replace(/\n/g, ' ')); return; }
      beforeStructural(); syncBlock(id);
      const c = getCaret(el) || { start: vlen(el) }; const r = rangeFor(el, c.start, vlen(el)); const tmp = document.createElement('div'); tmp.appendChild(r.extractContents()); const tail = sanitize(tmp.innerHTML);
      const parsed = fromText(text).blocks.map(x => x.html ? Object.assign(x, { html: linkify(x.html) }) : x); b.html = sanitize(el.innerHTML); const wasEmpty = !textOf(b.html).trim();
      const first = parsed[0]; let rest = parsed.slice(1);
      if (first && TYPES[first.type].text && first.type !== 'code') { if (wasEmpty && b.type === 'p') { b.type = first.type; b.html = first.html || ''; if (first.type === 'todo') b.checked = !!first.checked; if (first.indent) b.indent = Math.min(MAX_INDENT, b.indent + first.indent); } else b.html = sanitize((b.html || '') + (first.html || '')); } else if (first) rest = parsed;
      rest.forEach(x => { x.indent = Math.min(MAX_INDENT, (x.indent || 0) + (TYPES[x.type].list ? b.indent : 0)); });
      B().splice(i + 1, 0, ...rest);
      const lastB = rest.length ? rest[rest.length - 1] : b; let pos;
      if (lastB.type === 'code') { pos = (lastB.text || '').length; lastB.text = (lastB.text || '') + textOf(tail); }
      else if (TYPES[lastB.type].text) { pos = textOf(lastB.html).length; lastB.html = sanitize((lastB.html || '') + tail); }
      else if (tail) { const nb = newBlock('p', { html: tail }); B().splice(idx(lastB.id) + 1, 0, nb); commit(nb.id, 0); return; }
      commit(lastB.id, pos);
    });
    // drag & drop (blocks via grip; image files from the desktop)
    let drag = null; const dropLine = document.createElement('div'); dropLine.className = 'be-drop'; dropLine.hidden = true;
    root.addEventListener('dragstart', e => { const g = e.target.closest && e.target.closest('.blk-grip'); if (!g) return; const bl = g.closest('.blk'); syncFocused(); drag = { id: bl.dataset.id }; bl.classList.add('dragging'); try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); e.dataTransfer.setDragImage(bl, 10, 10); } catch (x) {} });
    root.addEventListener('dragend', () => { root.querySelectorAll('.dragging').forEach(x => x.classList.remove('dragging')); dropLine.hidden = true; drag = null; });
    root.addEventListener('dragover', e => {
      const files = e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files'); if (!drag && !files) return;
      e.preventDefault(); const bl = e.target.closest('.blk') || root.querySelector('.blk:last-of-type'); if (!bl) return; const r = bl.getBoundingClientRect(); const after = e.clientY > r.top + r.height / 2;
      if (!dropLine.isConnected) document.body.appendChild(dropLine); dropLine.hidden = false; const rr = root.getBoundingClientRect();
      dropLine.style.left = (rr.left + window.scrollX + 24) + 'px'; dropLine.style.width = Math.max(40, rr.width - 24) + 'px'; dropLine.style.top = ((after ? r.bottom : r.top) + window.scrollY - 1) + 'px';
      ed.dropAt = { id: bl.dataset.id, after };
    });
    root.addEventListener('dragleave', e => { if (!root.contains(e.relatedTarget)) dropLine.hidden = true; });
    root.addEventListener('drop', async e => {
      dropLine.hidden = true; const at = ed.dropAt; ed.dropAt = null; if (!at) return; e.preventDefault();
      const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []).filter(f => /^image\//.test(f.type));
      if (files.length) { beforeStructural(); let i = idx(at.id); if (!at.after) i = i - 1; for (const f of files) { await addImageFile(f, Math.max(-1, i), false); i++; } return; }
      if (!drag) return; const from = idx(drag.id); let to = idx(at.id); if (from < 0 || to < 0) return;
      const end = subtreeEnd(from); if (to >= from && to < end) return; // into own subtree
      beforeStructural(); const tgtEnd = at.after ? subtreeEnd(to) : to; const moved = moveSubtree(from, tgtEnd); commit(B()[moved].id, 'end');
    });
    function setTodo(id, val) { const i = idx(id); const b = B()[i]; if (!b) return; syncFocused(); beforeStructural(); b.checked = !!val; const el = blockEl(id); if (el) el.classList.toggle('checked', b.checked); settle(); emit(); }
    function toggleTodo(id) { const i = idx(id); const b = B()[i]; if (!b) return; syncFocused(); beforeStructural(); b.checked = !b.checked; const el = blockEl(id); if (el) { el.classList.toggle('checked', b.checked); const cb = el.querySelector('.blk-check'); if (cb) cb.checked = b.checked; } settle(); emit(); }
    const onSel = () => { if (ed.destroyed) return; if (ed.multi) { hideToolbar(); return; } const sel = window.getSelection(); if (sel && sel.rangeCount && !sel.isCollapsed && root.contains(sel.anchorNode)) showToolbar(); else if (!(tb && tb.contains(document.activeElement))) hideToolbar(); };
    document.addEventListener('selectionchange', onSel);
    const onScroll = () => { if (ed.menu && ed.slash) placeMenu(caretRect()); };
    window.addEventListener('scroll', onScroll, true);
    const onDocDown = e => { if (ed.menu && !ed.menu.el.contains(e.target)) closeMenu(); if (ed.multi && !root.contains(e.target)) clearMulti(); };
    document.addEventListener('pointerdown', onDocDown, true);

    /* mobile toolbar (touch screens): blocks, turn into, indent, move, done */
    if (opts.mobileBar !== false && isTouch()) {
      const bar = document.createElement('div'); bar.className = 'be-mbar'; bar.hidden = true; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Block tools');
      bar.innerHTML = `<button type="button" data-m="add" aria-label="Insert a block"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>Block</span></button><button type="button" data-m="turn" aria-label="Turn into"><span class="g">Aa</span><span>Turn into</span></button><button type="button" data-m="todo" aria-label="To-do"><svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 12l3 3 5-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button><button type="button" data-m="outdent" aria-label="Move left">⇤</button><button type="button" data-m="indent" aria-label="Move right">⇥</button><button type="button" data-m="up" aria-label="Move block up">↑</button><button type="button" data-m="down" aria-label="Move block down">↓</button><button type="button" data-m="done" class="done" aria-label="Done">Done</button>`;
      document.body.appendChild(bar);
      const place = () => { const vv = window.visualViewport; if (!vv) { bar.style.bottom = '0px'; return; } const top = vv.offsetTop + vv.height - bar.offsetHeight; bar.style.top = Math.max(0, top) + 'px'; bar.style.left = vv.offsetLeft + 'px'; bar.style.width = vv.width + 'px'; };
      const vvH = () => place(); if (window.visualViewport) { window.visualViewport.addEventListener('resize', vvH); window.visualViewport.addEventListener('scroll', vvH); }
      bar.addEventListener('pointerdown', e => e.preventDefault());
      bar.addEventListener('click', e => {
        const b = e.target.closest('[data-m]'); if (!b) return; const id = ed.lastFocus; const i = idx(id); if (i < 0) return; const m = b.dataset.m;
        if (m === 'done') { syncFocused(); if (document.activeElement) document.activeElement.blur(); bar.hidden = true; return; }
        if (m === 'add') { syncFocused(); openMenuAt('slash', B()[i], slashItems(''), (blockEl(id) || root).getBoundingClientRect(), it => { beforeStructural(); insertType(idx(id), it.type); }, 'Insert a block'); return; }
        if (m === 'turn') return blockAction(id, 'turn');
        if (m === 'todo') { syncFocused(); beforeStructural(); setType(i, B()[i].type === 'todo' ? 'p' : 'todo'); commit(id, 'end'); return; }
        blockAction(id, m);
      });
      ed.mobileBar = { el: bar, show() { bar.hidden = false; place(); document.body.classList.add('be-mbar-on'); }, hide() { bar.hidden = true; document.body.classList.remove('be-mbar-on'); }, destroy() { if (window.visualViewport) { window.visualViewport.removeEventListener('resize', vvH); window.visualViewport.removeEventListener('scroll', vvH); } bar.remove(); document.body.classList.remove('be-mbar-on'); } };
    }

    /* ---------- selecting across blocks (drag, shift-click, Cmd/Ctrl+A) ---------- */
    function visibleIds() { return Array.from(root.querySelectorAll('.blk:not(.hidden-child)')).map(x => x.dataset.id); }
    function multiIds() { const m = ed.multi; if (!m) return []; let a = idx(m.a), h = idx(m.h); if (a < 0 || h < 0) return []; if (a > h) [a, h] = [h, a]; return B().slice(a, subtreeEnd(h)).map(x => x.id); }
    function paintMulti() { root.querySelectorAll('.blk.msel').forEach(x => x.classList.remove('msel')); root.classList.toggle('multi', !!ed.multi); if (!ed.multi) return; multiIds().forEach(id => { const el = blockEl(id); if (el) el.classList.add('msel'); }); }
    function setMulti(a, h) {
      if (!ed.multi) syncFocused(); ed.multi = { a, h }; paintMulti(); hideToolbar(); closeMenu();
      // keep keyboard focus (and a real selection) inside the editor so copy/cut/typing still reach it
      const head = textEl(h) || textEl(a); if (head && document.activeElement !== head && !ed.drag) { try { head.focus({ preventScroll: true }); } catch (x) {} }
      const fe = document.activeElement && document.activeElement.closest && document.activeElement.closest('.blk-text');
      if (fe && root.contains(fe) && !ed.drag) { const sel = window.getSelection(); const r = document.createRange(); r.selectNodeContents(fe); sel.removeAllRanges(); sel.addRange(r); }
    }
    function clearMulti() { if (!ed.multi) return; ed.multi = null; paintMulti(); }
    function blockAtY(y) { const els = Array.from(root.querySelectorAll('.blk:not(.hidden-child)')); if (!els.length) return null; for (const el of els) { const r = el.getBoundingClientRect(); if (y <= r.bottom) return el.dataset.id; } return els[els.length - 1].dataset.id; }
    function mdOf(list) {
      const out = []; const num = {};
      list.forEach(b => { const ind = b.indent || 0; const pad = '  '.repeat(ind); if (b.type !== 'ol') num[ind] = 0; Object.keys(num).forEach(k => { if (+k > ind && b.type !== 'ol') num[k] = 0; });
        const t = b.type === 'code' ? (b.text || '') : b.type === 'link' ? (b.title ? `${b.title} (${b.url})` : b.url || '') : b.type === 'image' ? (b.caption || '') : textOf(b.html).replace(/\n/g, ' ');
        if (b.type === 'code') { out.push('```', t, '```'); return; }
        if (b.type === 'divider') { out.push('---'); return; }
        if (b.type === 'toc') return;
        if (b.type === 'table') { const rows = fixRows(b.rows).map(r => '| ' + r.map(c => textOf(c).replace(/\|/g, '/').replace(/\n/g, ' ').trim()).join(' | ') + ' |'); if (rows.length) rows.splice(1, 0, '|' + rows[0].split('|').slice(1, -1).map(() => ' --- ').join('|') + '|'); out.push(...rows); return; }
        const pre = { h1: '# ', h2: '## ', h3: '### ', ul: '- ', quote: '> ' }[b.type] || (b.type === 'todo' ? (b.checked ? '[x] ' : '[ ] ') : b.type === 'ol' ? `${num[ind] = (num[ind] || 0) + 1}. ` : '');
        out.push((/^h\d$|quote/.test(b.type) ? '' : pad) + pre + t); });
      return out.join('\n');
    }
    function deleteMulti(typed) {
      const ids = multiIds(); if (!ids.length) return; syncFocused(); beforeStructural(); const at = idx(ids[0]);
      for (let k = ids.length - 1; k >= 0; k--) B().splice(idx(ids[k]), 1); ed.multi = null;
      if (typed != null || !B().length) { const nb = newBlock('p', { html: typed != null ? escH(typed) : '' }); B().splice(at, 0, nb); commit(nb.id, typed != null ? typed.length : 0); return; }
      const prev = B()[Math.max(0, at - 1)]; commit(prev.id, at > 0 ? 'end' : 0);
    }
    function indentMulti(out) {
      const ids = multiIds(); syncFocused(); beforeStructural();
      ids.forEach(id => { const i = idx(id); const b = B()[i]; if (out) { if (b.indent > 0) b.indent--; } else if (i > 0 && b.indent < Math.min(MAX_INDENT, B()[i - 1].indent + 1)) b.indent++; });
      ed.keepMulti = true; render(); ed.keepMulti = false; settle(); emit(); const m = ed.multi; ed.multi = null; setMulti(m.a, m.h);
    }
    /* typing a web address then a space turns it into a link */
    function autoLinkBeforeCaret() {
      const sel = window.getSelection(); if (!sel || !sel.isCollapsed || !sel.rangeCount) return false; const node = sel.anchorNode; if (!node || node.nodeType !== 3) return false;
      const host = node.parentElement && node.parentElement.closest('.blk-text'); if (!host || !root.contains(host) || host.closest('.blk-code') || node.parentElement.closest('a')) return false;
      const before = node.data.slice(0, sel.anchorOffset); const m = before.match(/(?:^|\s)((?:https?:\/\/|www\.)[^\s]+)$/i); if (!m) return false;
      const url = m[1].replace(/[.,;:!?)\]']+$/, ''); const href = safeHref(url); if (!href) return false; const start = before.length - m[1].length;
      const a = document.createElement('a'); a.href = href; a.textContent = url; const r = document.createRange(); r.setStart(node, start); r.setEnd(node, start + url.length); r.deleteContents(); r.insertNode(a);
      const sp = document.createTextNode('\u00a0'); a.after(sp); const c = document.createRange(); c.setStart(sp, 1); c.collapse(true); sel.removeAllRanges(); sel.addRange(c);
      const bl = host.closest('.blk'); if (bl) { syncBlock(bl.dataset.id); emit(); } return true;
    }
    root.addEventListener('keydown', e => {
      if (e.isComposing || e.keyCode === 229) return; const mod = e.metaKey || e.ctrlKey; const k = e.key;
      if (mod && !e.altKey && !e.shiftKey && k.toLowerCase() === 'a') {
        const bl = e.target.closest && e.target.closest('.blk'); const b = bl && B()[idx(bl.dataset.id)];
        const inCell = e.target.closest && e.target.closest('.tbl-cell'); if (!ed.multi && inCell) { const c = getCaret(inCell); if (!(c && c.start === 0 && c.end >= vlen(inCell))) { e.preventDefault(); e.stopPropagation(); setCaret(inCell, 0, vlen(inCell)); return; } }
        if (!ed.multi && b && b.type === 'code') { const el = bl.querySelector('.blk-text'); const c = el && getCaret(el); if (!(c && c.start === 0 && c.end >= vlen(el))) return; }
        e.preventDefault(); e.stopPropagation(); const vis = visibleIds(); if (vis.length) setMulti(vis[0], vis[vis.length - 1]); return;
      }
      if (!ed.multi && k === ' ' && !mod && !e.altKey && autoLinkBeforeCaret()) { e.preventDefault(); e.stopPropagation(); return; }
      if (!ed.multi) return;
      if (mod && ['c', 'x', 'v'].includes(k.toLowerCase())) return;
      if (mod && ['z', 'y'].includes(k.toLowerCase())) { clearMulti(); return; }
      e.stopPropagation();
      if (['Shift', 'Meta', 'Control', 'Alt', 'CapsLock'].includes(k)) return;
      e.preventDefault();
      if (k === 'Escape') { clearMulti(); return; }
      if (k === 'Backspace' || k === 'Delete') { deleteMulti(); return; }
      if (k === 'Tab') { indentMulti(e.shiftKey); return; }
      if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight') {
        const up = k === 'ArrowUp' || k === 'ArrowLeft';
        if (e.shiftKey && (k === 'ArrowUp' || k === 'ArrowDown')) { const vis = visibleIds(); const hi = vis.indexOf(ed.multi.h); const n = Math.max(0, Math.min(vis.length - 1, hi + (up ? -1 : 1))); setMulti(ed.multi.a, vis[n]); return; }
        const ids = multiIds(); const target = up ? ids[0] : ids[ids.length - 1]; clearMulti(); focusBlock(target, up ? 0 : 'end'); return;
      }
      if (!mod && k.length === 1) { deleteMulti(k); return; }
    }, true);
    root.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.pointerType === 'touch') return; const bl = e.target.closest('.blk'); if (!bl || e.target.closest('.blk-gutter, .blk-mk, input, button')) { if (!e.target.closest('.blk-gutter')) clearMulti(); return; }
      if (e.shiftKey) { const from = ed.multi ? ed.multi.a : ed.lastFocus; if (from && from !== bl.dataset.id && idx(from) >= 0) { e.preventDefault(); setMulti(from, bl.dataset.id); return; } }
      clearMulti(); if (e.target.closest('.blk-text')) ed.drag = { anchor: bl.dataset.id };
    });
    const onSelMove = e => { const d = ed.drag; if (!d || ed.destroyed) return; if (!(e.buttons & 1)) { ed.drag = null; return; } const id = blockAtY(e.clientY); if (!id) return; if (id !== d.anchor) { if (!ed.multi || ed.multi.h !== id) setMulti(d.anchor, id); } else if (ed.multi) clearMulti(); };
    const onSelUp = () => { if (!ed.drag) return; ed.drag = null; if (ed.multi) { const m = ed.multi; setMulti(m.a, m.h); } };
    const onClip = e => {
      if (!ed.multi || ed.destroyed || !root.isConnected) return; const list = multiIds().map(id => B()[idx(id)]).filter(Boolean); if (!list.length) return;
      e.preventDefault(); try { e.clipboardData.setData('text/plain', mdOf(list)); e.clipboardData.setData('text/x-lifehub-blocks', JSON.stringify(list)); } catch (x) {}
      if (e.type === 'cut') deleteMulti(); else toast && typeof toast === 'function' && toast(`Copied ${list.length} block${list.length === 1 ? '' : 's'}`);
    };
    document.addEventListener('pointermove', onSelMove); document.addEventListener('pointerup', onSelUp); document.addEventListener('copy', onClip); document.addEventListener('cut', onClip);

    render();
    if (opts.autofocus) setTimeout(() => focusBlock(B()[B().length - 1].id, 'end'), 30);

    return {
      get doc() { syncFocused(); return ed.doc; },
      getDoc() { syncFocused(); return JSON.parse(JSON.stringify(ed.doc)); },
      setDoc(doc) { ed.doc = normalize(doc); render(); ed.history = { undo: [], redo: [], last: snap(), burst: false, timer: null }; },
      setFont(f) { ed.font = f; root.dataset.font = f; },
      focus(pos) { const bl = B(); focusBlock(bl[pos === 'start' ? 0 : bl.length - 1].id, pos === 'start' ? 0 : 'end'); },
      focusStart() { const first = B()[0]; if (first) focusBlock(first.id, 0); },
      text() { syncFocused(); return toText(ed.doc); },
      undo, redo,
      el: root,
      destroy() { ed.destroyed = true; closeMenu(); document.removeEventListener('pointermove', onSelMove); document.removeEventListener('pointerup', onSelUp); document.removeEventListener('copy', onClip); document.removeEventListener('cut', onClip); document.removeEventListener('selectionchange', onSel); window.removeEventListener('scroll', onScroll, true); document.removeEventListener('pointerdown', onDocDown, true); if (tb) tb.remove(); dropLine.remove(); if (ed.mobileBar) ed.mobileBar.destroy(); },
    };
  }

  if (typeof document !== 'undefined') document.addEventListener('click', e => { const tl = e.target.closest && e.target.closest('.be-static [data-toc]'); if (tl) { e.preventDefault(); e.stopPropagation(); jumpTo(tl.closest('.be-static'), tl.dataset.toc); return; } const a = e.target.closest && e.target.closest('.be-static a[href]'); if (a) { e.preventDefault(); e.stopPropagation(); window.open(a.href, '_blank', 'noopener'); } }, true);
  return { linkify, TYPES, FONTS, mount, normalize, fromText, toText, wordCount, isEmpty, hasContent, todos, template, renderStatic, sanitize, textOf };
})();

