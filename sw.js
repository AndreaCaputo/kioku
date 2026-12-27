// Kioku service worker: l'app si apre anche offline; le copertine già viste restano in cache.
const SHELL = "kioku-shell-v9";
const IMG = "kioku-img-v1";
const SHELL_FILES = ["./", "index.html", "style.css", "config.js", "app.js", "manifest.webmanifest", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});
// Il dominio github.io è condiviso con altre app: si toccano solo le cache di Kioku.
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("kioku-") && k !== SHELL && k !== IMG).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // App: prima la rete (per avere sempre l'ultima versione), poi la cache
  if (url.origin === location.origin) {
    e.respondWith(fetch(req, { cache: "no-cache" }).then(res => {
      if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(SHELL).then(c => c.put(req, copy))); }
      return res;
    }).catch(async () => {
      const c = await caches.open(SHELL);
      return (await c.match(req)) || (req.mode === "navigate" && await c.match("index.html")) || Response.error();
    }));
    return;
  }
  // Copertine AniList: prima la cache
  if (url.hostname.endsWith("anilist.co") && /\.(jpe?g|png|webp|gif)$/i.test(url.pathname)) {
    e.respondWith(caches.open(IMG).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === "opaque") {
        c.put(req, res.clone());
        c.keys().then(k => { if (k.length > 600) k.slice(0, 100).forEach(x => c.delete(x)); });
      }
      return res;
    }));
  }
});
