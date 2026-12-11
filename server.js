'use strict';
const http = require('http');
onst fs = require('fs');

conconst path = require('path');
cst PORT = Number(process.env.PORT) || 3000;

function resolveRepoRoot() {
  const parentRoot = path.resolve(__dirname,
 '..');
  const hasGuardInParent = fs.existsSync(path.join(parentRoot, 'sanad-guard', 'guard-core.js'));
ath.join(parentRoot, 'sanad  const hasStudioInParent =
    fs.existsSync(path.join(parentRoot, 'studio-web')) ||
    fs.existsSync(
p-unified-studio'));
  const hasWorkspaceInParent = fs.existsSync(path.join(parentRoot, 'workspace'));

  if (hasGuardInParent || hasStudioInParent || hasWorkspaceInParent) {
'client-web');
const S    return parentRoot;
  }
  return __dirname;
}

const ROOT_DIR = resolveRepoRoot();
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const CLIENT_DIR = path.join(ROOT_DIR,
 TUDIO_UNIFIED_DIR = path.join(ROOT_DIR, 'sanad-unified-studio');
const WORKSPACE_DIR = path.join(ROOT_DIR, 'workspace');
const STUDIO_SNAPSHOTS_DIR = path.join(WORKSPACE_DIR, 'studio-snapshots');
const BACKUPS_DIR = path.join(ROOT_DIR, 'sanad-backups');
-01.mp3',
  'sanad-quran-makkah':
    process.env.SANAD_QURAN_MAKKAH_URL || 'hconst STUDIO_STATE_FILE = path.join(WORKSPACE_DIR, 'sanad-studio-state.json');
const MAX_BACKUPS_TO_KEEP = 30;

const RADIO_STREAMS = {
  'sanad-main-wave':
    process.env.SANAD_RADIO_MAIN_URL ||
    process.env.SANAD_LOCAL_RADIO_URL ||
    '/radio/trac
kttps://stream.radiojar.com/0tpy1h0kxtzuv',
  'sanad-quran-cairo':
    process.env.SANAD_QURAN_CAIRO_URL || 'https://n01.radiojar.com/8s5u5tpdtwzuv'
};

function findModuleFile(relParts) {
  const candidates = [
    path.join(ROOT_DIR, ...relParts),
    path.join(__dirname, ...relParts),
    path.join(path.resolve(__dirname, '..'), ...relParts)
th =  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

const resolvedGuardPath = findModuleFile(['sanad-guard', 'guard-core.js']);
if (!resolvedGuardPath) {
  throw new Error('تعذر العثور على sanad-guard/guard-core.js');
}
const { createGuardCore } = require(resolvedGuardPath);

let runSanadSelfTestFn = null;
const resolvedSelfTestP
a findModuleFile(['sanad-guard', 'self-test.js']);
if (resolvedSelfTestPath) {
  try {
    ({ runSanadSelfTest: runSanadSelfTestFn } = require(resolvedSelfTestPath));
  } catch (_) {}
}

let buildRepoAuditReportFn = null;
const resolvedRepoAuditPath = findModuleFile(['sanad-guard', 'repo-audit.js']);
if (resolvedRepoAuditPath) {
  try {
    ({ buildRepoAuditReport: buildRepoAuditReportFn } = require(resolvedRepoAuditPath));
E_FILE
});

cons  } catch (_) {}
}

let handleSanadRadioApiFn = null;
const resolvedRadioRoutesPath = findModuleFile(['sanad-radio-routes.js']);
if (resolvedRadioRoutesPath) {
  try {
    ({ handleSanadRadioApi: handleSanadRadioApiFn } = require(resolvedRadioRoutesPath));
  } catch (_) {}
}

const sanadGuard = createGuardCore({
  baseDir: ROOT_DIR,
  adminPin: process.env.SANAD_ADMIN_PIN || 'SANAD-ADMIN-0088',
  studioStatePath: STUDIO_STA
Tt MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
.l};

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

ensureDir(WORKSPACE_DIR);
ensureDir(STUDIO_SNAPSHOTS_DIR);
ensureDir(BACKUPS_DIR);
ensureDir(PUBLIC_DIR);

function pruneOldFiles(dirPath, keepCount) {
  try {
    const files = fs
      .readdirSync(dirPath)
      .filter((f) => !f.startsWith('.'))
      .sort();
    if (files.length > keepCount) {
      const toRemove = files.slice(0, file
sength - keepCount);
      for (const oldFile of toRemove) {
        try {
          fs.unlinkSync(path.join(dirPath, oldFile));
        } catch (_) {}
      }
    }
  } catch (_) {}
}

function createAutoBackup(tagName, dataObjOrText, ext = '.json') {
  try {
    ensureDir(BACKUPS_DIR);
    ensureDir(STUDIO_SNAPSHOTS_DIR);
    const safeTag = String(tagName || 'snapshot').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
TS_DIR, MAX_BACKUPS_TO_KEEP);
    return backupFi    const fileName = `${stamp}_${safeTag}${ext}`;
    const backupFile = path.join(BACKUPS_DIR, fileName);
    const studioCopyFile = path.join(STUDIO_SNAPSHOTS_DIR, fileName);
    const payload =
      typeof dataObjOrText === 'string' ? dataObjOrText : JSON.stringify(dataObjOrText, null, 2);

    fs.writeFileSync(backupFile, payload, 'utf8');
    fs.writeFileSync(studioCopyFile, payload, 'utf8');

    pruneOldFiles(BACKUPS_DIR, MAX_BACKUPS_TO_KEEP);
    pruneOldFiles(STUDIO_SNAPSH
Ole;
  } catch (err) {
    console.warn('Auto backup warning:', err && err.message ? err.message : err);
    return null;
  }
}

function resolveCorsOrigin(req) {
  const origin = req && req.headers ? req.headers.origin : '';
  const allowedOrigin = process.env.SANAD_ALLOWED_ORIGIN || '';
  if (allowedOrigin) {
    return allowedOrigin;
  }
  return origin || '*';
}

function sendJson(res, statusCode, payload, req = null) {
  if (res.headersSent || res.writableEnded) return;
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',

}

function serveStaticFile(fil    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': resolveCorsOrigin(req),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Sanad-Admin-Pin, X-Sanad-Admin-Token',
    'Vary': 'Origin'
  });
  res.end(JSON.stringify(payload, null, 2));
}

function sendHtml(res, statusCode, htmlStr) {
  if (res.headersSent || res.writableEnded) return;
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(htmlStr)
;ePath, res) {
  fs.readFile(filePath, (err, content) => {
    if (err) {
      if (!res.headersSent && !res.writableEnded) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
      }
      return;
    }
    if (res.headersSent || res.writableEnded) return;
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime });
    res.end(content);
  });
}

