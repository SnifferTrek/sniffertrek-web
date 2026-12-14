/* Minimal service worker – nötig für PWA-Installation / Datei-Zuordnung. */
self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  /* network-only – kein Offline-Cache */
});
