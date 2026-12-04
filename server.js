'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { WebSocketServer } = require('ws');
const { PORT, PUBLIC_DIR } = require('./config/settings');
const { handleClientApi } = require('./routes/clientApi');
const { handleAdminApi } = require('./routes/adminApi');

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function loadOptionalRouteHandler(relPath, exportName) {
  try {
    const loaded = require(relPath);
    if (loaded && typeof loaded[exportName] === 'function') {
      return loaded[exportName];
    }
  } catch (err) {
    if (!err || err.code !== 'MODULE_NOT_FOUND') {
      throw err;
    }
  }
  return async () => false;
}

function loadOptionalRadioPatch() {
  const candidates = [
    './sanad-radio-server-patch',
    './routes/sanad-radio-server-patch',
    './services/sanad-radio-server-patch',
    '../sanad-radio-server-patch'
  ];

  for (const modPath of candidates) {
    try {
      const loaded = require(modPath);
      if (loaded && typeof loaded.attachSanadRadioToHttpHandler === 'function') {
        return loaded;
      }
    } catch (err) {
      if (!err || err.code !== 'MODULE_NOT_FOUND') {
        throw err;
      }
    }
  }

  return null;
}

function loadOptionalAddonsRouter() {
  const candidates = [
    './addons/sanadAddonsRouter',
    './routes/sanadAddonsRouter',
    './sanadAddonsRouter'
  ];

  for (const modPath of candidates) {
    try {
      const loaded = require(modPath);
      if (loaded && typeof loaded.handleSanadAddonsRequest === 'function') {
        return loaded.handleSanadAddonsRequest;
      }
    } catch (err) {
      if (!err || err.code !== 'MODULE_NOT_FOUND') {
        throw err;
      }
    }
  }

  return null;
}

const handleGroupsApi = loadOptionalRouteHandler('./routes/groupsApi', 'handleGroupsApi');
const handleVoiceCallsApi = loadOptionalRouteHandler('./routes/voiceCallsApi', 'handleVoiceCallsApi');
const handleGlobalServicesApi = loadOptionalRouteHandler(
  './routes/globalServicesApi',
  'handleGlobalServicesApi'
);
const handleSyncApi = loadOptionalRouteHandler('./routes/syncApi', 'handleSyncApi');
const handleAddonsRequest = loadOptionalAddonsRouter();
const radioPatch = loadOptionalRadioPatch();

const APP_VERSION = '3.2.1';
const MAX_JSON_BYTES = 8 * 1024 * 1024;
const SHUTDOWN_TIMEOUT_MS = 8000;
const REQUEST_TIMEOUT_MS = 30000;
const WS_HEARTBEAT_MS = 25000;
const MAX_WS_MESSAGE_BYTES = 256 * 1024;
const PROJECT_ROOT = process.cwd();
const RESOLVED_PUBLIC_DIR = path.resolve(PUBLIC_DIR || path.join(PROJECT_ROOT, 'public'));

const BLOCKED_TOP_LEVEL_DIRS = new Set([
  'data',
  'config',
  'routes',
  'services',
  'server-src',
  'node_modules',
  '.git'
]);

const BLOCKED_ROOT_FILES = new Set([
  '.env',
  '.env.local',
  '.env.production',
  'package.json',
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'server.js',
  'settings.js',
  'clientApi.js',
  'adminApi.js',
  'groupsApi.js',
  'voiceCallsApi.js',
  'globalServicesApi.js',
  'syncApi.js',
  'sanadAddonsRouter.js',
  'sanad-radio-routes.js',
  'sanad-radio-server-patch.js',
  'safeSessionHelper.js',
  'sanad-chat-hub.js',
  'store.json',
  'state.json'
]);

const BLOCKED_EXTENSIONS = new Set([
  '.env',
  '.db',
  '.sqlite',
  '.sqlite3',
  '.log',
  '.bak',
  '.sh',
  '.bat',
  '.cmd',
  '.ps1',
  '.zip'
]);

