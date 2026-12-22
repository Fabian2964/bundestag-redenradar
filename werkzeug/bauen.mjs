// Erzeugt aus den geladenen Rohdaten (.cache) die JSON-Dateien der Web-App in docs/data.
// Aufruf: node werkzeug/bauen.mjs (vorher: node werkzeug/laden.mjs)
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { EINORDNUNG, THEMA_AUTOMATISCH, SONSTIGES } from "./einordnung.mjs";

const CACHE = new URL("../.cache/", import.meta.url), ZIEL = new URL("../docs/data/", import.meta.url);
const lies = async u => JSON.parse(await readFile(u, "utf8"));
const schreib = (name, d) => writeFile(new URL(`${name}.json`, ZIEL), JSON.stringify(d));

// ---------- Themen: nachvollziehbare Stichwortlisten, kein Sprachmodell ----------
const THEMEN = {
  "Rente": /\b(rente|renten\w*|rentn\w*|altersvorsorge\w*|aktivrente|mütterrente|altersarmut|grundrente|frühstartrente)\b/g,
  "Migration": /\b(migration\w*|migrant\w*|asyl\w*|flüchtling\w*|geflüchtete\w*|abschieb\w*|einwander\w*|zuwander\w*|einbürger\w*|familiennachzug\w*|grenzkontroll\w*|staatsangehörigkeit\w*)\b/g,
  "Klima und Energie": /\b(klima\w*|energie\w*|strom|strompreis\w*|stromnetz\w*|windkraft\w*|windenergie\w*|solar\w*|photovoltaik|erneuerbare\w*|kernkraft\w*|atomkraft\w*|kohleausstieg\w*|wasserstoff\w*|heizung\w*|gebäudeenergiegesetz\w*|co2\w*|emission\w*|gaskraftwerk\w*)\b/g,
  "Bundeswehr und Verteidigung": /\b(bundeswehr\w*|verteidigung\w*|wehrdienst\w*|wehrpflicht\w*|soldat\w*|nato|streitkräfte\w*|rüstung\w*|aufrüstung|marine|musterung\w*|reservist\w*)\b/g,
  "Ukraine und Russland": /\b(ukrain\w*|russland\w*|russisch\w*|putin\w*|kyjiw|kiew|selenskyj\w*|kreml\w*|taurus)\b/g,
  "Haushalt und Schulden": /\b(haushalt|haushalts\w*|bundeshaushalt\w*|schulden\w*|schuldenbremse\w*|sondervermögen\w*|einzelplan\w*|neuverschuldung|kreditaufnahme|nachtragshaushalt\w*)\b/g,
  "Wirtschaft und Industrie": /\b(wirtschaftspolitik\w*|wirtschaftswachstum\w*|wirtschaftsstandort\w*|industrie\w*|mittelstand\w*|wettbewerbsfähig\w*|konjunktur\w*|automobil\w*|stahl\w*|handwerk\w*|bürokratieabbau\w*|insolvenz\w*|zölle\w*|rezession\w*|start-ups?)\b/g,
  "Steuern": /\b(steuer|steuern|steuer(?!ung)\w+|einkommensteuer\w*|mehrwertsteuer\w*|umsatzsteuer\w*|erbschaftsteuer\w*|vermögensteuer\w*|körperschaftsteuer\w*|gewerbesteuer\w*|stromsteuer\w*|pendlerpauschale|steuerhinterziehung)\b/g,
  "Gesundheit und Pflege": /\b(gesundheit\w*|pflege|pflege\w*|krankenhaus\w*|krankenhäuser\w*|kliniken?|krankenkasse\w*|krankenversicherung\w*|ärzt\w*|hausarzt\w*|patient\w*|arzneimittel\w*|apotheke\w*|medizin\w*|hebamme\w*)\b/g,
  "Bürgergeld und Soziales": /\b(bürgergeld\w*|grundsicherung\w*|jobcenter\w*|sozialstaat\w*|arbeitslos\w*|mindestlohn\w*|kinderarmut|armut|tarif\w*|sozialleistung\w*|kindergeld\w*|teilhabe\w*|sozialversicherung\w*)\b/g,
  "Wohnen und Bauen": /\b(wohnung\w*|wohnen|wohnraum\w*|miete\w*|mieter\w*|mietpreis\w*|vermieter\w*|baugesetz\w*|bauturbo\w*|bau-turbo|wohngeld\w*|bauland\w*|neubau\w*|bauministerin)\b/g,
  "Digitales und KI": /\b(digital\w*|künstliche\w* intelligenz|ki|ki-\w+|algorithm\w*|datenschutz\w*|cyber\w*|glasfaser\w*|breitband\w*|plattformen|social media|rechenzentr\w*|halbleiter\w*|mobilfunk\w*)\b/g,
  "Verkehr und Infrastruktur": /\b(verkehr\w*|bahn|deutsche\w* bahn|schienen?\w*|autobahn\w*|brücken|infrastruktur\w*|deutschlandticket\w*|nahverkehr\w*|straßenbau\w*|luftverkehr\w*|führerschein\w*|radverkehr\w*|güterverkehr\w*)\b/g,
  "Bildung und Forschung": /\b(bildung|bildungs\w*|schule\w*|schüler\w*|hochschul\w*|universität\w*|forschung\w*|bafög\w*|studierende\w*|kita\w*|lehrkräfte\w*|berufsausbildung|wissenschaft\w*|digitalpakt\w*)\b/g,
  "Innere Sicherheit": /\b(polizei\w*|bundespolizei\w*|terror\w*|kriminalität\w*|straftat\w*|extremis\w*|rechtsextrem\w*|verfassungsschutz\w*|bundeskriminalamt\w*|innere\w* sicherheit|gewalttat\w*|messerangriff\w*|vorratsdatenspeicherung|strafrecht\w*)\b/g,
  "Landwirtschaft": /\b(landwirt\w*|bauern\w*|agrar\w*|ernährung\w*|tierhaltung\w*|tierschutz\w*|düng\w*|pflanzenschutz\w*|wald|wälder\w*|höfe|agrardiesel|fischerei\w*|ernte\w*|weidetier\w*)\b/g,
};
// \b kennt in JavaScript keine Umlaute, deshalb eigene Wortgrenzen
for (const k in THEMEN) THEMEN[k] = new RegExp(THEMEN[k].source.replace(/^\\b/, "(?<![\\p{L}\\d])").replace(/\\b$/, "(?![\\p{L}\\d])").replace(/\\w/g, "[\\p{L}\\d-]"), "gu");
const anzahl = (re, t) => (t.match(re) || []).length;
function themenVon(top, text, woerter) {
  const titel = top.toLowerCase(), rumpf = text.toLowerCase(), punkte = [];
  for (const [thema, re] of Object.entries(THEMEN)) {
    const imTitel = anzahl(re, titel) ? 1 : 0, n = anzahl(re, rumpf), dichte = 100 * n / Math.max(woerter, 60);
    // Ein Thema gilt, wenn es im Titel der Debatte steht und in der Rede vorkommt oder die Rede deutlich davon handelt
    if ((imTitel && n >= 1) || (n >= 4 && dichte >= 1)) punkte.push([thema, dichte + 1.5 * imTitel]);
  }
  return punkte.sort((a, b) => b[1] - a[1]).slice(0, 3).map(p => p[0]);
}