function findAssetFile(relName) {
  const clean = path.normalize(String(relName || '')).replace(/^(\.\.[\/\\])+/, '');
nction readBody(req, maxBy  if (!clean) return null;
  const candidates = [
    path.join(PUBLIC_DIR, clean),
    path.join(CLIENT_DIR, clean),
    path.join(ROOT_DIR, 'public', clean),
    path.join(ROOT_DIR, clean)
  ];
  return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) || null;
}

function findStudioHtml() {
  const candidates = [
    path.join(STUDIO_UNIFIED_DIR, 'sanad-studio.html'),
    path.join(PUBLIC_DIR, 'sanad-studio.html'),
    path.join(ROOT_DIR, 'sanad-studio.html'),
    path.join(PUBLIC_DIR, 'studio-v28-index.html')
  ];
  return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) || null;
}

f
utes = 2097152) {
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
b69;col</head>
<body style="font-family:sans-serif;background:#0e161c;color:#e6eff2;margin:0;padding:16px;">
  <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;background:#17242d;padding:14px;border-radius:12px;">
    <div>
      <strong>شاشة الإدارة المعزولة</strong> — معاينة العملاء والفحص الآلي ومطابقة الملفات والترحيل الآمن دون تعطيل العملاء
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;">
      <a href="/studio" style="background:#237a69;color:#fff;padding:8px 12px;border-radius:8px;text-decoration:none;">الاستوديو</a>
      <a href="/preview/client" target="_blank" rel="noopener" style="background:#1d
5or:#fff;padding:8px 12px;border-radius:8px;text-decoration:none;">معاينة شاشة العملاء</a>
      <a href="/client" target="_blank" rel="noopener" style="background:#293c49;color:#fff;padding:8px 12px;border-radius:8px;text-decoration:none;">شاشة العملاء الحية</a>
    </div>
  </div>

  <div style="margin-top:14px;background:#17242d;padding:14px;border-radius:12px;">
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px;">
      <input id="adm-pin" type="password" placeholder="رمز الإدارة" style="background:#111b22;color:#fff;border:1px solid #2b404e;padding:8px 10px;border-radius:8px;">
      <button onclick="runSelfTestNow()" style="background:#237a69;color:#fff;border:none;padding:8px 14px;border-radius:8px;cursor:pointer;">فحص آلي شامل الآن</button>
function runSelfTestNow() {
      const adminPin = document.getElementById('adm-pin').value.trim();
      const out = document.getElementById('adm-test-out');
      out.textContent =       <button onclick="loadRepoAuditNow()" style="background:#1d5b69;color:#fff;border:none;padding:8px 14px;border-radius:8px;cursor:pointer;">تقرير مطابقة الملفات والمجلدات</button>
    </div>
    <pre id="adm-test-out" style="background:#0e161c;color:#8fd8c7;padding:10px;border-radius:8px;font-size:12px;overflow:auto;max-height:220px;">جاهز لتشغيل الفحص الآلي أو عرض تقرير مطابقة المستودع...</pre>
  </div>

  <div style="margin-top:16px;background:#17242d;padding:12px;border-radius:12px;">
    <div style="margin-bottom:8px;font-size:14px;color:#8fd8c7;">معاينة شاشة العملاء في إطار اختبار معزول (Sandbox Preview):</div>
    <iframe src="/preview/client" style="width:100%;height:540px;border:1px solid #2b404e;border-radius:10px;background:#111b22;"></iframe>
  </div>

  <script>
    async
 'جاري تنفيذ الفحص الآلي...';
      try {
        const res = await fetch('/api/admin/run-self-test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ adminPin })
        });
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
      } catch (_) {
        out.textContent = 'تعذر إتمام الفحص حالياً، تحقق من اتصال السيرفر.';
      }
    }

    async function loadRepoAuditNow() {
      const adminPin = document.getElementById('adm-pin').value.trim();
      const out = document.getElementById('adm-test-out');
      out.textContent = 'جاري إعداد تقرير مطابقة الملفات والمجلدات...';
      try {
        const headers = {};
        if (adminPin) headers['x-sanad-admin-pin'] = adminPin;
        const res = await fetch('/api/admin/repo-audit', { headers });
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
      } catch (_) {
3845;padding:16px;border-radius:12px;">
    <h2 style="margin:0 0 8px 0;color:#7ad7        out.textContent = 'تعذر جلب تقرير المطابقة حالياً، تحقق من اتصال السيرفر.';
      }
    }
  </script>
