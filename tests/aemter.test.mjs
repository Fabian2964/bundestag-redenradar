// Aufruf: node --test tests/aemter.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { ausschussRolle, finde, fraktionsamt, fraktionsseite, handbuch, kabinettsliste, mitgliederliste, stammdaten, worte } from "../werkzeug/aemter.mjs";

test("Ausschussrolle nur bei Übereinstimmung", () => {
  assert.deepEqual(ausschussRolle("Obmann", ["Ordentliches Mitglied", "Obmann"]), {rolle: "Obmann"});
  assert.deepEqual(ausschussRolle("Obmann", ["Ordentliches Mitglied"]), {offen: true});
  assert.deepEqual(ausschussRolle("", ["Ordentliches Mitglied", "Obmann"]), {offen: true});
  assert.deepEqual(ausschussRolle("", ["Ordentliches Mitglied"]), {rolle: null});
  assert.deepEqual(ausschussRolle("amtierender Vorsitzender", ["Stellvertretender Vorsitzender", "Vorsitzender (kommissarisch)"]), {rolle: "Amtierender Vorsitzender"});
  assert.deepEqual(ausschussRolle("Vorsitzender", ["Vorsitzender (kommissarisch)"]), {offen: true});
});
test("Namen nur eindeutig zuordnen", () => {
  const p = ["Claudia Müller", "Carsten Müller", "Catarina Santos-Wintz"].map(name => ({name, worte: worte(name)}));
  assert.equal(finde("Müller, Dr. Claudia", p).name, "Claudia Müller");
  assert.equal(finde("santos_wintz_catarina dos", p).name, "Catarina Santos-Wintz");
  assert.equal(finde("Müller", p), null);
  assert.equal(finde("Eva Müller", [...p, ...p]), null);
});
test("Mitgliederliste trägt die Gruppenüberschrift weiter", () => {
  const karte = (art, name, f) => `<div class="col-xs-4 x"><a href="/b/x-1"><p class="bt-teaser-person-mitgliedschaft" >${art}</p><h3 class="bt-person__lastname">${name}</h3><p class="bt-person-funktion">${f}</p></a></div>`;
  const l = mitgliederliste(karte("Ordentliche Mitglieder", "Beispiel, Dr. Eva", "Obfrau") + karte("", "Muster, Max", "") + karte("Stellvertretende Mitglieder", "N.N.", ""));
  assert.deepEqual(l.map(x => [x.name, x.art, x.funktion]), [["Dr. Eva Beispiel", "o", "Obfrau"], ["Max Muster", "o", ""]]);
});
test("Fraktionsseite und Fraktionsamt", () => {
  const l = fraktionsseite('<h2>Fraktionsvorsitzende:</h2><a href="/abgeordnete/biografien/B/beispiel_eva-12#12"><span>Eva Beispiel</span></a><h2>Leitung Arbeitskreis II (Wohnen)</h2><a class="x" href="/abgeordnete/biografien/M/muster_max-3">Max Muster</a><h2>Kontakt</h2>');
  assert.deepEqual(l.map(x => x.rolle), ["Fraktionsvorsitzende", "Leitung Arbeitskreis II (Wohnen)"]);
  assert.deepEqual(fraktionsamt("Vorsitzende", [l[0]], true), [1, "Fraktionsvorsitzende"]);
  assert.deepEqual(fraktionsamt("Stellvertretender Vorsitzender", [l[1]], false), [2, "Leitung Arbeitskreis II"]);
  assert.equal(fraktionsamt("Stellvertretende Vorsitzende", [], true), null);
});
test("Kabinettsliste", () => assert.deepEqual(kabinettsliste("<b>Eva Beispiel</b><a>Lebenslauf</a><p>Bundesministerin für Verkehr</p>"), [{name: "Eva Beispiel", amt: "Bundesministerin für Verkehr"}]));
test("Datenhandbuch: Wechsel innerhalb der Wahlperiode", () => {
  const h = handbuch(["Stand: 3.10.2026", "BM X   20. WP    Alt (SPD)     1) Otto Alt (SPD)       1) Beamter", "BM X   21. WP    Eva Chefin    1) Max Muster (CDU)      1) Beamter", "        2025–    (CDU)            (bis 29.7.2026)", "                                  Ida Neu (CDU)", "                                  (ab 29.7.2026)"].join("\n"));
  assert.equal(h.stand, "2026-10-03");
  assert.deepEqual(h.personen, [{name: "Max Muster", bis: "29.7.2026", ab: null}, {name: "Ida Neu", bis: null, ab: "2026-07-29"}]);
});
test("Stammdaten lassen beendete Ämter weg", () => {
  const i = bis => `<INSTITUTION><INSART_LANG>Ausschuss</INSART_LANG><INS_LANG>A</INS_LANG><FKT_LANG>Obmann</FKT_LANG><FKTINS_BIS>${bis}</FKTINS_BIS></INSTITUTION>`;
  const p = stammdaten(`<MDB><ID>1</ID><NAME><NACHNAME>Muster</NACHNAME><VORNAME>Max</VORNAME></NAME><WAHLPERIODE><WP>21</WP>${i("01.01.2026")}${i("")}</WAHLPERIODE></MDB>`, "2026-12-24");
  assert.equal(p[0].sitze.length, 1);
});
