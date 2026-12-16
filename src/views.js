/* =========================================================
   Ansichten: Start und Arbeit (+ Formulare für Schichten, Streams, Abrechnung)
   ========================================================= */

const JOB = { dhl: 'DHL', dd: 'Dressdreams', stream: 'Livestream', extra: 'Sonstiges' };

function goalText(g) {
  const pat = workPattern(today());
  const days = pat.dhl.map((p, i) => (p >= 0.5 ? WD[i] : null)).filter(Boolean);
  const rh = days.length ? ' (' + days.join(', ') + ')' : '';
  if (g.state === 'done') return { cls: 'ok', ic: 'party-popper', t: 'Ziel geschafft – alles darüber ist Bonus. Du kannst dir frei nehmen.' };
  if (g.state === 'planned') return { cls: 'ok', ic: 'calendar-check', t: 'Mit deinen geplanten Schichten schaffst du das Ziel.' + (g.freeShifts > 0 ? ' Puffer ' + eur(g.buffer, 0) + ' ≈ ' + g.freeShifts + ' Schicht' + (g.freeShifts > 1 ? 'en' : '') + ' frei.' : '') };
  if (g.state === 'track') return { cls: 'ok', ic: 'trending-up', t: 'Auf Kurs: Bei deinem Rhythmus' + rh + ' landest du bei ca. ' + eur(g.forecast, 0) + '.' + (g.freeShifts > 0 ? ' Puffer ≈ ' + g.freeShifts + ' Schicht' + (g.freeShifts > 1 ? 'en' : '') + ' – da kannst du dir frei nehmen.' : ' Knapp – lieber keine Schicht ausfallen lassen.') };
  if (g.state === 'behind') return { cls: 'warn', ic: 'flame', t: 'Es fehlen noch ' + eur(g.missing, 0) + ' → ca. ' + g.shiftsNeeded + ' DHL-Schicht' + (g.shiftsNeeded === 1 ? '' : 'en') + ' (je ≈ ' + eur(g.perShift, 0) + ' netto) oder ' + nf1.format(g.ddHoursNeeded) + ' Std. Dressdreams. Noch ' + g.daysLeft + ' Tag' + (g.daysLeft === 1 ? '' : 'e') + ' im Monat' + (g.patternShifts > 0.5 ? '; dein Rhythmus' + rh + ' bringt ca. ' + eur(g.patternNet, 0) + '.' : '.') };
  if (g.state === 'missed') return { cls: 'warn', ic: 'circle-x', t: 'Ziel um ' + eur(g.goal - g.earned, 0) + ' verfehlt.' };
  return { cls: '', ic: 'calendar', t: 'Noch nicht begonnen.' };
}

function goalCard(m, compact) {
  const g = goalStatus(m);
  const gt = goalText(g);
  const isCur = m === monthOf(today());
  return card(
    '<div class="goal-top"><div><p class="eyebrow">Monatsziel ' + monthName(m) + '</p>' +
    '<p class="goal-num"><b>' + eur(g.earned, 0) + '</b><span>von ' + eur(g.goal, 0) + ' netto</span></p></div>' +
    '<div class="goal-pct">' + Math.round(g.pct * 100) + '%</div></div>' +
    bar(g.pct, g.pct >= 1 ? 'is-done' : '', isCur ? g.elapsed : null) +
    (isCur ? '<p class="bar-leg"><i></i>so weit müsstest du heute ungefähr sein</p>' : '') +
    '<p class="note ' + gt.cls + '">' + icon(gt.ic) + '<span>' + gt.t + '</span></p>' +
    (compact ? '' : '<div class="stats3">' + stat('Prognose', eur(g.forecast, 0)) + stat('Geplant', eur(g.plannedNet, 0)) + stat('Fehlt', eur(g.missing, 0), g.missing > 0 ? 'warn' : 'ok') + '</div>') +
    (g.sm.est ? '<p class="tiny">DHL-Netto geschätzt, bis das Gehalt auf dem Konto ist.</p>' : ''),
    'goal');
}

