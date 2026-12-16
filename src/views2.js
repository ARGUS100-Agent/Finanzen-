/* =========================================================
   Ansichten: Ausgaben, Ziel, Mehr (Bank, DHL-Fragen, Tipps, Einstellungen, Backup)
   ========================================================= */

/* ---------- Ausgaben ---------- */
VIEWS.geld = function () {
  const m = UI.geldMonth || monthOf(today());
  const sub = UI.sub.geld || 'liste';
  const b = S.settings.bank;
  let h = head('Ausgaben', 'Konto & Bargeld') + monthNav(m, 'gmonth');
  const last = b.last ? new Date(b.last) : null;
  h += '<div class="quick">' + (b.session ? '<button class="btn" data-act="sync">' + icon('refresh-cw') + 'Aktualisieren</button>' : '<button class="btn" data-act="mehr-sub" data-v="bank">' + icon('landmark') + 'ING verbinden</button>') + '<button class="btn" data-act="cash-new">' + icon('banknote') + 'Bargeld</button></div>';
  if (last) h += '<p class="tiny center">Stand ' + last.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + (b.accounts[0] && b.accounts[0].balance ? ' · Kontostand ' + eur(b.accounts[0].balance.amount) : '') + '</p>';
  const list = bankTxList();
  const nOpen = list.filter((t) => t.kind === 'vater' && !t.matched).length, nCheck = list.filter((t) => t.kind === 'pruefen').length;
  h += seg('geld-sub', [['liste', 'Umsätze'], ['kat', 'Kategorien'], ['erstattung', 'Erstattet' + (nOpen ? ' •' : '')], ['pruefen', 'Prüfen' + (nCheck ? ' (' + nCheck + ')' : '')], ['abos', 'Abos']], sub);
  const sm = summarize(monthStart(m), monthEnd(m));
  if (sub === 'kat') {
    h += card('<div class="card-h"><h3>Nach Kategorie</h3><button class="link" data-act="budgets">Budgets ' + icon('chevron-right') + '</button></div>' + '<div class="stats3">' + stat('Ausgaben', eur(sm.spent)) + stat('Einkommen', eur(sm.income)) + stat('Übrig', eurS(sm.saldo), sm.saldo >= 0 ? 'ok' : 'warn') + '</div>' + catBars(sm, m));
    return h;
  }
  if (sub === 'erstattung') return h + reimburseView(list);
  if (sub === 'pruefen') return h + checkView(list);
  if (sub === 'abos') return h + subsView();
  // Umsätze
  const items = list.filter((t) => monthOf(t.date) === m).map((t) => ({ d: t.date, t }))
    .concat(S.cash.filter((c) => monthOf(c.date) === m).map((c) => ({ d: c.date, c }))).sort((a, b2) => (a.d < b2.d ? 1 : a.d > b2.d ? -1 : 0));
  if (UI.filter) h += '<p class="tiny center">Filter: ' + esc(UI.filter) + ' · <button class="link" data-act="filter" data-v="">aufheben</button></p>';
  const shown = UI.filter ? items.filter((it) => (it.t ? it.t.cat : it.c.cat) === UI.filter) : items;
  if (!shown.length) return h + card(empty(b.session ? 'Keine Umsätze in diesem Monat.' : 'Noch keine Umsätze. Verbinde die ING unter „Mehr → Bank“ – bis dahin kannst du Bargeld eintragen.', 'receipt'));
  let cur = '', l = '';
  for (const it of shown) {
    if (it.d !== cur) { cur = it.d; l += '<p class="day">' + dLabel(cur) + '</p>'; }
    if (it.c) {
      const c = it.c, ci = CAT[c.cat] || CAT.Sonstiges;
      l += '<button class="entry' + (c.matched ? ' is-off' : '') + '" data-act="cash-edit" data-v="' + c.id + '"><span class="e-ic">' + icon(ci.ic) + '</span><span class="e-m"><b>' + esc(c.note || 'Bargeld') + '</b><small>' + esc(c.cat) + ' · Bargeld' + (c.matched ? ' · vom Vater erstattet' : '') + '</small></span><span class="e-r neg">−' + eur(c.amount) + '</span></button>';
    } else {
      const t = it.t, ci = CAT[t.cat] || (t.amt > 0 ? { ic: 'arrow-down-left' } : CAT.Sonstiges);
      const off = ['neutral', 'erstattet', 'umbuchung', 'vater', 'lohn_dd'].includes(t.kind) || (t.kind === 'lohn_dhl');
      const lab = t.amt > 0 ? KINDS[t.kind] : (t.kind === 'ausgabe' ? t.cat : t.cat + ' · ' + KINDS[t.kind]);
      l += '<button class="entry' + (off && t.kind !== 'lohn_dhl' ? ' is-off' : '') + (t.status === 'PDNG' ? ' is-plan' : '') + '" data-act="tx" data-v="' + t.id + '"><span class="e-ic' + (t.amt > 0 ? ' p-in' : '') + '">' + icon(t.amt > 0 ? (t.kind === 'lohn_dhl' ? 'package' : t.kind === 'vater' ? 'hand-coins' : 'arrow-down-left') : ci.ic) + '</span><span class="e-m"><b>' + esc(t.name) + '</b><small>' + esc(lab) + (t.status === 'PDNG' ? ' · vorgemerkt' : '') + '</small></span><span class="e-r ' + (t.amt > 0 ? 'pos' : 'neg') + '">' + (t.amt > 0 ? '+' : '−') + eur(Math.abs(t.amt)) + '</span></button>';
    }
  }
  return h + card(l, 'list');
};

