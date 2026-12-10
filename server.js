'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;

function resolveRepoRoot() {
  const parentRoot = path.resolve(__dirname, '..');
  const hasGuardInParent = fs.existsSync(path.join(parentRoot, 'sanad-guard', 'guard-core.js'));
  const hasStudioInParent = fs.existsSync(path.join(parentRoot, 'studio-web'));
  const hasWorkspaceInParent = fs.existsSync(path.join(parentRoot, 'workspace'));
  if (hasGuardInParent || hasStudioInParent || hasWorkspaceInParent) {
    return parentRoot;
  }
  return __dirname;
}

const ROOT_DIR = resolveRepoRoot();
const PUBLIC_DIR = path.join(ROOT_DIR, 'studio-web');
const CLIENT_DIR = path.join(ROOT_DIR, 'client-web');
const WORKSPACE_DIR = path.join(ROOT_DIR, 'workspace');
const BACKUPS_DIR = path.join(ROOT_DIR, 'sanad-backups');
const STUDIO_STATE_FILE = path.join(WORKSPACE_DIR, 'sanad-studio-state.json');
const MAX_BACKUPS_TO_KEEP = 25;

const guardPathCandidates = [
  path.join(ROOT_DIR, 'sanad-guard', 'guard-core.js'),
  path.join(__dirname, 'sanad-guard', 'guard-core.js'),
  path.join(path.resolve(__dirname, '..'), 'sanad-guard', 'guard-core.js')
];
const resolvedGuardPath = guardPathCandidates.find((p) => fs.existsSync(p));
const { createGuardCore } = require(resolvedGuardPath || guardPathCandidates[0]);

const sanadGuard = createGuardCore({
  baseDir: ROOT_DIR,
  adminPin: process.env.SANAD_ADMIN_PIN || 'SANAD-ADMIN-0088',
  studioStatePath: STUDIO_STATE_FILE
});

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
ensureDir(BACKUPS_DIR);

function createAutoBackup(tagName, dataObjOrText, ext = '.json') {
  try {
    ensureDir(BACKUPS_DIR);
    const safeTag = String(tagName || 'snapshot').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = path.join(BACKUPS_DIR, `${stamp}_${safeTag}${ext}`);
    const payload = typeof dataObjOrText === 'string'
      ? dataObjOrText
      : JSON.stringify(dataObjOrText, null, 2);

    fs.writeFileSync(backupFile, payload, 'utf8');

    const allFiles = fs.readdirSync(BACKUPS_DIR)
      .filter((f) => !f.startsWith('.'))
      .sort();
    if (allFiles.length > MAX_BACKUPS_TO_KEEP) {
      const toRemove = allFiles.slice(0, allFiles.length - MAX_BACKUPS_TO_KEEP);
      for (const oldFile of toRemove) {
        try {
          fs.unlinkSync(path.join(BACKUPS_DIR, oldFile));
        } catch (_) {}
      }
    }
    return backupFile;
  } catch (err) {
    console.warn('Auto backup warning:', err && err.message ? err.message : err);
    return null;
  }
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Sanad-Admin-Pin, X-Sanad-Admin-Token'
  });
  res.end(JSON.stringify(payload, null, 2));
}

function sendHtml(res, statusCode, htmlStr) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(htmlStr);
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

