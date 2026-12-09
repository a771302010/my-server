'use strict';

const path = require('path');
const fs = require('fs');
const express = require('express');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

function resolveStudioHtmlPath() {
  const candidates = [
    path.resolve(process.cwd(), 'sanad-unified-studio', 'sanad-unified-studio', 'studio-web', 'studio.html'),
    path.resolve(process.cwd(), 'sanad-unified-studio', 'studio-web', 'studio.html'),
    path.resolve(process.cwd(), 'studio', 'studio.html'),
    path.resolve(process.cwd(), 'public', 'studio.html'),
    path.resolve(process.cwd(), 'public', 'index.html'),
    path.resolve(__dirname, '..', 'studio', 'studio.html'),
    path.resolve(__dirname, '..', 'public', 'index.html')
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

const studioHtmlPath = resolveStudioHtmlPath();
const studioWebDir = path.dirname(studioHtmlPath);
const workspaceRoot = path.resolve(process.cwd(), 'workspace-data');

function sendStudioHtml(req, res) {
  const activePath = resolveStudioHtmlPath();
  if (!fs.existsSync(activePath)) {
    return res.status(404).json({
      ok: false,
      error: 'ملف studio.html غير موجود على السيرفر.',
      expectedPath: activePath
    });
  }

  return res.sendFile(activePath, (err) => {
    if (err && !res.headersSent) {
      res.status(500).json({
        ok: false,
        error: 'تعذر إرسال صفحة الاستوديو.'
      });
    }
  });
}

// خدمة الملفات الثابتة داخل مجلد الاستوديو
if (fs.existsSync(studioWebDir)) {
  app.use('/studio', express.static(studioWebDir));
}

// مسارات الاستوديو المباشرة
app.get(['/studio', '/studio/studio.html'], sendStudioHtml);

// المسارات الأساسية للسيرفر
app.get('/', (req, res) => {
  res.json({
    ok: true,
    service: 'sanad-studio-server',
    studioUrl: '/studio/studio.html',
    studioExists: fs.existsSync(resolveStudioHtmlPath())
  });
});

app.get('/admin', (req, res) => {
  res.json({
    ok: true,
    route: '/admin',
    studioUrl: '/studio/studio.html'
  });
});

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    status: 'healthy',
    uptime: process.uptime()
  });
});

app.get('/api/gemini/chat', (req, res) => {
  res.json({
    ok: true,
    endpoint: '/api/gemini/chat',
    method: 'POST',
    message: 'استخدم طلب POST مع حقل message للتواصل مع المسار.'
  });
});

app.post('/api/gemini/chat', async (req, res) => {
  const { message } = req.body || {};

  if (!message || typeof message !== 'string') {
    return res.status(400).json({
      ok: false,
      error: 'حقل message مطلوب.'
    });
  }

  return res.json({
    ok: true,
    reply: `تم استلام الرسالة: ${message}`
  });
});

// حفظ ملف من الاستوديو داخل workspace-data بشكل آمن
app.post('/api/workspace/save', (req, res) => {
  const { path: relPath, content } = req.body || {};

  if (!relPath || typeof relPath !== 'string' || typeof content !== 'string') {
    return res.status(400).json({
      ok: false,
      error: 'الحقول path و content مطلوبة.'
    });
  }

  const normalized = relPath.replace(/^\/+/, '').replace(/\/+/g, '/');
  const targetPath = path.resolve(workspaceRoot, normalized);

  if (!targetPath.startsWith(workspaceRoot + path.sep) && targetPath !== workspaceRoot) {
    return res.status(403).json({
      ok: false,
      error: 'مسار الملف غير مسموح به.'
    });
  }

  try {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, content, 'utf8');
    return res.json({
      ok: true,
      path: normalized,
      savedTo: targetPath
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: 'تعذر حفظ الملف على السيرفر.'
    });
  }
});

// معالج المسارات غير الموجودة (يبقى في النهاية دائماً)
app.use((req, res) => {
  res.status(404).json({
    ok: false,
    error: 'المسار المطلوب غير متوفر على السيرفر.',
    availableRoutes: [
      '/',
      '/admin',
      '/api/health',
      '/api/gemini/chat',
      '/api/workspace/save',
      '/studio',
      '/studio/studio.html'
    ]
  });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Studio HTML path: ${studioHtmlPath}`);
});
