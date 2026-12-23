// The previous Flutter web app installed a service worker under this name, which keeps its files in the browser.
// Browsers look for a new version here, so this one removes them and itself. It can be deleted once nobody
// returns from the old app anymore.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      const names = ['flutter-app-cache', 'flutter-temp-cache', 'flutter-app-manifest'];
      await Promise.all(names.map((name) => caches.delete(name)));
      await self.registration.unregister();
      const tabs = await self.clients.matchAll({ type: 'window' });
      tabs.forEach((tab) => tab.navigate(tab.url));
    })(),
  ),
);