function reimburseView(list) {
  const open = list.filter((t) => t.kind === 'vater' && !t.matched);
  const done = list.filter((t) => t.kind === 'vater' && t.matched);
  let h = '';
  if (!S.settings.father.length) h += card('<p class="note warn">' + icon('user') + '<span>Trag unter „Mehr → Einstellungen“ ein, unter welchem Namen dein Vater überweist. Dann verrechnet die App seine Überweisungen automatisch mit deinen Ausgaben.</span></p>');
  h += card('<p class="muted">Überweisungen vom Vater zählen nie als Einkommen. Hat eine Ausgabe (oder die Summe aus bis zu 4 Ausgaben der letzten 45 Tage) genau denselben Betrag, verschwinden beide aus deiner Bilanz.</p>');
  let o = '<div class="card-h"><h3>Offen</h3></div>';
  if (!open.length) o += '<p class="muted">Alles zugeordnet.</p>';
  for (const t of open) o += '<div class="pair"><div class="row"><div class="row-l"><b>' + esc(t.name) + '</b><small>' + dLabel(t.date) + (t.text ? ' · ' + esc(t.text.slice(0, 60)) : '') + '</small></div><div class="row-r pos">+' + eur(t.amt) + '</div></div><div class="pair-btns"><button class="btn small" data-act="match-pick" data-v="' + t.id + '">' + icon('link') + 'Ausgaben wählen</button><button class="btn small ghost" data-act="match-none" data-v="' + t.id + '">Ohne Ausgabe ignorieren</button></div></div>';
  h += card(o);
  let d = '<div class="card-h"><h3>Verrechnet</h3><button class="link" data-act="automatch">neu abgleichen</button></div>';
  if (!done.length) d += '<p class="muted">Noch nichts verrechnet.</p>';
  const byId = Object.fromEntries(list.map((t) => [t.id, t]));
  for (const t of done.slice(0, 40)) {
    const deb = (t.matched.debits || []).map((id) => byId[id]).filter(Boolean);
    const cash = (t.matched.cash || []).map((id) => S.cash.find((c) => c.id === id)).filter(Boolean);
    d += '<div class="pair"><div class="row"><div class="row-l"><b>' + dLabel(t.date) + ' · ' + esc(t.name) + '</b><small>' + (t.matched.none ? 'ohne Ausgabe ignoriert' : deb.map((x) => esc(x.name) + ' ' + eur(-x.amt)).concat(cash.map((c) => esc(c.note || 'Bargeld') + ' ' + eur(c.amount))).join(' + ')) + (t.matched.auto ? ' · automatisch' : '') + '</small></div><div class="row-r pos">' + eur(t.amt) + '</div></div><div class="pair-btns"><button class="btn small ghost" data-act="unmatch" data-v="' + t.id + '">' + icon('unlink') + 'Lösen</button></div></div>';
  }
  return h + card(d);
}

function checkView(list) {
  const items = list.filter((t) => t.kind === 'pruefen');
  if (!items.length) return card(empty('Keine Zahlungseingänge zu prüfen.', 'check-circle'));
  let h = '<p class="muted pad">Eingänge, die die App nicht sicher einordnen kann. Nur was du als Einkommen markierst, zählt fürs Ziel.</p>';
  for (const t of items) {
    h += card('<div class="row"><div class="row-l"><b>' + esc(t.name) + '</b><small>' + dLabel(t.date) + (t.text ? ' · ' + esc(t.text.slice(0, 80)) : '') + '</small></div><div class="row-r pos">+' + eur(t.amt) + '</div></div>' +
      '<div class="pair-btns wrap">' + [['einkommen', 'Einkommen'], ['vater', 'Vom Vater'], ['lohn_dd', 'Dressdreams'], ['rueck', 'Rückzahlung'], ['umbuchung', 'Zählt nicht']].map(([k, l]) => '<button class="btn small" data-act="kind-set" data-v="' + t.id + '" data-k="' + k + '">' + l + '</button>').join('') + '</div>');
  }
  return h;
}

