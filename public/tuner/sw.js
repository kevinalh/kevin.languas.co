// Offline support for /tuner. Pages are network first, so a deploy shows up
// on the next online visit; everything else is cache first, since Astro's
// /_astro/ files are content hashed and the rest rarely changes.
const CACHE = "tuner-v1";
const PAGE = "/tuner";
const STATIC = [
  "/tuner/manifest.webmanifest",
  "/tuner/icon.svg",
  "/tuner/icon-192.png",
  "/tuner/apple-touch-icon.png",
];

/** The page's own script and style URLs, which change on every build. */
function assetsOf(html) {
  return [...new Set(html.match(/\/_astro\/[^"'\s)]+/g) ?? [])];
}

/** Caches the page and its assets, dropping assets of older builds. */
async function cachePage(response) {
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  const assets = assetsOf(html);
  await cache.put(PAGE, response);
  await cache.addAll(assets.filter((url) => !url.endsWith(".map")));
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/_astro/") && !assets.includes(path)) await cache.delete(request);
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(STATIC);
      const response = await fetch(PAGE);
      if (response.ok) await cachePage(response);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.ok) event.waitUntil(cachePage(response.clone()));
          return response;
        } catch {
          // Query strings carry the tuning, so match the page without them.
          return (await caches.match(PAGE)) ?? Response.error();
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && url.pathname.startsWith("/_astro/")) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
      }
      return response;
    })(),
  );
});
