// ---- Modul: Kalender (Google Kalender über ein eigenes Google-Apps-Script) ----
//
// Eine Webseite darf Google-Kalender nicht direkt lesen. Deshalb legt man einmalig ein kleines Apps-Script im
// eigenen Google-Konto an (Text siehe appsScript() unten, wird in der Modulansicht zum Kopieren angezeigt).
// Das Skript liest alle sichtbaren Kalender außer Feiertagen und liefert die Termine der nächsten Tage als JSON.
// Zugriff nur mit dem Schlüssel, den die App erzeugt und in das Skript einsetzt.
(() => {
  const { el } = Tagesplaner;

  const SPEICHER_KEY = "kalender";          // { url, schluessel, cache: { abgerufen, termine } }
  const SPEICHER_EVENT = "kalender-geaendert";
  const TAGE_VORAUS = 7;                     // Modulansicht: heute + 6 weitere Tage
  const NEU_LADEN_NACH_MIN = 15;             // beim Zurückkehren in die App neu laden, wenn älter
  const URL_MUSTER = /^https:\/\/script\.google\.com\/.+\/exec$/;

  // ================= Speicher =================

  function lade() {
    try {
      const s = JSON.parse(localStorage.getItem(SPEICHER_KEY));
      if (s && typeof s === "object") return s;
    } catch { /* leer oder nicht lesbar */ }
    return {};
  }

  function speichere(s) {
    try { localStorage.setItem(SPEICHER_KEY, JSON.stringify(s)); }
    catch { return false; }
    window.dispatchEvent(new Event(SPEICHER_EVENT));
    return true;
  }

  function neuerSchluessel() {
    const b = crypto.getRandomValues(new Uint8Array(18));
    return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  }

  // Schlüssel wird beim ersten Öffnen erzeugt und bleibt dann gleich
  function schluessel() {
    const s = lade();
    if (!s.schluessel) { s.schluessel = neuerSchluessel(); speichere(s); }
    return s.schluessel;
  }

  const eingerichtet = () => { const s = lade(); return !!(s.url && s.schluessel); };

  // ================= Abruf =================

  let laufend = null; // ein gemeinsamer Abruf für alle Karten und die Modulansicht

  function abrufen() {
    if (laufend) return laufend;
    const s = lade();
    laufend = (async () => {
      let antwort;
      try {
        antwort = await fetch(s.url + "?" + new URLSearchParams({ key: s.schluessel, tage: TAGE_VORAUS }));
      } catch {
        throw new Error("Keine Verbindung zum Skript. Stimmt die Adresse, und ist der Zugriff auf „Jeder“ gestellt?");
      }
      if (!antwort.ok) throw new Error("Skript antwortet mit HTTP " + antwort.status);
      let daten;
      try { daten = await antwort.json(); }
      catch { throw new Error("Antwort des Skripts ist unlesbar. Ist die Bereitstellung eine „Web-App“?"); }
      if (daten.fehler === "Falscher Schlüssel") {
        throw new Error("Skript meldet: Falscher Schlüssel. Dieses Gerät nutzt einen anderen Schlüssel als das Skript – "
          + "übernimm die Verbindungsadresse vom bereits verbundenen Gerät (Modul Kalender → Einrichtung).");
      }
      if (daten.fehler) throw new Error("Skript meldet: " + daten.fehler);
      if (!Array.isArray(daten.termine)) throw new Error("Antwort des Skripts enthält keine Termine.");
      const aktuell = lade();
      aktuell.cache = { abgerufen: new Date().toISOString(), termine: daten.termine };
      speichere(aktuell);
      return aktuell.cache;
    })().finally(() => { laufend = null; });
    return laufend;
  }

  const cacheAlterMin = () => {
    const c = lade().cache;
    return c ? (Date.now() - new Date(c.abgerufen)) / 60000 : Infinity;
  };

  // ================= Termine eines Tages =================

  const zwei = (n) => String(n).padStart(2, "0");
  const isoTag = (d) => d.getFullYear() + "-" + zwei(d.getMonth() + 1) + "-" + zwei(d.getDate());
  const tagBeginn = (versatz = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + versatz); return d; };
  const uhr = (d) => d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });

  // Alle Termine, die den Tag ab `beginn` berühren; ganztägige zuerst, dann nach Beginn
  function termineAm(termine, beginn) {
    const ende = new Date(beginn); ende.setDate(ende.getDate() + 1);
    const tag = isoTag(beginn);
    return termine
      .filter((t) => (t.ganztags ? t.start <= tag && tag < t.ende : new Date(t.start) < ende && new Date(t.ende) > beginn))
      .map((t) => {
        const s = new Date(t.start), e = new Date(t.ende);
        let zeit, ganzerTag = t.ganztags;
        if (!t.ganztags) {
          if (s < beginn && e >= ende) { zeit = "ganztägig"; ganzerTag = true; }
          else if (s < beginn) zeit = "bis " + uhr(e);
          else if (e > ende) zeit = "ab " + uhr(s);
          else zeit = uhr(s) + "–" + uhr(e);
        } else zeit = "ganztägig";
        return { ...t, zeit, ganzerTag, sortierung: ganzerTag ? -Infinity : Math.max(s, beginn) };
      })
      .sort((a, b) => a.sortierung - b.sortierung || a.titel.localeCompare(b.titel, "de"));
  }

  function terminZeile(t, jetzt) {
    const li = el("li");
    if (jetzt && !t.ganzerTag && new Date(t.ende) <= jetzt) li.classList.add("vorbei");
    const punkt = el("span", undefined, "punkt");
    if (t.farbe) punkt.style.background = t.farbe;
    punkt.title = t.kalender ?? "";
    const text = el("span", undefined, "termin");
    text.append(el("span", t.titel, "titel"));
    if (t.ort) text.append(el("span", " · " + t.ort, "ort"));
    li.append(punkt, el("span", t.zeit, "zeit"), text);
    return li;
  }

  const standText = (c) => "Stand: " + new Date(c.abgerufen).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) + " Uhr";

  // Neu zeichnen bei Änderungen, beim Zurückkehren in die App (ggf. neu laden) und beim Tageswechsel
  function beobachte(zeichne, laden) {
    let tag = isoTag(new Date());
    const sichtbar = () => {
      if (document.hidden) return;
      if (eingerichtet() && cacheAlterMin() > NEU_LADEN_NACH_MIN) laden(); else zeichne();
    };
    const uhrwerk = setInterval(() => {
      if (isoTag(new Date()) !== tag) { tag = isoTag(new Date()); zeichne(); }
      else zeichne(); // vergangene Termine ausgrauen
    }, 60000);
    window.addEventListener(SPEICHER_EVENT, zeichne);
    document.addEventListener("visibilitychange", sichtbar);
    return () => {
      clearInterval(uhrwerk);
      window.removeEventListener(SPEICHER_EVENT, zeichne);
      document.removeEventListener("visibilitychange", sichtbar);
    };
  }

  // ================= Kompakte Karte im Feed: Termine von heute =================

  function feedKarte(container, ctx) {
    const root = el("div", undefined, "m-kalender kompakt");
    container.append(root);
    ctx.setzeUntertitel("Heute");
    let fehler = null, laedt = false;

    function zeichne() {
      if (!eingerichtet()) {
        const p = el("p", "Noch nicht eingerichtet. ");
        const link = el("a", "Kalender verbinden");
        link.href = "#modul/kalender";
        p.append(link);
        root.replaceChildren(p);
        return;
      }
      const c = lade().cache;
      const teile = [];
      if (fehler) teile.push(el("p", fehler + (c ? " Angezeigt wird der letzte Stand." : ""), "fehler"));
      if (!c) {
        if (!fehler) teile.push(el("p", laedt ? "Lade …" : "Noch keine Termine geladen.", "lade"));
      } else {
        const heute = termineAm(c.termine, tagBeginn());
        if (!heute.length) teile.push(el("p", "Heute keine Termine", "ok"));
        else {
          const ul = el("ul", undefined, "termine");
          const jetzt = new Date();
          heute.forEach((t) => ul.append(terminZeile(t, jetzt)));
          teile.push(ul);
        }
        if (fehler || cacheAlterMin() > 60) teile.push(el("p", standText(c), "stand"));
      }
      root.replaceChildren(...teile);
    }

    async function laden() {
      if (!eingerichtet()) { zeichne(); return; }
      laedt = true; zeichne();
      try { await abrufen(); fehler = null; }
      catch (e) { fehler = e.message; }
      laedt = false; zeichne();
    }

    const stop = beobachte(zeichne, laden);
    laden();
    return { aktualisieren: laden, beenden: stop };
  }

  // ================= Vollansicht: Einrichtung + nächste 7 Tage =================

  function ansicht(container) {
    const root = el("div", undefined, "m-kalender");
    root.innerHTML = `
      <details class="einrichtung">
        <summary>Einrichtung</summary>
        <ol>
          <li><a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">script.google.com</a>
              öffnen und ein neues Projekt anlegen (mit dem Google-Konto, dessen Kalender angezeigt werden sollen).</li>
          <li>Den Inhalt von <code>Code.gs</code> komplett durch das Skript unten ersetzen und speichern.</li>
          <li>„Bereitstellen“ → „Neue Bereitstellung“ → Typ „Web-App“. Ausführen als: <b>Ich</b>,
              Zugriff: <b>Jeder</b>. Dann „Bereitstellen“ und den Zugriff auf den Kalender erlauben.
              Google warnt, die App sei nicht überprüft: „Erweitert“ → „… öffnen“ – es ist dein eigenes Skript.</li>
          <li>Die angezeigte Web-App-URL (endet auf <code>/exec</code>) hier einfügen:</li>
        </ol>
        <p class="hinweis"><b>Weiteres Gerät?</b> Dann die Schritte 1–3 überspringen und hier die
          <i>Verbindungsadresse</i> vom bereits verbundenen Gerät einfügen (dort unten „Verbindungsadresse kopieren“).
          Das Skript in Google bleibt unverändert.</p>
        <form class="verbinden">
          <input class="url" type="url" placeholder="https://script.google.com/macros/s/…/exec" required>
          <button type="submit">Speichern und testen</button>
        </form>
        <p class="status-einrichtung"></p>
        <p class="diagnose hinweis" hidden></p>
        <div class="geraet">
          <strong>Weiteres Gerät verbinden</strong>
          <p class="hinweis">Kopiert Adresse und Schlüssel dieses Geräts. Auf dem anderen Gerät oben einfügen.</p>
          <button class="geraet-kopieren" type="button">Verbindungsadresse kopieren</button>
          <p class="status-geraet hinweis"></p>
        </div>
        <div class="skript-kopf">
          <strong>Skript für Code.gs</strong>
          <button class="kopieren" type="button">Skript kopieren</button>
        </div>
        <textarea class="skript" readonly rows="10" spellcheck="false"></textarea>
        <p class="hinweis">Wer die Adresse und den Schlüssel kennt, kann deine Termine der nächsten Tage sehen –
          nicht weitergeben. Nach Änderungen am Skript: „Bereitstellen“ → „Bereitstellungen verwalten“ → Bearbeiten →
          Version „Neue Version“.</p>
        <button class="neuer-schluessel" type="button">Neuen Schlüssel erzeugen</button>
        <button class="trennen" type="button">Verbindung entfernen</button>
      </details>
      <div class="kopfzeile">
        <h3>Nächste ${TAGE_VORAUS} Tage</h3>
        <button class="neu-laden" type="button">↻ Aktualisieren</button>
      </div>
      <p class="status"></p>
      <div class="tage"></div>`;
    container.append(root);
    const $ = (sel) => root.querySelector(sel);
    let fehler = null, laedt = false;

    function zeigeEinrichtung() {
      const s = lade();
      $(".skript").value = appsScript(schluessel());
      if (s.url && document.activeElement !== $(".url")) $(".url").value = s.url;
      $(".trennen").hidden = !s.url;
      $(".geraet").hidden = !s.url;
      zeigeDiagnose();
    }

    // Bei einem Fehler: Link, der das Skript direkt im Browser öffnet, und was die Antwort bedeutet
    function zeigeDiagnose() {
      const d = $(".diagnose"), s = lade();
      d.hidden = !(fehler && s.url);
      if (d.hidden) return;
      const link = el("a", "Skript-Adresse direkt im Browser öffnen");
      link.href = s.url + "?" + new URLSearchParams({ key: s.schluessel, tage: 1 });
      link.target = "_blank";
      link.rel = "noopener";
      d.replaceChildren("Zur Prüfung: ", link, ". Was erscheint dort?", el("br"),
        "• Text mit „termine“: Das Skript funktioniert; die App wird im Browser blockiert (z. B. durch einen Werbe- oder Tracking-Blocker).", el("br"),
        "• „Falscher Schlüssel“: Dieses Gerät hat einen anderen Schlüssel als das Skript – Verbindungsadresse vom verbundenen Gerät übernehmen.", el("br"),
        "• Google-Anmeldung oder Fehlerseite: Die Bereitstellung stimmt nicht (Zugriff „Jeder“, neue Version bereitgestellt?).");
    }

    // Adresse aus dem Eingabefeld lesen: Schlüssel aus ?key= übernehmen, kontogebundenes /u/0/ entfernen
    function liesAdresse(text) {
      let u;
      try { u = new URL(text.trim()); } catch { return { fehler: "Das ist keine gültige Adresse." }; }
      const key = u.searchParams.get("key");
      u.search = "";
      u.hash = "";
      u.pathname = u.pathname.replace(/\/u\/\d+\//, "/");
      if (/\/dev$/.test(u.pathname)) {
        return { fehler: "Das ist die Test-Adresse (endet auf /dev), die nur im angemeldeten Editor funktioniert. Bitte die Web-App-URL der Bereitstellung nehmen (endet auf /exec)." };
      }
      const url = u.toString();
      if (!URL_MUSTER.test(url)) return { fehler: "Die Adresse muss mit https://script.google.com/ beginnen und auf /exec enden." };
      return { url, key: key && /^[0-9a-f]{16,}$/i.test(key) ? key : null };
    }

    function zeichne() {
      zeigeEinrichtung();
      if (!eingerichtet()) {
        $(".einrichtung").open = true;
        $(".status").textContent = "";
        $(".tage").replaceChildren(el("p", "Richte oben zuerst die Verbindung ein.", "hinweis"));
        $(".neu-laden").hidden = true;
        return;
      }
      $(".neu-laden").hidden = false;
      const c = lade().cache;
      $(".status").textContent = laedt ? "Lade …" : (fehler ? fehler + (c ? " Angezeigt wird der letzte Stand." : "") : (c ? standText(c) : ""));
      $(".status").classList.toggle("fehler", !!fehler && !laedt);
      if (!c) { $(".tage").replaceChildren(); return; }
      const jetzt = new Date();
      const tage = [];
      for (let i = 0; i < TAGE_VORAUS; i++) {
        const beginn = tagBeginn(i);
        const titel = (i === 0 ? "Heute, " : i === 1 ? "Morgen, " : "")
          + beginn.toLocaleDateString("de-DE", { weekday: i > 1 ? "long" : "short", day: "2-digit", month: "2-digit" });
        const sec = el("section", undefined, "tag");
        sec.append(el("h4", titel));
        const liste = termineAm(c.termine, beginn);
        if (!liste.length) sec.append(el("p", "keine Termine", "leer"));
        else {
          const ul = el("ul", undefined, "termine");
          liste.forEach((t) => ul.append(terminZeile(t, i === 0 ? jetzt : null)));
          sec.append(ul);
        }
        tage.push(sec);
      }
      $(".tage").replaceChildren(...tage);
    }

    async function laden() {
      if (!eingerichtet()) { zeichne(); return false; }
      laedt = true; zeichne();
      try { await abrufen(); fehler = null; }
      catch (e) { fehler = e.message; }
      laedt = false; zeichne();
      return !fehler;
    }

    $(".verbinden").onsubmit = async (e) => {
      e.preventDefault();
      const st = $(".status-einrichtung");
      const adresse = liesAdresse($(".url").value);
      if (adresse.fehler) { st.textContent = adresse.fehler; return; }
      const s = lade();
      const uebernommen = adresse.key && adresse.key !== schluessel();
      s.url = adresse.url;
      s.schluessel = adresse.key || schluessel();
      delete s.cache;
      speichere(s);
      $(".url").value = adresse.url;
      const vorspann = uebernommen ? "Schlüssel vom anderen Gerät übernommen. " : "";
      st.textContent = vorspann + "Teste Verbindung …";
      const ok = await laden();
      st.textContent = vorspann + (ok ? "Verbunden – " + lade().cache.termine.length + " Termine in den nächsten " + TAGE_VORAUS + " Tagen." : "Verbindung fehlgeschlagen: " + fehler);
      if (ok) $(".einrichtung").open = false;
    };

    $(".geraet-kopieren").onclick = async () => {
      const s = lade();
      const text = s.url + "?key=" + s.schluessel;
      try {
        await navigator.clipboard.writeText(text);
        $(".status-geraet").textContent = "Kopiert ✓ – auf dem anderen Gerät in das Adressfeld oben einfügen. Nicht weitergeben.";
      } catch {
        $(".status-geraet").textContent = "Kopieren nicht möglich. Adresse zum Abschreiben: " + text;
      }
    };

    $(".kopieren").onclick = async () => {
      try { await navigator.clipboard.writeText($(".skript").value); $(".kopieren").textContent = "Kopiert ✓"; }
      catch { $(".skript").select(); $(".kopieren").textContent = "Markiert – mit Strg+C kopieren"; }
      setTimeout(() => { $(".kopieren").textContent = "Skript kopieren"; }, 2500);
    };

    $(".neuer-schluessel").onclick = () => {
      if (!confirm("Neuen Schlüssel erzeugen? Danach musst du das Skript in Google erneut einfügen und neu bereitstellen.")) return;
      const s = lade(); s.schluessel = neuerSchluessel(); delete s.cache; speichere(s);
      $(".status-einrichtung").textContent = "Neuer Schlüssel erzeugt. Skript kopieren, in Code.gs einfügen und eine neue Version bereitstellen.";
      fehler = null;
    };

    $(".trennen").onclick = () => {
      if (!confirm("Verbindung zum Kalender entfernen? Die gespeicherten Termine werden gelöscht.")) return;
      const s = lade(); delete s.url; delete s.cache; speichere(s);
      $(".url").value = "";
      fehler = null;
    };

    $(".neu-laden").onclick = laden;

    const stop = beobachte(zeichne, laden);
    zeichne();
    if (eingerichtet() && cacheAlterMin() > 1) laden();
    return { beenden: stop };
  }

  // ================= Apps-Script (läuft in Google, nicht in der App) =================

  function appsScript(key) {
    return `// Tagesplaner – Kalender-Brücke. Liefert Termine aller angezeigten Kalender (ohne Feiertage, Wochennummern) als JSON.
// Nur Aufrufe mit dem richtigen Schlüssel werden beantwortet.
const SCHLUESSEL = "${key}";

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.key !== SCHLUESSEL) return antwort({ fehler: "Falscher Schlüssel" });
  const tage = Math.min(Math.max(parseInt(p.tage, 10) || 7, 1), 31);
  const zeitzone = Session.getScriptTimeZone();
  // Großzügiger Zeitraum (gestern bis einen Tag zu viel), damit eine abweichende Zeitzone des Skripts
  // nichts abschneidet; die App ordnet die Termine selbst den Tagen in deiner Ortszeit zu.
  const start = new Date(Date.now() - 864e5);
  const ende = new Date(Date.now() + (tage + 1) * 864e5);

  const termine = [];
  CalendarApp.getAllCalendars().forEach(function (kal) {
    // nur Kalender, die in Google angezeigt werden (Häkchen gesetzt, nicht ausgeblendet)
    if (kal.isHidden() || !kal.isSelected()) return;
    // nie: Feiertage und Wochennummern ("Kalenderwoche …")
    if (/(holiday|weeknum)@group\\.v\\.calendar\\.google\\.com$/.test(kal.getId())) return;
    kal.getEvents(start, ende).forEach(function (t) {
      if (t.getMyStatus() === CalendarApp.GuestStatus.NO) return; // abgelehnte Termine
      const ganztags = t.isAllDayEvent();
      termine.push({
        titel: t.getTitle() || "(ohne Titel)",
        ganztags: ganztags,
        start: ganztags ? Utilities.formatDate(t.getAllDayStartDate(), zeitzone, "yyyy-MM-dd") : t.getStartTime().toISOString(),
        ende: ganztags ? Utilities.formatDate(t.getAllDayEndDate(), zeitzone, "yyyy-MM-dd") : t.getEndTime().toISOString(),
        ort: t.getLocation() || "",
        kalender: kal.getName(),
        farbe: kal.getColor()
      });
    });
  });
  return antwort({ termine: termine });
}

function antwort(daten) {
  return ContentService.createTextOutput(JSON.stringify(daten)).setMimeType(ContentService.MimeType.JSON);
}
`;
  }

  Tagesplaner.registriereModul({
    id: "kalender",
    name: "Kalender",
    beschreibung: "Termine von heute aus deinem Google Kalender",
    symbol: "📅",
    feedKarte,
    ansicht,
  });
})();
