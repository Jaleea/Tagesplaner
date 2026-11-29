// ---- Modul: Wiederkehrende Aufgaben (id "aufgaben") ----
//
// Eine Aufgabe hat ein Intervall in Tagen. Nach dem Abhaken bleibt sie so viele Tage erledigt und
// taucht danach wieder als offen auf. Das Intervall zählt ab dem Tag des Abhakens, nicht nach festem Rhythmus.
(() => {
  const { el } = Tagesplaner;

  const SPEICHER_KEY = "aufgaben";
  const SPEICHER_EVENT = "aufgaben-geaendert";
  const ANIMATION_MS = 350; // kurze Ausblende-Animation nach dem Abhaken

  // ================= Datum (lokale Kalendertage, unabhängig von Uhrzeit und Sommerzeit) =================

  const zwei = (n) => String(n).padStart(2, "0");
  const heute = () => { const d = new Date(); return d.getFullYear() + "-" + zwei(d.getMonth() + 1) + "-" + zwei(d.getDate()); };
  const tagNr = (iso) => { const [y, m, d] = iso.split("-").map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
  const datumKurz = (iso) => { const [, m, d] = iso.split("-"); return d + "." + m + "."; };
  const tage = (n) => n + (n === 1 ? " Tag" : " Tagen");

  // ================= Speicher: { aufgaben: [{ id, titel, intervall, angelegtAm, erledigtAm }] } =================

  function lade() {
    try {
      const s = JSON.parse(localStorage.getItem(SPEICHER_KEY));
      if (Array.isArray(s?.aufgaben)) return s.aufgaben;
    } catch { /* leer oder nicht lesbar */ }
    return [];
  }

  function speichere(liste) {
    try { localStorage.setItem(SPEICHER_KEY, JSON.stringify({ aufgaben: liste })); }
    catch { alert("Speichern im Browser nicht möglich."); return; }
    window.dispatchEvent(new Event(SPEICHER_EVENT)); // alle Ansichten und Karten neu zeichnen
  }

  function aendere(id, fn) {
    const liste = lade();
    const a = liste.find((x) => x.id === id);
    if (a) { fn(a); speichere(liste); }
  }

  const neueId = () => crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
  const abhaken = (id) => aendere(id, (a) => { a.erledigtAm = heute(); });
  const zuruecksetzen = (id) => aendere(id, (a) => { a.erledigtAm = null; });

  // Tag, ab dem die Aufgabe (wieder) offen ist
  const faelligAb = (a) => (a.erledigtAm ? tagNr(a.erledigtAm) + a.intervall : tagNr(a.angelegtAm));
  const istOffen = (a) => !a.erledigtAm || tagNr(heute()) >= faelligAb(a);
  const resttage = (a) => faelligAb(a) - tagNr(heute());
  const intervallText = (n) => (n === 1 ? "täglich" : "alle " + n + " Tage");
  const nachTitel = (a, b) => a.titel.localeCompare(b.titel, "de");

  // Am längsten fällige zuerst
  const offene = () => lade().filter(istOffen).sort((a, b) => faelligAb(a) - faelligAb(b) || nachTitel(a, b));
  // Die bald wieder offenen zuerst
  const erledigte = () => lade().filter((a) => !istOffen(a)).sort((a, b) => resttage(a) - resttage(b) || nachTitel(a, b));

  function liesIntervall(input) {
    const n = Math.round(Number(input.value));
    return Number.isFinite(n) && n >= 1 ? n : null;
  }

  // ================= Gemeinsame Bausteine =================

  // Zeile mit Checkbox; Haken setzen = abhaken, Haken entfernen = sofort zurücksetzen
  function checkZeile(a) {
    const li = el("li");
    li.dataset.id = a.id;
    const label = el("label", undefined, "check");
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = !istOffen(a);
    cb.onchange = () => {
      li.classList.add("verschwindet");
      setTimeout(() => (cb.checked ? abhaken(a.id) : zuruecksetzen(a.id)), ANIMATION_MS);
    };
    label.append(cb, el("span", a.titel, "titel"));
    li.append(label);
    return li;
  }

  // Neu zeichnen bei Änderungen, beim Zurückkehren in die App und beim Tageswechsel
  function beobachte(zeichne) {
    let tag = heute();
    const sichtbar = () => { if (!document.hidden) { tag = heute(); zeichne(); } };
    const uhr = setInterval(() => { if (heute() !== tag) { tag = heute(); zeichne(); } }, 60000);
    window.addEventListener(SPEICHER_EVENT, zeichne);
    document.addEventListener("visibilitychange", sichtbar);
    return () => {
      clearInterval(uhr);
      window.removeEventListener(SPEICHER_EVENT, zeichne);
      document.removeEventListener("visibilitychange", sichtbar);
    };
  }

  // ================= Kompakte Karte im Feed: nur offene Aufgaben =================

  function feedKarte(container, ctx) {
    const root = el("div", undefined, "m-aufgaben checkliste kompakt");
    container.append(root);

    function zeichne() {
      const offen = offene();
      ctx.setzeUntertitel(offen.length ? offen.length + " offen" : "");
      if (!lade().length) {
        const p = el("p", "Noch keine Aufgaben angelegt. ");
        const link = el("a", "Aufgaben anlegen");
        link.href = "#modul/aufgaben";
        p.append(link);
        root.replaceChildren(p);
      } else if (!offen.length) {
        root.replaceChildren(el("p", "Keine offenen Aufgaben", "ok"));
      } else {
        const ul = el("ul", undefined, "liste");
        offen.forEach((a) => ul.append(checkZeile(a)));
        root.replaceChildren(ul);
      }
    }

    const stop = beobachte(zeichne);
    zeichne();
    return { aktualisieren: zeichne, beenden: stop };
  }

  // ================= Vollansicht unter „Module“ =================

  function ansicht(container) {
    const root = el("div", undefined, "m-aufgaben checkliste");
    root.innerHTML = `
      <form class="neu">
        <input class="titel-eingabe" placeholder="Neue Aufgabe, z. B. Bad putzen" maxlength="120" required>
        <label class="intervall-feld">alle <input class="intervall" type="number" min="1" step="1" value="7" required> Tage</label>
        <button type="submit">Anlegen</button>
      </form>
      <p class="status"></p>
      <h3 class="kopf-offen"></h3>
      <ul class="liste offen"></ul>
      <h3 class="kopf-erledigt"></h3>
      <ul class="liste erledigt"></ul>`;
    container.append(root);
    const $ = (sel) => root.querySelector(sel);
    let bearbeitung = null; // { id, li } der gerade bearbeiteten Aufgabe, bleibt beim Neuzeichnen erhalten

    $(".neu").onsubmit = (e) => {
      e.preventDefault();
      const titel = $(".titel-eingabe").value.trim();
      const intervall = liesIntervall($(".intervall"));
      if (!titel) return;
      if (!intervall) { $(".status").textContent = "Bitte ein Intervall von mindestens 1 Tag angeben."; return; }
      speichere([...lade(), { id: neueId(), titel, intervall, angelegtAm: heute(), erledigtAm: null }]);
      $(".status").textContent = "„" + titel + "“ angelegt.";
      $(".titel-eingabe").value = "";
      $(".titel-eingabe").focus();
    };

    function werkzeuge(a, mitZuruecksetzen) {
      const box = el("span", undefined, "werkzeuge");
      const knopf = (text, titel, aktion) => {
        const b = el("button", text); b.type = "button"; b.title = titel; b.setAttribute("aria-label", titel); b.onclick = aktion;
        return b;
      };
      if (mitZuruecksetzen) box.append(knopf("↺", "Sofort zurücksetzen (wieder offen)", () => zuruecksetzen(a.id)));
      box.append(
        knopf("✎", "Bearbeiten", () => { bearbeitung = { id: a.id, li: bearbeitungsZeile(a) }; zeichne(); bearbeitung.li.querySelector("input").focus(); }),
        knopf("🗑", "Löschen", () => {
          if (confirm("Aufgabe „" + a.titel + "“ löschen?")) speichere(lade().filter((x) => x.id !== a.id));
        }),
      );
      return box;
    }

    function bearbeitungsZeile(a) {
      const li = el("li", undefined, "bearbeiten");
      const form = el("form");
      const titel = el("input"); titel.value = a.titel; titel.maxLength = 120; titel.required = true;
      const intervall = el("input"); intervall.type = "number"; intervall.min = "1"; intervall.step = "1"; intervall.value = a.intervall;
      const feld = el("label", "alle ", "intervall-feld");
      feld.append(intervall, " Tage");
      const ok = el("button", "Speichern"); ok.type = "submit";
      const abbrechen = el("button", "Abbrechen"); abbrechen.type = "button";
      abbrechen.onclick = () => { bearbeitung = null; zeichne(); };
      form.onsubmit = (e) => {
        e.preventDefault();
        const t = titel.value.trim(), n = liesIntervall(intervall);
        if (!t || !n) { $(".status").textContent = "Bitte Titel und ein Intervall von mindestens 1 Tag angeben."; return; }
        bearbeitung = null;
        aendere(a.id, (x) => { x.titel = t; x.intervall = n; });
      };
      form.append(titel, feld, ok, abbrechen);
      li.append(form);
      return li;
    }

    function zeile(a, erledigt) {
      if (bearbeitung?.id === a.id) return bearbeitung.li;
      const li = checkZeile(a);
      let info = intervallText(a.intervall);
      if (erledigt) {
        const rest = resttage(a);
        info = (rest === 1 ? "morgen wieder offen" : "noch " + rest + " Tage") + " · erledigt am " + datumKurz(a.erledigtAm) + " · " + info;
      } else if (a.erledigtAm) {
        const seit = tagNr(heute()) - faelligAb(a);
        if (seit > 0) info += " · seit " + tage(seit) + " fällig";
      }
      li.append(el("span", info, "info"), werkzeuge(a, erledigt));
      return li;
    }

    function zeichne() {
      if (bearbeitung && !lade().some((a) => a.id === bearbeitung.id)) bearbeitung = null;
      const offen = offene(), fertig = erledigte();
      $(".kopf-offen").textContent = "Offen (" + offen.length + ")";
      $(".kopf-erledigt").textContent = "Erledigt (" + fertig.length + ")";
      $(".offen").replaceChildren(...(offen.length
        ? offen.map((a) => zeile(a, false))
        : [el("li", lade().length ? "Alles erledigt." : "Noch keine Aufgaben. Lege oben die erste an.", "leer-zeile")]));
      $(".erledigt").replaceChildren(...(fertig.length
        ? fertig.map((a) => zeile(a, true))
        : [el("li", "Noch nichts abgehakt.", "leer-zeile")]));
    }

    const stop = beobachte(zeichne);
    zeichne();
    return { beenden: stop };
  }

  Tagesplaner.registriereModul({
    id: "aufgaben",
    name: "Wiederkehrende Aufgaben",
    beschreibung: "To-dos, die nach X Tagen wieder offen sind",
    symbol: "✅",
    feedKarte,
    ansicht,
  });
})();
