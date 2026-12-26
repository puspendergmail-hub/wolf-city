// Wolf City service worker: keeps the game files on the phone so it opens fast and works offline after the first visit.
const CACHE = "wolfcity-v213";
const ASSETS = "wolfcity-assets";   // models, textures and libraries: kept across updates (not downloaded again after every version)
const CORE = ["./", "./index.html", "./src/motegi.js", "./src/world.js", "./src/main.js", "./src/carphys.js", "./src/lang.js", "./manifest.json", "./icons/icon-192.png", "./icons/icon-512.png", "./assets/intro.mp4"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== ASSETS).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  const url = new URL(req.url);
  const isCode = url.origin === location.origin && /\.(js|html)$/.test(url.pathname);
  // code: network first (gets updates), everything else (models, textures, Babylon): cache first
  if (isCode) {
    e.respondWith(fetch(req).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); return r; }).catch(() => caches.match(req)));
  } else {
    // assets: answer from the phone at once; check for a newer copy in the background (cheap: the browser revalidates with the server)
    e.respondWith(caches.open(ASSETS).then((c) => c.match(req).then((hit) => {
      const net = fetch(req).then((r) => { if (r.status === 200 || r.type === "opaque") c.put(req, r.clone()).catch(() => {}); return r; });
      if (hit) { net.catch(() => {}); return hit; }
      return net.catch(() => caches.match(req));
    })));
  }
});
