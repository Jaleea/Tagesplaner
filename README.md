# Tagesplaner

PWA mit zwei Bereichen:

- **Feed** (Startseite): kompakte Karten mit nur der wichtigsten Information. Über „Element hinzufügen“ wählt man
  ein Modul und danach, was es zeigen soll. Reihenfolge und Einstellungen werden im Browser (localStorage) gespeichert.
- **Module**: Liste aller Module; jedes Modul hat dort seine vollständige Ansicht. Auch von dort aus lassen sich
  Elemente in den Feed übernehmen.

## Aufbau

- `index.html` – Gerüst (Feed, Modulübersicht, Modulansicht, Auswahldialog), bindet Kern und Module ein
- `js/app.js` – Kern: Modul-Registry, Feed-Karten, Auswahldialog, Navigation (`#`, `#module`, `#modul/<id>`)
- `js/module/*.js`, `css/*.css` – je ein Modul
- `sw.js` – Offline-Cache

## Neues Modul anlegen

1. `js/module/<name>.js` anlegen und darin `Tagesplaner.registriereModul({ … })` aufrufen
   (Schnittstelle siehe Kommentar oben in `js/app.js`): `feedKarte` ist Pflicht, `ansicht` und `feedOptionen` optional.
2. Optional `css/<name>.css`, Regeln unter einer eigenen Klasse (z. B. `.m-<name>`).
3. In `index.html` die `<script>`- (und `<link>`-)Zeile ergänzen.
4. In `sw.js` die Dateien zu `DATEIEN` hinzufügen und die Cache-Version erhöhen.

## Module

- **ÖPNV-Störungen** (`oepnv`) – prüft gespeicherte Berliner Strecken über v6.bvg.transport.rest.
  - Modulansicht: Strecken anlegen, prüfen, speichern, Favorit (★, wird beim Öffnen geladen), „+ Feed“ / „✓ Feed“.
  - Feed-Karte: eine gespeicherte Strecke; zeigt „Keine Meldungen“ oder nur die Abschnitte mit Meldungen.
