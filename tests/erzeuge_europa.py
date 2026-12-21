"""Fiktive Beispieldaten für Österreich, Frankreich, Polen und das EU-Parlament, jeweils im Rohformat der Quelle.

Alle Personen und Redetexte sind erfunden. Die deutschen Übersetzungen der französischen und polnischen
Texte liegen in uebersetzungen.json bei (maschinell erstellt), damit die Demo ohne API-Schlüssel funktioniert.
"""
import csv
import gzip
import io
import json
from pathlib import Path
from xml.sax.saxutils import escape

# (Original, deutsche Übersetzung)
FR = {
    "Rente": [("La réforme des retraites doit garantir une pension digne à ceux qui ont travaillé toute leur vie.",
               "Die Rentenreform muss denen, die ihr ganzes Leben gearbeitet haben, eine würdige Rente sichern."),
              ("Nous refusons le recul de l'âge de départ à la retraite sans véritable concertation avec les partenaires sociaux.",
               "Wir lehnen die Anhebung des Renteneintrittsalters ohne echte Abstimmung mit den Sozialpartnern ab."),
              ("Le financement des retraites doit reposer aussi sur les revenus du capital.",
               "Die Finanzierung der Renten muss auch auf Kapitaleinkünften beruhen.")],
    "Verteidigung": [("Face à la menace russe, la France doit augmenter son effort de défense et moderniser ses armées.",
                      "Angesichts der russischen Bedrohung muss Frankreich seine Verteidigungsanstrengungen erhöhen und seine Streitkräfte modernisieren."),
                     ("La loi de programmation militaire donne à nos soldats les moyens de défendre la nation et nos alliés de l'OTAN.",
                      "Das Militärprogrammgesetz gibt unseren Soldaten die Mittel, die Nation und unsere Nato-Verbündeten zu verteidigen.")],
    "Migration": [("L'immigration doit être maîtrisée : les demandes d'asile doivent être traitées plus vite et les expulsions exécutées.",
                   "Die Einwanderung muss gesteuert werden: Asylanträge müssen schneller bearbeitet und Abschiebungen vollzogen werden."),
                  ("L'intégration passe par la langue, le travail et l'école.",
                   "Integration gelingt über Sprache, Arbeit und Schule.")],
    "Klima": [("La transition énergétique est une chance pour notre industrie : les énergies renouvelables et le nucléaire font baisser nos émissions de CO2.",
               "Die Energiewende ist eine Chance für unsere Industrie: Erneuerbare Energien und Atomkraft senken unsere CO2-Emissionen."),
              ("Le climat ne peut pas attendre, et le prix de l'électricité doit rester supportable pour les ménages.",
               "Das Klima kann nicht warten, und der Strompreis muss für die Haushalte bezahlbar bleiben.")],
}
PL = {
    "Rente": [("Emerytura musi zapewniać godne życie każdemu, kto przepracował całe życie.",
               "Die Rente muss jedem ein würdiges Leben sichern, der sein ganzes Leben gearbeitet hat."),
              ("Nie zgadzamy się na podwyższenie wieku emerytalnego.",
               "Wir sind nicht mit einer Anhebung des Rentenalters einverstanden."),
              ("Waloryzacja emerytur powinna chronić seniorów przed inflacją.",
               "Die Anpassung der Renten soll Rentner vor der Inflation schützen.")],
    "Verteidigung": [("Polska wydaje na obronność ponad cztery procent PKB, bo bezpieczeństwo naszych granic jest najważniejsze.",
                      "Polen gibt mehr als vier Prozent des BIP für Verteidigung aus, weil die Sicherheit unserer Grenzen das Wichtigste ist."),
                     ("Wojsko Polskie potrzebuje nowoczesnego sprzętu, a żołnierze godnych warunków służby w ramach NATO.",
                      "Die polnische Armee braucht moderne Ausrüstung und die Soldaten würdige Dienstbedingungen in der Nato.")],
    "Migration": [("Musimy chronić granicę z Białorusią i ograniczyć nielegalną migrację.",
                   "Wir müssen die Grenze zu Belarus schützen und die illegale Migration begrenzen."),
                  ("Prawo do azylu nie może być wykorzystywane przez przemytników ludzi.",
                   "Das Asylrecht darf nicht von Schleusern ausgenutzt werden.")],
    "Klima": [("Transformacja energetyczna musi być sprawiedliwa dla górników i ich rodzin.",
               "Die Energiewende muss für die Bergleute und ihre Familien gerecht sein."),
              ("Odnawialne źródła energii i energia jądrowa obniżą ceny prądu i emisje CO2.",
               "Erneuerbare Energien und Atomkraft werden die Strompreise und die CO2-Emissionen senken.")],
}
AT = {
    "Rente": ["Die Pensionen müssen für alle, die ein Leben lang gearbeitet haben, sicher bleiben.",
              "Eine Anhebung des Pensionsantrittsalters lehnen wir ab, solange ältere Arbeitnehmer keine Jobs finden.",
              "Die Pensionsanpassung muss die Teuerung ausgleichen, damit der Ruhestand kein Armutsrisiko wird."],
    "Verteidigung": ["Österreich bleibt neutral, aber das Bundesheer braucht eine moderne Ausrüstung und mehr Soldaten.",
                     "Die Luftraumüberwachung und die Verteidigung unseres Landes dürfen nicht am Budget scheitern."],
    "Migration": ["Die illegale Migration muss gestoppt werden, Asylverfahren sollen an der Außengrenze stattfinden.",
                  "Wer kein Recht auf Asyl hat, muss Österreich verlassen, Abschiebungen müssen konsequent erfolgen."],
    "Klima": ["Der Ausbau erneuerbarer Energien und der Klimaschutz sichern Arbeitsplätze in Österreich.",
              "Die Strompreise müssen sinken, damit die Energiewende akzeptiert wird, und die CO2-Emissionen müssen fallen."],
}
EU_DE = {"Verteidigung": ["Europa muss seine Verteidigung selbst in die Hand nehmen und gemeinsam Rüstung beschaffen.",
                          "Die Unterstützung der Ukraine gegen Russland ist eine Frage unserer eigenen Sicherheit und der Nato."],
         "Klima": ["Der Klimaschutz und die Energiewende müssen mit einer starken Industrie in Europa vereinbar sein.",
                   "Erneuerbare Energien senken die Strompreise und die CO2-Emissionen."]}

