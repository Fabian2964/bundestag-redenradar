"""Frankreich: Assemblée nationale. Quelle: data.assemblee-nationale.fr (Licence Ouverte / Etalab).

- Abgeordnete und Fraktionen: AMO10 (aktive Abgeordnete, Mandate, Organe), JSON
- Sitzungsberichte: Syceron-XML der 17. Wahlperiode (ein XML je Sitzung)
- Abstimmungen: Scrutins, JSON

Das Syceron-Format wird defensiv gelesen (Elemente <paragraphe> mit Redner-ID, <point> als Tagesordnungspunkt).
Hinweis: Gegen das Live-Format noch nicht geprüft. Vor dem ersten großen Lauf `python -m redenradar pruefen FR`.
"""
import io
import json
import os
import re
import zipfile
from pathlib import Path

from lxml import etree

from . import leer
from ..fetch import _get

LEG = os.environ.get("FR_LEGISLATURE", "17")
BASIS = f"https://data.assemblee-nationale.fr/static/openData/repository/{LEG}"
URLS = {
    "amo": f"{BASIS}/amo/deputes_actifs_mandats_actifs_organes/AMO10_deputes_actifs_mandats_actifs_organes.json.zip",
    "cr": f"{BASIS}/vp/syceronbrut/syseron.xml.zip",
    "scrutins": f"{BASIS}/loi/scrutins/Scrutins.json.zip",
}
VOTUM = {"pours": "ja", "contres": "nein", "abstentions": "enthalten", "nonVotants": "nicht abgegeben"}


def laden(ordner):
    ordner = Path(ordner)
    for name, url in URLS.items():
        ziel = ordner / name
        ziel.mkdir(parents=True, exist_ok=True)
        zipfile.ZipFile(io.BytesIO(_get(url).content)).extractall(ziel)
        print(f"  FR {name} entpackt")


def _liste(x):
    if x is None:
        return []
    return x if isinstance(x, list) else [x]


def _t(x):
    """JSON-Werte der AN kommen mal als String, mal als {"#text": ...}."""
    return x.get("#text") if isinstance(x, dict) else x


def _lokal(el):
    return etree.QName(el).localname


def _text(el):
    return re.sub(r"\s+", " ", "".join(el.itertext())).strip()


def lesen(ordner):
    ordner = Path(ordner)
    d = leer()
    organe, gruppe_von = {}, {}
    for f in (ordner / "amo").rglob("*.json"):
        j = json.loads(f.read_text(encoding="utf-8"))
        if "organe" in j:
            o = j["organe"]
            organe[_t(o.get("uid"))] = {"typ": o.get("codeType"), "name": o.get("libelle") or o.get("libelleAbrege")}
    for f in (ordner / "amo").rglob("*.json"):
        j = json.loads(f.read_text(encoding="utf-8"))
        if "acteur" not in j:
            continue
        a = j["acteur"]
        pid = _t(a.get("uid"))
        ident = (a.get("etatCivil") or {}).get("ident") or {}
        fraktion, wkr = None, {}
        for m in _liste((a.get("mandats") or {}).get("mandat")):
            if m.get("typeOrgane") == "GP" and not m.get("dateFin"):
                ref = _t(((m.get("organes") or {}).get("organeRef")))
                fraktion = (organe.get(ref) or {}).get("name")
            if m.get("typeOrgane") == "ASSEMBLEE":
                lieu = ((m.get("election") or {}).get("lieu")) or {}
                wkr = {"wkr_nummer": lieu.get("numCirco"), "wkr_name": lieu.get("departement"), "wkr_land": lieu.get("region")}
        gruppe_von[pid] = fraktion
        d["mdbs"].append({"id": pid, "vorname": ident.get("prenom", ""), "nachname": ident.get("nom", ""),
                          "titel": "", "partei": fraktion or ""})
        d["mandate"].append({"mdb_id": pid, "wp": int(LEG), "liste": None, "mandatsart": None, "fraktion": fraktion,
                             "wkr_nummer": wkr.get("wkr_nummer"),
                             "wkr_name": f"{wkr['wkr_name']}, {wkr['wkr_nummer']}e circonscription" if wkr.get("wkr_name") else None,
                             "wkr_land": wkr.get("wkr_land")})

    for f in sorted((ordner / "cr").rglob("*.xml")):
        root = etree.parse(str(f)).getroot()
        uid = next((_text(e) for e in root.iter() if _lokal(e) == "uid"), f.stem)
        dt = next((_text(e) for e in root.iter() if _lokal(e) in ("dateSeance", "dateSeanceJour")), "")
        datum = f"{dt[:4]}-{dt[4:6]}-{dt[6:8]}" if re.match(r"\d{8}", dt) else dt[:10]
        sid = uid
        link = f"https://www.assemblee-nationale.fr/dyn/{LEG}/comptes-rendus/seance/{uid}"
        d["sitzungen"].append({"id": sid, "wp": int(LEG), "nr": len(d["sitzungen"]) + 1, "datum": datum, "link": link})
        aktuell, top = None, ""
        for el in root.iter():
            n = _lokal(el)
            if n == "point":
                titel = next((c for c in el if _lokal(c) in ("texte", "titre")), None)
                if titel is not None:
                    top = _text(titel)[:300]
                continue
            if n != "paragraphe":
                continue
            pid = el.get("id_acteur") or next((("PA" + _text(e)) if not _text(e).startswith("PA") else _text(e)
                                              for e in el.iter() if _lokal(e) == "id"), None)
            rolle = (el.get("roledebat") or "").lower()
            texte = next((c for c in el if _lokal(c) == "texte"), None)
            t = _text(texte) if texte is not None else ""
            if not pid or "président" in rolle or not t:
                aktuell = None if "président" in rolle else aktuell
                continue
            if aktuell is None or aktuell["redner_id"] != pid or aktuell["top"] != top:
                name = next((_text(e) for e in el.iter() if _lokal(e) == "nom"), "")
                aktuell = {"id": f"{sid}-{len(d['reden'])}", "sitzung_id": sid, "wp": int(LEG), "datum": datum,
                           "redner_id": pid, "name": re.sub(r"^(M\.|Mme)\s+", "", name), "fraktion": gruppe_von.get(pid),
                           "rolle": None, "top": top, "absaetze": [], "link": link}
                d["reden"].append(aktuell)
            aktuell["absaetze"].append(t)

    for f in (ordner / "scrutins").rglob("*.json"):
        s = json.loads(f.read_text(encoding="utf-8")).get("scrutin")
        if not s:
            continue
        aid = _t(s.get("uid"))
        d["abstimmungen"].append({
            "id": aid, "wp": int(LEG), "datum": (s.get("dateScrutin") or "")[:10], "titel": s.get("titre", "")[:300],
            "beschreibung": ((s.get("objet") or {}).get("libelle") or "")[:2000],
            "url": f"https://www.assemblee-nationale.fr/dyn/{LEG}/scrutins/{s.get('numero')}"})
        for g in _liste((((s.get("ventilationVotes") or {}).get("organe") or {}).get("groupes") or {}).get("groupe")):
            frak = (organe.get(_t(g.get("organeRef"))) or {}).get("name")
            nom = ((g.get("vote") or {}).get("decompteNominatif")) or {}
            for art, votum in VOTUM.items():
                for v in _liste((nom.get(art) or {}).get("votant") if isinstance(nom.get(art), dict) else None):
                    pid = _t(v.get("acteurRef"))
                    d["stimmen"].append({"abstimmung_id": aid, "mdb_id": pid, "name": "", "fraktion": frak, "votum": votum})
    return d
