// ---- Kern: Feed, Modulübersicht und Modulansichten ----
//
// Ein Modul registriert sich mit:
//   Tagesplaner.registriereModul({
//     id: "eindeutig",                 // wird im Feed gespeichert, nicht mehr ändern
//     name: "Anzeigename",
//     beschreibung: "Kurztext",
//     symbol: "🚆",
//
//     // Pflicht: kompakte Karte im Feed. ctx: instanzId, einstellungen(),
//     // speichereEinstellungen(obj), setzeUntertitel(text)
//     feedKarte(container, ctx) { return { aktualisieren() {}, beenden() {} }; },  // beides optional
//
//     // Optional: Vollansicht unter „Module“
//     ansicht(container) { return { beenden() {} }; },
//
//     // Optional: Auswahl beim „Element hinzufügen“. Ohne feedOptionen wird direkt hinzugefügt.
//     feedOptionen() { return [{ titel, text, einstellungen, imFeed }]; },
//     feedOptionenLeer: "Text, wenn feedOptionen() nichts liefert",
//   });
//
// Module können den Feed über Tagesplaner.feed bearbeiten: eintraege(modulId), hinzufuegen(modulId, einstellungen), entfernen(id)

const Tagesplaner = (() => {
  const FEED_KEY = "tagesplaner_feed";
  const module = new Map();    // id -> Moduldefinition
  const instanzen = new Map(); // Karten-id -> Rückgabe von feedKarte()
  let offeneAnsicht = null;    // Rückgabe von ansicht() der gerade geöffneten Modulansicht

  const $ = (id) => document.getElementById(id);

  function el(tag, text, klasse) {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (klasse) e.className = klasse;
    return e;
  }

  function knopf(text, titel, aktion, klasse) {
    const b = el("button", text, klasse);
    b.type = "button";
    b.title = titel;
    b.setAttribute("aria-label", titel);
    b.onclick = aktion;
    return b;
  }

  function registriereModul(def) {
    if (!def?.id || typeof def.feedKarte !== "function") throw new Error("Modul braucht id und feedKarte()");
    module.set(def.id, def);
  }

  // ================= Speicher: [{ id, modul, einstellungen }] in Feed-Reihenfolge =================

  function ladeFeed() {
    try {
      const f = JSON.parse(localStorage.getItem(FEED_KEY));
      if (Array.isArray(f)) return f;
    } catch { /* leer oder nicht lesbar */ }
    return [];
  }

  function schreibeFeed(f) {
    try { localStorage.setItem(FEED_KEY, JSON.stringify(f)); }
    catch { alert("Speichern im Browser nicht möglich."); }
  }

  const neueId = () => crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
  const karteMitId = (id) => [...$("feed").children].find((k) => k.dataset.id === id);

  function aktualisiereLeer() {
    $("leer").hidden = $("feed").children.length > 0;
  }

  // Reihenfolge aus dem DOM übernehmen (nach Verschieben)
  function speichereReihenfolge() {
    const nachId = new Map(ladeFeed().map((e) => [e.id, e]));
    const ids = [...$("feed").children].map((k) => k.dataset.id);
    schreibeFeed(ids.map((id) => nachId.get(id)).filter(Boolean));
  }

  // ---- Verschieben per Ziehgriff (Maus und Touch über Pointer-Events) ----
  // Die Karte folgt dem Zeiger; sobald sie die Mitte einer Nachbarkarte überquert, tauscht sie im DOM den Platz.
  function starteZiehen(e, karte) {
    if (e.button !== 0) return;
    e.preventDefault();
    const griff = e.currentTarget;
    try { griff.setPointerCapture(e.pointerId); } catch { /* ältere Browser: Ereignisse kommen dann nur über dem Griff an */ }
    const anker = e.clientY - karte.getBoundingClientRect().top; // Abstand Zeiger <-> Kartenoberkante
    const mitte = (k) => { const r = k.getBoundingClientRect(); return r.top + r.height / 2; };
    karte.classList.add("zieht");
    document.body.classList.add("ziehen");

    const bewege = (ev) => {
      const y = ev.clientY;
      while (karte.nextElementSibling && y > mitte(karte.nextElementSibling)) karte.nextElementSibling.after(karte);
      while (karte.previousElementSibling && y < mitte(karte.previousElementSibling)) karte.previousElementSibling.before(karte);
      karte.style.transform = "";
      karte.style.transform = "translateY(" + (y - anker - karte.getBoundingClientRect().top) + "px)";
      // am Bildschirmrand mitscrollen
      if (y < 60) window.scrollBy(0, -12);
      else if (y > window.innerHeight - 60) window.scrollBy(0, 12);
    };
    const ende = () => {
      griff.removeEventListener("pointermove", bewege);
      griff.removeEventListener("pointerup", ende);
      griff.removeEventListener("pointercancel", ende);
      karte.style.transform = "";
      karte.classList.remove("zieht");
      document.body.classList.remove("ziehen");
      speichereReihenfolge();
    };
    griff.addEventListener("pointermove", bewege);
    griff.addEventListener("pointerup", ende);
    griff.addEventListener("pointercancel", ende);
  }

  // Tastatur: Griff fokussieren, dann Pfeil hoch/runter
  function zieheMitTasten(e, karte) {
    if (e.key === "ArrowUp" && karte.previousElementSibling) karte.previousElementSibling.before(karte);
    else if (e.key === "ArrowDown" && karte.nextElementSibling) karte.nextElementSibling.after(karte);
    else return;
    e.preventDefault();
    e.currentTarget.focus();
    speichereReihenfolge();
  }

  // ================= Feed-Karten =================

  function baueKarte(eintrag) {
    const def = module.get(eintrag.modul);
    const karte = el("article", undefined, "karte");
    karte.dataset.id = eintrag.id;

    const titel = el("h2", def ? def.symbol + " " + def.name : "Unbekanntes Modul");
    const untertitel = el("span", "", "untertitel");
    titel.append(" ", untertitel);

    let api = {};
    const neuLaden = knopf("↻", "Aktualisieren", () => api.aktualisieren?.());
    const tools = el("div", undefined, "karte-tools");
    tools.append(
      neuLaden,
      knopf("✕", "Aus dem Feed entfernen", () => {
        if (confirm("Dieses Element aus dem Feed entfernen?")) feed.entfernen(eintrag.id);
      }),
    );

    const griff = knopf("⠿", "Ziehen zum Verschieben (oder Pfeiltasten)", null, "griff");
    griff.addEventListener("pointerdown", (e) => starteZiehen(e, karte));
    griff.addEventListener("keydown", (e) => zieheMitTasten(e, karte));

    const kopf = el("header", undefined, "karte-kopf");
    kopf.append(griff, titel, tools);
    const inhalt = el("div", undefined, "karte-inhalt");
    karte.append(kopf, inhalt);

    const ctx = {
      instanzId: eintrag.id,
      einstellungen: () => ({ ...(ladeFeed().find((e) => e.id === eintrag.id)?.einstellungen ?? {}) }),
      speichereEinstellungen: (obj) => {
        const f = ladeFeed();
        const e = f.find((x) => x.id === eintrag.id);
        if (e) { e.einstellungen = obj; schreibeFeed(f); }
      },
      setzeUntertitel: (t) => { untertitel.textContent = t ? "· " + t : ""; },
    };

    if (!def) {
      inhalt.append(el("p", "Das Modul „" + eintrag.modul + "“ ist nicht (mehr) verfügbar.", "fehler"));
    } else {
      try { api = def.feedKarte(inhalt, ctx) || {}; }
      catch (err) { inhalt.append(el("p", "Fehler beim Laden des Moduls: " + err.message, "fehler")); }
    }
    neuLaden.hidden = typeof api.aktualisieren !== "function";
    instanzen.set(eintrag.id, api);
    return karte;
  }

  // Schnittstelle für Module
  const feed = {
    eintraege: (modulId) => ladeFeed()
      .filter((e) => !modulId || e.modul === modulId)
      .map((e) => ({ id: e.id, modul: e.modul, einstellungen: { ...e.einstellungen } })),

    hinzufuegen(modulId, einstellungen = {}) {
      const eintrag = { id: neueId(), modul: modulId, einstellungen };
      schreibeFeed([...ladeFeed(), eintrag]);
      $("feed").append(baueKarte(eintrag));
      aktualisiereLeer();
      return eintrag.id;
    },

    entfernen(id) {
      instanzen.get(id)?.beenden?.();
      instanzen.delete(id);
      karteMitId(id)?.remove();
      schreibeFeed(ladeFeed().filter((e) => e.id !== id));
      aktualisiereLeer();
    },
  };

  // ================= Auswahllisten (Dialog und Modulübersicht) =================

  function auswahlEintrag({ symbol, titel, text, deaktiviert, aktion }) {
    const b = el("button");
    b.type = "button";
    b.disabled = !!deaktiviert;
    const t = el("span");
    t.append(el("strong", titel));
    if (text) t.append(el("small", text));
    if (symbol) b.append(el("span", symbol, "symbol"));
    b.append(t);
    b.onclick = aktion;
    const li = el("li");
    li.append(b);
    return li;
  }

  function setzeDialog(titel, hinweis, eintraege, zurueck) {
    $("auswahl-titel").textContent = titel;
    $("auswahl-hinweis").textContent = hinweis;
    $("auswahl-hinweis").hidden = !hinweis;
    $("auswahl-zurueck").hidden = !zurueck;
    $("auswahl-liste").replaceChildren(...eintraege.map(auswahlEintrag));
  }

  function zeigeModulAuswahl() {
    setzeDialog("Element hinzufügen", "", [...module.values()].map((def) => ({
      symbol: def.symbol, titel: def.name, text: def.beschreibung,
      aktion: () => (def.feedOptionen ? zeigeOptionen(def) : fuegeAusDialogHinzu(def.id, {})),
    })), false);
  }

  function zeigeOptionen(def) {
    const optionen = def.feedOptionen();
    const eintraege = optionen.map((o) => ({
      titel: o.titel, text: o.imFeed ? "bereits im Feed" : o.text, deaktiviert: o.imFeed,
      aktion: () => fuegeAusDialogHinzu(def.id, o.einstellungen),
    }));
    if (!optionen.length && def.ansicht) {
      eintraege.push({ symbol: "→", titel: "Modul öffnen", aktion: () => { $("auswahl").close(); location.hash = "#modul/" + def.id; } });
    }
    setzeDialog(def.symbol + " " + def.name,
      optionen.length ? "Was soll im Feed angezeigt werden?" : (def.feedOptionenLeer ?? "Nichts zur Auswahl vorhanden."),
      eintraege, true);
  }

  function fuegeAusDialogHinzu(modulId, einstellungen) {
    $("auswahl").close();
    const id = feed.hinzufuegen(modulId, einstellungen);
    karteMitId(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ================= Ansichten: #  ·  #module  ·  #modul/<id> =================

  function zeigeModulseite() {
    const mitAnsicht = [...module.values()].filter((def) => def.ansicht);
    $("modulseite").replaceChildren(...mitAnsicht.map((def) => auswahlEintrag({
      symbol: def.symbol, titel: def.name, text: def.beschreibung,
      aktion: () => { location.hash = "#modul/" + def.id; },
    })));
  }

  function route() {
    offeneAnsicht?.beenden?.();
    offeneAnsicht = null;
    $("modul-inhalt").replaceChildren();

    let sicht = "feed";
    const h = location.hash;
    if (h.startsWith("#modul/")) {
      const def = module.get(decodeURIComponent(h.slice(7)));
      if (def?.ansicht) {
        sicht = "modul";
        $("modul-titel").textContent = def.symbol + " " + def.name;
        try { offeneAnsicht = def.ansicht($("modul-inhalt")) || {}; }
        catch (err) { $("modul-inhalt").append(el("p", "Fehler beim Laden des Moduls: " + err.message, "fehler")); }
      } else sicht = "module";
    } else if (h === "#module") sicht = "module";
    if (sicht === "module") zeigeModulseite();

    for (const s of ["feed", "module", "modul"]) $("sicht-" + s).hidden = s !== sicht;
    document.querySelectorAll(".nav a").forEach((a) => {
      const aktiv = a.dataset.sicht === (sicht === "feed" ? "feed" : "module");
      if (aktiv) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }

  function start() {
    $("datum").textContent = new Date().toLocaleDateString("de-DE", {
      weekday: "long", day: "numeric", month: "long", year: "numeric",
    });
    $("hinzufuegen").onclick = () => { zeigeModulAuswahl(); $("auswahl").showModal(); };
    $("auswahl-zurueck").onclick = zeigeModulAuswahl;
    for (const eintrag of ladeFeed()) $("feed").append(baueKarte(eintrag));
    aktualisiereLeer();
    window.addEventListener("hashchange", route);
    route();

    // PWA: Service Worker registrieren (funktioniert nur über https:// oder localhost)
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  // Modul-Skripte stehen nach app.js und laufen vor DOMContentLoaded – sie sind dann alle registriert.
  document.addEventListener("DOMContentLoaded", start);

  return { registriereModul, el, feed };
})();
