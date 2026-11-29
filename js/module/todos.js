// ---- Modul: Einmalige To-dos (id "todos") ----
//
// Wie „Wiederkehrende Aufgaben“, aber ohne Intervall: Ein abgehaktes To-do bleibt erledigt.
// Gespeichert werden nur die letzten ERLEDIGTE_MAX erledigten To-dos, damit die Liste nicht endlos wächst;
// ältere erledigte werden beim Abhaken eines neuen automatisch gelöscht.
(() => {
  const { el } = Tagesplaner;

  const SPEICHER_KEY = "todos";
  const SPEICHER_EVENT = "todos-geaendert";
  const ERLEDIGTE_MAX = 5;  // so viele erledigte To-dos bleiben sichtbar und rücksetzbar
  const ANIMATION_MS = 350; // kurze Ausblende-Animation nach dem Abhaken

  const datumKurz = (iso) => new Date(iso).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });

  // ================= Speicher: { todos: [{ id, titel, angelegtAm, erledigtAm }] } (Zeitpunkte als ISO-Zeitstempel) =================

  function lade() {
    try {
      const s = JSON.parse(localStorage.getItem(SPEICHER_KEY));
      if (Array.isArray(s?.todos)) return s.todos;
    } catch { /* leer oder nicht lesbar */ }
    return [];
  }

  function speichere(liste) {
    try { localStorage.setItem(SPEICHER_KEY, JSON.stringify({ todos: liste })); }
    catch { alert("Speichern im Browser nicht möglich."); return; }
    window.dispatchEvent(new Event(SPEICHER_EVENT)); // alle Ansichten und Karten neu zeichnen
  }

  function aendere(id, fn) {
    const liste = lade();
    const t = liste.find((x) => x.id === id);
    if (t) { fn(t); speichere(liste); }
  }

  const neueId = () => crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
  const neuesteZuerst = (a, b) => b.erledigtAm.localeCompare(a.erledigtAm);

  // Älteste zuerst (wartet am längsten)
  const offene = () => lade().filter((t) => !t.erledigtAm).sort((a, b) => a.angelegtAm.localeCompare(b.angelegtAm));
  // Zuletzt erledigte zuerst
  const erledigte = () => lade().filter((t) => t.erledigtAm).sort(neuesteZuerst).slice(0, ERLEDIGTE_MAX);

  function abhaken(id) {
    const liste = lade();
    const t = liste.find((x) => x.id === id);
    if (!t) return;
    t.erledigtAm = new Date().toISOString();
    const behalten = new Set(liste.filter((x) => x.erledigtAm).sort(neuesteZuerst).slice(0, ERLEDIGTE_MAX).map((x) => x.id));
    speichere(liste.filter((x) => !x.erledigtAm || behalten.has(x.id)));
  }
  const zuruecksetzen = (id) => aendere(id, (t) => { t.erledigtAm = null; });

  // ================= Gemeinsame Bausteine =================

  // Zeile mit Checkbox; Haken setzen = abhaken, Haken entfernen = wieder offen
  function checkZeile(t) {
    const li = el("li");
    li.dataset.id = t.id;
    const label = el("label", undefined, "check");
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = !!t.erledigtAm;
    cb.onchange = () => {
      li.classList.add("verschwindet");
      setTimeout(() => (cb.checked ? abhaken(t.id) : zuruecksetzen(t.id)), ANIMATION_MS);
    };
    label.append(cb, el("span", t.titel, "titel"));
    li.append(label);
    return li;
  }

  // Neu zeichnen bei Änderungen und beim Zurückkehren in die App (z. B. nach Änderung in einem anderen Tab)
  function beobachte(zeichne) {
    const sichtbar = () => { if (!document.hidden) zeichne(); };
    window.addEventListener(SPEICHER_EVENT, zeichne);
    document.addEventListener("visibilitychange", sichtbar);
    return () => {
      window.removeEventListener(SPEICHER_EVENT, zeichne);
      document.removeEventListener("visibilitychange", sichtbar);
    };
  }

  // ================= Kompakte Karte im Feed: nur offene To-dos =================

  function feedKarte(container, ctx) {
    const root = el("div", undefined, "m-todos checkliste kompakt");
    container.append(root);

    function zeichne() {
      const offen = offene();
      ctx.setzeUntertitel(offen.length ? offen.length + " offen" : "");
      if (!lade().length) {
        const p = el("p", "Noch keine To-dos angelegt. ");
        const link = el("a", "To-dos anlegen");
        link.href = "#modul/todos";
        p.append(link);
        root.replaceChildren(p);
      } else if (!offen.length) {
        root.replaceChildren(el("p", "Keine offenen To-dos", "ok"));
      } else {
        const ul = el("ul", undefined, "liste");
        offen.forEach((t) => ul.append(checkZeile(t)));
        root.replaceChildren(ul);
      }
    }

    const stop = beobachte(zeichne);
    zeichne();
    return { aktualisieren: zeichne, beenden: stop };
  }

  // ================= Vollansicht unter „Module“ =================

  function ansicht(container) {
    const root = el("div", undefined, "m-todos checkliste");
    root.innerHTML = `
      <form class="neu">
        <input class="titel-eingabe" placeholder="Neues To-do, z. B. Steuererklärung abgeben" maxlength="120" required>
        <button type="submit">Anlegen</button>
      </form>
      <p class="status"></p>
      <h3 class="kopf-offen"></h3>
      <ul class="liste offen"></ul>
      <h3 class="kopf-erledigt"></h3>
      <ul class="liste erledigt"></ul>`;
    container.append(root);
    const $ = (sel) => root.querySelector(sel);
    let bearbeitung = null; // { id, li } des gerade bearbeiteten To-dos, bleibt beim Neuzeichnen erhalten

    $(".neu").onsubmit = (e) => {
      e.preventDefault();
      const titel = $(".titel-eingabe").value.trim();
      if (!titel) return;
      speichere([...lade(), { id: neueId(), titel, angelegtAm: new Date().toISOString(), erledigtAm: null }]);
      $(".status").textContent = "„" + titel + "“ angelegt.";
      $(".titel-eingabe").value = "";
      $(".titel-eingabe").focus();
    };

    function werkzeuge(t) {
      const box = el("span", undefined, "werkzeuge");
      const knopf = (text, titel, aktion) => {
        const b = el("button", text); b.type = "button"; b.title = titel; b.setAttribute("aria-label", titel); b.onclick = aktion;
        return b;
      };
      if (t.erledigtAm) box.append(knopf("↺", "Zurücksetzen (wieder offen)", () => zuruecksetzen(t.id)));
      box.append(
        knopf("✎", "Bearbeiten", () => { bearbeitung = { id: t.id, li: bearbeitungsZeile(t) }; zeichne(); bearbeitung.li.querySelector("input").focus(); }),
        knopf("🗑", "Löschen", () => {
          if (confirm("To-do „" + t.titel + "“ löschen?")) speichere(lade().filter((x) => x.id !== t.id));
        }),
      );
      return box;
    }

    function bearbeitungsZeile(t) {
      const li = el("li", undefined, "bearbeiten");
      const form = el("form");
      const titel = el("input"); titel.value = t.titel; titel.maxLength = 120; titel.required = true;
      const ok = el("button", "Speichern"); ok.type = "submit";
      const abbrechen = el("button", "Abbrechen"); abbrechen.type = "button";
      abbrechen.onclick = () => { bearbeitung = null; zeichne(); };
      form.onsubmit = (e) => {
        e.preventDefault();
        const neu = titel.value.trim();
        if (!neu) { $(".status").textContent = "Bitte einen Titel angeben."; return; }
        bearbeitung = null;
        aendere(t.id, (x) => { x.titel = neu; });
      };
      form.append(titel, ok, abbrechen);
      li.append(form);
      return li;
    }

    function zeile(t) {
      if (bearbeitung?.id === t.id) return bearbeitung.li;
      const li = checkZeile(t);
      const info = t.erledigtAm ? "erledigt am " + datumKurz(t.erledigtAm) : "seit " + datumKurz(t.angelegtAm);
      li.append(el("span", info, "info"), werkzeuge(t));
      return li;
    }

    function zeichne() {
      const offen = offene(), fertig = erledigte();
      if (bearbeitung && ![...offen, ...fertig].some((t) => t.id === bearbeitung.id)) bearbeitung = null;
      $(".kopf-offen").textContent = "Offen (" + offen.length + ")";
      $(".kopf-erledigt").textContent = "Zuletzt erledigt (" + fertig.length + " von max. " + ERLEDIGTE_MAX + ")";
      $(".offen").replaceChildren(...(offen.length
        ? offen.map(zeile)
        : [el("li", lade().length ? "Alles erledigt." : "Noch keine To-dos. Lege oben das erste an.", "leer-zeile")]));
      $(".erledigt").replaceChildren(...(fertig.length
        ? fertig.map(zeile)
        : [el("li", "Noch nichts abgehakt.", "leer-zeile")]));
    }

    const stop = beobachte(zeichne);
    zeichne();
    return { beenden: stop };
  }

  Tagesplaner.registriereModul({
    id: "todos",
    name: "Einmalige To-dos",
    beschreibung: "To-dos, die nach dem Abhaken erledigt bleiben",
    symbol: "📝",
    feedKarte,
    ansicht,
  });
})();
