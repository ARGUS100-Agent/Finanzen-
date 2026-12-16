/* =========================================================
   Lohnzettel: hochladen (Foto/PDF), mit Claude auslesen (über die eigene Weiterleitung),
   Werte übernehmen, Änderungen erkennen und melden
   ========================================================= */

/* Datei → {type, data(base64)}; Fotos werden verkleinert */
function fileToPayload(file) {
  return new Promise((res, rej) => {
    if (file.type === 'application/pdf') {
      if (file.size > 8e6) { rej(new Error('PDF ist größer als 8 MB')); return; }
      const r = new FileReader();
      r.onload = () => res({ type: 'application/pdf', data: String(r.result).split(',')[1], preview: null });
      r.onerror = () => rej(r.error);
      r.readAsDataURL(file);
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 2000, f = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * f); c.height = Math.round(img.height * f);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const du = c.toDataURL('image/jpeg', 0.85);
      URL.revokeObjectURL(url);
      res({ type: 'image/jpeg', data: du.split(',')[1], preview: du });
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Bild konnte nicht gelesen werden')); };
    img.src = url;
  });
}

const RX = {
  grund: /grundentgelt|stundenlohn|grundlohn/i,
  region: /regionalzulage/i,
  sat: /samstag/i,
  zust: /zustelldienst|zustell/i,
  night: /nacht/i,
  sonder: /einmal|13\.|jahressonder|weihnacht|urlaubsgeld|pr[äa]mie|sonderzahlung/i,
  kv: /kranken/i, rv: /renten/i, av: /arbeitslos/i, pv: /pflege/i, lst: /lohnsteuer/i
};
const n2 = (v) => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v));