function subsView() {
  const subs = detectSubs();
  if (!subs.length) return card(empty('Noch keine wiederkehrenden Abbuchungen erkannt – dafür braucht die App mindestens 2–3 Monate Kontoumsätze.', 'repeat'));
  const act = subs.filter((s) => s.active);
  let h = card('<div class="stats3">' + stat('Aktive Abos', String(act.length)) + stat('pro Monat', eur(sum(act, (s) => s.monthly))) + stat('pro Jahr', eur(sum(act, (s) => s.monthly) * 12, 0)) + '</div>');
  let l = '';
  for (const s of subs) l += '<div class="row' + (s.active ? '' : ' is-off') + '"><div class="row-l"><b>' + esc(s.name) + '</b><small>' + s.per + ' · ' + s.count + '× · zuletzt ' + dLabel(s.last) + (s.active ? ' · nächste ca. ' + dLabel(s.next) : ' · vermutlich gekündigt') + '</small></div><div class="row-r">' + eur(s.amount) + '<small>' + eur(s.monthly) + '/Monat</small></div></div>';
  return h + card(l);
}

/* ---------- Formulare: Umsatz, Bargeld, Erstattung, Budgets ---------- */
function openTx(id) {
  const t = bankTxList().find((x) => x.id === id);
  if (!t) return;
  const man = S.manual[t.id] || {};
  const kinds = t.amt > 0 ? ['lohn_dhl', 'lohn_dd', 'vater', 'einkommen', 'rueck', 'umbuchung', 'pruefen'] : ['ausgabe', 'neutral'];
  const months = []; for (let i = -3; i <= 1; i++) months.push(addMonths(monthOf(t.date), i));
  openSheet(t.amt > 0 ? 'Zahlungseingang' : 'Ausgabe', '<form id="f-tx">' +
    '<div class="tx-top"><b class="' + (t.amt > 0 ? 'pos' : 'neg') + '">' + (t.amt > 0 ? '+' : '−') + eur(Math.abs(t.amt)) + '</b><span>' + esc(t.name) + '</span><small>' + dLabel(t.date) + (t.status === 'PDNG' ? ' · vorgemerkt' : '') + '</small>' + (t.text ? '<p class="tiny">' + esc(t.text) + '</p>' : '') + '</div>' +
    (t.kind === 'erstattet' ? '<p class="note ok">' + icon('hand-coins') + '<span>Vom Vater erstattet – zählt nicht als Ausgabe.</span></p>' : '') +
    field('Art', sel('kind', kinds.map((k) => [k, KINDS[k]]), man.kind || (t.kind === 'erstattet' ? 'ausgabe' : t.kind))) +
    field('Kategorie', sel('cat', CATS.map((c) => c.k).concat(t.amt > 0 ? ['Einnahme'] : []), t.cat)) +
    (t.amt > 0 ? field('Arbeitsmonat (nur DHL-Gehalt)', sel('month', months.map((x) => [x, monthName(x)]), t.workMonth || workMonthOf(t))) : '') +
    chk('rule', true, 'Immer so für „' + esc(t.name.slice(0, 30)) + '“') +
    '<div class="sh-actions"><button type="submit" class="btn primary">' + icon('check') + 'Speichern</button></div>' +
    '<input type="hidden" name="id" value="' + t.id + '"></form>', {
    onSubmit: (fd) => {
      const o = { cat: fd.cat, kind: fd.kind };
      if (t.amt > 0 && fd.kind === 'lohn_dhl') o.month = fd.month;
      S.manual[t.id] = o;
      if (fd.rule) S.rules[normName(t.name)] = { cat: fd.cat, kind: t.amt > 0 ? fd.kind : (fd.kind === 'neutral' ? 'neutral' : undefined) };
      invalidate(); save();
      return true;
    }
  });
}

function openCash(c) {
  c = c || { date: today(), amount: '', cat: 'Lebensmittel', note: '' };
  openSheet(c.id ? 'Bargeld-Ausgabe' : 'Bargeld ausgegeben', '<form id="f-cash">' +
    '<div class="grid2">' + field('Datum', inp('date', c.date, 'date')) + field('Betrag (€)', moneyInp('amount', c.amount, ' autofocus placeholder="0,00"')) + '</div>' +
    field('Kategorie', sel('cat', CATS.filter((x) => x.count !== false).map((x) => x.k), c.cat)) +
    field('Wofür', inp('note', c.note || '', 'text', ' placeholder="z. B. Döner"')) +
    '<div class="sh-actions">' + (c.id ? '<button type="button" class="btn ghost danger" data-act="cash-del" data-v="' + c.id + '">' + icon('trash-2') + 'Löschen</button>' : '') + '<button type="submit" class="btn primary">' + icon('check') + 'Speichern</button></div>' +
    '<input type="hidden" name="id" value="' + (c.id || '') + '"></form>', {
    onSubmit: (fd) => {
      const a = num(fd.amount);
      if (isNaN(a) || a <= 0) { toast('Bitte Betrag eintragen'); return false; }
      const o = { id: fd.id || uid(), date: fd.date || today(), amount: r2(a), cat: fd.cat, note: (fd.note || '').trim() };
      const i = S.cash.findIndex((x) => x.id === o.id);
      if (i >= 0) { if (S.cash[i].matched) o.matched = S.cash[i].matched; S.cash[i] = o; } else S.cash.push(o);
      invalidate(); save(); UI.geldMonth = monthOf(o.date);
      return true;
    }
  });
}

