'use strict';
const fs = require('fs');
);
const crypto = require('crconst path = require('path
'ypto');
const express = require('express');

const app = express();

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = __d
irname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(ROOT_DIR, 'data');
 RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_PER_WINconst STATE_FILE = path.join(DATA_DIR, 'sanad-hub-state.json');

const OTP_TTL_MS = 5 * 60 * 1000;
cons
tDOW = 60;

const TIER_PREFIXES = {
  POP: '881',
  BET: '882',
  T3: '888',
  VIP: '8888'
};

// مخازن الحالة في الذاكرة مع دعم الحفظ الدوري الخفيف
const otpSessions = new Map();
,
      tier: 'POP',
      segment: 'STANDARD',
      acconst reservedCards = new Set(['88142910', '88881234']);
const activeCards = new Map([
  [
    '88142910',
    {
      cardNumber: '88142910',
      subscriberName: 'مشترك سند 881
'tive: true
    }
  ],
  [
    '88881234',
    {
      cardNumber: '88881234',
      subscriberName: 'VIP SANAD',
      tier: 'VIP',
      segment: 'VIP',
      active: true
    }
  ]
]);

const rateBuckets = new Map();

const radioBroadcastState = {
: 'الدولي / اليمن',
      freq  anchorStartedAt: Date.now(),
  activeFile: 'sanad-live-stream',
  channels: [
    {
      id: 'sanad-main-wave',
      category: 'sanad',
      name: 'راديو سند -- البث المتواصل',
      sub: 'بث إذاعي متواصل يتكرر تلقائياً عبر النظام',
      countr
yuency: 'بث رقمي / قمر صناعي معتمد',
      partnerName: 'راديو سند -- البث المركزي',
      enabled: true,
      mode: 'sanad-loop-sequence',
      continuous24x7: true,
      status: 'live'
    },
    {
      id: 'sanad-quran-makkah',
      category: 'quran',
      name: 'القرآن -- مكة',
y: 'quran',
      name: 'القر      sub: 'بث إذاعي متواصل',
      country: 'مكة المكرمة',
      frequency: 'بث رقمي معتمد',
      partnerName: 'قناة القرآن الكريم',
      enabled: true,
      mode: 'live-stream',
      continuous24x7: true,
      status: 'live'
    },
    {
      id: 'sanad-quran-cairo',
      catego
rآن -- القاهرة',
      sub: 'بث إذاعي متواصل',
      country: 'القاهرة',
      frequency: 'بث رقمي معتمد',
      partnerName: 'إذاعة القرآن الكريم',
      enabled: true,
      mode: 'live-stream',
      continuous24x7: true,
      status: 'live'
    }
  ]
};

const clientHubState = {
  protocolConfig: {
    messagingEnabled: true,
()
    }
  ],
  callSign    callingEnabled: true
  },
  maintenance: {
    enabled: false,
    messageAr: ''
  },
  messages: [
    {
      id: 'msg-init-1',
      threadId: 'general',
      senderId: 'SANAD-HUB',
      senderName: 'منظومة سند',
      text: 'مرحباً بك في بروتوكول سند للتواصل الآمن والراديو الدولي.',
      createdAt: new Date().toISOStrin
gals: [],
  smartPoll: {
    id: 'poll-sanad-1',
    questionAr: 'ما القناة أو الخدمة التي تفضل تطويرها أولاً في منظومة سند؟',
    options: [
      { id: 'opt-radio', labelAr: 'راديو سند الدولي (24/7)', votes: 12 },
      { id: 'opt-chat', labelAr: 'المحادثات والمكالمات المشفرة', votes: 18 },
      { id: 'opt-travel', labelAr: 'مكتب السفر والخدمات الذكية', votes: 7 }
proto    ]
  }
};

function persistHubSnapshot() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const snapshot = {
      savedAt: new Date().toISOString(),
      reservedCards: Array.from(reservedCards).slice(-1000),
      activeCards: Array.from(activeCards.entries()).slice(-500),
      clientHubState: {
       
 colConfig: clientHubState.protocolConfig,
        maintenance: clientHubState.maintenance,
        messages: clientHubState.messages.slice(-150),
        smartPoll: clientHubState.smartPoll
      },
      radioBroadcastState: {
        anchorStartedAt: radioBroadcastState.anchorStartedAt,
        activeFile: radioBroadcastState.activeFile,
        channels: radioBroadcastState.channels.slice(0, 100)
(data.r      }
    };
    fs.writeFileSync(STATE_FILE, JSON.stringify(snapshot, null, 2), 'utf8');
  } catch (_) {
    // تجاهل خطأ الكتابة في البيئات للقراءة فقط
  }
}

