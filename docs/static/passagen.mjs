// Teilt eine Rede in Textstellen: ganze Absätze, zusammen bis etwa 200 Wörter.
// Browser und werkzeug/vektoren.mjs nutzen dieselbe Datei, damit Nummern und Vektoren zusammenpassen.
export function passagen(text) {
  const aus = []; let teil = [], woerter = 0;
  for (const absatz of text.split("\n")) {
    const n = absatz.split(/\s+/).length;
    if (woerter && woerter + n > 200) { aus.push(teil.join("\n")); teil = []; woerter = 0; }
    teil.push(absatz); woerter += n;
  }
  if (teil.length) aus.push(teil.join("\n"));
  return aus;
}
