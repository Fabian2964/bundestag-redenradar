// Redenradar – Leseroberfläche. Reines JavaScript, keine Bibliotheken.
// Statische Fassung mit vorberechneten JSON-Dateien im Ordner data/ (erzeugt von werkzeug/bauen.mjs).
{
const $ = s => document.querySelector(s);
const inhalt = $("#inhalt");
const STATISCH = !!window.REDENRADAR_STATISCH;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
// Farben: Bundestagsfraktionen in ihren üblichen Farben, alle anderen nach europäischer Parteienfamilie
const FARBE = {"CDU/CSU":"var(--cdu)","SPD":"#e3000f","Grüne":"#34a853","FDP":"#f5c400","AfD":"#009ee0","Linke":"#be3075","BSW":"#7d254f"};
const FAM = {EVP:"#3d7ec9",SD:"#e3000f",RENEW:"#f5b400",GRUENE:"#34a853",LINKE:"#9b1b30",EKR:"#1d4e89",PFE:"#5b2a86",ESN:"#7a4b26",OHNE:"#8e8e93"};
const LANDFARBE = {DE:"var(--cdu)",AT:"#e4002b",FR:"#0055a4",PL:"#34a853",EU:"#f5b400"};
const SPRACHE = {fr:"Französischen",pl:"Polnischen",en:"Englischen",it:"Italienischen",es:"Spanischen",nl:"Niederländischen",pt:"Portugiesischen"};
const EUGRUPPE = {EPP:"EVP",SD:"S&D",RENEW:"Renew",GREEN_EFA:"Grüne/EFA",GUE_NGL:"Linke",ECR:"EKR",PFE:"PfE",ESN:"ESN",NI:"fraktionslos"};
const fname = (f, land) => land === "EU" ? (EUGRUPPE[f] || f || "") : (f || "");
const farbe = (f, fam) => FARBE[f] || FAM[fam] || "#8e8e93";
const punkt = (f, fam) => (f || fam) ? `<span class="punkt" style="background:${farbe(f, fam)}"></span>` : "";
const datum = (d, kurz) => d ? new Date(d.slice(0, 10) + "T12:00:00").toLocaleDateString("de-DE", kurz ? {day:"numeric", month:"short", year:"numeric"} : {day:"numeric", month:"long", year:"numeric"}) : "";
const kuerze = (t, n) => t.length <= n ? t : t.slice(0, t.lastIndexOf(" ", n)) + " …";
const zahl = n => Number(n || 0).toLocaleString("de-DE");
const CHEVRON = `<svg class="chevron" viewBox="0 0 8 13" aria-hidden="true"><path d="M1.5 1.5l5 5-5 5"/></svg>`;
const VOTUM = {"ja":"v-ja","nein":"v-nein","enthalten":"v-enthalten"};
let STAND = {laender: [], familien: {}};
let LAND = "DE";  // Länderfilter auf der Startseite: Bundestag ist Standard, Europa ein Zusatz
const parlament = l => (STAND.laender.find(x => x.land === l) || {}).parlament || l;
const kurzname = l => l === "EU" ? "EU-Parlament" : (STAND.laender.find(x => x.land === l) || {}).name || l;

// ---------- Datenzugriff ----------
const cache = {};
const j = name => cache[name] ??= fetch(`data/${name}.json`).then(r => { if (!r.ok) throw new Error("Nicht gefunden"); return r.json(); });

async function api(pfad, opt) {
  if (STATISCH) return statisch(pfad, opt);
  const r = await fetch(pfad, opt);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Fehler ${r.status}`);
  return r.json();
}

async function statisch(pfad, opt) {
  const u = new URL(pfad, "http://x"), p = u.pathname.split("/").filter(Boolean).slice(1).map(decodeURIComponent), q = u.searchParams;
  if (p[0] === "stand") return j("stand");
  if (p[0] === "themen") return (await j("themen"))[q.get("land") || ""] || [];
  if (p[0] === "trends") return (await j("trends"))[q.get("land") || "DE"]?.[q.get("thema")];
  if (p[0] === "vergleich") return (await j("vergleich"))[q.get("thema")];
  if (p[0] === "reden") { const text = (await j(`rede/${p[1]}`))[p[2]]; if (!text) throw new Error("Nicht gefunden"); return {text}; }
  if (p[0] === "abgeordnete" && !p[1]) {
    const s = (q.get("q") || "").trim().toLowerCase(), l = q.get("land");
    return (await j("abgeordnete")).filter(m => (!m.ende || s) && (!l || m.land === l) && (!s || `${m.vorname} ${m.nachname}`.toLowerCase().includes(s)
      || (m.wkr_name || "").toLowerCase().includes(s) || m.wkr_nummer === s)).slice(0, +(q.get("limit") || 25));
  }
  if (p[0] === "abgeordnete" && p[2] === "reden") {
    const t = q.get("thema");
    return (await j(`reden/${p[1]}`)).filter(r => !t || r.themen.includes(t));
  }
  if (p[0] === "abgeordnete" && p[2] === "abstimmungen") return j(`abstimmungen/${p[1]}`);
  if (p[0] === "abgeordnete") return j(`profil/${p[1]}`);
  if (p[0] === "frage") return stichwortSuche(JSON.parse(opt.body));
  throw new Error("Unbekannte Anfrage");
}

// Stichwortsuche über alle Reden. Der Index ist nach Wortanfängen aufgeteilt, geladen wird nur, was die Anfrage braucht.
const suchstamm = w => w.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").slice(0, 6);
const STOPP = new Set("wird werden wurde wurden gesagt sagen sagt dazu über eine einer einen eines einem dass oder aber auch wann warum welche welcher welches nicht noch mehr sehr haben sind sein ihre ihrer seine diese dieser dieses gibt steht stehen streiten fraktion fraktionen parlament bundestag abgeordnete abgeordneten".split(" "));
async function stichwortSuche(f) {
  const staemme = [...new Set((f.frage.match(/[a-zäöüß\d]{4,}/gi) || []).filter(w => !STOPP.has(w.toLowerCase())).map(suchstamm))];
  if (!staemme.length) return {antwort: null, belege: [], hinweis: "Bitte mindestens ein Stichwort mit vier oder mehr Buchstaben eingeben, etwa „Rentenniveau“."};
  const [reden, mdbs, ...teile] = await Promise.all([j("suche/reden"), j("abgeordnete"), ...staemme.map(w => j(`suche/_${w.slice(0, 2)}`).catch(() => ({})))]);
  const punkte = new Map();
  staemme.forEach((w, i) => {
    const l = teile[i][w]; if (!l) return;
    const gewicht = Math.log(1 + reden.length / l.length);
    let nr = 0; for (const d of l) { nr += d; punkte.set(nr, (punkte.get(nr) || 0) + gewicht); }
  });
  const treffer = [...punkte].map(([nr, p]) => ({r: reden[nr], p})).filter(({r}) => (!f.mdb || r[1] === f.mdb) && (!f.von || r[2] >= f.von) && (!f.bis || r[2] <= f.bis))
    .sort((x, y) => y.p - x.p || y.r[2].localeCompare(x.r[2]));
  const person = new Map(mdbs.map(m => [m.id, m])), belege = [], gesehen = new Set();
  for (const {r: [id, redner, datum, sitzung]} of treffer) {
    if (belege.length === 8) break;
    if (!f.mdb && gesehen.has(redner)) continue;
    const text = (await j(`rede/${redner}`))[id] || "";
    const zahlIn = t => { const st = new Set((t.match(/[a-zäöüß\d]{4,}/gi) || []).map(suchstamm)); return staemme.filter(w => st.has(w)).length; };
    const beste = text.split("\n").map(t => ({t, n: zahlIn(t)})).sort((x, y) => y.n - x.n || y.t.length - x.t.length)[0];
    if (!beste?.n) continue;
    gesehen.add(redner);
    const m = person.get(redner);
    belege.push({zitat: beste.t, rede_id: id, redner_id: redner, name: mdbName(m), fraktion: m.fraktion, familie: m.familie, land: "DE", datum, link: `https://dserver.bundestag.de/btp/21/${sitzung}.pdf`});
  }
  return {antwort: null, belege, hinweis: treffer.length ? `${treffer.length === 1 ? "Eine Rede enthält" : `${zahl(treffer.length)} Reden enthalten`} mindestens eines Ihrer Stichworte. Gezeigt werden die passendsten Stellen${f.mdb ? "" : ", je Person eine"}.` : ""};
}

