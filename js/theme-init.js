/* Runs before the first paint. The theme belongs to this device, so it is never synced.
   Keep the ids, default and bar colours in step with App.THEMES in core.js. */
(function () {
  var theme = 'locked';
  try {
    if (localStorage.getItem('station.theme') === 'mission') theme = 'mission';
    window.__hubSidebar = localStorage.getItem('station.sidebar');
  } catch (e) { /* storage blocked: use the default */ }
  document.documentElement.setAttribute('data-theme', theme);
  var bar = document.querySelector('meta[name="theme-color"]');
  if (bar) bar.setAttribute('content', theme === 'mission' ? '#0a0e13' : '#050505');
})();
