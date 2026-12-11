/* YouBeTrippin service worker: app-shell cache only.
   Navigations are network-first (fresh HTML wins) with the cached
   shell as the offline fallback. Same-origin static assets are
   stale-while-revalidate. Cross-origin requests (Supabase, maps,
   Spotify) are never intercepted, so trip data is never cached here —
   the last-viewed trip lives in localStorage instead. */
const CACHE = "youbetrippin-shell-v2";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./favicon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // Cache each shell file independently: one missing file must
      // not fail the whole install (cache.addAll is atomic).
      .then((cache) =>
        Promise.allSettled(SHELL.map((url) => cache.add(url))),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Only a good response may replace the offline shell — a
          // 404/500 error page cached here would poison every
          // offline launch until the next successful visit.
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put("./index.html", copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match("./index.html");
          return (
            cached ??
            new Response("YouBeTrippin is offline and no saved copy exists yet.", {
              status: 503,
              headers: { "Content-Type": "text/plain" },
            })
          );
        }),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(
          () =>
            cached ??
            new Response("", { status: 504, statusText: "Offline" }),
        );
      return cached || network;
    }),
  );
});
