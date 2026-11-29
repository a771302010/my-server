const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const cors = require('cors');

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 3000;

// 1. Middleware أساسي
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// 2. خدمة ملفات الواجهة الأمامية
const staticDir = path.join(__dirname, 'public');
if (fs.existsSync(staticDir)) {
  app.use(express.static(staticDir));
}
app.use(express.static(__dirname));

// 3. مسار فحص الجاهزية
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'Sanad AI Server',
    timestamp: new Date().toISOString()
  });
});

// 4. مسار الذكاء الاصطناعي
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

// 5. Fallback لأي صفحة SPA
app.get('*', (req, res) => {
  const publicIndex = path.join(staticDir, 'index.html');
  const rootIndex = path.join(__dirname, 'index.html');
  const indexPath = fs.existsSync(publicIndex) ? publicIndex : rootIndex;

  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  return res.status(404).send('index.html غير موجود');
});

// 6. معالجة الأخطاء غير المتوقعة
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});

// 7. تشغيل السيرفر على المنفذ المطلوب
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});
