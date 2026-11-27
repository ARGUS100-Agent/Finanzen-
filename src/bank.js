/* =========================================================
   Bank: Umsätze (ING über Enable Banking), Kategorien,
   Erstattungen vom Vater, Abos, Gehaltseingänge
   ========================================================= */

const CATS = [
  { k: 'Lebensmittel', ic: 'shopping-cart', kw: ['rewe', 'lidl', 'aldi', 'edeka', 'penny', 'netto marken', 'netto filiale', 'kaufland', 'tegut', 'alnatura', 'denns', 'globus', 'norma', 'nahkauf', 'hit markt', 'prepmymeal'] },
  { k: 'Drogerie', ic: 'sparkles', kw: ['dm-drogerie', 'dm drogerie', 'dm fil', 'rossmann', 'mueller', 'müller'] },
  { k: 'Tanken', ic: 'fuel', kw: ['aral', 'shell', 'esso', 'totalenergies', 'total ', 'jet tank', 'agip', 'eni ', 'avia', 'star tank', 'tankstelle', 'hem tank', 'orlen'] },
  { k: 'Essen & Trinken', ic: 'utensils', kw: ['lieferando', 'mcdonald', 'burger king', 'starbucks', 'restaurant', 'doener', 'döner', 'pizza', 'cafe', 'café', 'wolt', 'uber eats', 'kfc', 'subway', 'baeckerei', 'bäckerei', 'backhaus', 'sushi', 'bar '] },
  { k: 'Shopping', ic: 'shopping-bag', kw: ['amazon', 'amzn', 'zalando', 'otto ', 'ebay', 'mediamarkt', 'saturn', 'ikea', 'h&m', 'zara', 'about you', 'vinted', 'temu', 'shein', 'decathlon', 'snipes', 'apple store'] },
  { k: 'Abos & Software', ic: 'repeat', kw: ['netflix', 'spotify', 'apple.com', 'itunes', 'google', 'youtube', 'disney', 'audible', 'openai', 'chatgpt', 'anthropic', 'claude.ai', 'dazn', 'prime video', 'icloud', 'microsoft', 'adobe', 'tradingview', 'discord', 'patreon', 'whop'] },
  { k: 'Sport & Gesundheit', ic: 'dumbbell', kw: ['mcfit', 'fitx', 'clever fit', 'urban sports', 'apotheke', 'fitness', 'gym', 'bjj', 'jiu', 'esn', 'myprotein', 'sauna', 'therme', 'arzt', 'praxis'] },
  { k: 'Mobilität', ic: 'train-front', kw: ['db vertrieb', 'deutsche bahn', 'rmv', 'flixbus', 'uber', 'bolt', 'parken', 'parkhaus', 'apcoa', 'easypark', 'deutschlandticket', 'waschstrasse', 'waschanlage'] },
  { k: 'Telefon & Internet', ic: 'smartphone', kw: ['telekom', 'vodafone', 'o2 ', 'telefonica', '1&1', 'congstar', 'fraenk'] },
  { k: 'Versicherung', ic: 'shield', kw: ['versicherung', 'allianz', 'huk', 'axa', 'ergo', 'debeka', 'tk ', 'aok'] },
  { k: 'Wohnen', ic: 'house', kw: ['miete', 'stadtwerke', 'strom', 'ovag', 'rundfunk', 'gez'] },
  { k: 'Freizeit', ic: 'party-popper', kw: ['kino', 'cinestar', 'eventim', 'ticket', 'steam', 'playstation', 'xbox', 'nintendo', 'friseur', 'barber'] },
  { k: 'Uni', ic: 'graduation-cap', kw: ['justus-liebig', 'jlu', 'studierendenwerk', 'semesterbeitrag'] },
  { k: 'Shop (Business)', ic: 'store', kw: ['shopify', 'cjdropshipping', 'cj dropshipping', 'meta platforms', 'facebk', 'tiktok ads'], count: false },
  { k: 'Investieren & Sparen', ic: 'piggy-bank', kw: ['trade republic', 'scalable', 'smartbroker', 'justtrade', 'bitpanda', 'coinbase', 'kraken', 'binance', 'consorsbank', 'comdirect', 'extrakonto', 'tagesgeld', 'depot', 'polymarket'], count: false },
  { k: 'Bargeld abgehoben', ic: 'banknote', kw: ['geldautomat', 'bargeldauszahlung', 'bargeld', 'atm ', 'auszahlung ga'], count: false },
  { k: 'Umbuchung', ic: 'arrow-left-right', kw: [], count: false },
  { k: 'Sonstiges', ic: 'circle-dashed', kw: [] }
];
const CAT = Object.fromEntries(CATS.map((c) => [c.k, c]));

