"""Kommandozeile: python -m redenradar <befehl>"""
import argparse

from . import config


def main():
    ap = argparse.ArgumentParser(prog="redenradar", description="Bundestags-Redenradar")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("laden", help="Rohdaten herunterladen (Stammdaten, Protokolle, Abstimmungen)")
    b = sub.add_parser("bauen", help="Datenbank aus den Rohdaten bauen")
    b.add_argument("--raw", default=None, help="Rohdaten-Ordner (Standard: data/raw)")
    sub.add_parser("vektoren", help="Vektoren für die Bedeutungssuche berechnen")
    sub.add_parser("themen", help="Themen nach Änderung von themen.json neu zuordnen")
    s = sub.add_parser("start", help="Web-Oberfläche starten")
    s.add_argument("--port", type=int, default=8000)
    s.add_argument("--host", default="127.0.0.1")
    x = sub.add_parser("exportieren", help="Statische Demo für GitHub Pages erzeugen")
    x.add_argument("--ziel", default="docs")
    a = sub.add_parser("alles", help="Laden, bauen, Vektoren berechnen")
    a.add_argument("--ohne-laden", action="store_true")
    args = ap.parse_args()

    from . import db, embed, fetch
    if args.cmd == "laden":
        fetch.alles()
    elif args.cmd == "bauen":
        db.baue(raw=args.raw)
    elif args.cmd == "vektoren":
        embed.baue(db.verbinde())
    elif args.cmd == "themen":
        db.themen(db.verbinde())
    elif args.cmd == "exportieren":
        from . import export
        export.exportiere(args.ziel)
    elif args.cmd == "alles":
        if not args.ohne_laden:
            fetch.alles()
        embed.baue(db.baue())
    elif args.cmd == "start":
        import uvicorn
        print(f"Redenradar läuft auf http://{args.host}:{args.port}  (Daten: {config.DATA})")
        uvicorn.run("redenradar.api:app", host=args.host, port=args.port)


if __name__ == "__main__":
    main()
