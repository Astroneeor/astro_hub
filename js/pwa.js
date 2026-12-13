if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(reg => {
      const check = () => reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
      setInterval(check, 30 * 60 * 1000);
    }).catch(() => {});
    // A new version never reloads under your fingers: it waits until the app is in the background
    // (your place is saved and reopened), or until the next time you open it.
    // The very first install also "changes the controller", but this page is already that version.
    let first = !navigator.serviceWorker.controller, pending = false, reloaded = false;
    const reloadNow = () => { if (reloaded || !$('#account').hidden) return; reloaded = true; try { RecordView.flush(); Session.write(); } catch (e) {} location.reload(); };
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (first) { first = false; return; } if (document.hidden) reloadNow(); else pending = true; });
    document.addEventListener('visibilitychange', () => { if (pending && document.hidden) reloadNow(); });
  });
}
