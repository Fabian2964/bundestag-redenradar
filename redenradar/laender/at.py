"""Österreich: Nationalrat. Quelle: Open-Data-Angebot des Parlaments (CC BY 4.0).

Liste der Stenographischen Protokolle: Filter-API 211 (POST, wie im R-Paket ParlAT),
dann je Sitzung das HTML-Protokoll. Abgeordnete werden aus den Protokollen selbst gelesen
(Personen-ID aus dem Link, Partei aus der Klammer hinter dem Namen).
Namentliche Abstimmungen sind in Österreich selten und werden nicht geladen.

Hinweis: Gegen das Live-Format noch nicht geprüft. Vor dem ersten großen Lauf `python -m redenradar pruefen AT`.
"""
import json
import os
import re
from pathlib import Path

from lxml import html as lhtml

from . import leer
from .. import config
from ..fetch import S, _get

BASIS = "https://www.parlament.gv.at"
GPS = os.environ.get("AT_GP", "XXVII,XXVIII").split(",")
ROEMISCH = {"XXVI": 26, "XXVII": 27, "XXVIII": 28, "XXIX": 29}
PARTEIEN = r"ÖVP|SPÖ|FPÖ|NEOS|GRÜNE|Grüne|JETZT|ohne Klubzugehörigkeit|o\.F\.|STRACHE"
PERSON = re.compile(r"/(?:person/|WWER/PAD_)(\d+)")
KOPF = re.compile(r"^\s*(?:Abgeordnete[r]?|Bundesminister(?:in)?|Staatssekretär(?:in)?|Bundeskanzler(?:in)?|Vizekanzler(?:in)?)?\s*"
                  r"(?P<name>[^():]{3,80}?)\s*\((?P<partei>" + PARTEIEN + r")\)\s*:")
VORSITZ = re.compile(r"^\s*(Präsident(in)?|Zweite[r]? Präsident(in)?|Dritte[r]? Präsident(in)?)\b[^:]{0,80}:")


def laden(ordner):
    ordner = Path(ordner)
    (ordner / "protokolle").mkdir(parents=True, exist_ok=True)
    for gp in GPS:
        body = json.dumps({"GP_CODE": [gp], "NBVS": ["NRSITZ"]})
        kopf = {"Content-Type": "application/json", "Origin": BASIS}
        q = {"js": "eval", "page": 1, "pagesize": 1, "export": "true"}
        n = S.post(f"{BASIS}/Filter/api/filter/data/211", params=q, data=body, headers=kopf, timeout=60).json()["count"]
        d = S.post(f"{BASIS}/Filter/api/filter/data/211", params={**q, "pagesize": n}, data=body, headers=kopf,
                   timeout=120).json()
        (ordner / f"liste_{gp}.json").write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
        for zeile in d.get("rows", []):
            werte = [str(x) for x in (zeile if isinstance(zeile, list) else zeile.values())]
            url = next((w for w in werte if w.lower().endswith((".html", ".htm")) and "/dokument/" in w), None)
            datum = next((w[:10] for w in werte if re.match(r"\d{4}-\d{2}-\d{2}", w)), None)
            nr = re.search(r"NRSITZ[_/]0*(\d+)", url or "")
            if not url or not nr:
                continue
            datei = ordner / "protokolle" / f"{gp}_{int(nr.group(1)):03d}_{datum or 'ohne-datum'}.html"
            if not datei.exists():
                datei.write_bytes(_get(url if url.startswith("http") else BASIS + url).content)
                print(f"  AT {datei.name}")


def _text(el):
    return re.sub(r"\s+", " ", el.text_content()).strip()


def lesen(ordner):
    ordner = Path(ordner)
    d = leer()
    personen = {}
    for datei in sorted((ordner / "protokolle").glob("*.html")):
        m = re.match(r"(?P<gp>[IVX]+)_(?P<nr>\d+)_(?P<datum>\d{4}-\d{2}-\d{2})", datei.stem)
        if not m:
            continue
        wp, nr, datum = ROEMISCH.get(m["gp"], 0), int(m["nr"]), m["datum"]
        sid = f"{wp}-{nr}"
        link = f"{BASIS}/gegenstand/{m['gp']}/NRSITZ/{nr}"
        d["sitzungen"].append({"id": sid, "wp": wp, "nr": nr, "datum": datum, "link": link})
        doc = lhtml.fromstring(datei.read_bytes().decode("utf-8", "replace"))
        aktuell, top = None, ""
        for p in doc.iter("p", "h1", "h2", "h3"):
            t = _text(p)
            if not t:
                continue
            if p.tag in ("h1", "h2", "h3") or re.match(r"^\d+\.\s*Punkt", t):
                top = t[:300]
                continue
            kopf = KOPF.match(t)
            link_el = next((a for a in p.iter("a") if PERSON.search(a.get("href") or "")), None)
            if kopf and link_el is not None:
                pid = PERSON.search(link_el.get("href")).group(1)
                name = re.sub(r"^(Abgeordnete[r]?|Bundesminister(in)?|Staatssekretär(in)?)\s+", "", kopf["name"]).strip()
                titel = " ".join(w for w in name.split() if w.endswith(".") and len(w) <= 6)
                ohne_titel = " ".join(w for w in name.split() if not (w.endswith(".") and len(w) <= 6))
                partei = kopf["partei"].replace("GRÜNE", "Grüne")
                personen[pid] = {"id": pid, "vorname": " ".join(ohne_titel.split()[:-1]),
                                 "nachname": ohne_titel.split()[-1] if ohne_titel else name,
                                 "titel": titel, "partei": partei, "wp": wp}
                aktuell = {"id": f"{sid}-{len(d['reden'])}", "sitzung_id": sid, "wp": wp, "datum": datum,
                           "redner_id": pid, "name": ohne_titel, "fraktion": partei, "rolle": None, "top": top,
                           "absaetze": [], "link": link}
                d["reden"].append(aktuell)
                rest = t[kopf.end():].strip()
                if rest:
                    aktuell["absaetze"].append(rest)
            elif VORSITZ.match(t):
                aktuell = None
            elif aktuell is not None and not re.fullmatch(r"\(.*\)\.?", t):
                aktuell["absaetze"].append(re.sub(r"\((Beifall|Heiterkeit|Zwischenruf|Abg\.)[^)]*\)", "", t).strip())
    d["reden"] = [r for r in d["reden"] if r["absaetze"]]
    for p in personen.values():
        d["mdbs"].append({k: p[k] for k in ("id", "vorname", "nachname", "titel", "partei")})
        d["mandate"].append({"mdb_id": p["id"], "wp": p["wp"], "wkr_nummer": None, "wkr_name": None,
                             "wkr_land": None, "liste": None, "mandatsart": None, "fraktion": p["partei"]})
    return d
