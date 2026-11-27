/* Finanzen – Weiterleitung (Cloudflare Worker), Version 2
 *
 * 1) Reicht Kontoumsätze der ING über Enable Banking (PSD2, nur Lesen) an die Finanzen-App durch.
 *    Speichert keine Umsätze. Nur die Sitzungs-ID nach der Bank-Bestätigung liegt kurz (1 Std.) im KV.
 * 2) Liest Lohnzettel (Foto/PDF) mit Claude aus (/ai/slip). Das Bild wird nicht gespeichert.
 *
 * Geheimnisse (Einstellungen → Variablen und Geheimnisse):
 *   EB_APP_ID  Application-ID aus dem Enable-Banking-Control-Panel
 *   EB_KEY     privater Schlüssel (.pem, kompletter Inhalt)
 *   APP_KEY    eigenes Passwort; die App schickt es bei jeder Anfrage mit
 *   ANTHROPIC_API_KEY  (optional) für das Auslesen von Lohnzetteln
 *   AI_BUDGET_USD      (optional) Monatsbudget für Claude, Standard 1
 * Bindung: KV-Namespace mit dem Variablennamen BANK
 * Redirect-URL in Enable Banking: <Adresse dieses Workers>/cb
 */
const VERSION = 2;
const AI_URL = 'https://api.anthropic.com/v1/messages';
const AI_MODEL = 'claude-sonnet-5-5';
const AI_PRICE = [2, 10]; // $ je Million Token (Eingabe, Ausgabe)
const API = 'https://api.enablebanking.com';
const ORIGINS = ['https://argus100-agent.github.io'];

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get('origin') || '';
    const cors = {
      'access-control-allow-origin': ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ? origin : ORIGINS[0],
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'content-type, x-app-key',
      'access-control-max-age': '86400',
      'vary': 'origin'
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (url.pathname === '/' && req.method === 'GET') {
      return new Response('Finanzen-Bank-Weiterleitung läuft (v' + VERSION + ')' + (env.EB_APP_ID && env.EB_KEY ? '' : ' · EB_APP_ID/EB_KEY fehlen') + (env.BANK ? '' : ' · KV-Bindung BANK fehlt'), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    if (url.pathname === '/cb' && req.method === 'GET') return callback(url, env);

    const json = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: Object.assign({ 'content-type': 'application/json' }, cors) });
    if (req.method !== 'POST') return json({ error: 'Nicht gefunden' }, 404);
    if (env.APP_KEY && req.headers.get('x-app-key') !== env.APP_KEY) return json({ error: 'Falscher App-Schlüssel' }, 401);
    let body = {};
    try { body = await req.json(); } catch (e) { body = {}; }
    try {
      switch (url.pathname) {
        case '/ping': {
          let eb = false, ebErr = '';
          if (env.EB_APP_ID && env.EB_KEY) {
            try { const r = await eb_('GET', '/application', null, env); eb = !!r; } catch (e) { ebErr = e.message; }
          } else ebErr = 'EB_APP_ID/EB_KEY fehlen';
          return json({ ok: true, v: VERSION, eb, ebErr, kv: !!env.BANK, ai: !!env.ANTHROPIC_API_KEY });
        }
        case '/start': {
          if (!env.BANK) return json({ error: 'KV-Bindung BANK fehlt' }, 500);
          const name = body.bank || 'ING', country = body.country || 'DE';
          let maxSec = 180 * 86400;
          try {
            const list = await eb_('GET', '/aspsps?country=' + country + '&psu_type=personal', null, env);
            const a = (list.aspsps || []).find((x) => x.name === name) || (list.aspsps || []).find((x) => String(x.name).toUpperCase().startsWith(name.toUpperCase()));
            if (a && a.maximum_consent_validity) maxSec = Math.min(maxSec, a.maximum_consent_validity);
            if (a) body.bankName = a.name;
          } catch (e) { /* Standardwerte */ }
          const validUntil = new Date(Date.now() + (maxSec - 3600) * 1000).toISOString();
          const state = crypto.randomUUID();
          const r = await eb_('POST', '/auth', {
            access: { valid_until: validUntil },
            aspsp: { name: body.bankName || name, country },
            state,
            redirect_url: url.origin + '/cb',
            psu_type: 'personal'
          }, env);
          await env.BANK.put('st:' + state, JSON.stringify({ t: Date.now() }), { expirationTtl: 3600 });
          return json({ url: r.url, state, validUntil });
        }
        case '/result': {
          if (!env.BANK || !body.state) return json({ error: 'state fehlt' }, 400);
          const v = await env.BANK.get('ses:' + body.state);
          if (!v) return json({ pending: true });
          await env.BANK.delete('ses:' + body.state);
          return json(JSON.parse(v));
        }
        case '/tx': {
          if (!body.account) return json({ error: 'Konto fehlt' }, 400);
          const all = [];
          let key = '';
          for (let i = 0; i < 30; i++) {
            const q = new URLSearchParams();
            if (body.from) q.set('date_from', body.from);
            if (key) q.set('continuation_key', key);
            const r = await eb_('GET', '/accounts/' + encodeURIComponent(body.account) + '/transactions?' + q.toString(), null, env);
            for (const t of r.transactions || []) all.push(t);
            key = r.continuation_key || '';
            if (!key) break;
          }
          return json({ transactions: all });
        }
        case '/bal': {
          if (!body.account) return json({ error: 'Konto fehlt' }, 400);
          const r = await eb_('GET', '/accounts/' + encodeURIComponent(body.account) + '/balances', null, env);
          return json({ balances: r.balances || [] });
        }
        case '/ai/slip': {
          if (!env.ANTHROPIC_API_KEY) return json({ error: 'Geheimnis ANTHROPIC_API_KEY im Worker fehlt' }, 501);
          if (!env.BANK) return json({ error: 'KV-Bindung BANK fehlt' }, 500);
          const r = await readSlip(env, body);
          return json(r, r.error ? 502 : 200);
        }
        default:
          return json({ error: 'Nicht gefunden' }, 404);
      }
    } catch (e) {
      return json({ error: e.message || String(e) }, 502);
    }
  }
};