// Suche nach Bedeutung: findet auch Stellen, die andere Wörter benutzen. Modell und Vektoren werden erst bei der ersten Anfrage geladen.
const BEDEUTUNG_MB = 57;
let bedeutungBereit = false;
async function bedeutungsSuche(f, fortschritt) {
  const m = await import("./bedeutung.mjs");
  await m.vorbereiten(fortschritt);
  bedeutungBereit = true;
  const [reden, mdbs] = await Promise.all([j("suche/reden"), j("abgeordnete")]);
  if (await m.anzahlReden() !== reden.length) throw new Error("Die Daten wurden gerade aktualisiert. Bitte laden Sie die Seite neu.");
  const treffer = await m.suche(f.frage, i => (!f.mdb || reden[i][1] === f.mdb) && (!f.von || reden[i][2] >= f.von) && (!f.bis || reden[i][2] <= f.bis));
  const person = new Map(mdbs.map(x => [x.id, x])), belege = [], gesehen = new Set();
  for (const t of treffer) {
    if (belege.length === 8) break;
    const [id, redner, datum, sitzung] = reden[t.rede], schluessel = f.mdb ? id : redner;
    if (gesehen.has(schluessel)) continue;
    gesehen.add(schluessel);
    const zitat = m.passagen((await j(`rede/${redner}`))[id] || "")[t.stelle], p = person.get(redner);
    if (zitat) belege.push({zitat, rede_id: id, redner_id: redner, name: mdbName(p), fraktion: p.fraktion, familie: p.familie, land: "DE", datum, link: `https://dserver.bundestag.de/btp/21/${sitzung}.pdf`});
  }
  return {antwort: null, belege, hinweis: belege.length ? `Gezeigt werden die inhaltlich ähnlichsten Stellen${f.mdb ? ", je Rede eine" : ", je Person eine"}. Ein Programm wählt sie aus, sie können auch danebenliegen oder das Gegenteil vertreten.` : ""};
}

// Stichpunkte zu einer Rede, soweit es welche gibt
const kurzVon = person => j(`kurz/${person}`).catch(() => ({}));
const kurzHtml = (punkte, name) => punkte?.length ? `<div class="kurz"><b>${name ? `Die Rede von ${esc(name)}` : "Die Rede"} in Kürze</b><ul>${punkte.map(p => `<li>${esc(p)}</li>`).join("")}</ul><small>Von einer KI zusammengefasst, kann Fehler enthalten. Maßgeblich ist das Protokoll.</small></div>` : "";
const mitKurz = async r => { await Promise.all(r.belege.map(async b => { b.kurz = (await kurzVon(b.redner_id))[b.rede_id]; })); return r; };

const laden = () => `<p class="laden">Wird geladen …</p>`;
const fehler = e => `<p class="hinweis">Das hat nicht geklappt: ${esc(e.message)}</p>`;
const kopf = (titel, unter) => `<h1 class="titel">${esc(titel)}</h1>${unter ? `<p class="untertitel">${unter}</p>` : ""}`;

// Text mit Übersetzung: deutsche Fassung zuerst, Original zum Aufklappen
function zweisprachig(original, de, sprache, tag = "div") {
  if (!de) return `<${tag}>${esc(original)}</${tag}>`;
  return `<${tag}>${esc(de)}</${tag}><details class="original"><summary>Maschinelle Übersetzung aus dem ${esc(SPRACHE[sprache] || "Original")} · Original anzeigen</summary><${tag} lang="${esc(sprache || "")}">${esc(original)}</${tag}></details>`;
}

// ---------- Abgeordnete ----------
// Postleitzahl → Bundestagswahlkreis(e), Stand Wahlkreiseinteilung 2025 (Daten: OpenWahlkreisMap).
// Die Wahlkreisnummern sind nach Ländern geordnet; daraus ergibt sich das Bundesland für die Landeslisten.
const BUNDESLAENDER = [[11,"SH","Schleswig-Holstein"],[17,"MV","Mecklenburg-Vorpommern"],[23,"HH","Hamburg"],[53,"NI","Niedersachsen"],
  [55,"HB","Bremen"],[65,"BB","Brandenburg"],[73,"ST","Sachsen-Anhalt"],[85,"BE","Berlin"],[149,"NW","Nordrhein-Westfalen"],
  [165,"SN","Sachsen"],[187,"HE","Hessen"],[195,"TH","Thüringen"],[210,"RP","Rheinland-Pfalz"],[257,"BY","Bayern"],
  [295,"BW","Baden-Württemberg"],[299,"SL","Saarland"]];
const bundeslandVon = nr => BUNDESLAENDER.find(([bis]) => nr <= bis) || [];
let letztePlz = "", letzterWkr = ""; // für den Rückweg vom Profil
const BEISPIEL_PLZ = ["60311", "80807", "10117", "04420"];
const mdbName = m => [m.titel, m.vorname, m.nachname].filter(Boolean).join(" ");
const mdbZeile = (m, neben) => `<li><a class="zeile" href="#mdb/${esc(m.id)}">
      <div class="haupt">${esc(mdbName(m))}
        <div class="neben">${punkt(m.fraktion, m.familie)}${esc(fname(m.fraktion, m.land))}${m.land === "EU" && m.partei ? ` (${esc(m.partei)})` : ""} · ${neben ?? `${esc(m.land === "EU" ? "EU-Parlament" : parlament(m.land))}${m.wkr_name ? ` · ${esc(m.wkr_name)}` : ""}${m.ende ? " · ausgeschieden" : ""}`}</div></div>
      <span class="wert">${zahl(m.reden)}</span>${CHEVRON}</a></li>`;

async function bundestagAlle() {
  if (STATISCH) return (await j("abgeordnete")).filter(m => m.land === "DE" && !m.ende);
  return api(`/api/abgeordnete?q=&land=DE&limit=1000`);
}

async function plzErgebnis(plz) {
  const tabelle = await j("plz");
  const eintrag = tabelle[plz];
  if (eintrag == null) return `<p class="hinweis">Zur Postleitzahl ${esc(plz)} haben wir keinen Wahlkreis gefunden. Stimmt die Zahl?</p>`;
  const nrs = [].concat(eintrag);
  return (nrs.length > 1
    ? `<p class="hinweis">Die Postleitzahl ${esc(plz)} reicht über ${nrs.length} Wahlkreise. Welcher für Sie gilt, hängt von der Straße ab. Der erste ist der wahrscheinlichste.</p>`
    : "") + await wahlkreisErgebnis(nrs);
}

async function wahlkreisErgebnis(nrs) {
  const [namen, alle] = await Promise.all([j("wahlkreise"), bundestagAlle()]), [, kuerzel, land] = bundeslandVon(nrs[0]);
  let h = "";
  for (const nr of nrs) {
    const direkt = alle.filter(m => +m.wkr_nummer === nr);
    h += `<h2 class="kopfzeile">Bundestag · Wahlkreis ${nr} · ${esc(namen[nr] || "")}</h2>
      <ul class="gruppe">${direkt.map(m => mdbZeile(m, "Direkt gewählt")).join("")
        || `<li><p class="leer">${"Für diesen Wahlkreis ist derzeit niemand mit Direktmandat eingetragen. Seit der Wahlrechtsreform kann ein Wahlkreis ohne direkt gewählte Person bleiben."}</p></li>`}</ul>`;
    if (nr === nrs[0]) h += await abstimmungsUebersicht(nr, kuerzel, land);
  }
  const liste = alle.filter(m => m.wkr_land === kuerzel && !nrs.includes(+m.wkr_nummer));
  if (liste.length) h += `<h2 class="kopfzeile">Außerdem aus ${esc(land)}</h2>
      <ul class="gruppe">${liste.map(m => mdbZeile(m)).join("")}</ul>
      <p class="fussnote">Diese Abgeordneten vertreten ${esc(land)} über die Landesliste oder einen anderen Wahlkreis.</p>`;
  const eu = STAND.laender.some(l => l.land === "EU")
    ? (STATISCH ? (await j("abgeordnete")).filter(m => m.land === "EU" && m.wkr_name === "Deutschland")
                : await api(`/api/abgeordnete?q=Deutschland&land=EU&limit=200`)) : [];
  if (eu.length) h += `<h2 class="kopfzeile">Im EU-Parlament</h2>
      <ul class="gruppe">${eu.slice(0, 3).map(m => mdbZeile(m, "EU-Parlament")).join("")}
      ${eu.length > 3 ? `<li><button type="button" class="zeile mehr" data-eu-de>Alle ${eu.length} Abgeordneten aus Deutschland${CHEVRON}</button></li>` : ""}</ul>
      <p class="fussnote">Im EU-Parlament gibt es keine Wahlkreise; Deutschland wählt über bundesweite Listen. Wie die Parteien in Europa über dieselben Themen reden, zeigt <a href="#vergleich//europa">Europa im Vergleich</a>.</p>`;
  return h;
}