/* Lohnzettel auswerten: Monate, Sätze, Änderungen, Hinweise */
function analyzeSlip(slip) {
  const set = S.settings;
  const posten = (slip.posten || []).map((p) => ({ monat: p.monat || slip.abrechnungsmonat, name: String(p.name || ''), eig: String(p.eigenschaften || ''), anzahl: n2(p.anzahl), satz: n2(p.satz), betrag: n2(p.betrag) || 0 }));
  const abz = (slip.abzuege || []).map((a) => ({ monat: a.monat || slip.abrechnungsmonat, name: String(a.name || ''), basis: n2(a.basis), betrag: Math.abs(n2(a.betrag) || 0) }));
  const months = {};
  const M = (m) => (months[m] = months[m] || { m, hours: 0, sat: 0, days: 0, brutto: 0, sonder: 0, ded: 0, main: false, items: [] });
  for (const p of posten) {
    const o = M(p.monat);
    o.items.push(p);
    o.brutto = r2(o.brutto + p.betrag);
    if (RX.grund.test(p.name)) { o.hours = r2(o.hours + (p.anzahl || 0)); o.main = true; }
    else if (RX.sat.test(p.name)) o.sat = r2(o.sat + (p.anzahl || 0));
    else if (RX.zust.test(p.name)) o.days = r2(o.days + (p.anzahl || 0));
    if (RX.sonder.test(p.name) || /E/.test(p.eig)) o.sonder = r2(o.sonder + p.betrag);
  }
  for (const a of abz) { const o = M(a.monat); o.ded = r2(o.ded + a.betrag); }
  const gb = slip.gesamtbrutto || {}, nb = slip.nettoentgelt || {};
  const warn = [];
  for (const m of Object.keys(months)) {
    const o = months[m];
    if (n2(gb[m]) != null) { if (o.main && Math.abs(n2(gb[m]) - o.brutto) > 0.05) warn.push('Summe der Bezüge (' + eur(o.brutto) + ') passt nicht zum Gesamtbrutto ' + monthName(m) + ' (' + eur(n2(gb[m])) + ') – bitte Werte prüfen.'); o.brutto = n2(gb[m]); }
    o.netto = n2(nb[m]) != null ? n2(nb[m]) : (o.main ? r2(o.brutto - o.ded) : null);
  }
  const mains = Object.values(months).filter((o) => o.main);
  if (mains.length === 1 && Object.keys(months).length === 1 && n2(slip.auszahlung) != null) mains[0].netto = n2(slip.auszahlung);

  // Sätze, die sich ändern können
  const rates = {};
  const first = (rx) => posten.find((p) => rx.test(p.name) && p.satz);
  const g = first(RX.grund); if (g) rates.rate = g.satz;
  const rz = first(RX.region); if (rz) rates.region = rz.satz;
  const sa = first(RX.sat); if (sa) rates.satPct = r2(sa.satz / (rates.rate || set.dhl.rate) * 100);
  const zu = first(RX.zust); if (zu) rates.zustell = zu.satz;
  const kv = abz.find((a) => RX.kv.test(a.name) && a.basis > 50);
  if (kv) rates.kvZ = Math.round((kv.betrag / kv.basis * 100 - set.sv.kv) * 1000) / 1000;
  const pv = abz.find((a) => RX.pv.test(a.name) && a.basis > 50);
  if (pv) { const pct = pv.betrag / pv.basis * 100; rates.pvKl = pct > set.sv.pv + 0.3; }

  const changes = [];
  const add = (key, label, oldV, newV, fmt, apply) => changes.push({ key, label, old: oldV, nw: newV, txt: label + ': ' + fmt(oldV) + ' → ' + fmt(newV) + (typeof oldV === 'number' && oldV ? ' (' + (newV > oldV ? '+' : '') + nf1.format((newV / oldV - 1) * 100) + ' %)' : ''), apply });
  if (rates.rate && Math.abs(rates.rate - set.dhl.rate) >= 0.005) add('rate', 'Stundenlohn', set.dhl.rate, rates.rate, eur, () => { set.dhl.rate = rates.rate; });
  if (rates.region != null && Math.abs(rates.region - set.dhl.region) >= 0.005) add('region', 'Regionalzulage je Std.', set.dhl.region, rates.region, eur, () => { set.dhl.region = rates.region; });
  if (rates.satPct && Math.abs(rates.satPct - set.dhl.satPct) >= 0.2) add('satPct', 'Samstagszuschlag', set.dhl.satPct, Math.round(rates.satPct), (v) => nf1.format(v) + ' %', () => { set.dhl.satPct = Math.round(rates.satPct); });
  if (rates.zustell && Math.abs(rates.zustell - set.dhl.zustell) >= 0.005) add('zustell', 'Entschädigung Zustelldienst je Tag', set.dhl.zustell, rates.zustell, eur, () => { set.dhl.zustell = rates.zustell; });
  if (rates.kvZ != null && rates.kvZ > 0 && rates.kvZ < 3 && Math.abs(rates.kvZ - set.sv.kvZ) >= 0.02) add('kvZ', 'KV-Zusatzbeitrag (dein Anteil)', set.sv.kvZ, rates.kvZ, (v) => nf2.format(v) + ' %', () => { set.sv.kvZ = rates.kvZ; });
  if (rates.pvKl != null && rates.pvKl !== set.sv.pvKl) add('pvKl', 'Pflege-Kinderlosenzuschlag', set.sv.pvKl ? 1 : 0, rates.pvKl ? 1 : 0, (v) => (v ? 'ja' : 'nein'), () => { set.sv.pvKl = rates.pvKl; });

  // SV-Schlüssel (KV-RV-AV-PV): 0100 = Werkstudent (nur RV), 1111 = normal versichert
  const svk = String(slip.sv_schluessel || '').replace(/\D/g, '');
  const slipM = (mains[0] && mains[0].m) || slip.abrechnungsmonat;
  if (svk.length === 4 && slipM) {
    const isWs = svk[0] === '0' && svk[1] !== '0' && svk[2] === '0' && svk[3] === '0';
    if (isWs && svMode(slipM, set) !== 'ws') add('svMode', 'Abrechnung als Werkstudent (SV-Schlüssel ' + svk + ')', 0, 1, (v) => (v ? 'ja' : 'nein'), () => { set.sv.ws = true; if (!set.sv.wsFrom || set.sv.wsFrom > slipM) set.sv.wsFrom = slipM; });
  }
  // Stammdaten gegenüber dem letzten Lohnzettel
  const prev = (S.slips || []).filter((x) => x.abr < slip.abrechnungsmonat).sort((a, b) => (a.abr < b.abr ? 1 : -1))[0];
  const info = [];
  if (svk.length === 4 && svk[0] === '1' && slipM && svMode(slipM, set) === 'ws') info.push('Laut diesem Lohnzettel bist du noch normal versichert (SV-Schlüssel ' + svk + '), die App rechnet ' + monthName(slipM) + ' aber als Werkstudent. Kommt die Umschlüsselung, erstattet DHL die zu viel gezahlten Beiträge mit einer späteren Abrechnung.');
  if (prev && prev.data) {
    const pd = prev.data;
    for (const [k, l] of [['steuerklasse', 'Steuerklasse'], ['sv_schluessel', 'SV-Schlüssel'], ['entgeltgruppe', 'Entgeltgruppe'], ['stufe', 'Stufe'], ['waz', 'Wochenarbeitszeit (WAZ)']]) {
      if (slip[k] != null && pd[k] != null && String(slip[k]) !== String(pd[k])) info.push(l + ' hat sich geändert: ' + pd[k] + ' → ' + slip[k] + '.');
    }
  }
  // Neue Posten
  const known = new Set(S.slipNames || []);
  const news = posten.filter((p) => !known.has(normPosten(p.name))).map((p) => p.name + ' (' + eur(p.betrag) + ')');
  if ((S.slips || []).length === 0) news.length = 0; // beim ersten Zettel ist alles „neu“
  // Erwartete Sonderzahlungen
  const y = (slip.abrechnungsmonat || '').slice(0, 4), mo = (slip.abrechnungsmonat || '').slice(5);
  const hasSonder = (abr) => (S.slips || []).some((x) => x.abr === abr && x.sonder > 0);
  const sonderNow = posten.some((p) => RX.sonder.test(p.name) || /E/.test(p.eig));
  if (mo === '12' && !sonderNow && !hasSonder(y + '-11')) warn.push('Weder auf der November- noch auf der Dezember-Abrechnung steht ein 13. Monatsentgelt. Frag beim Standortleiter oder HR nach (Fragenliste unter Mehr).');
  if (mo === '08' && !sonderNow && !hasSonder(y + '-07') && !posten.some((p) => /urlaubsgeld/i.test(p.name))) info.push('Kein Urlaubsgeld auf der Juli- oder August-Abrechnung – steht dir anteilig welches zu? (Fragenliste)');
  if (slip.waz == null || slip.waz === '') info.push('Im Feld „WAZ“ (vereinbarte Wochenstunden) steht nichts – davon hängen Urlaubsgeld und 13. Monatsentgelt ab.');
  if (sonderNow) info.push('Sonderzahlung erkannt: ' + posten.filter((p) => RX.sonder.test(p.name) || /E/.test(p.eig)).map((p) => p.name + ' ' + eur(p.betrag)).join(', ') + '.');
  // Stunden gegen die App
  const hoursCheck = [];
  for (const o of mains) {
    const dm = dhlMonth(o.m);
    if (dm.hours > 0) {
      const diff = r2(dm.hours - o.hours);
      hoursCheck.push({ m: o.m, app: r2(dm.hours), slip: o.hours, diff, eur: r2(diff * (set.dhl.rate + set.dhl.region)) });
    }
  }
  return { slip, months, mains, rates, changes, info, warn, news, hoursCheck, prev };
}

