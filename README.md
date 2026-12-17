# Tagesplaner

Persönliche Web-App (PWA) mit einer Startseite als **Feed**. Der Feed besteht aus kompakten Karten, die aus
einzelnen **Modulen** stammen, z. B. „ÖPNV-Störungen“. Jedes Modul hat zusätzlich eine eigene, vollständige Ansicht.

Die App kommt ohne Build-Schritt, Framework oder Server-Logik aus: reines HTML, CSS und JavaScript.

## Funktionen

- **Feed (Startseite)**
  - zeigt pro Karte nur die wichtigste Information
  - „+ Element hinzufügen“: erst Modul wählen, dann was angezeigt werden soll (bei ÖPNV: eine gespeicherte Strecke)
  - Karten verschieben (Ziehgriff ⠿ links im Kartenkopf; per Tastatur: Griff fokussieren + Pfeiltasten),
    aktualisieren (↻) und entfernen (✕)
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
Es werden alle Dateien außer `README.md`, `tests/` und `.git` benötigt.

## Daten

Alle Daten liegen ausschließlich im **localStorage des Browsers**. Es gibt kein Konto und keine Synchronisierung:
Jedes Gerät und jeder Browser hat einen eigenen Stand. Browserdaten löschen setzt die App zurück.

| Schlüssel          | Inhalt                                                                        |
| ------------------ | ----------------------------------------------------------------------------- |
| `tagesplaner_feed` | Karten im Feed: `[{ id, modul, einstellungen }]` in Anzeigereihenfolge        |
| `oepnv_strecken`   | ÖPNV-Modul: `{ strecken: [{ name, abschnitte: [[linie, von, nach], …] }], favorit }` |
| `aufgaben`         | Wiederkehrende Aufgaben: `{ aufgaben: [{ id, titel, intervall, angelegtAm, erledigtAm }] }` (Datum als `JJJJ-MM-TT`) |
| `todos`            | Einmalige To-dos: `{ todos: [{ id, titel, angelegtAm, erledigtAm }] }` (Zeitstempel als ISO-Text) |
| `kalender`         | Kalender: `{ url, schluessel, cache: { abgerufen, termine } }` – Adresse des Apps-Scripts, Zugriffsschlüssel, letzter Abruf |
| `kuehlschrank`     | Kühlschrank: `{ eintraege: [{ id, titel, tage, portion, eingetragenAm, erledigtAm }] }` (`portion`: `kind`, `mittel`, `gross`; Zeitpunkte als ISO-Text) |

## Aufbau

