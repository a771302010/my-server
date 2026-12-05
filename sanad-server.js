'use strict';

const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');

const radioServerPatch = require('./sanad-radio-server-patch');

const app = express();
const server = http.createServer(app);

const PORT = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');

// 1. Middleware أساسي وCORS خفيف بدون اعتماديات إضافية
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  if (String(req.method || '').toUpperCase() === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// 2. خدمة ملفات الواجهة الأمامية والراديو
const staticDir = path.join(__dirname, 'public');
const publicRadioDir = path.join(staticDir, 'radio');
const rootRadioDir = path.join(__dirname, 'radio');

if (fs.existsSync(publicRadioDir)) {
  app.use('/radio', express.static(publicRadioDir));
} else if (fs.existsSync(rootRadioDir)) {
  app.use('/radio', express.static(rootRadioDir));
}

if (fs.existsSync(staticDir)) {
  app.use(express.static(staticDir));
}

// 3. ربط مسارات راديو سند والأذان الآلي
if (radioServerPatch && typeof radioServerPatch.attachSanadRadioToExpress === 'function') {
  radioServerPatch.attachSanadRadioToExpress(app);
}

// 4. مسار فحص الجاهزية
app.get('/api/health', (req, res) => {
  const radioReady = typeof radioServerPatch?.isRadioReady === 'function'
    ? Boolean(radioServerPatch.isRadioReady())
    : Boolean(radioServerPatch);

  res.status(200).json({
    status: 'ok',
    service: 'Sanad AI Server',
    radioReady,
    timestamp: new Date().toISOString()
  });
});

// 5. مسار الذكاء الاصطناعي
app.post('/api/ai', async (req, res) => {
  try {
    const { prompt, lang = 'ar' } = req.body || {};
    if (!prompt || !String(prompt).trim()) {
      return res.status(400).json({ ok: false, error: 'النص مطلوب' });
    }
    return res.json({
      ok: true,
      reply: lang === 'en'
        ? `Received: ${prompt}`
        : `تم استلام طلبك بنجاح: ${prompt}`
    });
  } catch (err) {
    console.error('AI route error:', err);
    return res.status(500).json({ ok: false, error: 'خطأ داخلي في الخادم' });
  }
});

// 6. Fallback لأي صفحة SPA
app.get('*', (req, res) => {
  const publicIndex = path.join(staticDir, 'index.html');
  const rootIndex = path.join(__dirname, 'index.html');
  const indexPath = fs.existsSync(publicIndex) ? publicIndex : rootIndex;

  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  return res.status(404).send('index.html غير موجود');
});

// 7. معالجة الأخطاء غير المتوقعة
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});

// 8. تشغيل السيرفر على المنفذ المطلوب
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});