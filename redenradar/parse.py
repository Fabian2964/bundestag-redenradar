"""Parser für die Rohdaten.

Plenarprotokolle im XML-Format des Bundestags (dbtplenarprotokoll, ab der 19. Wahlperiode):
    <rede id="..."> enthält zuerst <p klasse="redner"><redner id="MdB-ID">...</redner></p>,
    danach Absätze. Ein <name>-Element mitten in der Rede ist das Präsidium; dessen Text gehört
    nicht zur Rede. Ein weiterer <p klasse="redner"> mit anderer ID ist etwa eine Zwischenfrage.
    Zwischenrufe und Beifall (<kommentar>) werden bewusst nicht ausgewertet.
"""
import json
import re
from datetime import datetime
from pathlib import Path

from lxml import etree

FRAKTIONEN = [
    (r"cdu|csu", "CDU/CSU"),
    (r"\bspd\b", "SPD"),
    (r"grün|gruen|bündnis|buendnis", "Grüne"),
    (r"\bfdp\b", "FDP"),
    (r"\bafd\b", "AfD"),
    (r"\bbsw\b|wagenknecht", "BSW"),
    (r"linke", "Linke"),
    (r"fraktionslos", "fraktionslos"),
]


def fraktion_norm(text):
    """Vereinheitlicht Fraktionsnamen aus Protokollen, Stammdaten und abgeordnetenwatch."""
    if not text:
        return None
    t = re.sub(r"\(.*?\)", "", text).lower()
    for muster, name in FRAKTIONEN:
        if re.search(muster, t):
            return name
    return text.strip() or None


def _txt(el):
    return re.sub(r"\s+", " ", "".join(el.itertext())).strip() if el is not None else ""


