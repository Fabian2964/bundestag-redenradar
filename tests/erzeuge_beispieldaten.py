"""Erzeugt fiktive Beispieldaten im echten Format von Bundestag und abgeordnetenwatch.

Alle Personen und Redetexte sind erfunden. Sie dienen nur zum Testen und für die Demo der Oberfläche.
Aufruf: python tests/erzeuge_beispieldaten.py [zielordner]
"""
import json
import sys
from pathlib import Path
from xml.sax.saxutils import escape

MDBS = [
    # id, vorname, nachname, partei, fraktion_lang, fraktion_kurz, wkr_nr, wkr_name, land
    ("11099001", "Erika", "Musterfrau", "CDU", "Fraktion der CDU/CSU", "CDU/CSU", "181", "Frankfurt am Main I", "HE"),
    ("11099002", "Jonas", "Beispiel", "SPD", "Fraktion der SPD", "SPD", "216", "München-Nord", "BY"),
    ("11099003", "Lea", "Probst", "GRÜNE", "Fraktion BÜNDNIS 90/DIE GRÜNEN", "BÜNDNIS 90/DIE GRÜNEN", "74", "Berlin-Mitte", "BE"),
    ("11099004", "Karl", "Testmann", "AfD", "Fraktion der AfD", "AfD", "153", "Leipzig-Land", "SN"),
    ("11099005", "Mira", "Fiktiva", "Die Linke", "Fraktion Die Linke", "Die Linke", "", "", "TH"),
]

REDEN = {
    "Rente": [
        "Die Rente ist das Versprechen, dass sich Arbeit ein Leben lang lohnt. Wer Jahrzehnte eingezahlt hat, muss sich auf die gesetzliche Rente verlassen können.",
        "Wir halten deshalb am Rentenniveau fest. Eine Haltelinie gibt Planungssicherheit, gerade für die Generation, die bald in den Ruhestand geht.",
        "Gleichzeitig müssen wir ehrlich sein: Die Rentenversicherung steht vor einer demografischen Herausforderung. Ohne eine stärkere private und betriebliche Altersvorsorge wird es nicht gehen.",
        "Die Aktivrente setzt den richtigen Anreiz. Wer länger arbeiten will, soll das steuerlich begünstigt tun können. Das stärkt die Rente insgesamt.",
    ],
    "Bundeswehr": [
        "Die sicherheitspolitische Lage hat sich grundlegend verändert. Die Bundeswehr muss wieder in der Lage sein, unser Land und unsere Verbündeten in der NATO zu verteidigen.",
        "Der neue Wehrdienst setzt zunächst auf Freiwilligkeit. Wenn sich nicht genug junge Menschen melden, darf eine Rückkehr zur Wehrpflicht kein Tabu sein.",
        "Unsere Soldatinnen und Soldaten verdienen eine moderne Ausrüstung. Die Verteidigung unseres Landes darf nicht an der Beschaffung scheitern.",
    ],
    "Klima": [
        "Klimaschutz ist kein Luxus, sondern die Grundlage unseres künftigen Wohlstands. Jede Tonne CO2, die wir heute einsparen, entlastet die nächste Generation.",
        "Der Ausbau der erneuerbaren Energien geht voran. Windkraft und Photovoltaik liefern inzwischen den größten Teil unseres Stroms, und das senkt langfristig den Strompreis.",
        "Die Energiewende braucht aber Akzeptanz. Deshalb müssen die Kosten fair verteilt werden, und die Menschen vor Ort müssen vom Ausbau profitieren.",
    ],
    "Haushalt": [
        "Dieser Haushalt setzt klare Prioritäten. Mit dem Sondervermögen für Infrastruktur investieren wir in Brücken, Schienen und Schulen.",
        "Die Schuldenbremse bleibt dabei ein wichtiger Anker. Neue Kredite müssen in Investitionen fließen, nicht in laufende Ausgaben.",
        "Die Neuverschuldung ist hoch, das bestreitet niemand. Aber eine marode Infrastruktur wäre für kommende Generationen die teurere Hypothek.",
    ],
    "Migration": [
        "Deutschland ist ein Einwanderungsland und braucht Fachkräfte. Gleichzeitig muss der Staat steuern können, wer zu uns kommt.",
        "Wer kein Recht auf Asyl hat, muss unser Land wieder verlassen. Abschiebungen müssen schneller und konsequenter erfolgen.",
        "Integration gelingt dort, wo Sprache, Arbeit und Bildung zusammenkommen. Darin müssen wir weiter investieren.",
    ],
}

