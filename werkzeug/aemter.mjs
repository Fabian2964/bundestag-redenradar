// Ämter und Ausschüsse der Abgeordneten. Ein Amt erscheint nur, wenn zwei amtliche Veröffentlichungen übereinstimmen:
//   Ausschüsse: Stammdaten des Bundestages + Mitgliederliste des Ausschusses auf bundestag.de
//   Fraktion:   Stammdaten + Seite der Fraktion auf bundestag.de
//   Präsidium:  Stammdaten + Biografie auf bundestag.de
//   Kanzler und Ministerien: Stammdaten + Kabinettsliste auf bundesregierung.de
//   Parlamentarische Staatssekretäre, Staatsminister: Stammdaten + Datenhandbuch des Bundestages, Kapitel 6.3
// Keine dieser Quellen ist allein verlässlich, jede hinkt gelegentlich Wochen hinterher. Widersprüche stehen im Protokoll des Ablaufs.
// Aufruf: node werkzeug/aemter.mjs (nach laden.mjs und bauen.mjs, braucht pdftotext aus poppler-utils)
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";
const starte = promisify(execFile);
const CACHE = new URL("../.cache/", import.meta.url), ZIEL = new URL("../docs/data/aemter.json", import.meta.url);
const BT = "https://www.bundestag.de", KABINETT = "https://www.bundesregierung.de/breg-de/bundesregierung/bundeskabinett";
const HANDBUCH = `${BT}/resource/blob/196250/Kapitel_06_03_Bundesministerien_-_Minister_und_Staatssekret__re.pdf`;
const AUSSCHUESSE = ["Landwirtschaft", "a02_Petitionsausschuss", "a03_auswaertiges", "a07_finanzen", "a08_haushalt", "a09_wirtschaft", "a11_arbeit_soziales",
  "a13_Bildung-Familie-Senioren-Frauen-und-Jugend", "a17_menschenrechte", "a20_tourismus", "a22_kultur", "a23_digitales_staatsmodernisierung", "a24_wohnen", "entwicklung", "europa",
  "forschung", "geschaeftsordnung", "gesundheit", "inneres", "recht-verbraucherschutz", "sport_und_ehrenamt", "umwelt", "verkehr", "verteidigung"];
const FRAKTIONEN = {"CDU/CSU": "cducsu", "AfD": "afd", "SPD": "spd", "Grüne": "gruene", "Linke": "linke"};
const warte = ms => new Promise(r => setTimeout(r, ms));
const heute = new Date().toLocaleDateString("sv-SE", {timeZone: "Europe/Berlin"});

// ---------- Text und Namen ----------
const klar = s => (s || "").replace(/<[^>]+>/g, " ").replace(/&#(x?)([\da-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10)))
  .replace(/&(lt|gt|quot|apos|nbsp|amp);/g, (_, n) => ({lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", amp: "&"})[n]).replace(/\s+/g, " ").trim();
export const worte = s => s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/ı/g, "i").replace(/ł/g, "l").replace(/ø/g, "o")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]+/g, " ").trim().split(" ");
// Eindeutige Person zu einem Namen: Vor- und Nachname müssen vollständig vorkommen. Bei zwei Möglichkeiten gilt keine.
export function finde(name, personen) {
  const w = new Set(worte(name)), c = personen.filter(p => p.worte.every(x => w.has(x)));
  return c.length === 1 ? c[0] : null;
}

// ---------- Stammdaten ----------
const feld = (x, tag) => klar(x.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1]);
const iso = d => d ? d.split(".").reverse().join("-") : "";
export function stammdaten(xml, tag = heute) {
  const personen = [];
  for (const [, x] of xml.matchAll(/<MDB>([\s\S]*?)<\/MDB>/g)) {
    const wp = [...x.matchAll(/<WAHLPERIODE>([\s\S]*?)<\/WAHLPERIODE>/g)].map(m => m[1]).find(w => feld(w, "WP") === "21");
    if (!wp || (feld(wp, "MDBWP_BIS") && iso(feld(wp, "MDBWP_BIS")) < tag)) continue;
    const alle = [...x.matchAll(/<NAME>([\s\S]*?)<\/NAME>/g)].map(m => m[1]), n = alle.find(y => !feld(y, "HISTORIE_BIS")) || alle.at(-1);
    const laeuft = (i, von, bis) => (!feld(i, von) || iso(feld(i, von)) <= tag) && (!feld(i, bis) || iso(feld(i, bis)) >= tag);
    const name = `${feld(n, "VORNAME")} ${feld(n, "NACHNAME")}`;
    personen.push({id: feld(x, "ID"), name, worte: worte(name), sitze: [...wp.matchAll(/<INSTITUTION>([\s\S]*?)<\/INSTITUTION>/g)].map(m => m[1])
      .filter(i => laeuft(i, "MDBINS_VON", "MDBINS_BIS") && laeuft(i, "FKTINS_VON", "FKTINS_BIS"))
      .map(i => ({art: feld(i, "INSART_LANG"), ins: feld(i, "INS_LANG"), funktion: feld(i, "FKT_LANG"), seit: iso(feld(i, "FKTINS_VON") || feld(i, "MDBINS_VON"))}))});
  }
  return personen;
}

