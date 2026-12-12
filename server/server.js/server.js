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

const PROTOCOL_META = {
  brand: 'SANAD',
  nameAr: 'سند',
  protocol: 'SANAD-GLOBAL-PROTOCOL',
  version: '2050.3-SANAD-CORE',
  continents: [
    'Africa',
    'Asia',
    'Europe',
    'North America',
    'South America',
    'Oceania',
    'Antarctica'
  ],
  languages: ['ar', 'en', 'zh', 'fr', 'es', 'ru', 'tr', 'hi', 'de', 'pt']
};

const OTP_TTL_MS = 5 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_PER_WINDOW = 90;
const PRESENCE_TIMEOUT_MS = 90 * 1000;

const TIER_PREFIXES = {
  POP: '881',
  BET: '882',
  T3: '888',
  VIP: '8888'
};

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

const presenceMap = new Map();
const rateBuckets = new Map();
const wsClients = new Set();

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

const clientHubState = {
  protocolConfig: {
    messagingEnabled: true,
    callingEnabled: true,
    docFaxEnabled: true,
    agroPrayerEnabled: true,
    mobilityEnabled: true,
    medicalConsultEnabled: true,
    guestPreSubscriptionMode: true,
    e2eeEnabled: true,
    defaultRecordingPolicy: 'mutual'
  },
  maintenance: {
    enabled: false,
    messageAr: ''
  },
  closedRooms: [
    {
      id: 'room-sanad-core',
      title: 'غرفة SANAD المغلقة المركزية',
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
      text: 'مرحباً بك في منظومة SANAD العالمية. اختر التبويب المناسب من الأسفل بحركة لمسية.',
      recordingPolicy: 'mutual',
      deliveryStatus: 'delivered',
      e2ee: true,
      createdAt: new Date().toISOString()
    }
  ],
  docFaxes: [
    {
      id: 'docfax-init-1',
      fromNumber: '88881234',
      toNumber: '88142910',
      subject: 'SANAD Official Document Dispatch',
      documentName: 'sanad-dispatch-01.pdf',
      status: 'delivered',
      direction: 'outbound',
      createdAt: new Date().toISOString()
    }
  ],
  agroPrayerLogs: [],
  mobilityBookings: [
    {
      id: 'mob-init-1',
      serviceType: 'umrah',
      riderCard: '88142910',
      pickup: 'مكة المكرمة',
      dropoff: 'المسجد الحرام',
      status: 'scheduled',
      notes: 'مسار الحج والعمرة والطيران والتنقل الذكي في SANAD',
      createdAt: new Date().toISOString()
    }
  ],
  medicalConsultations: [],
  callSignals: [],
  smartPoll: {
    id: 'poll-sanad-1',
    questionAr: 'ما المسار الأول الذي تفضل تطويره في منظومة SANAD؟',
    options: [
      { id: 'opt-rooms', labelAr: 'الغرف المغلقة والتشفير وخيارات التسجيل', votes: 21 },
      { id: 'opt-mobility', labelAr: 'الحج والعمرة والطيران والتنقل الذكي', votes: 16 },
      { id: 'opt-agro-fax', labelAr: 'المستندات الرقمية والبورصة والطقس والصلاة والزراعة', votes: 14 }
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
      const existingFaxes = data.clientHubState.docFaxes || data.clientHubState.faxes;
      if (Array.isArray(existingFaxes) && existingFaxes.length) {
        clientHubState.docFaxes = existingFaxes.slice(-200);
      }
      if (Array.isArray(data.clientHubState.agroPrayerLogs)) {
        clientHubState.agroPrayerLogs = data.clientHubState.agroPrayerLogs.slice(-100);
      }
      if (Array.isArray(data.clientHubState.mobilityBookings) && data.clientHubState.mobilityBookings.length) {
        clientHubState.mobilityBookings = data.clientHubState.mobilityBookings.slice(-200);
      }
      if (Array.isArray(data.clientHubState.medicalConsultations)) {
        clientHubState.medicalConsultations = data.clientHubState.medicalConsultations.slice(-200);
      }
      if (Array.isArray(data.clientHubState.callSignals)) {
        clientHubState.callSignals = data.clientHubState.callSignals.slice(-150);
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
app.use(express.json({ limit: '6mb' }));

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

function buildEmbeddedSanadHtml() {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>SANAD — سند</title>
  <style>
    :root {
      --bg: #0b1018;
      --surface: #121a26;
      --surface-2: #182334;
      --border: rgba(255,255,255,0.10);
      --text: #f3f6fb;
      --muted: #9fb0c7;
      --accent: #25d366;
      --accent-2: #38bdf8;
      --gold: #f5b942;
      --danger: #ef4444;
      --font: "Cairo", "Tajawal", "Noto Sans Arabic", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--text);
      font-family: var(--font);
      font-size: 15px;
      line-height: 1.55;
      min-height: 100vh;
    }
    .app-shell {
      max-width: 780px;
      margin: 0 auto;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      padding-bottom: 94px;
    }
    .topbar {
      position: sticky;
      top: 0;
      z-index: 20;
      background: rgba(11, 16, 24, 0.9);
      backdrop-filter: blur(14px);
      border-bottom: 1px solid var(--border);
      padding: 12px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .brand-group { display: flex; align-items: center; gap: 10px; }
    .brand-title { font-weight: 800; font-size: 18px; letter-spacing: 0.4px; }
    .presence-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--surface-2);
      border: 1px solid var(--border);
    }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--danger); }
    .dot.online { background: var(--accent); box-shadow: 0 0 8px var(--accent); }
    select, input, textarea, button {
      font-family: var(--font);
      font-size: 14px;
    }
    select, input, textarea {
      width: 100%;
      background: var(--surface-2);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 10px 12px;
      outline: none;
    }
    select:focus, input:focus, textarea:focus { border-color: var(--accent-2); }
    button {
      cursor: pointer;
      border: none;
      border-radius: 12px;
      padding: 10px 14px;
      font-weight: 700;
      transition: transform 0.14s ease, opacity 0.14s ease;
    }
    button:active { transform: scale(0.97); }
    .btn-primary { background: var(--accent); color: #06130b; }
    .btn-secondary { background: var(--surface-2); color: var(--text); border: 1px solid var(--border); }
    .btn-blue { background: var(--accent-2); color: #06131c; }
    .main-view {
      flex: 1;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      transition: opacity 0.18s ease, transform 0.18s ease;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .card-title { font-weight: 800; font-size: 16px; display: flex; justify-content: space-between; align-items: center; }
    .muted { color: var(--muted); font-size: 13px; }
    .badge {
      display: inline-block;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      background: rgba(56, 189, 248, 0.14);
      color: var(--accent-2);
    }
    .badge.gold { background: rgba(245, 185, 66, 0.16); color: var(--gold); }
    .msg-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 360px;
      overflow-y: auto;
      padding: 6px 2px;
    }
    .msg-item {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 10px 12px;
    }
    .msg-meta { display: flex; justify-content: space-between; font-size: 11px; color: var(--muted); margin-top: 4px; }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
    .touch-dock-wrap {
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      z-index: 30;
      background: rgba(11, 16, 24, 0.94);
      backdrop-filter: blur(16px);
      border-top: 1px solid var(--border);
      padding: 8px 10px 12px;
    }
    .touch-dock {
      max-width: 780px;
      margin: 0 auto;
      display: flex;
      gap: 8px;
      overflow-x: auto;
      scroll-behavior: smooth;
      touch-action: pan-x;
      scrollbar-width: none;
    }
    .touch-dock::-webkit-scrollbar { display: none; }
    .tab-btn {
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 9px 14px;
      border-radius: 999px;
      background: var(--surface);
      color: var(--muted);
      border: 1px solid var(--border);
      font-size: 13px;
      font-weight: 700;
      white-space: nowrap;
      transition: all 0.22s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .tab-btn.active {
      background: var(--accent);
      color: #06130b;
      border-color: var(--accent);
      transform: translateY(-2px);
      box-shadow: 0 6px 18px rgba(37, 211, 102, 0.25);
    }
    .toast {
      position: fixed;
      top: 66px;
      left: 50%;
      transform: translateX(-50%);
      background: var(--surface-2);
      border: 1px solid var(--accent-2);
      color: var(--text);
      padding: 8px 16px;
      border-radius: 999px;
      font-size: 13px;
      z-index: 50;
      display: none;
    }
  </style>
</head>
<body>
  <div class="app-shell">
    <header class="topbar">
      <div class="brand-group">
        <span class="brand-title">SANAD</span>
        <span class="presence-pill" id="presenceBadge">
          <span class="dot" id="presenceDot"></span>
          <span id="presenceText">غير متصل</span>
        </span>
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <select id="langSelect" style="width:auto;padding:6px 10px;border-radius:999px;font-size:12px;">
          <option value="ar">العربية</option>
          <option value="en">English</option>
          <option value="fr">Français</option>
          <option value="es">Español</option>
          <option value="tr">Türkçe</option>
          <option value="zh">中文</option>
        </select>
      </div>
    </header>

    <div class="toast" id="toastBox"></div>
    <main class="main-view" id="mainView"></main>
  </div>

  <nav class="touch-dock-wrap" aria-label="SANAD Touch Tabs">
    <div class="touch-dock" id="touchDock"></div>
  </nav>

  <script>
    const TABS = [
      { id: 'subscription', label: 'الاشتراك' },
      { id: 'groups', label: 'المجموعات' },
      { id: 'messages', label: 'الرسائل' },
      { id: 'closed_rooms', label: 'الغرف المغلقة' },
      { id: 'calls', label: 'المكالمات' },
      { id: 'business', label: 'الأعمال' },
      { id: 'medical_ai', label: 'الاستشارات الطبية و SANAD AI' },
      { id: 'settings', label: 'الإعدادات والتحديثات' }
    ];

    const state = {
      activeTab: 'messages',
      lang: 'ar',
      online: false,
      activeCard: null,
      savedCards: ['88142910', '88881234'],
      recordingPolicy: 'mutual',
      e2eeKey: null,
      protocol: null,
      closedRooms: [],
      messages: [],
      docFaxes: [],
      mobilityBookings: [],
      medicalConsultations: [],
      agroPrayer: null,
      markets: null,
      weather: null,
      smartPoll: null
    };

    function showToast(msg) {
      const box = document.getElementById('toastBox');
      box.textContent = msg;
      box.style.display = 'block';
      clearTimeout(showToast._t);
      showToast._t = setTimeout(() => { box.style.display = 'none'; }, 2800);
    }

    function setOnlineStatus(isOnline) {
      state.online = Boolean(isOnline);
      const dot = document.getElementById('presenceDot');
      const txt = document.getElementById('presenceText');
      dot.classList.toggle('online', state.online);
      txt.textContent = state.online ? 'متصل' : 'غير متصل';
      const id = state.activeCard ? state.activeCard.cardNumber : 'guest';
      fetch('/api/presence/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identityId: id, status: state.online ? 'online' : 'offline', language: state.lang })
      }).catch(() => {});
    }

    async function getOrCreateSessionKey() {
      if (state.e2eeKey) return state.e2eeKey;
      if (!window.crypto || !window.crypto.subtle) return null;
      state.e2eeKey = await window.crypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
      return state.e2eeKey;
    }

    async function encryptClientText(plainText) {
      try {
        const key = await getOrCreateSessionKey();
        if (!key) return { cipherText: plainText, iv: null, encrypted: false };
        const iv = window.crypto.getRandomValues(new Uint8Array(12));
        const encoded = new TextEncoder().encode(plainText);
        const buf = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
        const b64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
        const ivB64 = btoa(String.fromCharCode(...iv));
        return { cipherText: b64, iv: ivB64, encrypted: true };
      } catch (_) {
        return { cipherText: plainText, iv: null, encrypted: false };
      }
    }

    function renderDock() {
      const dock = document.getElementById('touchDock');
      dock.innerHTML = '';
      TABS.forEach((t) => {
        const btn = document.createElement('button');
        btn.className = 'tab-btn' + (state.activeTab === t.id ? ' active' : '');
        btn.textContent = t.label;
        btn.onclick = () => {
          state.activeTab = t.id;
          renderDock();
          renderView();
          btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        };
        dock.appendChild(btn);
      });
    }

    function renderView() {
      const view = document.getElementById('mainView');
      view.style.opacity = '0.35';
      setTimeout(() => { view.style.opacity = '1'; }, 90);

      if (state.activeTab === 'subscription') {
        view.innerHTML = \`
          <div class="card">
            <div class="card-title">
              <span>الاشتراك وإصدار بطاقة SANAD (88)</span>
              <span class="badge gold">OTP 5m</span>
            </div>
            <p class="muted">يمكنك الاستكشاف والاطلاع قبل الاشتراك، أو إصدار بطاقة 88 الجديدة فوراً عبر رمز تحقق لمدة 5 دقائق.</p>
            <div class="grid-2">
              <input id="otpEmail" type="email" placeholder="البريد الإلكتروني" />
              <input id="otpPhone" type="text" placeholder="رقم الهاتف" />
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <select id="otpTier" style="width:auto;">
                <option value="POP">فئة POP (881)</option>
                <option value="BET">فئة BET (882)</option>
                <option value="T3">فئة T3 (888)</option>
                <option value="VIP">فئة VIP (8888)</option>
              </select>
              <button class="btn-blue" onclick="requestOtp()">طلب رمز التحقق</button>
            </div>
            <div style="display:flex;gap:8px;">
              <input id="otpCode" type="text" maxlength="4" placeholder="رمز التحقق (4 أرقام)" />
              <button class="btn-primary" onclick="verifyAndIssueCard()">تفعيل وإصدار البطاقة</button>
            </div>
            <div id="subResult" class="muted"></div>
          </div>
        \`;
        return;
      }

      if (state.activeTab === 'messages') {
        const msgs = state.messages.filter((m) => m.threadId === 'general');
        view.innerHTML = \`
          <div class="card">
            <div class="card-title">
              <span>الرسائل</span>
              <span class="badge">E2EE Client</span>
            </div>
            <div class="msg-list" id="msgList">
              \${msgs.map((m) => \`
                <div class="msg-item">
                  <div><strong>\${m.senderName || 'SANAD'}:</strong> \${m.text || ''}</div>
                  <div class="msg-meta">
                    <span>تسجيل: \${m.recordingPolicy || 'mutual'}</span>
                    <span>\${m.deliveryStatus || 'delivered'}</span>
                  </div>
                </div>
              \`).join('') || '<div class="muted">لا توجد رسائل بعد.</div>'}
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              <select id="recPolicySelect" style="width:auto;" onchange="state.recordingPolicy=this.value">
                <option value="mutual" \${state.recordingPolicy==='mutual'?'selected':''}>تسجيل: من الطرفين</option>
                <option value="sender_only" \${state.recordingPolicy==='sender_only'?'selected':''}>تسجيل: من طرف المرسل</option>
                <option value="disabled" \${state.recordingPolicy==='disabled'?'selected':''}>تسجيل: مقفل</option>
              </select>
              <input id="msgInput" type="text" placeholder="اكتب رسالتك في SANAD..." />
              <button class="btn-primary" onclick="sendChatMessage('general', 'msgInput')">إرسال</button>
            </div>
          </div>
        \`;
        return;
      }

      if (state.activeTab === 'groups') {
        const gMsgs = state.messages.filter((m) => m.threadId === 'groups');
        view.innerHTML = \`
          <div class="card">
            <div class="card-title">
              <span>المجموعات</span>
              <span class="badge">SANAD Groups</span>
            </div>
            <p class="muted">مساحة مستقلة للمجموعات حتى لا تتزاحم شاشة الرسائل الفردية.</p>
            <div class="msg-list">
              \${gMsgs.map((m) => \`
                <div class="msg-item">
                  <div><strong>\${m.senderName || 'SANAD'}:</strong> \${m.text || ''}</div>
                  <div class="msg-meta"><span>مجموعة SANAD</span><span>\${m.createdAt ? new Date(m.createdAt).toLocaleTimeString() : ''}</span></div>
                </div>
              \`).join('') || '<div class="muted">لا توجد رسائل في المجموعات حالياً.</div>'}
            </div>
            <div style="display:flex;gap:8px;">
              <input id="groupMsgInput" type="text" placeholder="رسالة إلى المجموعة..." />
              <button class="btn-primary" onclick="sendChatMessage('groups', 'groupMsgInput')">نشر</button>
            </div>
          </div>
        \`;
        return;
      }

      if (state.activeTab === 'closed_rooms') {
        view.innerHTML = \`
          <div class="card">
            <div class="card-title">
              <span>الغرف المغلقة</span>
              <span class="badge gold">Closed E2EE</span>
            </div>
            <p class="muted">غرف خاصة مشفّرة تتطلب بطاقة SANAD مفعّلة مع تحديد سياسة التسجيل.</p>
            <div class="grid-2">
              <input id="roomTitleInput" type="text" placeholder="اسم الغرفة المغلقة" />
              <select id="roomRecPolicy">
                <option value="mutual">تسجيل من الطرفين</option>
                <option value="sender_only">تسجيل من طرف واحد</option>
                <option value="disabled">منع التسجيل</option>
              </select>
            </div>
            <button class="btn-blue" onclick="createClosedRoom()">إنشاء غرفة مغلقة</button>
            <div class="msg-list">
              \${state.closedRooms.map((r) => \`
                <div class="msg-item">
                  <div><strong>\${r.title}</strong> — <span class="badge">\${r.recordingPolicy}</span></div>
                  <div class="msg-meta"><span>أعضاء: \${(r.members || []).length}</span><span>E2EE نشط</span></div>
                </div>
              \`).join('')}
            </div>
          </div>
        \`;
        return;
      }

      if (state.activeTab === 'calls') {
        view.innerHTML = \`
          <div class="card">
            <div class="card-title">
              <span>المكالمات</span>
              <span class="badge">SANAD Voice/Video</span>
            </div>
            <div class="grid-2">
              <input id="callTarget" type="text" placeholder="رقم البطاقة المستهدفة (مثال 88881234)" />
              <select id="callKind">
                <option value="audio">مكالمة صوتية</option>
                <option value="video">مكالمة مرئية</option>
              </select>
            </div>
            <div style="display:flex;gap:8px;">
              <button class="btn-primary" onclick="sendCallSignal('start')">بدء الاتصال</button>
              <button class="btn-secondary" onclick="sendCallSignal('end')">إنهاء</button>
            </div>
            <div id="callStatus" class="muted">جاهز لإرسال إشارات الاتصال عبر البروتوكول.</div>
          </div>
        \`;
        return;
      }

      if (state.activeTab === 'business') {
        view.innerHTML = \`
          <div class="card">
            <div class="card-title">
              <span>الحج والعمرة والطيران والتنقل الذكي (SANAD Mobility)</span>
              <span class="badge gold">Hajj • Umrah • Flight • Ride</span>
            </div>
            <div class="grid-2">
              <select id="mobType">
                <option value="hajj">خدمة الحج</option>
                <option value="umrah">خدمة العمرة</option>
                <option value="flight">حجز ومواعيد الطيران</option>
                <option value="ride_sanad">تنقل وتوصيل فوري (كريم / أوبر / طلبات)</option>
              </select>
              <input id="mobPickup" type="text" placeholder="نقطة الانطلاق / مدينة المغادرة" />
              <input id="mobDropoff" type="text" placeholder="الوجهة / مدينة الوصول" />
              <input id="mobNotes" type="text" placeholder="ملاحظات الرحلة أو الفوج أو الطلب" />
            </div>
            <button class="btn-primary" onclick="bookMobility()">تأكيد طلب الحجز / التنقل</button>
            <div class="muted">الطلبات والحجوزات المسجلة: \${state.mobilityBookings.length}</div>
          </div>

          <div class="card">
            <div class="card-title">
              <span>المراسلات المستندية الرقمية (SANAD Doc-Fax)</span>
              <span class="badge">PDF / Official Dispatch</span>
            </div>
            <div class="grid-2">
              <input id="faxTo" type="text" placeholder="رقم المستلم للمستند/الفاكس" />
              <input id="faxSubject" type="text" placeholder="موضوع الوثيقة الرسمية" />
              <input id="faxDoc" type="text" placeholder="اسم الملف (مثال document.pdf)" />
            </div>
            <button class="btn-blue" onclick="sendSanadFax()">إرسال وثيقة عبر SANAD</button>
            <div class="muted">الوثائق المرسلة المسجلة: \${state.docFaxes.length}</div>
          </div>

          <div class="card">
            <div class="card-title">
              <span>البورصة والسلع والطقس ومواقيت الصلاة والزراعة</span>
              <span class="badge">Markets • Weather • Prayer • Agro</span>
            </div>
            <div class="grid-2">
              <input id="agroRegion" type="text" placeholder="المنطقة / المدينة / الساحل" />
              <input id="agroSeason" type="text" placeholder="المحصول أو الموسم الزراعي" />
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn-secondary" onclick="loadAgroPrayer()">تحديث الصلاة والموسم الزراعي</button>
              <button class="btn-blue" onclick="loadMarketsAndWeather()">تحديث البورصة والطقس والرياح</button>
            </div>
            <div id="agroResult" class="muted">\${state.agroPrayer ? JSON.stringify(state.agroPrayer.prayerSchedule) : 'اختر المنطقة والموسم لعرض مواقيت الصلاة والزراعة.'}</div>
            <div id="marketWeatherResult" class="muted">الأسواق والطقس: النفط الخام، الذهب، القمح، اليوريا، الزراعة، البلاستيك، والرياح البرية والبحرية.</div>
          </div>
        \`;
        return;
      }

      if (state.activeTab === 'medical_ai') {
        view.innerHTML = \`
          <div class="card">
            <div class="card-title">
              <span>الاستشارات الطبية و SANAD AI</span>
              <span class="badge">Medical & AI</span>
            </div>
            <p class="muted">مسار استشارات معلوماتية وتوجيهية للأطباء والمرضى والباحثين؛ لا يغني عن الفحص الطبي المباشر والتشخيص السريري المعتمد.</p>
            <div class="grid-2">
              <select id="medRole">
                <option value="patient">استفسار صحي / مرضي (معلوماتي)</option>
                <option value="doctor">مراجعة سريرية وتوثيق (للأطباء)</option>
                <option value="general_ai">SANAD AI للأعمال والتحليل</option>
              </select>
              <input id="medTopic" type="text" placeholder="التخصص أو الموضوع (مثال باطنية، أطفال، تحليل)" />
            </div>
            <textarea id="aiPrompt" rows="3" placeholder="اكتب الحالة أو السؤال أو المهمة..."></textarea>
            <button class="btn-blue" onclick="runMedicalOrAi()">إرسال إلى الاستشارات و SANAD AI</button>
            <div id="aiOutput" class="msg-item muted">بانتظار إدخال الاستفسار أو المهمة.</div>
          </div>
        \`;
        return;
      }

      if (state.activeTab === 'settings') {
        const currentCardNum = state.activeCard ? state.activeCard.cardNumber : 'غير مفعّلة (وضع استكشاف)';
        view.innerHTML = \`
          <div class="card">
            <div class="card-title">
              <span>الإعدادات والبطاقة والتحديثات</span>
              <span class="badge">\${state.protocol ? state.protocol.version : 'SANAD'}</span>
            </div>
            <div class="muted">البطاقة النشطة حالياً (تُدار هنا فقط): <strong>\${currentCardNum}</strong></div>
            <div style="display:flex;gap:8px;">
              <select id="cardSwitchSelect">
                \${state.savedCards.map((c) => \`<option value="\${c}" \${state.activeCard && state.activeCard.cardNumber===c?'selected':''}>بطاقة \${c}</option>\`).join('')}
              </select>
              <button class="btn-primary" onclick="switchCardFromSettings()">تبديل البطاقة</button>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn-secondary" onclick="setOnlineStatus(true)">تعيين: متصل</button>
              <button class="btn-secondary" onclick="setOnlineStatus(false)">تعيين: غير متصل</button>
              <button class="btn-blue" onclick="refreshAllState()">فحص التحديثات ومزامنة الحالة</button>
            </div>
          </div>
        \`;
      }
    }

    async function requestOtp() {
      const email = document.getElementById('otpEmail').value.trim();
      const phone = document.getElementById('otpPhone').value.trim();
      const res = await fetch('/api/auth/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, phone, channel: 'email' })
      });
      const data = await res.json();
      document.getElementById('subResult').textContent = data.ok
        ? 'تم إرسال رمز التحقق (صالح لمدة 5 دقائق).'
        : (data.message || 'تعذر إرسال الرمز');
    }

    async function verifyAndIssueCard() {
      const email = document.getElementById('otpEmail').value.trim();
      const phone = document.getElementById('otpPhone').value.trim();
      const code = document.getElementById('otpCode').value.trim();
      const tier = document.getElementById('otpTier').value;
      const res = await fetch('/api/auth/verify-card', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, phone, code, tier, language: state.lang })
      });
      const data = await res.json();
      if (data.ok && data.cardNumber) {
        state.activeCard = data.card || { cardNumber: data.cardNumber, tier };
        if (!state.savedCards.includes(data.cardNumber)) state.savedCards.push(data.cardNumber);
        setOnlineStatus(true);
        document.getElementById('subResult').textContent = 'تم إصدار وتفعيل البطاقة: ' + data.cardNumber;
        showToast('تم تفعيل بطاقة SANAD بنجاح');
      } else {
        document.getElementById('subResult').textContent = data.message || 'فشل التحقق';
      }
    }

    async function sendChatMessage(threadId, inputId) {
      const input = document.getElementById(inputId);
      const rawText = input ? input.value.trim() : '';
      if (!rawText) return;
      const enc = await encryptClientText(rawText);
      const senderId = state.activeCard ? state.activeCard.cardNumber : 'guest';
      const senderName = state.activeCard ? state.activeCard.subscriberName : 'SANAD Guest';

      const res = await fetch('/api/messages/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          threadId,
          senderId,
          senderName,
          text: rawText,
          e2eePayload: enc,
          recordingPolicy: state.recordingPolicy
        })
      });
      const data = await res.json();
      if (data.ok) {
        input.value = '';
        await refreshAllState();
      } else {
        showToast(data.message || 'تعذر إرسال الرسالة');
      }
    }

    async function createClosedRoom() {
      const title = document.getElementById('roomTitleInput').value.trim();
      const recordingPolicy = document.getElementById('roomRecPolicy').value;
      const ownerCard = state.activeCard ? state.activeCard.cardNumber : '88142910';
      const res = await fetch('/api/rooms/closed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerCard, title, recordingPolicy, members: [ownerCard] })
      });
      const data = await res.json();
      if (data.ok) {
        document.getElementById('roomTitleInput').value = '';
        await refreshAllState();
        showToast('تم إنشاء الغرفة المغلقة');
      } else {
        showToast(data.message || 'يلزم تفعيل بطاقة SANAD لإنشاء غرفة مغلقة');
      }
    }

    async function sendCallSignal(action) {
      const to = document.getElementById('callTarget').value.trim();
      const callKind = document.getElementById('callKind').value;
      const from = state.activeCard ? state.activeCard.cardNumber : 'guest';
      const res = await fetch('/api/calls/signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to, callKind, action })
      });
      const data = await res.json();
      document.getElementById('callStatus').textContent = data.ok
        ? ('إشارة ' + action + ' (' + callKind + ') إلى ' + (to || 'المستلم'))
        : (data.message || 'تعذر إرسال الإشارة');
    }

    async function bookMobility() {
      const serviceType = document.getElementById('mobType').value;
      const pickup = document.getElementById('mobPickup').value.trim();
      const dropoff = document.getElementById('mobDropoff').value.trim();
      const notes = document.getElementById('mobNotes').value.trim();
      const riderCard = state.activeCard ? state.activeCard.cardNumber : 'guest';
      const res = await fetch('/api/mobility/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serviceType, riderCard, pickup, dropoff, notes })
      });
      const data = await res.json();
      if (data.ok) {
        await refreshAllState();
        showToast('تم تسجيل الطلب في SANAD Mobility');
      } else {
        showToast(data.message || 'يرجى تعبئة نقطة الانطلاق والوجهة');
      }
    }

    async function sendSanadFax() {
      const toNumber = document.getElementById('faxTo').value.trim();
      const subject = document.getElementById('faxSubject').value.trim();
      const documentName = document.getElementById('faxDoc').value.trim();
      const fromNumber = state.activeCard ? state.activeCard.cardNumber : '88142910';
      const res = await fetch('/api/doc-fax/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fromNumber, toNumber, subject, documentName })
      });
      const data = await res.json();
      if (data.ok) {
        await refreshAllState();
        showToast('تم إرسال الوثيقة عبر SANAD Doc-Fax');
      } else {
        showToast(data.message || 'يرجى إدخال رقم المستلم');
      }
    }

    async function loadAgroPrayer() {
      const region = document.getElementById('agroRegion').value.trim() || 'MENA / Global';
      const cropOrSeason = document.getElementById('agroSeason').value.trim() || 'الموسم الزراعي الحالي';
      const res = await fetch('/api/agro-prayer/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ region, cropOrSeason })
      });
      const data = await res.json();
      if (data.ok) {
        state.agroPrayer = data;
        document.getElementById('agroResult').innerHTML =
          '<div><strong>الصلاة:</strong> فجر ' + data.prayerSchedule.fajr + ' • ظهر ' + data.prayerSchedule.dhuhr + ' • عصر ' + data.prayerSchedule.asr + ' • مغرب ' + data.prayerSchedule.maghrib + ' • عشاء ' + data.prayerSchedule.isha + '</div>' +
          '<div><strong>الزراعة:</strong> ' + data.agroGuidance.seasonLabel + ' — ' + data.agroGuidance.irrigationWindow + '</div>';
      }
    }

    async function loadMarketsAndWeather() {
      const region = (document.getElementById('agroRegion') && document.getElementById('agroRegion').value.trim()) || 'Global';
      const res = await fetch('/api/markets-weather?region=' + encodeURIComponent(region));
      const data = await res.json();
      if (data.ok) {
        const commoditiesText = (data.markets.commodities || [])
          .map((c) => c.nameAr + ': ' + c.statusNote)
          .join(' | ');
        document.getElementById('marketWeatherResult').innerHTML =
          '<div><strong>الأسواق والسلع:</strong> ' + commoditiesText + '</div>' +
          '<div><strong>الطقس والرياح:</strong> ' + data.weather.region + ' — ' + data.weather.landWind + ' • ' + data.weather.marineWind + '</div>';
      }
    }

    async function runMedicalOrAi() {
      const role = document.getElementById('medRole').value;
      const topic = document.getElementById('medTopic').value.trim();
      const prompt = document.getElementById('aiPrompt').value.trim();
      if (!prompt) return;
      const requesterCard = state.activeCard ? state.activeCard.cardNumber : 'guest';
      const res = await fetch('/api/medical-consult', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, topic, prompt, requesterCard })
      });
      const data = await res.json();
      if (data.ok) {
        document.getElementById('aiOutput').innerHTML =
          '<div><strong>المسار:</strong> ' + data.record.role + ' (' + data.record.topic + ')</div>' +
          '<div>' + data.record.guidanceSummary + '</div>' +
          '<div class="muted" style="margin-top:4px;">' + data.record.disclaimer + '</div>';
      }
    }

    async function switchCardFromSettings() {
      const cardNumber = document.getElementById('cardSwitchSelect').value;
      const res = await fetch('/api/cards/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardNumber, language: state.lang })
      });
      const data = await res.json();
      if (data.ok && data.card) {
        state.activeCard = data.card;
        setOnlineStatus(true);
        renderView();
        showToast('تم تبديل البطاقة من الإعدادات');
      }
    }

    async function refreshAllState() {
      try {
        const res = await fetch('/api/state');
        const data = await res.json();
        if (data.ok) {
          state.protocol = data.protocol;
          state.closedRooms = data.closedRooms || [];
          state.messages = data.messages || [];
          state.docFaxes = data.docFaxes || [];
          state.mobilityBookings = data.mobilityBookings || [];
          state.medicalConsultations = data.medicalConsultations || [];
          state.smartPoll = data.smartPoll || null;
          renderView();
        }
      } catch (_) {}
    }

    function initWebSocket() {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      try {
        const ws = new WebSocket(proto + '//' + location.host);
        ws.onopen = () => setOnlineStatus(true);
        ws.onclose = () => {
          setOnlineStatus(false);
          setTimeout(initWebSocket, 3000);
        };
        ws.onmessage = () => {
          refreshAllState();
        };
      } catch (_) {
        setOnlineStatus(false);
      }
    }

    document.getElementById('langSelect').onchange = (e) => {
      state.lang = e.target.value;
      document.documentElement.lang = state.lang;
      document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
      setOnlineStatus(state.online);
    };

    renderDock();
    refreshAllState();
    initWebSocket();
  </script>
</body>
</html>`;
}

function sendHtmlNoCache(res, filePath) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  if (filePath) {
    return res.sendFile(filePath);
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(buildEmbeddedSanadHtml());
}

app.get(['/api/health', '/healthz', '/api/protocol'], (req, res) => {
  res.json({
    ok: true,
    service: PROTOCOL_META.brand,
    protocol: PROTOCOL_META,
    timestamp: new Date().toISOString(),
    reservedCount: reservedCards.size,
    activeCardsCount: activeCards.size,
    wsClientsCount: wsClients.size,
    storeFile: path.basename(STORE_FILE_PATH)
  });
});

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

app.get('/api/state', (req, res) => {
  return res.json({
    ok: true,
    protocol: PROTOCOL_META,
    protocolConfig: clientHubState.protocolConfig,
    maintenance: clientHubState.maintenance,
    closedRooms: clientHubState.closedRooms,
    messages: clientHubState.messages.slice(-150),
    docFaxes: clientHubState.docFaxes.slice(-50),
    mobilityBookings: clientHubState.mobilityBookings.slice(-50),
    medicalConsultations: clientHubState.medicalConsultations.slice(-50),
    presence: getPresenceSnapshot(),
    smartPoll: clientHubState.smartPoll
  });
});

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

app.post(['/api/doc-fax/send', '/api/fax/send'], isRateLimited, (req, res) => {
  if (!clientHubState.protocolConfig.docFaxEnabled) {
    return res.status(403).json({
      ok: false,
      error: 'DOC_FAX_DISABLED',
      message: 'خدمة المراسلات المستندية الرقمية متوقفة مؤقتاً.'
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const fromNumber = toAsciiDigits(body.fromNumber || '').trim();
  const toNumber = toAsciiDigits(body.toNumber || '').trim();
  const subject = String(body.subject || 'SANAD Document Dispatch').trim();
  const documentName = String(body.documentName || 'document.pdf').trim();

  if (!fromNumber || !toNumber) {
    return res.status(400).json({
      ok: false,
      error: 'MISSING_DOC_FAX_NUMBERS',
      message: 'يرجى تحديد رقم المرسل ورقم المستلم للوثيقة.'
    });
  }

  const docFaxRecord = {
    id: `docfax-${Date.now()}-${crypto.randomInt(100, 999)}`,
    fromNumber,
    toNumber,
    subject,
    documentName,
    status: 'delivered',
    direction: 'outbound',
    createdAt: new Date().toISOString()
  };

  clientHubState.docFaxes.push(docFaxRecord);
  if (clientHubState.docFaxes.length > 200) {
    clientHubState.docFaxes.splice(0, clientHubState.docFaxes.length - 200);
  }
  scheduleSaveStore();
  broadcastEvent({ type: 'doc_fax_sent', docFax: docFaxRecord });

  return res.json({ ok: true, docFax: docFaxRecord, fax: docFaxRecord });
});

app.get('/api/markets-weather', (req, res) => {
  const region = String(req.query.region || 'Global').trim() || 'Global';
  return res.json({
    ok: true,
    region,
    note: 'تُحدَّث الأسعار والأرصاد عبر مزودي بيانات خارجيين معتمدين في بيئة الإنتاج.',
    markets: {
      commodities: [
        { code: 'OIL-BRENT/WTI', nameAr: 'النفط الخام والطاقة', statusNote: 'مربوط بمؤشرات الطاقة العالمية' },
        { code: 'XAU-GOLD', nameAr: 'الذهب والمعادن', statusNote: 'مربوط بأسواق المعادن الفورية' },
        { code: 'WHEAT-AGRO', nameAr: 'القمح والحبوب', statusNote: 'مربوط بأسواق السلع الغذائية' },
        { code: 'UREA-FERT', nameAr: 'اليوريا والأسمدة', statusNote: 'مربوط بسوق الأسمدة والمدخلات الزراعية' },
        { code: 'PLASTIC-POLY', nameAr: 'البلاستيك والبتروكيماويات', statusNote: 'مربوط بسوق البوليمرات والخامات الصناعية' }
      ]
    },
    weather: {
      region,
      landWind: 'تتبع سرعة واتجاه الرياح البرية حسب الإحداثيات',
      marineWind: 'تتبع حالة البحر والرياح البحرية والساحلية حسب الإحداثيات'
    }
  });
});

app.post('/api/medical-consult', isRateLimited, (req, res) => {
  if (!clientHubState.protocolConfig.medicalConsultEnabled) {
    return res.status(403).json({
      ok: false,
      error: 'MEDICAL_CONSULT_DISABLED',
      message: 'مسار الاستشارات الطبية متوقف مؤقتاً.'
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const role = ['patient', 'doctor', 'general_ai'].includes(body.role) ? body.role : 'patient';
  const topic = String(body.topic || 'استشارة عامة').trim();
  const prompt = String(body.prompt || '').trim();
  const requesterCard = toAsciiDigits(body.requesterCard || 'guest').trim() || 'guest';

  if (!prompt) {
    return res.status(400).json({
      ok: false,
      error: 'EMPTY_PROMPT',
      message: 'يرجى إدخال نص الاستشارة أو المهمة.'
    });
  }

  const record = {
    id: `med-${Date.now()}-${crypto.randomInt(100, 999)}`,
    role,
    topic,
    requesterCard,
    prompt,
    guidanceSummary:
      'تم تصنيف الطلب وتنظيم النقاط الأساسية للمراجعة؛ يُنصح بتوفير السياق الكامل والفحوصات أو المصادر الموثوقة للتحقق.',
    disclaimer:
      'تنويه علمي ومهني: المحتوى المولّد عبر SANAD AI معلوماتي وتنظيمي ولا يُعد تشخيصاً طبياً أو بديلاً عن مراجعة طبيب مختص.',
    createdAt: new Date().toISOString()
  };

  clientHubState.medicalConsultations.push(record);
  if (clientHubState.medicalConsultations.length > 200) {
    clientHubState.medicalConsultations.splice(0, clientHubState.medicalConsultations.length - 200);
  }
  scheduleSaveStore();

  return res.json({ ok: true, record });
});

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

app.post('/api/mobility/book', isRateLimited, (req, res) => {
  if (!clientHubState.protocolConfig.mobilityEnabled) {
    return res.status(403).json({
      ok: false,
      error: 'MOBILITY_DISABLED',
      message: 'خدمة الحج والعمرة والطيران والتنقل متوقفة مؤقتاً.'
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const serviceType = ['hajj', 'umrah', 'flight', 'ride_sanad'].includes(body.serviceType)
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
  return sendHtmlNoCache(res, htmlFile);
});

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ ok: false, error: 'NOT_FOUND' });
  }
  const htmlFile = resolveHtmlFile('index.html', 'client.html');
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
