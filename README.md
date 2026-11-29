# Tagesplaner

Persönliche Web-App (PWA) mit einer Startseite als **Feed**. Der Feed besteht aus kompakten Karten, die aus
einzelnen **Modulen** stammen, z. B. „ÖPNV-Störungen“. Jedes Modul hat zusätzlich eine eigene, vollständige Ansicht.

Die App kommt ohne Build-Schritt, Framework oder Server-Logik aus: reines HTML, CSS und JavaScript.

## Funktionen

- **Feed (Startseite)**
  - zeigt pro Karte nur die wichtigste Information
  - „+ Element hinzufügen“: erst Modul wählen, dann was angezeigt werden soll (bei ÖPNV: eine gespeicherte Strecke)
  - Karten aktualisieren (↻), verschieben (↑ ↓) und entfernen (✕)
  - Reihenfolge und Einstellungen bleiben beim nächsten Start erhalten
- **Module** (Menüpunkt oben rechts)
  - Übersicht aller vorhandenen Module
  - pro Modul die vollständige Ansicht; von dort aus lassen sich ebenfalls Elemente in den Feed übernehmen
- **Installierbar und offline-fähig**: Die App kann auf Handy oder Desktop installiert werden und startet
  auch ohne Netz. Live-Daten (z. B. ÖPNV-Meldungen) brauchen natürlich trotzdem eine Verbindung.

## Starten

### Lokal

Im Projektordner einen einfachen Webserver starten und `http://localhost:8000` öffnen:

```sh
python -m http.server 8000
```

Die `index.html` lässt sich auch direkt per Doppelklick öffnen. Dann funktioniert alles bis auf den
Offline-Modus und die Installation, weil Service Worker nur über `https://` oder `localhost` laufen.

### Veröffentlichen

Den Ordner auf einen beliebigen statischen Webspace mit HTTPS legen (z. B. GitHub Pages).
Es werden alle Dateien außer `README.md` und `.git` benötigt.

## Daten

Alle Daten liegen ausschließlich im **localStorage des Browsers**. Es gibt kein Konto und keine Synchronisierung:
Jedes Gerät und jeder Browser hat einen eigenen Stand. Browserdaten löschen setzt die App zurück.

| Schlüssel          | Inhalt                                                                        |
| ------------------ | ----------------------------------------------------------------------------- |
| `tagesplaner_feed` | Karten im Feed: `[{ id, modul, einstellungen }]` in Anzeigereihenfolge        |
| `oepnv_strecken`   | ÖPNV-Modul: `{ strecken: [{ name, abschnitte: [[linie, von, nach], …] }], favorit }` |

## Aufbau

```
index.html             Gerüst: Kopf mit Navigation, Feed, Modulübersicht, Modulansicht, Auswahldialog
manifest.webmanifest   App-Name, Farben, Icons für die Installation
sw.js                  Service Worker: Offline-Cache der App-Dateien
icon-192.png, icon-512.png
css/app.css            Layout von Feed, Karten, Navigation und Dialog
css/oepnv.css          Styles des ÖPNV-Moduls (alles unter .m-oepnv)
js/app.js              Kern: Modul-Registry, Feed, Auswahldialog, Navigation
js/module/oepnv.js     Modul ÖPNV-Störungen
```

**Navigation** läuft über den Hash-Teil der Adresse, dadurch funktionieren Zurück-Taste und Lesezeichen:

- `#` – Feed
- `#module` – Modulübersicht
- `#modul/<id>` – Vollansicht eines Moduls, z. B. `#modul/oepnv`

**Service Worker:** lädt die App-Dateien immer zuerst aus dem Netz und fällt nur ohne Verbindung auf den Cache
zurück. Anfragen an fremde Domains (z. B. die BVG-Schnittstelle) werden nie zwischengespeichert, damit keine
veralteten Meldungen erscheinen.

## Ein neues Modul anlegen

1. Datei `js/module/<name>.js` anlegen und darin das Modul registrieren (Beispiel unten).
2. Optional `css/<name>.css` anlegen; alle Regeln unter einer eigenen Klasse (z. B. `.m-<name>`),
   damit sie nicht in andere Module wirken.
3. In `index.html` die Zeilen `<script src="js/module/<name>.js">` (nach `js/app.js`) und ggf.
   `<link rel="stylesheet" href="css/<name>.css">` ergänzen.
4. In `sw.js` die neuen Dateien in `DATEIEN` eintragen und `CACHE` hochzählen (`tagesplaner-v2` → `v3`),
   sonst sehen installierte Apps die Änderung erst verzögert.

### Schnittstelle