// ---------- Ausschüsse ----------
export function mitgliederliste(html) {
  let art = ""; // die Überschrift steht nur an der ersten Karte einer Gruppe
  return html.split(/<div class="col-xs-4/).slice(1).map(k => {
    const t = c => klar(k.match(new RegExp(`class="${c}"\\s*>([\\s\\S]*?)</(?:p|h3)>`))?.[1]);
    art = t("bt-teaser-person-mitgliedschaft") || art;
    const [nach, vor = ""] = t("bt-person__lastname").split(",");
    return {name: `${vor} ${nach}`.trim(), art: art.startsWith("Ord") ? "o" : art.startsWith("Stell") ? "s" : art.startsWith("Berat") ? "b" : "?", funktion: t("bt-person-funktion").replace(/\s*\(.*?\)/, ""), link: k.match(/href="([^"]+)"/)?.[1] || null};
  }).filter(m => m.name !== "N.N." && m.name);
}
const gross = s => s[0].toUpperCase() + s.slice(1);
// Vergleicht die Funktion auf der Ausschussseite mit den Stammdaten. Ergebnis: {rolle} oder {offen}
export function ausschussRolle(seite, stamm) {
  const s = seite.toLowerCase(), f = stamm.filter(x => !/mitglied/i.test(x)), kommissarisch = f.some(x => /kommissarisch/.test(x));
  if (!s || /sprecher/.test(s)) return f.length ? {offen: true} : {rolle: null};
  if (/^amtierend/.test(s)) return kommissarisch ? {rolle: gross(seite)} : {offen: true};
  return !kommissarisch && f.some(x => x.toLowerCase() === s) ? {rolle: gross(seite)} : {offen: true};
}
const rang = r => !r ? 3 : /^(Vorsitz|Amtierend)/.test(r) ? 0 : /^Stellv/.test(r) ? 1 : 2;