function loadHubSnapshot() {
  try {
    if (!fs.existsSync(STATE_FILE)) return;
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return;

    if (Array.isArra
yeservedCards)) {
      data.reservedCards.forEach((n) => {
        if (/^88\d{6}$/.test(String(n))) reservedCards.add(String(n));
      });
    }
    if (Array.isArray(data.activeCards)) {
      data.activeCards.forEach(([k, v]) => {
        if (k && v && typeof v === 'object') activeCards.set(String(k), v);
      });
    }
    if (data.clientHubState && typeof data.clientHubState === 'object') {
      if (data.clientHubState.protocolConfig) {
tPoll && typeof data.clientHubState.smartPoll === 'object') {
        clientHubState.smar        Object.assign(clientHubState.protocolConfig, data.clientHubState.protocolConfig);
      }
      if (data.clientHubState.maintenance) {
        Object.assign(clientHubState.maintenance, data.clientHubState.maintenance);
      }
      if (Array.isArray(data.clientHubState.messages) && data.clientHubState.messages.length) {
        clientHubState.messages = data.clientHubState.messages.slice(-150);
      }
      if (data.clientHubState.sma
rtPoll = data.clientHubState.smartPoll;
      }
    }
    if (data.radioBroadcastState && typeof data.radioBroadcastState === 'object') {
      if (typeof data.radioBroadcastState.anchorStartedAt === 'number') {
        radioBroadcastState.anchorStartedAt = data.radioBroadcastState.anchorStartedAt;
      }
      if (data.radioBroadcastState.activeFile) {
        radioBroadcastState.activeFile = String(data.radioBroadcastState.activeFile);
      }
      if (Array.isArray(data.radioBroadcastState.channels) && data.radioBroadcastState.channels.length) {
-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].tri        radioBroadcastState.channels = data.radioBroadcastState.channels.slice(0, 100);
      }
    }
  } catch (_) {
    // البدء بالحالة الافتراضية عند تعذّر قراءة اللقطة
  }
}

app.disable('x-powered-by');
app.use(express.json({ limit: '5mb' }));

// رؤوس أمان أساسية
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

