/* Service Worker — SANAD / سَنَد */
const CACHE_VERSION = 'sanad-sw-v5';
const CACHE_NAME = CACHE_VERSION;

const CORE_ASSETS = [
  '/',
  '/index.html'
];

const BYPASS_PREFIXES = [
  '/api/',
  '/socket.io/',
  '/ws',
  '/rtc',
  '/webrtc',
  '/stream',
  '/live'
];

function shouldBypassRequest(url, request) {
  if (!url || url.origin !== self.location.origin) return true;
  if (request.headers.get('range')) return true;
  if (request.cache === 'no-store') return true;
  if (request.destination === 'audio' || request.destination === 'video') return true;
  if (BYPASS_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return true;
  if (/\.(mp4|webm|m3u8|mpd|aac|ogg|opus|mp3)(\?|$)/i.test(url.pathname + url.search)) {
    return true;
  }
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          CORE_ASSETS.map((asset) => cache.add(asset).catch(() => null))
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && (key.startsWith('sanad-') || key.includes('cache')))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (data.type === 'CLEAR_SANAD_CACHE') {
    event.waitUntil(
      caches.keys().then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('sanad-') || key === CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
    );
  } else if (data.type === 'GET_SW_VERSION' && event.ports && event.ports[0]) {
    event.ports[0].postMessage({ version: CACHE_VERSION });
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (shouldBypassRequest(url, request)) return;

  // للصفحات والتنقل: شبكة أولاً مع الرجوع للكاش عند انقطاع الاتصال
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put('/index.html', copy))
              .catch(() => null);
          }
          return response;
        })
        .catch(async () => {
          const cachedPage = await caches.match(request);
          return (
            cachedPage ||
            (await caches.match('/index.html')) ||
            new Response('SANAD Offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
          );
        })
    );
    return;
  }

  // للملفات الثابتة: كاش أولاً مع تحديث خلفي آمن من الشبكة
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(request, copy))
              .catch(() => null);
          }
          return response;
        })
        .catch(() => cached || Response.error());

      return cached || networkFetch;
    })
  );
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch (_) {
    payload = { title: 'SANAD | سَنَد', body: event.data.text() };
  }

  const peer = String(payload.peer || payload.from || '').trim();
  const kind = payload.kind || 'message';
  const data = {
    url: payload.url || (peer ? `/?peer=${encodeURIComponent(peer)}` : '/'),
    peer,
    msgId: payload.msgId || '',
    kind
  };

  const options = {
    body: payload.body || 'لديك إشعار جديد',
    icon: payload.icon || '/index.html',
    badge: payload.badge || '/index.html',
    tag: payload.tag || (peer ? `sanad-${peer}` : 'sanad-alert'),
    renotify: true,
    data
  };

  if (kind === 'call') {
    options.requireInteraction = true;
    options.actions = [
      { action: 'accept-call', title: '📞 رد' },
      { action: 'reject-call', title: 'رفض' }
    ];
  }

  event.waitUntil(self.registration.showNotification(payload.title || 'SANAD | سَنَد', options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notifData = event.notification.data || {};
  const action = event.action || '';
  const targetUrl = new URL(notifData.url || '/', self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          await client.focus();
          if ('postMessage' in client) {
            client.postMessage({
              type: action === 'reject-call' ? 'SANAD_REJECT_CALL' : 'SANAD_OPEN_THREAD',
              peer: notifData.peer || '',
              msgId: notifData.msgId || '',
              kind: notifData.kind || 'message',
              action
            });
          } else if (client.url !== targetUrl && 'navigate' in client) {
            client.navigate(targetUrl).catch(() => null);
          }
          return client;
        }
      }
      if (action !== 'reject-call' && self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return null;
    })
  );
});
