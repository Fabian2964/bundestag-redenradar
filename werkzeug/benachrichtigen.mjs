// Sucht nach neuen Reden und Abstimmungen gemerkter Abgeordneter und Wahlkreise und schreibt daraus einen Nachrichtentext.
// Aufruf: node benachrichtigen.mjs <Ordner>. Verschickt selbst nichts.
// Im Ordner liegt merkliste.json: [{"id": "11002735", "themen": ["Rente", "Migration"]}]; ohne "themen" zählt jedes Thema.
// {"wahlkreis": "92"} steht für die dort direkt gewählte Person. Sie wird bei jedem Lauf neu bestimmt, ein Wechsel wird gemeldet.
// zustand.json merkt sich, was schon gemeldet wurde. Beim ersten Lauf wird nur dieser Stand angelegt, damit keine alten Reden gemeldet werden.
// Mit BEISPIEL=1 entsteht zusätzlich beispiel.md mit der jeweils letzten passenden Rede und Abstimmung.
// Die Merkliste verrät politische Interessen und gehört deshalb in ein privates Repository, nicht hierher.
import { readFile, writeFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
const SEITE = process.env.REDENRADAR_SEITE || "https://fabian2964.github.io/bundestag-redenradar/", ordner = process.argv[2] || ".";
const hole = async p => { const r = await fetch(`${SEITE}data/${p}.json`); if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); return r.json(); };
const lies = async (p, sonst) => existsSync(join(ordner, p)) ? JSON.parse(await readFile(join(ordner, p), "utf8")) : sonst;
const datum = d => d.split("-").reverse().map(Number).join(".");
const TEXT = {"nicht abgegeben": "nicht abgestimmt", "mutterschutz": "nicht abgestimmt (Mutterschutz)", "enthalten": "enthalten"};
const haltung = (v, r) => TEXT[v] || (r ? ((v === "ja") === (r === 1) ? "dafür" : "dagegen") : `mit ${v === "ja" ? "Ja" : "Nein"} gestimmt`);

const merkliste = await lies("merkliste.json", []), zustand = await lies("zustand.json", {});
const {abstimmungen} = await hole("abstimmungsliste"), teile = [], beispiele = [];
const abschnitt = (id, p, kreise, reden, liste, voten) => [`## ${p.vorname} ${p.nachname} (${p.aktuell.fraktion})${kreise.length ? `, Wahlkreis ${kreise.join(", ")}` : ""}`,
  ...reden.map(r => `- **Rede** am ${datum(r.datum)}${r.themen.length ? ` zu ${r.themen.join(", ")}` : ""}: ${r.top}\n  > ${r.anfang.slice(0, 200)} …`),
  ...liste.map(a => `- **Abstimmung** am ${datum(a.datum)} (${a.thema}): ${a.sache || a.titel}. Votum: **${haltung(voten[a.id], a.richtung)}**`),
  ...(reden.length + liste.length ? [] : ["- Noch keine passende Rede oder Abstimmung"]),
  `\n[Profil öffnen](${SEITE}#mdb/${id}/reden)\n`];
// GitHub nimmt höchstens 65.536 Zeichen an
const gekuerzt = (zeilen, max = 40000) => {
  let n = 0; const passt = zeilen.filter(z => (n += z.length + 1) <= max);
  return passt.join("\n") + (passt.length < zeilen.length ? `\n\nDie Nachricht war zu lang und ist gekürzt. Alles Weitere steht im [Redenradar](${SEITE}).\n` : "");
};
// Nachträglich ergänzte oder umnummerierte alte Einträge sind keine Neuigkeit
const grenze = new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10);
const neueste = l => l.reduce((a, b) => !a || b.datum > a.datum ? b : a, null);
let anzahl = 0;
// Einzeln und über Wahlkreise gemerkte Abgeordnete zusammenführen, damit niemand doppelt gemeldet wird
const personen = new Map(), merke = (id, themen, kreis) => {
  const e = personen.get(id) || {filter: [], kreise: []};
  e.filter.push(themen || []); if (kreis) e.kreise.push(kreis);
  personen.set(id, e);
};
for (const {id, themen} of merkliste.filter(e => e.id)) merke(id, themen);
const kreise = merkliste.filter(e => e.wahlkreis);
if (kreise.length) {
  const [alle, namen] = await Promise.all([hole("abgeordnete"), hole("wahlkreise")]);
  for (const {wahlkreis, themen} of kreise) {
    const direkt = alle.filter(m => !m.ende && String(m.wkr_nummer) === String(wahlkreis)), name = namen[wahlkreis] || wahlkreis, k = `wahlkreis-${wahlkreis}`, alt = zustand[k], neu = direkt.map(m => m.id).sort();
    const wer = direkt.map(m => `${m.vorname} ${m.nachname} (${m.fraktion})`).join(", ") || "derzeit niemand";
    for (const id of neu) merke(id, themen, name);
    if (alt && alt.join() !== neu.join()) { anzahl++; teile.push(`## Wahlkreis ${name}\n- Direkt gewählt ist jetzt: **${wer}**\n`); }
    if (process.env.BEISPIEL && !neu.length) beispiele.push(`## Wahlkreis ${name}\n- Hier ist derzeit niemand direkt gewählt. Es kommen erst Nachrichten, wenn sich das ändert.\n`);
    zustand[k] = neu;
  }
}
for (const [id, {filter, kreise}] of personen) {
  const passt = t => filter.some(f => !f.length || t.some(x => f.includes(x)));
  const [p, reden, {voten}] = await Promise.all([hole(`profil/${id}`), hole(`reden/${id}`), hole(`abstimmungen/${id}`)]);
  const alt = zustand[id], bekannt = new Set(alt ? [...alt.reden, ...alt.abstimmungen] : []);
  zustand[id] = {reden: reden.map(r => r.id), abstimmungen: abstimmungen.filter(a => voten[a.id]).map(a => a.id)};
  if (process.env.BEISPIEL) beispiele.push(...abschnitt(id, p, kreise, [neueste(reden.filter(r => passt(r.themen)))].filter(Boolean),
    [neueste(abstimmungen.filter(a => voten[a.id] && passt([a.thema])))].filter(Boolean), voten));
  if (!alt) continue;
  const neueReden = reden.filter(r => r.datum >= grenze && !bekannt.has(r.id) && passt(r.themen)), neueVoten = abstimmungen.filter(a => a.datum >= grenze && voten[a.id] && !bekannt.has(a.id) && passt([a.thema]));
  if (!neueReden.length && !neueVoten.length) continue;
  anzahl += neueReden.length + neueVoten.length;
  teile.push(...abschnitt(id, p, kreise, neueReden, neueVoten, voten));
}
await writeFile(join(ordner, "zustand.json"), JSON.stringify(zustand));
await rm(join(ordner, "nachricht.md"), {force: true});
if (beispiele.length) await writeFile(join(ordner, "beispiel.md"), gekuerzt(beispiele, 20000));
if (anzahl) await writeFile(join(ordner, "nachricht.md"), gekuerzt(teile));
console.log(anzahl ? `${anzahl} Neuigkeiten` : "Nichts Neues");
