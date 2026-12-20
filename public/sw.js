'use strict';

const CACHE_VERSION = 'v26.1.0';
const CACHE_NAME = `sanad-ai-${CACHE_VERSION}-bg`;
const FONT_CACHE_NAME = `sanad-fonts-${CACHE_VERSION}`;
const NETWORK_TIMEOUT_MS = 4500;

const RTL_LANG_RE = /^(ar|fa|ur|he|ps|sd|ug|yi)(-|$)/i;

const CORE_ASSETS = Array.from(new Set([
  './',
  './index.html',
  './onboarding.html',
  './client.html',
  './admin.html',
  './sanad-studio.html',
  './manifest.webmanifest',
  './manifest.json',
  './manifest-client.json',
  './manifest-owner.json',
  './icon.svg',
  './icons/sanad-icon.svg',
  './icons/icon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './sanad-sync-api.js',
  './sanad-server-bridge.js',
  './sanad-radio-playlist.js',
  './sanad-sync.js',
  './sanad-audio-media.js',
  './sanad-hotfix.js',
  './global-services-ui.js'
]));

const MEDIA_OR_STREAM_EXT_RE = /\.(mp3|m4a|mp4|aac|ogg|wav|webm|m3u|m3u8|ts)$/i;
const MANIFEST_OR_ICON_RE = /(manifest[^/]*\.json|manifest\.webmanifest|icon\.svg|icons\/.+\.(svg|png))$/i;
const STATIC_ASSET_EXT_RE = /\.(js|css|svg|png|jpg|jpeg|webp|gif|ico|json|webmanifest)$/i;

let lastAnnouncedVersion = '';
let preferredDir = 'rtl';

function normalizeTextDir(dir, lang = '') {
  const d = String(dir || '').trim().toLowerCase();
  if (d === 'ltr' || d === 'rtl') return d;
  const l = String(lang || '').trim();
  if (l) return RTL_LANG_RE.test(l) ? 'rtl' : 'ltr';
  return 'rtl';
}

function resolveDirection(payload = {}) {
  if (payload && (payload.dir === 'rtl' || payload.dir === 'ltr')) {
    return payload.dir;
  }
  if (payload && payload.lang) {
    return normalizeTextDir('', payload.lang);
  }
  return preferredDir || 'rtl';
}

function sanitizeNotificationUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return './';
  const trimmed = rawUrl.trim();
  if (!trimmed) return './';
  if (trimmed.startsWith('./') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }
  return './';
}

function resolvePeerFromPayload(payload = {}) {
  const raw = payload.peer || payload.threadId || payload.from || '';
  return String(raw || '').trim();
}

function fetchWithTimeout(request, timeoutMs = NETWORK_TIMEOUT_MS) {
  if (typeof AbortController === 'undefined') {
    return fetch(request);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    try {
      controller.abort();
    } catch (_) {}
  }, timeoutMs);

  const target = typeof request === 'string' ? request : request.url;
  const isNav = typeof request !== 'string' && request.mode === 'navigate';
  const fetchInit =
    typeof request === 'string'
      ? { cache: 'no-store', signal: controller.signal }
      : {
          method: request.method || 'GET',
          headers: request.headers,
          mode: isNav ? 'same-origin' : request.mode,
          credentials: request.credentials || 'same-origin',
          cache: isNav ? 'no-cache' : 'default',
          redirect: request.redirect || 'follow',
          signal: controller.signal
        };

  return fetch(target, fetchInit).finally(() => {
    clearTimeout(timer);
  });
}

function isCacheableResponse(res) {
  if (!res || res.status !== 200) return false;
  if (res.type !== 'basic' && res.type !== 'default') return false;
  const contentType = String(res.headers.get('content-type') || '').trim();
  return Boolean(contentType);
}

async function cachePutSafe(requestOrUrl, res, cacheName = CACHE_NAME) {
  if (!isCacheableResponse(res)) return;
  try {
    const cache = await caches.open(cacheName);
    await cache.put(requestOrUrl, res.clone());
  } catch (_) {}
}

