const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { WebSocketServer } = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const SAVED_FILE = path.join(DATA_DIR, 'saved-items.json');

// التأكد من وجود مجلد وملف الحفظ
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(SAVED_FILE)) {
  fs.writeFileSync(SAVED_FILE, JSON.stringify([], null, 2), 'utf8');
}

// السماح باستقبال JSON وخدمة الملفات الثابتة
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(__dirname));

// فحص صحة السيرفر (مفيد لـ Render واختبار الاتصال)
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    status: 'running',
    timestamp: new Date().toISOString()
  });
});

// خدمة الراديو (قائمة افتراضية قابلة للتوسعة + إمكانية تمرير رابط مخصص)
const RADIO_STREAMS = [
  {
    id: 'quran-fm',
    name: 'إذاعة القرآن الكريم',
    streamUrl: 'https://backup.qurango.net/radio/mix'
  },
  {
    id: 'yemen-radio',
    name: 'بث إذاعي عام',
    streamUrl: 'https://stream.zeno.fm/0r0xa792kwzuv'
  }
];

app.get('/api/radio', (req, res) => {
  res.json({
    ok: true,
    stations: RADIO_STREAMS
  });
});

// خدمة الطقس (تعتمد على إحداثيات أو مدينة وتعيد استجابة منظمة دون تعليق)
app.get('/api/weather', async (req, res) => {
  try {
    const lat = Number(req.query.lat) || 12.7855; // عدن افتراضياً
    const lon = Number(req.query.lon) || 45.0187;
    const city = req.query.city || 'عدن';

    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`;
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error('تعذر جلب بيانات الطقس حالياً');
    }

    const data = await response.json();
    res.json({
      ok: true,
      city,
      weather: data.current_weather || null
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err.message || 'خطأ في خدمة الطقس'
    });
  }
});

// خدمة أوقات الصلاة
app.get('/api/prayer-times', async (req, res) => {
  try {
    const city = req.query.city || 'Aden';
    const country = req.query.country || 'Yemen';
    const url = `https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(city)}&country=${encodeURIComponent(country)}&method=4`;

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error('تعذر جلب أوقات الصلاة حالياً');
    }

    const json = await response.json();
    res.json({
      ok: true,
      city,
      country,
      timings: json?.data?.timings || null
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err.message || 'خطأ في خدمة أوقات الصلاة'
    });
  }
});

// خدمة توليد كود جاهز ونظيف
app.post('/api/generate-code', (req, res) => {
  const { prompt = '', language = 'javascript' } = req.body || {};
  const cleanPrompt = String(prompt).trim() || 'دالة بسيطة للتحقق من حالة النظام';

  let generatedCode = '';
  if (language.toLowerCase() === 'html') {
    generatedCode = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>سند</title>
</head>
<body>
  <!-- ${cleanPrompt} -->
  <div id="app">جاهز للعمل</div>
</body>
</html>`;
  } else {
    generatedCode = `// ${cleanPrompt}
function runTask(input = {}) {
  try {
    return {
      ok: true,
      received: input,
      executedAt: new Date().toISOString()
    };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

module.exports = { runTask };`;
  }

  res.json({
    ok: true,
    language,
    code: generatedCode
  });
});

// قراءة العناصر المحفوظة
app.get('/api/save', (req, res) => {
  try {
    const raw = fs.readFileSync(SAVED_FILE, 'utf8');
    const items = JSON.parse(raw || '[]');
    res.json({ ok: true, items });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'تعذر قراءة البيانات المحفوظة' });
  }
});

// حفظ عنصر جديد
app.post('/api/save', (req, res) => {
  try {
    const payload = req.body || {};
    if (!payload || Object.keys(payload).length === 0) {
      return res.status(400).json({ ok: false, error: 'لا توجد بيانات لحفظها' });
    }

    const raw = fs.readFileSync(SAVED_FILE, 'utf8');
    const items = JSON.parse(raw || '[]');

    const record = {
      id: Date.now().toString(),
      ...payload,
      savedAt: new Date().toISOString()
    };

    items.unshift(record);
    fs.writeFileSync(SAVED_FILE, JSON.stringify(items, null, 2), 'utf8');

    res.json({ ok: true, item: record, total: items.length });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'فشل حفظ البيانات على السيرفر' });
  }
});

// إدارة اتصالات WebSocket للدردشة أو الإشعارات الفورية
wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'connected', message: 'تم الاتصال بالسيرفر بنجاح' }));

  ws.on('message', (rawMessage) => {
    try {
      const parsed = JSON.parse(rawMessage.toString());
      wss.clients.forEach((client) => {
        if (client.readyState === 1) {
          client.send(
            JSON.stringify({
              type: 'message',
              data: parsed,
              time: new Date().toISOString()
            })
          );
        }
      });
    } catch {
      ws.send(JSON.stringify({ type: 'error', message: 'صيغة الرسالة غير صالحة' }));
    }
  });
});

// تشغيل السيرفر
server.listen(PORT, () => {
  console.log(`Sanad server running on port ${PORT}`);
});
