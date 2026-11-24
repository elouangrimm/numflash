// App-shell cache so NumFlash opens offline. Release files and the wasm tools are
// stored separately (Cache Storage keys used by the page itself).
const SW_VERSION = 'v4';                       // bump to drop older shells
const SHELL = 'numflash-shell-' + SW_VERSION;
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/catalog.js', 'js/wasm-loader.js', 'js/apps-meta.js', 'js/kit.js', 'js/saves.js',
  'js/usb/dfu.js', 'js/usb/calculator.js', 'js/usb/storage.js',
  'js/nwa/linker.js', 'js/nwa/installer.js', 'js/nwa/lz4.js',
  'js/vendor/ld-glue.js', 'js/vendor/objcopy-glue.js', 'js/vendor/eadk-o.js', 'js/vendor/linker-script.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];
const OPTIONAL = ['vendor/ld.wasm', 'vendor/objcopy.wasm'];

// The kit is synced from upstream (see .github/workflows). Its file list changes with NumPlay, so
// it is cached from kit.json at install time instead of being written out here.
const KIT = ['kit/kit.json', 'kit/games.json'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    await cache.addAll(FILES);
    for (const f of OPTIONAL) { try { await cache.add(f); } catch { /* not deployed */ } }
    for (const f of KIT) { try { await cache.add(f); } catch { /* no kit synced yet */ } }
    // Icons come from the kit too: cache the ones kit.json names, so they show offline.
    try {
      const kit = await (await fetch('kit/kit.json')).json();
      for (const g of kit.games || []) {
        if (!g.id) continue;
        try { await cache.add('kit/icons/' + encodeURIComponent(g.id) + '.png'); } catch { /* missing icon */ }
      }
      for (const v of kit.variants || []) {
        try { await cache.add('kit/variants/' + encodeURIComponent(v) + '.png'); } catch { /* missing icon */ }
      }
    } catch { /* no kit.json yet */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('numflash-shell-') && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Same-origin GETs: cache first, refresh in the background (stale-while-revalidate).
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/__') || url.pathname.startsWith('/api/')) return;
  event.respondWith((async () => {
    const cache = await caches.open(SHELL);
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    return hit || (await net) || new Response('Offline', { status: 503 });
  })());
});
