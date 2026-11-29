// Modul Wiederkehrende Aufgaben: Intervalllogik, Feed-Karte, Modulansicht (ohne Netz)
const z = Test.datum;
Test.setze("aufgaben", { aufgaben: [
  { id: "1", titel: "Bad putzen", intervall: 7, angelegtAm: z(30), erledigtAm: z(7) },     // heute wieder offen
  { id: "2", titel: "Müll", intervall: 7, angelegtAm: z(30), erledigtAm: z(3) },           // noch 4 Tage
  { id: "3", titel: "Pflanzen gießen", intervall: 2, angelegtAm: z(30), erledigtAm: z(1) }, // morgen wieder offen
  { id: "4", titel: "Staub wischen", intervall: 3, angelegtAm: z(30), erledigtAm: z(10) },  // seit 7 Tagen fällig
  { id: "5", titel: "Fenster", intervall: 30, angelegtAm: z(2), erledigtAm: null },
  { id: "6", titel: "Keller", intervall: 30, angelegtAm: z(1), erledigtAm: null },
  { id: "7", titel: "Wäsche", intervall: 4, angelegtAm: z(0), erledigtAm: null },
] });

Test.szenario(async ({ pruefe, log, warte, knopf, gehe }) => {
  const HEUTE = z(0);
  const $ = (id) => document.getElementById(id);
  const aufgabe = (t) => Test.lies("aufgaben").aufgaben.find((a) => a.titel === t);
  const titel = (root) => [...root.querySelectorAll("li .titel")].map((s) => s.textContent);
  const zeile = (root, t) => [...root.querySelectorAll("li")].find((li) => li.querySelector(".titel")?.textContent === t);
  const info = (root, t) => zeile(root, t).querySelector(".info").textContent;
  const haken = async (root, t) => { zeile(root, t).querySelector("input").click(); await warte(500); };

  // ---- Feed ----
  $("hinzufuegen").click();
  knopf($("auswahl-liste"), /Aufgaben/).click();
  const karte = document.querySelector(".karte");
  pruefe(!$("auswahl").open && !!karte, "Karte wird ohne zweiten Schritt hinzugefügt");
  const k = karte.querySelector(".m-aufgaben");
  const kopf = () => karte.querySelector("h2").textContent.trim();
  log("Feed:", titel(k).join(", "), "|", kopf());
  pruefe(titel(k).join() === "Staub wischen,Fenster,Keller,Bad putzen,Wäsche", "Feed zeigt nur offene, am längsten fällige zuerst");
  pruefe(kopf() === "✅ Wiederkehrende Aufgaben · 5 offen", "Kartenkopf mit Modulname und Anzahl offener Aufgaben");
  const ul = k.querySelector("ul"), zeilenHoehe = ul.querySelector("li").getBoundingClientRect().height;
  pruefe(Math.abs(ul.clientHeight / zeilenHoehe - 3) < 0.05 && ul.scrollHeight > ul.clientHeight && getComputedStyle(ul).overflowY === "auto",
    "Genau 3 Aufgaben sichtbar, Rest scrollbar");

  await haken(k, "Bad putzen");
  pruefe(aufgabe("Bad putzen").erledigtAm === HEUTE, "Abhaken im Feed speichert das heutige Datum");
  pruefe(!titel(k).includes("Bad putzen") && /· 4 offen$/.test(kopf()), "Abgehakte Aufgabe verschwindet aus dem Feed");

  // ---- Modulansicht ----
  await gehe("#modul/aufgaben");
  const m = $("modul-inhalt");
  const offen = m.querySelector("ul.offen"), erledigt = m.querySelector("ul.erledigt");
  log("Offen:", titel(offen).join(", "));
  log("Erledigt:", titel(erledigt).map((t) => t + " [" + info(erledigt, t) + "]").join(" | "));
  pruefe(m.querySelector(".kopf-offen").textContent === "Offen (4)" && m.querySelector(".kopf-erledigt").textContent === "Erledigt (3)", "Überschriften mit Anzahl");
  pruefe(/^noch 7 Tage/.test(info(erledigt, "Bad putzen")), "Heute abgehakt, 7 Tage: noch 7 Tage (Intervall startet beim Abhaken)");
  pruefe(/^noch 4 Tage/.test(info(erledigt, "Müll")), "Vor 3 Tagen abgehakt, 7 Tage: noch 4 Tage");
  pruefe(/^morgen wieder offen/.test(info(erledigt, "Pflanzen gießen")), "Gestern abgehakt, 2 Tage: morgen wieder offen");
  pruefe(/seit 7 Tagen fällig/.test(info(offen, "Staub wischen")), "Vor 10 Tagen abgehakt, 3 Tage: seit 7 Tagen fällig");
  pruefe(!/fällig/.test(info(offen, "Fenster")), "Nie erledigt: kein Fällig-Hinweis");
  pruefe(zeile(erledigt, "Müll").querySelector("input").checked && !zeile(offen, "Fenster").querySelector("input").checked, "Checkboxen zeigen den Status");

  // anlegen
  m.querySelector(".titel-eingabe").value = "Blumen düngen";
  m.querySelector(".intervall").value = "14";
  m.querySelector(".neu").requestSubmit();
  pruefe(aufgabe("Blumen düngen")?.intervall === 14 && aufgabe("Blumen düngen").erledigtAm === null && titel(offen).includes("Blumen düngen"), "Neue Aufgabe ist angelegt und offen");
  m.querySelector(".titel-eingabe").value = "Ungültig";
  m.querySelector(".intervall").value = "0";
  m.querySelector(".neu").requestSubmit();
  pruefe(!aufgabe("Ungültig"), "Intervall 0 wird abgelehnt");
  pruefe(/· 5 offen$/.test(kopf()), "Feed-Karte zählt die neue Aufgabe mit");

  // bearbeiten: Intervall 7 -> 3, vor 3 Tagen erledigt -> sofort wieder offen
  knopf(zeile(erledigt, "Müll"), /✎/).click();
  const form = erledigt.querySelector("li.bearbeiten form");
  pruefe(!!form && document.activeElement === form.querySelector("input"), "Bearbeiten öffnet Formular mit Fokus im Titel");
  form.querySelectorAll("input")[0].value = "Müll rausbringen";
  form.querySelectorAll("input")[1].value = "3";
  form.requestSubmit();
  pruefe(aufgabe("Müll rausbringen")?.intervall === 3 && titel(offen).includes("Müll rausbringen"), "Bearbeitet: neuer Titel, kürzeres Intervall macht sie wieder offen");
  knopf(zeile(offen, "Fenster"), /✎/).click();
  knopf(offen, /Abbrechen/).click();
  pruefe(!m.querySelector("li.bearbeiten") && titel(offen).includes("Fenster"), "Bearbeiten abbrechen");

  // zurücksetzen, abhaken, löschen
  knopf(zeile(erledigt, "Pflanzen gießen"), /↺/).click();
  pruefe(aufgabe("Pflanzen gießen").erledigtAm === null && titel(offen).includes("Pflanzen gießen"), "↺ setzt sofort zurück");
  await haken(erledigt, "Bad putzen");
  pruefe(aufgabe("Bad putzen").erledigtAm === null && titel(offen).includes("Bad putzen"), "Haken entfernen setzt zurück");
  await haken(offen, "Keller");
  pruefe(aufgabe("Keller").erledigtAm === HEUTE && titel(erledigt).includes("Keller"), "Abhaken in der Modulansicht");
  knopf(zeile(offen, "Wäsche"), /🗑/).click();
  pruefe(!aufgabe("Wäsche") && !titel(offen).includes("Wäsche"), "Löschen");

  // Feed ist synchron
  await gehe("");
  const offenLaut = [...titel(offen)].sort().join();
  pruefe([...titel(k)].sort().join() === offenLaut, "Feed zeigt nach Änderungen genau die offenen: " + titel(k).join(", "));

  // Sonderfälle der Feed-Karte
  Test.setze("aufgaben", { aufgaben: [] });
  window.dispatchEvent(new Event("aufgaben-geaendert"));
  pruefe(/Noch keine Aufgaben angelegt/.test(k.textContent) && k.querySelector('a[href="#modul/aufgaben"]'), "Ohne Aufgaben: Hinweis mit Link zum Modul");
  Test.setze("aufgaben", { aufgaben: [{ id: "x", titel: "Fertig", intervall: 5, angelegtAm: HEUTE, erledigtAm: HEUTE }] });
  window.dispatchEvent(new Event("aufgaben-geaendert"));
  pruefe(/Keine offenen Aufgaben/.test(k.textContent) && !/offen$/.test(kopf()), "Alles erledigt: „Keine offenen Aufgaben“");
});
