// Service worker : rend l'arcade jouable hors connexion.
// Stratégie « réseau d'abord » : on prend toujours la version en ligne si possible
// (donc tes mises à jour arrivent tout de suite), et on garde une copie en cache
// pour pouvoir jouer sans réseau. Les nouveaux jeux sont gérés automatiquement.
const CACHE = "arcade-v5";
const BASE = ["./", "./index.html", "./config.js", "./arcade.js", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