// ---------- Fraktionen ----------
const FAMILIE = {"CDU/CSU": "EVP", "SPD": "SD", "Grüne": "GRUENE", "Linke": "LINKE", "AfD": "ESN", "fraktionslos": "OHNE"};
function fraktion(s) {
  const t = (s || "").replace(/­/g, "");
  if (/CDU|CSU|Christlich/i.test(t)) return "CDU/CSU";
  if (/SPD|Sozialdemokrat/i.test(t)) return "SPD";
  if (/GR.NE/i.test(t)) return "Grüne";
  if (/LINKE/i.test(t)) return "Linke";
  if (/AfD|Alternative für/i.test(t)) return "AfD";
  if (/fraktionslos/i.test(t)) return "fraktionslos";
  return null;
}

// ---------- Mandate ----------
const LAENDER = {"Schleswig-Holstein":"SH","Mecklenburg-Vorpommern":"MV","Hamburg":"HH","Niedersachsen":"NI","Bremen":"HB","Brandenburg":"BB","Sachsen-Anhalt":"ST","Berlin":"BE","Nordrhein-Westfalen":"NW","Sachsen":"SN","Hessen":"HE","Thüringen":"TH","Rheinland-Pfalz":"RP","Bayern":"BY","Baden-Württemberg":"BW","Saarland":"SL"};
const GRENZEN = [[11,"SH"],[17,"MV"],[23,"HH"],[53,"NI"],[55,"HB"],[65,"BB"],[73,"ST"],[85,"BE"],[149,"NW"],[165,"SN"],[187,"HE"],[195,"TH"],[210,"RP"],[257,"BY"],[295,"BW"],[299,"SL"]];
const wahlkreise = await lies(new URL("wahlkreise.json", ZIEL));
const norm = s => s.toLowerCase().replace(/ß/g, "ss").replace(/ı/g, "i").replace(/ł/g, "l").replace(/ø/g, "o").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
const nameAus = label => label.replace(/ \(Bundestag.*$/, "").trim();
const heute = new Date().toISOString().slice(0, 10);

const mandate = (await lies(new URL("mandate.json", CACHE))).map(m => {
  const e = m.electoral_data || {}, wkr = parseInt(e.constituency?.label) || null;
  const liste = (e.electoral_list?.label || "").replace(/ \(Bundestag.*$/, "").replace(/^Landesliste /, "");
  const mitglied = (m.fraction_membership || []).slice().sort((a, b) => (b.valid_from || "").localeCompare(a.valid_from || ""))[0];
  const direkt = e.mandate_won === "constituency";
  return {mandat: m.id, name: nameAus(m.politician.label), fraktion: fraktion(mitglied?.fraction?.label || mitglied?.label) || "fraktionslos",
    ende: m.end_date && m.end_date < heute ? m.end_date : null, direkt, wkr: direkt ? wkr : null,
    land: LAENDER[liste] || (wkr ? GRENZEN.find(([bis]) => wkr <= bis)?.[1] : null) || null};
});

// ---------- Protokolle ----------
const ENT = {amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " "};
const klar = s => s.replace(/<[^>]+>/g, "").replace(/&(#x?[\da-f]+|\w+);/gi, (a, b) => b[0] === "#" ? String.fromCodePoint(b[1] === "x" ? parseInt(b.slice(2), 16) : +b.slice(1)) : ENT[b] ?? a)
  .replace(/[\s ]+/g, " ").trim();
const feld = (x, tag) => klar(x.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] || "");

function titelVon(block) {
  const kopf = block.split("<rede ")[0];
  const absatz = k => [...kopf.matchAll(new RegExp(`<p klasse="${k}"[^>]*>([\\s\\S]*?)</p>`, "g"))].map(m => klar(m[1])).filter(Boolean);
  const fett = absatz("T_fett"), nas = absatz("T_NaS");
  if (/^Aktuelle Stunde$/.test(fett[0]) && fett[1]) return `Aktuelle Stunde: ${fett[1]}`;
  return (fett[0] || nas[0] || "").replace(/^[–\-:\s]+/, "").replace(/^(?:[a-z]\)|[IVX]+(?:\.\w+)?|\d+\.?)\s+(?=\p{L})/u, "").replace(/^hier: /, "")
    .replace(/^(?:Erste|Zweite|Dritte)[^–]*? Beratung[^–]*? Entwurfs eines (?:… |\p{L}+ )?Gesetzes /u, "Gesetz ")
    .replace(/^(?:Zweite und dritte|Erste|Zweite) Beratung[^–]*?Entwurfs eines /, "Entwurf eines ");
}

const redner = new Map(), reden = [];
const dateien = (await readdir(new URL("btp/", CACHE))).filter(f => f.endsWith(".xml")).sort();
for (const datei of dateien) {
  const xml = await readFile(new URL(`btp/${datei}`, CACHE), "utf8"), sitzung = datei.slice(0, 5);
  const [t, m, j] = xml.match(/sitzung-datum="([\d.]+)"/)[1].split(".");
  const datum = `${j}-${m.padStart(2, "0")}-${t.padStart(2, "0")}`;
  for (const top of xml.matchAll(/<tagesordnungspunkt\b([^>]*)>([\s\S]*?)<\/tagesordnungspunkt>/g)) {
    const topId = klar(top[1].match(/top-id="([^"]*)"/)?.[1] || ""), titel = titelVon(top[2]) || topId;
    for (const r of top[2].matchAll(/<rede id="([^"]+)"[^>]*>([\s\S]*?)<\/rede>/g)) {
      let haupt = null, aktiv = null; const absaetze = [];
      // Zwischenfragen und Worte des Präsidiums stehen im selben <rede>-Block. Nur der Text der Person zählt, die das Wort hat.
      for (const teil of r[2].matchAll(/<(p|name|kommentar)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
        if (teil[1] === "kommentar") continue;
        if (teil[1] === "name") { aktiv = null; continue; }
        if (/klasse="redner"/.test(teil[2])) {
          const x = teil[3], id = x.match(/<redner id="([^"]+)"/)?.[1].split(" ")[0]; // vereinzelt stehen zwei Kennungen im Protokoll, die erste ist die der Stammdaten
          aktiv = id;
          if (!haupt && id) haupt = id;
          if (id && !redner.has(id)) redner.set(id, {id, titel: feld(x, "titel"), vorname: feld(x, "vorname"),
            nachname: [feld(x, "namenszusatz"), feld(x, "nachname")].filter(Boolean).join(" "), ortszusatz: feld(x, "ortszusatz"), fraktion: null});
          const f = fraktion(feld(x, "fraktion"));
          if (id && f) redner.get(id).fraktion = f;
          continue;
        }
        if (aktiv && aktiv === haupt) { const s = klar(teil[3]); if (s) absaetze.push(s); }
      }
      if (!haupt || !absaetze.length) continue;
      const text = absaetze.join("\n"), woerter = text.split(/\s+/).length;
      reden.push({id: r[1], redner_id: haupt, datum, sitzung, top: titel, text, woerter, link: `https://dserver.bundestag.de/btp/21/${sitzung}.pdf`});
    }
  }
}

// In den Haushaltswochen steht oft nur „Einzelplan 16“. Der Name des Ressorts kommt dann aus den übrigen Titeln.
const plan = new Map();
for (const r of reden) { const m = r.top.match(/^Einzelplan (\d\d) \S/); if (m) plan.set(m[1], r.top); }
for (const r of reden) { const m = r.top.match(/^Einzelplan (\d\d)$/); if (m && plan.has(m[1])) r.top = plan.get(m[1]); }

// ---------- Mitglieder: amtliche Stammdaten des Bundestages, dazu die Mandate von abgeordnetenwatch.de für die Abstimmungen ----------
const stammXml = await readFile(new URL("stamm/MDB_STAMMDATEN.XML", CACHE), "utf8");
const isoTag = d => d ? d.split(".").reverse().join("-") : null;
const mdb = new Map(), namen = new Map();
for (const [, x] of stammXml.matchAll(/<MDB>([\s\S]*?)<\/MDB>/g)) {
  const wp = [...x.matchAll(/<WAHLPERIODE>([\s\S]*?)<\/WAHLPERIODE>/g)].map(m => m[1]).find(w => feld(w, "WP") === "21");
  if (!wp) continue;
  const id = feld(x, "ID"), alle = [...x.matchAll(/<NAME>([\s\S]*?)<\/NAME>/g)].map(m => m[1]);
  const n = alle.find(y => !feld(y, "HISTORIE_BIS")) || alle.at(-1), ende = isoTag(feld(wp, "MDBWP_BIS"));
  const direkt = /Direkt/.test(feld(wp, "MANDATSART")), wkr = +feld(wp, "WKR_NUMMER") || null;
  const frak = [...wp.matchAll(/<INSTITUTION>([\s\S]*?)<\/INSTITUTION>/g)].map(m => m[1]).filter(i => /^Fraktion/.test(feld(i, "INSART_LANG")))
    .sort((p, q) => (isoTag(feld(q, "MDBINS_VON")) || "").localeCompare(isoTag(feld(p, "MDBINS_VON")) || ""))[0];
  const nachname = y => [feld(y, "ADEL"), feld(y, "PRAEFIX"), feld(y, "NACHNAME")].filter(Boolean).join(" ");
  mdb.set(id, {id, titel: feld(n, "AKAD_TITEL"), vorname: feld(n, "VORNAME"), nachname: nachname(n), ortszusatz: feld(n, "ORTSZUSATZ"),
    fraktion: (frak && (ende || !feld(frak, "MDBINS_BIS")) && fraktion(feld(frak, "INS_LANG"))) || "fraktionslos",
    ende: ende && ende < heute ? ende : null, wkr: direkt ? wkr : null, land: feld(wp, "LISTE") || feld(wp, "WKR_LAND") || null, mandat: null});
  namen.set(id, alle.map(y => norm(`${feld(y, "VORNAME")} ${nachname(y)}`)));
}
const vergeben = new Set(), ohneMandat = [];
const ascii = t => t.replace(/oe/g, "o").replace(/ae/g, "a").replace(/ue/g, "u");
function zuordnen(pruefe) {
  for (const m of mandate) {
    if (vergeben.has(m.mandat)) continue;
    const c = [...mdb.values()].filter(p => !p.mandat && pruefe(norm(m.name), namen.get(p.id), m, p));
    const eng = c.length > 1 ? c.filter(p => p.fraktion === m.fraktion) : c;
    if (eng.length === 1) { eng[0].mandat = m.mandat; vergeben.add(m.mandat); }
  }
}
zuordnen((n, alle) => alle.includes(n));
zuordnen((n, alle) => alle.some(x => ascii(x) === ascii(n)));
zuordnen((n, alle, m, p) => m.fraktion === p.fraktion && alle.some(x => { const v = x.split(" "), w = n.split(" "); return v.at(-1) === w.at(-1) && v.slice(0, -1).some(y => w.slice(0, -1).includes(y)); }));
// Ganz neue Mitglieder fehlen in den Stammdaten manchmal noch: dann Name und Fraktion aus Protokoll und Mandatsdaten
for (const m of mandate) if (!vergeben.has(m.mandat)) {
  const r = [...redner.values()].find(r => !mdb.has(r.id) && norm(`${r.vorname} ${r.nachname}`) === norm(m.name));
  if (!r && m.ende) { ohneMandat.push(m.name); continue; }
  const w = m.name.split(" "), id = r?.id || `aw-${m.mandat}`;
  mdb.set(id, {...m, id, titel: r?.titel || "", vorname: r?.vorname || w.slice(0, -1).join(" "), nachname: r?.nachname || w.at(-1), ortszusatz: r?.ortszusatz || ""});
  ohneMandat.push(`${m.name} (ergänzt als ${id})`);
}
const redendeIds = new Set(reden.map(r => r.redner_id));
const ohne = [...redner.values()].filter(r => redendeIds.has(r.id) && !mdb.has(r.id));
const nachMandat = new Map([...mdb.values()].filter(m => m.mandat).map(m => [m.mandat, m]));

// Nur Reden von Mitgliedern dieses Bundestags; Regierungsmitglieder ohne Mandat und Gäste bleiben außen vor
const gueltig = reden.filter(r => mdb.has(r.redner_id)).sort((a, b) => a.datum.localeCompare(b.datum) || a.id.localeCompare(b.id));
const proMdb = new Map([...mdb.keys()].map(id => [id, []]));
for (const r of gueltig) { r.themen = themenVon(r.top, r.text, r.woerter); proMdb.get(r.redner_id).push(r); }

// ---------- Abstimmungen ----------
const VOTUM = {yes: "ja", no: "nein", abstain: "enthalten", no_show: "nicht abgegeben"};
const HTML = s => klar((s || "").replace(/<\/p>/g, " "));
const polls = (await lies(new URL("polls.json", CACHE))).map(p => ({id: String(p.id), datum: p.field_poll_date, titel: p.label, felder: (p.field_topics || []).map(t => t.label),
  url: p.abgeordnetenwatch_url.replace("//api.", "//www.")})).sort((a, b) => b.datum.localeCompare(a.datum) || b.id - a.id);
for (const p of polls) {
  const [thema, sache, von, richtung] = EINORDNUNG[p.id] || [THEMA_AUTOMATISCH.find(([t]) => p.felder.includes(t))?.[1] || SONSTIGES, null, null, null];
  Object.assign(p, {thema, sache, von, richtung, voten: new Map(), mutterschutz: new Set()});
  for (const v of await lies(new URL(`votes/${p.id}.json`, CACHE))) if (VOTUM[v.vote]) {
    p.voten.set(v.mandate.id, VOTUM[v.vote]);
    if (v.vote === "no_show" && /maternity|mutterschutz/i.test(`${v.reason_no_show} ${v.reason_no_show_other}`)) p.mutterschutz.add(v.mandate.id);
  }
}
const zaehle = voten => { const z = {ja: 0, nein: 0, enthalten: 0, "nicht abgegeben": 0}; for (const v of voten) z[v]++; return z; };
// Teilnahme: gezählt werden nur Abstimmungen, zu denen die Quelle die Person als Mitglied führt. Mutterschutz zählt nicht als versäumt.
function teilnahme(mandat) {
  const alle = polls.filter(p => p.voten.has(mandat)), mutterschutz = alle.filter(p => p.mutterschutz.has(mandat)).length;
  return {moeglich: alle.length - mutterschutz, abgegeben: alle.filter(p => p.voten.get(mandat) !== "nicht abgegeben").length, mutterschutz};
}

// Passende Redestelle zu einer Abstimmung: Der Titel der Debatte muss die prägenden (seltenen) Wörter des Abstimmungstitels enthalten.
// Die Regel ist streng. Lieber keine Stelle als eine aus einer Debatte über etwas anderes.
const FUELL = /^(antr[aä]g|gesetz|entwurf|änder|bundes(tag|reg)|fraktion|deutsch|abstimm|beteilig|einsatz|fortsetz|verlänger|mandat|bewaffnet|streitkr|linken?$|grünen?$|beschluss|entschließ|einführ|ablehn|zurückweis|keine|weiter|europäisch|union|international|abgeordnet|modernisier|stärk|verbesser|reform|abschaff|beibehalt|bekämpf|neue|besser|schutz|organisiert|erste|zweite|dritte|vierte|große|umfassend|jahre?n?$)/i;
const stamm = w => w.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").slice(0, 10);
const begriffe = t => new Set((t.match(/[\p{L}]{4,}/gu) || []).filter(w => /^\p{Lu}/u.test(w) && !FUELL.test(w)).map(stamm));
const tage = (x, y) => Math.abs(new Date(x) - new Date(y)) / 864e5;
const titelListe = [...new Set(gueltig.map(r => r.top))], titelZahl = new Map();
for (const t of titelListe) for (const b of begriffe(t)) titelZahl.set(b, (titelZahl.get(b) || 0) + 1);
const gewicht = b => Math.log(titelListe.length / (titelZahl.get(b) || 1));
function redestelle(p, liste) {
  const ziel = p.begriffe ??= [...begriffe(p.titel.replace(/\((Beschluss|Antrag|Änderung|Entschließ|Zweite)[^)]*\)/g, ""))];
  const gesamt = p.gesamt ??= ziel.reduce((n, b) => n + gewicht(b), 0);
  if (!gesamt) return [];
  let best = null;
  for (const r of liste) {
    if (tage(r.datum, p.datum) > 270 || (/^Einzelplan/.test(r.top) && !/Etat|aushalt/.test(p.titel))) continue;
    r.topBegriffe ??= begriffe(r.top);
    const treffer = ziel.filter(b => r.topBegriffe.has(b)), anteil = treffer.reduce((n, b) => n + gewicht(b), 0) / gesamt;
    if (anteil < .5) continue;
    for (const x of (r.absaetze ??= r.text.split("\n").filter(t => t.length > 120).map(t => ({t, b: begriffe(t)})))) {
      const n = treffer.filter(b => x.b.has(b)).length;
      if (!n) continue;
      const punkte = 4 * anteil + n + (r.datum === p.datum ? 1 : 0) - tage(r.datum, p.datum) / 270;
      if (!best || punkte > best.punkte) best = {punkte, text: x.t, rede_id: r.id, datum: r.datum, top: r.top, link: r.link, sprache: "de"};
    }
  }
  if (!best) return [];
  const {punkte, ...rest} = best;
  return [rest];
}

