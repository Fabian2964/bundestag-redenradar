// Lädt die amtlichen Plenarprotokolle (XML) und die Abstimmungsdaten von abgeordnetenwatch.de in den Ordner .cache.
// Bereits geladene Protokolle werden nicht erneut abgerufen. Aufruf: node werkzeug/laden.mjs
import { mkdir, readFile, writeFile } from "node:fs/promises";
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
      if (status !== 200) throw new Error(`HTTP ${status}`);
      return stdout.slice(0, schnitt);
    } catch (e) {
      if (versuch === 3) throw new Error(`${url}: ${e.message}`);
      await warte(/429/.test(e.message) ? 60000 * (versuch + 1) : 2000 * 2 ** versuch); // bei 429 bittet der Server um eine Pause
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

let fehlend = 0, neu = 0, letzte = 0;
for (let nr = 1; fehlend < 5; nr++) {
  const ziel = new URL(`btp/${WP}${String(nr).padStart(3, "0")}.xml`, CACHE);
  if (existsSync(ziel)) { fehlend = 0; letzte = nr; continue; }
  const xml = await hole(`https://dserver.bundestag.de/btp/${WP}/${WP}${String(nr).padStart(3, "0")}.xml`);
  if (!xml || !xml.includes("<dbtplenarprotokoll")) { fehlend++; console.log(`Protokoll ${nr} fehlt`); continue; }
  await writeFile(ziel, xml);
  fehlend = 0; letzte = nr; neu++;
  await warte(200);
}
console.log(`Protokolle: ${neu} neu, letzte Sitzung ${letzte}`);

// Amtliche Stammdaten: Namen, Kennungen, Mandatsart und Bundesland
await mkdir(new URL("stamm/", CACHE), { recursive: true });
const zip = fileURLToPath(new URL("stamm/s.zip", CACHE)), ordner = fileURLToPath(new URL("stamm/", CACHE));
await starte(process.platform === "win32" ? "curl.exe" : "curl", ["-sSfL", "-A", "Redenradar-Importer", "-o", zip, "https://www.bundestag.de/resource/blob/472878/MdB-Stammdaten.zip"]);
if (process.platform === "win32") await starte("tar.exe", ["-xf", zip, "-C", ordner, "MDB_STAMMDATEN.XML"]);
else await starte("unzip", ["-o", zip, "MDB_STAMMDATEN.XML", "-d", ordner]);

const mandate = await alleSeiten(`candidacies-mandates?parliament_period=${PERIODE}&type=mandate&current_on=all`);
await writeFile(new URL("mandate.json", CACHE), JSON.stringify(mandate));
const polls = await alleSeiten(`polls?field_legislature=${PERIODE}`);
await writeFile(new URL("polls.json", CACHE), JSON.stringify(polls));
console.log(`Mandate: ${mandate.length}, Abstimmungen: ${polls.length}`);

for (const p of polls) {
  const ziel = new URL(`votes/${p.id}.json`, CACHE);
  if (existsSync(ziel) && JSON.parse(await readFile(ziel, "utf8")).length) continue;
  await writeFile(ziel, JSON.stringify(await alleSeiten(`votes?poll=${p.id}`)));
  await warte(3000);
}
console.log("Fertig");
