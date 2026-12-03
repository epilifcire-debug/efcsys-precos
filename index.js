// Servidor estático mínimo (sem dependências) para a Shard Cloud.
// Serve só a pasta public/. Porta: variável PORT (padrão 80).
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "public");
const PORTA = Number(process.env.PORT) || 80;
const TIPOS = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon",
};
const CABECALHOS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Frame-Options": "DENY",
};

async function arquivo(caminho) {
  const alvo = normalize(join(RAIZ, caminho));
  if (alvo !== RAIZ && !alvo.startsWith(RAIZ + sep)) return null; // bloqueia ../
  try {
    const s = await stat(alvo);
    return s.isDirectory() ? arquivo(join(caminho, "index.html")) : { alvo, corpo: await readFile(alvo) };
  } catch {
    return null;
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  if (url.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json", ...CABECALHOS });
    return res.end(JSON.stringify({ ok: true }));
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, CABECALHOS);
    return res.end();
  }
  let caminho;
  try { caminho = decodeURIComponent(url.pathname); } catch { caminho = "/"; }
  const achado = await arquivo(caminho);
  if (!achado) {
    const erro = await arquivo("/erro.html");
    res.writeHead(404, { "Content-Type": TIPOS[".html"], ...CABECALHOS });
    return res.end(req.method === "HEAD" ? undefined : erro?.corpo);
  }
  const ext = extname(achado.alvo);
  const semCache = ext === ".html" || achado.alvo.endsWith("sw.js") || ext === ".webmanifest";
  res.writeHead(200, {
    "Content-Type": TIPOS[ext] || "application/octet-stream",
    "Cache-Control": semCache ? "no-cache" : "public, max-age=604800",
    ...CABECALHOS,
  });
  res.end(req.method === "HEAD" ? undefined : achado.corpo);
}).listen(PORTA, () => console.log(`Preços EFCsys na porta ${PORTA}`));
