"""Parlamente im Vergleich. Jedes Land hat ein Modul mit zwei Funktionen:

    laden(ordner)  lädt Rohdaten von der offiziellen Quelle in den Ordner (nur Neues)
    lesen(ordner)  liest die Rohdaten und gibt ein einheitliches Daten-Dict zurück:

    {"mdbs":        [{id, vorname, nachname, titel, partei}],
     "mandate":     [{mdb_id, wp, wkr_nummer, wkr_name, wkr_land, liste, mandatsart, fraktion}],
     "sitzungen":   [{id, wp, nr, datum, link}],
     "reden":       [{id, sitzung_id, wp, datum, redner_id, name, fraktion, rolle, top, absaetze, link}],
     "abstimmungen":[{id, wp, datum, titel, beschreibung, url}],
     "stimmen":     [{abstimmung_id, mdb_id, name, fraktion, votum}]}   votum: ja | nein | enthalten | nicht abgegeben

IDs müssen je Land eindeutig sein; db.py setzt das Länderkürzel davor (außer beim Bundestag).
Der Bundestag (DE) liegt aus historischen Gründen in fetch.py und parse.py.
"""
import importlib

LAENDER = {
    "DE": {"name": "Deutschland", "parlament": "Bundestag", "sprache": "de"},
    "AT": {"name": "Österreich", "parlament": "Nationalrat", "sprache": "de"},
    "FR": {"name": "Frankreich", "parlament": "Assemblée nationale", "sprache": "fr"},
    "PL": {"name": "Polen", "parlament": "Sejm", "sprache": "pl"},
    "EU": {"name": "Europäische Union", "parlament": "Europäisches Parlament", "sprache": "mul"},
}

SPRACHEN = {"de": "Deutschen", "fr": "Französischen", "pl": "Polnischen", "en": "Englischen", "it": "Italienischen",
            "es": "Spanischen", "nl": "Niederländischen", "pt": "Portugiesischen", "cs": "Tschechischen",
            "hu": "Ungarischen", "ro": "Rumänischen", "el": "Griechischen", "sv": "Schwedischen", "da": "Dänischen",
            "fi": "Finnischen", "sk": "Slowakischen", "sl": "Slowenischen", "hr": "Kroatischen", "bg": "Bulgarischen",
            "lt": "Litauischen", "lv": "Lettischen", "et": "Estnischen", "ga": "Irischen", "mt": "Maltesischen"}


def modul(land):
    return importlib.import_module(f".{land.lower()}", __name__)


def leer():
    return {"mdbs": [], "mandate": [], "sitzungen": [], "reden": [], "abstimmungen": [], "stimmen": []}
