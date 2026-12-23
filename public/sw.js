/* Offline play. Pages come from the network when possible; versioned files and CDN libraries come from the cache. */
const CACHE = 'poker-dojo-v2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.includes('/api/')) return;
  const cdn = u.origin === 'https://cdn.jsdelivr.net';
  if (!cdn && u.origin !== location.origin) return;
  const fixed = cdn || /\/(assets|art)\//.test(u.pathname);
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request);
    if (fixed && hit) return hit;
    try {
      // GitHub Pages lets browsers reuse a page for ten minutes; ask again so updates show at once.
      const r = await fetch(e.request, fixed ? undefined : { cache: 'no-cache' });
      if (r.ok && r.type !== 'opaque') cache.put(e.request, r.clone());
      return r;
    } catch (err) {
      if (hit) return hit;
      throw err;
    }
  })());
});