// ---------- Abstimmungen in der Sache ----------
// richtung 1: Ja = für die Vorlage; -1: Ja = gegen die Vorlage (Beschlussempfehlung, sie abzulehnen); null: noch nicht eingeordnet
const VOTUM_TEXT = {"ja": "Ja", "nein": "Nein", "enthalten": "Enthalten", "nicht abgegeben": "Nicht abgestimmt", "mutterschutz": "Mutterschutz"};
function haltung(votum, richtung) {
  if (!richtung || (votum !== "ja" && votum !== "nein")) return {text: VOTUM_TEXT[votum] || "Nicht abgestimmt", klasse: VOTUM[votum] || "v-nicht"};
  return (votum === "ja") === (richtung === 1) ? {text: "Dafür", klasse: "v-ja", art: "dafuer"} : {text: "Dagegen", klasse: "v-nein", art: "dagegen"};
}
const pille = h => `<span class="pille ${h.klasse}">${esc(h.text)}</span>`;
const inSache = (z, richtung) => richtung === -1 ? {...z, ja: z.nein, nein: z.ja} : z;
const zaehlText = (z, sache) => [["ja", sache ? "dafür" : "Ja"], ["nein", sache ? "dagegen" : "Nein"], ["enthalten", ""]].filter(([k]) => z[k])
  .map(([k, t]) => `${zahl(z[k])} ${k === "enthalten" ? (z[k] === 1 ? "Enthaltung" : "Enthaltungen") : t}`).join(" · ") || "keine Stimmen";
function stimmBalken(z, sache) {
  const n = (z.ja + z.nein + z.enthalten) || 1;
  return `<div class="stimmbalken" role="img" aria-label="${esc(zaehlText(z, sache))}">${[["ja", "v-ja"], ["nein", "v-nein"], ["enthalten", "v-enthalten"]]
    .filter(([k]) => z[k]).map(([k, c]) => `<i class="${c}" style="width:${(100 * z[k] / n).toFixed(1)}%"></i>`).join("")}</div>`;
}

async function abstimmungsUebersicht(nr, kuerzel, landname) {
  let d, polls;
  try { [d, {abstimmungen: polls}] = await Promise.all([j(`wahlkreis/${nr}`), j("abstimmungsliste")]); } catch { return ""; }
  if (!d.abstimmungen.length) return "";
  const einer = d.direkt.length === 1 ? d.direkt[0] : null, nach = new Map(polls.map(p => [p.id, p]));
  return `<h2 class="kopfzeile">So wurde zuletzt abgestimmt</h2>
    <ul class="gruppe">${d.abstimmungen.map(a => {
      const p = nach.get(a.id), g = inSache(p.gesamt, p.richtung), b = inSache(a.bundesland, p.richtung);
      return `<li class="abst"><div class="abst-kopf"><div>
          <div class="rede"><div class="datum">${esc(datum(p.datum))} · ${esc(p.thema)}</div></div>
          <h3>${esc(p.sache || p.titel)}</h3>${p.von ? `<div class="neben">${esc(p.von)}</div>` : ""}</div>
          ${einer && a.direkt[einer.id] ? pille(haltung(a.direkt[einer.id], p.richtung)) : ""}</div>
        ${stimmBalken(g, p.richtung)}
        <div class="neben">Bundestag: ${esc(zaehlText(g, p.richtung))}</div>
        ${b.ja + b.nein + b.enthalten ? `<div class="neben">Abgeordnete aus ${esc(landname)}: ${esc(zaehlText(b, p.richtung))}</div>` : ""}
      </li>`;
    }).join("")}
    ${einer ? `<li><a class="zeile" href="#mdb/${esc(einer.id)}/abstimmungen"><span class="haupt" style="color:var(--tint)">Alle Abstimmungen von ${esc(mdbName(einer))} nach Thema</span>${CHEVRON}</a></li>` : ""}</ul>
    <p class="fussnote">${einer ? `Rechts, wie ${esc(mdbName(einer))} zur genannten Vorlage gestimmt hat. ` : ""}Namentliche Abstimmungen, Quelle abgeordnetenwatch.de. Grün: für die Vorlage, rot: dagegen, grau: Enthaltung.</p>`;
}

// ---------- Angepinnte Abgeordnete: nur in diesem Browser gespeichert ----------
const PINS = "redenradar.pins";
const pins = () => { try { const p = JSON.parse(localStorage.getItem(PINS)); return Array.isArray(p) ? p : []; } catch { return []; } };
function pinUmschalten(id) {
  const p = pins(), neu = p.includes(id) ? p.filter(x => x !== id) : [...p, id];
  try { localStorage.setItem(PINS, JSON.stringify(neu)); } catch { return p.includes(id); }
  return neu.includes(id);
}
async function pinListe() {
  const p = pins();
  if (!p.length) return "";
  const alle = await j("abgeordnete"), da = p.map(id => alle.find(m => m.id === id)).filter(Boolean);
  if (!da.length) return "";
  const profile = await Promise.all(da.map(m => j(`profil/${m.id}`).catch(() => null)));
  return `<h2 class="kopfzeile">Angepinnt</h2><ul class="gruppe">${da.map((m, i) => mdbZeile(m, profile[i]?.bis ? `Letzte Rede ${esc(datum(profile[i].bis, true))}` : "Noch keine Rede")).join("")}</ul>
    <p class="fussnote">Nur in diesem Browser gespeichert.${mailZiel() ? ` <a href="#emails">E-Mails zu diesen Abgeordneten einstellen</a>` : ""}</p>`;
}

// ---------- E-Mails: Auswahl an ein eigenes, privates GitHub-Repository übergeben ----------
// Freigeschaltet wird das je Browser über #emails/<Konto>/<Repository>. Die Seite selbst kennt weder Konto noch Zugangsdaten:
// Sie öffnet bei GitHub ein ausgefülltes Formular, abgeschickt wird es dort vom angemeldeten Menschen.
const MAIL = "redenradar.emails", MAILTHEMEN = "redenradar.emailthemen";
const lokal = k => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const merke = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const mailZiel = () => /^[\w-]+\/[\w.-]+$/.test(lokal(MAIL)) ? lokal(MAIL) : "";
async function emailSeite(konto, repo) {
  if (konto && repo && /^[\w-]+\/[\w.-]+$/.test(`${konto}/${repo}`)) { merke(MAIL, `${konto}/${repo}`); history.replaceState(null, "", "#emails"); }
  const ziel = mailZiel(), zurueck = `<a class="zurueck" href="#start">‹ Abgeordnete</a>`;
  if (!ziel) { inhalt.innerHTML = `${zurueck}${kopf("E-Mails", "Benachrichtigungen sind in diesem Browser nicht eingerichtet.")}`; return; }
  const [alle, liste, t] = await Promise.all([j("abgeordnete"), j("abstimmungsliste"), j("themen")]);
  if (!location.hash.startsWith("#emails")) return;
  const themen = [...new Set([...t[""].map(x => x.thema), ...liste.abstimmungen.map(a => a.thema)])].filter(Boolean);
  const da = pins().map(id => alle.find(m => m.id === id)).filter(m => m && /^\d+$/.test(m.id));
  const wahl = new Set(lokal(MAILTHEMEN).split("|").filter(x => themen.includes(x)));
  inhalt.innerHTML = `${zurueck}${kopf("E-Mails", "Sie bekommen eine E-Mail, wenn angepinnte Abgeordnete zu Ihren Themen reden oder namentlich abstimmen.")}
    <h2 class="kopfzeile">Abgeordnete</h2>
    <ul class="gruppe">${da.map(m => mdbZeile(m)).join("") || `<li><p class="leer">Noch niemand angepinnt. Öffnen Sie ein Profil und tippen Sie auf „Anpinnen“.</p></li>`}</ul>
    <h2 class="kopfzeile">Themen</h2>
    <div class="chips umbruch" role="group" aria-label="Themen">${themen.map(x => `<button type="button" aria-pressed="${wahl.has(x)}" data-m="${esc(x)}">${esc(x)}</button>`).join("")}</div>
    <p class="fussnote" id="mail-themen"></p>
    <a class="knopf" id="mail-senden" target="_blank" rel="noopener noreferrer"></a>
    <p class="fussnote">Es öffnet sich ein ausgefülltes Formular bei GitHub. Schicken Sie es dort mit „Create“ ab. Kurz danach kommt eine Bestätigung mit Beispielen per E-Mail. Jede neue Auswahl ersetzt die vorherige.</p>`;
  const zeige = () => {
    $("#mail-themen").textContent = wahl.size ? "Reden, denen kein Thema zugeordnet ist, werden dann nicht gemeldet." : "Kein Thema ausgewählt: Sie werden zu allen Themen benachrichtigt.";
    const auswahl = JSON.stringify({abgeordnete: da.map(m => m.id), themen: [...wahl]});
    const a = $("#mail-senden");
    a.textContent = da.length ? "Auswahl bei GitHub speichern" : "Alle E-Mails abbestellen";
    a.href = `https://github.com/${ziel}/issues/new?title=Merkliste&body=${encodeURIComponent("Auswahl aus dem Redenradar. Bitte unverändert abschicken.\n\n```json\n" + auswahl + "\n```\n")}`;
  };
  inhalt.querySelectorAll("[data-m]").forEach(b => b.addEventListener("click", () => {
    const x = b.dataset.m, an = !wahl.has(x);
    an ? wahl.add(x) : wahl.delete(x);
    b.setAttribute("aria-pressed", an); merke(MAILTHEMEN, [...wahl].join("|")); zeige();
  }));
  zeige();
}