</body>
</html>`;
}

function buildClientHtml(isLiveClient = false) {
  const candidates = [
    path.join(CLIENT_DIR, 'index.html'),
    path.join(PUBLIC_DIR, 'index.html'),
    path.join(ROOT_DIR, 'public', 'index.html')
  ];
  const found = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
  if (found) {
    return fs.readFileSync(found, 'utf8');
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
  <div style="background:#17242d;border:1px solid #2
5be;">${badgeText}</h2>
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
      'Access-Control-Allow-Origin': resolveCorsOrigin(req),
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Sanad-Admin-Pin, X-Sanad-Admin-Token',
      'Vary': 'Origin'
    });
    res.end();
    return;
  }

  const secCheck = sanadGuard.checkRequestSecurity(req, pathname);
  if (!secCheck.ok) {
    sendJson(res, secCheck.status, {
      ok: false,
      error: secCheck.reason
    }, req);
    return;
  }

  if (pathname === '/api/health' || pathname === '/health') {
igured: Boolean(process.env.RENDER_DEPLOY_HOOK_URL),
      timestamp: new Date().toISO    const backupFiles = fs.existsSync(BACKUPS_DIR) ? fs.readdirSync(BACKUPS_DIR) : [];
    const snapshotFiles = fs.existsSync(STUDIO_SNAPSHOTS_DIR)
      ? fs.readdirSync(STUDIO_SNAPSHOTS_DIR)
      : [];
    sendJson(res, 200, {
      ok: true,
      service: 'SANAD Unified Studio & Guarded Server',
      version: '28.3.2',
      author: 'Dr. Eng. Abdullah Assedo',
      guardLoaded: Boolean(sanadGuard),
      backupsCount: backupFiles.length,
      studioSnapshotsCount: snapshotFiles.length,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString()
    }, req);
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
      hasRenderHookCon
fString()
    }, req);
    return;
  }

  if (pathname === '/api/radio/stream' && (req.method === 'GET' || req.method === 'HEAD')) {
    const ch = String(reqUrl.searchParams.get('ch') || 'sanad-main-wave');
    const targetUrl = RADIO_STREAMS[ch] || RADIO_STREAMS['sanad-main-wave'];
    if (!targetUrl) {
      sendJson(res, 404, { ok: false, error: 'Radio channel stream not configured', channel: ch }, req);
      return;
    }
    if (targetUrl.startsWith('/')) {
      const localAsset = findAssetFile(targetUrl);
      if (localAsset) {
        if (req.method === 'HEAD') {
          res.writeHead(200, { 'Content-Type': MIME_TYPES[path.extname(localAsset).toLowerCase()] || 'audio/mpeg' });
          res.end();
          return;
        }
        serveStaticFile(localAsset, res);
        return;
      }
    }
    res.writeHead(302, {
      'Location': targetUrl,
      'Cache-Control': 'no-store'
    });
    res.end();
    return;
  }

  if (typeof handleSanadRadioApiFn === 'function' && pathname.startsWith('/api/radio')) {
    const handled = await handleSanadRadioApiFn(req, res, pathname);
    if (handled) return;
  }

  if (pathname === '/manifest.json') {
    const mf = findAssetFile('manifest.json');
n = sanadGuar    if (mf) {
      serveStaticFile(mf, res);
      return;
    }
    sendJson(res, 200, {
      name: 'SANAD • سند',
      short_name: 'SANAD',
      start_url: '/client',
      display: 'standalone',
      background_color: '#07111e',
      theme_color: '#07111e'
    }, req);
    return;
  }

  if (pathname === '/icon.svg') {
    const ic = findAssetFile('icon.svg');
    if (ic) {
      serveStaticFile(ic, res);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
    res.end(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#07111e"/><path d="M32 10L14 19v13c0 12 7.6 22.4 18 25 10.4-2.6 18-13 18-25V19L32 10z" fill="none" stroke="#10b981" stroke-width="4"/><circle cx="32" cy="32" r="6" fill="#38bdf8"/></svg>'
    );
    return;
  }

  if (pathname === '/api/admin/login' && req.method === 'POST') {
    try {
      const raw = await readBody(req);
      const payloadCheck = sanadGuard.inspectPayloadSafety(raw);
      if (!payloadCheck.safe) {
        sendJson(res, 400, { ok: false, error: payloadCheck.reason }, req);
        return;
      }
      const body = JSON.parse(raw || '{}');
      const sessi
od.createSession(body.adminPin, body.role || 'admin', secCheck.clientKey);
      if (!session) {
        sendJson(res, 403, { ok: false, error: 'رمز الصلاحية غير صحيح أو تم الحظر المؤقت' }, req);
        return;
      }
      sendJson(res, 200, {
        ok: true,
        token: session.token,
        role: session.role,
        expiresAt: session.expiresAt
      }, req);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message }, req);
    }
    return;
  }

  if (pathname === '/api/admin/run-self-test' && req.method === 'POST') {
    try {
      const raw = await readBody(req);
      const body = JSON.parse(raw || '{}');
      const auth = sanadGuard.authorize(req, body, ['admin']);
      if (!auth.ok) {
        sendJson(res, auth.status, { ok: false, error: 'صلاحية الإدارة مطلوبة لتشغيل الفحص الآلي' }, req);
        return;
      }
      const pinToUse = String(body.adminPin || process.env.SANAD_ADMIN_PIN || 'SANAD-ADMIN-0088').trim();
      const originUrl = `http://127.0.0.1:${PORT}`;
      const result =
        typeof runSanadSelfTestFn === 'function'
          ? await runSanadSelfTestFn({ baseUrl: originUrl, adminPin: pinToUse })
          : {
              ok: true,
              checks: [
pi/studio/state' && req.method === 'POST') {
    try {
      const raw                 { name: 'Guard Core Active', ok: Boolean(sanadGuard) },
                { name: 'Backups Dir Ready', ok: fs.existsSync(BACKUPS_DIR) }
              ]
            };
      createAutoBackup('self-test-report', result, '.json');
      sendJson(res, 200, Object.assign({ ok: true }, result), req);
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message }, req);
    }
    return;
  }

  if (pathname === '/api/admin/repo-audit' && req.method === 'GET') {
    const auth = sanadGuard.authorize(req, null, ['admin']);
    if (!auth.ok) {
      sendJson(res, auth.status, { ok: false, error: 'صلاحية الإدارة مطلوبة لعرض تقرير مطابقة المستودع' }, req);
      return;
    }
    if (typeof buildRepoAuditReportFn !== 'function') {
      sendJson(res, 500, { ok: false, error: 'تعذر تحميل sanad-guard/repo-audit.js' }, req);
      return;
    }
    const auditReport = buildRepoAuditReportFn(ROOT_DIR);
    createAutoBackup('repo-audit-report', auditReport, '.json');
    sendJson(res, 200, auditReport, req);
    return;
  }

  if (pathname === '/api/studio/state' && req.method === 'GET') {
    sendJson(res, 200, { ok: true, state: sanadGuard.getStudioState() }, req);
    return;
  }

  if (pathname === '/
a= await readBody(req);
      const payloadCheck = sanadGuard.inspectPayloadSafety(raw);
      if (!payloadCheck.safe) {
        sendJson(res, 400, { ok: false, error: payloadCheck.reason }, req);
        return;
      }
      const body = JSON.parse(raw || '{}');
      const auth = sanadGuard.authorize(req, body, ['admin', 'studio']);
      if (!auth.ok) {
        sendJson(res, auth.status, { ok: false, error: 'صلاحية الاستوديو أو الإدارة مطلوبة' }, req);
        return;
      }
      const nextState = sanadGuard.updateStudioState({
        liveMode: body.liveMode,
        activeStationId: body.activeStationId,
        activeTrackIndex: body.activeTrackIndex,
        notes: body.notes
      });
      createAutoBackup('studio-state', nextState, '.json');
      sendJson(res, 200, { ok: true, state: nextState }, req);
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message }, req);
    }
    return;
  }

  if (pathname === '/api/workspace/save' && req.method === 'POST') {
    try {
      const raw = await readBody(req);
      const body = JSON.parse(raw || '{}');
      const auth = sanadGuard.authorize(req, body, ['admin', 'studio']);
      if (!auth.ok) {
        sendJson(res, auth.status, { ok: false, error: 'غير مصرح بحفظ ملفات مساحة العمل للعملاء' }, req);
        return;
R, 'ind      }
      const relPath = String(body.path || '').replace(/^\/+/, '').replace(/\.\./g, '');
      if (!relPath) {
        sendJson(res, 400, { ok: false, error: 'Missing file path' }, req);
        return;
      }
      const fullPath = path.resolve(WORKSPACE_DIR, relPath);
      if (!fullPath.startsWith(path.resolve(WORKSPACE_DIR))) {
        sendJson(res, 403, { ok: false, error: 'Invalid workspace path' }, req);
        return;
      }
      ensureDir(path.dirname(fullPath));
      const contentStr = String(body.content || '');
      fs.writeFileSync(fullPath, contentStr, 'utf8');
      createAutoBackup(`ws-${path.basename(relPath)}`, contentStr, '.txt');
      sendJson(res, 200, { ok: true, savedPath: relPath }, req);
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message }, req);
    }
    return;
  }

  if (pathname === '/api/client/promote' && req.method === 'POST') {
    try {
      const raw = await readBody(req);
      const body = JSON.parse(raw || '{}');
      const auth = sanadGuard.authorize(req, body, ['admin']);
      if (!auth.ok) {
        sendJson(res, auth.status, { ok: false, error: 'صلاحية الإدارة المعتمدة مطلوبة للترحيل إلى شاشة العملاء' }, req);
        return;
      }

      ensureDir(CLIENT_DIR);
      const liveClientFile = path.join(CLIENT_D
Iex.html');
      if (fs.existsSync(liveClientFile)) {
        createAutoBackup('client-before-promote', fs.readFileSync(liveClientFile, 'utf8'), '.html');
      }

      let nextHtml = '';
      if (typeof body.html === 'string' && body.html.trim()) {
        nextHtml = body.html;
      } else if (typeof body.workspaceFile === 'string' && body.workspaceFile.trim()) {
        const safeRel = String(body.workspaceFile).replace(/^\/+/, '').replace(/\.\./g, '');
        const candidatePath = path.resolve(WORKSPACE_DIR, safeRel);
        if (!candidatePath.startsWith(path.resolve(WORKSPACE_DIR)) || !fs.existsSync(candidatePath)) {
          sendJson(res, 404, { ok: false, error: 'الملف المحدد في مساحة العمل غير موجود' }, req);
          return;
        }
        nextHtml = fs.readFileSync(candidatePath, 'utf8');
      } else {
        sendJson(res, 400, { ok: false, error: 'يجب تحديد html أو workspaceFile معتمد للترحيل' }, req);
        return;
      }

      fs.writeFileSync(liveClientFile, nextHtml, 'utf8');
      createAutoBackup('client-after-promote', nextHtml, '.html');
      sendJson(res, 200, {
        ok: true,
        promotedAt: new Date().toISOString(),
        target: '/client'
      }, req);
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message }, req);
    }
    return;
