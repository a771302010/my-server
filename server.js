'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const WebSocket = require('ws');

const APP_VERSION = process.env.SANAD_VERSION || '24.1.0';
const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');
const INDEX_FILE = path.join(PUBLIC_DIR, 'index.html');
const DATA_DIR = path.join(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'sanad-state.json');
const MIRROR_STATE_FILE = path.join(DATA_DIR, 'sanad-state-mirror.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

for (const dir of [PUBLIC_DIR, DATA_DIR, UPLOADS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

const SPECIAL_NUMBERS = new Set([
  ...Array.from({ length: 100 }, (_, i) => String(i + 1)),
  ...Array.from({ length: 100 }, (_, i) => String(88000001 + i)),
  '0088'
]);

function loadInitialState() {
  const fallback = {
    version: APP_VERSION,
    dailyPlan: {
      date: new Date().toISOString().slice(0, 10),
      dailyQuota: 500,
      cooldownSeconds: 5,
      lastGeneratedAt: 0,
      generatedToday: 0,
      codes: []
    },
    specialAssignments: {},
    otpChallenges: {},
    invites: [],
    syncEvents: [],
    files: {}
  };

  for (const candidate of [STATE_FILE, MIRROR_STATE_FILE]) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
        return {
          ...fallback,
          ...parsed,
          version: APP_VERSION,
          dailyPlan: { ...fallback.dailyPlan, ...(parsed.dailyPlan || {}) },
          specialAssignments: parsed.specialAssignments || {},
          otpChallenges: parsed.otpChallenges || {},
          invites: Array.isArray(parsed.invites) ? parsed.invites : [],
          syncEvents: Array.isArray(parsed.syncEvents) ? parsed.syncEvents : [],
          files: parsed.files || {}
        };
      }
    } catch (_) {}
  }
  return fallback;
}

const state = loadInitialState();

function persistState() {
  state.version = APP_VERSION;
  const serialized = JSON.stringify(state, null, 2);
  fs.writeFileSync(STATE_FILE, serialized, 'utf8');
  fs.writeFileSync(MIRROR_STATE_FILE, serialized, 'utf8');
}

function resetDailyQuotaIfNeeded() {
  const today = new Date().toISOString().slice(0, 10);
  if (state.dailyPlan.date !== today) {
    state.dailyPlan.date = today;
    state.dailyPlan.generatedToday = 0;
  }
}

function generateNonSequential88Code() {
  const existing = new Set(state.dailyPlan.codes.map((item) => item.code));
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const tail = String(crypto.randomInt(100000, 999999));
    const code = `88${tail}`;
    if (!existing.has(code) && !SPECIAL_NUMBERS.has(code)) {
      return code;
    }
  }
  throw new Error('تعذر توليد كود فريد يبدأ بـ 88');
}

function isSpecialNumber(value) {
  return SPECIAL_NUMBERS.has(String(value || '').trim());
}

const app = express();
app.use(express.json({ limit: '25mb' }));

app.use(
  express.static(PUBLIC_DIR, {
    etag: true,
    setHeaders(res, filePath) {
      if (path.basename(filePath) === 'index.html') {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      }
    }
  })
);

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

function broadcastWs(payload) {
  const message = JSON.stringify({ ...payload, version: APP_VERSION, timestamp: Date.now() });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

function appendSyncEvent(type, data) {
  const event = {
    id: crypto.randomUUID(),
    type,
    data,
    version: APP_VERSION,
    createdAt: new Date().toISOString()
  };
  state.syncEvents.push(event);
  if (state.syncEvents.length > 500) {
    state.syncEvents = state.syncEvents.slice(-500);
  }
  persistState();
  broadcastWs({ event: 'sync_event', payload: event });
  return event;
}

// فحص الحالة والإصدار الموحد
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'sanad-platform',
    version: APP_VERSION,
    wsClients: wss.clients.size,
    uptimeSeconds: Math.floor(process.uptime())
  });
});

app.get('/api/version', (_req, res) => {
  res.json({ version: APP_VERSION });
});

