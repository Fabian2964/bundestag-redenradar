// Lädt die amtlichen Plenarprotokolle (XML) und die amtlichen Namenslisten der Abstimmungen vom Bundestag in den Ordner .cache.
// Bereits geladene Protokolle werden nicht erneut abgerufen. Aufruf: node werkzeug/laden.mjs
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
const starte = promisify(execFile);

const WP = 21, BEGINN = "20250325";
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

await mkdir(new URL("btp/", CACHE), { recursive: true });
await mkdir(new URL("namentlich/", CACHE), { recursive: true });

// Die jüngsten Protokolle und Abstimmungen werden erneut geholt, weil der Bundestag sie nachträglich berichtigt.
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

// Sind die Abstimmungslisten nicht erreichbar, geht es mit den zuletzt geladenen weiter, damit neue Reden trotzdem erscheinen.
// Nach sieben Tagen meldet der Ablauf nach dem Veröffentlichen einen Fehler (veraltet.txt), damit der Ausfall auffällt.
const veraltet = new URL("veraltet.txt", CACHE), verzeichnis = new URL("namentlich/liste.json", CACHE);
await rm(veraltet, { force: true });
try { await abstimmungenLaden(); } catch (e) {
  if (!existsSync(verzeichnis)) throw e;
  const tage = (Date.now() - (await stat(verzeichnis)).mtimeMs) / 864e5;
  if (tage > 7) await writeFile(veraltet, `Abstimmungen seit ${Math.floor(tage)} Tagen nicht aktualisiert\n`);
  console.log(`::warning::Abstimmungen nicht aktualisiert, es gilt der Stand von vor ${tage.toFixed(1)} Tagen: ${e.message}`);
}
console.log("Fertig");

// Jede namentliche Abstimmung steht auf bundestag.de als Excel-Datei. Der Dateiname, etwa 20261218_6, dient als Kennung.
async function abstimmungenLaden() {
  const liste = new Map();
  for (let ab = 0, weiter = true; weiter; ab += 30) {
    const html = await hole(`https://www.bundestag.de/ajax/filterlist/de/parlament/plenum/abstimmung/liste/462112-462112?limit=30&noFilterSet=true&offset=${ab}`);
    const zeilen = (html || "").split("<tr ").slice(1);
    if (!zeilen.length && !ab) throw new Error("Das Verzeichnis der Abstimmungen ist leer oder anders aufgebaut");
    weiter = false;
    for (const z of zeilen) {
      const xlsx = z.match(/href="(https:\/\/www\.bundestag\.de\/[^"]*\/(\d{8}(?:_\d+)?)[^"\/]*\.xlsx)"/), pdf = z.match(/href="([^"]*\.pdf)"/);
      const titel = klar(z.match(/__anchor">\s*<span>([\s\S]*?)<\/a>/)?.[1].replace(/<svg[\s\S]*?<\/svg>/g, "") || "").replace(/^\d{1,2}\.\d{1,2}\.\d{4,5}: /, "");
      if (!xlsx) { console.log(`::warning::Abstimmung ohne Excel-Datei: ${titel}`); continue; }
      if (xlsx[2] < BEGINN) continue;
      weiter = true;
      if (!titel || liste.has(xlsx[2])) throw new Error(`Titel fehlt oder Kennung doppelt: ${xlsx[2]}`);
      liste.set(xlsx[2], { kennung: xlsx[2], titel, url: pdf?.[1] || xlsx[1], xlsx: xlsx[1] });
    }
    await warte(500);
  }
  // Unveränderte Listen nicht erneut laden. Eine berichtigte Datei bekommt beim Bundestag eine neue Adresse.
  let neu = 0;
  for (const a of liste.values()) {
    const ziel = new URL(`namentlich/${a.kennung}.json`, CACHE);
    if (existsSync(ziel) && JSON.parse(await readFile(ziel, "utf8")).xlsx === a.xlsx) continue;
    await writeFile(ziel, JSON.stringify({ xlsx: a.xlsx, stimmen: await namensliste(a.xlsx) }));
    neu++;
    await warte(300);
  }
  await writeFile(verzeichnis, JSON.stringify([...liste.values()]));
  console.log(`Abstimmungen: ${liste.size}, davon ${neu} neu geladen`);
}

function klar(s) {
  return s.replace(/<[^>]+>/g, "").replace(/&#(x?)([\da-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10)))
    .replace(/&(lt|gt|quot|apos|nbsp|amp);/g, (_, n) => ({ lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", amp: "&" })[n]).replace(/\s+/g, " ").trim();
}

// Eine xlsx-Datei ist ein ZIP-Archiv mit XML. Die Spalten werden über ihre Überschrift gefunden, weil manche Dateien eine Spalte mehr haben.
async function namensliste(url) {
  const datei = fileURLToPath(new URL("namentlich/datei.xlsx", CACHE)), win = process.platform === "win32";
  await starte(win ? "curl.exe" : "curl", ["-sSfL", "--retry", "3", "--max-time", "90", "-A", "Redenradar-Importer", "-o", datei, url]);
  const teil = async name => (await starte(win ? `${process.env.SystemRoot}\\System32\\tar.exe` : "unzip", win ? ["-xOf", datei, name] : ["-p", datei, name], { maxBuffer: 1 << 26, encoding: "utf8" })).stdout;
  // Manche Dateien enthalten die Texte direkt in den Zellen, dann fehlt die gemeinsame Textliste
  const texte = [...(await teil("xl/sharedStrings.xml").catch(() => "")).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => klar(m[1]));
  const zeilen = [...(await teil("xl/worksheets/sheet1.xml")).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map(([, r]) =>
    Object.fromEntries([...r.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(([, spalte, art, inhalt = ""]) => {
      const wert = klar(inhalt.match(/<(?:v|t)\b[^>]*>([\s\S]*?)<\/(?:v|t)>/)?.[1] || "");
      return [spalte, /t="s"/.test(art) && wert !== "" ? texte[+wert] : wert];
    })));
  const kopf = Object.fromEntries(Object.entries(zeilen[0] || {}).map(([k, v]) => [v, k]));
  const fehlt = ["Wahlperiode", "Fraktion/Gruppe", "Name", "Vorname", "ja", "nein", "Enthaltung", "ungültig", "nichtabgegeben", "Bemerkung"].filter(x => !kopf[x]);
  if (fehlt.length) throw new Error(`${url}: Spalten fehlen: ${fehlt.join(", ")}`);
  const stimmen = zeilen.slice(1).filter(z => z[kopf.Name]).map(z => {
    const votum = ["ja", "nein", "Enthaltung", "ungültig", "nichtabgegeben"].filter(x => +z[kopf[x]] === 1);
    if (votum.length !== 1 || +z[kopf.Wahlperiode] !== WP) throw new Error(`${url}: Zeile zu ${z[kopf.Name]} ist nicht eindeutig`);
    return { name: z[kopf.Name], vorname: z[kopf.Vorname], fraktion: z[kopf["Fraktion/Gruppe"]], votum: votum[0], bemerkung: z[kopf.Bemerkung] || "" };
  });
  if (stimmen.length < 600) throw new Error(`${url}: nur ${stimmen.length} Namen`);
  return stimmen;
}
