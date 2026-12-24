// Vergleicht die neu gebauten Daten mit der zuletzt veröffentlichten Fassung und bricht ab, wenn etwas nicht stimmen kann.
// Aufruf: node werkzeug/pruefen.mjs (nach bauen.mjs und vektoren.mjs)
import { readFile, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
const DOCS = new URL("../docs/", import.meta.url), lies = async p => JSON.parse(await readFile(new URL(p, DOCS), "utf8"));
const neu = await lies("data/stand.json"), alt = JSON.parse(execFileSync("git", ["show", "HEAD:docs/data/stand.json"], {cwd: new URL("..", import.meta.url), encoding: "utf8"}));
const mdb = await lies("data/abgeordnete.json"), liste = await lies("data/abstimmungsliste.json"), info = await lies("vektoren/info.json"), reden = await lies("data/suche/reden.json");
const aktiv = mdb.filter(m => !m.ende), wkr = aktiv.map(m => m.wkr_nummer).filter(Boolean), fehler = [];
const altListe = JSON.parse(execFileSync("git", ["show", "HEAD:docs/data/abstimmungsliste.json"], {cwd: new URL("..", import.meta.url), encoding: "utf8", maxBuffer: 1 << 26}));
const muss = (ok, text) => { if (!ok) fehler.push(text); };
muss(neu.reden >= alt.reden - 20, `Reden gingen von ${alt.reden} auf ${neu.reden} zurück`);
muss(neu.sitzungen >= alt.sitzungen, `Sitzungen gingen von ${alt.sitzungen} auf ${neu.sitzungen} zurück`);
muss(neu.abstimmungen >= alt.abstimmungen, `Abstimmungen gingen von ${alt.abstimmungen} auf ${neu.abstimmungen} zurück`);
const nummern = new Set(liste.abstimmungen.map(a => a.id)), weg = altListe.abstimmungen.filter(a => !nummern.has(a.id));
muss(!weg.length, `Abstimmungen fehlen oder haben eine neue Nummer: ${weg.map(a => a.id).join(", ")}`);
muss(nummern.size === liste.abstimmungen.length, "Eine Abstimmung kommt doppelt vor");
muss(neu.bis >= alt.bis, `Letzte Rede ist älter als vorher: ${neu.bis}`);
muss(aktiv.length >= 615 && aktiv.length <= 632, `${aktiv.length} aktive Abgeordnete`);
muss(new Set(wkr).size === wkr.length, "Ein Wahlkreis hat zwei direkt Gewählte");
muss(liste.abstimmungen.every(a => Object.values(a.gesamt).reduce((x, y) => x + y, 0) >= 600), "Bei einer Abstimmung fehlen Stimmen");
const juengste = liste.abstimmungen[0].id, ohneStimme = [];
for (const m of aktiv) if (!(await lies(`data/abstimmungen/${m.id}.json`)).voten[juengste]) ohneStimme.push(m.nachname);
muss(ohneStimme.length <= 10, `Namen lassen sich nicht zuordnen: ${ohneStimme.slice(0, 20).join(", ")}`);
muss(info.anzahl.length === reden.length && info.anzahl.reduce((x, y) => x + y, 0) === info.stellen, "Vektoren passen nicht zu den Reden");
muss((await readdir(new URL("data/profil/", DOCS))).length === mdb.length, "Profile fehlen");
const aemter = await lies("data/aemter.json"), bekannt = new Set(mdb.map(m => m.id));
muss([...Object.keys(aemter.aemter), ...Object.values(aemter.ausschuesse).flatMap(a => a.mitglieder.map(m => m[0]))].every(id => bekannt.has(id)), "Ein Amt gehört zu einer unbekannten Person");
const kurzAlt = execFileSync("git", ["ls-tree", "--name-only", "HEAD:docs/data"], {cwd: new URL("..", import.meta.url), encoding: "utf8"}).split("\n").includes("kurz") ? execFileSync("git", ["ls-tree", "--name-only", "HEAD:docs/data/kurz"], {cwd: new URL("..", import.meta.url), encoding: "utf8"}).trim().split("\n").length : 0;
muss((await readdir(new URL("data/kurz/", DOCS)).catch(() => [])).length >= kurzAlt, "Zusammenfassungen fehlen");
console.log(`Reden ${alt.reden} → ${neu.reden}, Sitzungen ${alt.sitzungen} → ${neu.sitzungen}, Abstimmungen ${alt.abstimmungen} → ${neu.abstimmungen}, Abgeordnete ${aktiv.length}`);
const offen = liste.abstimmungen.filter(a => !a.richtung);
if (offen.length) console.log(`Noch nicht eingeordnet (werkzeug/einordnung.mjs):\n${offen.map(a => `  ${a.id} ${a.titel}`).join("\n")}`);
if (fehler.length) { console.error(`Nicht veröffentlicht:\n  ${fehler.join("\n  ")}`); process.exit(1); }
