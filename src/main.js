/* =========================================================
   Start, Ereignisse, Service Worker
   ========================================================= */
const ACTIONS = {
  'tab': (v) => go(v),
  'period': (v) => { UI.period = v; rerender(); },
  'month': (v) => { UI.month = v; rerender(); },
  'gmonth': (v) => { UI.geldMonth = v; rerender(); },
  'geld-sub': (v) => { UI.tab = 'geld'; UI.sub.geld = v; render(); },
  'mehr-sub': (v) => { UI.tab = 'mehr'; UI.sub.mehr = v || null; render(); },
  'filter': (v) => { UI.filter = v; rerender(); },
  'sheet-close': () => closeSheet(),
  'shift-new': (v) => openShift(newShift(v)),
  'shift-edit': (v) => { const x = S.shifts.find((s) => s.id === v); if (x) openShift(Object.assign({}, x)); },
  'shift-job': (v) => {
    const f = $('#f-shift'); if (!f) return;
    const fd = formData(f); const x = shiftFromForm(fd); x.job = v;
    if (!fd.id) { const n = newShift(v, x.date); x.start = n.start; x.end = n.end; }
    $('#sheet .sh-body').innerHTML = shiftForm(Object.assign(x, { id: fd.id || '' }));
    $('#sheet h2').textContent = fd.id ? 'Schicht bearbeiten' : (v === 'dhl' ? 'DHL-Schicht' : 'Dressdreams');
    shiftPreview();
  },
  'shift-del': (v) => { if (!confirm('Schicht löschen?')) return; S.shifts = S.shifts.filter((s) => s.id !== v); save(); closeSheet(); rerender(); toast('Gelöscht'); },
  'stream-new': () => openStream(),
  'stream-edit': (v) => { const x = S.streams.find((s) => s.id === v); if (x) openStream(Object.assign({}, x)); },
  'stream-del': (v) => { if (!confirm('Livestream löschen?')) return; S.streams = S.streams.filter((s) => s.id !== v); save(); closeSheet(); rerender(); },
  'slip-edit': (v) => openSlip(v),
  'slip-del': (v) => { delete S.payslips[v]; save(); closeSheet(); rerender(); },
  'cash-new': () => openCash(),
  'cash-edit': (v) => { const c = S.cash.find((x) => x.id === v); if (c) openCash(Object.assign({}, c)); },
  'cash-del': (v) => { if (!confirm('Bargeld-Ausgabe löschen?')) return; const c = S.cash.find((x) => x.id === v); if (c && c.matched) unmatch(c.matched); S.cash = S.cash.filter((x) => x.id !== v); invalidate(); save(); closeSheet(); rerender(); },
  'tx': (v) => openTx(v),
  'slip-view': (v) => openSlipView(v),
  'slipdoc-del': (v) => {
    if (!confirm('Lohnzettel löschen? Die übernommenen Werte im Stunden-Check bleiben.')) return;
    S.slips = (S.slips || []).filter((x) => x.id !== v); dbSet('img:' + v, null).catch(() => {}); save(); closeSheet(); rerender();
  },
  'slip-alert': () => { const a = S.slipAlert; S.slipAlert = null; save(); UI.tab = 'mehr'; UI.sub.mehr = 'slips'; render(); if (a) toast('Änderungen siehe Lohnzettel'); },
  'kind-set': (v, el) => { const t = S.tx[v]; if (!t) return; S.manual[v] = Object.assign({}, S.manual[v], { kind: el.dataset.k }); invalidate(); if (el.dataset.k === 'vater') autoMatch(); save(); rerender(); toast(KINDS[el.dataset.k]); },
  'match-pick': (v) => openMatchPick(v),
  'match-none': (v) => { S.matches.push({ credit: v, debits: [], cash: [], none: true }); invalidate(); save(); rerender(); },
  'unmatch': (v) => { unmatch(v); rerender(); },
  'automatch': () => { const n = autoMatch(); rerender(); toast(n ? n + ' Erstattung' + (n > 1 ? 'en' : '') + ' zugeordnet' : 'Nichts Neues gefunden'); },
  'budgets': () => openBudgets(),
  'goal-edit': () => { UI.tab = 'mehr'; UI.sub.mehr = 'einst'; render(); },
  'sync': () => doSync(false),
  'sync-full': () => doSync(true),
  'q-st': (v, el) => { S.dhlq[v] = Object.assign({}, S.dhlq[v], { status: el.dataset.k }); save(); rerender(); },
  'q-note': (v) => {
    const q = DHL_Q.find((x) => x.id === v); const s = S.dhlq[v] || {};
    openSheet(q.t, '<form><p class="muted">' + esc(q.q) + '</p>' + field('Antwort / Notiz', '<textarea name="note" rows="5">' + esc(s.note || '') + '</textarea>') + '<div class="sh-actions"><button class="btn primary" type="submit">' + icon('check') + 'Speichern</button></div></form>', {
      onSubmit: (fd) => { S.dhlq[v] = Object.assign({}, s, { note: fd.note.trim(), status: fd.note.trim() ? (s.status === 'ok' ? 'ok' : 'asked') : (s.status || 'open') }); save(); return true; }
    });
  },
  'q-copy': () => {
    const t = DHL_Q.filter((q) => !(S.dhlq[q.id] && S.dhlq[q.id].status === 'ok')).map((q, i) => (i + 1) + '. ' + q.q).join('\n');
    copyText('Fragen an den Standortleiter:\n' + t);
  },
  'relay-copy': () => copyText(RELAY_CODE),
  'relay-test': async () => {
    saveRelayForm();
    try { const r = await relay('/ping', {}); toast(r.ok ? 'Weiterleitung v' + r.v + ' OK' + (r.v < RELAY_VERSION ? ' (neuer Code verfügbar)' : '') + ' · Bank: ' + (r.eb ? 'OK' : (r.ebErr || 'fehlt')) + ' · Lohnzettel: ' + (r.ai ? 'OK' : 'Schlüssel fehlt') : 'Antwort unklar'); } catch (e) { toast('Fehler: ' + e.message); }
  },
  'bank-connect': async () => {
    saveRelayForm();
    try {
      const st = await bankStart();
      rerender();
      const w = window.open(st.url, '_blank');
      if (!w) window.location.href = st.url;
    } catch (e) { toast('Fehler: ' + e.message); }
  },
  'bank-poll': () => pollBank(true),
  'bank-cancel': () => { S.settings.bank.state = ''; save(); rerender(); },
  'bank-off': () => {
    if (!confirm('Bankverbindung trennen? Die geladenen Umsätze bleiben gespeichert.')) return;
    Object.assign(S.settings.bank, { session: '', validUntil: '', accounts: [], state: '' }); save(); rerender();
  },
  'export': () => {
    const blob = new Blob([JSON.stringify(Object.assign({}, S, { _export: new Date().toISOString(), _app: 'finanzen' }))], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'finanzen-backup-' + today() + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
};

function saveRelayForm() {
  const f = $('#f-relay'); if (!f) return;
  const fd = formData(f);
  const b = S.settings.bank;
  b.relay = (fd.relay || '').trim().replace(/\/+$/, '');
  b.key = (fd.key || '').trim();
  if (fd.from) b.from = fd.from;
  save();
}

async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('Kopiert'); } catch (e) {
    const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('Kopiert'); } catch (e2) { toast('Kopieren ging nicht'); }
    ta.remove();
  }
}

