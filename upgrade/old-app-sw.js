// Replacement for the service worker of the former "fateh_pwa" app.
// Copy it on the server to: sites/assets/fateh_pwa/pwa/sw.js
// Phones that installed the old app fetch that file when they check for updates. This
// version removes the old cached app and reloads /pwa, which then loads VAN_APP.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.map((name) => caches.delete(name)));
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    await self.registration.unregister();
    await Promise.all(clients
      .filter((client) => new URL(client.url).pathname.startsWith('/pwa'))
      .map((client) => client.navigate(client.url).catch(() => {})));
  })());
});
