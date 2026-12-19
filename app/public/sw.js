/* Sarv service worker — offline shell only. Private API responses and personalized pages are never cached. */
const VERSION = "sarv-v1";
const STATIC = `${VERSION}-static`;
const MENU = `${VERSION}-public-menu`;
const PRECACHE = ["/offline", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/maskable-192.png", "/icons/apple-touch-icon.png", "/manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(STATIC).then((c) => c.addAll(PRECACHE)));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (e) => {
  if (e.data?.type === "SKIP_WAITING") self.skipWaiting();
  if (e.data?.type === "LOGOUT") e.waitUntil(caches.delete(MENU));
});

const isStatic = (u) => u.pathname.startsWith("/_next/static/") || u.pathname.startsWith("/icons/") || u.pathname.startsWith("/fonts/");
const isPublicMenu = (u) => /^\/api\/v1\/public\/[a-z0-9-]+\/menu$/.test(u.pathname);

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return; // mutations always go to the network; nothing is queued offline
  const u = new URL(req.url);
  if (u.origin !== self.location.origin) return;
  if (isStatic(u)) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) caches.open(STATIC).then((c) => c.put(req, res.clone()));
            return res;
          }),
      ),
    );
    return;
  }
  if (isPublicMenu(u)) {
    // public, non-personalized; stale copy is shown with its fetchedAt time, ordering still re-validates on the server
    e.respondWith(
      caches.open(MENU).then((c) =>
        fetch(req)
          .then((res) => {
            if (res.ok) c.put(req, res.clone());
            return res;
          })
          .catch(() => c.match(req).then((hit) => hit || Response.error())),
      ),
    );
    return;
  }
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("/offline")));
  }
});

self.addEventListener("push", (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {}
  e.waitUntil(
    self.registration.showNotification(d.title || "سرو", {
      body: d.body || "اعلان تازه دارید",
      icon: "/icons/icon-192.png",
      badge: "/icons/maskable-192.png",
      lang: "fa",
      dir: "rtl",
      data: { link: typeof d.link === "string" && d.link.startsWith("/") ? d.link : "/launch" },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const link = e.notification.data?.link || "/launch";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if (new URL(c.url).origin === self.location.origin && "focus" in c) return c.navigate(link).then((w) => w && w.focus());
      return self.clients.openWindow(link);
    }),
  );
});