async function doSync(full) {
  if (!S.settings.bank.session) { go('mehr', 'bank'); return; }
  toast('Lade Umsätze …');
  try {
    const r = await bankSync(full);
    rerender();
    toast(r.n ? r.n + ' neue Umsätze' : 'Alles aktuell');
  } catch (e) {
    toast('Fehler: ' + e.message);
  }
}

async function pollBank(manual) {
  if (!S.settings.bank.state) return;
  try {
    const r = await bankPoll();
    if (r) { toast('ING verbunden'); await bankSync(true).catch(() => {}); rerender(); }
    else if (manual) toast('Noch nicht bestätigt');
  } catch (e) { if (manual) toast('Fehler: ' + e.message); }
}

function onSubmitSettings(fd) {
  const s = S.settings;
  const n = (k, dflt) => { const v = num(fd[k]); return isNaN(v) ? dflt : v; };
  s.goal = n('goal', s.goal); s.savePct = clamp(n('savePct', s.savePct), 0, 100);
  s.dhl.rate = n('rate', s.dhl.rate); s.dhl.region = n('region', s.dhl.region);
  s.dhl.satPct = n('satPct', s.dhl.satPct); s.dhl.zustell = n('zustell', s.dhl.zustell);
  s.dhl.std = { start: fd.stdStart || s.dhl.std.start, end: fd.stdEnd || s.dhl.std.end };
  s.dhl.autoPause = !!fd.autoPause; s.dhl.payDelay = parseInt(fd.payDelay, 10) || 0;
  s.sv.ws = fd.svMode !== 'midi'; if (/^\d{4}-\d{2}$/.test(fd.wsFrom || '')) s.sv.wsFrom = fd.wsFrom; s.sv.kvZ = n('kvZ', s.sv.kvZ); s.sv.pvKl = !!fd.pvKl; s.sv.tax = !!fd.tax;
  s.dd.rate = n('ddRate', s.dd.rate); s.dd.pct = n('ddPct', s.dd.pct);
  s.father = String(fd.father || '').split(',').map((x) => x.trim()).filter(Boolean);
  s.self = String(fd.self || '').split(',').map((x) => x.trim()).filter(Boolean);
  invalidate(); autoMatch(); save();
  toast('Gespeichert');
}

