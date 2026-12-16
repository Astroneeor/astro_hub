/* ===== appearance.js ===== */
/* Settings → Appearance: the theme, and Life Hub's own colours, picked the way Zen browser does it.
   A dotted pad: the big dot is the main colour, its angle from the middle is the hue and further out is stronger.
   Up to two smaller dots sit at a set angle from it (a "harmony") at the same distance, so they huddle in the middle
   and spread out towards the edge, swinging round with it; "Free" lets them go anywhere. Light, dark and system sit
   at the top of the pad, add, remove and harmony at the bottom; swatches below, then a wavy slider for grain.
   Everything here belongs to this device (js/theme-init.js keeps it). */
'use strict';

/* offsets from the main colour, in degrees, as Zen uses them */
const HARMONIES = [
  ['complementary', 'Opposite', [180]],
  ['singleAnalogous', 'Neighbour', [310]],
  ['split', 'Split', [150, 210]],
  ['analogous', 'Neighbours', [50, 310]],
  ['triadic', 'Triad', [120, 240]],
  ['free', 'Free', null],
];
/* swatches set the main colour; the first goes back to Life Hub's own paper and sage */
const SWATCHES = [['original', 'Original', null], ['pink', 'Pink', [330, 0.55]], ['mauve', 'Mauve', [295, 0.35]], ['red', 'Red', [355, 0.75]], ['orange', 'Orange', [20, 0.85]],
  ['yellow', 'Yellow', [48, 0.85]], ['green', 'Green', [150, 0.7]], ['sky', 'Sky', [200, 0.6]], ['slate', 'Slate', [235, 0.3]]];
const MODE_ICONS = [['system', 'sparkle', 'System'], ['light', 'sun', 'Light'], ['dark', 'moon', 'Dark']];
const PAD_R = 0.38; // how far from the middle a dot can go, as a share of the pad's width

const harmonyFor = (n, want) => {
  if (n < 2) return '';
  const fits = HARMONIES.filter(h => !h[2] || h[2].length === n - 1);
  return (fits.find(h => h[0] === want) || fits[0])[0];
};
/* put the other dots where the harmony says, at the main dot's distance */
function arrange(pts, harmony) {
  const h = HARMONIES.find(x => x[0] === harmony);
  if (!pts.length || !h || !h[2]) return pts;
  const [hue, s] = pts[0];
  return [pts[0], ...h[2].slice(0, pts.length - 1).map(o => [(hue + o) % 360, s])];
}

let tintSel = 0;
const tintPos = ([h, s]) => [50 + Math.cos(h * Math.PI / 180) * s * PAD_R * 100, 50 + Math.sin(h * Math.PI / 180) * s * PAD_R * 100];
const tintLabel = (p, i) => `${i ? `Colour ${i + 1}` : 'Main colour'}: hue ${Math.round(p[0])} degrees, strength ${Math.round(p[1] * 100)}%`;
function tintDot(p, i) { const [x, y] = tintPos(p); return `<button type="button" class="tint-dot${i ? '' : ' tint-main'}${i === tintSel ? ' sel' : ''}" data-i="${i}" style="left:${x}%;top:${y}%" aria-label="${tintLabel(p, i)}"><i style="background:${Look.preview(p[0], p[1])}"></i></button>`; }
function tintHtml() {
  const c = Look.colors(), n = c.pts.length, h = HARMONIES.find(x => x[0] === c.harmony), mode = Look.mode();
  const tool = (act, ic, label, on) => `<button type="button" class="zp-btn" data-act="${act}" aria-label="${label}" title="${label}" ${on ? '' : 'disabled'}>${icon(ic)}</button>`;
  return `<div class="field"><span class="label" id="tintLabel">Colours</span>
    <div id="tintWheel" class="zpad" role="group" aria-labelledby="tintLabel">
      <div class="zp-row zp-top" role="group" aria-label="Light or dark">${MODE_ICONS.map(([id, ic, name]) => `<button type="button" class="zp-btn" data-act="mode" data-mode="${id}" aria-pressed="${id === mode}" title="${name}">${icon(ic)}<span class="sr-only">${name}</span></button>`).join('')}</div>
      ${c.pts.map(tintDot).join('')}
      ${n ? '' : '<p class="zp-hint small muted">Tap anywhere to pick a colour</p>'}
      <div class="zp-row zp-bottom">${tool('tintAdd', 'plus', 'Add a colour', n && n < 3)}${tool('tintRemove', 'minus', 'Remove a colour', n)}${tool('tintHarmony', 'harmony', `Harmony: ${h && n > 1 ? h[1] : 'none'}. Change it`, n > 1)}</div>
    </div>
    <div class="zp-swatches" role="group" aria-label="Main colour">${SWATCHES.map(([id, name, p]) => `<button type="button" class="zp-sw" data-act="tintSwatch" data-swatch="${id}" aria-label="${name}" title="${name}" style="background:${p ? Look.preview(p[0], p[1]) : 'linear-gradient(135deg,#f2ede4 50%,#9fb5a2 50%)'}"></button>`).join('')}</div>
    <p class="tiny muted">${n > 1 && h ? `Harmony: ${h[1]}. ` : ''}Drag the big dot to change the colour; the small ones follow it. Drag a small one to set it free. Further out is stronger, and Station keeps text readable.</p></div>
    <div class="field"><label for="tintGrain">Grain</label><input type="range" id="tintGrain" class="zp-wave" min="0" max="100" step="5" value="${Math.round(c.grain * 100)}" ${n ? '' : 'disabled'}></div>`;
}
function appearanceCard() {
  const life = Look.theme() === 'lifehub';
  return `<div class="card stack" id="appearance"><h3>Appearance</h3><p class="small muted">Just for this device.</p>
    <div class="field"><span class="label">Theme</span>${App.themeButtons(false)}</div>
    ${life ? tintHtml() : '<p class="tiny muted">Life Hub has a light and dark version, and can take your own colours.</p>'}</div>`;
}
function refreshAppearance(focus) {
  const el = $('#appearance'); if (!el) return;
  el.outerHTML = appearanceCard();
  if (focus != null) { const d = typeof focus === 'number' ? $(`#appearance .tint-dot[data-i="${focus}"]`) : $(`#appearance ${focus}`); if (d && !d.disabled) d.focus({ preventScroll: true }); }
}
/* save pts and harmony together, arranged; keep false while dragging */
function setTint(pts, harmony, keep, focus) {
  const c = Look.colors(); c.harmony = harmonyFor(pts.length, harmony ?? c.harmony); c.pts = arrange(pts, c.harmony);
  Look.setColors(c, keep); tintSel = Math.min(tintSel, Math.max(0, c.pts.length - 1));
  if (keep !== false) refreshAppearance(focus); else drawDots(c.pts);
}
function drawDots(pts) {
  pts.forEach((p, i) => { const d = $(`#tintWheel .tint-dot[data-i="${i}"]`); if (!d) return; const [x, y] = tintPos(p); d.style.left = x + '%'; d.style.top = y + '%'; d.firstChild.style.background = Look.preview(p[0], p[1]); });
}