function quickAdd() {
  return '<div class="quick"><button class="btn" data-act="shift-new" data-v="dhl">' + icon('package') + 'DHL</button>' +
    '<button class="btn" data-act="shift-new" data-v="dd">' + icon('shirt') + 'Dressdreams</button>' +
    '<button class="btn" data-act="stream-new">' + icon('radio') + 'Livestream</button></div>';
}

VIEWS.start = function () {
  const t = today();
  const m = monthOf(t);
  const [from, to] = periodRange(UI.period, t);
  const sm = summarize(from, to);
  const pLabel = { tag: 'Heute', woche: 'Diese Woche', monat: monthName(m), jahr: 'Jahr ' + t.slice(0, 4) }[UI.period];
  let h = head('Finanzen', WD_LONG[weekday(t)] + ', ' + parseD(t).getDate() + '. ' + MONTHS[parseD(t).getMonth()]);
  h += hintsCard();
  h += goalCard(m);
  h += quickAdd();
  h += tipsCard(1);
  // Zeitraum
  let p = seg('period', [['tag', 'Tag'], ['woche', 'Woche'], ['monat', 'Monat'], ['jahr', 'Jahr']], UI.period);
  p += '<p class="eyebrow mt">' + pLabel + (UI.period === 'monat' || UI.period === 'jahr' ? ' bis heute' : '') + '</p>';
  p += '<div class="stats3">' + stat('Einkommen', eur(sm.income)) + stat('Ausgaben', eur(sm.spent)) + stat('Übrig', eurS(sm.saldo), sm.saldo >= 0 ? 'ok' : 'warn') + '</div>';
  const jobs = Object.keys(sm.byJob).filter((k) => sm.byJob[k]);
  if (jobs.length) p += '<div class="split">' + jobs.map((k) => '<span class="pill p-' + k + '">' + JOB[k] + ' ' + eur(sm.byJob[k]) + '</span>').join('') + '</div>';
  if (sm.rate != null && UI.period !== 'tag') {
    const goalR = S.settings.savePct / 100;
    p += '<div class="rate"><small>Sparquote</small>' + bar(Math.max(0, sm.rate), sm.rate >= goalR ? 'is-done' : 'is-warn', goalR) + '<b>' + Math.round(sm.rate * 100) + '%</b><small>Ziel ' + S.settings.savePct + '%</small></div>';
  }
  if (UI.period === 'tag') {
    const inc = sm.inc;
    p += inc.length ? inc.map((e) => row(e.label, (e.est ? '≈ ' : '') + eur(e.amount))).join('') : '<p class="muted">Heute noch nichts eingetragen.</p>';
  }
  h += card(p);
  // Ausgaben nach Kategorie (Monat)
  const ms = UI.period === 'monat' ? sm : summarize(monthStart(m), monthEnd(m));
  h += card('<div class="card-h"><h3>Ausgaben ' + monthName(m, true) + '</h3><button class="link" data-act="tab" data-v="geld">alle ' + icon('chevron-right') + '</button></div>' + catBars(ms, m, 6));
  return h;
};

function catBars(sm, m, max) {
  const b = S.settings.budgets;
  const cats = Object.keys(Object.assign({}, sm.byCat, b)).filter((k) => (sm.byCat[k] || 0) > 0.004 || b[k]);
  cats.sort((a, c) => (sm.byCat[c] || 0) - (sm.byCat[a] || 0));
  if (!cats.length) return '<p class="muted">Noch keine Ausgaben. Verbinde die ING unter „Mehr → Bank“ oder trag Bargeld unter „Ausgaben“ ein.</p>';
  const isCur = m === monthOf(today());
  const el = isCur ? (daysBetween(monthStart(m), today()) + 1) / daysInMonth(m) : 1;
  return cats.slice(0, max || 99).map((k) => {
    const v = sm.byCat[k] || 0;
    const lim = b[k];
    const c = CAT[k] || CAT.Sonstiges;
    const over = lim && v > lim;
    const warn = lim && !over && v > lim * el * 1.1;
    return '<div class="cat"><span class="cat-ic">' + icon(c.ic) + '</span><div class="cat-m"><div class="cat-t"><span>' + esc(k) + '</span><b class="' + (over ? 'neg' : '') + '">' + eur(v) + (lim ? '<small> / ' + eur(lim, 0) + '</small>' : '') + '</b></div>' +
      (lim ? bar(v / lim, over ? 'is-over' : warn ? 'is-warn' : '', isCur ? el : null) : '') + '</div></div>';
  }).join('');
}

