"""Rede und Abstimmung nebeneinander: Zu jeder namentlichen Abstimmung zeigt der Redenradar das Votum
eines Abgeordneten und die inhaltlich passendsten Stellen aus seinen Reden. Bewertet wird nichts,
der Leser urteilt selbst."""
from . import config, embed, uebersetzen


def _themen_von(con, index, text):
    """Themen einer Abstimmung: mit Vektoren über die Themenbeschreibungen, sonst über Begriffe."""
    import re

    from . import db
    liste, _ = db.lade_themen()
    if config.THEMEN_MODUS == "ki" and len(index.ids):
        beschr = db.lade_themen_beschreibungen()
        namen = list(liste)
        tv = embed.kodiere([beschr.get(t) or t for t in namen], art="query")
        sc = tv @ embed.kodiere([text], art="passage")[0]
        return {namen[i] for i in sc.argsort()[::-1][:2] if sc[i] >= config.THEMEN_MIN}
    return {t for t, bs in liste.items()
            if re.search(r"\b(" + "|".join(re.escape(b.lower()) for b in bs) + r")", text, re.I)}


def _tage(von, bis):
    from datetime import date
    try:
        return (date.fromisoformat(bis[:10]) - date.fromisoformat(von[:10])).days
    except (TypeError, ValueError):
        return -1


def fuer_mdb(con, index, mdb_id, limit=30, stellen=2, min_aehnlichkeit=None):
    """Eine Redestelle passt, wenn ihre Rede dasselbe Thema hat wie die Abstimmung
    oder wenn sie inhaltlich sehr ähnlich ist (Ähnlichkeit >= ABGLEICH_MIN)."""
    if min_aehnlichkeit is None:
        min_aehnlichkeit = config.ABGLEICH_MIN
    land = (con.execute("SELECT land FROM mdb WHERE id = ?", (mdb_id,)).fetchone() or ["DE"])[0]
    rede_themen = {}
    for r in con.execute("SELECT t.rede_id, t.thema FROM rede_thema t JOIN rede r ON r.id = t.rede_id "
                         "WHERE r.redner_id = ?", (mdb_id,)):
        rede_themen.setdefault(r["rede_id"], set()).add(r["thema"])
    stimmen = con.execute(
        "SELECT a.id, a.datum, a.titel, a.beschreibung, a.url, s.votum, s.fraktion FROM stimme s "
        "JOIN abstimmung a ON a.id = s.abstimmung_id WHERE s.mdb_id = ? ORDER BY a.datum DESC LIMIT ?",
        (mdb_id, limit)).fetchall()
    if not stimmen:
        return []
    eigene = [r[0] for r in con.execute(
        "SELECT a.id FROM abschnitt a JOIN rede r ON r.id = a.rede_id WHERE r.redner_id = ?", (mdb_id,))]
    vek = embed.kodiere([f"{s['titel']}. {s['beschreibung'][:500]}" for s in stimmen], art="query")
    aus = []
    for s, qv in zip(stimmen, vek):
        passend, reden_gesehen = [], set()
        titel = f"{s['titel']} {s['beschreibung']}"
        a_themen = _themen_von(con, index, titel)
        if not a_themen and land != "DE":  # fremdsprachiger Titel: deutsche Fassung, falls verfügbar
            a_themen = _themen_von(con, index, uebersetzen.de(con, titel, "auto") or "")
        for aid, sc in index.suche(qv, k=40, erlaubt=eigene) if eigene else []:
            r = con.execute("SELECT a.text, r.id rede_id, r.datum, r.wp, r.sitzung_id, r.top, r.link, r.sprache "
                            "FROM abschnitt a JOIN rede r ON r.id = a.rede_id WHERE a.id = ?", (aid,)).fetchone()
            gleiches_thema = bool(a_themen & rede_themen.get(r["rede_id"], set()))
            # Rückfall ohne erkennbares Thema: Rede aus der Debatte bis zu 14 Tage vor der Abstimmung
            debatte = not a_themen and _tage(r["datum"], s["datum"]) in range(0, 15)
            if r["rede_id"] in reden_gesehen or not (gleiches_thema or debatte or sc >= min_aehnlichkeit):
                continue
            reden_gesehen.add(r["rede_id"])
            passend.append({**dict(r), "aehnlichkeit": round(sc, 3), "gleiches_thema": gleiches_thema, "debatte": debatte,
                            "text_de": uebersetzen.de(con, r["text"], r["sprache"])})
            if len(passend) >= stellen:
                break
        verteilung = {r["votum"]: r["n"] for r in con.execute(
            "SELECT votum, COUNT(*) n FROM stimme WHERE abstimmung_id = ? AND fraktion = ? GROUP BY votum",
            (s["id"], s["fraktion"]))}
        aus.append({"abstimmung": {k: s[k] for k in ("id", "datum", "titel", "beschreibung", "url")},
                    "votum": s["votum"], "fraktion": s["fraktion"], "fraktion_verteilung": verteilung,
                    "redestellen": passend})
    return aus
