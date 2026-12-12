'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const express = require('express');

const app = express();

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = __dirname;
const REPO_ROOT = fs.existsSync(path.join(ROOT_DIR, 'studio-web'))
  ? ROOT_DIR
  : path.resolve(ROOT_DIR, '..');

const STUDIO_WEB_DIR = path.join(REPO_ROOT, 'studio-web');
const WORKSPACE_ROOT = path.resolve(
  process.env.SANAD_STUDIO_WORKSPACE || path.join(REPO_ROOT, 'studio-workspace')
);
const SANAD_SYSTEM_ROOT = path.resolve(
  process.env.SANAD_SYSTEM_ROOT || path.join(REPO_ROOT, 'sanad-core')
);
const STORE_FILE_PATH = path.resolve(
  process.env.SANAD_STORE_PATH || path.join(REPO_ROOT, 'sanad-store.json')
);
const STUDIO_STORAGE_ROOT = path.resolve(
  process.env.SANAD_STUDIO_STORAGE || path.join(REPO_ROOT, 'studio-uploads')
);

const STUDIO_META = {
  brand: 'SANAD STUDIO',
  nameAr: 'استوديو سند الموحد',
  protocol: 'SANAD-STUDIO-UPLOAD-PROTOCOL',
  version: '2026.12-UNIFIED-CORE'
};

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_PER_WINDOW = 180;
const rateBuckets = new Map();
const wsClients = new Set();

const studioState = {
  activeTarget: 'main / sanad-unified-studio',
  uploads: [],
  logs: []
};

let saveTimer = null;

function buildSnapshot() {
  return {
    savedAt: new Date().toISOString(),
    studioMeta: STUDIO_META,
    studioState
  };
}

function writeSnapshotNow() {
  try {
    const dir = path.dirname(STORE_FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(STORE_FILE_PATH, JSON.stringify(buildSnapshot(), null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to write sanad-store.json:', err.message);
  }
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    writeSnapshotNow();
  }, 150);
}

function loadSnapshot() {
  try {
    if (!fs.existsSync(STORE_FILE_PATH)) {
      writeSnapshotNow();
      return;
    }
    const raw = fs.readFileSync(STORE_FILE_PATH, 'utf8');
    if (!raw || !raw.trim()) return;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.studioState && typeof parsed.studioState === 'object') {
      if (typeof parsed.studioState.activeTarget === 'string') {
        studioState.activeTarget = parsed.studioState.activeTarget;
      }
      if (Array.isArray(parsed.studioState.uploads)) {
        studioState.uploads = parsed.studioState.uploads.slice(-200);
      }
      if (Array.isArray(parsed.studioState.logs)) {
        studioState.logs = parsed.studioState.logs.slice(-200);
      }
    }
  } catch (err) {
    console.error('Failed to load sanad-store.json:', err.message);
  }
}

loadSnapshot();
fs.mkdirSync(WORKSPACE_ROOT, { recursive: true });
fs.mkdirSync(SANAD_SYSTEM_ROOT, { recursive: true });
fs.mkdirSync(STUDIO_STORAGE_ROOT, { recursive: true });

function appendLog(level, message, meta = {}) {
  studioState.logs.push({
    id: `log-${Date.now()}-${crypto.randomInt(100, 999)}`,
    level,
    message,
    meta,
    at: new Date().toISOString()
  });
  if (studioState.logs.length > 200) {
    studioState.logs.splice(0, studioState.logs.length - 200);
  }
}

function encodeWsTextFrame(text) {
  const payload = Buffer.from(String(text), 'utf8');
  const len = payload.length;
  if (len < 126) {
    const h = Buffer.alloc(2);
    h[0] = 0x81;
    h[1] = len;
    return Buffer.concat([h, payload]);
  }
  if (len < 65536) {
    const h = Buffer.alloc(4);
    h[0] = 0x81;
    h[1] = 126;
    h.writeUInt16BE(len, 2);
    return Buffer.concat([h, payload]);
  }
  const h = Buffer.alloc(10);
  h[0] = 0x81;
  h[1] = 127;
  h.writeBigUInt64BE(BigInt(len), 2);
  return Buffer.concat([h, payload]);
}

