// Lokale Vorschau: node werkzeug/vorschau.mjs, dann http://localhost:8123/ öffnen
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, normalize, extname } from "node:path";
import { fileURLToPath } from "node:url";
const DOCS = fileURLToPath(new URL("../docs/", import.meta.url));
const TYP = {".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".css": "text/css", ".json": "application/json"};
createServer(async (req, res) => {
  const pfad = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^[\\/]+/, "") || "index.html";
  if (pfad.startsWith("..")) { res.writeHead(403).end(); return; }
  try { const d = await readFile(join(DOCS, pfad)); res.writeHead(200, {"Content-Type": `${TYP[extname(pfad)] || "application/octet-stream"}; charset=utf-8`}).end(d); }
  catch { res.writeHead(404).end(); }
}).listen(8123, "127.0.0.1", () => console.log("http://localhost:8123/"));