// ---------- Schreiben ----------
for (const o of ["profil", "reden", "rede", "abstimmungen", "wahlkreis", "suche"]) {
  await rm(new URL(o, ZIEL), {recursive: true, force: true});
  await mkdir(new URL(o, ZIEL), {recursive: true});
}
const liste = [];
let stellen = 0;
for (const m of mdb.values()) {
  const r = proMdb.get(m.id).slice().reverse(), wkrName = m.wkr ? wahlkreise[m.wkr] : null;
  const nachname = m.nachname + (m.ortszusatz ? ` ${m.ortszusatz}` : "");
  liste.push({id: m.id, land: "DE", titel: m.titel, vorname: m.vorname, nachname, partei: m.fraktion, fraktion: m.fraktion, familie: FAMILIE[m.fraktion],
    wkr_nummer: m.wkr ? String(m.wkr) : null, wkr_name: wkrName, wkr_land: m.land, reden: r.length, ...(m.ende ? {ende: m.ende} : {})});
  const themen = {};
  for (const x of r) for (const t of x.themen) themen[t] = (themen[t] || 0) + 1;
  await schreib(`profil/${m.id}`, {id: m.id, land: "DE", vorname: m.vorname, nachname, titel: m.titel, partei: m.fraktion, parlament: "Bundestag", ende: m.ende,
    aktuell: {wkr_nummer: m.wkr ? String(m.wkr) : null, wkr_name: wkrName, wkr_land: m.land, fraktion: m.fraktion, familie: FAMILIE[m.fraktion]},
    reden: r.length, woerter: r.reduce((n, x) => n + x.woerter, 0), von: r.at(-1)?.datum ?? null, bis: r[0]?.datum ?? null,
    teilnahme: m.mandat ? teilnahme(m.mandat) : null, ohne_thema: r.filter(x => !x.themen.length).length,
    themen: Object.entries(themen).map(([thema, reden]) => ({thema, reden})).sort((a, b) => b.reden - a.reden)});
  await schreib(`reden/${m.id}`, r.map(x => ({id: x.id, datum: x.datum, top: x.top, woerter: x.woerter, link: x.link, anfang: x.text.replace(/\n/g, " ").slice(0, 260), themen: x.themen})));
  await schreib(`rede/${m.id}`, Object.fromEntries(r.map(x => [x.id, x.text])));
  const voten = {}, stellenDazu = {};
  for (const p of polls) if (p.voten.has(m.mandat)) {
    voten[p.id] = p.mutterschutz.has(m.mandat) ? "mutterschutz" : p.voten.get(m.mandat);
    const [stelle] = redestelle(p, r);
    if (stelle) { stellenDazu[p.id] = stelle; stellen++; }
  }
  await schreib(`abstimmungen/${m.id}`, {voten, stellen: stellenDazu});
}
const quoten = [...mdb.values()].filter(m => m.mandat && !m.ende).map(m => teilnahme(m.mandat)).filter(t => t.moeglich);
await schreib("abstimmungsliste", {teilnahme_schnitt: Math.round(1000 * quoten.reduce((n, t) => n + t.abgegeben / t.moeglich, 0) / quoten.length) / 10,
  abstimmungen: polls.map(p => ({id: p.id, datum: p.datum, titel: p.titel, url: p.url, thema: p.thema, sache: p.sache, von: p.von, richtung: p.richtung, gesamt: zaehle(p.voten.values())}))});
