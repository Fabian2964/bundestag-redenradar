"""Schritt 4: Web-Schnittstelle (FastAPI) und Auslieferung der Leseroberfläche."""
from collections import defaultdict
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import abgleich, config, db, embed, fragen, suche

app = FastAPI(title="Bundestags-Redenradar", version="0.1.0")
WEB = Path(__file__).resolve().parent.parent / "web"
_zustand = {}


def con():
    if "con" not in _zustand:
        _zustand["con"] = db.verbinde()
    return _zustand["con"]


def index():
    if "index" not in _zustand:
        _zustand["index"] = embed.Index()
    return _zustand["index"]


def _profil_basis(mid):
    m = con().execute("SELECT * FROM mdb WHERE id = ?", (mid,)).fetchone()
    if not m:
        raise HTTPException(404, "Abgeordnete oder Abgeordneter nicht gefunden")
    mandate = [dict(r) for r in con().execute("SELECT * FROM mandat WHERE mdb_id = ? ORDER BY wp DESC", (mid,))]
    return {**dict(m), "mandate": mandate, "aktuell": mandate[0] if mandate else None}


@app.get("/api/stand")
def stand():
    c = con()
    z = lambda sql: c.execute(sql).fetchone()[0]
    return {"reden": z("SELECT COUNT(*) FROM rede"), "abgeordnete": z("SELECT COUNT(*) FROM mdb"),
            "sitzungen": z("SELECT COUNT(*) FROM sitzung"), "abstimmungen": z("SELECT COUNT(*) FROM abstimmung"),
            "von": z("SELECT MIN(datum) FROM sitzung"), "bis": z("SELECT MAX(datum) FROM sitzung"),
            "wahlperioden": config.WAHLPERIODEN, "ki": bool(config.ANTHROPIC_API_KEY)}


@app.get("/api/abgeordnete")
def abgeordnete(q: str = Query("", max_length=80), limit: int = 20):
    """Suche nach Name, Wahlkreisname oder Wahlkreisnummer."""
    like = f"%{q.strip()}%"
    rows = con().execute(
        "SELECT m.id, m.titel, m.vorname, m.nachname, md.fraktion, md.wkr_nummer, md.wkr_name, md.wkr_land, md.wp, "
        "(SELECT COUNT(*) FROM rede r WHERE r.redner_id = m.id) reden FROM mdb m "
        "JOIN mandat md ON md.mdb_id = m.id AND md.wp = (SELECT MAX(wp) FROM mandat WHERE mdb_id = m.id) "
        "WHERE (m.vorname || ' ' || m.nachname) LIKE ? OR md.wkr_name LIKE ? OR md.wkr_nummer = ? "
        "ORDER BY reden DESC LIMIT ?", (like, like, q.strip(), limit)).fetchall()
    return [dict(r) for r in rows]


@app.get("/api/abgeordnete/{mid}")
def profil(mid: str):
    c = con()
    p = _profil_basis(mid)
    s = c.execute("SELECT COUNT(*) n, COALESCE(SUM(woerter),0) w, MIN(datum) von, MAX(datum) bis FROM rede "
                  "WHERE redner_id = ?", (mid,)).fetchone()
    themen = [dict(r) for r in c.execute(
        "SELECT t.thema, COUNT(*) reden FROM rede_thema t JOIN rede r ON r.id = t.rede_id WHERE r.redner_id = ? "
        "GROUP BY t.thema ORDER BY reden DESC", (mid,))]
    letzte = [dict(r) for r in c.execute(
        "SELECT id, datum, top, woerter, wp, sitzung_id, substr(text, 1, 400) anfang FROM rede WHERE redner_id = ? "
        "ORDER BY datum DESC LIMIT 10", (mid,))]
    for r in letzte:
        r["link"] = suche.protokoll_link(r["wp"], r["sitzung_id"])
    return {**p, "reden": s["n"], "woerter": s["w"], "von": s["von"], "bis": s["bis"],
            "themen": themen, "letzte_reden": letzte}


