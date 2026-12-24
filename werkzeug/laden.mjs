// Lädt die amtlichen Plenarprotokolle (XML) und die Abstimmungsdaten von abgeordnetenwatch.de in den Ordner .cache.
// Bereits geladene Protokolle werden nicht erneut abgerufen. Aufruf: node werkzeug/laden.mjs
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
const starte = promisify(execFile);

const WP = 21, PERIODE = 161;
const CACHE = new URL("../.cache/", import.meta.url);
const warte = ms => new Promise(r => setTimeout(r, ms));

async function hole(url) {
  for (let versuch = 0; ; versuch++) {
    try {
      // curl statt fetch: dserver.bundestag.de liefert ein Zwischenzertifikat nicht mit. Windows holt es selbst nach,
      // Node bricht ab. Das Zertifikat wird weiterhin geprüft.
      const { stdout } = await starte(process.platform === "win32" ? "curl.exe" : "curl",
        ["-sSL", "--max-time", "90", "-A", "Redenradar-Importer", "-w", "\n%{http_code}", url], { maxBuffer: 1 << 28, encoding: "utf8" });
      const schnitt = stdout.lastIndexOf("\n"), status = +stdout.slice(schnitt + 1);
      if (status === 404) return null;
      if (status !== 200) throw new Error(`HTTP ${status} ${stdout.slice(0, schnitt).replace(/<(style|script)[\s\S]*?<\/\1>|<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300)}`);
      return stdout.slice(0, schnitt);
    } catch (e) {
      if (versuch === 3) throw new Error(`${url}: ${e.message}`);
      await warte(/HTTP 429/.test(e.message) ? 60000 * (versuch + 1) : 2000 * 2 ** versuch); // bei 429 bittet der Server um eine Pause
    }
  }
}

async function alleSeiten(pfad) {
  const alles = [];
  for (let ab = 0; ; ab += 1000) {
    const text = await hole(`https://www.abgeordnetenwatch.de/api/v2/${pfad}&range_start=${ab}&range_end=1000`);
    if (!text) throw new Error(`Nicht gefunden: ${pfad}`);
    const d = JSON.parse(text);
    alles.push(...d.data);
    if (!d.data.length || alles.length >= d.meta.result.total) return alles;
    await warte(3000);
  }
}

await mkdir(new URL("btp/", CACHE), { recursive: true });
await mkdir(new URL("votes/", CACHE), { recursive: true });

// Die jüngsten Protokolle und Abstimmungen werden erneut geholt, weil der Bundestag und abgeordnetenwatch.de sie nachträglich berichtigen.
const hoechste = Math.max(0, ...(await readdir(new URL("btp/", CACHE))).map(d => +d.slice(2, 5) || 0));
let fehlend = 0, neu = 0, letzte = 0;
for (let nr = 1; fehlend < 5; nr++) {
  const ziel = new URL(`btp/${WP}${String(nr).padStart(3, "0")}.xml`, CACHE);
  const vorhanden = existsSync(ziel);
  if (vorhanden && nr <= hoechste - 3) { fehlend = 0; letzte = nr; continue; }
  const xml = await hole(`https://dserver.bundestag.de/btp/${WP}/${WP}${String(nr).padStart(3, "0")}.xml`);
  if (vorhanden && !xml?.includes("<dbtplenarprotokoll")) { fehlend = 0; letzte = nr; continue; }
  if (!xml || !xml.includes("<dbtplenarprotokoll")) { fehlend++; console.log(`Protokoll ${nr} fehlt`); continue; }
  await writeFile(ziel, xml);
  fehlend = 0; letzte = nr; if (!vorhanden) neu++;
  await warte(200);
}
console.log(`Protokolle: ${neu} neu, letzte Sitzung ${letzte}`);

// Amtliche Stammdaten: Namen, Kennungen, Mandatsart und Bundesland
await mkdir(new URL("stamm/", CACHE), { recursive: true });
const zip = fileURLToPath(new URL("stamm/s.zip", CACHE)), ordner = fileURLToPath(new URL("stamm/", CACHE));
await starte(process.platform === "win32" ? "curl.exe" : "curl", ["-sSfL", "-A", "Redenradar-Importer", "-o", zip, "https://www.bundestag.de/resource/blob/472878/MdB-Stammdaten.zip"]);
if (process.platform === "win32") await starte(`${process.env.SystemRoot}\\System32\\tar.exe`, ["-xf", zip, "-C", ordner, "MDB_STAMMDATEN.XML"]);
else await starte("unzip", ["-o", zip, "MDB_STAMMDATEN.XML", "-d", ordner]);

// Ist abgeordnetenwatch.de nicht erreichbar, geht es mit den zuletzt geladenen Abstimmungen weiter, damit neue Reden trotzdem erscheinen.
// Nach sieben Tagen meldet der Ablauf nach dem Veröffentlichen einen Fehler (veraltet.txt), damit der Ausfall auffällt. mandate.json und polls.json werden erst am Ende ersetzt und passen so immer zusammen.
const veraltet = new URL("veraltet.txt", CACHE);
await rm(veraltet, { force: true });
try { await abstimmungenLaden(); } catch (e) {
  const datei = new URL("polls.json", CACHE), tage = existsSync(datei) && existsSync(new URL("mandate.json", CACHE)) ? (Date.now() - (await stat(datei)).mtimeMs) / 864e5 : Infinity;
  if (tage === Infinity) throw e;
  if (tage > 7) await writeFile(veraltet, `Abstimmungen seit ${Math.floor(tage)} Tagen nicht aktualisiert\n`);
  console.log(`::warning::Abstimmungen nicht aktualisiert, es gilt der Stand von vor ${tage.toFixed(1)} Tagen: ${e.message}`);
}
console.log("Fertig");

async function abstimmungenLaden() {
  const mandate = await alleSeiten(`candidacies-mandates?parliament_period=${PERIODE}&type=mandate&current_on=all`);
  const polls = await alleSeiten(`polls?field_legislature=${PERIODE}`);
  console.log(`Mandate: ${mandate.length}, Abstimmungen: ${polls.length}`);

  const kuerzlich = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
  for (const p of polls) {
    const ziel = new URL(`votes/${p.id}.json`, CACHE);
    if (p.field_poll_date < kuerzlich && existsSync(ziel) && JSON.parse(await readFile(ziel, "utf8")).length) continue;
    const stimmen = await alleSeiten(`votes?poll=${p.id}`);
    if (stimmen.length || !existsSync(ziel)) await writeFile(ziel, JSON.stringify(stimmen));
    await warte(3000);
  }
  await writeFile(new URL("mandate.json", CACHE), JSON.stringify(mandate));
  await writeFile(new URL("polls.json", CACHE), JSON.stringify(polls));
}
