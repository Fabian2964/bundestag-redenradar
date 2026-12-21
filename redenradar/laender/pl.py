"""Polen: Sejm. Quelle: offizielle API api.sejm.gov.pl (ohne Schlüssel).

- Abgeordnete: /sejm/term{n}/MP
- Sitzungen: /sejm/term{n}/proceedings, je Sitzungstag die Liste der Wortmeldungen
  (/proceedings/{nr}/{datum}/transcripts) und jede Wortmeldung als HTML (/transcripts/{num})
- Abstimmungen: /sejm/term{n}/votings/{sitzung} und /votings/{sitzung}/{nr} mit Einzelstimmen

Hinweis: Gegen das Live-Format noch nicht geprüft. Vor dem ersten großen Lauf `python -m redenradar pruefen PL`.
"""
import json
import os
import re
from pathlib import Path

from lxml import html as lhtml

from . import leer
from ..fetch import _get

TERM = int(os.environ.get("PL_TERM", "10"))
API = f"https://api.sejm.gov.pl/sejm/term{TERM}"
VOTUM = {"YES": "ja", "NO": "nein", "ABSTAIN": "enthalten", "ABSENT": "nicht abgegeben"}


def _json(url):
    return _get(url, headers={"Accept": "application/json"}).json()


def laden(ordner, max_sitzungen=None):
    ordner = Path(ordner)
    for sub in ("reden", "abstimmungen"):
        (ordner / sub).mkdir(parents=True, exist_ok=True)
    (ordner / "abgeordnete.json").write_text(json.dumps(_json(f"{API}/MP"), ensure_ascii=False), encoding="utf-8")
    sitzungen = [s for s in _json(f"{API}/proceedings") if s.get("number")]
    (ordner / "sitzungen.json").write_text(json.dumps(sitzungen, ensure_ascii=False), encoding="utf-8")
    for s in sitzungen[:max_sitzungen]:
        for datum in s.get("dates", []):
            datei = ordner / "reden" / f"{s['number']:03d}_{datum}.json"
            if datei.exists():
                continue
            liste = _json(f"{API}/proceedings/{s['number']}/{datum}/transcripts")
            for st in liste.get("statements", []):
                if st.get("memberID") and not st.get("unspoken"):
                    st["html"] = _get(f"{API}/proceedings/{s['number']}/{datum}/transcripts/{st['num']}").text
            datei.write_text(json.dumps(liste, ensure_ascii=False), encoding="utf-8")
            print(f"  PL {datei.name}")
        datei = ordner / "abstimmungen" / f"{s['number']:03d}.json"
        if not datei.exists():
            abst = [_json(f"{API}/votings/{s['number']}/{v['votingNumber']}") for v in _json(f"{API}/votings/{s['number']}")]
            datei.write_text(json.dumps(abst, ensure_ascii=False), encoding="utf-8")


def _html_text(h):
    if not h:
        return []
    doc = lhtml.fromstring(h)
    absaetze = [re.sub(r"\s+", " ", p.text_content()).strip() for p in doc.iter("p")]
    absaetze = [a for a in absaetze if a and not re.fullmatch(r"\(.*\)", a)]
    if absaetze and re.match(r"^(Poseł|Posłanka|Minister|Prezes)\b.*:$", absaetze[0]):
        absaetze = absaetze[1:]  # Kopfzeile mit dem Namen
    return [re.sub(r"\((Oklaski|Gwar|Dzwonek|Głos z sali)[^)]*\)", "", a).strip() for a in absaetze]


def lesen(ordner):
    ordner = Path(ordner)
    d = leer()
    klub = {}
    for m in json.loads((ordner / "abgeordnete.json").read_text(encoding="utf-8")):
        pid = str(m["id"])
        klub[pid] = m.get("club")
        d["mdbs"].append({"id": pid, "vorname": m.get("firstName", ""), "nachname": m.get("lastName", ""),
                          "titel": "", "partei": m.get("club") or ""})
        d["mandate"].append({"mdb_id": pid, "wp": TERM, "wkr_nummer": str(m.get("districtNum") or "") or None,
                             "wkr_name": m.get("districtName"), "wkr_land": m.get("voivodeship"), "liste": None,
                             "mandatsart": None, "fraktion": m.get("club")})
    titel = {s["number"]: s.get("title", "") for s in json.loads((ordner / "sitzungen.json").read_text(encoding="utf-8"))}
    for f in sorted((ordner / "reden").glob("*.json")):
        nr, datum = f.stem.split("_", 1)
        nr = int(nr)
        sid = f"{nr}-{datum}"
        link = f"https://api.sejm.gov.pl/sejm/term{TERM}/proceedings/{nr}/{datum}/transcripts/pdf"
        d["sitzungen"].append({"id": sid, "wp": TERM, "nr": nr, "datum": datum, "link": link})
        for st in json.loads(f.read_text(encoding="utf-8")).get("statements", []):
            pid = str(st.get("memberID") or "")
            absaetze = _html_text(st.get("html"))
            if not pid or pid == "0" or not absaetze or "Marszałek" in (st.get("function") or ""):
                continue
            d["reden"].append({"id": f"{sid}-{st['num']}", "sitzung_id": sid, "wp": TERM, "datum": datum,
                               "redner_id": pid, "name": st.get("name", ""), "fraktion": klub.get(pid),
                               "rolle": st.get("function") or None, "top": titel.get(nr, "")[:300],
                               "absaetze": absaetze, "link": link})
    for f in sorted((ordner / "abstimmungen").glob("*.json")):
        for v in json.loads(f.read_text(encoding="utf-8")):
            aid = f"{v.get('sitting')}-{v.get('votingNumber')}"
            d["abstimmungen"].append({"id": aid, "wp": TERM, "datum": (v.get("date") or "")[:10],
                                      "titel": (v.get("title") or v.get("topic") or "")[:300],
                                      "beschreibung": " ".join(filter(None, [v.get("topic"), v.get("description")]))[:2000],
                                      "url": f"https://www.sejm.gov.pl/Sejm{TERM}.nsf/agent.xsp?symbol=glosowania&NrKadencji={TERM}&NrPosiedzenia={v.get('sitting')}&NrGlosowania={v.get('votingNumber')}"})
            for s in v.get("votes", []) or []:
                d["stimmen"].append({"abstimmung_id": aid, "mdb_id": str(s.get("MP")), "name": "",
                                     "fraktion": s.get("club"), "votum": VOTUM.get(s.get("vote"), "nicht abgegeben")})
    return d