@app.get("/api/abgeordnete/{mid}/reden")
def reden(mid: str, thema: str | None = None, limit: int = 50):
    sql = "SELECT id, datum, top, woerter, wp, sitzung_id, substr(text, 1, 400) anfang FROM rede WHERE redner_id = ?"
    p = [mid]
    if thema:
        sql += " AND id IN (SELECT rede_id FROM rede_thema WHERE thema = ?)"
        p.append(thema)
    rows = [dict(r) for r in con().execute(sql + " ORDER BY datum DESC LIMIT ?", (*p, limit))]
    for r in rows:
        r["link"] = suche.protokoll_link(r["wp"], r["sitzung_id"])
    return rows


@app.get("/api/abgeordnete/{mid}/abstimmungen")
def abstimmungen(mid: str, limit: int = 30):
    _profil_basis(mid)
    return abgleich.fuer_mdb(con(), index(), mid, limit=limit)


@app.get("/api/reden/{rid}")
def rede(rid: str):
    r = con().execute("SELECT * FROM rede WHERE id = ?", (rid,)).fetchone()
    if not r:
        raise HTTPException(404, "Rede nicht gefunden")
    d = dict(r)
    d["link"] = suche.protokoll_link(r["wp"], r["sitzung_id"])
    d["themen"] = [x[0] for x in con().execute("SELECT thema FROM rede_thema WHERE rede_id = ?", (rid,))]
    return d


@app.get("/api/suche")
def suchen(q: str = Query(..., min_length=2, max_length=200), mdb: str | None = None, fraktion: str | None = None,
           von: str | None = None, bis: str | None = None, thema: str | None = None, k: int = 10):
    return suche.suche(con(), index(), q, k=min(k, 30), mdb=mdb, fraktion=fraktion, von=von, bis=bis, thema=thema)


class Frage(BaseModel):
    frage: str
    mdb: str | None = None
    fraktion: str | None = None
    von: str | None = None
    bis: str | None = None


@app.post("/api/frage")
def frage(f: Frage):
    if not 3 <= len(f.frage) <= 300:
        raise HTTPException(422, "Die Frage muss zwischen 3 und 300 Zeichen lang sein")
    return fragen.frage(con(), index(), f.frage, mdb=f.mdb, fraktion=f.fraktion, von=f.von, bis=f.bis)


@app.get("/api/themen")
def themenliste():
    liste, _ = db.lade_themen()
    zaehl = dict(con().execute("SELECT thema, COUNT(*) FROM rede_thema GROUP BY thema").fetchall())
    return [{"thema": t, "reden": zaehl.get(t, 0)} for t in liste]


@app.get("/api/trends")
def trends(thema: str, einheit: str = Query("quartal", pattern="^(monat|quartal)$")):
    """Anteil der Redezeit (Wörter) zu einem Thema je Fraktion und Zeitraum, in Prozent."""
    def periode(datum):
        j, m = datum[:4], int(datum[5:7])
        return f"{j}-{m:02d}" if einheit == "monat" else f"{j} Q{(m - 1) // 3 + 1}"
    gesamt, thema_w = defaultdict(int), defaultdict(int)
    for r in con().execute("SELECT r.datum, r.fraktion, r.woerter, EXISTS(SELECT 1 FROM rede_thema t WHERE "
                           "t.rede_id = r.id AND t.thema = ?) hit FROM rede r WHERE r.fraktion IS NOT NULL "
                           "AND r.datum IS NOT NULL", (thema,)):
        k = (periode(r["datum"]), r["fraktion"])
        gesamt[k] += r["woerter"]
        if r["hit"]:
            thema_w[k] += r["woerter"]
    perioden = sorted({k[0] for k in gesamt})
    fraktionen = sorted({k[1] for k in gesamt if k[1] != "fraktionslos"})
    reihen = [{"fraktion": f, "werte": [round(100 * thema_w[(p, f)] / gesamt[(p, f)], 1) if gesamt[(p, f)] else None
                                        for p in perioden]} for f in fraktionen]
    return {"thema": thema, "einheit": einheit, "perioden": perioden, "reihen": reihen}


if WEB.exists():
    app.mount("/static", StaticFiles(directory=WEB), name="static")

    @app.get("/")
    def start():
        return FileResponse(WEB / "index.html")