liste.sort((a, b) => a.nachname.localeCompare(b.nachname, "de") || a.vorname.localeCompare(b.vorname, "de"));
await schreib("abgeordnete", liste);

for (const nr of Object.keys(wahlkreise)) {
  const land = GRENZEN.find(([bis]) => +nr <= bis)[1], direkt = liste.filter(m => m.wkr_nummer === nr && !m.ende);
  await schreib(`wahlkreis/${nr}`, {wahlkreis: nr, bundesland: land, direkt: direkt.map(({id, titel, vorname, nachname, fraktion}) => ({id, titel, vorname, nachname, fraktion})),
    abstimmungen: polls.slice(0, 6).map(p => ({id: p.id,
      direkt: Object.fromEntries(direkt.map(d => [d.id, p.voten.get(mdb.get(d.id).mandat)]).filter(x => x[1])),
      bundesland: zaehle([...p.voten].filter(([id]) => nachMandat.get(id)?.land === land).map(x => x[1]))}))});
}

const quartal = d => `${d.slice(0, 4)} Q${Math.ceil(+d.slice(5, 7) / 3)}`;
const perioden = [...new Set(gueltig.map(r => quartal(r.datum)))].sort(), summe = {};
const fraktionVon = r => mdb.get(r.redner_id).fraktion;
for (const r of gueltig) { const k = `${fraktionVon(r)}|${quartal(r.datum)}`; summe[k] = (summe[k] || 0) + r.woerter; }
const jeFraktion = liste => { const n = {}; for (const r of liste) n[fraktionVon(r)] = (n[fraktionVon(r)] || 0) + 1; return n; };
const themenListe = Object.keys(THEMEN).map(thema => { const l = gueltig.filter(r => r.themen.includes(thema)); return {thema, reden: l.length, fraktionen: jeFraktion(l)}; });
await schreib("themen", {"": themenListe, DE: themenListe, ohne: gueltig.filter(r => !r.themen.length).length, fraktionen: jeFraktion(gueltig)});
await schreib("trends", {DE: Object.fromEntries(Object.keys(THEMEN).map(thema => {
  const w = {};
  for (const r of gueltig) if (r.themen.includes(thema)) { const k = `${fraktionVon(r)}|${quartal(r.datum)}`; w[k] = (w[k] || 0) + r.woerter; }
  return [thema, {thema, land: "DE", perioden, reihen: ["CDU/CSU", "SPD", "Grüne", "Linke", "AfD"].map(f => ({fraktion: f, familie: FAMILIE[f],
    werte: perioden.map(p => summe[`${f}|${p}`] ? Math.round(1000 * (w[`${f}|${p}`] || 0) / summe[`${f}|${p}`]) / 10 : null)}))}];
}))});