UEBERS = {}


def _merke(paare):
    orig, de = " ".join(o for o, _ in paare), " ".join(d for _, d in paare)
    UEBERS[orig] = de  # die kurzen Reden ergeben genau einen Suchabschnitt
    return [o for o, _ in paare]


def oesterreich(z):
    (z / "protokolle").mkdir(parents=True, exist_ok=True)
    leute = [("990101", "Abgeordnete Mag. Anna Beispielhuber", "ÖVP"), ("990102", "Abgeordneter Franz Mustermayr", "FPÖ"),
             ("990103", "Abgeordnete Eva Probierer", "SPÖ"), ("990104", "Abgeordneter Lukas Neumann", "NEOS")]
    sitzungen = [("XXVIII", 12, "2025-03-12", "Pensionsanpassungsgesetz", [(0, "Rente", [0, 1]), (2, "Rente", [1, 2]), (1, "Rente", [0, 2])]),
                 ("XXVIII", 20, "2025-06-18", "Wehrgesetz und Luftraumüberwachung", [(1, "Verteidigung", [0, 1]), (3, "Verteidigung", [0, 1])]),
                 ("XXVIII", 31, "2025-10-15", "Asylgesetz-Novelle", [(1, "Migration", [0, 1]), (0, "Migration", [1, 0]), (2, "Klima", [0, 1])]),
                 ("XXVIII", 40, "2026-02-25", "Erneuerbaren-Ausbau-Gesetz", [(3, "Klima", [0, 1]), (0, "Klima", [1, 0])])]
    for gp, nr, datum, top, reden in sitzungen:
        teile = [f"<h2>1. Punkt: {escape(top)}</h2>"]
        for i, (pi, thema, ausw) in enumerate(reden):
            pid, name, partei = leute[pi]
            saetze = [AT[thema][a] for a in ausw]
            teile.append(f'<p class="StandardRB"><b><a href="/person/{pid}">{escape(name)}</a> ({partei}):</b> {escape(saetze[0])}</p>')
            teile += [f'<p class="StandardRB">{escape(s)}</p>' for s in saetze[1:]]
            teile.append(f'<p class="MsoNormal">(Beifall bei der {partei}.)</p>')
            teile.append('<p class="StandardRB"><b>Präsidentin Maria Vorsitz:</b> PRAESIDIUMSTEXT Zu Wort gelangt als Nächste …</p>')
        (z / "protokolle" / f"{gp}_{nr:03d}_{datum}.html").write_text(
            f"<html><body>{''.join(teile)}</body></html>", encoding="utf-8")


