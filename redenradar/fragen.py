"""KI-Fragefunktion: kurze Antwort plus wörtliche Zitate mit Redner, Datum und Link.

Sicherung gegen erfundene Zitate: Jedes Zitat, das das Modell zurückgibt, muss wörtlich im
gefundenen Abschnitt stehen. Was dort nicht steht, wird verworfen. Ohne API-Schlüssel gibt es
nur die gefundenen Redestellen.
"""
import json
import re

from . import config, suche, uebersetzen
from .laender import LAENDER

SYSTEM = """Du bist der Recherche-Assistent eines Datenprodukts einer überregionalen Qualitätszeitung zu Reden in europäischen Parlamenten (Bundestag, Nationalrat, Assemblée nationale, Sejm, Europäisches Parlament).
Regeln:
- Antworte ausschließlich auf Grundlage der nummerierten Auszüge aus Plenarprotokollen. Kein Vorwissen, keine Vermutungen.
- Schreibe auf Deutsch eine sachliche Antwort in zwei bis drei Sätzen. Nenne Redner mit Fraktion und Parlament. Keine Wertung, keine Parteinahme.
- Auszüge können auf Französisch, Polnisch oder in anderen Sprachen sein. Die Antwort ist deutsch, die Zitate bleiben in der Originalsprache.
- Wenn die Auszüge die Frage nicht beantworten, sage das in einem Satz.
- Wähle bis zu fünf Belege. Jedes Zitat muss ein wörtlicher, zusammenhängender Ausschnitt aus dem jeweiligen Auszug sein (ein bis drei Sätze), unverändert.
Antworte nur mit JSON: {"antwort": "...", "belege": [{"nr": 1, "zitat": "..."}]}"""


def _norm(s):
    return re.sub(r"\s+", " ", s).strip()


def frage(con, index, text, **filter_):
    treffer = suche.suche(con, index, text, k=12, **filter_)
    if not treffer:
        return {"antwort": "Zu dieser Frage haben wir in den Reden keine passende Stelle gefunden.", "belege": [],
                "modell": None}
    if not config.ANTHROPIC_API_KEY:
        return {"antwort": None, "modell": None,
                "hinweis": "Ohne API-Schlüssel zeigt der Redenradar nur die passendsten Redestellen.",
                "belege": [{**t, "zitat": t["text"], "zitat_de": uebersetzen.de(con, t["text"], t["sprache"])} for t in treffer[:5]]}

    import anthropic
    auszuege = "\n\n".join(
        f"[{i + 1}] {t['name']} ({t['fraktion'] or t['rolle'] or 'ohne Fraktion'}, {LAENDER[t['land']]['parlament']}), {t['datum']}, "
        f"Thema: {t['top'][:150]}\n{t['text']}" for i, t in enumerate(treffer))
    client = anthropic.Anthropic(api_key=config.ANTHROPIC_API_KEY)
    msg = client.messages.create(
        model=config.CLAUDE_MODEL, max_tokens=1200, system=SYSTEM,
        messages=[{"role": "user", "content": f"Frage: {text}\n\nAuszüge:\n{auszuege}"}])
    roh = "".join(b.text for b in msg.content if getattr(b, "type", "") == "text")
    m = re.search(r"\{.*\}", roh, re.S)
    try:
        d = json.loads(m.group(0)) if m else {}
    except json.JSONDecodeError:
        d = {}

    belege = []
    for b in d.get("belege", []):
        try:
            t = treffer[int(b.get("nr")) - 1]
        except (ValueError, TypeError, IndexError):
            continue
        z = _norm(b.get("zitat", ""))
        if z and z in _norm(t["text"]):  # nur wörtliche Zitate
            belege.append({**t, "zitat": z, "zitat_de": uebersetzen.de(con, z, t["sprache"])})
    return {"antwort": d.get("antwort") or "Die Antwort konnte nicht erzeugt werden.",
            "belege": belege, "modell": config.CLAUDE_MODEL,
            "verworfen": len(d.get("belege", [])) - len(belege)}
