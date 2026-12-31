// Million Brands service worker: makes the site installable and usable on a weak connection.
// - Pages: network first; the last copy of a visited page, or an offline page, when there is no network.
// - Built files (/_next/static), logos and versioned wall data: cache first, they never change.
// - Everything else (APIs, sign-in, payments): straight to the network, never cached.
const VERSION = "mb-v1";
const SHELL = `${VERSION}-shell`;
const PAGES = `${VERSION}-pages`;
const ASSETS = `${VERSION}-assets`;
const OFFLINE = "/offline.html";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll([OFFLINE, "/icons/icon-192.png"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function trim(name, max) {
  const c = await caches.open(name);
  const keys = await c.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - max))) await c.delete(k);
}

async function cacheFirst(req, name, max) {
  const c = await caches.open(name);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) { c.put(req, res.clone()); trim(name, max); }
  return res;
}

const PRIVATE = /^\/(uz|ru|en|kk|tr)\/(dashboard|admin|checkout|receipt|login|register|forgot|reset|booking|till)(\/|$)/;

async function page(req) {
  const url = new URL(req.url);
  try {
    const res = await fetch(req);
    // Keep public pages for offline reading; never keep account pages.
    if (res.ok && !PRIVATE.test(url.pathname)) {
      const c = await caches.open(PAGES);
      c.put(req, res.clone());
      trim(PAGES, 40);
    }
    return res;
  } catch {
    return (await caches.match(req)) ?? (await caches.match(OFFLINE));
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === "navigate") return e.respondWith(page(req));
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) return e.respondWith(cacheFirst(req, ASSETS, 300));
  if (url.pathname.startsWith("/api/logo/") && url.searchParams.has("v")) return e.respondWith(cacheFirst(req, ASSETS, 300));
  if (/^\/api\/wall\/(tile|overview)/.test(url.pathname) && url.searchParams.has("v")) return e.respondWith(cacheFirst(req, `${VERSION}-wall`, 120));
});
