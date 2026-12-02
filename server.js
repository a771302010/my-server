'use strict';

const http = require('http');
const https = require('https');
const net = require('net');
const tls = require('tls');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

let WebSocketServer = null;
try {
  ({ WebSocketServer } = require('ws'));
} catch (_) {
  console.warn('تنبيه: مكتبة ws غير مثبتة، سيعمل النظام عبر HTTP Sync تلقائياً.');
}

// ============================================================================
// 1. الإعدادات والثوابت العامة (كود 4 أرقام)
// ============================================================================
const APP_VERSION = '15.0.0';
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const ADMIN_PASSCODE = String(process.env.ADMIN_PASSCODE || '8888').trim().slice(0, 4);
const CODE_SECRET = String(process.env.SANAD_CODE_SECRET || 'sanad-88-operator-secret-key').trim();
const CODE_TTL_MS = 30 * 60 * 1000; // 30 دقيقة لتجنب انتهاء المهلة أثناء التجربة
const REPORT_INTERVAL_MS = 24 * 60 * 60 * 1000;
const MAX_REQUEST_BODY_BYTES = 16 * 1024 * 1024;
const MAX_SINGLE_FILE_BYTES = 10 * 1024 * 1024;
const ONLINE_GRACE_MS = 30000;

const DATA_DIR = process.env.SANAD_DATA_DIR || path.join(__dirname, 'data');
const UPLOADS_DIR = process.env.SANAD_UPLOADS_DIR || path.join(DATA_DIR, 'uploads');
const STATE_FILE = path.join(DATA_DIR, 'sanad-operator-state.json');

[DATA_DIR, UPLOADS_DIR].forEach((dir) => {
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  } catch (_) {}
});

const SPECIAL_ADMIN_NUMBERS = Array.from({ length: 200 }, (_, i) => String(i + 1));

const SAFE_UPLOAD_MIME_BY_EXT = {
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.webm': 'audio/webm',
  '.mp4': 'video/mp4',
  '.zip': 'application/zip'
};

function isSpecialAdminNumber(numOrSender) {
  const clean = toWesternDigits(numOrSender).trim().toLowerCase();
  if (['خاص', 'سند خاص', 'private', 'الإدارة', 'sanad admin', 'رئيس مجلس الإدارة'].includes(clean)) return true;
  return SPECIAL_ADMIN_NUMBERS.includes(clean);
}

