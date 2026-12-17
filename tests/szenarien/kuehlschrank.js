// Modul Kühlschrank: Fälligkeit in Stunden, Farben, Portion, Feed (3 sichtbar), nur 5 Entnommene (ohne Netz)
const vorStd = (std) => new Date(Date.now() - std * 36e5).toISOString();
const eintrag = (id, titel, tage, std, portion = "mittel", erledigtStd = null) =>
  ({ id, titel, tage, portion, eingetragenAm: vorStd(std), erledigtAm: erledigtStd === null ? null : vorStd(erledigtStd) });

Test.setze("kuehlschrank", { eintraege: [
  eintrag("1", "Milch", 2, 10),                    // fällig in 38 Std, gelb erst ab 24 Std → frisch
  eintrag("2", "Joghurt", 3, 40, "kind"),          // 3 Tage = 72 Std, 40 > 36 → gelb, fällig in 32 Std
  eintrag("3", "Hähnchen", 1, 30, "gross"),        // 30 > 24 → rot, seit 6 Std abgelaufen
  eintrag("4", "Suppe", 3, 35.9),                  // knapp unter 36 Std → noch frisch, fällig in 36,1 Std
  eintrag("5", "Käse", 7, 1),                      // fällig in 167 Std
  eintrag("6", "Grenze", 3, 36.02),                // knapp über 36 Std → gelb (Beispiel aus der Anforderung)
  ...[1, 2, 3, 4, 5].map((n) => eintrag("e" + n, "Entnommen " + n, 2, 50, "mittel", n)), // 5 entnommene, 1 = neuestes
] });

