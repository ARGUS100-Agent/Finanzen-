/* =========================================================
   Mehr Geld mit weniger Arbeit: Tipps aus deinen eigenen Daten
   ========================================================= */

function hourRates() {
  const set = S.settings, d = set.dhl;
  const perH = d.rate + d.region + d.zustell / 8.5; // Zustell-Entschädigung anteilig auf einen 8,5-Std.-Tag
  return {
    perH: r2(perH),
    free: r2(perH),                                  // bis 603 € Monatsbrutto: brutto = netto
    above: r2(marginalNet(900, perH)),               // im Übergangsbereich
    taxed: r2(marginalNet(1800, perH)),              // mit Lohnsteuer-Abzug (meist über die Steuererklärung zurück)
    dd: set.dd.rate
  };
}

function streamMonthly() {
  const from = addDays(today(), -56);
  const st = S.streams.filter((x) => x.date >= from);
  return r2(sum(st, (x) => x.umsatz * (x.pct != null ? x.pct : S.settings.dd.pct) / 100) / 2);
}

function earnTips() {
  const set = S.settings, hr = hourRates(), t = today(), cur = monthOf(t);
  const tips = [];
  const add = (prio, ic, title, d) => tips.push({ prio, ic, t: title, d });

  // 1) Fehlende Stunden laut Abrechnung
  for (const m of [addMonths(cur, -1), addMonths(cur, -2)]) {
    const ps = S.payslips[m]; const dm = dhlMonth(m);
    if (ps && ps.hours > 0 && dm.hours - ps.hours >= 0.25) add(100, 'triangle-alert', 'Auf der Abrechnung ' + monthName(m) + ' fehlen ' + nf2.format(r2(dm.hours - ps.hours)) + ' Std.', 'Das sind ≈ ' + eur((dm.hours - ps.hours) * (set.dhl.rate + set.dhl.region)) + ' brutto. Zeig deinem Standortleiter deine Zeiten aus der App (Arbeit → ' + monthName(m) + ').');
  }

  // 2) Abzugsfreie Schwelle diesen Monat
  const B = dhlMonth(cur).B, g = set.sv.g;
  if (B < g) {
    const h = (g - B) / hr.perH;
    add(80, 'badge-percent', 'Die nächsten ' + nf1.format(h) + ' Std. DHL sind abzugsfrei', 'Bis ' + eur(g, 0) + ' DHL-Brutto im Monat gehen keine Beiträge ab: ' + eur(hr.free) + ' pro Stunde netto. Darüber bleiben nur noch ca. ' + eur(hr.above) + ' pro Stunde, weil im Übergangsbereich von jedem weiteren Euro rund ' + nf0.format((1 - hr.above / hr.perH) * 100) + ' % ' + (svMode() === 'ws' ? 'Rentenversicherung abgehen (als Werkstudent nur RV).' : 'Sozialabgaben abgehen.'));
  } else if (hr.dd > hr.above) {
    add(85, 'scale', 'Diesen Monat bringt Dressdreams mehr pro Stunde als DHL', 'Du bist über ' + eur(g, 0) + ' DHL-Brutto. Jede weitere DHL-Stunde bringt ≈ ' + eur(hr.above) + ' netto, eine Dressdreams-Stunde ' + eur(hr.dd) + '. Wenn du die Wahl hast, ist Dressdreams diesen Monat die bessere Stunde.');
  }

  // 3) Effizienteste Mischung fürs Monatsziel
  const sm = streamMonthly();
  const R = Math.max(0, set.goal - sm);
  if (R > 0) {
    let hAll = 0; while (dhlNet(hAll * hr.perH).net < R && hAll < 300) hAll += 0.25;
    const hD = Math.min(R, g) / hr.perH, hDD = Math.max(0, R - g) / hr.dd;
    const saved = hAll - hD - hDD;
    if (saved >= 2 && hAll < 300) add(70, 'zap', 'Für ' + eur(set.goal, 0) + ' netto: ' + nf0.format(saved) + ' Std. weniger arbeiten', (sm ? 'Mit Livestreams (≈ ' + eur(sm, 0) + '/Monat) fehlen ' + eur(R, 0) + '. ' : '') + 'Nur DHL: ca. ' + nf0.format(hAll) + ' Std. (' + nf1.format(hAll / 8.5) + ' Schichten). DHL bis ' + eur(g, 0) + ' brutto (ca. ' + nf0.format(hD) + ' Std.) und den Rest bei Dressdreams (' + nf0.format(hDD) + ' Std.): ' + nf0.format(hD + hDD) + ' Std. – gleiches Netto, ' + nf0.format(saved) + ' Std. weniger. Geht natürlich nur, wenn Dressdreams so viele Stunden hat.');
  }

  // 4) Livestreams pro Stunde
  const sh = S.streams.filter((x) => x.hours > 0);
  if (sh.length) {
    const ph = sum(sh, (x) => x.umsatz * (x.pct != null ? x.pct : set.dd.pct) / 100) / sum(sh, (x) => x.hours);
    if (ph > Math.max(hr.free, hr.dd)) add(60, 'radio', 'Livestreams sind deine beste Stunde: ≈ ' + eur(ph) + '/Std.', 'Zum Vergleich: DHL ' + eur(hr.free) + ' (bis 603 €) bzw. ' + eur(hr.above) + ', Dressdreams ' + eur(hr.dd) + '. Jeder zusätzliche Stream lohnt sich mehr als eine Schicht.');
  }

  // 4b) Werkstudent: in der Vorlesungszeit höchstens 20 Std. pro Woche
  if (svMode() === 'ws') {
    const wk = {};
    for (const x of S.shifts) if (x.job === 'dhl' && !x.plan && x.date >= addDays(t, -28) && x.date <= t) { const w = weekStart(x.date); wk[w] = (wk[w] || 0) + shiftCalc(x).h; }
    const over = Object.keys(wk).filter((w) => wk[w] > 20);
    if (over.length) add(65, 'calendar-clock', 'Werkstudent: ' + over.length + '× mehr als 20 Std. pro Woche bei DHL', 'In den letzten 4 Wochen ' + (over.length === 1 ? 'war eine Woche' : 'waren ' + over.length + ' Wochen') + ' über 20 Std. (höchstens ' + nf1.format(Math.max.apply(null, over.map((w) => wk[w]))) + ' Std.). In der Vorlesungszeit darfst du als Werkstudent regelmäßig nur bis 20 Std. pro Woche arbeiten, sonst fällt das Werkstudentenprivileg weg und es gehen wieder Kranken-, Pflege- und Arbeitslosenversicherung ab. In den Semesterferien ist mehr erlaubt.');
  }

  // 5) Pausen-Fallen (§ 4 ArbZG)
  const from = addDays(t, -120);
  const trap = S.shifts.filter((x) => x.job === 'dhl' && !x.plan && x.date >= from).map((x) => ({ x, c: shiftCalc(x) })).filter(({ c }) => c.pauseAuto && ((c.pres > 360 && c.pres <= 390) || (c.pres > 570 && c.pres <= 585)));
  if (trap.length) {
    const lost = sum(trap, ({ c }) => (c.pres <= 390 ? c.pres - 360 : c.pres - 570) + (c.pres <= 390 ? Math.max(0, 360 - c.work) : 0));
    add(75, 'timer-off', trap.length + '× unbezahlte Minuten durch die Pflichtpause', 'Bei ' + trap.length + ' Schicht' + (trap.length > 1 ? 'en' : '') + ' warst du zwischen 6:00 und 6:30 bzw. 9:30 und 9:45 Std. da. In dieser Zeit verdienst du nichts dazu, weil die Pause (30 bzw. 45 Min.) mitwächst – zusammen ca. ' + nf0.format(lost) + ' Min. Entweder unter 6 Std. bleiben oder richtig verlängern.');
  } else add(30, 'timer', 'Pausen-Falle vermeiden', 'Wer 6:00 bis 6:30 Std. da ist, bekommt trotzdem nur 6 Std. bezahlt (30 Min. Pflichtpause ab mehr als 6 Std. Arbeit). Dasselbe zwischen 9:30 und 9:45 Std. (dann 45 Min. Pause). Entweder knapp unter 6 Std. gehen oder den Tag richtig nutzen.');

  // 6) Lohnsteuer zurück
  if (S.taxYTD && S.taxYTD.lst > 0) add(90, 'receipt-euro', eur(S.taxYTD.lst) + ' Lohnsteuer ' + S.taxYTD.year + ' zurückholen', 'So viel wurde laut deinem Lohnzettel (' + S.taxYTD.abr + ') dieses Jahr schon einbehalten. Bleibt dein zu versteuerndes Jahreseinkommen unter dem Grundfreibetrag (12.348 €), bekommst du es mit der Steuererklärung über ELSTER sehr wahrscheinlich ganz zurück – geht 4 Jahre rückwirkend.');
  else add(25, 'receipt-euro', 'Einbehaltene Lohnsteuer zurückholen', 'Lade deine Lohnzettel hoch: Die App liest die Jahressumme Lohnsteuer aus. Liegt dein Jahreseinkommen unter dem Grundfreibetrag (12.348 €), gibt es sie mit der Steuererklärung zurück.');

  // 7) Abos in Arbeitsstunden
  const subs = detectSubs().filter((s) => s.active);
  if (subs.length) {
    const mo = sum(subs, (s) => s.monthly);
    add(50, 'repeat', 'Abos kosten dich ' + nf1.format(mo / hr.above) + ' DHL-Stunden im Monat', eur(mo) + ' pro Monat (' + eur(mo * 12, 0) + ' im Jahr). Größte: ' + subs.slice(0, 3).map((s) => s.name + ' ' + eur(s.monthly)).join(', ') + '. Was du nicht jede Woche nutzt, kündigen.');
  }

  // 8) Ausreißer bei den Ausgaben
  const now = summarize(monthStart(cur), t);
  const el = (daysBetween(monthStart(cur), t) + 1) / daysInMonth(cur);
  for (const k of Object.keys(now.byCat)) {
    const prev = [1, 2, 3].map((i) => { const m = addMonths(cur, -i); return summarize(monthStart(m), monthEnd(m)).byCat[k] || 0; });
    const avg = sum(prev) / 3;
    const proj = now.byCat[k] / Math.max(el, 0.2);
    if (avg > 20 && proj > avg * 1.4 && proj - avg > 40) add(55, (CAT[k] || CAT.Sonstiges).ic, k + ': ' + eur(now.byCat[k], 0) + ' bis heute', 'Sonst ca. ' + eur(avg, 0) + ' im ganzen Monat – bei diesem Tempo landest du bei ' + eur(proj, 0) + '. Der Unterschied entspricht ' + nf1.format((proj - avg) / hr.above) + ' DHL-Stunden.');
  }

  // 9) Noch nicht erstattete Ausgaben
  if (S.settings.father.length && S.matches.some((m) => (m.debits || []).length)) {
    const list = bankTxList();
    const byId = Object.fromEntries(list.map((x) => [x.id, x]));
    const cnt = {};
    for (const m of S.matches) for (const d of m.debits || []) if (byId[d]) cnt[byId[d].cat] = (cnt[byId[d].cat] || 0) + 1;
    const cats = Object.keys(cnt).filter((k) => cnt[k] >= 2);
    const open = list.filter((x) => x.kind === 'ausgabe' && cats.includes(x.cat) && x.date >= addDays(t, -30));
    if (open.length) add(65, 'hand-coins', eur(sum(open, (x) => -x.amt)) + ' noch nicht erstattet', 'Ausgaben der letzten 30 Tage in Kategorien, die dein Vater sonst übernimmt (' + cats.join(', ') + '): ' + open.length + ' Posten. Belege schicken, dann verrechnet die App die Überweisung automatisch.');
  }

  // 10) Samstag
  add(20, 'calendar-days', 'Samstag ab 13 Uhr: +' + eur(set.dhl.rate * set.dhl.satPct / 100) + ' pro Stunde', 'Der Samstagszuschlag gilt nur zwischen 13 und 20 Uhr. Wenn du samstags arbeitest, sind die Nachmittagsstunden etwa 9 % mehr wert.');

  return tips.sort((a, b) => b.prio - a.prio);
}

function tipsCard(limit) {
  const tips = earnTips();
  const shown = limit ? tips.slice(0, limit) : tips;
  const hr = hourRates();
  let h = '<div class="card-h"><h3>' + icon('lightbulb') + 'Mehr Geld, weniger Arbeit</h3>' + (limit ? '<button class="link" data-act="tab" data-v="ziel">alle ' + icon('chevron-right') + '</button>' : '') + '</div>';
  if (!limit) h += '<div class="stats3">' + stat('DHL bis 603 €', eur(hr.free) + '/h', 'ok') + stat('DHL darüber', eur(hr.above) + '/h') + stat('Dressdreams', eur(hr.dd) + '/h') + '</div><p class="tiny">Netto pro Stunde. DHL inkl. Regionalzulage und Zustell-Entschädigung.</p>';
  h += shown.map((x) => '<div class="tip">' + icon(x.ic) + '<div><b>' + esc(x.t) + '</b><p>' + esc(x.d) + '</p></div></div>').join('');
  return card(h);
}
