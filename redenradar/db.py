"""Schritt 2: Rohdaten in eine SQLite-Datenbank schreiben (mit Volltextindex)."""
import json
import re
import sqlite3
from pathlib import Path

from . import config, parse

SCHEMA = """
CREATE TABLE IF NOT EXISTS mdb (id TEXT PRIMARY KEY, vorname TEXT, nachname TEXT, titel TEXT, partei TEXT);
CREATE TABLE IF NOT EXISTS mandat (mdb_id TEXT, wp INTEGER, wkr_nummer TEXT, wkr_name TEXT, wkr_land TEXT,
    liste TEXT, mandatsart TEXT, fraktion TEXT, PRIMARY KEY (mdb_id, wp));
CREATE TABLE IF NOT EXISTS sitzung (id TEXT PRIMARY KEY, wp INTEGER, nr INTEGER, datum TEXT);
CREATE TABLE IF NOT EXISTS rede (id TEXT PRIMARY KEY, sitzung_id TEXT, wp INTEGER, datum TEXT, redner_id TEXT,
    name TEXT, fraktion TEXT, rolle TEXT, top TEXT, text TEXT, woerter INTEGER);
CREATE INDEX IF NOT EXISTS rede_redner ON rede(redner_id);
CREATE INDEX IF NOT EXISTS rede_datum ON rede(datum);
CREATE TABLE IF NOT EXISTS abschnitt (id INTEGER PRIMARY KEY, rede_id TEXT, nr INTEGER, text TEXT);
CREATE INDEX IF NOT EXISTS abschnitt_rede ON abschnitt(rede_id);
CREATE VIRTUAL TABLE IF NOT EXISTS abschnitt_fts USING fts5(text, content='abschnitt', content_rowid='id',
    tokenize='unicode61 remove_diacritics 2');
CREATE TABLE IF NOT EXISTS abstimmung (id INTEGER PRIMARY KEY, wp INTEGER, datum TEXT, titel TEXT,
    beschreibung TEXT, url TEXT);
CREATE TABLE IF NOT EXISTS stimme (abstimmung_id INTEGER, mdb_id TEXT, name TEXT, fraktion TEXT, votum TEXT);
CREATE INDEX IF NOT EXISTS stimme_mdb ON stimme(mdb_id);
CREATE TABLE IF NOT EXISTS rede_thema (rede_id TEXT, thema TEXT, treffer INTEGER, PRIMARY KEY (rede_id, thema));
"""

ABSCHNITT_WOERTER = 120  # Länge eines Suchabschnitts


def verbinde(pfad=None):
    pfad = Path(pfad or config.DB_PFAD)
    pfad.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(pfad, check_same_thread=False)
    con.row_factory = sqlite3.Row
    con.executescript(SCHEMA)
    return con


def abschnitte(absaetze, ziel=ABSCHNITT_WOERTER):
    """Fasst Absätze zu Suchabschnitten von etwa `ziel` Wörtern zusammen."""
    aus, puffer = [], []
    for a in absaetze:
        puffer.append(a)
        if sum(len(x.split()) for x in puffer) >= ziel:
            aus.append(" ".join(puffer))
            puffer = []
    if puffer:
        if aus and sum(len(x.split()) for x in puffer) < ziel / 3:
            aus[-1] += " " + " ".join(puffer)
        else:
            aus.append(" ".join(puffer))
    return aus