function openMatchPick(creditId) {
  const list = bankTxList();
  const cr = list.find((t) => t.id === creditId);
  if (!cr) return;
  const lo = addDays(cr.date, -60), hi = addDays(cr.date, 7);
  const cand = list.filter((t) => t.amt < 0 && t.kind === 'ausgabe' && t.date >= lo && t.date <= hi);
  const cash = S.cash.filter((c) => !c.matched && c.date >= lo && c.date <= hi);
  let l = '';
  for (const t of cand) l += '<label class="chk row-chk"><input type="checkbox" name="d_' + t.id + '" data-c="' + (-t.amt) + '"><span><b>' + esc(t.name) + '</b><small>' + dLabel(t.date) + ' · ' + esc(t.cat) + '</small></span><em>' + eur(-t.amt) + '</em></label>';
  for (const c of cash) l += '<label class="chk row-chk"><input type="checkbox" name="c_' + c.id + '" data-c="' + c.amount + '"><span><b>' + esc(c.note || 'Bargeld') + '</b><small>' + dLabel(c.date) + ' · Bargeld</small></span><em>' + eur(c.amount) + '</em></label>';
  openSheet('Erstattung ' + eur(cr.amt) + ' zuordnen', '<form id="f-match"><p class="muted">Wähle die Ausgaben, die dein Vater mit dieser Überweisung (' + dLabel(cr.date) + ') bezahlt hat.</p>' + (l || '<p class="muted">Keine Ausgaben im Zeitraum.</p>') + '<p id="m-sum" class="prev"></p><div class="sh-actions"><button type="submit" class="btn primary">' + icon('check') + 'Zuordnen</button></div></form>', {
    onOpen: (el) => {
      const upd = () => { const s = sum($$('input[type=checkbox]:checked', el), (x) => parseFloat(x.dataset.c)); const d = r2(cr.amt - s); $('#m-sum').innerHTML = 'Ausgewählt ' + eur(s) + ' · ' + (Math.abs(d) < 0.005 ? '<b class="pos">passt genau</b>' : 'Rest ' + eur(d)); };
      el.addEventListener('change', upd); upd();
    },
    onSubmit: (fd) => {
      const debits = Object.keys(fd).filter((k) => k.startsWith('d_') && fd[k]).map((k) => k.slice(2));
      const cashIds = Object.keys(fd).filter((k) => k.startsWith('c_') && fd[k]).map((k) => k.slice(2));
      if (!debits.length && !cashIds.length) { toast('Nichts ausgewählt'); return false; }
      S.matches = S.matches.filter((x) => x.credit !== creditId);
      S.matches.push({ credit: creditId, debits, cash: cashIds, auto: false });
      for (const id of cashIds) { const c = S.cash.find((x) => x.id === id); if (c) c.matched = creditId; }
      invalidate(); save();
      return true;
    }
  });
}

function openBudgets() {
  const b = S.settings.budgets;
  const cats = CATS.filter((c) => c.count !== false && c.k !== 'Umbuchung');
  openSheet('Budgets pro Monat', '<form id="f-bud"><p class="muted">Leer lassen = kein Budget. Die App warnt, wenn du schneller ausgibst als geplant.</p>' +
    cats.map((c) => '<div class="bud">' + icon(c.ic) + '<span>' + c.k + '</span>' + moneyInp('b_' + c.k, b[c.k] || '', ' placeholder="–"') + '</div>').join('') +
    field('Sparziel (% vom Einkommen)', moneyInp('savePct', S.settings.savePct)) +
    '<div class="sh-actions"><button type="submit" class="btn primary">' + icon('check') + 'Speichern</button></div></form>', {
    onSubmit: (fd) => {
      const nb = {};
      for (const k of Object.keys(fd)) if (k.startsWith('b_')) { const v = num(fd[k]); if (!isNaN(v) && v > 0) nb[k.slice(2)] = v; }
      S.settings.budgets = nb;
      const sp = num(fd.savePct); if (!isNaN(sp)) S.settings.savePct = clamp(sp, 0, 100);
      save(); return true;
    }
  });
}

