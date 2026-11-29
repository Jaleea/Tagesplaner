// Modul Kalender mit nachgebautem Apps-Script-Endpunkt (ohne Netz; Google selbst wird nicht aufgerufen)
const URL_SKRIPT = "https://script.google.com/macros/s/TEST123/exec";
const um = (tag, h, m) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + tag); d.setHours(h, m); return d.toISOString(); };
const tagIso = (tag) => Test.datum(-tag);

const TERMINE = [
  { titel: "Urlaubstag", ganztags: true, start: tagIso(0), ende: tagIso(1), ort: "", kalender: "Privat", farbe: "#33b679" },
  { titel: "Messe", ganztags: true, start: tagIso(-1), ende: tagIso(2), ort: "Messe Berlin", kalender: "Arbeit", farbe: "#039be5" },
  { titel: "Nachtschicht", ganztags: false, start: um(-1, 22, 0), ende: um(0, 1, 0), ort: "", kalender: "Arbeit", farbe: "#039be5" },
  { titel: "Frühsport", ganztags: false, start: um(0, 0, 0), ende: um(0, 0, 1), ort: "Park", kalender: "Privat", farbe: "#33b679" },
  { titel: "Abendessen", ganztags: false, start: um(0, 23, 0), ende: um(0, 23, 59), ort: "Restaurant mit einem sehr langen Namen am Ende der Straße", kalender: "Privat", farbe: "#33b679" },
  { titel: "Zahnarzt", ganztags: false, start: um(1, 10, 0), ende: um(1, 11, 0), ort: "", kalender: "Privat", farbe: "#33b679" },
  { titel: "Tag sechs", ganztags: false, start: um(6, 9, 0), ende: um(6, 9, 30), ort: "", kalender: "Privat", farbe: "#33b679" },
  { titel: "Tag sieben", ganztags: false, start: um(7, 9, 0), ende: um(7, 9, 30), ort: "", kalender: "Privat", farbe: "#33b679" },
];

// fetch für die Skript-Adresse ersetzen; alles andere (z. B. die Testrückmeldung) geht normal durch
window.__kalender = { modus: "ok", termine: TERMINE, aufrufe: [] };
const echtesFetch = window.fetch.bind(window);
window.fetch = async (url, opt) => {
  if (!String(url).startsWith("https://script.google.com/")) return echtesFetch(url, opt);
  const k = window.__kalender;
  k.aufrufe.push(String(url));
  if (k.modus === "netz") throw new TypeError("Failed to fetch");
  const daten = k.modus === "fehler" ? { fehler: "Falscher Schlüssel" } : { termine: k.termine };
  return new Response(JSON.stringify(daten), { status: 200, headers: { "Content-Type": "application/json" } });
};

