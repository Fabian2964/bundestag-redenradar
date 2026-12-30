// Fasst Reden mit Claude Haiku in Stichpunkten zusammen und schreibt sie nach docs/data/kurz/<Person>.json: {"<Rede>": ["…", "…"]}.
// Aufruf: node werkzeug/zusammenfassen.mjs probe   20 Beispiele, schreibt nur einen Bericht
//         node werkzeug/zusammenfassen.mjs neue    fehlende Reden, höchstens 1500 (Lauf nach der Aktualisierung)
//         node werkzeug/zusammenfassen.mjs alle    fehlende Reden ohne Obergrenze, auch bisher verworfene (von Hand)
// Der Schlüssel steht in ANTHROPIC_API_KEY. Stapelaufträge kosten die Hälfte und werden bei einem Abbruch beim nächsten Lauf wieder aufgenommen.
import { readFile, writeFile, readdir, mkdir, appendFile } from "node:fs/promises";
import Anthropic from "@anthropic-ai/sdk";
const DATEN = new URL("../docs/data/", import.meta.url), KURZ = new URL("kurz/", DATEN), art = process.argv[2] || "probe";
const MODELL = "claude-haiku-5-5", KENNUNG = "rr1-", AB_WOERTERN = 150, HOECHSTENS = 1500;
const lies = async (p, sonst) => { try { return JSON.parse(await readFile(new URL(p, DATEN), "utf8")); } catch (e) { if (sonst !== undefined && e.code === "ENOENT") return sonst; throw e; } };
const claude = new Anthropic({maxRetries: 5});

const AUFTRAG = `Du fasst Reden aus dem Deutschen Bundestag für eine öffentliche, parteipolitisch neutrale Webseite zusammen.

Schreibe zwei bis vier Stichpunkte auf Deutsch, je ein vollständiger Satz mit höchstens 25 Wörtern. Der erste Stichpunkt nennt das Hauptanliegen oder die zentrale Forderung, die weiteren die wichtigsten Argumente oder konkreten Vorschläge.

- Gib nur wieder, was in der Rede steht. Ergänze kein Hintergrundwissen und keine Bewertung. Übernimm Zahlen, Namen und Verneinungen genau. Ordne jeden Vorwurf nur denen zu, an die er in der Rede geht, und spitze ihn nicht zu.
- Mach kenntlich, dass es Aussagen der Rednerin oder des Redners sind: „Fordert …“, „Kritisiert, dass … sei“, „Wirft der AfD vor, …“. Das erste Verb steht im Indikativ, Behauptungen und Vorwürfe danach im Konjunktiv, nie als Tatsache.
- Verwende weder den Namen noch „die Rednerin“ oder „der Redner“, auch nicht „laut Rednerin“, und kein „er“ oder „sie“ für die redende Person.
- Sagt jemand ausdrücklich, dass die eigene Fraktion zustimmt oder ablehnt, gehört das in die Zusammenfassung. Ist es nur zu vermuten, lass es weg.
- Lass Begrüßung, Dank und Zwischenrufe weg. Ironie gibst du dem Sinn nach wieder.
- Ist die Rede inhaltlich sehr dünn, reicht ein Stichpunkt.`;
const FORM = {type: "json_schema", schema: {type: "object", properties: {punkte: {type: "array", items: {type: "string"}}}, required: ["punkte"], additionalProperties: false}};
// Zusatz für den zweiten Versuch, nachdem eine Antwort verworfen wurde
const NOCHMAL = `

Ein früherer Versuch wurde verworfen. Beachte deshalb besonders: Jeder Stichpunkt beginnt direkt mit einem Verb wie „Fordert“ oder „Kritisiert“, nie mit „Sie“, „Er“, „Die Rednerin“ oder „Der Redner“. Das Wort „Redner“ kommt in keiner Form vor. Nenne nur Zahlen und Jahreszahlen, die genau so in der Rede stehen, rechne nichts um und ergänze keine Jahre.`;
const anfrage = (r, effort = "low", nochmal = false) => ({model: MODELL, max_tokens: 4000, system: AUFTRAG + (nochmal ? NOCHMAL : ""), output_config: {effort, format: FORM},
  messages: [{role: "user", content: `Debatte: ${r.top}\nDatum: ${r.datum}\nFraktion: ${r.fraktion}\n\n<rede>\n${r.text}\n</rede>`}]});

// Liefert die Stichpunkte oder den Grund, warum die Antwort nicht taugt
const ziffern = t => (t.match(/\d+(?:[.,]\d+)*/g) || []);
function auswerten(nachricht, r) {
  if (nachricht.stop_reason !== "end_turn") return {grund: nachricht.stop_reason};
  let punkte;
  try { punkte = JSON.parse(nachricht.content.find(b => b.type === "text").text).punkte.map(p => p.trim().replace(/^[-•]\s*/, "")).filter(Boolean); } catch { return {grund: "kein gültiges JSON"}; }
  if (!punkte.length || punkte.length > 5 || punkte.some(p => p.length > 400)) return {grund: "falsche Länge", punkte};
  if (punkte.some(p => /\bRedner(in)?\b|^(Sie|Er) /.test(p))) return {grund: "spricht über die Person", punkte}; // Das Geschlecht wäre geraten
  const quelle = `${r.text} ${r.top} ${r.datum}`, bekannt = new Set([...ziffern(quelle), ...(quelle.match(/\d+/g) || [])]), fremd = punkte.flatMap(ziffern).filter(z => !bekannt.has(z));
  return fremd.length ? {grund: `Zahl nicht in der Rede: ${fremd.join(", ")}`, punkte} : {punkte};
}
const kosten = (u, stapel) => (u.ein * .1 + u.aus * .5) / 1e6 / (stapel ? 2 : 1);