function hintsCard() {
  const out = [];
  const list = typeof bankTxList === 'function' ? bankTxList() : [];
  const openF = list.filter((t) => t.kind === 'vater' && !t.matched);
  const check = list.filter((t) => t.kind === 'pruefen');
  const past = S.shifts.filter((x) => x.plan && x.date < today());
  if (S.slipAlert) out.push(['file-text', 'Lohnzettel ' + S.slipAlert.abr.slice(5) + '/' + S.slipAlert.abr.slice(0, 4) + ': ' + S.slipAlert.items[0] + (S.slipAlert.items.length > 1 ? ' (+' + (S.slipAlert.items.length - 1) + ')' : ''), 'slip-alert', '']);
  if (past.length) out.push(['calendar-clock', past.length + ' geplante Schicht' + (past.length > 1 ? 'en' : '') + ' liegt in der Vergangenheit – gearbeitet?', 'tab', 'arbeit']);
  if (openF.length) out.push(['hand-coins', openF.length + ' Überweisung' + (openF.length > 1 ? 'en' : '') + ' vom Vater ohne passende Ausgabe – zuordnen', 'geld-sub', 'erstattung']);
  if (check.length) out.push(['circle-help', check.length + ' Zahlungseingang' + (check.length > 1 ? 'e' : '') + ' prüfen (Einkommen oder nicht?)', 'geld-sub', 'pruefen']);
  const cd = consentDaysLeft();
  if (S.settings.bank.session && cd != null && cd <= 14) out.push(['landmark', cd < 0 ? 'ING-Freigabe abgelaufen – neu verbinden' : 'ING-Freigabe läuft in ' + cd + ' Tagen ab – neu verbinden', 'mehr-sub', 'bank']);
  const now = new Date();
  if (now.getMonth() === 10 && now.getDate() <= 30 && !(S.dhlq.j13 && S.dhlq.j13.status === 'ok')) out.push(['gift', 'Bis 30.11.: beim Standortleiter nach dem 13. Monatsentgelt fragen', 'mehr-sub', 'dhlq']);
  if (!out.length) return '';
  return '<div class="hints">' + out.map(([ic, t, act, v]) => '<button class="hint" data-act="' + act + '" data-v="' + v + '">' + icon(ic) + '<span>' + t + '</span>' + icon('chevron-right') + '</button>').join('') + '</div>';
}