function loadSafeSessionHelper() {
  const candidates = [
    './services/safeSessionHelper',
    './server-src/safeSessionHelper',
    '../services/safeSessionHelper',
    '../server-src/safeSessionHelper',
    path.join(PROJECT_ROOT, 'services', 'safeSessionHelper.js'),
    path.join(PROJECT_ROOT, 'server-src', 'safeSessionHelper.js')
  ];

  for (const modPath of candidates) {
    try {
      const loaded = require(modPath);
      if (loaded && typeof loaded.resolveSession === 'function') {
        return loaded;
      }
      if (loaded && typeof loaded.createSafeFindSession === 'function') {
        const findFn = loaded.createSafeFindSession(null);
        return {
          ...loaded,
          resolveSession: async (query = {}) => findFn(query)
        };
      }
    } catch (err) {
      if (!err || err.code !== 'MODULE_NOT_FOUND') {
        throw err;
      }
    }
  }

  return {
    resolveSession: async () => null
  };
}

const safeSessionHelper = loadSafeSessionHelper();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.m3u': 'audio/x-mpegurl; charset=utf-8',
  '.m3u8': 'application/vnd.apple.mpegurl; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8'
};

function setCommonHeaders(res, extraHeaders = {}) {
  if (!res || res.headersSent || res.writableEnded) return;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  Object.entries(extraHeaders).forEach(([k, v]) => {
    if (v !== undefined) res.setHeader(k, v);
  });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const cleanup = () => {
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('error', onError);
      req.removeListener('aborted', onAborted);
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const succeed = (val) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(val);
    };

    const onData = (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_JSON_BYTES) {
        try {
          req.destroy();
        } catch (_) {}
        return fail(new Error('PAYLOAD_TOO_LARGE'));
      }
      chunks.push(chunk);
    };

    const onEnd = () => {
      if (settled) return;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return succeed({});
      try {
        succeed(JSON.parse(raw));
      } catch (_) {
        fail(new Error('INVALID_JSON'));
      }
    };

    const onError = (err) => fail(err);
    const onAborted = () => fail(new Error('REQUEST_ABORTED'));

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
  });
}

function createResponder(res) {
  return function sendJson(statusCode, payload) {
    if (!res || res.headersSent || res.writableEnded) return;
    setCommonHeaders(res, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.statusCode = statusCode;
    res.end(JSON.stringify(payload));
  };
}

function sendHtml(res, filePath, isHead = false) {
  if (!res || res.headersSent || res.writableEnded) return;
  try {
    const html = fs.readFileSync(filePath, 'utf8');
    setCommonHeaders(res, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache'
    });
    res.statusCode = 200;
    res.end(isHead ? undefined : html);
  } catch (_) {
    createResponder(res)(500, { ok: false, message: 'تعذر قراءة ملف الواجهة.' });
  }
}

function resolvePrimaryClientHtml() {
  const candidates = [
    path.join(RESOLVED_PUBLIC_DIR, 'client.html'),
    path.join(RESOLVED_PUBLIC_DIR, 'index.html'),
    path.join(PROJECT_ROOT, 'client.html'),
    path.join(PROJECT_ROOT, 'index.html')
  ];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch (_) {}
  }

  return path.join(RESOLVED_PUBLIC_DIR, 'client.html');
}

function resolveAdminHtml() {
  const candidates = [
    path.join(RESOLVED_PUBLIC_DIR, 'admin.html'),
    path.join(PROJECT_ROOT, 'admin.html')
  ];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch (_) {}
  }

  return path.join(RESOLVED_PUBLIC_DIR, 'admin.html');
}

function safeDecodePath(pathname) {
  try {
    return decodeURIComponent(pathname).replace(/^\/+/, '');
  } catch (_) {
    return '';
  }
}

function hasHiddenOrBlockedSegment(relPath) {
  const parts = relPath.split(/[\\/]+/).filter(Boolean);
  if (!parts.length) return true;
  if (parts.some((seg) => seg.startsWith('.'))) return true;
  if (BLOCKED_TOP_LEVEL_DIRS.has(parts[0])) return true;
  return false;
}

function isPathInsideRoot(candidatePath, rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedCandidate = path.resolve(candidatePath);
  if (
    resolvedCandidate !== resolvedRoot &&
    !resolvedCandidate.startsWith(resolvedRoot + path.sep)
  ) {
    return false;
  }
  try {
    const realRoot = fs.realpathSync(resolvedRoot);
    const realCandidate = fs.realpathSync(resolvedCandidate);
    return realCandidate === realRoot || realCandidate.startsWith(realRoot + path.sep);
  } catch (_) {
    return false;
  }
}

