/* ===== finimport.js ===== */
/* Statement import: drop in a bank or credit-card statement (CSV, PDF or pasted text);
   every line is sorted into income, spending or transfer and given a category you can change. */
'use strict';

const FIN_RULES = [
  // [type, category, keywords] — first match wins; your own corrections are checked before these
  ['Transfer', 'Transfer', ['payment thank you', 'payment - thank you', 'payment received', 'paiement', 'credit card payment', 'visa payment', 'mastercard payment', 'mc payment', 'amex payment', 'card payment', 'online transfer', 'transfer to', 'transfer from', 'tfr to', 'tfr from', 'tfr-to', 'tfr-fr', 'internet transfer', 'between accounts', 'to savings', 'from savings', 'investment purchase', 'wealthsimple', 'questrade']],
  ['Income', 'Stipend / salary', ['payroll', 'salary', 'pay deposit', 'direct deposit', 'stipend', 'ucalgary pay', 'university of calgary pay', 'employer']],
  ['Income', 'Scholarship', ['scholarship', 'bursary', 'award', 'studentship', 'nserc', 'cihr', 'alberta innovates']],
  ['Income', 'Teaching / RA', ['teaching assistant', 'ta pay', 'research assistant']],
  ['Income', 'Other income', ['interest paid', 'interest earned', 'gst credit', 'gst/hst', 'canada carbon', 'climate action', 'cra ', 'government of canada', 'canada fed', 'cashback', 'cash back', 'rewards redemption']],
  ['Expense', 'Housing and utilities', ['rent', 'mortgage', 'enmax', 'atco', 'direct energy', 'epcor', 'utilities', 'utility', 'condo fee', 'property mgmt', 'property management', 'tenant insurance', 'rogers', 'telus', 'bell canada', 'bell mobility', 'shaw', 'freedom mobile', 'fido', 'koodo', 'virgin plus', 'public mobile', 'chatr', 'lucky mobile', 'internet']],
  ['Expense', 'Subscriptions', ['netflix', 'spotify', 'apple.com/bill', 'itunes', 'icloud', 'google one', 'google storage', 'youtube premium', 'youtubepremium', 'disney plus', 'disney+', 'crave', 'prime video', 'amazon prime', 'amzn prime', 'audible', 'openai', 'chatgpt', 'anthropic', 'claude.ai', 'notion', 'adobe', 'microsoft 365', 'microsoft*', 'dropbox', 'patreon', 'substack', 'canva', 'grammarly', 'duolingo', 'linkedin', 'github', 'membership fee', 'annual fee']],
  ['Expense', 'Eating out', ['uber eats', 'ubereats', 'doordash', 'skipthedishes', 'skip the dishes', 'restaurant', 'cafe', 'café', 'coffee', 'starbucks', 'tim hortons', 'tims ', 'mcdonald', 'a&w', 'wendy', 'subway', 'pizza', 'domino', 'sushi', 'ramen', 'burger', 'chipotle', 'popeyes louisiana', 'kfc', 'shawarma', 'bakery', 'bistro', 'grill', 'pub ', 'diner', 'deli', 'boba', 'bubble tea', 'chatime', 'second cup', 'booster juice', 'freshii', 'mary brown', 'harvey', 'denny', 'boston pizza', 'earls', 'cactus club', 'kinjo', 'pho', 'taco', 'noodle', 'kitchen', 'eatery', 'dessert', 'donut', 'krispy', 'dairy queen', 'baskin', 'menchie', 'cinnabon', 'taste of', 'halal guys', 'osmow', 'mucho burrito', 'chick-fil-a', 'five guys', 'panago', 'little caesars', 'pizza hut', 'jollibee', 'church\'s chicken', 'lazeez']],
  ['Expense', 'Groceries', ['superstore', 'real canadian', 'safeway', 'sobeys', 'calgary co-op', 'co-op food', 'coop food', 'save-on', 'save on foods', 'no frills', 'nofrills', 'freshco', 'costco', 't&t', 'h mart', 'loblaws', 'metro ', 'iga ', 'food basics', 'whole foods', 'farm boy', 'grocery', 'groceries', 'supermarket', 'halal meat', 'butcher', 'bulk barn', 'walmart supercentre', 'fresh market', 'produce', 'instacart', 'voila', 'oriental market', 'italian centre', 'community natural']],
  ['Expense', 'Transportation', ['uber trip', 'ubertrip', 'uber canada', 'uber *trip', 'lyft', 'calgary transit', 'transit', 'petro-canada', 'petro canada', 'petrocan', 'shell ', 'esso', 'husky', 'co-op gas', 'coop gas', 'chevron', 'mobil', 'fas gas', 'gas bar', 'fuel', 'parking', 'impark', 'parkplus', 'indigo park', 'precise parkl', 'calgary parking', 'car wash', 'carwash', 'auto ', 'automotive', 'mechanic', 'harley', 'motorcycle', 'tire', 'registry', 'oil change', 'jiffy lube', 'mr. lube', 'evo car', 'communauto', 'enterprise rent', 'budget rent', 'turo']],
  ['Expense', 'Sports & fitness', ['gym', 'fitness', 'goodlife', 'anytime fitness', 'planet fitness', 'evolve', 'crossfit', 'ymca', 'rec centre', 'recreation', 'sport chek', 'sportchek', 'mec ', 'mountain equipment', 'decathlon', 'badminton', 'soccer', 'futsal', 'golf', 'climb', 'bouldering', 'yoga', 'pilates', 'martial', 'boxing', 'protein', 'supplement', 'nutrition house', 'popeyes supplements', 'atmosphere', 'running room', 'nike', 'adidas', 'under armour', 'gymshark', 'lululemon', 'sports', 'athletic', 'arena', 'swim', 'ski ', 'skate']],
  ['Expense', 'Health & personal care', ['pharmacy', 'shoppers drug', 'rexall', 'london drugs', 'pharmasave', 'drug mart', 'dentist', 'dental', 'clinic', 'medical', 'physio', 'chiro', 'massage', 'optometr', 'eyewear', 'salon', 'barber', 'spa ', 'beauty', 'sephora', 'nail', 'lash', 'skincare', 'health']],
  ['Expense', 'Entertainment', ['cineplex', 'cinema', 'movie', 'theatre', 'theater', 'concert', 'ticketmaster', 'eventbrite', 'steam', 'playstation', 'xbox', 'nintendo', 'bowling', 'museum', 'zoo', 'escape room', 'arcade', 'stampede', 'spruce meadows', 'live nation', 'tickets']],
  ['Expense', 'Education', ['university', 'ucalgary', 'u of c', 'tuition', 'bookstore', 'coursera', 'udemy', 'textbook', 'mcat', 'aamc', 'casper', 'acuity', 'exam fee', 'application fee', 'college']],
  ['Expense', 'Travel', ['air canada', 'westjet', 'flair air', 'porter air', 'lynx air', 'airline', 'airbnb', 'hotel', 'expedia', 'booking.com', 'marriott', 'hilton', 'hyatt', 'via rail', 'airport', 'yyc ', 'duty free', 'hostel', 'travel']],
  ['Expense', 'Charity', ['donation', 'donate', 'red cross', 'zakat', 'sadaqah', 'sadaqa', 'mosque', 'masjid', 'islamic relief', 'islamic', 'charity', 'gofundme', 'unicef', 'canadahelps', 'launchgood', 'food bank']],
  ['Expense', 'Gifts', ['gift', 'flowers', 'florist', '1-800-flowers', 'card shop']],
  ['Expense', 'Shopping', ['amazon', 'amzn', 'walmart', 'winners', 'homesense', 'marshalls', 'h&m', 'zara', 'uniqlo', 'aritzia', 'best buy', 'ikea', 'canadian tire', 'dollarama', 'dollar tree', 'indigo', 'chapters', 'etsy', 'shein', 'temu', 'apple store', 'staples', 'the bay', 'hudson', 'simons', 'old navy', 'gap ', 'urban outfitters', 'american eagle', 'roots', 'aldo', 'foot locker', 'sport', 'mall', 'store', 'shop', 'boutique', 'ebay', 'paypal']],
];
const SPEND_GROUP = { 'Groceries': 'Food', 'Eating out': 'Food' };

