'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const express = require('express');

const app = express();

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const STORE_FILE_PATH = path.resolve(
  process.env.SANAD_STORE_PATH || path.join(ROOT_DIR, 'sanad-store.json')
);
const STUDIO_STORAGE_ROOT = path.resolve(
  process.env.SANAD_STUDIO_STORAGE || path.join(ROOT_DIR, 'studio-uploads')
);

const PROTOCOL_META = {
  brand: 'SANAD',
  nameAr: 'سند',
  protocol: 'SANAD-GLOBAL-PROTOCOL',
  version: '2050.1-GEN',
  continents: [
    'Africa',
    'Asia',
    'Europe',
    'North America',
    'South America',
    'Oceania',
    'Antarctica (Research)'
  ],
  languages: ['ar', 'en', 'zh', 'fr', 'es', 'ru', 'tr', 'hi', 'de', 'pt']
};

const OTP_TTL_MS = 5 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_PER_WINDOW = 60;
const PRESENCE_TIMEOUT_MS = 90 * 1000;

const TIER_PREFIXES = {
  POP: '881',
  BET: '882',
  T3: '888',
  VIP: '8888'
};

// مخزن مؤقت في الذاكرة + حفظ دائم على sanad-store.json
const otpSessions = new Map();
const reservedCards = new Set(['88142910', '88881234']);

const activeCards = new Map([
  [
    '88142910',
    {
      cardNumber: '88142910',
      subscriberName: 'SANAD 88142910',
      tier: 'POP',
      segment: 'STANDARD',
      active: true,
      continent: 'Asia',
      language: 'ar',
      updatedAt: new Date().toISOString()
    }
  ],
  [
    '88881234',
    {
      cardNumber: '88881234',
      subscriberName: 'VIP SANAD',
      tier: 'VIP',
      segment: 'VIP',
      active: true,
      continent: 'Global',
      language: 'en',
      updatedAt: new Date().toISOString()
    }
  ]
]);

// تتبع الحضور اللحظي (متصل / غير متصل)
const presenceMap = new Map();
const rateBuckets = new Map();
const wsClients = new Set();

// حالة البث الإذاعي الموحّد وساعة البث (24/7)
const radioBroadcastState = {
  anchorStartedAt: Date.now(),
  activeFile: 'sanad-live-stream',
  channels: [
    {
      id: 'sanad-main-wave',
      category: 'sanad',
      name: 'SANAD RADIO -- 24/7 Global Stream',
      sub: 'بث إذاعي متواصل عربي وعالمي عبر منظومة SANAD',
      country: 'Global / MENA',
      frequency: 'SANAD-SAT / IP-STREAM',
      partnerName: 'SANAD CENTRAL BROADCAST',
      enabled: true,
      mode: 'sanad-loop-sequence',
      continuous24x7: true,
      status: 'live'
    }
  ]
};

// حالة البروتوكول والغرف المغلقة والفاكس والزراعة والحج والعمرة والتنقل وسجل رفع استوديو سند
const clientHubState = {
  protocolConfig: {
    messagingEnabled: true,
    callingEnabled: true,
    faxEnabled: true,
    agroPrayerEnabled: true,
    mobilityEnabled: true,
    guestPreSubscriptionMode: true,
    e2eeEnabled: true,
    defaultRecordingPolicy: 'mutual' // 'sender_only' | 'mutual' | 'disabled'
  },
  maintenance: {
    enabled: false,
    messageAr: ''
  },
  closedRooms: [
    {
      id: 'room-sanad-core',
      title: 'SANAD Command & Closed Circle',
      visibility: 'closed',
      accessType: 'card-gated',
      recordingPolicy: 'mutual',
      e2ee: true,
      members: ['88142910', '88881234'],
      createdBy: '88881234',
      createdAt: new Date().toISOString()
    }
  ],
  messages: [
    {
      id: 'msg-init-1',
      threadId: 'general',
      roomType: 'open',
      senderId: 'SANAD-HUB',
      senderName: 'SANAD',
      text: 'مرحباً بك في بروتوكول SANAD الدولي الموحّد.',
      recordingPolicy: 'mutual',
      deliveryStatus: 'delivered',
      e2ee: true,
      createdAt: new Date().toISOString()
    }
  ],
  faxes: [
    {
      id: 'fax-init-1',
      fromNumber: '88881234',
      toNumber: '88142910',
      subject: 'SANAD Official Dispatch Protocol',
      documentName: 'sanad-protocol-brief.pdf',
      status: 'delivered',
      direction: 'outbound',
      createdAt: new Date().toISOString()
    }
  ],
  agroPrayerLogs: [],
  mobilityBookings: [
    {
      id: 'mob-init-1',
      serviceType: 'umrah', // 'hajj' | 'umrah' | 'ride_sanad'
      riderCard: '88142910',
      pickup: 'مكة المكرمة / نقطة التجمع',
      dropoff: 'المسجد الحرام / الميقات',
      status: 'scheduled',
      notes: 'مسار الحج والعمرة والتنقل الذكي في SANAD',
      createdAt: new Date().toISOString()
    }
  ],
  callSignals: [],
  studioUploads: [],
  smartPoll: {
    id: 'poll-sanad-1',
    questionAr: 'ما المسار الأول الذي تفضل تطويره في منظومة SANAD؟',
    options: [
      { id: 'opt-rooms', labelAr: 'الغرف المغلقة والتشفير وخيارات التسجيل', votes: 21 },
      { id: 'opt-mobility', labelAr: 'خدمة الحج والعمرة والتنقل (SANAD Mobility)', votes: 16 },
      { id: 'opt-agro-fax', labelAr: 'الفاكس الرقمي ومواقيت الصلاة والزراعة', votes: 14 }
    ]
  }
};