function findSafeFileInRoots(cleanRelPath, roots) {
  const ext = path.extname(cleanRelPath).toLowerCase();
  if (BLOCKED_EXTENSIONS.has(ext)) return null;

  for (const rootDir of roots) {
    if (!rootDir) continue;
    const rootResolved = path.resolve(rootDir);
    const fileResolved = path.resolve(rootResolved, cleanRelPath);

    if (!isPathInsideRoot(fileResolved, rootResolved)) {
      continue;
    }

    const isProjectRoot = rootResolved === path.resolve(PROJECT_ROOT);
    const isTopLevelFile = !cleanRelPath.includes('/') && !cleanRelPath.includes('\\');
    if (isProjectRoot && isTopLevelFile && BLOCKED_ROOT_FILES.has(cleanRelPath)) {
      continue;
    }

    try {
      const stat = fs.statSync(fileResolved);
      if (stat.isFile()) {
        return { filePath: fileResolved, size: stat.size };
      }
    } catch (_) {}
  }
  return null;
}

function getAssetCacheControl(cleanRelPath, ext) {
  if (
    ext === '.html' ||
    ext === '.js' ||
    ext === '.mjs' ||
    ext === '.css' ||
    ext === '.m3u' ||
    ext === '.m3u8' ||
    cleanRelPath === 'sw.js' ||
    cleanRelPath === 'manifest.json' ||
    cleanRelPath === 'manifest-client.json' ||
    cleanRelPath === 'manifest-owner.json' ||
    cleanRelPath === 'admin-manifest.webmanifest'
  ) {
    return 'no-cache';
  }
  return 'public, max-age=120';
}

function tryServeStaticAsset(res, pathname, isHead = false) {
  if (!res || res.headersSent || res.writableEnded) return false;
  const cleanRelPath = safeDecodePath(pathname);
  if (!cleanRelPath || hasHiddenOrBlockedSegment(cleanRelPath)) return false;

  const found = findSafeFileInRoots(cleanRelPath, [RESOLVED_PUBLIC_DIR, PROJECT_ROOT]);
  if (!found) return false;

  try {
    const ext = path.extname(found.filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const cacheControl = getAssetCacheControl(cleanRelPath, ext);

    if (isHead) {
      setCommonHeaders(res, {
        'Content-Type': contentType,
        'Content-Length': String(found.size),
        'Cache-Control': cacheControl
      });
      res.statusCode = 200;
      res.end();
      return true;
    }

    if (found.size > 1024 * 1024) {
      setCommonHeaders(res, {
        'Content-Type': contentType,
        'Content-Length': String(found.size),
        'Cache-Control': cacheControl
      });
      res.statusCode = 200;
      const stream = fs.createReadStream(found.filePath);
      stream.on('error', () => {
        if (!res.headersSent && !res.writableEnded) {
          res.statusCode = 500;
          res.end();
        }
      });
      stream.pipe(res);
      return true;
    }

    const content = fs.readFileSync(found.filePath);
    setCommonHeaders(res, {
      'Content-Type': contentType,
      'Content-Length': String(content.length),
      'Cache-Control': cacheControl
    });
    res.statusCode = 200;
    res.end(content);
    return true;
  } catch (_) {
    return false;
  }
}

const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_MESSAGE_BYTES });

