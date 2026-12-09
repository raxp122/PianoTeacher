/* PianoTeacher service worker: works offline after the first visit.
 * - Page navigations: network first (so updates arrive), cached copy offline.
 * - Other same-origin files (hashed JS/CSS, icons): cache first, filled as used.
 */
const CACHE = 'pianoteacher-v1';

// Hashed build files look like assets/name-AbC123xy.js: same name, new hash = a newer build.
const HASHED = /\/assets\/(.+)-[\w-]{8}\.(js|css)$/;

/** Drop cached build files that a fresh index.html replaced with a newer hash (else the cache grows every deploy). */
async function prune(html) {
  const current = new Set();
  const names = new Set();
  for (const m of html.matchAll(/assets\/[^"'\s>]+/g)) {
    const url = new URL(m[0], self.registration.scope).href;
    current.add(url);
    const h = HASHED.exec(url);
    if (h) names.add(`${h[1]}.${h[2]}`);
  }
  if (!current.size) return;
  const cache = await caches.open(CACHE);
  for (const req of await cache.keys()) {
    const h = HASHED.exec(req.url);
    if (h && names.has(`${h[1]}.${h[2]}`) && !current.has(req.url)) await cache.delete(req);
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './icon.svg'])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    let save = Promise.resolve();
    const got = fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        save = (async () => {
          const html = await copy.clone().text();
          await (await caches.open(CACHE)).put('./index.html', copy);
          await prune(html);
        })();
      }
      return res;
    });
    e.respondWith(got.catch(() => caches.match('./index.html').then((r) => r || caches.match('./'))));
    e.waitUntil(got.then(() => save).catch(() => {}));
    return;
  }
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
