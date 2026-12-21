"""Kommandozeile: python -m redenradar <befehl>"""
import argparse

from . import config


def main():
    ap = argparse.ArgumentParser(prog="redenradar", description="Redenradar: Parlamentsreden im europäischen Vergleich")
    sub = ap.add_subparsers(dest="cmd", required=True)
    l = sub.add_parser("laden", help="Rohdaten herunterladen (nur Neues)")
    l.add_argument("laender", nargs="*", help="z. B. DE AT FR PL EU (Standard: alle aus REDENRADAR_LAENDER)")
    b = sub.add_parser("bauen", help="Datenbank aus den Rohdaten bauen")
    b.add_argument("--raw", default=None, help="Rohdaten-Ordner (Standard: data/raw)")
    sub.add_parser("vektoren", help="Vektoren berechnen und Themen zuordnen")
    sub.add_parser("themen", help="Themen neu zuordnen, etwa nach Änderung von themen.json")
    u = sub.add_parser("uebersetzen", help="Fremdsprachige Redestellen vorab ins Deutsche übersetzen (Claude-API)")
    u.add_argument("--land", default=None)
    u.add_argument("--limit", type=int, default=None)
    p = sub.add_parser("pruefen", help="Je Land eine kleine Stichprobe laden und lesen, um das Format zu prüfen")
    p.add_argument("laender", nargs="*")
    x = sub.add_parser("exportieren", help="Statische Demo für GitHub Pages erzeugen")
    x.add_argument("--ziel", default="docs")
    s = sub.add_parser("start", help="Web-Oberfläche starten")
    s.add_argument("--port", type=int, default=8000)
    s.add_argument("--host", default="127.0.0.1")
    a = sub.add_parser("alles", help="Laden, bauen, Vektoren berechnen, Themen zuordnen")
    a.add_argument("--ohne-laden", action="store_true")
    args = ap.parse_args()

    from . import db, embed, fetch
    if args.cmd == "laden":
        fetch.alles([x.upper() for x in args.laender] or None)
    elif args.cmd == "bauen":
        db.baue(raw=args.raw)
    elif args.cmd == "vektoren":
        con = db.verbinde()
        embed.baue(con)
        db.themen(con)
    elif args.cmd == "themen":
        db.themen(db.verbinde())
    elif args.cmd == "uebersetzen":
        from . import uebersetzen
        uebersetzen.alle(db.verbinde(), land=args.land, limit=args.limit)
    elif args.cmd == "pruefen":
        fetch.pruefen([x.upper() for x in args.laender] or None)
    elif args.cmd == "exportieren":
        from . import export
        export.exportiere(args.ziel)
    elif args.cmd == "alles":
        if not args.ohne_laden:
            fetch.alles()
        con = db.baue()
        embed.baue(con)
        db.themen(con)
    elif args.cmd == "start":
        import uvicorn
        print(f"Redenradar läuft auf http://{args.host}:{args.port}  (Daten: {config.DATA})")
        uvicorn.run("redenradar.api:app", host=args.host, port=args.port)


if __name__ == "__main__":
    main()
