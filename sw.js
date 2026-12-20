// Player Stats service worker — offline app access with SAFE updates.
// The app page is served from the device copy (so it opens without signal).
// A new version is only swapped in when the app asks (never during a live game).
const CACHE = "st-app-v1";
const scope = self.registration.scope;
const url = (p) => new URL(p, scope).href;
const SHELL = ["index.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "icons/icon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((p) =>
    fetch(url(p), { cache: "reload" }).then((r) => r.ok && c.put(url(p), r)).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const isAppPage = (u) => u.origin === self.location.origin && (u.href === scope || u.href === url("index.html"));

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin) return;           // Firebase etc. go straight to the network
  if (req.mode === "navigate" && isAppPage(u)) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(url("index.html"));
      if (hit) return hit;                                    // offline-capable, stable version
      const r = await fetch(req); if (r.ok) c.put(url("index.html"), r.clone()); return r;
    })());
    return;
  }
  if (SHELL.some((p) => u.href === url(p)) && !u.search) {
    e.respondWith(caches.match(u.href).then((hit) => hit || fetch(req)));
  }
});

// The app sends UPDATE when it is safe (no live game on screen).
self.addEventListener("message", (e) => {
  if (e.data?.type !== "UPDATE") return;
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all(SHELL.map((p) => fetch(url(p), { cache: "no-store" }).then((r) => r.ok && c.put(url(p), r)).catch(() => {})));
    e.ports?.[0]?.postMessage("done");
  })());
});
