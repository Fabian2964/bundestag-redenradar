// Übernimmt eine auf der Seite getroffene Auswahl (#emails) aus dem Text eines GitHub-Issues in merkliste.json.
// Aufruf: node merkliste.mjs <Ordner> <Ereignisdatei>. Nur Nummern und bekannte Themen werden übernommen.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { EINORDNUNG } from "./einordnung.mjs";
const [ordner, ereignis] = process.argv.slice(2), SEITE = process.env.REDENRADAR_SEITE || "https://fabian2964.github.io/bundestag-redenradar/";
const hole = async p => { const r = await fetch(`${SEITE}data/${p}.json`); if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); return r.json(); };
const text = JSON.parse(await readFile(ereignis, "utf8")).issue.body || "";
const auswahl = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] || "null");
if (!Array.isArray(auswahl?.abgeordnete) || !Array.isArray(auswahl.themen)) throw new Error("Keine Auswahl gefunden");
const [alle, t, namen] = await Promise.all([hole("abgeordnete"), hole("themen"), hole("wahlkreise")]);
const bekannt = new Set([...t[""].map(x => x.thema), ...Object.values(EINORDNUNG).map(e => e[0])]);
const ids = [...new Set(auswahl.abgeordnete)].filter(id => /^\d+$/.test(id) && alle.some(m => m.id === id)), themen = auswahl.themen.filter(x => bekannt.has(x));
const gewaehlt = [...new Set((auswahl.wahlkreise || []).map(String))], kreise = gewaehlt.filter(n => Object.hasOwn(namen, n));
if (themen.length < auswahl.themen.length || ids.length < new Set(auswahl.abgeordnete).size || kreise.length < gewaehlt.length) throw new Error("Unbekannte Abgeordnete, Wahlkreise oder Themen in der Auswahl");
await writeFile(join(ordner, "merkliste.json"), JSON.stringify([...ids.map(id => ({id})), ...kreise.map(wahlkreis => ({wahlkreis}))].map(e => themen.length ? {...e, themen} : e), null, 1) + "\n");
const beobachtet = new Set([...ids, ...alle.filter(m => !m.ende && kreise.includes(String(m.wkr_nummer))).map(m => m.id), ...kreise.map(n => `wahlkreis-${n}`)]);
// Entfernte Abgeordnete und Wahlkreise vergessen, damit bei erneuter Auswahl keine alten Reden gemeldet werden
const zustand = JSON.parse(await readFile(join(ordner, "zustand.json"), "utf8"));
await writeFile(join(ordner, "zustand.json"), JSON.stringify(Object.fromEntries(Object.entries(zustand).filter(([id]) => beobachtet.has(id)))));
await writeFile(join(ordner, "antwort.md"), ids.length + kreise.length
  ? `Gespeichert: ${[ids.length && (ids.length === 1 ? "1 Person" : `${ids.length} Abgeordnete`), kreise.length && (kreise.length === 1 ? "1 Wahlkreis" : `${kreise.length} Wahlkreise`)].filter(Boolean).join(" und ")}, ${themen.length ? `Themen: ${themen.join(", ")}` : "alle Themen"}. Ab jetzt kommt bei neuen Reden und Abstimmungen eine Nachricht. So sieht sie aus, hier mit der jeweils letzten passenden Rede und Abstimmung:\n\n`
  : "Gespeichert: Es ist nichts mehr ausgewählt, es kommen keine Nachrichten mehr.\n");