function decodeWsFrames(buffer) {
  const frames = [];
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const b0 = buffer[offset];
    const b1 = buffer[offset + 1];
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let payloadLen = b1 & 0x7f;
    let headerLen = 2;

    if (payloadLen === 126) {
      if (offset + 4 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(offset + 2);
      headerLen = 4;
    } else if (payloadLen === 127) {
      if (offset + 10 > buffer.length) break;
      payloadLen = Number(buffer.readBigUInt64BE(offset + 2));
      headerLen = 10;
    }

    const maskLen = masked ? 4 : 0;
    if (offset + headerLen + maskLen + payloadLen > buffer.length) break;

    let data = buffer.subarray(offset + headerLen + maskLen, offset + headerLen + maskLen + payloadLen);
    if (masked) {
      const maskKey = buffer.subarray(offset + headerLen, offset + headerLen + 4);
      const unmasked = Buffer.alloc(data.length);
      for (let i = 0; i < data.length; i += 1) {
        unmasked[i] = data[i] ^ maskKey[i % 4];
      }
      data = unmasked;
    }

    frames.push({ opcode, data });
    offset += headerLen + maskLen + payloadLen;
  }
  return { frames, remaining: buffer.subarray(offset) };
}

function broadcastStudioEvent(obj) {
  const frame = encodeWsTextFrame(JSON.stringify(obj));
  for (const client of wsClients) {
    if (!client.writable || client.destroyed) {
      wsClients.delete(client);
      continue;
    }
    try {
      client.write(frame);
    } catch (_) {
      wsClients.delete(client);
    }
  }
}

app.disable('x-powered-by');
app.use(express.json({ limit: '50mb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-SANAD-Studio', STUDIO_META.version);
  next();
});

