/* =========================================================
   Lohnrechnung: DHL (Tarif Deutsche Post) und Dressdreams
   ========================================================= */

/* Pause nach § 4 ArbZG: mehr als 6 bis 9 Std. Arbeit → 30 Min., mehr als 9 Std. → 45 Min.
   Eine Ruhepause zählt erst ab 15 Min. Pausen werden nicht bezahlt. */
function autoPause(pres) {
  if (pres <= 360) return 0;
  if (pres <= 570) return clamp(pres - 360, 15, 30);
  return clamp(pres - 540, 30, 45);
}

function overlap(a1, a2, b1, b2) { return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1)); }

/* Eine Schicht durchrechnen. Ergebnis in Minuten bzw. Euro (brutto). */
function shiftCalc(sh, set) {
  set = set || S.settings;
  const s = mins(sh.start);
  let e = mins(sh.end);
  if (e <= s) e += 1440; // über Mitternacht
  const pres = e - s;
  const auto = sh.job === 'dhl' && set.dhl.autoPause;
  const pause = sh.pause != null && sh.pause !== '' ? Number(sh.pause) : (auto ? autoPause(pres) : 0);
  const work = Math.max(0, pres - pause);
  const ratio = pres > 0 ? work / pres : 0;
  const h = work / 60;
  const out = { pres, pause, pauseAuto: sh.pause == null || sh.pause === '', work, h, base: 0, satH: 0, sat: 0, nightH: 0, night: 0, zust: 0, brutto: 0 };
  if (sh.job === 'dd') {
    out.base = r2(h * set.dd.rate);
    out.brutto = out.base;
    return out;
  }
  const d = set.dhl;
  out.base = h * (d.rate + d.region);
  if (weekday(sh.date) === 6) {
    out.satH = overlap(s, e, mins(d.satFrom), mins(d.satTo)) * ratio / 60;
    out.sat = out.satH * d.rate * d.satPct / 100;
  }
  // Nacht 20–6 Uhr (heute Abend und frühmorgens, auch über Mitternacht)
  const nightMin = overlap(s, e, 0, 360) + overlap(s, e, 1200, 1800) + overlap(s, e, 2640, 2880);
  if (nightMin > 0 && d.nightPct) { out.nightH = nightMin * ratio / 60; out.night = out.nightH * d.rate * d.nightPct / 100; }
  out.zust = sh.zust === false || work === 0 ? 0 : d.zustell;
  out.base = r2(out.base); out.sat = r2(out.sat); out.night = r2(out.night);
  out.brutto = r2(out.base + out.sat + out.night + out.zust);
  return out;
}

/* Sozialversicherung im Übergangsbereich (Midijob): reduzierte Beitragsbasis für den Arbeitnehmer */
function svBase(B, sv) {
  if (B <= sv.g) return 0;
  if (B < sv.o) return sv.o / (sv.o - sv.g) * (B - sv.g);
  return B;
}

/* Einkommensteuer-Grundtarif 2026 (§ 32a EStG) */
function est2026(x) {
  x = Math.floor(x);
  if (x <= 12348) return 0;
  if (x <= 17799) { const y = (x - 12348) / 1e4; return Math.floor((914.51 * y + 1400) * y); }
  if (x <= 69878) { const z = (x - 17799) / 1e4; return Math.floor((173.10 * z + 2397) * z + 1034.87); }
  if (x <= 277825) return Math.floor(0.42 * x - 11135.63);
  return Math.floor(0.45 * x - 19470.38);
}

/* Abrechnungsart eines Arbeitsmonats: 'ws' = Werkstudent (nur Rentenversicherung), 'midi' = normal versichert (Übergangsbereich) */
function svMode(m, set) {
  set = set || S.settings;
  const sv = set.sv;
  m = m || monthOf(today());
  return sv.ws && (!sv.wsFrom || m >= sv.wsFrom) ? 'ws' : 'midi';
}

/* Netto aus Monatsbrutto DHL (Steuerklasse 1, ohne Kirche). Lohnsteuer als Näherung.
   m = Arbeitsmonat 'YYYY-MM' (für die Abrechnungsart), ohne m: laufender Monat */
