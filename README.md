# Bundestags-Redenradar

Prototyp des Center for Data and Analytics: Was hat welcher Abgeordnete im Bundestag gesagt, und wie hat er abgestimmt?
Alle Reden seit Beginn der 20. Wahlperiode (Oktober 2021), durchsuchbar nach Name, Wahlkreis und Inhalt.

**Funktionen**

- **Abgeordneten-Profil:** Suche nach Name, Wahlkreisname oder Wahlkreisnummer; Zahl der Reden, Themen, alle Reden im Volltext mit Link zum amtlichen Protokoll.
- **Fragen an den Bundestag:** Frage stellen, die KI antwortet in zwei bis drei Sätzen und zeigt bis zu fünf wörtliche Zitate mit Redner, Datum und Link. Jedes Zitat wird automatisch gegen den Protokolltext geprüft, nicht wörtliche Zitate werden verworfen. Ohne API-Schlüssel gibt es nur die passendsten Redestellen.
- **Themen-Trends:** Anteil der Redezeit je Fraktion und Quartal für eine feste, von der Redaktion editierbare Themenliste (`themen.json`).
- **Rede und Abstimmung:** Zu jeder namentlichen Abstimmung das Votum und daneben die passendsten Stellen aus den eigenen Reden. Eine Stelle passt, wenn die Rede dasselbe Thema hat wie die Abstimmung oder inhaltlich sehr ähnlich ist. Es gibt keine Bewertung, der Leser urteilt selbst.

Zwischenrufe und Beifall werden bewusst nicht ausgewertet, ebenso wenig Reden des Präsidiums.

## Schnellstart

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-ml.txt
cp .env.example .env            # DIP_API_KEY und ANTHROPIC_API_KEY eintragen
python -m redenradar alles      # laden, Datenbank bauen, Vektoren berechnen
python -m redenradar start      # http://127.0.0.1:8000
```

Ohne Netz und ohne Modell ausprobieren, mit fiktiven Beispieldaten:

```bash
pip install -r requirements.txt
export REDENRADAR_DATA=demo EMBED_BACKEND=hash
python tests/erzeuge_beispieldaten.py demo/raw
python -m redenradar bauen && python -m redenradar vektoren && python -m redenradar start
```

## Gestaltung

Die Oberfläche folgt Apples Human Interface Guidelines: Systemschrift, große Titel, gruppierte Listen,
Segment-Steuerung, Tab-Leiste unten auf dem Handy, Tippflächen ab 44 Punkt, heller und dunkler Modus
mit Systemfarben. Keine Bibliotheken, keine externen Schriften.

## Öffentliche Demo (GitHub Pages)

Der Ordner `docs/` enthält eine statische Demo mit **fiktiven** Abgeordneten und Redetexten.
Sie braucht keinen Server; statt der KI-Fragefunktion sucht sie nach Stichworten.
Neu erzeugen:

```bash
export REDENRADAR_DATA=demo EMBED_BACKEND=hash
python tests/erzeuge_beispieldaten.py demo/raw
python -m redenradar bauen && python -m redenradar vektoren
python -m redenradar exportieren --ziel docs
```

Freischalten: im Repository unter Settings → Pages bei Source „Deploy from a branch“, Branch `main`, Ordner `/docs` wählen.

## Befehle

| Befehl | Was passiert |
|---|---|
| `python -m redenradar laden` | Stammdaten, Plenarprotokolle (XML) und Abstimmungen herunterladen; nur Neues |
| `python -m redenradar bauen` | SQLite-Datenbank aus `data/raw` neu bauen (mit Volltextindex und Themen) |
| `python -m redenradar vektoren` | Vektoren für die Bedeutungssuche berechnen |
| `python -m redenradar themen` | Themen neu zuordnen, nachdem `themen.json` geändert wurde |
| `python -m redenradar alles` | laden, bauen, Vektoren |
| `python -m redenradar start` | Web-Oberfläche und API starten |
| `python -m redenradar exportieren --ziel docs` | statische Demo erzeugen |

Für den laufenden Betrieb reicht es, `alles` einmal pro Sitzungswoche laufen zu lassen.

## Datenquellen und Lizenzen

| Daten | Quelle | Lizenz |
|---|---|---|
| Plenarprotokolle (XML) | DIP-API des Bundestags, `search.dip.bundestag.de` | amtliche Werke, nach § 5 UrhG wohl gemeinfrei; DIP-Nutzungsbedingungen vor Veröffentlichung prüfen |
| Stammdaten der Abgeordneten | `bundestag.de`, MdB-Stammdaten (ZIP) | wie oben |
| Namentliche Abstimmungen | API von abgeordnetenwatch.de | CC0 1.0 |

Der **DIP-API-Schlüssel**: Der Bundestag veröffentlicht einen öffentlichen Schlüssel mit begrenzter Laufzeit im Informationsblatt zur DIP-API (`dip.bundestag.de/documents/informationsblatt_zur_dip_api.pdf`). Für den Dauerbetrieb einen eigenen Schlüssel beim Bundestag beantragen.

Die Abstimmungen werden über den Namen den Abgeordneten zugeordnet (Titel werden ignoriert, bei gleichen Namen entscheidet die Fraktion). Nicht zugeordnete Stimmen bleiben mit `mdb_id = NULL` in der Datenbank; `bauen` gibt die Trefferquote aus.

## Aufbau

```
redenradar/
  config.py    Einstellungen (Umgebungsvariablen oder .env)
  fetch.py     Schritt 1: Rohdaten laden
  parse.py     Parser für Protokoll-XML, Stammdaten, Abstimmungen
  db.py        Schritt 2: SQLite mit FTS5-Volltextindex, Themenzuordnung
  embed.py     Schritt 3: Vektoren (lokal: intfloat/multilingual-e5-base)
  suche.py     hybride Suche: Volltext und Bedeutung, Reciprocal Rank Fusion
  fragen.py    KI-Fragefunktion mit Zitatprüfung (Claude-API)
  abgleich.py  Rede und Abstimmung nebeneinander
  api.py       FastAPI und Auslieferung der Oberfläche
