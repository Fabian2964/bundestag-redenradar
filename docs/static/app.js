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
    belege.push({zitat: beste.t, staemme, rede_id: id, redner_id: redner, name: mdbName(m), fraktion: m.fraktion, familie: m.familie, land: "DE", datum, link: `https://dserver.bundestag.de/btp/21/${sitzung}.pdf`});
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
const KI_HINWEIS = "Von einer KI zusammengefasst, kann Fehler enthalten. Maßgeblich ist das Protokoll.";
const kurzHtml = (punkte, mitHinweis) => punkte?.length ? `<div class="kurz"><div class="kurz-kopf"><b>Die Rede in Kürze</b><small>KI-Zusammenfassung</small></div><ul>${punkte.map(p => `<li>${esc(p)}</li>`).join("")}</ul>${mitHinweis ? `<small>${KI_HINWEIS}</small>` : ""}</div>` : "";
const mitKurz = async r => { await Promise.all(r.belege.map(async b => { b.kurz = (await kurzVon(b.redner_id))[b.rede_id]; })); return r; };

const laden = () => `<p class="laden">Wird geladen …</p>`;
const fehler = e => `<p class="hinweis">Das hat nicht geklappt: ${esc(e.message)}</p>`;
const kopf = (titel, unter) => `<h1 class="titel">${esc(titel)}</h1>${unter ? `<p class="untertitel">${unter}</p>` : ""}`;

// Erläuterungen, die nicht jeder braucht: ein Satz bleibt sichtbar, der Rest klappt auf
const mehrInfo = (titel, text) => `<details class="mehr info"><summary>${titel}</summary><p>${text}</p></details>`;
const anzahlReden = n => `${zahl(n)} ${n === 1 ? "Rede" : "Reden"}`;

// Lange Redestellen beginnen beim ersten Satz mit einem Suchwort, der Rest klappt auf. Suchwörter sind markiert.
const markiere = (t, staemme) => staemme?.length ? t.split(/([a-zäöüß\d]{4,})/i).map(w => /^[a-zäöüß\d]{4,}$/i.test(w) && staemme.includes(suchstamm(w)) ? `<mark>${esc(w)}</mark>` : esc(w)).join("") : esc(t);
function redestelle(b) {
  const saetze = b.zitat.replace(/([a-zäöüß]{3}[.!?])\s+/gi, "$1\n").split("\n"), ganz = `<q>${markiere(b.zitat, b.staemme)}</q>`;
  if (b.zitat.length < 480) return ganz;
  const trifft = s => (s.match(/[a-zäöüß\d]{4,}/gi) || []).some(w => b.staemme.includes(suchstamm(w)));
  const von = b.staemme ? Math.max(0, saetze.findIndex(trifft)) : 0;
  let bis = von + 1, t = saetze[von];
  while (bis < saetze.length && t.length + saetze[bis].length < 340) t += " " + saetze[bis++];
  if (b.zitat.length - t.length < 120) return ganz;
  return `<div class="stelle-kurz"><q>${von ? "… " : ""}${markiere(t, b.staemme)}${bis < saetze.length ? " …" : ""}</q><button type="button" class="textknopf" data-ganz>Ganze Stelle zeigen</button></div><div hidden>${ganz}</div>`;
}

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
// ---------- Ämter und Ausschüsse: nur amtliche Angaben, die in zwei Quellen übereinstimmen (werkzeug/aemter.mjs) ----------
let AMT = {aemter: {}, ausschuesse: {}, unklar: {}, je_person: {}};
const AMT_TAGE = 16; // ein ausgefallener Wochenlauf plus Verspätung; Ältere Angaben gelten nicht mehr als aktuell und werden ausgeblendet
function aemterSetzen(d) {
  if (!d || (Date.now() - new Date(d.stand)) / 864e5 > AMT_TAGE) return;
  const je = {};
  for (const [k, a] of Object.entries(d.ausschuesse)) for (const [id, art, rolle, rang] of a.mitglieder) (je[id] ??= []).push([k, art, rolle, rang]);
  for (const l of Object.values(je)) l.sort((a, b) => a[3] - b[3] || (a[1] === "s") - (b[1] === "s"));
  AMT = {...d, je_person: je};
}
const ohneVorsatz = n => n.replace(/^Ausschuss für (die )?/, "");
const inAusschuss = n => /^Ausschuss/.test(n) ? n.replace(/^Ausschuss/, "im Ausschuss") : `im ${n.replace(/^Auswärtiger/, "Auswärtigen")}`;
// Für Listen: nur das wichtigste Amt. Ausschussämter erscheinen dort nur bei Vorsitz und Stellvertretung.
function hauptamt(id) {
  const v = AMT.je_person[id]?.find(x => x[3] < 2);
  return AMT.aemter[id]?.[0][1] || (v ? `${v[2]} ${inAusschuss(AMT.ausschuesse[v[0]].name)}` : "");
}
const amtZeile = id => { const t = hauptamt(id); return t ? `<div class="amt">${esc(t)}</div>` : ""; };
const pruefvermerk = quellen => `<p class="fussnote">${quellen.length > 1 ? "Quellen" : "Quelle"}: ${quellen.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join(", ")}. Abgeglichen am ${esc(datum(AMT.stand))}.</p>`;

function aemterKarte(p) {
  const a = AMT.aemter[p.id] || [], alle = AMT.je_person[p.id] || [], fest = alle.filter(x => x[1] !== "s" || x[3] < 3), vertretung = alle.filter(x => x[1] === "s" && x[3] === 3);
  if (p.ende || (!a.length && !alle.length)) return "";
  const zeile = x => `<li><a class="zeile" href="#ausschuss/${esc(x[0])}"><span class="haupt">${esc(AMT.ausschuesse[x[0]].name)}<div class="neben">${x[2] ? `<b class="rolle">${esc(x[2])}</b>` : x[1] === "s" ? "Stellvertretendes Mitglied" : x[1] === "b" ? "Beratendes Mitglied" : "Mitglied"}${AMT.unklar[x[0]]?.includes(p.id) ? " · Funktion wird geprüft" : ""}</div></span>${CHEVRON}</a></li>`;
  return `<h2 class="kopfzeile">${a.length ? alle.length ? "Ämter und Ausschüsse" : "Ämter" : "Ausschüsse"}</h2>
    <ul class="gruppe">${a.map(x => `<li><div class="zeile"><span class="haupt"><b class="rolle">${esc(x[1])}</b><div class="neben">${esc(x[2])}</div></span></div></li>`).join("")}${fest.map(zeile).join("")}
    ${vertretung.length ? `<li><details class="vertretung"><summary class="zeile"><span class="haupt">Als Stellvertretung</span><span class="wert">${vertretung.length}</span>${CHEVRON}</summary><ul class="gruppe">${vertretung.map(zeile).join("")}</ul></details></li>` : ""}</ul>
    ${pruefvermerk([...new Map([...a.map(x => [x[3], /\.pdf$/.test(x[3]) ? "Datenhandbuch des Bundestages" : x[2]]), ...(alle.length ? [["https://www.bundestag.de/ausschuesse", "Ausschüsse des Bundestages"]] : [])])].map(([u, t]) => [t, u]))}`;
}

function ausschussListe() {
  inhalt.innerHTML = `${kopf("Abgeordnete", "Wer arbeitet an welchem Thema?")}${ORT_WAHL("ausschuss")}
    <ul class="gruppe">${Object.keys(AMT.ausschuesse).length ? "" : `<li><p class="leer">Die Angaben werden gerade neu geprüft.</p></li>`}${Object.entries(AMT.ausschuesse).sort((a, b) => ohneVorsatz(a[1].name).localeCompare(ohneVorsatz(b[1].name), "de")).map(([k, a]) => `<li><a class="zeile" href="#ausschuss/${esc(k)}"><span class="haupt">${esc(ohneVorsatz(a.name))}</span>${CHEVRON}</a></li>`).join("")}</ul>
    <p class="fussnote">In den ständigen Ausschüssen werden Gesetze beraten, bevor der Bundestag abstimmt.</p>`;
}
async function ausschussSeite(k) {
  const a = AMT.ausschuesse[k];
  if (!a) return ausschussListe();
  const nach = new Map((await j("abgeordnete")).filter(m => !m.ende).map(m => [m.id, m])), da = a.mitglieder.filter(x => nach.has(x[0])), fest = da.filter(x => x[1] !== "s" || x[3] < 3), vertretung = da.filter(x => x[1] === "s" && x[3] === 3);
  document.title = `${a.name} – Redenradar`;
  const zeile = x => { const m = nach.get(x[0]); return `<li><a class="zeile" href="#mdb/${esc(m.id)}"><div class="haupt">${esc(mdbName(m))}${x[2] ? `<div class="amt">${esc(x[2])}</div>` : ""}<div class="neben">${punkt(m.fraktion, m.familie)}${esc(m.fraktion)}</div></div>${CHEVRON}</a></li>`; };
  const ordnung = ["CDU/CSU", "AfD", "SPD", "Grüne", "Linke", "fraktionslos"], leitung = fest.filter(x => x[3] < 2), obleute = fest.filter(x => x[3] === 2), rest = fest.filter(x => x[3] === 3);
  const gruppe = (titel, l) => l.length ? `<h2 class="kopfzeile">${titel}</h2><ul class="gruppe">${l.map(zeile).join("")}</ul>` : "";
  const klapp = (titel, l, f) => l.length ? `<details class="gruppe themengruppe"><summary class="zeile"><span class="haupt">${f ? punkt(f) : ""}${titel}</span><span class="wert">${l.length}</span>${CHEVRON}</summary><ul class="gruppe">${l.map(zeile).join("")}</ul></details>` : "";
  inhalt.innerHTML = `<a class="zurueck" href="#ausschuesse">‹ Ausschüsse</a>${kopf(ohneVorsatz(a.name))}
    ${gruppe("Vorsitz", leitung)}${gruppe("Obleute", obleute)}
    ${AMT.unklar[k] ? `<p class="hinweis">Bei ${AMT.unklar[k].length === 1 ? "einer Person" : `${AMT.unklar[k].length} Personen`} widersprechen sich die amtlichen Quellen gerade. Die Funktion erscheint, sobald sie eindeutig belegt ist.</p>` : ""}
    ${obleute.length ? `<p class="fussnote">Obleute führen im Ausschuss die Verhandlungen für ihre Fraktion.</p>` : ""}
    <h2 class="kopfzeile">Weitere Mitglieder</h2><div class="themengruppen">${ordnung.map(f => klapp(esc(f), rest.filter(x => nach.get(x[0]).fraktion === f), f)).join("")}${klapp("Als Stellvertretung", vertretung)}</div>
    ${pruefvermerk([["Ausschussseite des Bundestages", a.url]])}`;
}

