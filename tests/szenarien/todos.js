// Modul Einmalige To-dos: Feed-Karte, Modulansicht, nur die letzten 5 erledigten (ohne Netz)
const vor = (tage, stunden = 0) => new Date(Date.now() - tage * 864e5 - stunden * 36e5).toISOString();
Test.setze("todos", { todos: [
  { id: "a", titel: "Steuer", angelegtAm: vor(3), erledigtAm: null },
  { id: "b", titel: "Arzttermin", angelegtAm: vor(2), erledigtAm: null },
  { id: "c", titel: "Geschenk kaufen", angelegtAm: vor(1), erledigtAm: null },
  { id: "d", titel: "Reifen wechseln", angelegtAm: vor(0, 1), erledigtAm: null },
  { id: "e", titel: "Erledigt 1", angelegtAm: vor(9), erledigtAm: vor(1) },  // neuestes erledigtes
  { id: "f", titel: "Erledigt 2", angelegtAm: vor(9), erledigtAm: vor(2) },
  { id: "g", titel: "Erledigt 3", angelegtAm: vor(9), erledigtAm: vor(3) },
  { id: "h", titel: "Erledigt 4", angelegtAm: vor(9), erledigtAm: vor(4) },
  { id: "i", titel: "Erledigt 5", angelegtAm: vor(9), erledigtAm: vor(5) },  // ältestes erledigtes
] });

