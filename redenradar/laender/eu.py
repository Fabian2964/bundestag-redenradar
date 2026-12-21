"""Europäisches Parlament.

- Reden: Open-Data-API des Parlaments, /api/v2/speeches (CC BY 4.0), Wahlperiode 10 (ab Juli 2024)
- Abgeordnete, Fraktionen und namentliche Abstimmungen: Datensatz von HowTheyVote.eu (CSV, GitHub-Releases);
  Lizenz laut howtheyvote.eu/about vor Veröffentlichung prüfen.

Die Reden-API liefert JSON-LD; die Felder werden defensiv gesucht (Datum, Person, Sprache, Text).
Hinweis: Reden-Format gegen die Live-API noch nicht geprüft. Vor dem ersten großen Lauf `python -m redenradar pruefen EU`.
"""
import csv
import gzip
import io
import json
import os
import re
from pathlib import Path

from . import leer
from ..fetch import _get

TERM = int(os.environ.get("EU_TERM", "10"))
TERM_START = "2024-07-16"
API = "https://data.europarl.europa.eu/api/v2"
HTV = "https://github.com/HowTheyVote/data/releases/latest/download"
VOTUM = {"FOR": "ja", "AGAINST": "nein", "ABSTENTION": "enthalten", "DID_NOT_VOTE": "nicht abgegeben"}
SPRACHE3 = {"deu": "de", "ger": "de", "fra": "fr", "fre": "fr", "pol": "pl", "eng": "en", "ita": "it", "spa": "es",
            "nld": "nl", "dut": "nl", "por": "pt", "ces": "cs", "cze": "cs", "hun": "hu", "ron": "ro", "rum": "ro",
            "ell": "el", "gre": "el", "swe": "sv", "dan": "da", "fin": "fi", "slk": "sk", "slo": "sk", "slv": "sl",
            "hrv": "hr", "bul": "bg", "lit": "lt", "lav": "lv", "est": "et", "gle": "ga", "mlt": "mt"}
LAENDER3 = {"DEU": "Deutschland", "AUT": "Österreich", "FRA": "Frankreich", "POL": "Polen", "ITA": "Italien",
            "ESP": "Spanien", "NLD": "Niederlande", "BEL": "Belgien"}


def laden(ordner, max_seiten=None):
    ordner = Path(ordner)
    (ordner / "reden").mkdir(parents=True, exist_ok=True)
    for name in ("members", "group_memberships", "votes", "member_votes"):
        (ordner / f"{name}.csv.gz").write_bytes(_get(f"{HTV}/{name}.csv.gz").content)
        print(f"  EU {name}")
    offset, seite = 0, 0
    while max_seiten is None or seite < max_seiten:
        datei = ordner / "reden" / f"seite_{seite:05d}.json"
        if not datei.exists():
            r = _get(f"{API}/speeches", params={"parliamentary-term": TERM, "activity-type": "PLENARY_DEBATE_SPEECH",
                                                "include-output": "xml_fragment", "format": "application/ld+json",
                                                "offset": offset, "limit": 100, "sort-by": "sitting-date:asc"},
                     headers={"Accept": "application/ld+json"})
            j = r.json()
            if not j.get("data"):
                break
            datei.write_text(json.dumps(j, ensure_ascii=False), encoding="utf-8")
            print(f"  EU Reden {offset}")
        offset += 100
        seite += 1


def _csv(pfad):
    with gzip.open(pfad, "rt", encoding="utf-8") as f:
        yield from csv.DictReader(f)


