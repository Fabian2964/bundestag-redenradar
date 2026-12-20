// Redenradar – Leseroberfläche. Reines JavaScript, keine Bibliotheken.
{
const $ = s => document.querySelector(s);
const inhalt = $("#inhalt");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const FARBE = {"CDU/CSU":"#1a1a1a","SPD":"#d9001b","Grüne":"#1f8a3a","FDP":"#c9a400","AfD":"#0a8fd0","Linke":"#b1286b","BSW":"#6e2459","fraktionslos":"#888"};
const chip = f => f ? `<span class="chip" style="background:${FARBE[f] || "#777"}">${esc(f)}</span>` : "";
const datum = d => d ? new Date(d + "T12:00:00").toLocaleDateString("de-DE", {day:"numeric", month:"long", year:"numeric"}) : "";
const zahl = n => Number(n || 0).toLocaleString("de-DE");
const VOTUM_KLASSE = {"ja":"v-ja","nein":"v-nein","enthalten":"v-enthalten"};
let STAND = {};

async function api(pfad, opt) {
  const r = await fetch(pfad, opt);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Fehler ${r.status}`);
  return r.json();
}
const laden = t => `<p class="laden">${esc(t || "Wird geladen …")}</p>`;
const fehler = e => `<p class="hinweis">Das hat nicht geklappt: ${esc(e.message)}</p>`;

// ---------- Start: Abgeordnete finden ----------
function start() {
  inhalt.innerHTML = `
    <p class="dach">Bundestag · seit ${esc(STAND.von ? new Date(STAND.von).getFullYear() : 2021)}</p>
    <h1>Was hat Ihr Abgeordneter im Bundestag gesagt?</h1>
    <p class="lead">Alle Reden seit Beginn der 20. Wahlperiode, durchsuchbar nach Name und Wahlkreis, mit dem Abstimmungsverhalten daneben.</p>
    <form class="feld" id="f-suche" role="search">
      <input type="search" id="q-mdb" placeholder="Name, Wahlkreis oder Wahlkreisnummer" aria-label="Abgeordnete suchen" autocomplete="off">
      <button>Suchen</button>
    </form>
    <ul class="liste" id="treffer" aria-live="polite"></ul>`;
  const q = $("#q-mdb");
  let t;
  const suche = async () => {
    const liste = await api(`/api/abgeordnete?q=${encodeURIComponent(q.value)}&limit=25`).catch(e => (inhalt.insertAdjacentHTML("beforeend", fehler(e)), []));
    $("#treffer").innerHTML = liste.map(m => `<li class="treffer"><a href="#mdb/${esc(m.id)}">
      <div><h3>${esc([m.titel, m.vorname, m.nachname].filter(Boolean).join(" "))}</h3>
      <span class="meta">${m.wkr_name ? `Wahlkreis ${esc(m.wkr_nummer)} ${esc(m.wkr_name)}` : `Landesliste ${esc(m.wkr_land || "")}`} · ${zahl(m.reden)} Reden</span></div>
      ${chip(m.fraktion)}</a></li>`).join("") || `<li class="meta">Niemand gefunden.</li>`;
  };
  q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(suche, 200); });
  $("#f-suche").addEventListener("submit", e => { e.preventDefault(); suche(); });
  q.focus();
  suche();
}

// ---------- Profil ----------
async function profil(id, reiter = "reden") {
  inhalt.innerHTML = laden();
  let p;
  try { p = await api(`/api/abgeordnete/${encodeURIComponent(id)}`); } catch (e) { inhalt.innerHTML = fehler(e); return; }
  const a = p.aktuell || {};
  const name = [p.titel, p.vorname, p.nachname].filter(Boolean).join(" ");
  const max = Math.max(1, ...p.themen.map(t => t.reden));
  document.title = `${name} – Redenradar`;
  inhalt.innerHTML = `
    <p class="dach">${esc(a.fraktion || p.partei)} · ${a.wkr_name ? `Wahlkreis ${esc(a.wkr_nummer)} ${esc(a.wkr_name)}` : `über die Landesliste ${esc(a.wkr_land || "")}`}</p>
    <h1>${esc(name)}</h1>
    <div class="zahlen">
      <div><b>${zahl(p.reden)}</b><span>Reden seit 2021</span></div>
      <div><b>${zahl(p.woerter)}</b><span>gesprochene Wörter</span></div>
      <div><b>${p.bis ? esc(datum(p.bis)) : "–"}</b><span>letzte Rede</span></div>
    </div>
    ${p.themen.length ? `<h2>Worüber ${esc(p.vorname)} ${esc(p.nachname)} spricht</h2>
    <div class="balken">${p.themen.map(t => `<button data-thema="${esc(t.thema)}">${esc(t.thema)}</button>
      <i style="width:${(100 * t.reden / max).toFixed(0)}%"></i><span>${t.reden}</span>`).join("")}</div>
    <p class="meta">Anzahl Reden je Thema. Ein Klick zeigt die Reden dazu.</p>` : ""}
    <div class="reiter" role="tablist">
      <button role="tab" data-r="reden">Reden</button>
      <button role="tab" data-r="abstimmungen">Rede und Abstimmung</button>
      <button role="tab" data-r="frage">Fragen</button>
    </div>
    <div id="reiter-inhalt"></div>`;
  inhalt.querySelectorAll(".reiter button").forEach(b => b.addEventListener("click", () => location.hash = `mdb/${id}/${b.dataset.r}`));
  inhalt.querySelectorAll("[data-thema]").forEach(b => b.addEventListener("click", () => zeigeReden(id, b.dataset.thema)));
  inhalt.querySelectorAll(".reiter button").forEach(b => b.setAttribute("aria-selected", b.dataset.r === reiter));
  if (reiter === "abstimmungen") abstimmungen(id, p);
  else if (reiter === "frage") frageForm($("#reiter-inhalt"), {mdb: id, name});
  else zeigeReden(id);
}

async function zeigeReden(id, thema) {
  const ziel = $("#reiter-inhalt");
  inhalt.querySelectorAll(".reiter button").forEach(b => b.setAttribute("aria-selected", b.dataset.r === "reden"));
  ziel.innerHTML = laden();
  const reden = await api(`/api/abgeordnete/${encodeURIComponent(id)}/reden${thema ? `?thema=${encodeURIComponent(thema)}` : ""}`);
  ziel.innerHTML = `${thema ? `<p class="meta" style="margin-top:14px">Reden zum Thema <b>${esc(thema)}</b> · <a href="#mdb/${esc(id)}/reden">alle zeigen</a></p>` : ""}
    <ul class="liste">${reden.map(r => `<li><details class="rede" data-id="${esc(r.id)}"><summary>
      <p class="dach">${esc(datum(r.datum))} · ${zahl(r.woerter)} Wörter</p>
      <h3>${esc(r.top || "Rede im Plenum")}</h3>
      <p class="auszug">${esc(r.anfang)} …</p></summary>
      <div class="volltext">Wird geladen …</div>
      <p class="meta"><a href="${esc(r.link)}" target="_blank" rel="noopener">Amtliches Protokoll (PDF)</a></p>
    </details></li>`).join("") || `<li class="meta">Keine Reden gefunden.</li>`}</ul>`;
  if (thema) ziel.scrollIntoView();
  ziel.querySelectorAll("details.rede").forEach(d => d.addEventListener("toggle", async () => {
    if (!d.open || d.dataset.geladen) return;
    const r = await api(`/api/reden/${encodeURIComponent(d.dataset.id)}`);
    d.querySelector(".volltext").textContent = r.text;
    d.dataset.geladen = 1;
  }));
}

async function abstimmungen(id, p) {
  const ziel = $("#reiter-inhalt");
  ziel.innerHTML = laden("Abstimmungen und passende Redestellen werden gesucht …");
  let liste;
  try { liste = await api(`/api/abgeordnete/${encodeURIComponent(id)}/abstimmungen`); } catch (e) { ziel.innerHTML = fehler(e); return; }
  ziel.innerHTML = `<p class="hinweis" style="margin-top:16px">Links das Votum bei der namentlichen Abstimmung, rechts die Stellen aus den eigenen Reden, die inhaltlich am besten passen. Wir bewerten nicht, ob beides zusammenpasst.</p>
    <ul class="liste">${liste.map(x => {
      const v = x.votum || "nicht abgegeben";
      const vert = Object.entries(x.fraktion_verteilung).map(([k, n]) => `${n}× ${k}`).join(", ");
      return `<li class="abst"><div>
        <div class="abst-kopf"><div><p class="dach">${esc(datum(x.abstimmung.datum))}</p><h3>${esc(x.abstimmung.titel)}</h3></div>
        <span class="votum ${VOTUM_KLASSE[v] || "v-nicht"}">${esc(v)}</span></div>
        <p class="meta">${esc(x.abstimmung.beschreibung.slice(0, 280))}${x.abstimmung.beschreibung.length > 280 ? " …" : ""}</p>
        <p class="meta">Fraktion ${esc(x.fraktion || "")}: ${esc(vert)} · <a href="${esc(x.abstimmung.url)}" target="_blank" rel="noopener">Details zur Abstimmung</a></p></div>
        <div>${x.redestellen.map(r => `<blockquote>${esc(r.text.slice(0, 420))}${r.text.length > 420 ? " …" : ""}
          <footer>${esc(datum(r.datum))} · ${esc(r.top.slice(0, 90))} · <a href="${esc(r.link)}" target="_blank" rel="noopener">Protokoll</a></footer></blockquote>`).join("")
          || `<p class="meta">Keine passende Redestelle gefunden.</p>`}</div></li>`;
    }).join("") || `<li class="meta">Keine namentlichen Abstimmungen gefunden.</li>`}</ul>`;
}

// ---------- Fragen ----------
function frageSeite() {
  inhalt.innerHTML = `<p class="dach">Fragen an den Bundestag</p>
    <h1>Was sagen die Fraktionen zur Rente, zur Schuldenbremse, zum Wehrdienst?</h1>
    <p class="lead">Stellen Sie eine Frage. Die Antwort stützt sich nur auf die Reden im Plenum und zeigt die Belege im Wortlaut.</p>
    <div id="frage-box"></div>`;
  frageForm($("#frage-box"), {});
}

function frageForm(ziel, {mdb, name}) {
  const fr = Object.keys(FARBE).filter(f => f !== "fraktionslos");
  ziel.innerHTML = `<form id="f-frage" style="margin-top:16px">
      <label class="meta" for="frage-text">${name ? `Frage an die Reden von ${esc(name)}` : "Ihre Frage"}</label>
      <textarea id="frage-text" maxlength="300" placeholder="${name ? "Zum Beispiel: Wie steht sie zur Wehrpflicht?" : "Zum Beispiel: Wie begründet die SPD die Haltelinie bei der Rente?"}"></textarea>
      <div class="feld">
        ${mdb ? "" : `<select id="frage-fraktion" aria-label="Fraktion"><option value="">Alle Fraktionen</option>${fr.map(f => `<option>${esc(f)}</option>`).join("")}</select>`}
        <input type="date" id="frage-von" aria-label="Von" title="Von">
        <input type="date" id="frage-bis" aria-label="Bis" title="Bis">
        <button id="frage-los">Antwort suchen</button>
      </div></form>
    <div id="antwort" aria-live="polite"></div>`;
  $("#f-frage").addEventListener("submit", async e => {
    e.preventDefault();
    const text = $("#frage-text").value.trim();
    if (text.length < 3) return;
    const knopf = $("#frage-los"); knopf.disabled = true;
    $("#antwort").innerHTML = laden("Reden werden durchsucht …");
    try {
      const r = await api("/api/frage", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({
        frage: text, mdb: mdb || null, fraktion: $("#frage-fraktion")?.value || null,
        von: $("#frage-von").value || null, bis: $("#frage-bis").value || null})});
      $("#antwort").innerHTML = `
        ${r.antwort ? `<p class="antwort">${esc(r.antwort)}</p>` : ""}
        ${r.hinweis ? `<p class="hinweis">${esc(r.hinweis)}</p>` : ""}
        ${r.belege.length ? `<h2>Belege im Wortlaut</h2>` : ""}
        ${r.belege.map(b => `<blockquote>„${esc(b.zitat)}“
          <footer><a href="#mdb/${esc(b.redner_id)}">${esc(b.name)}</a> ${chip(b.fraktion)} · ${esc(datum(b.datum))} · ${esc((b.top || "").slice(0, 90))} ·
          <a href="${esc(b.link)}" target="_blank" rel="noopener">Protokoll</a></footer></blockquote>`).join("")}
        ${r.modell ? `<p class="hinweis">Antwort mit KI erstellt. Jedes Zitat wurde automatisch gegen das Protokoll geprüft${r.verworfen ? `, ${r.verworfen} nicht wörtliche Zitate wurden verworfen` : ""}. Maßgeblich ist das amtliche Protokoll.</p>` : ""}`;
    } catch (err) { $("#antwort").innerHTML = fehler(err); }
    knopf.disabled = false;
  });
}

// ---------- Themen ----------
async function themenSeite(gewaehlt) {
  inhalt.innerHTML = laden();
  const liste = await api("/api/themen");
  gewaehlt = gewaehlt || liste.slice().sort((a, b) => b.reden - a.reden)[0]?.thema;
  inhalt.innerHTML = `<p class="dach">Themen im Bundestag</p>
    <h1>Wer redet wie viel worüber?</h1>
    <p class="lead">Anteil der Redezeit jeder Fraktion, gemessen in gesprochenen Wörtern, der auf ein Thema entfällt. Je Quartal.</p>
    <div class="themenwahl">${liste.map(t => `<button aria-pressed="${t.thema === gewaehlt}" data-t="${esc(t.thema)}">${esc(t.thema)}</button>`).join("")}</div>
    <h2 id="t-titel"></h2>
    <div class="diagramm"><svg id="kurve" role="img"></svg></div>
    <p class="meta">Eine Rede zählt zu einem Thema, wenn darin mindestens drei Begriffe aus der Themenliste vorkommen. Die Liste pflegt die Redaktion.</p>`;
  inhalt.querySelectorAll("[data-t]").forEach(b => b.addEventListener("click", () => location.hash = `themen/${encodeURIComponent(b.dataset.t)}`));
  if (!gewaehlt) return;
  const d = await api(`/api/trends?thema=${encodeURIComponent(gewaehlt)}`);
  $("#t-titel").textContent = gewaehlt;
  const svg = $("#kurve");
  svg.setAttribute("aria-label", `Liniendiagramm: Anteil der Redezeit zum Thema ${gewaehlt} je Fraktion`);
  const zeichne = () => {
    const W = svg.clientWidth, H = svg.clientHeight, m = {l: 40, r: 110, t: 10, b: 30};
    const n = d.perioden.length, maxV = Math.max(5, ...d.reihen.flatMap(r => r.werte.filter(v => v != null)));
    const x = i => m.l + (n > 1 ? i / (n - 1) : .5) * (W - m.l - m.r), y = v => H - m.b - v / maxV * (H - m.t - m.b);
    let h = "";
    const schritte = 4;
    for (let s = 0; s <= schritte; s++) { const v = maxV * s / schritte;
      h += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="#e3e3e3"/><text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${v.toFixed(0)} %</text>`; }
    const jede = Math.ceil(n / Math.max(1, Math.floor((W - m.l - m.r) / 70)));
    d.perioden.forEach((p, i) => { if (i % jede === 0) h += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(p)}</text>`; });
    const enden = [];
    d.reihen.forEach(r => {
      const pkt = r.werte.map((v, i) => v == null ? null : [x(i), y(v)]);
      const pfad = pkt.reduce((s, q, i) => q ? s + `${s && pkt[i - 1] ? "L" : "M"}${q[0].toFixed(1)},${q[1].toFixed(1)}` : s, "");
      const f = FARBE[r.fraktion] || "#777";
      h += `<path d="${pfad}" fill="none" stroke="${f}" stroke-width="2.5"/>` + pkt.filter(Boolean).map(q => `<circle cx="${q[0]}" cy="${q[1]}" r="3" fill="${f}"/>`).join("");
      const letzt = pkt.filter(Boolean).pop();
      if (letzt) enden.push({y: letzt[1], f, t: r.fraktion});
    });
    enden.sort((a, b) => a.y - b.y).forEach((e, i, arr) => { if (i && e.y - arr[i - 1].y < 15) e.y = arr[i - 1].y + 15;
      h += `<text class="lab" x="${W - m.r + 8}" y="${e.y + 4}" style="fill:${e.f}">${esc(e.t)}</text>`; });
    svg.innerHTML = h;
  };
  zeichne();
  new ResizeObserver(zeichne).observe(svg);
}

// ---------- Navigation ----------
function route() {
  const [teil, id, sub] = decodeURIComponent(location.hash.slice(1)).split("/");
  document.querySelectorAll("[data-nav]").forEach(a => a.toggleAttribute("aria-current", false));
  const nav = teil === "frage" ? "frage" : teil === "themen" ? "themen" : "start";
  document.querySelector(`[data-nav=${nav}]`).setAttribute("aria-current", "page");
  document.title = "Redenradar: Der Bundestag in seinen eigenen Worten";
  if (teil === "mdb" && id) profil(id, sub);
  else if (teil === "frage") frageSeite();
  else if (teil === "themen") themenSeite(id);
  else start();
  window.scrollTo(0, 0);
}
addEventListener("hashchange", route);
api("/api/stand").then(s => {
  STAND = s;
  $("#stand").textContent = `Stand: ${zahl(s.reden)} Reden aus ${zahl(s.sitzungen)} Sitzungen, ${datum(s.von)} bis ${datum(s.bis)}, ${zahl(s.abstimmungen)} namentliche Abstimmungen.`;
}).catch(() => {}).finally(route);
}