const mdbZeile = (m, neben) => `<li><a class="zeile" href="#mdb/${esc(m.id)}">
      <div class="haupt">${esc(mdbName(m))}${amtZeile(m.id)}
        <div class="neben">${punkt(m.fraktion, m.familie)}${esc(fname(m.fraktion, m.land))}${m.land === "EU" && m.partei ? ` (${esc(m.partei)})` : ""} · ${neben ?? `${esc(m.land === "EU" ? "EU-Parlament" : parlament(m.land))}${m.wkr_name ? ` · ${esc(m.wkr_name)}` : ""}${m.ende ? " · ausgeschieden" : ""}`}</div></div>
      <span class="wert">${anzahlReden(m.reden)}</span>${CHEVRON}</a></li>`;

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
    h += `<div class="pin-kopf"><h2 class="kopfzeile">Wahlkreis ${esc(namen[nr] || nr)}</h2>
        <button type="button" class="pin" data-pin-wkr="${nr}" aria-pressed="${wkrPins().includes(String(nr))}">${pinText(wkrPins().includes(String(nr)))}</button></div>
      <ul class="gruppe">${(await Promise.all(direkt.map(async m => mdbZeile(m, "Direkt gewählt") + await zuletztZeile(m) + await vergleichsZeile(m.id).catch(() => "")))).join("")
        || `<li><p class="leer">${"Für diesen Wahlkreis ist derzeit niemand mit Direktmandat eingetragen. Seit der Wahlrechtsreform kann ein Wahlkreis ohne direkt gewählte Person bleiben."}</p></li>`}</ul>`;
    if (nr === nrs[0]) h += await abstimmungsUebersicht(nr, kuerzel, land);
  }
  const liste = alle.filter(m => m.wkr_land === kuerzel && !nrs.includes(+m.wkr_nummer));
  if (liste.length) h += `<h2 class="kopfzeile">Außerdem aus ${esc(land)}</h2>
      <details class="gruppe themengruppe"><summary class="zeile"><span class="haupt">Weitere Abgeordnete<div class="neben">Über die Landesliste oder einen anderen Wahlkreis</div></span><span class="wert">${liste.length}</span>${CHEVRON}</summary>
      <ul class="gruppe">${liste.map(m => mdbZeile(m)).join("")}</ul></details>`;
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
  const karten = d.abstimmungen.map(a => {
      const p = nach.get(a.id), g = inSache(p.gesamt, p.richtung), b = inSache(a.bundesland, p.richtung);
      return `<li class="abst"><div class="datum">${esc(datum(p.datum, true))} · ${esc(p.thema)}${p.von ? ` · ${esc(p.von)}` : ""}</div>
        <h3>${esc(p.sache || p.titel)}</h3>
        ${einer && a.direkt[einer.id] ? `<div class="stimme-zeile"><span>${esc(mdbName(einer))}</span>${pille(haltung(a.direkt[einer.id], p.richtung))}</div>` : ""}
        ${stimmBalken(g, p.richtung)}
        <div class="neben">Bundestag: ${esc(zaehlText(g, p.richtung))}</div>
        ${b.ja + b.nein + b.enthalten ? `<div class="neben">${esc(landname)}: ${esc(zaehlText(b, p.richtung))}</div>` : ""}
      </li>`;
    });
  return `<h2 class="kopfzeile">So wurde zuletzt abgestimmt</h2>
    <ul class="gruppe gekuerzt">${karten.join("")}
    ${karten.length > 3 ? `<li class="nur-gekuerzt"><button type="button" class="zeile mehr" data-alle>${karten.length - 3} weitere Abstimmungen zeigen</button></li>` : ""}
    ${einer ? `<li><a class="zeile" href="#mdb/${esc(einer.id)}/abstimmungen"><span class="haupt tint">Alle Abstimmungen von ${esc(mdbName(einer))}</span>${CHEVRON}</a></li>` : ""}</ul>
    <p class="fussnote">Grün: für die Vorlage, rot: dagegen, grau: Enthaltung. Nur namentliche Abstimmungen.</p>`;
}

// ---------- Angepinnte Abgeordnete und Wahlkreise: nur in diesem Browser gespeichert ----------
const PINS = "redenradar.pins", WKRPINS = "redenradar.wahlkreise";
const pinsAus = k => { try { const p = JSON.parse(localStorage.getItem(k)); return Array.isArray(p) ? p : []; } catch { return []; } };
const pins = () => pinsAus(PINS), wkrPins = () => pinsAus(WKRPINS).filter(n => /^\d+$/.test(n) && +n >= 1 && +n <= 299);
const pinText = an => an ? "★ Angepinnt" : "☆ Anpinnen";
function pinUmschalten(id, k = PINS) {
  const p = pinsAus(k), neu = p.includes(id) ? p.filter(x => x !== id) : [...p, id];
  try { localStorage.setItem(k, JSON.stringify(neu)); } catch { return p.includes(id); }
  return neu.includes(id);
}
// Nach dem Anpinnen den Weg zu den E-Mails zeigen, denn erst das Absenden dort schaltet sie ein
function pinKlick(knopf, id, k) {
  const an = pinUmschalten(id, k);
  knopf.setAttribute("aria-pressed", an); knopf.textContent = pinText(an);
  if (!mailZiel()) return;
  let h = inhalt.querySelector(".mail-hinweis");
  if (!h) { h = document.createElement("p"); h.className = "hinweis mail-hinweis"; h.setAttribute("role", "status"); }
  h.innerHTML = `${an ? "Angepinnt. E-Mails kommen erst, wenn Sie die Auswahl speichern." : "Nicht mehr angepinnt. E-Mails enden erst, wenn Sie die Auswahl speichern."} <a href="#emails">E-Mails einstellen</a>`;
  const kopf = knopf.closest(".pin-kopf");
  kopf ? kopf.after(h) : inhalt.querySelector(".zahlen").before(h);
}
const wkrZeile = (nr, namen, alle) => {
  const m = alle.filter(m => +m.wkr_nummer === +nr && !m.ende);
  return `<li><a class="zeile" href="#wahlkreis/${nr}"><div class="haupt">Wahlkreis ${esc(namen[nr] || nr)}
    <div class="neben">${m.map(x => `${punkt(x.fraktion, x.familie)}${esc(mdbName(x))}`).join(", ") || "Derzeit niemand direkt gewählt"}</div></div>${CHEVRON}</a></li>`;
};
async function pinListe() {
  const p = pins(), w = wkrPins();
  if (!p.length && !w.length) return "";
  const [alle, namen] = await Promise.all([j("abgeordnete"), w.length ? j("wahlkreise") : {}]), da = p.map(id => alle.find(m => m.id === id)).filter(Boolean);
  if (!da.length && !w.length) return "";
  const profile = await Promise.all(da.map(m => j(`profil/${m.id}`).catch(() => null)));
  return `<h2 class="kopfzeile">Angepinnt</h2><ul class="gruppe">${da.map((m, i) => mdbZeile(m, profile[i]?.bis ? `Letzte Rede ${esc(datum(profile[i].bis, true))}` : "Noch keine Rede")).join("")}${w.map(n => wkrZeile(n, namen, alle)).join("")}</ul>
    <p class="fussnote">Nur in diesem Browser gespeichert.${mailZiel() ? ` <a href="#emails">${offeneAenderung() ? "Geänderte Auswahl für E-Mails speichern" : "E-Mails einstellen"}</a>` : ""}</p>`;
}