function isRateLimited(req, res, next) {
  const now = Date.now();
  const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown')
    .toString()
    .split(',')[0]
    .trim();
  const bucket = rateBuckets.get(ip) || { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
  if (now > bucket.resetAt) {
    bucket.count = 0;
    bucket.resetAt = now + RATE_LIMIT_WINDOW_MS;
  }
  bucket.count += 1;
  rateBuckets.set(ip, bucket);
  if (bucket.count > RATE_LIMIT_MAX_PER_WINDOW) {
    return res.status(429).json({
      ok: false,
      error: 'RATE_LIMITED',
      message: 'تم تجاوز عدد الطلبات المسموح مؤقتاً.'
    });
  }
  return next();
}

function resolveInside(baseRoot, relPath) {
  const clean = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const rootResolved = path.resolve(baseRoot);
  const target = path.resolve(rootResolved, clean);
  if (target !== rootResolved && !target.startsWith(rootResolved + path.sep)) {
    throw new Error('PATH_TRAVERSAL_BLOCKED');
  }
  return { rootResolved, target, clean };
}

function getStorageRootByScope(scope) {
  return scope === 'sanad' ? SANAD_SYSTEM_ROOT : WORKSPACE_ROOT;
}

function findStudioIndexFile() {
  const candidates = [
    path.join(STUDIO_WEB_DIR, 'studio-v28-index.html'),
    path.join(STUDIO_WEB_DIR, 'index.html'),
    path.join(STUDIO_WEB_DIR, 'studio.html'),
    path.join(ROOT_DIR, 'studio-v28-index.html'),
    path.join(ROOT_DIR, 'index.html'),
    path.join(SANAD_SYSTEM_ROOT, 'index.html'),
    path.join(REPO_ROOT, 'public', 'index.html'),
    path.join(REPO_ROOT, 'index.html')
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

function findSanadCoreIndexFile() {
  const candidates = [
    path.join(SANAD_SYSTEM_ROOT, 'index.html'),
    path.join(SANAD_SYSTEM_ROOT, 'public', 'index.html'),
    path.join(REPO_ROOT, 'sanad-core', 'index.html')
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

function findSanadClientFile() {
  const candidates = [
    path.join(SANAD_SYSTEM_ROOT, 'client.html'),
    path.join(SANAD_SYSTEM_ROOT, 'client', 'index.html'),
    path.join(SANAD_SYSTEM_ROOT, 'public', 'client.html'),
    path.join(REPO_ROOT, 'sanad-core', 'client.html')
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

function sanitizeSegment(seg) {
  return String(seg || '')
    .replace(/\\/g, '/')
    .split('/')
    .map((p) => p.trim().replace(/[^a-zA-Z0-9._\-\u0600-\u06FF]/g, '_'))
    .filter((p) => p && p !== '.' && p !== '..')
    .join('/');
}

function writeUploadedFileToDisk(folderName, fileName, content) {
  const safeFolder = sanitizeSegment(folderName || 'root') || 'root';
  const safeFile = path.basename(String(fileName || 'file.txt'));
  if (!safeFile || safeFile === '.' || safeFile === '..') {
    throw new Error('INVALID_FILE_NAME');
  }

  const rootResolved = path.resolve(STUDIO_STORAGE_ROOT);
  const targetDir = path.resolve(rootResolved, safeFolder);
  if (!targetDir.startsWith(rootResolved)) {
    throw new Error('PATH_TRAVERSAL_BLOCKED');
  }

  fs.mkdirSync(targetDir, { recursive: true });
  const targetFile = path.resolve(targetDir, safeFile);
  if (!targetFile.startsWith(targetDir + path.sep)) {
    throw new Error('PATH_TRAVERSAL_BLOCKED');
  }

  if (typeof content === 'string') {
    if (content.startsWith('data:')) {
      const commaIdx = content.indexOf(',');
      const meta = commaIdx >= 0 ? content.slice(0, commaIdx) : '';
      const body = commaIdx >= 0 ? content.slice(commaIdx + 1) : '';
      if (meta.includes(';base64')) {
        fs.writeFileSync(targetFile, Buffer.from(body, 'base64'));
      } else {
        fs.writeFileSync(targetFile, decodeURIComponent(body), 'utf8');
      }
    } else {
      fs.writeFileSync(targetFile, content, 'utf8');
    }
  } else if (content && typeof content === 'object') {
    fs.writeFileSync(targetFile, JSON.stringify(content, null, 2), 'utf8');
  } else {
    fs.writeFileSync(targetFile, '', 'utf8');
  }

  return path.relative(REPO_ROOT, targetFile).replace(/\\/g, '/');
}

app.get(['/api/health', '/healthz', '/api/studio/health'], (req, res) => {
  const idxPath = findStudioIndexFile();
  const coreIdx = findSanadCoreIndexFile();
  const clientIdx = findSanadClientFile();
  res.json({
    ok: true,
    service: STUDIO_META.brand,
    meta: STUDIO_META,
    studioHtmlFound: Boolean(idxPath),
    studioHtmlPath: idxPath ? path.relative(REPO_ROOT, idxPath).replace(/\\/g, '/') : null,
    sanadCoreIndexFound: Boolean(coreIdx),
    sanadClientFound: Boolean(clientIdx),
    activeTarget: studioState.activeTarget,
    uploadsCount: studioState.uploads.length,
    timestamp: new Date().toISOString()
  });
});

app.get(['/', '/studio', '/studio/upload'], (req, res) => {
  const idxPath = findStudioIndexFile();
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  if (idxPath) {
    return res.sendFile(idxPath);
  }
  return res.status(200).send(
    '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8" /><title>استوديو سند الموحد</title></head><body style="background:#05070c;color:#f1f5f9;font-family:Tahoma,sans-serif;padding:24px;"><h2>استوديو سند الموحد يعمل</h2><p>ضع ملف الواجهة في <code>sanad-unified-studio/studio-web/studio-v28-index.html</code> أو <code>studio-web/index.html</code>.</p></body></html>'
  );
});

app.get('/sanad', (req, res) => {
  const coreIdx = findSanadCoreIndexFile();
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  if (coreIdx) {
    return res.sendFile(coreIdx);
  }
  return res.status(200).send(
    '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8" /><title>نظام سند الأساسي</title></head><body style="background:#05070c;color:#f1f5f9;font-family:Tahoma,sans-serif;padding:24px;"><h2>نظام سند الأساسي (Index)</h2><p>ارفع ملف <code>index.html</code> إلى <code>sanad-core/index.html</code> من داخل الاستوديو أو المستودع.</p></body></html>'
  );
});

app.get('/client', (req, res) => {
  const clientIdx = findSanadClientFile();
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  if (clientIdx) {
    return res.sendFile(clientIdx);
  }
  return res.status(200).send(
    '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8" /><title>شاشة عملاء سند</title></head><body style="background:#05070c;color:#f1f5f9;font-family:Tahoma,sans-serif;padding:24px;"><h2>شاشة عملاء سند (Client)</h2><p>ارفع ملف <code>client.html</code> إلى <code>sanad-core/client.html</code> من داخل الاستوديو أو المستودع.</p></body></html>'
  );
});

app.get('/api/studio/files', (req, res) => {
  try {
    const scope = req.query.scope === 'sanad' ? 'sanad' : 'studio';
    const baseRoot = getStorageRootByScope(scope);
    const dirParam = String(req.query.dir || '').trim();
    const { target, clean } = resolveInside(baseRoot, dirParam);
    fs.mkdirSync(target, { recursive: true });
    const entries = fs.readdirSync(target, { withFileTypes: true });
    const items = entries
      .map((ent) => {
        const itemRel = clean ? `${clean}/${ent.name}` : ent.name;
        return {
          name: ent.name,
          path: itemRel,
          scope,
          type: ent.isDirectory() ? 'folder' : 'file'
        };
      })
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
        return a.name.localeCompare(b.name, 'ar');
      });

    return res.json({ ok: true, scope, dir: clean, items });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'INVALID_PATH', items: [] });
  }
});

app.get('/api/studio/file', (req, res) => {
  try {
    const scope = req.query.scope === 'sanad' ? 'sanad' : 'studio';
    const baseRoot = getStorageRootByScope(scope);
    const fileParam = String(req.query.path || '').trim();
    if (!fileParam) {
      return res.status(400).json({ ok: false, error: 'PATH_REQUIRED' });
    }
    const { target, clean } = resolveInside(baseRoot, fileParam);
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      return res.status(404).json({ ok: false, error: 'FILE_NOT_FOUND' });
    }
    const content = fs.readFileSync(target, 'utf8');
    return res.json({ ok: true, scope, path: clean, content });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'READ_FAILED' });
  }
});

