/* ===== finance.js ===== */
/* Finances: transactions, monthly budgets, bills, savings goals, accounts, money review — CAD */
'use strict';

const DEFAULT_CATEGORIES = ['Housing and utilities', 'Groceries', 'Eating out', 'Transportation', 'Sports & fitness', 'Shopping', 'Subscriptions', 'Health & personal care', 'Entertainment', 'Education', 'Travel', 'Gifts', 'Charity', 'Other'];
const INCOME_CATEGORIES = ['Stipend / salary', 'Scholarship', 'Teaching / RA', 'Gift received', 'Refund / reimbursement', 'Other income'];
const ACCOUNT_TYPES = ['Chequing', 'Savings', 'Credit card', 'Cash', 'Investment', 'Other'];
const BILL_FREQ = ['Monthly', 'Every 2 weeks', 'Weekly', 'Quarterly', 'Yearly'];
const categories = () => Settings.get().categories || DEFAULT_CATEGORIES;
const accountNames = () => Store.all('accounts').map(a => a.name);
const Fin = {
  month() { return UI.get('finMonth') || D.monthKey(D.today()); },
  tx(month) { return Store.all('transactions').filter(t => D.monthKey(t.date) === month); },
  signed(t) { return t.type === 'Expense' && t.refund ? -t.amount : t.amount; },
  totals(month) { const tx = Fin.tx(month); const income = tx.filter(t => t.type === 'Income').reduce((s, t) => s + (t.amount || 0), 0); const spending = tx.filter(t => t.type === 'Expense').reduce((s, t) => s + Fin.signed(t), 0); return { income, spending, net: income - spending, count: tx.length }; },
  catActual(month, cat) { return Fin.tx(month).filter(t => t.type === 'Expense' && t.category === cat).reduce((s, t) => s + Fin.signed(t), 0); },
  budgetId(month, cat) { return month + '_' + slug(cat); },
  budget(month, cat) { return Store.get('budgets', Fin.budgetId(month, cat)); },
  budgetRows(month) { return categories().map(cat => { const b = Fin.budget(month, cat); const planned = b ? (b.planned || 0) : 0; const actual = Fin.catActual(month, cat); return { cat, planned, actual, remaining: planned - actual, pct: planned ? actual / planned * 100 : 0, has: !!b }; }); },
  upcomingBills(days = 30) { const t = D.today(), e = D.add(t, days); return Store.all('bills').filter(b => b.active !== false && b.nextDate && b.nextDate <= e).sort(byKey('nextDate')); },
  advance(date, freq) { switch (freq) { case 'Weekly': return D.add(date, 7); case 'Every 2 weeks': return D.add(date, 14); case 'Quarterly': return D.monthStart(D.addMonths(D.monthKey(date), 3)).slice(0, 8) + date.slice(8); case 'Yearly': return (+date.slice(0, 4) + 1) + date.slice(4); default: { const k = D.addMonths(D.monthKey(date), 1); const last = D.monthEnd(k); const day = Math.min(+date.slice(8), +last.slice(8)); return k + '-' + pad(day); } } },
};
Schemas.transactions = {
  label: 'Transaction', titleKey: 'description',
  defaults: () => ({ type: 'Expense', date: D.today(), category: 'Groceries' }),
  fields: rec => [
    { key: 'amount', label: 'Amount (CAD)', type: 'money', required: true, min: 0, placeholder: '0.00' },
    { key: 'type', label: 'Type', type: 'select', options: ['Expense', 'Income', 'Transfer'] },
    { key: 'category', label: 'Category', type: 'select', options: rec.type === 'Income' ? INCOME_CATEGORIES : rec.type === 'Transfer' ? ['Transfer'] : categories() },
    { key: 'date', label: 'Date', type: 'date', required: true },
    { key: 'description', label: 'Description', placeholder: 'Optional' },
    { key: 'account', label: 'Account', type: 'select', blank: '— not set —', options: accountNames, more: true },
    { key: 'toAccount', label: 'To account (transfers)', type: 'select', blank: '— not set —', options: accountNames, more: true },
    { key: 'refund', label: 'Refund', type: 'check', text: 'This is a refund (reduces spending in its category)', more: true },
    { key: 'note', label: 'Note', type: 'textarea', rows: 2, more: true },
  ],
  validate(m) { if (!(m.amount > 0)) return 'Enter an amount greater than zero'; return null; },
  beforeSave(m) { if (m.type === 'Transfer') { m.category = 'Transfer'; m.refund = false; } if (m.type === 'Income') m.refund = false; },
  onMount(el) { const type = $('[name="type"]', el), cat = $('[name="category"]', el); const sync = () => { const opts = type.value === 'Income' ? INCOME_CATEGORIES : type.value === 'Transfer' ? ['Transfer'] : categories(); const cur = cat.value; cat.innerHTML = optList(opts, opts.includes(cur) ? cur : opts[0]); }; type.addEventListener('change', sync); },
};
Schemas.bills = {
  label: 'Bill or subscription', titleKey: 'name',
  defaults: () => ({ frequency: 'Monthly', active: true, category: 'Subscriptions', nextDate: D.today() }),
  fields: () => [
    { key: 'name', label: 'Name', required: true },
    { key: 'amount', label: 'Amount (CAD)', type: 'money', required: true, min: 0 },
    { key: 'frequency', label: 'Frequency', type: 'select', options: BILL_FREQ },
    { key: 'nextDate', label: 'Next payment', type: 'date', required: true },
    { key: 'category', label: 'Category', type: 'select', options: categories },
    { key: 'account', label: 'Account', type: 'select', blank: '— not set —', options: accountNames, more: true },
    { key: 'reviewDate', label: 'Review / cancellation date', type: 'date', more: true, help: 'A date to decide whether to keep it' },
    { key: 'active', label: 'Active', type: 'check', text: 'Active (uncheck when cancelled)', more: true },
    { key: 'note', label: 'Note', type: 'textarea', rows: 2, more: true },
  ],
  menu(b) { return [{ label: 'Record payment & advance date', icon: 'check', act: () => Actions.billPaid({ id: b.id }) }]; },
};
Schemas.savings = {
  label: 'Savings goal', titleKey: 'name',
  fields: () => [
    { key: 'name', label: 'Goal', required: true },
    { key: 'target', label: 'Target (CAD)', type: 'money', min: 0, placeholder: 'Leave blank until you decide' },
    { key: 'allocated', label: 'Allocated so far (CAD)', type: 'money', min: 0, help: 'Money set aside for this goal only — each dollar counts toward one goal' },
    { key: 'targetDate', label: 'Target date', type: 'date' },
    { key: 'note', label: 'Why / notes', type: 'textarea', rows: 2, more: true },
  ],
};
Schemas.accounts = {
  label: 'Account', titleKey: 'name',
  defaults: () => ({ type: 'Chequing', balanceDate: D.today() }),
  fields: () => [
    { key: 'name', label: 'Account name', required: true, placeholder: 'e.g. Everyday chequing' },
    { key: 'type', label: 'Type', type: 'select', options: ACCOUNT_TYPES },
    { key: 'balance', label: 'Balance (CAD)', type: 'money', help: 'Entered by hand; the app never connects to a bank' },
    { key: 'balanceDate', label: 'Balance as of', type: 'date', required: true },
    { key: 'note', label: 'Note', more: true, help: 'Never store account numbers or passwords here' },
  ],
};
Object.assign(Actions, {
  quickExpense() { formModal({ title: 'Quick expense', submitLabel: 'Add expense', fields: [
      { key: 'amount', label: 'Amount (CAD)', type: 'money', required: true, min: 0, placeholder: '0.00' },
      { key: 'category', label: 'Category', type: 'select', options: categories },
      { key: 'date', label: 'Date', type: 'date', required: true },
      { key: 'description', label: 'Description', more: true }, { key: 'account', label: 'Account', type: 'select', blank: '— not set —', options: accountNames, more: true }, { key: 'refund', label: 'Refund', type: 'check', text: 'This is a refund', more: true },
    ], values: { date: D.today(), category: 'Groceries' }, onSave: v => { if (!(v.amount > 0)) { toast('Enter an amount'); return false; } const r = Store.put('transactions', Object.assign({ type: 'Expense' }, v)); toast(`${money(v.amount)} added`, { undo: () => Store.remove('transactions', r.id) }); } }); },
  budgetCopy() { const m = Fin.month(), prev = D.addMonths(m, -1); let n = 0; categories().forEach(cat => { const pb = Fin.budget(prev, cat); if (pb && !Fin.budget(m, cat)) { Store.put('budgets', { id: Fin.budgetId(m, cat), month: m, category: cat, planned: pb.planned }); n++; } }); toast(n ? `Copied ${n} budget lines from ${D.monthLabel(prev)}` : `Nothing to copy from ${D.monthLabel(prev)}`); },
  billPaid(d) { const b = Store.get('bills', d.id); if (!b) return; const tx = Store.put('transactions', { type: 'Expense', amount: b.amount, category: b.category || 'Subscriptions', date: b.nextDate, description: b.name, account: b.account || '', billId: b.id }); const prevDate = b.nextDate; Store.patch('bills', b.id, { nextDate: Fin.advance(b.nextDate, b.frequency), lastPaid: b.nextDate }); toast(`Recorded ${money(b.amount)} for ${b.name}`, { undo: () => { Store.remove('transactions', tx.id); Store.patch('bills', b.id, { nextDate: prevDate }); } }); },
  savingsAlloc(d) { const g = Store.get('savings', d.id); formModal({ title: `Allocate to ${g.name}`, submitLabel: 'Save', fields: [{ key: 'allocated', label: 'Allocated so far (CAD)', type: 'money', min: 0 }], values: { allocated: g.allocated || 0 }, onSave: v => Store.patch('savings', d.id, { allocated: v.allocated || 0 }) }); },
  categoriesEdit() { formModal({ title: 'Expense categories', fields: [{ key: 'list', label: 'One category per line', type: 'textarea', rows: 12 }], values: { list: categories().join('\n') }, onSave: v => { const list = v.list.split('\n').map(s => s.trim()).filter(Boolean); if (!list.length) return false; Settings.set({ categories: list }); toast('Categories updated'); } }); },
});