```
index.html             Gerüst: Kopf mit Navigation, Feed, Modulübersicht, Modulansicht, Auswahldialog
manifest.webmanifest   App-Name, Farben, Icons für die Installation
sw.js                  Service Worker: Offline-Cache der App-Dateien
icon-192.png, icon-512.png
css/app.css            Layout von Feed, Karten, Navigation und Dialog
css/oepnv.css          Styles des ÖPNV-Moduls (alles unter .m-oepnv)
css/checkliste.css     gemeinsame Styles der Listen-Module (Klasse .checkliste)
css/kalender.css       Styles des Kalender-Moduls (alles unter .m-kalender)
css/kuehlschrank.css   Styles des Kühlschrank-Moduls (ergänzt checkliste.css, unter .m-kuehlschrank)
js/app.js              Kern: Modul-Registry, Feed, Auswahldialog, Navigation, Ziehen
js/module/oepnv.js     Modul ÖPNV-Störungen
js/module/aufgaben.js  Modul Wiederkehrende Aufgaben
js/module/todos.js     Modul Einmalige To-dos
js/module/kalender.js  Modul Kalender (enthält auch den Text des Google-Apps-Scripts)
js/module/kuehlschrank.js  Modul Kühlschrank
tests/                 Browser-Tests (siehe „Tests“), werden für den Betrieb nicht gebraucht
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
4. In `sw.js` die neuen Dateien in `DATEIEN` eintragen und `CACHE` hochzählen (z. B. `tagesplaner-v8` → `v9`),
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

### Wiederkehrende Aufgaben (`aufgaben`)

To-dos, die nach einer festen Zahl von Tagen wieder offen sind, z. B. „Bad putzen, alle 7 Tage“.

- Das **Intervall zählt ab dem Tag des Abhakens** (Kalendertage, nicht Stunden), nicht nach festem Rhythmus:
  abgehakt am Montag mit 7 Tagen → ab dem folgenden Montag wieder offen, egal zu welcher Uhrzeit.
- **Modulansicht:** Aufgaben anlegen, bearbeiten (✎: Titel und Intervall), löschen (🗑) und abhaken.
  - „Offen“: am längsten fällige zuerst, mit Hinweis „seit X Tagen fällig“. Nie erledigte Aufgaben gelten ab dem Tag
    des Anlegens als fällig.
  - „Erledigt“: mit verbleibenden Tagen bis zum Zurücksetzen. ↺ oder Haken entfernen macht die Aufgabe sofort wieder offen.
  - Ein geändertes Intervall gilt sofort, gerechnet ab dem letzten Abhaken.
- **Feed-Karte:** nur die offenen Aufgaben zum Abhaken; höchstens 3 gleichzeitig sichtbar, der Rest scrollt.
  Im Kartenkopf steht die Anzahl offener Aufgaben.
- Die Anzeige aktualisiert sich bei jeder Änderung, beim Zurückkehren in die App und um Mitternacht.

### Einmalige To-dos (`todos`)

To-dos ohne Wiederholung, z. B. „Steuererklärung abgeben“. Gleiches Prinzip wie die wiederkehrenden Aufgaben,
nur bleibt ein abgehaktes To-do erledigt.

- **Modulansicht:** To-dos anlegen, bearbeiten (✎), löschen (🗑) und abhaken.
  - „Offen“: älteste zuerst, mit Anlagedatum.
  - „Zuletzt erledigt“: nur die **letzten 5** erledigten, neueste zuerst, mit Datum. ↺ oder Haken entfernen macht
    ein To-do wieder offen.
  - Damit die Liste nicht wächst, werden beim Abhaken ältere erledigte To-dos über diese 5 hinaus **gelöscht**.
    Die Grenze steht als `ERLEDIGTE_MAX` oben in `js/module/todos.js`.
- **Feed-Karte:** nur die offenen To-dos zum Abhaken; höchstens 3 gleichzeitig sichtbar, der Rest scrollt.
  Im Kartenkopf steht die Anzahl offener To-dos.

Beide Listen-Module teilen sich die Styles in `css/checkliste.css`.

### Kalender (`kalender`)

Zeigt Termine aus dem Google Kalender: im Feed die von heute, in der Modulansicht die nächsten 7 Tage.

**Warum ein Apps-Script?** Eine Webseite ohne eigenen Server darf den Google Kalender nicht direkt lesen.
Deshalb legt man einmalig ein kleines [Google Apps Script](https://script.google.com) im eigenen Konto an. Es läuft
bei Google unter deinem Konto, liest die Kalender und gibt nur Titel, Zeit, Ort, Kalendername und -farbe der
Termine im Zeitraum zurück. Die App fragt es über eine Web-App-Adresse mit einem Zugriffsschlüssel ab.

**Einrichtung** (Anleitung und Skript stehen auch in der Modulansicht unter „Einrichtung“):

1. Modul „Kalender“ öffnen. Die App erzeugt einen zufälligen Schlüssel und zeigt das fertige Skript an.
2. [script.google.com](https://script.google.com/home/projects/create) → neues Projekt → Inhalt von `Code.gs`
   durch das Skript ersetzen („Skript kopieren“) und speichern.
3. „Bereitstellen“ → „Neue Bereitstellung“ → Typ „Web-App“, Ausführen als **Ich**, Zugriff **Jeder** →
   „Bereitstellen“ und Zugriff auf den Kalender erlauben. Die Warnung „App nicht überprüft“ erscheint, weil
   es dein eigenes, nicht veröffentlichtes Skript ist: „Erweitert“ → „… öffnen“.
4. Die Web-App-URL (endet auf `/exec`) in der Modulansicht einfügen → „Speichern und testen“.

**Was angezeigt wird:**

- alle Kalender des Kontos, die in Google angezeigt werden (Häkchen in der Kalenderliste gesetzt, nicht ausgeblendet);
  **Feiertage und Wochennummern („Kalenderwoche …“) nie**, auch wenn sie angehakt sind; abgelehnte Termine werden
  ausgelassen. Welche Kalender angezeigt werden, steuerst du also direkt über die Häkchen in Google Kalender.
- Feed: Termine von heute, ganztägige zuerst, dann nach Uhrzeit; vergangene Termine ausgegraut; höchstens 5 sichtbar,
  der Rest scrollt. Termine über Mitternacht erscheinen als „bis 01:00“ bzw. „ab 22:00“.
- Modulansicht: heute bis in 6 Tagen, Tage ohne Termine mit „keine Termine“
- Die letzte Antwort wird gespeichert: Beim Start erscheinen sofort die bekannten Termine, ohne Netz bleibt der letzte
  Stand mit Uhrzeit sichtbar. Neu geladen wird beim Start, mit ↻ und beim Zurückkehren in die App (wenn älter als 15 Minuten).

**Mehrere Geräte:** Der Schlüssel wird pro Gerät erzeugt, das Skript kennt aber nur einen. Auf dem bereits verbundenen
Gerät in der Einrichtung „Verbindungsadresse kopieren“ wählen (Adresse mit `?key=…`) und sie auf dem neuen Gerät
in das Adressfeld einfügen – die App übernimmt den Schlüssel. Das Skript in Google **nicht** erneut einfügen,
sonst funktioniert das erste Gerät nicht mehr.

**Wenn die Verbindung scheitert,** zeigt die Einrichtung einen Link, der das Skript direkt im Browser öffnet, und
erklärt die möglichen Antworten (Termine → Blocker im Browser; „Falscher Schlüssel“ → Verbindungsadresse übernehmen;
Anmelde- oder Fehlerseite → Bereitstellung prüfen). Kontogebundene Adressen (`/u/0/`) korrigiert die App selbst,
Test-Adressen (`/dev`) lehnt sie ab.

**Sicherheit:** Wer Adresse und Schlüssel kennt, kann die Termine der nächsten Tage abrufen. Beides liegt nur im
Browser. Mit „Neuen Schlüssel erzeugen“ wird der alte ungültig; danach das Skript neu einfügen und unter
„Bereitstellungen verwalten“ eine neue Version bereitstellen. Auch jede andere Änderung am Skript braucht eine neue
Version, sonst läuft bei Google weiter die alte.

### Kühlschrank (`kuehlschrank`)

Überblick, welche Lebensmittel im Kühlschrank sind und bis wann sie gegessen werden müssen.

- **Eintragen:** Was ist es, „verdorben in Y Tagen“ (Standard 2, halbe Tage möglich) und Portion
  (Kind, mittelgroß, groß; Standard mittelgroß).
- **Fälligkeit** = Zeitpunkt des Eintragens + Y × 24 Stunden, auf die Stunde genau. Sortiert wird nach Fälligkeit,
  das als Nächstes fällige zuerst.
- **Farben** (Schrift): **gelb**, sobald mehr als die Hälfte der Zeit vorbei ist, **rot** ab Ablauf.
  Beispiel 3 Tage: gelb nach 36 Stunden, rot nach 72 Stunden. Die Farben aktualisieren sich jede Minute.
- Offene Einträge bleiben bestehen, auch abgelaufene, bis sie abgehakt oder gelöscht (🗑) werden.
- **Abhaken** = entnommen. Wie bei den einmaligen To-dos werden nur die letzten 5 abgehakten aufbewahrt
  (ältere werden gelöscht); ↺ holt einen Eintrag mit seiner ursprünglichen Eintragszeit zurück.
- **Bearbeiten** (✎): Titel, Haltbarkeit und Portion; die Eintragszeit bleibt, Farbe und Reihenfolge werden neu berechnet.
- **Feed-Karte:** offene Einträge nach Fälligkeit, höchstens 3 sichtbar (Rest scrollt), mit kleiner Portions-Marke
  und Restzeit („noch 1 Tag 7 Std“, „seit 6 Std abgelaufen“). Im Kartenkopf: Anzahl und wie viele abgelaufen sind.
- **Modulansicht:** alle offenen Einträge mit Portion, Restzeit, Eintragszeit und Haltbarkeit, darunter die
  zuletzt entnommenen.

## Tests

Browser-Tests ohne zusätzliche Installation; nötig sind nur Python 3 und Edge oder Chrome. Im Projektordner:

```sh
python tests/run.py                 # alle Szenarien
python tests/run.py aufgaben ziehen # nur bestimmte
python tests/run.py --ohne-netz     # ohne Szenarien, die das Internet brauchen (oepnv)
python tests/run.py --browser PFAD  # bestimmten Browser verwenden
```

Exit-Code `0` = alles bestanden, `1` = Fehler, `2` = Test konnte nicht starten.

So funktioniert es: `tests/run.py` startet einen lokalen Server und je Szenario einen Browser ohne Fenster mit
frischem Profil. Der Server liefert die echte `index.html` aus und fügt nur für den Test `tests/hilfe.js` und das
Szenario-Skript vor `js/app.js` ein; die App-Dateien selbst bleiben unverändert. Jedes Szenario startet mit leerem
localStorage, Rückfragen (`confirm`) werden automatisch bestätigt.

| Szenario   | Prüft                                                                                   |
| ---------- | --------------------------------------------------------------------------------------- |
| `feed`     | leerer Start, Navigation, Auswahldialog, Modulübersicht, unbekannte Module              |
| `ziehen`   | Reihenfolge per Ziehgriff und Pfeiltasten, Speichern der Reihenfolge                    |
| `aufgaben` | Intervalllogik, Feed-Karte (3 sichtbar), Anlegen, Bearbeiten, Zurücksetzen, Löschen     |
| `todos`    | Feed-Karte (3 sichtbar), nur 5 erledigte, Zurücksetzen, Anlegen, Bearbeiten, Löschen   |
| `kalender` | Einrichtung, Apps-Script-Text, Tageszuordnung, Feed (nur heute), Fehlerfälle – mit nachgebautem Skript |
| `kuehlschrank` | Fälligkeit in Stunden, Gelb-/Rot-Grenzen, Portion, Sortierung, Feed (3 sichtbar), nur 5 Entnommene |
| `oepnv`    | echte BVG-Abfragen, kompakte Feed-Karte, „+ Feed“ / „✓ Feed“ (braucht Internet)         |

**Neues Szenario:** Datei `tests/szenarien/<name>.js` anlegen; sie wird automatisch gefunden.

```js
Test.setze("aufgaben", { aufgaben: [] });          // optional: Speicher vorbelegen (läuft vor dem App-Start)

Test.szenario(async ({ pruefe, log, warte, bis, knopf, gehe }) => {
  document.getElementById("hinzufuegen").click();
  pruefe(document.getElementById("auswahl").open, "Dialog öffnet sich");
});
```

Hilfsfunktionen (`tests/hilfe.js`): `pruefe(bedingung, text)`, `log(...)`, `warte(ms)`, `bis(bedingung, ms)`,
`datum(tageZurueck)`, `setze(key, wert)`, `lies(key)`, `sichtbar(id)`, `knopf(root, regex)`, `text(element)`, `gehe(hash)`.
JavaScript-Fehler der Seite zählen automatisch als Fehlschlag.

## Bekannte Grenzen

- Keine Synchronisierung zwischen Geräten (siehe „Daten“).
- Die ÖPNV-Erkennung ist eine Heuristik. Sie hängt von der Qualität der API-Daten ab und erkennt nicht jede Störung.
- Erledigte einmalige To-dos werden nur bis zur Anzahl 5 aufbewahrt; ältere sind endgültig gelöscht.
