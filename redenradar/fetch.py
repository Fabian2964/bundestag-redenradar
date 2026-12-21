"""Schritt 1: Rohdaten herunterladen.

- Plenarprotokolle (XML) über die DIP-API des Bundestags
- Stammdaten aller Abgeordneten (ZIP mit MDB_STAMMDATEN.XML) von bundestag.de
- Namentliche Abstimmungen über die API von abgeordnetenwatch.de (Daten unter CC0)

Bereits heruntergeladene Dateien werden übersprungen, ein erneuter Lauf holt nur Neues.
"""
import io
import json
import time
import zipfile

import requests

from . import config

S = requests.Session()
S.headers["User-Agent"] = config.USER_AGENT


def _get(url, **kw):
    for versuch in range(4):
        try:
            r = S.get(url, timeout=60, **kw)
            if r.status_code in (429, 502, 503, 504):
                raise requests.HTTPError(f"HTTP {r.status_code}")
            r.raise_for_status()
            return r
        except (requests.ConnectionError, requests.Timeout, requests.HTTPError) as e:
            if versuch == 3:
                raise
            warte = 2 ** versuch * 2
            print(f"  {e}, neuer Versuch in {warte} s")
            time.sleep(warte)


def protokolle(wahlperioden=None):
    """Lädt alle Plenarprotokolle (XML) der Wahlperioden über die DIP-API."""
    if not config.DIP_API_KEY:
        raise SystemExit("DIP_API_KEY fehlt. Den öffentlichen Schlüssel nennt das Informationsblatt zur DIP-API, "
                         "siehe README.")
    ziel = config.RAW / "protokolle"
    ziel.mkdir(parents=True, exist_ok=True)
    kopf = {"Authorization": f"ApiKey {config.DIP_API_KEY}"}
    neu = 0
    for wp in wahlperioden or config.WAHLPERIODEN:
        cursor, gesehen = None, set()
        while True:
            params = {"f.wahlperiode": wp, "f.zuordnung": "BT", "format": "json"}
            if cursor:
                params["cursor"] = cursor
            d = _get(f"{config.DIP_API}/plenarprotokoll", params=params, headers=kopf).json()
            for doc in d.get("documents", []):
                nr = doc.get("dokumentnummer", "").replace("/", "")
                url = (doc.get("fundstelle") or {}).get("xml_url")
                if not nr or nr in gesehen:
                    continue
                gesehen.add(nr)
                datei = ziel / f"{nr}.xml"
                if datei.exists():
                    continue
                if not url:
                    print(f"  {nr}: noch kein XML verfügbar")
                    continue
                datei.write_bytes(_get(url).content)
                neu += 1
                print(f"  {nr} geladen")
            neuer_cursor = d.get("cursor")
            if not d.get("documents") or neuer_cursor == cursor:
                break
            cursor = neuer_cursor
    print(f"Plenarprotokolle: {neu} neu")


def stammdaten():
    """Lädt die Stammdaten aller Abgeordneten seit 1949."""
    ziel = config.RAW / "MDB_STAMMDATEN.XML"
    ziel.parent.mkdir(parents=True, exist_ok=True)
    z = zipfile.ZipFile(io.BytesIO(_get(config.STAMMDATEN_URL).content))
    name = next(n for n in z.namelist() if n.upper().endswith("MDB_STAMMDATEN.XML"))
    ziel.write_bytes(z.read(name))
    print(f"Stammdaten: {ziel}")


def _aw(pfad, **params):
    """Alle Seiten eines abgeordnetenwatch-Endpunkts."""
    aus, start = [], 0
    while True:
        d = _get(f"{config.ABGEORDNETENWATCH_API}/{pfad}",
                 params={**params, "range_start": start, "range_end": 1000}).json()
        aus += d.get("data", [])
        res = (d.get("meta") or {}).get("result") or {}
        total = res.get("total", len(aus))
        start += 1000
        if start >= total or not d.get("data"):
            return aus


def abstimmungen(wahlperioden=None):
    """Lädt namentliche Abstimmungen samt Einzelstimmen von abgeordnetenwatch.de."""
    ziel = config.RAW / "abgeordnetenwatch"
    ziel.mkdir(parents=True, exist_ok=True)
    perioden = _aw("parliament-periods", parliament=5)  # 5 = Bundestag
    gesucht = set(wahlperioden or config.WAHLPERIODEN)
    # Wahlperioden des Bundestags: 20. ab 2021, 21. ab 2025
    beginn = {20: "2021", 21: "2025"}
    for p in perioden:
        if p.get("type") != "legislature":
            continue
        start = (p.get("start_date_period") or "")[:4]
        wp = next((w for w, j in beginn.items() if j == start), None)
        if wp not in gesucht:
            continue
        polls = _aw("polls", field_legislature=p["id"])
        (ziel / f"polls_{wp}.json").write_text(json.dumps(polls, ensure_ascii=False), encoding="utf-8")
        for poll in polls:
            datei = ziel / f"votes_{poll['id']}.json"
            if datei.exists():
                continue
            votes = _aw("votes", poll=poll["id"])
            datei.write_text(json.dumps(votes, ensure_ascii=False), encoding="utf-8")
            print(f"  Abstimmung {poll['id']}: {len(votes)} Stimmen")
        print(f"Abstimmungen WP {wp}: {len(polls)}")


def alles(laender=None):
    from .laender import modul
    for land in laender or config.LAENDER:
        print(f"== {land}")
        try:
            if land == "DE":
                stammdaten()
                protokolle()
                abstimmungen()
            else:
                modul(land).laden(config.RAW / land)
        except Exception as e:  # ein Parlament darf ausfallen, ohne den Lauf zu stoppen
            print(f"{land}: Fehler beim Laden ({e})")


def pruefen(laender=None):
    """Lädt je Land eine kleine Stichprobe in einen Prüfordner und liest sie. Zeigt, ob das Live-Format passt."""
    import tempfile
    from pathlib import Path

    from .laender import modul
    for land in laender or [l for l in config.LAENDER if l != "DE"]:
        ordner = Path(tempfile.mkdtemp(prefix=f"redenradar_{land}_"))
        print(f"== {land} (Stichprobe in {ordner})")
        try:
            m = modul(land)
            if land == "PL":
                m.laden(ordner, max_sitzungen=1)
            elif land == "EU":
                m.laden(ordner, max_seiten=1)
            else:
                m.laden(ordner)
            d = m.lesen(ordner)
            print({k: len(v) for k, v in d.items()})
            if d["reden"]:
                r = d["reden"][0]
                print(f"Beispiel: {r['name']} ({r['fraktion']}), {r['datum']}: {' '.join(r['absaetze'])[:200]}")
            else:
                print("Keine Reden gelesen: Format prüfen, Rohdaten liegen im Ordner oben.")
        except Exception as e:
            print(f"{land}: Fehler ({e}); Rohdaten liegen im Ordner oben.")