app.post('/api/studio/save', isRateLimited, (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const scope = body.scope === 'sanad' ? 'sanad' : 'studio';
    const baseRoot = getStorageRootByScope(scope);
    const type = body.type === 'folder' ? 'folder' : 'file';
    const rawPath = String(body.path || '').trim();
    if (!rawPath) {
      return res.status(400).json({ ok: false, error: 'PATH_REQUIRED', message: 'يرجى تحديد المسار.' });
    }

    const { target, clean } = resolveInside(baseRoot, rawPath);
    if (type === 'folder') {
      fs.mkdirSync(target, { recursive: true });
      appendLog('info', `Created ${scope} folder ${clean}`);
      scheduleSave();
      return res.json({ ok: true, scope, type: 'folder', path: clean, message: `تم إنشاء المجلد: ${clean}` });
    }

    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (body.encoding === 'base64') {
      fs.writeFileSync(target, Buffer.from(String(body.content || ''), 'base64'));
    } else {
      fs.writeFileSync(target, String(body.content ?? ''), 'utf8');
    }

    appendLog('info', `Saved ${scope} file ${clean}`);
    scheduleSave();
    broadcastStudioEvent({ type: 'studio_file_saved', scope, path: clean });
    return res.json({
      ok: true,
      scope,
      type: 'file',
      path: clean,
      message: scope === 'sanad'
        ? `تم حفظ الملف في نظام سند الأساسي: ${clean}`
        : `تم حفظ الملف في ملفات الاستوديو: ${clean}`
    });
  } catch (err) {
    return res.status(400).json({
      ok: false,
      error: err.message || 'SAVE_FAILED',
      message: 'تعذر حفظ العنصر.'
    });
  }
});