// Suchindex: Wortstamm (6 Zeichen) -> Reden, aufgeteilt nach den ersten zwei Zeichen, damit der Browser nur wenig laden muss
const suchstamm = w => w.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").slice(0, 6);
const index = new Map();
gueltig.forEach((r, i) => { for (const s of new Set((`${r.top} ${r.text}`.match(/[a-zäöüß\d]{4,}/gi) || []).map(suchstamm))) { if (!index.has(s)) index.set(s, []); index.get(s).push(i); } });
const teile = {};
for (const [s, l] of index) if (l.length < gueltig.length * .4) (teile[s.slice(0, 2)] ??= {})[s] = l.map((x, i) => i ? x - l[i - 1] : x);
for (const [k, d] of Object.entries(teile)) await schreib(`suche/_${k}`, d);
await schreib("suche/reden", gueltig.map(r => [r.id, r.redner_id, r.datum, r.sitzung, r.woerter]));

await schreib("stand", {reden: gueltig.length, abgeordnete: liste.filter(m => !m.ende).length, sitzungen: dateien.length, abstimmungen: polls.length,
  von: gueltig[0].datum, bis: gueltig.at(-1).datum,
  laender: [{land: "DE", name: "Deutschland", parlament: "Bundestag", sprache: "de", reden: gueltig.length, von: gueltig[0].datum, bis: gueltig.at(-1).datum}], familien: {}, ki: false});

