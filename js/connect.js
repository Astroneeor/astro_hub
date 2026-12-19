/* ===== connect.js ===== */
/* Connected assistants: access keys that let an assistant or a script work with chosen parts of Station (server/connections.ts).
   The card shows only where the server has this turned on. A key is shown once, when it is made, and never kept here. */
'use strict';

const SHARE = [{ value: 'projects', label: 'Projects' }, { value: 'tasks', label: 'Tasks' }, { value: 'notes', label: 'Notes' }, { value: 'journal', label: 'Journal notes' }];
const KEY_DAYS = [{ value: '', label: 'Until I turn it off' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: '365', label: '1 year' }];

const Connect = {
  on: false, list: [], busy: false,
  async load() {
    try { const r = await (await Supa.api('GET', '/connections')).json(); this.on = r.on === true; this.list = r.connections || []; } catch (e) { return; } // offline: leave the card as it was
    this.draw();
  },
  draw() { const el = $('#connectCard'); if (el) el.outerHTML = connectCard(); },
  address() { return location.origin + '/mcp'; },
  /* what LM Studio (and other apps that copied its format) want in mcp.json */
  settings(key) { return JSON.stringify({ mcpServers: { station: { url: this.address(), headers: { Authorization: 'Bearer ' + key } } } }, null, 2); },
  async make(v, h) {
    if (this.busy) return; this.busy = true;
    try {
      // "today" in the answers follows the time zone in Settings, so make sure one is saved
      if (!Store.single('settings').tz) Settings.set({ tz: Settings.get().tz });
      const made = await (await Supa.api('POST', '/connections', Object.assign({ name: v.name, sections: v.sections, write: v.write === 'yes' }, v.days ? { days: Number(v.days) } : {}))).json();
      h.close(); showKey(made); this.load();
    } catch (e) { toast(e.message || 'Couldn’t create the key'); }
    this.busy = false;
  },
};

function connectCard() {
  if (!Connect.on) return '<div id="connectCard" hidden></div>';
  const day = s => new Date(s).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  const row = c => {
    const over = c.expiresAt && Date.parse(c.expiresAt) <= Date.now();
    const bits = [c.sections.map(s => (SHARE.find(x => x.value === s) || { label: s }).label).join(', '), c.write ? 'can edit' : 'read only', c.lastUsedAt ? `last used ${day(c.lastUsedAt)}` : 'not used yet'];
    if (c.expiresAt) bits.push(over ? 'expired' : `until ${day(c.expiresAt)}`);
    return `<div class="item"><div class="body"><div class="title">${esc(c.name)}</div><div class="meta">${esc(bits.join(' · '))}</div></div><button class="btn ghost sm" type="button" data-act="connectOff" data-id="${esc(c.id)}" aria-label="Turn off ${esc(c.name)}">Turn off</button></div>`;
  };
  return `<div class="card stack" id="connectCard"><h3>Connected assistants</h3>
    <p class="small muted">Let an AI assistant or a script read the parts of Station you pick and, if you allow it, add and edit. It can never delete anything.</p>
    ${Connect.list.length ? `<div class="list">${Connect.list.map(row).join('')}</div>` : ''}
    <div class="row"><button class="btn" type="button" data-act="connectNew">${icon('plus')} Create access key</button></div>
    <p class="tiny faint">A cloud assistant receives what you share with it. A local model keeps it on your computer.</p></div>`;
}

function showKey(made) {
  const box = (id, label, value, rows) => `<div class="field"><label for="${id}">${label}</label>${rows ? `<textarea class="input" id="${id}" rows="${rows}" readonly spellcheck="false">${esc(value)}</textarea>` : `<input class="input" id="${id}" readonly value="${esc(value)}">`}<div class="row"><button class="btn sm" type="button" data-act="copy" data-sel="#${id}">${icon('copy')} Copy</button></div></div>`;
  Modal.open({ title: `Key for ${made.name}`, html: `<div class="stack">
    <div class="notice warn">Copy this now. Station won’t show it again. Anyone who has it can read ${made.write ? 'and change ' : ''}what you picked.</div>
    ${box('ckKey', 'Access key', made.key)}
    ${box('ckUrl', 'Address for assistants (MCP)', Connect.address())}
    <details class="disclose small"><summary>LM Studio, for a model on your own computer</summary><ol class="howto"><li>In LM Studio, open <strong>Program → Install → Edit mcp.json</strong>.</li><li>Paste this and save. If the file already has servers in it, add only the “station” part.</li><li>Start a chat with a model that can use tools, such as Qwen, and turn on <strong>station</strong>.</li></ol>${box('ckLm', 'For mcp.json', Connect.settings(made.key), 10)}</details>
    <details class="disclose small"><summary>Scripts</summary><p>Send the key as <code>Authorization: Bearer …</code> to ${esc(location.origin)}/v1/overview, /projects, /tasks, /notes or /search?q=…</p></details></div>`,
    foot: '<button class="btn primary" type="button" data-close>Done</button>' });
}

Object.assign(Actions, {
  connectNew() {
    formModal({ title: 'Create access key', submitLabel: 'Create key', values: { sections: ['projects', 'tasks', 'notes'], write: '', days: '90' },
      fields: [
        { key: 'name', label: 'What is it for?', required: true, placeholder: 'e.g. Qwen on my laptop' },
        { key: 'sections', label: 'What can it see?', type: 'multiselect', options: SHARE, required: true, help: Addons.on('islam') ? 'Notes from your Islam page are never included.' : '' },
        { key: 'write', label: 'What can it do?', type: 'select', options: [{ value: '', label: 'Only read' }, { value: 'yes', label: 'Read, add and edit' }], help: 'Editing lets an assistant set up your projects and tasks for you. It can never delete, and what it adds or edits is marked. Only allow it for an assistant you trust, and keep its “ask before each change” setting on.' },
        { key: 'days', label: 'How long does it work?', type: 'select', options: KEY_DAYS },
      ],
      onSave(v, h) { if (v.name.trim().length > 60) { toast('Use a shorter name'); return false; } if (v.write && !v.days) { toast('A key that can edit needs an end date'); return false; } Connect.make(v, h); return false; } });
  },
  async connectOff(d) {
    const c = Connect.list.find(x => x.id === d.id); if (!c) return;
    if (!await confirmDialog({ title: `Turn off ${c.name}?`, text: 'Its key stops working right away and can’t be turned back on.', confirmLabel: 'Turn off' })) return;
    try { await Supa.api('DELETE', '/connections/' + c.id); toast('Turned off'); } catch (e) { toast(e.message || 'Couldn’t turn it off'); }
    Connect.load();
  },
});
