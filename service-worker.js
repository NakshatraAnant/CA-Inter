// CA MASTERY service worker — precaches the full app shell, vendor assets, fonts and academic data.
// Cache-first for everything precached; the cache name changes whenever any file changes (precache.json version).
const PREFIX = 'ca-mastery-';
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const res = await fetch('./precache.json', { cache: 'no-store' });
    const { version, files } = await res.json();
    const cache = await caches.open(PREFIX + version);
    // add in small batches so one transient failure does not abort the whole install
    for (let i = 0; i < files.length; i += 20) await cache.addAll(files.slice(i, i + 20).map(f => new Request(f, { cache: 'no-cache' })));
    await cache.put('./precache.json', new Response(JSON.stringify({ version, files }), { headers: { 'Content-Type': 'application/json' } }));
    await cache.put('./', (await cache.match('./index.html')).clone());
    self.skipWaiting();
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys(); const current = await currentCacheName();
    await Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== current).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
async function currentCacheName() { const keys = (await caches.keys()).filter(k => k.startsWith(PREFIX)); return keys[keys.length - 1]; }
self.addEventListener('fetch', (event) => {
  const req = event.request; const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  event.respondWith((async () => {
    const name = await currentCacheName(); const cache = name ? await caches.open(name) : null;
    if (req.mode === 'navigate') { const hit = cache && (await cache.match('./index.html')); try { const net = await fetch(req); return net; } catch { if (hit) return hit; throw new Error('offline'); } }
    const hit = cache && (await cache.match(req, { ignoreSearch: true }));
    if (hit) return hit;
    try { const net = await fetch(req); return net; }
    catch (e) { return new Response('Offline and not cached', { status: 503, headers: { 'Content-Type': 'text/plain' } }); }
  })());
});