let saveTimer = null;

function buildStoreSnapshot() {
  return {
    savedAt: new Date().toISOString(),
    protocolMeta: PROTOCOL_META,
    reservedCards: Array.from(reservedCards),
    activeCards: Array.from(activeCards.entries()),
    radioBroadcastState,
    clientHubState
  };
}

function writeStoreNow() {
  try {
    const dir = path.dirname(STORE_FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(STORE_FILE_PATH, JSON.stringify(buildStoreSnapshot(), null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to write sanad-store.json:', err.message);
  }
}

function scheduleSaveStore() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    writeStoreNow();
  }, 150);
}

function loadStoreFromDisk() {
  try {
    if (!fs.existsSync(STORE_FILE_PATH)) {
      writeStoreNow();
      return;
    }
    const raw = fs.readFileSync(STORE_FILE_PATH, 'utf8');
    if (!raw || !raw.trim()) return;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return;

    if (Array.isArray(data.reservedCards)) {
      data.reservedCards.forEach((c) => {
        if (c) reservedCards.add(String(c));
      });
    }

    if (Array.isArray(data.activeCards)) {
      data.activeCards.forEach((entry) => {
        if (Array.isArray(entry) && entry[0] && entry[1] && typeof entry[1] === 'object') {
          activeCards.set(String(entry[0]), entry[1]);
          reservedCards.add(String(entry[0]));
        }
      });
    }

    if (data.radioBroadcastState && typeof data.radioBroadcastState === 'object') {
      if (typeof data.radioBroadcastState.anchorStartedAt === 'number') {
        radioBroadcastState.anchorStartedAt = data.radioBroadcastState.anchorStartedAt;
      }
      if (typeof data.radioBroadcastState.activeFile === 'string') {
        radioBroadcastState.activeFile = data.radioBroadcastState.activeFile;
      }
      if (Array.isArray(data.radioBroadcastState.channels) && data.radioBroadcastState.channels.length) {
        radioBroadcastState.channels = data.radioBroadcastState.channels;
      }
    }

    if (data.clientHubState && typeof data.clientHubState === 'object') {
      if (data.clientHubState.protocolConfig && typeof data.clientHubState.protocolConfig === 'object') {
        clientHubState.protocolConfig = {
          ...clientHubState.protocolConfig,
          ...data.clientHubState.protocolConfig
        };
      }
      if (data.clientHubState.maintenance && typeof data.clientHubState.maintenance === 'object') {
        clientHubState.maintenance = {
          enabled: Boolean(data.clientHubState.maintenance.enabled),
          messageAr: String(data.clientHubState.maintenance.messageAr || '')
        };
      }
      if (Array.isArray(data.clientHubState.closedRooms) && data.clientHubState.closedRooms.length) {
        clientHubState.closedRooms = data.clientHubState.closedRooms.slice(-100);
      }
      if (Array.isArray(data.clientHubState.messages) && data.clientHubState.messages.length) {
        clientHubState.messages = data.clientHubState.messages.slice(-400);
      }
      if (Array.isArray(data.clientHubState.faxes) && data.clientHubState.faxes.length) {
        clientHubState.faxes = data.clientHubState.faxes.slice(-200);
      }
      if (Array.isArray(data.clientHubState.agroPrayerLogs)) {
        clientHubState.agroPrayerLogs = data.clientHubState.agroPrayerLogs.slice(-100);
      }
      if (Array.isArray(data.clientHubState.mobilityBookings) && data.clientHubState.mobilityBookings.length) {
        clientHubState.mobilityBookings = data.clientHubState.mobilityBookings.slice(-200);
      }
      if (Array.isArray(data.clientHubState.callSignals)) {
        clientHubState.callSignals = data.clientHubState.callSignals.slice(-150);
      }
      if (Array.isArray(data.clientHubState.studioUploads)) {
        clientHubState.studioUploads = data.clientHubState.studioUploads.slice(-200);
      }
      if (
        data.clientHubState.smartPoll &&
        typeof data.clientHubState.smartPoll === 'object' &&
        Array.isArray(data.clientHubState.smartPoll.options) &&
        data.clientHubState.smartPoll.options.length
      ) {
        clientHubState.smartPoll = data.clientHubState.smartPoll;
      }
    }
  } catch (err) {
    console.error('Failed to load sanad-store.json:', err.message);
  }
}

loadStoreFromDisk();