def frankreich(z):
    for sub in ("amo", "cr", "scrutins"):
        (z / sub).mkdir(parents=True, exist_ok=True)
    gruppen = {"PO990001": "Rassemblement National", "PO990002": "Ensemble pour la République",
               "PO990003": "Socialistes et apparentés", "PO990004": "La France insoumise - Nouveau Front Populaire"}
    for uid, lib in gruppen.items():
        (z / "amo" / f"{uid}.json").write_text(json.dumps({"organe": {"uid": uid, "codeType": "GP", "libelle": lib}}), encoding="utf-8")
    leute = [("PA990011", "Claire", "Exemple", "PO990001", "Nord", "3"), ("PA990012", "Julien", "Modèle", "PO990002", "Paris", "7"),
             ("PA990013", "Sophie", "Témoin", "PO990003", "Gironde", "2"), ("PA990014", "Marc", "Fictif", "PO990004", "Rhône", "4")]
    for pid, vn, nn, gp, dep, circ in leute:
        (z / "amo" / f"{pid}.json").write_text(json.dumps({"acteur": {
            "uid": {"#text": pid}, "etatCivil": {"ident": {"prenom": vn, "nom": nn}},
            "mandats": {"mandat": [{"typeOrgane": "GP", "organes": {"organeRef": gp}, "dateFin": None},
                                   {"typeOrgane": "ASSEMBLEE", "legislature": "17",
                                    "election": {"lieu": {"departement": dep, "numCirco": circ, "region": "—"}}}]}}},
            ensure_ascii=False), encoding="utf-8")
    seancen = [("CRSANR5L17S2025O1N100", "20250312150000000", "Réforme des retraites", [(0, "Rente", [0, 1]), (2, "Rente", [1, 2]), (3, "Rente", [2, 0])]),
               ("CRSANR5L17S2025O1N150", "20250604150000000", "Loi de programmation militaire", [(1, "Verteidigung", [0, 1]), (0, "Verteidigung", [0])]),
               ("CRSANR5L17S2025O1N210", "20251015150000000", "Projet de loi immigration", [(0, "Migration", [0]), (1, "Migration", [0, 1]), (3, "Migration", [1])]),
               ("CRSANR5L17S2026O1N050", "20260211150000000", "Programmation énergétique", [(2, "Klima", [0, 1]), (1, "Klima", [0, 1])])]
    ns = "http://schemas.assemblee-nationale.fr/referentiel"
    for uid, dt, titre, reden in seancen:
        par = []
        for pi, thema, ausw in reden:
            pid, vn, nn, *_ = leute[pi]
            saetze = _merke([FR[thema][a] for a in ausw])
            for s in saetze:
                par.append(f'<paragraphe id_acteur="{pid}" roledebat="orateur"><orateurs><orateur><nom>M. {vn} {nn}</nom>'
                           f'<id>{pid[2:]}</id></orateur></orateurs><texte>{escape(s)}</texte></paragraphe>')
            par.append('<paragraphe id_acteur="PA990099" roledebat="président"><texte>PRAESIDIUMSTEXT La parole est à …</texte></paragraphe>')
        (z / "cr" / f"{uid}.xml").write_text(
            f'<?xml version="1.0" encoding="UTF-8"?><compteRendu xmlns="{ns}"><uid>{uid}</uid><metadonnees><dateSeance>{dt}</dateSeance>'
            f'</metadonnees><contenu><point><texte>{escape(titre)}</texte>{"".join(par)}</point></contenu></compteRendu>', encoding="utf-8")
    scrutins = [("VTANR5L17V0100", 100, "2025-03-20", "l'ensemble du projet de loi relatif aux retraites",
                 {"PO990001": ("contres", [0]), "PO990002": ("pours", [1]), "PO990003": ("contres", [2]), "PO990004": ("contres", [3])}),
                ("VTANR5L17V0180", 180, "2025-06-12", "l'ensemble du projet de loi de programmation militaire",
                 {"PO990001": ("pours", [0]), "PO990002": ("pours", [1]), "PO990003": ("abstentions", [2]), "PO990004": ("contres", [3])})]
    for uid, num, datum, titre, gruppen_votes in scrutins:
        groupe = []
        for gp, (art, pis) in gruppen_votes.items():
            groupe.append({"organeRef": gp, "vote": {"decompteNominatif": {art: {"votant": [{"acteurRef": leute[i][0]} for i in pis]}}}})
        (z / "scrutins" / f"{uid}.json").write_text(json.dumps({"scrutin": {
            "uid": uid, "numero": str(num), "dateScrutin": datum, "titre": titre, "objet": {"libelle": titre},
            "ventilationVotes": {"organe": {"groupes": {"groupe": groupe}}}}}, ensure_ascii=False), encoding="utf-8")


