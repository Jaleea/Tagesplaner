// Reihenfolge im Feed per Ziehgriff und Tastatur (ohne Netz)
// Drei Aufgaben-Karten als Platzhalter – sie brauchen keine Schnittstelle.
Test.setze("tagesplaner_feed", ["A", "B", "C"].map((id) => ({ id, modul: "aufgaben", einstellungen: {} })));

Test.szenario(async ({ pruefe, warte }) => {
  const karte = (id) => document.querySelector(`.karte[data-id="${id}"]`);
  const anzeige = () => [...document.querySelectorAll(".karte")].map((k) => k.dataset.id).join("");
  const gespeichert = () => Test.lies("tagesplaner_feed").map((e) => e.id).join("");
  const mitte = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };

  // Zieht die Karte id am Griff bis zur Bildschirmhöhe zielY (simulierte Maus)
  async function ziehe(id, zielY) {
    const g = karte(id).querySelector(".griff");
    const r = g.getBoundingClientRect();
    const x = r.left + r.width / 2, y0 = r.top + r.height / 2;
    const ev = (typ, y) => g.dispatchEvent(new PointerEvent(typ, {
      bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y,
    }));
    ev("pointerdown", y0);
    const imZiehmodus = karte(id).classList.contains("zieht");
    for (let i = 1; i <= 8; i++) { ev("pointermove", y0 + (zielY - y0) * i / 8); await warte(20); }
    const folgt = /translateY/.test(karte(id).style.transform);
    ev("pointerup", zielY);
    pruefe(imZiehmodus && folgt && !karte(id).style.transform && !karte(id).classList.contains("zieht"),
      "  " + id + ": Ziehmodus, folgt dem Zeiger, danach zurückgesetzt");
  }

  const kopf = karte("A").querySelector(".karte-kopf");
  pruefe(kopf.firstElementChild.classList.contains("griff") && kopf.firstElementChild.textContent === "⠿", "Griff ⠿ ganz links im Kartenkopf");
  pruefe(getComputedStyle(kopf.firstElementChild).touchAction === "none", "Griff verhindert Scrollen bei Touch");
  pruefe(anzeige() === "ABC", "Start: ABC");

  await ziehe("A", mitte(karte("C")) + 5);
  pruefe(anzeige() === "BCA" && gespeichert() === "BCA", "A nach ganz unten: " + anzeige() + " (gespeichert " + gespeichert() + ")");
  await ziehe("A", mitte(karte("B")) - 5);
  pruefe(anzeige() === "ABC" && gespeichert() === "ABC", "A wieder nach oben: " + anzeige());
  await ziehe("C", mitte(karte("B")) - 5);
  pruefe(anzeige() === "ACB" && gespeichert() === "ACB", "C eine Position hoch: " + anzeige());
  await ziehe("B", mitte(karte("B")) + 3);
  pruefe(anzeige() === "ACB", "Kleine Bewegung ändert nichts: " + anzeige());

  const g = karte("A").querySelector(".griff");
  const taste = (key) => g.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  g.focus();
  taste("ArrowDown");
  pruefe(anzeige() === "CAB" && gespeichert() === "CAB" && document.activeElement === g, "Pfeil runter: " + anzeige() + ", Fokus bleibt");
  taste("ArrowUp"); taste("ArrowUp");
  pruefe(anzeige() === "ACB", "Pfeil hoch, oben bleibt oben: " + anzeige());
});
