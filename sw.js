/* LAAPSA Servicio Tecnico — service worker.
 * Caches the app shell (HTML/JS/CSS/manifest/icons) so the app opens
 * offline. It does NOT cache Supabase data: data lives in IndexedDB
 * (see app.js outbox) and is synced when the phone is back online.
 * Bump CACHE_NAME (and the ?v= in index.html + the version note on the
 * login screen) on every release so users get the new shell.
 *
 * Actualización: con red, el shell se pide primero a la red
 * (network-first, sin caché HTTP) para tomar la versión nueva al
 * abrir; sin red se usa la copia guardada. Al instalar, skipWaiting
 * + clients.claim y limpieza de cachés viejas.
 */
const CACHE_NAME = 'laapsa-servicio-tecnico-v101';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css?v=100',
  './logo-laapsa.png',
  './logo-laapsa-oscuro.png',
  './membrete-ola.png',
  './app.js?v=100',
  './usuarios.js?v=100',
  './permisos.js?v=100',
  './modulos.js?v=100',
  './preregistro.js?v=100',
  './zafra-anterior.js?v=100',
  './reportes.js?v=100',
  './compendio.js?v=100',
  './mejoras.js?v=100',
  './formatos/FOR-023_plantilla.xlsx',
  './formatos/FOR-024_plantilla.xlsx',
  './formatos/FOR-025_plantilla.docx',
  './config.js?v=100',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/laapsa-logo.png',
  './icons/klantenn-logo.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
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
  // Same-origin app shell: network-first (fresh version when online,
  // bypassing the HTTP cache), falling back to the saved copy offline.
  if (event.request.method === 'GET' && url.origin === self.location.origin) {
    // La navegación/index se pide con rev= para saltar la copia de
    // minutos de GitHub Pages y tomar la versión recién publicada.
    const esIndex = event.request.mode === 'navigate' ||
      url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
    const pedido = esIndex
      ? new Request(url.pathname + '?rev=' + Date.now(), { cache: 'no-store' })
      : event.request;
    event.respondWith(
      fetch(pedido, { cache: 'no-store' }).then((resp) => {
        if (resp && resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return resp;
      }).catch(() =>
        caches.match(event.request).then((cached) => cached || caches.match('./index.html'))
      )
    );
  }
});

