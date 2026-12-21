"""Schritt 2: Rohdaten in eine SQLite-Datenbank schreiben (mit Volltextindex).

Alle Parlamente landen in denselben Tabellen, unterschieden durch die Spalte `land`.
IDs anderer Länder bekommen das Länderkürzel als Präfix (AT-…, FR-…, PL-…, EU-…); der Bundestag behält seine IDs.
"""
import hashlib
import json
import re
import sqlite3
from pathlib import Path

from . import config, parse
from .laender import LAENDER, modul

SCHEMA = """
CREATE TABLE IF NOT EXISTS mdb (id TEXT PRIMARY KEY, land TEXT, vorname TEXT, nachname TEXT, titel TEXT, partei TEXT);
CREATE TABLE IF NOT EXISTS mandat (mdb_id TEXT, wp INTEGER, wkr_nummer TEXT, wkr_name TEXT, wkr_land TEXT,
    liste TEXT, mandatsart TEXT, fraktion TEXT, familie TEXT, PRIMARY KEY (mdb_id, wp));
CREATE TABLE IF NOT EXISTS sitzung (id TEXT PRIMARY KEY, land TEXT, wp INTEGER, nr INTEGER, datum TEXT, link TEXT);
CREATE TABLE IF NOT EXISTS rede (id TEXT PRIMARY KEY, land TEXT, sitzung_id TEXT, wp INTEGER, datum TEXT,
    redner_id TEXT, name TEXT, fraktion TEXT, familie TEXT, rolle TEXT, top TEXT, text TEXT, woerter INTEGER,
    sprache TEXT, link TEXT);
CREATE INDEX IF NOT EXISTS rede_redner ON rede(redner_id);
CREATE INDEX IF NOT EXISTS rede_datum ON rede(datum);
CREATE INDEX IF NOT EXISTS rede_land ON rede(land);
CREATE TABLE IF NOT EXISTS abschnitt (id INTEGER PRIMARY KEY, rede_id TEXT, nr INTEGER, text TEXT);
CREATE INDEX IF NOT EXISTS abschnitt_rede ON abschnitt(rede_id);
CREATE VIRTUAL TABLE IF NOT EXISTS abschnitt_fts USING fts5(text, content='abschnitt', content_rowid='id',
    tokenize='unicode61 remove_diacritics 2');
CREATE TABLE IF NOT EXISTS abstimmung (id TEXT PRIMARY KEY, land TEXT, wp INTEGER, datum TEXT, titel TEXT,
    beschreibung TEXT, url TEXT);
CREATE TABLE IF NOT EXISTS stimme (abstimmung_id TEXT, mdb_id TEXT, name TEXT, fraktion TEXT, votum TEXT);
CREATE INDEX IF NOT EXISTS stimme_mdb ON stimme(mdb_id);
CREATE TABLE IF NOT EXISTS rede_thema (rede_id TEXT, thema TEXT, treffer REAL, PRIMARY KEY (rede_id, thema));
CREATE TABLE IF NOT EXISTS uebersetzung (schluessel TEXT PRIMARY KEY, sprache TEXT, de TEXT, quelle TEXT);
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


# ---------- Parteienfamilien ----------

_familien = None


def familien():
    global _familien
    if _familien is None:
        _familien = json.loads(config.PARTEIFAMILIEN.read_text(encoding="utf-8"))
    return _familien


def familie(land, fraktion):
    if not fraktion:
        return "OHNE"
    regeln = familien()["zuordnung"].get(land, [])
    f = fraktion.lower()
    for r in regeln:
        if r[0].lower() == f:
            return r[1]
    for r in regeln:
        if r[0].lower() in f:
            return r[1]
    return "OHNE"


# ---------- Übersetzungscache ----------

def schluessel(text):
    return hashlib.sha1(text.strip().encode("utf-8")).hexdigest()


def uebersetzung_holen(con, text):
    r = con.execute("SELECT de FROM uebersetzung WHERE schluessel = ?", (schluessel(text),)).fetchone()
    return r[0] if r else None


def uebersetzung_speichern(con, text, sprache, de, quelle):
    con.execute("INSERT OR REPLACE INTO uebersetzung VALUES (?,?,?,?)", (schluessel(text), sprache, de, quelle))


# ---------- Aufbau ----------

def _einfuegen(con, land, daten, sprache_std):
    p = "" if land == "DE" else f"{land}-"
    for m in daten["mdbs"]:
        con.execute("INSERT OR REPLACE INTO mdb VALUES (?,?,?,?,?,?)",
                    (p + m["id"], land, m["vorname"], m["nachname"], m.get("titel", ""), m.get("partei", "")))
    for m in daten["mandate"]:
        con.execute("INSERT OR REPLACE INTO mandat VALUES (?,?,?,?,?,?,?,?,?)",
                    (p + m["mdb_id"], m["wp"], m.get("wkr_nummer"), m.get("wkr_name"), m.get("wkr_land"),
                     m.get("liste"), m.get("mandatsart"), m.get("fraktion"), familie(land, m.get("fraktion"))))
    for s in daten["sitzungen"]:
        con.execute("INSERT OR REPLACE INTO sitzung VALUES (?,?,?,?,?,?)",
                    (p + s["id"], land, s["wp"], s["nr"], s["datum"], s.get("link")))
    for r in daten["reden"]:
        text = "\n".join(r["absaetze"])
        con.execute("INSERT OR REPLACE INTO rede VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (p + r["id"], land, p + r["sitzung_id"], r["wp"], r["datum"], p + r["redner_id"], r["name"],
                     r["fraktion"], familie(land, r["fraktion"]), r.get("rolle"), r.get("top", ""), text,
                     len(text.split()), r.get("sprache") or sprache_std, r.get("link")))
        for i, t in enumerate(abschnitte(r["absaetze"])):
            con.execute("INSERT INTO abschnitt (rede_id, nr, text) VALUES (?,?,?)", (p + r["id"], i, t))
    for a in daten["abstimmungen"]:
        con.execute("INSERT OR REPLACE INTO abstimmung VALUES (?,?,?,?,?,?,?)",
                    (p + str(a["id"]), land, a["wp"], a["datum"], a["titel"], a["beschreibung"], a["url"]))
    for s in daten["stimmen"]:
        con.execute("INSERT INTO stimme VALUES (?,?,?,?,?)",
                    (p + str(s["abstimmung_id"]), (p + s["mdb_id"]) if s.get("mdb_id") else None, s.get("name", ""),
                     s.get("fraktion"), s["votum"]))
    print(f"{land}: {len(daten['mdbs'])} Abgeordnete, {len(daten['reden'])} Reden, "
          f"{len(daten['abstimmungen'])} Abstimmungen, {len(daten['stimmen'])} Stimmen")


def _bundestag(con, raw, wps):
    from .suche import protokoll_link
    sd = raw / "MDB_STAMMDATEN.XML"
    if sd.exists():
        mdbs, mandate = parse.stammdaten(sd, wps)
        for m in mdbs:
            con.execute("INSERT OR REPLACE INTO mdb VALUES (?,?,?,?,?,?)",
                        (m["id"], "DE", m["vorname"], m["nachname"], m["titel"], m["partei"]))
        for m in mandate:
            con.execute("INSERT OR REPLACE INTO mandat VALUES (?,?,?,?,?,?,?,?,?)",
                        (m["mdb_id"], m["wp"], m["wkr_nummer"], m["wkr_name"], m["wkr_land"], m["liste"],
                         m["mandatsart"], m["fraktion"], familie("DE", m["fraktion"])))
        print(f"DE: {len(mdbs)} Abgeordnete")
    n = 0
    for datei in sorted((raw / "protokolle").glob("*.xml")):
        try:
            sitzung, reden = parse.protokoll(datei)
        except Exception as e:  # ein defektes Protokoll soll den Lauf nicht stoppen
            print(f"  {datei.name}: übersprungen ({e})")
            continue
        if sitzung["wp"] not in wps:
            continue
        link = protokoll_link(sitzung["wp"], sitzung["id"])
        con.execute("INSERT OR REPLACE INTO sitzung VALUES (?,?,?,?,?,?)",
                    (sitzung["id"], "DE", sitzung["wp"], sitzung["nr"], sitzung["datum"], link))
        for r in reden:
            con.execute("INSERT OR REPLACE INTO rede VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        (r["id"], "DE", r["sitzung_id"], r["wp"], r["datum"], r["redner_id"], r["name"], r["fraktion"],
                         familie("DE", r["fraktion"]), r["rolle"], r["top"], r["text"], r["woerter"], "de", link))
            for i, t in enumerate(abschnitte(r["absaetze"])):
                con.execute("INSERT INTO abschnitt (rede_id, nr, text) VALUES (?,?,?)", (r["id"], i, t))
        n += len(reden)
    print(f"DE: {n} Reden")

    aw = raw / "abgeordnetenwatch"
    if aw.exists():
        polls, stimmen = parse.abstimmungen(aw)
        polls = [p for p in polls if p["wp"] in wps]
        for p in polls:
            con.execute("INSERT OR REPLACE INTO abstimmung VALUES (?,?,?,?,?,?,?)",
                        (str(p["id"]), "DE", p["wp"], p["datum"], p["titel"], p["beschreibung"], p["url"]))
        zuordnung = _namens_index(con)
        treffer = 0
        for s in stimmen:
            kandidaten = zuordnung.get(parse.name_schluessel(s["name"]), [])
            mid = None
            if len(kandidaten) == 1:
                mid = kandidaten[0][0]
            elif kandidaten:  # gleicher Name: über die Fraktion unterscheiden
                mid = next((m for m, f in kandidaten if f == s["fraktion"]), None)
            treffer += mid is not None
            con.execute("INSERT INTO stimme VALUES (?,?,?,?,?)",
                        (str(s["abstimmung_id"]), mid, s["name"], s["fraktion"], s["votum"]))
        print(f"DE: {len(polls)} Abstimmungen, {len(stimmen)} Stimmen, zugeordnet: {treffer}")


def baue(raw=None, pfad=None, wahlperioden=None, laender=None):
    """Baut die Datenbank komplett neu aus dem Rohdaten-Ordner."""
    raw = Path(raw or config.RAW)
    wps = wahlperioden or config.WAHLPERIODEN
    pfad = Path(pfad or config.DB_PFAD)
    if pfad.exists():
        pfad.unlink()
    con = verbinde(pfad)
    for land in laender or config.LAENDER:
        if land == "DE":
            _bundestag(con, raw, wps)
            continue
        ordner = raw / land
        if not ordner.exists():
            print(f"{land}: keine Rohdaten, übersprungen")
            continue
        try:
            _einfuegen(con, land, modul(land).lesen(ordner), LAENDER[land]["sprache"])
        except Exception as e:
            print(f"{land}: Fehler beim Lesen, übersprungen ({e})")
    con.execute("INSERT INTO abschnitt_fts(abschnitt_fts) VALUES ('rebuild')")
    vorhanden = raw / "uebersetzungen.json"  # mitgelieferte Übersetzungen (etwa für die Demo)
    if vorhanden.exists():
        for t, de in json.loads(vorhanden.read_text(encoding="utf-8")).items():
            uebersetzung_speichern(con, t, None, de, "mitgeliefert")
    con.commit()
    if config.THEMEN_MODUS == "ki":
        print("Themen: werden nach dem Berechnen der Vektoren zugeordnet (python -m redenradar vektoren)")
    else:
        themen(con, modus="begriffe")
    return con


def _namens_index(con):
    idx = {}
    for r in con.execute("SELECT m.id, m.vorname, m.nachname, GROUP_CONCAT(DISTINCT md.fraktion) f "
                         "FROM mdb m LEFT JOIN mandat md ON md.mdb_id = m.id WHERE m.land = 'DE' GROUP BY m.id"):
        for f in (r["f"] or "").split(","):
            idx.setdefault(parse.name_schluessel(f"{r['vorname']} {r['nachname']}"), []).append((r["id"], f or None))
    return idx


# ---------- Themen ----------

def lade_themen(datei=None):
    d = json.loads(Path(datei or config.THEMEN_DATEI).read_text(encoding="utf-8"))
    return d["themen"], d.get("min_treffer", 3)


def lade_themen_beschreibungen(datei=None):
    d = json.loads(Path(datei or config.THEMEN_DATEI).read_text(encoding="utf-8"))
    return d.get("beschreibungen", {})


def themen(con, datei=None, modus=None):
    """Ordnet jede Rede Themen zu.

    modus "ki": mehrsprachig über Vektoren (Rede gegen Themenbeschreibung), unabhängig von der Sprache.
    modus "begriffe": Begriffsliste; bei fremdsprachigen Reden auf der deutschen Übersetzung, falls vorhanden.
    """
    modus = modus or config.THEMEN_MODUS
    if modus == "ki" and config.VEKTOREN.exists():
        return _themen_ki(con, datei)
    liste, minimum = lade_themen(datei)
    muster = {t: re.compile(r"\b(" + "|".join(re.escape(b.lower()) for b in bs) + r")", re.I)
              for t, bs in liste.items()}
    con.execute("DELETE FROM rede_thema")
    zeilen = []
    for r in con.execute("SELECT id, text, sprache FROM rede"):
        text = r["text"]
        if r["sprache"] not in (None, "de"):
            text = "\n".join(filter(None, (uebersetzung_holen(con, a[0]) for a in con.execute(
                "SELECT text FROM abschnitt WHERE rede_id = ? ORDER BY nr", (r["id"],))))) or text
        for t, m in muster.items():
            n = len(m.findall(text))
            if n >= minimum:
                zeilen.append((r["id"], t, n))
    con.executemany("INSERT INTO rede_thema VALUES (?,?,?)", zeilen)
    con.commit()
    print(f"Themenzuordnungen (Begriffe): {len(zeilen)}")


def _themen_ki(con, datei=None):
    import numpy as np

    from . import embed
    liste, _ = lade_themen(datei)
    beschr = lade_themen_beschreibungen(datei)
    namen = list(liste)
    tv = embed.kodiere([beschr.get(t) or f"{t}: " + ", ".join(liste[t]) for t in namen], art="query")
    idx = embed.Index()
    pos = idx.pos
    con.execute("DELETE FROM rede_thema")
    zeilen = []
    aktuell, vek = None, []

    def fertig(rid, vs):
        if not vs:
            return
        m = np.mean(vs, axis=0)
        m /= np.linalg.norm(m) or 1
        sc = tv @ m
        for i in np.argsort(-sc)[:config.THEMEN_MAX]:
            if sc[i] >= config.THEMEN_MIN:
                zeilen.append((rid, namen[i], round(float(sc[i]), 4)))

    for aid, rid in con.execute("SELECT id, rede_id FROM abschnitt ORDER BY rede_id, nr"):
        if rid != aktuell:
            fertig(aktuell, vek)
            aktuell, vek = rid, []
        if aid in pos:
            vek.append(idx.v[pos[aid]])
    fertig(aktuell, vek)
    con.executemany("INSERT INTO rede_thema VALUES (?,?,?)", zeilen)
    con.commit()
    print(f"Themenzuordnungen (KI, mehrsprachig): {len(zeilen)}")
