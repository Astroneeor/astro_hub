/* ===== pending.js ===== */
/* Pending money: what friends owe you, and what you still owe. It doesn't count as income or spending
   until it's actually paid — then one tap turns it into a real transaction. */
'use strict';

const Pending = {
  open() { return Store.all('pending').filter(p => p.status !== 'settled').sort((a, b) => (a.dueDate || '9999') < (b.dueDate || '9999') ? -1 : 1); },
  settled() { return Store.all('pending').filter(p => p.status === 'settled').sort(byKey('settledDate', -1)); },
  totals() { const o = Pending.open(); return { toMe: o.filter(p => p.direction === 'in').reduce((s, p) => s + (p.amount || 0), 0), byMe: o.filter(p => p.direction === 'out').reduce((s, p) => s + (p.amount || 0), 0), nIn: o.filter(p => p.direction === 'in').length, nOut: o.filter(p => p.direction === 'out').length }; },
  isIncomeCat(c) { return INCOME_CATEGORIES.includes(c); },
  /* the transaction it becomes once paid: a friend paying you back for dinner lowers your "Eating out" spending */
  txFor(p, date) {
    const desc = p.description ? `${p.person ? p.person + ' — ' : ''}${p.description}` : (p.person || 'Pending payment');
    if (p.direction === 'in') return Pending.isIncomeCat(p.category) ? { type: 'Income', category: p.category, amount: p.amount, date, description: desc } : { type: 'Expense', category: p.category || 'Other', refund: true, amount: p.amount, date, description: desc, note: 'Paid back' };
    return { type: 'Expense', category: p.category || 'Other', amount: p.amount, date, description: desc };
  },
  label(p) { return p.direction === 'in' ? `${p.person || 'Someone'} owes you` : `You owe ${p.person || 'someone'}`; },
};
Schemas.pending = {
  label: 'Pending payment', titleKey: 'person', titlePlaceholder: 'Who? e.g. Sara',
  defaults: () => ({ direction: 'in', status: 'open', category: 'Eating out', created: D.today() }),
  fields: rec => [
    { key: 'person', label: 'Person', required: true, placeholder: 'e.g. Sara' },
    { key: 'direction', label: 'Direction', type: 'select', options: [{ value: 'in', label: 'They owe me' }, { value: 'out', label: 'I owe them' }] },
    { key: 'amount', label: 'Amount (CAD)', type: 'money', required: true, min: 0, placeholder: '0.00' },
    { key: 'description', label: 'What for', placeholder: 'e.g. dinner at Kinjo, concert ticket' },
    { key: 'category', label: 'Category', type: 'select', options: () => categories().concat(INCOME_CATEGORIES), help: 'When paid back, money owed to you lowers this category’s spending (or counts as income if you pick an income category)' },
    { key: 'dueDate', label: 'Expected by (optional)', type: 'date' },
    { key: 'note', label: 'Note', type: 'textarea', rows: 2, more: true },
  ],
  validate(m) { if (!(m.amount > 0)) return 'Enter an amount greater than zero'; return null; },
  menu(p) { return p.status === 'settled' ? [{ label: 'Mark as not paid yet', icon: 'refresh', act: () => Actions.pendReopen({ id: p.id }) }] : [{ label: p.direction === 'in' ? 'Mark received' : 'Mark paid', icon: 'check', act: () => Actions.pendSettle({ id: p.id }) }]; },
};
function pendingRow(p) {
  const late = p.dueDate && p.dueDate < D.today() && p.status !== 'settled';
  return `<div class="item pend ${p.direction} ${p.status === 'settled' ? 'done' : ''}"><span class="pend-ic" aria-hidden="true">${icon(p.direction === 'in' ? 'down' : 'up')}</span><div class="body"><div class="title" data-act="edit" data-col="pending" data-id="${p.id}">${esc(Pending.label(p))}</div><div class="meta">${esc(p.description || p.category || '')}${p.dueDate ? ` · ${late ? '<span style="color:var(--danger)">' : ''}expected ${esc(D.rel(p.dueDate))}${late ? '</span>' : ''}` : ''}${p.status === 'settled' ? ` · ${p.direction === 'in' ? 'received' : 'paid'} ${esc(D.rel(p.settledDate))}` : ''}</div></div><strong class="num pend-amt">${p.direction === 'in' ? '+' : '−'}${money(p.amount)}</strong>${p.status === 'settled' ? '' : `<button class="btn sm" type="button" data-act="pendSettle" data-id="${p.id}">${p.direction === 'in' ? 'Received' : 'Paid'}</button>`}${menuBtn('pending', p.id)}</div>`;
}
function pendingCard() {
  const o = Pending.open(); const t = Pending.totals();
  return `<div class="card"><div class="card-head"><h3>Pending</h3><button class="btn ghost sm" type="button" data-act="tab" data-scope="finance" data-tab="pending">All</button></div>
    ${o.length ? `<div class="pend-sum"><span>Owed to you <b class="num" style="color:var(--ok)">${money(t.toMe)}</b></span><span>You owe <b class="num">${money(t.byMe)}</b></span></div><div class="list">${o.slice(0, 4).map(pendingRow).join('')}</div>` : `<p class="muted small">Nothing pending. Add money a friend owes you, or something you still need to pay.</p>`}
    <div class="row mt"><button class="btn sm" type="button" data-act="new" data-col="pending" data-direction="in">${icon('plus')} Someone owes me</button><button class="btn ghost sm" type="button" data-act="new" data-col="pending" data-direction="out">${icon('plus')} I owe</button></div></div>`;
}
function pendingTab() {
  const o = Pending.open(); const done = Pending.settled().slice(0, 15); const t = Pending.totals();
  return `<div class="stack">
    <div class="tiles"><div class="tile"><div class="l">Owed to you</div><div class="v" style="color:var(--ok)">${money(t.toMe)}</div><div class="tiny faint">${plural(t.nIn, 'person', 'people')}</div></div><div class="tile"><div class="l">You owe</div><div class="v">${money(t.byMe)}</div><div class="tiny faint">${plural(t.nOut, 'item')}</div></div></div>
    <div class="card stack"><div class="row between"><p class="small muted">Pending money isn't counted as income or spending until it's paid. Tap <b>Received</b> or <b>Paid</b> and it becomes a normal transaction. If an imported statement has a matching e-transfer, it's ticked off for you.</p><div class="row-nw"><button class="btn primary sm" type="button" data-act="new" data-col="pending" data-direction="in">${icon('plus')} Someone owes me</button><button class="btn sm" type="button" data-act="new" data-col="pending" data-direction="out">${icon('plus')} I owe</button></div></div>
      ${o.length ? `<div class="list">${o.map(pendingRow).join('')}</div>` : emptyState('Nothing pending right now.')}</div>
    ${done.length ? `<details class="card disclose" data-ukey="pendDone" ${openAttr('pendDone', false)}><summary>Recently settled (${done.length})</summary><div class="list mt">${done.map(pendingRow).join('')}</div></details>` : ''}
  </div>`;
}
Object.assign(Actions, {
  pendSettle(d) {
    const p = Store.get('pending', d.id); if (!p || p.status === 'settled') return; const date = D.today();
    const tx = Store.put('transactions', Object.assign(Pending.txFor(p, date), { pendingId: p.id }));
    Store.patch('pending', p.id, { status: 'settled', settledDate: date, txId: tx.id });
    toast(p.direction === 'in' ? `${money(p.amount)} from ${p.person || 'them'} recorded` : `${money(p.amount)} to ${p.person || 'them'} recorded`, { undo: () => { Store.remove('transactions', tx.id); Store.patch('pending', p.id, { status: 'open', settledDate: null, txId: null }); } });
  },
  pendReopen(d) { const p = Store.get('pending', d.id); if (!p) return; if (p.txId && Store.get('transactions', p.txId) && Store.get('transactions', p.txId).pendingId === p.id) Store.remove('transactions', p.txId); Store.patch('pending', p.id, { status: 'open', settledDate: null, txId: null }); toast('Back to pending'); },
});
QuickCapture.register({ label: 'Owed money', icon: 'wallet', desc: 'Someone owes you, or you owe them', module: 'finance', act: () => openRecord('pending', null, { direction: 'in' }) });
registerSearch(q => Store.all('pending').filter(p => matchText(q, p.person, p.description)).map(p => ({ kind: 'Money', title: `${Pending.label(p)} · ${money(p.amount)}`, sub: p.status === 'settled' ? 'Settled' : 'Pending', open: () => openRecord('pending', p.id) })));
