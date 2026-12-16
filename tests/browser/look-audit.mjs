// Shared by look.test.mjs and shots.mjs: opens the app in one theme and size, and measures what is on screen.
import { PAGES, setUp } from './helpers.mjs';

/** Life Hub is measured in both its light and its dark version. */
/** Life Hub is measured in light and dark, plain and with strong picked colours and full grain ("-tint"). */
export const THEMES = ['locked', 'lifehub-light', 'lifehub-dark', 'lifehub-light-tint', 'lifehub-dark-tint'];
export const VIVID = { pts: [[200, 1], [330, 0.9], [45, 1]], grain: 1 };
export const WIDTHS = [390, 1280];
const HEIGHT = { 390: 844, 1280: 900 };

/** A fresh profile with the app's own example data, plus one project whose colour a person picked. */
export async function openApp(browser, url, { theme, width, scheme = 'light' }) {
  const ctx = await browser.newContext({ viewport: { width, height: HEIGHT[width] }, colorScheme: scheme, timezoneId: 'America/Edmonton', locale: 'en-CA',
    serviceWorkers: 'block', reducedMotion: 'reduce', hasTouch: width < 700, isMobile: width < 700 });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  await page.route((u) => !u.href.startsWith(url) && u.protocol !== 'data:' && u.protocol !== 'blob:', (r) => r.abort());
  await page.clock.setFixedTime(new Date('2026-12-12T15:00:00-07:00'));
  // No server behind these tests: someone is signed in, and their account is empty and accepts everything.
  await page.route('**/api/**', (r) => {
    const q = r.request(); const { pathname } = new URL(q.url());
    if (pathname === '/api/usage') return r.fulfill({ json: { fileBytes: 734003200 } });
    if (pathname !== '/api/records') return r.fulfill({ status: 204 });
    if (q.method() === 'GET') return r.fulfill({ json: { records: [], unreadable: [], cursor: 'end', more: false } });
    return r.fulfill({ json: { saved: q.postDataJSON().records.map(({ col, id, updatedAt }) => ({ col, id, updatedAt })), rejected: [] } });
  });
  await page.addInitScript(() => localStorage.setItem('station.session', JSON.stringify({ userId: 'look', email: 'someone@station.test', access: 'a', refresh: 'r', exp: 9e15 })));
  if (theme) await page.addInitScript(([[t, m, tint], vivid]) => { localStorage.setItem('station.theme', t); if (m) localStorage.setItem('station.mode', m); if (tint) localStorage.setItem('station.colors', JSON.stringify(vivid)); }, [theme.split('-'), VIVID]);
  await page.goto(url);
  await setUp(page, { addons: ['hard75', 'islam', 'gymRotation'] }); // every screen gets checked
  await page.evaluate(() => {
    const t = D.today(); const ws = D.weekStart(t);
    Store.put('projects', { id: 'look-picked', name: 'Balcony garden', area: 'hobbies', status: 'Active', color: 1 });
    Store.put('tasks', { id: 'look-done', title: 'Call the bank', area: 'finance', status: 'Done', plannedDate: t, completedAt: Date.now(), priority: 'High', projectId: 'look-picked' });
    Store.put('tasks', { id: 'look-late', title: 'Send the form back', area: 'personal', status: 'Next', plannedDate: D.add(t, -2), dueDate: D.add(t, -1), priority: 'High', projectId: 'look-picked' });
    Store.put('tasks', { id: 'look-timed', title: 'Pack the bag', area: 'gym', status: 'Next', plannedDate: t, startTime: '16:30', priority: 'Medium', projectId: 'look-picked' });
    Store.put('events', { id: 'look-event', title: 'Dinner', area: 'food', type: 'Social', date: t, startTime: '18:00', endTime: '19:30' });
    Store.put('events', { id: 'look-allday', title: 'Market day', area: 'food', type: 'Social', date: D.add(ws, 2), allDay: true });
    [['Groceries', 212], ['Rent', 900], ['Transport', 74], ['Dining out', 61], ['Phone', 45], ['Books', 30], ['Gifts', 20]].forEach(([category, amount], i) => Store.put('transactions', { id: 'look-tx-' + i, type: 'Expense', category, amount, date: t, description: category }));
    Store.put('transactions', { id: 'look-tx-in', type: 'Income', category: 'Salary', amount: 2100, date: t, description: 'Pay' });
    const hs = Habits.all();
    for (let k = 1; k < 20; k++) { const d = D.add(t, -k); const habits = {}; hs.forEach((h, i) => { if ((i + k) % 4) habits[h.id] = (i * k) % 5 === 0 ? 'missed' : 'done'; }); Store.put('days', Object.assign({}, Habits.day(d), { habits, mood: 1 + k % 5, energy: 1 + (k * 2) % 5 })); }
    const day = Habits.day(t); Store.put('days', Object.assign({}, day, { habits: { [hs[0].id]: 'done', [hs[1].id]: 'missed' }, mood: 4, energy: 3 }));
    [['Read the draft', 'research', 9, 0, 95], ['Walk', 'gym', 11, 0, 25], ['Budget', 'finance', 11, 30, 50], ['Cook', 'food', 12, 30, 70], ['Letters', 'personal', 8, 0, 45], ['Sketch', 'hobbies', 13, 50, 35], ['Notes', 'writing', 7, 0, 20]].forEach(([description, area, h, m, min], i) => {
      for (let k = 0; k < 3; k++) { const startMs = TT.ms(D.add(t, -k), `${pad(h)}:${pad(m)}`); Store.put('timeEntries', { id: `look-time-${i}-${k}`, description, area, startMs, endMs: startMs + (min + k * 5) * 6e4 }); }
    });
    [['Plan.pdf', ''], ['Budget.xlsx', ''], ['Photo.jpg', ''], ['Shared folder', 'https://example.com/a']].forEach(([name, url], i) => Store.put('files', { id: 'look-file-' + i, name, url, type: '', size: url ? 0 : 20480 * (i + 1), ownerCol: 'projects', ownerId: 'look-picked', status: url ? 'link' : 'local' }));
    Store.patch('projects', 'look-picked', { links: [{ id: 'l1', title: 'Seed list', url: 'https://example.com' }], outcome: 'Something green by May' });
    Store.put('budgets', { id: Fin.budgetId(D.monthKey(t), 'Groceries'), month: D.monthKey(t), category: 'Groceries', planned: 150 });
    Store.put('experiments', { id: 'look-exp', name: 'exp-002', status: 'Running', date: t, cohort: 'cohort-name-v2', split: 'holdout', preproc: 'preproc v1' });
    Store.put('goals', { id: 'look-goal', title: 'Walk more', area: 'gym', horizon: 'This month', status: 'Paused' });
    Store.patch('hobbies', 'seed-hobby-photography', { skills: [{ id: 's0', name: 'Manual exposure', stage: 0 }, { id: 's1', name: 'Night shots', stage: 1 }, { id: 's2', name: 'Framing', stage: 2 }], tries: [{ id: 't0', text: 'Film camera' }, { id: 't1', text: 'Macro', done: true, doneAt: t }], buys: [{ id: 'b0', text: 'Tripod', price: 80 }] });
    const plan = Gym.plan(); plan.days[0].exercises = [{ id: 'look-x', name: 'Squat', sets: 3, repMin: 5, repMax: 8, inc: 2.5, start: 60 }, { id: 'look-y', name: 'Row', sets: 3, repMin: 8, repMax: 12, inc: 2.5, start: null }]; Gym.savePlan(plan, true);
    Store.put('hobbyLogs', { id: 'look-hlog', hobbyId: 'seed-hobby-photography', date: t, note: 'Shot the river', minutes: 40 });
    bump();
  });
  await page.waitForTimeout(80);
  return page;
}

