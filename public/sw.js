/* Service Worker — SANAD / سَنَد (public/sw.js) */
const CACHE_VERSION = 'sanad-sw-v19';
const CORE_CACHE_NAME = `${CACHE_VERSION}-core`;
const RUNTIME_CACHE_NAME = `${CACHE_VERSION}-runtime`;
const ACTIVE_CACHES = new Set([CORE_CACHE_NAME, RUNTIME_CACHE_NAME]);
const NAV_TIMEOUT_MS = 6500;
const MAX_RUNTIME_ENTRIES = 160;
const TAB_TTL_MS = 1000 * 60 * 30;

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/app.js',
  '/sanad-v136-preview/index.html',
  '/sanad-v136-preview/styles.css',
  '/sanad-v136-preview/app.js',
  '/sanad-client-shell.html',
  '/client.html',
  '/admin.html',
  '/onboarding.html',
  '/manifest.webmanifest',
  '/manifest-client.json',
  '/manifest-owner.json',
  '/global-services-ui.js',
  '/sanad-audio-engine.js',
  '/sanad-calm-hub.js',
  '/sanad-chat-audio-fix.js',
  '/sanad-hotfix.js',
  '/sanad-hub-clean.js',
  '/sanad-privacy-copy.js',
  '/sanad-rtc-fix.js',
  '/sanad-runtime-fix.js',
  '/sanad-server-bridge.js',
  '/sanad-single-page-tabs.js',
  '/sanad-sync-api.js',
  '/sanad-tabs.css',
  '/sanad-tabs.js',
  '/sanad-ui-fixes.js'
];

const CORE_ASSET_SET = new Set(CORE_ASSETS);

const NETWORK_FIRST_PATHS = new Set([
  '/',
  '/index.html',
  '/app.js',
  '/styles.css',
  '/sanad-v136-preview/index.html',
  '/sanad-v136-preview/app.js',
  '/sanad-v136-preview/styles.css',
  '/sanad-client-shell.html',
  '/client.html',
  '/onboarding.html',
  '/sanad-hotfix.js',
  '/sanad-runtime-fix.js',
  '/sanad-rtc-fix.js',
  '/sanad-audio-engine.js',
  '/sanad-server-bridge.js',
  '/sanad-sync-api.js',
  '/sanad-ui-fixes.js'
]);

const BYPASS_PREFIXES = [
  '/api/',
  '/auth/',
  '/session/',
  '/vouchers/',
  '/subscriptions/',
  '/cloud/',
  '/health',
  '/uploads/',
  '/socket.io/',
  '/ws',
  '/rtc',
  '/webrtc',
  '/stream',
  '/live',
  '/rooms',
  '/messages/',
  '/calls/',
  '/call-rooms',
  '/contacts',
  '/stories',
  '/ai/',
  '/orders/',
  '/presence'
];

const MEDIA_EXT_RE = /\.(mp4|webm|m3u8|mpd|aac|ogg|opus|mp3|wav|m4a)(\?|$)/i;

/* حالة التبويبات والقفل والترحيل المنسقة عبر SW */
const TAB_REGISTRY = new Map(); // tabId -> { lastSeen, url, locked }
const SECURITY_STATE = {
  isLocked: false,
  lockMethod: 'pin', // 'pin' | 'face' | 'biometric'
  hasFaceEnrollment: false,
  faceAvatarUrl: '/sanad-icon.png',
  lastUnlockAt: 0,
  migrationStatus: 'idle', // 'idle' | 'exporting' | 'importing' | 'completed'
  lastOutboxSyncAt: 0
};

/* 1. أدوات الكاش والشبكة */
function isSanadCacheKey(key) {
  return typeof key === 'string' && key.startsWith('sanad-');
}