def _finde(obj, muster):
    """Erster Wert, dessen Schlüssel auf das Muster passt (rekursiv)."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if re.search(muster, k) and isinstance(v, (str, int, float)):
                return v
            if re.search(muster, k) and isinstance(v, dict) and v:
                return next((x for x in v.values() if isinstance(x, str)), None)
        for v in obj.values():
            r = _finde(v, muster)
            if r is not None:
                return r
    elif isinstance(obj, list):
        for v in obj:
            r = _finde(v, muster)
            if r is not None:
                return r
    return None


def _absaetze(xml):
    if not xml:
        return []
    t = re.sub(r"<(br|/p|/para)\s*/?>", "\n", xml)
    t = re.sub(r"<[^>]+>", " ", t)
    return [re.sub(r"\s+", " ", a).strip() for a in t.split("\n") if a.strip()]


def lesen(ordner):
    ordner = Path(ordner)
    d = leer()
    gruppe = {}
    for g in _csv(ordner / "group_memberships.csv.gz"):
        if str(g.get("term")) == str(TERM) and not g.get("end_date"):
            gruppe[g["member_id"]] = g["group_code"]
    for g in _csv(ordner / "group_memberships.csv.gz"):  # ausgeschiedene: letzte Gruppe der Wahlperiode
        if str(g.get("term")) == str(TERM):
            gruppe.setdefault(g["member_id"], g["group_code"])
    for m in _csv(ordner / "members.csv.gz"):
        if m["id"] not in gruppe:
            continue
        nach = m.get("last_name", "").title()
        d["mdbs"].append({"id": m["id"], "vorname": m.get("first_name", ""), "nachname": nach, "titel": "",
                          "partei": gruppe[m["id"]]})
        d["mandate"].append({"mdb_id": m["id"], "wp": TERM, "wkr_nummer": m.get("country_code"),
                             "wkr_name": LAENDER3.get(m.get("country_code"), m.get("country_code")), "wkr_land": None,
                             "liste": None, "mandatsart": None, "fraktion": gruppe[m["id"]]})
    namen = {m["id"]: f"{m['vorname']} {m['nachname']}" for m in d["mdbs"]}

    sitzungen = {}
    for f in sorted((ordner / "reden").glob("*.json")):
        for it in json.loads(f.read_text(encoding="utf-8")).get("data", []):
            datum = str(_finde(it, r"(activity_date|sitting|date)") or "")[:10]
            pid = re.search(r"person/(\d+)", json.dumps(it))
            text = _finde(it, r"(xml_fragment|content|text)")
            absaetze = _absaetze(text if isinstance(text, str) else "")
            if not datum or not pid or not absaetze or pid.group(1) not in namen:
                continue
            pid = pid.group(1)
            sid = datum
            if sid not in sitzungen:
                sitzungen[sid] = {"id": sid, "wp": TERM, "nr": len(sitzungen) + 1, "datum": datum,
                                  "link": f"https://www.europarl.europa.eu/doceo/document/CRE-{TERM}-{datum}_DE.html"}
            code = str(_finde(it, r"language") or "").rsplit("/", 1)[-1].lower()
            sprache = SPRACHE3.get(code, code[:2] or None)
            titel = _finde(it, r"(activity_label|title|label)") or ""
            d["reden"].append({"id": str(it.get("id") or f"{sid}-{len(d['reden'])}").rsplit("/", 1)[-1],
                               "sitzung_id": sid, "wp": TERM, "datum": datum, "redner_id": pid, "name": namen[pid],
                               "fraktion": gruppe.get(pid), "rolle": None, "top": str(titel)[:300],
                               "absaetze": absaetze, "link": sitzungen[sid]["link"], "sprache": sprache})
    d["sitzungen"] = list(sitzungen.values())

    abst = {}
    for v in _csv(ordner / "votes.csv.gz"):
        if (v.get("timestamp") or "") >= TERM_START and v.get("is_main") in ("True", "true", "1"):
            abst[v["id"]] = v
            d["abstimmungen"].append({"id": v["id"], "wp": TERM, "datum": v["timestamp"][:10],
                                      "titel": (v.get("display_title") or v.get("procedure_title") or "")[:300],
                                      "beschreibung": (v.get("procedure_title") or v.get("description") or "")[:2000],
                                      "url": f"https://howtheyvote.eu/votes/{v['id']}"})
    partei = {}
    for s in _csv(ordner / "member_votes.csv.gz"):
        if s["vote_id"] in abst and s.get("national_party_short_label"):
            partei[s["member_id"]] = s["national_party_short_label"]
        if s["vote_id"] in abst and s["member_id"] in namen:
            d["stimmen"].append({"abstimmung_id": s["vote_id"], "mdb_id": s["member_id"], "name": namen[s["member_id"]],
                                 "fraktion": s.get("group_code"), "votum": VOTUM.get(s.get("position"), "nicht abgegeben")})
    for m in d["mdbs"]:  # nationale Partei, etwa CDU oder PiS, statt des Fraktionskürzels
        m["partei"] = partei.get(m["id"], m["partei"])
    return d