def baue(raw=None, pfad=None, wahlperioden=None):
    """Baut die Datenbank komplett neu aus dem Rohdaten-Ordner."""
    raw = Path(raw or config.RAW)
    wps = wahlperioden or config.WAHLPERIODEN
    pfad = Path(pfad or config.DB_PFAD)
    if pfad.exists():
        pfad.unlink()
    con = verbinde(pfad)

    sd = raw / "MDB_STAMMDATEN.XML"
    if sd.exists():
        mdbs, mandate = parse.stammdaten(sd, wps)
        con.executemany("INSERT OR REPLACE INTO mdb VALUES (:id,:vorname,:nachname,:titel,:partei)", mdbs)
        con.executemany("INSERT OR REPLACE INTO mandat VALUES (:mdb_id,:wp,:wkr_nummer,:wkr_name,:wkr_land,"
                        ":liste,:mandatsart,:fraktion)", mandate)
        print(f"Abgeordnete: {len(mdbs)}")

    n_reden = 0
    for datei in sorted((raw / "protokolle").glob("*.xml")):
        try:
            sitzung, reden = parse.protokoll(datei)
        except Exception as e:  # ein defektes Protokoll soll den Lauf nicht stoppen
            print(f"  {datei.name}: übersprungen ({e})")
            continue
        if sitzung["wp"] not in wps:
            continue
        con.execute("INSERT OR REPLACE INTO sitzung VALUES (:id,:wp,:nr,:datum)", sitzung)
        for r in reden:
            con.execute("INSERT OR REPLACE INTO rede VALUES (:id,:sitzung_id,:wp,:datum,:redner_id,:name,:fraktion,"
                        ":rolle,:top,:text,:woerter)", r)
            for i, t in enumerate(abschnitte(r["absaetze"])):
                con.execute("INSERT INTO abschnitt (rede_id, nr, text) VALUES (?,?,?)", (r["id"], i, t))
        n_reden += len(reden)
    con.execute("INSERT INTO abschnitt_fts(abschnitt_fts) VALUES ('rebuild')")
    print(f"Reden: {n_reden}")

    aw = raw / "abgeordnetenwatch"
    if aw.exists():
        polls, stimmen = parse.abstimmungen(aw)
        polls = [p for p in polls if p["wp"] in wps]
        con.executemany("INSERT OR REPLACE INTO abstimmung VALUES (:id,:wp,:datum,:titel,:beschreibung,:url)", polls)
        zuordnung = _namens_index(con)
        treffer = 0
        for s in stimmen:
            k = parse.name_schluessel(s["name"])
            kandidaten = zuordnung.get(k, [])
            mid = None
            if len(kandidaten) == 1:
                mid = kandidaten[0][0]
            elif kandidaten:  # gleicher Name: über die Fraktion unterscheiden
                mid = next((m for m, f in kandidaten if f == s["fraktion"]), None)
            treffer += mid is not None
            con.execute("INSERT INTO stimme VALUES (?,?,?,?,?)",
                        (s["abstimmung_id"], mid, s["name"], s["fraktion"], s["votum"]))
        print(f"Abstimmungen: {len(polls)}, Stimmen: {len(stimmen)}, zugeordnet: {treffer}")

    con.commit()
    themen(con)
    return con


def _namens_index(con):
    idx = {}
    for r in con.execute("SELECT m.id, m.vorname, m.nachname, GROUP_CONCAT(DISTINCT md.fraktion) f "
                         "FROM mdb m LEFT JOIN mandat md ON md.mdb_id = m.id GROUP BY m.id"):
        for f in (r["f"] or "").split(",") or [None]:
            idx.setdefault(parse.name_schluessel(f"{r['vorname']} {r['nachname']}"), []).append((r["id"], f or None))
    return idx


def lade_themen(datei=None):
    d = json.loads(Path(datei or config.THEMEN_DATEI).read_text(encoding="utf-8"))
    return d["themen"], d.get("min_treffer", 3)


def themen(con, datei=None):
    """Ordnet jede Rede den Themen der editierbaren Liste zu."""
    liste, minimum = lade_themen(datei)
    muster = {t: re.compile(r"\b(" + "|".join(re.escape(b.lower()) for b in bs) + r")", re.I)
              for t, bs in liste.items()}
    con.execute("DELETE FROM rede_thema")
    zeilen = []
    for r in con.execute("SELECT id, text FROM rede"):
        for t, m in muster.items():
            n = len(m.findall(r["text"]))
            if n >= minimum:
                zeilen.append((r["id"], t, n))
    con.executemany("INSERT INTO rede_thema VALUES (?,?,?)", zeilen)
    con.commit()
    print(f"Themenzuordnungen: {len(zeilen)}")
