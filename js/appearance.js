/* ===== appearance.js ===== */
/* Settings → Appearance: the theme, Life Hub's light or dark, and Life Hub's own colours, picked on a wheel like a
   browser's colour themes: one to three points (the angle is the hue, further out is stronger) and grain.
   Everything here belongs to this device (js/theme-init.js keeps it). */
'use strict';

const TINT_PRESETS = [
  ['original', 'Original', []],
  ['sky', 'Sky', [[205, 0.55], [180, 0.35]]],
  ['sunset', 'Sunset', [[20, 0.8], [330, 0.6], [45, 0.8]]],
  ['forest', 'Forest', [[130, 0.45], [90, 0.3]]],
  ['lavender', 'Lavender', [[265, 0.5], [310, 0.35]]],
];
let tintSel = 0;
const tintPos = ([h, s]) => [50 + Math.cos(h * Math.PI / 180) * s * 50, 50 + Math.sin(h * Math.PI / 180) * s * 50];
const tintLabel = (p, i) => `Colour ${i + 1}: hue ${Math.round(p[0])} degrees, strength ${Math.round(p[1] * 100)}%`;
function tintDot(p, i) { const [x, y] = tintPos(p); return `<button type="button" class="tint-dot${i === tintSel ? ' sel' : ''}" data-i="${i}" style="left:${x}%;top:${y}%;background:${Look.preview(p[0], p[1])}" aria-label="${tintLabel(p, i)}"><span>${i + 1}</span></button>`; }
function tintHtml() {
  const c = Look.colors();
  return `<div class="field"><span class="label">Colours</span>
    <div class="tint-row"><div id="tintWheel" class="tint-wheel" role="group" aria-label="Colour wheel: tap to add up to three colours, drag them to change">${c.pts.map(tintDot).join('')}</div>
      <div class="stack-s tint-side"><div class="tint-presets">${TINT_PRESETS.map(([id, name, pts]) => `<button type="button" class="tint-preset" data-act="tintPreset" data-preset="${id}" aria-label="${name}" title="${name}"><i style="background:${pts.length ? `linear-gradient(135deg,${pts.map(p => Look.preview(p[0], p[1])).join(',')})` : 'linear-gradient(135deg,#f5f3ee,#607c64)'}"></i><span class="tiny">${name}</span></button>`).join('')}</div>
        <button class="btn sm" type="button" data-act="tintRemove" ${c.pts.length ? '' : 'disabled'}>${icon('minus')} Remove colour ${c.pts.length ? tintSel + 1 : ''}</button></div></div>
    <p class="tiny muted">Tap the wheel to add a colour, up to three, and drag to change one. Further out is stronger. The first colour also tints buttons and links. Station keeps it light enough (or dark enough) for text to stay readable.</p></div>
    <div class="field"><label for="tintGrain">Grain</label><input type="range" id="tintGrain" min="0" max="100" step="5" value="${Math.round(c.grain * 100)}" ${c.pts.length ? '' : 'disabled'}></div>`;
}
function appearanceCard() {
  return `<div class="card stack" id="appearance"><h3>Appearance</h3><p class="small muted">Just for this device.</p>
    <div class="field"><span class="label">Theme</span>${App.themeButtons()}</div>
    ${Look.theme() === 'lifehub' ? tintHtml() : '<p class="tiny muted">Life Hub can take your own colours.</p>'}</div>`;
}
function refreshAppearance(focusDot) {
  const el = $('#appearance'); if (!el) return;
  el.outerHTML = appearanceCard();
  if (focusDot != null) { const d = $(`#appearance .tint-dot[data-i="${focusDot}"]`); if (d) d.focus({ preventScroll: true }); }
}
const setTint = (pts, keep, focusDot) => { const c = Look.colors(); c.pts = pts; Look.setColors(c, keep); tintSel = Math.min(tintSel, Math.max(0, pts.length - 1)); if (keep !== false) refreshAppearance(focusDot); };

/* the wheel: add, select and drag points */
document.addEventListener('pointerdown', e => {
  const wheel = e.target.closest && e.target.closest('#tintWheel'); if (!wheel || e.button > 0) return;
  const r = wheel.getBoundingClientRect(); const at = ev => { const dx = (ev.clientX - r.left) / r.width * 2 - 1, dy = (ev.clientY - r.top) / r.height * 2 - 1; return [((Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360, Math.min(1, Math.hypot(dx, dy))]; };
  const pts = Look.colors().pts; let i;
  const dot = e.target.closest('.tint-dot');
  if (dot) i = +dot.dataset.i;
  else { if (pts.length >= 3 || Math.hypot((e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1) > 1.02) return; pts.push(at(e)); i = pts.length - 1; }
  e.preventDefault(); tintSel = i;
  const c = Look.colors(); c.pts = pts; Look.setColors(c, false);
  if (!dot) refreshAppearance(); // draw the new point
  const live = () => $(`#tintWheel .tint-dot[data-i="${i}"]`);
  let moved = false;
  const move = ev => { moved = true; pts[i] = at(ev); const cc = Look.colors(); cc.pts = pts; Look.setColors(cc, false); const d = live(); if (d) { const [x, y] = tintPos(pts[i]); d.style.left = x + '%'; d.style.top = y + '%'; d.style.background = Look.preview(pts[i][0], pts[i][1]); } };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setTint(pts, true, dot && !moved ? i : null); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});
/* the keyboard: arrows turn and push a point, Delete removes it */
document.addEventListener('keydown', e => {
  const dot = e.target.closest && e.target.closest('#tintWheel .tint-dot'); if (!dot) return;
  const i = +dot.dataset.i; const pts = Look.colors().pts; const p = pts[i]; if (!p) return;
  const k = { ArrowRight: [5, 0], ArrowLeft: [-5, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.key];
  if (k) { e.preventDefault(); p[0] = (p[0] + k[0] + 360) % 360; p[1] = Math.min(1, Math.max(0, p[1] + k[1])); tintSel = i; setTint(pts, true, i); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); pts.splice(i, 1); setTint(pts, true); }
});
document.addEventListener('input', e => { if (e.target.id !== 'tintGrain') return; const c = Look.colors(); c.grain = +e.target.value / 100; Look.setColors(c, false); });
document.addEventListener('change', e => { if (e.target.id !== 'tintGrain') return; const c = Look.colors(); c.grain = +e.target.value / 100; Look.setColors(c); });

const themeAct = Actions.theme, modeAct = Actions.mode;
Object.assign(Actions, {
  theme(d) { themeAct(d); refreshAppearance(); },
  mode(d) { modeAct(d); refreshAppearance(); },
  tintPreset(d) { const p = TINT_PRESETS.find(x => x[0] === d.preset); if (!p) return; tintSel = 0; setTint(p[2].map(x => x.slice())); },
  tintRemove() { const pts = Look.colors().pts; if (!pts.length) return; pts.splice(Math.min(tintSel, pts.length - 1), 1); setTint(pts); },
});