function shouldBypassRequest(url, request) {
  if (!url || url.origin !== self.location.origin) return true;
  if (url.pathname === '/sw.js') return true;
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
  const cacheControl = (response.headers.get('cache-control') || '').toLowerCase();
  if (cacheControl.includes('no-store') || cacheControl.includes('private')) return false;
  const contentLength = Number(response.headers.get('content-length') || 0);
  if (response.headers.has('content-length') && contentLength === 0) return false;
  return true;
}

function isHtmlResponse(response) {
  if (!response) return false;
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  return ct.includes('text/html');
}

async function trimRuntimeCache(maxEntries = MAX_RUNTIME_ENTRIES) {
  try {
    const cache = await caches.open(RUNTIME_CACHE_NAME);
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const excess = keys.length - maxEntries;
    await Promise.all(keys.slice(0, excess).map((req) => cache.delete(req)));
  } catch (_) {}
}

async function cachePutSafe(cacheName, requestOrUrl, response) {
  if (!isCacheableResponse(response)) return;
  try {
    const cache = await caches.open(cacheName);
    await cache.put(requestOrUrl, response.clone());
    if (cacheName === RUNTIME_CACHE_NAME) {
      await trimRuntimeCache();
    }
  } catch (_) {}
}

function fetchWithTimeout(request, timeoutMs = NAV_TIMEOUT_MS) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  const fetchPromise = controller
    ? fetch(request, { signal: controller.signal })
    : fetch(request);

  return fetchPromise.finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function matchAnyCache(requestOrUrl) {
  const pathnameFallback =
    typeof requestOrUrl === 'string'
      ? requestOrUrl
      : requestOrUrl && requestOrUrl.url
        ? new URL(requestOrUrl.url).pathname
        : null;

  return (
    (await caches.match(requestOrUrl, { cacheName: CORE_CACHE_NAME })) ||
    (await caches.match(requestOrUrl, { cacheName: RUNTIME_CACHE_NAME })) ||
    (await caches.match(requestOrUrl)) ||
    (pathnameFallback ? await caches.match(pathnameFallback, { cacheName: CORE_CACHE_NAME }) : null) ||
    (pathnameFallback ? await caches.match(pathnameFallback, { cacheName: RUNTIME_CACHE_NAME }) : null)
  );
}

function offlineFallbackHtml() {
  return new Response(
    '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>سند - وضع غير متصل</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b132b;color:#f0c978;font-family:system-ui,sans-serif;text-align:center;padding:24px}.box{max-width:420px;border:1px solid rgba(212,175,55,.35);border-radius:12px;padding:24px;background:#132043}button{margin-top:14px;padding:9px 18px;border-radius:8px;border:1px solid #d4af37;background:#7a1c24;color:#f0c978;cursor:pointer}</style></head><body><div class="box"><h2>سند غير متصل حاليا</h2><p style="color:#d8e0f0">تعذر الوصول إلى الخادم أو النسخة المخزنة مؤقتا.</p><button onclick="location.reload()">إعادة المحاولة</button></div></body></html>',
    {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8' }
    }
  );
}

async function broadcastToClients(message) {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  await Promise.all(
    clients.map((client) => {
      if (client.url && client.url.startsWith(self.location.origin) && 'postMessage' in client) {
        try {
          client.postMessage(message);
        } catch (_) {}
      }
      return null;
    })
  );
  return clients;
}

/* 2. إدارة التبويبات والقفل والترحيل */
function pruneStaleTabs(maxAgeMs = TAB_TTL_MS) {
  const now = Date.now();
  for (const [tabId, info] of TAB_REGISTRY.entries()) {
    if (now - (info.lastSeen || 0) > maxAgeMs) {
      TAB_REGISTRY.delete(tabId);
    }
  }
}

function getTabsSnapshot() {
  pruneStaleTabs();
  return Array.from(TAB_REGISTRY.entries()).map(([tabId, info]) => ({
    tabId,
    url: info.url || '/',
    locked: Boolean(info.locked),
    lastSeen: info.lastSeen || 0
  }));
}

function replyPort(event, payload) {
  if (event && event.ports && event.ports[0]) {
    try {
      event.ports[0].postMessage(payload);
    } catch (_) {}
  }
}