/* ---------- Arbeit ---------- */
VIEWS.arbeit = function () {
  const m = UI.month || monthOf(today());
  const dm = dhlMonth(m);
  let h = head('Arbeit', 'Schichten & Lohn') + monthNav(m, 'month');
  h += quickAdd();
  // DHL
  const est = dm.est;
  const actTxt = dm.act ? '<span class="tag ok">' + icon('check') + 'laut ' + dm.act.src + '</span>' : '<span class="tag">' + icon('clock') + 'geschätzt</span>';
  let d = '<div class="card-h"><h3>' + icon('package') + 'DHL</h3>' + (dm.B > 0 || dm.act ? actTxt : '') + '</div>';
  if (dm.B > 0 || dm.act) {
    d += '<div class="stats3">' + stat('Stunden', nf2.format(r2(dm.hours))) + stat('Brutto', eur(dm.B)) + stat('Netto', eur(dm.B > 0 ? dm.net : dm.act.net)) + '</div>';
    if (dm.B > 0) {
      const base = sum(dm.list, (x) => x.c.base), sat = sum(dm.list, (x) => x.c.sat), zu = sum(dm.list, (x) => x.c.zust), ni = sum(dm.list, (x) => x.c.night);
      d += '<details class="det"><summary>So wird gerechnet</summary>' +
        row('Lohn + Regionalzulage', eur(base), nf2.format(r2(dm.hours)) + ' Std. × ' + eur(S.settings.dhl.rate + S.settings.dhl.region)) +
        (sat ? row('Samstagszuschlag', eur(sat), nf2.format(r2(dm.satH)) + ' Std. zwischen 13 und 20 Uhr') : '') +
        (ni ? row('Nachtzuschlag', eur(ni)) : '') +
        (zu ? row('Entschädigung Zustelldienst', eur(zu), dm.days + ' Tage × ' + eur(S.settings.dhl.zustell)) : '') +
        row('<b>Brutto</b>', '<b>' + eur(dm.B) + '</b>') +
        (est.mode === 'ws'
          ? row('Rentenversicherung (Werkstudent)', '−' + eur(est.rv), dm.B <= S.settings.sv.g ? 'bis 603 € fallen fast keine Beiträge an' : 'nur RV, keine Kranken-, Pflege- und Arbeitslosenversicherung' + (dm.B < S.settings.sv.o ? '; Beitrag auf ' + eur(est.base) + ' statt auf das volle Brutto' : ''))
          : row('Sozialversicherung', '−' + eur(r2(est.kv + est.rv + est.av + est.pv)), dm.B <= S.settings.sv.g ? 'bis 603 € fallen fast keine Beiträge an' : 'normal versichert (Midijob), Übergangsbereich: Beiträge auf ' + eur(est.base) + ' statt auf das volle Brutto')) +
        (est.lst ? row('Lohnsteuer (Näherung)', '−' + eur(est.lst)) : row('Lohnsteuer', '0,00 €', 'unter der Grenze für Steuerklasse 1')) +
        row('<b>Netto geschätzt</b>', '<b>' + eur(est.net) + '</b>') +
        (dm.act ? row('Netto laut ' + dm.act.src, eur(dm.act.net) + (dm.act.sonder ? '<small> inkl. ' + eur(dm.act.sonder) + ' Sonderzahlung</small>' : ''), 'Abweichung zur Schätzung ' + eurS(r2(dm.act.net - (dm.act.sonder || 0) - est.net))) : '') +
        '<p class="tiny">Auszahlung kommt mit der Abrechnung im ' + monthName(addMonths(m, S.settings.dhl.payDelay)) + '.</p></details>';
    }
  } else d += '<p class="muted">Keine DHL-Schichten in diesem Monat.</p>';
  h += card(d);
  h += hoursCheckCard(m, dm);
  h += slipUploadCard();
  // Dressdreams
  const dd = S.shifts.filter((x) => x.job === 'dd' && !x.plan && monthOf(x.date) === m);
  const st = S.streams.filter((x) => monthOf(x.date) === m);
  const ddH = sum(dd, (x) => shiftCalc(x).h), ddE = sum(dd, (x) => shiftCalc(x).brutto);
  const stE = sum(st, (x) => x.umsatz * (x.pct != null ? x.pct : S.settings.dd.pct) / 100);
  let q = '<div class="card-h"><h3>' + icon('shirt') + 'Dressdreams</h3></div>';
  if (dd.length || st.length) q += '<div class="stats3">' + stat('Stunden', nf2.format(r2(ddH))) + stat('Lohn', eur(ddE)) + stat('Provision', eur(r2(stE))) + '</div>' + (st.length ? '<p class="tiny">' + st.length + ' Livestream' + (st.length > 1 ? 's' : '') + ', Umsatz ' + eur(sum(st, (x) => x.umsatz), 0) + '</p>' : '');
  else q += '<p class="muted">Keine Stunden in diesem Monat.</p>';
  h += card(q);
  // Liste
  const items = S.shifts.filter((x) => monthOf(x.date) === m).map((x) => ({ t: 'shift', d: x.date, x }))
    .concat(st.map((x) => ({ t: 'stream', d: x.date, x }))).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
  let l = '<div class="card-h"><h3>Einträge</h3></div>';
  if (!items.length) l += empty('Noch nichts eingetragen. Tipp oben auf DHL, Dressdreams oder Livestream.', 'calendar-plus');
  for (const it of items) {
    if (it.t === 'stream') {
      const v = r2(it.x.umsatz * (it.x.pct != null ? it.x.pct : S.settings.dd.pct) / 100);
      l += '<button class="entry" data-act="stream-edit" data-v="' + it.x.id + '"><span class="e-ic p-stream">' + icon('radio') + '</span><span class="e-m"><b>' + dLabel(it.d) + ' · Livestream</b><small>Umsatz ' + eur(it.x.umsatz, 0) + ' × ' + nf2.format(it.x.pct != null ? it.x.pct : S.settings.dd.pct) + ' %</small></span><span class="e-r">' + eur(v) + '</span></button>';
    } else {
      const x = it.x, c = shiftCalc(x);
      const net = x.job === 'dd' ? c.brutto : (x.plan ? null : r2(c.brutto * dm.factor));
      const pauseT = c.pause ? ' · Pause ' + c.pause : '';
      const slip = x.slip != null && x.slip !== '' ? (Math.abs(num(x.slip) - c.h) >= 0.05 ? ' · <em class="neg">Zettel ' + nf2.format(num(x.slip)) + ' Std.</em>' : ' · Zettel ✓') : '';
      l += '<button class="entry' + (x.plan ? ' is-plan' : '') + '" data-act="shift-edit" data-v="' + x.id + '"><span class="e-ic p-' + x.job + '">' + icon(x.job === 'dhl' ? 'package' : 'shirt') + '</span><span class="e-m"><b>' + dLabel(x.date) + ' · ' + JOB[x.job] + (x.plan ? ' <span class="tag">geplant</span>' : '') + '</b><small>' + x.start + '–' + x.end + ' · ' + nf2.format(r2(c.h)) + ' Std.' + pauseT + slip + '</small></span><span class="e-r">' + (net == null ? '<small>geplant</small>' : (x.job === 'dhl' && !dm.act ? '≈ ' : '') + eur(net)) + '</span></button>';
    }
  }
  h += card(l);
  return h;
};