def polen(z):
    for sub in ("reden", "abstimmungen"):
        (z / sub).mkdir(parents=True, exist_ok=True)
    leute = [(990021, "Jan", "Przykładowy", "KO", "Warszawa", 19), (990022, "Anna", "Testowa", "PiS", "Kraków", 13),
             (990023, "Piotr", "Wzorcowy", "Lewica", "Łódź", 9), (990024, "Ewa", "Fikcyjna", "Konfederacja", "Lublin", 6)]
    (z / "abgeordnete.json").write_text(json.dumps([{"id": i, "firstName": f, "lastName": l, "club": c, "districtName": d,
                                                     "districtNum": n, "voivodeship": "—", "active": True}
                                                    for i, f, l, c, d, n in leute], ensure_ascii=False), encoding="utf-8")
    sitzungen = [(12, "2025-03-12", "Ustawa o emeryturach", [(0, "Rente", [0, 1]), (1, "Rente", [0, 2]), (2, "Rente", [1, 2])]),
                 (20, "2025-06-25", "Ustawa o obronie Ojczyzny", [(1, "Verteidigung", [0, 1]), (3, "Verteidigung", [0]), (0, "Verteidigung", [1])]),
                 (31, "2025-10-22", "Ochrona granicy i migracja", [(3, "Migration", [0, 1]), (0, "Migration", [0])]),
                 (40, "2026-02-18", "Transformacja energetyczna", [(2, "Klima", [0, 1]), (1, "Klima", [0])])]
    (z / "sitzungen.json").write_text(json.dumps([{"number": n, "title": t, "dates": [d]} for n, d, t, _ in sitzungen],
                                                 ensure_ascii=False), encoding="utf-8")
    for nr, datum, _, reden in sitzungen:
        st = [{"num": 0, "name": "Marszałek", "function": "Marszałek", "memberID": 0, "html": "<p>PRAESIDIUMSTEXT</p>"}]
        for k, (pi, thema, ausw) in enumerate(reden, 1):
            i, f, l, *_ = leute[pi]
            saetze = _merke([PL[thema][a] for a in ausw])
            st.append({"num": k, "name": f"{f} {l}", "function": "Poseł", "memberID": i,
                       "html": f"<p>Poseł {f} {l}:</p>" + "".join(f"<p>{escape(s)}</p>" for s in saetze) + "<p>(Oklaski)</p>"})
        (z / "reden" / f"{nr:03d}_{datum}.json").write_text(json.dumps({"statements": st}, ensure_ascii=False), encoding="utf-8")
    votes = [(12, 1, "2025-03-14", "Ustawa o emeryturach – głosowanie nad całością", {0: "YES", 1: "NO", 2: "YES", 3: "NO"}),
             (20, 1, "2025-06-27", "Ustawa o obronie Ojczyzny – głosowanie nad całością", {0: "YES", 1: "YES", 2: "YES", 3: "ABSTAIN"})]
    for sit, num, datum, titel, st in votes:
        (z / "abstimmungen" / f"{sit:03d}.json").write_text(json.dumps([{
            "sitting": sit, "votingNumber": num, "date": f"{datum}T12:00:00", "title": titel, "topic": titel,
            "votes": [{"MP": leute[i][0], "club": leute[i][3], "vote": v} for i, v in st.items()]}], ensure_ascii=False),
            encoding="utf-8")