const personen = new Map((await lies("abgeordnete.json")).map(m => [m.id, m])), fehlend = [], kurz = new Map();
for (const datei of await readdir(new URL("reden/", DATEN))) {
  const id = datei.slice(0, -5), liste = await lies(`reden/${datei}`), texte = await lies(`rede/${datei}`);
  kurz.set(id, await lies(`kurz/${datei}`, {}));
  for (const r of liste) if (r.woerter >= AB_WOERTERN && (art === "alle" ? !kurz.get(id)[r.id]?.length : !kurz.get(id)[r.id])) fehlend.push({...r, person: id, name: `${personen.get(id).vorname} ${personen.get(id).nachname}`, fraktion: personen.get(id).fraktion, text: texte[r.id], leer: !!kurz.get(id)[r.id]});
}
fehlend.sort((a, b) => b.datum.localeCompare(a.datum) || a.id.localeCompare(b.id));
console.log(`${fehlend.length} Reden ohne Zusammenfassung`);

if (art === "probe") {
  // Gleichmäßig über Fraktionen und Zeit verteilt
  const gruppen = ["CDU/CSU", "SPD", "Grüne", "Linke", "AfD"].map(f => fehlend.filter(r => r.fraktion === f)), wahl = gruppen.flatMap(g => [0.02, 0.3, 0.6, 0.9].map(a => g[Math.floor(a * g.length)]));
  let bericht = "";
  for (const effort of ["low"]) {
    const summe = {ein: 0, aus: 0};
    const antworten = await Promise.all(wahl.map(r => claude.messages.create(anfrage(r, effort))));
    bericht += `\n# Aufwand ${effort}\n`;
    antworten.forEach((n, i) => {
      const r = wahl[i], {punkte, grund} = auswerten(n, r); summe.ein += n.usage.input_tokens; summe.aus += n.usage.output_tokens;
      bericht += `\n## ${r.name} (${r.fraktion}), ${r.datum}, ${r.woerter} Wörter, ${r.person}/${r.id}\n${r.link}\n${r.top}\n${(punkte || []).map(p => `- ${p}`).join("\n")}${grund ? `\n**Verworfen: ${grund}**` : ""}\n`;
    });
    bericht += `\nVerbrauch: ${summe.ein} Token hinein, ${summe.aus} heraus. Hochgerechnet auf ${fehlend.length} Reden als Stapel: ${(kosten(summe, true) / wahl.length * fehlend.length).toFixed(2)} Dollar\n`;
  }
  console.log(bericht);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, bericht);
  process.exit(0);
}

const offen = new Map(fehlend.slice(0, art === "alle" ? Infinity : HOECHSTENS).map(r => [r.id, r])), summe = {ein: 0, aus: 0}, gruende = {};
let fertig = 0;
const warte = ms => new Promise(f => setTimeout(f, ms));
async function einsammeln(stapel) {
  while (stapel.processing_status !== "ended") { await warte(30000); stapel = await claude.messages.batches.retrieve(stapel.id); }
  for await (const e of await claude.messages.batches.results(stapel.id)) {
    const r = e.custom_id.startsWith(KENNUNG) && offen.get(e.custom_id.slice(KENNUNG.length));
    if (!r) continue;
    if (e.result.type !== "succeeded") { gruende[e.result.type] = (gruende[e.result.type] || 0) + 1; if (e.result.type === "errored") console.log(JSON.stringify(e.result.error).slice(0, 300)); continue; }
    summe.ein += e.result.message.usage.input_tokens; summe.aus += e.result.message.usage.output_tokens;
    const {punkte, grund} = auswerten(e.result.message, r);
    if (grund) { const g = grund.split(":")[0]; gruende[g] = (gruende[g] || 0) + 1; r.versuche = (r.versuche || 0) + 1; r.grund = grund; continue; }
    kurz.get(r.person)[r.id] = punkte; offen.delete(r.id); fertig++;
  }
}
// Zuerst Aufträge abholen, die ein früherer Lauf nicht mehr einsammeln konnte. Sie sind schon bezahlt.
if (offen.size) for await (const s of claude.messages.batches.list({limit: 20})) {
  if (Date.now() - new Date(s.created_at) > 8 * 864e5) break; // länger als der Abstand zwischen zwei Läufen
  if (s.processing_status !== "canceling" && offen.size) await einsammeln(s);
}
for (let runde = 1; runde <= 2 && offen.size; runde++) {
  const stapel = await claude.messages.batches.create({requests: [...offen.values()].map(r => ({custom_id: KENNUNG + r.id, params: runde === 1 && !r.leer ? anfrage(r) : anfrage(r, "medium", true)}))});
  console.log(`Runde ${runde}: Auftrag ${stapel.id} mit ${offen.size} Reden`);
  await einsammeln(stapel);
}
// Was zweimal nicht brauchbar war, bleibt leer und wird nicht bei jedem Lauf neu bezahlt
for (const r of offen.values()) if (r.versuche >= 2) { kurz.get(r.person)[r.id] = []; console.log(`Ohne Zusammenfassung: ${r.id} (${r.grund})`); }
await mkdir(KURZ, {recursive: true});
for (const [id, d] of kurz) if (Object.keys(d).length) await writeFile(new URL(`${id}.json`, KURZ), JSON.stringify(d));
console.log(`${fertig} neu zusammengefasst, ${summe.ein} Token hinein, ${summe.aus} heraus, etwa ${kosten(summe, true).toFixed(2)} Dollar. Verworfen: ${JSON.stringify(gruende)}`);
if (offen.size > 50 && !fertig) process.exit(1);
