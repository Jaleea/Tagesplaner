// Modul ÖPNV-Störungen mit der echten BVG-Schnittstelle (braucht Internet).
// Geprüft wird nur, was nicht von der aktuellen Betriebslage abhängt: Antworten kommen,
// die Feed-Karte zeigt nur Relevantes, und die erfundene Linie X99 meldet "Keine Abfahrten".
Test.setze("oepnv_strecken", {
  strecken: [
    { name: "Arbeitsweg", abschnitte: [["S42", "S+U Wedding", "S Westend"]] },
    { name: "Heimweg", abschnitte: [["U8", "Hermannplatz", "Alexanderplatz"]] },
    { name: "Kaputt", abschnitte: [["S42", "S+U Wedding", "S Westend"], ["X99", "S+U Wedding", "S Westend"]] },
  ],
  favorit: "Arbeitsweg",
});

Test.szenario(async ({ pruefe, log, bis, knopf, gehe, text }) => {
  const $ = (id) => document.getElementById(id);
  const feed = () => Test.lies("tagesplaner_feed") || [];
  const inhalt = (k) => text(k.querySelector(".karte-inhalt"));
  const geladen = (k) => bis(() => !/Lade/.test(inhalt(k)));

  // ---- Feed über den Dialog füllen ----
  $("hinzufuegen").click();
  knopf($("auswahl-liste"), /ÖPNV/).click();
  pruefe($("auswahl-liste").querySelectorAll("button").length === 3, "Dialog bietet die 3 gespeicherten Strecken an");
  knopf($("auswahl-liste"), /Arbeitsweg/).click();
  const arbeitsweg = $("feed").lastElementChild;
  pruefe(arbeitsweg.querySelector("h2").textContent.trim() === "🚆 ÖPNV-Störungen · Arbeitsweg" && feed()[0].einstellungen.strecke === "Arbeitsweg", "Karte „Arbeitsweg“ im Feed");

  $("hinzufuegen").click();
  knopf($("auswahl-liste"), /ÖPNV/).click();
  const btn = knopf($("auswahl-liste"), /Arbeitsweg/);
  pruefe(btn.disabled && /bereits im Feed/.test(btn.textContent), "Bereits gezeigte Strecke ist ausgegraut");
  knopf($("auswahl-liste"), /Kaputt/).click();
  const kaputt = $("feed").lastElementChild;

  for (const k of [arbeitsweg, kaputt]) {
    pruefe(await geladen(k), "Antwort der Schnittstelle erhalten: " + k.querySelector("h2").textContent.trim());
    log(inhalt(k).slice(0, 250));
    pruefe(/^Meldungen/.test(inhalt(k)) && !/Gespeicherte Strecken|Rohdaten|Strecke im Detail|Stand:|Keine Störungen/.test(inhalt(k)), "  Karte zeigt nur „Meldungen“ und Relevantes");
    pruefe(!/Fehler:/.test(inhalt(k)), "  kein Abfragefehler");
  }
  pruefe(/Keine Abfahrten der Linie X99/.test(inhalt(kaputt)), "Abschnitt mit Meldung (X99) wird gezeigt");

  // ---- Modulansicht ----
  await gehe("#modul/oepnv");
  const m = $("modul-inhalt");
  pruefe(/Gespeicherte Strecken/.test(m.innerText) && m.querySelector(".name").value === "Arbeitsweg", "Modulansicht lädt den Favoriten");
  const zeile = (n) => [...m.querySelectorAll("ul.liste li")].find((li) => li.querySelector(".laden").textContent.includes(n));
  const feedKnopf = (n) => knopf(zeile(n), /Feed/);
  pruefe(feedKnopf("Arbeitsweg").textContent === "✓ Feed" && feedKnopf("Heimweg").textContent === "+ Feed", "„✓ Feed“ / „+ Feed“ je Strecke");
  feedKnopf("Heimweg").click();
  pruefe(feed().length === 3 && feedKnopf("Heimweg").textContent === "✓ Feed", "„+ Feed“ übernimmt Heimweg in den Feed");
  feedKnopf("Arbeitsweg").click();
  pruefe(feed().length === 2 && !feed().some((e) => e.einstellungen.strecke === "Arbeitsweg"), "„✓ Feed“ nimmt Arbeitsweg heraus");
  knopf(zeile("Kaputt"), /🗑/).click();
  pruefe(feed().length === 1 && !zeile("Kaputt"), "Strecke löschen entfernt auch ihre Feed-Karte");

  pruefe(await bis(() => /Stand:/.test(m.querySelector(".status").textContent)), "Modulansicht: Prüfung abgeschlossen");
  pruefe(/Rohdaten|Keine Störungen/.test(m.innerText), "Modulansicht zeigt volle Ergebnisse");

  await gehe("");
  const heimweg = $("feed").firstElementChild;
  pruefe($("feed").children.length === 1 && /Heimweg/.test(heimweg.querySelector("h2").textContent), "Feed enthält nur noch Heimweg");
  pruefe(await geladen(heimweg) && !/Fehler:/.test(inhalt(heimweg)), "Heimweg geladen: " + inhalt(heimweg).slice(0, 120));
});
