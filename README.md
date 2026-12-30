# Redenradar: Parlamentsreden im europäischen Vergleich

Privates Projekt, Prototyp: Was hat welcher Abgeordnete im Bundestag gesagt, und wie hat er abgestimmt?
Alle Reden seit Beginn der 20. Wahlperiode (Oktober 2021), durchsuchbar nach Name, Wahlkreis und Inhalt.

**Parlamente:** Deutscher Bundestag, österreichischer Nationalrat, französische Assemblée nationale, polnischer Sejm und Europäisches Parlament.
Fraktionen werden über ihre europäische Parteienfamilie vergleichbar (`parteifamilien.json`), fremdsprachige Reden werden maschinell übersetzt und mit Original gezeigt, Themen ordnet ein mehrsprachiges Modell sprachunabhängig zu.

**Funktionen**

- **Abgeordneten-Profil:** Suche nach Name, Wahlkreisname oder Wahlkreisnummer; Zahl der Reden, Themen, alle Reden im Volltext mit Link zum amtlichen Protokoll.
- **Fragen an den Bundestag:** Frage stellen, die KI antwortet in zwei bis drei Sätzen und zeigt bis zu fünf wörtliche Zitate mit Redner, Datum und Link. Jedes Zitat wird automatisch gegen den Protokolltext geprüft, nicht wörtliche Zitate werden verworfen. Ohne API-Schlüssel gibt es nur die passendsten Redestellen.
- **Themen-Trends:** Anteil der Redezeit je Fraktion und Quartal für eine feste, editierbare Themenliste (`themen.json`).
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

## Öffentliche Version (GitHub Pages)

**https://fabian2964.github.io/bundestag-redenradar/**

Der Ordner `docs/` enthält eine statische Version mit den **echten** Reden, Abgeordneten und namentlichen Abstimmungen der 21. Wahlperiode, nur für den Bundestag. Sie braucht keinen Server und keine Schlüssel; statt der KI-Fragefunktion gibt es eine Suche nach Stichworten und eine nach Bedeutung.

GitHub holt neue Reden, Abstimmungen und Abgeordnete einmal pro Woche am Samstag selbst (`.github/workflows/aktualisieren.yml`). Veröffentlicht wird der Ordner `docs/` über `.github/workflows/veroeffentlichen.yml`; unter Settings, Pages muss als Quelle „GitHub Actions“ stehen. Von Hand geht es so (Node.js ab Version 18 und `curl`):

```bash
node werkzeug/laden.mjs      # neue Protokolle, Stammdaten und Abstimmungen nach .cache/ laden
node werkzeug/bauen.mjs      # docs/data neu erzeugen, gibt einen Prüfbericht aus
node werkzeug/haltung.mjs    # Fragen für „Wie hätten Sie gestimmt?“
node werkzeug/aemter.mjs     # Ämter und Ausschüsse abgleichen, braucht pdftotext (poppler-utils)
npm ci --ignore-scripts --prefix werkzeug && node werkzeug/vektoren.mjs   # Vektoren für neue Redestellen
node werkzeug/pruefen.mjs    # Vergleich mit der veröffentlichten Fassung
node werkzeug/vorschau.mjs   # Vorschau unter http://localhost:8123/
```

Danach `docs/data` und `docs/vektoren` committen und pushen. Der Befehl `exportieren --ziel docs` weiter unten würde diese Version mit der Demo überschreiben.

**Suche nach Bedeutung:** Das Sprachmodell `multilingual-e5-small` (MIT, in der ONNX-Fassung von Xenova) läuft im Browser der Besucher, die Frage verlässt das Gerät nicht. Sein Wortschatz ist auf die 27.689 Wortteile gekürzt, die für die Reden gebraucht werden. Dadurch sinkt es von 118 auf 33 MB, die Vektoren bleiben gleich. Zum Rechnen dienen ONNX Runtime Web (Microsoft, MIT) und tokenizers.js (Hugging Face, Apache 2.0).

**Zusammenfassungen:** `werkzeug/zusammenfassen.mjs` fasst Reden ab 150 Wörtern mit Claude Haiku in zwei bis vier Stichpunkten zusammen (`docs/data/kurz`). Der Schlüssel liegt nur in der GitHub-Umgebung `github-pages`. Antworten mit Zahlen, die nicht in der Rede stehen, werden verworfen und einmal neu angefragt. Andere Fehler sind möglich, deshalb steht der Hinweis auf die KI dabei. Von Hand startet der Ablauf unter Actions, „Reden zusammenfassen“; `probe` schreibt nur einen Bericht mit 20 Beispielen.

