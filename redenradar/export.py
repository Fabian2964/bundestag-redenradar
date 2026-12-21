"""Statische Demo exportieren (etwa für GitHub Pages): alle API-Antworten als JSON-Dateien vorberechnen.

Die KI-Fragefunktion braucht einen Server und fehlt in der statischen Version; dort sucht die Seite
stattdessen nach Stichworten in den Redeabschnitten.
Aufruf: python -m redenradar exportieren --ziel docs
"""
import json
import shutil
from pathlib import Path

from fastapi.testclient import TestClient

from . import api, db

WEB = Path(__file__).resolve().parent.parent / "web"


def _schreibe(ziel, name, daten):
    p = ziel / "data" / f"{name}.json"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(daten, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def exportiere(ziel="docs"):
    ziel = Path(ziel)
    if ziel.exists():
        shutil.rmtree(ziel / "data", ignore_errors=True)
    (ziel / "static").mkdir(parents=True, exist_ok=True)
    c = TestClient(api.app)
    con = db.verbinde()

    _schreibe(ziel, "stand", c.get("/api/stand").json())
    _schreibe(ziel, "abgeordnete", c.get("/api/abgeordnete", params={"q": "", "limit": 10000}).json())
    themen = c.get("/api/themen").json()
    _schreibe(ziel, "themen", themen)
    _schreibe(ziel, "trends", {t["thema"]: c.get("/api/trends", params={"thema": t["thema"]}).json()
                               for t in themen if t["reden"]})

    ids = [r[0] for r in con.execute("SELECT DISTINCT redner_id FROM rede UNION SELECT id FROM mdb")]
    for mid in ids:
        if not con.execute("SELECT 1 FROM mdb WHERE id = ?", (mid,)).fetchone():
            continue
        _schreibe(ziel, f"profil/{mid}", c.get(f"/api/abgeordnete/{mid}").json())
        reden = c.get(f"/api/abgeordnete/{mid}/reden", params={"limit": 100000}).json()
        for r in reden:
            r["themen"] = [x[0] for x in con.execute("SELECT thema FROM rede_thema WHERE rede_id = ?", (r["id"],))]
        _schreibe(ziel, f"reden/{mid}", reden)
        _schreibe(ziel, f"abstimmungen/{mid}", c.get(f"/api/abgeordnete/{mid}/abstimmungen").json())

    for (rid,) in con.execute("SELECT id FROM rede"):
        _schreibe(ziel, f"rede/{rid}", c.get(f"/api/reden/{rid}").json())

    from . import suche
    _schreibe(ziel, "abschnitte", [
        {**dict(r), "link": suche.protokoll_link(r["wp"], r["sitzung_id"])} for r in con.execute(
            "SELECT a.text, r.id rede_id, r.redner_id, r.name, r.fraktion, r.datum, r.wp, r.sitzung_id, r.top "
            "FROM abschnitt a JOIN rede r ON r.id = a.rede_id")])

    for f in ("style.css", "app.js"):
        shutil.copy(WEB / f, ziel / "static" / f)
    html = (WEB / "index.html").read_text(encoding="utf-8")
    html = html.replace('href="/static/', 'href="static/').replace('src="/static/', 'src="static/')
    html = html.replace('<script src="static/app.js">', '<script>window.REDENRADAR_STATISCH = true;</script>\n'
                        '<script src="static/app.js">')
    (ziel / "index.html").write_text(html, encoding="utf-8")
    (ziel / ".nojekyll").write_text("", encoding="utf-8")
    print(f"Statische Demo in {ziel}: {len(ids)} Abgeordnete")