const KINDS = {
  ausgabe: 'Ausgabe',
  neutral: 'Zählt nicht (Sparen/Umbuchung)',
  erstattet: 'Vom Vater erstattet',
  lohn_dhl: 'DHL-Gehalt',
  lohn_dd: 'Dressdreams-Zahlung',
  vater: 'Erstattung vom Vater',
  rueck: 'Rückzahlung (mindert Ausgaben)',
  einkommen: 'Sonstiges Einkommen',
  umbuchung: 'Umbuchung / zählt nicht',
  pruefen: 'Zu prüfen'
};

function catCounts(k) {
  const own = S.settings.cats[k];
  if (own && own.count != null) return own.count;
  const c = CAT[k];
  return !c || c.count !== false;
}

function normName(n) { return String(n || '').toLowerCase().replace(/\s+/g, ' ').replace(/[^a-zäöüß0-9 &.\-]/g, '').trim().slice(0, 40); }

function guessCat(name, text) {
  const s = ' ' + (name + ' ' + text).toLowerCase() + ' ';
  for (const c of CATS) for (const k of c.kw) if (s.includes(k)) return c.k;
  return 'Sonstiges';
}

function nameMatches(name, list) {
  const n = normName(name);
  return (list || []).some((x) => { const y = normName(x); return y && n.includes(y); });
}