// إطار WebSocket مدمج بدون اعتماد خارجي
function encodeWsTextFrame(text) {
  const payload = Buffer.from(String(text), 'utf8');
  const len = payload.length;

  if (len < 126) {
    const header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = len;
    return Buffer.concat([header, payload]);
  }
  if (len < 65536) {
    const header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
    return Buffer.concat([header, payload]);
  }
  const header = Buffer.alloc(10);
  header[0] = 0x81;
  header[1] = 127;
  header.writeBigUInt64BE(BigInt(len), 2);
  return Buffer.concat([header, payload]);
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

function broadcastEvent(payloadObj) {
  const frame = encodeWsTextFrame(JSON.stringify(payloadObj));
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

function touchPresence(identityId, status = 'online', meta = {}) {
  const cleanId = String(identityId || '').trim();
  if (!cleanId) return null;
  const record = {
    identityId: cleanId,
    status: ['online', 'away', 'offline'].includes(status) ? status : 'online',
    lastSeenAt: new Date().toISOString(),
    lastSeenMs: Date.now(),
    continent: String(meta.continent || 'Global'),
    language: String(meta.language || 'ar'),
    typingIn: meta.typingIn ? String(meta.typingIn) : null
  };
  presenceMap.set(cleanId, record);
  broadcastEvent({ type: 'presence_updated', presence: record });
  return record;
}

function getPresenceSnapshot() {
  const now = Date.now();
  const list = [];
  for (const [id, item] of presenceMap.entries()) {
    const isOnline = item.status === 'online' && now - item.lastSeenMs <= PRESENCE_TIMEOUT_MS;
    list.push({
      identityId: id,
      status: isOnline ? item.status : 'offline',
      lastSeenAt: item.lastSeenAt,
      continent: item.continent,
      language: item.language,
      typingIn: item.typingIn
    });
  }
  return list;
}

app.disable('x-powered-by');
app.use(express.json({ limit: '25mb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-SANAD-Protocol', `${PROTOCOL_META.protocol}/${PROTOCOL_META.version}`);
  next();
});

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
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
}

function toAsciiDigits(input) {
  return String(input || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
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
    const maxVal = 10 ** suffixLen;
    const suffix = String(crypto.randomInt(0, maxVal)).padStart(suffixLen, '0');
    const candidate = `${prefix}${suffix}`.slice(0, 8);
    if (/^88\d{6}$/.test(candidate) && !reservedCards.has(candidate)) {
      reservedCards.add(candidate);
      scheduleSaveStore();
      return candidate;
    }
  }

  const fallback = `${prefix}${String(Date.now()).slice(-suffixLen)}`.slice(0, 8);
  reservedCards.add(fallback);
  scheduleSaveStore();
  return fallback;
}

function buildSessionKey(email, phone) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = toAsciiDigits(phone || '').replace(/[^\d+]/g, '');
  return `${cleanEmail}|${cleanPhone}`;
}

function sanitizeSegment(seg) {
  return String(seg || '')
    .replace(/\\/g, '/')
    .split('/')
    .map((p) => p.trim().replace(/[^a-zA-Z0-9._\-\u0600-\u06FF]/g, '_'))
    .filter((p) => p && p !== '.' && p !== '..')
    .join('/');
}

