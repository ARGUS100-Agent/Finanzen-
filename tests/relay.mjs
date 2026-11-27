/* Test der Bank-Weiterleitung ohne Netz: node tests/relay.mjs (Enable Banking wird simuliert) */
import { generateKeyPairSync, createVerify } from 'node:crypto';
import fs from 'node:fs';
const code = fs.readFileSync(new URL('../relay/bank-relay.js', import.meta.url), 'utf8');
fs.writeFileSync('/tmp/relay-test.mjs', code);
const mod = (await import('/tmp/relay-test.mjs')).default;
let ok = 0, fail = 0;
const check = (n, c) => { if (c) ok++; else { fail++; console.log('FEHLER', n); } };

for (const fmt of ['pkcs8', 'pkcs1']) {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: fmt, format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const kv = new Map();
  const env = { EB_APP_ID: 'app-123', EB_KEY: privateKey, APP_KEY: 'geheim', BANK: { get: async (k) => kv.get(k) || null, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); } } };
  const calls = [];
  globalThis.fetch = async (url, opt) => {
    if (String(url).includes('anthropic')) return globalThis.__ai(url, opt);
    const auth = opt.headers.authorization.slice(7);
    const [h, p, s] = auth.split('.');
    const v = createVerify('RSA-SHA256'); v.update(h + '.' + p);
    const valid = v.verify(publicKey, Buffer.from(s, 'base64url'));
    const head = JSON.parse(Buffer.from(h, 'base64url')), pay = JSON.parse(Buffer.from(p, 'base64url'));
    calls.push({ url, valid, head, pay, body: opt.body ? JSON.parse(opt.body) : null });
    const u = new URL(url);
    let out = {};
    if (u.pathname === '/aspsps') out = { aspsps: [{ name: 'ING', country: 'DE', maximum_consent_validity: 15552000 }] };
    if (u.pathname === '/auth') out = { url: 'https://bank.example/auth?x=1' };
    if (u.pathname === '/sessions') out = { session_id: 'sess-1', access: { valid_until: '2027-05-20T00:00:00Z' }, accounts: [{ uid: 'acc-1', account_id: { iban: 'DE00123' }, name: 'Girokonto' }] };
    if (u.pathname.endsWith('/transactions')) out = u.searchParams.get('continuation_key') ? { transactions: [{ entry_reference: '2' }] } : { transactions: [{ entry_reference: '1' }], continuation_key: 'k2' };
    if (u.hostname === 'api.anthropic.com') { calls.push({ ai: true, body: JSON.parse(opt.body), key: opt.headers['x-api-key'] }); return new Response(JSON.stringify({ content: [{ type: 'text', text: 'Hier: {"abrechnungsmonat":"2027-05","auszahlung":300.07}' }], stop_reason: 'end_turn', usage: { input_tokens: 2000, output_tokens: 500 } }), { status: 200 }); }
    if (u.pathname.endsWith('/balances')) out = { balances: [{ balance_type: 'CLBD', balance_amount: { amount: '123.45', currency: 'EUR' } }] };
    return new Response(JSON.stringify(out), { status: 200 });
  };
  globalThis.__ai = async (url, opt) => { calls.push({ ai: true, body: JSON.parse(opt.body), key: opt.headers['x-api-key'] }); return new Response(JSON.stringify({ content: [{ type: 'text', text: 'Hier: {"abrechnungsmonat":"2027-05","auszahlung":300.07}' }], stop_reason: 'end_turn', usage: { input_tokens: 2000, output_tokens: 500 } }), { status: 200 }); };
  const W = 'https://finanzen-bank.test';
  const post = (path, body, key) => mod.fetch(new Request(W + path, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://argus100-agent.github.io', 'x-app-key': key == null ? 'geheim' : key }, body: JSON.stringify(body || {}) }), env);
  check(fmt + ' falscher Schlüssel', (await post('/start', {}, 'x')).status === 401);
  const st = await (await post('/start', { bank: 'ING', country: 'DE' })).json();
  check(fmt + ' start url', st.url === 'https://bank.example/auth?x=1');
  const auth = calls.find((c) => c.url.endsWith('/auth'));
  check(fmt + ' JWT gültig', auth.valid && auth.head.kid === 'app-123' && auth.head.alg === 'RS256' && auth.pay.aud === 'api.enablebanking.com');
  check(fmt + ' redirect', auth.body.redirect_url === W + '/cb' && auth.body.aspsp.name === 'ING' && auth.body.psu_type === 'personal');
  check(fmt + ' gültig ~180 Tage', (new Date(auth.body.access.valid_until) - Date.now()) / 864e5 > 178);
  check(fmt + ' noch offen', (await (await post('/result', { state: st.state })).json()).pending === true);
  const cb = await mod.fetch(new Request(W + '/cb?code=abc&state=' + st.state), env);
  check(fmt + ' callback Seite', (await cb.text()).includes('ING verbunden'));
  const res = await (await post('/result', { state: st.state })).json();
  check(fmt + ' Sitzung', res.session_id === 'sess-1' && res.accounts[0].uid === 'acc-1');
  check(fmt + ' einmalig', (await (await post('/result', { state: st.state })).json()).pending === true);
  const tx = await (await post('/tx', { account: 'acc-1', from: '2026-01-01' })).json();
  check(fmt + ' Umsätze mit Fortsetzung', tx.transactions.length === 2);
  const bal = await (await post('/bal', { account: 'acc-1' })).json();
  check(fmt + ' Saldo', bal.balances[0].balance_amount.amount === '123.45');
  const cors = await post('/ping', {});
  check(fmt + ' CORS', cors.headers.get('access-control-allow-origin') === 'https://argus100-agent.github.io');
  check(fmt + ' ohne KI-Schlüssel', (await post('/ai/slip', { files: [{ type: 'image/jpeg', data: 'AAAA' }] })).status === 501);
  env.ANTHROPIC_API_KEY = 'sk-test';
  const sl = await (await post('/ai/slip', { files: [{ type: 'image/jpeg', data: 'AAAA' }, { type: 'application/pdf', data: 'BBBB' }] })).json();
  check(fmt + ' Lohnzettel gelesen', sl.slip && sl.slip.auszahlung === 300.07 && sl.usd > 0);
  const aic = calls.filter((c) => c.ai).pop();
  check(fmt + ' Claude-Aufruf', aic.key === 'sk-test' && aic.body.model === 'claude-sonnet-5-5' && aic.body.messages[0].content[0].type === 'image' && aic.body.messages[0].content[1].type === 'document');
  env.AI_BUDGET_USD = '0.001';
  check(fmt + ' Budget greift', (await post('/ai/slip', { files: [{ type: 'image/jpeg', data: 'AAAA' }] })).status === 502);
  delete env.AI_BUDGET_USD; delete env.ANTHROPIC_API_KEY;
  const unk = await mod.fetch(new Request(W + '/cb?code=abc&state=falsch'), env);
  check(fmt + ' unbekannter state', (await unk.text()).includes('Abgelaufen'));
}
console.log(fail ? `${ok} OK, ${fail} FEHLER` : `Alle ${ok} Prüfungen OK`);
process.exit(fail ? 1 : 0);
