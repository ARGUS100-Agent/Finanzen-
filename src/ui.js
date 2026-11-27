/* =========================================================
   Oberfläche: Tabs, Blatt (Sheet), Toast, Formular-Helfer
   ========================================================= */
const TABS = [
  { k: 'start', t: 'Start', ic: 'layout-dashboard' },
  { k: 'arbeit', t: 'Arbeit', ic: 'briefcase' },
  { k: 'geld', t: 'Ausgaben', ic: 'wallet' },
  { k: 'ziel', t: 'Ziel', ic: 'target' },
  { k: 'mehr', t: 'Mehr', ic: 'ellipsis' }
];
const UI = { tab: 'start', month: null, period: 'monat', sub: {}, geldMonth: null, filter: '' };

function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.from((r || document).querySelectorAll(s)); }

function renderTabs() {
  $('#tabbar').innerHTML = TABS.map((t) => '<button class="tab' + (UI.tab === t.k ? ' is-on' : '') + '" data-tab="' + t.k + '">' + icon(t.ic) + '<span>' + t.t + '</span></button>').join('');
}

const VIEWS = {};
function render() {
  renderTabs();
  const v = VIEWS[UI.tab] || VIEWS.start;
  const y = window.scrollY;
  $('#main').innerHTML = v();
  if (UI.keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
  UI.keepScroll = false;
}
function rerender() { UI.keepScroll = true; render(); }
function go(tab, sub) { UI.tab = tab; if (sub !== undefined) UI.sub[tab] = sub; render(); }

/* ---------- Toast ---------- */
let toastT = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('is-on');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('is-on'), 2600);
}

/* ---------- Blatt (Bottom Sheet) ---------- */
let sheetOnSubmit = null;
function openSheet(title, body, opts) {
  opts = opts || {};
  const el = $('#sheet');
  el.innerHTML = '<div class="sh-back" data-act="sheet-close"></div><div class="sh-card" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
    '<div class="sh-head"><h2>' + esc(title) + '</h2><button class="icon-btn" data-act="sheet-close" aria-label="Schließen">' + icon('x') + '</button></div>' +
    '<div class="sh-body">' + body + '</div></div>';
  el.classList.add('is-on');
  document.documentElement.classList.add('noscroll');
  sheetOnSubmit = opts.onSubmit || null;
  if (opts.onOpen) opts.onOpen(el.querySelector('.sh-card'));
  const f = el.querySelector('[autofocus]');
  if (f && !('ontouchstart' in window)) f.focus();
}
function closeSheet() {
  const el = $('#sheet');
  el.classList.remove('is-on');
  el.innerHTML = '';
  document.documentElement.classList.remove('noscroll');
  sheetOnSubmit = null;
}
function formData(root) {
  const o = {};
  for (const el of $$('[name]', root)) {
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = el.value;
  }
  return o;
}

/* ---------- Bausteine ---------- */
function card(inner, cls) { return '<section class="card' + (cls ? ' ' + cls : '') + '">' + inner + '</section>'; }
function head(title, sub, right) {
  return '<header class="page-head"><div><p class="eyebrow">' + (sub || '') + '</p><h1>' + title + '</h1></div>' + (right || '') + '</header>';
}
function bar(p, cls, marker) {
  const w = clamp(p, 0, 1) * 100;
  return '<div class="bar ' + (cls || '') + '"><i style="width:' + w.toFixed(1) + '%"></i>' + (marker != null ? '<b style="left:' + (clamp(marker, 0, 1) * 100).toFixed(1) + '%"></b>' : '') + '</div>';
}
function seg(name, opts, cur) {
  return '<div class="seg" role="tablist">' + opts.map(([k, t]) => '<button role="tab" class="' + (k === cur ? 'is-on' : '') + '" data-act="' + name + '" data-v="' + k + '">' + t + '</button>').join('') + '</div>';
}
function monthNav(cur, act) {
  return '<div class="mnav"><button class="icon-btn" data-act="' + act + '" data-v="' + addMonths(cur, -1) + '" aria-label="Vormonat">' + icon('chevron-left') + '</button><b>' + monthName(cur) + '</b><button class="icon-btn" data-act="' + act + '" data-v="' + addMonths(cur, 1) + '" aria-label="Nächster Monat">' + icon('chevron-right') + '</button></div>';
}
function row(left, right, sub, attrs) {
  return '<div class="row"' + (attrs || '') + '><div class="row-l">' + left + (sub ? '<small>' + sub + '</small>' : '') + '</div><div class="row-r">' + right + '</div></div>';
}
function field(label, input, hint) { return '<label class="fld"><span>' + label + '</span>' + input + (hint ? '<small>' + hint + '</small>' : '') + '</label>'; }
function inp(name, val, type, extra) { return '<input name="' + name + '" type="' + (type || 'text') + '" value="' + esc(val == null ? '' : val) + '"' + (extra || '') + '>'; }
function moneyInp(name, val, extra) { return '<input name="' + name + '" inputmode="decimal" value="' + (val == null || val === '' ? '' : esc(String(val).replace('.', ','))) + '"' + (extra || '') + '>'; }
function sel(name, opts, cur) { return '<select name="' + name + '">' + opts.map((o) => { const [k, t] = Array.isArray(o) ? o : [o, o]; return '<option value="' + esc(k) + '"' + (k === cur ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('') + '</select>'; }
function chk(name, on, label) { return '<label class="chk"><input type="checkbox" name="' + name + '"' + (on ? ' checked' : '') + '><span>' + label + '</span></label>'; }
function stat(label, val, cls) { return '<div class="stat ' + (cls || '') + '"><small>' + label + '</small><b>' + val + '</b></div>'; }
function empty(t, ic) { return '<div class="empty">' + icon(ic || 'inbox') + '<p>' + t + '</p></div>'; }