async function precacheCoreAssets(cache) {
  await Promise.all(
    CORE_ASSETS.map(async (asset) => {
      try {
        const res = await fetchWithTimeout(asset, NETWORK_TIMEOUT_MS);
        if (isCacheableResponse(res)) {
          await cache.put(asset, res);
        }
      } catch (_) {}
    })
  );
}

async function cleanupOldCaches() {
  const keepSet = new Set([CACHE_NAME, FONT_CACHE_NAME]);
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((key) => !keepSet.has(key))
      .map((key) => caches.delete(key))
  );
}

async function notifyClients(payload) {
  try {
    const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientList) {
      if (client && typeof client.postMessage === 'function') {
        client.postMessage(Object.assign({ ts: Date.now(), dir: preferredDir }, payload));
      }
    }
  } catch (_) {}
}

async function notifyUpdateOnce() {
  const marker = `${CACHE_VERSION}:${CACHE_NAME}`;
  if (lastAnnouncedVersion === marker) return;
  lastAnnouncedVersion = marker;
  await notifyClients({
    type: 'SANAD_SW_UPDATED',
    version: CACHE_VERSION,
    cacheName: CACHE_NAME,
    dir: preferredDir,
    preserveClientData: true,
    fontStack: 'Cairo, IBM Plex Sans Arabic, Noto Sans Arabic'
  });
}

function buildNotificationOptions(payload = {}) {
  const isCall = payload.kind === 'call';
  const isSilent = Boolean(payload.silent);
  const callKindLabel = payload.callKind === 'video' ? 'مكالمة فيديو' : 'مكالمة صوتية';
  const senderLabel = payload.fromName || payload.from || 'منظومة سند';
  const peer = resolvePeerFromPayload(payload);
  const dir = resolveDirection(payload);
  const lang = String(payload.lang || (dir === 'rtl' ? 'ar' : 'en'));

  const title = String(
    payload.title ||
      (isCall ? `${callKindLabel} — ${senderLabel}` : `سَنَد · ${senderLabel}`)
  );

  const body = String(
    payload.body ||
      (isCall
        ? payload.ring
          ? 'رنين وارد... افتح التطبيق للرد'
          : `${callKindLabel} من ${senderLabel}`
        : 'وصلك تحديث جديد في منظومة سند')
  );

  const defaultUrl = peer
    ? `./?peer=${encodeURIComponent(peer)}`
    : './';

  const options = {
    body,
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    dir,
    lang,
    tag: String(
      payload.tag ||
        (isCall ? `sanad-call-${payload.from || peer || 'peer'}` : `sanad-msg-${peer || 'general'}`)
    ),
    renotify: !isSilent,
    silent: isSilent,
    timestamp: Number(payload.ts) || Date.now(),
    requireInteraction: Boolean(isCall && (payload.ring || payload.requireInteraction !== false)),
    vibrate: isSilent
      ? undefined
      : isCall
        ? [450, 160, 450, 160, 600]
        : [220, 90, 220],
    data: {
      url: sanitizeNotificationUrl(payload.url || defaultUrl),
      kind: payload.kind || 'message',
      callKind: payload.callKind || '',
      callId: payload.callId || '',
      from: payload.from || '',
      peer,
      threadId: payload.threadId || peer,
      dir,
      lang
    }
  };

  if (isCall && payload.ring) {
    options.actions = [
      { action: 'accept', title: 'قبول / رد' },
      { action: 'reject', title: 'رفض' }
    ];
  }

  return options;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => precacheCoreAssets(cache))
      .catch(() => null)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    cleanupOldCaches()
      .then(() => self.clients.claim())
      .then(() => notifyUpdateOnce())
  );
});

