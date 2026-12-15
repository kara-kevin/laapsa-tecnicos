/* LAAPSA Servicio Tecnico — service worker.
 * Caches the app shell (HTML/JS/CSS/manifest/icons) so the app opens
 * offline. It does NOT cache Supabase data: data lives in IndexedDB
 * (see app.js outbox) and is synced when the phone is back online.
 * Bump CACHE_NAME on every release so users get the new shell.
 */
const CACHE_NAME = 'laapsa-servicio-tecnico-v4';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './usuarios.js',
  './modulos.js',
  './preregistro.js',
  './config.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Never cache Supabase / auth / Nominatim traffic: always network.
  if (url.origin.includes('supabase.co') || url.origin.includes('nominatim.openstreetmap.org')) {
    return; // let the browser do a normal network fetch
  }
  // Same-origin app shell: cache-first, fall back to network, then cache.
  if (event.request.method === 'GET' && url.origin === self.location.origin) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        const network = fetch(event.request).then((resp) => {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return resp;
        }).catch(() => cached);
        return cached || network;
      })
    );
  }
});
