// ---- Modul: ÖPNV-Störungen (Berlin, transport.rest VBB/BVG) ----
(() => {
  const { el } = Tagesplaner;

  // ---- Einstellungen ----
  const TOLERANZ_MIN = 3;         // Verspätungen bis einschließlich dieser Minutenzahl werden ignoriert
  const ZEITRAUM_MIN = 60;        // so weit in die Zukunft wird geprüft
  const AUFZUG_MELDUNGEN = false; // Aufzugsmeldungen anzeigen?
  const AUTO_PRUEFEN = true;      // Favorit beim Öffnen der Modulansicht laden und direkt prüfen
  // Meldungen mit diesen Wörtern werden auch angezeigt, wenn ihr Typ nicht "Warnung/Status" ist
  const STOER_WORTE = /ersatz|sperr|bauarbeit|ausfall|ausfäll|störung|unterbrech|umleit|verkürz|eingeschränkt|replacement|disruption|closed|construction/i;

  // Zwei gleichwertige transport.rest-Instanzen (gleiche v6-API, gleiche Haltestellen-IDs).
  // Die zuletzt funktionierende wird zuerst gefragt.
  const BASES = [
    "https://v6.vbb.transport.rest",
    "https://v6.bvg.transport.rest",
  ];
  let bevorzugt = 0;
  const TIMEOUT_MS = 8000;           // Anfrage nach dieser Zeit abbrechen und nächste Instanz versuchen
  const SPEICHER_KEY = "oepnv_strecken";       // gespeicherte Strecken (Modulansicht und Feed-Karten)
  const SPEICHER_EVENT = "oepnv-strecken-geaendert";
  const cache = new Map();

  // ================= Abfrage der Schnittstelle (ohne Oberfläche) =================

  async function getJson(pfad, params = {}) {
    const query = "?" + new URLSearchParams(params);
    let letzterFehler;

    for (let i = 0; i < BASES.length; i++) {
      const idx = (bevorzugt + i) % BASES.length;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
      try {
        const antwort = await fetch(BASES[idx] + pfad + query, { signal: ctrl.signal });
        if (antwort.ok) {
          bevorzugt = idx;
          return await antwort.json();
        }
        letzterFehler = new Error("HTTP " + antwort.status);
        // 4xx (außer 429) = Anfrage selbst falsch → andere Instanz hilft nicht
        if (antwort.status < 500 && antwort.status !== 429) throw letzterFehler;
      } catch (err) {
        if (err === letzterFehler) throw err;
        letzterFehler = err.name === "AbortError"
          ? new Error("Zeitüberschreitung")
          : err; // z. B. „Failed to fetch“ bei 503 ohne CORS-Header
      } finally {
        clearTimeout(timer);
      }
    }
    throw new Error("ÖPNV-Dienst gerade nicht erreichbar (" + letzterFehler.message + ")");
  }

  async function haltestelle(text) {
    const key = text.toLowerCase();
    if (!cache.has(key)) {
      const t = await getJson("/locations", {
        query: text, results: 1, stops: "true", addresses: "false", poi: "false",
      });
      if (!t.length) throw new Error("Keine Haltestelle gefunden für „" + text + "“.");
      cache.set(key, t[0]);
    }
    return cache.get(key);
  }

  const norm = (s) => s.replace(/\s/g, "").toUpperCase();
  const zeit = (iso) => (iso || "").slice(11, 16);
  const min = (sek) => Math.round((sek || 0) / 60);

  // Luftlinie in km zwischen zwei Orten mit latitude/longitude (NaN, wenn Angaben fehlen)
  function km(p, q) {
    if (!p || !q) return NaN;
    const r = Math.PI / 180;
    const dLat = (q.latitude - p.latitude) * r, dLon = (q.longitude - p.longitude) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(p.latitude * r) * Math.cos(q.latitude * r) * Math.sin(dLon / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
  }

  // Relevante Meldungen (Störungen, Ersatzverkehr, Bauarbeiten …) aus einem Objekt mit "remarks" sammeln
  function sammleMeldungen(quelle, menge) {
    for (const m of quelle.remarks ?? []) {
      const kopf = (m.summary || "").trim();
      const text = (m.text || "").trim();
      const t = kopf && text && kopf !== text ? kopf + ": " + text : kopf || text;
      if (!t) continue;
      if (!AUFZUG_MELDUNGEN && /elevator|aufzug|fahrstuhl/i.test(t)) continue;
      if (m.type === "warning" || m.type === "status" || STOER_WORTE.test(t)) menge.add(t);
    }
  }

  async function tripInfo(d) {
    try {
      const t = await getJson("/trips/" + encodeURIComponent(d.tripId), {
        stopovers: "true", remarks: "true", language: "de",
      });
      return t.trip ?? t;
    } catch { return null; }
  }

  async function pruefeAbschnitt(linie, von, nach) {
    const [a, b] = await Promise.all([haltestelle(von), haltestelle(nach)]);
    const [dep, arr] = await Promise.all([
      getJson("/stops/" + a.id + "/departures", { duration: ZEITRAUM_MIN, results: 60, remarks: "true", language: "de" }),
      getJson("/stops/" + b.id + "/arrivals", { duration: ZEITRAUM_MIN + 60, results: 120, remarks: "true", language: "de" }),
    ]);
    const deps = (dep.departures ?? dep).filter((d) => norm(d.line?.name ?? "") === norm(linie));
    const ankuenfte = new Map((arr.arrivals ?? arr).map((x) => [x.tripId, x]));
    const fahrten = deps
      .map((d) => ({ d, an: ankuenfte.get(d.tripId) }))
      .filter(({ d, an }) => an && new Date(an.when || an.plannedWhen) > new Date(d.when || d.plannedWhen));

    const probleme = [];
    const texte = new Set();
    const roh = {
      departures: deps.slice(0, 3).map((d) => ({
        direction: d.direction, cancelled: d.cancelled, delay: d.delay,
        line: { name: d.line?.name, mode: d.line?.mode, product: d.line?.product }, remarks: d.remarks,
      })),
      trips: [],
    };

    // Ersatzverkehr erkennen: Linie "S/U", aber Fahrzeugart Bus oder "Ersatz" in der Richtung
    const ersatz = deps.filter((d) => /^[SU]/i.test(linie) && (d.line?.mode === "bus" || /ersatz/i.test(d.direction ?? "")));
    if (ersatz.length) {
      const richtungen = [...new Set(ersatz.map((d) => d.direction ?? "?"))].join("; ");
      probleme.push(["out", "Ersatzverkehr mit Bussen (Richtung: " + richtungen + ")"]);
    }

    if (!deps.length) {
      probleme.push(["out", "Keine Abfahrten der Linie " + linie + " in den nächsten " + ZEITRAUM_MIN + " Minuten – Betrieb unterbrochen oder Linie hält dort nicht."]);
    } else if (!fahrten.length) {
      probleme.push(["out", "Keine Fahrt der Linie erreicht „" + b.name + "“."]);
      // Richtung bestimmen: Fahrten, deren Halte nach "von" deutlich näher an "nach" heranführen, fahren in Zielrichtung
      const distVN = km(a.location, b.location);
      const analysen = [];
      const gesehen = new Set();
      for (const d of deps) {
        if (gesehen.size >= 4) break;
        if (gesehen.has(d.direction)) continue;
        gesehen.add(d.direction);
        const t = await tripInfo(d);
        if (!t) continue;
        const halte = t.stopovers ?? [];
        const iVon = halte.findIndex((s) => s.stop?.id === a.id || s.stop?.station?.id === a.id || s.stop?.name === a.name);
        const abstaende = halte.slice(iVon + 1).map((s) => km(s.stop?.location, b.location)).filter((x) => !Number.isNaN(x));
        const naechster = abstaende.length ? Math.min(...abstaende) : NaN;
        const richtig = Number.isNaN(naechster) || Number.isNaN(distVN) ? true : naechster < 0.8 * distVN;
        analysen.push({ d, t, halte, richtig });
        roh.trips.push({
          direction: d.direction, inZielrichtung: richtig, naechsterAbstandKm: naechster, remarks: t.remarks,
          stopovers: halte.slice(0, 40).map((s) => ({ name: s.stop?.name, cancelled: s.cancelled, plannedArrival: s.plannedArrival, arrival: s.arrival })),
        });
      }

      const passend = analysen.filter((x) => x.richtig);
      if (analysen.length && !passend.length) {
        probleme.push(["out", "Keine Fahrt in Richtung „" + b.name + "“ (es fahren nur Züge der Gegenrichtung: " + analysen.map((x) => x.d.direction).join("; ") + ")."]);
      }
      // Nur Fahrten in Zielrichtung auswerten: wo endet die Fahrt, welche Halte entfallen?
      for (const { d, t, halte } of passend) {
        const wo = "Ri. " + (d.direction ?? "?");
        const ziel = halte.find((s) => s.stop?.id === b.id || s.stop?.station?.id === b.id || s.stop?.name === b.name);
        if (halte.length && !ziel) {
          probleme.push(["out", wo + ": Fahrt endet vorzeitig und führt nicht bis „" + b.name + "“ (letzter Halt: " + (halte.at(-1).stop?.name ?? "?") + ")"]);
        } else if (ziel?.cancelled) {
          probleme.push(["out", wo + ": Halt „" + b.name + "“ entfällt"]);
        }
        const gestrichen = halte.filter((s) => s.cancelled).map((s) => s.stop?.name ?? "?");
        if (gestrichen.length) probleme.push(["out", wo + ": entfallende Halte: " + gestrichen.slice(0, 8).join(", ") + (gestrichen.length > 8 ? " …" : "")]);
        sammleMeldungen(t, texte);
      }
    }

    for (const { d, an } of fahrten) {
      const wo = zeit(d.when || d.plannedWhen) + " Uhr (Ri. " + (d.direction ?? "?") + ")";
      const m = Math.max(min(d.delay), min(an.delay));
      if (d.cancelled || an.cancelled) probleme.push(["out", "Ausfall: " + wo]);
      else if (m > TOLERANZ_MIN) probleme.push(["late", "+" + m + " min: " + wo]);
    }

    for (const q of fahrten.length ? fahrten.flatMap(({ d, an }) => [d, an]) : deps) sammleMeldungen(q, texte);
    texte.forEach((t) => probleme.push(["late", "Meldung: " + t]));
    return { titel: linie + " · " + a.name + " → " + b.name, probleme, roh };
  }

  // Einen Abschnitt prüfen; Fehler werden als Meldung zurückgegeben statt geworfen
  async function pruefeSicher(linie, von, nach) {
    try {
      return await pruefeAbschnitt(linie, von, nach);
    } catch (err) {
      return {
        titel: linie + " · " + von + " → " + nach,
        probleme: [["out", "Fehler: " + err.message]],
      };
    }
  }

  function zeige({ titel, probleme, roh }, mitRohdaten = true) {
    const sec = el("section");
    sec.append(el("h4", titel));
    if (!probleme.length) { sec.append(el("div", "Keine Störungen", "ok")); return sec; }
    const ul = el("ul");
    probleme.forEach(([klasse, text]) => ul.append(el("li", text, klasse)));
    sec.append(ul);
    if (roh && mitRohdaten) {
      const d = el("details", undefined, "roh");
      d.append(el("summary", "Rohdaten der API"), el("pre", JSON.stringify(roh, null, 1)));
      sec.append(d);
    }
    return sec;
  }

  // ---- Gespeicherte Strecken (localStorage) ----
  function ladeSpeicher() {
    try {
      const s = JSON.parse(localStorage.getItem(SPEICHER_KEY));
      if (s && Array.isArray(s.strecken)) return s;
    } catch { /* leer oder nicht lesbar */ }
    return { strecken: [], favorit: null };
  }

  function schreibeSpeicher(s) {
    try { localStorage.setItem(SPEICHER_KEY, JSON.stringify(s)); }
    catch { return false; }
    window.dispatchEvent(new Event(SPEICHER_EVENT)); // Feed-Karten prüfen geänderte Strecken neu
    return true;
  }

  // Feed-Karten dieses Moduls, die eine bestimmte Strecke zeigen
  const feedKartenFuer = (name) => Tagesplaner.feed.eintraege("oepnv").filter((e) => e.einstellungen.strecke === name);

  // ================= Vollansicht unter „Module“ (wie die bisherige Seite) =================

  function ansicht(container) {
    const root = el("div", undefined, "m-oepnv");
    root.innerHTML = `
      <div class="gespeichert"></div>
      <div class="meldungen">
        <h3>Meldungen</h3>
        <p class="status"></p>
        <div class="ergebnis"></div>
      </div>
      <details class="detail">
        <summary>Strecke im Detail</summary>
        <div class="zeilen"></div>
        <div class="aktionen">
          <button class="plus" type="button">+ Abschnitt</button>
          <button class="pruefen" type="button">Prüfen</button>
        </div>
        <div class="speicherzeile">
          <input class="name" placeholder="Name der Strecke, z. B. Arbeitsweg">
          <button class="speichern" type="button">Speichern</button>
        </div>
      </details>`;
    container.append(root);
    const $ = (sel) => root.querySelector(sel);
    const status = $(".status"), ergebnis = $(".ergebnis"), zeilen = $(".zeilen");
    let laufNr = 0; // verhindert, dass ein älterer, langsamerer Prüflauf neue Ergebnisse überschreibt

    function addRow(werte = []) {
      const row = el("div", undefined, "row");
      ["Linie, z. B. S42", "Von, z. B. S+U Wedding", "Nach, z. B. S Westend"].forEach((ph, n) => {
        const i = el("input"); i.placeholder = ph; i.value = werte[n] ?? ""; row.append(i);
      });
      const weg = el("button", "✕"); weg.type = "button"; weg.title = "Abschnitt entfernen";
      weg.onclick = () => row.remove();
      row.append(weg);
      zeilen.append(row);
    }

    function formularAbschnitte() {
      return [...zeilen.querySelectorAll(".row")]
        .map((row) => [...row.querySelectorAll("input")].map((i) => i.value.trim()))
        .filter(([l, v, n]) => l && v && n);
    }

    async function pruefen() {
      const lauf = ++laufNr;
      ergebnis.replaceChildren();
      const abschnitte = formularAbschnitte();
      if (!abschnitte.length) { status.textContent = "Bitte mindestens einen vollständigen Abschnitt eingeben."; return; }

      status.textContent = "Lade …";
      for (const [linie, von, nach] of abschnitte) {
        const teil = zeige(await pruefeSicher(linie, von, nach));
        if (lauf !== laufNr) return;
        ergebnis.append(teil);
      }
      status.textContent = "Stand: " + new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr";
    }

    function ladeStrecke(st) {
      zeilen.replaceChildren();
      st.abschnitte.forEach((w) => addRow(w));
      $(".name").value = st.name;
    }

    function zeigeGespeicherte() {
      const box = $(".gespeichert");
      box.replaceChildren();
      const s = ladeSpeicher();
      box.append(el("h3", "Gespeicherte Strecken"));
      if (!s.strecken.length) {
        $(".detail").open = true; // ohne gespeicherte Strecke direkt zur Eingabe
        box.append(el("p", "Noch keine Strecken gespeichert. Lege unten eine Strecke an."));
        return;
      }
      const ul = el("ul", undefined, "liste");
      for (const st of s.strecken) {
        const istFav = s.favorit === st.name;
        const laden = el("button", (istFav ? "★ " : "") + st.name, "laden");
        laden.type = "button";
        laden.onclick = () => { ladeStrecke(st); pruefen(); };

        const imFeed = feedKartenFuer(st.name);
        const feedKnopf = el("button", imFeed.length ? "✓ Feed" : "+ Feed", imFeed.length ? "im-feed" : "");
        feedKnopf.type = "button";
        feedKnopf.title = imFeed.length ? "Aus dem Feed entfernen" : "Im Feed anzeigen";
        feedKnopf.onclick = () => {
          if (imFeed.length) imFeed.forEach((e) => Tagesplaner.feed.entfernen(e.id));
          else Tagesplaner.feed.hinzufuegen("oepnv", { strecke: st.name });
          zeigeGespeicherte();
        };

        const fav = el("button", istFav ? "★" : "☆");
        fav.type = "button";
        fav.title = istFav ? "Favorit entfernen" : "Als Favorit setzen (wird beim Öffnen geladen)";
        fav.onclick = () => {
          const x = ladeSpeicher();
          x.favorit = x.favorit === st.name ? null : st.name;
          schreibeSpeicher(x); zeigeGespeicherte();
        };

        const weg = el("button", "🗑");
        weg.type = "button"; weg.title = "Strecke löschen";
        weg.onclick = () => {
          const frage = "Strecke „" + st.name + "“ löschen?" + (imFeed.length ? " Sie wird auch aus dem Feed entfernt." : "");
          if (!confirm(frage)) return;
          const x = ladeSpeicher();
          x.strecken = x.strecken.filter((e) => e.name !== st.name);
          if (x.favorit === st.name) x.favorit = null;
          imFeed.forEach((e) => Tagesplaner.feed.entfernen(e.id));
          schreibeSpeicher(x); zeigeGespeicherte();
        };

        const li = el("li");
        li.append(laden, feedKnopf, fav, weg);
        ul.append(li);
      }
      box.append(ul);
    }

    function speichereStrecke() {
      const name = $(".name").value.trim();
      const abschnitte = formularAbschnitte();
      if (!name) { status.textContent = "Bitte einen Namen für die Strecke eingeben."; return; }
      if (!abschnitte.length) { status.textContent = "Bitte mindestens einen vollständigen Abschnitt eingeben."; return; }
      const s = ladeSpeicher();
      const i = s.strecken.findIndex((e) => e.name === name);
      if (i >= 0 && !confirm("Strecke „" + name + "“ existiert schon. Überschreiben?")) return;
      const eintrag = { name, abschnitte };
      if (i >= 0) s.strecken[i] = eintrag; else s.strecken.push(eintrag);
      status.textContent = schreibeSpeicher(s)
        ? "Strecke „" + name + "“ gespeichert."
        : "Speichern im Browser nicht möglich.";
      zeigeGespeicherte();
    }

    $(".plus").onclick = () => addRow();
    $(".pruefen").onclick = pruefen;
    $(".speichern").onclick = speichereStrecke;

    zeigeGespeicherte();
    const start = ladeSpeicher();
    const favorit = start.strecken.find((e) => e.name === start.favorit);
    if (favorit) { ladeStrecke(favorit); if (AUTO_PRUEFEN) pruefen(); } else addRow();

    return { beenden() { laufNr++; } };
  }

  // ================= Kompakte Karte im Feed: nur Meldungen einer Strecke =================

  function feedKarte(container, ctx) {
    const name = ctx.einstellungen().strecke;
    ctx.setzeUntertitel(name ?? "");
    const root = el("div", undefined, "m-oepnv kompakt");
    const inhalt = el("div");
    root.append(el("h3", "Meldungen"), inhalt);
    container.append(root);

    let laufNr = 0;
    let geprueft = null; // Abschnitte des letzten Prüflaufs, um Änderungen der Strecke zu erkennen
    const strecke = () => ladeSpeicher().strecken.find((s) => s.name === name);

    async function aktualisieren() {
      const lauf = ++laufNr;
      const st = strecke();
      geprueft = st ? JSON.stringify(st.abschnitte) : null;
      if (!name) { inhalt.replaceChildren(el("p", "Keine Strecke ausgewählt. Entferne die Karte und füge eine Strecke neu hinzu.", "late")); return; }
      if (!st) { inhalt.replaceChildren(el("p", "Die Strecke „" + name + "“ gibt es nicht mehr.", "out")); return; }

      inhalt.replaceChildren(el("p", "Lade …", "lade"));
      const ergebnisse = [];
      for (const [linie, von, nach] of st.abschnitte) ergebnisse.push(await pruefeSicher(linie, von, nach));
      if (lauf !== laufNr) return;
      const mitMeldung = ergebnisse.filter((r) => r.probleme.length);
      inhalt.replaceChildren(...(mitMeldung.length
        ? mitMeldung.map((r) => zeige(r, false))
        : [el("div", "Keine Meldungen", "ok")]));
    }

    // Strecke wurde in der Modulansicht geändert -> neu prüfen
    const beiAenderung = () => {
      const st = strecke();
      if ((st ? JSON.stringify(st.abschnitte) : null) !== geprueft) aktualisieren();
    };
    window.addEventListener(SPEICHER_EVENT, beiAenderung);
    aktualisieren();

    return {
      aktualisieren,
      beenden() { laufNr++; window.removeEventListener(SPEICHER_EVENT, beiAenderung); },
    };
  }

  Tagesplaner.registriereModul({
    id: "oepnv",
    name: "ÖPNV-Störungen",
    beschreibung: "Störungen und Verspätungen auf gespeicherten Berliner ÖPNV-Strecken",
    symbol: "🚆",
    feedKarte,
    ansicht,
    feedOptionen: () => ladeSpeicher().strecken.map((st) => ({
      titel: st.name,
      text: st.abschnitte.map(([l, v, n]) => l + " · " + v + " → " + n).join("  |  "),
      einstellungen: { strecke: st.name },
      imFeed: feedKartenFuer(st.name).length > 0,
    })),
    feedOptionenLeer: "Keine gespeicherten Strecken vorhanden. Lege Strecken im Modul „ÖPNV-Störungen“ an.",
  });
})();