const ORT_WAHL = karte => `<div class="segment voll"><a href="#start"${karte ? "" : ` aria-current="page"`}>Suche</a><a href="#karte"${karte ? ` aria-current="page"` : ""}>Karte</a></div>`;
function start() {
  const chips = [["DE", "Bundestag"], ...STAND.laender.filter(l => l.land !== "DE").map(l => [l.land, kurzname(l.land)]), ["", "Alle"]];
  inhalt.innerHTML = `${kopf("Abgeordnete", "Wer vertritt Sie im Bundestag? Geben Sie Ihre Postleitzahl oder einen Namen ein, oder wählen Sie Ihr Gebiet auf der Karte.")}
    ${ORT_WAHL(false)}
    <form class="suchfeld" role="search" onsubmit="return false">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
      <input type="search" id="q-mdb" placeholder="Postleitzahl oder Name" aria-label="Postleitzahl oder Name" autocomplete="off" enterkeyhint="search">
    </form>
    ${chips.length > 2 ? `<details class="weitere"${LAND !== "DE" ? " open" : ""}><summary>Auch in anderen Parlamenten Europas suchen</summary>
      <div class="chips" role="group" aria-label="Parlament">${chips.map(([k, n]) => `<button type="button" aria-pressed="${k === LAND}" data-land="${k}">${esc(n)}</button>`).join("")}</div></details>` : ""}
    <div id="treffer" aria-live="polite"></div>
    ${STATISCH ? `<p class="fussnote">Beispiel-Postleitzahlen: ${BEISPIEL_PLZ.map(p => `<a href="#plz/${p}" data-plz="${p}">${p}</a>`).join(", ")}</p>` : `<p class="fussnote">Die Postleitzahlsuche gilt für den Bundestag.</p>`}`;
  const q = $("#q-mdb");
  let t, lauf = 0;
  const suche = async () => {
    const wert = q.value.trim(), nr = ++lauf;
    let h;
    if (!wert && LAND === "DE") h = await pinListe();
    else if (/^\d{5}$/.test(wert)) h = await plzErgebnis(wert).catch(fehler);
    else if (/^\d{1,4}$/.test(wert) && (!LAND || LAND === "DE")) h = `<p class="hinweis">Bitte alle fünf Ziffern der Postleitzahl eingeben.</p>`;
    else {
      const liste = await api(`/api/abgeordnete?q=${encodeURIComponent(wert)}&limit=25${LAND ? `&land=${LAND}` : ""}`).catch(() => []);
      h = `<ul class="gruppe">${liste.map(m => mdbZeile(m)).join("") || `<li><p class="leer">Niemand gefunden.</p></li>`}</ul>`;
    }
    if (nr !== lauf) return;
    $("#treffer").innerHTML = h;
    $("#treffer [data-eu-de]")?.addEventListener("click", () => {
      LAND = "EU"; q.value = "Deutschland"; letztePlz = "";
      const w = inhalt.querySelector("details.weitere"); if (w) w.open = true;
      inhalt.querySelectorAll("[data-land]").forEach(x => x.setAttribute("aria-pressed", x.dataset.land === LAND));
      history.replaceState(null, "", "#start"); suche();
    });
  };
  q.addEventListener("input", () => {
    if (/^\d+$/.test(q.value.trim())) q.value = q.value.trim().slice(0, 5);
    clearTimeout(t); t = setTimeout(suche, 150);
    letztePlz = /^\d{5}$/.test(q.value) ? q.value : "";
    history.replaceState(null, "", letztePlz ? `#plz/${letztePlz}` : "#start");
  });
  inhalt.querySelectorAll("[data-land]").forEach(b => b.addEventListener("click", () => {
    LAND = b.dataset.land;
    inhalt.querySelectorAll("[data-land]").forEach(x => x.setAttribute("aria-pressed", x.dataset.land === LAND));
    suche();
  }));
  return {q, suche};
}

