"""Statische Demo exportieren (etwa für GitHub Pages): alle API-Antworten als JSON-Dateien vorberechnen.

Die KI-Fragefunktion braucht einen Server und fehlt in der statischen Version; dort sucht die Seite
stattdessen nach Stichworten in den Redeabschnitten und ihren deutschen Übersetzungen.
Aufruf: python -m redenradar exportieren --ziel docs
"""
import json
import shutil
from pathlib import Path

from fastapi.testclient import TestClient

from . import api, db

WEB = Path(__file__).resolve().parent.parent / "web"

# Bundestagswahlkreise 2025 sind nach Ländern nummeriert: letzte Nummer je Land
BUNDESLAENDER = [(11, "SH"), (17, "MV"), (23, "HH"), (53, "NI"), (55, "HB"), (65, "BB"), (73, "ST"), (85, "BE"),
                 (149, "NW"), (165, "SN"), (187, "HE"), (195, "TH"), (210, "RP"), (257, "BY"), (295, "BW"), (299, "SL")]


def bundesland(nr):
    return next((k for bis, k in BUNDESLAENDER if nr <= bis), None)


def _schreibe(ziel, name, daten):
    p = ziel / "data" / f"{name}.json"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(daten, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def exportiere(ziel="docs"):
    ziel = Path(ziel)
    shutil.rmtree(ziel / "data", ignore_errors=True)
    (ziel / "static").mkdir(parents=True, exist_ok=True)
    c = TestClient(api.app)
    con = db.verbinde()

    stand = c.get("/api/stand").json()
    _schreibe(ziel, "stand", stand)
    laender = [l["land"] for l in stand["laender"]]
    _schreibe(ziel, "abgeordnete", c.get("/api/abgeordnete", params={"q": "", "limit": 100000}).json())
    themen = {"": c.get("/api/themen").json()}
    themen.update({l: c.get("/api/themen", params={"land": l}).json() for l in laender})
    _schreibe(ziel, "themen", themen)
    aktiv = [t["thema"] for t in themen[""] if t["reden"]]
    _schreibe(ziel, "trends", {l: {t: c.get("/api/trends", params={"thema": t, "land": l}).json() for t in aktiv}
                               for l in laender})
    _schreibe(ziel, "vergleich", {t: c.get("/api/vergleich", params={"thema": t}).json() for t in aktiv})

    # Wahlkreis-Übersichten für die PLZ-Suche (nur Wahlkreise mit direkt gewählten Abgeordneten im Bestand)
    wp = con.execute("SELECT MAX(md.wp) FROM mandat md JOIN mdb m ON m.id = md.mdb_id WHERE m.land = 'DE'").fetchone()[0]
    for (nr,) in con.execute("SELECT DISTINCT md.wkr_nummer FROM mandat md JOIN mdb m ON m.id = md.mdb_id "
                             "WHERE m.land = 'DE' AND md.wp = ? AND md.wkr_nummer IS NOT NULL", (wp,)).fetchall():
        bl = bundesland(int(nr))
        _schreibe(ziel, f"wahlkreis/{nr}", c.get(f"/api/wahlkreis/{nr}/abstimmungen", params={"bundesland": bl}).json())

    ids = [r[0] for r in con.execute("SELECT id FROM mdb")]
    for mid in ids:
        _schreibe(ziel, f"profil/{mid}", c.get(f"/api/abgeordnete/{mid}").json())
        reden = c.get(f"/api/abgeordnete/{mid}/reden", params={"limit": 100000}).json()
        for r in reden:
            r["themen"] = [x[0] for x in con.execute("SELECT thema FROM rede_thema WHERE rede_id = ?", (r["id"],))]
        _schreibe(ziel, f"reden/{mid}", reden)
        _schreibe(ziel, f"abstimmungen/{mid}", c.get(f"/api/abgeordnete/{mid}/abstimmungen").json())

    for (rid,) in con.execute("SELECT id FROM rede"):
        _schreibe(ziel, f"rede/{rid}", c.get(f"/api/reden/{rid}").json())

    _schreibe(ziel, "abschnitte", [
        {**dict(r), "text_de": db.uebersetzung_holen(con, r["text"]) if r["sprache"] not in (None, "de") else None}
        for r in con.execute(
            "SELECT a.text, r.id rede_id, r.redner_id, r.name, r.fraktion, r.familie, r.land, r.sprache, r.datum, "
            "r.top, r.link FROM abschnitt a JOIN rede r ON r.id = a.rede_id")])

    for f in (WEB / "data").glob("*.json"):  # PLZ-Tabelle und Wahlkreisnamen
        shutil.copy(f, ziel / "data" / f.name)
    for f in ("style.css", "app.js"):
        shutil.copy(WEB / f, ziel / "static" / f)
    html = (WEB / "index.html").read_text(encoding="utf-8")
    html = html.replace('href="/static/', 'href="static/').replace('src="/static/', 'src="static/')
    html = html.replace('<script src="static/app.js">', '<script>window.REDENRADAR_STATISCH = true;</script>\n'
                        '<script src="static/app.js">')
    (ziel / "index.html").write_text(html, encoding="utf-8")
    (ziel / ".nojekyll").write_text("", encoding="utf-8")
    print(f"Statische Demo in {ziel}: {len(ids)} Abgeordnete aus {len(laender)} Parlamenten")
