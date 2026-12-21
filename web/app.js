// Redenradar – Leseroberfläche. Reines JavaScript, keine Bibliotheken.
// Läuft mit der Python-API oder, wenn window.REDENRADAR_STATISCH gesetzt ist, als statische Demo
// mit vorberechneten JSON-Dateien im Ordner data/ (etwa auf GitHub Pages).
{
const $ = s => document.querySelector(s);
const inhalt = $("#inhalt");
const STATISCH = !!window.REDENRADAR_STATISCH;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const FARBE = {"CDU/CSU":"var(--cdu)","SPD":"#e3000f","Grüne":"#34a853","FDP":"#f5c400","AfD":"#009ee0","Linke":"#be3075","BSW":"#7d254f","fraktionslos":"#8e8e93"};
const punkt = f => f ? `<span class="punkt" style="background:${FARBE[f] || "#8e8e93"}"></span>` : "";
const datum = (d, kurz) => d ? new Date(d + "T12:00:00").toLocaleDateString("de-DE", kurz ? {day:"numeric", month:"short", year:"numeric"} : {day:"numeric", month:"long", year:"numeric"}) : "";
const kuerze = (t, n) => t.length <= n ? t : t.slice(0, t.lastIndexOf(" ", n)) + " …";
const zahl = n => Number(n || 0).toLocaleString("de-DE");
const CHEVRON = `<svg class="chevron" viewBox="0 0 8 13" aria-hidden="true"><path d="M1.5 1.5l5 5-5 5"/></svg>`;
const VOTUM = {"ja":"v-ja","nein":"v-nein","enthalten":"v-enthalten"};
let STAND = {};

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
  const u = new URL(pfad, "http://x"), p = u.pathname.split("/").filter(Boolean).slice(1), q = u.searchParams;
  if (p[0] === "stand") return j("stand");
  if (p[0] === "themen") return j("themen");
  if (p[0] === "trends") return (await j("trends"))[q.get("thema")];
  if (p[0] === "reden") return j(`rede/${p[1]}`);
  if (p[0] === "abgeordnete" && !p[1]) {
    const s = (q.get("q") || "").trim().toLowerCase();
    return (await j("abgeordnete")).filter(m => !s || `${m.vorname} ${m.nachname}`.toLowerCase().includes(s)
      || (m.wkr_name || "").toLowerCase().includes(s) || m.wkr_nummer === s).slice(0, +(q.get("limit") || 25));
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

// Ersatz für die KI-Fragefunktion in der statischen Demo: Stichwortsuche über die Redeabschnitte
async function stichwortSuche(f) {
  const stamm = w => w.toLowerCase().slice(0, 6);
  const STOPP = new Set("wird werden wurde gesagt sagen sagt dazu über ueber eine einer einen eines dass oder aber auch wie was wer wann warum welche welcher zum zur beim nicht noch mehr sehr haben hat sind sein ihre seine diese dieser dieses gibt steht stehen fraktion fraktionen bundestag".split(" "));
  const woerter = [...new Set((f.frage.match(/[\p{L}\d]{4,}/gu) || []).filter(w => !STOPP.has(w.toLowerCase())).map(stamm))];
  const treffer = (await j("abschnitte")).filter(a => (!f.mdb || a.redner_id === f.mdb) && (!f.fraktion || a.fraktion === f.fraktion)
      && (!f.von || a.datum >= f.von) && (!f.bis || a.datum <= f.bis))
    .map(a => { const t = a.text.toLowerCase(); return {a, n: woerter.filter(w => t.includes(w)).length}; })
    .filter(x => x.n).sort((x, y) => y.n - x.n);
  const gesehen = new Set(), belege = [];
  for (const {a} of treffer) { if (gesehen.has(a.rede_id)) continue; gesehen.add(a.rede_id); belege.push({...a, zitat: a.text}); if (belege.length === 5) break; }
  return {antwort: null, belege, hinweis: "In dieser Demo sucht der Redenradar nur nach Stichworten. In der vollen Version antwortet eine KI in zwei, drei Sätzen, und jedes Zitat wird gegen das Protokoll geprüft."};
}

const laden = () => `<p class="laden">Wird geladen …</p>`;
const fehler = e => `<p class="hinweis">Das hat nicht geklappt: ${esc(e.message)}</p>`;
const kopf = (titel, unter) => `<h1 class="titel">${esc(titel)}</h1>${unter ? `<p class="untertitel">${unter}</p>` : ""}`;

// ---------- Abgeordnete ----------
function start() {
  inhalt.innerHTML = `${kopf("Abgeordnete", "Was hat Ihr Abgeordneter im Bundestag gesagt, und wie hat er abgestimmt?")}
    <form class="suchfeld" role="search" onsubmit="return false">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
      <input type="search" id="q-mdb" placeholder="Name oder Wahlkreis" aria-label="Abgeordnete suchen" autocomplete="off" enterkeyhint="search">
    </form>
    <ul class="gruppe" id="treffer" aria-live="polite"></ul>`;
  const q = $("#q-mdb");
  let t;
  const suche = async () => {
    const liste = await api(`/api/abgeordnete?q=${encodeURIComponent(q.value)}&limit=25`).catch(() => []);
    $("#treffer").innerHTML = liste.map(m => `<li><a class="zeile" href="#mdb/${esc(m.id)}">
      <div class="haupt">${esc([m.titel, m.vorname, m.nachname].filter(Boolean).join(" "))}
        <div class="neben">${punkt(m.fraktion)}${esc(m.fraktion || "")} · ${m.wkr_name ? esc(m.wkr_name) : `Landesliste ${esc(m.wkr_land || "")}`}</div></div>
      <span class="wert">${zahl(m.reden)}</span>${CHEVRON}</a></li>`).join("") || `<li><p class="leer">Niemand gefunden.</p></li>`;
  };
  q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(suche, 150); });
  suche();
}