(pa  }

  if (pathname === '/api/security/status' && req.method === 'GET') {
    const auth = sanadGuard.authorize(req, null, ['admin']);
    if (!auth.ok) {
      sendJson(res, auth.status, { ok: false, error: 'صلاحية الإدارة مطلوبة لعرض حالة الحماية' }, req);
      return;
    }
    sendJson(res, 200, {
      ok: true,
      security: sanadGuard.getSecuritySummary(),
      timestamp: new Date().toISOString()
    }, req);
    return;
  }

  if (pathname === '/api/security/sync-feed' && req.method === 'POST') {
    try {
      const raw = await readBody(req);
      const payloadCheck = sanadGuard.inspectPayloadSafety(raw);
      if (!payloadCheck.safe) {
        sendJson(res, 400, { ok: false, error: payloadCheck.reason }, req);
        return;
      }
      const body = JSON.parse(raw || '{}');
      const auth = sanadGuard.authorize(req, body, ['admin']);
      if (!auth.ok) {
        sendJson(res, auth.status, { ok: false, error: 'صلاحية الإدارة مطلوبة لتحديث مؤشرات الحماية' }, req);
        return;
      }

      createAutoBackup('threat-feed-before-sync', sanadGuard.getSecuritySummary(), '.json');

      const patterns = Array.isArray(body.patterns) ? body.patterns : [];
      const blockedIps = Array.isArray(body.blockedIps) ? body.blockedIps : [];
      const synced = sanadGuard.syncThreatDefinition
stterns, blockedIps);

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
      }, req);
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message }, req);
    }
    return;
  }

  if (pathname === '/client') {
    sendHtml(res, 200, buildClientHtml(true));
    return;
  }

  if (pathname === '/preview/client') {
    sendHtml(res, 200, buildClientHtml(false));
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
    const studioFile = findStudioHtml();
    if (studioFile) {
      serveStaticFile(studioFile, res);
      return;
    }
  }

  if (pathname === '/') {
    const studioFile = findStudioHtml();
    if (studioFile) {
      serveStaticFile(studioFile, res);
      return;
    }
    sendHtml(res, 200, buildClientHtml(true));
    return;
  }

  const assetMatch = findAssetFile(pathname);
  if (assetMatch) {
    const resolvedAsset = path.resolve(assetMatch);
    const allowedRoots = [path.resolve(PUBLIC_DIR), path.resolve(CLIENT_DIR), path.resolve(STUDIO_UNIFIED_DIR), path.resolve(ROOT_DIR)];
    if (allowedRoots.some((root) => resolvedAsset.startsWith(root))) {
      serveStaticFile(resolvedAsset, res);
      return;
    }
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[SANAD Unified Studio & Guarded Server v28.3.2] Running on port ${PORT}`);
})
;