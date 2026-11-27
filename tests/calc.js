/* Rechen-Tests ohne Browser: node tests/calc.js
   Prüft die Lohnrechnung (Midijob-Formel, Pause, Zuschläge, Erstattungen) mit ausgedachten Werten */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const ctx = { console, Intl, Date, Math, JSON, ICONS: {}, window: { __NO_INIT__: true }, localStorage: null, indexedDB: null, navigator: {}, setTimeout: () => 0, clearTimeout: () => {} };
vm.createContext(ctx);
const code = ['core.js', 'calc.js', 'bank.js', 'dhl.js'].map(src).join('\n') + '\nS = freshState(); this.S = S;';
vm.runInContext(code, ctx);
const g = (expr) => vm.runInContext(expr, ctx);

let ok = 0, fail = 0;
function eq(name, a, b, tol) {
  const pass = typeof b === 'number' ? Math.abs(a - b) <= (tol == null ? 0.005 : tol) : JSON.stringify(a) === JSON.stringify(b);
  if (pass) ok++; else { fail++; console.log('FEHLER', name, '→', a, 'erwartet', b); }
}

// Midijob-Netto gegen Abrechnungen
eq('Netto 1.200', g('dhlNet(1200).net'), 1020.13);
eq('KV 1.200', g('dhlNet(1200).kv'), 73.89);
eq('RV 1.200', g('dhlNet(1200).rv'), 79.49);
eq('AV 1.200', g('dhlNet(1200).av'), 11.11);
eq('PV 1.200', g('dhlNet(1200).pv'), 15.38);
eq('Basis 1.200', g('dhlNet(1200).base'), 854.69);
eq('Netto 450 (unter 603)', g('dhlNet(450).net'), 450);
eq('Lohnsteuer bei 1.200', g('dhlNet(1200).lst'), 0);
eq('Lohnsteuer bei 2.500 > 0', g('dhlNet(2500).lst') > 0, true);
eq('ESt 2026 Grundfreibetrag', g('est2026(12348)'), 0);
eq('ESt 2026 20.000', g('est2026(20000)'), 1570);



// Pause nach ArbZG
eq('Pause 6:00', g('autoPause(360)'), 0);
eq('Pause 9:00 anwesend', g('autoPause(540)'), 30);
eq('Pause 9:30 anwesend', g('autoPause(570)'), 30);
eq('Pause 9:45 anwesend', g('autoPause(585)'), 45);
eq('Pause 6:10 anwesend', g('autoPause(370)'), 15);

// Schicht: Mo 07:00–16:00 → 8,5 Std.
let c = g("shiftCalc({job:'dhl', date:'2026-11-23', start:'07:00', end:'16:00'})");
eq('Schicht Std.', c.h, 8.5);
eq('Schicht Brutto', c.brutto, r(8.5 * 18.30 + 1.02));
// Samstag 09:00–18:00: 13–18 = 5 Std. anwesend, ×(8,5/9)
c = g("shiftCalc({job:'dhl', date:'2026-11-28', start:'09:00', end:'18:00'})");
eq('Samstag-Std.', c.satH, 5 * 8.5 / 9, 0.001);
eq('Samstagszuschlag', c.sat, r(5 * 8.5 / 9 * 1.72));
// Dressdreams 5 Std. = 75 €
c = g("shiftCalc({job:'dd', date:'2026-11-27', start:'10:00', end:'15:00'})");
eq('Dressdreams 5 Std.', c.brutto, 75);
// Stream 7.000 € × 2 %
g("S.streams.push({id:'s1', date:'2026-11-20', umsatz:7000, pct:2})");
eq('Stream-Provision', g("incomeEntries('2026-11-01','2026-11-30').find(e=>e.job==='stream').amount"), 140);

// Erstattung: Vater überweist Einkauf + Tanken
g(`S.settings.father = ['Max Muster'];
S.tx = {
  a: {id:'a', acc:'x', date:'2026-11-10', amt:-32.10, name:'REWE Markt', text:'', status:'BOOK'},
  b: {id:'b', acc:'x', date:'2026-11-12', amt:-60.00, name:'ARAL Station', text:'', status:'BOOK'},
  c: {id:'c', acc:'x', date:'2026-11-13', amt:-9.99, name:'Netflix', text:'', status:'BOOK'},
  d: {id:'d', acc:'x', date:'2026-11-14', amt:92.10, name:'Max Muster', text:'Einkauf + Tanken', status:'BOOK'},
  e: {id:'e', acc:'x', date:'2026-11-05', amt:1020.13, name:'Deutsche Post AG', text:'Bezuege', status:'BOOK'},
  f: {id:'f', acc:'x', date:'2026-11-15', amt:50.00, name:'Max Muster', text:'', status:'BOOK'}
}; invalidate();`);
eq('Auto-Abgleich', g('autoMatch()'), 1);
eq('REWE erstattet', g("bankTxList().find(t=>t.id==='a').kind"), 'erstattet');
eq('ARAL erstattet', g("bankTxList().find(t=>t.id==='b').kind"), 'erstattet');
eq('Netflix bleibt Ausgabe', g("bankTxList().find(t=>t.id==='c').kind"), 'ausgabe');
eq('Ausgaben nur Netflix', g("summarize('2026-11-01','2026-11-30').spent"), 9.99);
eq('Offene Vater-Überweisung zählt nicht', g("summarize('2026-11-01','2026-11-30').income"), 140);
eq('DHL-Gehalt → Oktober', g("bankTxList().find(t=>t.id==='e').workMonth"), '2026-10');
eq('Oktober-Einkommen aus Bank', g("summarize('2026-10-01','2026-10-31').income"), 1020.13);

// Echtes Netto korrigiert Schätzung
g(`S.shifts.push({id:'x1', job:'dhl', date:'2026-10-05', start:'07:00', end:'16:00', pause:null});
S.shifts.push({id:'x2', job:'dhl', date:'2026-10-09', start:'07:00', end:'16:00', pause:null}); invalidate();`);
eq('Oktober mit Schichten = Bankbetrag', g("summarize('2026-10-01','2026-10-31').income"), 1020.13, 0.02);
eq('Oktober Faktor angewendet', g("dhlMonth('2026-10').act.src"), 'Bank');

// Ziel
g("S.settings.goal = 2000");
eq('Ziel-Status vorhanden', typeof g("goalStatus('2026-11').state"), 'string');
eq('Grenz-Netto einer Schicht > 0', g('marginalNet(800, 156.57)') > 100, true);

function r(x) { return Math.round(x * 100) / 100; }
console.log(fail ? `${ok} OK, ${fail} FEHLER` : `Alle ${ok} Prüfungen OK`);
process.exit(fail ? 1 : 0);