/* Rückkehr von der Bank: Code gegen Sitzung tauschen, Ergebnis kurz für die App ablegen */
async function callback(url, env) {
  const page = (title, text) => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title + '</title><body style="font:17px -apple-system,system-ui,sans-serif;background:#0B1210;color:#E9F1EC;padding:40px 24px;text-align:center"><h1 style="font-size:24px">' + title + '</h1><p>' + text + '</p></body>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
  const code = url.searchParams.get('code'), state = url.searchParams.get('state');
  if (url.searchParams.get('error')) return page('Abgebrochen', 'Die Bank hat die Freigabe nicht erteilt (' + esc(url.searchParams.get('error_description') || url.searchParams.get('error')) + '). Du kannst es in der App erneut versuchen.');
  if (!code || !state || !env.BANK) return page('Fehler', 'Es fehlt ein Teil der Antwort. Bitte in der App erneut verbinden.');
  const known = await env.BANK.get('st:' + state);
  if (!known) return page('Abgelaufen', 'Diese Anmeldung ist abgelaufen. Bitte in der App erneut „Mit ING verbinden“ tippen.');
  try {
    const s = await eb_('POST', '/sessions', { code }, env);
    const out = {
      session_id: s.session_id,
      valid_until: s.access && s.access.valid_until,
      accounts: (s.accounts || []).map((a) => ({ uid: a.uid, iban: a.account_id && a.account_id.iban, name: a.name || a.product || '', product: a.product || '', currency: a.currency || 'EUR' }))
    };
    await env.BANK.put('ses:' + state, JSON.stringify(out), { expirationTtl: 3600 });
    await env.BANK.delete('st:' + state);
    return page('ING verbunden ✓', 'Du kannst dieses Fenster schließen und zur Finanzen-App zurückwechseln. Die Umsätze werden dort geladen.');
  } catch (e) {
    return page('Fehler', esc(e.message));
  }
}

/* ---------- Lohnzettel mit Claude auslesen ---------- */
const SLIP_PROMPT = `Du liest eine deutsche Entgeltabrechnung (Lohnzettel) und gibst NUR ein JSON-Objekt zurück, ohne Text davor oder danach.
Lies Zahlen exakt ab (Komma = Dezimaltrennzeichen, Minus hinten = Abzug). Unlesbares = null. Nichts erfinden.
Schema:
{
 "abrechnungsmonat": "YYYY-MM",            // Monat im Kopf („Entgeltabrechnung Monat MM/YYYY“)
 "arbeitgeber": "…",
 "steuerklasse": "1", "kinderfreibetraege": "0,0", "sv_schluessel": "3111", "krankenkasse_kuerzel": null,
 "entgeltgruppe": "3", "stufe": "0", "stundenentgelt": 17.20, "waz": null,  // „EGr/GrStufe“, „Std.-Entg“, „WAZ“
 "steuer_sv_tage": "30/20",
 "posten": [ { "monat": "YYYY-MM", "name": "Monatsgrundentgelt", "eigenschaften": "LSG", "anzahl": 60.00, "satz": 17.20, "betrag": 1032.00 } ],
   // alle Bezüge (auch Zulagen, Zuschläge, Einmalzahlungen wie 13. Monatsentgelt, Urlaubsgeld) mit dem Monat, zu dem sie gehören („Nachberechnung für Monat MM/YYYY“ bzw. laufender Monat)
 "abzuege": [ { "monat": "YYYY-MM", "name": "Krankenversicherung", "basis": 800.00, "betrag": 69.16 } ],  // Beträge positiv
 "gesamtbrutto": { "YYYY-MM": 1100.00 },
 "nettoentgelt": { "YYYY-MM": 950.00 },
 "auszahlung": 950.00,
 "jahressummen": { "steuerbrutto": null, "lohnsteuer": null, "krankenversicherung": null, "rentenversicherung": null, "arbeitslosenversicherung": null, "pflegeversicherung": null },
 "hinweise": "kurze Auffälligkeiten oder wichtige Texte auf dem Zettel, sonst leer"
}
Lass Name, Adresse, IBAN, Steuer-ID, Personal- und RV-Nummer weg.`;