app.delete('/api/studio/delete', isRateLimited, (req, res) => {
  try {
    const scope = req.query.scope === 'sanad' ? 'sanad' : 'studio';
    const baseRoot = getStorageRootByScope(scope);
    const rawPath = String(req.query.path || '').trim();
    if (!rawPath) {
      return res.status(400).json({ ok: false, error: 'PATH_REQUIRED' });
    }
    const { rootResolved, target, clean } = resolveInside(baseRoot, rawPath);
    if (target === rootResolved || !fs.existsSync(target)) {
      return res.status(404).json({ ok: false, error: 'NOT_FOUND' });
    }
    fs.rmSync(target, { recursive: true, force: true });
    appendLog('info', `Deleted ${scope} ${clean}`);
    scheduleSave();
    return res.json({ ok: true, scope, path: clean, message: `تم حذف: ${clean}` });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'DELETE_FAILED' });
  }
});

app.post('/api/studio/upload-manifest', isRateLimited, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const target = String(body.target || studioState.activeTarget || 'main / sanad-unified-studio').trim();
  studioState.activeTarget = target;

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (!rawItems.length) {
    return res.status(400).json({
      ok: false,
      error: 'EMPTY_MANIFEST',
      message: 'لا توجد ملفات أو مجلدات للحفظ.'
    });
  }

  const savedItems = [];
  for (let i = 0; i < Math.min(rawItems.length, 300); i += 1) {
    const it = rawItems[i] || {};
    const folderName = String(it.folderName || 'root').trim() || 'root';
    const fileName = path.basename(String(it.fileName || `file-${i + 1}`).trim()) || `file-${i + 1}`;
    const logicalPath = String(it.logicalPath || `${folderName}/${fileName}`).replace(/\/+/g, '/');
    const sourceType = it.sourceType === 'folder' ? 'folder' : 'file';
    const sizeBytes = Number(it.sizeBytes || 0);

    let storedRelativePath = null;
    if (typeof it.contentDataUrl === 'string' && it.contentDataUrl.length > 0) {
      storedRelativePath = writeUploadedFileToDisk(folderName, fileName, it.contentDataUrl);
    } else if (typeof it.content === 'string') {
      storedRelativePath = writeUploadedFileToDisk(folderName, fileName, it.content);
    }

    savedItems.push({
      id: String(it.id || `item-${Date.now()}-${i}`),
      sourceType,
      folderName,
      fileName,
      logicalPath,
      sizeBytes,
      storedRelativePath
    });
  }

  const batch = {
    id: `batch-${Date.now()}-${crypto.randomInt(100, 999)}`,
    target,
    savedCount: savedItems.length,
    totalBytes: savedItems.reduce((acc, item) => acc + (Number(item.sizeBytes) || 0), 0),
    items: savedItems,
    createdAt: new Date().toISOString()
  };

  studioState.uploads.push(batch);
  if (studioState.uploads.length > 200) {
    studioState.uploads.splice(0, studioState.uploads.length - 200);
  }
  appendLog('info', `Saved studio batch ${batch.id} (${batch.savedCount} items)`, { target });
  scheduleSave();
  broadcastStudioEvent({ type: 'studio_batch_saved', batch });

  return res.json({
    ok: true,
    savedCount: savedItems.length,
    batch
  });
});

app.get('/api/studio/uploads', (req, res) => {
  return res.json({
    ok: true,
    activeTarget: studioState.activeTarget,
    totalBatches: studioState.uploads.length,
    uploads: studioState.uploads.slice(-50),
    logs: studioState.logs.slice(-50)
  });
});

