'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { PORT, PUBLIC_DIR } = require('./config/settings');
const { handleClientApi } = require('./routes/clientApi');
const { handleAdminApi } = require('./routes/adminApi');

function loadSafeSessionHelper() {
  const candidates = [
    './services/safeSessionHelper',
    '../services/safeSessionHelper',
    path.join(process.cwd(), 'services', 'safeSessionHelper.js')
  ];

  for (const modPath of candidates) {
    try {
      const loaded = require(modPath);
      if (loaded && typeof loaded.resolveSession === 'function') {
        return loaded;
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
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8'
};

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk.toString('utf8');
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (_) {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function createResponder(res) {
  return function sendJson(statusCode, payload) {
    res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(payload));
  };
}

function sendHtml(res, filePath, isHead = false) {
  try {
    const html = fs.readFileSync(filePath, 'utf8');
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache'
    });
    res.end(isHead ? undefined : html);
  } catch (_) {
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, message: 'تعذر قراءة ملف الواجهة.' }));
  }
}

function safeDecodePath(pathname) {
  try {
    return decodeURIComponent(pathname).replace(/^\/+/, '');
  } catch (_) {
    return '';
  }
}

function tryServeStaticAsset(res, pathname, isHead = false) {
  if (!PUBLIC_DIR) return false;

  const cleanRelPath = safeDecodePath(pathname);
  if (!cleanRelPath) return false;

  const rootResolved = path.resolve(PUBLIC_DIR);
  const fileResolved = path.resolve(rootResolved, cleanRelPath);

  if (fileResolved !== rootResolved && !fileResolved.startsWith(rootResolved + path.sep)) {
    return false;
  }

  try {
    const stat = fs.statSync(fileResolved);
    if (!stat.isFile()) return false;

    const ext = path.extname(fileResolved).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = isHead ? undefined : fs.readFileSync(fileResolved);

    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
    });
    res.end(content);
    return true;
  } catch (_) {
    return false;
  }
}

const server = http.createServer(async (req, res) => {
  const sendJson = createResponder(res);
  try {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    const method = (req.method || 'GET').toUpperCase();
    const isHead = method === 'HEAD';

    if (pathname === '/health' && method === 'GET') {
      return sendJson(200, {
        ok: true,
        service: 'SANAD-SYSTEM',
        version: '3.0.0',
        permanentActivation: true,
        sessionHelperReady: typeof safeSessionHelper.resolveSession === 'function'
      });
    }

    if ((pathname === '/' || pathname === '/client') && (method === 'GET' || isHead)) {
      return sendHtml(res, path.join(PUBLIC_DIR, 'client.html'), isHead);
    }

    if (pathname === '/admin' && (method === 'GET' || isHead)) {
      return sendHtml(res, path.join(PUBLIC_DIR, 'admin.html'), isHead);
    }

    if (method === 'GET' || isHead) {
      const served = tryServeStaticAsset(res, pathname, isHead);
      if (served) return;
    }

    const body =
      method === 'POST' || method === 'PUT' || method === 'PATCH'
        ? await readJsonBody(req)
        : {};

    const handledClient = await handleClientApi({
      req,
      pathname,
      method,
      query: parsedUrl.searchParams,
      body,
      sendJson,
      safeSessionHelper
    });
    if (handledClient !== false) return;

    const handledAdmin = await handleAdminApi({
      req,
      pathname,
      method,
      query: parsedUrl.searchParams,
      body,
      sendJson,
      safeSessionHelper
    });
    if (handledAdmin !== false) return;

    return sendJson(404, { ok: false, message: 'المسار غير موجود.' });
  } catch (err) {
    if (err && err.message === 'PAYLOAD_TOO_LARGE') {
      return sendJson(413, { ok: false, message: 'حجم البيانات المرسلة يتجاوز الحد المسموح.' });
    }
    if (err && err.message === 'INVALID_JSON') {
      return sendJson(400, { ok: false, message: 'صيغة JSON غير صالحة.' });
    }
    console.error('[SANAD-SERVER] Request error:', err && err.message ? err.message : err);
    return sendJson(500, { ok: false, message: 'حدث خطأ داخلي في السيرفر.' });
  }
});

process.on('uncaughtException', (err) => {
  console.error('[SANAD-SERVER] Uncaught Exception:', err && err.stack ? err.stack : err);
});

process.on('unhandledRejection', (reason) => {
  console.error('[SANAD-SERVER] Unhandled Rejection:', reason);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[SANAD-SERVER] v3.0.0 running on port ${PORT} (Client: / | Admin: /admin)`);
});