Test.szenario(async ({ pruefe, log, warte, knopf, gehe }) => {
  const $ = (id) => document.getElementById(id);
  const daten = () => Test.lies("kuehlschrank").eintraege;
  const finde = (t) => daten().find((e) => e.titel === t);
  const titel = (root) => [...root.querySelectorAll("li .titel")].map((s) => s.textContent);
  const zeile = (root, t) => [...root.querySelectorAll("li")].find((li) => li.querySelector(".titel")?.textContent === t);
  const farbe = (root, t) => (zeile(root, t).classList.contains("rot") ? "rot" : zeile(root, t).classList.contains("gelb") ? "gelb" : "frisch");
  const haken = async (root, t) => { zeile(root, t).querySelector("input").click(); await warte(500); };

  // ---- Feed ----
  $("hinzufuegen").click();
  knopf($("auswahl-liste"), /Kühlschrank/).click();
  const karte = document.querySelector(".karte");
  pruefe(!$("auswahl").open && !!karte, "Karte wird ohne zweiten Schritt hinzugefügt");
  const k = karte.querySelector(".m-kuehlschrank");
  const kopf = () => karte.querySelector("h2").textContent.trim();
  log("Feed:", [...k.querySelectorAll("li")].map((li) => li.querySelector(".titel").textContent + " [" + li.querySelector(".meta").textContent + "] " + farbe(k, li.querySelector(".titel").textContent)).join(" | "));
  pruefe(titel(k).join() === "Hähnchen,Joghurt,Grenze,Suppe,Milch,Käse", "Sortiert nach Fälligkeit, abgelaufene zuerst");
  pruefe(kopf() === "🧊 Kühlschrank · 6 Einträge · 1 abgelaufen", "Kartenkopf: " + kopf());
  pruefe(farbe(k, "Hähnchen") === "rot" && farbe(k, "Joghurt") === "gelb" && farbe(k, "Milch") === "frisch" && farbe(k, "Käse") === "frisch", "Farben: abgelaufen rot, über die Hälfte gelb, sonst normal");
  pruefe(farbe(k, "Grenze") === "gelb" && farbe(k, "Suppe") === "frisch", "Grenze: 3 Tage → gelb ab 36 Std (35,9 Std noch normal)");
  pruefe(getComputedStyle(zeile(k, "Hähnchen").querySelector(".titel")).color !== getComputedStyle(zeile(k, "Milch").querySelector(".titel")).color
    && getComputedStyle(zeile(k, "Joghurt").querySelector(".titel")).color !== getComputedStyle(zeile(k, "Milch").querySelector(".titel")).color, "Farben wirken sich auf die Schrift aus");
  pruefe(zeile(k, "Joghurt").querySelector(".portion").textContent === "Kind" && zeile(k, "Hähnchen").querySelector(".portion").textContent === "groß"
    && zeile(k, "Milch").querySelector(".portion").textContent === "mittelgroß", "Portion im Feed sichtbar");
  pruefe(/^seit 6 Std abgelaufen$/.test(zeile(k, "Hähnchen").querySelector(".rest").textContent) && /^noch 1 Tag (7|8) Std$/.test(zeile(k, "Joghurt").querySelector(".rest").textContent),
    "Restzeit: „" + zeile(k, "Hähnchen").querySelector(".rest").textContent + "“, „" + zeile(k, "Joghurt").querySelector(".rest").textContent + "“");
  const ul = k.querySelector("ul"), zeilenHoehe = ul.querySelector("li").getBoundingClientRect().height;
  pruefe(Math.abs(ul.clientHeight / zeilenHoehe - 3) < 0.05 && ul.scrollHeight > ul.clientHeight, "Genau 3 Einträge sichtbar, Rest scrollbar");

  await haken(k, "Hähnchen");
  pruefe(!!finde("Hähnchen").erledigtAm && !titel(k).includes("Hähnchen") && kopf() === "🧊 Kühlschrank · 5 Einträge", "Abhaken im Feed: verschwindet, Kopf aktualisiert");
  pruefe(daten().filter((e) => e.erledigtAm).length === 5 && !finde("Entnommen 5"), "Nur 5 Entnommene bleiben gespeichert, das älteste wird gelöscht");

  // ---- Modulansicht ----
  await gehe("#modul/kuehlschrank");
  const m = $("modul-inhalt");
  const offen = m.querySelector("ul.offen"), erledigt = m.querySelector("ul.erledigt");
  pruefe(m.querySelector(".kopf-offen").textContent === "Im Kühlschrank (5)" && m.querySelector(".kopf-erledigt").textContent === "Zuletzt entnommen (5 von max. 5)", "Überschriften mit Anzahl");
  pruefe(titel(offen).join() === "Joghurt,Grenze,Suppe,Milch,Käse", "Modul: sortiert nach Fälligkeit");
  pruefe(titel(erledigt)[0] === "Hähnchen", "Zuletzt Entnommenes steht oben");
  log("Joghurt:", zeile(offen, "Joghurt").querySelector(".info").textContent);
  pruefe(/Kind noch 1 Tag .* · eingetragen \d\d\.\d\d\., \d\d:\d\d · haltbar 3 Tage$/.test(zeile(offen, "Joghurt").querySelector(".info").textContent), "Modul zeigt Portion, Restzeit, Eintragszeit, Haltbarkeit");
  pruefe(farbe(offen, "Joghurt") === "gelb" && !zeile(erledigt, "Hähnchen").classList.contains("rot"), "Farben im Modul; Entnommene ohne Farbe");

  // Formular: Standardwerte und Eintragen
  pruefe(m.querySelector(".tage").value === "2" && m.querySelector('.neu .portionen input:checked').value === "mittel", "Standard: 2 Tage, Portion mittelgroß");
  m.querySelector(".titel-eingabe").value = "Pizza";
  m.querySelector('.neu .portionen input[value="gross"]').checked = true;
  m.querySelector(".neu").requestSubmit();
  const pizza = finde("Pizza");
  pruefe(pizza?.tage === 2 && pizza.portion === "gross" && !pizza.erledigtAm && Math.abs(new Date(pizza.eingetragenAm) - Date.now()) < 5000, "Eintragen mit Standard-Haltbarkeit und gewählter Portion");
  pruefe(titel(offen).join() === "Joghurt,Grenze,Suppe,Milch,Pizza,Käse", "Neuer Eintrag nach Fälligkeit einsortiert (48 Std)");
  pruefe(m.querySelector(".tage").value === "2" && m.querySelector('.neu .portionen input:checked').value === "mittel", "Formular springt auf Standardwerte zurück");
  m.querySelector(".titel-eingabe").value = "Ungültig";
  m.querySelector(".tage").value = "0";
  m.querySelector(".neu").requestSubmit();
  pruefe(!finde("Ungültig"), "Haltbarkeit 0 wird abgelehnt");
  m.querySelector(".tage").value = "2";

  // Bearbeiten: Milch (vor 10 Std) auf 0,5 Tage → Hälfte 6 Std überschritten, Ablauf erst bei 12 Std → gelb
  knopf(zeile(offen, "Milch"), /✎/).click();
  const form = offen.querySelector("li.bearbeiten form");
  pruefe(!!form && document.activeElement === form.querySelector("input"), "Bearbeiten öffnet Formular mit Fokus");
  form.querySelectorAll("input")[1].value = "0.5";
  form.querySelector('input[value="kind"]').checked = true;
  const vorher = finde("Milch").eingetragenAm;
  form.requestSubmit();
  pruefe(finde("Milch").tage === 0.5 && finde("Milch").portion === "kind" && finde("Milch").eingetragenAm === vorher, "Bearbeitet: Haltbarkeit und Portion, Eintragszeit bleibt");
  pruefe(farbe(offen, "Milch") === "gelb" && titel(offen)[0] === "Milch", "Farbe und Reihenfolge neu berechnet (Milch jetzt zuerst fällig, gelb)");

  // Zurückholen behält die ursprüngliche Eintragszeit
  const eingetragen = finde("Hähnchen").eingetragenAm;
  knopf(zeile(erledigt, "Hähnchen"), /↺/).click();
  pruefe(!finde("Hähnchen").erledigtAm && finde("Hähnchen").eingetragenAm === eingetragen && farbe(offen, "Hähnchen") === "rot", "↺ holt zurück, Eintragszeit bleibt, weiter rot");

  // Abgelaufene bleiben bis zum manuellen Löschen
  pruefe(!!finde("Hähnchen"), "Abgelaufener Eintrag wird nicht automatisch entfernt");
  knopf(zeile(offen, "Hähnchen"), /🗑/).click();
  pruefe(!finde("Hähnchen") && !titel(offen).includes("Hähnchen"), "Manuell löschen");

  // Zeit vergeht: Eintragszeit zurückdatieren und neu zeichnen lassen
  const liste = daten();
  liste.find((e) => e.titel === "Käse").eingetragenAm = vorStd(7 * 24 + 1);
  Test.setze("kuehlschrank", { eintraege: liste });
  window.dispatchEvent(new Event("kuehlschrank-geaendert"));
  pruefe(farbe(offen, "Käse") === "rot" && titel(offen)[0] === "Käse", "Nach Ablauf wird ein Eintrag rot und rückt nach oben");

  // Feed-Sonderfälle
  await gehe("");
  pruefe(titel(k)[0] === "Käse" && /1 abgelaufen$/.test(kopf()), "Feed ist synchron: " + kopf());
  Test.setze("kuehlschrank", { eintraege: [eintrag("x", "Weg", 2, 1, "mittel", 0)] });
  window.dispatchEvent(new Event("kuehlschrank-geaendert"));
  pruefe(/Kühlschrank ist leer/.test(k.textContent) && kopf() === "🧊 Kühlschrank", "Alles entnommen: „Kühlschrank ist leer“");
  Test.setze("kuehlschrank", { eintraege: [] });
  window.dispatchEvent(new Event("kuehlschrank-geaendert"));
  pruefe(/Noch nichts eingetragen/.test(k.textContent) && k.querySelector('a[href="#modul/kuehlschrank"]'), "Ohne Einträge: Hinweis mit Link zum Modul");
});
