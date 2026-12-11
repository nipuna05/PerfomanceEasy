// Minimal service worker: makes the app installable and shows an offline page.
// API calls and reports are never cached - test data must always be live.
const CACHE = "perfeasy-v2";
const SHELL = ["/offline.html", "/updating.html", "/icon-192.png"];

self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).pathname.startsWith("/api/")) return;
  if (req.mode === "navigate") {
    // While the host is redeploying it answers 502/503/504: show a friendly "updating" page that reloads itself.
    e.respondWith(fetch(req).then((res) => ([502, 503, 504].includes(res.status) ? caches.match("/updating.html").then((u) => u || res) : res)).catch(() => caches.match("/offline.html")));
  }
});
