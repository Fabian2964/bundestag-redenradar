"""Tests mit fiktiven Beispieldaten. Aufruf: pytest -q"""
import importlib
import os
import sys
from pathlib import Path

import pytest

HIER = Path(__file__).parent


@pytest.fixture(scope="session")
def umgebung(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("daten")
    os.environ.update({"REDENRADAR_DATA": str(tmp), "EMBED_BACKEND": "hash", "ANTHROPIC_API_KEY": "",
                       "REDENRADAR_WP": "20,21"})
    sys.path.insert(0, str(HIER))
    import erzeuge_beispieldaten
    erzeuge_beispieldaten.main(tmp / "raw")
    from redenradar import config
    importlib.reload(config)
    from redenradar import db, embed
    importlib.reload(db); importlib.reload(embed)
    con = db.baue()
    embed.baue(con)
    from redenradar import api
    importlib.reload(api)
    from fastapi.testclient import TestClient
    return con, TestClient(api.app)


def test_parser_trennt_praesidium_und_zwischenfrage(umgebung):
    con, _ = umgebung
    alle = " ".join(r[0] for r in con.execute("SELECT text FROM rede"))  # alle Parlamente
    assert "PRAESIDIUMSTEXT" not in alle
    assert "ZWISCHENFRAGETEXT" not in alle
    assert "Das ist finanziert" in alle  # Redner spricht nach der Zwischenfrage weiter
    assert "Beifall" not in alle


def test_fraktionen_vereinheitlicht(umgebung):
    con, _ = umgebung
    f = {r[0] for r in con.execute("SELECT DISTINCT fraktion FROM rede WHERE land = 'DE'")}
    assert f == {"CDU/CSU", "SPD", "Grüne", "AfD", "Linke"}


def test_stimmen_zugeordnet(umgebung):
    con, _ = umgebung
    offen = con.execute("SELECT COUNT(*) FROM stimme WHERE mdb_id IS NULL").fetchone()[0]
    assert offen == 0


def test_abgeordnetensuche_name_und_wahlkreis(umgebung):
    _, c = umgebung
    assert c.get("/api/abgeordnete", params={"q": "Musterfrau"}).json()[0]["id"] == "11099001"
    assert c.get("/api/abgeordnete", params={"q": "Frankfurt"}).json()[0]["id"] == "11099001"
    assert c.get("/api/abgeordnete", params={"q": "216"}).json()[0]["id"] == "11099002"


def test_profil(umgebung):
    _, c = umgebung
    p = c.get("/api/abgeordnete/11099001").json()
    assert p["reden"] == 5 and p["aktuell"]["fraktion"] == "CDU/CSU"
    assert {"Rente", "Bundeswehr und Verteidigung"} <= {t["thema"] for t in p["themen"]}
    reden = c.get("/api/abgeordnete/11099001/reden").json()
    assert reden[0]["link"].startswith("https://dserver.bundestag.de/btp/21/")


def test_suche_findet_rente(umgebung):
    _, c = umgebung
    t = c.get("/api/suche", params={"q": "Haltelinie Rentenniveau"}).json()
    assert t and "Haltelinie" in t[0]["text"]
    gefiltert = c.get("/api/suche", params={"q": "Rentenniveau", "mdb": "11099002"}).json()
    assert gefiltert and all(x["redner_id"] == "11099002" for x in gefiltert)


def test_frage_ohne_schluessel_liefert_zitate(umgebung):
    _, c = umgebung
    r = c.post("/api/frage", json={"frage": "Was wird zur Wehrpflicht gesagt?"}).json()
    assert r["antwort"] is None and r["belege"]
    assert any("Wehrpflicht" in b["zitat"] for b in r["belege"])


def test_trends(umgebung):
    _, c = umgebung
    t = c.get("/api/trends", params={"thema": "Rente"}).json()
    assert t["perioden"] and t["reihen"]
    spd = next(r for r in t["reihen"] if r["fraktion"] == "SPD")
    assert any(v and v > 0 for v in spd["werte"])


def test_abgleich_rede_abstimmung(umgebung):
    _, c = umgebung
    a = c.get("/api/abgeordnete/11099004/abstimmungen").json()
    rente = next(x for x in a if x["abstimmung"]["titel"] == "Rentenpaket 2025")
    assert rente["votum"] == "nein"
    assert rente["redestellen"] == []  # Testmann hat nie zur Rente geredet: nichts Unpassendes zeigen
    b = c.get("/api/abgeordnete/11099001/abstimmungen").json()
    rente = next(x for x in b if x["abstimmung"]["titel"] == "Rentenpaket 2025")
    assert rente["votum"] == "ja" and all("Rente" in r["top"] for r in rente["redestellen"])
    wehr = next(x for x in b if x["abstimmung"]["titel"].startswith("Wehrdienst"))
    assert wehr["redestellen"] and all("Wehrdienst" in r["top"] for r in wehr["redestellen"])


def test_zitatpruefung_verwirft_erfundenes(umgebung, monkeypatch):
    """Die KI darf nur wörtliche Zitate liefern; alles andere wird verworfen."""
    con, _ = umgebung
    from redenradar import config, embed, fragen

    class Block:
        type = "text"
        def __init__(self, t): self.text = t

    class Antwort:
        def __init__(self, t): self.content = [Block(t)]

    treffer = fragen.suche.suche(con, embed.Index(), "Wehrpflicht", k=12)
    echt = treffer[0]["text"].split(". ")[0]
    monkeypatch.setattr(config, "ANTHROPIC_API_KEY", "test")
    import anthropic
    monkeypatch.setattr(anthropic, "Anthropic", lambda **kw: type("C", (), {"messages": type("M", (), {
        "create": lambda self, **k: Antwort('{"antwort": "Test.", "belege": [{"nr": 1, "zitat": "Das hat niemand '
                                            'gesagt."}, {"nr": 1, "zitat": "' + echt + '"}]}')})()})())
    r = fragen.frage(con, embed.Index(), "Wehrpflicht")
    assert [b["zitat"] for b in r["belege"]] == [echt]
    assert r["verworfen"] == 1


# ---------- Europa ----------

def test_alle_parlamente_geladen(umgebung):
    con, _ = umgebung
    n = dict(con.execute("SELECT land, COUNT(*) FROM rede GROUP BY land").fetchall())
    assert set(n) == {"DE", "AT", "FR", "PL", "EU"} and all(v > 0 for v in n.values())


def test_parteifamilien(umgebung):
    from redenradar import db
    assert db.familie("AT", "FPÖ") == "PFE"
    assert db.familie("FR", "Gauche démocrate et républicaine") == "LINKE"  # nicht Renew wegen "démocrate"
    assert db.familie("PL", "Konfederacja") == "OHNE"  # nicht EVP wegen "KO"
    assert db.familie("PL", "KO") == "EVP"
    assert db.familie("EU", "GREEN_EFA") == "GRUENE"


def test_eu_nationale_partei(umgebung):
    _, c = umgebung
    p = c.get("/api/abgeordnete/EU-990031").json()
    assert p["partei"] == "CDU" and p["aktuell"]["fraktion"] == "EPP" and p["parlament"] == "Europäisches Parlament"


def test_uebersetzung_mit_original(umgebung):
    _, c = umgebung
    rid = next(r["id"] for r in c.get("/api/abgeordnete/FR-PA990013/reden").json() if "retraite" in r["anfang"])
    r = c.get(f"/api/reden/{rid}").json()
    assert r["sprache"] == "fr" and r["sprache_name"] == "Französischen"
    assert "Rente" in r["text_de"] and "retraite" in r["text"]


def test_laenderfilter(umgebung):
    _, c = umgebung
    assert {m["land"] for m in c.get("/api/abgeordnete", params={"q": "", "land": "PL", "limit": 50}).json()} == {"PL"}
    r = c.post("/api/frage", json={"frage": "Rente", "land": "AT"}).json()
    assert r["belege"] and {b["land"] for b in r["belege"]} == {"AT"}


def test_vergleich(umgebung):
    _, c = umgebung
    v = c.get("/api/vergleich", params={"thema": "Rente"}).json()
    assert {l["land"] for l in v["laender"]} == {"DE", "AT", "FR", "PL", "EU"}
    fam = {f["familie"]: f["werte"] for f in v["familien"]}
    assert fam["EVP"]["AT"] > 0 and "PFE" in fam


def test_trends_je_land(umgebung):
    _, c = umgebung
    t = c.get("/api/trends", params={"thema": "Rente", "land": "FR"}).json()
    assert {r["fraktion"] for r in t["reihen"]} >= {"Rassemblement National", "Socialistes et apparentés"}


def test_abgleich_frankreich(umgebung):
    _, c = umgebung
    a = c.get("/api/abgeordnete/FR-PA990011/abstimmungen").json()
    rente = next(x for x in a if "retraites" in x["abstimmung"]["titel"])
    assert rente["votum"] == "nein" and rente["redestellen"] and rente["redestellen"][0]["text_de"]


def test_wahlkreis_uebersicht(umgebung):
    _, c = umgebung
    w = c.get("/api/wahlkreis/181/abstimmungen", params={"bundesland": "HE"}).json()
    assert [d["id"] for d in w["direkt"]] == ["11099001"]
    rente = next(a for a in w["abstimmungen"] if a["abstimmung"]["titel"] == "Rentenpaket 2025")
    assert rente["direkt"] == {"11099001": "ja"}
    assert rente["gesamt"]["ja"] == 2 and rente["gesamt"]["nein"] == 2 and rente["gesamt"]["enthalten"] == 1
    assert rente["bundesland"]["ja"] == 1