function normPosten(n) { return String(n).toLowerCase().replace(/[^a-zäöüß]/g, ''); }

/* Übernehmen: Abrechnung je Arbeitsmonat, gewählte Änderungen, Lohnzettel speichern */
async function applySlip(an, accepted, previews) {
  const id = uid();
  for (const o of Object.values(an.months)) {
    const cur = S.payslips[o.m] || {};
    if (o.main) {
      S.payslips[o.m] = Object.assign({}, cur, { hours: o.hours, sat: o.sat, days: o.days, brutto: o.brutto, netto: o.netto != null ? o.netto : cur.netto, sonder: o.sonder || 0, src: 'Lohnzettel', slipId: id });
    } else if (o.netto != null && o.netto !== 0) {
      // Nachberechnung ohne Stunden (Korrektur) – wird zum Netto des Monats addiert
      S.payslips[o.m] = Object.assign({}, cur, { korr: r2((cur.korr || 0) + o.netto), slipId: cur.slipId || id });
    }
  }
  for (const c of an.changes) if (accepted.includes(c.key)) c.apply();
  S.slipNames = Array.from(new Set((S.slipNames || []).concat((an.slip.posten || []).map((p) => normPosten(p.name)))));
  const js = an.slip.jahressummen || {};
  if (n2(js.lohnsteuer) != null) S.taxYTD = { year: (an.slip.abrechnungsmonat || today()).slice(0, 4), lst: n2(js.lohnsteuer), brutto: n2(js.steuerbrutto), abr: an.slip.abrechnungsmonat };
  S.slips = (S.slips || []).filter((x) => x.abr !== an.slip.abrechnungsmonat);
  const sonder = r2(sum(Object.values(an.months), (o) => o.sonder));
  S.slips.push({ id, abr: an.slip.abrechnungsmonat, at: Date.now(), auszahlung: n2(an.slip.auszahlung), sonder, months: an.mains.map((o) => o.m), data: an.slip, notes: an.changes.filter((c) => accepted.includes(c.key)).map((c) => c.txt).concat(an.info, an.warn), img: previews && previews.length ? 1 : 0, pdf: !previews || !previews.length });
  if (previews && previews.length) { try { await dbSet('img:' + id, previews); } catch (e) { /* Bild optional */ } }
  const alerts = an.changes.filter((c) => accepted.includes(c.key)).map((c) => c.txt).concat(an.warn);
  if (alerts.length) S.slipAlert = { abr: an.slip.abrechnungsmonat, items: alerts };
  invalidate(); save();
}

