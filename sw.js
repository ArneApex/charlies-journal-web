// Keeps the app itself on the phone so it opens without a connection.
// The journal's data is cached separately by Firebase.
const CACHE = 'cj-f8c0d71236d8';
const SHELL = [
  './',
  './index.html',
  './app.js?v=f8c0d71236d8',
  './styles.css?v=f8c0d71236d8',
  './manifest.webmanifest',
  './icons/icon-180.png',
  './icons/icon-192.png',
];

// A new version is saved in the background and takes over the next time the app is started, so
// files are never swapped under an app that's open.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(page(req));
    return;
  }
  event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    // Keep whichever version's files were used, so that version also opens offline.
    if (res.ok && url.searchParams.has('v')) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
    }
    return res;
  })));
});

// The newest page when the connection is good, the saved one when offline or slow (so a weak
// connection doesn't leave the app on a blank screen).
async function page(req) {
  const own = await caches.open(CACHE);
  const saved = (await own.match('./index.html')) || (await caches.match('./index.html'));
  const fresh = fetch(req).then((res) => {
    if (res.type === 'opaqueredirect') return res; // the browser follows it
    if (res.ok) {
      own.put('./index.html', res.clone()).catch(() => {});
      return res;
    }
    return saved || res; // e.g. a moment during a new version going up
  });
  if (!saved) return fresh;
  const slow = new Promise((resolve) => { setTimeout(() => resolve(saved), 4000); });
  return Promise.race([fresh.catch(() => saved), slow]);
}