export async function go(page, id) {
  await page.setViewportSize({ width: page.viewportSize().width, height: HEIGHT[page.viewportSize().width] });
  await page.evaluate((p) => { App.go(p); window.scrollTo(0, 0); }, id);
  await page.waitForTimeout(120);
}

/** Makes the window as tall as the page, so nothing is hidden below the fold or under the bottom bar. */
export async function unfold(page) {
  const { width, height } = page.viewportSize();
  const full = await page.evaluate(() => document.documentElement.scrollHeight);
  if (full > height) { await page.setViewportSize({ width, height: Math.min(full, 12000) }); await page.waitForTimeout(80); }
}

export const overflow = (page) => page.evaluate(() => {
  const w = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth <= w) return [];
  const out = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > w + 1).slice(0, 5).map((e) => `${e.tagName.toLowerCase()}.${e.getAttribute('class') || ''}`);
  return [`page is ${document.documentElement.scrollWidth}px wide in a ${w}px window: ${out.join(', ')}`];
});

/** Helpers that run inside the page. */
const inPage = () => {
  if (window.__look) return;
  const parse = (s) => {
    if (!s || s === 'none' || s === 'transparent') return null;
    let m = s.match(/^rgba?\(([^)]+)\)/);
    if (m) { const n = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [n[0], n[1], n[2], n[3] ?? 1]; }
    m = s.match(/^color\(srgb ([^)]+)\)/);
    if (m) { const n = m[1].split(/[\s/]+/).filter(Boolean).map(Number); return [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1]; }
    throw new Error('Unknown colour format: ' + s);
  };
  const all = (s) => (String(s).match(/rgba?\([^)]+\)|color\(srgb [^)]+\)/g) || []).map(parse);
  const name = (el) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.getAttribute('class') ? '.' + el.getAttribute('class').trim().split(/\s+/).join('.') : ''}`;
  const path = (el) => `${el.parentElement ? name(el.parentElement) + ' > ' : ''}${name(el)}`;
  const opacity = (el) => { let o = 1; for (let e = el; e; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity); return o; };
  /** The part of a box that its scrolling or clipping parents let through. */
  const clip = (el, r) => {
    let { left, top, right, bottom } = r;
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e); if (s.position === 'fixed' && e !== el) { break; }
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible') { const b = e.getBoundingClientRect(); left = Math.max(left, b.left); right = Math.min(right, b.right); top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); }
    }
    left = Math.max(left, 0); top = Math.max(top, 0); right = Math.min(right, innerWidth); bottom = Math.min(bottom, innerHeight);
    return right - left > 2 && bottom - top > 2 ? { left, top, right, bottom } : null;
  };
  const shown = (el) => el.checkVisibility({ visibilityProperty: true }) && opacity(el) > 0.02;
  window.__look = { parse, all, name, path, opacity, clip, shown };
};

/** Every visible piece of text, with its colour and where it sits. */
const collectText = (rootSel) => {
  const L = window.__look; const root = document.querySelector(rootSel); const out = [];
  const add = (el, text, rects, color, st) => rects.forEach((r) => {
    const v = L.clip(el, r); if (!v) return;
    out.push({ text: text.trim().slice(0, 40), where: L.path(el), color: L.parse(color) || [0, 0, 0, 0], alpha: L.opacity(el), size: parseFloat(st.fontSize), box: v });
  });
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const n = walk.currentNode; const el = n.parentElement;
    if (!n.data.trim() || /^(SCRIPT|STYLE|OPTION|TEXTAREA|TITLE)$/.test(el.tagName) || !L.shown(el) || el.closest('.sr-only')) continue;
    const range = document.createRange(); range.selectNodeContents(n); const st = getComputedStyle(el);
    add(el, n.data, [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1), el.closest('svg') ? st.fill : st.color, st);
  }
  root.querySelectorAll('input,select,textarea').forEach((el) => {
    if (/^(checkbox|radio|range|file|hidden|color)$/.test(el.type) || !L.shown(el)) return;
    const ph = !el.value && el.placeholder; if (!el.value && !ph) return;
    const st = ph ? getComputedStyle(el, '::placeholder') : getComputedStyle(el); const own = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (r.width < 4) return;
    const left = r.left + parseFloat(own.paddingLeft) + 1; const top = r.top + r.height / 2 - 6;
    add(el, ph || (el.tagName === 'SELECT' ? el.selectedOptions[0]?.text || '' : el.value), [{ left, right: Math.min(left + 30, r.right - 4), top, bottom: top + 12 }], st.color, own);
  });
  return out;
};

/** Measures contrast against the real pixels behind each piece of text: one picture is taken with the text made see-through. */
export async function contrastProblems(page, root = 'body') {
  // The save message changes width when it goes from saving to saved, which would move its neighbours between the two looks.
  await page.waitForFunction(() => !Store.dirty.size && !Supa.busy && [...document.querySelectorAll('.status-line')].every((e) => e.classList.contains('ok')));
  await page.evaluate(inPage);
  const items = await page.evaluate(collectText, root);
  const style = await page.addStyleTag({ content: '*,*::before,*::after{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important;text-decoration-color:transparent!important;text-overflow:clip!important}::placeholder{color:transparent!important}svg text{fill:transparent!important}' });
  const png = await page.screenshot({ animations: 'disabled', scale: 'css' });
  await style.evaluate((n) => n.remove());
  const bad = await page.evaluate(async ([list, b64]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const cx = new OffscreenCanvas(img.width, img.height).getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
    const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
    const seen = new Map();
    list.forEach((t) => {
      const { left, right, top, bottom } = t.box; const a = t.color[3] * t.alpha; let worst = 99, at = null;
      [0.08, 0.3, 0.5, 0.7, 0.92].forEach((fx) => [0.3, 0.5, 0.7].forEach((fy) => {
        const x = Math.min(img.width - 1, Math.round(left + (right - left) * fx)), y = Math.min(img.height - 1, Math.round(top + (bottom - top) * fy));
        const bg = cx.getImageData(x, y, 1, 1).data; const fg = [0, 1, 2].map((i) => t.color[i] * a + bg[i] * (1 - a));
        const [p, q] = [lum(fg), lum(bg)].sort((m, n) => n - m); const c = (p + 0.05) / (q + 0.05);
        if (c < worst) { worst = c; at = [...bg].slice(0, 3); }
      }));
      const need = t.size >= 24 ? 3 : 4.5;
      if (worst < need) { const k = t.where; if (!seen.has(k)) seen.set(k, `${worst.toFixed(2)}:1 (needs ${need}) "${t.text}" ${k} colour ${t.color.map((v) => +v.toFixed(2))} opacity ${t.alpha.toFixed(2)} on ${at}`); }
    });
    return [...seen.values()];
  }, [items, png.toString('base64')]);
  return { count: items.length, bad };
}

/** Anything not grey. The only colours let through are exact project colours a person picked, and photos (never read here). */
export async function hueProblems(page, root = 'body') {
  await page.evaluate(inPage);
  return page.evaluate((rootSel) => {
    const L = window.__look; const seen = new Map();
    const picked = Store.all('projects').filter((p) => p.color != null).map((p) => SPACE_COLORS[p.color % SPACE_COLORS.length].match(/\w\w/g).map((h) => parseInt(h, 16)));
    const check = (el, prop, css) => L.all(css).forEach((c) => {
      if (c[3] < 0.01 || Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) <= 6) return;
      if (picked.some((p) => p.every((v, i) => Math.abs(v - c[i]) < 1))) return;
      const k = `${prop} ${L.name(el)}`; if (!seen.has(k)) seen.set(k, `${prop} ${c.map((v) => Math.round(v * 100) / 100)} on ${L.path(el)}`);
    });
    [document.documentElement, document.body, ...document.querySelector(rootSel).querySelectorAll('*')].forEach((el) => {
      if (!L.shown(el) || el.closest('[data-swatch]')) return; // the list a person picks a project colour from
      [null, '::before', '::after'].forEach((ps) => {
        const s = getComputedStyle(el, ps); if (ps && (s.content === 'none' || s.content === 'normal')) return;
        check(el, 'text', s.color); check(el, 'background', s.backgroundColor); check(el, 'gradient', s.backgroundImage.replace(/url\("[^"]*"\)/g, '')); check(el, 'shadow', s.boxShadow);
        ['Top', 'Right', 'Bottom', 'Left'].forEach((d) => { if (parseFloat(s[`border${d}Width`]) > 0) check(el, 'border', s[`border${d}Color`]); });
        if (!ps && el instanceof SVGElement) { check(el, 'fill', s.fill); check(el, 'stroke', s.stroke); check(el, 'stop', s.stopColor); }
      });
    });
    return [...seen.values()];
  }, root);
}

/** Focuses every button the way the keyboard does and looks for an outline that stands out from what it is drawn on. */
export async function focusProblems(page, root = 'body') {
  await page.evaluate(inPage);
  await page.keyboard.press('Shift');
  return page.evaluate((rootSel) => {
    const L = window.__look; const seen = new Set(); let count = 0;
    const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
    const behind = (el) => { const st = []; for (let e = el; e; e = e.parentElement) { const c = L.parse(getComputedStyle(e).backgroundColor); if (c && c[3] > 0) st.push(c); if (c && c[3] === 1) break; } let out = [5, 5, 5]; st.reverse().forEach((c) => { out = out.map((v, i) => c[i] * c[3] + v * (1 - c[3])); }); return out; };
    document.querySelector(rootSel).querySelectorAll('button:not([disabled]),a[href],summary,input[type=checkbox],[role=link][tabindex]').forEach((el) => {
      if (!L.shown(el)) return; el.focus({ preventScroll: true, focusVisible: true }); if (document.activeElement !== el) return; count++;
      // A hidden checkbox hands its outline to the label text drawn next to it.
      const target = el.matches('.chipcheck input') ? el.nextElementSibling : el;
      const s = getComputedStyle(target); const c = L.parse(s.outlineColor); const off = parseFloat(s.outlineOffset); const w = parseFloat(s.outlineWidth);
      const bg = lum(behind(off < 0 ? target : target.parentElement));
      let why = s.outlineStyle === 'none' || w < 2 || !c || c[3] < 0.9 ? 'no outline' : (Math.max(lum(c), bg) + 0.05) / (Math.min(lum(c), bg) + 0.05) < 3 ? 'outline blends in' : '';
      if (!why) { // an outline cut off by a clipping parent can't be seen either
        target.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const b = target.getBoundingClientRect(); const e = Math.max(0, off + w) - 0.5; let cut = 0;
        for (const [d, v] of [['left', b.left - e], ['right', b.right + e], ['top', b.top - e], ['bottom', b.bottom + e]]) for (let p = target.parentElement; p && p !== document.body; p = p.parentElement) { const ps = getComputedStyle(p); if (ps.overflowX === 'visible' && ps.overflowY === 'visible') continue; const q = p.getBoundingClientRect(); if (d === 'left' || d === 'top' ? v < q[d] : v > q[d]) { cut++; break; } }
        if (off + w > 0 && cut > 2) why = 'outline is cut off on ' + cut + ' sides';
      }
      if (why) seen.add(`${L.path(el)}: ${why} (${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor} offset ${s.outlineOffset})`);
    });
    if (document.activeElement) document.activeElement.blur(); window.scrollTo(0, 0);
    return { count, bad: [...seen] };
  }, root);
}

/** The area that reacts to a tap, measured by asking the browser what is under each point around the middle. */
export async function tapProblems(page, exempt, root = 'body') {
  await page.evaluate(inPage);
  return page.evaluate(([rootSel, skip]) => {
    const L = window.__look; const seen = new Map(); let count = 0;
    document.querySelector(rootSel).querySelectorAll('button:not([disabled]),a[href],summary,input:not([type=hidden]),select,textarea,[data-act],[role=button],[role=link]').forEach((el) => {
      if (!L.shown(el) || el.disabled || skip.some((s) => el.matches(s))) return;
      if (el.matches('a') && getComputedStyle(el).display === 'inline' && [...el.parentNode.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) return; // link inside a sentence
      const hits = (n) => n && (n === el || el.contains(n) || (n.closest('label') && n.closest('label').control === el));
      let r = el.getBoundingClientRect(); if (!r.width || !r.height) return; count++;
      if (r.width >= 39.5 && r.height >= 39.5) return;
      el.scrollIntoView({ block: 'nearest', inline: 'center' }); r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (!hits(document.elementFromPoint(cx, cy))) { const lab = el.labels && el.labels[0]; if (!lab) { seen.set(L.name(el), `${L.path(el)} is covered at its middle`); return; } const b = lab.getBoundingClientRect(); if (b.width >= 39.5 && b.height >= 39.5) return; }
      const reach = (dx, dy) => { let k = 0; while (k < 40 && hits(document.elementFromPoint(cx + dx * (k + 1), cy + dy * (k + 1)))) k++; return k; };
      const w = reach(-1, 0) + reach(1, 0) + 1, h = reach(0, -1) + reach(0, 1) + 1;
      if (w < 39.5 || h < 39.5) { const k = L.path(el); if (!seen.has(k)) seen.set(k, `${k} takes taps over ${w}x${h} (box ${Math.round(r.width)}x${Math.round(r.height)}) "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}"`); }
    });
    return { count, bad: [...seen.values()] };
  }, [root, exempt]);
}

/** Extra screens beyond the plain pages. Each returns the part of the page to measure. */
export const SCENES = {
  'open task': async (page) => { await go(page, 'tasks'); await page.evaluate(() => openRecord('tasks', 'look-late')); return '.rv-ov'; },
  'new event': async (page) => { await go(page, 'calendar'); await page.evaluate(() => openRecord('events', null, {})); return '.rv-ov'; },
  dialog: async (page) => { await go(page, 'tasks'); await page.evaluate(() => { confirmDialog({ title: 'Delete this task?', text: 'You can undo for a few seconds afterwards.', confirmLabel: 'Delete' }); }); return '.overlay'; },
  menu: async (page) => { await go(page, 'tasks'); await page.evaluate(() => document.querySelector('[data-act="recMenu"]').click()); return '.menu'; },
  'project colour menu': async (page) => { await page.evaluate(() => Actions.projectOpen({ id: 'look-picked' })); await page.waitForTimeout(80); await page.evaluate(() => document.querySelector('[data-act="projectColor"]').click()); return '.menu'; },
  'add-on library': async (page) => { await go(page, 'settings'); await page.evaluate(() => { Addons.set('hard75', true); Actions.addonLibrary(); }); return '.overlay'; },
  'feature request': async (page) => { await go(page, 'settings'); await page.evaluate(() => Actions.featureRequest({ kind: 'addon' })); return '.overlay'; },
  toast: async (page) => { await go(page, 'home'); await page.evaluate(() => toast('Completed', { undo() {} })); return '#toasts'; },
  capture: async (page) => { await go(page, 'home'); await page.evaluate(() => QuickCapture.open()); return '.overlay'; },
  more: async (page) => { await go(page, 'home'); await page.evaluate(() => App.moreSheet()); return '.overlay'; },
  search: async (page) => { await go(page, 'home'); await page.evaluate(() => openSearch()); await page.fill('#globalSearch', 'example'); return '.search-box'; },
  'check-in': async (page) => { await go(page, 'habits'); await page.evaluate(() => CheckIn.open(D.today())); return '.overlay,.rv-ov'; },
  hobby: async (page) => { await page.evaluate(() => Actions.hobbyOpen({ id: 'seed-hobby-photography' })); return 'body'; },
  'live workout': async (page) => { await page.evaluate(() => { const w = newSession(Gym.plan().days.find((d) => (d.exercises || []).length) || null, { name: 'Workout' }); if (w.exercises[0]) Object.assign(w.exercises[0].sets[0], { weight: 60, reps: 5, done: true }); Store.put('workouts', w); UI.set('gym', 'today'); }); await go(page, 'gym'); return 'body'; },
  'running timer': async (page) => { await page.evaluate(() => TT.start('Read the draft', 'research')); await go(page, 'time'); return 'body'; },
  project: async (page) => { await page.evaluate(() => Actions.projectOpen({ id: 'look-picked' })); return 'body'; },
  'tasks by project': async (page) => { await go(page, 'tasks'); await page.evaluate(() => { const b = [...document.querySelectorAll('#content .segmented button')].find((x) => /project|group/i.test(x.textContent)); if (b) b.click(); }); return 'body'; },
  'calendar day': async (page) => { await page.evaluate(() => UI.set('calView', 'day')); await go(page, 'calendar'); return 'body'; },
  'time list': async (page) => { await page.evaluate(() => UI.set('ttView', 'list')); await go(page, 'time'); return 'body'; },
  'time week': async (page) => { await page.evaluate(() => UI.set('ttView', 'week')); await go(page, 'time'); return 'body'; },
  'calendar month': async (page) => { await page.evaluate(() => UI.set('calView', 'month')); await go(page, 'calendar'); return 'body'; },
  'calendar agenda': async (page) => { await page.evaluate(() => UI.set('calView', 'agenda')); await go(page, 'calendar'); return 'body'; },
  '75 Hard, day 9': async (page) => {
    await page.evaluate(() => {
      const c = H75.cfg(); const start = D.add(D.today(), -8); c.strict = true; c.attempts.push({ id: 'look-att', start, status: 'active' }); H75.save(c); const att = H75.current();
      for (let k = 0; k < 9; k++) { const date = D.add(start, k); const tasks = H75.tasksFor(date); const n = k === 4 ? 2 : k === 5 ? 0 : k === 8 ? 5 : tasks.length; const done = {}; tasks.slice(0, n).forEach((t) => { done[t.id] = true; }); if (n) H75.patch(att, date, { done, water: n === tasks.length ? 4 : 1.5, pages: n === tasks.length ? 10 : 4, photoId: n === tasks.length ? 'x' : undefined }); }
      UI.set('hard75', 'today');
    }); await go(page, 'hard75'); return 'body';
  },
  '75 Hard, journey': async (page) => { await page.evaluate(() => UI.set('hard75', 'journey')); await go(page, 'hard75'); return 'body'; },
  '75 Hard, setup': async (page) => { await page.evaluate(() => UI.set('hard75', 'setup')); await go(page, 'hard75'); return 'body'; },
  '75 Hard, winter list': async (page) => { await page.evaluate(() => { H75.useTemplate('winter'); UI.set('hard75', 'today'); }); await go(page, 'hard75'); return 'body'; },
  'empty pages': async (page) => { await page.evaluate(() => { ['tasks', 'projects', 'files', 'recipes', 'pieces', 'goals', 'events', 'papers', 'experiments'].forEach((c) => Store.all(c).forEach((r) => Store.remove(c, r.id, { silent: true }))); }); await go(page, 'projects'); return 'body'; },
  'empty tasks': async (page) => { await go(page, 'tasks'); return 'body'; },
  notices: async (page) => {
    await page.evaluate(() => { document.querySelector('#content').innerHTML = `<div class="stack">${['', 'ok', 'info', 'warn', 'danger'].map((c) => `<div class="notice ${c}">A ${c || 'plain'} notice.</div>`).join('')}<div class="row">${['', 'ok', 'info', 'warn', 'danger', 'accent', 'due', 'planned'].map((c) => `<span class="pill ${c}">${c || 'plain'}</span>`).join('')}</div><div class="row"><button class="btn primary">Save</button><button class="btn">Cancel</button><button class="btn danger">Delete</button><button class="btn ghost">More</button><button class="btn" disabled>Wait</button></div><div class="field"><label for="lkf">Email</label><input class="input" id="lkf" placeholder="you@example.com"><span class="help">Only used to sign in.</span></div><label class="check"><input type="checkbox" checked>Remember this</label></div>`; }); return 'body';
  },
  ...Object.fromEntries(['signin', 'signup', 'code', 'newpass', 'forgot', 'expired', 'wait', 'retry', 'name'].map((id) => [`account: ${id}`, async (page) => {
    await page.evaluate((x) => { localStorage.setItem('station.pending', JSON.stringify({ email: 'someone@station.test', type: 'signup', at: Date.now() })); Account.show(x, { message: x === 'signin' ? 'Wrong email or password.' : '' }); }, id); return 'body';
  }])),
};

/** The other tabs of each page that has them. */
export const TABBED = ['finance', 'research', 'gym', 'food', 'habits', 'islam', 'writing', 'goals', 'time', 'tasks', 'hobbies', 'personal'];
export async function tabsOf(page, id) { await go(page, id); return page.$$eval('#content [data-act="tab"],#content [data-act$="Tab"],#content [data-act="ttView"]', (l) => [...new Map(l.map((b) => [b.textContent.trim(), b])).values()].filter((b) => b.getAttribute('aria-selected') !== 'true' && b.getAttribute('aria-pressed') !== 'true').map((b) => b.textContent.trim())); }
export async function openTab(page, id, label) { await go(page, id); await page.evaluate((l) => { const b = [...document.querySelectorAll('#content [data-act="tab"],#content [data-act$="Tab"],#content [data-act="ttView"]')].find((x) => x.textContent.trim() === l); if (b) b.click(); }, label); await page.waitForTimeout(120); }