def _datum(s):
    for fmt in ("%d.%m.%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(s.strip(), fmt).date().isoformat()
        except (ValueError, AttributeError):
            pass
    return None


def protokoll(pfad):
    """Liest ein Plenarprotokoll. Gibt (sitzung, reden) zurück."""
    root = etree.parse(str(pfad)).getroot()
    wp = int(root.get("wahlperiode"))
    nr = int(root.get("sitzung-nr"))
    datum = _datum(root.get("sitzung-datum"))
    sitzung = {"id": f"{wp}{nr:03d}", "wp": wp, "nr": nr, "datum": datum}

    reden = []
    for rede in root.iter("rede"):
        top_el = rede.getparent()
        top = ""
        if top_el is not None and top_el.tag == "tagesordnungspunkt":
            titel = [_txt(p) for p in top_el.findall("p") if (p.get("klasse") or "").startswith("T_")]
            top = " ".join(titel)[:400] or (top_el.get("top-id") or "")

        haupt, info, absaetze, aktiv = None, {}, [], False
        for el in rede:
            if el.tag == "p" and el.get("klasse") == "redner":
                r = el.find("redner")
                rid = r.get("id") if r is not None else None
                if haupt is None and r is not None:
                    haupt = rid
                    n = r.find("name")
                    rolle = _txt(n.find("rolle/rolle_lang")) if n is not None else ""
                    info = {
                        "vorname": _txt(n.find("vorname")) if n is not None else "",
                        "nachname": _txt(n.find("nachname")) if n is not None else "",
                        "fraktion": fraktion_norm(_txt(n.find("fraktion"))) if n is not None else None,
                        "rolle": rolle or None,
                    }
                aktiv = rid == haupt
            elif el.tag == "name":  # Präsidium spricht
                aktiv = False
            elif el.tag == "p" and aktiv:
                t = _txt(el)
                if t:
                    absaetze.append(t)
            # <kommentar> (Beifall, Zwischenrufe) wird übersprungen
        if not haupt or not absaetze:
            continue
        text = "\n".join(absaetze)
        reden.append({
            "id": rede.get("id"), "sitzung_id": sitzung["id"], "wp": wp, "datum": datum,
            "redner_id": haupt, "name": f"{info['vorname']} {info['nachname']}".strip(),
            "fraktion": info["fraktion"], "rolle": info["rolle"], "top": top,
            "absaetze": absaetze, "text": text, "woerter": len(text.split()),
        })
    return sitzung, reden


def stammdaten(pfad, wahlperioden):
    """Liest MDB_STAMMDATEN.XML. Gibt Abgeordnete und ihre Mandate je Wahlperiode zurück."""
    root = etree.parse(str(pfad)).getroot()
    mdbs, mandate = [], []
    for m in root.iter("MDB"):
        wps = [w for w in m.iter("WAHLPERIODE") if int(_txt(w.find("WP")) or 0) in wahlperioden]
        if not wps:
            continue
        mid = _txt(m.find("ID"))
        namen = m.findall("NAMEN/NAME")
        n = next((x for x in namen if not _txt(x.find("HISTORIE_BIS"))), namen[-1])
        bio = m.find("BIOGRAFISCHE_ANGABEN")
        mdbs.append({
            "id": mid,
            "vorname": _txt(n.find("VORNAME")),
            "nachname": " ".join(filter(None, [_txt(n.find("PRAEFIX")), _txt(n.find("ADEL")), _txt(n.find("NACHNAME"))])),
            "titel": _txt(n.find("ANREDE_TITEL")),
            "partei": _txt(bio.find("PARTEI_KURZ")) if bio is not None else "",
        })
        for w in wps:
            frak = next((_txt(i.find("INS_LANG")) for i in w.iter("INSTITUTION")
                         if "Fraktion" in _txt(i.find("INSART_LANG"))), "")
            mandate.append({
                "mdb_id": mid, "wp": int(_txt(w.find("WP"))),
                "wkr_nummer": _txt(w.find("WKR_NUMMER")) or None,
                "wkr_name": _txt(w.find("WKR_NAME")) or None,
                "wkr_land": _txt(w.find("WKR_LAND")) or None,
                "liste": _txt(w.find("LISTE")) or None,
                "mandatsart": _txt(w.find("MANDATSART")) or None,
                "fraktion": fraktion_norm(frak),
            })
    return mdbs, mandate


VOTUM = {"yes": "ja", "no": "nein", "abstain": "enthalten", "no_show": "nicht abgegeben"}


def abstimmungen(ordner):
    """Liest die von fetch.abstimmungen gespeicherten JSON-Dateien von abgeordnetenwatch.de."""
    ordner = Path(ordner)
    polls, stimmen = [], []
    for datei in sorted(ordner.glob("polls_*.json")):
        wp = int(re.search(r"polls_(\d+)", datei.name).group(1))
        for p in json.loads(datei.read_text(encoding="utf-8")):
            intro = re.sub(r"<[^>]+>", " ", p.get("field_intro") or "")
            polls.append({
                "id": p["id"], "wp": wp, "datum": p.get("field_poll_date"),
                "titel": p.get("label", ""),
                "beschreibung": re.sub(r"\s+", " ", intro).strip()[:2000],
                "url": p.get("abgeordnetenwatch_url") or f"https://www.abgeordnetenwatch.de/node/{p['id']}",
            })
            vf = ordner / f"votes_{p['id']}.json"
            if not vf.exists():
                continue
            for v in json.loads(vf.read_text(encoding="utf-8")):
                name = re.sub(r"\s*\(.*?\)\s*$", "", (v.get("mandate") or {}).get("label", "")).strip()
                stimmen.append({
                    "abstimmung_id": p["id"], "name": name,
                    "fraktion": fraktion_norm((v.get("fraction") or {}).get("label", "")),
                    "votum": VOTUM.get(v.get("vote"), v.get("vote")),
                })
    return polls, stimmen


def name_schluessel(name):
    """Schlüssel für den Abgleich von Namen: ohne Titel, Akzente egal, Vorname + letzter Nachname."""
    t = re.sub(r"\b(dr|prof|med|phil|rer|nat|pol|jur|h\.?\s?c|dipl|ing)\.?", " ", name.lower())
    t = t.replace("ß", "ss").translate(str.maketrans("äöüéèáàç", "aoueeaac"))
    teile = re.findall(r"[a-z]+", t)
    if len(teile) < 2:
        return " ".join(teile)
    return f"{teile[0]} {teile[-1]}"