async function profil(id, reiter = "reden") {
  inhalt.innerHTML = laden();
  let p;
  try { p = await api(`/api/abgeordnete/${encodeURIComponent(id)}`); } catch (e) { inhalt.innerHTML = fehler(e); return; }
  const a = p.aktuell || {};
  const name = [p.titel, p.vorname, p.nachname].filter(Boolean).join(" ");
  document.title = `${name} – Redenradar`;
  inhalt.innerHTML = `<a class="zurueck" href="#start">‹ Abgeordnete</a>
    ${kopf(name, `${punkt(a.fraktion)}${esc(a.fraktion || p.partei)} · ${a.wkr_name ? `Wahlkreis ${esc(a.wkr_name)}` : `Landesliste ${esc(a.wkr_land || "")}`}`)}
    <div class="zahlen">
      <div><b>${zahl(p.reden)}</b><span>Reden</span></div>
      <div><b>${zahl(p.woerter)}</b><span>Wörter</span></div>
      <div><b>${p.bis ? esc(new Date(p.bis + "T12:00:00").toLocaleDateString("de-DE")) : "–"}</b><span>Letzte Rede</span></div>
    </div>
    <div class="segment voll" role="tablist">
      <button role="tab" data-r="reden">Reden</button>
      <button role="tab" data-r="abstimmungen">Abstimmungen</button>
      <button role="tab" data-r="frage">Fragen</button>
    </div>
    <div id="reiter-inhalt"></div>`;
  inhalt.querySelectorAll("[data-r]").forEach(b => {
    b.setAttribute("aria-selected", b.dataset.r === reiter);
    b.addEventListener("click", () => location.hash = `mdb/${id}/${b.dataset.r}`);
  });
  if (reiter === "abstimmungen") abstimmungen(id);
  else if (reiter === "frage") frageForm($("#reiter-inhalt"), {mdb: id, name});
  else redenListe(id, p.themen);
}