function dhlNet(B, set, m) {
  set = set || S.settings;
  const sv = set.sv;
  const mode = svMode(m, set);
  const ws = mode === 'ws';
  const base = svBase(B, sv); // Übergangsbereich gilt auch für den RV-Beitrag von Werkstudenten
  const kv = ws ? 0 : r2(base * (sv.kv + sv.kvZ) / 100);
  const rv = r2(base * sv.rv / 100);
  const av = ws ? 0 : r2(base * sv.av / 100);
  const pv = ws ? 0 : r2(base * (sv.pv + (sv.pvKl ? 0.6 : 0)) / 100);
  let lst = 0;
  if (sv.tax && B > 0) {
    const jb = B * 12;
    const kvpv = (kv + pv) * 12;
    // Werkstudent: Vorsorgepauschale nur aus der Rentenversicherung (keine KV/PV/AV über DHL)
    const vsp = ws ? rv * 12 : rv * 12 + Math.max(kvpv, Math.min(1900, 0.12 * jb)) + av * 12;
    const zve = jb - 1230 - 36 - vsp;
    lst = Math.floor(est2026(zve) / 12 * 100) / 100;
  }
  const ded = r2(kv + rv + av + pv + lst);
  return { B: r2(B), base: r2(base), mode, kv, rv, av, pv, lst, ded, net: r2(B - ded) };
}

/* Was eine weitere Schicht netto bringt (Grenz-Netto), z. B. für „Wie viele Schichten fehlen noch?“ */
function marginalNet(Bnow, add, set, m) { return r2(dhlNet(Bnow + add, set, m).net - dhlNet(Bnow, set, m).net); }

function stdShiftBrutto(set) {
  set = set || S.settings;
  return shiftCalc({ job: 'dhl', date: '2026-11-23', start: set.dhl.std.start, end: set.dhl.std.end }, set).brutto;
}

/* ---------- Monat DHL: Schichten, Brutto, Netto (geschätzt oder echt) ---------- */
function dhlMonth(m) {
  const set = S.settings;
  const list = S.shifts.filter((x) => x.job === 'dhl' && monthOf(x.date) === m && !x.plan);
  const calcs = list.map((x) => ({ sh: x, c: shiftCalc(x, set) }));
  const B = r2(sum(calcs, (x) => x.c.brutto));
  const hours = sum(calcs, (x) => x.c.h);
  const satH = sum(calcs, (x) => x.c.satH);
  const est = dhlNet(B, set, m);
  const act = dhlActual(m); // {net, sonder, src}
  const net = act ? r2(act.net - (act.sonder || 0)) : est.net;
  const factor = B > 0 ? net / B : 0;
  return { m, list: calcs, B, hours, satH, days: calcs.filter((x) => x.c.work > 0).length, est, act, net, factor, slip: S.payslips[m] || null };
}

/* Echtes Netto für einen Arbeitsmonat: aus der eingetragenen Abrechnung, sonst aus den Gehaltseingängen */
function dhlActual(m) {
  const ps = S.payslips[m];
  if (ps && ps.netto > 0) return { net: r2(ps.netto + (ps.korr || 0)), sonder: ps.sonder || 0, src: ps.src === 'Lohnzettel' ? 'Lohnzettel' : 'Abrechnung' };
  const credits = typeof bankTxList === 'function' ? bankTxList().filter((t) => t.kind === 'lohn_dhl' && t.workMonth === m) : [];
  if (credits.length) return { net: r2(sum(credits, (t) => t.amt)), sonder: ps && ps.sonder ? ps.sonder : 0, src: 'Bank' };
  return null;
}