// ---------- Karte der Wahlkreise ----------
// Erst das Bundesland, dann der Wahlkreis. Ist eine Fläche zum Antippen zu klein, vergrößert der erste Tipp nur den Ausschnitt.
async function karteSeite(land, nr) {
  inhalt.innerHTML = laden();
  let k, namen, alle;
  try { [k, namen, alle] = await Promise.all([j("karte"), j("wahlkreise"), bundestagAlle()]); } catch (e) { inhalt.innerHTML = fehler(e); return; }
  if (!/^#(karte|wahlkreis)/.test(location.hash)) return;
  if (nr) land = bundeslandVon(nr)[1];
  const direkt = new Map(alle.filter(m => m.wkr_nummer).map(m => [+m.wkr_nummer, m]));
  const inLand = Object.keys(k.wahlkreise).map(Number).filter(n => bundeslandVon(n)[1] === land), landname = (BUNDESLAENDER.find(b => b[1] === land) || [])[2];
  const vertreten = ["CDU/CSU", "SPD", "Grüne", "Linke", "AfD", "fraktionslos"].filter(f => [...direkt.values()].some(m => m.fraktion === f));
  inhalt.innerHTML = `${kopf("Abgeordnete", "Wer vertritt Sie im Bundestag? Tippen Sie auf der Karte auf Ihr Bundesland und dann auf Ihren Wahlkreis.")}
    ${ORT_WAHL(true)}
    <div class="felder orte">
      <select id="k-land" aria-label="Bundesland"><option value="">Bundesland</option>${[...BUNDESLAENDER].sort((a, b) => a[2].localeCompare(b[2], "de")).map(([, x, n]) => `<option value="${x}"${x === land ? " selected" : ""}>${esc(n)}</option>`).join("")}</select>
      <select id="k-wkr" aria-label="Wahlkreis"${land ? "" : " disabled"}><option value="">Wahlkreis</option>${inLand.sort((a, b) => namen[a].localeCompare(namen[b], "de")).map(n => `<option value="${n}"${n === nr ? " selected" : ""}>${esc(namen[n])}</option>`).join("")}</select>
    </div>
    <div class="karte wkr-karte">
      <svg id="wkr" role="img" aria-label="${landname ? `Karte der Wahlkreise in ${esc(landname)}` : "Karte der Bundestagswahlkreise"}. Dieselbe Auswahl bieten die beiden Listen darüber.">
        ${Object.entries(k.wahlkreise).map(([n, d]) => { const m = direkt.get(+n), l = bundeslandVon(+n)[1];
          return `<path d="${d}" data-w="${n}" class="wk${land && l !== land ? " fern" : ""}${+n === nr ? " an" : ""}" style="fill:${m ? farbe(m.fraktion, m.familie) : "var(--label3)"}"><title>${esc(land ? namen[n] : bundeslandVon(+n)[2])}</title></path>`; }).join("")}
        ${Object.entries(k.laender).map(([l, d]) => `<path d="${d}" class="grenze" data-l="${l}"/>`).join("")}
        ${nr ? `<path d="${k.wahlkreise[nr]}" class="wahl"/>` : ""}<g id="namen" aria-hidden="true"></g></svg>
      <div class="zoom"><button type="button" id="k-plus" aria-label="Vergrößern">+</button><button type="button" id="k-minus" aria-label="Verkleinern">−</button></div>
      ${land ? `<a class="knopf-klein" href="#karte">Ganz Deutschland</a>` : ""}
    </div>
    <p class="fussnote legende">${vertreten.map(f => `<span>${punkt(f)}${esc(f)}</span>`).join("")}${direkt.size < 299 ? `<span><span class="punkt" style="background:var(--label3)"></span>niemand direkt gewählt</span>` : ""}</p>
    <p class="fussnote">Farbe: heutige Fraktion der direkt gewählten Person. Weitere Abgeordnete kommen über die Landeslisten in den Bundestag. Fehlende Namen erscheinen beim Vergrößern.</p>
    <div id="treffer" aria-live="polite"></div>`;
  $("#k-land").addEventListener("change", e => location.hash = e.target.value ? `karte/${e.target.value}` : "karte");
  $("#k-wkr").addEventListener("change", e => location.hash = e.target.value ? `wahlkreis/${e.target.value}` : `karte/${land}`);
  const svg = $("#wkr"), flaechen = [...svg.querySelectorAll(".wk")];
  const kasten = l => { const b = l.map(p => p.getBBox()), x = Math.min(...b.map(r => r.x)), y = Math.min(...b.map(r => r.y));
    return {x, y, w: Math.max(...b.map(r => r.x + r.width)) - x, h: Math.max(...b.map(r => r.y + r.height)) - y}; };
  let sicht;
  const setze = s => { sicht = s; svg.setAttribute("viewBox", s.map(Math.round).join(" ")); beschrifte(); };
  const zeige = ({x, y, w, h}) => { const r = .04 * Math.max(w, h); setze([x - r, y - r, w + 2 * r, h + 2 * r]); };
  // Namen in gleichbleibender Schriftgröße. Was sich überdecken würde, erscheint erst beim Vergrößern.
  const beschrifte = () => {
    const g = $("#namen"), einheit = Math.max(sicht[2] / svg.clientWidth, sicht[3] / svg.clientHeight), px = land ? 11 : 12, belegt = [];
    const rang = n => { const b = (land ? flaechen.find(p => +p.dataset.w === n) : svg.querySelector(`.grenze[data-l="${n}"]`)).getBBox(); return n === nr ? Infinity : b.width * b.height; };
    const wer = land ? inLand : BUNDESLAENDER.map(b => b[1]);
    g.innerHTML = [...wer].sort((a, b) => rang(b) - rang(a)).map(n => {
      const [x, y] = k.mitten[n], zeilen = (land ? namen[n] : BUNDESLAENDER.find(b => b[1] === n)[2]).replace(/ [–-] /g, " –\n").replace(/(\p{Ll}{3,}-)(?=\p{Lu})/gu, "$1\n").split("\n");
      return `<text style="font-size:${px * einheit}px;stroke-width:${3 * einheit}px"${n === nr ? ` class="an"` : ""}>${zeilen.map((z, i) => `<tspan x="${x}" y="${y + (i - (zeilen.length - 1) / 2 + .35) * px * 1.1 * einheit}">${esc(z)}</tspan>`).join("")}</text>`; }).join("");
    const luft = 2 * einheit;
    for (const t of [...g.children]) {
      const b = t.getBBox(), x = b.x - luft, y = b.y, x2 = b.x + b.width + luft, y2 = b.y + b.height;
      if (belegt.some(r => x < r[2] && x2 > r[0] && y < r[3] && y2 > r[1])) t.remove(); else belegt.push([x, y, x2, y2]);
    }
  };
  const zoome = f => { const [x, y, w, h] = sicht, max = 1.1 * Math.max(k.breite, k.hoehe), s = Math.min(f, max / Math.max(w, h)); if (Math.max(w, h) * s < 150) return;
    svg.classList.add("frei"); setze([x + w * (1 - s) / 2, y + h * (1 - s) / 2, w * s, h * s]); };
  $("#k-plus").addEventListener("click", () => zoome(1 / 1.7));
  $("#k-minus").addEventListener("click", () => zoome(1.7));
  // Nach dem Vergrößern lässt sich der Ausschnitt verschieben
  let zug = null, gezogen = false;
  svg.addEventListener("pointerdown", e => { gezogen = false; if (svg.classList.contains("frei")) zug = {x: e.clientX, y: e.clientY, sicht}; });
  svg.addEventListener("pointermove", e => {
    if (!zug || (!gezogen && Math.hypot(e.clientX - zug.x, e.clientY - zug.y) < 6)) return;
    if (!gezogen) { gezogen = true; svg.setPointerCapture(e.pointerId); }
    const [x, y, w, h] = zug.sicht, m = Math.max(w / svg.clientWidth, h / svg.clientHeight);
    sicht = [x - (e.clientX - zug.x) * m, y - (e.clientY - zug.y) * m, w, h]; svg.setAttribute("viewBox", sicht.map(Math.round).join(" "));
  });
  for (const art of ["pointerup", "pointercancel"]) svg.addEventListener(art, () => { zug = null; });
  zeige(land ? kasten(flaechen.filter(p => bundeslandVon(+p.dataset.w)[1] === land)) : {x: 0, y: 0, w: k.breite, h: k.hoehe});
  const winzig = p => { const r = p.getBoundingClientRect(); return Math.min(r.width, r.height) < 26; };
  const naeher = p => { const b = kasten([p]), s = 5 * Math.max(b.w, b.h); zeige({x: b.x + b.w / 2 - s / 2, y: b.y + b.h / 2 - s / 2, w: s, h: s}); svg.classList.add("frei"); };
  if (nr) { const p = flaechen.find(p => +p.dataset.w === nr); if (winzig(p)) naeher(p); }
  svg.addEventListener("click", e => {
    const p = e.target.closest(".wk"); if (!p || gezogen) return;
    const n = +p.dataset.w, l = bundeslandVon(n)[1];
    if (l !== land) location.hash = `karte/${l}`;
    else if (winzig(p)) naeher(p);
    else location.hash = `wahlkreis/${n}`;
  });
  if (nr) {
    const h = await wahlkreisErgebnis([nr]).catch(fehler);
    if (location.hash !== `#wahlkreis/${nr}`) return;
    $("#treffer").innerHTML = h;
    $("#treffer").scrollIntoView();
  }
}

async function profil(id, reiter = "reden") {
  inhalt.innerHTML = laden();
  let p;
  try { p = await api(`/api/abgeordnete/${encodeURIComponent(id)}`); } catch (e) { inhalt.innerHTML = fehler(e); return; }
  const a = p.aktuell || {};
  const name = [p.titel, p.vorname, p.nachname].filter(Boolean).join(" ");
  document.title = `${name} – Redenradar`;
  const ort = a.wkr_name ? (p.land === "DE" ? `Wahlkreis ${esc(a.wkr_name)}` : esc(a.wkr_name)) : (a.wkr_land ? `Landesliste ${esc((BUNDESLAENDER.find(b => b[1] === a.wkr_land) || [])[2] || a.wkr_land)}` : "");
  const partei = p.land === "EU" && p.partei ? ` (${esc(p.partei)})` : "";
  inhalt.innerHTML = `<a class="zurueck" href="${letztePlz ? `#plz/${letztePlz}` : letzterWkr ? `#wahlkreis/${letzterWkr}` : "#start"}">‹ Abgeordnete</a>
    ${kopf(name, `${punkt(a.fraktion, a.familie)}${esc(fname(a.fraktion, p.land) || p.partei)}${partei} · ${esc(p.parlament)}${ort ? ` · ${ort}` : ""}${p.ende ? ` · ausgeschieden am ${esc(datum(p.ende))}` : ""}`)}
    ${p.familie_name ? `<p class="fussnote" style="margin:-10px 0 14px">Europäische Parteienfamilie: ${esc(p.familie_name)}</p>` : ""}
    <button type="button" class="pin" id="pin" aria-pressed="${pins().includes(id)}"></button>
    <div class="zahlen">
      <div><b>${zahl(p.reden)}</b><span>Reden</span></div>
      <div><b>${zahl(p.woerter)}</b><span>Wörter</span></div>
      <div><b>${p.bis ? esc(new Date(p.bis + "T12:00:00").toLocaleDateString("de-DE")) : "–"}</b><span>Letzte Rede</span></div>
    </div>
    <div class="segment voll" role="tablist">
      <button role="tab" data-r="reden">Reden</button>
      <button role="tab" data-r="abstimmungen">Abstimmungen</button>
      <button role="tab" data-r="frage">Suche</button>
    </div>
    <div id="reiter-inhalt"></div>`;
  const pin = $("#pin"), pinText = an => { pin.setAttribute("aria-pressed", an); pin.textContent = an ? "★ Angepinnt" : "☆ Anpinnen"; };
  pinText(pins().includes(id));
  pin.addEventListener("click", () => pinText(pinUmschalten(id)));
  inhalt.querySelectorAll("[data-r]").forEach(b => {
    b.setAttribute("aria-selected", b.dataset.r === reiter);
    b.addEventListener("click", () => location.hash = `mdb/${id}/${b.dataset.r}`);
  });
  if (reiter === "abstimmungen") abstimmungen(id, p);
  else if (reiter === "frage") frageForm($("#reiter-inhalt"), {mdb: id, name});
  else redenListe(id, p.themen, null, p);
  europaKarte(p);
}

// Brücke nach Europa: Wie spricht die Parteienfamilie des Abgeordneten in den anderen Parlamenten über seine Themen?
async function europaKarte(p, thema) {
  const a = p.aktuell || {};
  const themen = p.themen.slice(0, 3).map(t => t.thema);
  if (!a.familie || a.familie === "OHNE" || !themen.length || STAND.laender.length < 2) return;
  thema = thema || themen[0];
  let v;
  try { v = await api(`/api/vergleich?thema=${encodeURIComponent(thema)}`); } catch { return; }
  const f = v?.familien.find(x => x.familie === a.familie);
  if (!f) return;
  const eintraege = Object.entries(f.werte).sort((x, y) => y[1] - x[1]);
  const max = Math.max(1, ...eintraege.map(e => e[1]));
  let ziel = $("#europa-karte");
  if (!ziel) { inhalt.insertAdjacentHTML("beforeend", `<section id="europa-karte"></section>`); ziel = $("#europa-karte"); }
  if (!ziel) return;
  ziel.innerHTML = `<h2 class="kopfzeile">Zum Vergleich: Europa</h2>
    <div class="karte europa">
      <p class="europa-titel">${punkt(null, a.familie)}${esc(p.familie_name)}: Anteil der Redezeit zum Thema</p>
      ${themen.length > 1 ? `<div class="chips" role="group" aria-label="Thema">${themen.map(t => `<button type="button" aria-pressed="${t === thema}" data-et="${esc(t)}">${esc(t)}</button>`).join("")}</div>` : `<p class="europa-thema">${esc(thema)}</p>`}
      ${eintraege.map(([l, w]) => `<div class="fam-zeile${l === p.land ? " eigen" : ""}"><span>${esc(l)}</span><i style="width:${(100 * w / max).toFixed(1)}%;background:${FAM[a.familie]}"></i><b>${String(w).replace(".", ",")} %</b></div>`).join("")}
      <a class="link" style="padding:0" href="#vergleich/${encodeURIComponent(thema)}/europa">Alle Parlamente und Parteien vergleichen</a>
    </div>`;
  ziel.querySelectorAll("[data-et]").forEach(b => b.addEventListener("click", () => europaKarte(p, b.dataset.et)));
}

// Balkenliste: Reden je Thema. Ein Klick auf ein Thema löst data-t aus.
const themenBalken = (themen, gewaehlt) => { const max = Math.max(1, ...themen.map(t => t.reden));
  return `<ul class="gruppe balkenliste">${themen.map(t => `<li><button type="button" class="balkenzeile" data-t="${esc(t.thema)}" aria-pressed="${t.thema === gewaehlt}"><span>${esc(t.thema)}</span><b>${zahl(t.reden)}</b><i style="width:${(100 * t.reden / max).toFixed(1)}%"></i></button></li>`).join("")}</ul>`; };

// Dieselbe Liste, aufklappbar: wie viele der Reden von welcher Fraktion kamen
const themenParteien = (themen, gesamt) => { const max = Math.max(1, ...themen.map(t => t.reden));
  return `<ul class="gruppe balkenliste">${themen.map(t => { const f = Object.entries(t.fraktionen || {}).sort((a, b) => b[1] - a[1]), m = Math.max(1, ...f.map(x => x[1]));
    return `<li><details class="thema"><summary class="balkenzeile"><span>${esc(t.thema)}</span><b>${zahl(t.reden)}</b>${CHEVRON}<i style="width:${(100 * t.reden / max).toFixed(1)}%"></i></summary>
      <div class="parteien">${f.map(([p, n]) => `<div class="partei"><span>${punkt(p)}${esc(p)}</span><b>${zahl(n)}</b><i style="width:${(100 * n / m).toFixed(1)}%;background:${farbe(p)}"></i>${gesamt?.[p] ? `<small>${(100 * n / gesamt[p]).toLocaleString("de-DE", {maximumFractionDigits: 1})} % aller Reden der ${p === "fraktionslos" ? "Fraktionslosen" : "Fraktion"}</small>` : ""}</div>`).join("")}
        <button type="button" class="textknopf" data-t="${esc(t.thema)}">Redezeit im Verlauf ansehen</button></div></details></li>`; }).join("")}</ul>`; };

async function redenListe(id, themen, thema, p) {
  const ziel = $("#reiter-inhalt");
  const reden = await api(`/api/abgeordnete/${encodeURIComponent(id)}/reden${thema ? `?thema=${encodeURIComponent(thema)}` : ""}`);
  ziel.innerHTML = `${themen.length ? `<h2 class="kopfzeile">Reden nach Thema</h2>${themenBalken(themen, thema)}
      <p class="fussnote">Antippen zeigt nur die Reden zum Thema. Eine Rede kann zu mehreren Themen zählen.${p.ohne_thema ? ` Bei ${zahl(p.ohne_thema)} von ${zahl(p.reden)} Reden passt keines der 16 Themen eindeutig, oft sind das kurze Fragen und Antworten.` : ""}</p>` : ""}
    <h2 class="kopfzeile">${thema ? `${esc(thema)} · <button type="button" class="textknopf" data-t="">Alle Reden zeigen</button>` : "Alle Reden"}</h2>
    <ul class="gruppe">${reden.map(r => `<li><details class="rede" data-id="${esc(r.id)}"><summary>
      <div class="datum">${esc(datum(r.datum))} · ${zahl(r.woerter)} Wörter${r.anfang_de ? ` · übersetzt aus dem ${esc(SPRACHE[r.sprache] || "Original")}` : ""}</div>
      <div class="top">${esc(r.top || "Rede im Plenum")}</div>
      <p class="auszug">${esc(r.anfang_de || r.anfang)}</p></summary>
      <div class="volltext">Wird geladen …</div>
      <a class="link" href="${esc(r.link)}" target="_blank" rel="noopener">Amtliches Protokoll öffnen</a>
    </details></li>`).join("") || `<li><p class="leer">Keine Reden gefunden.</p></li>`}</ul>`;
  ziel.querySelectorAll("[data-t]").forEach(b => b.addEventListener("click", () => redenListe(id, themen, b.dataset.t === thema ? null : b.dataset.t || null, p)));
  ziel.querySelectorAll("details.rede").forEach(d => d.addEventListener("toggle", async () => {
    if (!d.open || d.dataset.geladen) return;
    const r = await api(`/api/reden/${encodeURIComponent(id)}/${encodeURIComponent(d.dataset.id)}`);
    d.querySelector(".volltext").innerHTML = kurzHtml((await kurzVon(id))[d.dataset.id]) + zweisprachig(r.text, r.text_de, r.sprache);
    d.dataset.geladen = 1;
  }));
}

async function abstimmungen(id, p) {
  const ziel = $("#reiter-inhalt");
  ziel.innerHTML = laden();
  let d, l;
  try { [d, l] = await Promise.all([j(`abstimmungen/${id}`), j("abstimmungsliste")]); } catch (e) { ziel.innerHTML = fehler(e); return; }
  const liste = l.abstimmungen.filter(a => d.voten[a.id]).map(a => ({...a, votum: d.voten[a.id], h: haltung(d.voten[a.id], a.richtung), stelle: d.stellen[a.id]}));
  if (!liste.length) { ziel.innerHTML = `<ul class="gruppe"><li><p class="leer">Keine namentlichen Abstimmungen.</p></li></ul>`; return; }
  const t = p.teilnahme, verpasst = liste.filter(a => a.votum === "nicht abgegeben"), prozent = n => `${n.toLocaleString("de-DE", {maximumFractionDigits: 1})} %`;
  const gruppen = new Map();
  for (const a of liste) gruppen.set(a.thema, [...(gruppen.get(a.thema) || []), a]);
  const zeile = a => `<li class="abst"><div class="abst-kopf"><div>
      <div class="rede"><div class="datum">${esc(datum(a.datum))}</div></div>
      <h3>${esc(a.sache || a.titel)}</h3><div class="neben">${esc(a.von || "Noch nicht eingeordnet, angezeigt ist das abgegebene Votum")}</div></div>${pille(a.h)}</div>
    ${a.stelle ? `<details class="mehr"><summary>Passende Stelle aus einer Rede</summary><div class="aus-reden"><q>${esc(kuerze(a.stelle.text, 260))}</q>
      <div class="neben"><a href="${esc(a.stelle.link)}" target="_blank" rel="noopener">Rede vom ${esc(datum(a.stelle.datum, true))}</a></div></div></details>` : ""}
    <details class="mehr"><summary>Worüber genau abgestimmt wurde</summary><div class="neben">${esc(a.titel)}.
      ${a.richtung === -1 ? "Abgestimmt wurde über die Empfehlung, die Vorlage abzulehnen. Ein Ja war deshalb eine Stimme gegen die Vorlage." : ""}
      ${VOTUM_TEXT[a.votum] ? `Abgegebenes Votum: ${esc(VOTUM_TEXT[a.votum])}.` : ""} Ergebnis: ${esc(zaehlText(a.gesamt))}.
      <a href="${esc(a.url)}" target="_blank" rel="noopener">Mehr bei abgeordnetenwatch.de</a></div></details></li>`;
  const zusammen = g => {
    const n = f => g.filter(f).length, teile = [[n(a => a.h.art === "dafuer"), "dafür"], [n(a => a.h.art === "dagegen"), "dagegen"], [n(a => !a.h.art && a.votum === "ja"), "Ja"], [n(a => !a.h.art && a.votum === "nein"), "Nein"],
      [n(a => a.votum === "enthalten"), "enthalten"], [n(a => a.votum === "nicht abgegeben"), "nicht abgestimmt"], [n(a => a.votum === "mutterschutz"), "Mutterschutz"]];
    return teile.filter(x => x[0]).map(x => x.join(" ")).join(" · ");
  };
  ziel.innerHTML = `${t && t.moeglich ? `<h2 class="kopfzeile">Teilnahme</h2><div class="karte">
      <p class="teilnahme"><b>${zahl(t.abgegeben)} von ${zahl(t.moeglich)}</b> namentlichen Abstimmungen (${prozent(100 * t.abgegeben / t.moeglich)})</p>
      <div class="stimmbalken"><i class="v-teil" style="width:${(100 * t.abgegeben / t.moeglich).toFixed(1)}%"></i></div>
      <div class="neben">Durchschnitt im Bundestag: ${prozent(l.teilnahme_schnitt)}${t.mutterschutz ? `. ${zahl(t.mutterschutz)} weitere fielen in den gesetzlichen Mutterschutz und zählen nicht mit` : ""}</div>
      ${verpasst.length ? `<details class="mehr"><summary>${verpasst.length === 1 ? "Eine Abstimmung" : `${verpasst.length} Abstimmungen`} ohne Stimme ansehen</summary><ul class="verpasst">${verpasst.map(a => `<li><span>${esc(datum(a.datum, true))}</span>${esc(a.sache || a.titel)}</li>`).join("")}</ul></details>` : ""}</div>
      <p class="fussnote">Warum jemand nicht abgestimmt hat, steht nicht in den Daten. Häufige Gründe sind Krankheit, Dienstreisen und Regierungstermine. Gezählt wird nur die Zeit im Bundestag.</p>` : ""}
    <h2 class="kopfzeile">Nach Thema</h2>
    <div class="themengruppen">${[...gruppen].sort((x, y) => y[1].length - x[1].length || x[0].localeCompare(y[0], "de")).map(([thema, g]) => `<details class="gruppe themengruppe"><summary class="zeile"><span class="haupt">${esc(thema)}<div class="neben">${esc(zusammen(g))}</div></span><span class="wert">${g.length}</span>${CHEVRON}</summary>
      <ul class="gruppe">${g.map(zeile).join("")}</ul></details>`).join("")}</div>
    <p class="fussnote">„Dafür“ und „Dagegen“ beziehen sich auf die genannte Vorlage, auch wenn über die Empfehlung abgestimmt wurde, sie abzulehnen. Wer gegen eine Vorlage stimmt, kann das Ziel trotzdem teilen, etwa weil es einen eigenen Vorschlag gibt. Die Kurzfassungen stammen vom Redenradar, die Daten von abgeordnetenwatch.de. Redestellen wählt ein Programm nach Stichworten aus; ob Rede und Stimme zusammenpassen, bewerten wir nicht.</p>`;
}

// ---------- Fragen ----------
function frageSeite() {
  inhalt.innerHTML = `${kopf("Suche", "Was wurde im Bundestag gesagt? Die Treffer zeigen den Wortlaut aus dem Protokoll.")}<div id="frage-box"></div>`;
  frageForm($("#frage-box"), {});
}

function frageForm(ziel, {mdb, name}) {
  ziel.innerHTML = `<form id="f-frage">
      <div class="segment voll" role="group" aria-label="Art der Suche"><button type="button" data-art="wort" aria-pressed="true">Stichworte</button><button type="button" data-art="sinn" aria-pressed="false">Bedeutung</button></div>
      <label class="kopfzeile" for="frage-text" style="display:block;margin-left:0">${name ? `Suche in den Reden von ${esc(name)}` : "Ihre Suche"}</label>
      <textarea id="frage-text" maxlength="300"></textarea>
      <p class="fussnote" id="art-hinweis"></p>
      <div class="felder">
        ${mdb || STAND.laender.length < 2 ? "" : `<select id="frage-land" aria-label="Parlament">${[...STAND.laender].sort((a, b) => (b.land === "DE") - (a.land === "DE")).map(l => `<option value="${l.land}"${l.land === "DE" ? " selected" : ""}>${esc(l.parlament)}</option>`).join("")}<option value="">Alle Parlamente in Europa</option></select>`}
        <input type="date" id="frage-von" aria-label="Von">
        <input type="date" id="frage-bis" aria-label="Bis">
      </div>
      <button class="knopf" id="frage-los">Suchen</button></form>
    <div id="antwort" aria-live="polite"></div>`;
  let art = "wort";
  const zeigeArt = neu => {
    art = neu;
    ziel.querySelectorAll("[data-art]").forEach(b => { b.setAttribute("aria-pressed", b.dataset.art === art); });
    $("#frage-text").placeholder = art === "sinn" ? "Zum Beispiel: Können sich junge Familien noch ein Haus leisten?" : name ? "Zum Beispiel: Rente" : "Zum Beispiel: Rentenniveau Haltelinie";
    $("#art-hinweis").textContent = art === "sinn" ? `Findet auch Stellen, die andere Wörter benutzen. Schreiben Sie am besten eine ganze Frage.${bedeutungBereit ? "" : ` Die erste Suche lädt rund ${BEDEUTUNG_MB} MB, am besten im WLAN.`} Ihre Frage bleibt auf Ihrem Gerät.` : "Findet Reden, in denen Ihre Wörter vorkommen.";
  };
  zeigeArt("wort");
  ziel.querySelectorAll("[data-art]").forEach(b => b.addEventListener("click", () => zeigeArt(b.dataset.art)));
  $("#f-frage").addEventListener("submit", async e => {
    e.preventDefault();
    const text = $("#frage-text").value.trim();
    if (text.length < 3) return;
    const knopf = $("#frage-los"); knopf.disabled = true;
    $("#antwort").innerHTML = laden();
    try {
      const f = {frage: text, mdb: mdb || null, land: $("#frage-land")?.value || null, von: $("#frage-von").value || null, bis: $("#frage-bis").value || null};
      const r = art === "sinn" ? await bedeutungsSuche(f, mb => { const l = $("#antwort .laden"); if (l) l.textContent = `Wird geladen … ${Math.min(BEDEUTUNG_MB, Math.round(mb))} von ${BEDEUTUNG_MB} MB`; })
        : await api("/api/frage", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(f)});
      await mitKurz(r);
      $("#antwort").innerHTML = `
        ${r.antwort ? `<h2 class="kopfzeile">Antwort</h2><div class="karte"><p class="antwort">${esc(r.antwort)}</p></div>` : ""}
        ${r.hinweis ? `<p class="hinweis">${esc(r.hinweis)}</p>` : ""}
        ${r.belege.length ? `<h2 class="kopfzeile">Belege im Wortlaut</h2><ul class="gruppe">${r.belege.map(b => `<li class="zitat">${kurzHtml(b.kurz, b.name)}${b.kurz?.length ? `<p class="stelle">Passende Stelle im Wortlaut</p>` : ""}${zweisprachig(b.zitat, b.zitat_de, b.sprache, "q")}
          <div class="quelle"><a href="#mdb/${esc(b.redner_id)}">${punkt(b.fraktion, b.familie)}${esc(b.name)}</a><span>${esc(fname(b.fraktion, b.land))}</span><span>${esc(parlament(b.land))}</span><span>${esc(datum(b.datum, true))}</span>
          <a href="${esc(b.link)}" target="_blank" rel="noopener">Protokoll</a></div></li>`).join("")}</ul>` : `<p class="hinweis">Keine passende Stelle gefunden.</p>`}
        ${r.modell ? `<p class="fussnote">Antwort mit KI erstellt. Jedes Zitat wurde automatisch gegen das Protokoll geprüft.</p>` : ""}`;
    } catch (err) { $("#antwort").innerHTML = fehler(err); }
    knopf.disabled = false;
  });
}

// ---------- Vergleich ----------
function linien(svg, perioden, reihen, aria) {
  svg.setAttribute("aria-label", aria);
  const zeichne = () => {
    const W = svg.clientWidth, H = svg.clientHeight, m = {l: 36, r: 110, t: 8, b: 26};
    const n = perioden.length, maxV = Math.max(5, ...reihen.flatMap(r => r.werte.filter(v => v != null)));
    const x = i => m.l + (n > 1 ? i / (n - 1) : .5) * (W - m.l - m.r), y = v => H - m.b - v / maxV * (H - m.t - m.b);
    let h = "";
    for (let s = 0; s <= 4; s++) { const v = maxV * s / 4;
      h += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--trenner)" stroke-width=".5"/><text x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${v.toFixed(0)} %</text>`; }
    const jede = Math.ceil(n / Math.max(1, Math.floor((W - m.l - m.r) / 64)));
    perioden.forEach((p, i) => { if (i % jede === 0) h += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(p)}</text>`; });
    const enden = [];
    reihen.forEach(r => {
      const pkt = r.werte.map((v, i) => v == null ? null : [x(i), y(v)]);
      const pfad = pkt.reduce((s, q, i) => q ? s + `${s && pkt[i - 1] ? "L" : "M"}${q[0].toFixed(1)},${q[1].toFixed(1)}` : s, "");
      h += `<path d="${pfad}" fill="none" stroke="${r.farbe}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
      pkt.forEach((q, i) => { if (q && !pkt[i - 1] && !pkt[i + 1]) h += `<circle cx="${q[0]}" cy="${q[1]}" r="3.5" fill="${r.farbe}"/>`; });
      const letzt = pkt.filter(Boolean).pop();
      if (letzt) { h += `<circle cx="${letzt[0]}" cy="${letzt[1]}" r="3.5" fill="${r.farbe}"/>`; enden.push({y: letzt[1], f: r.farbe, t: r.name}); }
    });
    enden.sort((a, b) => a.y - b.y).forEach((e, i, arr) => { if (i && e.y - arr[i - 1].y < 15) e.y = arr[i - 1].y + 15; });
    const ueber = enden.length ? Math.max(0, enden[enden.length - 1].y - (H - m.b)) : 0;
    enden.forEach(e => h += `<text class="lab" x="${W - m.r + 8}" y="${e.y - ueber + 4}" style="fill:${e.f}">${esc(e.t)}</text>`);
    svg.innerHTML = h;
  };
  zeichne();
  new ResizeObserver(zeichne).observe(svg);
}