function writeStudioItemToDisk(folderName, fileName, content) {
  const safeFolder = sanitizeSegment(folderName || 'root') || 'root';
  const safeFile = path.basename(String(fileName || 'unnamed-file'));
  if (!safeFile || safeFile === '.' || safeFile === '..') {
    throw new Error('INVALID_FILE_NAME');
  }

  const baseDir = path.resolve(STUDIO_STORAGE_ROOT, safeFolder);
  if (!baseDir.startsWith(path.resolve(STUDIO_STORAGE_ROOT))) {
    throw new Error('PATH_TRAVERSAL_BLOCKED');
  }

  fs.mkdirSync(baseDir, { recursive: true });
  const targetFile = path.resolve(baseDir, safeFile);
  if (!targetFile.startsWith(baseDir + path.sep)) {
    throw new Error('PATH_TRAVERSAL_BLOCKED');
  }

  if (typeof content === 'string') {
    if (content.startsWith('data:')) {
      const commaIdx = content.indexOf(',');
      const metaPart = commaIdx >= 0 ? content.slice(0, commaIdx) : '';
      const rawBody = commaIdx >= 0 ? content.slice(commaIdx + 1) : '';
      if (metaPart.includes(';base64')) {
        fs.writeFileSync(targetFile, Buffer.from(rawBody, 'base64'));
      } else {
        fs.writeFileSync(targetFile, decodeURIComponent(rawBody), 'utf8');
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

function resolveHtmlFile(primaryName, fallbackName = null) {
  const namesToTry = [primaryName, fallbackName].filter(Boolean);
  const candidateDirs = [
    PUBLIC_DIR,
    ROOT_DIR,
    path.resolve(ROOT_DIR, 'studio-web'),
    path.resolve(ROOT_DIR, '..', 'public'),
    path.resolve(ROOT_DIR, '..'),
    path.resolve(ROOT_DIR, '..', 'studio-web')
  ];

  for (const filename of namesToTry) {
    const safeName = path.basename(String(filename || ''));
    if (!safeName || safeName !== filename) continue;

    for (const dir of candidateDirs) {
      const resolvedDir = path.resolve(dir);
      const fullPath = path.resolve(resolvedDir, safeName);
      if (fullPath.startsWith(resolvedDir + path.sep) && fs.existsSync(fullPath)) {
        return fullPath;
      }
    }
  }
  return null;
}

function sendHtmlNoCache(res, filePath) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  return res.sendFile(filePath);
}

// فحص جاهزية الخادم والبروتوكول
app.get(['/api/health', '/healthz', '/api/protocol'], (req, res) => {
  res.json({
    ok: true,
    service: PROTOCOL_META.brand,
    protocol: PROTOCOL_META,
    timestamp: new Date().toISOString(),
    reservedCount: reservedCards.size,
    activeCardsCount: activeCards.size,
    wsClientsCount: wsClients.size,
    studioUploadsCount: clientHubState.studioUploads.length,
    storeFile: path.basename(STORE_FILE_PATH)
  });
});

// صفحة مركز الرفع الهندسي في استوديو سند (إرفاق مجلد / إرفاق ملف)
app.get('/studio/upload', (req, res) => {
  const uploadPage = resolveHtmlFile('sanad-studio-upload-hub.html', 'upload-hub.html');
  if (uploadPage) return sendHtmlNoCache(res, uploadPage);

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(`<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>استوديو سند — مركز الرفع الهندسي</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 16px; background: #0b1018; color: #f3f6fb; font-family: Tahoma, Arial, sans-serif; line-height: 1.6; }
    .wrap { max-width: 920px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
    .card { background: #121a26; border: 1px solid rgba(255,255,255,0.12); border-radius: 14px; padding: 16px; }
    .row { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px; margin-bottom: 12px; }
    label { display: block; font-size: 13px; font-weight: 700; margin-bottom: 4px; }
    input, select { width: 100%; padding: 10px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.14); background: #182334; color: #fff; }
    .btns { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 8px; }
    button { border: none; border-radius: 10px; padding: 10px 16px; font-weight: 700; cursor: pointer; }
    .b-folder { background: #f5b942; color: #181103; }
    .b-file { background: #38bdf8; color: #06141d; }
    .b-save { background: #25d366; color: #06130b; }
    .list { margin-top: 10px; display: flex; flex-direction: column; gap: 8px; }
    .item { background: #182334; border: 1px solid rgba(255,255,255,0.1); border-radius: 10px; padding: 10px; font-size: 13px; }
    .status { margin-top: 10px; padding: 10px; border-radius: 10px; background: rgba(56,189,248,0.14); font-size: 13px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h2 style="margin:0 0 6px">استوديو سند — مركز الرفع الهندسي للمجلدات والملفات</h2>
      <div style="color:#9fb0c7;font-size:13px">تسمية واضحة باسم المجلد واسم الملف عبر «إرفاق مجلد» و«إرفاق ملف» وحفظ آمن على الخادم.</div>
    </div>
    <div class="card">
      <div class="row">
        <div>
          <label for="folderName">اسم المجلد</label>
          <input id="folderName" type="text" value="public" placeholder="مثال: public أو server" />
        </div>
        <div>
          <label for="fileName">اسم الملف الواضح</label>
          <input id="fileName" type="text" placeholder="مثال: index.html أو server.js" />
        </div>
        <div>
          <label for="targetPath">الفرع / المسار المستهدف</label>
          <input id="targetPath" type="text" value="main / sanad-unified-studio" />
        </div>
      </div>
      <div class="btns">
        <button type="button" class="b-folder" id="btnFolder">📁 إرفاق مجلد</button>
        <button type="button" class="b-file" id="btnFile">📄 إرفاق ملف</button>
        <button type="button" class="b-save" id="btnSave">🚀 اعتماد وحفظ الحزمة</button>
      </div>
      <input type="file" id="inpFolder" webkitdirectory directory multiple style="display:none" />
      <input type="file" id="inpFile" multiple style="display:none" />
      <div class="status" id="statusBox">اختر «إرفاق مجلد» أو «إرفاق ملف» لبدء التجهيز.</div>
      <div class="list" id="queueBox"></div>
    </div>
  </div>
  <script>
    (function () {
      const queue = [];
      const inpFolder = document.getElementById('inpFolder');
      const inpFile = document.getElementById('inpFile');
      const folderNameEl = document.getElementById('folderName');
      const fileNameEl = document.getElementById('fileName');
      const targetPathEl = document.getElementById('targetPath');
      const queueBox = document.getElementById('queueBox');
      const statusBox = document.getElementById('statusBox');

      function readAsDataUrl(file) {
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => resolve('');
          reader.readAsDataURL(file);
        });
      }

      async function addFiles(fileList, isFolder) {
        const files = Array.from(fileList || []);
        if (!files.length) return;
        const baseFolder = (folderNameEl.value || '').trim() || 'root';
        const customFile = (fileNameEl.value || '').trim();

        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          const rel = isFolder && f.webkitRelativePath ? f.webkitRelativePath : f.name;
          const parts = rel.split('/').filter(Boolean);
          const detectedFolder = parts.length > 1 ? parts.slice(0, -1).join('/') : baseFolder;
          const finalFolder = isFolder ? (baseFolder ? `${baseFolder}/${detectedFolder}` : detectedFolder) : baseFolder;
          const origName = parts[parts.length - 1] || f.name;
          const finalName = !isFolder && customFile && files.length === 1 ? customFile : origName;
          const contentDataUrl = f.size <= 4 * 1024 * 1024 ? await readAsDataUrl(f) : '';

          queue.push({
            id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            sourceType: isFolder ? 'folder' : 'file',
            folderName: finalFolder,
            fileName: finalName,
            logicalPath: `${finalFolder}/${finalName}`.replace(/\/+/g, '/'),
            sizeBytes: Number(f.size || 0),
            contentDataUrl
          });
        }
        renderQueue();
        statusBox.textContent = `تمت إضافة ${files.length} عنصر باسم المجلد واسم الملف.`;
      }

      function renderQueue() {
        if (!queue.length) {
          queueBox.innerHTML = '<div style="color:#9fb0c7;font-size:13px">لا توجد عناصر في القائمة حالياً.</div>';
          return;
        }
        queueBox.innerHTML = queue.map((q) => (
          `<div class="item"><strong>${q.sourceType === 'folder' ? '📁' : '📄'} ${q.fileName}</strong> — مجلد: <b>${q.folderName}</b> — مسار: <code>${q.logicalPath}</code> (${q.sizeBytes} بايت)</div>`
        )).join('');
      }

      document.getElementById('btnFolder').onclick = () => { inpFolder.value = ''; inpFolder.click(); };
      document.getElementById('btnFile').onclick = () => { inpFile.value = ''; inpFile.click(); };
      inpFolder.onchange = (e) => addFiles(e.target.files, true);
      inpFile.onchange = (e) => addFiles(e.target.files, false);

      document.getElementById('btnSave').onclick = async () => {
        if (!queue.length) {
          statusBox.textContent = 'أرفق مجلداً أو ملفاً أولاً.';
          return;
        }
        try {
          const res = await fetch('/api/studio/upload-manifest', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              target: (targetPathEl.value || '').trim() || 'main',
              items: queue
            })
          });
          const data = await res.json();
          if (res.ok && data.ok) {
            statusBox.textContent = `تم حفظ واعتماد ${data.savedCount} عنصر على الخادم بنجاح.`;
          } else {
            statusBox.textContent = data.message || 'تعذر حفظ الحزمة.';
          }
        } catch (err) {
          statusBox.textContent = 'خطأ في الاتصال بخادم الاستوديو أثناء الحفظ.';
        }
      };

      renderQueue();
    })();
  </script>
</body>
</html>`);
});

// مسار اعتماد وحفظ حزم المجلدات والملفات من استوديو سند دون تقطّع
app.post('/api/studio/upload-manifest', isRateLimited, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const target = String(body.target || 'main / sanad-unified-studio').trim();
  const rawItems = Array.isArray(body.items) ? body.items : [];

  if (!rawItems.length) {
    return res.status(400).json({
      ok: false,
      error: 'EMPTY_MANIFEST',
      message: 'قائمة المجلدات والملفات فارغة.'
    });
  }

  const normalizedItems = [];
  for (let i = 0; i < Math.min(rawItems.length, 250); i += 1) {
    const it = rawItems[i] || {};
    const folderName = String(it.folderName || 'root').trim() || 'root';
    const fileName = path.basename(String(it.fileName || `file-${i + 1}`).trim()) || `file-${i + 1}`;
    const logicalPath = String(it.logicalPath || `${folderName}/${fileName}`).replace(/\/+/g, '/');
    const sizeBytes = Number(it.sizeBytes || 0);
    const sourceType = it.sourceType === 'folder' ? 'folder' : 'file';

    let storedRelativePath = null;
    if (typeof it.contentDataUrl === 'string' && it.contentDataUrl.length > 0) {
      storedRelativePath = writeStudioItemToDisk(folderName, fileName, it.contentDataUrl);
    } else if (typeof it.content === 'string') {
      storedRelativePath = writeStudioItemToDisk(folderName, fileName, it.content);
    }

    normalizedItems.push({
      id: String(it.id || `item-${Date.now()}-${i}`),
      sourceType,
      folderName,
      fileName,
      logicalPath,
      sizeBytes,
      storedRelativePath
    });
  }

  const batchRecord = {
    id: `batch-${Date.now()}-${crypto.randomInt(100, 999)}`,
    target,
    savedCount: normalizedItems.length,
    totalBytes: normalizedItems.reduce((sum, x) => sum + (Number(x.sizeBytes) || 0), 0),
    items: normalizedItems,
    createdAt: new Date().toISOString()
  };

  clientHubState.studioUploads.push(batchRecord);
  if (clientHubState.studioUploads.length > 200) {
    clientHubState.studioUploads.splice(0, clientHubState.studioUploads.length - 200);
  }
  scheduleSaveStore();
  broadcastEvent({ type: 'studio_manifest_saved', batch: batchRecord });

  return res.json({
    ok: true,
    savedCount: normalizedItems.length,
    batch: batchRecord
  });
});

// استعراض سجل حزم الرفع المحفوظة في استوديو سند
app.get('/api/studio/uploads', (req, res) => {
  return res.json({
    ok: true,
    totalBatches: clientHubState.studioUploads.length,
    uploads: clientHubState.studioUploads.slice(-50)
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
      ok: false,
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

  return res.json({
    ok: true,
    channel,
    expiresInSec: 300,
    expiresAt
  });
});

// التحقق من الكود وإصدار بطاقة 88 المكونة من 8 خانات
app.post('/api/auth/verify-card', isRateLimited, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const email = String(body.email || '').trim();
  const phone = toAsciiDigits(body.phone || '').trim();
  const code = toAsciiDigits(body.code || '').replace(/\D/g, '');
  const tier = TIER_PREFIXES[body.tier] ? body.tier : 'POP';
  const continent = String(body.continent || 'Global').trim() || 'Global';
  const language = String(body.language || 'ar').trim() || 'ar';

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
    });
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
  const cardObj = {
    cardNumber,
    subscriberName: `SANAD ${cardNumber}`,
    tier,
    segment: tier === 'VIP' ? 'VIP' : 'STANDARD',
    active: true,
    continent,
    language,
    updatedAt: new Date().toISOString()
  };
  activeCards.set(cardNumber, cardObj);
  touchPresence(cardNumber, 'online', { continent, language });
  scheduleSaveStore();

  return res.json({
    ok: true,
    cardNumber,
    tier,
    prefix: TIER_PREFIXES[tier],
    card: cardObj
  });
});

// التحقق من بطاقة المشترك وتحديث حالتها أو تبديلها من الإعدادات
app.post('/api/cards/verify', isRateLimited, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const cardNumber = toAsciiDigits(body.cardNumber || '').trim();
  const continent = body.continent ? String(body.continent).trim() : undefined;
  const language = body.language ? String(body.language).trim() : undefined;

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
      : cardNumber.startsWith('888')
      ? 'T3'
      : cardNumber.startsWith('882')
      ? 'BET'
      : 'POP';
    card = {
      cardNumber,
      subscriberName: `SANAD ${cardNumber}`,
      tier: inferredTier,
      segment: inferredTier === 'VIP' ? 'VIP' : 'STANDARD',
      active: true,
      continent: continent || 'Global',
      language: language || 'ar',
      updatedAt: new Date().toISOString()
    };
    activeCards.set(cardNumber, card);
    reservedCards.add(cardNumber);
    scheduleSaveStore();
  }

  if (!card) {
    return res.status(404).json({
      ok: false,
      error: 'CARD_NOT_FOUND',
      message: 'رقم البطاقة غير مسجل أو غير مفعّل.'
    });
  }

  if (continent) card.continent = continent;
  if (language) card.language = language;
  card.updatedAt = new Date().toISOString();
  activeCards.set(cardNumber, card);
  touchPresence(cardNumber, 'online', {
    continent: card.continent || 'Global',
    language: card.language || 'ar'
  });
  scheduleSaveStore();

  return res.json({
    ok: true,
    card
  });
});

