/* Service Worker — SANAD / سَنَد (public/sw.js) */
const CACHE_VERSION = 'sanad-sw-v13';
const CORE_CACHE_NAME = `${CACHE_VERSION}-core`;
const RUNTIME_CACHE_NAME = `${CACHE_VERSION}-runtime`;
const ACTIVE_CACHES = new Set([CORE_CACHE_NAME, RUNTIME_CACHE_NAME]);
const NAV_TIMEOUT_MS = 6500;

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/sanad-client-shell.html',
  '/client.html',
  '/admin.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/manifest-client.json',
  '/manifest-owner.json',
  '/sanad-chat-audio-fix.js',
  '/sanad-rtc-fix.js',
  '/sanad-audio-engine.js',
  '/sanad-runtime-fix.js',
  '/sanad-server-bridge.js',
  '/sanad-sync-api.js',
  '/sanad-hotfix.js',
  '/sanad-tabs.css'
];

const NETWORK_FIRST_PATHS = new Set([
  '/',
  '/index.html',
  '/sanad-client-shell.html',
  '/client.html',
  '/sw.js',
  '/sanad-hotfix.js',
  '/sanad-runtime-fix.js',
  '/sanad-rtc-fix.js',
  '/sanad-audio-engine.js',
  '/sanad-server-bridge.js',
  '/sanad-sync-api.js'
]);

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

function isSanadCacheKey(key) {
  return typeof key === 'string' && (key.startsWith('sanad-') || key.includes('cache'));
}

function shouldBypassRequest(url, request) {
  if (!url || url.origin !== self.location.origin) return true;
  if (request.headers.get('range')) return true;
  if (request.cache === 'no-store') return true;
  if (request.destination === 'audio' || request.destination === 'video') return true;
  if (BYPASS_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return true;
  if (MEDIA_EXT_RE.test(url.pathname + url.search)) return true;
  return false;
}

function isCacheableResponse(response) {
  if (!response || !response.ok) return false;
  if (response.status === 206 || response.status >= 400) return false;
  if (response.type !== 'basic' && response.type !== 'default') return false;
  return true;
}

async function cachePutSafe(cacheName, requestOrUrl, response) {
  if (!isCacheableResponse(response)) return;
  try {
    const cache = await caches.open(cacheName);
    await cache.put(requestOrUrl, response.clone());
  } catch (_) {}
}

function fetchWithTimeout(request, timeoutMs = NAV_TIMEOUT_MS) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  const fetchOpts = { cache: 'no-store' };
  if (controller) fetchOpts.signal = controller.signal;

  return fetch(request, fetchOpts).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function matchAnyCache(requestOrUrl) {
  return (
    (await caches.match(requestOrUrl, { cacheName: CORE_CACHE_NAME })) ||
    (await caches.match(requestOrUrl, { cacheName: RUNTIME_CACHE_NAME })) ||
    (await caches.match(requestOrUrl))
  );
}

async function broadcastToClients(message) {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  await Promise.all(
    clients.map((client) => {
      if (client.url.startsWith(self.location.origin) && 'postMessage' in client) {
        try {
          client.postMessage(message);
        } catch (_) {}
      }
      return null;
    })
  );
  return clients;
}

/* 1. التثبيت */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CORE_CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          CORE_ASSETS.map((asset) =>
            fetch(asset, { cache: 'no-store' })
              .then((res) => (isCacheableResponse(res) ? cache.put(asset, res) : null))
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
            .filter((key) => !ACTIVE_CACHES.has(key) && isSanadCacheKey(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
      .then(() => broadcastToClients({ type: 'SANAD_SW_ACTIVATED', version: CACHE_VERSION }))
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
      caches
        .keys()
        .then((keys) =>
          Promise.all(keys.filter((key) => isSanadCacheKey(key)).map((key) => caches.delete(key)))
        )
        .then(() => {
          if (event.ports && event.ports[0]) {
            event.ports[0].postMessage({ cleared: true, version: CACHE_VERSION });
          }
        })
    );
    return;
  }

  if (data.type === 'GET_SW_VERSION' && event.ports && event.ports[0]) {
    event.waitUntil(
      caches.keys().then((keys) => {
        event.ports[0].postMessage({
          version: CACHE_VERSION,
          coreCache: CORE_CACHE_NAME,
          runtimeCache: RUNTIME_CACHE_NAME,
          coreCount: CORE_ASSETS.length,
          cacheKeys: keys.filter(isSanadCacheKey)
        });
      })
    );
  }
});

