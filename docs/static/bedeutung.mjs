// Suche nach Bedeutung: Ein kleines Sprachmodell läuft im Browser und macht aus der Frage einen Vektor.
// Verglichen wird er mit den vorberechneten Vektoren aller Redestellen (werkzeug/vektoren.mjs). Die Frage verlässt das Gerät nicht.
import * as ort from "./lib/ort.wasm.min.mjs";
import { Tokenizer } from "./lib/tokenizers.min.mjs";
import { passagen } from "./passagen.mjs";

const HIER = new URL("../", import.meta.url), DIM = 384, BYTES = DIM / 2;
let bereit = null;

async function hole(pfad, zaehle, art = "arrayBuffer") {
  const r = await fetch(new URL(pfad, HIER));
  if (!r.ok) throw new Error("Die Daten für die Suche nach Bedeutung konnten nicht geladen werden.");
  if (!r.body || art !== "arrayBuffer") return r[art]();
  const teile = [], leser = r.body.getReader();
  for (;;) { const {done, value} = await leser.read(); if (done) break; teile.push(value); zaehle(value.length); }
  return new Blob(teile).arrayBuffer();
}

async function starte(fortschritt) {
  let geladen = 0;
  const zaehle = n => { geladen += n; fortschritt(geladen / 1e6); };
  const info = await hole("vektoren/info.json", zaehle, "json"), anzahlTeile = Math.ceil(info.stellen / info.teil);
  const [modell, wasm, tj, tc, ...teile] = await Promise.all([hole("modell/modell.onnx", zaehle), hole("static/lib/ort-wasm-simd-threaded.wasm", zaehle),
    hole("modell/tokenizer.json", zaehle, "json"), hole("modell/tokenizer_config.json", zaehle, "json"),
    ...Array.from({length: anzahlTeile}, (_, t) => hole(`vektoren/${t}.bin?n=${info.stellen}`, zaehle))]);
  if (teile.reduce((n, b) => n + b.byteLength, 0) !== info.stellen * BYTES) throw new Error("Die Daten wurden gerade aktualisiert. Bitte laden Sie die Seite neu.");
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = wasm;
  ort.env.wasm.wasmPaths = new URL("static/lib/", HIER).href;
  const sitzung = await ort.InferenceSession.create(new Uint8Array(modell), {executionProviders: ["wasm"]});
  return {info, sitzung, tok: new Tokenizer(tj, tc), teile: teile.map(b => new Uint8Array(b))};
}

/** Bereitet die Suche vor, beim ersten Mal mit Laden. fortschritt(mb) meldet die geladene Menge. */
export function vorbereiten(fortschritt = () => {}) {
  return bereit ??= starte(fortschritt).catch(e => { bereit = null; throw e; });
}

/** Liefert die ähnlichsten Stellen als [{rede, stelle, punkte}]; rede ist die Nummer in data/suche/reden.json. erlaubt(rede) filtert vorher. */
export async function suche(frage, erlaubt = () => true, menge = 60) {
  const {info, sitzung, tok, teile} = await vorbereiten();
  const ids = tok.encode(`query: ${frage}`).ids.slice(0, 512), n = ids.length, form = [1, n];
  const {last_hidden_state: o} = await sitzung.run({input_ids: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), form),
    attention_mask: new ort.Tensor("int64", new BigInt64Array(n).fill(1n), form), token_type_ids: new ort.Tensor("int64", new BigInt64Array(n), form)});
  const q = new Float32Array(DIM);
  for (let i = 0; i < n; i++) for (let d = 0; d < DIM; d++) q[d] += o.data[i * DIM + d];
  const laenge = Math.hypot(...q);
  // Je Byte zwei Zahlen zu 4 Bit: für jede Stelle im Vektor eine kleine Tabelle mit allen 256 möglichen Beiträgen
  const tafel = new Float32Array(BYTES * 256);
  let sockel = 0;
  for (let d = 0; d < DIM; d++) sockel += q[d] / laenge * (info.mitte[d] - 7.5 * info.schritt[d]);
  for (let i = 0; i < BYTES; i++) for (let b = 0; b < 256; b++)
    tafel[i * 256 + b] = (q[2 * i] * info.schritt[2 * i] * (b & 15) + q[2 * i + 1] * info.schritt[2 * i + 1] * (b >> 4)) / laenge;
  const alle = [];
  let nr = 0;
  info.anzahl.forEach((zahl, rede) => {
    if (!erlaubt(rede)) { nr += zahl; return; }
    for (let stelle = 0; stelle < zahl; stelle++, nr++) {
      const teil = teile[Math.floor(nr / info.teil)], ab = nr % info.teil * BYTES;
      let p = sockel;
      for (let i = 0; i < BYTES; i++) p += tafel[i * 256 + teil[ab + i]];
      alle.push({rede, stelle, punkte: p, nr});
    }
  });
  return alle.sort((x, y) => y.punkte - x.punkte).slice(0, menge);
}

export const anzahlReden = async () => (await vorbereiten()).info.anzahl.length;
export { passagen };
