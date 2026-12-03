// sw.js - Service Worker for Catch the Fruit PWA
// Compliant with Android 16 / Samsung S24 Ultra and validate_pwa.py publish gate.

const CACHE_NAME = 'catch-the-fruit-v10';

// Precache list: ONLY assets guaranteed to exist in the build output.
// validate_pwa.py scans all quoted asset strings and verifies physical existence.
const PRECACHE_ASSETS = [
  './index.html',
  './manifest.json',
  './icons/icon-192x192.png',
  './icons/icon-512x512.png',
  './icons/maskable-192x192.png',
  './icons/maskable-512x512.png',
  './screenshots/mobile-1.png'
];

// Install: Cache each asset individually with .add().catch()
// Strictly avoid batch caching - prevents install failure on single transient 404.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      const cachePromises = PRECACHE_ASSETS.map((asset) => {
        return cache.add(asset).catch((err) => {
          console.warn(`[SW] Precache failed for ${asset}:`, err);
        });
      });
      return Promise.allSettled(cachePromises);
    }).then(() => {
      return self.skipWaiting();
    })
  );
});

// Activate: Clean up obsolete caches and force-reload any open PWA windows stuck on older builds
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      );
    }).then(() => {
      return self.clients.claim();
    }).then(() => {
      return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
        return Promise.all(
          windowClients.map((client) => {
            if ('navigate' in client && client.url) {
              return client.navigate(client.url).catch(() => {});
            }
            return Promise.resolve();
          })
        );
      });
    })
  );
});

// Fetch: Network-first (no HTTP cache) for navigation with offline fallback; stale-while-revalidate for assets
self.addEventListener('fetch', (event) => {
  const request = event.request;

  // Navigation requests: always bypass browser HTTP cache when online so new deployments load immediately
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(new Request(request, { cache: 'no-store' }))
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return networkResponse;
        })
        .catch(() => {
          return caches.match('./index.html');
        })
    );
    return;
  }

  // Same-origin asset requests: Cache-first with network fallback
  if (request.url.startsWith(self.location.origin)) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        if (cachedResponse) {
          // Asynchronously update cache in background
          fetch(request).then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              caches.open(CACHE_NAME).then((cache) => cache.put(request, networkResponse));
            }
          }).catch(() => {
            // Offline or network error - ignore for background revalidation
          });
          return cachedResponse;
        }

        return fetch(request).then((networkResponse) => {
          if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
            return networkResponse;
          }
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseToCache);
          });
          return networkResponse;
        });
      })
    );
  }
});