/* ---------- Ziel ---------- */
VIEWS.ziel = function () {
  const cur = monthOf(today());
  const hist = monthHistory(12);
  const active = hist.filter((x) => x.income > 0);
  const reached = active.filter((x) => x.reached && !x.cur);
  const past = active.filter((x) => !x.cur);
  let streak = 0; for (let i = hist.length - 2; i >= 0; i--) { if (hist[i].reached) streak++; else break; }
  if (hist[hist.length - 1].reached) streak++;
  let h = head('Ziel', eur(S.settings.goal, 0) + ' netto pro Monat', '<button class="icon-btn" data-act="goal-edit" aria-label="Ziel ändern">' + icon('pencil') + '</button>');
  h += goalCard(cur);
  h += tipsCard();
  h += card('<div class="card-h"><h3>Letzte 12 Monate</h3></div>' + histChart(hist) +
    '<div class="stats3">' + stat('Geschafft', reached.length + ' von ' + past.length, past.length && reached.length / past.length >= 0.5 ? 'ok' : '') + stat('Ø Einkommen', eur(active.length ? sum(active, (x) => x.income) / active.length : 0, 0)) + stat('Serie', streak + ' Mon.') + '</div>' +
    (past.length ? '<p class="tiny">Gezählt werden Monate mit Einkommen in der App (Schichten oder Gehalt auf dem Konto). Der laufende Monat zählt erst am Monatsende.</p>' : ''));
  let t = '<div class="card-h"><h3>Monate</h3></div><div class="tbl"><div class="tr th"><span>Monat</span><span>Einkommen</span><span>Ausgaben</span><span>Quote</span></div>';
  for (const x of hist.slice().reverse()) {
    if (!x.income && !x.spent) continue;
    t += '<div class="tr' + (x.cur ? ' is-cur' : '') + '"><span>' + monthName(x.m, true) + ' ' + x.m.slice(2, 4) + (x.reached ? ' ' + icon('check', 'ok') : '') + '</span><span>' + eur(x.income, 0) + '</span><span>' + eur(x.spent, 0) + '</span><span class="' + (x.rate != null && x.rate * 100 >= S.settings.savePct ? 'pos' : 'neg') + '">' + (x.rate == null ? '–' : Math.round(x.rate * 100) + '%') + '</span></div>';
  }
  t += '</div><p class="tiny">Quote = Sparquote (was vom Einkommen übrig bleibt). Ziel ' + S.settings.savePct + ' %.</p>';
  h += card(t);
  const y = summarize(today().slice(0, 4) + '-01-01', today().slice(0, 4) + '-12-31');
  h += card('<div class="card-h"><h3>Jahr ' + today().slice(0, 4) + ' bis heute</h3></div><div class="stats3">' + stat('Einkommen', eur(y.income, 0)) + stat('Ausgaben', eur(y.spent, 0)) + stat('Übrig', eurS(y.saldo), y.saldo >= 0 ? 'ok' : 'warn') + '</div>' +
    '<div class="split">' + Object.keys(y.byJob).filter((k) => y.byJob[k]).map((k) => '<span class="pill p-' + k + '">' + JOB[k] + ' ' + eur(y.byJob[k], 0) + '</span>').join('') + '</div>');
  return h;
};

function histChart(hist) {
  const W = 340, H = 150, P = 4, goal = S.settings.goal;
  const max = Math.max(goal * 1.15, ...hist.map((x) => x.income));
  const bw = (W - P * 2) / hist.length;
  const y = (v) => H - 18 - (v / max) * (H - 30);
  let s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Einkommen der letzten 12 Monate">';
  hist.forEach((x, i) => {
    const xx = P + i * bw + bw * 0.18, w = bw * 0.64;
    const yy = y(x.income);
    const cls = x.cur ? 'b-cur' : x.reached ? 'b-ok' : 'b-no';
    if (x.income > 0) s += '<rect class="' + cls + '" x="' + xx.toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + (H - 18 - yy).toFixed(1) + '" rx="3"/>';
    s += '<text x="' + (xx + w / 2).toFixed(1) + '" y="' + (H - 4) + '" text-anchor="middle">' + MONTHS_S[Number(x.m.slice(5)) - 1].slice(0, 1) + '</text>';
  });
  s += '<line class="goal-line" x1="0" x2="' + W + '" y1="' + y(goal).toFixed(1) + '" y2="' + y(goal).toFixed(1) + '"/><text class="goal-t" x="' + (W - 2) + '" y="' + (y(goal) - 4).toFixed(1) + '" text-anchor="end">' + nf0.format(goal) + ' €</text></svg>';
  return s;
}

/* ---------- Mehr ---------- */
const MEHR = [
  ['dhlq', 'help-circle', 'Fragen an den Standortleiter', 'Weihnachtsgeld, Urlaubsgeld, Stunden …'],
  ['tipps', 'lightbulb', 'Geld-Tipps DHL', 'Steuer zurück, Zuschläge, Abzüge'],
  ['slips', 'file-text', 'Lohnzettel', 'Hochladen, auslesen, Änderungen'],
  ['bank', 'landmark', 'Weiterleitung & Bank', 'ING über Enable Banking, Lohnzettel-Leser'],
  ['einst', 'settings', 'Einstellungen', 'Löhne, Ziel, Namen für Erstattungen'],
  ['backup', 'hard-drive-download', 'Backup', 'Daten sichern und wiederherstellen'],
  ['info', 'info', 'Über die App', 'Version, Datenschutz, Quellen']
];

