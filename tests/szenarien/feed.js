// Leerer Start: Feed, Navigation, Auswahldialog, Modulübersicht (ohne Netz)
Test.szenario(async ({ pruefe, log, sichtbar, knopf, gehe }) => {
  const $ = (id) => document.getElementById(id);
  const navAktiv = (s) => document.querySelector(`.nav a[data-sicht="${s}"]`).getAttribute("aria-current") === "page";
  const optionen = () => [...$("auswahl-liste").querySelectorAll("button")];

  pruefe(sichtbar("sicht-feed") && !sichtbar("sicht-module") && !sichtbar("sicht-modul"), "Start zeigt den Feed");
  pruefe(navAktiv("feed"), "Navigation: Feed aktiv");
  pruefe(sichtbar("leer") && $("feed").children.length === 0, "Leerer Feed zeigt Hinweis");
  pruefe($("datum").textContent.length > 5, "Datum im Kopf: " + $("datum").textContent);

  // Dialog Schritt 1: alle Module
  $("hinzufuegen").click();
  pruefe($("auswahl").open, "Auswahldialog öffnet sich");
  pruefe($("auswahl-zurueck").hidden, "Schritt 1 ohne Zurück-Knopf");
  log("Module im Dialog:", optionen().map((b) => b.querySelector("strong").textContent).join(", "));
  pruefe(knopf($("auswahl-liste"), /ÖPNV/) && knopf($("auswahl-liste"), /Wiederkehrende/) && knopf($("auswahl-liste"), /Einmalige/) && knopf($("auswahl-liste"), /Kalender/) && knopf($("auswahl-liste"), /Kühlschrank/), "Dialog bietet alle fünf Module an");

  // Schritt 2 ÖPNV ohne Strecken
  knopf($("auswahl-liste"), /ÖPNV/).click();
  pruefe(/Keine gespeicherten Strecken/.test($("auswahl-hinweis").textContent), "ÖPNV ohne Strecken: Hinweis");
  pruefe(!$("auswahl-zurueck").hidden, "Schritt 2 mit Zurück-Knopf");
  $("auswahl-zurueck").click();
  pruefe($("auswahl-titel").textContent === "Element hinzufügen", "Zurück führt zu Schritt 1");
  knopf($("auswahl-liste"), /ÖPNV/).click();
  knopf($("auswahl-liste"), /Modul öffnen/).click();
  await gehe(location.hash);
  pruefe(!$("auswahl").open && location.hash === "#modul/oepnv" && sichtbar("sicht-modul"), "„Modul öffnen“ führt zur ÖPNV-Ansicht");
  pruefe(navAktiv("module"), "Navigation: Module aktiv");
  pruefe(/Noch keine Strecken gespeichert/.test($("modul-inhalt").innerText) && $("modul-inhalt").querySelector("details.detail").open, "ÖPNV-Ansicht leer: Hinweis, Eingabe aufgeklappt");

  // Modulübersicht
  await gehe("#module");
  const module = [...$("modulseite").querySelectorAll("button")].map((b) => b.querySelector("strong").textContent);
  pruefe(sichtbar("sicht-module") && module.join() === "ÖPNV-Störungen,Wiederkehrende Aufgaben,Einmalige To-dos,Kalender,Kühlschrank", "Modulübersicht: " + module.join(", "));
  await gehe("#modul/gibtsnicht");
  pruefe(sichtbar("sicht-module"), "Unbekanntes Modul in der Adresse führt zur Übersicht");

  // Unbekanntes Modul im gespeicherten Feed
  await gehe("");
  Tagesplaner.feed.hinzufuegen("gibtsnicht", {});
  const karte = $("feed").lastElementChild;
  pruefe(/nicht \(mehr\) verfügbar/.test(karte.textContent) && karte.querySelector(".karte-tools button").hidden, "Unbekanntes Modul im Feed: Hinweis, kein ↻");
  knopf(karte, /✕/).click();
  pruefe(!$("feed").children.length && sichtbar("leer") && Test.lies("tagesplaner_feed").length === 0, "Karte entfernen (Anzeige und Speicher)");
});