function buildStateSnapshot(cacheKeys = []) {
  return {
    version: CACHE_VERSION,
    coreCache: CORE_CACHE_NAME,
    runtimeCache: RUNTIME_CACHE_NAME,
    coreCount: CORE_ASSETS.length,
    cacheKeys,
    securityState: { ...SECURITY_STATE },
    tabs: getTabsSnapshot()
  };
}

/* 3. التثبيت والتفعيل وتنظيف النسخ القديمة */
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
      .then(async () => {
        const keys = (await caches.keys()).filter(isSanadCacheKey);
        await broadcastToClients({
          type: 'SANAD_SW_ACTIVATED',
          ...buildStateSnapshot(keys)
        });
      })
  );
});

/* 4. رسائل التحكم والمزامنة بين التبويبات والقفل والترحيل */
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;

  if (data === 'SKIP_WAITING' || (typeof data === 'object' && data.type === 'SKIP_WAITING')) {
    event.waitUntil(
      self.skipWaiting().then(() =>
        broadcastToClients({
          type: 'SANAD_SW_SKIPPED_WAITING',
          version: CACHE_VERSION
        })
      )
    );
    replyPort(event, { ok: true, version: CACHE_VERSION });
    return;
  }

  if (typeof data !== 'object') return;

  if (data.type === 'SANAD_PING' || data.type === 'SANAD_FORCE_HEALTH_PING') {
    replyPort(event, { ok: true, version: CACHE_VERSION, now: Date.now() });
    return;
  }

  if (data.type === 'SANAD_SYNC_ALL') {
    SECURITY_STATE.lastOutboxSyncAt = Date.now();
    event.waitUntil(
      broadcastToClients({
        type: 'SANAD_SYNC_OUTBOX',
        timestamp: SECURITY_STATE.lastOutboxSyncAt,
        tabs: getTabsSnapshot()
      })
    );
    replyPort(event, { ok: true, timestamp: SECURITY_STATE.lastOutboxSyncAt });
    return;
  }

  if (data.type === 'PRECACHE_URLS' && Array.isArray(data.urls)) {
    const safeUrls = data.urls
      .filter((u) => typeof u === 'string' && u.startsWith('/') && !u.startsWith('//'))
      .slice(0, 60);
    event.waitUntil(
      caches.open(RUNTIME_CACHE_NAME).then((cache) =>
        Promise.allSettled(
          safeUrls.map((u) =>
            fetch(u, { cache: 'no-store' })
              .then((res) => (isCacheableResponse(res) ? cache.put(u, res) : null))
              .catch(() => null)
          )
        )
      )
    );
    replyPort(event, { ok: true, count: safeUrls.length });
    return;
  }

  if (data.type === 'CLEAR_SANAD_CACHE') {
    event.waitUntil(
      caches
        .keys()
        .then((keys) =>
          Promise.all(keys.filter((key) => isSanadCacheKey(key)).map((key) => caches.delete(key)))
        )
        .then(() => {
          replyPort(event, { cleared: true, version: CACHE_VERSION });
        })
    );
    return;
  }

  if (data.type === 'GET_SW_VERSION' || data.type === 'SANAD_GET_STATE') {
    event.waitUntil(
      caches.keys().then((keys) => {
        replyPort(event, buildStateSnapshot(keys.filter(isSanadCacheKey)));
      })
    );
    return;
  }

  if (data.type === 'SANAD_TAB_REGISTER' || data.type === 'SANAD_TAB_SYNC') {
    const tabId = String(data.tabId || (event.source && event.source.id) || 'default-tab');
    TAB_REGISTRY.set(tabId, {
      url: String(data.url || '/'),
      locked: typeof data.locked === 'boolean' ? data.locked : SECURITY_STATE.isLocked,
      lastSeen: Date.now()
    });

    event.waitUntil(
      broadcastToClients({
        type: 'SANAD_TABS_UPDATED',
        sourceTabId: tabId,
        tabs: getTabsSnapshot(),
        patch: data.patch || null
      })
    );
    replyPort(event, { ok: true, tabs: getTabsSnapshot() });
    return;
  }

  if (data.type === 'SANAD_CLEAR_TAB_REGISTRY') {
    TAB_REGISTRY.clear();
    event.waitUntil(
      broadcastToClients({
        type: 'SANAD_TABS_UPDATED',
        sourceTabId: '',
        tabs: [],
        patch: null
      })
    );
    replyPort(event, { ok: true, tabs: [] });
    return;
  }

  if (data.type === 'SANAD_AUTH_STATE_SYNC') {
    SECURITY_STATE.isLocked = Boolean(data.isLocked);
    if (data.lockMethod === 'pin' || data.lockMethod === 'face' || data.lockMethod === 'biometric') {
      SECURITY_STATE.lockMethod = data.lockMethod;
    }
    if (typeof data.hasFaceEnrollment === 'boolean') {
      SECURITY_STATE.hasFaceEnrollment = data.hasFaceEnrollment;
    }
    if (typeof data.faceAvatarUrl === 'string' && data.faceAvatarUrl.trim().startsWith('/')) {
      SECURITY_STATE.faceAvatarUrl = data.faceAvatarUrl.trim();
    }
    if (!SECURITY_STATE.isLocked) {
      SECURITY_STATE.lastUnlockAt = Date.now();
    }

    event.waitUntil(
      broadcastToClients({
        type: 'SANAD_AUTH_STATE_CHANGED',
        securityState: { ...SECURITY_STATE }
      })
    );
    replyPort(event, { ok: true, securityState: { ...SECURITY_STATE } });
    return;
  }

  if (data.type === 'SANAD_FACE_UNLOCK_REQUESTED') {
    event.waitUntil(
      broadcastToClients({
        type: 'SANAD_TRIGGER_FACE_UNLOCK',
        requestedByTabId: data.tabId || '',
        method: data.method || 'face',
        timestamp: Date.now()
      })
    );
    replyPort(event, { ok: true, delegatedToClient: true });
    return;
  }

  if (data.type === 'SANAD_MIGRATION_STATUS') {
    const allowed = new Set(['idle', 'exporting', 'importing', 'completed']);
    if (allowed.has(data.status)) {
      SECURITY_STATE.migrationStatus = data.status;
    }
    event.waitUntil(
      broadcastToClients({
        type: 'SANAD_MIGRATION_UPDATED',
        migrationStatus: SECURITY_STATE.migrationStatus,
        deviceRole: data.deviceRole || 'unknown',
        progress: Number(data.progress || 0)
      })
    );
    replyPort(event, { ok: true, migrationStatus: SECURITY_STATE.migrationStatus });
    return;
  }

  if (data.type === 'SANAD_EXPORT_MIGRATION_MANIFEST') {
    event.waitUntil(
      caches.keys().then((keys) => {
        replyPort(event, {
          ok: true,
          schema: 'sanad-migration-v1',
          exportedAt: new Date().toISOString(),
          swVersion: CACHE_VERSION,
          cachesIncluded: keys.filter(isSanadCacheKey),
          securityMeta: {
            lockMethod: SECURITY_STATE.lockMethod,
            hasFaceEnrollment: SECURITY_STATE.hasFaceEnrollment
          },
          note: 'يتم تجميع البيانات المشفرة والملفات المحلية في العميل ثم نقلها عبر رمز أو ملف محمي بكلمة مرور.'
        });
      })
    );
  }
});