VIEWS.mehr = function () {
  const sub = UI.sub.mehr;
  if (sub && MEHR_VIEWS[sub]) return '<button class="back" data-act="mehr-sub" data-v="">' + icon('chevron-left') + 'Mehr</button>' + MEHR_VIEWS[sub]();
  let h = head('Mehr', 'Version ' + APP_VERSION);
  const open = DHL_Q.filter((q) => !(S.dhlq[q.id] && S.dhlq[q.id].status === 'ok')).length;
  h += card(MEHR.map(([k, ic, t, d]) => '<button class="menu" data-act="mehr-sub" data-v="' + k + '"><span class="e-ic">' + icon(ic) + '</span><span class="e-m"><b>' + t + (k === 'dhlq' && open ? ' <span class="tag warn">' + open + ' offen</span>' : '') + (k === 'bank' ? ' <span class="tag ' + (S.settings.bank.session ? 'ok">verbunden' : '">nicht verbunden') + '</span>' : '') + '</b><small>' + d + '</small></span>' + icon('chevron-right') + '</button>').join(''), 'list');
  return h;
};

const MEHR_VIEWS = {};
MEHR_VIEWS.dhlq = function () {
  let h = head('Fragen an DHL', 'für deinen Standortleiter oder HR (0661 920 200)');
  const st = (q) => (S.dhlq[q.id] && S.dhlq[q.id].status) || 'open';
  const open = DHL_Q.filter((q) => st(q) !== 'ok').length;
  h += card('<p class="muted">Frag die wichtigsten zuerst (Stern). Tipp auf eine Frage für den Hintergrund und trag die Antwort ein. Status: offen → gefragt → geklärt.</p><div class="stats3">' + stat('Offen', String(open), open ? 'warn' : 'ok') + stat('Gefragt', String(DHL_Q.filter((q) => st(q) === 'asked').length)) + stat('Geklärt', String(DHL_Q.filter((q) => st(q) === 'ok').length), 'ok') + '</div>');
  for (const q of DHL_Q) {
    const s = S.dhlq[q.id] || {};
    const status = s.status || 'open';
    h += '<details class="card q q-' + status + '"><summary><span class="q-st">' + icon(status === 'ok' ? 'check-circle' : status === 'asked' ? 'message-circle' : (q.prio === 1 ? 'star' : 'circle')) + '</span><span class="q-m"><b>' + q.t + '</b><small>' + esc(q.q) + '</small></span></summary>' +
      '<p class="why">' + esc(q.why) + '</p>' +
      (s.note ? '<p class="ans">' + icon('message-square') + '<span>' + esc(s.note) + '</span></p>' : '') +
      '<div class="pair-btns wrap">' + [['open', 'Offen'], ['asked', 'Gefragt'], ['ok', 'Geklärt']].map(([k, l]) => '<button class="btn small' + (status === k ? ' is-on' : '') + '" data-act="q-st" data-v="' + q.id + '" data-k="' + k + '">' + l + '</button>').join('') + '<button class="btn small ghost" data-act="q-note" data-v="' + q.id + '">' + icon('pencil') + 'Antwort</button></div></details>';
  }
  h += '<button class="btn wide" data-act="q-copy">' + icon('copy') + 'Offene Fragen kopieren</button>';
  return h;
};

MEHR_VIEWS.tipps = function () {
  let h = head('Geld-Tipps', 'DHL & Steuer');
  for (const t of MONEY_TIPS) h += card('<h3>' + esc(t.t) + '</h3><p>' + esc(t.d) + '</p>');
  h += card('<p class="tiny">Kein Steuer- oder Rechtsrat. Quellen: Entgelttarifvertrag Deutsche Post AG (Tarifrunde 2025), § 4 ArbZG, § 32a EStG (2026), § 12 TzBfG, Entgeltfortzahlungsgesetz.</p>');
  return h;
};