self.addEventListener('message', (event) => {
  const data = event && event.data;
  const type = data && data.type;

  if (type === 'SET_DIR' || type === 'SANAD_SET_DIR') {
    preferredDir = normalizeTextDir(data.dir, data.lang);
    event.waitUntil(notifyClients({ type: 'SANAD_DIR_SYNC', dir: preferredDir }));
    return;
  }

  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (type === 'CHECK_FOR_UPDATE') {
    event.waitUntil(self.registration.update().catch(() => null));
    return;
  }

  if (type === 'GET_CACHE_INFO' && event.ports && event.ports[0]) {
    event.ports[0].postMessage({
      ok: true,
      version: CACHE_VERSION,
      cacheName: CACHE_NAME,
      fontCacheName: FONT_CACHE_NAME,
      dir: preferredDir,
      preserveClientData: true,
      assetsCount: CORE_ASSETS.length
    });
    return;
  }

  if (type === 'CLEAR_OLD_CACHES') {
    event.waitUntil(cleanupOldCaches());
    return;
  }

  if (type === 'SANAD_PUSH_NOTIFICATION' && (data.title || data.body || data.from || data.peer)) {
    event.waitUntil(
      self.registration
        .showNotification(
          String(data.title || data.fromName || data.from || 'منظومة سند'),
          buildNotificationOptions(data)
        )
        .catch(() => null)
    );
  }
});

self.addEventListener('sync', (event) => {
  if (event && event.tag === 'sanad-flush-queue') {
    event.waitUntil(notifyClients({ type: 'SANAD_FLUSH_QUEUE' }));
  }
});

async function matchCachedAsset(req, url) {
  return (
    (await caches.match(req)) ||
    (await caches.match(req, { ignoreSearch: true })) ||
    (await caches.match(url.pathname))
  );
}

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

function offlineFallbackResponse(isNavigation) {
  const dir = preferredDir === 'ltr' ? 'ltr' : 'rtl';
  const lang = dir === 'rtl' ? 'ar' : 'en';

  if (isNavigation) {
    return new Response(
      `<!doctype html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>منظومة سند • وضع عدم الاتصال</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f141a;color:#ece7df;font-family:"Cairo","IBM Plex Sans Arabic","Noto Sans Arabic",system-ui,-apple-system,"SF Pro Arabic",sans-serif;padding:20px;text-align:center;-webkit-font-smoothing:antialiased}.box{max-width:420px;background:#161d26;border:1px solid rgba(214,174,122,.28);border-radius:18px;padding:24px}.back-row{display:flex;justify-content:flex-start;margin-bottom:12px}.back-btn{width:40px;height:40px;border-radius:50%;border:1px solid rgba(214,174,122,.35);background:#f7f5f0;color:#111;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}.back-btn svg{width:18px;height:18px;stroke:currentColor;stroke-width:2.6;fill:none;transform:${dir === 'rtl' ? 'none' : 'scaleX(-1)'}}h1{margin:0 0 10px;font-size:19px;font-weight:800;color:#d6ae7a}p{margin:0 0 16px;font-size:14.5px;color:#98a4b3;line-height:1.75}.reload{padding:10px 18px;border-radius:12px;border:0;background:linear-gradient(145deg,#e5c69b,#b68349);color:#16130e;font-family:inherit;font-weight:800;cursor:pointer}</style></head><body><div class="box"><div class="back-row"><button class="back-btn" aria-label="رجوع" onclick="history.length>1?history.back():location.replace('./')"><svg viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 6l6 6-6 6"/></svg></button></div><h1>منظومة سند</h1><p>أنت حالياً في وضع عدم الاتصال بالشبكة، والبيانات المحفوظة على جهازك محفوظة ولم تتأثر. تحقق من الاتصال أو أعد المحاولة.</p><button class="reload" onclick="location.reload()">إعادة المحاولة</button></div></body></html>`,
      {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      }
    );
  }

  return new Response('Offline / غير متصل بالشبكة', {
    status: 503,
    statusText: 'Service Unavailable',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  });
}

