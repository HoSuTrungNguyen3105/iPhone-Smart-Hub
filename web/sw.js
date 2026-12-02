/* Service worker — cache vỏ ứng dụng để mở nhanh và dùng offline giao diện.
   Không cache API thời tiết: dữ liệu thời gian thực phải lấy mới. */
const VERSION = 'smart-hub-v1';
const SHELL = [
  './',
  './index.html',
  './css/styles.css',
  './manifest.webmanifest',
  './js/main.js',
  './js/store.js',
  './js/lib/icons.js',
  './js/lib/ui.js',
  './js/lib/weather.js',
  './js/engine/intents.js',
  './js/engine/composer.js',
  './js/data/demo.js',
  './js/views/dashboard.js',
  './js/views/composer.js',
  './js/views/shortcuts.js',
  './js/views/automation.js',
  './js/views/settings.js',
  './js/views/profile.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Không can thiệp vào API bên ngoài (thời tiết) và URL scheme của iOS.
  if (url.origin !== location.origin) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) {
        // Stale-while-revalidate cho tài nguyên tĩnh.
        fetch(request).then((response) => {
          if (response.ok) caches.open(VERSION).then((c) => c.put(request, response.clone()));
        }).catch(() => {});
        return cached;
      }
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(VERSION).then((c) => c.put(request, copy));
        }
        return response;
      }).catch(() => {
        if (request.mode === 'navigate') return caches.match('./index.html');
        throw new Error('offline');
      });
    })
  );
});
