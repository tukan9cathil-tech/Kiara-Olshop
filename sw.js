// =====================================================================
// KIARA NUTRIVERSE — SERVICE WORKER (sw.js)
// Caching aset statis, pembersihan cache lama, dan fallback offline
// =====================================================================

const CACHE_VERSION = 'kiara-nutriverse-v1.0.0';
const STATIC_CACHE = `kiara-static-${CACHE_VERSION}`;
const DYNAMIC_CACHE = `kiara-dynamic-${CACHE_VERSION}`;

const CORE_ASSETS = [
  './',
  './index.html',
  './kiara-nutriverse.html',
  './manifest.json',
  './icons/kiara-icon-192x192.png',
  './icons/kiara-icon-512x512.png'
];

// ---------------------------------------------------------------------
// 1. INSTALL EVENT: Pre-cache aset inti
// ---------------------------------------------------------------------
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(STATIC_CACHE);
        await Promise.allSettled(
          CORE_ASSETS.map((asset) => cache.add(asset))
        );
        await self.skipWaiting();
      } catch (error) {
        console.error('[KIARA SW] Gagal saat install cache:', error);
      }
    })()
  );
});

// ---------------------------------------------------------------------
// 2. ACTIVATE EVENT: Hapus cache versi lama & ambil alih kontrol klien
// ---------------------------------------------------------------------
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cacheNames = await caches.keys();
        await Promise.all(
          cacheNames.map((cacheName) => {
            if (cacheName !== STATIC_CACHE && cacheName !== DYNAMIC_CACHE) {
              return caches.delete(cacheName);
            }
            return Promise.resolve();
          })
        );
        await self.clients.claim();
      } catch (error) {
        console.error('[KIARA SW] Gagal saat aktivasi:', error);
      }
    })()
  );
});

// ---------------------------------------------------------------------
// 3. FETCH EVENT: Network-First untuk navigasi & Stale-While-Revalidate untuk aset
// ---------------------------------------------------------------------
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Jangan cache API dinamis / upload media R2 / D1
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const networkResponse = await fetch(request);
          const cache = await caches.open(DYNAMIC_CACHE);
          cache.put(request, networkResponse.clone());
          return networkResponse;
        } catch (error) {
          const cachedPage =
            (await caches.match(request)) ||
            (await caches.match('./index.html')) ||
            (await caches.match('./kiara-nutriverse.html'));

          if (cachedPage) return cachedPage;

          return new Response(
            `<!DOCTYPE html>
            <html lang="id">
            <head>
              <meta charset="UTF-8" />
              <meta name="viewport" content="width=device-width, initial-scale=1.0" />
              <title>KIARA Nutriverse — Mode Offline</title>
              <style>
                body {
                  margin: 0;
                  min-height: 100vh;
                  display: flex;
                  align-items: center;
                  justify-content: center;
                  background: #0f172a;
                  color: #f8fafc;
                  font-family: system-ui, -apple-system, sans-serif;
                  text-align: center;
                  padding: 24px;
                }
                .card {
                  max-width: 420px;
                  background: #1e293b;
                  border: 1px solid #334155;
                  border-radius: 16px;
                  padding: 28px;
                }
                .badge {
                  display: inline-block;
                  background: #10b981;
                  color: #064e3b;
                  font-weight: 800;
                  font-size: 12px;
                  padding: 4px 10px;
                  border-radius: 999px;
                  margin-bottom: 12px;
                }
                button {
                  margin-top: 16px;
                  background: #10b981;
                  color: #ffffff;
                  border: 0;
                  padding: 10px 18px;
                  border-radius: 10px;
                  font-weight: 700;
                  cursor: pointer;
                }
              </style>
            </head>
            <body>
              <div class="card">
                <div class="badge">KIARA NUTRIVERSE OFFLINE</div>
                <h2>Koneksi Terputus</h2>
                <p style="color:#cbd5e1;font-size:14px;line-height:1.5;">
                  Periksa koneksi internet Anda untuk memperbarui katalog, checkout pesanan, atau sinkronisasi data admin.
                </p>
                <button onclick="window.location.reload()">Muat Ulang</button>
              </div>
            </body>
            </html>`,
            {
              status: 503,
              headers: { 'Content-Type': 'text/html; charset=utf-8' }
            }
          );
        }
      })()
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(DYNAMIC_CACHE);
      const cachedResponse = await caches.match(request);

      const fetchPromise = fetch(request)
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            networkResponse.type !== 'opaque'
          ) {
            cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        })
        .catch(() => null);

      return cachedResponse || (await fetchPromise) || new Response('', { status: 408 });
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});