/* the pad: add, select and drag dots */
document.addEventListener('pointerdown', e => {
  const pad = e.target.closest && e.target.closest('#tintWheel'); if (!pad || e.button > 0) return;
  if (e.target.closest('.zp-btn')) return; // the buttons on the pad are just buttons
  const r = pad.getBoundingClientRect();
  const at = ev => { const dx = ((ev.clientX - r.left) / r.width * 2 - 1) / (PAD_R * 2), dy = ((ev.clientY - r.top) / r.height * 2 - 1) / (PAD_R * 2); return [((Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360, Math.min(1, Math.hypot(dx, dy))]; };
  const c = Look.colors(); let pts = c.pts, harmony = c.harmony, i;
  const dot = e.target.closest('.tint-dot');
  if (dot) i = +dot.dataset.i;
  else {
    if (pts.length >= 3) return;
    // the first tap is the main colour; after that a tap adds one, placed by the harmony (or right here when it's Free)
    pts = [...pts, at(e)]; i = pts.length - 1; harmony = harmonyFor(pts.length, harmony);
  }
  e.preventDefault(); tintSel = i;
  if (!dot) { setTint(pts, harmony, true); pts = Look.colors().pts; harmony = Look.colors().harmony; if (i > 0 && harmony !== 'free') return; } // a placed follower isn't dragged by the same tap
  let moved = false;
  const move = ev => {
    if (!moved && i > 0 && harmony !== 'free') harmony = 'free'; // pulling a follower away sets the colours free
    moved = true; pts[i] = at(ev); setTint(pts, harmony, false); pts = Look.colors().pts;
  };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setTint(pts, harmony, true, dot && !moved ? i : null); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});
/* the keyboard: arrows turn and push a dot (the main one takes the others with it), Delete removes it */
document.addEventListener('keydown', e => {
  const dot = e.target.closest && e.target.closest('#tintWheel .tint-dot'); if (!dot) return;
  const i = +dot.dataset.i; const c = Look.colors(); const p = c.pts[i]; if (!p) return;
  const k = { ArrowRight: [5, 0], ArrowLeft: [-5, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.key];
  if (k) { e.preventDefault(); p[0] = (p[0] + k[0] + 360) % 360; p[1] = Math.min(1, Math.max(0, p[1] + k[1])); tintSel = i; setTint(c.pts, i > 0 ? 'free' : c.harmony, true, i); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); c.pts.splice(i, 1); setTint(c.pts, c.harmony, true); }
});
document.addEventListener('input', e => { if (e.target.id !== 'tintGrain') return; const c = Look.colors(); c.grain = +e.target.value / 100; Look.setColors(c, false); });
document.addEventListener('change', e => { if (e.target.id !== 'tintGrain') return; const c = Look.colors(); c.grain = +e.target.value / 100; Look.setColors(c); });

const themeAct = Actions.theme, modeAct = Actions.mode;
Object.assign(Actions, {
  theme(d) { themeAct(d); refreshAppearance(); },
  mode(d) { modeAct(d); refreshAppearance(`[data-act="mode"][data-mode="${d.mode}"]`); },
  tintSwatch(d) {
    const sw = SWATCHES.find(x => x[0] === d.swatch); if (!sw) return; tintSel = 0;
    const c = Look.colors();
    setTint(sw[2] ? [sw[2].slice(), ...c.pts.slice(1)] : [], c.harmony, true, `[data-swatch="${d.swatch}"]`);
  },
  tintAdd() { const c = Look.colors(); if (!c.pts.length || c.pts.length >= 3) return; const h = harmonyFor(c.pts.length + 1, c.harmony); setTint([...c.pts, [(c.pts[0][0] + 180) % 360, c.pts[0][1]]], h, true, '[data-act="tintAdd"]'); },
  tintRemove() { const c = Look.colors(); if (!c.pts.length) return; c.pts.splice(Math.min(tintSel, c.pts.length - 1), 1); setTint(c.pts, c.harmony, true, '[data-act="tintRemove"]'); },
  tintHarmony() {
    const c = Look.colors(); if (c.pts.length < 2) return;
    const fits = HARMONIES.filter(h => !h[2] || h[2].length === c.pts.length - 1); const at = fits.findIndex(h => h[0] === c.harmony);
    setTint(c.pts, fits[(at + 1) % fits.length][0], true, '[data-act="tintHarmony"]');
  },
});
