// Sucht nach neuen Reden und Abstimmungen gemerkter Abgeordneter und schreibt daraus einen Nachrichtentext.
// Aufruf: node benachrichtigen.mjs <Ordner>. Verschickt selbst nichts.
// Im Ordner liegt merkliste.json: [{"id": "11002735", "themen": ["Rente", "Migration"]}]; ohne "themen" zählt jedes Thema.
// zustand.json merkt sich, was schon gemeldet wurde. Beim ersten Lauf wird nur dieser Stand angelegt, damit keine alten Reden gemeldet werden.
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
const {abstimmungen} = await hole("abstimmungsliste"), teile = [];
let anzahl = 0;
for (const {id, themen} of merkliste) {
  const passt = t => !themen?.length || t.some(x => themen.includes(x));
  const [p, reden, {voten}] = await Promise.all([hole(`profil/${id}`), hole(`reden/${id}`), hole(`abstimmungen/${id}`)]);
  const alt = zustand[id], bekannt = new Set(alt ? [...alt.reden, ...alt.abstimmungen] : []);
  zustand[id] = {reden: reden.map(r => r.id), abstimmungen: abstimmungen.filter(a => voten[a.id]).map(a => a.id)};
  if (!alt) continue;
  const neueReden = reden.filter(r => !bekannt.has(r.id) && passt(r.themen)), neueVoten = abstimmungen.filter(a => voten[a.id] && !bekannt.has(a.id) && passt([a.thema]));
  if (!neueReden.length && !neueVoten.length) continue;
  anzahl += neueReden.length + neueVoten.length;
  teile.push(`## ${p.vorname} ${p.nachname} (${p.aktuell.fraktion})`,
    ...neueReden.map(r => `- **Rede** am ${datum(r.datum)}${r.themen.length ? ` zu ${r.themen.join(", ")}` : ""}: ${r.top}\n  > ${r.anfang.slice(0, 200)} …`),
    ...neueVoten.map(a => `- **Abstimmung** am ${datum(a.datum)} (${a.thema}): ${a.sache || a.titel}. Votum: **${haltung(voten[a.id], a.richtung)}**`),
    `\n[Profil öffnen](${SEITE}#mdb/${id}/reden)\n`);
}
await writeFile(join(ordner, "zustand.json"), JSON.stringify(zustand));
await rm(join(ordner, "nachricht.md"), {force: true});
if (anzahl) await writeFile(join(ordner, "nachricht.md"), teile.join("\n"));
console.log(anzahl ? `${anzahl} Neuigkeiten` : "Nichts Neues");
