#!/usr/bin/env python3
"""Browser-Tests für den Tagesplaner.

Startet einen lokalen Testserver und je Szenario einen Edge/Chrome ohne Fenster (headless) mit frischem Profil.
Der Server liefert die echte index.html aus und fügt nur für den Test tests/hilfe.js und das Szenario-Skript
vor js/app.js ein. Die Szenarien melden ihr Ergebnis per POST an den Server zurück.

Aufruf (im Projektordner):
    python tests/run.py                 alle Szenarien
    python tests/run.py aufgaben ziehen nur diese
    python tests/run.py --ohne-netz     Szenarien überspringen, die das Internet brauchen
    python tests/run.py --browser PFAD  bestimmten Browser verwenden

Exit-Code: 0 = alles bestanden, 1 = Fehler, 2 = Test konnte nicht gestartet werden.
"""
import argparse
import http.server
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

PROJEKT = Path(__file__).resolve().parent.parent
SZENARIEN = PROJEKT / "tests" / "szenarien"
NETZ = {"oepnv"}     # Szenarien, die die echte BVG-Schnittstelle abfragen
ZEITLIMIT_S = 120    # so lange wird insgesamt auf Rückmeldungen gewartet
APP_SKRIPT = '<script src="js/app.js"></script>'

BROWSER_KANDIDATEN = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
]


def finde_browser():
    for name in ("msedge", "microsoft-edge", "chrome", "google-chrome", "chromium", "chromium-browser"):
        if pfad := shutil.which(name):
            return pfad
    return next((k for k in BROWSER_KANDIDATEN if Path(k).exists()), None)


class Handler(http.server.SimpleHTTPRequestHandler):
    ergebnisse = {}
    signal = threading.Condition()

    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(PROJEKT), **k)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        pfad, _, query = self.path.partition("?")
        treffer = re.search(r"(?:^|&)test=([\w-]+)", query)
        if pfad in ("/", "/index.html") and treffer:
            html = (PROJEKT / "index.html").read_text(encoding="utf-8")
            if APP_SKRIPT not in html:
                self.send_error(500, "index.html enthält keine Zeile " + APP_SKRIPT)
                return
            einfuegen = (f'<script src="tests/hilfe.js"></script>\n'
                         f'<script src="tests/szenarien/{treffer.group(1)}.js"></script>\n')
            daten = html.replace(APP_SKRIPT, einfuegen + APP_SKRIPT, 1).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(daten)))
            self.end_headers()
            self.wfile.write(daten)
            return
        super().do_GET()

    def do_POST(self):
        treffer = re.fullmatch(r"/__ergebnis/([\w-]+)", self.path)
        if not treffer:
            self.send_error(404)
            return
        laenge = int(self.headers.get("Content-Length", 0))
        daten = json.loads(self.rfile.read(laenge) or b"{}")
        with Handler.signal:
            Handler.ergebnisse[treffer.group(1)] = daten
            Handler.signal.notify_all()
        self.send_response(204)
        self.end_headers()


def beende_browser(prozesse, laufordner):
    """Alle Browserprozesse dieses Testlaufs beenden.

    Unter Windows übergibt Edge/Chrome den Start an neue Prozesse und beendet den gestarteten; deshalb werden
    dort alle Prozesse beendet, deren Befehlszeile den Profilordner dieses Laufs enthält.
    """
    if os.name == "nt":
        ps = ("Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($env:TP_LAUF) } "
              "| ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }")
        subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps],
                       env={**os.environ, "TP_LAUF": laufordner}, capture_output=True)
    else:
        for proc in prozesse:
            try:
                os.killpg(proc.pid, 9)
            except (ProcessLookupError, PermissionError):
                pass


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    alle = sorted(p.stem for p in SZENARIEN.glob("*.js"))
    ap = argparse.ArgumentParser(description="Browser-Tests für den Tagesplaner")
    ap.add_argument("szenarien", nargs="*", help="Auswahl, Standard: alle (" + ", ".join(alle) + ")")
    ap.add_argument("--ohne-netz", action="store_true", help="Szenarien überspringen, die das Internet brauchen")
    ap.add_argument("--browser", help="Pfad zu Edge oder Chrome")
    args = ap.parse_args()

    namen = args.szenarien or alle
    if unbekannt := [n for n in namen if n not in alle]:
        print("Unbekannte Szenarien:", ", ".join(unbekannt), "| vorhanden:", ", ".join(alle))
        return 2
    if args.ohne_netz:
        namen = [n for n in namen if n not in NETZ]
    browser = args.browser or finde_browser()
    if not browser:
        print("Kein Edge oder Chrome gefunden. Pfad mit --browser angeben.")
        return 2

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    print(f"Teste {', '.join(namen)} mit {Path(browser).name} …")

    laufordner = tempfile.mkdtemp(prefix="tagesplaner-test-")  # enthält die Browserprofile dieses Laufs
    prozesse = {}
    for name in namen:
        profil = os.path.join(laufordner, name)
        befehl = [browser, "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
                  "--window-size=900,1200", f"--user-data-dir={profil}",
                  f"http://127.0.0.1:{port}/index.html?test={name}"]
        prozesse[name] = subprocess.Popen(befehl, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                          start_new_session=os.name != "nt")

    start = time.monotonic()
    with Handler.signal:
        while set(namen) - Handler.ergebnisse.keys() and time.monotonic() - start < ZEITLIMIT_S:
            Handler.signal.wait(timeout=1)
    dauer = time.monotonic() - start

    beende_browser(prozesse.values(), laufordner)
    server.shutdown()
    for _ in range(10):  # Profildateien werden erst kurz nach dem Beenden freigegeben
        shutil.rmtree(laufordner, ignore_errors=True)
        if not os.path.exists(laufordner):
            break
        time.sleep(0.5)

    fehler = 0
    for name in namen:
        print(f"\n== {name}" + (" (braucht Internet)" if name in NETZ else ""))
        ergebnis = Handler.ergebnisse.get(name)
        if ergebnis is None:
            print(f"FAIL keine Rückmeldung innerhalb von {ZEITLIMIT_S} s")
            fehler += 1
            continue
        for zeile in ergebnis.get("zeilen", []):
            print(zeile)
        fehler += ergebnis.get("fehler", 0)

    print(f"\n{'ALLES BESTANDEN' if not fehler else str(fehler) + ' FEHLER'} ({len(namen)} Szenarien, {dauer:.0f} s)")
    return 1 if fehler else 0


if __name__ == "__main__":
    sys.exit(main())