**Benachrichtigungen:** `werkzeug/benachrichtigen.mjs` stellt neue Reden und Abstimmungen gemerkter Abgeordneter zusammen. Ein gemerkter Wahlkreis steht für die dort direkt gewählte Person, ein Wechsel wird gemeldet. Das Skript verschickt nichts, und die Merkliste gehört in ein privates Repository. Dort legt ein täglicher Ablauf bei Neuigkeiten ein Issue an, und GitHub schickt dazu eine E-Mail. `#emails/<Konto>/<Repository>` schaltet auf der Seite je Browser die Auswahl der Abgeordneten, Wahlkreise und Themen frei. Sie öffnet ein ausgefülltes Issue, das `werkzeug/merkliste.mjs` im privaten Repository übernimmt.

**Eigene Haltung:** Unter `#haltung` entscheiden Besucher echte namentliche Abstimmungen selbst und vergleichen sich mit einer Person und den Fraktionen. `werkzeug/haltung.mjs` legt fest, welche Abstimmungen sich als Frage eignen; neue kommen dazu, sobald sie in `einordnung.mjs` stehen. Gezählt wird nur, wo beide Seiten dafür oder dagegen waren. Die Antworten bleiben im Browser und werden nur auf Wunsch dort gespeichert. Test: `node --test tests/haltung.test.mjs`.

Was automatisch zugeordnet wird und danebenliegen kann:

