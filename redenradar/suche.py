"""Hybride Suche: Volltext (FTS5) und Bedeutung (Vektoren), zusammengeführt per Reciprocal Rank Fusion."""
import re

from . import embed

PDF = "https://dserver.bundestag.de/btp/{wp}/{sid}.pdf"


def protokoll_link(wp, sitzung_id):
    return PDF.format(wp=wp, sid=sitzung_id)


def _filter_sql(mdb=None, fraktion=None, von=None, bis=None, thema=None):
    sql, p = [], []
    if mdb:
        sql.append("r.redner_id = ?"); p.append(mdb)
    if fraktion:
        sql.append("r.fraktion = ?"); p.append(fraktion)
    if von:
        sql.append("r.datum >= ?"); p.append(von)
    if bis:
        sql.append("r.datum <= ?"); p.append(bis)
    if thema:
        sql.append("r.id IN (SELECT rede_id FROM rede_thema WHERE thema = ?)"); p.append(thema)
    return (" AND ".join(sql) or "1=1"), p


def _fts_anfrage(q):
    woerter = re.findall(r"\w+", q)
    return " OR ".join(f'"{w}"*' for w in woerter if len(w) > 2)


def suche(con, index, q, k=10, **filter_):
    """Gibt die k besten Abschnitte samt Redeangaben zurück."""
    wo, p = _filter_sql(**filter_)
    eingeschraenkt = any(filter_.values())
    erlaubt = None
    if eingeschraenkt:
        erlaubt = [r[0] for r in con.execute(
            f"SELECT a.id FROM abschnitt a JOIN rede r ON r.id = a.rede_id WHERE {wo}", p)]
        if not erlaubt:
            return []

    raenge = {}
    fq = _fts_anfrage(q)
    if fq:
        rows = con.execute(
            f"SELECT a.id FROM abschnitt_fts f JOIN abschnitt a ON a.id = f.rowid JOIN rede r ON r.id = a.rede_id "
            f"WHERE abschnitt_fts MATCH ? AND {wo} ORDER BY bm25(abschnitt_fts) LIMIT 100", [fq, *p]).fetchall()
        for rang, r in enumerate(rows):
            raenge[r[0]] = raenge.get(r[0], 0) + 1 / (60 + rang)
    qv = embed.kodiere([q], art="query")[0]
    for rang, (aid, _) in enumerate(index.suche(qv, k=100, erlaubt=erlaubt)):
        raenge[aid] = raenge.get(aid, 0) + 1 / (60 + rang)

    beste = sorted(raenge, key=raenge.get, reverse=True)
    aus, je_rede = [], {}
    for aid in beste:
        r = con.execute("SELECT a.id aid, a.text, r.id rede_id, r.name, r.fraktion, r.rolle, r.datum, r.wp, "
                        "r.sitzung_id, r.top, r.redner_id FROM abschnitt a JOIN rede r ON r.id = a.rede_id "
                        "WHERE a.id = ?", (aid,)).fetchone()
        if je_rede.get(r["rede_id"], 0) >= 2:  # höchstens zwei Abschnitte je Rede
            continue
        je_rede[r["rede_id"]] = je_rede.get(r["rede_id"], 0) + 1
        d = dict(r)
        d["link"] = protokoll_link(r["wp"], r["sitzung_id"])
        aus.append(d)
        if len(aus) >= k:
            break
    return aus