function getClientIp(req) {
  const fwd = req.headers['x-forwarde
dm();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function isRateLimited(req, res, next) {
  const now = Date.now();
  const ip = getClientIp(req);
  const current = rateBuckets.get(ip) || { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };

  if (now > current.resetAt) {
    current.count = 0;
    current.resetAt = now + RATE_LIMIT_WINDOW_MS;
  }

  current.count += 1;
  rateBuckets.set(ip, current);

  if (current.count > RATE_LIMIT_MAX_PER_WINDOW) {
    return res.status(429).json({
      ok: false,
      error: 'RATE_LIMITED',
      message: 'تم تجاوز الحد المسموح للطلبات مؤقتاً، يرجى المحاولة بعد قليل.'
    });
  }
  return next();
t}

function toAsciiDigits(input) {
  return String(input || '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

function generateOtpCode() {
  return String(crypto.randomInt(1000, 10000));
}

function safeCodeEquals(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generate88CardNumber(tier) {
  const prefix = TIER_PREFIXES[tier] || TIER_PREFIXES.POP;
  const suffixLen = Math.max(1, 8 - prefix.length);

  for (let i = 0; i < 300; i += 1) {
    con
s maxVal = 10 ** suffixLen;
    const suffix = String(crypto.randomInt(0, maxVal)).padStart(suffixLen, '0');
    const candidate = `${prefix}${suffix}`.slice(0, 8);
    if (/^88\d{6}$/.test(candidate) && !reservedCards.has(candidate)) {
      reservedCards.add(candidate);
      return candidate;
    }
  }

  const fallback = `${prefix}${String(Date.now()).slice(-suffixLen)}`.slice(0, 8);
  reservedCards.add(fallback);
  return fallback;
}

function buildSessionKey(email, phone) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = toAsciiDigits(phone || '').replace(/[^\d+]/g, '');
  return `${cleanEmail}|${cleanPhone}`;
h}

function resolveHtmlFile(filename) {
  const safeName = path.basename(String(filename || ''));
  if (!safeName || safeName !== filename) return null;

  const candidateDirs = [
    PUBLIC_DIR,
    ROOT_DIR,
    path.resolve(ROOT_DIR, '..', 'public'),
    path.resolve(ROOT_DIR, '..', '..'),
    path.resolve(ROOT_DIR, '..', '..', 'public')
  ];

  for (const dir of candidateDirs) {
    const resolvedDir = path.resolve(dir);
    const fullPath = path.resolve(resolvedDir, safeName);
    if (fullPath.startsWith(resolvedDir + path.sep) && fs.existsSync(fullPath)) {
      return fullPath;
    }
  }
  return null;
}

// فحص جاهزية الخادم
app.get('/api/heal
t', (req, res) => {
  res.json({
    ok: true,
    service: 'SANAD-HUB',
    timestamp: new Date().toISOString(),
    reservedCount: reservedCards.size,
    activeCardsCount: activeCards.size
  });
});

// طلب أو تجديد رمز تحقق لمدة 5 دقائق
app.post('/api/auth/request-otp', isRateLimited, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const email = String(body.email || '').trim();
  const phone = toAsciiDigits(body.phone || '').trim();
  const channel = ['email', 'phone_msg', 'sms', 'central_call'].includes(body.channel)
    ? body.channel
    : 'email';

  if (!email && !phone) {
    return res.status(400).json({
dy === 'object'       ok: false,
      error: 'MISSING_CONTACT',
      message: 'يرجى إدخال البريد الإلكتروني أو رقم الهاتف.'
    });
  }

  const sessionKey = buildSessionKey(email, phone);
  const code = generateOtpCode();
  const expiresAt = Date.now() + OTP_TTL_MS;

  otpSessions.set(sessionKey, {
    code,
    channel,
    expiresAt,
    attempts: 0
  });

  // يُرسل الكود عبر القناة المعتمدة ولا يُعاد في جسم الاستجابة
  return res.json({
    ok: true,
    channel,
    expiresInSec: 300,
    expiresAt
  });
});

// التحقق من الكود وإصدار بطاقة 88 المكونة من 8 خانات
app.post('/api/auth/verify-card', isRateLimited, (req, res) => {
  const body = req.body && typeof req.b
o? req.body : {};
  const email = String(body.email || '').trim();
  const phone = toAsciiDigits(body.phone || '').trim();
  const code = toAsciiDigits(body.code || '').replace(/\D/g, '');
  const tier = TIER_PREFIXES[body.tier] ? body.tier : 'POP';

  const sessionKey = buildSessionKey(email, phone);
  const session = otpSessions.get(sessionKey);

  if (!session) {
    return res.status(400).json({
      ok: false,
      error: 'OTP_NOT_FOUND',
      message: 'يرجى طلب رمز التحقق أولاً.'
    });
  }

  if (Date.now() > session.expiresAt) {
    otpSessions.delete(sessionKey);
    return res.status(400).json({
      ok: false,
      error: 'OTP_EXPIRED',
      message: 'انتهت صلاحية رمز التحقق، يرجى طلب رمز جديد.'
ue
  })    });
  }

  if (session.attempts >= 6) {
    otpSessions.delete(sessionKey);
    return res.status(429).json({
      ok: false,
      error: 'TOO_MANY_ATTEMPTS',
      message: 'تم تجاوز محاولات التحقق المسموحة، يرجى طلب رمز جديد.'
    });
  }

  if (!/^\d{4}$/.test(code) || !safeCodeEquals(code, session.code)) {
    session.attempts += 1;
    return res.status(400).json({
      ok: false,
      error: 'INVALID_OTP',
      message: 'رمز التحقق غير صحيح.'
    });
  }

  otpSessions.delete(sessionKey);
  const cardNumber = generate88CardNumber(tier);
  activeCards.set(cardNumber, {
    cardNumber,
    subscriberName: `مشترك ${cardNumber}`,
    tier,
    segment: tier === 'VIP' ? 'VIP' : 'STANDARD',
    active: t
r;
  persistHubSnapshot();

  return res.json({
    ok: true,
    cardNumber,
    tier,
    prefix: TIER_PREFIXES[tier]
  });
});

// التحقق من بطاقة المشترك في واجهة العملاء (/client)
app.post('/api/cards/verify', isRateLimited, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const cardNumber = toAsciiDigits(body.cardNumber || '').trim();

  if (!cardNumber) {
    return res.status(400).json({
      ok: false,
      error: 'MISSING_CARD',
      message: 'يرجى إدخال رقم البطاقة.'
    });
  }

  let card = activeCards.get(cardNumber);
  if (!card && /^88\d{6}$/.test(cardNumber)) {
    const inferredTier = cardNumber.startsWith('8888')
      ? 'VIP'
      : (cardNumber.startsWith('888') ? 'T3' : (cardNumber.startsWith('882') ? 'BET' : 'POP'));
ubState.smar    card = {
      cardNumber,
      subscriberName: `مشترك ${cardNumber}`,
      tier: inferredTier,
      segment: inferredTier === 'VIP' ? 'VIP' : 'STANDARD',
      active: true
    };
    activeCards.set(cardNumber, card);
    reservedCards.add(cardNumber);
    persistHubSnapshot();
  }

  if (!card) {
    return res.status(404).json({
      ok: false,
      error: 'CARD_NOT_FOUND',
      message: 'رقم البطاقة غير مسجل أو غير مفعّل.'
    });
  }

  return res.json({
    ok: true,
    card
  });
});

// قراءة حالة البروتوكول والرسائل والاستطلاع
app.get('/api/state', (req, res) => {
  return res.json({
    ok: true,
    protocolConfig: clientHubState.protocolConfig,
    maintenance: clientHubState.maintenance,
    messages: clientHubState.messages.slice(-120),
    smartPoll: client
HtPoll
  });
});

// إرسال رسالة أو مرفق أو طلب سفر
app.post('/api/messages/send', isRateLimited, (req, res) => {
  if (!clientHubState.protocolConfig.messagingEnabled) {
    return res.status(403).json({
      ok: false,
      error: 'MESSAGING_DISABLED',
      message: 'المراسلة متوقفة مؤقتاً من الإدارة.'
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const threadId = String(body.threadId || 'general').trim() || 'general';
  const senderId = String(body.senderId || 'guest').trim() || 'guest';
  const senderName = String(body.senderName || senderId).trim() || senderId;
  const text = String(body.text || '').trim();
  const attachmentUrl = String(body.attachmentUrl || '').trim();
  const attachmentName = String(body.attachmentName || '').trim();
  const attachmentType = String(body.attachmentType || '').trim();

  if (!text && !attachmentUrl) {
    return res.status(400).json({
      ok: false,
      error: 'EMPTY_PAYLOAD',
      message: 'الرسالة أو المرفق فارغ.'
    });
  }

  const msg = {
    id: `msg-${Date.now()}-${crypto.randomInt(100, 999)}`,
    threadId,
    senderId,
    senderName,
    text,
    ...(attachmentUrl ? { attachmentUrl, attachmentName, attachmentType } : {}),
    createdAt: new Date().toISOString()
  };

  clientHubState.messages.push(msg);
  if (clientHubState.messages.length > 300) {
    clientHubState.messages.splice(0, clientHubState.messages.length - 300);
  }
  persistHubSnapshot();

  return res.json({
    ok: true,
    message: msg
  });
});

// إرسال إشارة مكالمة
app.post('/api/calls/signal', isRateLimited, (req, res) => {
  if (!clientHubState.protocolConfig.callingEnabled) {
    return res.status(403).json({
      ok: false
,
      error: 'CALLING_DISABLED',
      message: 'المكالمات متوقفة مؤقتاً من الإدارة.'
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const signal = {
    id: `call-${Date.now()}`,
    from: String(body.from || '').trim(),
    to: String(body.to || '').trim(),
    callKind: body.callKind === 'video' ? 'video' : 'audio',
    action: body.action === 'end' ? 'end' : 'start',
    createdAt: new Date().toISOString()
  };

  clientHubState.callSignals.push(signal);
  if (clientHubState.callSignals.length > 100) {
    clientHubState.callSignals.splice(0, clientHubState.callSignals.length - 100);
  }

  return res.json({
    ok: true,
    signal
  });
});

// التصويت في الاستطلاع الذكي
app.post('/api/poll/vote', isRateLimited, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const optionId = String(body.optionId || '').trim();
.post('/api/radio/playlist', isRateLimited, (req, res) => {
  const body = req.bo  const target = clientHubState.smartPoll.options.find((o) => o.id === optionId);
  if (!target) {
    return res.status(404).json({ ok: false, error: 'خيار التصويت غير موجود.' });
  }
  target.votes = Number(target.votes || 0) + 1;
  persistHubSnapshot();
  return res.json({ ok: true, smartPoll: clientHubState.smartPoll });
});

// قراءة ساعة البث الموحّدة وحالة القناة
app.get('/api/radio/live-state', (req, res) => {
  const ch = String(req.query.ch || 'sanad-main-wave').trim() || 'sanad-main-wave';
  const elapsedSec = Math.max(0, Math.floor((Date.now() - radioBroadcastState.anchorStartedAt) / 1000));
  return res.json({
    ok: true,
    ch,
    positionSec: elapsedSec,
    activeFile: radioBroadcastState.activeFile,
    anchorStartedAt: radioBroadcastState.anchorStartedAt,
    channelsCount: radioBroadcastState.channels.length
  });
});

// حفظ قائمة القنوات وإعادة ضبط ساعة البث الموحّدة (24/7)
ap
pdy && typeof req.body === 'object' ? req.body : {};
  const incomingChannels = Array.isArray(body.channels) ? body.channels : null;
  const resetAnchor = Boolean(body.resetAnchor);

  if (incomingChannels) {
    radioBroadcastState.channels = incomingChannels.slice(0, 100).map((ch, idx) => ({
      id: String(ch?.id || `ch-${idx + 1}`),
      category: String(ch?.category || 'sanad'),
      name: String(ch?.name || `قناة ${idx + 1}`),
      sub: String(ch?.sub || ''),
      country: String(ch?.country || 'دولي'),
      frequency: String(ch?.frequency || 'بث مباشر معتمد'),
      partnerName: String(ch?.partnerName || ch?.name || 'منظومة سند'),
      enabled: ch?.enabled !== false,
      mode: String(ch?.mode || 'live-stream'),
      continuous24x7: ch?.continuous24x7 !== false,
      status: String(ch?.status || 'live')
    }));
  }

  if (resetAnchor) {
    radioBroadcastState.anchorStartedAt = Date.now();
    radioBroadcastState.activeFile = 'sanad-24x7-anchor';
  }

  persistHubSnapshot();
Math.PI * 440 * t)   return res.json({
    ok: true,
    resetAnchor,
    anchorStartedAt: radioBroadcastState.anchorStartedAt,
    activeFile: radioBroadcastState.activeFile,
    channelsCount: radioBroadcastState.channels.length
  });
});

// توليد موجة صوتية WAV قصيرة احتياطية عند عدم توفر رابط بث خارجي
function createFallbackWavBuffer(seconds = 2, sampleRate = 8000) {
  const numSamples = seconds * sampleRate;
  const dataSize = numSamples;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate, 28);
  buffer.writeUInt16LE(1, 32);
  buffer.writeUInt16LE(8, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i += 1) {
    const t = i / sampleRate;
    const tone = Math.sin(2 *
 * 6;
    buffer.writeUInt8(Math.max(0, Math.min(255, Math.round(128 + tone))), 44 + i);
  }
  return buffer;
}

const FALLBACK_WAV = createFallbackWavBuffer(2, 8000);

// مسار البث الإذاعي (راديو سند / القرآن)
app.get('/api/radio/stream', async (req, res) => {
  const ch = String(req.query.ch || 'sanad-main-wave');
  const forceWav = String(req.query.format || '') === 'wav';

  const upstreamMap = {
    'sanad-main-wave': process.env.SANAD_RADIO_URL || '',
    'snd-01': process.env.SANAD_RADIO_URL || '',
    'sanad-quran-makkah': process.env.MAKKAH_QURAN_URL || '',
    'quran-makkah': process.env.MAKKAH_QURAN_URL || '',
    'qrn-02': process.env.MAKKAH_QURAN_URL || process.env.QURAN_LIVE_URL || '',
    'sanad-quran-cairo': process.env.CAIRO_QURAN_URL || '',
    'quran-cairo': process.env.CAIRO_QURAN_URL || ''
  };

  const upstreamUrl = !forceWav ? (upstreamMap[ch] || '') : '';
  if (upstreamUrl && typeof fetch === 'function') {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
e(express.static(PUBLIC_DIR));
}
app.use(express.static(ROOT_DIR, { index: false }      const upstreamRes = await fetch(upstreamUrl, { signal: controller.signal });
      clearTimeout(timer);

      if (upstreamRes.ok && upstreamRes.body) {
        const contentType = upstreamRes.headers.get('content-type') || 'audio/mpeg';
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'no-store');
        const reader = upstreamRes.body.getReader();
        req.on('close', () => {
          try { reader.cancel(); } catch (_) {}
        });

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && !res.writableEnded) {
            res.write(Buffer.from(value));
          }
        }
        return res.end();
      }
    } catch (_) {
      // الانتقال للموجة الاحتياطية عند تعذّر الوصول للمصدر الخارجي
    }
  }

  res.setHeader('Content-Type', 'audio/wav');
  res.setHeader('Cache-Control', 'no-store');
  return res.send(FALLBACK_WAV);
});

// تقديم الملفات الثابتة من مجلد public أو جذر المشروع
if (fs.existsSync(PUBLIC_DIR)) {
  app.u
s));

// مسار مباشر لصفحة العملاء
app.get('/client', (req, res) => {
  const clientFile = resolveHtmlFile('client.html');
  if (clientFile) return res.sendFile(clientFile);
  const indexFile = resolveHtmlFile('index.html');
  if (indexFile) return res.sendFile(indexFile);
  return res.status(404).send('Client page not found');
});

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ ok: false, error: 'NOT_FOUND' });
  }
  const indexFile = resolveHtmlFile('index.html');
  if (!indexFile) {
    return res.status(404).send('SANAD index.html not found');
  }
  return res.sendFile(indexFile);
});

// معالج أخطاء عام لمنع تسريب تفاصيل داخلية
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  return res.status(500).json({
    ok: false,
    error: 'INTERNAL_SERVER_ERROR',
    message: 'حدث خطأ داخلي في الخادم.'
  });
});

// تنظيف دوري لعدادات المعدل القديمة
setInterval(() => {
  const now = Date.now();
  for (const [ip, bucket] of rateBuckets.entries()) {
    if (!bucket || now > bucket.resetAt + RATE_LIMIT_WINDOW_MS) {
      rateBuckets.delete(ip);
    }
  }
}, RATE_LIMIT_WINDOW_MS);

loadHubSnapshot();

app.listen(PORT, () => {
  console.log(`SANAD server listening on port ${PORT}`);
});