// Erzeugt docs/data/karte.json aus den amtlichen Wahlkreisgrenzen. Nur bei einer neuen Wahlkreiseinteilung nötig.
// Quelle: https://www.bundeswahlleiterin.de/bundestagswahlen/2025/wahlkreiseinteilung/downloads.html (Shapefile VG250, geografische Koordinaten)
// Vorher mit mapshaper vereinfachen:
//   mapshaper <Datei>.shp encoding=utf8 -proj EPSG:25832 -simplify weighted 6% keep-shapes -clean -o wk.json format=geojson precision=1
//   mapshaper wk.json -dissolve LAND_NR -o land.json format=geojson precision=1
// Aufruf: node werkzeug/karte.mjs wk.json land.json
import { readFile, writeFile } from "node:fs/promises";
const [wk, land] = await Promise.all(process.argv.slice(2, 4).map(async f => JSON.parse(await readFile(f, "utf8"))));
const KUERZEL = {"01": "SH", "02": "HH", "03": "NI", "04": "HB", "05": "NW", "06": "HE", "07": "RP", "08": "BW", "09": "BY", 10: "SL", 11: "BE", 12: "BB", 13: "MV", 14: "SN", 15: "ST", 16: "TH"};
const ringe = g => g.type === "Polygon" ? g.coordinates : g.coordinates.flat();
const alle = wk.features.flatMap(f => ringe(f.geometry).flat()), x0 = alle.reduce((a, p) => Math.min(a, p[0]), Infinity), y1 = alle.reduce((a, p) => Math.max(a, p[1]), -Infinity);
const EINHEIT = 100; // eine Einheit im SVG sind 100 Meter
const punkt = p => [Math.round((p[0] - x0) / EINHEIT), Math.round((y1 - p[1]) / EINHEIT)];
let breite = 0, hoehe = 0;
function pfad(g) {
  const teile = [];
  for (const r of ringe(g)) {
    const q = r.map(punkt).filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
    if (q.length < 4) continue;
    for (const [x, y] of q) { breite = Math.max(breite, x); hoehe = Math.max(hoehe, y); }
    teile.push(`M${q[0].join(" ")}l${q.slice(1, -1).map((p, i) => `${p[0] - q[i][0]} ${p[1] - q[i][1]}`).join(" ").replace(/ -/g, "-")}z`);
  }
  return teile.join("");
}
// Platz für die Beschriftung: der Punkt im Inneren, der am weitesten vom Rand entfernt ist
function mitte(g) {
  const kanten = ringe(g).flatMap(r => r.map(punkt).map((p, i, a) => [p, a[(i + 1) % a.length]])), xs = kanten.map(k => k[0][0]), ys = kanten.map(k => k[0][1]);
  const abstand = (x, y) => {
    let innen = false, d = Infinity;
    for (const [[ax, ay], [bx, by]] of kanten) {
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) innen = !innen;
      const l = (bx - ax) ** 2 + (by - ay) ** 2, t = l ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l)) : 0;
      d = Math.min(d, Math.hypot(x - ax - t * (bx - ax), (y - ay - t * (by - ay)) * 1.6)); // Schrift ist breiter als hoch
    }
    return innen ? d : -d;
  };
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), N = 30;
  let best = [0, 0, -Infinity];
  for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) { const x = x0 + (x1 - x0) * i / N, y = y0 + (y1 - y0) * j / N, d = abstand(x, y); if (d > best[2]) best = [Math.round(x), Math.round(y), d]; }
  return best.slice(0, 2);
}
const wahlkreise = Object.fromEntries(wk.features.map(f => [f.properties.WKR_NR, pfad(f.geometry)])), laender = Object.fromEntries(land.features.map(f => [KUERZEL[f.properties.LAND_NR], pfad(f.geometry)]));
if (Object.keys(wahlkreise).length !== 299 || Object.values(wahlkreise).some(p => !p) || Object.keys(laender).length !== 16) throw new Error("Karte unvollständig");
await writeFile(new URL("../docs/data/karte.json", import.meta.url), JSON.stringify({breite, hoehe, wahlkreise, laender,
  mitten: {...Object.fromEntries(wk.features.map(f => [f.properties.WKR_NR, mitte(f.geometry)])), ...Object.fromEntries(land.features.map(f => [KUERZEL[f.properties.LAND_NR], mitte(f.geometry)]))}}));