// تحديث حالة الاتصال / الكتابة (متصل / غير متصل / يكتب)
app.post('/api/presence/status', isRateLimited, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const identityId = String(body.identityId || body.cardNumber || '').trim();
  const status = ['online', 'away', 'offline'].includes(body.status) ? body.status : 'online';
  const typingIn = body.typingIn ? String(body.typingIn).trim() : null;

  if (!identityId) {
    return res.status(400).json({
      ok: false,
      error: 'MISSING_IDENTITY',
      message: 'معرّف الجلسة أو البطاقة مطلوب.'
    });
  }

  const record = touchPresence(identityId, status, {
    continent: body.continent,
    language: body.language,
    typingIn
  });

  return res.json({
    ok: true,
    presence: record
  });
});

// قراءة حالة البروتوكول والغرف المغلقة والرسائل والفاكس والتنقل والحضور
app.get('/api/state', (req, res) => {
  return res.json({
    ok: true,
    protocol: PROTOCOL_META,
    protocolConfig: clientHubState.protocolConfig,
    maintenance: clientHubState.maintenance,
    closedRooms: clientHubState.closedRooms,
    messages: clientHubState.messages.slice(-150),
    faxes: clientHubState.faxes.slice(-50),
    mobilityBookings: clientHubState.mobilityBookings.slice(-50),
    studioUploads: clientHubState.studioUploads.slice(-30),
    presence: getPresenceSnapshot(),
    smartPoll: clientHubState.smartPoll
  });
});