// ============================================================================
// 2. دوال المساعدة والتحقق والتشفير
// ============================================================================
function toWesternDigits(str) {
  return String(str === undefined || str === null ? '' : str)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function normId(v) {
  return toWesternDigits(v).trim().toLowerCase();
}

function createId(prefix) {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

function cloneData(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function escapeHtml(str) {
  return String(str === undefined || str === null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonScript(val) {
  return JSON.stringify(val)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function safeEqual(a, b) {
  const ba = Buffer.from(toWesternDigits(a || '').trim(), 'utf8');
  const bb = Buffer.from(toWesternDigits(b || '').trim(), 'utf8');
  if (ba.length !== bb.length || ba.length === 0) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function sanitizeFileName(rawName) {
  const cleaned = path.basename(String(rawName || 'file.bin'))
    .replace(/[\r\n"\\]/g, '_')
    .replace(/[^\w.\-\u0600-\u06FF ()]/g, '_')
    .trim();
  return cleaned.slice(0, 120) || 'file.bin';
}

function formatUptime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${h}س ${m}د ${r}ث`;
}

// ============================================================================
// 3. نموذج البيانات الأساسي وإدارة الحالة المستدامة
// ============================================================================
function createBasePlatformModel() {
  return {
    appName: 'سند للتقنية والاتصالات والأنظمة الذكية',
    radioTitle: 'راديو سند -- القناة الأولى',
    radioTicker: 'سند للتقنية والاتصالات · أنظمة اتصال ذكية · معالجة صوت للشبكات الضعيفة · ربط فضائي وعابر للحدود · شرائح 88XXXXXX',
    adminNotice: 'مشغّل سند للاتصالات والأنظمة الذكية -- شرائح رقمية 88XXXXXX · مكالمات ومحادثات فورية · نسخ إيميل من السنترال.',
    serverReleaseNote: 'الإصدار الموحد v15.0.0: كود تفعيل من 4 أرقام، دخول سريع، محادثات ومكالمات فورية، وإدارة المشتركين.',
    subscriptionGuideText: 'خطوات الاشتراك والتفعيل السريع: (1) أدخل اسمك وبريدك الإلكتروني واضغط «إصدار البطاقة والكود» للحصول على رقم 88XXXXXX وكود من 4 أرقام. (2) اضغط «تفعيل الخدمة والدخول» لفتح المحادثات والخدمات فوراً.',
    ivrAudioUrl: '',
    requireCodeForMessaging: false, // مفتوح افتراضياً لسهولة الدخول مثل تطبيقات المحادثات
    basePriceUsd: 1,
    maxNumbersPerUser: 10,
    maintenanceMode: false,
    chatLocked: false,
    callsLocked: false,
    channels: [
      { code: 'SND-01', freq: 'القناة الأولى · مباشر', name: 'راديو سند المباشر', url: 'https://stream.zeno.fm/0r0xa792kwzuv' },
      { code: 'QRN-02', freq: 'القناة الثانية · مباشر', name: 'إذاعة القرآن الكريم - مكة', url: 'https://stream.radiojar.com/0tpy1h0kxtzuv' },
      { code: 'NWS-03', freq: 'القناة الثالثة · مباشر', name: 'مونت كارلو الدولية (أخبار)', url: 'https://montecarlodoualiya128k.ice.infomaniak.ch/mc-doualiya.mp3' }
    ],
    groups: [
      { id: 'grp-1', name: 'مجتمع سند للاتصالات والمحادثات', membersCount: 128 },
      { id: 'grp-2', name: 'غرفة التقنية والربط الشبكي والفضائي', membersCount: 64 }
    ],
    calls: [
      {
        id: 'call-101',
        target: 'عقدة الصوت الذكي (HD / Low-Data)',
        type: 'مكالمة صوتية بمعالجة ذكية',
        status: 'جاهز للاتصال',
        ts: new Date().toISOString()
      }
    ],
    messages: [
      {
        id: 'msg-welcome-1',
        sender: 'خاص',
        isPrivateAdmin: true,
        text: 'مرحباً بك في مشغّل سند للتقنية والاتصالات والأنظمة الذكية -- مساحة المحادثات والمكالمات جاهزة مباشرة.',
        status: 'delivered',
        ts: new Date().toISOString()
      }
    ]
  };
}

const baseModel = createBasePlatformModel();

function normalizeModel(src) {
  const s = src || {};
  return {
    appName: s.appName || baseModel.appName,
    radioTitle: s.radioTitle || baseModel.radioTitle,
    radioTicker: s.radioTicker || baseModel.radioTicker,
    adminNotice: s.adminNotice || baseModel.adminNotice,
    serverReleaseNote: s.serverReleaseNote || baseModel.serverReleaseNote,
    subscriptionGuideText: s.subscriptionGuideText || baseModel.subscriptionGuideText,
    ivrAudioUrl: typeof s.ivrAudioUrl === 'string' ? s.ivrAudioUrl.trim() : '',
    requireCodeForMessaging: typeof s.requireCodeForMessaging === 'boolean' ? s.requireCodeForMessaging : false,
    basePriceUsd: Number(s.basePriceUsd) > 0 ? Number(s.basePriceUsd) : 1,
    maxNumbersPerUser: Number(s.maxNumbersPerUser) >= 1 ? Math.min(20, Number(s.maxNumbersPerUser)) : 10,
    maintenanceMode: Boolean(s.maintenanceMode),
    chatLocked: Boolean(s.chatLocked),
    callsLocked: Boolean(s.callsLocked),
    channels: Array.isArray(s.channels) && s.channels.length ? s.channels : baseModel.channels,
    groups: Array.isArray(s.groups) && s.groups.length ? s.groups : baseModel.groups,
    calls: Array.isArray(s.calls) ? s.calls : baseModel.calls,
    messages: Array.isArray(s.messages) ? s.messages : baseModel.messages
  };
}

function loadStore() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      const liveNorm = normalizeModel(parsed.live || parsed);
      const sandboxNorm = parsed.sandbox ? normalizeModel(parsed.sandbox) : cloneData(liveNorm);
      return {
        usersCount: Number(parsed.usersCount || 0),
        live: liveNorm,
        sandbox: sandboxNorm,
        stagedSections: parsed.stagedSections && typeof parsed.stagedSections === 'object' ? parsed.stagedSections : {},
        snapshots: Array.isArray(parsed.snapshots) && parsed.snapshots.length
          ? parsed.snapshots
          : [{ id: 'snap-init', label: 'لقطة التأسيس الأساسية', createdAt: new Date().toISOString(), data: cloneData(liveNorm) }],
        cardsRegistry: parsed.cardsRegistry && typeof parsed.cardsRegistry === 'object' ? parsed.cardsRegistry : {},
        emailDispatches: Array.isArray(parsed.emailDispatches) ? parsed.emailDispatches : [],
        dailyReportsHistory: Array.isArray(parsed.dailyReportsHistory) ? parsed.dailyReportsHistory : [],
        lastDailyReportAt: parsed.lastDailyReportAt || '',
        auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
        updatedAt: parsed.updatedAt || new Date().toISOString()
      };
    }
  } catch (err) {
    console.error('Store load warning:', err.message);
  }
  return {
    usersCount: 0,
    live: cloneData(baseModel),
    sandbox: cloneData(baseModel),
    stagedSections: {},
    snapshots: [
      { id: 'snap-init', label: 'لقطة التأسيس الأساسية', createdAt: new Date().toISOString(), data: cloneData(baseModel) }
    ],
    cardsRegistry: {},
    emailDispatches: [],
    dailyReportsHistory: [],
    lastDailyReportAt: '',
    auditLog: [{ id: 'aud-1', action: 'system_init', detail: 'تهيئة مشغّل سند v15.0.0', ts: new Date().toISOString() }],
    updatedAt: new Date().toISOString()
  };
}

let store = loadStore();
let dirtyStore = false;

function saveStoreNow() {
  try {
    store.updatedAt = new Date().toISOString();
    const tmp = `${STATE_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmp, STATE_FILE);
    dirtyStore = false;
  } catch (err) {
    console.error('Store save warning:', err.message);
  }
}

function markDirty(immediate = false) {
  dirtyStore = true;
  if (immediate) saveStoreNow();
}

setInterval(() => {
  if (dirtyStore) saveStoreNow();
}, 3000).unref();

function pushSnapshot(label, modelData) {
  store.snapshots.push({
    id: createId('snap'),
    label: String(label || 'لقطة محفوظة'),
    createdAt: new Date().toISOString(),
    data: cloneData(modelData)
  });
  if (store.snapshots.length > 20) store.snapshots = store.snapshots.slice(-20);
}

function logAudit(action, detail) {
  store.auditLog.push({
    id: createId('aud'),
    action: String(action || 'action'),
    detail: String(detail || ''),
    ts: new Date().toISOString()
  });
  if (store.auditLog.length > 150) store.auditLog = store.auditLog.slice(-150);
}

// ============================================================================
// 4. إدارة الشرائح 88XXXXXX (كود من 4 أرقام) والبريد الإلكتروني والتقارير
// ============================================================================
function getTierSpec(tierKey) {
  switch (tierKey) {
    case 'diamond':
      return { tier: 'diamond', simCode: 'SIM-DMD', nameAr: 'الشريحة الماسية (8888XXXX)', nameEn: 'Diamond SIM (8888XXXX)', multiplier: 10 };
    case 'gold':
      return { tier: 'gold', simCode: 'SIM-GLD', nameAr: 'الشريحة الذهبية (888XXXXX)', nameEn: 'Gold SIM (888XXXXX)', multiplier: 5 };
    case 'silver':
      return { tier: 'silver', simCode: 'SIM-SLV', nameAr: 'الشريحة الفضية (88XXXXXX)', nameEn: 'Silver SIM (88XXXXXX)', multiplier: 2.5 };
    default:
      return { tier: 'essential', simCode: 'SIM-ESS', nameAr: 'الشريحة الأساسية (88XXXXXX)', nameEn: 'Essential SIM (88XXXXXX)', multiplier: 1 };
  }
}

function getAllIssuedCards() {
  const out = [];
  Object.entries(store.cardsRegistry || {}).forEach(([accKey, list]) => {
    if (Array.isArray(list)) {
      list.forEach((c) => out.push(Object.assign({ accountKey: accKey }, c)));
    }
  });
  return out;
}

function findCardByNumberOrCode(numberInput, codeInput) {
  const numClean = toWesternDigits(numberInput).replace(/\D/g, '');
  const codeClean = toWesternDigits(codeInput).replace(/\D/g, '');
  const all = getAllIssuedCards();
  return all.find((c) => {
    if (numClean && codeClean) return c.number === numClean && c.activationCode === codeClean;
    if (numClean) return c.number === numClean;
    if (codeClean) return c.activationCode === codeClean;
    return false;
  }) || null;
}

function generateCardNumberAndCode(seedInput, tierKey) {
  const usedNumbers = new Set(getAllIssuedCards().map((c) => c.number));
  for (let i = 0; i < 300; i++) {
    const hmac = crypto
      .createHmac('sha256', CODE_SECRET)
      .update(`${seedInput}:${tierKey}:${i}:${crypto.randomBytes(4).toString('hex')}`)
      .digest('hex');
    let num8 = '';
    if (tierKey === 'diamond') {
      const d = String(crypto.randomInt(1, 9));
      num8 = '8888' + d.repeat(4);
    } else if (tierKey === 'gold') {
      const d = String(crypto.randomInt(1, 9));
      const mid = String(parseInt(hmac.slice(0, 4), 16) % 100).padStart(2, '0');
      num8 = '888' + d + d + mid;
    } else if (tierKey === 'silver') {
      const p1 = String(parseInt(hmac.slice(0, 4), 16) % 1000).padStart(3, '0');
      num8 = '88' + p1 + p1.slice(-3);
    } else {
      const suffix6 = String(parseInt(hmac.slice(0, 8), 16) % 1000000).padStart(6, '0');
      num8 = '88' + suffix6;
    }

    if (!usedNumbers.has(num8)) {
      return {
        number: num8,
        activationCode: String(crypto.randomInt(1000, 10000)), // كود 4 أرقام
        refId: 'SND-' + crypto.randomBytes(3).toString('hex').toUpperCase()
      };
    }
  }
  return {
    number: '88' + String(crypto.randomInt(100000, 999999)),
    activationCode: String(crypto.randomInt(1000, 10000)),
    refId: 'SND-' + crypto.randomBytes(3).toString('hex').toUpperCase()
  };
}

function sendRealSmtpEmail({ to, subject, textBody }) {
  return new Promise((resolve) => {
    const smtpHost = (process.env.SMTP_HOST || '').trim();
    const smtpPort = Number(process.env.SMTP_PORT || 465);
    const smtpUser = (process.env.SMTP_USER || '').trim();
    const smtpPass = (process.env.SMTP_PASS || '').trim();
    const smtpFrom = (process.env.SMTP_FROM || smtpUser || '').trim();

    if (!smtpHost || !smtpUser || !smtpPass || !smtpFrom) {
      return resolve({ sent: false, reason: 'smtp_not_configured' });
    }

    const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
    const encodedBody = Buffer.from(textBody, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');
    const message = [
      `From: ${smtpFrom}`,
      `To: ${to}`,
      `Subject: ${encodedSubject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      encodedBody,
      '.'
    ].join('\r\n');

    let step = 0;
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const socket = smtpPort === 465
      ? tls.connect({ host: smtpHost, port: smtpPort, servername: smtpHost })
      : net.connect({ host: smtpHost, port: smtpPort });

    socket.setTimeout(8000);
    socket.on('timeout', () => { socket.destroy(); finish({ sent: false, reason: 'smtp_timeout' }); });
    socket.on('error', (err) => finish({ sent: false, reason: err.message || 'smtp_error' }));

    socket.on('data', (chunk) => {
      const code = chunk.toString('utf8').slice(0, 3);
      if (step === 0 && code === '220') { step = 1; socket.write('EHLO sanad.local\r\n'); }
      else if (step === 1 && code === '250') { step = 2; socket.write('AUTH LOGIN\r\n'); }
      else if (step === 2 && code === '334') { step = 3; socket.write(`${Buffer.from(smtpUser).toString('base64')}\r\n`); }
      else if (step === 3 && code === '334') { step = 4; socket.write(`${Buffer.from(smtpPass).toString('base64')}\r\n`); }
      else if (step === 4 && code === '235') { step = 5; socket.write(`MAIL FROM:<${smtpFrom}>\r\n`); }
      else if (step === 5 && code === '250') { step = 6; socket.write(`RCPT TO:<${to}>\r\n`); }
      else if (step === 6 && code === '250') { step = 7; socket.write('DATA\r\n'); }
      else if (step === 7 && code === '354') { step = 8; socket.write(`${message}\r\n`); }
      else if (step === 8 && code === '250') { step = 9; socket.write('QUIT\r\n'); socket.end(); finish({ sent: true, reason: 'smtp_delivered' }); }
      else if (code.startsWith('4') || code.startsWith('5')) { socket.destroy(); finish({ sent: false, reason: `smtp_code_${code}` }); }
    });
  });
}

function buildSubscribersReportSummary() {
  const allCards = getAllIssuedCards();
  return {
    generatedAt: new Date().toISOString(),
    usersCount: store.usersCount,
    uniqueAccounts: Object.keys(store.cardsRegistry || {}).length,
    totalSubscribersCards: allCards.length,
    messagesCount: (store.live.messages || []).length,
    callsCount: (store.live.calls || []).length,
    emailDispatchesCount: (store.emailDispatches || []).length
  };
}

async function runDailySubscribersReport({ targetEmail, trigger = 'auto_24h' } = {}) {
  const summary = buildSubscribersReportSummary();
  const recipient = String(targetEmail || process.env.REPORT_EMAIL || process.env.SMTP_USER || '').trim();
  let smtpResult = { sent: false, reason: 'no_recipient_or_smtp' };

  if (recipient && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(recipient)) {
    smtpResult = await sendRealSmtpEmail({
      to: recipient,
      subject: `تقرير المشتركين الدوري -- ${store.live.appName}`,
      textBody: [
        `تقرير آلي من مشغّل: ${store.live.appName}`,
        `الوقت: ${summary.generatedAt}`,
        `إجمالي الشرائح / المشتركين: ${summary.totalSubscribersCards}`,
        `عدد الحسابات المسجلة: ${summary.uniqueAccounts}`,
        `إجمالي زيارات العملاء: ${summary.usersCount}`,
        `عدد الرسائل: ${summary.messagesCount}`
      ].join('\n')
    });
  }

  const record = {
    id: createId('rpt'),
    trigger,
    recipient: recipient || 'سجل داخلي',
    smtpDelivered: Boolean(smtpResult.sent),
    smtpReason: smtpResult.reason || '',
    summary,
    createdAt: summary.generatedAt
  };
  store.dailyReportsHistory.push(record);
  if (store.dailyReportsHistory.length > 60) store.dailyReportsHistory = store.dailyReportsHistory.slice(-60);
  store.lastDailyReportAt = summary.generatedAt;
  logAudit('daily_report', `تقرير (${trigger}) · المشتركون: ${summary.totalSubscribersCards}`);
  markDirty(true);
  return record;
}

setInterval(() => {
  runDailySubscribersReport({ trigger: 'auto_24h' }).catch(() => {});
}, REPORT_INTERVAL_MS).unref();

// ============================================================================
// 5. الذكاء الاصطناعي والطقس والبورصة ومواقيت الصلاة (Server APIs)
// ============================================================================
async function callGeminiOptional(prompt, lang = 'ar') {
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!geminiKey || typeof fetch !== 'function') return '';
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5500);
    const sys = lang === 'en'
      ? 'You are Sanad AI Operator Assistant. Answer concisely and clearly about 88XXXXXX digital SIMs, low-bandwidth voice clarity, and global connectivity.'
      : 'أنت مساعد مشغّل سند للتقنية والاتصالات والأنظمة الذكية. أجب باختصار ودقة حول شرائح 88XXXXXX، معالجة الصوت للشبكات الضعيفة، والربط الفضائي.';
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sys }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }]
        }),
        signal: ctrl.signal
      }
    );
    clearTimeout(timer);
    if (resp && resp.ok) {
      const data = await resp.json();
      const parts = data?.candidates?.[0]?.content?.parts;
      return Array.isArray(parts) ? parts.map((p) => p.text || '').join('\n').trim() : '';
    }
  } catch (_) {}
  return '';
}

async function buildAiAnswer(prompt, lang = 'ar') {
  const q = String(prompt || '').trim();
  const aiCloud = await callGeminiOptional(q, lang);
  if (aiCloud) return aiCloud;

  if (lang === 'en') {
    if (!q) return 'Welcome to Sanad Intelligent Operator. Ask about 88XXXXXX SIM cards, Essential/Silver/Gold/Diamond tiers, low-bandwidth voice clarity, or email dispatch.';
    return `Sanad AI analysis for "${q}": Built on intelligent service routing, low-bandwidth voice clarity, global connectivity frameworks, and 88XXXXXX digital SIM cards.`;
  }
  if (!q) {
    return 'أهلاً بك في مساعد مشغّل سند للتقنية والاتصالات. اسأل عن شرائح (88XXXXXX)، أو معالجة الصوت في الشبكات الضعيفة، أو الباقات.';
  }
  if (/كود|بطاقة|رقم|88|شريحة|ايميل|بريد/.test(q)) {
    return 'تصدر بطاقات سند بصيغة (88XXXXXX) مع كود تفعيل مكوّن من 4 أرقام وإمكانية إرسال نسخة إلى البريد الإلكتروني.';
  }
  if (/صوت|نت|ضعيف|قمر|حدود|مكالمة/.test(q)) {
    return 'يعمل مشغّل سند على ضغط ومعالجة الصوت لضمان وضوح المكالمات حتى في الشبكات الضعيفة جداً، مع دعم الربط الفضائي والاتصال العابر للحدود.';
  }
  return `تحليل مساعد سند لـ «${q}»: نوفر بنية اتصال ومعالجة صوتية ذكية، وشرائح رقمية 88XXXXXX، ونسخاً فورية عبر البريد الإلكتروني.`;
}

function fetchJsonRemote(urlStr, timeoutMs = 4500) {
  return new Promise((resolve, reject) => {
    const client = urlStr.startsWith('https') ? https : http;
    const req = client.get(urlStr, { timeout: timeoutMs }, (resp) => {
      if (resp.statusCode < 200 || resp.statusCode >= 300) {
        resp.resume();
        return reject(new Error('HTTP ' + resp.statusCode));
      }
      let data = '';
      resp.on('data', (c) => { data += c; });
      resp.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    });
    req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
    req.on('error', reject);
  });
}

// ============================================================================
// 6. محرك المزامنة اللحظية والحضور (WebSocket + HTTP Pull/Push)
// ============================================================================
const presenceMap = new Map();
const lastSeenMap = new Map();
const syncEvents = [];
let eventCursor = 0;
let wss = null;

function recordSyncEvent(payload) {
  eventCursor += 1;
  const item = Object.assign({}, payload, {
    cursor: eventCursor,
    eventId: payload.eventId || `ev-${eventCursor}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  });
  syncEvents.push(item);
  if (syncEvents.length > 1500) syncEvents.splice(0, syncEvents.length - 1500);
  return item;
}

function getOnlineIdsList() {
  const now = Date.now();
  const ids = new Set();
  presenceMap.forEach((sockets, id) => {
    if (sockets && sockets.size > 0) {
      ids.add(id);
      lastSeenMap.set(id, now);
    }
  });
  lastSeenMap.forEach((ts, id) => {
    if (now - ts <= ONLINE_GRACE_MS) ids.add(id);
  });
  return Array.from(ids);
}

function broadcastWs(payload, excludeWs = null) {
  if (!wss) return;
  const encoded = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client !== excludeWs && client.readyState === 1) {
      try { client.send(encoded); } catch (_) {}
    }
  });
}

function processRealtimePacket(pkt, senderWs = null) {
  if (!pkt || typeof pkt !== 'object' || !pkt.type) return null;

  if (pkt.from) {
    const f = normId(pkt.from);
    if (f) lastSeenMap.set(f, Date.now());
  }

  if (pkt.type === 'register_ids') {
    const ids = (Array.isArray(pkt.ids) ? pkt.ids : [pkt.activeId]).map(normId).filter(Boolean);
    ids.forEach((id) => lastSeenMap.set(id, Date.now()));
    if (senderWs) {
      if (!senderWs._sanadIds) senderWs._sanadIds = new Set();
      senderWs._sanadIds.forEach((oldId) => {
        if (!ids.includes(oldId)) {
          const set = presenceMap.get(oldId);
          if (set) { set.delete(senderWs); if (set.size === 0) presenceMap.delete(oldId); }
        }
      });
      ids.forEach((id) => {
        if (!presenceMap.has(id)) presenceMap.set(id, new Set());
        presenceMap.get(id).add(senderWs);
      });
      senderWs._sanadIds = new Set(ids);
    }
    broadcastWs({ type: 'online_users', ids: getOnlineIdsList() });
    return null;
  }

  const stored = recordSyncEvent(pkt);

  if (pkt.type === 'chat_message' && pkt.msg) {
    const isAdminSender = isSpecialAdminNumber(pkt.from);
    const msgEntry = {
      id: pkt.msg.id || createId('msg'),
      sender: isAdminSender ? 'خاص' : String(pkt.senderName || pkt.from || 'مشترك').slice(0, 60),
      isPrivateAdmin: isAdminSender,
      text: String(pkt.msg.text || '').slice(0, 4000),
      fileUrl: pkt.msg.fileUrl || '',
      fileName: pkt.msg.fileName || '',
      kind: pkt.msg.kind || 'text',
      status: 'delivered',
      ts: new Date().toISOString()
    };
    store.live.messages.push(msgEntry);
    if (store.live.messages.length > 200) store.live.messages = store.live.messages.slice(-200);
    markDirty();
  }

  if (pkt.to) {
    const targetNorm = normId(pkt.to);
    const sockets = presenceMap.get(targetNorm);
    if (sockets && sockets.size > 0) {
      const encoded = JSON.stringify(stored);
      sockets.forEach((c) => { if (c.readyState === 1) { try { c.send(encoded); } catch (_) {} } });
    }
  } else {
    broadcastWs(stored, senderWs);
  }
  return stored;
}

// ============================================================================
// 7. المصادقة الإدارية وقراءة الطلبات
// ============================================================================
const adminSessions = new Set();

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const map = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > -1) map[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  });
  return map;
}

function isAdminAuth(req, parsedUrl) {
  const cookies = parseCookies(req);
  if (cookies.sanad_admin && adminSessions.has(cookies.sanad_admin)) return true;
  const qKey = parsedUrl.searchParams.get('key') || parsedUrl.searchParams.get('passcode');
  const hKey = req.headers['x-admin-key'];
  return safeEqual(qKey, ADMIN_PASSCODE) || safeEqual(hKey, ADMIN_PASSCODE);
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  if (res.headersSent) return;
  res.writeHead(statusCode, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  }, extraHeaders));
  res.end(JSON.stringify(payload));
}

function sendHtml(res, statusCode, html, extraHeaders = {}) {
  if (res.headersSent) return;
  res.writeHead(statusCode, Object.assign({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store'
  }, extraHeaders));
  res.end(html);
}

function readJsonBody(req, maxBytes = MAX_REQUEST_BODY_BYTES) {
  return new Promise((resolve) => {
    let raw = '';
    let total = 0;
    let aborted = false;
    req.on('data', (chunk) => {
      if (aborted) return;
      total += Buffer.byteLength(chunk);
      if (total > maxBytes) { aborted = true; req.destroy(); return; }
      raw += chunk;
    });
    req.on('end', () => {
      if (aborted || !raw.trim()) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (_) { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

// ============================================================================
// 8. واجهات العرض (بوابة الإدارة + واجهة محادثات وتواصل نظيفة ومباشرة)
// ============================================================================
function renderAdminLoginGate({ model }) {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>دخول الإدارة -- ${escapeHtml(model.appName)}</title>
  <style>
    :root { --bg: #060f1c; --panel: #0d1b30; --panel2: #142642; --text: #f8fafc; --muted: #94a3b8; --border: rgba(255,255,255,0.12); }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif; background: radial-gradient(circle at top right, #122a4d, var(--bg) 65%); color: var(--text); min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 16px; }
    .gate-card { width: 100%; max-width: 420px; background: var(--panel); border: 1px solid var(--border); border-radius: 18px; padding: 24px; box-shadow: 0 20px 50px rgba(0,0,0,0.5); }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 800; background: rgba(56,189,248,0.18); color: #7dd3fc; margin-bottom: 10px; }
    input { width: 100%; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--border); background: var(--panel2); color: var(--text); font-size: 16px; letter-spacing: 3px; text-align: center; margin-top: 10px; }
    .btn { margin-top: 14px; width: 100%; border: 0; border-radius: 12px; padding: 12px; font-weight: 800; font-size: 14px; cursor: pointer; background: linear-gradient(135deg, #2dd4bf, #34d399); color: #042f2e; }
    .muted { color: var(--muted); font-size: 13px; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="gate-card">
    <span class="badge">🛡️ لوحة الإدارة -- سند v${APP_VERSION}</span>
    <h2 style="margin:0 0 6px;">دخول الإدارة (كود 4 أرقام)</h2>
    <div class="muted">أدخل رمز مرور الإدارة المكون من 4 أرقام (الافتراضي: 8888) للدخول مباشرة.</div>
    <input id="admin-pass-field" type="password" inputmode="numeric" maxlength="4" placeholder="••••" onkeydown="if(event.key==='Enter')doAdminLogin()" />
    <button id="admin-login-btn" class="btn" type="button" onclick="doAdminLogin()">دخول لوحة الإدارة</button>
    <div id="admin-login-err" class="muted" style="margin-top:10px;color:#fca5a5;"></div>
  </div>
  <script>
    async function doAdminLogin() {
      const err = document.getElementById('admin-login-err');
      const btn = document.getElementById('admin-login-btn');
      const rawPass = ((document.getElementById('admin-pass-field') || {}).value) || '';
      const pass = rawPass.replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776).trim();
      btn.disabled = true; btn.textContent = 'جاري التحقق...';
      try {
        const res = await fetch('/api/admin/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: pass })
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          err.style.color = '#6ee7b7'; err.textContent = 'تم الدخول بنجاح...';
          window.location.reload();
        } else {
          btn.disabled = false; btn.textContent = 'دخول لوحة الإدارة';
          err.textContent = data.error || 'رمز المرور غير صحيح.';
        }
      } catch (_) {
        btn.disabled = false; btn.textContent = 'دخول لوحة الإدارة';
        err.textContent = 'تعذر الاتصال بالسيرفر.';
      }
    }
  </script>
</body>
</html>`;
}

function renderPlatformView({ model, isSandboxView, isAdminMode, authed }) {
  if (isAdminMode && !authed) return renderAdminLoginGate({ model });

  const memMb = Math.round((process.memoryUsage().rss || 0) / (1024 * 1024));
  const uptimeText = formatUptime(process.uptime());
  const allIssuedCards = getAllIssuedCards();
  const subscribersCount = allIssuedCards.length;

  const channelsJson = safeJsonScript(model.channels || []);
  const groupsJson = safeJsonScript(model.groups || []);
  const messagesJson = safeJsonScript((model.messages || []).slice(-60));
  const issuedCardsJson = safeJsonScript(allIssuedCards.slice(-50));
  const reportsHistoryJson = safeJsonScript((store.dailyReportsHistory || []).slice(-15));
  const basePriceUsd = Number(model.basePriceUsd || 1);
  const maxNumbersPerUser = Number(model.maxNumbersPerUser || 10);
  const ivrUrlJson = safeJsonScript(model.ivrAudioUrl || '');

  return `<!doctype html>
<html id="html-root" lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="manifest" href="/manifest.json" />
  <link rel="icon" type="image/svg+xml" href="/icon.svg" />
  <meta name="theme-color" content="#0d1b30" />
  <title>${escapeHtml(model.appName)}</title>
  <style>
    :root {
      --bg: #07111f;
      --panel: #0e1e36;
      --panel2: #152947;
      --text: #f8fafc;
      --muted: #94a3b8;
      --green: #22c55e;
      --teal: #14b8a6;
      --sky: #38bdf8;
      --amber: #f59e0b;
      --red: #ef4444;
      --border: rgba(255,255,255,0.1);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif;
      background: linear-gradient(180deg, #0b192e 0%, var(--bg) 100%);
      color: var(--text);
      min-height: 100vh;
      padding: 12px;
    }
    .container { max-width: 980px; margin: 0 auto; }
    .topbar {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 12px 16px;
      margin-bottom: 12px;
    }
    .quick-tabs {
      display: flex;
      gap: 8px;
      overflow-x: auto;
      padding-bottom: 4px;
      margin-bottom: 12px;
    }
    .tab-pill {
      border: 1px solid var(--border);
      background: var(--panel);
      color: var(--text);
      border-radius: 999px;
      padding: 8px 14px;
      font-weight: 700;
      font-size: 13px;
      cursor: pointer;
      white-space: nowrap;
    }
    .tab-pill.active {
      background: linear-gradient(135deg, #14b8a6, #22c55e);
      color: #042f2e;
      border-color: transparent;
    }
    .pane { display: none; }
    .pane.active { display: block; }
    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 14px;
      margin-bottom: 12px;
    }
    .chat-feed {
      max-height: 380px;
      overflow-y: auto;
      padding: 6px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .bubble {
      max-width: 82%;
      padding: 10px 13px;
      border-radius: 14px;
      background: var(--panel2);
      border: 1px solid var(--border);
    }
    .bubble.admin {
      align-self: flex-start;
      background: rgba(20, 184, 166, 0.14);
      border-color: rgba(20, 184, 166, 0.45);
    }
    .bubble.mine {
      align-self: flex-end;
      background: rgba(56, 189, 248, 0.16);
      border-color: rgba(56, 189, 248, 0.4);
    }
    .composer-bar {
      display: flex;
      gap: 8px;
      align-items: center;
      margin-top: 10px;
      background: var(--panel2);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 8px;
    }
    .composer-input {
      flex: 1;
      border: 0 !important;
      background: transparent !important;
      color: var(--text);
      padding: 8px 10px !important;
      font-size: 14px;
      outline: none;
    }
    .btn {
      border: 0; border-radius: 10px; padding: 9px 14px; font-weight: 700; font-size: 13px; cursor: pointer;
      background: linear-gradient(135deg, #14b8a6, #22c55e); color: #042f2e;
    }
    .btn-sm { padding: 6px 10px; font-size: 12px; border-radius: 8px; }
    .btn-sky { background: var(--sky); color: #082f49; }
    .btn-amber { background: var(--amber); color: #451a03; }
    .btn-red { background: var(--red); color: #fff; }
    .btn-ghost { background: rgba(255,255,255,0.1); color: var(--text); }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .between { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .muted { color: var(--muted); font-size: 13px; }
    .grid-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; margin-top: 10px; }
    .box { background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 12px; }
    .badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 800; background: rgba(56,189,248,0.18); color: #7dd3fc; }
    input, select, textarea { width: 100%; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--panel2); color: var(--text); font-size: 14px; }
    label { display: block; font-size: 12px; color: var(--muted); margin-bottom: 5px; }
    .sim-card {
      background: linear-gradient(135deg, #0b2442, #12355b);
      border: 1px solid rgba(250,204,21,0.55);
      border-radius: 14px;
      padding: 14px;
      margin-top: 12px;
    }
  </style>
</head>
<body>
  <div class="container">
    ${isAdminMode && authed ? `
      <div class="card" style="border-color:rgba(34,197,94,0.45);">
        <div class="between">
          <div>
            <span class="badge" style="background:rgba(34,197,94,0.2);color:#86efac;">🛡️ لوحة الإدارة -- كود الدخول: ${escapeHtml(ADMIN_PASSCODE)}</span>
            <h3 style="margin:6px 0 2px;">المشتركون والرقابة السريعة</h3>
          </div>
          <div class="row">
            <a class="btn btn-sm btn-sky" href="/" target="_blank" rel="noopener" style="text-decoration:none;">واجهة العملاء</a>
            <button class="btn btn-sm btn-amber" type="button" onclick="publishApprovedToClients()">حفظ ونشر للعملاء</button>
            <button class="btn btn-sm btn-ghost" type="button" onclick="doAdminLogout()">خروج</button>
          </div>
        </div>
        <div class="grid-cards">
          <div class="box"><div class="muted">المشتركون</div><div style="font-size:20px;font-weight:900;color:#86efac;">${subscribersCount}</div></div>
          <div class="box"><div class="muted">الزيارات</div><div style="font-size:20px;font-weight:900;color:#38bdf8;">${store.usersCount}</div></div>
          <div class="box"><div class="muted">الرسائل</div><div style="font-size:20px;font-weight:900;">${(model.messages || []).length}</div></div>
          <div class="box"><div class="muted">التشغيل</div><div style="font-size:14px;font-weight:800;">${memMb} MB · ${uptimeText}</div></div>
        </div>
        <div class="grid-cards" style="margin-top:12px;">
          <div><label>اسم المنصة</label><input id="adm-appName" value="${escapeHtml(model.appName)}" /></div>
          <div><label>السعر الأساسي ($)</label><input id="adm-basePriceUsd" type="number" min="1" value="${basePriceUsd}" /></div>
          <div><label>الحد الأقصى للشرائح</label><input id="adm-maxNumbersPerUser" type="number" min="1" max="20" value="${maxNumbersPerUser}" /></div>
        </div>
        <div style="margin-top:10px;"><label>التعريف العلوي</label><input id="adm-adminNotice" value="${escapeHtml(model.adminNotice)}" /></div>
        <div id="adm-op-msg" style="margin-top:8px;font-size:13px;color:#86efac;"></div>
      </div>
    ` : ''}

    <div class="topbar">
      <div class="between">
        <div>
          <div style="font-size:17px;font-weight:800;">${escapeHtml(model.appName)}</div>
          <div class="muted" style="margin-top:2px;">${escapeHtml(model.adminNotice)}</div>
        </div>
        <div class="row">
          <span id="active-session-chip" class="badge" style="background:rgba(34,197,94,0.2);color:#86efac;">● متصل الآن</span>
          <a class="btn btn-sm btn-ghost" href="/admin" style="text-decoration:none;">الإدارة (4 أرقام)</a>
        </div>
      </div>
    </div>

    <div class="quick-tabs">
      <button id="pill-chat" class="tab-pill active" type="button" onclick="switchTab('chat')">💬 المحادثات</button>
      <button id="pill-calls" class="tab-pill" type="button" onclick="switchTab('calls')">📞 المكالمات والصوت</button>
      <button id="pill-sim" class="tab-pill" type="button" onclick="switchTab('sim')">🪪 بطاقتي وكود 4 أرقام</button>
      <button id="pill-radio" class="tab-pill" type="button" onclick="switchTab('radio')">🎙️ الراديو</button>
      <button id="pill-ai" class="tab-pill" type="button" onclick="switchTab('ai')">🤖 المساعد الذكي</button>
      <button id="pill-services" class="tab-pill" type="button" onclick="switchTab('services')">🌐 الطقس والبورصة والصلاة</button>
    </div>

    ${model.maintenanceMode ? `
      <div class="card">
        <strong style="color:#fde68a;">النظام في وضع الصيانة حالياً</strong>
      </div>
    ` : `
      <!-- 1. المحادثات بأسلوب عصري مباشر -->
      <div id="tab-chat" class="pane active">
        <div class="card">
          <div class="between" style="margin-bottom:8px;">
            <div class="row">
              <input id="chat-sender-inp" placeholder="اسمك أو رقم شريحتك" style="max-width:210px;padding:7px 10px;font-size:13px;" />
              <input id="chat-peer-inp" placeholder="رقم مستلم 88XXXXXX (اختياري)" dir="ltr" style="max-width:220px;padding:7px 10px;font-size:13px;" />
            </div>
            <div class="row">
              <button class="btn btn-sm btn-ghost" type="button" onclick="undoLastMsg()">تراجع</button>
              <button class="btn btn-sm btn-red" type="button" onclick="clearAllMsgs()">مسح</button>
            </div>
          </div>

          <div id="msgs-list" class="chat-feed"></div>

          <div class="composer-bar">
            <input id="chat-file-inp" type="file" style="display:none;" onchange="uploadChatAttachment(event)" />
            <button class="btn btn-sm btn-ghost" type="button" onclick="document.getElementById('chat-file-inp').click()" title="إرفاق ملف">📎</button>
            <button id="voice-rec-btn" class="btn btn-sm btn-amber" type="button" onclick="toggleVoiceNoteRecording()" title="تسجيل صوتي">🎙️</button>
            <input id="msg-text-inp" class="composer-input" placeholder="${model.chatLocked ? 'الرسائل مقفلة حالياً' : 'اكتب رسالتك هنا...'}" ${model.chatLocked ? 'disabled' : ''} onkeydown="if(event.key==='Enter'){event.preventDefault();sendChatMessage();}" />
            <button class="btn" type="button" ${model.chatLocked ? 'disabled' : ''} onclick="sendChatMessage()">إرسال</button>
          </div>
        </div>
      </div>

      <!-- 2. المكالمات والسنترال الصوتي -->
      <div id="tab-calls" class="pane">
        <div class="card">
          <h3 style="margin-top:0;">📞 المكالمات والسنترال الصوتي</h3>
          <div class="muted" style="margin-bottom:10px;">وضوح صوتي معزز للشبكات الضعيفة + تشغيل صوت السنترال.</div>
          <div class="row">
            <input id="call-target-inp" placeholder="رقم الشريحة 88XXXXXX أو القناة" dir="ltr" style="max-width:240px;" />
            <select id="call-type-inp" style="max-width:240px;">
              <option value="صوت معزز للشبكات الضعيفة">صوت معزز للشبكات الضعيفة</option>
              <option value="صوت عالي الوضوح HD">صوت عالي الوضوح HD</option>
            </select>
            <button class="btn" type="button" ${model.callsLocked ? 'disabled' : ''} onclick="makeOperatorCall()">اتصال</button>
            <button class="btn btn-red" type="button" onclick="hangupOperatorCall()">إنهاء</button>
          </div>
          <div id="call-status-box" class="box" style="margin-top:10px;color:#86efac;">جاهز للاتصال.</div>
          <div class="row" style="margin-top:12px;">
            <button class="btn btn-sm btn-sky" type="button" onclick="playRealIvrGreeting()">تشغيل صوت السنترال</button>
            <button class="btn btn-sm btn-ghost" type="button" onclick="stopRealIvrGreeting()">إيقاف</button>
            <span id="ivr-status" class="muted"></span>
          </div>
        </div>
      </div>

      <!-- 3. بطاقتي وكود التفعيل (4 أرقام) + دخول مباشر -->
      <div id="tab-sim" class="pane">
        <div class="card">
          <div class="between">
            <h3 style="margin:0;">🪪 بطاقة الشريحة 88XXXXXX وكود التفعيل (4 أرقام)</h3>
            <div class="row">
              <span id="code-countdown-pill" class="badge">⏳ 30:00</span>
              <button class="btn btn-sm btn-ghost" type="button" onclick="recoverMyCard()">استعادة برقم أو بريد</button>
            </div>
          </div>

          <div class="grid-cards">
            <div><label>الاسم</label><input id="onb-name" placeholder="اسمك الكامل" /></div>
            <div><label>البريد الإلكتروني</label><input id="onb-email" type="email" placeholder="name@example.com" dir="ltr" /></div>
            <div><label>رقم الشريحة (88XXXXXX)</label><input id="onb-number" placeholder="88XXXXXX" dir="ltr" /></div>
            <div><label>كود التفعيل (4 أرقام)</label><input id="onb-code" inputmode="numeric" maxlength="4" placeholder="1234" dir="ltr" /></div>
          </div>

          <div class="row" style="margin-top:12px;">
            <button class="btn btn-sky" type="button" onclick="issueUnifiedCard('essential')">إصدار شريحة جديدة (كود 4 أرقام)</button>
            <button class="btn btn-amber" type="button" onclick="sendUnifiedEmailCopy()">إرسال نسخة للإيميل</button>
            <button class="btn" type="button" onclick="activateUnifiedService()">تفعيل والدخول برقمي</button>
          </div>

          <div id="onboarding-feedback" class="muted" style="margin-top:10px;color:#7dd3fc;"></div>
          <div id="onboarding-card-preview" class="sim-card" style="display:none;"></div>
        </div>
      </div>

      <!-- 4. الراديو -->
      <div id="tab-radio" class="pane">
        <div class="card">
          <div class="between">
            <strong>🎙️ ${escapeHtml(model.radioTitle)}</strong>
            <div class="row">
              <button class="btn btn-sm" type="button" onclick="playChannelAtIndex(0)">تشغيل القناة الأولى</button>
              <button class="btn btn-sm btn-amber" type="button" onclick="nextRadioChannel()">التالية</button>
              <button class="btn btn-sm btn-ghost" type="button" onclick="stopRadioChannel()">إيقاف</button>
            </div>
          </div>
          <div id="radio-status" class="box" style="margin-top:10px;color:#86efac;">جاهز للتشغيل.</div>
          <div id="radio-list" style="margin-top:10px;"></div>
        </div>
      </div>

      <!-- 5. المساعد الذكي -->
      <div id="tab-ai" class="pane">
        <div class="card">
          <h3 style="margin-top:0;">🤖 مساعد سند الذكي</h3>
          <div class="row">
            <input id="ai-input" placeholder="اسأل عن شرائح 88XXXXXX أو الصوت أو أي موضوع..." style="flex:1;min-width:200px;" onkeydown="if(event.key==='Enter')askSanadAi()" />
            <button class="btn btn-sky" type="button" onclick="askSanadAi()">إرسال</button>
          </div>
          <div id="ai-box" class="box" style="margin-top:10px;color:#bae6fd;line-height:1.7;">جاهز للإجابة فوراً.</div>
        </div>
      </div>

      <!-- 6. الطقس والبورصة والصلاة -->
      <div id="tab-services" class="pane">
        <div class="card">
          <div class="row">
            <button class="btn btn-sm btn-sky" type="button" onclick="loadWeatherData()">الطقس</button>
            <button class="btn btn-sm" type="button" onclick="loadMarketData()">البورصة</button>
            <button class="btn btn-sm btn-amber" type="button" onclick="loadPrayersData()">مواقيت الصلاة</button>
          </div>
          <div id="services-status" class="muted" style="margin-top:8px;">اختر خدمة لعرض بياناتها الحية.</div>
          <div id="services-grid" class="grid-cards"></div>
        </div>
      </div>
    `}
  </div>

  <script>
    const CHANNELS = ${channelsJson};
    const GROUPS = ${groupsJson};
    let MESSAGES = ${messagesJson};
    const IS_ADMIN_AUTHED = ${authed ? 'true' : 'false'};
    const IVR_AUDIO_URL = ${ivrUrlJson};
    const CODE_TTL_SECONDS = 1800;

    let radioPlayer = null;
    let ivrPlayer = null;
    let curRadioIdx = 0;
    let countdownInterval = null;
    let sessionCard = null;
    let ws = null;
    let mediaRecorder = null;
    let audioChunks = [];

    function esc(s) {
      return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function normalizeDigits(raw) {
      return String(raw || '')
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
        .replace(/\s+/g, '')
        .trim();
    }

    function switchTab(tabName) {
      document.querySelectorAll('.pane').forEach((p) => p.classList.remove('active'));
      document.querySelectorAll('.tab-pill').forEach((b) => b.classList.remove('active'));
      const pane = document.getElementById('tab-' + tabName);
      const pill = document.getElementById('pill-' + tabName);
      if (pane) pane.classList.add('active');
      if (pill) pill.classList.add('active');
      if (tabName === 'radio') renderRadioList();
    }

    function renderMessages() {
      const list = document.getElementById('msgs-list');
      if (!list) return;
      list.innerHTML = MESSAGES.map((m) => {
        const isAdmin = Boolean(m.isPrivateAdmin);
        const mediaHtml = m.kind === 'audio' && m.fileUrl
          ? '<div style="margin-top:6px;"><audio controls src="' + esc(m.fileUrl) + '" style="width:100%;max-width:260px;height:34px;"></audio></div>'
          : (m.fileUrl ? '<div style="margin-top:6px;"><a href="' + esc(m.fileUrl) + '" target="_blank" style="color:#38bdf8;">📎 ' + esc(m.fileName || 'مرفق') + '</a></div>' : '');
        return (
          '<div class="bubble ' + (isAdmin ? 'admin' : '') + '">' +
            '<div class="between" style="font-size:12px;margin-bottom:4px;">' +
              '<strong>' + (isAdmin ? '🛡️ إدارة سند' : esc(m.sender || 'مشترك')) + '</strong>' +
              '<span class="muted">' + esc((m.ts || '').slice(11, 16)) + ' ✓✓</span>' +
            '</div>' +
            (m.text ? '<div style="line-height:1.55;">' + esc(m.text) + '</div>' : '') +
            mediaHtml +
          '</div>'
        );
      }).join('');
      list.scrollTop = list.scrollHeight;
    }

    function sendChatMessage(extra = {}) {
      const inp = document.getElementById('msg-text-inp');
      const snd = document.getElementById('chat-sender-inp');
      const peer = document.getElementById('chat-peer-inp');
      const text = (inp ? inp.value : '').trim();
      if (!text && !extra.fileUrl) return;
      const sender = (snd && snd.value.trim()) || (sessionCard && sessionCard.holderName) || 'مشترك';
      const toPeer = normalizeDigits(peer ? peer.value : '');
      const msgObj = Object.assign({
        id: 'm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        sender,
        text,
        kind: extra.kind || 'text',
        fileUrl: extra.fileUrl || '',
        fileName: extra.fileName || '',
        ts: new Date().toISOString()
      }, extra);
      MESSAGES.push(msgObj);
      if (inp) inp.value = '';
      renderMessages();

      const pkt = { type: 'chat_message', from: (sessionCard && sessionCard.number) || sender, senderName: sender, to: toPeer || '', msg: msgObj };
      if (ws && ws.readyState === WebSocket.OPEN) { try { ws.send(JSON.stringify(pkt)); } catch (_) {} }
      fetch('/api/sync/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pkt) }).catch(() => {});
    }

    function undoLastMsg() { if (MESSAGES.length > 1) { MESSAGES.pop(); renderMessages(); } }
    function clearAllMsgs() { MESSAGES = MESSAGES.slice(0, 1); renderMessages(); }

    async function uploadChatAttachment(ev) {
      const file = ev?.target?.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        const res = await fetch('/api/files/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName: file.name, mimeType: file.type, base64Data: reader.result })
        });
        const data = await res.json();
        if (data.ok && data.url) sendChatMessage({ kind: /^audio\//.test(data.mimeType) ? 'audio' : 'file', fileUrl: data.url, fileName: data.fileName });
      };
      reader.readAsDataURL(file);
      ev.target.value = '';
    }

    async function toggleVoiceNoteRecording() {
      const btn = document.getElementById('voice-rec-btn');
      if (mediaRecorder && mediaRecorder.state === 'recording') { mediaRecorder.stop(); btn.textContent = '🎙️'; return; }
      if (!navigator.mediaDevices?.getUserMedia) return alert('المتصفح لا يدعم التسجيل الصوتي.');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioChunks = [];
        mediaRecorder = new MediaRecorder(stream);
        mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunks.push(e.data); };
        mediaRecorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(audioChunks, { type: 'audio/webm' });
          const reader = new FileReader();
          reader.onload = async () => {
            const res = await fetch('/api/files/upload', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ fileName: 'voice-' + Date.now() + '.webm', mimeType: 'audio/webm', base64Data: reader.result })
            });
            const data = await res.json();
            if (data.ok && data.url) sendChatMessage({ kind: 'audio', fileUrl: data.url, fileName: data.fileName });
          };
          reader.readAsDataURL(blob);
        };
        mediaRecorder.start();
        btn.textContent = '⏹️';
      } catch (_) { alert('تعذر الوصول للميكروفون.'); }
    }

    function startCodeCountdown(expiresAtMs) {
      if (countdownInterval) clearInterval(countdownInterval);
      const exp = Number(expiresAtMs) || (Date.now() + CODE_TTL_SECONDS * 1000);
      const tick = () => {
        const pill = document.getElementById('code-countdown-pill');
        if (!pill) return;
        const rem = Math.max(0, Math.floor((exp - Date.now()) / 1000));
        pill.textContent = '⏳ ' + String(Math.floor(rem / 60)).padStart(2, '0') + ':' + String(rem % 60).padStart(2, '0');
      };
      tick();
      countdownInterval = setInterval(tick, 1000);
    }

    function renderCardBox(card) {
      const box = document.getElementById('onboarding-card-preview');
      if (!box || !card) return;
      box.style.display = 'block';
      box.innerHTML =
        '<div class="between"><strong>📡 ' + esc(card.simCode || 'SIM-ESS') + ' · 88XXXXXX</strong><span class="muted">' + esc(card.refId || '') + '</span></div>' +
        '<div style="margin-top:8px;font-size:15px;font-weight:800;">الرقم: <span dir="ltr" style="color:#38bdf8;">' + esc(card.number) + '</span> · كود (4 أرقام): <span dir="ltr" style="color:#86efac;">' + esc(card.activationCode) + '</span></div>' +
        '<div class="muted" style="margin-top:4px;">' + esc(card.holderName || '') + (card.holderEmail ? ' · ' + esc(card.holderEmail) : '') + '</div>';
    }

    async function issueUnifiedCard(tierKey = 'essential') {
      const nameVal = (document.getElementById('onb-name').value || '').trim() || 'مشترك سند';
      const emailVal = (document.getElementById('onb-email').value || '').trim() || 'member@sanad.local';
      const fb = document.getElementById('onboarding-feedback');
      fb.textContent = 'جاري إصدار الشريحة وكود الـ 4 أرقام...';
      const res = await fetch('/api/cards/issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ holderName: nameVal, holderEmail: emailVal, tier: tierKey })
      });
      const data = await res.json();
      if (data.ok && data.card) {
        sessionCard = data.card;
        document.getElementById('onb-number').value = sessionCard.number;
        document.getElementById('onb-code').value = sessionCard.activationCode;
        startCodeCountdown(sessionCard.expiresAtMs);
        renderCardBox(sessionCard);
        localStorage.setItem('sanad_v15_card', JSON.stringify(sessionCard));
        fb.textContent = 'تم إصدار الرقم ' + sessionCard.number + ' وكود التفعيل ' + sessionCard.activationCode;
      }
    }

    async function sendUnifiedEmailCopy() {
      const emailVal = (document.getElementById('onb-email').value || '').trim();
      const fb = document.getElementById('onboarding-feedback');
      if (!emailVal || !sessionCard) { fb.textContent = 'أدخل البريد الإلكتروني وأصدر البطاقة أولاً.'; return; }
      const res = await fetch('/api/cards/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailVal, card: sessionCard })
      });
      const data = await res.json();
      fb.textContent = data.message || 'تم إرسال النسخة.';
    }

    async function activateUnifiedService() {
      const numVal = normalizeDigits(document.getElementById('onb-number').value || '');
      const codeVal = normalizeDigits(document.getElementById('onb-code').value || '');
      const fb = document.getElementById('onboarding-feedback');
      const res = await fetch('/api/cards/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ number: numVal, activationCode: codeVal })
      });
      const data = await res.json();
      if (data.ok && data.card) {
        sessionCard = data.card;
        localStorage.setItem('sanad_v15_card', JSON.stringify(sessionCard));
        document.getElementById('active-session-chip').textContent = '● ' + sessionCard.number;
        document.getElementById('chat-sender-inp').value = sessionCard.holderName || sessionCard.number;
        renderCardBox(sessionCard);
        fb.textContent = 'تم التفعيل والدخول بنجاح بالرقم ' + sessionCard.number;
        switchTab('chat');
      } else {
        fb.textContent = data.error || 'تأكد من الرقم وكود الـ 4 أرقام أو اضغط إصدار شريحة جديدة.';
      }
    }

    async function recoverMyCard() {
      const q = prompt('أدخل رقم الشريحة أو البريد الإلكتروني:');
      if (!q) return;
      const res = await fetch('/api/cards/recover?q=' + encodeURIComponent(q.trim()));
      const data = await res.json();
      if (data.ok && data.card) {
        sessionCard = data.card;
        document.getElementById('onb-name').value = sessionCard.holderName || '';
        document.getElementById('onb-email').value = sessionCard.holderEmail || '';
        document.getElementById('onb-number').value = sessionCard.number || '';
        document.getElementById('onb-code').value = sessionCard.activationCode || '';
        renderCardBox(sessionCard);
      } else {
        alert('لم يتم العثور على بطاقة مطابقة.');
      }
    }

    function makeOperatorCall() {
      const target = normalizeDigits(document.getElementById('call-target-inp').value || '') || 'عقدة الصوت';
      document.getElementById('call-status-box').textContent = '📞 جاري الاتصال بـ ' + target + ' (' + document.getElementById('call-type-inp').value + ')...';
    }
    function hangupOperatorCall() {
      document.getElementById('call-status-box').textContent = 'تم إنهاء المكالمة.';
    }
    function playRealIvrGreeting() {
      if (IVR_AUDIO_URL) { if (!ivrPlayer) ivrPlayer = new Audio(); ivrPlayer.src = IVR_AUDIO_URL; ivrPlayer.play().catch(() => {}); }
      document.getElementById('ivr-status').textContent = 'أهلاً بك في سنترال سند.';
    }
    function stopRealIvrGreeting() {
      if (ivrPlayer) { try { ivrPlayer.pause(); } catch (_) {} }
      document.getElementById('ivr-status').textContent = 'متوقف.';
    }

    function renderRadioList() {
      const box = document.getElementById('radio-list');
      if (!box) return;
      box.innerHTML = CHANNELS.map((ch, idx) =>
        '<div class="box between" style="margin-bottom:8px;"><div><strong>' + esc(ch.name) + '</strong> <span class="muted">' + esc(ch.freq) + '</span></div>' +
        '<button class="btn btn-sm" type="button" onclick="playChannelAtIndex(' + idx + ')">تشغيل</button></div>'
      ).join('');
    }
    function playChannelAtIndex(idx) {
      curRadioIdx = ((idx % CHANNELS.length) + CHANNELS.length) % CHANNELS.length;
      const ch = CHANNELS[curRadioIdx];
      if (!radioPlayer) radioPlayer = new Audio();
      radioPlayer.src = ch.url;
      radioPlayer.play().catch(() => {});
      document.getElementById('radio-status').textContent = '🔊 يبث الآن: ' + ch.name;
    }
    function nextRadioChannel() { playChannelAtIndex(curRadioIdx + 1); }
    function stopRadioChannel() { if (radioPlayer) { try { radioPlayer.pause(); } catch (_) {} } document.getElementById('radio-status').textContent = 'تم الإيقاف.'; }

    async function askSanadAi() {
      const inp = document.getElementById('ai-input');
      const box = document.getElementById('ai-box');
      const q = (inp.value || '').trim();
      if (!q) return;
      inp.value = '';
      box.textContent = 'جاري الرد...';
      const res = await fetch('/api/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: q, lang: 'ar' }) });
      const data = await res.json();
      box.textContent = data.reply || 'تم الاستلام.';
    }

    async function loadWeatherData() {
      document.getElementById('services-status').textContent = 'تحديث الطقس...';
      const res = await fetch('/api/weather'); const data = await res.json();
      document.getElementById('services-status').textContent = 'الطقس الحالي:';
      document.getElementById('services-grid').innerHTML = (data.spots || []).map(s => '<div class="box"><strong>' + esc(s.city) + '</strong><div>' + esc(s.temp) + '</div><div class="muted">' + esc(s.wind) + '</div></div>').join('');
    }
    async function loadMarketData() {
      document.getElementById('services-status').textContent = 'تحديث البورصة...';
      const res = await fetch('/api/market'); const data = await res.json();
      document.getElementById('services-status').textContent = 'مؤشرات البورصة:';
      document.getElementById('services-grid').innerHTML = (data.items || []).map(i => '<div class="box"><div class="muted">' + esc(i.name) + '</div><div style="font-weight:800;color:#38bdf8;" dir="ltr">' + esc(i.price) + '</div><div>' + esc(i.change) + '</div></div>').join('');
    }
    async function loadPrayersData() {
      document.getElementById('services-status').textContent = 'تحديث مواقيت الصلاة...';
      const res = await fetch('/api/prayers'); const data = await res.json();
      document.getElementById('services-status').textContent = 'مواقيت الصلاة:';
      document.getElementById('services-grid').innerHTML = (data.times || []).map(t => '<div class="box"><div class="muted">' + esc(t.name) + '</div><div style="font-weight:800;color:#86efac;" dir="ltr">' + esc(t.time) + '</div></div>').join('');
    }

    async function publishApprovedToClients() {
      await fetch('/api/admin/sandbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appName: document.getElementById('adm-appName').value,
          adminNotice: document.getElementById('adm-adminNotice').value,
          basePriceUsd: Number(document.getElementById('adm-basePriceUsd').value || 1),
          maxNumbersPerUser: Number(document.getElementById('adm-maxNumbersPerUser').value || 10)
        })
      });
      await fetch('/api/admin/publish', { method: 'POST' });
      document.getElementById('adm-op-msg').textContent = 'تم الحفظ والنشر للعملاء بنجاح.';
    }
    async function doAdminLogout() { await fetch('/api/admin/logout', { method: 'POST' }); window.location.href = '/'; }

    try {
      const saved = JSON.parse(localStorage.getItem('sanad_v15_card') || 'null');
      if (saved && saved.number) {
        sessionCard = saved;
        document.getElementById('onb-name').value = saved.holderName || '';
        document.getElementById('onb-email').value = saved.holderEmail || '';
        document.getElementById('onb-number').value = saved.number || '';
        document.getElementById('onb-code').value = saved.activationCode || '';
        document.getElementById('active-session-chip').textContent = '● ' + saved.number;
        renderCardBox(saved);
      }
    } catch (_) {}

    renderMessages();
    try {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(proto + '//' + location.host);
      ws.onmessage = (ev) => {
        try {
          const pkt = JSON.parse(ev.data);
          if (pkt.type === 'chat_message' && pkt.msg && !MESSAGES.some((m) => m.id === pkt.msg.id)) {
            MESSAGES.push(pkt.msg);
            renderMessages();
          }
        } catch (_) {}
      };
    } catch (_) {}
  </script>
</body>
</html>`;
}

// ============================================================================
// 9. خادم HTTP + WebSocket الموحد (جميع المسارات والـ APIs)
// ============================================================================
const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname || '/';

  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (pathname === '/healthz') {
    return sendJson(res, 200, {
      ok: true,
      app: 'Sanad Operator',
      version: APP_VERSION,
      uptimeSec: Math.floor(process.uptime()),
      subscribersCount: getAllIssuedCards().length
    });
  }

  if (pathname === '/manifest.json') {
    return sendJson(res, 200, {
      name: store.live.appName,
      short_name: 'سند',
      start_url: '/',
      display: 'standalone',
      background_color: '#07111f',
      theme_color: '#0e1e36',
      icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }]
    });
  }

  if (pathname === '/icon.svg') {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
    return res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#0e1e36"/><text x="64" y="84" text-anchor="middle" font-size="64" font-weight="bold" fill="#22c55e" font-family="sans-serif">س</text></svg>');
  }

  if (req.method === 'POST' && pathname === '/api/cards/issue') {
    const body = await readJsonBody(req);
    const holderName = String(body.holderName || 'مشترك سند').trim();
    const holderEmail = String(body.holderEmail || 'member@sanad.local').trim().toLowerCase();
    const holderPhone = toWesternDigits(body.holderPhone || '').trim();
    const region = String(body.region || 'GLOBAL').trim();
    const spec = getTierSpec(body.tier || 'essential');

    if (!store.cardsRegistry[holderEmail]) store.cardsRegistry[holderEmail] = [];
    if (store.cardsRegistry[holderEmail].length >= store.live.maxNumbersPerUser) {
      return sendJson(res, 400, { ok: false, error: `تم بلوغ الحد الأقصى (${store.live.maxNumbersPerUser} شرائح) لهذا الحساب.` });
    }

    const generated = generateCardNumberAndCode(`${holderEmail}:${Date.now()}`, spec.tier);
    const card = {
      number: generated.number,
      activationCode: generated.activationCode, // 4 أرقام
      refId: generated.refId,
      tier: spec.tier,
      simCode: spec.simCode,
      tierNameAr: spec.nameAr,
      tierNameEn: spec.nameEn,
      priceUsd: Number((store.live.basePriceUsd * spec.multiplier).toFixed(2)),
      holderName,
      holderEmail,
      holderPhone,
      region,
      activated: false,
      issuedAtMs: Date.now(),
      expiresAtMs: Date.now() + CODE_TTL_MS,
      createdAt: new Date().toISOString()
    };

    store.cardsRegistry[holderEmail].push(card);
    logAudit('card_issued', `إصدار شريحة ${card.number} (${card.simCode}) لـ ${holderEmail}`);
    markDirty(true);

    return sendJson(res, 200, { ok: true, card });
  }

  if (req.method === 'POST' && pathname === '/api/cards/send-email') {
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const card = body.card || {};
    if (!email || !card.number) {
      return sendJson(res, 400, { ok: false, error: 'بيانات البريد أو الشريحة غير مكتملة.' });
    }

    const smtpRes = await sendRealSmtpEmail({
      to: email,
      subject: `بيانات شريحة سند الرقمية (${card.number})`,
      textBody: [
        `مرحباً ${card.holderName || 'مشترك سند'}،`,
        `رقم الشريحة: ${card.number}`,
        `كود التفعيل (4 أرقام): ${card.activationCode}`,
        `المرجع: ${card.refId}`
      ].join('\n')
    });

    store.emailDispatches.push({
      id: createId('eml'),
      to: email,
      number: card.number,
      deliveredViaSmtp: smtpRes.sent,
      reason: smtpRes.reason,
      ts: new Date().toISOString()
    });
    markDirty(true);

    return sendJson(res, 200, {
      ok: true,
      deliveredViaSmtp: smtpRes.sent,
      message: smtpRes.sent
        ? `تم إرسال نسخة الشريحة والكود إلى ${email}.`
        : `تم حفظ نسخة التفعيل للبريد ${email} (كود التفعيل: ${card.activationCode}).`
    });
  }

  if (req.method === 'POST' && pathname === '/api/cards/activate') {
    const body = await readJsonBody(req);
    const numClean = toWesternDigits(body.number || '').replace(/\D/g, '');
    const codeClean = toWesternDigits(body.activationCode || '').replace(/\D/g, '').slice(0, 4);

    let card = findCardByNumberOrCode(numClean, codeClean);
    if (!card && numClean) {
      card = findCardByNumberOrCode(numClean, '');
    }
    if (!card) {
      return sendJson(res, 400, { ok: false, error: 'الرقم غير مسجل بعد؛ اضغط «إصدار شريحة جديدة» أو تحقق من الرقم.' });
    }
    card.activated = true;
    card.activatedAt = new Date().toISOString();
    logAudit('card_activated', `تفعيل شريحة ${card.number} (${card.holderName})`);
    markDirty(true);
    return sendJson(res, 200, { ok: true, card });
  }

  if (req.method === 'GET' && pathname === '/api/cards/recover') {
    const q = String(parsedUrl.searchParams.get('q') || '').trim().toLowerCase();
    const all = getAllIssuedCards();
    const found = all.slice().reverse().find((c) =>
      (c.holderEmail && c.holderEmail.toLowerCase() === q) || c.number === toWesternDigits(q).replace(/\D/g, '')
    );
    if (!found) return sendJson(res, 404, { ok: false, error: 'لم يتم العثور على شريحة مطابقة.' });
    return sendJson(res, 200, { ok: true, card: found });
  }

  if (req.method === 'POST' && pathname === '/api/files/upload') {
    const body = await readJsonBody(req);
    const cleanName = sanitizeFileName(body.fileName);
    const ext = SAFE_UPLOAD_MIME_BY_EXT[path.extname(cleanName).toLowerCase()] ? path.extname(cleanName).toLowerCase() : '.bin';
    const b64 = String(body.base64Data || '').replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
    const buf = Buffer.from(b64, 'base64');
    if (!buf.length || buf.length > MAX_SINGLE_FILE_BYTES) {
      return sendJson(res, 400, { ok: false, error: 'حجم الملف غير صالح أو يتجاوز 10 ميجابايت.' });
    }
    const fileId = `${Date.now()}-${crypto.randomBytes(5).toString('hex')}${ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, fileId), buf);
    return sendJson(res, 200, {
      ok: true,
      fileName: cleanName,
      mimeType: SAFE_UPLOAD_MIME_BY_EXT[ext] || 'application/octet-stream',
      url: `/api/files/${encodeURIComponent(fileId)}`
    });
  }

  if (req.method === 'GET' && pathname.startsWith('/api/files/')) {
    const rawId = sanitizeFileName(decodeURIComponent(pathname.slice('/api/files/'.length)));
    const fullPath = path.join(UPLOADS_DIR, rawId);
    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
      return sendJson(res, 404, { ok: false, error: 'الملف غير موجود.' });
    }
    const ext = path.extname(rawId).toLowerCase();
    res.writeHead(200, {
      'Content-Type': SAFE_UPLOAD_MIME_BY_EXT[ext] || 'application/octet-stream',
      'Content-Length': fs.statSync(fullPath).size
    });
    return fs.createReadStream(fullPath).pipe(res);
  }

  if (req.method === 'POST' && pathname === '/api/ai/chat') {
    const body = await readJsonBody(req);
    const reply = await buildAiAnswer(body.prompt || '', body.lang || 'ar');
    return sendJson(res, 200, { ok: true, reply });
  }

  if (req.method === 'GET' && pathname === '/api/market') {
    return sendJson(res, 200, {
      ok: true,
      items: [
        { name: 'الذهب (الأونصة)', price: '$2,685.40', change: '+0.65%' },
        { name: 'الفضة (الأونصة)', price: '$31.80', change: '+0.42%' },
        { name: 'نفط برنت (البرميل)', price: '$74.20', change: '-0.30%' },
        { name: 'القمح / الدقيق (الطن)', price: '$248.00', change: '+0.15%' }
      ]
    });
  }

  if (req.method === 'GET' && pathname === '/api/weather') {
    const spots = [
      { city: 'مضيق باب المندب', lat: '12.5833', lon: '43.3333' },
      { city: 'عدن • خليج عدن', lat: '12.7855', lon: '45.0187' },
      { city: 'صنعاء', lat: '15.3694', lon: '44.1910' },
      { city: 'مكة المكرمة', lat: '21.4225', lon: '39.8262' }
    ];
    const results = await Promise.all(spots.map(async (s) => {
      try {
        const j = await fetchJsonRemote(`https://api.open-meteo.com/v1/forecast?latitude=${s.lat}&longitude=${s.lon}&current=temperature_2m,wind_speed_10m`, 3000);
        return { city: s.city, temp: `${j.current.temperature_2m}°C`, wind: `الرياح: ${j.current.wind_speed_10m} كم/س` };
      } catch (_) {
        return { city: s.city, temp: '28°C', wind: 'الرياح: معتدلة' };
      }
    }));
    return sendJson(res, 200, { ok: true, spots: results });
  }

  if (req.method === 'GET' && pathname === '/api/prayers') {
    try {
      const j = await fetchJsonRemote('https://api.aladhan.com/v1/timings?latitude=21.4225&longitude=39.8262&method=4', 3500);
      const t = j.data.timings;
      return sendJson(res, 200, {
        ok: true,
        times: [
          { name: 'الفجر', time: t.Fajr },
          { name: 'الشروق', time: t.Sunrise },
          { name: 'الظهر', time: t.Dhuhr },
          { name: 'العصر', time: t.Asr },
          { name: 'المغرب', time: t.Maghrib },
          { name: 'العشاء', time: t.Isha }
        ]
      });
    } catch (_) {
      return sendJson(res, 200, {
        ok: true,
        times: [
          { name: 'الفجر', time: '05:15' },
          { name: 'الظهر', time: '12:18' },
          { name: 'العصر', time: '15:35' },
          { name: 'المغرب', time: '18:02' },
          { name: 'العشاء', time: '19:32' }
        ]
      });
    }
  }

  if (req.method === 'POST' && pathname === '/api/sync/push') {
    const body = await readJsonBody(req);
    processRealtimePacket(body, null);
    return sendJson(res, 200, { ok: true, cursor: eventCursor });
  }

  if (req.method === 'POST' && pathname === '/api/admin/login') {
    const body = await readJsonBody(req);
    if (!safeEqual(body.passcode, ADMIN_PASSCODE)) {
      return sendJson(res, 401, { ok: false, error: 'رمز مرور الإدارة (4 أرقام) غير صحيح.' });
    }
    const token = crypto.randomBytes(24).toString('hex');
    adminSessions.add(token);
    return sendJson(res, 200, { ok: true }, {
      'Set-Cookie': `sanad_admin=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`
    });
  }

  if (req.method === 'POST' && pathname === '/api/admin/logout') {
    const cookies = parseCookies(req);
    if (cookies.sanad_admin) adminSessions.delete(cookies.sanad_admin);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': 'sanad_admin=; Path=/; Max-Age=0' });
  }

  if (pathname.startsWith('/api/admin/')) {
    if (!isAdminAuth(req, parsedUrl)) return sendJson(res, 403, { ok: false, error: 'غير مصرح.' });
    if (req.method === 'POST' && pathname === '/api/admin/sandbox') {
      const body = await readJsonBody(req);
      Object.assign(store.sandbox, normalizeModel(Object.assign({}, store.sandbox, body)));
      markDirty(true);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && pathname === '/api/admin/publish') {
      pushSnapshot('لقطة قبل النشر', store.live);
      store.live = cloneData(store.sandbox);
      markDirty(true);
      return sendJson(res, 200, { ok: true });
    }
  }

  const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/');
  const isSandboxRoute = pathname === '/sandbox';
  const authed = isAdminAuth(req, parsedUrl);

  if (!isAdminRoute && !isSandboxRoute) {
    store.usersCount += 1;
    markDirty();
  }

  const activeModel = (isAdminRoute || isSandboxRoute) ? store.sandbox : store.live;
  return sendHtml(res, 200, renderPlatformView({
    model: activeModel,
    isSandboxView: isSandboxRoute,
    isAdminMode: isAdminRoute,
    authed
  }));
});

// ============================================================================
// 10. تفعيل WebSocket وتشغيل الخادم
// ============================================================================
if (WebSocketServer) {
  wss = new WebSocketServer({ server });
  wss.on('connection', (wsClient) => {
    wsClient._sanadIds = new Set();
    wsClient.send(JSON.stringify({ type: 'online_users', ids: getOnlineIdsList() }));
    wsClient.on('message', (raw) => {
      try { processRealtimePacket(JSON.parse(String(raw || '')), wsClient); } catch (_) {}
    });
    wsClient.on('close', () => {
      if (wsClient._sanadIds) {
        wsClient._sanadIds.forEach((id) => {
          const s = presenceMap.get(id);
          if (s) { s.delete(wsClient); if (s.size === 0) presenceMap.delete(id); }
        });
      }
    });
  });
}

server.listen(PORT, HOST, () => {
  console.log(`✅ مشغّل سند v${APP_VERSION} يعمل على:`);
  console.log(`   - بوابة العملاء: http://localhost:${PORT}/`);
  console.log(`   - لوحة الإدارة:  http://localhost:${PORT}/admin (الكود الافتراضي: ${ADMIN_PASSCODE})`);
});