function hoursCheckCard(m, dm) {
  const ps = S.payslips[m];
  const own = dm.hours;
  const ownSat = dm.satH;
  const zettel = dm.list.filter((x) => x.sh.slip != null && x.sh.slip !== '');
  let c = '<div class="card-h"><h3>' + icon('scale') + 'Stunden-Check</h3><button class="link" data-act="slip-edit" data-v="' + m + '">' + (ps ? 'Abrechnung ändern' : 'Abrechnung eintragen') + '</button></div>';
  if (!dm.B && !ps) return '';
  if (zettel.length) {
    const zs = sum(zettel, (x) => num(x.sh.slip)), os = sum(zettel, (x) => x.c.h);
    const diff = r2(os - zs);
    c += row('Laut Stundenzettel (' + zettel.length + ' Tage)', nf2.format(r2(zs)) + ' Std.', 'deine Zeiten an diesen Tagen: ' + nf2.format(r2(os)) + ' Std.') + (Math.abs(diff) >= 0.05 ? '<p class="note ' + (diff > 0 ? 'warn' : 'ok') + '">' + icon(diff > 0 ? 'triangle-alert' : 'check') + '<span>' + (diff > 0 ? 'Auf dem Zettel fehlen ' + nf2.format(diff) + ' Std. ≈ ' + eur(diff * (S.settings.dhl.rate + S.settings.dhl.region)) + ' brutto.' : 'Zettel zeigt ' + nf2.format(-diff) + ' Std. mehr als deine Zeiten.') + '</span></p>' : '');
  }
  if (ps && ps.hours > 0) {
    const diff = r2(own - ps.hours);
    const val = r2(diff * (S.settings.dhl.rate + S.settings.dhl.region));
    c += row('Deine Stunden (App)', nf2.format(r2(own)) + ' Std.') + row('Laut Abrechnung', nf2.format(ps.hours) + ' Std.');
    if (ps.sat > 0 || ownSat > 0) c += row('Samstag 13–20 Uhr', nf2.format(r2(ownSat)) + ' / ' + nf2.format(ps.sat || 0) + ' Std.', 'App / Abrechnung');
    if (ps.days > 0) c += row('Zustell-Tage', dm.days + ' / ' + ps.days, 'App / Abrechnung');
    if (Math.abs(diff) >= 0.05) c += '<p class="note ' + (diff > 0 ? 'warn' : 'ok') + '">' + icon(diff > 0 ? 'triangle-alert' : 'check') + '<span>' + (diff > 0 ? 'Dir fehlen ' + nf2.format(diff) + ' Std. ≈ ' + eur(val) + ' brutto. Sprich den Standortleiter mit deinen Zeiten aus der App an.' : 'Die Abrechnung hat ' + nf2.format(-diff) + ' Std. mehr als deine Einträge – fehlt ein Tag in der App?') + '</span></p>';
    else c += '<p class="note ok">' + icon('check') + '<span>Stunden stimmen überein.</span></p>';
  } else if (!zettel.length) c += '<p class="muted">Trag die Stunden von der Abrechnung ein (Zeile „Monatsgrundentgelt“, Spalte „Anzahl“) oder pro Schicht „Std. laut Zettel“ – die App zeigt dir, ob Stunden fehlen.</p>';
  return card(c);
}