// إنشاء غرفة مغلقة وإدارة أعضائها وسياسة التسجيل
app.post('/api/rooms/closed', isRateLimited, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const ownerCard = toAsciiDigits(body.ownerCard || '').trim();
  const title = String(body.title || '').trim();
  const recordingPolicy = ['sender_only', 'mutual', 'disabled'].includes(body.recordingPolicy)
    ? body.recordingPolicy
    : clientHubState.protocolConfig.defaultRecordingPolicy;
  const members = Array.isArray(body.members)
    ? Array.from(new Set(body.members.map((m) => toAsciiDigits(m).trim()).filter(Boolean)))
    : [];

  if (!ownerCard || !activeCards.has(ownerCard)) {
    return res.status(403).json({
      ok: false,
      error: 'SUBSCRIPTION_REQUIRED',
      message: 'إنشاء الغرف المغلقة يتطلب بطاقة SANAD مفعّلة.'
    });
  }

  if (!title) {
    return res.status(400).json({
      ok: false,
      error: 'MISSING_ROOM_TITLE',
      message: 'يرجى إدخال اسم الغرفة المغلقة.'
    });
  }

  if (!members.includes(ownerCard)) members.unshift(ownerCard);

  const room = {
    id: `room-${Date.now()}-${crypto.randomInt(100, 999)}`,
    title,
    visibility: 'closed',
    accessType: 'invite-card-gated',
    recordingPolicy,
    e2ee: true,
    members,
    createdBy: ownerCard,
    createdAt: new Date().toISOString()
  };

  clientHubState.closedRooms.push(room);
  scheduleSaveStore();
  broadcastEvent({ type: 'closed_room_created', room });

  return res.json({
    ok: true,
    room
  });
});

// إرسال رسالة أو مرفق (مع التحقق من الغرف المغلقة وسياسة التسجيل وحالة الرسالة)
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
  const senderName = String(body.senderName || 'SANAD').trim() || 'SANAD';
  const text = String(body.text || '').trim();
  const attachmentUrl = String(body.attachmentUrl || '').trim();
  const attachmentName = String(body.attachmentName || '').trim();
  const attachmentType = String(body.attachmentType || '').trim();
  const isVoiceRecording = Boolean(body.isVoiceRecording || attachmentType.startsWith('audio/'));

  const closedRoom = clientHubState.closedRooms.find((r) => r.id === threadId);
  if (closedRoom) {
    if (!activeCards.has(senderId) || !closedRoom.members.includes(senderId)) {
      return res.status(403).json({
        ok: false,
        error: 'CLOSED_ROOM_FORBIDDEN',
        message: 'هذه غرفة مغلقة؛ يلزم عضوية مفعّلة ومصرّح لها للوصول.'
      });
    }
    if (isVoiceRecording && closedRoom.recordingPolicy === 'disabled') {
      return res.status(403).json({
        ok: false,
        error: 'RECORDING_DISABLED_IN_ROOM',
        message: 'التسجيل الصوتي مقفل في هذه الغرفة حسب سياسة الغرفة.'
      });
    }
  }

  const recordingPolicy = closedRoom
    ? closedRoom.recordingPolicy
    : ['sender_only', 'mutual', 'disabled'].includes(body.recordingPolicy)
    ? body.recordingPolicy
    : clientHubState.protocolConfig.defaultRecordingPolicy;

  if (isVoiceRecording && recordingPolicy === 'disabled') {
    return res.status(403).json({
      ok: false,
      error: 'RECORDING_DISABLED',
      message: 'خيار التسجيل معطّل في هذه المحادثة.'
    });
  }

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
    roomType: closedRoom ? 'closed' : 'open',
    senderId,
    senderName,
    text,
    ...(attachmentUrl ? { attachmentUrl, attachmentName, attachmentType } : {}),
    isVoiceRecording,
    recordingPolicy,
    deliveryStatus: 'delivered',
    e2ee: Boolean(closedRoom ? closedRoom.e2ee : clientHubState.protocolConfig.e2eeEnabled),
    createdAt: new Date().toISOString()
  };

  clientHubState.messages.push(msg);
  if (clientHubState.messages.length > 400) {
    clientHubState.messages.splice(0, clientHubState.messages.length - 400);
  }
  touchPresence(senderId, 'online', { typingIn: null });
  scheduleSaveStore();
  broadcastEvent({ type: 'new_message', message: msg });

  return res.json({
    ok: true,
    message: msg
  });
});