- **Themen** nach Stichwortlisten in `werkzeug/bauen.mjs`. Eine Rede kann zu mehreren Themen gehören oder zu keinem.
- **Redestellen neben Abstimmungen** nach den prägenden Wörtern im Titel der Debatte. Ob Rede und Votum zusammenpassen, wird nicht bewertet.
- **Abstimmungen in der Sache:** Die Datei `werkzeug/einordnung.mjs` hält für jede Abstimmung fest, worum es ging und ob ein Ja für oder gegen die Vorlage war. Neue Abstimmungen, die dort fehlen, erscheinen mit dem reinen Votum und ohne Deutung.
- **Teilnahme:** Gezählt werden nur Abstimmungen während der Zeit im Bundestag. Gründe für fehlende Stimmen stehen nicht in den Daten, außer beim Mutterschutz.
- **Ämter und Ausschüsse** erscheinen nur, wenn zwei amtliche Quellen übereinstimmen: die MdB-Stammdaten und je nach Amt die Ausschussseite, die Fraktionsseite oder die Biografie auf bundestag.de, die Kabinettsliste auf bundesregierung.de oder das Datenhandbuch des Bundestages (Kapitel 6.3). Widersprüche stehen im Protokoll von `werkzeug/aemter.mjs`. Fällt eine Quelle aus, bleibt der letzte Stand mit Datum stehen; nach fünf Tagen schlägt der Ablauf fehl, nach 16 Tagen blendet die Seite die Angaben aus. Test: `node --test tests/aemter.test.mjs`.
- **Voten** über Name und Fraktion, weil die amtlichen Listen keine Kennung der Person enthalten. Die Listen kommen als Excel-Dateien von [bundestag.de](https://www.bundestag.de/parlament/plenum/abstimmung/liste). `werkzeug/abstimmungen-bestand.json` hält Nummern und Titel der Abstimmungen bis Dezember 2026 fest, die von abgeordnetenwatch.de stammen.

Nicht enthalten sind Zwischenrufe, Zwischenfragen, Worte des Präsidiums und Reden von Regierungsmitgliedern ohne Mandat. Quellen sind `dserver.bundestag.de`, die MdB-Stammdaten und die Namenslisten des Bundestages, dazu Abstimmungstitel bis Dezember 2026 von abgeordnetenwatch.de (CC0). Die Postleitzahlen stammen aus [OpenWahlkreisMap](https://github.com/maximilion-ai/OpenWahlkreisMap) (MIT) und [yetzt/postleitzahlen](https://github.com/yetzt/postleitzahlen), © OpenStreetMap-Mitwirkende (ODbL). Die Karte (`docs/data/karte.json`, erzeugt mit `werkzeug/karte.mjs`) beruht auf den Wahlkreisgrenzen der Bundeswahlleiterin: © Die Bundeswahlleiterin, Statistisches Bundesamt, Wiesbaden 2024, Grundlage der Geoinformationen © Geobasis-DE / BKG 2024 ([dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0)), Grenzen vereinfacht.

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
| `python -m redenradar pruefen AT FR PL EU` | Stichprobe je Parlament laden und Format prüfen |
| `python -m redenradar uebersetzen` | fremdsprachige Redestellen vorab übersetzen |

Für den laufenden Betrieb reicht es, `alles` einmal pro Sitzungswoche laufen zu lassen.

## Europa: Quellen je Parlament

| Parlament | Reden | Abgeordnete | Abstimmungen | Lizenz | Live geprüft |
|---|---|---|---|---|---|
| Bundestag (DE) | DIP-API, Protokoll-XML | MdB-Stammdaten | Namenslisten des Bundestages | amtlich | nein |
| Nationalrat (AT) | Filter-API 211, HTML-Protokolle | aus den Protokollen | – (selten) | CC BY 4.0 | nein |
| Assemblée nationale (FR) | Syceron-XML | AMO10-JSON | Scrutins-JSON | Licence Ouverte | nein |
| Sejm (PL) | api.sejm.gov.pl, Wortmeldungen | api.sejm.gov.pl | api.sejm.gov.pl | prüfen | nein |
| EU-Parlament (EU) | Open-Data-API v2 /speeches | HowTheyVote.eu | HowTheyVote.eu | CC BY 4.0 / prüfen | Abstimmungen ja |

Die Formate der Live-Quellen sind nach Dokumentation und bekannten Werkzeugen (ParlAT, HowTheyVote) umgesetzt, aber außer den EU-Abstimmungen noch nicht gegen echte Daten getestet. Vor dem ersten großen Lauf:

```bash
python -m redenradar pruefen AT FR PL EU   # lädt je Land eine Stichprobe und zeigt, was gelesen wurde
```

Parteienfamilien: Zuordnung nach der Fraktion der Partei im EU-Parlament 2024–2029; unsichere Fälle (etwa Konfederacja, UDR, Centrum) stehen auf „ohne Zuordnung“ und sind markiert. Vor Veröffentlichung prüfen.

Übersetzung: `python -m redenradar uebersetzen [--land FR] [--limit N]` übersetzt fremdsprachige Abschnitte vorab (Claude-API, Cache in der Datenbank); sonst geschieht es beim ersten Aufruf.

## Datenquellen und Lizenzen

| Daten | Quelle | Lizenz |
|---|---|---|
| Plenarprotokolle (XML) | DIP-API des Bundestags, `search.dip.bundestag.de` | amtliche Werke, nach § 5 UrhG wohl gemeinfrei; DIP-Nutzungsbedingungen vor Veröffentlichung prüfen |
| Stammdaten der Abgeordneten | `bundestag.de`, MdB-Stammdaten (ZIP) | wie oben |
| Namentliche Abstimmungen | Namenslisten des Bundestages (Excel), ältere Titel von abgeordnetenwatch.de | amtlich / CC0 1.0 |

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
themen.json    Themenliste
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
| `REDENRADAR_LAENDER` | `DE,AT,FR,PL,EU` | Parlamente |
| `THEMEN_MODUS` | `ki` | `ki` mehrsprachig über Vektoren, `begriffe` über Begriffslisten |
| `THEMEN_MIN` | `0.82` | Mindest-Ähnlichkeit Rede/Thema, am echten Bestand kalibrieren |
| `ABGLEICH_MIN` | `0.80` | Mindest-Ähnlichkeit im Abgleich Rede/Abstimmung, am echten Bestand nachjustieren |
| `REDENRADAR_WP` | `20,21` | Wahlperioden |
| `REDENRADAR_DATA` | `./data` | Datenordner |

Rechenaufwand: Die 20. und 21. Wahlperiode umfassen grob 25.000 bis 35.000 Reden. Die Vektoren rechnet ein Laptop ohne Grafikkarte in einigen Stunden, mit Grafikkarte in Minuten; danach nur noch inkrementell neu bauen lassen.

## Tests

```bash
pip install pytest && pytest -q
```

Die Tests laufen mit fiktiven Personen und Redetexten (`tests/erzeuge_beispieldaten.py`). Geprüft werden unter anderem: Präsidium und Zwischenfragen werden nicht der Rede zugerechnet, Stimmen werden zugeordnet, und erfundene KI-Zitate werden verworfen.

## Offene Punkte vor einer Veröffentlichung der vollen Version

- Lizenz- und Nutzungsbedingungen der DIP-API rechtlich prüfen lassen.
- Schwellenwert `ABGLEICH_MIN` und Themenbegriffe am echten Bestand kalibrieren.
- Stichproben der KI-Antworten prüfen; Prompt in `fragen.py`.
- Ältere Wahlperioden (vor 2017 anderes XML-Format) brauchen einen zweiten Parser.