// ---------- E-Mails: Auswahl an ein eigenes, privates GitHub-Repository übergeben ----------
// Freigeschaltet wird das je Browser über #emails/<Konto>/<Repository>. Die Seite selbst kennt weder Konto noch Zugangsdaten:
// Sie öffnet bei GitHub ein ausgefülltes Formular, abgeschickt wird es dort vom angemeldeten Menschen.
const MAIL = "redenradar.emails", MAILTHEMEN = "redenradar.emailthemen", MAILSTAND = "redenradar.emailstand";
const lokal = k => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const merke = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const mailZiel = () => /^[\w-]+\/[\w.-]+$/.test(lokal(MAIL)) ? lokal(MAIL) : "";
// Ob das Formular bei GitHub wirklich abgeschickt wurde, weiß die Seite nicht. Sie merkt sich nur, mit welcher Auswahl es zuletzt geöffnet wurde.
const pinStand = () => JSON.stringify([pins().filter(x => /^\d+$/.test(x)).sort(), wkrPins().sort()]);
const offeneAenderung = () => pinStand() !== (lokal(MAILSTAND) || "[[],[]]");
async function emailSeite(konto, repo) {
  if (konto && repo && /^[\w-]+\/[\w.-]+$/.test(`${konto}/${repo}`)) { merke(MAIL, `${konto}/${repo}`); history.replaceState(null, "", "#emails"); }
  const ziel = mailZiel(), zurueck = `<a class="zurueck" href="#start">‹ Abgeordnete</a>`;
  if (!ziel) { inhalt.innerHTML = `${zurueck}${kopf("E-Mails", "Benachrichtigungen sind in diesem Browser nicht eingerichtet.")}`; return; }
  const [alle, liste, t, namen] = await Promise.all([j("abgeordnete"), j("abstimmungsliste"), j("themen"), j("wahlkreise")]);
  if (!location.hash.startsWith("#emails")) return;
  const themen = [...new Set([...t[""].map(x => x.thema), ...liste.abstimmungen.map(a => a.thema)])].filter(Boolean);
  const da = pins().map(id => alle.find(m => m.id === id)).filter(m => m && /^\d+$/.test(m.id)), kreise = wkrPins();
  const wahl = new Set(lokal(MAILTHEMEN).split("|").filter(x => themen.includes(x)));
  inhalt.innerHTML = `${zurueck}${kopf("E-Mails", "Sie bekommen eine E-Mail, sobald es von angepinnten Abgeordneten oder aus angepinnten Wahlkreisen eine neue Rede oder namentliche Abstimmung gibt.")}
    <h2 class="kopfzeile">Abgeordnete</h2>
    <ul class="gruppe">${da.map(m => mdbZeile(m)).join("") || `<li><p class="leer">Noch niemand angepinnt. Öffnen Sie ein Profil und tippen Sie auf „Anpinnen“.</p></li>`}</ul>
    <h2 class="kopfzeile">Wahlkreise</h2>
    <ul class="gruppe">${kreise.map(n => wkrZeile(n, namen, alle)).join("") || `<li><p class="leer">Noch kein Wahlkreis angepinnt. Suchen Sie eine Postleitzahl und tippen Sie neben dem Wahlkreis auf „Anpinnen“.</p></li>`}</ul>
    <p class="fussnote">Gemeldet wird, was die direkt gewählte Person im Bundestag tut. Wechselt sie, gilt das Abo für die Nachfolge.</p>
    <h2 class="kopfzeile">Themen eingrenzen</h2>
    <div class="chips umbruch" role="group" aria-label="Themen">${themen.map(x => `<button type="button" aria-pressed="${wahl.has(x)}" data-m="${esc(x)}">${esc(x)}</button>`).join("")}</div>
    <p class="fussnote" id="mail-themen"></p>
    <a class="knopf" id="mail-senden" target="_blank" rel="noopener noreferrer"></a>
    <p class="fussnote">Es öffnet sich ein ausgefülltes Formular bei GitHub. Schicken Sie es dort mit „Create“ ab. Kurz danach kommt eine Bestätigung mit Beispielen per E-Mail. Jede neue Auswahl ersetzt die vorherige.</p>`;
  const zeige = () => {
    $("#mail-themen").textContent = wahl.size ? "Reden, denen kein Thema zugeordnet ist, werden dann nicht gemeldet." : "Kein Thema ausgewählt: Sie werden zu allen Themen benachrichtigt.";
    const auswahl = JSON.stringify({abgeordnete: da.map(m => m.id), wahlkreise: kreise, themen: [...wahl]});
    const a = $("#mail-senden");
    a.textContent = da.length || kreise.length ? "Auswahl bei GitHub speichern" : "Alle E-Mails abbestellen";
    a.href = `https://github.com/${ziel}/issues/new?title=Merkliste&body=${encodeURIComponent("Auswahl aus dem Redenradar. Bitte unverändert abschicken.\n\n```json\n" + auswahl + "\n```\n")}`;
  };
  inhalt.querySelectorAll("[data-m]").forEach(b => b.addEventListener("click", () => {
    const x = b.dataset.m, an = !wahl.has(x);
    an ? wahl.add(x) : wahl.delete(x);
    b.setAttribute("aria-pressed", an); merke(MAILTHEMEN, [...wahl].join("|")); zeige();
  }));
  $("#mail-senden").addEventListener("click", () => merke(MAILSTAND, pinStand()));
  zeige();
}