web/           Leseroberfläche (HTML, CSS, JavaScript ohne Bibliotheken)
themen.json    Themenliste der Redaktion
tests/         Tests und Generator für fiktive Beispieldaten
```

## Einstellungen (`.env`)

| Variable | Standard | Bedeutung |
|---|---|---|
| `DIP_API_KEY` | – | Schlüssel für die DIP-API |
| `ANTHROPIC_API_KEY` | – | Schlüssel für die Fragefunktion; ohne ihn nur Zitate |
| `CLAUDE_MODEL` | `claude-sonnet-5-5` | Modell für die Antworten |
| `EMBED_MODEL` | `intfloat/multilingual-e5-base` | lokales Vektormodell |
| `EMBED_BACKEND` | `st` | `hash` nur für Tests ohne Modell |
| `ABGLEICH_MIN` | `0.80` | Mindest-Ähnlichkeit im Abgleich Rede/Abstimmung, am echten Bestand nachjustieren |
| `REDENRADAR_WP` | `20,21` | Wahlperioden |
| `REDENRADAR_DATA` | `./data` | Datenordner |

Rechenaufwand: Die 20. und 21. Wahlperiode umfassen grob 25.000 bis 35.000 Reden. Die Vektoren rechnet ein Laptop ohne Grafikkarte in einigen Stunden, mit Grafikkarte in Minuten; danach nur noch inkrementell neu bauen lassen.

## Tests

```bash
pip install pytest && pytest -q
```

Die Tests laufen mit fiktiven Personen und Redetexten (`tests/erzeuge_beispieldaten.py`). Geprüft werden unter anderem: Präsidium und Zwischenfragen werden nicht der Rede zugerechnet, Stimmen werden zugeordnet, und erfundene KI-Zitate werden verworfen.

## Offene Punkte vor einer Veröffentlichung

- Lizenz- und Nutzungsbedingungen der DIP-API rechtlich prüfen lassen.
- Schwellenwert `ABGLEICH_MIN` und Themenbegriffe am echten Bestand mit der Redaktion kalibrieren.
- Stichproben der KI-Antworten redaktionell abnehmen; Prompt in `fragen.py`.
- Paywall-Einbindung mit dem Produktteam klären.
- Ältere Wahlperioden (vor 2017 anderes XML-Format) brauchen einen zweiten Parser.