/* ---------- Formular: Schicht ---------- */
function shiftForm(x) {
  const isNew = !x.id;
  const dhl = x.job === 'dhl';
  return '<form id="f-shift">' +
    seg('shift-job', [['dhl', 'DHL'], ['dd', 'Dressdreams']], x.job) +
    '<input type="hidden" name="job" value="' + x.job + '">' +
    '<div class="grid2">' + field('Datum', inp('date', x.date, 'date')) + field('Pause (Min.)', inp('pause', x.pause == null ? '' : x.pause, 'number', ' inputmode="numeric" min="0" step="5" placeholder="' + (dhl ? 'automatisch' : '0') + '"')) + '</div>' +
    '<div class="grid2">' + field('Beginn', inp('start', x.start, 'time')) + field('Ende', inp('end', x.end, 'time')) + '</div>' +
    (dhl ? '<div class="grid2">' + field('Std. laut Zettel', inp('slip', x.slip == null ? '' : String(x.slip).replace('.', ','), 'text', ' inputmode="decimal" placeholder="optional"'), 'was der Chef eingetragen hat') + '<div class="fld-chk">' + chk('zust', x.zust !== false, 'Zustelldienst (1,02 €)') + '</div></div>' : '') +
    chk('plan', !!x.plan, 'Geplant – noch nicht gearbeitet') +
    field('Notiz', inp('note', x.note || '', 'text', ' placeholder="optional"')) +
    '<div id="shift-prev" class="prev"></div>' +
    '<div class="sh-actions">' + (isNew ? '' : '<button type="button" class="btn ghost danger" data-act="shift-del" data-v="' + x.id + '">' + icon('trash-2') + 'Löschen</button>') + '<button type="submit" class="btn primary">' + icon('check') + 'Speichern</button></div>' +
    '<input type="hidden" name="id" value="' + (x.id || '') + '"></form>';
}

function shiftFromForm(fd) {
  return {
    id: fd.id || uid(), job: fd.job, date: fd.date || today(), start: fd.start || '07:00', end: fd.end || '16:00',
    pause: fd.pause === '' || fd.pause == null ? null : Math.max(0, parseInt(fd.pause, 10) || 0),
    zust: fd.job === 'dhl' ? !!fd.zust : undefined,
    slip: fd.slip != null && String(fd.slip).trim() !== '' && !isNaN(num(fd.slip)) ? num(fd.slip) : null,
    plan: !!fd.plan, note: (fd.note || '').trim()
  };
}