def _gz(pfad, kopf, zeilen):
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(kopf)
    w.writerows(zeilen)
    with gzip.open(pfad, "wt", encoding="utf-8") as f:
        f.write(buf.getvalue())


def eu(z):
    (z / "reden").mkdir(parents=True, exist_ok=True)
    leute = [("990031", "Katrin", "MUSTERMANN", "DEU", "EPP", "CDU"), ("990032", "Louise", "EXEMPLE", "FRA", "SD", "PS"),
             ("990033", "Tomasz", "PRZYKŁAD", "POL", "ECR", "PiS"), ("990034", "Lars", "BEISPIEL", "DEU", "GREEN_EFA", "Grüne")]
    _gz(z / "members.csv.gz", ["id", "first_name", "last_name", "country_code"], [l[:4] for l in leute])
    _gz(z / "group_memberships.csv.gz", ["member_id", "group_code", "term", "start_date", "end_date"],
        [(l[0], l[4], 10, "2024-07-16", "") for l in leute])
    _gz(z / "votes.csv.gz", ["id", "timestamp", "display_title", "procedure_title", "description", "is_main"],
        [("990901", "2025-03-12 12:00:00", "Weißbuch zur europäischen Verteidigung", "Weißbuch zur europäischen Verteidigung", "", "True"),
         ("990902", "2025-11-26 12:00:00", "Klimaziel 2040", "Europäisches Klimagesetz: Ziel für 2040", "", "True")])
    _gz(z / "member_votes.csv.gz", ["vote_id", "member_id", "position", "country_code", "group_code", "group_short_label",
                                     "national_party_id", "national_party_short_label"],
        [("990901", l[0], p, l[3], l[4], "", "", l[5]) for l, p in zip(leute, ["FOR", "FOR", "FOR", "AGAINST"])] +
        [("990902", l[0], p, l[3], l[4], "", "", l[5]) for l, p in zip(leute, ["FOR", "FOR", "AGAINST", "FOR"])])
    reden = [("2025-03-11", 0, "de", "Europäische Verteidigung", EU_DE["Verteidigung"]),
             ("2025-03-11", 2, "pol", "Europäische Verteidigung", [o for o, _ in PL["Verteidigung"]]),
             ("2025-11-25", 1, "fra", "Klimagesetz 2040", [o for o, _ in FR["Klima"]]),
             ("2025-11-25", 3, "deu", "Klimagesetz 2040", EU_DE["Klima"]),
             ("2025-11-25", 2, "pol", "Klimagesetz 2040", [o for o, _ in PL["Klima"]])]
    data = []
    for k, (datum, pi, sprache, titel, saetze) in enumerate(reden):
        if sprache == "pol":
            _merke([p for p in PL["Verteidigung" if "Verteidigung" in titel else "Klima"]])
        if sprache == "fra":
            _merke(FR["Klima"])
        data.append({"id": f"eli/dl/event/MTG-PL-{datum}-SPEECH-{k}", "activity_date": datum,
                     "had_participation": {"had_participant_person": [f"person/{leute[pi][0]}"]},
                     "activity_label": {"de": titel},
                     "language": f"http://publications.europa.eu/resource/authority/language/{sprache.upper() if len(sprache) == 3 else 'DEU'}",
                     "xml_fragment": "".join(f"<p>{escape(s)}</p>" for s in saetze)})
    (z / "reden" / "seite_00000.json").write_text(json.dumps({"data": data}, ensure_ascii=False), encoding="utf-8")


def main(ziel):
    ziel = Path(ziel)
    oesterreich(ziel / "AT")
    frankreich(ziel / "FR")
    polen(ziel / "PL")
    eu(ziel / "EU")
    (ziel / "uebersetzungen.json").write_text(json.dumps(UEBERS, ensure_ascii=False, indent=1), encoding="utf-8")