function bindEvents() {
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab],[data-act]');
    if (!t) return;
    if (t.dataset.tab) { UI.tab = t.dataset.tab; if (t.dataset.tab === 'mehr') UI.sub.mehr = null; render(); return; }
    const fn = ACTIONS[t.dataset.act];
    if (fn) { e.preventDefault(); fn(t.dataset.v, t); }
  });
  document.addEventListener('submit', (e) => {
    const f = e.target;
    e.preventDefault();
    const fd = formData(f);
    if (f.id === 'f-set') { onSubmitSettings(fd); rerender(); return; }
    if (f.id === 'f-relay') { saveRelayForm(); toast('Gespeichert'); rerender(); return; }
    if (f.closest('#sheet') && sheetOnSubmit) {
      const ok = sheetOnSubmit(fd);
      if (ok !== false) { closeSheet(); rerender(); }
    }
  });
  document.addEventListener('change', (e) => {
    if (e.target.hasAttribute && e.target.hasAttribute('data-slip')) { const fs = Array.from(e.target.files || []); e.target.value = ''; handleSlipFiles(fs); return; }
    if (e.target.id === 'imp' && e.target.files[0]) {
      const r = new FileReader();
      r.onload = () => {
        try {
          const d = JSON.parse(r.result);
          if (!d || !d.settings || !Array.isArray(d.shifts)) throw new Error('Keine Finanzen-Sicherung');
          if (!confirm('Backup laden? Die aktuellen Daten werden ersetzt.')) return;
          delete d._export; delete d._app;
          S = normalizeState(d); invalidate(); save(); render(); toast('Backup geladen');
        } catch (err) { toast('Fehler: ' + err.message); }
      };
      r.readAsText(e.target.files[0]);
    }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#sheet').classList.contains('is-on')) closeSheet(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (S.settings.bank.state) pollBank(false);
    autoSync();
  });
}

function autoSync() {
  const b = S.settings.bank;
  if (!b.session || !navigator.onLine) return;
  const age = b.last ? Date.now() - new Date(b.last).getTime() : Infinity;
  if (age > 4 * 3600e3) bankSync(false).then((r) => { if (r && r.n) { rerender(); toast(r.n + ' neue Umsätze'); } }).catch(() => {});
}

function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) nw.postMessage('skipWaiting');
      });
    });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return; reloaded = true;
    try { sessionStorage.setItem('fin-updated', '1'); } catch (e) { /* egal */ }
    location.reload();
  });
}

async function init() {
  await loadState();
  bindEvents();
  render();
  registerSW();
  try { if (sessionStorage.getItem('fin-updated')) { sessionStorage.removeItem('fin-updated'); toast('Finanzen wurde auf Version ' + APP_VERSION + ' aktualisiert'); } } catch (e) { /* egal */ }
  if (S.settings.bank.state) pollBank(false);
  autoSync();
}

if (typeof document !== 'undefined' && !window.__NO_INIT__) init();
