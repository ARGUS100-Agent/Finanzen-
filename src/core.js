/* =========================================================
   Kern: Zustand, Speicher (IndexedDB), Hilfsfunktionen
   Alle persönlichen Daten bleiben lokal auf dem Gerät.
   ========================================================= */
const APP_VERSION = '1.2.0';
const RELAY_CODE = '__RELAY_CODE__';
const RELAY_VERSION = 2;

/* Standardwerte (aus den Entgeltabrechnungen und dem Tarifvertrag Deutsche Post, Stand 2026) */
const DEFAULTS = {
  goal: 2000,
  dhl: {
    rate: 17.20,       // Monatsgrundentgelt je Stunde (EGr 3, Stufe 0, ab 01.04.2026)
    region: 1.10,      // Regionalzulage je Stunde
    satPct: 10,        // Samstagszuschlag (nur 13–20 Uhr), % vom Stundenlohn
    satFrom: '13:00', satTo: '20:00',
    nightPct: 25,      // Nachtarbeit 20–6 Uhr
    zustell: 1.02,     // Entschädigung Zustelldienst je Tag im Außendienst
    autoPause: true,   // Pause nach § 4 ArbZG automatisch abziehen
    payDelay: 1,       // Gehalt kommt einen Monat später
    std: { start: '07:00', end: '16:00' } // typische Schicht (für „Wie viele Schichten fehlen?“)
  },
  sv: {                // Arbeitnehmer-Anteile in % (2026)
    g: 603, o: 2000,   // Übergangsbereich (Midijob) 603,01–2.000 €
    kv: 7.3, kvZ: 1.345, rv: 9.3, av: 1.3, pv: 1.8, pvKl: false, tax: true,
    ws: true,          // Werkstudent: nur Rentenversicherung (keine KV/PV/AV)
    wsFrom: '2026-04'  // ab diesem Arbeitsmonat als Werkstudent rechnen (DHL hat ab 01.04.2026 umgeschlüsselt)
  },
  dd: { rate: 15, pct: 2 },
  savePct: 20,
  budgets: {},
  father: [],          // Namen, unter denen Erstattungen vom Vater kommen
  self: [],            // eigene Namen (Umbuchungen zwischen eigenen Konten)
  bank: { relay: '', key: '', session: '', validUntil: '', accounts: [], last: '', state: '', from: '' },
  cats: {}             // eigene Einstellungen je Kategorie (count: zählt als Ausgabe)
};

let S = null; // Zustand

function freshState() {
  return {
    v: 1,
    settings: JSON.parse(JSON.stringify(DEFAULTS)),
    shifts: [],    // {id, job:'dhl'|'dd', date, start, end, pause:null|min, zust, slip:null|Std laut Zettel, plan, note}
    streams: [],   // {id, date, umsatz, pct, note}
    cash: [],      // {id, date, amount, cat, note}  Bargeld-Ausgaben
    extra: [],     // {id, date, amount, label}      sonstiges Einkommen von Hand
    tx: {},        // Bank-Umsätze nach id
    rules: {},     // je Gegenseite: {cat, kind}
    manual: {},    // je Umsatz: {cat, kind, month}
    matches: [],   // Erstattungen: {credit, debits:[], auto}
    payslips: {},  // je Arbeitsmonat 'YYYY-MM': {hours, sat, days, brutto, netto, sonder, note}
    dhlq: {},      // Fragen an den Standortleiter: {status, note}
    meta: { created: Date.now() }
  };
}

function mergeDefaults(dst, src) {
  for (const k of Object.keys(src)) {
    if (dst[k] === undefined) dst[k] = JSON.parse(JSON.stringify(src[k]));
    else if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && dst[k] && typeof dst[k] === 'object') mergeDefaults(dst[k], src[k]);
  }
  return dst;
}

function normalizeState(st) {
  const f = freshState();
  for (const k of Object.keys(f)) if (st[k] === undefined) st[k] = f[k];
  mergeDefaults(st.settings, DEFAULTS);
  return st;
}

/* ---------- IndexedDB (ein Datensatz mit dem ganzen Zustand) ---------- */
const DB_NAME = 'finanzen', DB_STORE = 'kv';
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(DB_STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function dbGet(key) {
  const db = await idb();
  return new Promise((res, rej) => {
    const t = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).get(key);
    t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error);
  });
}
async function dbSet(key, val) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(val, key);
    tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
  });
}
async function loadState() {
  let st = null;
  try { st = await dbGet('state'); } catch (e) { st = null; }
  if (!st) { try { st = JSON.parse(localStorage.getItem('finanzen-state') || 'null'); } catch (e) { st = null; } }
  S = normalizeState(st || freshState());
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* egal */ }
}
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    dbSet('state', S).catch(() => { try { localStorage.setItem('finanzen-state', JSON.stringify(S)); } catch (e) { /* voll */ } });
  }, 150);
}

/* ---------- Datum ---------- */
const pad = (n) => String(n).padStart(2, '0');
function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function today() { return ymd(new Date()); }
function parseD(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); }
function addDays(s, n) { const d = parseD(s); d.setDate(d.getDate() + n); return ymd(d); }
function monthOf(s) { return s.slice(0, 7); }
function addMonths(m, n) { let [y, mo] = m.split('-').map(Number); mo += n; while (mo > 12) { mo -= 12; y++; } while (mo < 1) { mo += 12; y--; } return y + '-' + pad(mo); }
function daysInMonth(m) { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); }
function monthStart(m) { return m + '-01'; }
function monthEnd(m) { return m + '-' + pad(daysInMonth(m)); }
function weekday(s) { return parseD(s).getDay(); } // 0 = So, 6 = Sa
function weekStart(s) { const wd = (weekday(s) + 6) % 7; return addDays(s, -wd); } // Montag
function daysBetween(a, b) { return Math.round((parseD(b) - parseD(a)) / 864e5); }
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WD_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MONTHS_S = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
function monthName(m, short) { const [y, mo] = m.split('-').map(Number); return (short ? MONTHS_S : MONTHS)[mo - 1] + (short ? '' : ' ' + y); }
function dLabel(s) { const d = parseD(s); return WD[d.getDay()] + ', ' + d.getDate() + '. ' + MONTHS_S[d.getMonth()]; }
function mins(t) { const [h, m] = String(t || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); }
function hhmm(m) { m = Math.round(m); return Math.floor(m / 60) + ':' + pad(m % 60); }

/* ---------- Zahlen ---------- */
const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
const nfE = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
function eur(x, dec) { if (x == null || isNaN(x)) return '–'; return (dec === 0 ? nf0.format(Math.round(x)) : nfE.format(x)) + ' €'; }
function eurS(x) { return (x > 0 ? '+' : x < 0 ? '−' : '') + eur(Math.abs(x)); }
function hrs(h) { return nf2.format(Math.round(h * 100) / 100) + ' Std.'; }
function num(v) { if (typeof v === 'number') return v; const s = String(v || '').trim().replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'); const n = parseFloat(s); return isNaN(n) ? NaN : n; }

let _id = 0;
function uid() { return Date.now().toString(36) + (++_id).toString(36) + Math.random().toString(36).slice(2, 6); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function icon(n, cls) { return '<span class="ic' + (cls ? ' ' + cls : '') + '" aria-hidden="true">' + (ICONS[n] || '') + '</span>'; }
function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
function sum(arr, f) { let s = 0; for (const x of arr) s += f ? f(x) : x; return s; }