/* Rohumsatz von Enable Banking → eigenes Format */
function fromEB(t, acc) {
  const amt0 = parseFloat(t.transaction_amount && t.transaction_amount.amount) || 0;
  const amt = r2(t.credit_debit_indicator === 'DBIT' ? -Math.abs(amt0) : Math.abs(amt0));
  const party = amt < 0 ? (t.creditor && t.creditor.name) : (t.debtor && t.debtor.name);
  const text = (t.remittance_information || []).join(' ').trim();
  const date = t.booking_date || t.value_date || t.transaction_date || today();
  const name = (party || (t.bank_transaction_code && t.bank_transaction_code.description) || text.split(/\s{2,}|\//)[0] || 'Unbekannt').trim();
  const ref = t.entry_reference || t.transaction_id || '';
  const id = 'b' + (ref ? hashStr(acc + ref) : hashStr([acc, date, amt, name, text].join('|')));
  return { id, acc, date, amt, name, text: text.slice(0, 240), status: t.status || 'BOOK', mcc: t.merchant_category_code || '' };
}

function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }

/* Umsatz einordnen: Art (kind) und Kategorie */
function classify(t) {
  const set = S.settings;
  const man = S.manual[t.id] || {};
  const rule = S.rules[normName(t.name)] || {};
  const s = (t.name + ' ' + t.text).toLowerCase();
  let kind, cat = man.cat || rule.cat || null;
  if (t.amt > 0) {
    if (man.kind) kind = man.kind;
    else if (rule.kind) kind = rule.kind;
    else if (nameMatches(t.name, set.father)) kind = 'vater';
    else if (/deutsche post|dhl /.test(s + ' ') && !/paket.*erstatt|retoure/.test(s)) kind = 'lohn_dhl';
    else if (/dressdreams|dress dreams/.test(s)) kind = 'lohn_dd';
    else if (nameMatches(t.name, set.self) || /trade republic|scalable|extrakonto|tagesgeld|eigenuebertrag|umbuchung/.test(s)) kind = 'umbuchung';
    else if (guessCat(t.name, t.text) !== 'Sonstiges' && !/gehalt|lohn|bezuege/.test(s)) kind = 'rueck';
    else kind = 'pruefen';
    if (!cat) cat = kind === 'rueck' ? guessCat(t.name, t.text) : (kind === 'umbuchung' ? 'Umbuchung' : 'Einnahme');
  } else {
    if (!cat) cat = nameMatches(t.name, set.self) ? 'Umbuchung' : guessCat(t.name, t.text);
    kind = man.kind === 'neutral' || !catCounts(cat) ? 'neutral' : 'ausgabe';
    if (man.kind === 'ausgabe') kind = 'ausgabe';
  }
  return { kind, cat };
}

/* Gehalt einem Arbeitsmonat zuordnen (Standard: Monat vor dem Zahlungseingang) */
function workMonthOf(t) {
  const man = S.manual[t.id];
  if (man && man.month) return man.month;
  return addMonths(monthOf(t.date), -S.settings.dhl.payDelay);
}

let _txCache = null, _txKey = '';
function txKey() { return Object.keys(S.tx).length + '|' + JSON.stringify(S.manual).length + '|' + JSON.stringify(S.rules).length + '|' + S.matches.length + '|' + S.settings.father.join() + S.settings.self.join() + JSON.stringify(S.settings.cats) + S._rev; }
function invalidate() { _txCache = null; S._rev = (S._rev || 0) + 1; }

/* Alle Umsätze, eingeordnet, mit Erstattungs-Abgleich */
function bankTxList() {
  const key = txKey();
  if (_txCache && key === _txKey) return _txCache;
  const list = Object.values(S.tx).map((t) => {
    const c = classify(t);
    const o = Object.assign({}, t, c);
    if (o.kind === 'lohn_dhl') o.workMonth = workMonthOf(t);
    return o;
  }).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const byId = Object.fromEntries(list.map((t) => [t.id, t]));
  // Erstattungen anwenden (gespeicherte Zuordnungen)
  for (const mt of S.matches) {
    const cr = byId[mt.credit];
    if (!cr) continue;
    cr.kind = 'vater'; cr.matched = mt;
    for (const d of mt.debits) {
      if (byId[d]) { byId[d].kind = 'erstattet'; byId[d].matchedBy = cr.id; }
    }
  }
  _txCache = list; _txKey = txKey();
  return list;
}

/* Erstattungen vom Vater automatisch zuordnen:
   gleicher Betrag wie eine Ausgabe – oder wie die Summe aus 2 bis 4 Ausgaben – in den 45 Tagen davor */
function autoMatch() {
  invalidate();
  const list = bankTxList();
  const used = new Set();
  for (const mt of S.matches) { used.add(mt.credit); for (const d of mt.debits) used.add(d); }
  for (const c of S.cash) if (c.matched) used.add(c.id);
  let added = 0;
  const credits = list.filter((t) => t.kind === 'vater' && !used.has(t.id) && t.status !== 'PDNG').sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const cr of credits) {
    const lo = addDays(cr.date, -45), hi = addDays(cr.date, 3);
    const cand = [];
    for (const t of list) {
      if (t.amt < 0 && !used.has(t.id) && t.status !== 'PDNG' && t.date >= lo && t.date <= hi && t.kind === 'ausgabe') cand.push({ id: t.id, c: Math.round(-t.amt * 100), date: t.date, cash: false });
    }
    for (const c of S.cash) if (!used.has(c.id) && c.date >= lo && c.date <= hi) cand.push({ id: c.id, c: Math.round(c.amount * 100), date: c.date, cash: true });
    cand.sort((a, b) => (a.date < b.date ? 1 : -1)); // neueste zuerst
    const target = Math.round(cr.amt * 100);
    const pick = findCombo(cand.slice(0, 30), target, 4);
    if (pick) {
      const mt = { credit: cr.id, debits: pick.filter((p) => !p.cash).map((p) => p.id), cash: pick.filter((p) => p.cash).map((p) => p.id), auto: true };
      S.matches.push(mt);
      used.add(cr.id);
      for (const p of pick) { used.add(p.id); if (p.cash) { const c = S.cash.find((x) => x.id === p.id); if (c) c.matched = cr.id; } }
      added++;
    }
  }
  if (added) { invalidate(); save(); }
  return added;
}

/* Kombination mit genau dem Zielbetrag finden (kleinste Anzahl, neueste bevorzugt) */
function findCombo(c, target, maxN) {
  for (let n = 1; n <= maxN; n++) {
    const res = combo(c, target, n, 0, []);
    if (res) return res;
  }
  return null;
}
function combo(c, rest, n, i, acc) {
  if (n === 0) return rest === 0 ? acc.slice() : null;
  for (let k = i; k < c.length; k++) {
    if (c[k].c > rest) continue;
    acc.push(c[k]);
    const r = combo(c, rest - c[k].c, n - 1, k + 1, acc);
    if (r) return r;
    acc.pop();
  }
  return null;
}

function unmatch(creditId) {
  const mt = S.matches.find((x) => x.credit === creditId);
  if (!mt) return;
  for (const id of (mt.cash || [])) { const c = S.cash.find((x) => x.id === id); if (c) delete c.matched; }
  S.matches = S.matches.filter((x) => x !== mt);
  invalidate(); save();
}