/* 5. اعتراض الطلبات */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (shouldBypassRequest(url, request)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetchWithTimeout(request, NAV_TIMEOUT_MS)
        .then((response) => {
          if (isCacheableResponse(response) && isHtmlResponse(response)) {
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
            (await matchAnyCache('/index.html')) ||
            (await matchAnyCache(request)) ||
            (await matchAnyCache('/sanad-v136-preview/index.html')) ||
            (await matchAnyCache('/sanad-client-shell.html')) ||
            (await matchAnyCache('/client.html'));
          return cachedPage || offlineFallbackHtml();
        })
    );
    return;
  }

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

  event.respondWith(
    matchAnyCache(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (isCacheableResponse(response)) {
            const targetCache = CORE_ASSET_SET.has(url.pathname)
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

/* 6. الإشعارات الفورية والرنين */
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch (_) {
    try {
      payload = { title: 'سند', body: event.data.text() };
    } catch (_) {
      payload = { title: 'سند', body: 'لديك اشعار جديد' };
    }
  }

  const peer = String(payload.peer || payload.from || '').trim();
  const kind = payload.kind || 'message';
  const isCall = kind === 'call';
  const callKind = payload.callKind === 'video' ? 'video' : 'audio';
  const hideDetailsWhenLocked = SECURITY_STATE.isLocked && !isCall;

  const options = {
    body: hideDetailsWhenLocked
      ? 'التطبيق مقفل - افتح سند بالرمز السري او مطابقة الوجه لعرض الرسالة'
      : payload.body || (isCall ? 'مكالمة واردة عبر سند - اضغط للرد' : 'لديك اشعار جديد'),
    icon: payload.icon || SECURITY_STATE.faceAvatarUrl || '/sanad-icon.png',
    badge: payload.badge || '/sanad-icon.png',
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
      kind,
      requiresUnlock: SECURITY_STATE.isLocked,
      lockMethod: SECURITY_STATE.lockMethod
    }
  };

  if (isCall) {
    options.requireInteraction = true;
    options.actions = [
      { action: 'accept-call', title: callKind === 'video' ? 'رد مرئي' : 'رد صوتي' },
      { action: 'reject-call', title: 'رفض' }
    ];
  }

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title || 'سند', options),
      broadcastToClients({
        type: 'SANAD_PUSH_RECEIVED',
        payload: options.data,
        title: payload.title || 'سند',
        body: options.body
      })
    ])
  );
});

