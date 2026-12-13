/* Runs before the first paint, and is the one place that knows the themes. The choice belongs to this device,
   so it is never synced. Life Hub also has a light and a dark version, or follows the device ("system"). */
var Look = (function () {
  var THEMES = {
    locked: { label: 'Locked In', bar: { dark: '#050505' } },
    mission: { label: 'Mission Control', bar: { dark: '#0a0e13' } },
    lifehub: { label: 'Life Hub', bar: { light: '#f5f3ee', dark: '#1e201e' } },
  };
  var MODES = { light: 'Light', dark: 'Dark', system: 'System' };
  var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var light = window.matchMedia('(prefers-color-scheme: light)');
  var theme = 'locked', mode = 'system';
  function read(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function save(key, v) { try { localStorage.setItem(key, v); } catch (e) { /* storage blocked: it lasts until the app closes */ } }
  function meta(name, v) { var m = document.querySelector('meta[name="' + name + '"]'); if (m) m.setAttribute('content', v); }
  function apply() {
    var bar = THEMES[theme].bar;
    var shown = !bar.light ? 'dark' : mode === 'system' ? (light.matches ? 'light' : 'dark') : mode;
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-mode', shown);
    meta('theme-color', bar[shown]);
    meta('color-scheme', shown);
    meta('apple-mobile-web-app-status-bar-style', shown === 'light' ? 'default' : 'black');
  }
  if (own(THEMES, read('station.theme'))) theme = read('station.theme');
  if (own(MODES, read('station.mode'))) mode = read('station.mode');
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
  };
})();