async function redenListe(id, themen, thema) {
  const ziel = $("#reiter-inhalt");
  const reden = await api(`/api/abgeordnete/${encodeURIComponent(id)}/reden${thema ? `?thema=${encodeURIComponent(thema)}` : ""}`);
  ziel.innerHTML = `${themen.length ? `<div class="chips" role="group" aria-label="Nach Thema filtern">
      <button aria-pressed="${!thema}" data-t="">Alle</button>
      ${themen.map(t => `<button aria-pressed="${t.thema === thema}" data-t="${esc(t.thema)}">${esc(t.thema)}<small>${t.reden}</small></button>`).join("")}</div>` : ""}
    <ul class="gruppe">${reden.map(r => `<li><details class="rede" data-id="${esc(r.id)}"><summary>
      <div class="datum">${esc(datum(r.datum))} · ${zahl(r.woerter)} Wörter</div>
      <div class="top">${esc(r.top || "Rede im Plenum")}</div>
      <p class="auszug">${esc(r.anfang)}</p></summary>
      <div class="volltext">Wird geladen …</div>
      <a class="link" href="${esc(r.link)}" target="_blank" rel="noopener">Amtliches Protokoll öffnen</a>
    </details></li>`).join("") || `<li><p class="leer">Keine Reden gefunden.</p></li>`}</ul>`;
  ziel.querySelectorAll("[data-t]").forEach(b => b.addEventListener("click", () => redenListe(id, themen, b.dataset.t || null)));
  ziel.querySelectorAll("details.rede").forEach(d => d.addEventListener("toggle", async () => {
    if (!d.open || d.dataset.geladen) return;
    d.querySelector(".volltext").textContent = (await api(`/api/reden/${encodeURIComponent(d.dataset.id)}`)).text;
    d.dataset.geladen = 1;
  }));
}

async function abstimmungen(id) {
  const ziel = $("#reiter-inhalt");
  ziel.innerHTML = laden();
  let liste;
  try { liste = await api(`/api/abgeordnete/${encodeURIComponent(id)}/abstimmungen`); } catch (e) { ziel.innerHTML = fehler(e); return; }
  ziel.innerHTML = `<ul class="gruppe">${liste.map(x => {
      const v = x.votum || "nicht abgegeben";
      const r = x.redestellen[0];
      return `<li class="abst"><div class="abst-kopf"><div>
          <div class="rede"><div class="datum">${esc(datum(x.abstimmung.datum))}</div></div>
          <h3>${esc(x.abstimmung.titel)}</h3></div>
          <span class="pille ${VOTUM[v] || "v-nicht"}">${esc(v[0].toUpperCase() + v.slice(1))}</span></div>
        ${r ? `<div class="aus-reden"><q>${esc(kuerze(r.text, 260))}</q>
          <div class="neben"><a href="${esc(r.link)}" target="_blank" rel="noopener">Rede vom ${esc(datum(r.datum, true))}</a></div></div>`
          : `<div class="neben" style="margin-top:6px">Keine Rede zum Thema gefunden.</div>`}
      </li>`;
    }).join("") || `<li><p class="leer">Keine namentlichen Abstimmungen.</p></li>`}</ul>
    <p class="fussnote">Votum bei der namentlichen Abstimmung und die passendste Stelle aus den eigenen Reden. Ob beides zusammenpasst, bewerten wir nicht.</p>`;
}

// ---------- Fragen ----------
function frageSeite() {
  inhalt.innerHTML = `${kopf("Fragen", "Fragen Sie, was im Bundestag gesagt wurde. Die Antwort zeigt die Belege im Wortlaut.")}<div id="frage-box"></div>`;
  frageForm($("#frage-box"), {});
}

