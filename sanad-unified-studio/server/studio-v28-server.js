'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = Number(process.env.PORT) || 3000;
const STUDIO_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(STUDIO_ROOT, '..');
const WEB_DIR = path.join(STUDIO_ROOT, 'studio-web');
const ICONS_DIR = path.join(STUDIO_ROOT, 'studio-icons');
const WORKSPACE_DIR = path.join(STUDIO_ROOT, 'workspace-data');
const BACKUPS_DIR = path.join(STUDIO_ROOT, 'workspace-backups');
const LOGS_FILE = path.join(STUDIO_ROOT, 'workspace-activity.json');

[WORKSPACE_DIR, BACKUPS_DIR].forEach((dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.m3u8': 'application/vnd.apple.mpegurl'
};

function readActivityLogs() {
  try {
    if (!fs.existsSync(LOGS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(LOGS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function appendActivityLog(entry) {
  try {
    const logs = readActivityLogs();
    logs.unshift({
      id: `srv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      ...entry
    });
    fs.writeFileSync(LOGS_FILE, JSON.stringify(logs.slice(0, 200), null, 2), 'utf8');
  } catch (_) {}
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end(JSON.stringify(payload));
}

function safeResolvePath(baseDir, relPath) {
  const clean = String(relPath || '').replace(/^\/+/, '').replace(/\\/g, '/');
  const resolved = path.resolve(baseDir, clean);
  if (!resolved.startsWith(baseDir + path.sep) && resolved !== baseDir) {
    return null;
  }
  return resolved;
}

function parseJsonBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function serveFile(res, filePath) {
  if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return false;
  }
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

function resolveOriginalSanadPublicDir() {
  const publicDir = path.join(REPO_ROOT, 'public');
  if (fs.existsSync(publicDir) && fs.statSync(publicDir).isDirectory()) {
    return publicDir;
  }
  return REPO_ROOT;
}

async function handleProbe(req, res, parsedUrl) {
  let targetUrl = parsedUrl.searchParams.get('url') || '';
  if (req.method === 'POST') {
    const body = await parseJsonBody(req, 1024 * 1024);
    targetUrl = body.url || targetUrl;
  }
  if (!targetUrl) return sendJson(res, 400, { ok: false, error: 'Missing target url' });

  let u;
  try {
    u = new URL(targetUrl);
  } catch (_) {
    return sendJson(res, 400, { ok: false, error: 'Invalid URL format' });
  }
  if (!['http:', 'https:'].includes(u.protocol)) {
    return sendJson(res, 400, { ok: false, error: 'Only HTTP/HTTPS URLs are allowed' });
  }

  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(u.toString(), {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal
    });
    clearTimeout(timeout);
    const latencyMs = Date.now() - started;
    const textPreview = (await response.text()).slice(0, 400);
    appendActivityLog({ type: 'probe', target: u.toString(), status: response.status, latencyMs });
    return sendJson(res, 200, {
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      latencyMs,
      url: u.toString(),
      preview: textPreview
    });
  } catch (err) {
    clearTimeout(timeout);
    const latencyMs = Date.now() - started;
    appendActivityLog({ type: 'probe_error', target: u.toString(), latencyMs, error: err.message });
    return sendJson(res, 200, {
      ok: false,
      status: 0,
      latencyMs,
      url: u.toString(),
      error: err.message || 'Probe failed'
    });
  }
}

async function handleWorkspaceSave(req, res) {
  const body = await parseJsonBody(req);
  const relPath = String(body.path || '').trim();
  const isBase64 = Boolean(body.isBase64);
  const content = body.content;

  if (!relPath || typeof content !== 'string') {
    return sendJson(res, 400, { ok: false, error: 'Invalid path or content' });
  }

  const targetFile = safeResolvePath(WORKSPACE_DIR, relPath);
  if (!targetFile) return sendJson(res, 403, { ok: false, error: 'Forbidden path' });

  const targetDir = path.dirname(targetFile);
  if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });

  let backupPath = null;
  if (fs.existsSync(targetFile)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeName = relPath.replace(/[\\/]/g, '__');
    backupPath = path.join(BACKUPS_DIR, `${stamp}__${safeName}`);
    fs.copyFileSync(targetFile, backupPath);
  }

  const dataBuffer = isBase64
    ? Buffer.from(content.replace(/^data:[^;]+;base64,/, ''), 'base64')
    : Buffer.from(content, 'utf8');

  fs.writeFileSync(targetFile, dataBuffer);
  appendActivityLog({ type: 'workspace_save', path: relPath, bytes: dataBuffer.length, backedUp: Boolean(backupPath) });

  const cleanRel = relPath.replace(/^\/+/, '');
  return sendJson(res, 200, {
    ok: true,
    path: cleanRel,
    publicAppUrl: `/apps/${cleanRel}`,
    bytes: dataBuffer.length,
    backedUp: Boolean(backupPath)
  });
}

async function handleRenderDeploy(req, res) {
  const body = await parseJsonBody(req, 64 * 1024);
  const hookUrl = String(body.deployHook || process.env.RENDER_DEPLOY_HOOK || '').trim();
  if (!hookUrl) return sendJson(res, 400, { ok: false, error: 'Deploy Hook URL is not configured' });

  let parsedHook;
  try {
    parsedHook = new URL(hookUrl);
  } catch (_) {
    return sendJson(res, 400, { ok: false, error: 'Invalid Deploy Hook URL' });
  }

  try {
    const resp = await fetch(parsedHook.toString(), { method: 'POST' });
    const txt = (await resp.text()).slice(0, 300);
    appendActivityLog({ type: 'render_deploy', status: resp.status, ok: resp.ok });
    return sendJson(res, 200, { ok: resp.ok, status: resp.status, response: txt });
  } catch (err) {
    appendActivityLog({ type: 'render_deploy_error', error: err.message });
    return sendJson(res, 200, { ok: false, error: err.message || 'Failed to trigger deploy hook' });
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    });
    return res.end();
  }

  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;
  const sanadPublicDir = resolveOriginalSanadPublicDir();

  try {
    if (pathname === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        service: 'SANAD Platform (/) + Isolated Studio (/studio) + Admin (/admin)',
        uptimeSec: Math.round(process.uptime()),
        timestamp: new Date().toISOString()
      });
    }
    if (pathname === '/api/probe') return await handleProbe(req, res, parsedUrl);
    if (pathname === '/api/workspace/save' && req.method === 'POST') return await handleWorkspaceSave(req, res);
    if (pathname === '/api/workspace/logs' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, logs: readActivityLogs() });
    }
    if (pathname === '/api/render/deploy' && req.method === 'POST') return await handleRenderDeploy(req, res);

    if (pathname === '/admin' || pathname === '/admin/') {
      const adminInStudio = safeResolvePath(WEB_DIR, 'admin.html');
      const adminInPublic = safeResolvePath(sanadPublicDir, 'admin.html');
      if (serveFile(res, adminInStudio) || serveFile(res, adminInPublic)) return;
      res.writeHead(302, { Location: '/studio' });
      return res.end();
    }

    if (pathname === '/studio' || pathname === '/studio/' || pathname === '/studio-v28-index.html') {
      const studioIdx = path.join(WEB_DIR, 'studio-v28-index.html');
      if (serveFile(res, studioIdx)) return;
    }
    if (pathname === '/studio/studio-v28-manifest.json' || pathname === '/studio-v28-manifest.json') {
      const manifest = path.join(WEB_DIR, 'studio-v28-manifest.json');
      if (serveFile(res, manifest)) return;
    }
    if (pathname.startsWith('/studio/studio-icons/') || pathname.startsWith('/studio-icons/')) {
      const iconRel = pathname.replace(/^\/studio\/studio-icons\//, '').replace(/^\/studio-icons\//, '');
      const iconPath = safeResolvePath(ICONS_DIR, iconRel);
      if (serveFile(res, iconPath)) return;
    }
    if (pathname.startsWith('/studio/')) {
      const studioAssetRel = pathname.replace(/^\/studio\//, '');
      const studioAsset = safeResolvePath(WEB_DIR, studioAssetRel);
      if (serveFile(res, studioAsset)) return;
    }

    if (pathname.startsWith('/apps/')) {
      const appRel = pathname.replace(/^\/apps\//, '');
      const appFile = safeResolvePath(WORKSPACE_DIR, appRel);
      if (serveFile(res, appFile)) return;
    }

    if (pathname === '/') {
      const mainIndex = path.join(sanadPublicDir, 'index.html');
      if (serveFile(res, mainIndex)) return;
    }
    const sanadAsset = safeResolvePath(sanadPublicDir, pathname);
    if (serveFile(res, sanadAsset)) return;

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err.message || 'Internal Server Error' });
  }
});

server.listen(PORT, () => {
  console.log(`[SANAD Platform on / | Studio on /studio | Admin on /admin] Port ${PORT}`);
});