async function vergleichSeite(gewaehlt, ansicht) {
  const zumVerlauf = !!gewaehlt;
  ansicht = ansicht || "DE";
  inhalt.innerHTML = laden();
  const liste = (await api("/api/themen")).filter(t => t.reden > 0).sort((a, b) => b.reden - a.reden), {ohne, fraktionen} = await j("themen");
  gewaehlt = gewaehlt || liste.slice().sort((a, b) => b.reden - a.reden)[0]?.thema;
  const ansichten = [["DE", "Bundestag"], ...(STAND.laender.length > 1 ? [["europa", "Europa im Vergleich"]] : [])];
  inhalt.innerHTML = `${kopf("Themen", ansicht === "DE" ? "Worüber redet der Bundestag, und wie viel Redezeit widmen die Fraktionen einem Thema?" : "Zum Vergleich: Wie viel Redezeit widmen Parlamente und Parteien in Europa demselben Thema?")}
    <h2 class="kopfzeile">So viele Reden gab es je Thema</h2>${themenParteien(liste, fraktionen)}
    <p class="fussnote">Antippen zeigt, wie viele der Reden von welcher Fraktion kamen. Gezählt wird nach heutiger Fraktion, Regierungsmitglieder mit Mandat zählen mit. Größere Fraktionen haben mehr Redezeit, deshalb steht der Anteil an den eigenen Reden dabei. Eine Rede kann zu mehreren Themen zählen. Bei ${zahl(ohne)} von ${zahl(STAND.reden)} Reden passt keines der Themen eindeutig, oft sind das kurze Fragen und Antworten.</p>
    <div class="segment voll" role="tablist" style="margin-top:4px"${ansichten.length < 2 ? " hidden" : ""}>${ansichten.map(([k, n]) => `<button role="tab" data-a="${k}" aria-selected="${k === ansicht || (k === "europa" && ansicht !== "DE")}">${esc(n)}</button>`).join("")}</div>
    <div id="vergleich-inhalt"></div>`;
  inhalt.querySelectorAll("[data-t]").forEach(b => b.addEventListener("click", () => location.hash = `vergleich/${encodeURIComponent(b.dataset.t)}/${ansicht}`));
  inhalt.querySelectorAll("[data-a]").forEach(b => b.addEventListener("click", () => location.hash = `vergleich/${encodeURIComponent(gewaehlt)}/${b.dataset.a}`));
  if (!gewaehlt) return;
  const ziel = $("#vergleich-inhalt");
  if (ansicht === "europa") {
    const v = await api(`/api/vergleich?thema=${encodeURIComponent(gewaehlt)}`);
    const laender = v.laender.map(l => l.land);
    const maxF = Math.max(1, ...v.familien.flatMap(f => Object.values(f.werte)));
    ziel.innerHTML = `<h2 class="kopfzeile">Anteil der Redezeit je Parlament</h2>
      <div class="karte diagramm"><svg id="kurve" role="img"></svg></div>
      <h2 class="kopfzeile">Anteil der Redezeit je Parteienfamilie</h2>
      <ul class="gruppe familien">${v.familien.map(f => `<li class="familie"><div class="fam-name">${punkt(null, f.familie)}${esc(f.name)}</div>
        ${laender.filter(l => f.werte[l] != null).map(l => `<div class="fam-zeile"><span>${esc(l)}</span><i style="width:${(100 * f.werte[l] / maxF).toFixed(1)}%;background:${FAM[f.familie]}"></i><b>${String(f.werte[l]).replace(".", ",")} %</b></div>`).join("")}</li>`).join("")}</ul>
      <p class="fussnote">Gemessen in gesprochenen Wörtern. Parteienfamilie nach der Fraktion der Partei im EU-Parlament. Die Themen ordnet ein mehrsprachiges Modell zu, unabhängig von der Sprache.</p>
      <p class="fussnote">Einzelne Parlamente nach Fraktion: ${STAND.laender.filter(l => l.land !== "DE").map(l => `<a href="#vergleich/${encodeURIComponent(gewaehlt)}/${l.land}">${esc(kurzname(l.land))}</a>`).join(", ")}</p>`;
    linien($("#kurve"), v.perioden, v.laender.map(l => ({name: kurzname(l.land), farbe: LANDFARBE[l.land], werte: l.werte})),
      `Anteil der Redezeit zum Thema ${gewaehlt} je Parlament und Quartal`);
  } else {
    const d = await api(`/api/trends?thema=${encodeURIComponent(gewaehlt)}&land=${ansicht}`);
    ziel.innerHTML = `<h2 class="kopfzeile">${esc(gewaehlt)}: Anteil der Redezeit je Fraktion</h2>
      <div class="karte diagramm"><svg id="kurve" role="img"></svg></div>
      <p class="fussnote">Anteil der gesprochenen Wörter in Reden zu diesem Thema, je Quartal. Die Themen ordnet ein Programm nach Stichworten zu, eine Rede kann zu mehreren Themen zählen. Reden von Regierungsmitgliedern mit Mandat zählen zu ihrer Fraktion.${ansicht !== "DE" ? ` <a href="#vergleich/${encodeURIComponent(gewaehlt)}/europa">Zurück zum Europa-Vergleich</a>` : ""}</p>`;
    linien($("#kurve"), d.perioden, d.reihen.map(r => ({name: (r.fraktion = fname(r.fraktion, ansicht), r.fraktion).length > 16 ? r.fraktion.slice(0, 15) + "…" : r.fraktion, farbe: farbe(r.fraktion, r.familie), werte: r.werte})),
      `Anteil der Redezeit zum Thema ${gewaehlt} je Fraktion im ${parlament(ansicht)}`);
    if (zumVerlauf) ziel.scrollIntoView();
  }
}