/* ---------- Alle Einnahmen als Einträge {date, amount, job, label, est} ---------- */
function incomeEntries(from, to) {
  const out = [];
  const months = new Set();
  for (const x of S.shifts) if (x.job === 'dhl' && !x.plan) months.add(monthOf(x.date));
  // Monate mit DHL-Gehalt auf dem Konto, aber ohne eingetragene Schichten (z. B. vor der App)
  for (const t of (typeof bankTxList === 'function' ? bankTxList() : [])) if (t.kind === 'lohn_dhl' && t.workMonth) months.add(t.workMonth);
  for (const m of Object.keys(S.payslips)) if (S.payslips[m] && S.payslips[m].netto > 0) months.add(m);
  for (const m of months) {
    if (from && monthEnd(m) < from) continue;
    if (to && monthStart(m) > to) continue;
    const dm = dhlMonth(m);
    if (dm.B > 0) {
      for (const x of dm.list) out.push({ date: x.sh.date, amount: r2(x.c.brutto * dm.factor), brutto: x.c.brutto, job: 'dhl', label: 'DHL', est: !dm.act, ref: x.sh.id });
    } else if (dm.act) {
      out.push({ date: monthEnd(m), amount: r2(dm.act.net - (dm.act.sonder || 0)), job: 'dhl', label: 'DHL-Lohn (laut ' + dm.act.src + ')', est: false });
    }
    if (dm.act && dm.act.sonder > 0) out.push({ date: monthEnd(m), amount: dm.act.sonder, job: 'dhl', label: 'DHL-Sonderzahlung', est: false });
  }
  for (const x of S.shifts) if (x.job === 'dd' && !x.plan) out.push({ date: x.date, amount: shiftCalc(x).brutto, job: 'dd', label: 'Dressdreams', est: false, ref: x.id });
  // Dressdreams-Zahlungen auf dem Konto zählen nur in Monaten ohne eingetragene Stunden/Streams (sonst doppelt)
  const ddMonths = new Set(S.shifts.filter((x) => x.job === 'dd' && !x.plan).map((x) => monthOf(x.date)).concat(S.streams.map((x) => monthOf(x.date))));
  for (const t of (typeof bankTxList === 'function' ? bankTxList() : [])) if (t.kind === 'lohn_dd' && !ddMonths.has(monthOf(t.date))) out.push({ date: t.date, amount: t.amt, job: 'dd', label: 'Dressdreams (laut Bank)', est: false, ref: t.id });
  for (const x of S.streams) out.push({ date: x.date, amount: r2(x.umsatz * (x.pct != null ? x.pct : S.settings.dd.pct) / 100), job: 'stream', label: 'Livestream-Provision', est: false, ref: x.id });
  for (const x of S.extra) out.push({ date: x.date, amount: x.amount, job: 'extra', label: x.label || 'Sonstiges Einkommen', est: false, ref: x.id });
  for (const t of (typeof bankTxList === 'function' ? bankTxList() : [])) if (t.kind === 'einkommen') out.push({ date: t.date, amount: t.amt, job: 'extra', label: t.name || 'Einkommen', est: false, ref: t.id });
  return out.filter((e) => (!from || e.date >= from) && (!to || e.date <= to));
}

/* ---------- Ausgaben {date, amount(+), cat, name} ---------- */
function expenseEntries(from, to) {
  const out = [];
  for (const c of S.cash) if (!c.matched) out.push({ date: c.date, amount: c.amount, cat: c.cat || 'Sonstiges', name: c.note || 'Bargeld', src: 'bar', ref: c.id });
  for (const t of (typeof bankTxList === 'function' ? bankTxList() : [])) {
    if (t.kind === 'ausgabe') out.push({ date: t.date, amount: -t.amt, cat: t.cat, name: t.name, src: 'bank', ref: t.id });
    else if (t.kind === 'rueck') out.push({ date: t.date, amount: -t.amt, cat: t.cat, name: t.name, src: 'bank', ref: t.id });
  }
  return out.filter((e) => (!from || e.date >= from) && (!to || e.date <= to));
}

function periodRange(kind, ref) {
  ref = ref || today();
  if (kind === 'tag') return [ref, ref];
  if (kind === 'woche') { const a = weekStart(ref); return [a, addDays(a, 6)]; }
  if (kind === 'monat') { const m = monthOf(ref); return [monthStart(m), monthEnd(m)]; }
  return [ref.slice(0, 4) + '-01-01', ref.slice(0, 4) + '-12-31'];
}

function summarize(from, to) {
  const inc = incomeEntries(from, to);
  const exp = expenseEntries(from, to);
  const byJob = { dhl: 0, dd: 0, stream: 0, extra: 0 };
  for (const e of inc) byJob[e.job] = r2(byJob[e.job] + e.amount);
  const byCat = {};
  for (const e of exp) byCat[e.cat] = r2((byCat[e.cat] || 0) + e.amount);
  const income = r2(sum(inc, (e) => e.amount));
  const spent = r2(sum(exp, (e) => e.amount));
  return { from, to, inc, exp, income, spent, saldo: r2(income - spent), byJob, byCat, est: inc.some((e) => e.est), rate: income > 0 ? (income - spent) / income : null };
}

