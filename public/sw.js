// Guarda as telas do app no aparelho (abre sem internet; os dados vêm da última cópia).
// Ao publicar uma versão nova, troque CACHE (ex.: precos-v1.0.1).
const CACHE = "precos-v1.6.1";
const ARQUIVOS = ["./", "index.html", "erro.html", "offline.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/logo-256.png", "icons/favicon-48.png", "icons/apple-touch-icon.png", "app.js", "etiqueta.js", "fonts/barlow-condensed-600.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)));
  // A versão nova espera: o app mostra o aviso "Nova versão disponível" e só troca quando o usuário toca em Atualizar.
});

self.addEventListener("message", (e) => { if (e.data === "SKIP_WAITING") self.skipWaiting(); });

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith("precos-") && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// Rede primeiro (pega a versão nova quando há internet); sem internet, usa o cache.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // A API (dados, login, PDFs) nunca passa pelo cache.
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/") || url.pathname === "/health") return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); }
        return r;
      })
      .catch(async () =>
        (await caches.match(e.request)) ||
        // Navegação sem internet: o app (abre a última cópia); se ele não estiver guardado, a tela de sem conexão.
        (e.request.mode === "navigate" ? ((await caches.match("index.html")) || (await caches.match("offline.html"))) : undefined) ||
        Response.error()
      )
  );
});