/* ---------- Oberfläche ---------- */
function slipUploadCard() {
  const ready = !!S.settings.bank.relay;
  return card('<div class="card-h"><h3>' + icon('file-text') + 'Lohnzettel</h3>' + ((S.slips || []).length ? '<button class="link" data-act="mehr-sub" data-v="slips">' + S.slips.length + ' gespeichert ' + icon('chevron-right') + '</button>' : '') + '</div>' +
    '<p class="muted">Foto oder PDF vom neuen Lohnzettel – die App liest Stunden, Brutto, Netto und Sätze aus, vergleicht mit deinen Schichten und meldet Änderungen.</p>' +
    '<div class="pair-btns"><label class="btn small">' + icon('camera') + 'Foto<input type="file" accept="image/*" capture="environment" data-slip hidden></label><label class="btn small">' + icon('file-up') + 'Datei / PDF<input type="file" accept="image/*,application/pdf" multiple data-slip hidden></label></div>' +
    (ready ? '' : '<p class="tiny">Zum Auslesen braucht die App deine Weiterleitung mit Claude-Schlüssel (Mehr → Bank, Schritt „ANTHROPIC_API_KEY“). Ohne sie kannst du die Werte unter „Stunden-Check“ von Hand eintragen.</p>'));
}

async function handleSlipFiles(files) {
  if (!files.length) return;
  if (!S.settings.bank.relay) { toast('Erst die Weiterleitung einrichten (Mehr → Bank)'); return; }
  openSheet('Lohnzettel wird gelesen', '<div class="loading">' + icon('loader') + '<p>Claude liest den Lohnzettel … (ca. 10–30 Sek.)</p></div>');
  try {
    const payloads = [];
    for (const f of Array.from(files).slice(0, 4)) payloads.push(await fileToPayload(f));
    const r = await relay('/ai/slip', { files: payloads.map((p) => ({ type: p.type, data: p.data })) });
    if (!r.slip || !r.slip.abrechnungsmonat) throw new Error('Kein Lohnzettel erkannt');
    showSlipResult(analyzeSlip(r.slip), payloads.map((p) => p.preview).filter(Boolean), r.usd);
  } catch (e) {
    closeSheet();
    toast('Fehler: ' + e.message);
  }
}

function showSlipResult(an, previews, usd) {
  const s = an.slip;
  let h = '<div class="tx-top"><small>Abrechnung ' + monthName(s.abrechnungsmonat) + '</small><b class="pos">' + eur(n2(s.auszahlung)) + '</b><span>Auszahlung</span></div>';
  for (const o of Object.values(an.months).sort((a, b) => (a.m < b.m ? -1 : 1))) {
    h += row((o.main ? 'Arbeitsmonat ' : 'Korrektur ') + monthName(o.m), o.netto != null ? eur(o.netto) : '–', o.main ? nf2.format(o.hours) + ' Std.' + (o.sat ? ' · Sa ' + nf2.format(o.sat) + ' Std.' : '') + (o.days ? ' · ' + o.days + ' Zustell-Tage' : '') + ' · Brutto ' + eur(o.brutto) + (o.sonder ? ' · Sonderzahlung ' + eur(o.sonder) : '') : 'Nachberechnung');
  }
  for (const c of an.hoursCheck) {
    if (Math.abs(c.diff) >= 0.05) h += '<p class="note ' + (c.diff > 0 ? 'warn' : 'ok') + '">' + icon(c.diff > 0 ? 'triangle-alert' : 'info') + '<span>' + monthName(c.m) + ': ' + (c.diff > 0 ? 'Laut deinen Einträgen ' + nf2.format(c.diff) + ' Std. mehr als abgerechnet ≈ ' + eur(c.eur) + ' brutto. Sprich das mit deinen Zeiten aus der App an.' : 'Abgerechnet sind ' + nf2.format(-c.diff) + ' Std. mehr als in der App eingetragen – fehlt eine Schicht?') + '</span></p>';
    else h += '<p class="note ok">' + icon('check') + '<span>' + monthName(c.m) + ': Stunden stimmen mit deinen Einträgen überein.</span></p>';
  }
  if (an.changes.length) h += '<h3 class="mt">' + icon('sparkles') + 'Geändert – übernehmen?</h3>' + an.changes.map((c) => chk('c_' + c.key, true, esc(c.txt))).join('');
  for (const w of an.warn) h += '<p class="note warn">' + icon('triangle-alert') + '<span>' + esc(w) + '</span></p>';
  for (const t of an.info) h += '<p class="note">' + icon('info') + '<span>' + esc(t) + '</span></p>';
  if (an.news.length) h += '<p class="note">' + icon('plus-circle') + '<span>Neu auf dem Zettel: ' + esc(an.news.join(', ')) + '</span></p>';
  if (s.hinweise) h += '<p class="tiny">Hinweis vom Zettel: ' + esc(s.hinweise) + '</p>';
  h += '<p class="tiny">Ausgelesen von Claude' + (usd ? ' (Kosten ca. ' + nf2.format(usd * 100) + ' Cent)' : '') + '. Prüf die Zahlen kurz mit dem Zettel – du kannst sie danach unter „Stunden-Check“ ändern.</p>';
  h += '<div class="sh-actions"><button type="button" class="btn ghost" data-act="sheet-close">Verwerfen</button><button type="submit" class="btn primary">' + icon('check') + 'Speichern</button></div>';
  openSheet('Lohnzettel ' + s.abrechnungsmonat.slice(5) + '/' + s.abrechnungsmonat.slice(0, 4), '<form id="f-slipres">' + h + '</form>', {
    onSubmit: (fd) => {
      const acc = an.changes.filter((c) => fd['c_' + c.key]).map((c) => c.key);
      applySlip(an, acc, previews).then(() => { rerender(); toast('Lohnzettel gespeichert'); });
      return true;
    }
  });
}

