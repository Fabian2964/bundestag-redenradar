"""Zentrale Einstellungen. Alles lässt sich über Umgebungsvariablen oder eine .env-Datei überschreiben."""
import os
from pathlib import Path


def _lade_env(pfad: Path) -> None:
    """Minimaler .env-Leser, damit keine Zusatzbibliothek nötig ist."""
    if not pfad.exists():
        return
    for zeile in pfad.read_text(encoding="utf-8").splitlines():
        zeile = zeile.strip()
        if not zeile or zeile.startswith("#") or "=" not in zeile:
            continue
        k, v = zeile.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


PROJEKT = Path(__file__).resolve().parent.parent
_lade_env(PROJEKT / ".env")

DATA = Path(os.environ.get("REDENRADAR_DATA", PROJEKT / "data"))
RAW = DATA / "raw"
DB_PFAD = DATA / "redenradar.sqlite"
VEKTOREN = DATA / "vektoren.npy"
VEKTOR_IDS = DATA / "vektor_ids.npy"
THEMEN_DATEI = Path(os.environ.get("REDENRADAR_THEMEN", PROJEKT / "themen.json"))

PARTEIFAMILIEN = Path(os.environ.get("REDENRADAR_FAMILIEN", PROJEKT / "parteifamilien.json"))

# Zeitraum Bundestag: 20. Wahlperiode (ab Oktober 2021) und die laufende 21. Wahlperiode
WAHLPERIODEN = [int(x) for x in os.environ.get("REDENRADAR_WP", "20,21").split(",")]
# Parlamente: DE Bundestag, AT Nationalrat, FR Assemblée nationale, PL Sejm, EU Europäisches Parlament
LAENDER = [x.strip().upper() for x in os.environ.get("REDENRADAR_LAENDER", "DE,AT,FR,PL,EU").split(",") if x.strip()]

# Quellen
DIP_API = "https://search.dip.bundestag.de/api/v1"
DIP_API_KEY = os.environ.get("DIP_API_KEY", "")
STAMMDATEN_URL = os.environ.get(
    "STAMMDATEN_URL", "https://www.bundestag.de/resource/blob/472878/MdB-Stammdaten.zip")
ABGEORDNETENWATCH_API = "https://www.abgeordnetenwatch.de/api/v2"

# Vektorsuche: "st" = lokales Sentence-Transformers-Modell, "hash" = leichter Ersatz für Tests
EMBED_BACKEND = os.environ.get("EMBED_BACKEND", "st")
EMBED_MODEL = os.environ.get("EMBED_MODEL", "intfloat/multilingual-e5-base")

# Abgleich Rede/Abstimmung: Redestellen unter dieser Ähnlichkeit gelten als "nicht passend".
# e5-Modelle liefern für fremde Themen etwa 0,75, für passende über 0,8. Am echten Bestand nachjustieren.
ABGLEICH_MIN = float(os.environ.get("ABGLEICH_MIN", "0.80" if EMBED_BACKEND == "st" else "0.6"))

# Themen: "ki" ordnet mehrsprachig über Vektoren zu, "begriffe" über die Begriffslisten in themen.json
THEMEN_MODUS = os.environ.get("THEMEN_MODUS", "ki" if EMBED_BACKEND == "st" else "begriffe")
THEMEN_MIN = float(os.environ.get("THEMEN_MIN", "0.82"))  # Mindest-Ähnlichkeit Rede/Thema, am Bestand kalibrieren
THEMEN_MAX = int(os.environ.get("THEMEN_MAX", "3"))       # höchstens so viele Themen je Rede

# KI-Fragefunktion
ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY", "")
CLAUDE_MODEL = os.environ.get("CLAUDE_MODEL", "claude-sonnet-5-5")

USER_AGENT = "Redenradar/0.1 (Datenjournalismus-Prototyp)"