/* breakdown donuts: colour by size order (the validated palette sequence); a ranked list sits beside each */
function breakdownItems(obj, maxSlices = 5) {
  const arr = Object.entries(obj).filter(([, v]) => v > 0.004).sort((a, b) => b[1] - a[1]);
  const top = arr.slice(0, arr.length > maxSlices + 1 ? maxSlices : maxSlices + 1); const rest = arr.slice(top.length);
  const items = top.map(([k, v], i) => ({ label: k, value: v, color: Charts.SERIES[i] }));
  if (rest.length) items.push({ label: `Other (${rest.length})`, value: rest.reduce((a, [, v]) => a + v, 0), color: 'var(--c-other)' });
  return items;
}
function txCatSelect(x) {
  const cur = x.type === 'Transfer' ? 'Transfer|Transfer' : `${x.type}|${x.category}`; const spend = categories().slice(); const inc = INCOME_CATEGORIES.slice();
  if (x.type === 'Expense' && !spend.includes(x.category)) spend.push(x.category); if (x.type === 'Income' && !inc.includes(x.category)) inc.push(x.category);
  const o = (v, l) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(l)}</option>`;
  return `<select class="select sm" data-txf="cat" aria-label="Category"><optgroup label="Expenses">${spend.map(c => o('Expense|' + c, c)).join('')}</optgroup><optgroup label="Income">${inc.map(c => o('Income|' + c, c)).join('')}</optgroup><optgroup label="Neither">${o('Transfer|Transfer', 'Transfer / card payment')}</optgroup></select>`;
}
function financeBreakdown(month) {
  const tx = Fin.tx(month); const exp = {}, inc = {};
  tx.filter(t => t.type === 'Expense').forEach(t => { exp[t.category] = (exp[t.category] || 0) + Fin.signed(t); });
  tx.filter(t => t.type === 'Income').forEach(t => { inc[t.category] = (inc[t.category] || 0) + (t.amount || 0); });
  const ei = breakdownItems(exp), ii = breakdownItems(inc);
  const card = (title, items, empty, center) => `<div class="card"><div class="card-head"><h3>${title}</h3><span class="small muted">${esc(D.monthLabel(month))}</span></div>${items.length ? Charts.donut(items, { fmt: money, centerLabel: center, label: title }) : `<div class="empty small">${icon('chart')}<p>${empty}</p></div>`}</div>`;
  return `<div class="grid grid-2">${card('Expenses', ei, 'No expenses recorded this month.', 'Spent')}${card('Income', ii, 'No income recorded this month.', 'Income')}</div>`;
}
function cashflowChart(month) {
  const months = Array.from({ length: 6 }, (_, i) => D.addMonths(month, i - 5)); const inc = [], sp = [];
  months.forEach(m => { const t = Fin.totals(m); inc.push(Math.round(t.income * 100) / 100); sp.push(Math.round(t.spending * 100) / 100); });
  if (!inc.some(Boolean) && !sp.some(Boolean)) return '';
  const short = m => MONTHS[+m.slice(5, 7) - 1].slice(0, 3);
  return `<div class="card">${Charts.bars({ x: months, series: [{ name: 'Income', values: inc, color: 'var(--c1)' }, { name: 'Spending', values: sp, color: 'var(--c2)' }], height: 210, padL: 52, xLabel: short, xTip: m => D.monthLabel(m), yFmt: v => v >= 1000 ? '$' + (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'K' : '$' + Math.round(v), tipFmt: money, tipAll: true, label: 'Income and spending, last 6 months', table: { head: ['Month', { t: 'Income', r: 1 }, { t: 'Spending', r: 1 }, { t: 'Net', r: 1 }], rows: months.map((m, i) => [D.monthLabel(m), money(inc[i]), money(sp[i]), money(inc[i] - sp[i])]) } }, { title: 'Income vs spending', sub: 'Last six months (transfers excluded)' })}</div>`;
}
function moneyReviewForm(month) {
  const m = Store.get('months', month) || {}; const r = m.money || {}; const t = Fin.totals(month);
  const qs = [['surprise', 'What surprised me this month?'], ['bigger', 'What cost more than expected, and why?'], ['subs', 'Subscriptions or bills to review or cancel'], ['savings', 'How did savings goals move?'], ['adjust', 'What will I adjust next month?'], ['decision', 'One money decision for next month']];
  return `<div class="card stack"><div class="row between"><h3>Money review — ${esc(D.monthLabel(month))}</h3><span class="small muted">About 10 minutes</span></div>
    <div class="tiles"><div class="tile"><div class="l">Income</div><div class="v">${money(t.income)}</div></div><div class="tile"><div class="l">Spending</div><div class="v">${money(t.spending)}</div></div><div class="tile"><div class="l">Net</div><div class="v" style="color:${t.net < 0 ? 'var(--danger)' : 'inherit'}">${money(t.net)}</div></div></div>
    <div class="form-grid">${qs.map(([k, q]) => `<div class="field span"><label for="mr_${k}">${esc(q)}</label><textarea class="textarea" id="mr_${k}" rows="2" data-mreview="${k}">${esc(r[k] || '')}</textarea></div>`).join('')}</div>
    <div class="row between"><span class="small muted">${r.updatedAt ? 'Saved ' + new Date(r.updatedAt).toLocaleDateString() : 'Saves as you type'}</span></div></div>`;
}
registerPage({
  id: 'finance', title: 'Finances', icon: 'wallet',
  render() {
    const month = Fin.month(); const tab = UI.get('finance') || 'overview'; const t = Fin.totals(month);
    const head = `<div class="page-head"><div><h1>Finances</h1><p>Monthly cash flow in CAD. Balances are kept separate and dated. Transfers never count as income or spending.</p></div><div class="row"><button class="btn primary" type="button" data-act="finImport">${icon('upload')} Import statement</button><button class="btn" type="button" data-act="quickExpense">${icon('plus')} Expense</button><button class="btn" type="button" data-act="new" data-col="transactions" data-type="Income">${icon('plus')} Income</button><button class="btn" type="button" data-act="new" data-col="transactions" data-type="Transfer">Transfer</button></div></div>
      ${tabsHtml('finance', [{ id: 'overview', label: 'Overview' }, { id: 'transactions', label: 'Transactions', count: t.count }, { id: 'pending', label: 'Pending', count: Pending.open().length || undefined }, { id: 'budgets', label: 'Budgets' }, { id: 'bills', label: 'Bills & subscriptions' }, { id: 'savings', label: 'Savings goals' }, { id: 'accounts', label: 'Accounts' }, { id: 'review', label: 'Monthly review' }], tab)}
      <div class="row between mb">${monthNav('finMonth', month)}</div>`;
    let body = '';
    if (tab === 'overview') {
      const rows = Fin.budgetRows(month).filter(r => r.has || r.actual); const bills = Fin.upcomingBills(30); const goals = Store.all('savings'); const accts = Store.all('accounts');
      body = `<div class="stack-l">
        <div class="tiles"><div class="tile"><div class="l">Income</div><div class="v">${money(t.income)}</div></div><div class="tile"><div class="l">Spending</div><div class="v">${money(t.spending)}</div></div><div class="tile"><div class="l">Net cash flow</div><div class="v" style="color:${t.net < 0 ? 'var(--danger)' : 'inherit'}">${money(t.net)}</div></div><div class="tile"><div class="l">Budgeted</div><div class="v">${money(rows.reduce((s, r) => s + r.planned, 0))}</div></div></div>
        ${financeBreakdown(month)}
        ${cashflowChart(month)}
        <div class="grid grid-2">
          <div class="card"><div class="card-head"><h3>Budget remaining</h3><button class="btn ghost sm" type="button" data-act="tab" data-scope="finance" data-tab="budgets">Edit budgets</button></div>${rows.length ? `<div class="stack">${rows.map(r => `<div><div class="row-nw between small"><span>${esc(r.cat)}</span><span class="num ${r.remaining < 0 ? 'muted' : ''}" style="${r.remaining < 0 ? 'color:var(--danger)' : ''}">${r.planned ? `${money(r.remaining)} left` : `${money(r.actual)} spent`}</span></div>${r.planned ? bar(r.pct, r.pct > 100 ? 'danger' : r.pct > 85 ? 'warn' : '') : ''}</div>`).join('')}</div>` : emptyState('No budgets for this month yet.', `<button class="btn" type="button" data-act="tab" data-scope="finance" data-tab="budgets">Set up budgets</button>`)}</div>
          <div class="stack">
            ${pendingCard()}
            <div class="card"><div class="card-head"><h3>Upcoming bills</h3><span class="small muted">Next 30 days</span></div>${bills.length ? `<div class="list">${bills.map(b => `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="bills" data-id="${b.id}">${esc(b.name)}</div><div class="meta">${esc(D.rel(b.nextDate))} · ${esc(b.frequency)}${b.nextDate < D.today() ? ' · <span style="color:var(--danger)">past due date</span>' : ''}</div></div><strong class="num">${money(b.amount)}</strong>${menuBtn('bills', b.id)}</div>`).join('')}</div>` : '<p class="muted small">No bills due in the next 30 days.</p>'}</div>
            <div class="card"><div class="card-head"><h3>Savings goals</h3><button class="btn ghost sm" type="button" data-act="tab" data-scope="finance" data-tab="savings">All goals</button></div>${goals.length ? `<div class="stack">${goals.slice(0, 4).map(g => `<div><div class="row-nw between small"><span>${esc(g.name)}</span><span class="num muted">${money(g.allocated || 0)}${g.target ? ' / ' + money(g.target) : ''}</span></div>${g.target ? bar((g.allocated || 0) / g.target * 100) : ''}</div>`).join('')}</div>` : '<p class="muted small">No savings goals yet.</p>'}</div>
            ${accts.length ? `<div class="card"><div class="card-head"><h3>Balances</h3><span class="tiny faint">Entered by hand</span></div><div class="list">${accts.map(a => `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="accounts" data-id="${a.id}">${esc(a.name)}</div><div class="meta">${esc(a.type)} · as of ${esc(D.fmt(a.balanceDate))}</div></div><strong class="num">${a.balance != null ? money(a.balance) : '—'}</strong></div>`).join('')}</div></div>` : ''}
          </div></div></div>`;
    } else if (tab === 'transactions') {
      const type = UI.get('finType') || 'All'; const cat = UI.get('finCat') || 'All';
      const list = Fin.tx(month).filter(x => (type === 'All' || x.type === type) && (cat === 'All' || x.category === cat)).sort(byKey('date', -1));
      body = `<div class="stack"><div class="row"><div class="segmented">${['All', 'Expense', 'Income', 'Transfer'].map(x => `<button type="button" aria-pressed="${x === type}" data-act="setUi" data-k="finType" data-v="${x}">${x}</button>`).join('')}</div><select class="select sm" style="width:auto" aria-label="Category filter" data-ui="finCat"><option value="All">All categories</option>${optList(categories().concat(INCOME_CATEGORIES, ['Transfer']), cat)}</select><button class="btn sm" type="button" data-act="new" data-col="transactions">${icon('plus')} Transaction</button><button class="btn sm" type="button" data-act="finImport">${icon('upload')} Import statement</button></div>
        ${list.length ? `<div class="tx-list"><div class="tx-row tx-h tiny faint" aria-hidden="true"><span>Date</span><span>Description</span><span>Category</span><span class="r">Amount</span><span></span></div>${list.map(x => `<div class="tx-row ${x.type === 'Income' ? 'inc' : x.type === 'Transfer' ? 'tfr' : ''}" data-tx="${x.id}">
          <input class="input sm" type="date" data-txf="date" value="${esc(x.date)}" aria-label="Date">
          <div class="tx-desc"><input class="input sm" data-txf="description" value="${esc(x.description || '')}" placeholder="${esc(x.category)}" aria-label="Description">${x.refund ? '<span class="pill info">Refund</span>' : ''}${demoTag(x)}${x.account ? `<span class="tiny faint">${esc(x.account)}${x.toAccount ? ' → ' + esc(x.toAccount) : ''}</span>` : ''}</div>
          ${txCatSelect(x)}
          <div class="tx-amt"><span class="tx-sign">${x.type === 'Income' || x.refund ? '+' : x.type === 'Transfer' ? '' : '−'}</span><input class="input sm num" type="text" inputmode="decimal" data-txf="amount" value="${Number(x.amount || 0).toFixed(2)}" aria-label="Amount"></div>
          <div class="tx-acts"><button class="btn icon ghost sm" type="button" data-act="edit" data-col="transactions" data-id="${x.id}" aria-label="All details" title="All details (account, refund, note)">${icon('edit')}</button><button class="btn icon ghost sm" type="button" data-act="txDelete" data-id="${x.id}" aria-label="Delete">${icon('trash')}</button></div>
        </div>`).join('')}</div><p class="tiny faint">Change anything right here — it saves as you go. The pencil opens the account, refund and note.</p>` : emptyState('No transactions this month. Import a statement, or add an expense with the Expense button.')}</div>`;
    } else if (tab === 'pending') { body = pendingTab();
    } else if (tab === 'budgets') {
      const rows = Fin.budgetRows(month);
      body = `<div class="card stack"><div class="row between"><p class="small muted">Each month keeps its own budget; past months are never changed by edits here.</p><div class="row"><button class="btn sm" type="button" data-act="budgetCopy">${icon('copy')} Copy last month</button><button class="btn sm ghost" type="button" data-act="categoriesEdit">Edit categories</button></div></div>
        <div class="table-wrap"><table class="table"><thead><tr><th>Category</th><th class="r">Planned</th><th class="r">Actual</th><th class="r">Remaining</th><th style="min-width:120px">Used</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.cat)}</td><td class="r"><input class="input sm num" type="number" inputmode="decimal" step="0.01" min="0" style="width:110px;text-align:right" aria-label="Planned for ${esc(r.cat)}" id="bud_${slug(r.cat)}" data-budget="${esc(r.cat)}" value="${r.has ? r.planned : ''}" placeholder="0"></td><td class="r">${money(r.actual)}</td><td class="r" style="${r.has && r.remaining < 0 ? 'color:var(--danger)' : ''}">${r.has ? money(r.remaining) : '—'}</td><td>${r.has && r.planned ? `<div class="row-nw"><div class="grow">${bar(r.pct, r.pct > 100 ? 'danger' : r.pct > 85 ? 'warn' : '')}</div><span class="tiny num muted">${Math.round(r.pct)}%</span></div>` : ''}</td></tr>`).join('')}</tbody></table></div></div>`;
    } else if (tab === 'bills') {
      const list = Store.all('bills').sort((a, b) => (a.active === false) - (b.active === false) || (a.nextDate > b.nextDate ? 1 : -1));
      const monthly = list.filter(b => b.active !== false).reduce((s, b) => s + ({ Monthly: 1, Weekly: 52 / 12, 'Every 2 weeks': 26 / 12, Quarterly: 1 / 3, Yearly: 1 / 12 }[b.frequency] || 1) * (b.amount || 0), 0);
      body = `<div class="card stack"><div class="row between"><span class="small muted">Active bills add up to about <strong>${money(monthly)}</strong> per month.</span><button class="btn primary sm" type="button" data-act="new" data-col="bills">${icon('plus')} Bill or subscription</button></div>
        ${list.length ? `<div class="list">${list.map(b => `<div class="item ${b.active === false ? 'done' : ''}"><div class="body"><div class="title" data-act="edit" data-col="bills" data-id="${b.id}">${esc(b.name)}</div><div class="meta">${esc(b.frequency)} · next ${esc(D.rel(b.nextDate))}${b.account ? ' · ' + esc(b.account) : ''}${b.reviewDate ? ` · <span class="pill warn">Review ${esc(D.rel(b.reviewDate))}</span>` : ''}${b.active === false ? ' · <span class="pill">Cancelled</span>' : ''}${demoTag(b)}</div></div><strong class="num">${money(b.amount)}</strong>${b.active !== false ? `<button class="btn sm" type="button" data-act="billPaid" data-id="${b.id}">Paid</button>` : ''}${menuBtn('bills', b.id)}</div>`).join('')}</div>` : emptyState('No bills or subscriptions tracked yet.')}</div>`;
    } else if (tab === 'savings') {
      const goals = Store.all('savings'); const total = goals.reduce((s, g) => s + (g.allocated || 0), 0); const savingsBal = Store.all('accounts').filter(a => a.type === 'Savings').reduce((s, a) => s + (a.balance || 0), 0);
      body = `<div class="stack"><div class="row between"><span class="small muted">Total allocated across goals: <strong>${money(total)}</strong>${savingsBal ? ` · savings account balances: ${money(savingsBal)}${total > savingsBal ? ' <span style="color:var(--danger)">(allocated more than you hold)</span>' : ''}` : ''}</span><button class="btn primary sm" type="button" data-act="new" data-col="savings">${icon('plus')} Goal</button></div>
        <div class="grid grid-3">${goals.map(g => { const pct = g.target ? (g.allocated || 0) / g.target * 100 : 0; return `<div class="card tight stack-s"><div class="row-nw between"><strong class="title grow" data-act="edit" data-col="savings" data-id="${g.id}">${esc(g.name)}</strong>${menuBtn('savings', g.id)}</div><div class="row-nw between small"><span class="num">${money(g.allocated || 0)}${g.target ? ` of ${money(g.target)}` : ''}</span>${g.targetDate ? `<span class="muted">by ${esc(D.fmt(g.targetDate))}</span>` : ''}</div>${g.target ? bar(pct) : '<span class="tiny faint">Set a target to see progress</span>'}${g.note ? `<div class="small muted">${esc(g.note)}</div>` : ''}<button class="btn sm" type="button" data-act="savingsAlloc" data-id="${g.id}">Update allocation</button></div>`; }).join('')}</div>
        <p class="tiny faint">Each dollar is allocated to one goal only; the total above is simply the sum of what you've assigned.</p></div>`;
    } else if (tab === 'accounts') {
      const accts = Store.all('accounts');
      body = `<div class="card stack"><div class="row between"><p class="small muted">Balances are typed in by you and labelled with their date. No bank connection, ever.</p><button class="btn primary sm" type="button" data-act="new" data-col="accounts">${icon('plus')} Account</button></div>${accts.length ? `<div class="list">${accts.map(a => `<div class="item"><div class="body"><div class="title" data-act="edit" data-col="accounts" data-id="${a.id}">${esc(a.name)}</div><div class="meta">${esc(a.type)} · balance as of ${esc(D.fmt(a.balanceDate))}${a.note ? ' · ' + esc(a.note) : ''}</div></div><strong class="num">${a.balance != null ? money(a.balance) : '—'}</strong>${menuBtn('accounts', a.id)}</div>`).join('')}</div>` : emptyState('No accounts yet. Add one to keep balances separate from monthly cash flow.')}</div>`;
    } else body = moneyReviewForm(month);
    return head + body;
  },
  mount(root) {
    root.addEventListener('change', e => {
      const f = e.target.closest('[data-txf]'); if (f) {
        const id = f.closest('[data-tx]').dataset.tx; const t = Store.get('transactions', id); if (!t) return; const k = f.dataset.txf; const patch = {};
        if (k === 'cat') { const [type, category] = f.value.split('|'); patch.type = type; patch.category = category; if (type !== 'Expense') patch.refund = false; }
        else if (k === 'amount') { const v = FinImport.parseAmount(f.value); if (!(v > 0 || v < 0)) { f.value = Number(t.amount).toFixed(2); toast('Enter an amount greater than zero'); return; } patch.amount = Math.abs(v); }
        else if (k === 'date') { if (!f.value) { f.value = t.date; return; } patch.date = f.value; }
        else patch[k] = f.value.trim();
        Store.patch('transactions', id, patch); if (k === 'date' && D.monthKey(patch.date) !== Fin.month()) toast(`Moved to ${D.monthLabel(D.monthKey(patch.date))}`); return;
      }
      const b = e.target.closest('[data-budget]'); if (b) { const m = Fin.month(); const cat = b.dataset.budget; const v = b.value === '' ? null : Number(b.value); const id = Fin.budgetId(m, cat); if (v == null) { if (Store.get('budgets', id)) Store.remove('budgets', id); } else Store.put('budgets', { id, month: m, category: cat, planned: v }); return; }
      const u = e.target.closest('[data-ui]'); if (u) { UI.set(u.dataset.ui, u.value); bump(); return; }
      const r = e.target.closest('[data-mreview]'); if (r) { const m = Fin.month(); const rec = Store.get('months', m) || { id: m }; const money_ = Object.assign({}, rec.money || {}, { [r.dataset.mreview]: r.value, updatedAt: Date.now() }); Store.put('months', Object.assign({}, rec, { money: money_ }), { silent: true }); Sync.schedule(); SaveStatus.saving(); }
    });
  },
});
QuickCapture.register({ label: 'Expense', icon: 'wallet', desc: 'Amount, category, date', module: 'finance', act: () => Actions.quickExpense() });
registerSearch(q => Store.all('transactions').filter(t => matchText(q, t.description, t.category, t.note)).map(t => ({ kind: 'Money', title: `${t.description || t.category} · ${money(t.amount)}`, sub: D.fmt(t.date), open: () => openRecord('transactions', t.id) })));

