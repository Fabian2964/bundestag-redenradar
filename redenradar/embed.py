"""Schritt 3: Vektoren für alle Redeabschnitte berechnen (Bedeutungssuche).

Standard ist ein lokales Open-Source-Modell (multilingual-e5), das kostenlos auf dem eigenen Rechner läuft.
Das Backend "hash" ist ein einfacher Ersatz ohne Modell, nur für Tests und Demos.
"""
import hashlib
import re

import numpy as np

from . import config

_modell = None


def _st():
    global _modell
    if _modell is None:
        try:
            from sentence_transformers import SentenceTransformer
        except ImportError as e:
            raise SystemExit("sentence-transformers fehlt: pip install -r requirements-ml.txt") from e
        _modell = SentenceTransformer(config.EMBED_MODEL)
    return _modell


def _hash_vec(texte, dim=512):
    out = np.zeros((len(texte), dim), dtype=np.float32)
    for i, t in enumerate(texte):
        for w in re.findall(r"\w{3,}", t.lower()):
            h = int(hashlib.md5(w[:8].encode()).hexdigest(), 16)
            out[i, h % dim] += 1 if (h >> 20) & 1 else -1
    n = np.linalg.norm(out, axis=1, keepdims=True)
    return out / np.where(n == 0, 1, n)


def kodiere(texte, art="passage", batch=64):
    """art = "passage" für Redeabschnitte, "query" für Suchanfragen (e5-Modelle brauchen das Präfix)."""
    if config.EMBED_BACKEND == "hash":
        return _hash_vec(texte)
    m = _st()
    praefix = f"{art}: " if "e5" in config.EMBED_MODEL else ""
    v = m.encode([praefix + t for t in texte], batch_size=batch, normalize_embeddings=True,
                 show_progress_bar=len(texte) > 500)
    return np.asarray(v, dtype=np.float32)


def baue(con):
    """Berechnet Vektoren für alle Abschnitte und speichert sie neben der Datenbank."""
    zeilen = con.execute("SELECT id, text FROM abschnitt ORDER BY id").fetchall()
    ids = np.array([z["id"] for z in zeilen], dtype=np.int64)
    vek = kodiere([z["text"] for z in zeilen]) if zeilen else np.zeros((0, 1), np.float32)
    config.VEKTOREN.parent.mkdir(parents=True, exist_ok=True)
    np.save(config.VEKTOREN, vek.astype(np.float16))
    np.save(config.VEKTOR_IDS, ids)
    print(f"Vektoren: {len(ids)} Abschnitte, {vek.shape[1]} Dimensionen")


class Index:
    """Hält alle Vektoren im Speicher; bei einigen hunderttausend Abschnitten reicht das völlig."""

    def __init__(self):
        if config.VEKTOREN.exists():
            self.v = np.load(config.VEKTOREN).astype(np.float32)
            self.ids = np.load(config.VEKTOR_IDS)
        else:
            self.v, self.ids = np.zeros((0, 1), np.float32), np.zeros(0, np.int64)
        self.pos = {int(i): n for n, i in enumerate(self.ids)}

    def suche(self, qvek, k=50, erlaubt=None):
        if not len(self.ids):
            return []
        if erlaubt is not None:
            idx = np.array([self.pos[i] for i in erlaubt if i in self.pos], dtype=np.int64)
            if not len(idx):
                return []
            sc = self.v[idx] @ qvek
            top = np.argsort(-sc)[:k]
            return [(int(self.ids[idx[t]]), float(sc[t])) for t in top]
        sc = self.v @ qvek
        top = np.argpartition(-sc, min(k, len(sc) - 1))[:k]
        top = top[np.argsort(-sc[top])]
        return [(int(self.ids[t]), float(sc[t])) for t in top]
