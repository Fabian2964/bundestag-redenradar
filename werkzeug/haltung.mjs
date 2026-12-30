// Erzeugt docs/data/haltung.json für „Wie hätten Sie gestimmt?“: welche Abstimmungen sich als Frage eignen
// und wie die Fraktionen in der Sache gestimmt haben. Läuft nach bauen.mjs.
import { readFile, writeFile } from "node:fs/promises";
const D = new URL("../docs/data/", import.meta.url), lies = async n => JSON.parse(await readFile(new URL(n, D), "utf8"));

// Kurzfassung quer durch die Themen. Gemischt nach Urheber: Koalition 4, Grüne 3, Linke 2, AfD 2, fraktionsübergreifend 1.
export const KERN = ["6600", "6843", "6359", "6280", "6605", "6311", "6422", "6249", "6719", "6820", "6598", "6391"];
// Nicht als Frage geeignet:
export const OHNE = new Set([
  "6783", "6782", "6351", "6346", "6251", "6250",                 // ganze Haushalte: keine einzelne Sachfrage
  "6319", "6318", "6285", "6284", "6148", "6147", "6146", "6575", // Einsätze, über die später erneut abgestimmt wurde oder die auslaufen
  "6826", "6845", "6773", "6324", "6326",                         // fast gleich mit einer anderen Frage
  "6841", "6756", "6357", "6356", "6355", "6451", "6496",         // mehrere Fragen in einer
  "6822", "6824", "6656", "6651", "6727", "6715", "6371",         // ohne Hintergrundwissen kaum zu beantworten
  "6495", "6682", "6329",                                         // befristet und vorbei
]);

const {abstimmungen} = await lies("abstimmungsliste.json"), personen = await lies("abgeordnete.json");
const voten = await Promise.all(personen.map(async p => ({f: p.fraktion, v: (await lies(`abstimmungen/${p.id}.json`)).voten})));
const fraktionen = {}, fragen = [];
for (const a of abstimmungen) {
  if (!a.richtung) continue; // noch nicht eingeordnet: keine Deutung, keine Frage
  const z = fraktionen[a.id] = {};
  for (const {f, v} of voten) {
    if (f === "fraktionslos") continue;
    const i = v[a.id] === "enthalten" ? 2 : v[a.id] === "ja" || v[a.id] === "nein" ? ((v[a.id] === "ja") === (a.richtung === 1) ? 0 : 1) : -1;
    if (i >= 0) (z[f] ??= [0, 0, 0])[i]++;
  }
  if (!OHNE.has(a.id)) fragen.push(a.id);
}
const fehlt = KERN.filter(id => !fragen.includes(id));
if (fehlt.length) throw new Error(`Kernfragen fehlen in den Daten: ${fehlt}`);
await writeFile(new URL("haltung.json", D), JSON.stringify({kern: KERN, fragen, fraktionen}));
console.log(`haltung.json: ${fragen.length} Fragen, davon ${KERN.length} in der Kurzfassung`);