/* ---------- Monatsziel: Fortschritt, Prognose, Empfehlung ---------- */
function workPattern(refDate) {
  // Wie oft an welchem Wochentag gearbeitet (letzte 4 Wochen vor dem Monat bzw. bis heute)
  const end = refDate, start = addDays(refDate, -28);
  const cnt = { dhl: [0, 0, 0, 0, 0, 0, 0], dd: [0, 0, 0, 0, 0, 0, 0] };
  const days = new Set();
  for (const x of S.shifts) {
    if (x.plan || x.date < start || x.date >= end) continue;
    const k = x.job + x.date;
    if (days.has(k)) continue;
    days.add(k);
    cnt[x.job][weekday(x.date)]++;
  }
  return { dhl: cnt.dhl.map((n) => Math.min(1, n / 4)), dd: cnt.dd.map((n) => Math.min(1, n / 4)) };
}

function goalStatus(m) {
  m = m || monthOf(today());
  const set = S.settings;
  const goal = set.goal;
  const t = today();
  const isCur = m === monthOf(t);
  const end = monthEnd(m);
  const sm = summarize(monthStart(m), end);
  const earned = sm.income;
  // geplante Schichten (in der Zukunft eingetragen)
  const planned = S.shifts.filter((x) => x.plan && monthOf(x.date) === m && x.date >= t);
  const dm = dhlMonth(m);
  let Bplan = dm.B, plannedNet = 0;
  for (const p of planned) {
    const c = shiftCalc(p, set);
    if (p.job === 'dd') plannedNet += c.brutto;
    else { plannedNet += marginalNet(Bplan, c.brutto, set, m); Bplan += c.brutto; }
  }
  // Muster für Tage ohne Plan
  let patternNet = 0, patternShifts = 0;
  if (isCur) {
    const pat = workPattern(t);
    const stdB = stdShiftBrutto(set);
    const stdDD = 5 * set.dd.rate;
    const planDays = new Set(planned.map((p) => p.job + p.date));
    const doneDays = new Set(S.shifts.filter((x) => !x.plan && x.date === t).map((x) => x.job + x.date));
    for (let d = t; d <= end; d = addDays(d, 1)) {
      const wd = weekday(d);
      if (!planDays.has('dhl' + d) && !doneDays.has('dhl' + d) && pat.dhl[wd] > 0) {
        const add = pat.dhl[wd] * marginalNet(Bplan, stdB, set, m);
        patternNet += add; patternShifts += pat.dhl[wd]; Bplan += pat.dhl[wd] * stdB;
      }
      if (!planDays.has('dd' + d) && !doneDays.has('dd' + d) && pat.dd[wd] > 0) patternNet += pat.dd[wd] * stdDD;
    }
  }
  const forecast = r2(earned + plannedNet + patternNet);
  const missing = r2(Math.max(0, goal - earned - plannedNet));
  const perShift = marginalNet(dm.B + sum(planned.filter((p) => p.job === 'dhl'), (p) => shiftCalc(p, set).brutto), stdShiftBrutto(set), set, m);
  const shiftsNeeded = missing > 0 && perShift > 0 ? Math.ceil(missing / perShift) : 0;
  const ddHoursNeeded = missing > 0 ? Math.ceil(missing / set.dd.rate * 2) / 2 : 0;
  const daysLeft = isCur ? daysBetween(t, end) + 1 : 0;
  // Tempo-Linie: wo man heute stehen müsste
  const elapsed = isCur ? (daysBetween(monthStart(m), t) + 1) / daysInMonth(m) : 1;
  let state;
  if (earned >= goal) state = 'done';
  else if (!isCur) state = m < monthOf(t) ? 'missed' : 'future';
  else if (earned + plannedNet >= goal) state = 'planned';
  else if (forecast >= goal) state = 'track';
  else state = 'behind';
  const buffer = r2(forecast - goal);
  const freeShifts = state === 'track' || state === 'planned' || state === 'done' ? Math.max(0, Math.floor(buffer / Math.max(perShift, 1))) : 0;
  return { m, goal, earned, plannedNet: r2(plannedNet), planned, patternNet: r2(patternNet), patternShifts, forecast, missing, perShift, shiftsNeeded, ddHoursNeeded, daysLeft, elapsed, state, buffer, freeShifts, pct: goal > 0 ? earned / goal : 0, sm };
}

/* Statistik über Monate */
function monthHistory(n) {
  const cur = monthOf(today());
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const m = addMonths(cur, -i);
    const sm = summarize(monthStart(m), monthEnd(m));
    out.push({ m, income: sm.income, spent: sm.spent, saldo: sm.saldo, rate: sm.rate, reached: sm.income >= S.settings.goal, cur: m === cur, est: sm.est });
  }
  return out;
}