// ---------- Fraktionen ----------
export function fraktionsseite(html) {
  const zeilen = html.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, "").replace(/<a [^>]*href="[^"]*\/biografien\/[A-Z]\/([^"\/]+)-\d+[^"]*"[^>]*>([\s\S]*?)<\/a>/g, (_, kennung, text) => `\n@${kennung} ${klar(text).replace("(Interner Link)", "")}\n`).replace(/<[^>]+>/g, "\n").split("\n").map(klar).filter(Boolean);
  const ab = zeilen.findIndex(z => /^Fraktionsvorsitz/.test(z)), liste = [];
  let rolle = ""; // Kennung und Text des Links ergänzen sich, etwa „graessle_ingeborg“ und „Dr. Inge Gräßle“
  for (const z of ab < 0 ? [] : zeilen.slice(ab)) {
    if (z === "Kontakt") break;
    if (z[0] === "@") liste.push({name: z.slice(1), rolle});
    else if (/^(Fraktionsvorsitz|(Erste[r]? )?(Stellvertretende|Parlamentarische)|Justiz|Ehrenvorsitz|Leitung|Beisitz|.*(Sprecher|Beauftragte))/.test(z)) rolle = z.replace(/:$/, "");
  }
  return liste;
}
export function fraktionsamt(stamm, seite, frau) {
  const s = seite.map(x => x.rolle);
  if (/^Vorsitzende/.test(stamm)) return s.some(x => /^Fraktionsvorsitz/.test(x)) ? [1, frau ? "Fraktionsvorsitzende" : "Fraktionsvorsitzender"] : null;
  if (/^Erster Stellvertr/.test(stamm)) return s.some(x => /^Erster Stellvertretender/.test(x)) ? [1, "Erster stellvertretender Fraktionsvorsitzender"] : null;
  if (/^Stellvertretende[r]? Vorsitz/.test(stamm)) {
    if (s.some(x => /^Stellvertretende/.test(x))) return [1, frau ? "Stellvertretende Fraktionsvorsitzende" : "Stellvertretender Fraktionsvorsitzender"];
    const kreis = s.map(x => x.match(/^Leitung Arbeitskreis [IVX]+/)?.[0]).find(Boolean); // so nennt die Linke diese Ämter auf ihrer Seite
    return kreis ? [2, kreis] : null;
  }
  if (/Parlamentarische[r]? Geschäftsführer/.test(stamm) && !/^Stellv/.test(stamm)) {
    const p = s.find(x => /Parlamentarische[r]? Geschäftsführer/.test(x) && !/Landesgruppe/.test(x));
    return p ? [2, `${/^Erste/.test(stamm) && /^Erste/.test(p) ? frau ? "Erste " : "Erster " : ""}${frau ? "Parlamentarische Geschäftsführerin" : "Parlamentarischer Geschäftsführer"}`] : null;
  }
  return undefined; // übrige Funktionen, etwa Justiziariat, zeigt die Seite nicht
}

// ---------- Regierung ----------
export function kabinettsliste(html) {
  const z = html.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, "\n").split("\n").map(klar).filter(Boolean), liste = [];
  z.forEach((x, i) => { if (/^Bundes(kanzler|minister)/.test(x) && z[i - 1] === "Lebenslauf") liste.push({name: z[i - 2], amt: x}); });
  return liste;
}
// Das Datenhandbuch ist dreispaltig. Gebraucht wird die mittlere Spalte der 21. Wahlperiode: Name, Partei, dann bei Wechseln „(bis …)“ oder „(ab …)“.
export function handbuch(text) {
  const eintraege = [];
  let spalte = null;
  for (const seite of text.split("\f")) {
    const zeilen = seite.split("\n");
    let block = null;
    const fertig = () => { if (block) eintraege.push(block.join(" ")); block = null; };
    for (const z of zeilen) {
      const wp = z.match(/\b(\d\d)\. WP\s/);
      if (wp) { fertig(); if (wp[1] === "21" && / 1\) /.test(z)) { const a = z.indexOf(" 1) "); spalte = [a, z.indexOf(" 1) ", a + 3)]; block = []; } }
      else if (/^\s*(DHB\s|Seite \d|Quelle:|Bundesministerium\s)/.test(z)) { fertig(); continue; }
      if (block) block.push(z.slice(spalte[0], spalte[1] > 0 ? spalte[1] + 1 : undefined).trim());
    }
    fertig();
  }
  const stand = iso(text.match(/Stand: (\d{1,2}\.\d{1,2}\.\d{4})/)?.[1].replace(/\b(\d)\b/g, "0$1"));
  const personen = [];
  for (const b of eintraege) for (const m of b.replace(/-\s+(?=[a-zäöü])/g, "").replace(/\s+/g, " ").matchAll(/((?:\p{Lu}[\p{L}-]+ |de |von |zu )+)\((?:CDU|CSU|SPD)\)(?: \((bis|ab) ([\d.]+)\))?/gu))
    personen.push({name: m[1].trim(), bis: m[2] === "bis" ? m[3] : null, ab: m[2] === "ab" ? iso(m[3].replace(/\b(\d)\b/g, "0$1")) : null});
  return {stand, personen};
}

