'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const express = require('express');

const app = express();

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = __dirname;
const STORE_FILE_PATH = path.resolve(
  process.env.SANAD_STORE_PATH || path.join(ROOT_DIR, 'sanad-store.json')
);
const STUDIO_STORAGE_ROOT = path.resolve(
  process.env.SANAD_STUDIO_STORAGE || path.join(ROOT_DIR, 'studio-uploads')
);

const STUDIO_META = {
  brand: 'SANAD STUDIO',
  nameAr: 'استوديو سند',
  protocol: 'SANAD-STUDIO-UPLOAD-PROTOCOL',
  version: '2026.12-STUDIO'
};

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_PER_WINDOW = 120;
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

  return path.relative(ROOT_DIR, targetFile).replace(/\\/g, '/');
}

function renderStudioHtml() {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>استوديو سند — مركز الرفع والمحرر الكامل</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
      background: #0b1018;
      color: #f3f6fb;
      font-family: Tahoma, Arial, sans-serif;
      line-height: 1.6;
    }
    .wrap {
      max-width: 1020px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .card {
      background: #121a26;
      border: 1px solid rgba(255,255,255,0.12);
      border-radius: 14px;
      padding: 16px;
    }
    h1, h2, h3 { margin: 0 0 8px; }
    .muted { color: #9fb0c7; font-size: 13px; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 10px;
      margin-bottom: 12px;
    }
    label {
      display: block;
      font-size: 13px;
      font-weight: 700;
      margin-bottom: 5px;
    }
    input[type="text"], textarea {
      width: 100%;
      border-radius: 10px;
      border: 1px solid rgba(255,255,255,0.15);
      background: #182334;
      color: #ffffff;
      padding: 10px 12px;
      font-family: inherit;
      font-size: 14px;
    }
    textarea.code-editor {
      min-height: 360px;
      resize: vertical;
      font-family: Consolas, Monaco, monospace;
      font-size: 13px;
      line-height: 1.5;
      direction: ltr;
      text-align: left;
    }
    .btns {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 10px;
    }
    button {
      border: none;
      border-radius: 10px;
      padding: 10px 16px;
      font-weight: 700;
      font-size: 14px;
      cursor: pointer;
    }
    .btn-folder { background: #f5b942; color: #181103; }
    .btn-file { background: #38bdf8; color: #06141d; }
    .btn-add-text { background: #a78bfa; color: #140b29; }
    .btn-save { background: #25d366; color: #06130b; }
    .btn-clear { background: #334155; color: #f8fafc; }
    .status {
      margin-top: 12px;
      padding: 10px 12px;
      border-radius: 10px;
      background: rgba(56,189,248,0.15);
      border: 1px solid rgba(56,189,248,0.35);
      font-size: 13px;
    }
    .queue {
      margin-top: 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .item {
      background: #182334;
      border: 1px solid rgba(255,255,255,0.1);
      border-radius: 10px;
      padding: 10px 12px;
      font-size: 13px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .item button {
      padding: 6px 10px;
      font-size: 12px;
      background: #ef4444;
      color: #fff;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>استوديو سند — مركز رفع المجلدات والملفات والمحرر الكامل</h1>
      <div class="muted">مساحة إدخال ولصق واسعة بدون اقتطاع مع إرفاق المجلدات والملفات وحفظها مباشرة على الخادم.</div>
    </div>

    <div class="card">
      <div class="grid">
        <div>
          <label for="folderName">اسم المجلد</label>
          <input id="folderName" type="text" value="public" placeholder="مثال: public أو server أو src" />
        </div>
        <div>
          <label for="fileName">اسم الملف</label>
          <input id="fileName" type="text" value="index.html" placeholder="مثال: index.html أو app.js" />
        </div>
        <div>
          <label for="targetBranch">الفرع / المسار المستهدف</label>
          <input id="targetBranch" type="text" value="main / sanad-unified-studio" />
        </div>
      </div>

      <div class="btns">
        <button type="button" class="btn-folder" id="btnFolder">📁 إرفاق مجلد</button>
        <button type="button" class="btn-file" id="btnFile">📄 إرفاق ملف</button>
        <button type="button" class="btn-add-text" id="btnAddEditor">➕ إضافة محتوى المحرر إلى القائمة</button>
        <button type="button" class="btn-save" id="btnSave">🚀 اعتماد وحفظ الحزمة</button>
        <button type="button" class="btn-clear" id="btnClear">🧹 تفريغ القائمة</button>
      </div>

      <input type="file" id="inpFolder" webkitdirectory directory multiple style="display:none" />
      <input type="file" id="inpFile" multiple style="display:none" />

      <div style="margin-top:14px">
        <label for="codeArea">مساحة النسخ واللصق والتحرير الكامل (بدون تصغير أو قص)</label>
        <textarea id="codeArea" class="code-editor" placeholder="الصق أو اكتب الكود أو النص الكامل هنا بدون تقطّع..."></textarea>
      </div>

      <div class="status" id="statusBox">جاهز لاستقبال المجلدات والملفات والنصوص الكاملة.</div>
      <div class="queue" id="queueBox"></div>
    </div>

    <div class="card">
      <h3>آخر الحزم المحفوظة على الخادم</h3>
      <div class="queue" id="savedBox">جاري التحميل...</div>
    </div>
  </div>

  <script>
    (function () {
      const queue = [];
      const folderNameEl = document.getElementById('folderName');
      const fileNameEl = document.getElementById('fileName');
      const targetBranchEl = document.getElementById('targetBranch');
      const codeAreaEl = document.getElementById('codeArea');
      const inpFolder = document.getElementById('inpFolder');
      const inpFile = document.getElementById('inpFile');
      const statusBox = document.getElementById('statusBox');
      const queueBox = document.getElementById('queueBox');
      const savedBox = document.getElementById('savedBox');

      function setStatus(msg) {
        statusBox.textContent = msg;
      }

      function readFileContent(file) {
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => resolve('');
          if (file.size <= 12 * 1024 * 1024) {
            reader.readAsDataURL(file);
          } else {
            resolve('');
          }
        });
      }

      async function handleFiles(fileList, isFolder) {
        const files = Array.from(fileList || []);
        if (!files.length) return;
        const baseFolder = (folderNameEl.value || '').trim() || 'root';
        const customFileName = (fileNameEl.value || '').trim();

        for (let i = 0; i < files.length; i += 1) {
          const f = files[i];
          const rel = isFolder && f.webkitRelativePath ? f.webkitRelativePath : f.name;
          const parts = rel.split('/').filter(Boolean);
          const subFolder = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
          const finalFolder = isFolder
            ? (subFolder ? `${baseFolder}/${subFolder}` : baseFolder)
            : baseFolder;
          const rawName = parts[parts.length - 1] || f.name;
          const finalName = !isFolder && files.length === 1 && customFileName ? customFileName : rawName;
          const contentDataUrl = await readFileContent(f);

          queue.push({
            id: `q-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            sourceType: isFolder ? 'folder' : 'file',
            folderName: finalFolder,
            fileName: finalName,
            logicalPath: `${finalFolder}/${finalName}`.replace(/\/+/g, '/'),
            sizeBytes: Number(f.size || 0),
            contentDataUrl
          });

          if (!isFolder && files.length === 1 && f.size <= 2 * 1024 * 1024) {
            try {
              codeAreaEl.value = await f.text();
            } catch (_) {}
          }
        }

        renderQueue();
        setStatus(`تمت إضافة ${files.length} عنصر إلى القائمة.`);
      }

      function renderQueue() {
        if (!queue.length) {
          queueBox.innerHTML = '<div class="muted">لا توجد عناصر في قائمة الرفع حالياً.</div>';
          return;
        }
        queueBox.innerHTML = queue.map((item, idx) => (
          `<div class="item">
            <div>
              <strong>${item.sourceType === 'folder' ? '📁' : '📄'} ${item.fileName}</strong>
              <span class="muted"> — مجلد: <b>${item.folderName}</b> — مسار: <code>${item.logicalPath}</code> (${item.sizeBytes} بايت)</span>
            </div>
            <button type="button" data-del="${idx}">حذف</button>
          </div>`
        )).join('');

        queueBox.querySelectorAll('button[data-del]').forEach((btn) => {
          btn.onclick = () => {
            const index = Number(btn.getAttribute('data-del'));
            queue.splice(index, 1);
            renderQueue();
          };
        });
      }

      async function refreshSavedUploads() {
        try {
          const r = await fetch('/api/studio/uploads');
          const d = await r.json();
          if (r.ok && d.ok && Array.isArray(d.uploads) && d.uploads.length) {
            savedBox.innerHTML = d.uploads.slice(-15).reverse().map((b) => (
              `<div class="item">
                <div>
                  <strong>حزمة: ${b.id}</strong>
                  <span class="muted"> — الهدف: <code>${b.target}</code> — عدد العناصر: <b>${b.savedCount}</b> — الوقت: ${b.createdAt}</span>
                </div>
              </div>`
            )).join('');
          } else {
            savedBox.innerHTML = '<div class="muted">لم يتم حفظ أي حزم بعد.</div>';
          }
        } catch (_) {
          savedBox.innerHTML = '<div class="muted">تعذر قراءة سجل الحزم.</div>';
        }
      }

      document.getElementById('btnFolder').onclick = () => {
        inpFolder.value = '';
        inpFolder.click();
      };

      document.getElementById('btnFile').onclick = () => {
        inpFile.value = '';
        inpFile.click();
      };

      inpFolder.onchange = (e) => handleFiles(e.target.files, true);
      inpFile.onchange = (e) => handleFiles(e.target.files, false);

      document.getElementById('btnAddEditor').onclick = () => {
        const folderName = (folderNameEl.value || '').trim() || 'root';
        const fileName = (fileNameEl.value || '').trim() || 'snippet.txt';
        const content = codeAreaEl.value || '';
        if (!content.trim()) {
          setStatus('اكتب أو الصق محتوى في المحرر أولاً.');
          return;
        }
        const byteLen = new Blob([content]).size;
        queue.push({
          id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sourceType: 'file',
          folderName,
          fileName,
          logicalPath: `${folderName}/${fileName}`.replace(/\/+/g, '/'),
          sizeBytes: byteLen,
          content
        });
        renderQueue();
        setStatus(`تمت إضافة الملف "${fileName}" من محتوى المحرر (${byteLen} بايت).`);
      };

      document.getElementById('btnClear').onclick = () => {
        queue.length = 0;
        renderQueue();
        setStatus('تم تفريغ القائمة.');
      };

      document.getElementById('btnSave').onclick = async () => {
        if (!queue.length && !(codeAreaEl.value || '').trim()) {
          setStatus('أرفق مجلداً أو ملفاً أو أضف محتوى المحرر أولاً.');
          return;
        }

        const payloadItems = queue.slice();
        if (!payloadItems.length && (codeAreaEl.value || '').trim()) {
          const folderName = (folderNameEl.value || '').trim() || 'root';
          const fileName = (fileNameEl.value || '').trim() || 'snippet.txt';
          const content = codeAreaEl.value;
          payloadItems.push({
            id: `q-${Date.now()}`,
            sourceType: 'file',
            folderName,
            fileName,
            logicalPath: `${folderName}/${fileName}`.replace(/\/+/g, '/'),
            sizeBytes: new Blob([content]).size,
            content
          });
        }

        try {
          setStatus('جاري حفظ واعتماد الحزمة على الخادم...');
          const res = await fetch('/api/studio/upload-manifest', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              target: (targetBranchEl.value || '').trim() || 'main / sanad-unified-studio',
              items: payloadItems
            })
          });
          const data = await res.json();
          if (res.ok && data.ok) {
            queue.length = 0;
            renderQueue();
            setStatus(`تم حفظ واعتماد ${data.savedCount} عنصر بنجاح على الخادم.`);
            refreshSavedUploads();
          } else {
            setStatus(data.message || 'تعذر حفظ الحزمة.');
          }
        } catch (_) {
          setStatus('خطأ في الاتصال بالخادم أثناء الحفظ.');
        }
      };

      renderQueue();
      refreshSavedUploads();
    })();
  </script>
</body>
</html>`;
}

app.get(['/api/health', '/healthz', '/api/studio/health'], (req, res) => {
  res.json({
    ok: true,
    service: STUDIO_META.brand,
    meta: STUDIO_META,
    activeTarget: studioState.activeTarget,
    uploadsCount: studioState.uploads.length,
    logsCount: studioState.logs.length,
    wsClientsCount: wsClients.size,
    timestamp: new Date().toISOString()
  });
});

app.get(['/', '/studio', '/studio/upload'], (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.send(renderStudioHtml());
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

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ ok: false, error: 'NOT_FOUND' });
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.send(renderStudioHtml());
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