// ---------- Prüfbericht ----------
const direktMandate = liste.filter(m => m.wkr_nummer && !m.ende);
console.log(JSON.stringify({sitzungen: dateien.length, redenGesamt: reden.length, redenMdB: gueltig.length, aktiveMdB: liste.filter(m => !m.ende).length, ausgeschieden: liste.filter(m => m.ende).length,
  direkt: direktMandate.length, doppelteWkr: direktMandate.length - new Set(direktMandate.map(m => m.wkr_nummer)).size, ohneLand: liste.filter(m => !m.wkr_land).map(m => m.nachname),
  ohneReden: liste.filter(m => !m.reden).map(m => `${m.vorname} ${m.nachname}`), mandateOhneStammdaten: ohneMandat, stammdatenOhneVoten: [...mdb.values()].filter(m => !m.mandat).map(m => `${m.vorname} ${m.nachname} ${m.fraktion} ${m.ende}`), fraktionen: liste.filter(m => !m.ende).reduce((o, m) => (o[m.fraktion] = (o[m.fraktion] || 0) + 1, o), {}),
  rednerOhneMandat: ohne.map(r => `${r.vorname} ${r.nachname} (${r.fraktion ?? "Regierung/Gast"}, ${reden.filter(x => x.redner_id === r.id).length})`),
  ohneThema: gueltig.filter(r => !r.themen.length).length, themen: themenListe, polls: polls.length, nichtEingeordnet: polls.filter(p => !p.richtung).map(p => `${p.id} ${p.titel}`), pollsOhneVoten: polls.filter(p => p.voten.size < 600).map(p => `${p.titel}: ${p.voten.size}`), redestellen: stellen}, null, 1));