async function readSlip(env, body) {
  const month = new Date().toISOString().slice(0, 7);
  const budget = Number(env.AI_BUDGET_USD) || 1;
  const use = JSON.parse((await env.BANK.get('ai')) || '{}');
  const usd = use.m === month ? use.usd || 0 : 0;
  if (usd >= budget) return { error: 'Monatsbudget von ' + budget + ' $ für Claude erreicht' };
  const files = Array.isArray(body.files) ? body.files.slice(0, 4) : [];
  if (!files.length) return { error: 'Kein Bild' };
  const content = files.map((f) => f.type === 'application/pdf'
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: f.data } }
    : { type: 'image', source: { type: 'base64', media_type: f.type || 'image/jpeg', data: f.data } });
  content.push({ type: 'text', text: 'Lies diese Entgeltabrechnung' + (files.length > 1 ? ' (mehrere Seiten)' : '') + ' aus.' });
  const res = await fetch(AI_URL, {
    method: 'POST',
    headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: AI_MODEL, max_tokens: 8000, output_config: { effort: 'low' }, system: SLIP_PROMPT, messages: [{ role: 'user', content }] })
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) return { error: 'Claude: ' + ((j.error && j.error.message) || 'HTTP ' + res.status) };
  const u = j.usage || {};
  const cost = ((u.input_tokens || 0) * AI_PRICE[0] + (u.output_tokens || 0) * AI_PRICE[1]) / 1e6;
  await env.BANK.put('ai', JSON.stringify({ m: month, usd: usd + cost, n: (use.m === month ? use.n || 0 : 0) + 1 }));
  if (j.stop_reason === 'max_tokens') return { error: 'Antwort abgeschnitten – bitte nochmal' };
  const text = (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return { error: 'Keine lesbare Antwort' };
  try { return { slip: JSON.parse(m[0]), usd: Math.round(cost * 10000) / 10000, month_usd: Math.round((usd + cost) * 10000) / 10000 }; } catch (e) { return { error: 'Antwort war kein gültiges JSON' }; }
}

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

/* ---------- Enable Banking API mit JWT (RS256) ---------- */
let keyCache = null, keyPem = '';
async function eb_(method, path, body, env) {
  const jwt = await makeJwt(env);
  const res = await fetch(API + path, {
    method,
    headers: Object.assign({ authorization: 'Bearer ' + jwt }, body ? { 'content-type': 'application/json' } : {}),
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch (e) { data = null; }
  if (!res.ok) throw new Error('Enable Banking ' + res.status + ': ' + ((data && (data.message || data.detail || data.error)) || text.slice(0, 200)));
  return data || {};
}

async function makeJwt(env) {
  if (!env.EB_APP_ID || !env.EB_KEY) throw new Error('EB_APP_ID/EB_KEY fehlen');
  if (!keyCache || keyPem !== env.EB_KEY) { keyCache = await importKey(env.EB_KEY); keyPem = env.EB_KEY; }
  const now = Math.floor(Date.now() / 1000);
  const enc = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const data = enc({ typ: 'JWT', alg: 'RS256', kid: env.EB_APP_ID }) + '.' + enc({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat: now, exp: now + 3600 });
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keyCache, new TextEncoder().encode(data));
  return data + '.' + b64url(new Uint8Array(sig));
}

function b64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function importKey(pem) {
  const isPkcs1 = /BEGIN RSA PRIVATE KEY/.test(pem);
  const b64 = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  let der = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  if (isPkcs1) der = pkcs1to8(der);
  return crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
}

/* PKCS#1 (BEGIN RSA PRIVATE KEY) in PKCS#8 einpacken */
function pkcs1to8(pk1) {
  const len = (n) => (n < 128 ? [n] : n < 256 ? [0x81, n] : n < 65536 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255]);
  const algo = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const oct = [0x04].concat(len(pk1.length));
  const inner = [0x02, 0x01, 0x00].concat(algo, oct);
  const total = inner.length + pk1.length;
  const out = new Uint8Array(1 + len(total).length + total);
  out.set([0x30].concat(len(total)), 0);
  let o = 1 + len(total).length;
  out.set(inner, o); o += inner.length;
  out.set(pk1, o);
  return out;
}
