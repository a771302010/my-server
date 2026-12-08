'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, '..', 'studio-web');
const WORKSPACE_DIR = path.join(__dirname, '..', 'workspace');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

ensureDir(WORKSPACE_DIR);

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end(JSON.stringify(payload, null, 2));
}

function serveStaticFile(filePath, res) {
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime });
    res.end(content);
  });
}

function readBody(req, maxBytes = 1048576) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(reqUrl.pathname);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    });
    res.end();
    return;
  }

  if (pathname === '/api/health' || pathname === '/health') {
    sendJson(res, 200, {
      ok: true,
      service: 'SANAD Unified Studio',
      version: '28.0.0',
      author: 'Dr. Eng. Abdullah Assedo',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString()
    });
    return;
  }

  if (pathname === '/api/status') {
    const files = fs.existsSync(WORKSPACE_DIR) ? fs.readdirSync(WORKSPACE_DIR) : [];
    sendJson(res, 200, {
      ok: true,
      workspaceFilesCount: files.length,
      hasGithubTokenConfigured: Boolean(process.env.GITHUB_TOKEN),
      hasRenderHookConfigured: Boolean(process.env.RENDER_DEPLOY_HOOK_URL),
      timestamp: new Date().toISOString()
    });
    return;
  }

  if (pathname === '/api/workspace/save' && req.method === 'POST') {
    try {
      const raw = await readBody(req);
      const body = JSON.parse(raw || '{}');
      const relPath = String(body.path || '').replace(/^\/+/, '').replace(/\.\./g, '');
      if (!relPath) {
        sendJson(res, 400, { ok: false, error: 'Missing file path' });
        return;
      }
      const fullPath = path.join(WORKSPACE_DIR, relPath);
      ensureDir(path.dirname(fullPath));
      fs.writeFileSync(fullPath, String(body.content || ''), 'utf8');
      sendJson(res, 200, { ok: true, savedPath: relPath });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  const targetRel = pathname === '/' ? 'studio-v28-index.html' : pathname.replace(/^\/+/, '');
  const safePath = path.normalize(targetRel).replace(/^(\.\.[/\])+/, '');
  const fullFilePath = path.join(PUBLIC_DIR, safePath);

  if (!fullFilePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  if (fs.existsSync(fullFilePath) && fs.statSync(fullFilePath).isFile()) {
    serveStaticFile(fullFilePath, res);
    return;
  }

  const indexFallback = path.join(PUBLIC_DIR, 'studio-v28-index.html');
  if (fs.existsSync(indexFallback)) {
    serveStaticFile(indexFallback, res);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('SANAD Unified Studio ready');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[SANAD Unified Studio v28.0.0] Running on port ${PORT}`);
});
