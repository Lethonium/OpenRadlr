/**
 * OpenRadlr service worker: makes the client installable and lets it open
 * without a network (the start screen then says the server is unreachable).
 *
 * Network first, so `make update` on the server reaches riders right away;
 * the cache is only a fallback. Live data is never cached: /api, /ws, /auth.
 * Neither are the Bay Islands (/bay, about 20 MB): nobody can go there without a server.
 */
const CACHE = "openradlr-shell-v3";
const SHELL = ["/", "/index.html", "/styles.css", "/menu.css", "/manifest.webmanifest", "/js/main.js", "/cockpit.html", "/cockpit.css", "/js/cockpit/main.js", "/js/i18n/i18n.js", "/js/i18n/apply.js", "/js/i18n/en.js", "/js/i18n/de.js", "/js/i18n/selector.js", "/icons/icon-192.png", "/icons/brand-mark.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

const UNCACHED = ["/api/", "/auth/", "/bay/"];
const isUncached = (url) => url.pathname === "/ws" || UNCACHED.some((folder) => url.pathname.startsWith(folder));

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || isUncached(url)) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached ?? caches.match("/index.html"))),
  );
});