function shiftPreview() {
  const f = $('#f-shift');
  if (!f) return;
  const x = shiftFromForm(formData(f));
  const c = shiftCalc(x);
  let net, sub = '';
  if (x.job === 'dhl') {
    const others = S.shifts.filter((s) => s.job === 'dhl' && !s.plan && s.id !== x.id && monthOf(s.date) === monthOf(x.date));
    const Bo = sum(others, (s) => shiftCalc(s).brutto);
    net = marginalNet(Bo, c.brutto, null, monthOf(x.date));
    sub = 'Netto, das diese Schicht im ' + monthName(monthOf(x.date), true) + ' zusätzlich bringt' + (Bo + c.brutto > S.settings.sv.g ? ' (über 603 € gehen Beiträge ab)' : '');
  } else { net = c.brutto; sub = eur(S.settings.dd.rate) + ' je Stunde, brutto = netto'; }
  const parts = x.job === 'dhl' ? [['Lohn + Regionalzulage', c.base], ['Samstag 13–20 Uhr', c.sat], ['Nacht', c.night], ['Zustelldienst', c.zust]].filter((p) => p[1]) : [];
  $('#shift-prev').innerHTML =
    '<div class="prev-top"><div><small>Anwesend ' + hhmm(c.pres) + ' · Pause ' + c.pause + ' Min.' + (c.pauseAuto && x.job === 'dhl' && c.pause ? ' (Gesetz)' : '') + '</small><b>' + nf2.format(r2(c.h)) + ' Std. Arbeit</b></div><div class="prev-net"><small>netto</small><b>' + eur(net) + '</b></div></div>' +
    (parts.length ? '<p class="tiny">' + parts.map((p) => p[0] + ' ' + eur(p[1])).join(' · ') + ' = ' + eur(c.brutto) + ' brutto</p>' : '') +
    '<p class="tiny">' + sub + '</p>' +
    (x.job === 'dhl' && c.pauseAuto && c.pause ? '<p class="tiny">Pause nach § 4 Arbeitszeitgesetz: mehr als 6 bis 9 Std. Arbeit → 30 Min., mehr als 9 Std. → 45 Min. Hast du weniger Pause gemacht, trag die echte Pause ein.</p>' : '');
}

function openShift(x) {
  openSheet(x.id ? 'Schicht bearbeiten' : (x.job === 'dhl' ? 'DHL-Schicht' : 'Dressdreams'), shiftForm(x), {
    onOpen: (el) => { el.addEventListener('input', shiftPreview); el.addEventListener('change', shiftPreview); shiftPreview(); },
    onSubmit: (fd) => {
      const s = shiftFromForm(fd);
      if (mins(s.end) === mins(s.start)) { toast('Beginn und Ende sind gleich'); return false; }
      if (s.slip == null) delete s.slip;
      const i = S.shifts.findIndex((y) => y.id === s.id);
      if (i >= 0) S.shifts[i] = s; else S.shifts.push(s);
      if (s.job === 'dhl' && !s.plan) { S.settings.dhl.lastStart = s.start; S.settings.dhl.lastEnd = s.end; }
      if (s.job === 'dd') { S.settings.dd.lastStart = s.start; S.settings.dd.lastEnd = s.end; }
      save();
      UI.month = monthOf(s.date);
      const c = shiftCalc(s);
      toast((s.plan ? 'Geplant: ' : 'Gespeichert: ') + nf2.format(r2(c.h)) + ' Std.');
      return true;
    }
  });
}

function newShift(job, date) {
  const d = S.settings[job];
  const st = job === 'dhl' ? (d.lastStart || d.std.start) : (d.lastStart || '10:00');
  const en = job === 'dhl' ? (d.lastEnd || d.std.end) : (d.lastEnd || '15:00');
  const dt = date || today();
  return { job, date: dt, start: st, end: en, pause: null, zust: true, plan: dt > today() };
}

