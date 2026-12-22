// Berechnet für jede Redestelle einen Vektor, damit die Seite nach Bedeutung suchen kann.
// Aufruf nach bauen.mjs: npm ci --prefix werkzeug; node werkzeug/vektoren.mjs
// Schon berechnete Vektoren stehen in docs/vektoren und werden wiederverwendet; gerechnet wird nur Neues. Eine Grafikkarte ist nicht nötig.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { cpus } from "node:os";
import { Worker, isMainThread, parentPort } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { Tokenizer } from "@huggingface/tokenizers";
import ort from "onnxruntime-node";
import { passagen } from "../docs/static/passagen.mjs";

const DOCS = new URL("../docs/", import.meta.url), ZIEL = new URL("vektoren/", DOCS), DIM = 384, BYTES = DIM / 2, TEIL = 8192;
const lies = async u => JSON.parse(await readFile(u, "utf8"));
let tok, modell;

async function vektor(text) {
  modell ??= await ort.InferenceSession.create(fileURLToPath(new URL("modell/modell.onnx", DOCS)), {intraOpNumThreads: 1, interOpNumThreads: 1});
  tok ??= new Tokenizer(await lies(new URL("modell/tokenizer.json", DOCS)), await lies(new URL("modell/tokenizer_config.json", DOCS)));
  const ids = tok.encode(text).ids.slice(0, 512), n = ids.length, form = [1, n];
  const {last_hidden_state: o} = await modell.run({input_ids: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), form),
    attention_mask: new ort.Tensor("int64", new BigInt64Array(n).fill(1n), form), token_type_ids: new ort.Tensor("int64", new BigInt64Array(n), form)});
  const v = new Float32Array(DIM);
  for (let i = 0; i < n; i++) for (let d = 0; d < DIM; d++) v[d] += o.data[i * DIM + d];
  const l = Math.hypot(...v);
  return v.map(x => x / l);
}

if (!isMainThread) parentPort.on("message", async ({key, text}) => parentPort.postMessage({key, v: await vektor(`passage: ${text}`)}));
else await haupt();

async function haupt() {
  await mkdir(ZIEL, {recursive: true});
  const reden = await lies(new URL("data/suche/reden.json", DOCS)), texte = new Map();
  const stellen = [], anzahl = [];
  for (const [id, redner] of reden) {
    if (!texte.has(redner)) texte.set(redner, await lies(new URL(`data/rede/${redner}.json`, DOCS)));
    const p = passagen(texte.get(redner)[id]);
    anzahl.push(p.length);
    for (const text of p) stellen.push({text, key: createHash("sha1").update(text).digest("base64url").slice(0, 8)});
  }

  // Bestand einlesen
  const alt = new Map(), infoDatei = new URL("info.json", ZIEL);
  let info = existsSync(infoDatei) ? await lies(infoDatei) : null;
  if (info) {
    const keys = (await readFile(new URL("schluessel.txt", ZIEL), "utf8")).split("\n");
    for (let t = 0; t * TEIL < info.stellen; t++) {
      const b = await readFile(new URL(`${t}.bin`, ZIEL));
      for (let i = 0; i < b.length / BYTES; i++) alt.set(keys[t * TEIL + i], b.subarray(i * BYTES, (i + 1) * BYTES));
    }
  }
  const offen = [...new Map(stellen.filter(s => !alt.has(s.key)).map(s => [s.key, s])).values()];
  console.log(`${stellen.length} Redestellen, davon ${offen.length} neu`);

  // Rechnen: jeder Prozess-Strang nimmt sich die nächste Stelle, höchstens acht zugleich
  const roh = new Map(), start = Date.now();
  let naechste = 0;
  await Promise.all(Array.from({length: Math.min(offen.length, 8, Math.max(2, Math.ceil(cpus().length * .6)))}, () => new Promise((fertig, fehler) => {
    const w = new Worker(new URL(import.meta.url)), gib = () => { if (naechste < offen.length) w.postMessage(offen[naechste++]); else w.terminate().then(fertig); };
    w.on("error", fehler);
    w.on("message", ({key, v}) => { roh.set(key, v); if (roh.size % 5000 === 0) console.log(`${roh.size} fertig, ${Math.round((Date.now() - start) / 1000)} s`); gib(); });
    gib();
  })));

  // Verdichten auf 4 Bit je Zahl. Mittelwert und Streuung werden beim ersten Lauf festgelegt und bleiben danach gleich.
  if (!info) {
    const mitte = new Float64Array(DIM), quadrat = new Float64Array(DIM);
    for (const v of roh.values()) for (let d = 0; d < DIM; d++) { mitte[d] += v[d] / roh.size; quadrat[d] += v[d] * v[d] / roh.size; }
    info = {mitte: [...mitte].map(x => +x.toFixed(6)), schritt: [...quadrat].map((q, d) => +(Math.sqrt(q - mitte[d] ** 2) * .36).toFixed(6))};
  }
  const packe = v => {
    const b = Buffer.alloc(BYTES), c = d => Math.max(0, Math.min(15, Math.round((v[d] - info.mitte[d]) / info.schritt[d] + 7.5)));
    for (let i = 0; i < BYTES; i++) b[i] = c(2 * i) | c(2 * i + 1) << 4;
    return b;
  };
  for (const [k, v] of roh) alt.set(k, packe(v));
  for (let t = 0; t * TEIL < stellen.length; t++) await writeFile(new URL(`${t}.bin`, ZIEL), Buffer.concat(stellen.slice(t * TEIL, (t + 1) * TEIL).map(s => alt.get(s.key))));
  await writeFile(new URL("schluessel.txt", ZIEL), stellen.map(s => s.key).join("\n"));
  await writeFile(infoDatei, JSON.stringify({...info, stellen: stellen.length, teil: TEIL, anzahl}));
  if (process.env.ROH) await writeFile(process.env.ROH, Buffer.concat(stellen.map(s => Buffer.from((roh.get(s.key) || new Float32Array(DIM)).buffer)))); // nur zum Messen der Güte
  console.log("Fertig");
}