Test.szenario(async ({ pruefe, log, bis, knopf, gehe }) => {
  const $ = (id) => document.getElementById(id);
  const k = window.__kalender;

  // ---- Feed ohne Einrichtung ----
  $("hinzufuegen").click();
  knopf($("auswahl-liste"), /Kalender/).click();
  const karte = document.querySelector(".karte");
  const inhalt = karte.querySelector(".m-kalender");
  pruefe(karte.querySelector("h2").textContent.trim() === "📅 Kalender · Heute", "Kartenkopf: 📅 Kalender · Heute");
  pruefe(/Noch nicht eingerichtet/.test(inhalt.textContent) && inhalt.querySelector('a[href="#modul/kalender"]'), "Ohne Einrichtung: Hinweis mit Link");
  pruefe(k.aufrufe.length === 0, "Ohne Einrichtung kein Abruf");

  // ---- Einrichtung ----
  await gehe("#modul/kalender");
  const m = $("modul-inhalt");
  pruefe(m.querySelector("details.einrichtung").open, "Einrichtung ist aufgeklappt");
  const skript = m.querySelector("textarea.skript").value;
  const schluessel = Test.lies("kalender").schluessel;
  pruefe(/^[0-9a-f]{36}$/.test(schluessel) && skript.includes('const SCHLUESSEL = "' + schluessel + '";'), "Skript enthält den erzeugten Schlüssel");
  let syntaxOk = true;
  try { new Function(skript); } catch (e) { syntaxOk = false; log("Syntaxfehler im Skript:", e.message); }
  pruefe(syntaxOk, "Apps-Script ist gültiges JavaScript");
  pruefe(/isHidden\(\)/.test(skript) && /!kal\.isSelected\(\)/.test(skript) && /GuestStatus\.NO/.test(skript),
    "Skript filtert ausgeblendete und abgehakte Kalender sowie abgelehnte Termine");
  // Der ID-Filter aus dem Skript, angewendet auf echte Google-Kalender-IDs
  const filterQuelle = skript.match(/if \((\/\(holiday\|weeknum\)@[^/]*\/)\.test\(kal\.getId\(\)\)\) return;/);
  if (!filterQuelle) log("ID-Filter im Skript nicht gefunden");
  const istSonderkalender = filterQuelle ? new Function("id", "return " + filterQuelle[1] + ".test(id);") : () => false;
  pruefe(!!filterQuelle && istSonderkalender("de.german#holiday@group.v.calendar.google.com") && istSonderkalender("e_2_de#weeknum@group.v.calendar.google.com")
    && !istSonderkalender("abc123@group.calendar.google.com") && !istSonderkalender("ich@gmail.com") && !istSonderkalender("de.german#contacts@group.v.calendar.google.com"),
    "Filter entfernt Feiertage und Wochennummern, behält eigene Kalender und Geburtstage");

  m.querySelector(".url").value = "https://example.com/exec";
  m.querySelector(".verbinden").requestSubmit();
  pruefe(/muss mit https:\/\/script\.google\.com/.test(m.querySelector(".status-einrichtung").textContent) && !Test.lies("kalender").url, "Falsche Adresse wird abgelehnt");

  m.querySelector(".url").value = URL_SKRIPT;
  m.querySelector(".verbinden").requestSubmit();
  pruefe(await bis(() => /Verbunden/.test(m.querySelector(".status-einrichtung").textContent), 5000), "Verbindung erfolgreich: " + m.querySelector(".status-einrichtung").textContent);
  const aufruf = new URL(k.aufrufe.at(-1));
  pruefe(aufruf.searchParams.get("key") === schluessel && aufruf.searchParams.get("tage") === "7", "Abruf mit Schlüssel und tage=7");
  pruefe(!m.querySelector("details.einrichtung").open, "Einrichtung klappt nach Erfolg zu");

  // ---- Modulansicht: 7 Tage ----
  const tage = [...m.querySelectorAll("section.tag")];
  const titelAm = (i) => [...tage[i].querySelectorAll(".titel")].map((s) => s.textContent);
  log("Tage:", tage.map((s) => s.querySelector("h4").textContent + " [" + (titelAm(tage.indexOf(s)).join(", ") || "–") + "]").join(" | "));
  pruefe(tage.length === 7 && /^Heute, /.test(tage[0].querySelector("h4").textContent) && /^Morgen, /.test(tage[1].querySelector("h4").textContent), "7 Tage, beginnend mit Heute und Morgen");
  pruefe(titelAm(1).join() === "Messe,Zahnarzt", "Morgen: mehrtägiger Termin und Zahnarzt");
  pruefe(titelAm(2).length === 0 && /keine Termine/.test(tage[2].textContent), "Übermorgen: Messe endet vorher (Ende exklusiv) → keine Termine");
  pruefe(titelAm(6).join() === "Tag sechs" && !m.textContent.includes("Tag sieben"), "Tag 7 enthalten, Tag 8 nicht");

  // ---- Feed mit Terminen ----
  await gehe("");
  pruefe(await bis(() => inhalt.querySelectorAll("li").length > 0, 3000), "Feed-Karte zeigt Termine");
  const zeilen = [...inhalt.querySelectorAll("li")];
  const zeile = (t) => zeilen.find((li) => li.querySelector(".titel").textContent === t);
  log("Feed:", zeilen.map((li) => li.querySelector(".zeit").textContent + " " + li.querySelector(".titel").textContent + (li.classList.contains("vorbei") ? " (vorbei)" : "")).join(" | "));
  pruefe(zeilen.map((li) => li.querySelector(".titel").textContent).join() === "Messe,Urlaubstag,Frühsport,Nachtschicht,Abendessen", "Nur heute: ganztägige zuerst, dann nach Uhrzeit");
  pruefe(zeile("Messe").querySelector(".zeit").textContent === "ganztägig" && zeile("Nachtschicht").querySelector(".zeit").textContent === "bis 01:00"
    && zeile("Abendessen").querySelector(".zeit").textContent === "23:00–23:59", "Zeitangaben: ganztägig, „bis 01:00“, „23:00–23:59“");
  pruefe(zeile("Frühsport").classList.contains("vorbei") && !zeile("Abendessen").classList.contains("vorbei") && !zeile("Messe").classList.contains("vorbei"), "Vergangene Termine ausgegraut, ganztägige nie");
  pruefe(zeile("Messe").querySelector(".punkt").style.background !== "" && /Messe Berlin/.test(zeile("Messe").textContent), "Kalenderfarbe und Ort");
  pruefe(getComputedStyle(zeile("Abendessen").querySelector(".termin")).textOverflow === "ellipsis", "Lange Titel/Orte werden gekürzt");
  pruefe(!/Zahnarzt|Tag sechs/.test(inhalt.textContent), "Termine anderer Tage nicht im Feed");

  // ---- Fehlerfälle: letzter Stand bleibt sichtbar ----
  const neuLaden = karte.querySelector(".karte-tools button");
  k.modus = "fehler";
  neuLaden.click();
  pruefe(await bis(() => /Falscher Schlüssel/.test(inhalt.textContent), 3000) && /letzte Stand/.test(inhalt.textContent) && /Stand:/.test(inhalt.textContent)
    && inhalt.querySelectorAll("li").length === 5, "Skript-Fehler: Meldung, letzter Stand mit Zeit bleibt sichtbar");
  k.modus = "netz";
  neuLaden.click();
  pruefe(await bis(() => /Keine Verbindung zum Skript/.test(inhalt.textContent), 3000), "Netzfehler: verständliche Meldung");

  k.modus = "ok";
  k.termine = TERMINE.filter((t) => t.titel === "Zahnarzt");
  neuLaden.click();
  pruefe(await bis(() => /Heute keine Termine/.test(inhalt.textContent), 3000) && !/Stand:/.test(inhalt.textContent), "Keine Termine heute: „Heute keine Termine“");

  // ---- Verbindung entfernen ----
  await gehe("#modul/kalender");
  knopf($("modul-inhalt"), /Verbindung entfernen/).click();
  pruefe(!Test.lies("kalender").url && Test.lies("kalender").schluessel === schluessel, "Verbindung entfernt, Schlüssel bleibt");
  await gehe("");
  pruefe(/Noch nicht eingerichtet/.test(inhalt.textContent), "Feed zeigt wieder „Noch nicht eingerichtet“");

  // ---- Zweites Gerät: Verbindungsadresse mit Schlüssel einfügen ----
  await gehe("#modul/kalender");
  const m2 = $("modul-inhalt");
  const status = () => m2.querySelector(".status-einrichtung").textContent;
  m2.querySelector(".url").value = "https://script.google.com/macros/s/TEST123/dev";
  m2.querySelector(".verbinden").requestSubmit();
  pruefe(/Test-Adresse/.test(status()) && !Test.lies("kalender").url, "Test-Adresse (/dev) wird mit Erklärung abgelehnt");

  const fremderSchluessel = "0123456789abcdef0123456789abcdef0123";
  m2.querySelector(".url").value = "https://script.google.com/macros/u/0/s/TEST123/exec?key=" + fremderSchluessel;
  m2.querySelector(".verbinden").requestSubmit();
  pruefe(await bis(() => /Verbunden/.test(status()), 3000) && /Schlüssel vom anderen Gerät übernommen/.test(status()), "Verbindungsadresse eines anderen Geräts: " + status());
  const gespeichert = Test.lies("kalender");
  pruefe(gespeichert.url === URL_SKRIPT && gespeichert.schluessel === fremderSchluessel, "Kontogebundenes /u/0/ entfernt, Schlüssel übernommen");
  pruefe(new URL(k.aufrufe.at(-1)).searchParams.get("key") === fremderSchluessel, "Abruf nutzt den übernommenen Schlüssel");
  pruefe(m2.querySelector("textarea.skript").value.includes(fremderSchluessel), "Angezeigtes Skript enthält den übernommenen Schlüssel");

  m2.querySelector("details.einrichtung").open = true;
  pruefe(!m2.querySelector(".geraet").hidden, "„Weiteres Gerät verbinden“ sichtbar, wenn verbunden");
  knopf(m2, /Verbindungsadresse kopieren/).click();
  pruefe(await bis(() => /Kopiert|Abschreiben/.test(m2.querySelector(".status-geraet").textContent), 2000), "Verbindungsadresse kopieren: " + m2.querySelector(".status-geraet").textContent.slice(0, 60));

  // ---- Diagnose bei Fehler ----
  k.modus = "fehler";
  knopf(m2, /Aktualisieren/).click();
  pruefe(await bis(() => !m2.querySelector(".diagnose").hidden, 3000), "Bei Fehler erscheint die Diagnose");
  const diagLink = new URL(m2.querySelector(".diagnose a").href);
  pruefe(diagLink.origin + diagLink.pathname === URL_SKRIPT && diagLink.searchParams.get("key") === fremderSchluessel && diagLink.searchParams.get("tage") === "1",
    "Diagnose-Link öffnet das Skript mit Schlüssel");
  pruefe(/anderen Schlüssel als das Skript/.test(m2.querySelector(".status").textContent), "„Falscher Schlüssel“ erklärt die Ursache");
  k.modus = "ok";
  knopf(m2, /Aktualisieren/).click();
  pruefe(await bis(() => m2.querySelector(".diagnose").hidden, 3000), "Nach Erfolg verschwindet die Diagnose");
});