/* 4. اعتراض الطلبات */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (shouldBypassRequest(url, request)) return;

  // التنقل والصفحات: شبكة مع مهلة زمنية ثم الرجوع للكاش
  if (request.mode === 'navigate') {
    event.respondWith(
      fetchWithTimeout(request, NAV_TIMEOUT_MS)
        .then((response) => {
          if (isCacheableResponse(response)) {
            if (url.pathname === '/' || url.pathname === '/index.html') {
              cachePutSafe(CORE_CACHE_NAME, '/index.html', response);
            } else {
              cachePutSafe(RUNTIME_CACHE_NAME, request, response);
            }
          }
          return response;
        })
        .catch(async () => {
          const cachedPage =
            (await matchAnyCache(request)) ||
            (await matchAnyCache('/sanad-client-shell.html')) ||
            (await matchAnyCache('/client.html')) ||
            (await matchAnyCache('/index.html'));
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

  // ملفات التشغيل الحساسة: شبكة أولاً لضمان عدم بقاء إصدار قديم يربك المكالمات
  if (NETWORK_FIRST_PATHS.has(url.pathname)) {
    event.respondWith(
      fetchWithTimeout(request, NAV_TIMEOUT_MS)
        .then((response) => {
          if (isCacheableResponse(response)) {
            cachePutSafe(CORE_CACHE_NAME, url.pathname, response);
          }
          return response;
        })
        .catch(async () => (await matchAnyCache(request)) || new Response('', { status: 504 }))
    );
    return;
  }

  // الملفات الثابتة داخل public: كاش أولاً مع تحديث خلفي آمن
  event.respondWith(
    matchAnyCache(request).then((cached) => {
      const networkFetch = fetch(request, { cache: 'no-store' })
        .then((response) => {
          if (isCacheableResponse(response)) {
            const targetCache = CORE_ASSETS.includes(url.pathname)
              ? CORE_CACHE_NAME
              : RUNTIME_CACHE_NAME;
            cachePutSafe(targetCache, request, response);
          }
          return response;
        })
        .catch(() => cached || new Response('', { status: 504 }));

      return cached || networkFetch;
    })
  );
});

/* 5. الإشعارات الفورية والرنين */
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch (_) {
    try {
      payload = { title: 'SANAD | سَنَد', body: event.data.text() };
    } catch (_) {
      payload = { title: 'SANAD | سَنَد', body: 'لديك إشعار جديد' };
    }
  }

  const peer = String(payload.peer || payload.from || '').trim();
  const kind = payload.kind || 'message';
  const isCall = kind === 'call';
  const callKind = payload.callKind === 'video' ? 'video' : 'audio';

  const options = {
    body: payload.body || (isCall ? 'مكالمة واردة عبر تطبيق سَنَد — اضغط للرد' : 'لديك إشعار جديد'),
    icon: payload.icon || '/icon-192.png',
    badge: payload.badge || '/icon-192.png',
    tag:
      payload.tag ||
      (isCall
        ? `sanad-call-${payload.callId || peer || 'ring'}`
        : peer
          ? `sanad-${peer}`
          : 'sanad-alert'),
    renotify: true,
    silent: Boolean(payload.silent),
    vibrate: isCall ? [500, 250, 500, 250, 500] : [200, 100, 200],
    data: {
      url: payload.url || (peer ? `/?peer=${encodeURIComponent(peer)}` : '/'),
      peer,
      msgId: payload.msgId || '',
      callId: payload.callId || '',
      callKind,
      kind
    }
  };

  if (isCall) {
    options.requireInteraction = true;
    options.actions = [
      { action: 'accept-call', title: callKind === 'video' ? '📹 رد فيديو' : '📞 رد' },
      { action: 'reject-call', title: 'رفض' }
    ];
  }

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title || 'SANAD | سَنَد', options),
      broadcastToClients({
        type: 'SANAD_PUSH_RECEIVED',
        payload: options.data,
        title: payload.title || 'SANAD | سَنَد',
        body: options.body
      })
    ])
  );
});

/* 6. النقر على الإشعار */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const notifData = event.notification.data || {};
  const action = event.action || '';
  let targetUrl = `${self.location.origin}/`;

  try {
    const candidateUrl = new URL(notifData.url || '/', self.location.origin);
    if (candidateUrl.origin === self.location.origin) {
      targetUrl = candidateUrl.href;
    }
  } catch (_) {}

  const messagePayload = {
    type:
      action === 'reject-call'
        ? 'SANAD_REJECT_CALL'
        : action === 'accept-call'
          ? 'SANAD_ACCEPT_CALL'
          : 'SANAD_OPEN_THREAD',
    peer: notifData.peer || '',
    msgId: notifData.msgId || '',
    callId: notifData.callId || '',
    callKind: notifData.callKind || 'audio',
    kind: notifData.kind || 'message',
    action,
    url: targetUrl
  };

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      const sameOriginClients = clients.filter((c) => c.url.startsWith(self.location.origin));

      if (sameOriginClients.length > 0) {
        const primary = sameOriginClients[0];
        if (action !== 'reject-call' && 'focus' in primary) {
          try {
            await primary.focus();
          } catch (_) {}
        }

        for (const client of sameOriginClients) {
          if ('postMessage' in client) {
            try {
              client.postMessage(messagePayload);
            } catch (_) {}
          }
        }

        if (
          action !== 'reject-call' &&
          notifData.kind !== 'call' &&
          primary.url !== targetUrl &&
          'navigate' in primary
        ) {
          try {
            await primary.navigate(targetUrl);
          } catch (_) {}
        }
        return primary;
      }

      if (action !== 'reject-call' && self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return null;
    })
  );
});

/* 7. إغلاق الإشعار */
self.addEventListener('notificationclose', (event) => {
  const notifData = event.notification?.data || {};
  if (notifData.kind !== 'call') return;
  event.waitUntil(
    broadcastToClients({
      type: 'SANAD_CALL_NOTIFICATION_DISMISSED',
      peer: notifData.peer || '',
      callId: notifData.callId || ''
    })
  );
});

/* 8. تجدد اشتراك الإشعارات */
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      let resubscribedEndpoint = '';
      try {
        const oldSub = event.oldSubscription;
        if (oldSub && oldSub.options && self.registration.pushManager) {
          const newSub = await self.registration.pushManager.subscribe(oldSub.options);
          resubscribedEndpoint = newSub?.endpoint || '';
        }
      } catch (_) {}

      await broadcastToClients({
        type: 'SANAD_PUSH_SUBSCRIPTION_CHANGED',
        oldEndpoint: event.oldSubscription ? event.oldSubscription.endpoint : '',
        newEndpoint:
          (event.newSubscription ? event.newSubscription.endpoint : '') || resubscribedEndpoint
      });
    })()
  );
});