MEHR_VIEWS.slips = function () {
  const list = (S.slips || []).slice().sort((a, b) => (a.abr < b.abr ? 1 : -1));
  let h = head('Lohnzettel', 'hochgeladen und ausgelesen') + slipUploadCard();
  if (!list.length) return h + card(empty('Noch keine Lohnzettel hochgeladen.', 'file-text'));
  let l = '';
  for (const x of list) l += '<button class="entry" data-act="slip-view" data-v="' + x.id + '"><span class="e-ic">' + icon('file-text') + '</span><span class="e-m"><b>Abrechnung ' + monthName(x.abr) + '</b><small>für ' + (x.months || []).map((m) => monthName(m, true)).join(', ') + (x.sonder ? ' · Sonderzahlung ' + eur(x.sonder) : '') + '</small></span><span class="e-r">' + eur(x.auszahlung) + '</span></button>';
  h += card(l, 'list');
  if (S.taxYTD) h += card(row('Lohnsteuer ' + S.taxYTD.year + ' bisher (Jahressumme)', eur(S.taxYTD.lst), 'laut Abrechnung ' + S.taxYTD.abr + ' – über die Steuererklärung meist zurückholbar'));
  return h;
};

async function openSlipView(id) {
  const x = (S.slips || []).find((s) => s.id === id);
  if (!x) return;
  const d = x.data || {};
  let h = '<div class="tx-top"><small>Abrechnung ' + monthName(x.abr) + '</small><b class="pos">' + eur(x.auszahlung) + '</b><span>Auszahlung</span></div>';
  h += (d.posten || []).map((p) => row(esc(p.name), eur(n2(p.betrag)), (p.monat ? monthName(p.monat, true) + ' · ' : '') + (p.anzahl != null ? nf2.format(p.anzahl) + ' × ' + (p.satz != null ? eur(p.satz) : '') : ''))).join('');
  h += (d.abzuege || []).map((a) => row(esc(a.name), '−' + eur(Math.abs(n2(a.betrag) || 0)), a.basis ? 'auf ' + eur(n2(a.basis)) : '')).join('');
  if ((x.notes || []).length) h += x.notes.map((t) => '<p class="note">' + icon('info') + '<span>' + esc(t) + '</span></p>').join('');
  h += '<div id="slip-img"></div><div class="sh-actions"><button type="button" class="btn ghost danger" data-act="slipdoc-del" data-v="' + x.id + '">' + icon('trash-2') + 'Löschen</button></div>';
  openSheet('Lohnzettel ' + x.abr.slice(5) + '/' + x.abr.slice(0, 4), h);
  if (x.img) {
    try { const imgs = await dbGet('img:' + x.id); if (imgs && $('#slip-img')) $('#slip-img').innerHTML = imgs.map((u) => '<img class="slip-img" src="' + u + '" alt="Lohnzettel">').join(''); } catch (e) { /* egal */ }
  }
}
