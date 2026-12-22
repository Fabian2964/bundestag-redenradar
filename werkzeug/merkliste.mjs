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
const [alle, t] = await Promise.all([hole("abgeordnete"), hole("themen")]);
const bekannt = new Set([...t[""].map(x => x.thema), ...Object.values(EINORDNUNG).map(e => e[0])]);
const ids = [...new Set(auswahl.abgeordnete)].filter(id => /^\d+$/.test(id) && alle.some(m => m.id === id)), themen = auswahl.themen.filter(x => bekannt.has(x));
if (themen.length < auswahl.themen.length || ids.length < new Set(auswahl.abgeordnete).size) throw new Error("Unbekannte Abgeordnete oder Themen in der Auswahl");
await writeFile(join(ordner, "merkliste.json"), JSON.stringify(ids.map(id => themen.length ? {id, themen} : {id}), null, 1) + "\n");
// Entfernte Abgeordnete vergessen, damit bei erneuter Auswahl keine alten Reden gemeldet werden
const zustand = JSON.parse(await readFile(join(ordner, "zustand.json"), "utf8"));
await writeFile(join(ordner, "zustand.json"), JSON.stringify(Object.fromEntries(Object.entries(zustand).filter(([id]) => ids.includes(id)))));
await writeFile(join(ordner, "antwort.md"), ids.length
  ? `Gespeichert: ${ids.length === 1 ? "1 Person" : `${ids.length} Abgeordnete`}, ${themen.length ? `Themen: ${themen.join(", ")}` : "alle Themen"}. Ab jetzt kommt bei neuen Reden und Abstimmungen eine Nachricht. So sieht sie aus, hier mit der jeweils letzten passenden Rede und Abstimmung:\n\n`
  : "Gespeichert: Es ist niemand mehr ausgewählt, es kommen keine Nachrichten mehr.\n");
