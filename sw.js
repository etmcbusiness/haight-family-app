// Offline: network-first for pages and version.json, cache-first for everything else.
// New deploys are picked up by the app itself (it polls version.json, clears these caches and reloads).
const CACHE = 'haight-family';
const ASSETS = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'js/app.js', 'js/logic.js', 'js/db.js', 'js/art.js', 'js/seed.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
const keep = (req, res) => { if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; };
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || !r.url.startsWith('http')) return;
  const fresh = r.mode === 'navigate' || new URL(r.url).pathname.endsWith('version.json');
  e.respondWith(fresh
    ? fetch(r).then(res => keep(r, res)).catch(() => caches.match(r).then(m => m || caches.match('index.html')))
    : caches.match(r).then(m => m || fetch(r.mode === 'navigate' ? r : new Request(r, { cache: 'no-cache' })).then(res => keep(r, res))));
});
