'use strict';

const CACHE_NAME = 'sanad-ai-v20.1.0';
const NETWORK_TIMEOUT_MS = 6000;

const CORE_ASSETS = [
  './',
  './index.html',
  './onboarding.html',
  './client.html',
  './admin.html',
  './manifest.webmanifest',
  './manifest.json',
  './manifest-client.json',
  './manifest-owner.json',
  './icon.svg',
  './icons/sanad-icon.svg',
  './icons/icon-32.png',
  './icons/icon-192.png',
  './icons/apple-touch-icon.png',
  './sanad-sync-api.js',
  './sanad-server-bridge.js',
  './sanad-radio-playlist.js',
  './sanad-sync.js',
  './sanad-audio-media.js',
  './global-services-ui.js'
];

const MEDIA_OR_STREAM_EXT_RE = /\.(mp3|m4a|mp4|aac|ogg|wav|webm|m3u|m3u8|ts)$/i;

function fetchWithTimeout(request, timeoutMs = NETWORK_TIMEOUT_MS) {
  if (typeof AbortController === 'undefined') {
    return fetch(request);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let reqToFetch = request;
  try {
    reqToFetch = new Request(request, { signal: controller.signal });
  } catch (_) {
    reqToFetch = request;
  }

  return fetch(reqToFetch).finally(() => {
    clearTimeout(timer);
  });
}

function isCacheableResponse(res) {
  return Boolean(
    res &&
    res.status === 200 &&
    (res.type === 'basic' || res.type === 'default') &&
    res.headers.get('content-type')
  );
}

async function precacheCoreAssets(cache) {
  const uniqueAssets = Array.from(new Set(CORE_ASSETS));
  await Promise.all(
    uniqueAssets.map(async (asset) => {
      try {
        const res = await fetchWithTimeout(asset, NETWORK_TIMEOUT_MS);
        if (isCacheableResponse(res)) {
          await cache.put(asset, res);
        }
      } catch (_) {
        // تجاهل الملف غير المتاح مؤقتاً حتى لا يتعطل التثبيت الكامل
      }
    })
  );
}

async function cleanupOldCaches(keepName = CACHE_NAME) {
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((key) => key !== keepName)
      .map((key) => caches.delete(key))
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => precacheCoreAssets(cache))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    cleanupOldCaches(CACHE_NAME)
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event && event.data;
  const type = data && data.type;

  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (type === 'GET_CACHE_INFO' && event.ports && event.ports[0]) {
    event.ports[0].postMessage({
      ok: true,
      cacheName: CACHE_NAME,
      assetsCount: CORE_ASSETS.length
    });
    return;
  }

  if (type === 'CLEAR_OLD_CACHES') {
    event.waitUntil(cleanupOldCaches(CACHE_NAME));
  }
});

async function matchFallbackPage(pathname) {
  const pathStr = String(pathname || '').toLowerCase();

  if (pathStr.includes('/admin')) {
    return (
      (await caches.match('./admin.html')) ||
      (await caches.match('./client.html')) ||
      (await caches.match('./index.html'))
    );
  }

  if (pathStr.includes('/client') || pathStr.includes('/workspace')) {
    return (
      (await caches.match('./client.html')) ||
      (await caches.match('./index.html')) ||
      (await caches.match('./'))
    );
  }

  if (pathStr.includes('/onboarding')) {
    return (
      (await caches.match('./onboarding.html')) ||
      (await caches.match('./index.html')) ||
      (await caches.match('./'))
    );
  }

  return (
    (await caches.match('./index.html')) ||
    (await caches.match('./onboarding.html')) ||
    (await caches.match('./client.html')) ||
    (await caches.match('./'))
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/radio/') ||
    url.pathname === '/health' ||
    url.pathname === '/healthz'
  ) {
    return;
  }

  if (req.headers.get('range') || MEDIA_OR_STREAM_EXT_RE.test(url.pathname)) {
    return;
  }

  const isNavigation = req.mode === 'navigate';

  event.respondWith(
    fetchWithTimeout(req)
      .then((res) => {
        if (isCacheableResponse(res)) {
          const clone = res.clone();
          caches.open(CACHE_NAME)
            .then((cache) => cache.put(req, clone))
            .catch(() => null);
        }
        return res;
      })
      .catch(async () => {
        const cached =
          (await caches.match(req)) ||
          (await caches.match(req, { ignoreSearch: true })) ||
          (await caches.match(url.pathname));

        if (cached) return cached;

        if (isNavigation) {
          const fallbackPage = await matchFallbackPage(url.pathname);
          if (fallbackPage) return fallbackPage;
        }

        return new Response('Offline / غير متصل بالشبكة', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      })
  );
});

self.addEventListener('push', (event) => {
  let data = {
    title: 'منظومة سند',
    body: 'وصلك تحديث جديد في منظومة سند',
    url: './'
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        data = Object.assign({}, data, parsed);
      }
    }
  } catch (_) {
    try {
      const txt = event.data && typeof event.data.text === 'function' ? event.data.text() : '';
      if (txt) data.body = txt;
    } catch (_) {}
  }

  event.waitUntil(
    self.registration.showNotification(data.title || 'منظومة سند', {
      body: data.body || 'وصلك تحديث جديد في منظومة سند',
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      dir: 'rtl',
      lang: 'ar',
      tag: data.tag || 'sanad-push',
      renotify: true,
      data: { url: data.url || './' }
    })
  );
});

function sanitizeNotificationUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return './';
  const trimmed = rawUrl.trim();
  if (!trimmed) return './';
  if (trimmed.startsWith('./') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }
  return './';
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const safeUrl = sanitizeNotificationUrl(
    event && event.notification && event.notification.data && event.notification.data.url
  );

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if (!client) continue;
        if ('focus' in client) {
          await client.focus().catch(() => null);
          if (safeUrl !== './' && 'navigate' in client && typeof client.navigate === 'function') {
            return client.navigate(safeUrl).catch(() => client);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(safeUrl);
      }
      return null;
    })
  );
});
