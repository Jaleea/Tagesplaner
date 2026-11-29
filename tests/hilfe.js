// Testhilfe: wird von tests/run.py vor dem Szenario und vor js/app.js in die Seite eingefügt.
// Jedes Szenario startet mit leerem localStorage; confirm() wird immer mit "OK" beantwortet.
(() => {
  const zeilen = [];
  let fehler = 0;
  const name = new URLSearchParams(location.search).get("test");
  const zwei = (n) => String(n).padStart(2, "0");

  const Test = {
    pruefe(bedingung, text) {
      if (!bedingung) fehler++;
      zeilen.push((bedingung ? "OK   " : "FAIL ") + text);
      return bedingung;
    },
    log: (...teile) => zeilen.push("       " + teile.join(" ")),
    warte: (ms) => new Promise((r) => setTimeout(r, ms)),
    // wartet, bis bedingung() wahr ist (oder die Zeit abläuft); liefert, ob sie eingetreten ist
    async bis(bedingung, ms = 30000) {
      for (let t = 0; t < ms; t += 100) { if (bedingung()) return true; await Test.warte(100); }
      return bedingung();
    },
    // Datum vor n Tagen als JJJJ-MM-TT (lokal)
    datum(tageZurueck = 0) {
      const d = new Date();
      d.setDate(d.getDate() - tageZurueck);
      return d.getFullYear() + "-" + zwei(d.getMonth() + 1) + "-" + zwei(d.getDate());
    },
    setze: (key, wert) => localStorage.setItem(key, JSON.stringify(wert)),
    lies: (key) => JSON.parse(localStorage.getItem(key) || "null"),
    sichtbar: (id) => !document.getElementById(id).hidden,
    knopf: (root, muster) => [...root.querySelectorAll("button")].find((b) => muster.test(b.textContent)),
    text: (elem) => elem.innerText.replace(/\n+/g, " / "),
    gehe: async (hash) => { location.hash = hash; await Test.warte(100); },

    // Szenario registrieren: läuft nach dem vollständigen Laden der Seite
    szenario(fn) {
      window.addEventListener("load", async () => {
        try {
          await Test.warte(100);
          await fn(Test);
        } catch (e) {
          fehler++;
          zeilen.push("FAIL Abbruch: " + (e.stack || e));
        }
        fetch("/__ergebnis/" + name, { method: "POST", body: JSON.stringify({ fehler, zeilen }) });
      });
    },
  };
  window.Test = Test;

  window.addEventListener("error", (e) => { fehler++; zeilen.push("FAIL JS-Fehler: " + e.message + " (" + e.filename + ":" + e.lineno + ")"); });
  window.addEventListener("unhandledrejection", (e) => { fehler++; zeilen.push("FAIL Unbehandelter Fehler: " + e.reason); });
  window.confirm = () => true;
  window.alert = (m) => Test.log("alert:", m);
  localStorage.clear();
})();
