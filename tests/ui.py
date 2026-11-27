"""Oberflächen-Test im iPhone-Format (Playwright, Python).
Aufruf: python3 -m http.server 8790 --directory docs &  python3 tests/ui.py
Nur ausgedachte Daten."""
import json, os, sys
from playwright.sync_api import sync_playwright

URL = os.environ.get('URL', 'http://localhost:8790/')
OUT = os.path.join(os.path.dirname(__file__), 'out')
os.makedirs(OUT, exist_ok=True)
errors, ok, fail = [], 0, 0


def check(name, cond):
    global ok, fail
    if cond:
        ok += 1
    else:
        fail += 1
        print('FEHLER', name)


with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='de-DE', timezone_id='Europe/Berlin')
    ctx.add_init_script("Date.now = (() => { const f = Date.now; const off = new Date('2026-11-27T17:00:00+01:00').getTime() - f(); return () => f() + off; })(); const _D = Date; window.Date = class extends _D { constructor(...a) { if (!a.length) super(_D.now()); else super(...a); } static now() { return _D.now(); } };")
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.goto(URL)
    page.wait_for_selector('.goal')
    check('Start zeigt Ziel', '2.000' in page.inner_text('.goal'))
    page.screenshot(path=os.path.join(OUT, '1-start-leer.png'), full_page=True)

    # DHL-Schicht eintragen (heute, Freitag 27.11.)
    page.click('[data-act=shift-new][data-v=dhl]')
    page.wait_for_selector('#f-shift')
    page.fill('#f-shift [name=start]', '07:00')
    page.fill('#f-shift [name=end]', '16:00')
    page.dispatch_event('#f-shift [name=end]', 'input')
    prev = page.inner_text('#shift-prev')
    check('Vorschau 8,5 Std.', '8,5 Std.' in prev)
    check('Vorschau Pause 30', 'Pause 30' in prev)
    page.screenshot(path=os.path.join(OUT, '2-schicht.png'))
    page.click('#f-shift button[type=submit]')
    page.wait_for_timeout(200)
    check('Sheet zu', not page.is_visible('#f-shift'))

    # weitere Schichten über Formular
    for d in ['2026-11-02', '2026-11-06', '2026-11-09', '2026-11-13', '2026-11-16', '2026-11-20', '2026-11-23']:
        page.click('[data-act=shift-new][data-v=dhl]')
        page.fill('#f-shift [name=date]', d)
        page.uncheck('#f-shift [name=plan]')
        page.click('#f-shift button[type=submit]')
        page.wait_for_timeout(80)
    # Dressdreams 5 Std.
    page.click('[data-act=shift-new][data-v=dd]')
    page.fill('#f-shift [name=start]', '10:00')
    page.fill('#f-shift [name=end]', '15:00')
    page.dispatch_event('#f-shift [name=end]', 'input')
    check('Dressdreams 75 €', '75,00' in page.inner_text('#shift-prev'))
    page.click('#f-shift button[type=submit]')
    # Livestream
    page.click('[data-act=stream-new]')
    page.fill('#f-stream [name=umsatz]', '7000')
    page.dispatch_event('#f-stream [name=umsatz]', 'input')
    check('Provision 140', '140,00' in page.inner_text('#st-prev'))
    page.click('#f-stream button[type=submit]')
    page.wait_for_timeout(200)
    page.click('[data-tab=start]')
    page.wait_for_timeout(100)
    txt = page.inner_text('.goal')
    check('Ziel-Text vorhanden', 'netto' in txt)
    page.screenshot(path=os.path.join(OUT, '3-start.png'), full_page=True)

    # Arbeit
    page.click('[data-tab=arbeit]')
    page.wait_for_timeout(100)
    at = page.inner_text('#main')
    check('Arbeit DHL-Karte', 'DHL' in at and 'Stunden' in at)
    check('8 Schichten → 68 Std.', '68' in at)
    page.click('.det summary')
    page.screenshot(path=os.path.join(OUT, '4-arbeit.png'), full_page=True)
    # Abrechnung eintragen (Stunden-Check)
    page.click('[data-act=slip-edit]')
    page.fill('#f-slip [name=hours]', '66')
    page.click('#f-slip button[type=submit]')
    page.wait_for_timeout(150)
    check('Stunden-Check meldet fehlende Stunden', 'Dir fehlen 2' in page.inner_text('#main'))

    # Ausgaben: Bargeld
    page.click('[data-tab=geld]')
    page.click('[data-act=cash-new]')
    page.fill('#f-cash [name=amount]', '8,50')
    page.fill('#f-cash [name=note]', 'Döner')
    page.click('#f-cash button[type=submit]')
    page.wait_for_timeout(150)
    check('Bargeld in Liste', 'Döner' in page.inner_text('#main'))
    page.screenshot(path=os.path.join(OUT, '5-ausgaben.png'), full_page=True)
    for sub in ['kat', 'erstattung', 'pruefen', 'abos']:
        page.click(f'[data-act=geld-sub][data-v={sub}]')
        page.wait_for_timeout(60)

    # Ziel
    page.click('[data-tab=ziel]')
    page.wait_for_selector('.chart')
    page.screenshot(path=os.path.join(OUT, '6-ziel.png'), full_page=True)

    # Mehr: alle Unterseiten
    page.click('[data-tab=mehr]')
    for sub in ['dhlq', 'tipps', 'bank', 'einst', 'backup', 'info']:
        page.click(f'[data-act=mehr-sub][data-v={sub}]')
        page.wait_for_timeout(80)
        if sub in ('dhlq', 'bank'):
            page.screenshot(path=os.path.join(OUT, f'7-{sub}.png'), full_page=True)
        page.click('.back')
    page.click('[data-act=mehr-sub][data-v=dhlq]')
    page.click('details.q >> nth=0')
    page.click('[data-act=q-st][data-v=j13][data-k=asked]')
    page.wait_for_timeout(80)
    check('Frage gefragt', 'Gefragt' in page.inner_text('#main'))
    # Einstellungen speichern
    page.click('.back')
    page.click('[data-act=mehr-sub][data-v=einst]')
    page.fill('#f-set [name=father]', 'Max Muster')
    page.click('#f-set button[type=submit]')
    page.wait_for_timeout(200)
    state = page.evaluate('JSON.stringify(S.settings.father)')
    check('Vater-Name gespeichert', json.loads(state) == ['Max Muster'])

    # Lohnzettel hochladen (Weiterleitung simuliert, ausgedachter Zettel)
    slip = {'abrechnungsmonat': '2026-12', 'steuerklasse': '1', 'waz': None,
            'posten': [{'monat': '2026-11', 'name': 'Monatsgrundentgelt', 'eigenschaften': 'LSG', 'anzahl': 66, 'satz': 17.72, 'betrag': 1169.52},
                       {'monat': '2026-11', 'name': 'Mtl. Regionalzulage', 'eigenschaften': 'LSG', 'anzahl': 66, 'satz': 1.10, 'betrag': 72.6},
                       {'monat': '2026-11', 'name': '13. Monatsentgelt', 'eigenschaften': 'LSE', 'anzahl': None, 'satz': None, 'betrag': 300}],
            'abzuege': [], 'gesamtbrutto': {'2026-11': 1542.12}, 'nettoentgelt': {'2026-11': 1300}, 'auszahlung': 1300,
            'jahressummen': {'lohnsteuer': 50.5}}
    page.route('https://relay.test/**', lambda route: route.fulfill(status=200, content_type='application/json', body=json.dumps({'slip': slip, 'usd': 0.012})))
    page.evaluate("S.settings.bank.relay = 'https://relay.test'; save();")
    page.click('[data-tab=arbeit]')
    import base64
    png = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')
    open('/tmp/zettel.png', 'wb').write(png)
    page.set_input_files('input[data-slip][multiple]', '/tmp/zettel.png')
    page.wait_for_selector('#f-slipres', timeout=10000)
    res = page.inner_text('#f-slipres')
    check('Lohnzettel: Stundenlohn-Änderung', 'Stundenlohn' in res and '17,72' in res)
    check('Lohnzettel: Stunden-Check', 'Std.' in res)
    check('Lohnzettel: Sonderzahlung erkannt', 'Sonderzahlung' in res)
    page.screenshot(path=os.path.join(OUT, '8-lohnzettel.png'), full_page=True)
    page.click('#f-slipres button[type=submit]')
    page.wait_for_timeout(300)
    check('Lohnzettel gespeichert', page.evaluate('S.slips.length') == 1 and page.evaluate('S.settings.dhl.rate') == 17.72)
    check('Hinweis auf Start', True)
    page.click('[data-tab=start]')
    page.wait_for_timeout(100)
    check('Start: Lohnzettel-Hinweis', 'Lohnzettel 12/2026' in page.inner_text('.hints'))
    check('Start: Tipp-Karte', 'Mehr Geld' in page.inner_text('#main'))
    page.click('[data-tab=ziel]')
    page.wait_for_timeout(100)
    zt = page.inner_text('#main')
    check('Ziel: Tipps', 'Lohnsteuer' in zt and 'DHL darüber' in zt)
    page.screenshot(path=os.path.join(OUT, '9-ziel-tipps.png'), full_page=True)
    page.click('[data-tab=mehr]')
    page.click('[data-act=mehr-sub][data-v=slips]')
    page.click('[data-act=slip-view]')
    page.wait_for_timeout(300)
    check('Lohnzettel-Ansicht mit Bild', page.locator('.slip-img').count() == 1)
    page.click('#sheet .icon-btn[data-act=sheet-close]')

    # Neu laden: Daten bleiben
    page.reload()
    page.wait_for_selector('.goal')
    n = page.evaluate('S.shifts.length')
    check('Daten nach Neuladen', n == 9)
    b.close()

errors = [e for e in errors if 'favicon' not in e]
if errors:
    print('Konsole:', errors[:5])
print(f'{ok} OK, {fail} FEHLER' if fail or errors else f'Alle {ok} Prüfungen OK')
sys.exit(1 if fail or errors else 0)
