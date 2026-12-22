/* Service Worker — SANAD / سَنَد (public/sw.js) */
const CACHE_VERSION = 'sanad-sw-v9';
const CACHE_NAME = CACHE_VERSION;

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/client.html',
  '/admin.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/icon-192.png',
  '/apple-touch-icon.png',
  '/manifest-client.json',
  '/manifest-owner.json',
  '/sanad-chat-audio-fix.js',
  '/sanad-rtc-fix.js',
  '/sanad-runtime-fix.js',
  '/sanad-server-bridge.js',
  '/sanad-sync-api.js',
  '/sanad-hotfix.js',
  '/sanad-tabs.css'
];

const BYPASS_PREFIXES = [
  '/api/',
  '/uploads/',
  '/socket.io/',
  '/ws',
  '/rtc',
  '/webrtc',
  '/stream',
  '/live'
];

const MEDIA_EXT_RE = /\.(mp4|webm|m3u8|mpd|aac|ogg|opus|mp3|wav|m4a)(\?|$)/i;

function shouldBypassRequest(url, request) {
  if (!url || url.origin !== self.location.origin) return true;
  if (request.headers.get('range')) return true;
  if (request.cache === 'no-store') return true;
  if (request.destination === 'audio' || request.destination === 'video') return true;
  if (BYPASS_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return true;
  if (MEDIA_EXT_RE.test(url.pathname + url.search)) return true;
  return false;
}

async function cachePutSafe(cacheName, requestOrUrl, response) {
  if (!response || !response.ok || response.status === 206 || response.type !== 'basic' || response.redirected) {
    return;
  }
  try {
    const cache = await caches.open(cacheName);
    await cache.put(requestOrUrl, response.clone());
  } catch (_) {}
}

/* 1. التثبيت */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          CORE_ASSETS.map((asset) =>
            fetch(new Request(asset, { cache: 'no-store' }))
              .then((res) => (res && res.ok && res.status !== 206 ? cache.put(asset, res) : null))
              .catch(() => null)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

/* 2. التفعيل وتنظيف النسخ القديمة */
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

/* 3. رسائل التحكم من التطبيق */
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;

  if (data === 'SKIP_WAITING' || (typeof data === 'object' && data.type === 'SKIP_WAITING')) {
    self.skipWaiting();
    return;
  }

  if (typeof data !== 'object') return;

  if (data.type === 'CLEAR_SANAD_CACHE') {
    event.waitUntil(
      caches.keys().then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('sanad-') || key === CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
    );
    return;
  }

  if (data.type === 'GET_SW_VERSION' && event.ports && event.ports[0]) {
    event.ports[0].postMessage({ version: CACHE_VERSION, coreCount: CORE_ASSETS.length });
  }
});

/* 4. اعتراض الطلبات */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (shouldBypassRequest(url, request)) return;

  // التنقل والصفحات: شبكة أولاً مع الرجوع للكاش
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(new Request(request, { cache: 'no-store' }))
        .then((response) => {
          cachePutSafe(CACHE_NAME, '/index.html', response);
          if (url.pathname !== '/index.html') {
            cachePutSafe(CACHE_NAME, request, response);
          }
          return response;
        })
        .catch(async () => {
          const cachedPage =
            (await caches.match(request)) ||
            (await caches.match('/client.html')) ||
            (await caches.match('/index.html'));
          return (
            cachedPage ||
            new Response('SANAD Offline', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' }
            })
          );
        })
    );
    return;
  }

  // الملفات الثابتة داخل public: كاش أولاً مع تحديث خلفي بدون كاش متقادم
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(new Request(request, { cache: 'no-store' }))
        .then((response) => {
          if (response && response.status === 200) {
            cachePutSafe(CACHE_NAME, request, response);
          }
          return response;
        })
        .catch(() => cached || new Response('', { status: 504 }));

      return cached || networkFetch;
    })
  );
});

/* 5. الإشعارات الفورية */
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

  const options = {
    body: payload.body || 'لديك إشعار جديد',
    icon: payload.icon || '/icon-192.png',
    badge: payload.badge || '/icon-192.png',
    tag: payload.tag || (peer ? `sanad-${peer}` : 'sanad-alert'),
    renotify: true,
    data: {
      url: payload.url || (peer ? `/?peer=${encodeURIComponent(peer)}` : '/'),
      peer,
      msgId: payload.msgId || '',
      callId: payload.callId || '',
      kind
    }
  };

  if (kind === 'call') {
    options.requireInteraction = true;
    options.actions = [
      { action: 'accept-call', title: '📞 رد' },
      { action: 'reject-call', title: 'رفض' }
    ];
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || 'SANAD | سَنَد', options)
  );
});

/* 6. النقر على الإشعار */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const notifData = event.notification.data || {};
  const action = event.action || '';
  const candidateUrl = new URL(notifData.url || '/', self.location.origin);
  const targetUrl =
    candidateUrl.origin === self.location.origin
      ? candidateUrl.href
      : `${self.location.origin}/`;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          await client.focus();
          if ('postMessage' in client) {
            let msgType = 'SANAD_OPEN_THREAD';
            if (action === 'reject-call') msgType = 'SANAD_REJECT_CALL';
            else if (action === 'accept-call') msgType = 'SANAD_ACCEPT_CALL';
            client.postMessage({
              type: msgType,
              peer: notifData.peer || '',
              msgId: notifData.msgId || '',
              callId: notifData.callId || '',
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
