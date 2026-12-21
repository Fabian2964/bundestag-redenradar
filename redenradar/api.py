"""Schritt 4: Web-Schnittstelle (FastAPI) und Auslieferung der Leseroberfläche."""
from collections import defaultdict
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import abgleich, config, db, embed, fragen, suche, uebersetzen
from .laender import LAENDER, SPRACHEN

app = FastAPI(title="Redenradar", version="0.2.0")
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


def _quartal(datum):
    return f"{datum[:4]} Q{(int(datum[5:7]) - 1) // 3 + 1}"


@app.get("/api/stand")
def stand():
    c = con()
    je_land = {r["land"]: {"reden": r["n"], "von": r["von"], "bis": r["bis"]} for r in c.execute(
        "SELECT land, COUNT(*) n, MIN(datum) von, MAX(datum) bis FROM rede GROUP BY land")}
    z = lambda sql: c.execute(sql).fetchone()[0]
    return {"reden": z("SELECT COUNT(*) FROM rede"), "abgeordnete": z("SELECT COUNT(*) FROM mdb"),
            "sitzungen": z("SELECT COUNT(*) FROM sitzung"), "abstimmungen": z("SELECT COUNT(*) FROM abstimmung"),
            "von": z("SELECT MIN(datum) FROM sitzung"), "bis": z("SELECT MAX(datum) FROM sitzung"),
            "laender": [{"land": k, **v, **je_land.get(k, {"reden": 0})} for k, v in LAENDER.items() if k in je_land],
            "familien": db.familien()["familien"], "ki": bool(config.ANTHROPIC_API_KEY)}


@app.get("/api/abgeordnete")
def abgeordnete(q: str = Query("", max_length=80), land: str | None = None, limit: int = 20):
    """Suche nach Name, Wahlkreisname oder Wahlkreisnummer."""
    like = f"%{q.strip()}%"
    sql = ("SELECT m.id, m.land, m.titel, m.vorname, m.nachname, m.partei, md.fraktion, md.familie, md.wkr_nummer, md.wkr_name, "
           "md.wkr_land, md.wp, (SELECT COUNT(*) FROM rede r WHERE r.redner_id = m.id) reden FROM mdb m "
           "JOIN mandat md ON md.mdb_id = m.id AND md.wp = (SELECT MAX(wp) FROM mandat WHERE mdb_id = m.id) "
           "WHERE ((m.vorname || ' ' || m.nachname) LIKE ? OR md.wkr_name LIKE ? OR md.wkr_nummer = ?)")
    p = [like, like, q.strip()]
    if land:
        sql += " AND m.land = ?"
        p.append(land)
    rows = con().execute(sql + " ORDER BY reden DESC LIMIT ?", (*p, limit)).fetchall()
    return [dict(r) for r in rows]


@app.get("/api/abgeordnete/{mid}")
def profil(mid: str):
    c = con()
    m = c.execute("SELECT * FROM mdb WHERE id = ?", (mid,)).fetchone()
    if not m:
        raise HTTPException(404, "Abgeordnete oder Abgeordneter nicht gefunden")
    mandate = [dict(r) for r in c.execute("SELECT * FROM mandat WHERE mdb_id = ? ORDER BY wp DESC", (mid,))]
    s = c.execute("SELECT COUNT(*) n, COALESCE(SUM(woerter),0) w, MIN(datum) von, MAX(datum) bis FROM rede "
                  "WHERE redner_id = ?", (mid,)).fetchone()
    themen = [dict(r) for r in c.execute(
        "SELECT t.thema, COUNT(*) reden FROM rede_thema t JOIN rede r ON r.id = t.rede_id WHERE r.redner_id = ? "
        "GROUP BY t.thema ORDER BY reden DESC", (mid,))]
    return {**dict(m), "parlament": LAENDER[m["land"]]["parlament"], "land_name": LAENDER[m["land"]]["name"],
            "mandate": mandate, "aktuell": mandate[0] if mandate else None,
            "familie_name": db.familien()["familien"].get((mandate[0] if mandate else {}).get("familie") or "OHNE"),
            "reden": s["n"], "woerter": s["w"], "von": s["von"], "bis": s["bis"], "themen": themen}


@app.get("/api/abgeordnete/{mid}/reden")
def reden(mid: str, thema: str | None = None, limit: int = 50):
    sql = ("SELECT id, datum, top, woerter, wp, sitzung_id, sprache, link, substr(text, 1, 400) anfang "
           "FROM rede WHERE redner_id = ?")
    p = [mid]
    if thema:
        sql += " AND id IN (SELECT rede_id FROM rede_thema WHERE thema = ?)"
        p.append(thema)
    rows = [dict(r) for r in con().execute(sql + " ORDER BY datum DESC LIMIT ?", (*p, limit))]
    for r in rows:
        if r["sprache"] not in (None, "de"):
            erster = con().execute("SELECT text FROM abschnitt WHERE rede_id = ? ORDER BY nr LIMIT 1", (r["id"],)).fetchone()
            r["anfang_de"] = (db.uebersetzung_holen(con(), erster[0]) or "")[:400] if erster else None
    return rows


