// Cache only the public shell. Never cache an API request, response or invite.
const name = "curbdash-shell-v10";
const files = [
  "/",
  "/style.css",
  "/app.js",
  "/atlas.js",
  "/landmarks.js",
  "/winter.svg",
  "/header.png",
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(name).then((cache) => cache.addAll(files)));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      const keys = await caches.keys();
      for (const key of keys)
        if (key.startsWith("curbdash-shell-") && key !== name)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (
    e.request.method !== "GET" ||
    u.origin !== self.location.origin ||
    u.search ||
    !files.includes(u.pathname)
  )
    return;
  e.respondWith(
    fetch(e.request).catch(async () =>
      (await caches.open(name)).match(u.pathname),
    ),
  );
});