// إرسال رمز تحقق (4 أرقام، صلاحية 5 دقائق) إلى الإيميل أو الرقم/الهاتف
app.post('/api/auth/request-code', (req, res) => {
  const email = String(req.body?.email || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const channel = String(req.body?.channel || 'email').trim();
  const identifier = email || phone || String(req.body?.identifier || '').trim();

  if (!identifier) {
    return res.status(400).json({ error: 'يجب إدخال الإيميل أو رقم الهاتف لإرسال رمز التحقق' });
  }

  const otpCode = String(crypto.randomInt(1000, 9999));
  const ttlSeconds = 5 * 60;
  const expiresAt = Date.now() + ttlSeconds * 1000;

  state.otpChallenges[identifier] = {
    otpCode,
    email,
    phone,
    channel,
    expiresAt,
    verified: false,
    dispatchedAt: new Date().toISOString()
  };
  persistState();

  return res.json({
    version: APP_VERSION,
    sent: true,
    identifier,
    channel,
    expiresInSeconds: ttlSeconds,
    expiresAt
  });
});

// تأكيد رمز التحقق (4 أرقام) قبل تفعيل الرقم أو إصدار البطاقة
app.post('/api/auth/verify-code', (req, res) => {
  const email = String(req.body?.email || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const identifier = email || phone || String(req.body?.identifier || '').trim();
  const code = String(req.body?.code || '').trim();

  const challenge = state.otpChallenges[identifier];
  if (!challenge) {
    return res.status(404).json({ error: 'لا يوجد طلب تحقق نشط لهذا الإيميل أو الرقم' });
  }
  if (Date.now() > challenge.expiresAt) {
    delete state.otpChallenges[identifier];
    persistState();
    return res.status(410).json({ error: 'انتهت صلاحية رمز التحقق (5 دقائق)' });
  }
  if (!/^\d{4}$/.test(code) || challenge.otpCode !== code) {
    return res.status(401).json({ error: 'رمز التحقق المكون من 4 أرقام غير صحيح' });
  }

  challenge.verified = true;
  challenge.verifiedAt = new Date().toISOString();
  persistState();

  return res.json({
    version: APP_VERSION,
    verified: true,
    identifier,
    channel: challenge.channel
  });
});

// خطة أكواد اليوم والحسابات (تبدأ بـ 88)
app.get('/api/codes/daily-plan', (_req, res) => {
  resetDailyQuotaIfNeeded();
  res.json({
    version: APP_VERSION,
    dailyPlan: state.dailyPlan
  });
});

app.post('/api/codes/generate-88', (req, res) => {
  resetDailyQuotaIfNeeded();
  const now = Date.now();
  const cooldownMs = Number(state.dailyPlan.cooldownSeconds || 5) * 1000;

  if (now - Number(state.dailyPlan.lastGeneratedAt || 0) < cooldownMs) {
    const remainingSeconds = Math.ceil((cooldownMs - (now - state.dailyPlan.lastGeneratedAt)) / 1000);
    return res.status(429).json({
      error: 'يرجى الانتظار قبل توليد كود جديد',
      remainingSeconds
    });
  }

  if (state.dailyPlan.generatedToday >= state.dailyPlan.dailyQuota) {
    return res.status(429).json({
      error: 'تم بلوغ الحصة اليومية المحددة لتوليد الأكواد'
    });
  }

  const label = typeof req.body?.label === 'string' && req.body.label.trim() ? req.body.label.trim() : 'حساب سند';
  const code = generateNonSequential88Code();
  const record = {
    code,
    label,
    isSpecial: false,
    createdAt: new Date().toISOString()
  };

  state.dailyPlan.codes.unshift(record);
  state.dailyPlan.generatedToday += 1;
  state.dailyPlan.lastGeneratedAt = now;
  appendSyncEvent('code_generated_88', record);

  return res.status(201).json({
    version: APP_VERSION,
    record,
    dailyPlan: state.dailyPlan
  });
});

// النطاق الخاص والربط الصامت
app.post('/api/codes/assign-special', (req, res) => {
  const specialNumber = String(req.body?.number || '').trim();
  const accountId = String(req.body?.accountId || '').trim();

  if (!isSpecialNumber(specialNumber)) {
    return res.status(400).json({ error: 'الرقم خارج النطاق الخاص المسموح' });
  }
  if (!accountId) {
    return res.status(400).json({ error: 'معرف الحساب مطلوب للربط الصامت' });
  }

  const assignment = {
    number: specialNumber,
    accountId,
    displayTag: 'سند خاص',
    silentBind: true,
    assignedAt: new Date().toISOString()
  };

  state.specialAssignments[specialNumber] = assignment;
  appendSyncEvent('special_number_assigned', {
    number: specialNumber,
    displayTag: 'سند خاص',
    assignedAt: assignment.assignedAt
  });

  return res.json({
    version: APP_VERSION,
    assignment
  });
});

// الدعوات والمزامنة والإشارات الحية
app.post('/api/invites/dispatch', (req, res) => {
  const target = String(req.body?.target || '').trim();
  const channel = String(req.body?.channel || 'direct').trim();
  if (!target) {
    return res.status(400).json({ error: 'جهة الدعوة مطلوبة' });
  }

  const inviteId = crypto.randomUUID().slice(0, 8);
  const invite = {
    id: inviteId,
    target,
    channel,
    inviteUrl: `/?invite=${encodeURIComponent(inviteId)}`,
    createdAt: new Date().toISOString()
  };

  state.invites.unshift(invite);
  appendSyncEvent('invite_dispatched', invite);

  return res.status(201).json({
    version: APP_VERSION,
    invite
  });
});

app.get('/api/sync/events', (req, res) => {
  const since = Number(req.query?.since || 0);
  const events = since
    ? state.syncEvents.filter((ev) => Date.parse(ev.createdAt) > since)
    : state.syncEvents.slice(-50);

  res.json({
    version: APP_VERSION,
    events
  });
});

app.post('/api/calls/signal', (req, res) => {
  const signal = {
    callId: String(req.body?.callId || crypto.randomUUID()),
    action: String(req.body?.action || 'ping'),
    from: String(req.body?.from || 'unknown'),
    to: String(req.body?.to || 'broadcast'),
    payload: req.body?.payload || {}
  };

  broadcastWs({ event: 'call_signal', payload: signal });
  return res.json({
    version: APP_VERSION,
    ok: true,
    signal
  });
});

// مسار بث الراديو لتجنب أخطاء 404 في مشغل الصوت بالواجهة
app.get('/api/radio/stream', (req, res) => {
  const ch = String(req.query?.ch || 'sanad-main-wave');
  const streamUrls = {
    'sanad-main-wave': process.env.SANAD_RADIO_URL || '',
    'sanad-quran-makkah': process.env.SANAD_QURAN_MAKKAH_URL || '',
    'sanad-quran-cairo': process.env.SANAD_QURAN_CAIRO_URL || ''
  };
  const targetUrl = streamUrls[ch];
  if (targetUrl) {
    return res.redirect(302, targetUrl);
  }
  return res.status(204).end();
});

// رفع وفتح الملفات
app.post('/api/files/upload', (req, res) => {
  const fileName = path.basename(String(req.body?.fileName || 'sanad-file.bin'));
  const mimeType = String(req.body?.mimeType || 'application/octet-stream');
  const base64Data = String(req.body?.base64Data || '');

  if (!base64Data) {
    return res.status(400).json({ error: 'محتوى الملف مطلوب' });
  }

  const buffer = Buffer.from(base64Data, 'base64');
  const fileId = crypto.randomUUID();
  const diskPath = path.join(UPLOADS_DIR, fileId);
  fs.writeFileSync(diskPath, buffer);

  const meta = {
    id: fileId,
    fileName,
    mimeType,
    size: buffer.length,
    url: `/api/files/${fileId}`,
    uploadedAt: new Date().toISOString()
  };

  state.files[fileId] = meta;
  appendSyncEvent('file_uploaded', meta);

  return res.status(201).json({
    version: APP_VERSION,
    file: meta
  });
});

app.get('/api/files/:id', (req, res) => {
  const fileId = String(req.params.id || '');
  const meta = state.files[fileId];
  const diskPath = path.join(UPLOADS_DIR, fileId);

  if (!meta || !fs.existsSync(diskPath)) {
    return res.status(404).json({ error: 'الملف غير موجود' });
  }

  res.setHeader('Content-Type', meta.mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(meta.fileName)}"`);
  return res.sendFile(diskPath);
});

// اتصالات WebSocket المباشرة
wss.on('connection', (ws) => {
  ws.send(
    JSON.stringify({
      event: 'welcome',
      version: APP_VERSION,
      connectedAt: new Date().toISOString()
    })
  );

  ws.on('message', (raw) => {
    try {
      const incoming = JSON.parse(String(raw));
      if (incoming?.event === 'call_signal') {
        broadcastWs({ event: 'call_signal', payload: incoming.payload || {} });
      } else if (incoming?.event === 'radio_status') {
        broadcastWs({ event: 'radio_status', payload: incoming.payload || {} });
      }
    } catch (_) {
      ws.send(JSON.stringify({ event: 'error', message: 'صيغة رسالة WebSocket غير صالحة' }));
    }
  });
});

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'المسار غير موجود' });
  }
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  return res.sendFile(INDEX_FILE);
});

function shutdown(signal) {
  console.log(`[Sanad Server] Received ${signal}, persisting state and shutting down...`);
  try {
    persistState();
  } catch (err) {
    console.error('[Sanad Server] Error persisting state:', err);
  }
  wss.close(() => {
    server.close(() => {
      process.exit(0);
    });
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

server.listen(PORT, '0.0.0.0', () => {
  persistState();
  console.log(`[Sanad Server] Running version ${APP_VERSION} on port ${PORT}`);
});