@app.get("/api/abgeordnete/{mid}/abstimmungen")
def abstimmungen(mid: str, limit: int = 30):
    if not con().execute("SELECT 1 FROM mdb WHERE id = ?", (mid,)).fetchone():
        raise HTTPException(404, "Abgeordnete oder Abgeordneter nicht gefunden")
    return abgleich.fuer_mdb(con(), index(), mid, limit=limit)


def _zaehle(rows):
    z = {"ja": 0, "nein": 0, "enthalten": 0, "nicht abgegeben": 0}
    for r in rows:
        z[r[0] if r[0] in z else "nicht abgegeben"] += r[1]
    return z


@app.get("/api/wahlkreis/{nr}/abstimmungen")
def wahlkreis_abstimmungen(nr: str, bundesland: str | None = None, limit: int = 8):
    """Übersicht für einen Bundestagswahlkreis: die letzten namentlichen Abstimmungen mit dem Votum der
    direkt gewählten Abgeordneten, dem Gesamtergebnis und dem Ergebnis der Abgeordneten aus dem Bundesland."""
    c = con()
    wp = c.execute("SELECT MAX(md.wp) FROM mandat md JOIN mdb m ON m.id = md.mdb_id WHERE m.land = 'DE'").fetchone()[0]
    direkt = [dict(r) for r in c.execute(
        "SELECT m.id, m.titel, m.vorname, m.nachname, md.fraktion, md.familie FROM mandat md JOIN mdb m ON m.id = md.mdb_id "
        "WHERE m.land = 'DE' AND md.wp = ? AND md.wkr_nummer = ?", (wp, nr))]
    ids = [d["id"] for d in direkt]
    if ids:
        ph = ",".join("?" * len(ids))
        abst = c.execute(f"SELECT DISTINCT a.* FROM abstimmung a JOIN stimme s ON s.abstimmung_id = a.id "
                         f"WHERE a.land = 'DE' AND s.mdb_id IN ({ph}) ORDER BY a.datum DESC LIMIT ?", (*ids, limit)).fetchall()
    else:
        abst = c.execute("SELECT * FROM abstimmung WHERE land = 'DE' ORDER BY datum DESC LIMIT ?", (limit,)).fetchall()
    aus = []
    for a in abst:
        direkt_votum = {r["mdb_id"]: r["votum"] for r in c.execute(
            f"SELECT mdb_id, votum FROM stimme WHERE abstimmung_id = ? AND mdb_id IN ({','.join('?' * len(ids)) or 'NULL'})",
            (a["id"], *ids))}
        gesamt = _zaehle(c.execute("SELECT votum, COUNT(*) FROM stimme WHERE abstimmung_id = ? GROUP BY votum", (a["id"],)))
        land = None
        if bundesland:
            land = _zaehle(c.execute(
                "SELECT s.votum, COUNT(*) FROM stimme s JOIN mandat md ON md.mdb_id = s.mdb_id AND md.wp = ? "
                "WHERE s.abstimmung_id = ? AND COALESCE(NULLIF(md.wkr_land, ''), md.liste) = ? GROUP BY s.votum",
                (wp, a["id"], bundesland)))
        aus.append({"abstimmung": {k: a[k] for k in ("id", "datum", "titel", "beschreibung", "url")},
                    "direkt": direkt_votum, "gesamt": gesamt, "bundesland": land})
    return {"wahlkreis": nr, "bundesland": bundesland, "direkt": direkt, "abstimmungen": aus}


@app.get("/api/reden/{rid}")
def rede(rid: str):
    r = con().execute("SELECT * FROM rede WHERE id = ?", (rid,)).fetchone()
    if not r:
        raise HTTPException(404, "Rede nicht gefunden")
    d = dict(r)
    d["themen"] = [x[0] for x in con().execute("SELECT thema FROM rede_thema WHERE rede_id = ?", (rid,))]
    d["text_de"] = uebersetzen.rede_de(con(), rid, r["sprache"])
    d["sprache_name"] = SPRACHEN.get(r["sprache"] or "", r["sprache"])
    return d


