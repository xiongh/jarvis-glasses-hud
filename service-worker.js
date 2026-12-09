const BUILD_ID = 'local';
const CACHE_PREFIX = 'jarvis-glasses-hud-v5-';
const ALL_CACHE_PREFIX = 'jarvis-glasses-hud-';
const CACHE = `${CACHE_PREFIX}${BUILD_ID}`;
// Connection management is security-sensitive and must never be served from a
// predecessor release. In particular, an old Connections document can retain
// controls whose handlers have since been removed. The rest of the HUD remains
// a complete, explicitly activated release cache.
const CONNECTIONS_PATHS = new Set(['/staging-apps-connect', '/staging-apps-connect.html', '/staging-apps-connect.js']);
const ASSETS = ['./', './index.html', './google-apps.html', './google-apps.js', './styles.css', './youtube-player.js', './auth-config.js', './unlock.html', './unlock.js', './connectors-config.js', './connectors.js', './app.js', './viewers/content.js', './viewers/adapters.js', './viewers/shell.js', './viewers/renderers.js', './viewers/delivery.js', './viewers/pagination.js', './viewers/styles.css', './weather.js', './openweather-logo.png', './input-diagnostics.js', './staging-passkey.html', './staging-passkey.js', './manifest.webmanifest', './staging-connections.webmanifest', './jarvis-connections-icon.svg', './release-manifest.json', './health.json'];
ASSETS.push('./app-management.js');
self.addEventListener('install', (event) => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  try {
    await cache.addAll(ASSETS.map((asset) => new Request(new URL(asset, self.location.href), { cache: 'reload' })));
  } catch (error) {
    await caches.delete(CACHE);
    throw error;
  }
  // Keep a complete verified release waiting until the user chooses RELOAD
  // LATEST. This prevents a controlled glasses page from mixing old UI code
  // with a newly claimed controller midway through an interaction.
})()));
self.addEventListener('message', (event) => {
  if (event.data?.type === 'ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  const generationCaches = (await caches.keys()).filter((key) => key.startsWith(ALL_CACHE_PREFIX));
  // Keep the current complete release and one predecessor. The predecessor is
  // a recoverable fallback if activation or a subsequent navigation fails.
  const retained = new Set(generationCaches.slice(-2));
  retained.add(CACHE);
  await Promise.all(generationCaches.filter((key) => !retained.has(key)).map((key) => caches.delete(key)));
  await self.clients.claim();
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) client.postMessage({ type: 'JARVIS_HUD_UPDATE_ACTIVATED', buildId: BUILD_ID });
})()));
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Do not fall back to an old connection-management page while offline: it
  // could present stale authorization choices. A live network response is
  // required for both routes and their controller.
  if (CONNECTIONS_PATHS.has(url.pathname)) {
    event.respondWith(fetch(new Request(event.request, { cache: 'no-store' })));
    return;
  }
  // Never mix a predecessor cache with this release's app and connector code.
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(event.request)).then((cached) => cached || fetch(event.request)));
});
