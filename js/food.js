/* ===== food.js ===== */
/* Food & Meal Planning: weekly planner, recipes, scaled grocery list */
'use strict';

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
const RECIPE_TAGS = ['Quick', 'Freezer-Friendly', 'High-Protein', 'Favourite'];
const GROCERY_GROUPS = ['Produce', 'Protein', 'Dairy or alternatives', 'Grains', 'Pantry', 'Frozen', 'Other'];
const UNIT_FAMILY = { g: ['mass', 1], kg: ['mass', 1000], ml: ['vol', 1], l: ['vol', 1000], cup: ['vol', 250], cups: ['vol', 250], tbsp: ['vol', 15], tsp: ['vol', 5], pcs: ['count', 1], piece: ['count', 1], pieces: ['count', 1], can: ['can', 1], cans: ['can', 1], bunch: ['bunch', 1], clove: ['clove', 1], cloves: ['clove', 1], slice: ['slice', 1], slices: ['slice', 1], pack: ['pack', 1], packs: ['pack', 1], lb: ['mass', 453.6], oz: ['mass', 28.35] };
const GROUP_WORDS = { Protein: ['chicken', 'beef', 'lamb', 'turkey', 'fish', 'salmon', 'tuna', 'shrimp', 'prawn', 'tofu', 'egg', 'lentil', 'chickpea', 'bean', 'paneer', 'tempeh', 'mince', 'thigh', 'breast', 'halloumi'], 'Dairy or alternatives': ['milk', 'yogurt', 'yoghurt', 'cheese', 'butter', 'cream', 'labneh', 'ghee', 'oat milk', 'almond milk'], Grains: ['rice', 'pasta', 'bread', 'oat', 'flour', 'tortilla', 'wrap', 'couscous', 'quinoa', 'noodle', 'bulgur', 'naan', 'pita', 'cereal', 'granola', 'barley'], Frozen: ['frozen', 'ice cream', 'peas (frozen)'], Pantry: ['oil', 'salt', 'pepper', 'sugar', 'honey', 'soy', 'vinegar', 'stock', 'broth', 'cumin', 'paprika', 'cinnamon', 'turmeric', 'spice', 'curry', 'chili', 'garam', 'tomato paste', 'canned', 'can ', 'tahini', 'peanut', 'nut', 'seed', 'date', 'sauce', 'coconut milk', 'vanilla', 'baking', 'yeast', 'tea', 'coffee', 'cocoa', 'pasta sauce', 'tin'], Produce: ['onion', 'garlic', 'tomato', 'pepper', 'spinach', 'lettuce', 'carrot', 'potato', 'lemon', 'lime', 'apple', 'banana', 'cucumber', 'avocado', 'herb', 'cilantro', 'coriander', 'parsley', 'mint', 'ginger', 'zucchini', 'broccoli', 'cauliflower', 'berry', 'berries', 'orange', 'mango', 'kale', 'cabbage', 'celery', 'mushroom', 'eggplant', 'squash', 'grape', 'pear', 'peach', 'greens', 'salad'] };
function guessGroup(name) { const n = name.toLowerCase(); for (const g of ['Frozen', 'Dairy or alternatives', 'Protein', 'Grains', 'Pantry', 'Produce']) if (GROUP_WORDS[g].some(w => n.includes(w))) return g; return 'Other'; }
function parseIngredient(line) {
  line = line.trim(); if (!line) return null; let group = '';
  const gm = line.match(/\s*\|\s*([^|]+)$/); if (gm) { group = gm[1].trim(); line = line.slice(0, gm.index).trim(); }
  let qty = null, unit = '', name = line;
  const m = line.match(/^(\d+\s+\d+\/\d+|\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?)\s*(.*)$/);
  if (m) { const q = m[1].replace(',', '.'); if (q.includes('/')) { const parts = q.split(/\s+/); let tot = 0; parts.forEach(p => { if (p.includes('/')) { const [a, b] = p.split('/').map(Number); tot += a / b; } else tot += Number(p); }); qty = tot; } else qty = Number(q); name = m[2].trim(); }
  const um = name.match(/^([a-zA-Z]+)\.?\s+(.+)$/); if (um && UNIT_FAMILY[um[1].toLowerCase()]) { unit = um[1].toLowerCase(); name = um[2].trim(); }
  if (unit === 'cups') unit = 'cup';
  return { qty, unit, name: name.replace(/^of\s+/, ''), group: GROUP_GROUPS_OK(group) || guessGroup(name) };
}
function GROUP_GROUPS_OK(g) { return GROCERY_GROUPS.find(x => x.toLowerCase() === (g || '').toLowerCase()) || ''; }
function ingredientsText(list) { return (list || []).map(i => `${i.qty != null && i.qty !== '' ? i.qty : ''}${i.unit ? ' ' + i.unit : ''} ${i.name}${i.group && i.group !== guessGroup(i.name) ? ' | ' + i.group : ''}`.trim()).join('\n'); }
Schemas.recipes = {
  label: 'Recipe', titleKey: 'name', size: 'wide',
  defaults: () => ({ servings: 4, tags: [] }),
  fields: rec => [
    { key: 'name', label: 'Recipe', required: true },
    { key: 'servings', label: 'Servings', type: 'number', step: 1, min: 1, required: true },
    { key: 'prepTime', label: 'Prep + cook time', placeholder: 'e.g. 35 min' },
    { key: 'tags', label: 'Tags', type: 'multiselect', options: RECIPE_TAGS },
    { key: 'reliable', label: 'Reliable meal', type: 'check', text: 'One of my reliable meals' },
    { key: 'ingredientsText', label: 'Ingredients — one per line (quantity, unit, name)', type: 'textarea', rows: 7, placeholder: '500 g chicken thighs\n2 cups basmati rice\n1 onion\n2 tbsp olive oil | Pantry', help: 'Add "| Group" to override the shopping group. Units: g, kg, ml, l, cup, tbsp, tsp, can, bunch, clove…' },
    { key: 'instructions', label: 'Instructions or source', type: 'textarea', rows: 5, more: true },
    { key: 'source', label: 'Source link', type: 'url', more: true },
    { key: 'cost', label: 'Estimated cost (CAD, optional)', type: 'money', more: true },
    { key: 'calories', label: 'Calories per serving (optional)', type: 'number', more: true },
    { key: 'protein', label: 'Protein per serving, g (optional)', type: 'number', more: true },
  ],
  loadValues: r => ({ ingredientsText: ingredientsText(r.ingredients) }),
  beforeSave(m) { m.ingredients = (m.ingredientsText || '').split('\n').map(parseIngredient).filter(Boolean); delete m.ingredientsText; if (m.reliable && !m.tags.includes('Favourite')) {} },
  menu(r) { return [{ label: 'Add to this week', icon: 'calendar', act: () => chooseSlot(slot => setSlot(slot.week, slot.key, { kind: 'recipe', recipeId: r.id, servings: r.servings })) }]; },
};
const Food = {
  weekKey(d) { return 'w' + D.weekStart(d || UI.get('foodWeek') || D.today()); },
  weekStart() { return UI.get('foodWeek') ? D.weekStart(UI.get('foodWeek')) : D.weekStart(D.today()); },
  plan(key) { return Store.get('mealPlans', key) || { id: key, slots: {}, prep: {} }; },
  slotLabel(s) { if (!s) return ''; if (s.kind === 'recipe') { const r = Store.get('recipes', s.recipeId); return r ? r.name : 'Recipe (deleted)'; } if (s.kind === 'leftovers') return 'Leftovers' + (s.note ? ': ' + s.note : ''); if (s.kind === 'out') return 'Eating out' + (s.note ? ': ' + s.note : ''); return s.note || 'Note'; },
};
function setSlot(week, key, slot) { const p = clone(Food.plan(week)); if (slot) p.slots[key] = slot; else delete p.slots[key]; Store.put('mealPlans', p); }
function chooseSlot(onPick) {
  const ws = Food.weekStart(); const days = D.range(ws, D.add(ws, 6));
  formModal({ title: 'Which meal?', submitLabel: 'Choose', fields: [{ key: 'date', label: 'Day', type: 'select', options: days.map(d => ({ value: d, label: D.fmt(d, 'long') })) }, { key: 'meal', label: 'Meal', type: 'select', options: MEALS.map(m => ({ value: m, label: m[0].toUpperCase() + m.slice(1) })) }], values: { date: D.today() >= ws && D.today() <= D.add(ws, 6) ? D.today() : ws, meal: 'dinner' }, onSave: v => onPick({ week: 'w' + ws, key: v.date + '|' + v.meal }) });
}
Object.assign(Actions, {
  foodWeek(d) { const cur = Food.weekStart(); UI.set('foodWeek', d.to || D.add(cur, 7 * Number(d.n))); bump(); },
  slotEdit(d) {
    const week = Food.weekKey(d.date); const key = d.date + '|' + d.meal; const cur = Food.plan(week).slots[key] || { kind: 'recipe', servings: 2 };
    const recipes = Store.all('recipes').sort(byKey('name'));
    formModal({ title: `${d.meal[0].toUpperCase() + d.meal.slice(1)} · ${D.fmt(d.date, 'long')}`, submitLabel: 'Save', fields: [
      { key: 'kind', label: 'What', type: 'select', options: [{ value: 'recipe', label: 'Recipe' }, { value: 'leftovers', label: 'Leftovers' }, { value: 'out', label: 'Eating out' }, { value: 'note', label: 'Just a note' }] },
      { key: 'recipeId', label: 'Recipe', type: 'select', blank: '— choose —', options: recipes.map(r => ({ value: r.id, label: r.name })) },
      { key: 'servings', label: 'Servings to cook', type: 'number', min: 1, step: 1 },
      { key: 'note', label: 'Note', placeholder: 'e.g. from Tuesday’s curry, or a restaurant' },
    ], values: cur, extraFoot: `${Food.plan(week).slots[key] ? `<button class="btn ghost" type="button" data-clear>Clear</button><button class="btn ghost" type="button" data-move>Move to…</button>` : ''}`,
      onSave: v => { if (v.kind === 'recipe' && !v.recipeId) { toast('Choose a recipe, or pick another kind'); return false; } setSlot(week, key, v); },
      onMount: el => { const c = $('[data-clear]', el); if (c) c.onclick = () => { const prev = Food.plan(week).slots[key]; setSlot(week, key, null); Modal.closeAll(); toast('Cleared', { undo: () => setSlot(week, key, prev) }); }; const mv = $('[data-move]', el); if (mv) mv.onclick = () => { Modal.closeAll(); chooseSlot(t => { const p = clone(Food.plan(week)); const s = p.slots[key]; delete p.slots[key]; Store.put('mealPlans', p); setSlot(t.week, t.key, s); toast('Moved'); }); }; },
    });
  },
  foodCopyPrev() { const ws = Food.weekStart(); const prev = Food.plan('w' + D.add(ws, -7)); const p = clone(Food.plan('w' + ws)); let n = 0; Object.keys(prev.slots || {}).forEach(k => { const [date, meal] = k.split('|'); const nk = D.add(date, 7) + '|' + meal; if (!p.slots[nk]) { p.slots[nk] = clone(prev.slots[k]); n++; } }); Store.put('mealPlans', p); toast(n ? `Copied ${n} meals from last week` : 'Last week has nothing to copy'); },
  groceryGenerate() {
    const ws = Food.weekStart(); const plan = Food.plan('w' + ws); const pantry = (Store.single('pantry').names || []).map(s => s.toLowerCase());
    const agg = {}; const flags = [];
    Object.values(plan.slots || {}).forEach(s => { if (s.kind !== 'recipe') return; const r = Store.get('recipes', s.recipeId); if (!r) return; const scale = (Number(s.servings) || r.servings || 1) / (r.servings || 1);
      (r.ingredients || []).forEach(ing => { const nm = ing.name.trim().toLowerCase(); if (!nm || pantry.includes(nm)) return; const fam = ing.unit ? (UNIT_FAMILY[ing.unit] || [ing.unit, 1]) : ['count', 1]; const k = nm + '|' + fam[0]; const a = agg[k] = agg[k] || { name: ing.name.trim(), family: fam[0], base: 0, missing: false, units: new Set(), group: ing.group || guessGroup(ing.name) }; if (ing.qty == null) a.missing = true; else a.base += ing.qty * scale * fam[1]; a.units.add(ing.unit || ''); }); });
    const byName = {}; Object.values(agg).forEach(a => { (byName[a.name.toLowerCase()] = byName[a.name.toLowerCase()] || []).push(a); });
    const fmtQty = a => { if (a.family === 'mass') return a.base >= 1000 ? { qty: Math.round(a.base / 100) / 10, unit: 'kg' } : { qty: Math.round(a.base), unit: 'g' }; if (a.family === 'vol') return a.base >= 1000 ? { qty: Math.round(a.base / 100) / 10, unit: 'l' } : { qty: Math.round(a.base), unit: 'ml' }; return { qty: Math.round(a.base * 100) / 100, unit: a.family === 'count' ? '' : a.family }; };
    const existing = Store.all('groceryItems'); existing.filter(g => g.fromPlan && !g.checked).forEach(g => Store.remove('groceryItems', g.id, { silent: true }));
    let n = 0;
    Object.values(byName).forEach(list => { const mixed = list.length > 1; list.forEach(a => { const q = fmtQty(a); let flag = ''; if (a.missing) flag = 'quantity missing in a recipe'; if (mixed) flag = (flag ? flag + '; ' : '') + 'mixed units — check'; Store.put('groceryItems', { name: a.name, qty: a.missing && !a.base ? null : q.qty, unit: q.unit, group: a.group, checked: false, fromPlan: true, flag }, { silent: true }); n++; }); });
    Sync.schedule(); bump(); toast(n ? `${n} items from this week's plan` : 'No recipes planned this week yet');
  },
  groceryAdd(d, el) { const inp = el.tagName === 'INPUT' ? el : $('input', el.closest('.quickadd')); const t = inp.value.trim(); if (!t) return; const ing = parseIngredient(t); Store.put('groceryItems', { name: ing.name, qty: ing.qty, unit: ing.unit, group: ing.group, checked: false, fromPlan: false }); inp.value = ''; },
  groceryCheck(d, el) { Store.patch('groceryItems', d.id, { checked: el.checked }); },
  groceryPantry(d) { const g = Store.get('groceryItems', d.id); const p = Store.single('pantry'); const names = (p.names || []).concat(g.name); Store.setSingle('pantry', { names: Array.from(new Set(names)) }); Store.remove('groceryItems', d.id); toast(`${g.name} marked as a pantry staple`, { undo: () => { Store.put('groceryItems', g); Store.setSingle('pantry', { names: (Store.single('pantry').names || []).filter(x => x !== g.name) }); } }); },
  pantryRemove(d) { Store.setSingle('pantry', { names: (Store.single('pantry').names || []).filter(x => x !== d.name) }); },
  groceryReuse() { Store.all('groceryItems').forEach(g => { if (g.checked) Store.patch('groceryItems', g.id, { checked: false }, { silent: true }); }); Sync.schedule(); bump(); toast('List reset for another shop'); },
  groceryClearChecked() { const gone = Store.all('groceryItems').filter(g => g.checked); gone.forEach(g => Store.remove('groceryItems', g.id, { silent: true })); Sync.schedule(); bump(); toast(`Removed ${gone.length} bought items`, { undo: () => gone.forEach(g => Store.put('groceryItems', g)) }); },
  groceryGroup(d, el) { Store.patch('groceryItems', d.id, { group: el.value }); },
});
function renderPlanner() {
  const ws = Food.weekStart(); const days = D.range(ws, D.add(ws, 6)); const plan = Food.plan('w' + ws); const today = D.today();
  return `<div class="card stack"><div class="row between"><div class="row-nw"><button class="btn icon ghost sm" type="button" data-act="foodWeek" data-n="-1" aria-label="Previous week">${icon('chevronl')}</button><strong>Week of ${esc(D.fmt(ws, 'long'))}</strong><button class="btn icon ghost sm" type="button" data-act="foodWeek" data-n="1" aria-label="Next week">${icon('chevron')}</button><button class="btn ghost sm" type="button" data-act="foodWeek" data-to="${today}">This week</button></div><div class="row"><button class="btn sm" type="button" data-act="foodCopyPrev">${icon('copy')} Copy last week</button><button class="btn sm" type="button" data-act="groceryGenerate">${icon('list')} Build grocery list</button></div></div>
    <div style="overflow-x:auto"><div class="planner"><div></div>${days.map(d => `<div class="ph ${d === today ? 'today' : ''}">${DAYS[D.dow(d)].slice(0, 3)} ${+d.slice(8)}</div>`).join('')}
      ${MEALS.map(m => `<div class="pl">${m[0].toUpperCase() + m.slice(1)}</div>${days.map(d => { const s = plan.slots[d + '|' + m]; return `<div class="mealcell dropzone ${s ? 'filled' : ''}" data-zone="${d}|${m}" draggable="${s ? 'true' : 'false'}" data-dragid="${d}|${m}" data-act="slotEdit" data-date="${d}" data-meal="${m}" role="button" tabindex="0">${s ? `<span class="mt">${esc(Food.slotLabel(s))}</span><span class="ms">${s.kind === 'recipe' && s.servings ? plural(s.servings, 'serving') : s.kind === 'out' ? 'out' : s.kind === 'leftovers' ? 'leftovers' : ''}</span>` : `<span class="faint">+</span>`}</div>`; }).join('')}`).join('')}
      <div class="pl">Prep notes</div>${days.map(d => `<div><input class="input sm" aria-label="Prep notes ${d}" id="prep_${d}" data-prep="${d}" value="${esc((plan.prep || {})[d] || '')}" placeholder="Prep…"></div>`).join('')}</div></div>
    <p class="tiny faint">Drag a meal to another day, or open it and choose Move to… Leftovers and eating out count as meals too.</p></div>`;
}
function recipeCard(r) { return `<div class="card tight stack-s"><div class="row-nw between"><div class="title grow" style="font-weight:600" data-act="edit" data-col="recipes" data-id="${r.id}">${esc(r.name)}</div>${menuBtn('recipes', r.id)}</div><div class="row small muted">${r.servings ? `<span>${plural(r.servings, 'serving')}</span>` : ''}${r.prepTime ? `<span>· ${esc(r.prepTime)}</span>` : ''}${r.cost ? `<span>· ~${money(r.cost)}</span>` : ''}${r.protein ? `<span>· ${r.protein} g protein</span>` : ''}${demoTag(r)}</div><div class="chips">${r.reliable ? '<span class="pill accent">Reliable</span>' : ''}${(r.tags || []).map(t => `<span class="pill">${esc(t)}</span>`).join('')}</div><div class="small muted">${(r.ingredients || []).slice(0, 6).map(i => esc(i.name)).join(', ')}${(r.ingredients || []).length > 6 ? '…' : ''}</div></div>`; }
registerPage({
  id: 'food', title: 'Food & Meals', icon: 'utensils',
  render() {
    const tab = UI.get('food') || 'planner';
    const head = `<div class="page-head"><div><h1>Food & meal planning</h1><p>Plan the week, keep recipes you trust, and build a grocery list from the plan. Keep your recipes halal; this app only ever suggests what you've entered.</p></div><button class="btn primary" type="button" data-act="new" data-col="recipes">${icon('plus')} Recipe</button></div>
      ${tabsHtml('food', [{ id: 'planner', label: 'This week' }, { id: 'recipes', label: 'Recipes', count: Store.all('recipes').length }, { id: 'groceries', label: 'Groceries', count: Store.all('groceryItems').filter(g => !g.checked).length }], tab)}`;
    let body = '';
    if (tab === 'planner') body = renderPlanner();
    else if (tab === 'recipes') { const tag = UI.get('recipeTag') || 'All'; const all = Store.all('recipes').sort(byKey('name')); const reliable = all.filter(r => r.reliable); const list = all.filter(r => tag === 'All' || (r.tags || []).includes(tag));
      body = `<div class="stack-l">${reliable.length ? `<div><div class="eyebrow mb">Reliable meals</div><div class="grid grid-3">${reliable.map(recipeCard).join('')}</div></div>` : '<div class="notice">Mark recipes as <strong>reliable</strong> to keep your go-to meals at the top.</div>'}<div><div class="row between mb"><div class="chips">${['All'].concat(RECIPE_TAGS).map(t => `<button class="chipbtn" type="button" aria-pressed="${t === tag}" data-act="setUi" data-k="recipeTag" data-v="${t}">${t}</button>`).join('')}</div></div>${list.length ? `<div class="grid grid-3">${list.map(recipeCard).join('')}</div>` : emptyState('No recipes yet. Ingredients are one per line so the grocery list can add them up.', `<button class="btn primary" type="button" data-act="new" data-col="recipes">Add a recipe</button>`)}</div></div>`; }
    else { const items = Store.all('groceryItems'); const pantry = Store.single('pantry').names || []; const groups = {}; items.forEach(g => { (groups[g.group || 'Other'] = groups[g.group || 'Other'] || []).push(g); });
      body = `<div class="card stack"><div class="row between"><div class="quickadd grow"><input class="input" id="qa_grocery" placeholder="Add an item, e.g. 2 lemons" data-enter="groceryAdd"><button class="btn" type="button" data-act="groceryAdd">${icon('plus')}</button></div><div class="row"><button class="btn sm" type="button" data-act="groceryGenerate">${icon('refresh')} From this week's plan</button><button class="btn sm ghost" type="button" data-act="groceryReuse">Reuse list</button><button class="btn sm ghost" type="button" data-act="groceryClearChecked">Remove bought</button></div></div>
        ${items.length ? GROCERY_GROUPS.filter(g => groups[g]).map(g => `<div><div class="eyebrow mb">${esc(g)}</div><div class="list">${groups[g].sort(byKey('name')).map(it => `<div class="item ${it.checked ? 'done' : ''}"><input type="checkbox" class="cb sq" ${it.checked ? 'checked' : ''} data-act="groceryCheck" data-id="${it.id}" aria-label="${esc(it.name)}"><div class="body"><div class="title" data-act="edit" data-col="groceryItems" data-id="${it.id}">${it.qty != null ? `<strong class="num">${it.qty}${it.unit ? ' ' + esc(it.unit) : ''}</strong> ` : ''}${esc(it.name)}</div>${it.flag ? `<div class="meta"><span class="pill warn">${esc(it.flag)}</span></div>` : ''}</div><select class="select sm" style="width:auto" aria-label="Group" data-act-change="groceryGroup" data-group="${it.id}">${optList(GROCERY_GROUPS, it.group)}</select><button class="btn ghost sm" type="button" data-act="groceryPantry" data-id="${it.id}" title="Pantry staple — leave off future lists">Pantry</button>${menuBtn('groceryItems', it.id)}</div>`).join('')}</div></div>`).join('') : emptyState('The list is empty. Build it from this week\'s plan or add items by hand.')}
        <details><summary class="small muted" style="cursor:pointer">Pantry staples skipped when building lists (${pantry.length})</summary><div class="chips mt">${pantry.map(n => `<span class="pill">${esc(n)} <button class="btn icon ghost sm" type="button" data-act="pantryRemove" data-name="${esc(n)}" aria-label="Remove ${esc(n)} from pantry" style="width:20px;height:20px;min-height:20px;min-width:20px">${icon('x')}</button></span>`).join('') || '<span class="muted small">None yet. Use the Pantry button on an item.</span>'}</div></details></div>`; }
    return head + body;
  },
  mount(root) {
    enableDnD(root, { item: '.mealcell[draggable="true"]', zone: '.mealcell', onDrop: (from, to) => { if (from === to) return; const ws = Food.weekStart(); const p = clone(Food.plan('w' + ws)); const a = p.slots[from], b = p.slots[to]; if (b) p.slots[from] = b; else delete p.slots[from]; p.slots[to] = a; Store.put('mealPlans', p); toast('Meal moved'); } });
    root.addEventListener('change', e => { const pr = e.target.closest('[data-prep]'); if (pr) { const p = clone(Food.plan('w' + Food.weekStart())); p.prep = p.prep || {}; p.prep[pr.dataset.prep] = pr.value; Store.put('mealPlans', p, { silent: true }); Sync.schedule(); SaveStatus.saving(); return; } const g = e.target.closest('[data-group]'); if (g) Actions.groceryGroup({ id: g.dataset.group }, g); });
    root.addEventListener('keydown', e => { const c = e.target.closest('.mealcell'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); Actions.slotEdit(c.dataset); } });
  },
});
Schemas.groceryItems = { label: 'Grocery item', titleKey: 'name', fields: () => [{ key: 'name', label: 'Item', required: true }, { key: 'qty', label: 'Quantity', type: 'number', step: 'any' }, { key: 'unit', label: 'Unit' }, { key: 'group', label: 'Group', type: 'select', options: GROCERY_GROUPS }], beforeSave(m) { m.flag = ''; } };
Schemas.mealPlans = { label: 'Meal plan', titleKey: 'id', fields: () => [] };
QuickCapture.register({ label: 'Meal', icon: 'utensils', desc: 'Plan a meal this week', module: 'food', act: () => chooseSlot(s => Actions.slotEdit({ date: s.key.split('|')[0], meal: s.key.split('|')[1] })) });
registerSearch(q => Store.all('recipes').filter(r => matchText(q, r.name, (r.ingredients || []).map(i => i.name).join(' '), (r.tags || []).join(' '))).map(r => ({ kind: 'Recipe', title: r.name, sub: (r.tags || []).join(', '), open: () => openRecord('recipes', r.id) })));

