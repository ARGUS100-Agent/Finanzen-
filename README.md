# Finanzen

Persönliche Finanz-App (PWA): Arbeitszeiten eintragen, Netto-Lohn pro Tag, Monatsziel, Ausgaben vom Girokonto (ING über Enable Banking), Erstattungen automatisch verrechnen, Abos erkennen.

**App:** https://argus100-agent.github.io/finanzen-/

Alle persönlichen Daten (Schichten, Umsätze, Namen) bleiben lokal auf dem Gerät (IndexedDB). Dieses Repo enthält keine persönlichen Daten.

## Aufbau
- `src/` – App-Code (wird zu einer `docs/index.html` zusammengesetzt), Reihenfolge in `build.py` (`JS_ORDER`)
  - `calc.js` Lohnrechnung: DHL (Tarif Deutsche Post: Stundenlohn + Regionalzulage, Samstag 13–20 Uhr +10 %, Zustelldienst 1,02 €/Tag, Pause nach § 4 ArbZG, Übergangsbereich 603–2.000 €, Lohnsteuer 2026 als Näherung), Dressdreams (Stundenlohn + Livestream-Provision), Ziel und Prognose
  - `bank.js` Umsätze, Kategorien, Erstattungs-Abgleich (Betrag oder Summe aus bis zu 4 Ausgaben), Abo-Erkennung, Verbindung zur Weiterleitung
  - `dhl.js` Fragen an den Standortleiter, Geld-Tipps
- `relay/bank-relay.js` – Cloudflare Worker für Enable Banking (JWT RS256, Bank-Rückkehr über `/cb`, KV-Bindung `BANK`; Geheimnisse `EB_APP_ID`, `EB_KEY`, `APP_KEY`)

## Bauen und testen
```
npm install && python3 build.py
node tests/calc.js          # Rechnung
node tests/relay.mjs        # Weiterleitung (Enable Banking simuliert)
python3 -m http.server 8790 --directory docs & python3 tests/ui.py   # Oberfläche (Playwright, iPhone-Format)
```
Tests nur mit ausgedachten Daten. `package-lock.json` nicht committen.
