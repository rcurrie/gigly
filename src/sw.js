// Gigly service worker. vite.config.ts fills in VERSION and PRECACHE at build
// time and writes this file to dist/sw.js (it is not bundled; dev has no worker).
//
// - App shell (index, JS, CSS, icons, manifest): precached, served cache-first,
//   so the app opens with no signal.
// - data/*.json: network-first; offline (or on a network that stalls) the last
//   good copy is served, marked with an `x-gigly-source: cache` header so the
//   page can say it is showing older data.
// Every URL is relative to the worker, so it works under any base path (/gigly/).

const VERSION = "__VERSION__";
const PRECACHE = /** @type {string[]} */ (__PRECACHE__);

const SHELL = `gigly-shell-${VERSION}`;
const DATA = "gigly-data";
const NETWORK_TIMEOUT_MS = 4000;
const scope = new URL(self.registration.scope);
const INDEX = new URL("./", scope).href;
// Module scripts are CORS requests and servers may send `Vary: Origin`, which
// would make a precached copy (fetched without Origin) never match.
const MATCH = { ignoreVary: true };

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(PRECACHE.map((u) => new Request(new URL(u, scope), { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("gigly-shell-") && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;

  const path = url.pathname.slice(scope.pathname.length);
  if (path.startsWith("data/") && path.endsWith(".json")) {
    event.respondWith(dataFirst(event, req));
  } else if (req.mode === "navigate") {
    event.respondWith(pageFirst(req));
  } else {
    event.respondWith(shellFirst(req));
  }
});

// Resolves with the network response, or rejects after `ms` (the fetch keeps going).
function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (r) => (clearTimeout(t), resolve(r)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
}

async function dataFirst(event, req) {
  const cache = await caches.open(DATA);
  const network = fetch(req).then(async (res) => {
    if (res.ok) await cache.put(req, res.clone());
    return res;
  });
  // A slow network still refreshes the cache in the background.
  event.waitUntil(network.catch(() => {}));
  try {
    return await withTimeout(network, NETWORK_TIMEOUT_MS);
  } catch {
    const cached = await cache.match(req, MATCH);
    if (!cached) return network; // nothing cached: wait for (or fail with) the network
    const headers = new Headers(cached.headers);
    headers.set("x-gigly-source", "cache");
    return new Response(cached.body, { status: cached.status, statusText: cached.statusText, headers });
  }
}

// The cached index is only ever the one precached with this worker version, so
// it always points at JS/CSS that are in the same cache.
async function pageFirst(req) {
  try {
    return await withTimeout(fetch(req), NETWORK_TIMEOUT_MS);
  } catch {
    return (await caches.match(INDEX, MATCH)) ?? Response.error();
  }
}

async function shellFirst(req) {
  const cached = await caches.match(req, MATCH);
  if (cached) return cached;
  const res = await fetch(req);
  if (res.ok) (await caches.open(SHELL)).put(req, res.clone());
  return res;
}
