/* Runs before the first paint, and is the one place that knows the themes. The choice belongs to this device,
   so it is never synced. A new device starts in Life Hub, following the device's light or dark. Life Hub also has a light and a dark version, or follows the device ("system"), and can
   take one to three picked colours ("tint"): a gradient behind the page, the accent from the first colour, and grain. */
var Look = (function () {
  var THEMES = {
    locked: { label: 'Locked In', bar: { dark: '#050505' } },
    lifehub: { label: 'Life Hub', bar: { light: '#f5f3ee', dark: '#1e201e' } },
  };
  var MODES = { light: 'Light', dark: 'Dark', system: 'System' };
  var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var light = window.matchMedia('(prefers-color-scheme: light)');
  var theme = 'lifehub', mode = 'system', colors = { pts: [], grain: 0 }, shownTint = [];
  function read(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function save(key, v) { try { localStorage.setItem(key, v); } catch (e) { /* storage blocked: it lasts until the app closes */ } }
  function meta(name, v) { var m = document.querySelector('meta[name="' + name + '"]'); if (m) m.setAttribute('content', v); }

  /* ---------- colour maths ---------- */
  function rgb(h, s, l) { // hsl (0-360, 0-1, 0-1) to [r, g, b] 0-255
    var c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2, r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  }
  function lin(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function lum(c) { return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); }
  function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function hex(c) { return '#' + c.map(function (v) { return (v < 16 ? '0' : '') + v.toString(16); }).join(''); }
  /* The lightness closest to `from` (walking towards `to`) where ok() holds. */
  function fit(h, s, from, to, ok) { var steps = 200; for (var i = 0; i <= steps; i++) { var l = from + (to - from) * i / steps; var c = rgb(h, s, l); if (ok(c)) return c; } return rgb(h, s, to); }
  // The darkest page (light) or lightest page (dark) on which every text colour Life Hub puts straight on the page
  // still reaches 4.5:1 is 0.828 and 0.0336 (worked out from its palette); these keep a margin for the grain and for
  // the slight dip in the middle of a gradient.
  var PAPER = 0.86, NIGHT = 0.028;
  var SURFACE = { light: [255, 254, 251], dark: [38, 41, 38] }, ON = { light: [255, 255, 255], dark: [24, 32, 26] };
  function tintVars(shown) {
    var dark = shown === 'dark';
    // Grain is drawn with "overlay" from the strongest speck to none: in light it can darken a colour to
    // v - g(255 - v), in dark lighten it to v(1 + g). The specks have to stay readable too, so more grain means
    // paler (light) or deeper (dark) colours.
    var g = Math.round(colors.grain * 100) / 100 * (dark ? 0.45 : 1);
    var speck = function (c) { return c.map(function (v) { return Math.round(dark ? Math.min(255, v * (1 + g)) : v - g * (255 - v)); }); };
    var cols = colors.pts.map(function (p) {
      return dark ? fit(p[0], p[1], 0.5, 0, function (c) { return lum(c) <= NIGHT && lum(speck(c)) <= 0.031; })
        : fit(p[0], p[1], 0.5, 1, function (c) { return lum(c) >= PAPER && lum(speck(c)) >= 0.835; });
    });
    var h = colors.pts[0][0], s = Math.min(0.6, Math.max(0.18, colors.pts[0][1]));
    // the accent: as much colour as still reads, with white (light) or near-black (dark) on it, and as link text
    var accent = dark ? fit(h, s, 0.3, 0.85, function (c) { return ratio(c.map(function (v) { return Math.round(v * 0.95); }), ON.dark) >= 4.6; }) /* still readable when hover dims it 5% */ : fit(h, s, 0.7, 0.2, function (c) { return ratio(c, ON.light) >= 4.6; });
    var soft = dark ? rgb(h, s * 0.5, 0.17) : rgb(h, s * 0.6, 0.92);
    // links and selected items in the accent sit on cards, on the soft accent and on the page itself: readable on all of them
    var backs = [dark ? SURFACE.dark : SURFACE.light, soft].concat(cols, cols.map(speck));
    var reads = function (c) { return backs.every(function (b) { return ratio(c, b) >= 4.6; }); };
    var ink = dark ? fit(h, s, 0.4, 0.95, reads) : fit(h, s, 0.6, 0.1, reads);
    var c = cols.map(hex), bg;
    // the main colour leads from the top left; the others come in towards the bottom and the top right
    if (c.length === 1) bg = 'linear-gradient(' + c[0] + ',' + c[0] + ')';
    else if (c.length === 2) bg = 'linear-gradient(155deg,' + c[0] + ' 15%,' + c[1] + ' 100%)';
    else bg = 'radial-gradient(ellipse 70% 60% at 100% 0%,' + c[2] + ' 0%,transparent 100%),linear-gradient(155deg,' + c[0] + ' 15%,' + c[1] + ' 100%)';
    shownTint = c;
    return { '--bg': c[0], '--tint-bg': bg, '--accent': hex(accent), '--accent-ink': hex(ink), '--focus': hex(ink), '--accent-soft': hex(soft),
      '--accent-ring': 'rgba(' + accent.join(',') + ',.35)', '--grain': String(g) };
  }
  var TINT_KEYS = ['--bg', '--tint-bg', '--accent', '--accent-ink', '--focus', '--accent-soft', '--accent-ring', '--grain'];

  function apply() {
    var bar = THEMES[theme].bar, root = document.documentElement;
    var shown = !bar.light ? 'dark' : mode === 'system' ? (light.matches ? 'light' : 'dark') : mode;
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-mode', shown);
    TINT_KEYS.forEach(function (k) { root.style.removeProperty(k); }); shownTint = [];
    var color = bar[shown];
    if (theme === 'lifehub' && colors.pts.length) {
      var v = tintVars(shown); for (var k in v) root.style.setProperty(k, v[k]);
      root.setAttribute('data-tint', ''); color = v['--bg'];
    } else root.removeAttribute('data-tint');
    meta('theme-color', color);
    meta('color-scheme', shown);
    meta('apple-mobile-web-app-status-bar-style', shown === 'light' ? 'default' : 'black');
  }
  function clean(c) {
    var pts = (c && Array.isArray(c.pts) ? c.pts : []).filter(function (p) { return Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]); }).slice(0, 3)
      .map(function (p) { return [((+p[0] % 360) + 360) % 360, Math.min(1, Math.max(0, +p[1]))]; });
    var g = c && isFinite(c.grain) ? Math.min(1, Math.max(0, +c.grain)) : 0;
    return { pts: pts, grain: g, harmony: c && typeof c.harmony === 'string' ? c.harmony.slice(0, 20) : '' };
  }
  if (own(THEMES, read('station.theme'))) theme = read('station.theme');
  if (own(MODES, read('station.mode'))) mode = read('station.mode');
  try { colors = clean(JSON.parse(read('station.colors') || 'null')); } catch (e) { colors = clean(null); }
  window.__hubSidebar = read('station.sidebar');
  light.addEventListener('change', apply);
  apply();
  return {
    THEMES: THEMES,
    MODES: MODES,
    theme: function () { return theme; },
    mode: function () { return mode; },
    hasModes: function () { return !!THEMES[theme].bar.light; },
    setTheme: function (t) { if (own(THEMES, t)) { theme = t; save('station.theme', t); apply(); } },
    setMode: function (m) { if (own(MODES, m)) { mode = m; save('station.mode', m); apply(); } },
    colors: function () { return { pts: colors.pts.map(function (p) { return p.slice(); }), grain: colors.grain, harmony: colors.harmony }; },
    /* keep: false while dragging, so the device only saves once at the end */
    setColors: function (c, keep) { colors = clean(c); if (keep !== false) save('station.colors', JSON.stringify(colors)); apply(); },
    tintColors: function () { return shownTint.slice(); },
    preview: function (h, s) { return hex(rgb(h, s, 0.5)); },
  };
})();