// ---------- Ablauf ----------
async function hole(url) {
  for (let versuch = 0; ; versuch++) {
    try { return (await starte("curl", ["-sSfL", "--max-time", "60", "-A", "Redenradar-Importer", url], {maxBuffer: 1 << 27, encoding: "utf8"})).stdout; }
    catch (e) { if (versuch === 2) throw new Error(`${url}: ${e.message.split("\n").at(-2) || e.message}`); await warte(3000 * 2 ** versuch); }
  }
}

async function ablauf() {
  const app = new Map(JSON.parse(await readFile(new URL("../docs/data/abgeordnete.json", import.meta.url), "utf8")).filter(m => !m.ende).map(m => [m.id, m]));
  const personen = stammdaten(await readFile(new URL("stamm/MDB_STAMMDATEN.XML", CACHE), "utf8")).filter(p => app.has(p.id));
  const offen = [], aemter = {}, ausschuesse = {}, unklar = {}, links = new Map();
  const amt = (p, stufe, titel, stelle, quelle) => (aemter[p.id] ??= []).push([stufe, titel, stelle, quelle]);

  for (const pfad of AUSSCHUESSE) {
    const url = `${BT}/ausschuesse/${pfad}`, seite = await hole(url), ajax = seite.match(/\/ajax\/member\/[^"]*/)?.[0];
    if (!ajax) throw new Error(`Mitgliederliste fehlt: ${url}`);
    const titel = klar(seite.match(/<title>([\s\S]*?)<\/title>/)[1]).replace(/ - Deutscher Bundestag$/, ""), antwort = await hole(`${BT}${ajax}?limit=200&noFilterSet=true`), liste = mitgliederliste(antwort);
    if (antwort.split(/<div class="col-xs-4/).length - 1 !== +antwort.match(/data-hits="(\d+)"/)?.[1]) throw new Error(`Mitgliederliste unvollständig: ${url}`);
    // Der passende Ausschuss in den Stammdaten ist der mit den meisten gemeinsamen Mitgliedern
    const treffer = liste.map(m => [m, finde(m.name, personen)]), zaehler = {};
    for (const [, p] of treffer) for (const s of p?.sitze || []) if (s.art === "Ausschuss") zaehler[s.ins] = (zaehler[s.ins] || 0) + 1;
    const ins = Object.entries(zaehler).sort((a, b) => b[1] - a[1])[0];
    if (!ins || ins[1] < liste.length * .85) throw new Error(`${titel}: nur ${ins?.[1] || 0} von ${liste.length} Mitgliedern bestätigt`);
    const name = ins[0].replace(/ u\. /g, " und "), k = worte(name.replace(/^Ausschuss für (die )?/, "")).join("-").slice(0, 60).replace(/-$/, "");
    if (ausschuesse[k]) throw new Error(`${name} kommt doppelt vor`);
    const mitglieder = [];
    for (const [m, p] of treffer) {
      const f = p?.sitze.filter(s => s.art === "Ausschuss" && s.ins === ins[0]).map(s => s.funktion) || [];
      if (p && m.link) links.set(p.id, m.link);
      const art = f.includes("Ordentliches Mitglied") ? "o" : f.includes("Stellvertretendes Mitglied") ? "s" : f.some(x => /^Beratendes/.test(x)) ? "b" : "";
      if (!p || art !== m.art) { offen.push(`${name}: ${m.name}, Mitgliedschaft nicht bestätigt`); continue; }
      const r = ausschussRolle(m.funktion, f);
      if (r.offen) { (unklar[k] ??= []).push(p.id); offen.push(`${name}: ${m.name}, Seite „${m.funktion || "–"}“, Stammdaten „${f.join(", ")}“`); }
      mitglieder.push([p.id, m.art, r.rolle || null, rang(r.rolle)]);
    }
    const dabei = new Set(treffer.map(([, p]) => p?.id));
    for (const p of personen) if (!dabei.has(p.id) && p.sitze.some(s => s.art === "Ausschuss" && s.ins === ins[0])) offen.push(`${name}: ${p.name} steht nur in den Stammdaten`);
    mitglieder.sort((a, b) => a[3] - b[3] || app.get(a[0]).nachname.localeCompare(app.get(b[0]).nachname, "de"));
    ausschuesse[k] = {name, url, mitglieder};
    await warte(300);
  }

  const kabinett = kabinettsliste(await hole(KABINETT));
  if (kabinett.length < 14) throw new Error(`Kabinettsliste enthält nur ${kabinett.length} Personen`);
  for (const p of personen) for (const s of p.sitze) if (s.art === "Ministerium" && /^Bundes(kanzler|minister)/.test(s.funktion)) {
    const k = kabinett.find(x => { const w = worte(x.name); return p.worte.at(-1) === w.at(-1) && w.includes(p.worte[0]); });
    // Das Ressort muss ebenfalls passen: alle prägenden Wörter des Ministeriums kommen in der Amtsbezeichnung vor
    const ressort = worte(s.ins.replace(/^Bundes(ministerium|kanzleramt)|\b(und|für|der|des)\b/g, "").replace("Auswärtiges Amt", "Auswärtigen")).filter(Boolean);
    if (k && ressort.every(x => worte(k.amt).includes(x))) amt(p, 0, k.amt.replace(/^Bundesministerin für besondere Aufgaben.*/, "Chefin des Bundeskanzleramtes").replace(/^Bundesminister für besondere Aufgaben.*/, "Chef des Bundeskanzleramtes"), "Bundesregierung", KABINETT);
    else offen.push(`Regierung: ${p.name}, Stammdaten „${s.funktion}, ${s.ins}“, Bundesregierung „${k?.amt || "nicht genannt"}“`);
  }

  await mkdir(CACHE, {recursive: true});
  const pdf = fileURLToPath(new URL("handbuch.pdf", CACHE));
  await starte("curl", ["-sSfL", "--retry", "3", "--max-time", "90", "-A", "Redenradar-Importer", "-o", pdf, HANDBUCH]);
  const hb = handbuch((await starte("pdftotext", ["-layout", pdf, "-"], {maxBuffer: 1 << 26, encoding: "utf8"})).stdout);
  if (!hb.stand || hb.personen.length < 30) throw new Error(`Datenhandbuch nicht lesbar: ${hb.personen.length} Personen, Stand ${hb.stand}`);
  for (const p of personen) for (const s of p.sitze) if (s.art === "Ministerium" && /Staats(sekretär|minister)/.test(s.funktion)) {
    const e = hb.personen.filter(x => { const w = worte(x.name); return p.worte.at(-1) === w.at(-1) && w.includes(p.worte[0]) && !x.bis; });
    // Der Amtsantritt muss passen, sonst könnte ein früheres Amt derselben Person gemeint sein
    if (e.length === 1 && (e[0].ab ? e[0].ab === s.seit : s.seit <= "2025-05-07")) amt(p, 2, s.funktion, s.ins, HANDBUCH);
    else offen.push(`Regierung: ${p.name}, „${s.funktion}, ${s.ins}“ seit ${s.seit}, im Datenhandbuch (Stand ${hb.stand}) nicht bestätigt`);
  }

  const praesidium = personen.flatMap(p => p.sitze.filter(s => s.ins === "Präsidium").map(s => [p, s]));
  for (let ab = 0; ab < 700 && praesidium.some(([p]) => !links.has(p.id)); ab += 12) {
    for (const [, u] of (await hole(`${BT}/ajax/filterlist/de/abgeordnete/biografien/1040594-1040594?limit=12&view=BTBiographyList&offset=${ab}`)).matchAll(/href="([^"]*\/biografien\/[A-Z]\/[a-z_-]+-\d+)"/g))
      for (const [p] of praesidium) if (finde(u.split("/").at(-1), [p])) links.set(p.id, u);
  }
  for (const [p, s] of praesidium) {
    const titel = s.funktion.replace(/ des Deutschen Bundestages$/, ""), url = links.get(p.id);
    const text = url ? klar((await hole(url)).replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, "")) : "";
    if (new RegExp(`Mitgliedschaften und Ämter im Bundestag ${titel} Der Ältestenrat`).test(text)) amt(p, 0, /^Vize/.test(titel) ? titel.replace("Vize", "Bundestagsvize") : titel.replace("P", "Bundestagsp"), "Präsidium des Bundestages", url);
    else offen.push(`Präsidium: ${p.name}, „${titel}“ auf der Biografieseite nicht bestätigt`);
  }

  for (const [fraktion, pfad] of Object.entries(FRAKTIONEN)) {
    const url = `${BT}/parlament/fraktionen/${pfad}`, seite = fraktionsseite(await hole(url)), leute = personen.filter(p => app.get(p.id).fraktion === fraktion), je = new Map();
    if (!seite.some(x => /^Fraktionsvorsitz/.test(x.rolle)) || seite.length < 8) throw new Error(`Fraktionsseite nicht lesbar: ${url}`);
    for (const x of seite) { const p = finde(x.name, leute); if (p) je.set(p.id, [...(je.get(p.id) || []), x]); else offen.push(`${fraktion}: ${x.name} (${x.rolle}) gehört nicht mehr zur Fraktion oder ist nicht zuzuordnen`); }
    for (const p of leute) for (const s of p.sitze) if (s.art === "Fraktion/Gruppe" && s.funktion) {
      const frau = /(Vorsitzende|führerin|Erste Parlamentarische.*)$/.test(s.funktion), r = fraktionsamt(s.funktion, je.get(p.id) || [], frau);
      if (r) amt(p, r[0], r[1], `Fraktion ${fraktion}`, url);
      else if (r === null) offen.push(`${fraktion}: ${p.name}, Stammdaten „${s.funktion}“, Fraktionsseite „${(je.get(p.id) || []).map(x => x.rolle).join(", ") || "nicht genannt"}“`);
    }
  }
  for (const a of Object.values(aemter)) a.sort((x, y) => x[0] - y[0]);

  // Plausibilität: lieber die letzte geprüfte Fassung behalten als eine halbe veröffentlichen
  const titel = Object.values(aemter).flat().map(a => a[1]), sitze = Object.values(ausschuesse).reduce((n, a) => n + a.mitglieder.length, 0), n = re => titel.filter(t => re.test(t)).length;
  const muss = [[n(/^Bundeskanzler/) <= 1, "mehr als ein Kanzler"], [n(/^Bundestagspräsident/) === 1, "Bundestagspräsidium unklar"], [n(/^Fraktionsvorsitz/) >= 5, "Fraktionsvorsitze fehlen"], [titel.length >= 80, `nur ${titel.length} Ämter`], [sitze >= 1350, `nur ${sitze} Ausschusssitze`]];
  const fehler = muss.filter(([ok]) => !ok).map(([, t]) => t);
  if (fehler.length) throw new Error(fehler.join("; "));
  await writeFile(ZIEL, JSON.stringify({stand: heute, aemter, ausschuesse, unklar}));
  console.log(`Ämter: ${titel.length}, Ausschüsse: ${Object.keys(ausschuesse).length}, Sitze: ${sitze}, Datenhandbuch Stand ${hb.stand}\nNicht bestätigt und deshalb nicht gezeigt (${offen.length}):\n${offen.map(o => `  ${o}`).join("\n")}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) try { await ablauf(); } catch (e) {
  // Bei einem Ausfall bleibt die letzte Fassung mit ihrem Prüfdatum stehen. Nach fünf Tagen meldet der Ablauf einen Fehler, nach 14 Tagen blendet die Seite die Angaben aus.
  const alt = JSON.parse(await readFile(ZIEL, "utf8")).stand, tage = Math.round((new Date(heute) - new Date(alt)) / 864e5);
  console.log(`::warning::Ämter und Ausschüsse nicht aktualisiert, es gilt der Stand vom ${alt}: ${e.message}`);
  if (tage > 5) await appendFile(new URL("veraltet.txt", CACHE), `Ämter und Ausschüsse seit ${tage} Tagen nicht aktualisiert\n`);
}