```js
Tagesplaner.registriereModul({
  id: "wetter",                  // eindeutig; wird im Feed gespeichert, später nicht mehr ändern
  name: "Wetter",
  beschreibung: "Kurztext für Auswahl und Modulübersicht",
  symbol: "☀️",

  // Pflicht: kompakte Karte im Feed
  feedKarte(container, ctx) {
    container.append(Tagesplaner.el("p", "Inhalt der Karte"));
    return {
      aktualisieren() { /* ↻ in der Karte; ohne diese Funktion wird ↻ ausgeblendet */ },
      beenden() { /* aufräumen, wenn die Karte entfernt wird */ },
    };
  },

  // Optional: Vollansicht unter „Module“; ohne ansicht erscheint das Modul dort nicht
  ansicht(container) {
    return { beenden() { /* aufräumen beim Verlassen der Ansicht */ } };
  },

  // Optional: Auswahl im zweiten Schritt von „Element hinzufügen“.
  // Ohne feedOptionen wird die Karte direkt mit leeren Einstellungen hinzugefügt.
  feedOptionen() {
    return [{ titel: "Berlin", text: "Zusatzzeile", einstellungen: { ort: "Berlin" }, imFeed: false }];
  },
  feedOptionenLeer: "Text, wenn feedOptionen() eine leere Liste liefert",
});
```

`ctx` in `feedKarte` bietet:

| Name                          | Zweck                                                        |
| ----------------------------- | ------------------------------------------------------------ |
| `ctx.instanzId`               | eindeutige ID dieser Karte                                   |
| `ctx.einstellungen()`         | Einstellungen der Karte (z. B. die gewählte Option)          |
| `ctx.speichereEinstellungen(o)` | Einstellungen der Karte überschreiben                      |
| `ctx.setzeUntertitel(text)`   | Text hinter dem Modulnamen im Kartenkopf, z. B. „· Arbeitsweg“ |

Weitere Helfer des Kerns:

- `Tagesplaner.el(tag, text, klasse)` – erzeugt ein DOM-Element
- `Tagesplaner.feed.eintraege(modulId)` – Karten im Feed (optional nur eines Moduls)
- `Tagesplaner.feed.hinzufuegen(modulId, einstellungen)` – Karte hinzufügen, liefert ihre ID
- `Tagesplaner.feed.entfernen(id)` – Karte entfernen (ohne Rückfrage)

Ein Modul kann mehrfach im Feed stehen, jede Karte ist eine eigene Instanz mit eigenen Einstellungen.
Ist ein gespeichertes Modul nicht mehr eingebunden, zeigt der Feed an seiner Stelle einen Hinweis.

## Module

### ÖPNV-Störungen (`oepnv`)

Prüft gespeicherte Strecken im Berliner Nahverkehr auf Ausfälle, Verspätungen, Ersatzverkehr und Meldungen.
Daten kommen von der freien Schnittstelle [v6.bvg.transport.rest](https://v6.bvg.transport.rest)
(inoffiziell, ohne Gewähr, begrenzt auf etwa 100 Anfragen pro Minute).

- Eine **Strecke** besteht aus einem oder mehreren **Abschnitten** (Linie, Von, Nach), z. B. `S42 · S+U Wedding → S Westend`.
- **Modulansicht:** Strecken anlegen, prüfen und speichern, inklusive Rohdaten der API zur Fehlersuche.
  - ★ markiert den Favoriten, der beim Öffnen der Ansicht geladen und geprüft wird.
  - „+ Feed“ / „✓ Feed“ nimmt eine Strecke in den Feed auf bzw. entfernt sie.
  - Beim Löschen einer Strecke verschwindet auch ihre Feed-Karte.
- **Feed-Karte:** eine Strecke; zeigt „Keine Meldungen“ oder nur die Abschnitte mit Meldungen.
  Wird die Strecke in der Modulansicht geändert, prüft die Karte automatisch neu.

Einstellungen oben in `js/module/oepnv.js`:

| Konstante          | Standard | Bedeutung                                                         |
| ------------------ | -------- | ----------------------------------------------------------------- |
| `TOLERANZ_MIN`     | `3`      | Verspätungen bis zu dieser Minutenzahl werden ignoriert           |
| `ZEITRAUM_MIN`     | `60`     | so viele Minuten in die Zukunft wird geprüft                      |
| `AUFZUG_MELDUNGEN` | `false`  | Aufzugsmeldungen anzeigen                                         |
| `AUTO_PRUEFEN`     | `true`   | Favorit beim Öffnen der Modulansicht direkt prüfen                |
| `STOER_WORTE`      | Regex    | Wörter, bei denen eine Meldung immer als relevant gilt            |

## Bekannte Grenzen

- Keine Synchronisierung zwischen Geräten (siehe „Daten“).
- Die ÖPNV-Erkennung ist eine Heuristik. Sie hängt von der Qualität der API-Daten ab und erkennt nicht jede Störung.
- Keine automatischen Tests im Projekt; geplant, sobald ein zweites Modul dazukommt.