# Sitzungen: (wp, nr, datum, top-Titel, Liste (mdb-index, thema, absätze-auswahl))
SITZUNGEN = [
    (21, 12, "10.07.2025", "Beratung des Entwurfs eines Rentenpaketgesetzes", [(0, "Rente", [0, 1, 2]), (1, "Rente", [1, 3, 2]), (4, "Rente", [0, 2])]),
    (21, 25, "16.10.2025", "Beratung des Wehrdienst-Modernisierungsgesetzes", [(0, "Bundeswehr", [0, 1, 2]), (2, "Bundeswehr", [0, 2]), (3, "Bundeswehr", [1, 2])]),
    (21, 31, "13.11.2025", "Haushaltsgesetz 2026, Einzelplan Verkehr", [(1, "Haushalt", [0, 1, 2]), (3, "Haushalt", [2, 1]), (2, "Klima", [1, 2])]),
    (21, 40, "04.12.2025", "Klimaschutzprogramm und Ausbau erneuerbarer Energien", [(2, "Klima", [0, 1, 2]), (0, "Klima", [2, 1]), (4, "Klima", [0, 2])]),
    (21, 52, "29.01.2026", "Gesetz zur Steuerung der Migration", [(0, "Migration", [0, 1]), (3, "Migration", [1, 0]), (1, "Migration", [0, 2])]),
    (21, 70, "26.03.2026", "Zweites Rentenpaket: Aktivrente", [(1, "Rente", [3, 0, 2]), (0, "Rente", [3, 2])]),
]


def stammdaten():
    teile = ["<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<DOCUMENT><VERSION>1</VERSION>"]
    for mid, vn, nn, partei, flang, _, wkr, wkrn, land in MDBS:
        teile.append(f"""<MDB><ID>{mid}</ID><NAMEN><NAME><NACHNAME>{nn}</NACHNAME><VORNAME>{vn}</VORNAME><ORTSZUSATZ/><ADEL/><PRAEFIX/><ANREDE_TITEL/><AKAD_TITEL/><HISTORIE_VON>26.10.2021</HISTORIE_VON><HISTORIE_BIS/></NAME></NAMEN>
<BIOGRAFISCHE_ANGABEN><PARTEI_KURZ>{escape(partei)}</PARTEI_KURZ></BIOGRAFISCHE_ANGABEN>
<WAHLPERIODEN><WAHLPERIODE><WP>21</WP><MDBWP_VON>25.03.2025</MDBWP_VON><MDBWP_BIS/><WKR_NUMMER>{wkr}</WKR_NUMMER><WKR_NAME>{escape(wkrn)}</WKR_NAME><WKR_LAND>{land}</WKR_LAND><LISTE>{'' if wkr else land}</LISTE><MANDATSART>{'Direktwahl' if wkr else 'Landesliste'}</MANDATSART>
<INSTITUTIONEN><INSTITUTION><INSART_LANG>Fraktion/Gruppe</INSART_LANG><INS_LANG>{escape(flang)}</INS_LANG></INSTITUTION></INSTITUTIONEN></WAHLPERIODE></WAHLPERIODEN></MDB>""")
    teile.append("</DOCUMENT>")
    return "\n".join(teile)


