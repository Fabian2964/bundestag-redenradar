import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EINORDNUNG } from "../werkzeug/einordnung.mjs";
const lies = n => JSON.parse(readFileSync(new URL(`../docs/data/${n}.json`, import.meta.url)));
const h = lies("haltung"), liste = new Map(lies("abstimmungsliste").abstimmungen.map(a => [a.id, a]));

test("Jede Frage ist eingeordnet, und die Kurzfassung ist enthalten", () => {
  for (const id of h.fragen) assert.ok(liste.get(id)?.richtung && liste.get(id).sache, id);
  for (const id of h.kern) assert.ok(h.fragen.includes(id), id);
});
test("Kurzfassung mischt die Urheber wie auf der Seite angegeben", () => {
  const n = m => h.kern.filter(id => m.test(EINORDNUNG[id][2])).length;
  assert.deepEqual([n(/Bundesregierung|CDU/), n(/Grünen/), n(/Linken/), n(/AfD/), n(/Fraktionsübergreifend/)], [4, 3, 2, 2, 1]);
});
test("Fraktionsstimmen übersteigen nie das amtliche Gesamtergebnis und fehlen höchstens bei Fraktionslosen", () => {
  for (const [id, z] of Object.entries(h.fraktionen)) {
    const a = liste.get(id), s = [0, 1, 2].map(i => Object.values(z).reduce((n, x) => n + x[i], 0));
    const soll = a.richtung === 1 ? [a.gesamt.ja, a.gesamt.nein, a.gesamt.enthalten] : [a.gesamt.nein, a.gesamt.ja, a.gesamt.enthalten];
    soll.forEach((x, i) => assert.ok(s[i] <= x && x - s[i] <= 8, `${id}: ${s} statt ${soll}`));
  }
});
