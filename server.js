const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { PORT, PUBLIC_DIR } = require('./config/settings');
const { handleClientApi } = require('./routes/clientApi');
const { handleAdminApi } = require('./routes/adminApi');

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

function sendHtml(res, filePath) {
  try {
    const html = fs.readFileSync(filePath, 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  } catch (_) {
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, message: 'تعذر قراءة ملف الواجهة.' }));
  }
}

const server = http.createServer(async (req, res) => {
  const sendJson = createResponder(res);
  try {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    const method = req.method || 'GET';

    if (pathname === '/health' && method === 'GET') {
      return sendJson(200, {
        ok: true,
        service: 'SANAD-SYSTEM',
        version: '3.0.0',
        permanentActivation: true
      });
    }

    if ((pathname === '/' || pathname === '/client') && method === 'GET') {
      return sendHtml(res, path.join(PUBLIC_DIR, 'client.html'));
    }

    if (pathname === '/admin' && method === 'GET') {
      return sendHtml(res, path.join(PUBLIC_DIR, 'admin.html'));
    }

    const body = method === 'POST' || method === 'PUT' || method === 'PATCH' ? await readJsonBody(req) : {};

    const handledClient = await handleClientApi({
      req,
      pathname,
      method,
      query: parsedUrl.searchParams,
      body,
      sendJson
    });
    if (handledClient !== false) return;

    const handledAdmin = await handleAdminApi({
      req,
      pathname,
      method,
      body,
      sendJson
    });
    if (handledAdmin !== false) return;

    return sendJson(404, { ok: false, message: 'المسار غير موجود.' });
  } catch (err) {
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