function frageForm(ziel, {mdb, name}) {
  const fr = Object.keys(FARBE).filter(f => f !== "fraktionslos");
  ziel.innerHTML = `<form id="f-frage">
      <label class="kopfzeile" for="frage-text" style="display:block;margin-left:0">${name ? `Frage an die Reden von ${esc(name)}` : "Ihre Frage"}</label>
      <textarea id="frage-text" maxlength="300" placeholder="${name ? "Wie steht sie zur Wehrpflicht?" : "Wie begründet die SPD die Haltelinie bei der Rente?"}"></textarea>
      <div class="felder">
        ${mdb ? "" : `<select id="frage-fraktion" aria-label="Fraktion"><option value="">Alle Fraktionen</option>${fr.map(f => `<option>${esc(f)}</option>`).join("")}</select>`}
        <input type="date" id="frage-von" aria-label="Von">
        <input type="date" id="frage-bis" aria-label="Bis">
      </div>
      <button class="knopf" id="frage-los">Antwort suchen</button></form>
    <div id="antwort" aria-live="polite"></div>`;
  $("#f-frage").addEventListener("submit", async e => {
    e.preventDefault();
    const text = $("#frage-text").value.trim();
    if (text.length < 3) return;
    const knopf = $("#frage-los"); knopf.disabled = true;
    $("#antwort").innerHTML = laden();
    try {
      const r = await api("/api/frage", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({
        frage: text, mdb: mdb || null, fraktion: $("#frage-fraktion")?.value || null,
        von: $("#frage-von").value || null, bis: $("#frage-bis").value || null})});
      $("#antwort").innerHTML = `
        ${r.antwort ? `<h2 class="kopfzeile">Antwort</h2><div class="karte"><p class="antwort">${esc(r.antwort)}</p></div>` : ""}
        ${r.hinweis ? `<p class="hinweis">${esc(r.hinweis)}</p>` : ""}
        ${r.belege.length ? `<h2 class="kopfzeile">Belege im Wortlaut</h2><ul class="gruppe">${r.belege.map(b => `<li class="zitat"><q>${esc(b.zitat)}</q>
          <div class="quelle"><a href="#mdb/${esc(b.redner_id)}">${punkt(b.fraktion)}${esc(b.name)}</a><span>${esc(datum(b.datum, true))}</span>
          <a href="${esc(b.link)}" target="_blank" rel="noopener">Protokoll</a></div></li>`).join("")}</ul>` : `<p class="hinweis">Keine passende Stelle gefunden.</p>`}
        ${r.modell ? `<p class="fussnote">Antwort mit KI erstellt. Jedes Zitat wurde automatisch gegen das Protokoll geprüft.</p>` : ""}`;
    } catch (err) { $("#antwort").innerHTML = fehler(err); }
    knopf.disabled = false;
  });
}