MEHR_VIEWS.bank = function () {
  const b = S.settings.bank;
  const cd = consentDaysLeft();
  let h = head('Weiterleitung', 'Bank (ING) und Lohnzettel-Leser');
  let s = '<div class="card-h"><h3>Status</h3>' + (b.session ? '<span class="tag ok">' + icon('check') + 'verbunden</span>' : '<span class="tag">nicht verbunden</span>') + '</div>';
  if (b.session) {
    s += b.accounts.map((a) => row(esc(a.name) + ' ' + esc(a.iban), a.balance ? eur(a.balance.amount) : '')).join('');
    s += row('Freigabe gültig bis', b.validUntil ? new Date(b.validUntil).toLocaleDateString('de-DE') + (cd != null ? ' (' + cd + ' Tage)' : '') : '–');
    s += row('Letzte Aktualisierung', b.last ? new Date(b.last).toLocaleString('de-DE') : '–');
    s += '<div class="pair-btns wrap"><button class="btn small" data-act="sync">' + icon('refresh-cw') + 'Jetzt aktualisieren</button><button class="btn small" data-act="sync-full">Alles neu laden</button><button class="btn small" data-act="bank-connect">' + icon('link') + 'Neu verbinden</button><button class="btn small ghost danger" data-act="bank-off">Trennen</button></div>';
  } else if (!b.state) {
    s += '<p class="muted">Noch nicht eingerichtet. Folge der Anleitung unten (einmalig ca. 15 Minuten), dann kommen deine ING-Umsätze automatisch.</p>';
  } else if (b.state) {
    s += '<p class="note">' + icon('loader') + '<span>Warte auf die Bestätigung in der ING-App … Danach zurück in diese App wechseln.</span></p><div class="pair-btns"><button class="btn small" data-act="bank-poll">Status prüfen</button><button class="btn small ghost" data-act="bank-cancel">Abbrechen</button></div>';
  }
  h += card(s);
  h += card('<form id="f-relay"><h3>Weiterleitung</h3>' + field('Adresse deines Workers', inp('relay', b.relay, 'url', ' placeholder="https://finanzen-bank.….workers.dev"')) + field('App-Schlüssel (APP_KEY)', inp('key', b.key, 'password', ' autocomplete="off"'), 'das Passwort, das du im Worker als APP_KEY gesetzt hast') + field('Umsätze laden ab', inp('from', b.from || today().slice(0, 4) + '-01-01', 'date'), 'die ING liefert meist nur die letzten 90 Tage ohne neue Bestätigung') +
    '<div class="pair-btns wrap"><button type="submit" class="btn small">' + icon('save') + 'Speichern</button><button type="button" class="btn small" data-act="relay-test">' + icon('activity') + 'Testen</button>' + (!b.session && b.relay ? '<button type="button" class="btn small primary" data-act="bank-connect">' + icon('link') + 'Mit ING verbinden</button>' : '') + '</div></form>');
  h += '<details class="card"><summary><b>Einrichtung (einmalig, ca. 15 Min.)</b></summary><ol class="steps">' +
    '<li><b>Worker anlegen:</b> Cloudflare → Workers &amp; Pages → Erstellen → Worker „Hello World“, Name <code>finanzen-bank</code> → Deploy → „Code bearbeiten“, alles löschen, den Code einfügen (Knopf unten) → Deploy.</li>' +
    '<li><b>Speicher:</b> Cloudflare → Storage &amp; Databases → KV → Namespace <code>finanzen-bank</code> anlegen. Im Worker → Einstellungen → Bindungen → KV-Namespace: Variablenname <code>BANK</code> → <code>finanzen-bank</code>.</li>' +
    '<li><b>Enable Banking:</b> auf enablebanking.com/cp kostenlos registrieren → Applications → „Add a new application“: Umgebung <i>Production</i>, Name „Finanzen“, Redirect-URL = Adresse deines Workers + <code>/cb</code>, privaten Schlüssel im Browser erzeugen lassen und die .pem-Datei speichern. Die Application-ID notieren. Danach bei der Application „Link accounts“ → ING → in der ING-App bestätigen (nötig für die kostenlose Nutzung mit eigenen Konten).</li>' +
    '<li><b>Geheimnisse im Worker</b> (Einstellungen → Variablen und Geheimnisse, Typ „Geheimnis“): <code>EB_APP_ID</code> = Application-ID, <code>EB_KEY</code> = kompletter Inhalt der .pem-Datei, <code>APP_KEY</code> = ein eigenes langes Passwort, für den Lohnzettel-Leser zusätzlich <code>ANTHROPIC_API_KEY</code> (du kannst denselben Schlüssel wie bei Protokoll nehmen; ein Lohnzettel kostet ca. 1–2 Cent, Obergrenze 1 $ im Monat).</li>' +
    '<li><b>Hier eintragen:</b> Worker-Adresse und APP_KEY oben speichern → „Testen“ → „Mit ING verbinden“ → in der ING-App bestätigen → zurück zur Finanzen-App wechseln.</li></ol>' +
    '<p class="tiny">Nur Lohnzettel, ohne Bank? Dann reichen Schritt 1, 2 und 4 (ohne EB_APP_ID/EB_KEY). Die Freigabe der Bank gilt bis zu 180 Tage, danach einmal neu verbinden (die App erinnert dich). Nur Lesezugriff – mit der Verbindung kann niemand Geld bewegen. Deine Umsätze werden nur durchgereicht und bleiben auf deinem iPhone.</p>' +
    '<button class="btn wide" data-act="relay-copy">' + icon('copy') + 'Worker-Code kopieren (Version ' + RELAY_VERSION + ')</button></details>';
  return h;
};