const server = http.createServer(async (req, res) => {
  const sendJson = createResponder(res);
  req.setTimeout(REQUEST_TIMEOUT_MS);

  try {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    const method = (req.method || 'GET').toUpperCase();
    const isHead = method === 'HEAD';

    if (method === 'OPTIONS' && pathname.startsWith('/api/')) {
      setCommonHeaders(res, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-admin-secret, x-session-token',
        Vary: 'Origin'
      });
      res.statusCode = 204;
      return res.end();
    }

    if ((pathname === '/health' || pathname === '/healthz') && (method === 'GET' || isHead)) {
      const payload = {
        ok: true,
        service: 'SANAD-SYSTEM',
        version: APP_VERSION,
        permanentActivation: true,
        primaryEntry: path.basename(resolvePrimaryClientHtml()),
        publicDirExists: fs.existsSync(RESOLVED_PUBLIC_DIR),
        uptimeSec: Math.floor(process.uptime()),
        wsClients: wss.clients.size,
        sessionHelperReady: typeof safeSessionHelper.resolveSession === 'function',
        radioPatchReady: Boolean(
          radioPatch && typeof radioPatch.attachSanadRadioToHttpHandler === 'function'
        )
      };
      if (isHead) {
        setCommonHeaders(res, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        });
        res.statusCode = 200;
        return res.end();
      }
      return sendJson(200, payload);
    }

    if (pathname === '/api/protocol/capabilities' && (method === 'GET' || isHead)) {
      const capabilitiesPayload = {
        ok: true,
        version: APP_VERSION,
        modules: {
          clientApi: typeof handleClientApi === 'function',
          groupsApi: typeof handleGroupsApi === 'function',
          voiceCallsApi: typeof handleVoiceCallsApi === 'function',
          globalServicesApi: typeof handleGlobalServicesApi === 'function',
          syncApi: typeof handleSyncApi === 'function',
          adminApi: typeof handleAdminApi === 'function',
          addonsRouter: typeof handleAddonsRequest === 'function',
          radioPatch: Boolean(
            radioPatch && typeof radioPatch.attachSanadRadioToHttpHandler === 'function'
          ),
          sessionHelper: typeof safeSessionHelper.resolveSession === 'function'
        }
      };
      if (isHead) {
        setCommonHeaders(res, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        });
        res.statusCode = 200;
        return res.end();
      }
      return sendJson(200, capabilitiesPayload);
    }

    if ((pathname === '/' || pathname === '/client') && (method === 'GET' || isHead)) {
      return sendHtml(res, resolvePrimaryClientHtml(), isHead);
    }

    if ((pathname === '/admin' || pathname === '/owner') && (method === 'GET' || isHead)) {
      return sendHtml(res, resolveAdminHtml(), isHead);
    }

    if (typeof handleAddonsRequest === 'function') {
      const handledAddon = await handleAddonsRequest(req, res, pathname);
      if (handledAddon || res.headersSent || res.writableEnded) return;
    }

    if ((method === 'GET' || isHead) && tryServeStaticAsset(res, pathname, isHead)) {
      return;
    }

    if (
      radioPatch &&
      typeof radioPatch.attachSanadRadioToHttpHandler === 'function' &&
      (pathname === '/api/radio' || pathname.startsWith('/api/radio/'))
    ) {
      const handledRadio = await radioPatch.attachSanadRadioToHttpHandler(req, res, pathname);
      if (handledRadio || res.headersSent || res.writableEnded) return;
    }

    if (pathname === '/api/sync' || pathname.startsWith('/api/sync/')) {
      const handledSync = await handleSyncApi(req, res);
      if (handledSync || res.headersSent || res.writableEnded) return;
    }

    const body =
      method === 'POST' || method === 'PUT' || method === 'PATCH'
        ? await readJsonBody(req)
        : {};

    const handledGlobalServices = await handleGlobalServicesApi({
      req,
      pathname,
      method,
      query: parsedUrl.searchParams,
      body,
      sendJson,
      safeSessionHelper
    });
    if (handledGlobalServices !== false || res.headersSent || res.writableEnded) return;

    const handledClient = await handleClientApi({
      req,
      pathname,
      method,
      query: parsedUrl.searchParams,
      body,
      sendJson,
      safeSessionHelper
    });
    if (handledClient !== false || res.headersSent || res.writableEnded) return;

    const handledGroups = await handleGroupsApi({
      req,
      pathname,
      method,
      query: parsedUrl.searchParams,
      body,
      sendJson,
      safeSessionHelper
    });
    if (handledGroups !== false || res.headersSent || res.writableEnded) return;

    const handledVoiceCalls = await handleVoiceCallsApi({
      req,
      pathname,
      method,
      query: parsedUrl.searchParams,
      body,
      sendJson,
      safeSessionHelper
    });
    if (handledVoiceCalls !== false || res.headersSent || res.writableEnded) return;

    const handledAdmin = await handleAdminApi({
      req,
      pathname,
      method,
      query: parsedUrl.searchParams,
      body,
      sendJson,
      safeSessionHelper
    });
    if (handledAdmin !== false || res.headersSent || res.writableEnded) return;

    return sendJson(404, { ok: false, message: 'المسار غير موجود.' });
  } catch (err) {
    if (err && err.message === 'PAYLOAD_TOO_LARGE') {
      return sendJson(413, { ok: false, message: 'حجم البيانات المرسلة يتجاوز الحد المسموح.' });
    }
    if (err && err.message === 'INVALID_JSON') {
      return sendJson(400, { ok: false, message: 'صيغة JSON غير صالحة.' });
    }
    if (err && err.message === 'REQUEST_ABORTED') {
      if (!res.headersSent && !res.writableEnded) {
        res.statusCode = 499;
        res.end();
      }
      return;
    }
    console.error('[SANAD-SERVER] Request error:', err && err.message ? err.message : err);
    return sendJson(500, { ok: false, message: 'حدث خطأ داخلي في السيرفر.' });
  }
});