// ---------- Themen ----------
async function themenSeite(gewaehlt) {
  inhalt.innerHTML = laden();
  const liste = (await api("/api/themen")).filter(t => t.reden > 0);
  gewaehlt = gewaehlt || liste.slice().sort((a, b) => b.reden - a.reden)[0]?.thema;
  inhalt.innerHTML = `${kopf("Themen", "Welcher Anteil ihrer Redezeit entfällt bei jeder Fraktion auf ein Thema, je Quartal.")}
    <div class="chips" role="group" aria-label="Thema wählen">${liste.map(t => `<button aria-pressed="${t.thema === gewaehlt}" data-t="${esc(t.thema)}">${esc(t.thema)}</button>`).join("")}</div>
    <div class="karte diagramm"><svg id="kurve" role="img"></svg></div>
    <p class="fussnote">Eine Rede zählt zu einem Thema, wenn darin mindestens drei Begriffe aus der Themenliste der Redaktion vorkommen.</p>`;
  inhalt.querySelectorAll("[data-t]").forEach(b => b.addEventListener("click", () => location.hash = `themen/${encodeURIComponent(b.dataset.t)}`));
  if (!gewaehlt) return;
  const d = await api(`/api/trends?thema=${encodeURIComponent(gewaehlt)}`);
  const svg = $("#kurve");
  svg.setAttribute("aria-label", `Anteil der Redezeit zum Thema ${gewaehlt} je Fraktion und Quartal`);
  const zeichne = () => {
    const W = svg.clientWidth, H = svg.clientHeight, m = {l: 36, r: 96, t: 8, b: 26};
    const n = d.perioden.length, maxV = Math.max(5, ...d.reihen.flatMap(r => r.werte.filter(v => v != null)));
    const x = i => m.l + (n > 1 ? i / (n - 1) : .5) * (W - m.l - m.r), y = v => H - m.b - v / maxV * (H - m.t - m.b);
    let h = "";
    for (let s = 0; s <= 4; s++) { const v = maxV * s / 4;
      h += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--trenner)" stroke-width=".5"/><text x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${v.toFixed(0)} %</text>`; }
    const jede = Math.ceil(n / Math.max(1, Math.floor((W - m.l - m.r) / 64)));
    d.perioden.forEach((p, i) => { if (i % jede === 0) h += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(p)}</text>`; });
    const enden = [];
    d.reihen.forEach(r => {
      const pkt = r.werte.map((v, i) => v == null ? null : [x(i), y(v)]);
      const pfad = pkt.reduce((s, q, i) => q ? s + `${s && pkt[i - 1] ? "L" : "M"}${q[0].toFixed(1)},${q[1].toFixed(1)}` : s, "");
      const f = FARBE[r.fraktion] || "#8e8e93";
      h += `<path d="${pfad}" fill="none" stroke="${f}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
      const letzt = pkt.filter(Boolean).pop();
      if (letzt) { h += `<circle cx="${letzt[0]}" cy="${letzt[1]}" r="3.5" fill="${f}"/>`; enden.push({y: letzt[1], f, t: r.fraktion}); }
    });
    enden.sort((a, b) => a.y - b.y).forEach((e, i, arr) => { if (i && e.y - arr[i - 1].y < 15) e.y = arr[i - 1].y + 15; });
    const ueber = enden.length ? Math.max(0, enden[enden.length - 1].y - (H - m.b)) : 0;
    enden.forEach(e => h += `<text class="lab" x="${W - m.r + 8}" y="${e.y - ueber + 4}" style="fill:${e.f}">${esc(e.t)}</text>`);
    svg.innerHTML = h;
  };
  zeichne();
  new ResizeObserver(zeichne).observe(svg);
}

// ---------- Navigation ----------
function route() {
  const [teil, id, sub] = decodeURIComponent(location.hash.slice(1)).split("/");
  const nav = teil === "frage" ? "frage" : teil === "themen" ? "themen" : "start";
  document.querySelectorAll("[data-nav]").forEach(a => a.toggleAttribute("aria-current", false));
  document.querySelectorAll(`[data-nav=${nav}]`).forEach(a => a.setAttribute("aria-current", "page"));
  document.title = "Redenradar";
  if (teil === "mdb" && id) profil(id, sub);
  else if (teil === "frage") frageSeite();
  else if (teil === "themen") themenSeite(id);
  else start();
  window.scrollTo(0, 0);
}
addEventListener("hashchange", route);
if (STATISCH) {
  const h = $("#demo-hinweis");
  h.hidden = false;
  h.innerHTML = `<p class="demo"><b>Demo mit fiktiven Daten.</b> Abgeordnete und Redetexte sind erfunden und dienen nur zur Vorführung.</p>`;
}
api("/api/stand").then(s => {
  STAND = s;
  $("#stand").textContent = `Stand: ${zahl(s.reden)} Reden aus ${zahl(s.sitzungen)} Sitzungen, ${datum(s.von)} bis ${datum(s.bis)}.`;
}).catch(() => {}).finally(route);
}