MEHR_VIEWS.einst = function () {
  const s = S.settings;
  return head('Einstellungen', 'Lohn, Ziel, Namen') + '<form id="f-set">' +
    card('<h3>Ziel</h3><div class="grid2">' + field('Monatsziel netto (€)', moneyInp('goal', s.goal)) + field('Sparziel (%)', moneyInp('savePct', s.savePct)) + '</div>') +
    card('<h3>DHL</h3><div class="grid2">' + field('Stundenlohn (€)', moneyInp('rate', s.dhl.rate)) + field('Regionalzulage (€/Std.)', moneyInp('region', s.dhl.region)) + '</div>' +
      '<div class="grid2">' + field('Samstag 13–20 Uhr (%)', moneyInp('satPct', s.dhl.satPct)) + field('Zustelldienst (€/Tag)', moneyInp('zustell', s.dhl.zustell)) + '</div>' +
      '<div class="grid2">' + field('Typische Schicht ab', inp('stdStart', s.dhl.std.start, 'time')) + field('bis', inp('stdEnd', s.dhl.std.end, 'time')) + '</div>' +
      chk('autoPause', s.dhl.autoPause, 'Pause automatisch nach Arbeitszeitgesetz') +
      field('Gehalt kommt', sel('payDelay', [['1', 'einen Monat später'], ['0', 'im selben Monat']], String(s.dhl.payDelay))) +
      '<div class="grid2">' + field('Abrechnung DHL', sel('svMode', [['ws', 'Werkstudent (nur Rentenvers.)'], ['midi', 'Normal versichert (Midijob)']], s.sv.ws ? 'ws' : 'midi')) + field('Werkstudent ab Monat', inp('wsFrom', s.sv.wsFrom || '', 'month'), 'Monate davor als Midijob') + '</div>' +
      '<div class="grid2">' + field('KV-Zusatzbeitrag (dein Anteil %)', moneyInp('kvZ', s.sv.kvZ), 'Zusatzbeitrag deiner Kasse ÷ 2') + '<div class="fld-chk">' + chk('pvKl', s.sv.pvKl, 'Kinderlosenzuschlag Pflege (ab 23)') + '</div></div>' +
      chk('tax', s.sv.tax, 'Lohnsteuer schätzen (Steuerklasse 1)')) +
    card('<h3>Dressdreams</h3><div class="grid2">' + field('Stundenlohn (€)', moneyInp('ddRate', s.dd.rate)) + field('Provision Livestream (%)', moneyInp('ddPct', s.dd.pct)) + '</div>') +
    card('<h3>Bank-Zuordnung</h3>' + field('Namen deines Vaters auf Überweisungen', inp('father', s.father.join(', '), 'text', ' placeholder="z. B. Vorname Nachname"'), 'mehrere mit Komma trennen; bleibt nur auf deinem iPhone') + field('Eigene Namen/Konten (Umbuchungen)', inp('self', s.self.join(', '), 'text', ' placeholder="z. B. dein Name"'), 'Überweisungen zwischen eigenen Konten zählen nicht')) +
    '<div class="sh-actions"><button type="submit" class="btn primary wide">' + icon('check') + 'Speichern</button></div></form>';
};

MEHR_VIEWS.backup = function () {
  return head('Backup', 'Daten sichern') + card('<p>Alle Daten liegen nur auf diesem Gerät. Sichere sie ab und zu als Datei (z. B. in iCloud Drive).</p><div class="pair-btns wrap"><button class="btn" data-act="export">' + icon('download') + 'Backup speichern</button><label class="btn">' + icon('upload') + 'Backup laden<input type="file" accept="application/json,.json" id="imp" hidden></label></div><p class="tiny">' + S.shifts.length + ' Schichten · ' + S.streams.length + ' Streams · ' + Object.keys(S.tx).length + ' Umsätze · ' + S.cash.length + ' Bargeld</p>');
};

MEHR_VIEWS.info = function () {
  return head('Über die App', 'Finanzen ' + APP_VERSION) + card('<p>Deine Daten (Schichten, Umsätze, Namen) bleiben auf diesem iPhone. Der Code der App ist öffentlich auf GitHub, enthält aber keine persönlichen Daten.</p><p class="tiny">DHL-Werte: Entgelttarifvertrag Deutsche Post AG (EGr 3, Stufe 0 ab 01.04.2026: 17,20 €/Std.), Regionalzulage, Samstagszuschlag 10 % (13–20 Uhr), Entschädigung Zustelldienst 1,02 €/Tag. Abzüge: Werkstudent nur Rentenversicherung 9,3 % bzw. normal versichert (Midijob), jeweils Übergangsbereich 603,01–2.000 € (2026), Einkommensteuertarif 2026 (§ 32a EStG, Grundfreibetrag 12.348 €). Pausen: § 4 ArbZG. Netto ist eine Schätzung und wird mit dem echten Gehalt korrigiert. Icons: Lucide (ISC).</p>');
};