app.post('/api/studio/deploy-github', isRateLimited, async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const owner = String(body.owner || '').trim();
    const repo = String(body.repo || '').trim();
    const branch = String(body.branch || 'main').trim();
    const token = String(body.token || '').trim();
    const filePath = String(body.filePath || '').trim().replace(/^\/+/, '');
    const content = String(body.content ?? '');
    const commitMessage = String(body.commitMessage || `Update ${filePath} via SANAD STUDIO`).trim();

    if (!owner || !repo || !token || !filePath) {
      return res.status(400).json({
        ok: false,
        error: 'MISSING_FIELDS',
        message: 'يرجى إدخال (مالك المستودع، اسم المستودع، GitHub Token، ومسار الملف).'
      });
    }

    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${filePath
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;

    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'SANAD-UNIFIED-STUDIO'
    };

    let existingSha = undefined;
    const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers });
    if (getRes.ok) {
      const existingJson = await getRes.json();
      if (existingJson && existingJson.sha) {
        existingSha = existingJson.sha;
      }
    }

    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        message: commitMessage,
        content: Buffer.from(content, 'utf8').toString('base64'),
        branch,
        ...(existingSha ? { sha: existingSha } : {})
      })
    });

    const putJson = await putRes.json();
    if (!putRes.ok) {
      return res.status(putRes.status).json({
        ok: false,
        error: 'GITHUB_API_ERROR',
        message: putJson.message || `فشل الترحيل إلى GitHub (${putRes.status})`
      });
    }

    appendLog('info', `Deployed ${filePath} to ${owner}/${repo}@${branch}`);
    scheduleSave();
    return res.json({
      ok: true,
      message: `تم ترحيل ${filePath} بنجاح إلى ${owner}/${repo} (${branch}).`,
      commit: putJson.commit?.sha || null
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: 'DEPLOY_ERROR',
      message: err.message || 'تعذر إتمام الترحيل إلى GitHub.'
    });
  }
});

app.post('/api/gemini/chat', isRateLimited, async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
    const message = String(req.body?.message || '').trim();
    if (!message) {
      return res.status(400).json({ ok: false, error: 'EMPTY_MESSAGE' });
    }
    if (!apiKey) {
      return res.json({
        ok: true,
        reply: 'تم استلام رسالتك في استوديو سند الموحد. أضف متغير البيئة GEMINI_API_KEY في إعدادات السيرفر لتفعيل الرد المباشر من Gemini.'
      });
    }

    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const ghRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: message }] }]
      })
    });
    const ghData = await ghRes.json();
    const reply =
      ghData?.candidates?.[0]?.content?.parts?.[0]?.text ||
      ghData?.error?.message ||
      'تعذر استخراج رد من النموذج.';
    return res.json({ ok: ghRes.ok, reply });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'AI_REQUEST_FAILED' });
  }
});

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ ok: false, error: 'NOT_FOUND' });
  }
  const idxPath = findStudioIndexFile();
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  if (idxPath) {
    return res.sendFile(idxPath);
  }
  return res.status(404).send('SANAD index/client page not found');
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  return res.status(500).json({
    ok: false,
    error: 'INTERNAL_SERVER_ERROR',
    message: 'حدث خطأ داخلي في سيرفر الاستوديو.'
  });
});

const server = http.createServer(app);

server.on('upgrade', (req, socket) => {
  const upgradeHeader = String(req.headers.upgrade || '').toLowerCase();
  const wsKey = req.headers['sec-websocket-key'];
  if (upgradeHeader !== 'websocket' || !wsKey || typeof wsKey !== 'string') {
    try { socket.destroy(); } catch (_) {}
    return;
  }

  const acceptHash = crypto
    .createHash('sha1')
    .update(wsKey.trim() + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');

  socket.write(
    [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${acceptHash}`,
      '\r\n'
    ].join('\r\n')
  );

  wsClients.add(socket);
  let rxBuffer = Buffer.alloc(0);

  const cleanup = () => wsClients.delete(socket);

  socket.on('data', (chunk) => {
    rxBuffer = Buffer.concat([rxBuffer, chunk]);
    const decoded = decodeWsFrames(rxBuffer);
    rxBuffer = decoded.remaining;
    for (const frame of decoded.frames) {
      if (frame.opcode === 0x8) {
        try { socket.end(Buffer.from([0x88, 0x00])); } catch (_) {}
        cleanup();
        return;
      }
      if (frame.opcode === 0x9) {
        const pong = Buffer.alloc(2 + frame.data.length);
        pong[0] = 0x8a;
        pong[1] = frame.data.length;
        frame.data.copy(pong, 2);
        try { socket.write(pong); } catch (_) {}
      }
    }
  });

  socket.on('close', cleanup);
  socket.on('end', cleanup);
  socket.on('error', cleanup);
});

server.listen(PORT, () => {
  console.log(`${STUDIO_META.brand} (${STUDIO_META.version}) listening on port ${PORT}`);
});