// تحديث حالة القراءة للرسائل (تمت القراءة)
app.post('/api/messages/read', isRateLimited, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const messageId = String(body.messageId || '').trim();
  const readerId = String(body.readerId || '').trim();

  const target = clientHubState.messages.find((m) => m.id === messageId);
  if (!target) {
    return res.status(404).json({
      ok: false,
      error: 'MESSAGE_NOT_FOUND',
      message: 'الرسالة غير موجودة.'
    });
  }

  target.deliveryStatus = 'read';
  target.readBy = readerId || 'subscriber';
  target.readAt = new Date().toISOString();
  scheduleSaveStore();
  broadcastEvent({ type: 'message_read', messageId: target.id, readAt: target.readAt });

  return res.json({ ok: true, message: target });
});

// مسار SANAD FAX لإرسال أو تسجيل مستند فاكس
app.post('/api/fax/send', isRateLimited, (req, res) => {
  if (!clientHubState.protocolConfig.faxEnabled) {
    return res.status(403).json({
      ok: false,
      error: 'FAX_DISABLED',
      message: 'خدمة SANAD FAX متوقفة مؤقتاً.'
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const fromNumber = toAsciiDigits(body.fromNumber || '').trim();
  const toNumber = toAsciiDigits(body.toNumber || '').trim();
  const subject = String(body.subject || 'SANAD Fax Document').trim();
  const documentName = String(body.documentName || 'document.pdf').trim();

  if (!fromNumber || !toNumber) {
    return res.status(400).json({
      ok: false,
      error: 'MISSING_FAX_NUMBERS',
      message: 'يرجى تحديد رقم المرسل ورقم المستلم للفاكس.'
    });
  }

  const faxRecord = {
    id: `fax-${Date.now()}-${crypto.randomInt(100, 999)}`,
    fromNumber,
    toNumber,
    subject,
    documentName,
    status: 'delivered',
    direction: 'outbound',
    createdAt: new Date().toISOString()
  };

  clientHubState.faxes.push(faxRecord);
  if (clientHubState.faxes.length > 200) {
    clientHubState.faxes.splice(0, clientHubState.faxes.length - 200);
  }
  scheduleSaveStore();
  broadcastEvent({ type: 'fax_sent', fax: faxRecord });

  return res.json({ ok: true, fax: faxRecord });
});

// مسار مواقيت الصلاة والمواسم الزراعية حسب الإحداثيات والمنطقة
app.post('/api/agro-prayer/plan', isRateLimited, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const region = String(body.region || 'MENA / Global').trim();
  const cropOrSeason = String(body.cropOrSeason || 'موسم الري والاعتدال').trim();
  const dateStr = String(body.date || new Date().toISOString().slice(0, 10)).trim();

  const validLat = Number.isFinite(lat) ? lat : 15.3694;
  const validLng = Number.isFinite(lng) ? lng : 44.191;

  const prayerSchedule = {
    fajr: '05:05',
    sunrise: '06:22',
    dhuhr: '12:08',
    asr: '15:24',
    maghrib: '17:52',
    isha: '19:10',
    method: 'Standard Astronomical / Local Horizon'
  };

  const agroGuidance = {
    seasonLabel: cropOrSeason,
    region,
    coordinates: { lat: validLat, lng: validLng },
    date: dateStr,
    irrigationWindow: 'الصباح الباكر بعد الفجر أو بعد العصر لتقليل التبخر',
    fieldNote: 'تنسيق مواعيد العمل الحقلي مع أوقات الصلاة والظروف الموسمية للمنطقة.'
  };

  const entry = {
    id: `agro-${Date.now()}`,
    prayerSchedule,
    agroGuidance,
    createdAt: new Date().toISOString()
  };

  clientHubState.agroPrayerLogs.push(entry);
  if (clientHubState.agroPrayerLogs.length > 100) {
    clientHubState.agroPrayerLogs.splice(0, clientHubState.agroPrayerLogs.length - 100);
  }
  scheduleSaveStore();

  return res.json({
    ok: true,
    prayerSchedule,
    agroGuidance,
    entry
  });
});

// مسار خدمة الحج والعمرة والتنقل الذكي (كريم / أوبر)
app.post('/api/mobility/book', isRateLimited, (req, res) => {
  if (!clientHubState.protocolConfig.mobilityEnabled) {
    return res.status(403).json({
      ok: false,
      error: 'MOBILITY_DISABLED',
      message: 'خدمة الحج والعمرة والتنقل متوقفة مؤقتاً.'
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const serviceType = ['hajj', 'umrah', 'ride_sanad'].includes(body.serviceType)
    ? body.serviceType
    : 'ride_sanad';
  const riderCard = toAsciiDigits(body.riderCard || 'guest').trim() || 'guest';
  const pickup = String(body.pickup || '').trim();
  const dropoff = String(body.dropoff || '').trim();
  const notes = String(body.notes || '').trim();

  if (!pickup || !dropoff) {
    return res.status(400).json({
      ok: false,
      error: 'MISSING_ROUTE',
      message: 'يرجى تحديد نقطة الانطلاق والوجهة.'
    });
  }

  const booking = {
    id: `mob-${Date.now()}-${crypto.randomInt(100, 999)}`,
    serviceType,
    riderCard,
    pickup,
    dropoff,
    notes,
    status: 'requested',
    createdAt: new Date().toISOString()
  };

  clientHubState.mobilityBookings.push(booking);
  if (clientHubState.mobilityBookings.length > 200) {
    clientHubState.mobilityBookings.splice(0, clientHubState.mobilityBookings.length - 200);
  }
  scheduleSaveStore();
  broadcastEvent({ type: 'mobility_booking_created', booking });

  return res.json({ ok: true, booking });
});

// إرسال إشارة مكالمة
app.post('/api/calls/signal', isRateLimited, (req, res) => {
  if (!clientHubState.protocolConfig.callingEnabled) {
    return res.status(403).json({
      ok: false,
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
  if (clientHubState.callSignals.length > 150) {
    clientHubState.callSignals.splice(0, clientHubState.callSignals.length - 150);
  }
  scheduleSaveStore();
  broadcastEvent({
    type: 'call_signal',
    from: signal.from,
    to: signal.to,
    callKind: signal.callKind,
    action: signal.action,
    signal
  });

  return res.json({ ok: true, signal });
});

// التصويت في الاستطلاع الذكي
app.post('/api/poll/vote', isRateLimited, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const optionId = String(body.optionId || '').trim();
  const target = clientHubState.smartPoll.options.find((o) => o.id === optionId);

  if (!target) {
    return res.status(404).json({
      ok: false,
      error: 'OPTION_NOT_FOUND',
      message: 'خيار التصويت غير موجود.'
    });
  }
  target.votes = Number(target.votes || 0) + 1;
  scheduleSaveStore();
  broadcastEvent({ type: 'poll_updated', smartPoll: clientHubState.smartPoll });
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
app.post('/api/radio/playlist', isRateLimited, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const incomingChannels = Array.isArray(body.channels) ? body.channels : null;
  const resetAnchor = Boolean(body.resetAnchor);

  if (incomingChannels) {
    radioBroadcastState.channels = incomingChannels.slice(0, 100).map((ch, idx) => ({
      id: String(ch?.id || `ch-${idx + 1}`),
      category: String(ch?.category || 'sanad'),
      name: String(ch?.name || `SANAD CH ${idx + 1}`),
      sub: String(ch?.sub || ''),
      country: String(ch?.country || 'Global'),
      frequency: String(ch?.frequency || 'SANAD-STREAM'),
      partnerName: String(ch?.partnerName || ch?.name || 'SANAD'),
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

  scheduleSaveStore();
  broadcastEvent({
    type: 'radio_playlist_updated',
    anchorStartedAt: radioBroadcastState.anchorStartedAt,
    channelsCount: radioBroadcastState.channels.length
  });

  return res.json({
    ok: true,
    resetAnchor,
    anchorStartedAt: radioBroadcastState.anchorStartedAt,
    activeFile: radioBroadcastState.activeFile,
    channelsCount: radioBroadcastState.channels.length
  });
});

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
    const tone = Math.sin(2 * Math.PI * 440 * t) * 6;
    buffer.writeUInt8(Math.max(0, Math.min(255, Math.round(128 + tone))), 44 + i);
  }
  return buffer;
}

const FALLBACK_WAV = createFallbackWavBuffer(2, 8000);

app.get('/api/radio/stream', async (req, res) => {
  const ch = String(req.query.ch || 'sanad-main-wave');
  const upstreamMap = {
    'sanad-main-wave': process.env.SANAD_RADIO_URL || '',
    'snd-01': process.env.SANAD_RADIO_URL || '',
    'sanad-quran-makkah': process.env.MAKKAH_QURAN_URL || '',
    'quran-makkah': process.env.MAKKAH_QURAN_URL || '',
    'qrn-02': process.env.MAKKAH_QURAN_URL || process.env.QURAN_LIVE_URL || '',
    'sanad-quran-cairo': process.env.CAIRO_QURAN_URL || '',
    'quran-cairo': process.env.CAIRO_QURAN_URL || ''
  };

  const upstreamUrl = upstreamMap[ch] || '';
  if (upstreamUrl && typeof fetch === 'function') {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const upstreamRes = await fetch(upstreamUrl, { signal: controller.signal });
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

if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR, { index: false }));
}
app.use(express.static(ROOT_DIR, { index: false }));

app.get(['/client', '/client/'], (req, res) => {
  const htmlFile = resolveHtmlFile('index.html', 'client.html');
  if (htmlFile) return sendHtmlNoCache(res, htmlFile);
  return res.status(404).send('SANAD client page not found');
});

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ ok: false, error: 'NOT_FOUND' });
  }
  const htmlFile = resolveHtmlFile('index.html', 'client.html');
  if (!htmlFile) {
    return res.status(404).send('SANAD index/client page not found');
  }
  return sendHtmlNoCache(res, htmlFile);
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  return res.status(500).json({
    ok: false,
    error: 'INTERNAL_SERVER_ERROR',
    message: 'حدث خطأ داخلي في الخادم.'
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

  const cleanupSocket = () => {
    wsClients.delete(socket);
  };

  socket.on('data', (chunk) => {
    rxBuffer = Buffer.concat([rxBuffer, chunk]);
    const decoded = decodeWsFrames(rxBuffer);
    rxBuffer = decoded.remaining;

    for (const frame of decoded.frames) {
      if (frame.opcode === 0x8) {
        try { socket.end(Buffer.from([0x88, 0x00])); } catch (_) {}
        cleanupSocket();
        return;
      }
      if (frame.opcode === 0x9) {
        const pongHeader = Buffer.alloc(2 + frame.data.length);
        pongHeader[0] = 0x8a;
        pongHeader[1] = frame.data.length;
        frame.data.copy(pongHeader, 2);
        try { socket.write(pongHeader); } catch (_) {}
      }
    }
  });

  socket.on('close', cleanupSocket);
  socket.on('end', cleanupSocket);
  socket.on('error', cleanupSocket);
});

server.listen(PORT, () => {
  console.log(`SANAD server (${PROTOCOL_META.version}) listening on port ${PORT}`);
});
