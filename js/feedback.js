/* ===== feedback.js ===== */
/* Feature requests: a short form that Station's server emails to support (server/feedback.ts). */
'use strict';

const FR_KINDS = [
  ['addon', 'A new add-on', 'e.g. Scholarship tracker'],
  ['connection', 'Connect another app or service', 'e.g. Canvas grades'],
  ['change', 'Change something that’s here', 'e.g. Bigger buttons on the calendar'],
  ['problem', 'Something’s broken', 'e.g. Photos won’t upload'],
];
function deviceName() {
  const u = navigator.userAgent;
  const os = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : /Linux/.test(u) ? 'Linux' : 'Other';
  const br = /Edg\//.test(u) ? 'Edge' : /Firefox\//.test(u) ? 'Firefox' : /Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'Browser';
  const app = matchMedia('(display-mode: standalone)').matches || navigator.standalone ? ', home-screen app' : '';
  return `${os}, ${br}${app}, ${innerWidth}×${innerHeight}`;
}
function featureFormHtml(kind) {
  const email = (Account.session() || {}).email || '';
  return `<div class="stack" id="frForm">
    <fieldset class="field"><legend>What kind of request?</legend><div class="stack-s">${FR_KINDS.map(([k, l]) => `<label class="check"><input type="radio" name="frKind" value="${k}" ${k === kind ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>
    <div class="field"><label for="frTitle">Short title</label><input class="input" id="frTitle" maxlength="120" placeholder="${esc((FR_KINDS.find(x => x[0] === kind) || FR_KINDS[0])[2])}"></div>
    <div class="field"><label for="frDetails">What should it do?</label><textarea class="textarea" id="frDetails" rows="4" maxlength="5000" placeholder="What you’d use it for, and what bugs you today."></textarea></div>
    <div class="field"><label for="frTracks">What would it keep track of? <span class="muted">(optional)</span></label><textarea class="textarea" id="frTracks" rows="2" maxlength="2000" placeholder="e.g. name, amount, deadline, status, essay prompt"></textarea></div>
    <div class="field"><label for="frConnects">Should it connect to anything? <span class="muted">(optional)</span></label><input class="input" id="frConnects" maxlength="500" placeholder="e.g. Canvas, Google Classroom, my bank"></div>
    <div class="field"><label for="frOften">How often would you use it?</label><select class="select" id="frOften"><option value="">Not sure</option><option value="daily">Every day</option><option value="weekly">Every week</option><option value="sometimes">Now and then</option></select></div>
    <label class="check"><input type="checkbox" id="frReply" ${email ? 'checked' : 'disabled'}><span>Include my email${email ? ` (${esc(email)})` : ''} so Neeor can reply</span></label>
    <p class="tiny faint">Goes to support@neeorlab.dev. Also sent: Station version, theme, add-ons you use, and your device (${esc(deviceName())}). Nothing else from your account.</p>
    <div class="notice warn small" id="frMsg" hidden></div>
  </div>`;
}
let featurePanel = null;
Object.assign(Actions, {
  featureRequest(d) {
    featurePanel = Modal.open({ title: 'Request a feature', html: featureFormHtml(d.kind || 'addon'), foot: '<button class="btn" type="button" data-close>Cancel</button><button class="btn primary" type="button" data-act="frSend">Send request</button>' });
    featurePanel.el.addEventListener('change', e => { const k = e.target.closest('[name="frKind"]'); if (k) $('#frTitle', featurePanel.el).placeholder = (FR_KINDS.find(x => x[0] === k.value) || FR_KINDS[0])[2]; });
  },
  async frSend(d, btn) {
    const p = featurePanel && featurePanel.el; if (!p || !$('#frForm', p)) return;
    const msg = $('#frMsg', p); const say = t => { msg.textContent = t; msg.hidden = !t; };
    const val = id => $(id, p).value.trim();
    if (!val('#frTitle') || !val('#frDetails')) return say('Add a short title and what it should do.');
    let version = ''; try { version = (await (await fetch('/config.json', { cache: 'no-store' })).json()).version || ''; } catch (e) {}
    const body = { kind: ($('[name="frKind"]:checked', p) || {}).value || 'addon', title: val('#frTitle'), details: val('#frDetails'), tracks: val('#frTracks'), connects: val('#frConnects'), often: $('#frOften', p).value, reply: $('#frReply', p).checked,
      context: { version, theme: Look.theme() + (Look.hasModes() ? '-' + Look.mode() : ''), addons: Addons.chosen(), device: deviceName(), page: App.route || '' } };
    if (btn) btn.disabled = true; say('');
    try { await Supa.api('POST', '/feedback', body); }
    catch (e) { say(e.message || 'Your request couldn’t be sent right now. Try again later.'); if (btn) btn.disabled = false; return; }
    $('.modal-body', p).innerHTML = `<div class="stack-s"><h3>Thanks!</h3><p class="small">Your request is on its way to Neeor.${body.reply ? ' Any reply will come to your email.' : ''}</p></div>`;
    const foot = $('.modal-foot', p); if (foot) foot.innerHTML = '<button class="btn primary" type="button" data-close>Done</button>';
  },
});
