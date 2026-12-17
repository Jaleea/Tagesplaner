// ---- Modul: Kühlschrank (id "kuehlschrank") ----
//
// Lebensmittel mit Haltbarkeit: „verdorben in Y Tagen“ ab dem Zeitpunkt des Eintragens, gerechnet in Stunden.
// Ab der Hälfte der Zeit wird der Eintrag gelb, ab Ablauf rot. Offene Einträge bleiben, bis sie abgehakt
// (entnommen/gegessen) oder gelöscht werden. Von den abgehakten bleiben nur die letzten ERLEDIGTE_MAX erhalten.
(() => {
  const { el } = Tagesplaner;

  const SPEICHER_KEY = "kuehlschrank";
  const SPEICHER_EVENT = "kuehlschrank-geaendert";
  const STANDARD_TAGE = 2;
  const ERLEDIGTE_MAX = 5;
  const ANIMATION_MS = 350;
  const STUNDE = 36e5;
  const PORTIONEN = { kind: "Kind", mittel: "mittelgroß", gross: "groß" };
  const STANDARD_PORTION = "mittel";

  // ================= Speicher: { eintraege: [{ id, titel, tage, portion, eingetragenAm, erledigtAm }] } =================

  function lade() {
    try {
      const s = JSON.parse(localStorage.getItem(SPEICHER_KEY));
      if (Array.isArray(s?.eintraege)) return s.eintraege;
    } catch { /* leer oder nicht lesbar */ }
    return [];
  }

  function speichere(liste) {
    try { localStorage.setItem(SPEICHER_KEY, JSON.stringify({ eintraege: liste })); }
    catch { alert("Speichern im Browser nicht möglich."); return; }
    window.dispatchEvent(new Event(SPEICHER_EVENT));
  }

  function aendere(id, fn) {
    const liste = lade();
    const e = liste.find((x) => x.id === id);
    if (e) { fn(e); speichere(liste); }
  }

  const neueId = () => crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
  const neuesteZuerst = (a, b) => b.erledigtAm.localeCompare(a.erledigtAm);

  // ================= Haltbarkeit =================

  const faelligAm = (e) => new Date(e.eingetragenAm).getTime() + e.tage * 24 * STUNDE;
  const gelbAb = (e) => new Date(e.eingetragenAm).getTime() + e.tage * 12 * STUNDE;

  // "rot" = abgelaufen, "gelb" = mehr als die Hälfte der Zeit vorbei, "" = frisch
  function zustand(e, jetzt = Date.now()) {
    if (jetzt >= faelligAm(e)) return "rot";
    if (jetzt >= gelbAb(e)) return "gelb";
    return "";
  }

  function dauerText(ms) {
    const min = Math.floor(ms / 6e4);
    if (min < 60) return Math.max(min, 1) + " Min";
    const std = Math.floor(ms / STUNDE), t = Math.floor(std / 24), h = std % 24;
    if (!t) return std + " Std";
    return t + (t === 1 ? " Tag" : " Tage") + (h ? " " + h + " Std" : "");
  }

  function restText(e, jetzt = Date.now()) {
    const ms = faelligAm(e) - jetzt;
    return ms > 0 ? "noch " + dauerText(ms) : "seit " + dauerText(-ms) + " abgelaufen";
  }

  const zeitpunkt = (iso) => new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const tageText = (n) => String(n).replace(".", ",") + (n === 1 ? " Tag" : " Tagen");
  const haltbarText = (n) => "haltbar " + String(n).replace(".", ",") + (n === 1 ? " Tag" : " Tage");

  // Zuerst fällige zuerst (abgelaufene stehen damit oben)
  const offene = () => lade().filter((e) => !e.erledigtAm).sort((a, b) => faelligAm(a) - faelligAm(b) || a.titel.localeCompare(b.titel, "de"));
  const erledigte = () => lade().filter((e) => e.erledigtAm).sort(neuesteZuerst).slice(0, ERLEDIGTE_MAX);

  function abhaken(id) {
    const liste = lade();
    const e = liste.find((x) => x.id === id);
    if (!e) return;
    e.erledigtAm = new Date().toISOString();
    const behalten = new Set(liste.filter((x) => x.erledigtAm).sort(neuesteZuerst).slice(0, ERLEDIGTE_MAX).map((x) => x.id));
    speichere(liste.filter((x) => !x.erledigtAm || behalten.has(x.id)));
  }
  // Zurück in den Kühlschrank – mit dem ursprünglichen Eintragszeitpunkt, die Haltbarkeit läuft also weiter
  const zuruecksetzen = (id) => aendere(id, (e) => { e.erledigtAm = null; });

  function liesTage(input) {
    const n = Number(String(input.value).replace(",", "."));
    return Number.isFinite(n) && n >= 0.5 && n <= 365 ? Math.round(n * 2) / 2 : null; // halbe Tage erlaubt
  }

  // ================= Gemeinsame Bausteine =================

  function checkZeile(e, jetzt) {
    const li = el("li");
    li.dataset.id = e.id;
    if (!e.erledigtAm) { const z = zustand(e, jetzt); if (z) li.classList.add(z); }
    const label = el("label", undefined, "check");
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = !!e.erledigtAm;
    cb.onchange = () => {
      li.classList.add("verschwindet");
      setTimeout(() => (cb.checked ? abhaken(e.id) : zuruecksetzen(e.id)), ANIMATION_MS);
    };
    label.append(cb, el("span", e.titel, "titel"));
    li.append(label);
    return li;
  }

  const portionMarke = (e) => el("span", PORTIONEN[e.portion] ?? PORTIONEN[STANDARD_PORTION], "portion");

  // Neu zeichnen bei Änderungen, beim Zurückkehren in die App und jede Minute (Farben wechseln mit der Zeit)
  function beobachte(zeichne) {
    const sichtbar = () => { if (!document.hidden) zeichne(); };
    const uhr = setInterval(zeichne, 60000);
    window.addEventListener(SPEICHER_EVENT, zeichne);
    document.addEventListener("visibilitychange", sichtbar);
    return () => {
      clearInterval(uhr);
      window.removeEventListener(SPEICHER_EVENT, zeichne);
      document.removeEventListener("visibilitychange", sichtbar);
    };
  }

  // Portion als Auswahlknöpfe (name muss je Formular eindeutig sein)
  function portionAuswahl(name, wert) {
    const box = el("span", undefined, "portionen");
    for (const [schluessel, text] of Object.entries(PORTIONEN)) {
      const label = el("label");
      const r = el("input");
      r.type = "radio"; r.name = name; r.value = schluessel; r.checked = schluessel === wert;
      label.append(r, el("span", text));
      box.append(label);
    }
    return box;
  }
  const gewaehltePortion = (form) => form.querySelector('.portionen input:checked')?.value ?? STANDARD_PORTION;

  // ================= Kompakte Karte im Feed =================

  function feedKarte(container, ctx) {
    const root = el("div", undefined, "m-kuehlschrank checkliste kompakt");
    container.append(root);

    function zeichne() {
      const offen = offene(), jetzt = Date.now();
      const abgelaufen = offen.filter((e) => zustand(e, jetzt) === "rot").length;
      ctx.setzeUntertitel(offen.length ? offen.length + (offen.length === 1 ? " Eintrag" : " Einträge") + (abgelaufen ? " · " + abgelaufen + " abgelaufen" : "") : "");
      if (!lade().length) {
        const p = el("p", "Noch nichts eingetragen. ");
        const link = el("a", "Lebensmittel eintragen");
        link.href = "#modul/kuehlschrank";
        p.append(link);
        root.replaceChildren(p);
      } else if (!offen.length) {
        root.replaceChildren(el("p", "Kühlschrank ist leer", "ok"));
      } else {
        const ul = el("ul", undefined, "liste");
        for (const e of offen) {
          const li = checkZeile(e, jetzt);
          const meta = el("span", undefined, "meta");
          meta.append(portionMarke(e), el("span", restText(e, jetzt), "rest"));
          li.append(meta);
          ul.append(li);
        }
        root.replaceChildren(ul);
      }
    }

    const stop = beobachte(zeichne);
    zeichne();
    return { aktualisieren: zeichne, beenden: stop };
  }

  // ================= Vollansicht unter „Module“ =================

  function ansicht(container) {
    const root = el("div", undefined, "m-kuehlschrank checkliste");
    root.innerHTML = `
      <form class="neu">
        <input class="titel-eingabe" placeholder="Was? z. B. Nudelauflauf" maxlength="120" required>
        <label class="intervall-feld">verdorben in <input class="tage" type="number" min="0.5" max="365" step="0.5" value="${STANDARD_TAGE}" required> Tagen</label>
        <span class="portion-feld">Portion:</span>
        <button type="submit">Eintragen</button>
      </form>
      <p class="status"></p>
      <h3 class="kopf-offen"></h3>
      <ul class="liste offen"></ul>
      <h3 class="kopf-erledigt"></h3>
      <ul class="liste erledigt"></ul>
      <p class="hinweis">Gelb: mehr als die Hälfte der Haltbarkeit ist vorbei. Rot: abgelaufen. Abhaken = entnommen;
        die letzten ${ERLEDIGTE_MAX} abgehakten lassen sich mit ↺ zurückholen.</p>`;
    container.append(root);
    const $ = (sel) => root.querySelector(sel);
    $(".portion-feld").append(portionAuswahl("portion-neu", STANDARD_PORTION));
    let bearbeitung = null; // { id, li } des gerade bearbeiteten Eintrags, bleibt beim Neuzeichnen erhalten

    $(".neu").onsubmit = (ev) => {
      ev.preventDefault();
      const titel = $(".titel-eingabe").value.trim();
      const tage = liesTage($(".tage"));
      if (!titel) return;
      if (!tage) { $(".status").textContent = "Bitte eine Haltbarkeit zwischen 0,5 und 365 Tagen angeben."; return; }
      const portion = gewaehltePortion($(".neu"));
      speichere([...lade(), { id: neueId(), titel, tage, portion, eingetragenAm: new Date().toISOString(), erledigtAm: null }]);
      $(".status").textContent = "„" + titel + "“ eingetragen – verdorben in " + tageText(tage) + ".";
      $(".titel-eingabe").value = "";
      $(".tage").value = STANDARD_TAGE;
      $(".neu").querySelector(`.portionen input[value="${STANDARD_PORTION}"]`).checked = true;
      $(".titel-eingabe").focus();
    };

    function werkzeuge(e) {
      const box = el("span", undefined, "werkzeuge");
      const knopf = (text, titel, aktion) => {
        const b = el("button", text); b.type = "button"; b.title = titel; b.setAttribute("aria-label", titel); b.onclick = aktion;
        return b;
      };
      if (e.erledigtAm) box.append(knopf("↺", "Zurück in den Kühlschrank", () => zuruecksetzen(e.id)));
      box.append(
        knopf("✎", "Bearbeiten", () => { bearbeitung = { id: e.id, li: bearbeitungsZeile(e) }; zeichne(); bearbeitung.li.querySelector("input").focus(); }),
        knopf("🗑", "Löschen", () => {
          if (confirm("„" + e.titel + "“ löschen?")) speichere(lade().filter((x) => x.id !== e.id));
        }),
      );
      return box;
    }

    function bearbeitungsZeile(e) {
      const li = el("li", undefined, "bearbeiten");
      const form = el("form");
      const titel = el("input"); titel.value = e.titel; titel.maxLength = 120; titel.required = true;
      const tage = el("input"); tage.type = "number"; tage.min = "0.5"; tage.max = "365"; tage.step = "0.5"; tage.value = e.tage;
      const feld = el("label", "verdorben in ", "intervall-feld");
      feld.append(tage, " Tagen");
      const ok = el("button", "Speichern"); ok.type = "submit";
      const abbrechen = el("button", "Abbrechen"); abbrechen.type = "button";
      abbrechen.onclick = () => { bearbeitung = null; zeichne(); };
      form.onsubmit = (ev) => {
        ev.preventDefault();
        const t = titel.value.trim(), n = liesTage(tage);
        if (!t || !n) { $(".status").textContent = "Bitte Titel und eine Haltbarkeit zwischen 0,5 und 365 Tagen angeben."; return; }
        const p = gewaehltePortion(form);
        bearbeitung = null;
        aendere(e.id, (x) => { x.titel = t; x.tage = n; x.portion = p; }); // Eintragszeitpunkt bleibt
      };
      form.append(titel, feld, portionAuswahl("portion-" + e.id, e.portion), ok, abbrechen);
      li.append(form);
      return li;
    }

    function zeile(e, jetzt) {
      if (bearbeitung?.id === e.id) return bearbeitung.li;
      const li = checkZeile(e, jetzt);
      const info = el("span", undefined, "info");
      if (e.erledigtAm) {
        info.append(portionMarke(e), " entnommen am " + zeitpunkt(e.erledigtAm));
      } else {
        info.append(portionMarke(e), " ", el("span", restText(e, jetzt), "rest"), " · eingetragen " + zeitpunkt(e.eingetragenAm) + " · " + haltbarText(e.tage));
      }
      li.append(info, werkzeuge(e));
      return li;
    }

    function zeichne() {
      const offen = offene(), fertig = erledigte(), jetzt = Date.now();
      if (bearbeitung && ![...offen, ...fertig].some((e) => e.id === bearbeitung.id)) bearbeitung = null;
      $(".kopf-offen").textContent = "Im Kühlschrank (" + offen.length + ")";
      $(".kopf-erledigt").textContent = "Zuletzt entnommen (" + fertig.length + " von max. " + ERLEDIGTE_MAX + ")";
      $(".offen").replaceChildren(...(offen.length
        ? offen.map((e) => zeile(e, jetzt))
        : [el("li", "Nichts im Kühlschrank. Trage oben etwas ein.", "leer-zeile")]));
      $(".erledigt").replaceChildren(...(fertig.length
        ? fertig.map((e) => zeile(e, jetzt))
        : [el("li", "Noch nichts entnommen.", "leer-zeile")]));
    }

    const stop = beobachte(zeichne);
    zeichne();
    return { beenden: stop };
  }

  Tagesplaner.registriereModul({
    id: "kuehlschrank",
    name: "Kühlschrank",
    beschreibung: "Lebensmittel mit Haltbarkeit – gelb ab der Hälfte, rot wenn abgelaufen",
    symbol: "🧊",
    feedKarte,
    ansicht,
  });
})();
