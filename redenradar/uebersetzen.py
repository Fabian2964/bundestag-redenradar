"""Maschinelle Übersetzung fremdsprachiger Redestellen ins Deutsche (Claude-API), mit Cache in der Datenbank.

Übersetzt wird abschnittsweise. Die Oberfläche zeigt die Übersetzung als solche gekennzeichnet und das Original daneben.
Ohne API-Schlüssel gibt es nur, was schon im Cache liegt.
"""
from . import config, db

SYSTEM = ("Übersetze den folgenden Auszug aus einem Parlamentsprotokoll originalgetreu ins Deutsche. "
          "Behalte Ton, Zahlen und Namen bei, kürze nichts, ergänze nichts. Gib nur die Übersetzung aus.")


def de(con, text, sprache):
    """Deutsche Fassung eines Textes oder None. Deutsch bleibt unverändert."""
    if not text or sprache in (None, "de"):
        return None
    vorhanden = db.uebersetzung_holen(con, text)
    if vorhanden or not config.ANTHROPIC_API_KEY:
        return vorhanden
    import anthropic
    msg = anthropic.Anthropic(api_key=config.ANTHROPIC_API_KEY).messages.create(
        model=config.CLAUDE_MODEL, max_tokens=2000, system=SYSTEM, messages=[{"role": "user", "content": text}])
    uebers = "".join(b.text for b in msg.content if getattr(b, "type", "") == "text").strip()
    if uebers:
        db.uebersetzung_speichern(con, text, sprache, uebers, config.CLAUDE_MODEL)
        con.commit()
    return uebers or None


def rede_de(con, rede_id, sprache):
    """Deutsche Fassung einer ganzen Rede, abschnittsweise."""
    if sprache in (None, "de"):
        return None
    teile = [de(con, a[0], sprache) for a in con.execute(
        "SELECT text FROM abschnitt WHERE rede_id = ? ORDER BY nr", (rede_id,))]
    return "\n\n".join(teile) if teile and all(teile) else None


def alle(con, land=None, limit=None):
    """Übersetzt alle fremdsprachigen Abschnitte vorab (für die statische Version oder schnelle Antworten)."""
    sql = ("SELECT a.text, r.sprache FROM abschnitt a JOIN rede r ON r.id = a.rede_id "
           "WHERE r.sprache NOT IN ('de') AND r.sprache IS NOT NULL")
    p = []
    if land:
        sql += " AND r.land = ?"
        p.append(land)
    n = 0
    for text, sprache in con.execute(sql, p).fetchall():
        if db.uebersetzung_holen(con, text):
            continue
        de(con, text, sprache)
        n += 1
        if limit and n >= limit:
            break
    print(f"Übersetzt: {n} Abschnitte")