const FinImport = {
  /* ---------- reading the file ---------- */
  async readFile(file) {
    const name = (file.name || '').toLowerCase();
    if (name.endsWith('.pdf') || file.type === 'application/pdf') return { kind: 'pdf', text: await FinImport.pdfText(file) };
    const text = await file.text();
    return { kind: /\.(csv|tsv)$/.test(name) || FinImport.looksDelimited(text) ? 'csv' : 'text', text };
  },
  pdfjs: null,
  async pdfText(file) {
    if (!FinImport.pdfjs) {
      const base = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/';
      try { FinImport.pdfjs = await import(base + 'pdf.min.mjs'); FinImport.pdfjs.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs'; }
      catch (e) { throw new Error('Could not load the PDF reader (needs an internet connection). Try the CSV download from your bank instead.'); }
    }
    const doc = await FinImport.pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; const lines = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p); const tc = await page.getTextContent(); const rows = [];
      tc.items.forEach(it => { if (!it.str || !it.str.trim()) return; const y = Math.round(it.transform[5]); const x = it.transform[4]; let row = rows.find(r => Math.abs(r.y - y) <= 3); if (!row) rows.push(row = { y, parts: [] }); row.parts.push({ x, s: it.str }); });
      rows.sort((a, b) => b.y - a.y).forEach(r => lines.push(r.parts.sort((a, b) => a.x - b.x).map(q => q.s.trim()).join('  ')));
    }
    if (!lines.join('').trim()) throw new Error('This PDF has no readable text (it may be a scanned image). Download the CSV from your bank instead.');
    return lines.join('\n');
  },
  looksDelimited(text) { const ls = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 12); if (ls.length < 2) return false; const c = ls.map(l => (l.match(/,|\t|;/g) || []).length); return c.every(n => n >= 2) && Math.max(...c) - Math.min(...c) <= 2; },

  /* ---------- CSV ---------- */
  splitCsv(text) {
    const first = text.split(/\r?\n/).find(l => l.trim()) || ''; const delim = (first.match(/\t/g) || []).length >= 2 ? '\t' : (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
      if (ch === '"') q = true; else if (ch === delim) { row.push(cur); cur = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += ch;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows.map(r => r.map(c => c.trim())).filter(r => r.some(c => c));
  },
  fromCsv(text, ctx) {
    const rows = FinImport.splitCsv(text); if (!rows.length) return [];
    const isDate = v => !!FinImport.parseDate(v, ctx); const isNum = v => FinImport.parseAmount(v) != null;
    // header row?
    let head = null; let start = 0;
    for (let i = 0; i < Math.min(rows.length, 6); i++) { const r = rows[i]; if (r.some(c => /date|description|amount|debit|credit|withdraw|deposit|details|merchant|payee|memo|transaction/i.test(c)) && !r.some(isDate)) { head = r.map(c => c.toLowerCase()); start = i + 1; break; } }
    const data = rows.slice(start).filter(r => r.some(isDate)); if (!data.length) return [];
    const ncol = Math.max(...data.map(r => r.length)); const col = n => data.map(r => r[n] || '');
    const find = re => head ? head.findIndex(h => re.test(h)) : -1;
    let dateC = find(/^(transaction )?date$|date posted|posting date|trans(action)? date|^date/); if (dateC < 0 || !col(dateC).filter(Boolean).every(isDate)) dateC = [...Array(ncol).keys()].find(i => col(i).filter(Boolean).length && col(i).filter(Boolean).every(isDate));
    let debitC = find(/debit|withdraw|money out|paid out/), creditC = find(/credit(?! card)|deposit|money in|paid in/), amtC = find(/^amount|amount$|cad\$|transaction amount|^cad/);
    let descC = find(/description|details|merchant|payee|^name$|narrative|transaction$/); const desc2C = find(/description 2|memo/);
    const numericCols = [...Array(ncol).keys()].filter(i => i !== dateC && col(i).filter(Boolean).length && col(i).filter(Boolean).every(isNum) && !col(i).every(v => /^\d{6,}$/.test(v.replace(/\s/g, ''))));
    if (amtC < 0 && debitC < 0) {
      // no header: a column that is sometimes empty pairs with another → debit/credit; a column that is always filled after them is a balance
      const sparse = numericCols.filter(i => col(i).some(v => !v)); const full = numericCols.filter(i => col(i).every(v => v));
      if (sparse.length >= 2) { debitC = sparse[0]; creditC = sparse[1]; } else if (full.length) amtC = full[0];
    }
    const textCols = [...Array(ncol).keys()].filter(i => i !== dateC && !numericCols.includes(i) && col(i).some(v => /[a-z]{2}/i.test(v)) && !col(i).every(v => /^[\d\s*'-]+$/.test(v)));
    const descCols = descC >= 0 ? [descC].concat(desc2C >= 0 && desc2C !== descC ? [desc2C] : []) : textCols;
    const out = [];
    data.forEach(r => {
      const date = FinImport.parseDate(r[dateC], ctx); if (!date) return;
      let amount = null; if (amtC >= 0) amount = FinImport.parseAmount(r[amtC]); else { const d = FinImport.parseAmount(r[debitC]), c = FinImport.parseAmount(r[creditC]); if (d) amount = -Math.abs(d); else if (c) amount = Math.abs(c); }
      if (amount == null || amount === 0) return;
      const description = descCols.map(i => r[i] || '').filter(v => v && v !== '-').join(' ').replace(/\s+/g, ' ').trim();
      out.push({ date, amount, description, signed: amtC >= 0 ? 'single' : 'split' });
    });
    return out;
  },

  /* ---------- PDF or pasted text: one line per transaction ---------- */
  fromText(text, ctx) {
    const MON = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
    const dateRe = new RegExp(`^(\\d{4}-\\d{2}-\\d{2}|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|${MON}\\s+\\d{1,2}(?:,?\\s+\\d{4})?|\\d{1,2}\\s+${MON}(?:\\s+\\d{4})?)\\b`, 'i');
    const amtRe = /(\(?-?\$?\s?\d{1,3}(?:,\d{3})*\.\d{2}\)?(?:\s?(?:CR|DR|-))?)/gi;
    const out = []; let prevBal = null;
    text.split(/\r?\n/).forEach(raw => {
      let line = raw.replace(/\s+/g, ' ').trim(); const m = line.match(dateRe); if (!m) return;
      const date = FinImport.parseDate(m[1], ctx); if (!date) return; line = line.slice(m[0].length).trim();
      const m2 = line.match(dateRe); if (m2 && FinImport.parseDate(m2[1], ctx)) line = line.slice(m2[0].length).trim(); // posting date after the transaction date
      const amts = [...line.matchAll(amtRe)].map(x => ({ s: x[1], i: x.index })); if (!amts.length) return;
      let amount = FinImport.parseAmount(amts[0].s); let description = line.slice(0, amts[0].i).trim();
      if (amts.length >= 2) { // the last number is the running balance: its change tells money in from money out
        const bal = FinImport.parseAmount(amts[amts.length - 1].s);
        if (prevBal != null && bal != null) amount = Math.abs(amount) * (bal >= prevBal ? 1 : -1); else amount = -Math.abs(amount);
        prevBal = bal; out.push({ date, amount, description, signed: 'balance' }); return;
      }
      if (/opening balance|previous (statement )?balance|balance forward/i.test(description)) { prevBal = FinImport.parseAmount(amts[0].s); return; }
      if (/\b(balance|total|subtotal|minimum payment|credit limit|available credit)\b/i.test(description)) return;
      out.push({ date, amount, description, signed: 'single' });
    });
    return out;
  },

  /* ---------- small parsers ---------- */
  parseAmount(v) {
    if (v == null) return null; let s = String(v).trim(); if (!s || !/\d/.test(s)) return null;
    let neg = false; if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); } if (/\s?(CR)$/i.test(s)) { neg = !neg; s = s.replace(/\s?CR$/i, ''); } s = s.replace(/\s?DR$/i, '');
    if (/-$/.test(s)) { neg = !neg; s = s.slice(0, -1); } if (/^-/.test(s.replace(/[$\s]/g, ''))) { neg = !neg; }
    s = s.replace(/[^\d.,]/g, ''); if (/,\d{2}$/.test(s) && !/\.\d{2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
    if (!/^\d+(\.\d+)?$/.test(s)) return null; const n = Math.round(parseFloat(s) * 100) / 100; return neg ? -n : n;
  },
  parseDate(v, ctx = {}) {
    if (!v) return null; const s = String(v).trim().replace(/\s+/g, ' '); let y, m, d;
    const MONS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    let x;
    if ((x = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) [y, m, d] = [+x[1], +x[2], +x[3]];
    else if ((x = s.match(/^(\d{4})(\d{2})(\d{2})$/))) [y, m, d] = [+x[1], +x[2], +x[3]];
    else if ((x = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/))) { let a = +x[1], b = +x[2]; y = +x[3]; if (y < 100) y += 2000; if (ctx.dayFirst || a > 12) [d, m] = [a, b]; else [m, d] = [a, b]; }
    else if ((x = s.match(/^(\d{1,2})\/(\d{1,2})$/))) { let a = +x[1], b = +x[2]; if (ctx.dayFirst || a > 12) [d, m] = [a, b]; else [m, d] = [a, b]; }
    else if ((x = s.match(/^([a-z]{3,4})[a-z]*\.? (\d{1,2})(?:,? (\d{4}))?$/i)) && MONS.includes(x[1].slice(0, 3).toLowerCase())) { m = MONS.indexOf(x[1].slice(0, 3).toLowerCase()) + 1; d = +x[2]; y = x[3] ? +x[3] : null; }
    else if ((x = s.match(/^(\d{1,2}) ([a-z]{3,4})[a-z]*\.?(?: (\d{4}))?$/i)) && MONS.includes(x[2].slice(0, 3).toLowerCase())) { d = +x[1]; m = MONS.indexOf(x[2].slice(0, 3).toLowerCase()) + 1; y = x[3] ? +x[3] : null; }
    else return null;
    if (!y) { y = ctx.year || +D.today().slice(0, 4); if (!ctx.year && m > +D.today().slice(5, 7) + 1) y -= 1; }
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y > 1990 && y < 2100)) return null;
    return `${y}-${pad(m)}-${pad(d)}`;
  },
  context(text) {
    const years = (text.match(/\b20\d{2}\b/g) || []).map(Number).filter(y => y <= +D.today().slice(0, 4) + 1); const count = {}; years.forEach(y => { count[y] = (count[y] || 0) + 1; });
    const year = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
    const dm = (text.match(/\b(\d{1,2})\/(\d{1,2})\/\d{2,4}\b/g) || []).map(t => t.split('/').map(Number));
    const dayFirst = dm.some(([a]) => a > 12) && !dm.some(([, b]) => b > 12);
    const card = /\b(visa|mastercard|amex|american express|credit card|card number|minimum payment|credit limit|statement balance)\b/i.test(text);
    return { year: year ? +year : null, dayFirst, card };
  },

  /* ---------- sorting into income / spending / transfer ---------- */
  key(desc) { return String(desc || '').toLowerCase().replace(/[^a-z& ]+/g, ' ').replace(/\b(pos|purchase|debit|visa|interac|ach|pre ?auth|online|e ?transfer|retail|ca|ab|calgary|edmonton|canada|on|bc)\b/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ') || '?'; },
  rules() { return Settings.get().finRules || {}; },
  classify(row, isCard) {
    const desc = ' ' + row.description.toLowerCase().replace(/\s+/g, ' ') + ' ';
    // money in or out? Credit cards list purchases as positive amounts.
    const out = isCard ? row.amount > 0 : row.amount < 0; const amount = Math.abs(row.amount);
    const learned = null; // each line is judged on its own
    if (!learned && /(visa|mastercard|master card|amex|american express|credit card|\bmc\b)/.test(desc) && /payment|pymt|pmt/.test(desc)) return { type: 'Transfer', category: 'Transfer', amount };
    if (learned) return Object.assign({ amount, refund: learned.type === 'Expense' && !out, learned: true }, learned);
    for (const [type, category, words] of FIN_RULES) {
      if (!words.some(w => FinImport.has(desc, w))) continue;
      if (type === 'Transfer') return { type, category, amount };
      if (type === 'Income' && out) continue; // an "award" you paid for isn't income
      if (type === 'Expense' && !out) {
        if (/refund|return|reversal|credit adj|rebate/.test(desc)) return { type: 'Expense', category: FinImport.fitCat(category), amount, refund: true };
        continue;
      }
      return { type, category: type === 'Expense' ? FinImport.fitCat(category) : category, amount };
    }
    if (!out) {
      if (/refund|return|reversal|rebate/.test(desc)) return { type: 'Expense', category: FinImport.fitCat('Shopping'), amount, refund: true };
      if (/e-?transfer|etransfer|interac/.test(desc)) return { type: 'Income', category: 'Gift received', amount, guess: true };
      return { type: 'Income', category: 'Other income', amount, guess: true };
    }
    if (/e-?transfer|etransfer|interac/.test(desc)) return { type: 'Expense', category: FinImport.fitCat('Other'), amount, guess: true };
    return { type: 'Expense', category: FinImport.fitCat('Other'), amount, guess: true };
  },
  /* keyword match: short words must match whole ("pho" isn't "phone"); longer ones may start a word ("climb" → "climbing") */
  _re: {},
  has(desc, w) { w = w.trim(); const re = FinImport._re[w] || (FinImport._re[w] = new RegExp('(^|[^a-z0-9])' + w.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + (w.length <= 4 ? '(?![a-z])' : ''), 'i')); return re.test(desc); },
  /* Card statements list purchases as positive numbers, bank statements as negative. Let the known shops vote. */
  guessCard(rows, ctx) {
    if (!rows.length || rows[0].signed !== 'single') return false;
    const votes = rows.map(r => { const d = ' ' + r.description.toLowerCase() + ' '; return FIN_RULES.some(([t, , w]) => t === 'Expense' && w.some(x => FinImport.has(d, x))) ? Math.sign(r.amount) : 0; }).filter(Boolean);
    if (votes.length >= 2) return votes.filter(v => v > 0).length > votes.length / 2;
    const pay = rows.filter(r => /payment.{0,6}thank|payment received|paiement/i.test(r.description)).map(r => Math.sign(r.amount));
    if (pay.length) return pay.every(v => v < 0);
    const pos = rows.filter(r => r.amount > 0).length; return ctx.card ? pos >= rows.length / 2 : pos > rows.length * 0.75;
  },
  fitCat(c) { const cats = categories(); if (cats.includes(c)) return c; const alt = { 'Sports & fitness': ['Fitness', 'Sports'], 'Health & personal care': ['Health', 'Personal care'], 'Housing and utilities': ['Housing', 'Utilities', 'Bills'], 'Eating out': ['Restaurants', 'Food'], Groceries: ['Food'] }[c] || []; return alt.find(a => cats.includes(a)) || (cats.includes('Other') ? 'Other' : cats[cats.length - 1]); },
  dupKey(t) { return `${t.date}|${Number(t.amount).toFixed(2)}|${FinImport.key(t.description)}`; },

  /* ---------- build the review list ---------- */
  prepare(rawRows, ctx, isCard, account) {
    const have = new Set(Store.all('transactions').map(t => t.importKey || FinImport.dupKey(t)));
    const near = new Set(Store.all('transactions').map(t => `${t.date}|${Number(t.amount).toFixed(2)}`));
    const seen = new Set(); const claimed = new Set();
    return rawRows.map((r, i) => {
      const c = FinImport.classify(r, isCard); const row = Object.assign({ i, date: r.date, raw: r.amount, description: FinImport.tidy(r.description), account }, c);
      row.importKey = `${row.date}|${row.amount.toFixed(2)}|${FinImport.key(r.description)}`;
      row.dup = have.has(row.importKey) || seen.has(row.importKey) ? 'yes' : near.has(`${row.date}|${row.amount.toFixed(2)}`) ? 'maybe' : '';
      seen.add(row.importKey); row.on = !row.dup;
      if (!row.dup && typeof Pending !== 'undefined') {
        const dir = row.type === 'Income' || row.refund ? 'in' : row.type === 'Expense' ? 'out' : (r.amount > 0) === !isCard ? 'in' : 'out';
        const nm = row.description.toLowerCase();
        const cands = Pending.open().filter(p => p.direction === dir && Math.abs((p.amount || 0) - row.amount) < 0.005 && !claimed.has(p.id) && (!p.created || row.date >= D.add(p.created, -3)));
        const pm = cands.find(p => p.person && nm.includes(p.person.toLowerCase().split(' ')[0])) || cands[0];
        if (pm) { claimed.add(pm.id); row.pend = pm.id; Object.assign(row, Pending.txFor(pm, row.date), { description: row.description, guess: false }); }
      }
      return row;
    });
  },
  tidy(s) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    const cut = s.replace(/^(contactless |visa debit )?(interac |e-?)?(retail |pos |debit card |point of sale )?(purchase|payment|bill payment|online banking payment|online banking transfer|pre-?authori[sz]ed debit|misc payment|withdrawal)( - ?\d+)?\s+/i, ''); if (cut.length >= 3 && !/^(-|received|thank|to |from )/i.test(cut)) s = cut;
    return s.split(' ').map(w => /[A-Z]{2,}/.test(w) && w === w.toUpperCase() && !/^(AB|BC|ON|QC|CA|USA|ATM|RBC|TD|BMO|CIBC|UCALGARY|CRA|GST|HST|ETF|A&W|KFC|H&M|T&T|YYC|MEC|ID)$/.test(w.replace(/[^A-Z&]/g, '')) ? w.toLowerCase().replace(/(^|[-/(])([a-z])/g, (m, a, b) => a + b.toUpperCase()) : w).join(' ');
  },
};

/* ---------- the import window ---------- */
let finImp = null; // { rows, ctx, isCard, account, name }
function finImpSelect(r) {
  const cur = r.type === 'Transfer' ? 'Transfer|Transfer' : `${r.type}|${r.category}`;
  const spend = categories().map(c => `<option value="Expense|${esc(c)}" ${cur === 'Expense|' + c ? 'selected' : ''}>${esc(c)}</option>`).join('');
  const inc = INCOME_CATEGORIES.map(c => `<option value="Income|${esc(c)}" ${cur === 'Income|' + c ? 'selected' : ''}>${esc(c)}</option>`).join('');
  return `<select class="select sm fi-cat" data-fi="${r.i}" aria-label="Category for ${esc(r.description)}"><optgroup label="Spending">${spend}</optgroup><optgroup label="Income">${inc}</optgroup><optgroup label="Not spending or income"><option value="Transfer|Transfer" ${cur === 'Transfer|Transfer' ? 'selected' : ''}>Transfer / card payment</option></optgroup></select>`;
}
function finImpSummary() {
  const on = finImp.rows.filter(r => r.on); const inc = on.filter(r => r.type === 'Income').reduce((s, r) => s + r.amount, 0); const sp = on.filter(r => r.type === 'Expense').reduce((s, r) => s + (r.refund ? -r.amount : r.amount), 0);
  const byCat = {}; on.filter(r => r.type === 'Expense').forEach(r => { byCat[r.category] = (byCat[r.category] || 0) + (r.refund ? -r.amount : r.amount); });
  const cats = Object.entries(byCat).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const food = (byCat['Groceries'] || 0) + (byCat['Eating out'] || 0);
  return `<div class="tiles fi-tiles"><div class="tile"><div class="l">Income</div><div class="v" style="color:var(--ok)">${money(inc)}</div></div><div class="tile"><div class="l">Spending</div><div class="v">${money(sp)}</div></div><div class="tile"><div class="l">Transfers</div><div class="v">${on.filter(r => r.type === 'Transfer').length}</div><div class="tiny faint">not counted</div></div><div class="tile"><div class="l">To import</div><div class="v">${on.length}<span class="small muted"> of ${finImp.rows.length}</span></div></div></div>
    ${cats.length ? `<div class="fi-cats">${cats.map(([c, v]) => `<span class="fi-chip"><b>${esc(c)}</b> ${money(v)}</span>`).join('')}${food && byCat['Groceries'] && byCat['Eating out'] ? `<span class="fi-chip food"><b>All food</b> ${money(food)}</span>` : ''}</div>` : ''}`;
}
function finImpReview() {
  const rows = finImp.rows; const dups = rows.filter(r => r.dup === 'yes').length; const guesses = rows.filter(r => r.guess && r.on).length;
  return `<div class="stack">
    <div class="row-nw between wrap"><div class="small muted">${esc(finImp.name)} · ${plural(rows.length, 'line')} found${dups ? ` · ${dups} already in your Life Hub (unticked)` : ''}</div>
      <div class="row-nw"><label class="small muted" for="fiAcct">Account</label><select class="select sm" id="fiAcct" style="width:auto"><option value="">— not set —</option>${optList(accountNames(), finImp.account || '')}</select><button class="btn ghost sm" type="button" data-act="fiFlip" title="Use if spending shows up as income">${icon('refresh')} Flip in/out</button></div></div>
    <div id="fiSum">${finImpSummary()}</div>
    ${guesses ? `<div class="notice small">${plural(guesses, 'line')} couldn't be matched and ${guesses === 1 ? 'is' : 'are'} marked <span class="pill warn">check</span>. Pick the right category for each one.</div>` : ''}
    <div class="fi-list">${rows.map(r => `<div class="fi-row ${r.on ? '' : 'off'} ${r.type === 'Income' ? 'inc' : r.type === 'Transfer' ? 'tfr' : ''}" data-row="${r.i}">
      <input type="checkbox" class="fi-on" data-fi="${r.i}" ${r.on ? 'checked' : ''} aria-label="Import ${esc(r.description)}">
      <div class="fi-main"><div class="fi-desc"><input class="input sm fi-dtext" data-fi="${r.i}" value="${esc(r.description || '')}" aria-label="Description">${r.guess ? ' <span class="pill warn">check</span>' : ''}${r.refund ? ' <span class="pill info">refund</span>' : ''}${r.pend ? ` <span class="pill ok">settles: ${esc(Pending.label(Store.get('pending', r.pend) || {}))}</span>` : ''}${r.dup === 'yes' ? ' <span class="pill">already added</span>' : r.dup === 'maybe' ? ' <span class="pill">possible duplicate</span>' : ''}</div><div class="fi-date">${esc(D.fmt(r.date))}</div></div>
      ${finImpSelect(r)}
      <div class="fi-amt num">${r.type === 'Income' || r.refund ? '+' : r.type === 'Transfer' ? '' : '−'}<input class="input sm num fi-atext" data-fi="${r.i}" inputmode="decimal" value="${r.amount.toFixed(2)}" aria-label="Amount"></div></div>`).join('')}</div>
  </div>`;
}
function finImpStart() {
  return `<div class="stack">
    <p class="small muted">Download your statement from online banking and drop it here. Every line is sorted into <b>income</b>, <b>spending</b> or a <b>transfer</b> (like a card payment), and given a category — food, sports, shopping and so on. You check it before anything is saved.</p>
    <label class="fi-drop" for="fiFile" id="fiDrop">${icon('upload')}<b>Choose a statement</b><span class="small muted">CSV works best · PDF works for most banks</span><input type="file" id="fiFile" accept=".csv,.tsv,.txt,.pdf,text/csv,application/pdf" hidden></label>
    <details class="disclose small"><summary>Or paste the text instead</summary><textarea class="textarea mt" id="fiPaste" rows="6" placeholder="Copy the transaction list from your bank's website and paste it here"></textarea><div class="row mt"><button class="btn" type="button" data-act="fiPasteGo">Read pasted text</button></div></details>
    <details class="disclose small"><summary>Where do I get the CSV?</summary><ul class="howto"><li><b>RBC, TD, CIBC, BMO, Scotiabank:</b> open the account online → <i>Download</i> or <i>Export transactions</i> → choose CSV / Excel / "Spreadsheet" → pick the dates.</li><li><b>Credit cards</b> work the same way from the card's page.</li><li>On iPhone, save the file to Files, then choose it here.</li><li>You can change the name, amount and category of any line before importing, and edit them any time after in Transactions.</li></ul></details>
    <p class="tiny faint">The statement is read on your device. Only the transactions you import are saved — never the file itself or your account number.</p>
  </div>`;
}
let finImpModal = null;
function openFinImport() {
  finImp = null;
  finImpModal = Modal.open({ title: 'Import a statement', size: 'wide', html: finImpStart(), foot: `<button class="btn" type="button" data-close>Cancel</button><button class="btn primary" type="button" data-act="fiImport" id="fiGo" disabled>Import</button>`, onMount(ov) {
    const body = $('.modal-body', ov);
    ov.addEventListener('change', async e => {
      if (e.target.id === 'fiFile' && e.target.files[0]) { await finImpLoad(() => FinImport.readFile(e.target.files[0]), e.target.files[0].name); return; }
      const on = e.target.closest('.fi-on'); if (on) { const r = finImp.rows[+on.dataset.fi]; r.on = on.checked; on.closest('.fi-row').classList.toggle('off', !r.on); finImpRefresh(); return; }
      const sel = e.target.closest('.fi-cat'); if (sel) {
        const [type, category] = sel.value.split('|'); const r = finImp.rows[+sel.dataset.fi]; const k = FinImport.key(r.description);
        // the same place elsewhere in this statement follows along, and it's remembered for next time
        r.type = type; r.category = category; r.guess = false; r.refund = type === 'Expense' && r.refund; void k;
        const sc = body.scrollTop; body.innerHTML = finImpReview(); body.scrollTop = sc; finImpRefresh(); return;
      }
      const dt = e.target.closest('.fi-dtext'); if (dt) { finImp.rows[+dt.dataset.fi].description = dt.value.trim(); return; }
      const at = e.target.closest('.fi-atext'); if (at) { const v = FinImport.parseAmount(at.value); const r = finImp.rows[+at.dataset.fi]; if (v) r.amount = Math.abs(v); at.value = r.amount.toFixed(2); finImpRefresh(); return; }
      if (e.target.id === 'fiAcct') finImp.account = e.target.value;
    });
    const drop = $('#fiDrop', ov);
    ['dragover', 'dragenter'].forEach(t => body.addEventListener(t, e => { e.preventDefault(); if (drop) drop.classList.add('over'); }));
    body.addEventListener('dragleave', () => { if (drop) drop.classList.remove('over'); });
    body.addEventListener('drop', async e => { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) await finImpLoad(() => FinImport.readFile(f), f.name); });
  } });
}
async function finImpLoad(getText, name) {
  const body = $('.modal-body', finImpModal.el); body.innerHTML = `<div class="fi-busy">${icon('refresh')} Reading ${esc(name)}…</div>`;
  try {
    const { kind, text } = await getText(); const ctx = FinImport.context(text);
    let rows = kind === 'csv' ? FinImport.fromCsv(text, ctx) : FinImport.fromText(text, ctx);
    if (!rows.length && kind !== 'csv' && FinImport.looksDelimited(text)) rows = FinImport.fromCsv(text, ctx);
    if (!rows.length) throw new Error("Couldn't find any transactions in that file. Try the CSV download from your bank, or paste the list instead.");
    // credit cards: purchases are listed as positive amounts. Guess from the words on the statement and the signs.
    const isCard = FinImport.guessCard(rows, ctx);
    const acct = Store.all('accounts').find(a => isCard ? a.type === 'Credit card' : a.type === 'Chequing');
    finImp = { raw: rows, ctx, isCard, account: acct ? acct.name : '', name };
    finImp.rows = FinImport.prepare(rows, ctx, isCard, finImp.account);
    body.innerHTML = finImpReview(); finImpRefresh();
  } catch (e) { console.warn(e); body.innerHTML = finImpStart(); toast(e.message || 'Could not read that file'); }
}
function finImpRefresh() { const s = $('#fiSum'); if (s) s.innerHTML = finImpSummary(); const go = $('#fiGo'); if (go) { const n = finImp ? finImp.rows.filter(r => r.on).length : 0; go.disabled = !n; go.textContent = n ? `Import ${plural(n, 'transaction')}` : 'Import'; } }
Object.assign(Actions, {
  finImport() { openFinImport(); },
  async fiPasteGo() { const t = ($('#fiPaste') || {}).value || ''; if (!t.trim()) { toast('Paste your transactions first'); return; } await finImpLoad(async () => ({ kind: FinImport.looksDelimited(t) ? 'csv' : 'text', text: t }), 'Pasted text'); },
  fiFlip() { if (!finImp) return; finImp.isCard = !finImp.isCard; const keep = new Map(finImp.rows.map(r => [r.i, r.on])); finImp.rows = FinImport.prepare(finImp.raw, finImp.ctx, finImp.isCard, finImp.account); finImp.rows.forEach(r => { if (keep.has(r.i) && !r.dup) r.on = keep.get(r.i); }); $('.modal-body', finImpModal.el).innerHTML = finImpReview(); finImpRefresh(); toast('Money in and out swapped'); },
  fiImport() {
    if (!finImp) return; const on = finImp.rows.filter(r => r.on); if (!on.length) return;
    const acct = ($('#fiAcct') || {}).value || finImp.account || '';
    const made = on.map(r => { const t = Store.put('transactions', { date: r.date, amount: r.amount, type: r.type, category: r.type === 'Transfer' ? 'Transfer' : r.category, description: r.description, account: acct || undefined, refund: !!r.refund, importKey: r.importKey, source: 'statement', pendingId: r.pend || undefined }, { silent: true }); if (r.pend) Store.patch('pending', r.pend, { status: 'settled', settledDate: r.date, txId: t.id }, { silent: true }); return t; });
    const settledN = on.filter(r => r.pend).length;
    Sync.schedule(); SaveStatus.saving();
    const months = {}; on.forEach(r => { const m = D.monthKey(r.date); months[m] = (months[m] || 0) + 1; }); const top = Object.keys(months).sort((a, b) => months[b] - months[a])[0];
    finImpModal.close(); UI.set('finMonth', top); UI.set('finance', 'overview'); if (App.route !== 'finance') App.go('finance'); else bump();
    toast(`Imported ${plural(made.length, 'transaction')}${settledN ? ` · ${settledN} pending ticked off` : ''}`, { undo: () => { made.forEach(t => { Store.remove('transactions', t.id, { silent: true }); if (t.pendingId) Store.patch('pending', t.pendingId, { status: 'open', settledDate: null, txId: null }, { silent: true }); }); bump(); } });
  },
});
Object.assign(Actions, {
  async txDelete(d) { const t = Store.get('transactions', d.id); if (!t) return; Store.remove('transactions', d.id); toast('Transaction deleted', { undo: () => Store.put('transactions', t) }); },
});