function buildAdminHtml() {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>شاشة الإدارة المعزولة - منظومة سند</title>
</head>
<body style="font-family:sans-serif;background:#0e161c;color:#e6eff2;margin:0;padding:16px;">
  <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;background:#17242d;padding:14px;border-radius:12px;">
    <div>
      <strong>شاشة الإدارة المعزولة</strong> — معاينة العملاء وإدارة الصلاحيات دون المساس بالعملاء المباشرين
    </div>
    <div style="display:flex;gap:8px;">
      <a href="/studio" style="background:#237a69;color:#fff;padding:8px 12px;border-radius:8px;text-decoration:none;">الاستوديو</a>
      <a href="/preview/client" target="_blank" rel="noopener" style="background:#1d5b69;color:#fff;padding:8px 12px;border-radius:8px;text-decoration:none;">معاينة شاشة العملاء</a>
      <a href="/client" target="_blank" rel="noopener" style="background:#293c49;color:#fff;padding:8px 12px;border-radius:8px;text-decoration:none;">شاشة العملاء الحية</a>
    </div>
  </div>
  <div style="margin-top:16px;background:#17242d;padding:12px;border-radius:12px;">
    <div style="margin-bottom:8px;font-size:14px;color:#8fd8c7;">معاينة شاشة العملاء في إطار اختبار معزول (Sandbox Preview):</div>
    <iframe src="/preview/client" style="width:100%;height:560px;border:1px solid #2b404e;border-radius:10px;background:#111b22;"></iframe>
  </div>
</body>
</html>`;
}

function buildClientPreviewHtml(isLiveClient = false) {
  const liveClientFile = path.join(CLIENT_DIR, 'index.html');
  if (fs.existsSync(liveClientFile)) {
    return fs.readFileSync(liveClientFile, 'utf8');
  }
  const badgeText = isLiveClient
    ? 'شاشة العملاء • تشغيل مستمر معزول عن تجارب الاستوديو والإدارة'
    : 'وضع معاينة شاشة العملاء (قبل الترحيل النهائي)';
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${badgeText}</title>
</head>
<body style="font-family:sans-serif;background:#111b22;color:#e6eff2;margin:0;padding:20px;">
  <div style="background:#17242d;border:1px solid #253845;padding:16px;border-radius:12px;">
    <h2 style="margin:0 0 8px 0;color:#7ad7be;">${badgeText}</h2>
    <p style="margin:0;color:#9eb3be;line-height:1.7;">
      هذه الواجهة معزولة عن تعديلات الاستوديو والريسيفرات والإدارة؛ لا تتوقف أثناء التطوير أو التجربة، ولا يتم ترحيل أي تحديث إليها إلا بعد الفحص والمراجعة.
    </p>
  </div>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(reqUrl.pathname);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Sanad-Admin-Pin, X-Sanad-Admin-Token'
    });
    res.end();
    return;
  }

  const secCheck = sanadGuard.checkRequestSecurity(req, pathname);
  if (!secCheck.ok) {
    sendJson(res, secCheck.status, {
      ok: false,
      error: secCheck.reason
    });
    return;
  }

  if (pathname === '/api/health' || pathname === '/health') {
    const backupFiles = fs.existsSync(BACKUPS_DIR) ? fs.readdirSync(BACKUPS_DIR) : [];
    sendJson(res, 200, {
      ok: true,
      service: 'SANAD Unified Studio & Guarded Server',
      version: '28.1.0',
      author: 'Dr. Eng. Abdullah Assedo',
      guardLoaded: Boolean(sanadGuard),
      backupsCount: backupFiles.length,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString()
    });
    return;
  }

  if (pathname === '/api/status') {
    const files = fs.existsSync(WORKSPACE_DIR) ? fs.readdirSync(WORKSPACE_DIR) : [];
    const backupFiles = fs.existsSync(BACKUPS_DIR) ? fs.readdirSync(BACKUPS_DIR) : [];
    sendJson(res, 200, {
      ok: true,
      workspaceFilesCount: files.length,
      backupsCount: backupFiles.length,
      studioState: sanadGuard.getStudioState(),
      hasGithubTokenConfigured: Boolean(process.env.GITHUB_TOKEN),
      hasRenderHookConfigured: Boolean(process.env.RENDER_DEPLOY_HOOK_URL),
      timestamp: new Date().toISOString()
    });
    return;
  }

  if (pathname === '/api/admin/login' && req.method === 'POST') {
    try {
      const raw = await readBody(req);
      const payloadCheck = sanadGuard.inspectPayloadSafety(raw);
      if (!payloadCheck.safe) {
        sendJson(res, 400, { ok: false, error: payloadCheck.reason });
        return;
      }
      const body = JSON.parse(raw || '{}');
      const session = sanadGuard.createSession(body.adminPin, body.role || 'admin', secCheck.clientKey);
      if (!session) {
        sendJson(res, 403, { ok: false, error: 'رمز الصلاحية غير صحيح أو تم الحظر المؤقت' });
        return;
      }
      sendJson(res, 200, { ok: true, token: session.token, role: session.role, expiresAt: session.expiresAt });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
    return;
  }

  if (pathname === '/api/studio/state' && req.method === 'GET') {
    sendJson(res, 200, { ok: true, state: sanadGuard.getStudioState() });
    return;
  }

  if (pathname === '/api/studio/state' && req.method === 'POST') {
    try {
      const raw = await readBody(req);
      const payloadCheck = sanadGuard.inspectPayloadSafety(raw);
      if (!payloadCheck.safe) {
        sendJson(res, 400, { ok: false, error: payloadCheck.reason });
        return;
      }
      const body = JSON.parse(raw || '{}');
      const auth = sanadGuard.authorize(req, body, ['admin', 'studio']);
      if (!auth.ok) {
        sendJson(res, auth.status, { ok: false, error: 'صلاحية الاستوديو أو الإدارة مطلوبة' });
        return;
      }
      const nextState = sanadGuard.updateStudioState({
        liveMode: body.liveMode,
        activeStationId: body.activeStationId,
        activeTrackIndex: body.activeTrackIndex,
        notes: body.notes
      });
      createAutoBackup('studio-state', nextState, '.json');
      sendJson(res, 200, { ok: true, state: nextState });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  if (pathname === '/api/workspace/save' && req.method === 'POST') {
    try {
      const raw = await readBody(req);
      const payloadCheck = sanadGuard.inspectPayloadSafety(raw);
      if (!payloadCheck.safe) {
        sendJson(res, 400, { ok: false, error: payloadCheck.reason });
        return;
      }
      const body = JSON.parse(raw || '{}');
      const auth = sanadGuard.authorize(req, body, ['admin', 'studio']);
      if (!auth.ok) {
        sendJson(res, auth.status, { ok: false, error: 'غير مصرح بحفظ ملفات مساحة العمل للعملاء' });
        return;
      }
      const relPath = String(body.path || '').replace(/^\/+/, '').replace(/\.\./g, '');
      if (!relPath) {
        sendJson(res, 400, { ok: false, error: 'Missing file path' });
        return;
      }
      const fullPath = path.join(WORKSPACE_DIR, relPath);
      ensureDir(path.dirname(fullPath));
      const contentStr = String(body.content || '');
      fs.writeFileSync(fullPath, contentStr, 'utf8');
      createAutoBackup(`ws-${path.basename(relPath)}`, contentStr, '.txt');
      sendJson(res, 200, { ok: true, savedPath: relPath });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  if (pathname === '/api/security/status' && req.method === 'GET') {
    const auth = sanadGuard.authorize(req, null, ['admin']);
    if (!auth.ok) {
      sendJson(res, auth.status, { ok: false, error: 'صلاحية الإدارة مطلوبة لعرض حالة الحماية' });
      return;
    }
    sendJson(res, 200, {
      ok: true,
      security: sanadGuard.getSecuritySummary(),
      timestamp: new Date().toISOString()
    });
    return;
  }

  if (pathname === '/api/security/sync-feed' && req.method === 'POST') {
    try {
      const raw = await readBody(req);
      const payloadCheck = sanadGuard.inspectPayloadSafety(raw);
      if (!payloadCheck.safe) {
        sendJson(res, 400, { ok: false, error: payloadCheck.reason });
        return;
      }
      const body = JSON.parse(raw || '{}');
      const auth = sanadGuard.authorize(req, body, ['admin']);
      if (!auth.ok) {
        sendJson(res, auth.status, { ok: false, error: 'صلاحية الإدارة مطلوبة لتحديث مؤشرات الحماية' });
        return;
      }

      createAutoBackup('threat-feed-before-sync', sanadGuard.getSecuritySummary(), '.json');

      const patterns = Array.isArray(body.patterns) ? body.patterns : [];
      const blockedIps = Array.isArray(body.blockedIps) ? body.blockedIps : [];
      const synced = sanadGuard.syncThreatDefinitions(patterns, blockedIps);

      if (body.note) {
        sanadGuard.recordAiGuardAlert('security-sync', String(body.note), {
          addedPatterns: patterns.length,
          addedIps: blockedIps.length
        });
      }

      createAutoBackup('threat-feed-after-sync', synced, '.json');

      sendJson(res, 200, {
        ok: true,
        synced,
        security: sanadGuard.getSecuritySummary()
      });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  if (pathname === '/client') {
    sendHtml(res, 200, buildClientPreviewHtml(true));
    return;
  }

  if (pathname === '/preview/client') {
    sendHtml(res, 200, buildClientPreviewHtml(false));
    return;
  }

  if (pathname === '/admin') {
    const auth = sanadGuard.authorize(req, null, ['admin']);
    if (!auth.ok && reqUrl.searchParams.get('preview') !== '1') {
      sendHtml(res, 403, '<h3 style="font-family:sans-serif;direction:rtl;">مقيد بصلاحية الإدارة المعتمدة</h3>');
      return;
    }
    sendHtml(res, 200, buildAdminHtml());
    return;
  }

  if (pathname === '/studio') {
    const studioIndex = path.join(PUBLIC_DIR, 'studio-v28-index.html');
    if (fs.existsSync(studioIndex)) {
      serveStaticFile(studioIndex, res);
      return;
    }
  }

  const targetRel = pathname === '/' ? 'studio-v28-index.html' : pathname.replace(/^\/+/, '');
  const safePath = path.normalize(targetRel).replace(/^(\.\.[\/\\])+/, '');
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
  console.log(`[SANAD Unified Studio v28.1.0] Running on port ${PORT}`);
});
