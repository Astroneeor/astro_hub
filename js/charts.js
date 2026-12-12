/* ===== charts.js ===== */
/* Life Hub — charts: line, columns (stacked or grouped), donut, calendar heatmap, sparkline, ring.
   Drawn as SVG at the real container width (text stays readable on phones), themed from CSS tokens,
   hover/keyboard tooltips, and a "Show as table" twin for every chart. */
'use strict';

const Charts = (() => {
  const specs = new Map(); let n = 0;
  const SERIES = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)'];
  /* Locked In has no hue, so each colour token also has a fill pattern (and lines a dash). The class names the token. */
  const mark = c => { const m = /--(c[1-6]|c-other|line-strong)\b/.exec(c || ''); return m ? 'pt-' + m[1] : ''; };
  (function patterns() {
    const lines = (id, rot, w, gap) => `<pattern id="pt-${id}" width="${gap}" height="${gap}" patternUnits="userSpaceOnUse" patternTransform="rotate(${rot})"><rect width="${w}" height="${gap}" style="fill:var(--${id})"/></pattern>`;
    const defs = lines('c2', 45, 2.4, 5) + lines('c4', -45, 2.4, 5) + lines('c6', 90, 1.6, 4) + lines('c-other', 45, 1, 6)
      + '<pattern id="pt-c3" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.5" style="fill:var(--c3)"/></pattern>'
      + '<pattern id="pt-c5" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="1.6" style="fill:var(--c5)"/><rect width="1.6" height="6" style="fill:var(--c5)"/></pattern>';
    const css = ['c2', 'c3', 'c4', 'c5', 'c6', 'c-other'].map(k => `html[data-theme="locked"] :is(.bar,path.arc).pt-${k}{fill:url(#pt-${k})!important}`).join('');
    document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><style>${css}</style><defs>${defs}</defs></svg>`);
  })();
  const escT = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmtNum = v => v == null || isNaN(v) ? '—' : (Math.abs(v) >= 10000 ? (v / 1000).toFixed(v >= 100000 ? 0 : 1) + 'K' : (Math.round(v * 10) / 10).toLocaleString());
  function niceMax(v) { if (!(v > 0)) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const m = v / p; const nm = m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10; return nm * p; }
  function ticks(min, max, count = 4) { const step = (max - min) / count; return Array.from({ length: count + 1 }, (_, i) => min + step * i); }
  /* round steps (1, 2, 2.5, 5 × 10ⁿ); whole numbers only when the data are counts */
  function niceStep(raw, int) { if (!(raw > 0)) return 1; const p = Math.pow(10, Math.floor(Math.log10(raw))); const m = raw / p; let st = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; if (int) { st = Math.max(1, st); if (st === 2.5) st = 2; } return st; }
  function scale(lo, hi, count, int) { const step = niceStep((hi - lo) / count || 1, int); const min = Math.floor(lo / step + 1e-9) * step; let max = Math.ceil(hi / step - 1e-9) * step; if (max <= min) max = min + step; const n = Math.round((max - min) / step); return { min, max, ticks: Array.from({ length: n + 1 }, (_, i) => +(min + i * step).toFixed(6)) }; }
  /* which x labels to print: every k-th, always the last, never two on top of each other */
  function xIdx(N, every) { const out = []; for (let i = 0; i < N; i += every) out.push(i); if (out[out.length - 1] !== N - 1) { if (out.length > 1 && (N - 1) - out[out.length - 1] < every * 0.75) out.pop(); out.push(N - 1); } return new Set(out); }

  /* figure wrapper + table twin */
  function figure(kind, spec, opts = {}) {
    const id = 'ch' + (++n); spec.kind = kind; specs.set(id, spec);
    const table = spec.table ? `<details class="chart-table"><summary>Show as table</summary><div class="table-wrap"><table class="table"><thead><tr>${spec.table.head.map(h => `<th${h.r ? ' class="r"' : ''}>${escT(h.t || h)}</th>`).join('')}</tr></thead><tbody>${spec.table.rows.map(r => `<tr>${r.map((c, i) => `<td${spec.table.head[i] && spec.table.head[i].r ? ' class="r"' : ''}>${escT(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>` : '';
    const legend = spec.legend !== false && spec.series && spec.series.length > 1 ? `<div class="chart-legend">${spec.series.map((s, i) => `<span class="lg"><i class="${kind === 'line' ? 'lk-line' : 'lk-box'} ${mark(s.color || SERIES[i])}" style="background:${s.color || SERIES[i]}"></i>${escT(s.name)}</span>`).join('')}</div>` : '';
    return `<figure class="chart-fig">${opts.title ? `<figcaption class="chart-cap">${escT(opts.title)}${opts.sub ? `<span>${escT(opts.sub)}</span>` : ''}</figcaption>` : ''}${legend}<div class="chart" data-cid="${id}" style="height:${spec.height || 200}px" role="img" aria-label="${escT(spec.label || opts.title || 'Chart')}" tabindex="0"></div>${table}</figure>`;
  }

  /* ---------- line ---------- */
  function drawLine(el, sp, W) {
    const H = sp.height || 200, padL = sp.padL || 36, padR = 14, padT = 12, padB = 26;
    const xs = sp.x; const N = xs.length; const iw = W - padL - padR, ih = H - padT - padB;
    const all = sp.series.flatMap(s => s.values.filter(v => v != null));
    const int = sp.int != null ? sp.int : all.every(v => Number.isInteger(v));
    let yMin, yMax, tk;
    if (sp.yMin != null && sp.yMax != null) { yMin = sp.yMin; yMax = sp.yMax; tk = ticks(yMin, yMax, sp.yTicks || 4); }
    else if (sp.fitY && all.length) { const lo = Math.min(...all), hi = Math.max(...all); const pad = Math.max((hi - lo) * 0.15, hi * 0.02, 1); const sc = scale(Math.max(0, lo - pad), hi + pad, sp.yTicks || 4, int); yMin = sc.min; yMax = sc.max; tk = sc.ticks; }
    else { const sc = scale(sp.yMin != null ? sp.yMin : Math.min(0, ...all), sp.yMax != null ? sp.yMax : Math.max(...all, sp.goal ? sp.goal.y : 0, int ? 1 : 0.0001), sp.yTicks || 4, int); yMin = sc.min; yMax = sc.max; tk = sc.ticks; }
    const X = i => padL + (N <= 1 ? iw / 2 : i * iw / (N - 1)); const Y = v => padT + ih - (v - yMin) / (yMax - yMin || 1) * ih;
    const yf = sp.yFmt || fmtNum;
    let g = `<g class="grid">${tk.map(t => `<line x1="${padL}" x2="${W - padR}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${padL - 6}" y="${Y(t) + 4}" text-anchor="end">${escT(yf(t))}</text>`).join('')}</g>`;
    const every = Math.max(1, Math.ceil(N / Math.max(2, Math.floor(iw / 64)))); const show = xIdx(N, every);
    g += `<g class="xl">${xs.map((x, i) => show.has(i) ? `<text x="${X(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === N - 1 ? 'end' : 'middle'}">${escT(sp.xLabel ? sp.xLabel(x, i) : x)}</text>` : '').join('')}</g>`;
    if (sp.goal) g += `<g class="goal"><line x1="${padL}" x2="${W - padR}" y1="${Y(sp.goal.y)}" y2="${Y(sp.goal.y)}"/><text x="${W - padR}" y="${Y(sp.goal.y) - 5}" text-anchor="end">${escT(sp.goal.label || '')}</text></g>`;
    sp.series.forEach((s, si) => {
      const color = s.color || SERIES[si]; let d = '', area = '', run = [];
      const flush = () => { if (run.length > 1 && sp.area !== false && sp.series.length === 1) area += `M${run[0][0]},${Y(Math.max(yMin, 0))}L${run.map(p => p.join(',')).join('L')}L${run[run.length - 1][0]},${Y(Math.max(yMin, 0))}Z`; run = []; };
      s.values.forEach((v, i) => { if (v == null) { flush(); return; } const p = [X(i), Y(v)]; d += (run.length ? 'L' : 'M') + p.join(','); run.push(p); }); flush();
      if (area) g += `<path class="area" d="${area}" style="fill:${color}"/>`;
      g += `<path class="ln${s.faint ? ' faint' : ''} ${mark(color)}" d="${d}" style="stroke:${color}"/>`;
      const pts = s.values.map((v, i) => v == null ? '' : (sp.points || s.points || s.values.filter(x => x != null).length <= 1 || (i === s.values.length - 1 || s.values[i + 1] == null) && (i === 0 || s.values[i - 1] == null)) ? `<circle class="pt ${mark(color)}" cx="${X(i)}" cy="${Y(v)}" r="${s.faint ? 3 : 4}" style="fill:${color}"/>` : '').join('');
      g += pts;
      if (sp.endLabel !== false && !s.faint) { let li = -1; for (let i = s.values.length - 1; i >= 0; i--) if (s.values[i] != null) { li = i; break; } if (li >= 0) g += `<circle class="pt end ${mark(color)}" cx="${X(li)}" cy="${Y(s.values[li])}" r="4" style="fill:${color}"/>`; }
    });
    g += `<line class="xh" x1="0" x2="0" y1="${padT}" y2="${padT + ih}" visibility="hidden"/><g class="xh-dots"></g><rect class="hit" x="${padL}" y="0" width="${iw}" height="${H}"/>`;
    el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}</svg>`;
    el._geo = { X, Y, N, padL, iw, H };
  }
  function lineHover(el, sp, idx) {
    const geo = el._geo; if (!geo) return; const svg = el.querySelector('svg'); const xh = svg.querySelector('.xh'); const dots = svg.querySelector('.xh-dots');
    if (idx == null) { xh.setAttribute('visibility', 'hidden'); dots.innerHTML = ''; Tip.hide(); return; }
    const x = geo.X(idx); xh.setAttribute('x1', x); xh.setAttribute('x2', x); xh.setAttribute('visibility', 'visible');
    dots.innerHTML = sp.series.map((s, si) => s.values[idx] == null ? '' : `<circle cx="${x}" cy="${geo.Y(s.values[idx])}" r="5" style="fill:${s.color || SERIES[si]}"/>`).join('');
    const rows = sp.series.map((s, si) => ({ color: s.color || SERIES[si], value: s.values[idx] == null ? 'No data' : (sp.tipFmt || sp.yFmt || fmtNum)(s.values[idx]), label: s.name, line: true }));
    const r = el.getBoundingClientRect(); Tip.show(r.left + x, r.top + 8, sp.xTip ? sp.xTip(sp.x[idx], idx) : (sp.xLabel ? sp.xLabel(sp.x[idx], idx) : sp.x[idx]), rows);
  }

  /* ---------- columns ---------- */
  function drawBars(el, sp, W) {
    const H = sp.height || 200, padL = sp.padL || 36, padR = 10, padT = 10, padB = 26;
    const cats = sp.x; const N = cats.length; const iw = W - padL - padR, ih = H - padT - padB;
    const totals = cats.map((_, i) => sp.stacked ? sp.series.reduce((a, s) => a + (s.values[i] || 0), 0) : Math.max(...sp.series.map(s => s.values[i] || 0)));
    const int = sp.int != null ? sp.int : sp.series.every(se => se.values.every(v => v == null || Number.isInteger(v)));
    const sc = sp.yMax ? { max: sp.yMax, ticks: ticks(0, sp.yMax, sp.yTicks || 4) } : scale(0, Math.max(...totals, int ? 1 : 0.0001), sp.yTicks || 4, int);
    const yMax = sc.max; const Y = v => padT + ih - v / yMax * ih;
    const band = iw / N; const groupW = Math.min(sp.stacked ? 24 : 24 * sp.series.length + 2 * (sp.series.length - 1), band * 0.72); const barW = sp.stacked ? groupW : (groupW - 2 * (sp.series.length - 1)) / sp.series.length;
    const tk = sc.ticks; const yf = sp.yFmt || fmtNum;
    let g = `<g class="grid">${tk.map(t => `<line x1="${padL}" x2="${W - padR}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${padL - 6}" y="${Y(t) + 4}" text-anchor="end">${escT(yf(t))}</text>`).join('')}</g>`;
    const every = Math.max(1, Math.ceil(N / Math.max(2, Math.floor(iw / 44))));
    g += `<g class="xl">${cats.map((c, i) => i % every === 0 ? `<text x="${padL + band * i + band / 2}" y="${H - 6}" text-anchor="middle">${escT(sp.xLabel ? sp.xLabel(c, i) : c)}</text>` : '').join('')}</g>`;
    const r = 2;
    cats.forEach((c, i) => {
      const cx = padL + band * i + band / 2; let x0 = cx - groupW / 2;
      if (sp.stacked) {
        let base = 0; const segs = sp.series.map((s, si) => ({ v: s.values[i] || 0, si })).filter(s => s.v > 0); const last = segs.length - 1;
        segs.forEach((sg, k) => { const y1 = Y(base + sg.v), y0 = Y(base); const h = Math.max(0, y0 - y1 - (k > 0 ? 2 : 0)); const yTop = y1; g += rectPath(x0, yTop, barW, k > 0 ? h : y0 - y1, k === last ? r : 0, sp.series[sg.si].color || SERIES[sg.si], `${sp.series[sg.si].cls || ''} ${mark(sp.series[sg.si].color || SERIES[sg.si])}`); base += sg.v; });
      } else sp.series.forEach((s, si) => { const v = s.values[i] || 0; if (v > 0) g += rectPath(x0 + si * (barW + 2), Y(v), barW, Y(0) - Y(v), r, s.color || SERIES[si], `${s.cls || ''} ${sp.series.length > 1 ? mark(s.color || SERIES[si]) : ''}`); });
      g += `<rect class="hitb" data-i="${i}" x="${padL + band * i}" y="0" width="${band}" height="${H}"/>`;
    });
    g += `<line class="base" x1="${padL}" x2="${W - padR}" y1="${Y(0)}" y2="${Y(0)}"/>`;
    el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}</svg>`;
  }
  function rectPath(x, y, w, h, r, color, cls) { if (h <= 0.5) return ''; r = Math.min(r, w / 2, h); return `<path class="bar${cls ? ' ' + cls : ''}" d="M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z" style="fill:${color}"/>`; }

  /* ---------- donut ---------- */
  function donut(items, opts = {}) {
    const total = items.reduce((a, b) => a + b.value, 0); const size = opts.size || 176, R = size / 2, rw = opts.ring || 22, r0 = R - rw;
    const fmt = opts.fmt || fmtNum; const id = 'dn' + (++n);
    let a = -Math.PI / 2; const gap = items.length > 1 ? 0.012 * Math.PI * 2 / 2 : 0;
    const paths = items.map((it, i) => {
      const frac = total ? it.value / total : 0; const a0 = a + gap, a1 = a + frac * Math.PI * 2 - gap; a += frac * Math.PI * 2;
      if (frac <= 0) return '';
      if (frac >= 0.9999) return `<circle class="arc" data-i="${i}" tabindex="0" cx="${R}" cy="${R}" r="${R - rw / 2}" style="fill:none;stroke:${it.color};stroke-width:${rw}px"/>`;
      const p = (rad, ang) => [R + rad * Math.cos(ang), R + rad * Math.sin(ang)]; const large = a1 - a0 > Math.PI ? 1 : 0;
      const [x0, y0] = p(R, a0), [x1, y1] = p(R, a1), [x2, y2] = p(r0, a1), [x3, y3] = p(r0, a0);
      return `<path class="arc ${items.length > 1 ? mark(it.color) : ''}" data-i="${i}" tabindex="0" d="M${x0},${y0}A${R},${R} 0 ${large},1 ${x1},${y1}L${x2},${y2}A${r0},${r0} 0 ${large},0 ${x3},${y3}Z" style="fill:${it.color}"/>`;
    }).join('');
    specs.set(id, { kind: 'donut', items, total, fmt, label: opts.label });
    const legend = `<ol class="dn-list">${items.map((it, i) => `<li data-i="${i}"><i class="${items.length > 1 ? mark(it.color) : ''}" style="background:${it.color}"></i><span class="dn-l">${escT(it.label)}</span><span class="dn-v">${escT(fmt(it.value))}</span><span class="dn-p">${total ? Math.round(it.value / total * 100) : 0}%</span></li>`).join('')}</ol>`;
    return `<div class="donut" data-did="${id}"><div class="dn-svg" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${escT(opts.label || 'Breakdown')}">${paths}</svg><div class="dn-c"><b>${escT(opts.centerValue != null ? opts.centerValue : fmt(total))}</b><span>${escT(opts.centerLabel || 'Total')}</span></div></div>${legend}</div>`;
  }

  /* ---------- calendar heatmap / state grid ---------- */
  function heatmap(days, opts = {}) {
    // days: [{date, cls, tip}] covering whole weeks (Mon..Sun); renders 7 rows x weeks columns
    const id = 'hm' + (++n); const weeks = Math.ceil(days.length / 7); const cell = opts.cell || 13, gapc = opts.gap || 3;
    const W = weeks * (cell + gapc) + 18, H = 7 * (cell + gapc) + (opts.months === false ? 0 : 14);
    const top = opts.months === false ? 0 : 14; let g = '';
    const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    let lastM = -1; const marks = [];
    for (let w = 0; w < weeks; w++) { const d0 = days[w * 7]; if (!d0) continue; const m = +d0.date.slice(5, 7) - 1; if (m !== lastM) { marks.push([w, m]); lastM = m; } }
    const minCols = Math.ceil(26 / (cell + gapc));
    if (opts.months !== false) marks.forEach(([w, m], k) => { const next = marks[k + 1]; if (next && next[0] - w < minCols) return; if (weeks - w < minCols && k > 0) return; g += `<text x="${18 + w * (cell + gapc)}" y="10" class="hm-m">${MON[m]}</text>`; });
    ['M', '', 'W', '', 'F', '', ''].forEach((t, r) => { if (t) g += `<text x="0" y="${top + r * (cell + gapc) + cell - 2}" class="hm-d">${t}</text>`; });
    days.forEach((d, k) => { const w = Math.floor(k / 7), r = k % 7; if (!d) return; g += `<rect class="hm ${d.cls || ''}" data-i="${k}" x="${18 + w * (cell + gapc)}" y="${top + r * (cell + gapc)}" width="${cell}" height="${cell}" ${d.fill ? `style="fill:${d.fill}"` : ''}/>`; });
    specs.set(id, { kind: 'heat', days });
    return `<div class="heat" data-hid="${id}"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${escT(opts.label || 'Calendar')}">${g}</svg></div>`;
  }

  /* ---------- small static marks ---------- */
  function spark(values, opts = {}) {
    const vals = values.filter(v => v != null); if (vals.length < 2) return `<svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"></svg>`;
    const w = 100, h = 28, mn = opts.min != null ? opts.min : Math.min(...vals), mx = opts.max != null ? opts.max : Math.max(...vals);
    let d = '', started = false, last = null; values.forEach((v, i) => { if (v == null) { started = false; return; } const x = i / (values.length - 1) * w, y = h - 3 - (mx === mn ? 0.5 : (v - mn) / (mx - mn)) * (h - 6); d += (started ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1); started = true; last = [x, y]; });
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" style="stroke:${opts.color || 'var(--accent)'}" vector-effect="non-scaling-stroke"/></svg>`;
  }
  function ring(frac, opts = {}) {
    const p = Math.max(0, Math.min(1, frac || 0)); const sz = opts.size || 64;
    return `<div class="ring${opts.cls ? ' ' + opts.cls : ''}" style="--p:${p};--sz:${sz}px" role="img" aria-label="${escT(opts.label || '')} ${Math.round(p * 100)}%"><span>${opts.inner != null ? escT(opts.inner) : Math.round(p * 100) + '%'}</span></div>`;
  }
  function segbar(items, opts = {}) {
    const total = items.reduce((a, b) => a + b.value, 0) || 1;
    return `<div class="segbar${opts.tall ? ' tall' : ''}" role="img" aria-label="${escT(opts.label || '')}">${items.filter(it => it.value > 0).map(it => `<span style="flex:${it.value};background:${it.color}" data-tip="${escT(it.label)}|${escT(it.text || it.value)}">${opts.tall && it.value / total > 0.12 ? `<em>${escT(it.short || it.value)}</em>` : ''}</span>`).join('')}</div>`;
  }

  /* ---------- tooltip ---------- */
  const Tip = {
    el: null,
    ensure() { if (!this.el) { this.el = document.createElement('div'); this.el.className = 'chart-tip'; this.el.hidden = true; this.el.setAttribute('role', 'status'); document.body.appendChild(this.el); } return this.el; },
    show(x, y, title, rows) {
      const el = this.ensure(); el.textContent = '';
      if (title) { const t = document.createElement('div'); t.className = 'tt-h'; t.textContent = title; el.appendChild(t); }
      rows.forEach(r => { const row = document.createElement('div'); row.className = 'tt-r'; const k = document.createElement('i'); k.className = `${r.line ? 'tt-line' : 'tt-box'} ${rows.length > 1 || r.mark ? mark(r.color) : ''}`; k.style.background = r.color || 'var(--accent)'; const v = document.createElement('b'); v.textContent = r.value; const l = document.createElement('span'); l.textContent = r.label || ''; row.append(k, v, l); el.appendChild(row); });
      el.hidden = false; const w = el.offsetWidth, h = el.offsetHeight; const vw = window.innerWidth;
      let left = x + 12; if (left + w > vw - 8) left = x - w - 12; left = Math.max(8, left); let top = y - h - 10; if (top < 8) top = y + 16;
      el.style.left = left + 'px'; el.style.top = top + 'px';
    },
    hide() { if (this.el) this.el.hidden = true; },
  };

  /* ---------- hydration & interaction ---------- */
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(entries => entries.forEach(en => { const el = en.target; const w = Math.round(en.contentRect.width); if (w && w !== el._w) draw(el); })) : null;
  function draw(el) {
    const sp = specs.get(el.dataset.cid); if (!sp) return; const W = Math.max(160, Math.round(el.clientWidth || 300)); el._w = W;
    try { if (sp.kind === 'line') drawLine(el, sp, W); else if (sp.kind === 'bars') drawBars(el, sp, W); } catch (e) { console.error('chart', e); el.innerHTML = '<div class="small muted">Chart unavailable</div>'; }
  }
  function hydrate(root = document) {
    root.querySelectorAll('.chart[data-cid]').forEach(el => { if (!el._bound) { el._bound = true; bind(el); if (ro) ro.observe(el); } draw(el); });
    root.querySelectorAll('.donut[data-did]').forEach(el => { if (!el._bound) { el._bound = true; bindDonut(el); } });
    root.querySelectorAll('.heat[data-hid]').forEach(el => { if (!el._bound) { el._bound = true; bindHeat(el); } });
  }
  function bind(el) {
    const sp = () => specs.get(el.dataset.cid);
    const idxAt = clientX => { const s = sp(); const geo = el._geo; const r = el.getBoundingClientRect(); if (s.kind === 'line' && geo) { const x = clientX - r.left - geo.padL; return Math.max(0, Math.min(geo.N - 1, Math.round(x / (geo.iw / Math.max(1, geo.N - 1))))); } return null; };
    el.addEventListener('pointermove', e => {
      const s = sp(); if (!s) return;
      if (s.kind === 'line') { const i = idxAt(e.clientX); el._hi = i; lineHover(el, s, i); }
      else if (s.kind === 'bars') { const hb = e.target.closest('.hitb'); el.querySelectorAll('.bar.lift').forEach(b => b.classList.remove('lift')); if (!hb) { Tip.hide(); return; } const i = +hb.dataset.i; barTip(el, s, i, e.clientX, e.clientY); }
    });
    el.addEventListener('pointerleave', () => { const s = sp(); if (s && s.kind === 'line') lineHover(el, s, null); Tip.hide(); });
    el.addEventListener('keydown', e => {
      const s = sp(); if (!s) return; const N = s.x.length; if (!/Arrow(Left|Right)|Home|End/.test(e.key)) return; e.preventDefault();
      let i = el._hi == null ? N - 1 : el._hi; if (e.key === 'ArrowLeft') i = Math.max(0, i - 1); else if (e.key === 'ArrowRight') i = Math.min(N - 1, i + 1); else if (e.key === 'Home') i = 0; else i = N - 1; el._hi = i;
      if (s.kind === 'line') lineHover(el, s, i); else { const r = el.getBoundingClientRect(); const band = (r.width - (s.padL || 36) - 10) / N; barTip(el, s, i, r.left + (s.padL || 36) + band * i + band / 2, r.top + 20); }
    });
    el.addEventListener('blur', () => { const s = sp(); if (s && s.kind === 'line') lineHover(el, s, null); Tip.hide(); });
  }
  function barTip(el, s, i, x, y) { const rows = s.series.map((ser, si) => ({ color: ser.color || SERIES[si], value: (s.tipFmt || s.yFmt || fmtNum)(ser.values[i] || 0), label: ser.name })).filter((r, si) => s.tipAll || s.series[si].values[i]); Tip.show(x, y, s.xTip ? s.xTip(s.x[i], i) : (s.xLabel ? s.xLabel(s.x[i], i) : s.x[i]), rows.length ? rows : [{ value: '0', label: '' }]); }
  function bindDonut(el) {
    const sp = specs.get(el.dataset.did); if (!sp) return;
    const tip = (i, x, y) => { const it = sp.items[i]; if (!it) return; el.querySelectorAll('.arc').forEach(a => a.classList.toggle('dim', +a.dataset.i !== i)); el.querySelectorAll('.dn-list li').forEach(li => li.classList.toggle('on', +li.dataset.i === i)); Tip.show(x, y, it.label, [{ color: it.color, mark: sp.items.length > 1, value: sp.fmt(it.value), label: `${sp.total ? Math.round(it.value / sp.total * 100) : 0}% of total` }]); };
    const clear = () => { el.querySelectorAll('.arc').forEach(a => a.classList.remove('dim')); el.querySelectorAll('.dn-list li').forEach(li => li.classList.remove('on')); Tip.hide(); };
    el.addEventListener('pointermove', e => { const a = e.target.closest('.arc, .dn-list li'); if (!a) return clear(); tip(+a.dataset.i, e.clientX, e.clientY); });
    el.addEventListener('pointerleave', clear);
    el.addEventListener('focusin', e => { const a = e.target.closest('.arc'); if (!a) return; const r = a.getBoundingClientRect(); tip(+a.dataset.i, r.left + r.width / 2, r.top); });
    el.addEventListener('focusout', clear);
  }
  function bindHeat(el) {
    const sp = specs.get(el.dataset.hid); if (!sp) return;
    el.addEventListener('pointermove', e => { const c = e.target.closest('.hm'); if (!c) return Tip.hide(); const d = sp.days[+c.dataset.i]; if (!d) return; Tip.show(e.clientX, e.clientY, d.title || d.date, (d.rows || [{ value: d.tip || '', label: '' }])); });
    el.addEventListener('pointerleave', () => Tip.hide());
  }
  // generic data-tip hover (segmented bars, small marks)
  document.addEventListener('pointerover', e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (!t) return; const [label, value] = String(t.dataset.tip).split('|'); const r = t.getBoundingClientRect(); Tip.show(r.left + r.width / 2, r.top, label, [{ value: value || '', label: '', color: getComputedStyle(t).backgroundColor }]); });
  document.addEventListener('pointerout', e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t && !t.contains(e.relatedTarget)) Tip.hide(); });
  window.addEventListener('scroll', () => Tip.hide(), { passive: true, capture: true });

  return {
    SERIES, mark,
    line(spec, opts) { return figure('line', spec, opts); },
    bars(spec, opts) { return figure('bars', spec, opts); },
    donut, heatmap, spark, ring, segbar, hydrate, tip: Tip, fmtNum,
    reset() { specs.clear(); },
  };
})();