// ---------- Navigation ----------
function route() {
  const [teil, id, sub] = location.hash.slice(1).split("/").map(decodeURIComponent);
  const nav = teil === "frage" ? "frage" : (teil === "vergleich" || teil === "themen") ? "vergleich" : "start";
  document.querySelectorAll("[data-nav]").forEach(a => a.toggleAttribute("aria-current", false));
  document.querySelectorAll(`[data-nav=${nav}]`).forEach(a => a.setAttribute("aria-current", "page"));
  document.title = "Redenradar";
  if (teil === "mdb" && id) profil(id, sub);
  else if (teil === "karte" || (teil === "wahlkreis" && +id >= 1 && +id <= 299)) { letztePlz = ""; letzterWkr = teil === "wahlkreis" ? String(+id) : ""; karteSeite(teil === "karte" && BUNDESLAENDER.some(b => b[1] === id) ? id : "", teil === "wahlkreis" ? +id : 0); }
  else if (teil === "emails") emailSeite(id, sub).catch(e => inhalt.innerHTML = fehler(e));
  else if (teil === "frage") frageSeite();
  else if (nav === "vergleich") vergleichSeite(id, sub);
  else { letzterWkr = ""; const {q, suche} = start(); letztePlz = teil === "plz" && /^\d{5}$/.test(id || "") ? id : ""; q.value = letztePlz; suche(); }
  window.scrollTo(0, 0);
}
addEventListener("hashchange", route);
if (STATISCH) {
  const h = $("#demo-hinweis");
  h.hidden = false;
  h.innerHTML = `<p class="demo"><b>Erste Version.</b> Reden und Abstimmungen sind echt. Themen und passende Redestellen werden automatisch zugeordnet und können danebenliegen.</p>`;
}
api("/api/stand").then(s => {
  STAND = s;
  const de = s.laender.find(l => l.land === "DE"), rest = s.laender.filter(l => l.land !== "DE");
  $("#stand").textContent = de ? `Stand: ${zahl(de.reden)} Bundestagsreden, ${datum(de.von)} bis ${datum(de.bis)}.${rest.length ? ` Zum Vergleich: ${zahl(rest.reduce((n, l) => n + l.reden, 0))} Reden aus ${rest.length} weiteren Parlamenten Europas.` : ""}`
    : `Stand: ${zahl(s.reden)} Reden, ${datum(s.von)} bis ${datum(s.bis)}.`;
}).catch(() => {}).finally(route);
}