server.on('upgrade', (req, socket, head) => {
  try {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (parsedUrl.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  } catch (_) {
    socket.destroy();
  }
});

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.sanadAuth = null;

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    try {
      const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw || '');
      if (!text || Buffer.byteLength(text, 'utf8') > MAX_WS_MESSAGE_BYTES) return;
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;

      if (parsed.type === 'ping') {
        if (ws.readyState === 1) {
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
        return;
      }

      if (parsed.type === 'auth') {
        const uid = toAsciiDigits(parsed.userId || '').trim().slice(0, 64);
        const uname = String(parsed.name || uid).trim().slice(0, 120);
        if (uid) {
          ws.sanadAuth = { userId: uid, name: uname };
        }
      }

      if (!parsed.type && !parsed.kind) return;

      const outgoing =
        !parsed.from && ws.sanadAuth && ws.sanadAuth.userId
          ? { ...parsed, from: ws.sanadAuth.userId }
          : parsed;

      const broadcastPayload = JSON.stringify(outgoing);
      if (Buffer.byteLength(broadcastPayload, 'utf8') > MAX_WS_MESSAGE_BYTES) return;

      wss.clients.forEach((client) => {
        if (client !== ws && client.readyState === 1) {
          try {
            client.send(broadcastPayload);
          } catch (_) {}
        }
      });
    } catch (_) {}
  });
});

const wsHeartbeatTimer = setInterval(() => {
  wss.clients.forEach((client) => {
    if (client.isAlive === false) {
      try {
        client.terminate();
      } catch (_) {}
      return;
    }
    client.isAlive = false;
    try {
      client.ping();
    } catch (_) {}
  });
}, WS_HEARTBEAT_MS);

if (typeof wsHeartbeatTimer.unref === 'function') {
  wsHeartbeatTimer.unref();
}

let isShuttingDown = false;
function shutdownGracefully(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  clearInterval(wsHeartbeatTimer);
  console.log(`[SANAD-SERVER] Received ${signal}, closing server...`);

  const timer = setTimeout(() => {
    wss.clients.forEach((client) => {
      try {
        client.terminate();
      } catch (_) {}
    });
    process.exit(0);
  }, SHUTDOWN_TIMEOUT_MS);
  if (typeof timer.unref === 'function') timer.unref();

  wss.clients.forEach((client) => {
    try {
      client.close(1001, 'Server shutting down');
    } catch (_) {}
  });

  server.close(() => {
    clearTimeout(timer);
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdownGracefully('SIGTERM'));
process.on('SIGINT', () => shutdownGracefully('SIGINT'));

process.on('uncaughtException', (err) => {
  console.error('[SANAD-SERVER] Uncaught Exception:', err && err.stack ? err.stack : err);
});

process.on('unhandledRejection', (reason) => {
  console.error('[SANAD-SERVER] Unhandled Rejection:', reason);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(
    `[SANAD-SERVER] v${APP_VERSION} running on port ${PORT} (Primary: ${path.basename(resolvePrimaryClientHtml())})`
  );
});