function isFontRequest(url) {
  return (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com' ||
    /\.(woff2?|ttf|otf)(\?|$)/i.test(url.pathname)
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

  if (isFontRequest(url)) {
    event.respondWith(
      caches.match(req, { cacheName: FONT_CACHE_NAME }).then((cached) => {
        const net = fetch(req)
          .then((res) => {
            if (res && res.status === 200) {
              caches.open(FONT_CACHE_NAME).then((c) => c.put(req, res.clone())).catch(() => {});
            }
            return res;
          })
          .catch(() => null);
        return cached || net || offlineFallbackResponse(false);
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/uploads/') ||
    url.pathname.startsWith('/radio/') ||
    url.pathname.startsWith('/ws') ||
    url.pathname === '/health' ||
    url.pathname === '/healthz'
  ) {
    return;
  }

  if (req.headers.get('range') || MEDIA_OR_STREAM_EXT_RE.test(url.pathname)) {
    return;
  }

  const isNavigation = req.mode === 'navigate';
  const isManifestOrIcon = MANIFEST_OR_ICON_RE.test(url.pathname);
  const isStaticAsset = STATIC_ASSET_EXT_RE.test(url.pathname);

  if (isManifestOrIcon || isStaticAsset) {
    event.respondWith(
      matchCachedAsset(req, url).then((cached) => {
        const networkRefresh = fetchWithTimeout(req, NETWORK_TIMEOUT_MS)
          .then((res) => {
            cachePutSafe(req, res, CACHE_NAME);
            return res;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkRefresh);
          return cached;
        }

        return networkRefresh.then((res) => res || offlineFallbackResponse(false));
      })
    );
    return;
  }

  event.respondWith(
    fetchWithTimeout(req, NETWORK_TIMEOUT_MS)
      .then((res) => {
        cachePutSafe(req, res, CACHE_NAME);
        return res;
      })
      .catch(async () => {
        const cached = await matchCachedAsset(req, url);
        if (cached) return cached;

        if (isNavigation) {
          const fallbackPage = await matchFallbackPage(url.pathname);
          if (fallbackPage) return fallbackPage;
        }

        return offlineFallbackResponse(isNavigation);
      })
  );
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'منظومة سند',
    body: 'وصلك تحديث جديد في منظومة سند',
    url: './',
    dir: preferredDir
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = Object.assign({}, payload, parsed);
      }
    }
  } catch (_) {
    try {
      const txt = event.data && typeof event.data.text === 'function' ? event.data.text() : '';
      if (txt) payload.body = txt;
    } catch (_) {}
  }

  event.waitUntil(
    self.registration.showNotification(
      String(payload.title || payload.fromName || payload.from || 'منظومة سند'),
      buildNotificationOptions(payload)
    )
  );
});

self.addEventListener('notificationclick', (event) => {
  const action = event.action || '';
  const notifData = (event.notification && event.notification.data) || {};
  event.notification.close();

  const peer = resolvePeerFromPayload(notifData);
  const dir = resolveDirection(notifData);
  const safeUrl = sanitizeNotificationUrl(
    notifData.url || (peer ? `./?peer=${encodeURIComponent(peer)}` : './')
  );

  event.waitUntil(
    (async () => {
      if (notifData.kind === 'call' && (action === 'accept' || action === 'reject')) {
        await notifyClients({
          type: 'SANAD_CALL_ACTION',
          action,
          callId: notifData.callId || '',
          from: notifData.from || '',
          peer,
          callKind: notifData.callKind || 'audio',
          dir
        });
      } else if (peer) {
        await notifyClients({
          type: 'OPEN_PEER',
          peer,
          dir
        });
      }

      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clientList) {
        if (!client) continue;
        if ('focus' in client) {
          await client.focus().catch(() => null);
          const currentUrl = String(client.url || '');
          const targetPathname = new URL(safeUrl, self.location.origin).pathname;
          const alreadyOnPage = currentUrl.includes(targetPathname);
          if (!alreadyOnPage && 'navigate' in client && typeof client.navigate === 'function') {
            return client.navigate(safeUrl).catch(() => client);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(safeUrl);
      }
      return null;
    })()
  );
});