/* ---------- Formular: Livestream ---------- */
function openStream(x) {
  x = x || { date: today(), umsatz: '', pct: S.settings.dd.pct };
  openSheet(x.id ? 'Livestream bearbeiten' : 'Livestream', '<form id="f-stream">' +
    '<div class="grid2">' + field('Datum', inp('date', x.date, 'date')) + field('Provision %', moneyInp('pct', x.pct != null ? x.pct : S.settings.dd.pct)) + '</div>' +
    '<div class="grid2">' + field('Tagesumsatz (€)', moneyInp('umsatz', x.umsatz, ' placeholder="z. B. 7000" autofocus')) + field('Dauer (Std.)', moneyInp('hours', x.hours, ' placeholder="optional"'), 'für € pro Stunde') + '</div>' +
    field('Notiz', inp('note', x.note || '', 'text', ' placeholder="optional"')) +
    '<div id="st-prev" class="prev"></div>' +
    '<div class="sh-actions">' + (x.id ? '<button type="button" class="btn ghost danger" data-act="stream-del" data-v="' + x.id + '">' + icon('trash-2') + 'Löschen</button>' : '') + '<button type="submit" class="btn primary">' + icon('check') + 'Speichern</button></div>' +
    '<input type="hidden" name="id" value="' + (x.id || '') + '"></form>', {
    onOpen: (el) => {
      const upd = () => { const fd = formData($('#f-stream')); const u = num(fd.umsatz), p = num(fd.pct); $('#st-prev').innerHTML = '<div class="prev-top"><div><small>' + (isNaN(u) ? 0 : eur(u, 0)) + ' × ' + (isNaN(p) ? 0 : nf2.format(p)) + ' %</small><b>Provision</b></div><div class="prev-net"><small>netto</small><b>' + eur(isNaN(u) || isNaN(p) ? 0 : r2(u * p / 100)) + '</b></div></div>'; };
      el.addEventListener('input', upd); upd();
    },
    onSubmit: (fd) => {
      const u = num(fd.umsatz), p = num(fd.pct);
      if (isNaN(u) || u < 0) { toast('Bitte Tagesumsatz eintragen'); return false; }
      const s = { id: fd.id || uid(), date: fd.date || today(), umsatz: u, pct: isNaN(p) ? S.settings.dd.pct : p, note: (fd.note || '').trim() };
      const hh = num(fd.hours); if (!isNaN(hh) && hh > 0) s.hours = hh;
      const i = S.streams.findIndex((y) => y.id === s.id);
      if (i >= 0) S.streams[i] = s; else S.streams.push(s);
      save(); UI.month = monthOf(s.date);
      toast('Provision ' + eur(r2(u * s.pct / 100)));
      return true;
    }
  });
}

/* ---------- Formular: Abrechnung (Stunden-Check, echtes Netto) ---------- */
function openSlip(m) {
  const ps = S.payslips[m] || {};
  const dm = dhlMonth(m);
  openSheet('Abrechnung für ' + monthName(m), '<form id="f-slip">' +
    '<p class="muted">Steht auf der Abrechnung vom ' + monthName(addMonths(m, S.settings.dhl.payDelay)) + ' unter „Nachberechnung für Monat ' + m.slice(5) + '/' + m.slice(0, 4) + '“.</p>' +
    '<div class="grid2">' + field('Stunden', moneyInp('hours', ps.hours, ' placeholder="' + nf2.format(r2(dm.hours)) + '"'), '„Monatsgrundentgelt“ → Anzahl') + field('Samstag-Std.', moneyInp('sat', ps.sat, ' placeholder="' + nf2.format(r2(dm.satH)) + '"'), '„Samstagszuschlag“ → Anzahl') + '</div>' +
    '<div class="grid2">' + field('Zustell-Tage', moneyInp('days', ps.days, ' placeholder="' + dm.days + '"'), '„Entsch. Zustelldienst“') + field('Gesamtbrutto', moneyInp('brutto', ps.brutto, ' placeholder="' + nfE.format(dm.B) + '"')) + '</div>' +
    '<div class="grid2">' + field('Auszahlung netto', moneyInp('netto', ps.netto), 'überschreibt die Schätzung') + field('davon Sonderzahlung', moneyInp('sonder', ps.sonder), 'z. B. 13. Monatsentgelt (netto)') + '</div>' +
    field('Notiz', inp('note', ps.note || '', 'text', ' placeholder="optional"')) +
    '<div class="sh-actions">' + (S.payslips[m] ? '<button type="button" class="btn ghost danger" data-act="slip-del" data-v="' + m + '">' + icon('trash-2') + 'Löschen</button>' : '') + '<button type="submit" class="btn primary">' + icon('check') + 'Speichern</button></div></form>', {
    onSubmit: (fd) => {
      const o = {};
      for (const k of ['hours', 'sat', 'days', 'brutto', 'netto', 'sonder']) { const v = num(fd[k]); if (!isNaN(v)) o[k] = v; }
      if (fd.note) o.note = fd.note.trim();
      S.payslips[m] = Object.assign({}, S.payslips[m] || {}, o); for (const k of ['hours', 'sat', 'days', 'brutto', 'netto', 'sonder']) if (o[k] == null) delete S.payslips[m][k]; save();
      toast('Abrechnung gespeichert');
      return true;
    }
  });
}
