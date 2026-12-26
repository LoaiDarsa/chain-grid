// Lets the game open without a connection. Pages are always fetched fresh when there is one, so players never get stuck
// on an old version; the files they use have a new name each time they change, so those can be kept.
const KEEP = "cg-1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith("cg-") && k !== KEEP) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const named = url.pathname.includes("/assets/");
  e.respondWith(
    (async () => {
      const box = await caches.open(KEEP);
      if (named) {
        const kept = await box.match(e.request);
        if (kept) return kept;
      }
      try {
        const fresh = await fetch(e.request);
        // Kept without what follows the "?": that part can hold a one-time sign-in code, and would only make extra copies.
        if (fresh.ok && !fresh.redirected) await box.put(url.origin + url.pathname, fresh.clone());
        return fresh;
      } catch (x) {
        const kept = await box.match(e.request, { ignoreSearch: true });
        if (kept) return kept;
        throw x;
      }
    })(),
  );
});