/* 7. النقر على الإشعار */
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
    requiresUnlock: Boolean(notifData.requiresUnlock || SECURITY_STATE.isLocked),
    lockMethod: notifData.lockMethod || SECURITY_STATE.lockMethod,
    action,
    url: targetUrl
  };

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      const sameOriginClients = clients.filter((c) => c.url && c.url.startsWith(self.location.origin));

      if (sameOriginClients.length > 0) {
        const primary =
          sameOriginClients.find((c) => c.focused || c.visibilityState === 'visible') ||
          sameOriginClients[0];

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

/* 8. إغلاق الإشعار */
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

/* 9. تجدد اشتراك الإشعارات */
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      let resubscribedEndpoint = '';
      try {
        const oldSub = event.oldSubscription;
        if (oldSub && self.registration.pushManager) {
          const subOpts = oldSub.options && oldSub.options.applicationServerKey
            ? { userVisibleOnly: true, applicationServerKey: oldSub.options.applicationServerKey }
            : { userVisibleOnly: true };
          const newSub = await self.registration.pushManager.subscribe(subOpts);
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

/* 10. مزامنة خلفية للرسائل المؤجلة عند توفر الاتصال */
self.addEventListener('sync', (event) => {
  if (event.tag === 'sanad-outbox-sync') {
    SECURITY_STATE.lastOutboxSyncAt = Date.now();
    event.waitUntil(
      broadcastToClients({
        type: 'SANAD_SYNC_OUTBOX',
        timestamp: SECURITY_STATE.lastOutboxSyncAt
      })
    );
  }
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'sanad-presence-sync') {
    event.waitUntil(
      broadcastToClients({
        type: 'SANAD_SYNC_OUTBOX',
        timestamp: Date.now(),
        periodic: true
      })
    );
  }
});

self.addEventListener('unhandledrejection', (event) => {
  if (event && typeof event.preventDefault === 'function') {
    event.preventDefault();
  }
});