Test.szenario(async ({ pruefe, log, warte, knopf, gehe }) => {
  const $ = (id) => document.getElementById(id);
  const todos = () => Test.lies("todos").todos;
  const todo = (t) => todos().find((x) => x.titel === t);
  const titel = (root) => [...root.querySelectorAll("li .titel")].map((s) => s.textContent);
  const zeile = (root, t) => [...root.querySelectorAll("li")].find((li) => li.querySelector(".titel")?.textContent === t);
  const haken = async (root, t) => { zeile(root, t).querySelector("input").click(); await warte(500); };

  // ---- Feed ----
  $("hinzufuegen").click();
  knopf($("auswahl-liste"), /Einmalige/).click();
  const karte = document.querySelector(".karte");
  pruefe(!$("auswahl").open && !!karte, "Karte wird ohne zweiten Schritt hinzugefügt");
  const k = karte.querySelector(".m-todos");
  const kopf = () => karte.querySelector("h2").textContent.trim();
  log("Feed:", titel(k).join(", "), "|", kopf());
  pruefe(titel(k).join() === "Steuer,Arzttermin,Geschenk kaufen,Reifen wechseln", "Feed zeigt nur offene, älteste zuerst");
  pruefe(kopf() === "📝 Einmalige To-dos · 4 offen", "Kartenkopf mit Modulname und Anzahl offener To-dos");
  const ul = k.querySelector("ul"), zeilenHoehe = ul.querySelector("li").getBoundingClientRect().height;
  pruefe(Math.abs(ul.clientHeight / zeilenHoehe - 3) < 0.05 && ul.scrollHeight > ul.clientHeight, "Genau 3 To-dos sichtbar, Rest scrollbar");

  await haken(k, "Steuer");
  pruefe(!!todo("Steuer").erledigtAm && !titel(k).includes("Steuer") && /· 3 offen$/.test(kopf()), "Abhaken im Feed: verschwindet, bleibt erledigt");
  const erledigtGespeichert = todos().filter((x) => x.erledigtAm).map((x) => x.titel);
  pruefe(erledigtGespeichert.length === 5 && !todo("Erledigt 5"), "Es bleiben nur 5 erledigte gespeichert, das älteste wird gelöscht");

  // ---- Modulansicht ----
  await gehe("#modul/todos");
  const m = $("modul-inhalt");
  const offen = m.querySelector("ul.offen"), erledigt = m.querySelector("ul.erledigt");
  log("Offen:", titel(offen).join(", "));
  log("Erledigt:", titel(erledigt).map((t) => t + " [" + zeile(erledigt, t).querySelector(".info").textContent + "]").join(" | "));
  pruefe(m.querySelector(".kopf-offen").textContent === "Offen (3)", "Überschrift Offen (3)");
  pruefe(m.querySelector(".kopf-erledigt").textContent === "Zuletzt erledigt (5 von max. 5)", "Überschrift Zuletzt erledigt (5 von max. 5)");
  pruefe(titel(erledigt).join() === "Steuer,Erledigt 1,Erledigt 2,Erledigt 3,Erledigt 4", "Erledigte: zuletzt erledigte zuerst");
  pruefe(/^erledigt am \d\d\.\d\d\.$/.test(zeile(erledigt, "Steuer").querySelector(".info").textContent), "Erledigte zeigen das Datum");
  pruefe(/^seit \d\d\.\d\d\.$/.test(zeile(offen, "Arzttermin").querySelector(".info").textContent), "Offene zeigen das Anlagedatum");
  pruefe(!m.querySelector(".intervall"), "Kein Intervall-Feld");

  // zurücksetzen
  knopf(zeile(erledigt, "Erledigt 1"), /↺/).click();
  pruefe(!todo("Erledigt 1").erledigtAm && titel(offen).includes("Erledigt 1") && titel(erledigt).length === 4, "↺ setzt zurück");
  pruefe(!titel(erledigt).includes("Erledigt 5"), "Gelöschtes altes To-do taucht nicht wieder auf");
  await haken(erledigt, "Steuer");
  pruefe(!todo("Steuer").erledigtAm && titel(offen).includes("Steuer"), "Haken entfernen setzt zurück");

  // anlegen, bearbeiten, löschen
  m.querySelector(".titel-eingabe").value = "Fahrrad reparieren";
  m.querySelector(".neu").requestSubmit();
  pruefe(todo("Fahrrad reparieren")?.erledigtAm === null && titel(offen).at(-1) === "Fahrrad reparieren", "Neues To-do steht am Ende der offenen");
  knopf(zeile(offen, "Arzttermin"), /✎/).click();
  const form = offen.querySelector("li.bearbeiten form");
  pruefe(!!form && document.activeElement === form.querySelector("input"), "Bearbeiten öffnet Formular mit Fokus");
  form.querySelector("input").value = "Zahnarzttermin";
  form.requestSubmit();
  pruefe(!!todo("Zahnarzttermin") && !todo("Arzttermin") && titel(offen).includes("Zahnarzttermin"), "Titel geändert");
  knopf(zeile(offen, "Geschenk kaufen"), /🗑/).click();
  pruefe(!todo("Geschenk kaufen") && !titel(offen).includes("Geschenk kaufen"), "Löschen");

  // mehr als 5 erledigte im Speicher (z. B. ältere Daten): es werden trotzdem nur 5 angezeigt
  Test.setze("todos", { todos: Array.from({ length: 8 }, (_, n) => ({ id: "x" + n, titel: "Alt " + n, angelegtAm: vor(20), erledigtAm: vor(n + 1) })) });
  window.dispatchEvent(new Event("todos-geaendert"));
  pruefe(titel(erledigt).join() === "Alt 0,Alt 1,Alt 2,Alt 3,Alt 4", "Bei mehr als 5 Erledigten werden nur die 5 neuesten angezeigt");

  // Feed-Sonderfälle
  await gehe("");
  pruefe(/Keine offenen To-dos/.test(k.textContent) && !/offen$/.test(kopf()), "Alles erledigt: „Keine offenen To-dos“");
  Test.setze("todos", { todos: [] });
  window.dispatchEvent(new Event("todos-geaendert"));
  pruefe(/Noch keine To-dos angelegt/.test(k.textContent) && k.querySelector('a[href="#modul/todos"]'), "Ohne To-dos: Hinweis mit Link zum Modul");
});