@app.get("/api/suche")
def suchen(q: str = Query(..., min_length=2, max_length=200), mdb: str | None = None, fraktion: str | None = None,
           von: str | None = None, bis: str | None = None, thema: str | None = None, land: str | None = None,
           k: int = 10):
    return suche.suche(con(), index(), q, k=min(k, 30), mdb=mdb, fraktion=fraktion, von=von, bis=bis, thema=thema,
                       land=land)


class Frage(BaseModel):
    frage: str
    mdb: str | None = None
    fraktion: str | None = None
    land: str | None = None
    von: str | None = None
    bis: str | None = None


@app.post("/api/frage")
def frage(f: Frage):
    if not 3 <= len(f.frage) <= 300:
        raise HTTPException(422, "Die Frage muss zwischen 3 und 300 Zeichen lang sein")
    return fragen.frage(con(), index(), f.frage, mdb=f.mdb, fraktion=f.fraktion, land=f.land, von=f.von, bis=f.bis)


@app.get("/api/themen")
def themenliste(land: str | None = None):
    liste, _ = db.lade_themen()
    sql = "SELECT t.thema, COUNT(*) FROM rede_thema t JOIN rede r ON r.id = t.rede_id"
    zaehl = dict(con().execute(sql + (" WHERE r.land = ?" if land else "") + " GROUP BY t.thema",
                               (land,) if land else ()).fetchall())
    return [{"thema": t, "reden": zaehl.get(t, 0)} for t in liste]


def _anteile(thema, gruppe, wo="1=1", p=()):
    """Anteil der Wörter zu einem Thema je (Quartal, Gruppe) in Prozent."""
    gesamt, treffer = defaultdict(int), defaultdict(int)
    for r in con().execute(f"SELECT r.datum, {gruppe} g, r.woerter, EXISTS(SELECT 1 FROM rede_thema t WHERE "
                           f"t.rede_id = r.id AND t.thema = ?) hit FROM rede r WHERE r.datum IS NOT NULL AND {wo}",
                           (thema, *p)):
        if r["g"] is None:
            continue
        k = (_quartal(r["datum"]), r["g"])
        gesamt[k] += r["woerter"]
        if r["hit"]:
            treffer[k] += r["woerter"]
    return gesamt, treffer


@app.get("/api/trends")
def trends(thema: str, land: str = "DE"):
    """Anteil der Redezeit (Wörter) zu einem Thema je Fraktion eines Parlaments und Quartal, in Prozent."""
    gesamt, treffer = _anteile(thema, "r.fraktion", "r.land = ?", (land,))
    perioden = sorted({k[0] for k in gesamt})
    fraktionen = sorted({k[1] for k in gesamt if k[1] not in ("fraktionslos", "NI")})
    return {"thema": thema, "land": land, "perioden": perioden, "reihen": [
        {"fraktion": f, "familie": db.familie(land, f),
         "werte": [round(100 * treffer[(p, f)] / gesamt[(p, f)], 1) if gesamt[(p, f)] else None for p in perioden]}
        for f in fraktionen]}


@app.get("/api/vergleich")
def vergleich(thema: str):
    """Ländervergleich: Anteil der Redezeit zum Thema je Parlament und Quartal, dazu je Parteienfamilie und Parlament."""
    gesamt, treffer = _anteile(thema, "r.land")
    perioden = sorted({k[0] for k in gesamt})
    laender = [l for l in LAENDER if any(k[1] == l for k in gesamt)]
    fg, ft = defaultdict(int), defaultdict(int)
    for r in con().execute("SELECT r.land, r.familie, r.woerter, EXISTS(SELECT 1 FROM rede_thema t WHERE "
                           "t.rede_id = r.id AND t.thema = ?) hit FROM rede r", (thema,)):
        fg[(r["familie"], r["land"])] += r["woerter"]
        if r["hit"]:
            ft[(r["familie"], r["land"])] += r["woerter"]
    labels = db.familien()["familien"]
    return {"thema": thema, "perioden": perioden,
            "laender": [{"land": l, "name": LAENDER[l]["name"], "parlament": LAENDER[l]["parlament"],
                         "werte": [round(100 * treffer[(p, l)] / gesamt[(p, l)], 1) if gesamt[(p, l)] else None
                                   for p in perioden]} for l in laender],
            "familien": [{"familie": f, "name": labels[f],
                          "werte": {l: round(100 * ft[(f, l)] / fg[(f, l)], 1) for l in laender if fg[(f, l)]}}
                         for f in labels if f != "OHNE" and any(fg[(f, l)] for l in laender)]}


if WEB.exists():
    app.mount("/static", StaticFiles(directory=WEB), name="static")
    app.mount("/data", StaticFiles(directory=WEB / "data"), name="data")  # PLZ-Tabelle

    @app.get("/")
    def start():
        return FileResponse(WEB / "index.html")