/* ---------- Abo-Erkennung ---------- */
function detectSubs() {
  const groups = {};
  for (const t of bankTxList()) {
    if (t.amt >= 0 || t.status === 'PDNG' || t.kind === 'erstattet') continue;
    const k = normName(t.name);
    (groups[k] = groups[k] || []).push(t);
  }
  const out = [];
  const t0 = today();
  for (const k of Object.keys(groups)) {
    const g = groups[k].slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    if (g.length < 2) continue;
    const amts = g.map((t) => -t.amt).sort((a, b) => a - b);
    const med = amts[Math.floor(amts.length / 2)];
    const sim = g.filter((t) => Math.abs(-t.amt - med) <= Math.max(1, med * 0.15));
    if (sim.length < 2) continue;
    const gaps = [];
    for (let i = 1; i < sim.length; i++) gaps.push(daysBetween(sim[i - 1].date, sim[i].date));
    gaps.sort((a, b) => a - b);
    const gap = gaps[Math.floor(gaps.length / 2)];
    let per = null, f = 0;
    if (gap >= 6 && gap <= 8) { per = 'wöchentlich'; f = 52 / 12; }
    else if (gap >= 26 && gap <= 35) { per = 'monatlich'; f = 1; }
    else if (gap >= 85 && gap <= 95) { per = 'vierteljährlich'; f = 1 / 3; }
    else if (gap >= 350 && gap <= 380) { per = 'jährlich'; f = 1 / 12; }
    if (!per) continue;
    if (sim.length < 3 && per !== 'jährlich' && per !== 'monatlich') continue;
    const last = sim[sim.length - 1];
    const active = daysBetween(last.date, t0) <= gap * 1.6;
    out.push({ key: k, name: last.name, cat: last.cat, amount: r2(-last.amt), per, monthly: r2(-last.amt * f), last: last.date, next: addDays(last.date, gap), count: sim.length, active });
  }
  return out.sort((a, b) => b.monthly - a.monthly);
}

/* ---------- Verbindung zur Weiterleitung (Cloudflare Worker) ---------- */
async function relay(path, body) {
  const b = S.settings.bank;
  if (!b.relay) throw new Error('Keine Weiterleitung eingetragen');
  const url = b.relay.replace(/\/+$/, '') + path;
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-app-key': b.key || '' }, body: JSON.stringify(body || {}) });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok || !data || data.error) throw new Error((data && data.error) || ('HTTP ' + res.status));
  return data;
}

async function bankStart() {
  const st = await relay('/start', { bank: 'ING', country: 'DE' });
  S.settings.bank.state = st.state; save();
  return st; // {url, state, validUntil}
}

async function bankPoll() {
  const b = S.settings.bank;
  if (!b.state) return null;
  const r = await relay('/result', { state: b.state });
  if (r && r.session_id) {
    b.session = r.session_id;
    b.validUntil = r.valid_until || '';
    b.accounts = (r.accounts || []).map((a) => ({ uid: a.uid, iban: a.iban ? '…' + String(a.iban).slice(-4) : '', name: a.name || a.product || 'Konto', currency: a.currency || 'EUR', on: true }));
    b.state = '';
    save();
    return r;
  }
  return null;
}

let syncing = false;
async function bankSync(full) {
  const b = S.settings.bank;
  if (syncing || !b.session || !b.accounts.length) return { n: 0 };
  syncing = true;
  try {
    let n = 0;
    for (const a of b.accounts.filter((x) => x.on !== false)) {
      const from = full || !b.last ? (b.from || (today().slice(0, 4) + '-01-01')) : addDays(b.last.slice(0, 10), -10);
      const r = await relay('/tx', { account: a.uid, from });
      // Vorgemerkte Umsätze immer frisch übernehmen
      for (const id of Object.keys(S.tx)) if (S.tx[id].acc === a.uid && S.tx[id].status === 'PDNG') delete S.tx[id];
      for (const raw of r.transactions || []) {
        const t = fromEB(raw, a.uid);
        if (!S.tx[t.id]) n++;
        S.tx[t.id] = t;
      }
      try {
        const bal = await relay('/bal', { account: a.uid });
        const pick = (bal.balances || []).find((x) => ['CLBD', 'ITBD', 'CLAV', 'ITAV', 'XPCD'].includes(x.balance_type)) || (bal.balances || [])[0];
        if (pick) a.balance = { amount: parseFloat(pick.balance_amount.amount), at: new Date().toISOString() };
      } catch (e) { /* Saldo optional */ }
    }
    b.last = new Date().toISOString();
    invalidate();
    autoMatch();
    save();
    return { n };
  } finally { syncing = false; }
}

function consentDaysLeft() {
  const v = S.settings.bank.validUntil;
  if (!v) return null;
  return Math.floor((new Date(v) - Date.now()) / 864e5);
}