def protokoll(wp, nr, datum, top, reden):
    xs = []
    for i, (mi, thema, auswahl) in enumerate(reden):
        mid, vn, nn, *_, fkurz, _w, _n, _l = MDBS[mi]
        absaetze = "".join(f'<p klasse="J{"_1" if j == 0 else ""}">{escape(REDEN[thema][a])}</p>' for j, a in enumerate(auswahl))
        stoerung = ""
        if i == 1:  # Präsidium und Zwischenfrage, die nicht zur Rede gehören dürfen
            stoerung = ('<kommentar>(Beifall bei der SPD)</kommentar><name>Präsidentin Anna Vorsitz:</name>'
                        '<p klasse="J_1">PRAESIDIUMSTEXT Gestatten Sie eine Zwischenfrage?</p>'
                        f'<p klasse="redner"><redner id="{MDBS[(mi + 1) % 5][0]}"><name><vorname>X</vorname><nachname>Y</nachname></name></redner>X Y:</p>'
                        '<p klasse="J_1">ZWISCHENFRAGETEXT Stimmt es, dass das nicht finanziert ist?</p>'
                        f'<p klasse="redner"><redner id="{mid}"><name><vorname>{vn}</vorname><nachname>{nn}</nachname><fraktion>{escape(fkurz)}</fraktion></name></redner>{vn} {nn} ({escape(fkurz)}):</p>'
                        '<p klasse="J">Das ist finanziert, und darauf komme ich gleich zurück.</p>')
        xs.append(f'<rede id="ID{wp}{nr:03d}{i:03d}00"><p klasse="redner"><redner id="{mid}"><name><vorname>{vn}</vorname>'
                  f'<nachname>{nn}</nachname><fraktion>{escape(fkurz)}</fraktion></name></redner>{vn} {nn} ({escape(fkurz)}):</p>'
                  f'{absaetze}{stoerung}<kommentar>(Beifall)</kommentar></rede>')
    return (f'<?xml version="1.0" encoding="UTF-8"?>\n<dbtplenarprotokoll wahlperiode="{wp}" sitzung-nr="{nr}" '
            f'sitzung-datum="{datum}"><sitzungsverlauf><tagesordnungspunkt top-id="Tagesordnungspunkt 1">'
            f'<p klasse="T_NaS">{escape(top)}</p>{"".join(xs)}</tagesordnungspunkt></sitzungsverlauf></dbtplenarprotokoll>')


POLLS = [
    (9001, "2025-12-05", "Rentenpaket 2025", "Haltelinie für das Rentenniveau und Aktivrente.",
     {0: "yes", 1: "yes", 2: "abstain", 3: "no", 4: "no"}),
    (9002, "2025-11-13", "Wehrdienst-Modernisierungsgesetz", "Neuer freiwilliger Wehrdienst mit Musterung für die Bundeswehr.",
     {0: "yes", 1: "yes", 2: "no", 3: "no", 4: "no_show"}),
]


def main(ziel):
    ziel = Path(ziel)
    (ziel / "protokolle").mkdir(parents=True, exist_ok=True)
    (ziel / "abgeordnetenwatch").mkdir(parents=True, exist_ok=True)
    (ziel / "MDB_STAMMDATEN.XML").write_text(stammdaten(), encoding="utf-8")
    for wp, nr, datum, top, reden in SITZUNGEN:
        (ziel / "protokolle" / f"{wp}{nr:03d}.xml").write_text(protokoll(wp, nr, datum, top, reden), encoding="utf-8")
    polls = [{"id": i, "label": t, "field_poll_date": d, "field_intro": f"<p>{b}</p>",
              "abgeordnetenwatch_url": f"https://www.abgeordnetenwatch.de/beispiel/{i}"} for i, d, t, b, _ in POLLS]
    (ziel / "abgeordnetenwatch" / "polls_21.json").write_text(json.dumps(polls, ensure_ascii=False), encoding="utf-8")
    for i, *_, stimmen in POLLS:
        votes = [{"vote": v, "mandate": {"label": f"{MDBS[m][1]} {MDBS[m][2]} (Bundestag 2025 - 2029)"},
                  "fraction": {"label": f"{MDBS[m][5]} (Bundestag 2025 - 2029)"}} for m, v in stimmen.items()]
        (ziel / "abgeordnetenwatch" / f"votes_{i}.json").write_text(json.dumps(votes, ensure_ascii=False), encoding="utf-8")
    sys.path.insert(0, str(Path(__file__).parent))
    import erzeuge_europa
    erzeuge_europa.main(ziel)
    print(f"Beispieldaten in {ziel}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent / "fixtures")
