'use strict';
const CACHE_NAME = 'sanad-ai-v19.9.0';
CORE_ASSETS = [
  './',
  './indconst NETWORK_TIMEOUT_MS = 6000;

const
 ex.html',
  './onboarding.html',
  './client.html',
  './admin.html',
  './manifest.webmanifest',
vg',
  './icons/icon  './manifest.json',
  './manifest-client.json',
  './manifest-owner.json',
  './icons/sanad-icon.
s-32.png',
  './icons/icon-192.png',
  './icons/apple-touch-icon.png',
  './sanad-radio-playlist.js',
  './sanad-sync.js',
MS) {
  if (typeof AbortCon  './sanad-audio-media.js',
  './global-services-ui.js'
];

function fetchWithTimeout(request, timeoutMs = NETWORK_TIMEOUT
_troller === 'undefined') {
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

  return fetc
h(reqToFetch).finally(() => {
    clearTimeout(timer);
  });
}

function isCacheableResponse(res) {
  return Boolean(
    res &&
    res.status === 200 &&
    (res.type === 'basic' || res.type === 'default') &&
asset) =>
          cache.add(asset    res.headers.get('content-type')
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        CORE_ASSETS.map(
().catch(() => null)
        )
      );
      await self.skipWaiting();
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
 if (type === 'GET_CACHE_INFO' && event.ports            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const type = event && event.data && event.data.type;
  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
  } els
e && event.ports[0]) {
    event.ports[0].postMessage({ cacheName: CACHE_NAME, ok: true });
  } else if (type === 'CLEAR_OLD_CACHES') {
    event.waitUntil(
      caches.keys().then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
    );
  }
});

async function matchFallbackPage(pathname) {
 (await caches.match('./index.html')) || (await caches.  const pathStr = String(pathname || '').toLowerCase();
  if (pathStr.includes('/admin')) {
    return (await caches.match('./admin.html')) || (await caches.match('./client.html')) || (await caches.match('./index.html'));
  }
  if (pathStr.includes('/client') || pathStr.includes('/workspace')) {
    return (await caches.match('./client.html')) |
|match('./'));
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
  if (url.pathname.startsWith('/api/') || url.pathname === '/health' || url.pathname === '/healthz') return;

  // السماح لطلبات النطاقات وملفات الصوت والفيديو والقوائم بالمرور مباشرة دون اعتراض
  if (
    req.headers.get('range') ||
    /\.(mp3|m4a|mp4|aac|ogg|wav|webm|m3u|m3u8|ts)$/i.test(url.pathname)
  ) {
    return;
  }

  const isNavigation =
 req.mode === 'navigate';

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
vailable',
          headers: { 'Content-Type': 'text/plain; c          (await caches.match(req, { ignoreSearch: true })) ||
          (await caches.match(url.pathname));
        if (cached) return cached;

        if (isNavigation) {
          const fallbackPage = await matchFallbackPage(url.pathname);
          if (fallbackPage) return fallbackPage;
        }

        return new Response('Offline / غير متصل بالشبكة', {
          status: 503,
          statusText: 'Service Un
aharset=utf-8' }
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
      const txt = event.data && event.data.text ? event.data.text() : '';
      if (txt) data.body = txt;
notification && ev    } catch (_) {}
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

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl =
    (event
.ent.notification.data && event.notification.data.url) || './';
  const safeUrl =
    typeof rawUrl === 'string' && (rawUrl.startsWith('./') || rawUrl.startsWith('/'))
      ? rawUrl
      : './';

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
})
;