const ORT_WAHL = karte => `<div class="segment voll">${[["start", "PLZ oder Name", !karte], ["karte", "Karte", karte === true], ["ausschuesse", "Ausschüsse", karte === "ausschuss"]].map(([h, t, an]) => `<a href="#${h}"${an ? ` aria-current="page"` : ""}>${t}</a>`).join("")}</div>`;
function start() {
  const chips = [["DE", "Bundestag"], ...STAND.laender.filter(l => l.land !== "DE").map(l => [l.land, kurzname(l.land)]), ["", "Alle"]];
  inhalt.innerHTML = `${kopf("Abgeordnete", "Wer vertritt Sie im Bundestag?")}
    ${ORT_WAHL(false)}
    <form class="suchfeld" role="search" onsubmit="return false">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
      <input type="search" id="q-mdb" placeholder="Postleitzahl oder Name" aria-label="Postleitzahl oder Name" autocomplete="off" enterkeyhint="search">
    </form>
    ${chips.length > 2 ? `<details class="weitere"${LAND !== "DE" ? " open" : ""}><summary>Auch in anderen Parlamenten Europas suchen</summary>
      <div class="chips" role="group" aria-label="Parlament">${chips.map(([k, n]) => `<button type="button" aria-pressed="${k === LAND}" data-land="${k}">${esc(n)}</button>`).join("")}</div></details>` : ""}
    <div id="treffer" aria-live="polite"></div>
    <p class="fussnote" id="beispiele">Postleitzahlen zum Ausprobieren: ${BEISPIEL_PLZ.map(p => `<a href="#plz/${p}">${p}</a>`).join(", ")}</p>`;
  const q = $("#q-mdb");
  let t, lauf = 0;
  const suche = async () => {
    const wert = q.value.trim(), nr = ++lauf;
    let h;
    if (!wert && LAND === "DE") h = await meinUeberblick().catch(() => "") + await pinListe();
    else if (/^\d{5}$/.test(wert)) h = await plzErgebnis(wert).catch(fehler);
    else if (/^\d{1,4}$/.test(wert) && (!LAND || LAND === "DE")) h = `<p class="hinweis">Bitte alle fünf Ziffern der Postleitzahl eingeben.</p>`;
    else {
      const liste = await api(`/api/abgeordnete?q=${encodeURIComponent(wert)}&limit=25${LAND ? `&land=${LAND}` : ""}`).catch(() => []);
      h = `<ul class="gruppe">${liste.map(m => mdbZeile(m)).join("") || `<li><p class="leer">Niemand gefunden.</p></li>`}</ul>`;
    }
    if (nr !== lauf || !$("#beispiele")) return;
    $("#treffer").innerHTML = h;
    $("#beispiele").hidden = !!wert;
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
  inhalt.innerHTML = `${kopf("Abgeordnete", land ? "Tippen Sie auf Ihren Wahlkreis." : "Tippen Sie auf Ihr Bundesland, dann auf Ihren Wahlkreis.")}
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
    <p class="fussnote">Farbe: Fraktion der direkt gewählten Person. Fehlende Namen erscheinen beim Vergrößern. Karte: © Die Bundeswahlleiterin, Geobasis-DE / BKG 2024, vereinfacht.</p>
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
    <button type="button" class="pin" id="pin" aria-pressed="${pins().includes(id)}">${pinText(pins().includes(id))}</button>
    ${kopf(name, `${punkt(a.fraktion, a.familie)}${esc(fname(a.fraktion, p.land) || p.partei)}${partei} · ${esc(p.parlament)}${ort ? ` · ${ort}` : ""}${p.ende ? ` · ausgeschieden am ${esc(datum(p.ende))}` : ""}`)}
    ${p.familie_name ? `<p class="fussnote" style="margin:-10px 0 14px">Europäische Parteienfamilie: ${esc(p.familie_name)}</p>` : ""}
    <div class="zahlen">
      <div><b>${zahl(p.reden)}</b><span>Reden</span></div>
      <div><b>${zahl(p.woerter)}</b><span>Wörter</span></div>
      <div><b>${p.bis ? esc(new Date(p.bis + "T12:00:00").toLocaleDateString("de-DE", {day: "2-digit", month: "2-digit", year: "2-digit"})) : "–"}</b><span>Letzte Rede</span></div>
    </div>
    ${p.ende ? "" : `<ul class="gruppe unter-zahlen">${await vergleichsZeile(p.id).catch(() => "")}</ul>`}
    ${aemterKarte(p)}
    <div class="segment voll" role="tablist">
      <button role="tab" data-r="reden">Reden</button>
      <button role="tab" data-r="abstimmungen">Abstimmungen</button>
      <button role="tab" data-r="frage">Suche</button>
    </div>
    <div id="reiter-inhalt"></div>`;
  $("#pin").addEventListener("click", e => pinKlick(e.currentTarget, id));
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
  return `<ul class="gruppe balkenliste${themen.length > 6 && !gewaehlt ? " gekuerzt fuenf" : ""}">${themen.map(t => `<li><button type="button" class="balkenzeile" data-t="${esc(t.thema)}" aria-pressed="${t.thema === gewaehlt}"><span>${esc(t.thema)}</span><b>${zahl(t.reden)}</b><i style="width:${(100 * t.reden / max).toFixed(1)}%"></i></button></li>`).join("")}${themen.length > 6 && !gewaehlt ? `<li class="nur-gekuerzt"><button type="button" class="zeile mehr" data-alle>Alle ${themen.length} Themen zeigen</button></li>` : ""}</ul>`; };

// Dieselbe Liste, aufklappbar: wie viele der Reden von welcher Fraktion kamen
const themenParteien = (themen, gesamt) => { const max = Math.max(1, ...themen.map(t => t.reden));
  return `<ul class="gruppe balkenliste">${themen.map(t => { const f = Object.entries(t.fraktionen || {}).sort((a, b) => b[1] - a[1]), m = Math.max(1, ...f.map(x => x[1]));
    return `<li><details class="thema"><summary class="balkenzeile"><span>${esc(t.thema)}</span><b>${zahl(t.reden)}</b>${CHEVRON}<i style="width:${(100 * t.reden / max).toFixed(1)}%"></i></summary>
      <div class="parteien">${f.map(([p, n]) => `<div class="partei"><span>${punkt(p)}${esc(p)}</span><b>${zahl(n)}</b><i style="width:${(100 * n / m).toFixed(1)}%;background:${farbe(p)}"></i>${gesamt?.[p] ? `<small>${(100 * n / gesamt[p]).toLocaleString("de-DE", {maximumFractionDigits: 1})} % aller Reden der ${p === "fraktionslos" ? "Fraktionslosen" : "Fraktion"}</small>` : ""}</div>`).join("")}
        <button type="button" class="textknopf" data-t="${esc(t.thema)}">Redezeit im Verlauf</button></div></details></li>`; }).join("")}</ul>`; };

async function redenListe(id, themen, thema, p) {
  const ziel = $("#reiter-inhalt");
  const reden = await api(`/api/abgeordnete/${encodeURIComponent(id)}/reden${thema ? `?thema=${encodeURIComponent(thema)}` : ""}`);
  if (!ziel) return;
  const SEITE = 20;
  ziel.innerHTML = `${themen.length ? `<h2 class="kopfzeile">Nach Thema</h2>${themenBalken(themen, thema)}
      ${mehrInfo("So wird gezählt", `Ein Programm ordnet die Themen nach Stichworten zu und kann danebenliegen. Eine Rede kann zu mehreren Themen zählen.${p.ohne_thema ? ` Bei ${zahl(p.ohne_thema)} von ${zahl(p.reden)} Reden passt keines der 16 Themen eindeutig, oft sind das kurze Fragen und Antworten.` : ""}`)}` : ""}
    <h2 class="kopfzeile">${thema ? `${esc(thema)} · <button type="button" class="textknopf" data-t="">Alle Reden zeigen</button>` : "Alle Reden"}</h2>
    <ul class="gruppe">${reden.map((r, i) => `<li${i >= SEITE ? " hidden" : ""}><details class="rede" data-id="${esc(r.id)}"><summary>
      <div class="datum">${esc(datum(r.datum))} · ${zahl(r.woerter)} Wörter${r.anfang_de ? ` · übersetzt aus dem ${esc(SPRACHE[r.sprache] || "Original")}` : ""}</div>
      <div class="top">${esc(r.top || "Rede im Plenum")}</div>
      <p class="auszug">${esc(r.anfang_de || r.anfang)}</p></summary>
      <div class="volltext">Wird geladen …</div>
      <a class="link" href="${esc(r.link)}" target="_blank" rel="noopener">Amtliches Protokoll öffnen</a>
    </details></li>`).join("") || `<li><p class="leer">Keine Reden gefunden.</p></li>`}
    ${reden.length > SEITE ? `<li><button type="button" class="zeile mehr" id="mehr-reden">Weitere Reden zeigen</button></li>` : ""}</ul>`;
  ziel.querySelector("#mehr-reden")?.addEventListener("click", e => {
    const rest = [...ziel.querySelectorAll("li[hidden]")];
    rest.slice(0, SEITE).forEach(l => l.hidden = false);
    rest[0]?.querySelector("summary").focus({preventScroll: true});
    if (rest.length <= SEITE) e.target.closest("li").remove();
  });
  ziel.querySelectorAll("[data-t]").forEach(b => b.addEventListener("click", () => redenListe(id, themen, b.dataset.t === thema ? null : b.dataset.t || null, p)));
  ziel.querySelectorAll("details.rede").forEach(d => d.addEventListener("toggle", async () => {
    if (!d.open || d.dataset.geladen) return;
    const r = await api(`/api/reden/${encodeURIComponent(id)}/${encodeURIComponent(d.dataset.id)}`);
    d.querySelector(".volltext").innerHTML = kurzHtml((await kurzVon(id))[d.dataset.id], true) + zweisprachig(r.text, r.text_de, r.sprache);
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
      <div class="datum">${esc(datum(a.datum, true))}</div>
      <h3>${esc(a.sache || a.titel)}</h3><div class="neben">${esc(a.von || "Noch nicht eingeordnet, angezeigt ist das abgegebene Votum")}</div></div>${pille(a.h)}</div>
    ${a.stelle ? `<details class="mehr"><summary>Passende Stelle aus einer Rede</summary><div class="aus-reden"><q>${esc(kuerze(a.stelle.text, 260))}</q>
      <div class="neben"><a href="${esc(a.stelle.link)}" target="_blank" rel="noopener">Rede vom ${esc(datum(a.stelle.datum, true))}</a></div></div></details>` : ""}
    <details class="mehr"><summary>Worüber genau abgestimmt wurde</summary><div class="neben">${esc(a.titel)}.
      ${a.richtung === -1 ? "Abgestimmt wurde über die Empfehlung, die Vorlage abzulehnen. Ein Ja war deshalb eine Stimme gegen die Vorlage." : ""}
      ${VOTUM_TEXT[a.votum] ? `Abgegebenes Votum: ${esc(VOTUM_TEXT[a.votum])}.` : ""} Ergebnis: ${esc(zaehlText(a.gesamt))}.
      <a href="${esc(a.url)}" target="_blank" rel="noopener">${/abgeordnetenwatch/.test(a.url) ? "Mehr bei abgeordnetenwatch.de" : "Amtliche Namensliste (PDF)"}</a></div></details></li>`;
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
      <p class="fussnote">Warum jemand nicht abgestimmt hat, steht nicht in den Daten. Häufige Gründe: Krankheit, Dienstreisen, Regierungstermine.</p>` : ""}
    <h2 class="kopfzeile">Nach Thema</h2>
    <div class="themengruppen">${[...gruppen].sort((x, y) => y[1].length - x[1].length || x[0].localeCompare(y[0], "de")).map(([thema, g]) => `<details class="gruppe themengruppe"><summary class="zeile"><span class="haupt">${esc(thema)}<div class="neben">${esc(zusammen(g))}</div></span><span class="wert">${g.length}</span>${CHEVRON}</summary>
      <ul class="gruppe">${g.map(zeile).join("")}</ul></details>`).join("")}</div>
    <p class="fussnote">„Dafür“ und „Dagegen“ beziehen sich auf die genannte Vorlage. Wer dagegen stimmt, kann das Ziel trotzdem teilen.</p>
    ${mehrInfo("Mehr zu diesen Angaben", `Das gilt auch, wenn über die Empfehlung abgestimmt wurde, eine Vorlage abzulehnen. Eine Gegenstimme kann zum Beispiel daher kommen, dass es einen eigenen Vorschlag gibt. Die Teilnahme zählt nur die Zeit im Bundestag. Die Kurzfassungen stammen vom Redenradar, die Stimmen aus den amtlichen Listen des Bundestages. Redestellen wählt ein Programm nach Stichworten aus; ob Rede und Stimme zusammenpassen, bewerten wir nicht.`)}`;
}

// ---------- Fragen ----------
function frageSeite() {
  inhalt.innerHTML = `${kopf("Reden durchsuchen", "Was wurde im Bundestag gesagt?")}<div id="frage-box"></div>`;
  frageForm($("#frage-box"), {});
}

function frageForm(ziel, {mdb, name}) {
  ziel.innerHTML = `<form id="f-frage">
      <div class="segment voll" role="group" aria-label="Art der Suche"><button type="button" data-art="wort" aria-pressed="true">Stichworte</button><button type="button" data-art="sinn" aria-pressed="false">Bedeutung</button></div>
      <textarea id="frage-text" maxlength="300" rows="1" enterkeyhint="search" aria-label="${name ? `Suche in den Reden von ${esc(name)}` : "Reden durchsuchen"}" aria-describedby="art-hinweis"></textarea>
      <p class="fussnote" id="art-hinweis"></p>
      <details class="mehr info zeitraum"><summary>Zeitraum eingrenzen</summary><div class="felder">
        ${mdb || STAND.laender.length < 2 ? "" : `<select id="frage-land" aria-label="Parlament">${[...STAND.laender].sort((a, b) => (b.land === "DE") - (a.land === "DE")).map(l => `<option value="${l.land}"${l.land === "DE" ? " selected" : ""}>${esc(l.parlament)}</option>`).join("")}<option value="">Alle Parlamente in Europa</option></select>`}
        <label>Von<input type="date" id="frage-von"></label>
        <label>Bis<input type="date" id="frage-bis"></label>
      </div></details>
      <button class="knopf" id="frage-los">Suchen</button></form>
    <div id="antwort" aria-live="polite"></div>`;
  let art = "wort";
  const zeigeArt = neu => {
    art = neu;
    ziel.querySelectorAll("[data-art]").forEach(b => { b.setAttribute("aria-pressed", b.dataset.art === art); });
    $("#frage-text").placeholder = art === "sinn" ? "Zum Beispiel: Können sich junge Familien noch ein Haus leisten?" : name ? "Zum Beispiel: Rente" : "Zum Beispiel: Rentenniveau Haltelinie";
    $("#frage-text").rows = art === "sinn" ? 2 : 1;
    $("#art-hinweis").textContent = art === "sinn" ? `Findet auch Stellen, die andere Wörter benutzen. Schreiben Sie am besten eine ganze Frage.${bedeutungBereit ? "" : ` Die erste Suche lädt rund ${BEDEUTUNG_MB} MB, am besten im WLAN.`} Ihre Frage bleibt auf Ihrem Gerät.` : "Findet Reden, in denen Ihre Wörter vorkommen.";
  };
  zeigeArt("wort");
  ziel.querySelectorAll("[data-art]").forEach(b => b.addEventListener("click", () => zeigeArt(b.dataset.art)));
  $("#frage-text").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("#f-frage").requestSubmit($("#frage-los")); } });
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
        ${r.belege.length ? `<h2 class="kopfzeile">Treffer</h2><p class="fussnote oben">${esc(r.hinweis)}</p><ul class="trefferliste">${r.belege.map(b => `<li class="karte zitat">
          <div class="treffer-kopf"><a href="#mdb/${esc(b.redner_id)}">${esc(b.name)}</a><span>${punkt(b.fraktion, b.familie)}${esc(fname(b.fraktion, b.land))}${b.land === "DE" ? "" : ` · ${esc(parlament(b.land))}`} · ${esc(datum(b.datum, true))}</span></div>
          ${kurzHtml(b.kurz)}<p class="stelle">Passende Stelle im Wortlaut</p>${b.zitat_de ? zweisprachig(b.zitat, b.zitat_de, b.sprache, "q") : redestelle(b)}
          <a class="protokoll" href="${esc(b.link)}" target="_blank" rel="noopener">Amtliches Protokoll</a></li>`).join("")}</ul>${r.belege.some(b => b.kurz?.length) ? `<p class="fussnote">Zusammenfassungen: ${KI_HINWEIS}</p>` : ""}` : `<p class="hinweis">${esc(r.hinweis || "Keine passende Stelle gefunden.")}</p>`}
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
  inhalt.innerHTML = `${kopf("Themen", ansicht === "DE" ? "Worüber redet der Bundestag?" : "Zum Vergleich: Wie viel Redezeit widmen Parlamente und Parteien in Europa demselben Thema?")}
    <h2 class="kopfzeile">Reden je Thema</h2>${themenParteien(liste, fraktionen)}
    <p class="fussnote">Antippen zeigt, von welchen Fraktionen die Reden kamen.</p>
    ${mehrInfo("So wird gezählt", `Ein Programm ordnet die Themen nach Stichworten zu und kann danebenliegen. Gezählt wird nach heutiger Fraktion, Regierungsmitglieder mit Mandat zählen mit. Größere Fraktionen haben mehr Redezeit, deshalb steht der Anteil an den eigenen Reden dabei. Eine Rede kann zu mehreren Themen zählen. Bei ${zahl(ohne)} von ${zahl(STAND.reden)} Reden passt keines der Themen eindeutig, oft sind das kurze Fragen und Antworten.`)}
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
    ziel.innerHTML = `<h2 class="kopfzeile">Redezeit im Verlauf</h2>
      <div class="karte diagramm"><select id="v-thema" aria-label="Thema">${liste.map(t => `<option${t.thema === gewaehlt ? " selected" : ""}>${esc(t.thema)}</option>`).join("")}</select><svg id="kurve" role="img"></svg></div>
      <p class="fussnote">Anteil des Themas an allen gesprochenen Wörtern einer Fraktion, je Quartal.${ansicht !== "DE" ? ` <a href="#vergleich/${encodeURIComponent(gewaehlt)}/europa">Zurück zum Europa-Vergleich</a>` : ""}</p>`;
    linien($("#kurve"), d.perioden, d.reihen.map(r => ({name: (r.fraktion = fname(r.fraktion, ansicht), r.fraktion).length > 16 ? r.fraktion.slice(0, 15) + "…" : r.fraktion, farbe: farbe(r.fraktion, r.familie), werte: r.werte})),
      `Anteil der Redezeit zum Thema ${gewaehlt} je Fraktion im ${parlament(ansicht)}`);
    $("#v-thema").addEventListener("change", e => location.hash = `vergleich/${encodeURIComponent(e.target.value)}/${ansicht}`);
    if (zumVerlauf) ziel.scrollIntoView();
  }
}

// ---------- Eigene Haltung: dieselben Abstimmungen selbst entscheiden und vergleichen ----------
// Die Antworten bleiben im Arbeitsspeicher der Seite. In diesem Browser gespeichert werden sie nur, wenn man es einschaltet.
// Sie stehen nie in der Adresse und werden nirgendwohin gesendet.
const ICHKEY = "redenradar.haltung";
let ICH = {antworten: {}, themen: [], mdb: "", merken: false};
try { const g = JSON.parse(localStorage.getItem(ICHKEY)); if (g?.antworten && Array.isArray(g.themen)) ICH = {...ICH, ...g, merken: true}; } catch {}
const ichSichern = () => { try { ICH.merken ? localStorage.setItem(ICHKEY, JSON.stringify(ICH)) : localStorage.removeItem(ICHKEY); return true; } catch { return false; } };
const beantwortet = () => Object.keys(ICH.antworten).filter(id => ICH.antworten[id] !== "egal");
const WAHL = {dafuer: "Dafür", dagegen: "Dagegen", enthalten: "Enthalten"};
const VON_THEMA = t => t === "Recht und Parlament" ? "Recht" : t;

let haltungsDaten;
const haltungLaden = () => haltungsDaten ??= Promise.all([j("haltung"), j("abstimmungsliste")]).then(([h, l]) => {
  const nach = new Map(l.abstimmungen.map(a => [a.id, a])), kern = new Set(h.kern), fragen = h.fragen.map(id => nach.get(id)).filter(Boolean), themen = new Map();
  for (const a of [...fragen].sort((x, y) => kern.has(y.id) - kern.has(x.id) || y.datum.localeCompare(x.datum))) themen.set(a.thema, [...(themen.get(a.thema) || []), a]);
  return {nach, fragen, themen, kern: h.kern.map(id => nach.get(id)), fraktionen: h.fraktionen};
}).catch(e => { haltungsDaten = null; throw e; });
const JE_THEMA = 4;
const auswahlFragen = H => ICH.themen.length ? ICH.themen.flatMap(t => (H.themen.get(t) || []).slice(0, JE_THEMA)) : H.kern;

// Was jemand in der Sache gestimmt hat: "dafuer", "dagegen", "enthalten" oder "" (nicht abgestimmt oder noch nicht im Bundestag)
const inDerSache = (votum, a) => votum === "enthalten" ? "enthalten" : haltung(votum, a.richtung).art || "";
// Mehrheit einer Fraktion. Bei Gleichstand gibt es keine Position.
function mehrheit(z) {
  if (!z) return "";
  const [oben, zweite] = [...z].sort((a, b) => b - a);
  return !oben || oben === zweite ? "" : ["dafuer", "dagegen", "enthalten"][z.indexOf(oben)];
}
// Gezählt wird nur, wo beide Seiten Ja oder Nein gesagt haben.
function abgleich(position) {
  const r = {gleich: [], anders: [], offen: []};
  for (const id of beantwortet()) {
    const p = position(id);
    (p !== "dafuer" && p !== "dagegen" ? r.offen : p === ICH.antworten[id] ? r.gleich : r.anders).push(id);
  }
  return {...r, von: r.gleich.length + r.anders.length};
}
const abgleichMdb = async (id, H) => { const {voten, stellen} = await j(`abstimmungen/${id}`); return {...abgleich(x => H.nach.has(x) ? inDerSache(voten[x], H.nach.get(x)) : ""), voten, stellen}; };
const prozentText = (n, von) => `${Math.round(100 * n / von)} Prozent`;
const eigeneListe = () => beantwortet().length;

// Eine Zeile, die überall denselben Stand zeigt: im Wahlkreis, im Profil und auf der Startseite
async function vergleichsZeile(id) {
  const ziel = `<li><a class="zeile" href="#haltung/mit/${esc(id)}"><span class="haupt">`;
  if (!eigeneListe()) return `${ziel}<span class="tint">Mit meiner Haltung vergleichen</span></span>${CHEVRON}</a></li>`;
  const H = await haltungLaden(), a = await abgleichMdb(id, H);
  return `${ziel}Übereinstimmung mit mir</span><span class="wert">${a.von ? `${a.gleich.length} von ${a.von}` : "noch offen"}</span>${CHEVRON}</a></li>`;
}
async function letzteRede(id, thema) {
  const r = (await j(`reden/${id}`)).find(x => !thema || x.themen.includes(thema));
  return r && {...r, kurz: (await kurzVon(id))[r.id]};
}
const zuletztZeile = async m => { const r = await letzteRede(m.id).catch(() => null); return r ? `<li class="abst"><div class="datum">Zuletzt gesagt, ${esc(datum(r.datum, true))}</div>${redeKarte(m.id, r)}</li>` : ""; };
const redeKarte = (id, r) => `<details class="mehr rede-kurz"><summary>${esc(r.top || "Rede im Plenum")}</summary>
    ${kurzHtml(r.kurz, true) || `<p class="neben">Zu dieser Rede gibt es keine Zusammenfassung.</p>`}
    <a class="protokoll" href="${esc(r.link)}" target="_blank" rel="noopener">Amtliches Protokoll</a></details>`;

// Oben auf der Startseite: der eigene Wahlkreis auf einen Blick, sobald eine Person zum Vergleichen feststeht
async function meinUeberblick() {
  if (!ICH.mdb) return `<ul class="gruppe einstieg"><li><a class="zeile" href="#haltung"><span class="haupt">Wie hätten Sie gestimmt?<div class="neben">Echte Abstimmungen selbst entscheiden und vergleichen</div></span>${CHEVRON}</a></li></ul>`;
  const m = (await j("abgeordnete")).find(x => x.id === ICH.mdb);
  if (!m) return "";
  const r = await letzteRede(m.id).catch(() => null);
  return `<h2 class="kopfzeile">Mein Vergleich</h2><ul class="gruppe">${mdbZeile(m, m.wkr_name ? `Wahlkreis ${esc(m.wkr_name)}` : "Landesliste")}${await vergleichsZeile(m.id).catch(() => "")}
    ${r ? `<li class="abst"><div class="datum">Zuletzt gesagt, ${esc(datum(r.datum, true))}</div>${redeKarte(m.id, r)}</li>` : ""}</ul>`;
}

const FRAKTIONEN = ["CDU/CSU", "AfD", "SPD", "Grüne", "Linke"];
const antwortKnoepfe = a => `<div class="antworten" role="group" aria-label="Ihre Haltung">${["dafuer", "dagegen"].map(w => `<button type="button" data-frage="${esc(a.id)}" data-wahl="${w}" aria-pressed="${ICH.antworten[a.id] === w}">${WAHL[w]}</button>`).join("")}</div>`;
// Erst nach der eigenen Antwort sichtbar: von wem der Vorschlag kam und wer wie gestimmt hat
function aufloesung(a, H) {
  return `<div class="neben">${esc(a.von)}, abgestimmt am ${esc(datum(a.datum))}</div>
    <div class="fraktionsvoten">${FRAKTIONEN.map(f => { const z = H.fraktionen[a.id]?.[f] || [0, 0, 0], n = z[0] + z[1] + z[2]; return `<div><span>${punkt(f)}${esc(f)}</span>${n ? stimmBalken({ja: z[0], nein: z[1], enthalten: z[2]}, 1) : ""}<b>${n ? `${WAHL[mehrheit(z)] || "Geteilt"}${Math.max(...z) < n * .9 ? `, ${zahl(Math.max(...z))} von ${zahl(n)}` : ""}` : "–"}</b></div>`; }).join("")}</div>
    <div class="neben">Grün: dafür, rot: dagegen, grau: enthalten. Amtlicher Titel: ${esc(a.titel)}.${a.richtung === -1 ? " Abgestimmt wurde über die Empfehlung, die Vorlage abzulehnen. Ein Ja war deshalb eine Stimme dagegen." : ""} <a href="${esc(a.url)}" target="_blank" rel="noopener">Quelle</a></div>`;
}

const DATENSCHUTZ = "Ihre Antworten bleiben auf diesem Gerät und werden nicht übertragen.";
function speicherZeile() {
  return `<ul class="gruppe"><li><label class="zeile schalter"><span class="haupt">Auf diesem Gerät merken<div class="neben">${ICH.merken ? "Gespeichert, bis Sie es ausschalten." : "Sonst sind die Antworten nach dem Schließen weg."}</div></span><input type="checkbox" role="switch" id="h-merken"${ICH.merken ? " checked" : ""}></label></li>
    <li><button type="button" class="zeile mehr" id="h-weg">Antworten löschen</button></li></ul><p class="fussnote">${DATENSCHUTZ}</p>`;
}
function speicherBinden() {
  $("#h-merken")?.addEventListener("change", e => {
    ICH.merken = e.target.checked;
    const ok = ichSichern();
    if (!ok) { ICH.merken = false; e.target.checked = false; }
    e.target.closest("label").querySelector(".neben").textContent = !ok ? "Dieser Browser erlaubt kein Speichern." : ICH.merken ? "Gespeichert, bis Sie es ausschalten." : "Sonst sind die Antworten nach dem Schließen weg.";
  });
  $("#h-weg")?.addEventListener("click", () => { ICH = {antworten: {}, themen: [], mdb: "", merken: false}; ichSichern(); location.hash = "haltung"; });
}

let lauf = null; // laufender Durchgang: {fragen, i}
async function haltungSeite(teil, id) {
  const H = await haltungLaden();
  if (!location.hash.startsWith("#haltung")) return;
  document.title = "Wie hätten Sie gestimmt? – Redenradar";
  if (teil === "mit" && id) {
    const m = (await j("abgeordnete")).find(x => x.id === id);
    if (m) { ICH.mdb = id; ichSichern(); }
    return eigeneListe() ? ergebnis(H) : haltungStart(H, m);
  }
  if (teil === "fragen") return lauf ? frageKarte(H) : haltungStart(H);
  if (teil === "ergebnis") return eigeneListe() ? ergebnis(H) : haltungStart(H);
  haltungStart(H, ICH.mdb && (await j("abgeordnete")).find(x => x.id === ICH.mdb));
}

function haltungStart(H, m) {
  inhalt.innerHTML = `<a class="zurueck" href="#vergleich">‹ Themen</a>
    ${kopf("Wie hätten Sie gestimmt?", m ? `Entscheiden Sie selbst und vergleichen Sie sich mit ${esc(mdbName(m))}.` : "Entscheiden Sie selbst und vergleichen Sie sich mit Ihren Abgeordneten.")}
    <button type="button" class="knopf" id="h-los"></button>
    <p class="fussnote" id="h-umfang" role="status"></p>
    ${eigeneListe() ? `<a class="link ergebnis-link" href="#haltung/ergebnis">Bisheriges Ergebnis ansehen</a>` : ""}
    <h2 class="kopfzeile">Nur Themen, die mir wichtig sind</h2>
    <div class="chips umbruch" role="group" aria-label="Themen">${[...H.themen.keys()].sort((a, b) => a.localeCompare(b, "de")).map(t => `<button type="button" data-wichtig="${esc(t)}" aria-pressed="${ICH.themen.includes(t)}">${esc(VON_THEMA(t))}</button>`).join("")}</div>
    <p class="fussnote">${DATENSCHUTZ}</p>
    ${mehrInfo("Woher die Fragen kommen", `Alle Fragen sind namentliche Abstimmungen des Bundestages seit 2025. Weggelassen sind ganze Haushalte, Abstimmungen über mehrere Dinge zugleich, Wiederholungen und Fragen, die ohne Fachwissen kaum zu beantworten sind. Die Kurzfassung mischt Vorschläge aller Seiten: vier aus der Koalition, drei von den Grünen, je zwei von Linken und AfD, einer fraktionsübergreifend. Von wem ein Vorschlag stammt, erfahren Sie erst nach Ihrer Antwort.`)}`;
  const zeige = () => {
    const f = auswahlFragen(H), offen = f.filter(a => !ICH.antworten[a.id]).length;
    $("#h-umfang").textContent = `${ICH.themen.length ? `${f.length} ${f.length === 1 ? "Frage" : "Fragen"} zu Ihren Themen` : `Ohne Auswahl: ${f.length} Fragen quer durch die Themen`}${offen && offen < f.length ? `, ${offen} noch offen` : ""}.`;
    $("#h-los").textContent = offen < f.length ? offen ? "Weiter" : "Antworten durchgehen" : "Los geht’s";
  };
  inhalt.querySelectorAll("[data-wichtig]").forEach(b => b.addEventListener("click", () => {
    const t = b.dataset.wichtig, an = !ICH.themen.includes(t);
    ICH.themen = an ? [...ICH.themen, t] : ICH.themen.filter(x => x !== t);
    b.setAttribute("aria-pressed", an); ichSichern(); zeige();
  }));
  $("#h-los").addEventListener("click", () => { const f = auswahlFragen(H), i = f.findIndex(a => !ICH.antworten[a.id]); lauf = {fragen: f, i: Math.max(0, i)}; location.hash = "haltung/fragen"; });
  zeige();
}

function frageKarte(H) {
  const {fragen, i} = lauf, a = fragen[i], bisher = ICH.antworten[a.id];
  inhalt.innerHTML = `<div class="durchgang">
    <div class="durchgang-kopf"><button type="button" class="textknopf" id="h-zurueck">‹ ${i ? "Zurück" : "Themen wählen"}</button><span>${i + 1} von ${fragen.length}</span></div>
    <div class="fortschritt" role="progressbar" aria-label="Fortschritt" aria-valuemin="0" aria-valuemax="${fragen.length}" aria-valuenow="${i}"><i style="width:${(100 * i / fragen.length).toFixed(1)}%"></i></div>
    <section class="frage"><p class="datum">${esc(a.thema)}</p><h1 tabindex="-1">${esc(a.sache)}</h1></section>
    <div class="antworten gross" role="group" aria-label="Ihre Haltung">${["dafuer", "dagegen"].map(w => `<button type="button" data-w="${w}" aria-pressed="${bisher === w}">${WAHL[w]}</button>`).join("")}</div>
    <button type="button" class="textknopf ueberspringen" data-w="egal">Überspringen</button>
  </div>`;
  inhalt.querySelector("h1").focus({preventScroll: true});
  $("#h-zurueck").addEventListener("click", () => { if (!i) { location.hash = "haltung"; return; } lauf.i--; frageKarte(H); });
  inhalt.querySelectorAll("[data-w]").forEach(b => b.addEventListener("click", () => {
    ICH.antworten[a.id] = b.dataset.w; ichSichern();
    if (i + 1 < fragen.length) { lauf.i++; frageKarte(H); return; }
    lauf = null; location.hash = eigeneListe() ? "haltung/ergebnis" : "haltung";
  }));
}

// Auswahl der Person zum Vergleichen: Postleitzahl oder Name
function personWaehlen(ziel, H) {
  ziel.innerHTML = `<form class="suchfeld" role="search" onsubmit="return false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
    <input type="search" id="h-wer" placeholder="Postleitzahl oder Name" aria-label="Postleitzahl oder Name" autocomplete="off" enterkeyhint="search"></form><div id="h-personen" aria-live="polite"></div>`;
  let nr = 0;
  $("#h-wer").addEventListener("input", async e => {
    const w = e.target.value.trim(), n = ++nr;
    let liste = [], text = "";
    const alle = (await j("abgeordnete")).filter(m => !m.ende);
    if (/^\d{5}$/.test(w)) {
      const kreise = [].concat((await j("plz"))[w] ?? []);
      liste = kreise.flatMap(k => alle.filter(m => +m.wkr_nummer === k));
      if (!kreise.length) text = "Zu dieser Postleitzahl haben wir keinen Wahlkreis gefunden.";
      else if (!liste.length) { const [, land, name] = bundeslandVon(kreise[0]); liste = alle.filter(m => m.wkr_land === land); text = `In diesem Wahlkreis ist derzeit niemand direkt gewählt. Wählen Sie jemanden aus ${name}.`; }
      else if (kreise.length > 1) text = "Diese Postleitzahl reicht über mehrere Wahlkreise. Welcher gilt, hängt von der Straße ab.";
    } else if (/^\D{2,}/.test(w)) { liste = alle.filter(m => `${m.vorname} ${m.nachname}`.toLowerCase().includes(w.toLowerCase())).slice(0, 8); if (!liste.length) text = "Niemanden mit diesem Namen gefunden."; }
    if (n !== nr || !$("#h-personen")) return;
    $("#h-personen").innerHTML = `${text ? `<p class="fussnote">${esc(text)}</p>` : ""}${liste.length ? `<ul class="gruppe">${liste.map(m => `<li><a class="zeile" href="#haltung/mit/${esc(m.id)}"><span class="haupt">${esc(mdbName(m))}<div class="neben">${punkt(m.fraktion)}${esc(m.fraktion)}${m.wkr_name ? ` · ${esc(m.wkr_name)}` : ""}</div></span>${CHEVRON}</a></li>`).join("")}</ul>` : ""}`;
  });
}

async function ergebnis(H) {
  const alle = await j("abgeordnete"), m = alle.find(x => x.id === ICH.mdb), n = eigeneListe();
  const partei = FRAKTIONEN.map(f => ({f, r: abgleich(id => mehrheit(H.fraktionen[id]?.[f]))})).sort((x, y) => (y.r.von ? y.r.gleich.length / y.r.von : -1) - (x.r.von ? x.r.gleich.length / x.r.von : -1) || y.r.von - x.r.von);
  let person = "";
  if (m) {
    const r = await abgleichMdb(m.id, H), name = esc(mdbName(m));
    // Wie oft stimmt die Person über alle Abstimmungen hinweg wie die Mehrheit ihrer Fraktion?
    const treu = Object.entries(H.fraktionen).map(([id, z]) => [inDerSache(r.voten[id], H.nach.get(id)), mehrheit(z[m.fraktion])]).filter(([p, f]) => p && f), wie = treu.filter(([p, f]) => p === f).length;
    const zeile = id => { const a = H.nach.get(id), v = r.voten[id], p = inDerSache(v, a);
      return `<li class="abst"><div class="datum">${esc(a.thema)}</div><h3>${esc(a.sache)}</h3>
        <div class="paar"><span>Sie <b>${WAHL[ICH.antworten[id]]}</b></span><span>${esc(m.nachname)} <b>${WAHL[p] || (v ? VOTUM_TEXT[v] || "Nicht abgestimmt" : "Noch nicht im Bundestag")}</b></span></div>
        ${r.stellen[id] ? `<details class="mehr"><summary>Was ${esc(m.nachname)} dazu sagte</summary><div class="aus-reden"><q>${esc(kuerze(r.stellen[id].text, 320))}</q><div class="neben">Automatisch ausgewählt. <a href="${esc(r.stellen[id].link)}" target="_blank" rel="noopener">Rede vom ${esc(datum(r.stellen[id].datum, true))}</a></div></div></details>` : ""}
        <details class="mehr"><summary>So stimmten die Fraktionen</summary>${aufloesung(a, H)}</details></li>`; };
    const block = (titel, l, offen) => l.length ? `<details class="gruppe themengruppe"${offen ? " open" : ""}><summary class="zeile"><span class="haupt">${titel}</span><span class="wert">${l.length}</span>${CHEVRON}</summary><ul class="gruppe">${l.map(zeile).join("")}</ul></details>` : "";
    const themen = ICH.themen.length ? ICH.themen : [...new Set(beantwortet().map(id => H.nach.get(id).thema))], p = await j(`profil/${m.id}`);
    const reden = (await Promise.all(themen.map(async t => { const z = p.themen.find(x => x.thema === t); return z && {t, n: z.reden, r: await letzteRede(m.id, t)}; }))).filter(x => x?.r).sort((a, b) => b.n - a.n);
    const stumm = themen.filter(t => t !== "Recht und Parlament" && !reden.some(x => x.t === t));
    person = `<section class="karte resultat"><p class="wer">Sie und <a href="#mdb/${esc(m.id)}">${name}</a><span>${punkt(m.fraktion)}${esc(m.fraktion)}${m.wkr_name ? ` · ${esc(m.wkr_name)}` : ""}</span></p>
        ${r.von ? `<p class="gross"><b>${r.gleich.length} von ${r.von}</b> gleich entschieden</p>
        <div class="kacheln" role="img" aria-label="${r.gleich.length} gleich, ${r.anders.length} anders">${"<i class=\"g\"></i>".repeat(r.gleich.length)}${"<i></i>".repeat(r.anders.length)}</div>
        <p class="neben">Das sind ${prozentText(r.gleich.length, r.von)}.${r.offen.length ? ` ${r.offen.length === 1 ? "Eine weitere Frage zählt" : `${r.offen.length} weitere Fragen zählen`} nicht, weil ${name} sich enthalten oder nicht abgestimmt hat.` : ""}</p>` : `<p>${name} hat bei keiner dieser Abstimmungen mit Ja oder Nein gestimmt.</p>`}
        ${m.fraktion !== "fraktionslos" && treu.length ? `<p class="neben">Gut zu wissen: ${name} stimmte in ${zahl(wie)} von ${zahl(treu.length)} Abstimmungen wie die Mehrheit der eigenen Fraktion.</p>` : ""}</section>
      <details class="weitere"><summary>Mit jemand anderem vergleichen</summary><div id="h-wahl"></div></details>
      <h2 class="kopfzeile">Frage für Frage</h2><div class="themengruppen">${block("Anders entschieden", r.anders, r.anders.length < 6)}${block("Gleich entschieden", r.gleich)}${block("Nicht vergleichbar", r.offen)}</div>
      <p class="fussnote">Wer einen Vorschlag ablehnt, kann das Ziel trotzdem teilen. Koalitionen lehnen Vorschläge der Opposition fast immer ab.</p>
      ${reden.length || stumm.length ? `<h2 class="kopfzeile">Was ${esc(m.nachname)} zu ${ICH.themen.length ? "Ihren" : "diesen"} Themen sagt</h2><ul class="gruppe gekuerzt">${reden.map(x => `<li class="abst"><div class="datum">${esc(x.t)} · ${anzahlReden(x.n)}, zuletzt ${esc(datum(x.r.datum, true))}</div>${redeKarte(m.id, x.r)}</li>`).join("")}${stumm.length ? `<li><p class="leer">Keine Rede zugeordnet: ${esc(stumm.join(", "))}</p></li>` : ""}
        ${reden.length > 3 ? `<li class="nur-gekuerzt"><button type="button" class="zeile mehr" data-alle>Alle ${reden.length} Themen zeigen</button></li>` : ""}</ul>` : ""}`;
  }
  if (!/^#haltung\/(ergebnis|mit)/.test(location.hash)) return;
  inhalt.innerHTML = `<a class="zurueck" href="#haltung">‹ Fragen</a>${kopf("Ihr Vergleich", `${n} ${n === 1 ? "Frage" : "Fragen"} beantwortet`)}
    ${person || `<h2 class="kopfzeile">Mit wem vergleichen?</h2><div id="h-wahl"></div>`}
    <h2 class="kopfzeile">Fraktionen im Vergleich</h2>
    <ul class="gruppe balkenliste">${partei.map(({f, r}) => `<li><div class="balkenzeile fest"><span>${punkt(f)}${esc(f)}</span><b>${r.von ? `${r.gleich.length} von ${r.von}` : "–"}</b><i style="width:${r.von ? (100 * r.gleich.length / r.von).toFixed(1) : 0}%;background:${farbe(f)}"></i></div></li>`).join("")}</ul>
    <p class="fussnote">Verglichen wird mit der Mehrheit der Fraktion. Keine Wahlempfehlung.</p>
    ${mehrInfo("So wird gerechnet", "Gezählt werden nur Fragen, bei denen Sie und die andere Seite dafür oder dagegen waren. Übersprungene Fragen, Enthaltungen und fehlende Stimmen zählen nicht mit, deshalb unterscheiden sich die Gesamtzahlen. Alle Fragen zählen gleich viel. Verglichen wird die Stimme zur Vorlage, nicht die Begründung. Wenige Antworten ergeben nur ein grobes Bild.")}
    <h2 class="kopfzeile">Ihre Antworten</h2>${speicherZeile()}`;
  personWaehlen($("#h-wahl"), H); speicherBinden();
}

// ---------- Themen ----------
async function themenListe() {
  inhalt.innerHTML = laden();
  const [{"": liste, ohne}, H] = await Promise.all([j("themen"), haltungLaden()]);
  const m = ICH.mdb && (await j("abgeordnete")).find(x => x.id === ICH.mdb), r = m && eigeneListe() ? await abgleichMdb(m.id, H) : null;
  const themen = [...liste].filter(t => t.reden || H.themen.has(t.thema)).sort((a, b) => b.reden - a.reden), max = Math.max(...themen.map(t => t.reden));
  for (const t of H.themen.keys()) if (!themen.some(x => x.thema === t)) themen.push({thema: t, reden: 0});
  if (!/^#(vergleich|themen)/.test(location.hash)) return;
  inhalt.innerHTML = `${kopf("Themen", "Was ist Ihnen wichtig, und wie entscheidet der Bundestag?")}
    <a class="karte haltungskarte" href="#haltung${eigeneListe() ? "/ergebnis" : ""}"><span><b>${r?.von ? `Sie und ${esc(mdbName(m))}: ${r.gleich.length} von ${r.von} gleich` : eigeneListe() ? "Ihr Vergleich" : "Wie hätten Sie gestimmt?"}</b>
      ${eigeneListe() ? `${eigeneListe()} ${eigeneListe() === 1 ? "Frage" : "Fragen"} beantwortet. Ergebnis ansehen` : `${H.kern.length} echte Abstimmungen, selbst entschieden. Danach sehen Sie, wer genauso gestimmt hat.`}</span>${CHEVRON}</a>
    <h2 class="kopfzeile">Alle Themen</h2>
    <ul class="gruppe balkenliste">${themen.map(t => { const f = H.themen.get(t.thema) || [], b = f.filter(a => WAHL[ICH.antworten[a.id]]).length;
      return `<li><a class="balkenzeile" href="#vergleich/${encodeURIComponent(t.thema)}"><span>${esc(t.thema)}</span>${CHEVRON}${t.reden ? `<i style="width:${(100 * t.reden / max).toFixed(1)}%"></i>` : ""}<small>${[t.reden ? anzahlReden(t.reden) : "", f.length ? `${b ? `${b} von ` : ""}${f.length} ${f.length === 1 ? "Frage" : "Fragen"}${b ? " beantwortet" : ""}` : ""].filter(Boolean).join(" · ")}</small></a></li>`; }).join("")}</ul>
    ${mehrInfo("So wird gezählt", `Ein Programm ordnet die Reden nach Stichworten zu und kann danebenliegen. Eine Rede kann zu mehreren Themen zählen. Bei ${zahl(ohne)} von ${zahl(STAND.reden)} Reden passt keines der Themen eindeutig, oft sind das kurze Fragen und Antworten.`)}`;
}

async function themaSeite(thema) {
  inhalt.innerHTML = laden();
  const [{"": liste, fraktionen}, H, trends] = await Promise.all([j("themen"), haltungLaden(), j("trends")]);
  const t = liste.find(x => x.thema === thema), fragen = H.themen.get(thema) || [];
  if (!t && !fragen.length) return themenListe();
  const m = ICH.mdb && (await j("abgeordnete")).find(x => x.id === ICH.mdb), voten = m ? (await j(`abstimmungen/${m.id}`)).voten : null;
  const p = m && await j(`profil/${m.id}`), nReden = p?.themen.find(x => x.thema === thema)?.reden || 0, r = nReden ? await letzteRede(m.id, thema) : null;
  if (!location.hash.startsWith("#vergleich/")) return;
  document.title = `${thema} – Redenradar`;
  const frage = a => { const w = ICH.antworten[a.id], v = voten?.[a.id], pos = m && inDerSache(v, a);
    return `<h3>${esc(a.sache)}</h3>${antwortKnoepfe(a)}${WAHL[w] ? `<div class="aufloesung">${m ? `<p>${esc(mdbName(m))}: <b>${WAHL[pos] || (v ? VOTUM_TEXT[v] || "Nicht abgestimmt" : "Noch nicht im Bundestag")}</b></p>` : ""}<details class="mehr"${m ? "" : " open"}><summary>So stimmten die Fraktionen</summary>${aufloesung(a, H)}</details></div>` : ""}`; };
  const f = Object.entries(t?.fraktionen || {}).sort((a, b) => b[1] - a[1]), max = Math.max(1, ...f.map(x => x[1]));
  const d = trends.DE?.[thema];
  inhalt.innerHTML = `<a class="zurueck" href="#vergleich">‹ Themen</a>${kopf(thema, t?.reden ? `${anzahlReden(t.reden)} seit ${esc(datum(STAND.von))}` : "")}
    ${fragen.length ? `<h2 class="kopfzeile">Wie hätten Sie gestimmt?</h2><ul class="gruppe gekuerzt">${fragen.map(a => `<li class="abst" data-karte="${esc(a.id)}">${frage(a)}</li>`).join("")}
      ${fragen.length > 3 ? `<li class="nur-gekuerzt"><button type="button" class="zeile mehr" data-alle>${fragen.length - 3 === 1 ? "Eine weitere Frage" : `${fragen.length - 3} weitere Fragen`} zeigen</button></li><li hidden></li>` : ""}</ul>
      <p class="fussnote">Wer wie gestimmt hat, sehen Sie nach Ihrer Antwort. ${eigeneListe() ? "" : DATENSCHUTZ}</p>` : ""}
    <h2 class="kopfzeile">${m ? `Was ${esc(mdbName(m))} dazu sagt` : "Wie steht Ihr Wahlkreis dazu?"}</h2>
    ${m ? `<ul class="gruppe">${r ? `<li class="abst"><div class="datum">${anzahlReden(nReden)}, zuletzt ${esc(datum(r.datum, true))}</div>${redeKarte(m.id, r)}</li>` : `<li><p class="leer">Bisher keine Rede, die diesem Thema zugeordnet ist.</p></li>`}<li><a class="zeile" href="#mdb/${esc(m.id)}"><span class="haupt tint">Zum Profil</span>${CHEVRON}</a></li></ul>` : `<div id="h-wahl"></div>`}
    ${f.length ? `<h2 class="kopfzeile">Wer redet darüber?</h2><div class="karte parteien">${f.map(([x, n]) => `<div class="partei"><span>${punkt(x)}${esc(x)}</span><b>${zahl(n)}</b><i style="width:${(100 * n / max).toFixed(1)}%;background:${farbe(x)}"></i>${fraktionen?.[x] ? `<small>${(100 * n / fraktionen[x]).toLocaleString("de-DE", {maximumFractionDigits: 1})} % aller Reden der ${x === "fraktionslos" ? "Fraktionslosen" : "Fraktion"}</small>` : ""}</div>`).join("")}</div>
      <p class="fussnote">Gezählt nach heutiger Fraktion. Größere Fraktionen haben mehr Redezeit.</p>` : ""}
    ${d ? `<h2 class="kopfzeile">Redezeit im Verlauf</h2><div class="karte diagramm"><svg id="kurve" role="img"></svg></div><p class="fussnote">Anteil des Themas an allen gesprochenen Wörtern einer Fraktion, je Quartal.</p>` : ""}`;
  if (d) linien($("#kurve"), d.perioden, d.reihen.map(x => ({name: x.fraktion, farbe: farbe(x.fraktion, x.familie), werte: x.werte})), `Anteil der Redezeit zum Thema ${thema} je Fraktion im Bundestag`);
  if (!m) personWaehlen($("#h-wahl"), H);
  inhalt.querySelectorAll("[data-karte]").forEach(li => li.addEventListener("click", e => {
    const b = e.target.closest("[data-frage]"); if (!b) return;
    const id = b.dataset.frage, w = b.dataset.wahl;
    if (ICH.antworten[id] === w) delete ICH.antworten[id]; else ICH.antworten[id] = w;
    ichSichern(); li.innerHTML = frage(H.nach.get(id)); li.querySelector(`[data-wahl=${w}]`).focus({preventScroll: true});
  }));
}

// ---------- Navigation ----------
function route() {
  const [teil, id, sub] = location.hash.slice(1).split("/").map(decodeURIComponent);
  const nav = teil === "frage" ? "frage" : ["vergleich", "themen", "haltung"].includes(teil) ? "vergleich" : "start";
  document.querySelectorAll("[data-nav]").forEach(a => a.toggleAttribute("aria-current", false));
  document.querySelectorAll(`[data-nav=${nav}]`).forEach(a => a.setAttribute("aria-current", "page"));
  document.title = "Redenradar";
  if (teil === "mdb" && id) profil(id, sub);
  else if (teil === "karte" || (teil === "wahlkreis" && +id >= 1 && +id <= 299)) { letztePlz = ""; letzterWkr = teil === "wahlkreis" ? String(+id) : ""; karteSeite(teil === "karte" && BUNDESLAENDER.some(b => b[1] === id) ? id : "", teil === "wahlkreis" ? +id : 0); }
  else if (teil === "ausschuesse") ausschussListe();
  else if (teil === "ausschuss") ausschussSeite(id).catch(e => inhalt.innerHTML = fehler(e));
  else if (teil === "emails") emailSeite(id, sub).catch(e => inhalt.innerHTML = fehler(e));
  else if (teil === "frage") frageSeite();
  else if (teil === "haltung") haltungSeite(id, sub).catch(e => inhalt.innerHTML = fehler(e));
  else if (nav === "vergleich") (sub && sub !== "DE" ? vergleichSeite(id, sub) : id ? themaSeite(id) : themenListe()).catch(e => inhalt.innerHTML = fehler(e));
  else { letzterWkr = ""; const {q, suche} = start(); letztePlz = teil === "plz" && /^\d{5}$/.test(id || "") ? id : ""; q.value = letztePlz; suche(); }
  window.scrollTo(0, 0);
}
addEventListener("hashchange", route);
// Gekürzte Listen und Redestellen aufklappen
inhalt.addEventListener("click", e => {
  const alle = e.target.closest("[data-alle]"), ganz = e.target.closest("[data-ganz]"), wkr = e.target.closest("[data-pin-wkr]");
  if (wkr) pinKlick(wkr, wkr.dataset.pinWkr, WKRPINS);
  if (alle) alle.closest(".gekuerzt").classList.remove("gekuerzt");
  if (ganz) { const k = ganz.parentElement; k.nextElementSibling.hidden = false; k.remove(); }
});
Promise.all([api("/api/stand"), j("aemter").catch(() => null)]).then(([s, a]) => {
  STAND = s; aemterSetzen(a);
  const de = s.laender.find(l => l.land === "DE"), rest = s.laender.filter(l => l.land !== "DE");
  $("#stand").textContent = de ? `Stand: ${zahl(de.reden)} Bundestagsreden, ${datum(de.von)} bis ${datum(de.bis)}.${rest.length ? ` Zum Vergleich: ${zahl(rest.reduce((n, l) => n + l.reden, 0))} Reden aus ${rest.length} weiteren Parlamenten Europas.` : ""}`
    : `Stand: ${zahl(s.reden)} Reden, ${datum(s.von)} bis ${datum(s.bis)}.`;
}).catch(() => {}).finally(route);
}
