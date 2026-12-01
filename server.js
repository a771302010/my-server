'use strict';

const http = require('http');
const https = require('https');
const net = require('net');
const tls = require('tls');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const ADMIN_PASSCODE = process.env.ADMIN_PASSCODE || '88888888';
const CODE_SECRET = process.env.SANAD_CODE_SECRET || 'sanad-88-protocol-secret-key';
const CODE_TTL_MS = 5 * 60 * 1000;
const REPORT_INTERVAL_MS = 24 * 60 * 60 * 1000;
const DATA_DIR = path.join(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'sanad-state.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const SPECIAL_ADMIN_NUMBERS = Array.from({ length: 200 }, (_, i) => String(i + 1));

function isSpecialAdminNumber(numOrSender) {
  const clean = String(numOrSender || '').trim();
  if (clean === 'خاص' || clean.toLowerCase() === 'private' || clean === 'الإدارة' || clean.toLowerCase() === 'sanad admin') {
    return true;
  }
  return SPECIAL_ADMIN_NUMBERS.includes(clean);
}

function createBasePlatformModel() {
  return {
    appName: 'سند للتقنية والاتصالات والأنظمة الذكية',
    radioTitle: 'راديو سند -- القناة الأولى',
    radioTicker: 'سند للتقنية والاتصالات · أنظمة اتصال ذكية · معالجة صوت للشبكات الضعيفة · ربط فضائي وعابر للحدود · أرقام 88XXXXXX',
    adminNotice: 'سند للتقنية والاتصالات والأنظمة الذكية -- أرقام 88XXXXXX · شرائح رقمية · أكواد تفعيل · نسخ إيميل من السنترال.',
    serverReleaseNote: 'بروتوكول رسمي: بطاقة شريحة بشعار سند، عدّاد 5 دقائق يبدأ عند الإصدار فقط، وإدارة المشتركين والنسخة التجريبية.',
    subscriptionGuideText: 'البروتوكول الرسمي للتفعيل: (1) إدخال الاسم والبريد الإلكتروني والمنطقة. (2) إصدار شريحة 88XXXXXX وكود 8 أرقام وبدء مهلة 5 دقائق. (3) إرسال نسخة الإيميل اختيارياً. (4) تأكيد الكود وتفعيل الخدمة.',
    ivrAudioUrl: '',
    requireCodeForMessaging: true,
    basePriceUsd: 1,
    maxNumbersPerUser: 10,
    maintenanceMode: false,
    chatLocked: false,
    callsLocked: false,
    channels: [
      { code: 'SND-01', freq: 'القناة الأولى · مباشر', name: 'راديو سند', url: 'https://stream.zeno.fm/0r0xa792kwzuv' },
      { code: 'QRN-02', freq: 'القناة الثانية · مباشر', name: 'إذاعة القرآن الكريم المباشرة', url: 'https://n01.radiojar.com/8s5u5tpdtwzuv' }
    ],
    groups: [
      { id: 'grp-1', name: 'مجتمع سند للاتصالات والمحادثات', membersCount: 24 },
      { id: 'grp-2', name: 'غرفة التقنية والذكاء الاصطناعي والربط الشبكي', membersCount: 16 }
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
        id: 'msg-1',
        sender: 'خاص',
        isPrivateAdmin: true,
        text: 'مرحباً بك في سند للتقنية والاتصالات والأنظمة الذكية -- مسار اتصال ومحادثات ومعالجة صوتية ذكية مع بطاقات 88XXXXXX.',
        status: 'delivered',
        ts: new Date().toISOString()
      }
    ]
  };
}

function cloneData(obj) {
  return JSON.parse(JSON.stringify(obj));
}

const baseModel = createBasePlatformModel();

const defaultStore = {
  usersCount: 0,
  live: cloneData(baseModel),
  sandbox: cloneData(baseModel),
  stagedSections: {},
  snapshots: [
    {
      id: 'snap-init',
      label: 'لقطة التأسيس الأساسية (مرجع السيرفر)',
      createdAt: new Date().toISOString(),
      data: cloneData(baseModel)
    }
  ],
  cardsRegistry: {},
  emailDispatches: [],
  dailyReportsHistory: [],
  lastDailyReportAt: '',
  specialAdminPool: SPECIAL_ADMIN_NUMBERS,
  lastSandboxStagedAt: new Date().toISOString(),
  lastPublishedAt: new Date().toISOString(),
  auditLog: [
    {
      id: 'aud-1',
      action: 'system_init',
      detail: 'تهيئة منصة سند للعملاء والإدارة والنسخة التجريبية',
      ts: new Date().toISOString()
    }
  ],
  updatedAt: new Date().toISOString()
};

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
    requireCodeForMessaging: typeof s.requireCodeForMessaging === 'boolean' ? s.requireCodeForMessaging : true,
    basePriceUsd: Number(s.basePriceUsd) > 0 ? Number(s.basePriceUsd) : 1,
    maxNumbersPerUser: Number(s.maxNumbersPerUser) >= 1 ? Math.min(20, Number(s.maxNumbersPerUser)) : 10,
    maintenanceMode: Boolean(s.maintenanceMode),
    chatLocked: Boolean(s.chatLocked),
    callsLocked: Boolean(s.callsLocked),
    channels: Array.isArray(s.channels) && s.channels.length
      ? s.channels
      : (Array.isArray(s.streams) && s.streams.length ? s.streams : baseModel.channels),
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
          : [{ id: 'snap-init', label: 'لقطة مرجعية', createdAt: new Date().toISOString(), data: cloneData(liveNorm) }],
        cardsRegistry: parsed.cardsRegistry && typeof parsed.cardsRegistry === 'object' ? parsed.cardsRegistry : {},
        emailDispatches: Array.isArray(parsed.emailDispatches) ? parsed.emailDispatches : [],
        dailyReportsHistory: Array.isArray(parsed.dailyReportsHistory) ? parsed.dailyReportsHistory : [],
        lastDailyReportAt: parsed.lastDailyReportAt || '',
        specialAdminPool: SPECIAL_ADMIN_NUMBERS,
        lastSandboxStagedAt: parsed.lastSandboxStagedAt || new Date().toISOString(),
        lastPublishedAt: parsed.lastPublishedAt || new Date().toISOString(),
        auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : defaultStore.auditLog,
        updatedAt: parsed.updatedAt || new Date().toISOString()
      };
    }
  } catch (err) {
    console.error('Store load warning:', err.message);
  }
  return cloneData(defaultStore);
}

let store = loadStore();
let dirtyStore = false;

function saveStoreNow() {
  try {
    store.updatedAt = new Date().toISOString();
    fs.writeFileSync(STATE_FILE, JSON.stringify(store, null, 2), 'utf8');
    dirtyStore = false;
  } catch (err) {
    console.error('Store save warning:', err.message);
  }
}

function markDirty(immediate = false) {
  dirtyStore = true;
  if (immediate) saveStoreNow();
}

function createId(prefix) {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

function pushSnapshot(label, modelData) {
  store.snapshots.push({
    id: createId('snap'),
    label: String(label || 'لقطة قبل الترحيل'),
    createdAt: new Date().toISOString(),
    data: cloneData(modelData)
  });
  if (store.snapshots.length > 20) {
    store.snapshots = store.snapshots.slice(-20);
  }
}

function logAudit(action, detail) {
  store.auditLog.push({
    id: createId('aud'),
    action: String(action || 'action'),
    detail: String(detail || ''),
    ts: new Date().toISOString()
  });
  if (store.auditLog.length > 150) {
    store.auditLog = store.auditLog.slice(-150);
  }
}

setInterval(() => {
  if (dirtyStore) saveStoreNow();
}, 3000).unref();

const adminSessions = new Set();

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length !== bb.length || ba.length === 0) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const map = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > -1) {
      map[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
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
  res.writeHead(statusCode, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  }, extraHeaders));
  res.end(JSON.stringify(payload));
}

function sendHtml(res, statusCode, html, extraHeaders = {}) {
  res.writeHead(statusCode, Object.assign({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store'
  }, extraHeaders));
  res.end(html);
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    let aborted = false;
    req.on('data', (chunk) => {
      if (aborted) return;
      raw += chunk;
      if (raw.length > 1e6) {
        aborted = true;
        req.destroy();
      }
    });
    req.on('end', () => {
      if (aborted || !raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (_) {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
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
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Timeout'));
    });
    req.on('error', reject);
  });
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

    const socket = (smtpPort === 465)
      ? tls.connect({ host: smtpHost, port: smtpPort, servername: smtpHost })
      : net.connect({ host: smtpHost, port: smtpPort });

    socket.setTimeout(8000);
    socket.on('timeout', () => {
      socket.destroy();
      finish({ sent: false, reason: 'smtp_timeout' });
    });
    socket.on('error', (err) => {
      finish({ sent: false, reason: err.message || 'smtp_error' });
    });

    socket.on('data', (chunk) => {
      const line = chunk.toString('utf8');
      const code = line.slice(0, 3);
      if (step === 0 && code === '220') {
        step = 1;
        socket.write('EHLO sanad.local\r\n');
      } else if (step === 1 && code === '250') {
        step = 2;
        socket.write('AUTH LOGIN\r\n');
      } else if (step === 2 && code === '334') {
        step = 3;
        socket.write(`${Buffer.from(smtpUser).toString('base64')}\r\n`);
      } else if (step === 3 && code === '334') {
        step = 4;
        socket.write(`${Buffer.from(smtpPass).toString('base64')}\r\n`);
      } else if (step === 4 && code === '235') {
        step = 5;
        socket.write(`MAIL FROM:<${smtpFrom}>\r\n`);
      } else if (step === 5 && code === '250') {
        step = 6;
        socket.write(`RCPT TO:<${to}>\r\n`);
      } else if (step === 6 && code === '250') {
        step = 7;
        socket.write('DATA\r\n');
      } else if (step === 7 && code === '354') {
        step = 8;
        socket.write(`${message}\r\n`);
      } else if (step === 8 && code === '250') {
        step = 9;
        socket.write('QUIT\r\n');
        socket.end();
        finish({ sent: true, reason: 'smtp_delivered' });
      } else if (code.startsWith('4') || code.startsWith('5')) {
        socket.destroy();
        finish({ sent: false, reason: `smtp_code_${code}` });
      }
    });
  });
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

function buildSubscribersReportSummary() {
  const allCards = getAllIssuedCards();
  const uniqueAccounts = Object.keys(store.cardsRegistry || {}).length;
  return {
    generatedAt: new Date().toISOString(),
    usersCount: store.usersCount,
    uniqueAccounts,
    totalSubscribersCards: allCards.length,
    messagesCount: (store.live.messages || []).length,
    callsCount: (store.live.calls || []).length,
    emailDispatchesCount: (store.emailDispatches || []).length
  };
}

async function runDailySubscribersReport({ targetEmail, trigger = 'auto_24h' } = {}) {
  const summary = buildSubscribersReportSummary();
  const recipient = String(
    targetEmail ||
    process.env.REPORT_EMAIL ||
    process.env.SMTP_USER ||
    process.env.SMTP_FROM ||
    ''
  ).trim();

  let smtpResult = { sent: false, reason: 'no_recipient_or_smtp' };
  if (recipient && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(recipient)) {
    smtpResult = await sendRealSmtpEmail({
      to: recipient,
      subject: `تقرير المشتركين الدوري (24 ساعة) -- ${store.live.appName}`,
      textBody: [
        `تقرير آلي من سيرفر: ${store.live.appName}`,
        `الوقت: ${summary.generatedAt}`,
        `إجمالي البطاقات / المشتركين الصادرة: ${summary.totalSubscribersCards}`,
        `عدد الحسابات المسجلة: ${summary.uniqueAccounts}`,
        `إجمالي زيارات العملاء: ${summary.usersCount}`,
        `عدد الرسائل الحالية: ${summary.messagesCount}`,
        `عدد المكالمات المسجلة: ${summary.callsCount}`,
        `عدد نسخ البريد الصادرة: ${summary.emailDispatchesCount}`
      ].join('\n')
    });
  }

  const record = {
    id: createId('rpt'),
    trigger,
    recipient: recipient || 'غير محدد',
    smtpDelivered: Boolean(smtpResult.sent),
    smtpReason: smtpResult.reason || '',
    summary,
    createdAt: summary.generatedAt
  };

  store.dailyReportsHistory.push(record);
  if (store.dailyReportsHistory.length > 60) {
    store.dailyReportsHistory = store.dailyReportsHistory.slice(-60);
  }
  store.lastDailyReportAt = summary.generatedAt;
  logAudit('daily_subscribers_report', `تقرير (${trigger}) · المشتركون: ${summary.totalSubscribersCards} · البريد: ${record.recipient}`);
  markDirty(true);
  return record;
}

setInterval(() => {
  runDailySubscribersReport({ trigger: 'auto_24h' }).catch(() => {});
}, REPORT_INTERVAL_MS).unref();

function getTierSpec(tierKey) {
  switch (tierKey) {
    case 'diamond':
      return {
        tier: 'diamond',
        simCode: 'SIM-DMD',
        nameAr: 'الشريحة الماسية (8888XXXX)',
        nameEn: 'Diamond SIM (8888XXXX)',
        multiplier: 10
      };
    case 'gold':
      return {
        tier: 'gold',
        simCode: 'SIM-GLD',
        nameAr: 'الشريحة الذهبية (888XXXXX)',
        nameEn: 'Gold SIM (888XXXXX)',
        multiplier: 5
      };
    case 'silver':
      return {
        tier: 'silver',
        simCode: 'SIM-SLV',
        nameAr: 'الشريحة الفضية (88XXXXXX)',
        nameEn: 'Silver SIM (88XXXXXX)',
        multiplier: 2.5
      };
    default:
      return {
        tier: 'essential',
        simCode: 'SIM-ESS',
        nameAr: 'الشريحة الأساسية (88XXXXXX)',
        nameEn: 'Essential SIM (88XXXXXX)',
        multiplier: 1
      };
  }
}

function generateCardNumberAndCode(seedInput, tierKey) {
  const usedNumbers = new Set(
    Object.values(store.cardsRegistry || {}).flat().map((c) => c.number)
  );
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
      const actCode = String(crypto.randomInt(10000000, 100000000));
      const refId = 'SND-' + crypto.randomBytes(3).toString('hex').toUpperCase();
      return { number: num8, activationCode: actCode, refId };
    }
  }
  const fallbackNum = '88' + String(crypto.randomInt(100000, 999999));
  return {
    number: fallbackNum,
    activationCode: String(crypto.randomInt(10000000, 100000000)),
    refId: 'SND-' + crypto.randomBytes(3).toString('hex').toUpperCase()
  };
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeJsonScript(val) {
  return JSON.stringify(val)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function formatUptime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${h}س ${m}د ${r}ث`;
}

function buildAiAnswer(prompt, lang = 'ar') {
  const q = String(prompt || '').trim();
  if (lang === 'en') {
    if (!q) return 'Welcome to Sanad Intelligent Systems. Ask about 88XXXXXX SIM cards, Essential/Silver/Gold/Diamond tiers, low-bandwidth voice clarity, satellite & cross-border connectivity, or email dispatch.';
    return `Sanad AI analysis for "${q}": Built on intelligent service routing, low-bandwidth voice clarity, satellite and cross-border connectivity frameworks, and 88XXXXXX digital SIM cards.`;
  }
  if (!q) {
    return 'أهلاً بك في مساعد سند للتقنية والاتصالات والأنظمة الذكية. اسأل عن شرائح (88XXXXXX)، أو معالجة الصوت في الشبكات الضعيفة، أو الربط الفضائي والاتصال العابر للحدود، أو نسخ السنترال عبر البريد الإلكتروني.';
  }
  if (q.includes('كود') || q.includes('بطاقة') || q.includes('رقم') || q.includes('88') || q.includes('شريحة') || q.includes('ايميل') || q.includes('إيميل') || q.includes('بريد')) {
    return 'تصدر بطاقات سند بصيغة (88XXXXXX) مع رمز شريحة واضح (SIM-ESS / SIM-SLV / SIM-GLD / SIM-DMD) وكود تفعيل من 8 أرقام خلال مهلة 5 دقائق من لحظة إصدار الكود، مع إرسال نسخة إلى البريد الإلكتروني.';
  }
  if (q.includes('صوت') || q.includes('نت') || q.includes('ضعيف') || q.includes('قمر') || q.includes('حدود') || q.includes('ذكاء') || q.includes('شركة')) {
    return 'تعمل سند للتقنية والاتصالات والأنظمة الذكية على معالجة الصوت للوضوح في الشبكات الضعيفة، وتوجيه الخدمات الذكية، وأطر الربط الفضائي والاتصال العابر للحدود وفق الضوابط المعتمدة.';
  }
  return `تحليل مساعد سند لـ "${q}": نوفر بنية اتصال ومعالجة صوتية ذكية، وشرائح رقمية 88XXXXXX، ونسخاً عبر البريد الإلكتروني.`;
}

function renderAdminLoginGate({ model }) {
  return `<!doctype html>
<html id="html-root" lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>دخول الإدارة -- ${escapeHtml(model.appName)}</title>
  <style>
    :root {
      --bg: #060f1c;
      --panel: #0d1b30;
      --panel2: #142642;
      --text: #f8fafc;
      --muted: #94a3b8;
      --border: rgba(255,255,255,0.12);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif;
      background: radial-gradient(circle at top right, #122a4d, var(--bg) 65%);
      color: var(--text);
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .gate-card {
      width: 100%;
      max-width: 440px;
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 18px;
      padding: 22px;
    }
    .badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 800;
      background: rgba(56,189,248,0.18);
      color: #7dd3fc;
      margin-bottom: 10px;
    }
    input {
      width: 100%;
      padding: 12px 14px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--panel2);
      color: var(--text);
      font-size: 15px;
      margin-top: 8px;
    }
    .btn {
      margin-top: 12px;
      width: 100%;
      border: 0;
      border-radius: 12px;
      padding: 12px;
      font-weight: 800;
      font-size: 14px;
      cursor: pointer;
      background: linear-gradient(135deg, #2dd4bf, #34d399);
      color: #042f2e;
      box-shadow: 0 0 14px rgba(45, 212, 191, 0.25);
    }
    .muted { color: var(--muted); font-size: 13px; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="gate-card">
    <span class="badge">🛡️ الإدارة -- سند</span>
    <h2 style="margin:0 0 6px;">دخول الإدارة والرقابة والمشتركين</h2>
    <div class="muted">أدخل كلمة سر الإدارة للوصول إلى شاشة المشتركين، الصلاحيات، التقارير، والنسخة التجريبية.</div>
    <input id="admin-pass-field" type="password" placeholder="أدخل كلمة سر الإدارة" onkeydown="if(event.key==='Enter')doAdminLogin()" />
    <button id="admin-login-btn" class="btn" type="button" onclick="doAdminLogin()">دخول الإدارة</button>
    <div id="admin-login-err" class="muted" style="margin-top:10px;color:#fca5a5;"></div>
  </div>
  <script>
    async function doAdminLogin() {
      const err = document.getElementById('admin-login-err');
      const btn = document.getElementById('admin-login-btn');
      const pass = (((document.getElementById('admin-pass-field') || {}).value) || '');
      if (btn) { btn.disabled = true; btn.textContent = 'جاري الدخول...'; }
      if (err) err.textContent = '';
      try {
        const res = await fetch('/api/admin/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: pass })
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          if (err) { err.style.color = '#6ee7b7'; err.textContent = 'تم الدخول بنجاح...'; }
          window.location.reload();
        } else {
          if (btn) { btn.disabled = false; btn.textContent = 'دخول الإدارة'; }
          if (err) { err.style.color = '#fca5a5'; err.textContent = data.error || 'كلمة السر غير صحيحة.'; }
        }
      } catch (_) {
        if (btn) { btn.disabled = false; btn.textContent = 'دخول الإدارة'; }
        if (err) { err.style.color = '#fca5a5'; err.textContent = 'تعذر الاتصال بالسيرفر.'; }
      }
    }
  </script>
</body>
</html>`;
}

function renderPlatformView({ model, isSandboxView, isAdminMode, authed }) {
  if (isAdminMode && !authed) {
    return renderAdminLoginGate({ model });
  }

  const memMb = Math.round((process.memoryUsage().rss || 0) / (1024 * 1024));
  const uptimeText = formatUptime(process.uptime());
  const allIssuedCards = getAllIssuedCards();
  const subscribersCount = allIssuedCards.length;
  const snapshotsMeta = (store.snapshots || []).map((sp) => ({
    id: sp.id,
    label: sp.label,
    createdAt: sp.createdAt
  }));
  const channelsJson = safeJsonScript(model.channels || []);
  const groupsJson = safeJsonScript(model.groups || []);
  const snapshotsJson = safeJsonScript(snapshotsMeta);
  const stagedSectionsJson = safeJsonScript(store.stagedSections || {});
  const specialPoolJson = safeJsonScript(SPECIAL_ADMIN_NUMBERS);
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
  <title>${escapeHtml(model.appName)}</title>
  <style>
    :root {
      --bg: #060f1c;
      --panel: #0d1b30;
      --panel2: #142642;
      --text: #f8fafc;
      --muted: #94a3b8;
      --green: #34d399;
      --phosphor-soft: #2dd4bf;
      --sky: #38bdf8;
      --amber: #f59e0b;
      --gold: #eab308;
      --diamond: #a855f7;
      --red: #ef4444;
      --border: rgba(255,255,255,0.12);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif;
      background: radial-gradient(circle at top right, #122a4d, var(--bg) 65%);
      color: var(--text);
      min-height: 100vh;
      padding: 14px;
    }
    button, .btn, .nav-tile, .sim-chip, .badge {
      -webkit-user-select: none;
      user-select: none;
      -webkit-touch-callout: none;
    }
    .container { max-width: 1080px; margin: 0 auto; }
    .sandbox-side-card {
      background: rgba(245,158,11,0.1);
      border: 1px solid rgba(245,158,11,0.42);
      color: #fde68a;
      padding: 14px;
      border-radius: 16px;
      margin-bottom: 14px;
    }
    .pipeline-strip {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 8px;
      margin-top: 10px;
    }
    .pipeline-step {
      background: rgba(6,15,28,0.6);
      border: 1px solid rgba(255,255,255,0.1);
      border-radius: 12px;
      padding: 9px 11px;
      font-size: 12px;
    }
    .release-note {
      background: rgba(56,189,248,0.13);
      border: 1px solid rgba(56,189,248,0.35);
      color: #bae6fd;
      padding: 12px 14px;
      border-radius: 14px;
      margin-bottom: 12px;
      font-size: 13px;
    }
    .onboarding-box {
      background: var(--panel);
      border: 1px solid rgba(56,189,248,0.45);
      border-radius: 16px;
      padding: 16px;
      margin-bottom: 12px;
    }
    .protocol-steps-bar {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 8px;
      margin-top: 10px;
    }
    .protocol-step-item {
      background: var(--panel2);
      border: 1px solid rgba(56,189,248,0.25);
      border-radius: 10px;
      padding: 8px 10px;
      font-size: 12px;
      color: #cbd5e1;
    }
    .countdown-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 12px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 800;
      background: rgba(45,212,191,0.14);
      color: #99f6e4;
      border: 1px solid rgba(45,212,191,0.35);
    }
    .countdown-pill.running {
      background: rgba(245,158,11,0.18);
      color: #fde68a;
      border-color: rgba(245,158,11,0.45);
    }
    .countdown-pill.expired {
      background: rgba(239,68,68,0.22);
      color: #fca5a5;
      border-color: rgba(239,68,68,0.55);
    }
    .activation-success-banner {
      display: none;
      background: linear-gradient(135deg, rgba(45,212,191,0.2), rgba(52,211,153,0.14));
      border: 1px solid rgba(45,212,191,0.55);
      color: #ccfbf1;
      border-radius: 14px;
      padding: 12px 14px;
      margin-bottom: 12px;
      font-weight: 800;
      font-size: 14px;
    }
    .active-session-bar {
      display: none;
      background: rgba(45,212,191,0.1);
      border: 1px solid rgba(45,212,191,0.4);
      border-radius: 14px;
      padding: 11px 14px;
      margin-bottom: 12px;
    }
    .field-error-box {
      margin-top: 4px;
      font-size: 12px;
      color: #fca5a5;
      font-weight: 700;
      min-height: 16px;
    }
    .input-invalid {
      border-color: var(--red) !important;
      box-shadow: 0 0 0 2px rgba(239,68,68,0.25);
    }
    .ivr-card {
      background: linear-gradient(135deg, rgba(45,212,191,0.1), rgba(56,189,248,0.12));
      border: 1px solid rgba(56,189,248,0.32);
      border-radius: 16px;
      padding: 14px 16px;
      margin-bottom: 12px;
    }
    .sanad-sim-card {
      position: relative;
      background: linear-gradient(135deg, #0b2442 0%, #12355b 52%, #09182c 100%);
      border: 1.5px solid rgba(250,204,21,0.65);
      border-radius: 18px;
      padding: 16px 18px;
      margin-top: 12px;
      overflow: hidden;
      box-shadow: 0 10px 28px rgba(0,0,0,0.45);
    }
    .sanad-sim-card::before {
      content: "";
      position: absolute;
      inset: 0;
      background: radial-gradient(circle at 85% 20%, rgba(56,189,248,0.18), transparent 55%);
      pointer-events: none;
    }
    .sanad-brand-emblem {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: rgba(6,15,28,0.72);
      border: 1px solid rgba(56,189,248,0.45);
      border-radius: 12px;
      padding: 5px 11px;
    }
    .sanad-emblem-mark {
      width: 24px;
      height: 24px;
      border-radius: 7px;
      background: linear-gradient(135deg, #38bdf8, #2dd4bf);
      color: #042f2e;
      font-weight: 900;
      font-size: 13px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .sim-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: linear-gradient(135deg, #facc15, #ca8a04);
      color: #1e1502;
      font-weight: 900;
      font-size: 11px;
      padding: 5px 11px;
      border-radius: 8px;
      letter-spacing: 0.5px;
      border: 1px solid rgba(254,240,138,0.75);
    }
    .card-qr-wrap {
      background: #ffffff;
      padding: 8px;
      border-radius: 12px;
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      border: 2px solid #facc15;
    }
    .card-qr-canvas {
      width: 108px;
      height: 108px;
      display: block;
      image-rendering: pixelated;
    }
    header {
      background: var(--panel);
      border: 1px solid var(--border);
      padding: 15px 16px;
      border-radius: 16px;
      margin-bottom: 12px;
    }
    .ticker {
      background: rgba(45,212,191,0.09);
      border: 1px solid rgba(45,212,191,0.28);
      color: #99f6e4;
      padding: 9px 14px;
      border-radius: 12px;
      font-size: 13px;
      margin-bottom: 14px;
    }
    .nav-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
      gap: 10px;
      margin-bottom: 14px;
    }
    .nav-tile {
      background: var(--panel);
      border: 1px solid var(--border);
      color: var(--text);
      border-radius: 14px;
      padding: 13px;
      text-align: start;
      font-weight: 800;
      font-size: 14px;
      cursor: pointer;
      transition: border-color 0.15s, background 0.15s, transform 0.1s;
    }
    .nav-tile:active { transform: scale(0.99); }
    .nav-tile.priority-tile { border-color: rgba(45,212,191,0.45); }
    .nav-tile.active {
      border-color: var(--sky);
      background: #142d52;
      color: #7dd3fc;
    }
    .pane { display: none; }
    .pane.active { display: block; }
    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 16px;
      margin-bottom: 14px;
    }
    .admin-msg-card {
      background: linear-gradient(135deg, rgba(234,179,8,0.15), rgba(56,189,248,0.12));
      border: 1px solid rgba(250,204,21,0.55);
      border-right: 4px solid #facc15;
    }
    .admin-official-tag {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 800;
      background: linear-gradient(90deg, rgba(250,204,21,0.28), rgba(56,189,248,0.25));
      color: #fef08a;
      border: 1px solid rgba(250,204,21,0.5);
    }
    .tier-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(215px, 1fr));
      gap: 10px;
      margin-top: 12px;
    }
    .tier-box {
      background: var(--panel2);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 12px;
    }
    .tier-silver { border-color: rgba(148,163,184,0.5); }
    .tier-gold { border-color: rgba(234,179,8,0.6); }
    .tier-diamond { border-color: rgba(168,85,247,0.65); }
    .btn {
      border: 0; border-radius: 10px; padding: 10px 14px;
      font-weight: 700; font-size: 13px; cursor: pointer;
      background: linear-gradient(135deg, #2dd4bf, #34d399);
      color: #042f2e;
      box-shadow: 0 0 12px rgba(45, 212, 191, 0.22);
      transition: opacity 0.15s, box-shadow 0.2s, background 0.2s, color 0.2s;
    }
    .btn:active { opacity: 0.88; }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-activate-gate {
      background: rgba(45, 212, 191, 0.12);
      color: #99f6e4;
      border: 1px solid rgba(45, 212, 191, 0.28);
      box-shadow: none;
      opacity: 0.65;
    }
    .btn-activate-gate.ready-glow {
      background: linear-gradient(135deg, #2dd4bf, #4ade80);
      color: #042f2e;
      border: 1px solid rgba(153, 246, 228, 0.7);
      box-shadow: 0 0 18px rgba(45, 212, 191, 0.48), 0 0 8px rgba(74, 222, 128, 0.32);
      opacity: 1;
    }
    .btn-sm { padding: 6px 10px; font-size: 12px; border-radius: 8px; }
    .btn-sky { background: var(--sky); color: #082f49; box-shadow: none; }
    .btn-amber { background: var(--amber); color: #451a03; box-shadow: none; }
    .btn-gold { background: var(--gold); color: #291d00; box-shadow: none; }
    .btn-diamond { background: var(--diamond); color: #fff; box-shadow: none; }
    .btn-red { background: var(--red); color: #fff; box-shadow: none; }
    .btn-ghost { background: rgba(255,255,255,0.11); color: var(--text); box-shadow: none; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .between { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .muted { color: var(--muted); font-size: 13px; }
    .grid-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
      gap: 10px;
      margin-top: 12px;
    }
    .box {
      background: var(--panel2);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px;
    }
    .ch-card {
      background: var(--panel2);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px;
      margin-bottom: 10px;
    }
    .badge {
      display: inline-block;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 800;
      background: rgba(56,189,248,0.18);
      color: #7dd3fc;
    }
    .composer-box {
      display: flex;
      gap: 10px;
      align-items: flex-end;
      margin-top: 12px;
      background: var(--panel2);
      border: 1px solid rgba(56,189,248,0.35);
      border-radius: 14px;
      padding: 10px;
    }
    .composer-textarea {
      flex: 1;
      min-height: 74px;
      max-height: 170px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: #0b1628;
      color: var(--text);
      padding: 12px;
      font-size: 15px;
      line-height: 1.5;
      resize: vertical;
    }
    input, select, textarea {
      width: 100%;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--panel2);
      color: var(--text);
      font-size: 14px;
    }
    textarea { min-height: 76px; resize: vertical; }
    label { display: block; font-size: 13px; color: var(--muted); margin-bottom: 6px; }
  </style>
</head>
<body>
  <div class="container">
    ${isAdminMode && authed ? `
      <div class="card" style="border-color:rgba(52,211,153,0.45);">
        <div class="between">
          <div>
            <span class="badge" style="background:rgba(52,211,153,0.18);color:#6ee7b7;">👥 شاشة المشتركين الحية</span>
            <h3 style="margin:6px 0 2px;">عداد المشتركين (زيادة ونقصان لحظي)</h3>
            <div class="muted">يُحدّث تلقائياً كل 5 ثوانٍ لعرض زيادة أو نقصان عدد المشتركين والبطاقات المسجلة.</div>
          </div>
          <div class="row">
            <a class="btn btn-sky" href="/" target="_blank" rel="noopener" style="text-decoration:none;">فتح صفحة العملاء (تبويب مستقل)</a>
            <button class="btn btn-sm btn-ghost" type="button" data-action="refreshLiveSubscribersScreen">تحديث الآن</button>
          </div>
        </div>
        <div class="grid-cards" style="margin-top:12px;">
          <div class="box">
            <div class="muted">عدد المشتركين الحالي</div>
            <div id="live-sub-count" style="font-size:24px;font-weight:900;margin-top:4px;color:#6ee7b7;">${subscribersCount}</div>
            <div id="live-sub-delta" style="font-size:12px;margin-top:4px;color:#94a3b8;">مستقر</div>
          </div>
          <div class="box">
            <div class="muted">الحسابات المسجلة</div>
            <div id="live-sub-accounts" style="font-size:20px;font-weight:800;margin-top:6px;color:#38bdf8;">${Object.keys(store.cardsRegistry || {}).length}</div>
          </div>
          <div class="box">
            <div class="muted">زيارات العملاء</div>
            <div id="live-sub-visits" style="font-size:20px;font-weight:800;margin-top:6px;">${store.usersCount}</div>
          </div>
          <div class="box">
            <div class="muted">نسخ الإيميل الصادرة</div>
            <div id="live-sub-emails" style="font-size:20px;font-weight:800;margin-top:6px;color:#fde047;">${(store.emailDispatches || []).length}</div>
          </div>
        </div>
        <div id="live-subscribers-feed" style="margin-top:12px;"></div>
      </div>

      <div class="sandbox-side-card">
        <div class="between">
          <div>
            <strong id="lbl-sandbox-title">النسخة التجريبية -- معاينة وترحيل فقرة بفقرة واسترجاع من السيرفر</strong>
            <div class="muted" style="color:#fef3c7;">مسار معاينة مستقل للإدارة؛ رحّل ما يعجبك إلى العملاء أو استبعده أو استرجعه من السيرفر.</div>
          </div>
          <div class="row">
            <button id="btn-stage-all" class="btn btn-sky" type="button" data-action="stageAllToSandbox">ترحيل الكل للتجريبي</button>
            <button id="btn-publish-approved" class="btn" type="button" data-action="publishApprovedToClients">ترحيل المعتمد للعملاء</button>
            <button id="btn-sync-live" class="btn btn-amber" type="button" data-action="syncFromClients">مزامنة من العملاء</button>
            <button id="btn-rollback-latest" class="btn btn-red" type="button" data-action="rollbackLatestSnapshot">استرجاع من السيرفر</button>
          </div>
        </div>
        <div class="pipeline-strip">
          <div class="pipeline-step"><strong>1. النسخة التجريبية:</strong> معاينة التعديلات فقرة بفقرة أو بالكامل.</div>
          <div class="pipeline-step"><strong>2. اعتماد للعملاء:</strong> ترحيل ما اعتمدته فقط إلى نسخة العملاء.</div>
          <div class="pipeline-step"><strong>3. الاستبعاد والاسترجاع:</strong> استبعاد ما لم يعجبك أو استرجاع لقطة محفوظة.</div>
        </div>
        <div id="sandbox-status-msg" style="margin-top:8px;font-size:13px;color:#6ee7b7;"></div>
      </div>

      <div class="release-note">
        <strong>ملاحظة التحديث للمعاينة:</strong>
        <div style="margin-top:4px;">${escapeHtml(model.serverReleaseNote)}</div>
      </div>
    ` : ''}

    <header>
      <div class="between">
        <div>
          <div id="hdr-app-name" style="font-size:18px;font-weight:800;">${escapeHtml(model.appName)}</div>
          <div id="hdr-notice" class="muted" style="margin-top:4px;">${escapeHtml(model.adminNotice)}</div>
        </div>
        <div class="row">
          <button id="lang-toggle-btn" class="btn btn-sky" type="button" data-action="toggleLanguage">English / عربي</button>
        </div>
      </div>
    </header>

    <div id="activation-success-banner" class="activation-success-banner"></div>

    <div id="active-session-bar" class="active-session-bar">
      <div class="between">
        <div class="row">
          <span id="session-active-badge" class="badge" style="background:rgba(45,212,191,0.2);color:#99f6e4;">✅ الخدمة مفعّلة</span>
          <strong id="active-session-summary" style="font-size:14px;color:#ccfbf1;"></strong>
        </div>
        <div class="row">
          <button id="btn-toggle-card-drawer" class="btn btn-sm btn-sky" type="button" data-action="toggleCardDrawer">عرض / إخفاء البطاقة</button>
          <button id="btn-open-manage-account" class="btn btn-sm btn-ghost" type="button" data-action="reopenOnboardingDrawer">إدارة البطاقة</button>
          <button id="btn-clear-local-session" class="btn btn-sm btn-red" type="button" data-action="clearLocalSession">مسح بيانات الجلسة</button>
        </div>
      </div>
      <div id="active-card-drawer" class="sanad-sim-card" style="display:none;"></div>
    </div>

    <div id="unified-onboarding-box" class="onboarding-box">
      <div class="between">
        <div>
          <span id="onb-badge" class="badge">بروتوكول التفعيل الرسمي · شرائح سند 88XXXXXX</span>
          <div id="onb-title" style="font-size:16px;font-weight:800;margin-top:6px;">إصدار البطاقة والكود، إرسال نسخة الإيميل، وتفعيل الخدمة</div>
        </div>
        <div class="row">
          <span id="code-countdown-pill" class="countdown-pill">⏳ مهلة الكود: 05:00 (تبدأ عند الإصدار)</span>
          <button id="btn-scan-code" class="btn btn-sm btn-sky" type="button" data-action="scanCardOrImage">مسح كود / صورة</button>
          <button id="btn-recover-card" class="btn btn-sm btn-ghost" type="button" data-action="recoverMyCard">استعادة بطاقتي</button>
          <button id="btn-clear-onb-session" class="btn btn-sm btn-red" type="button" data-action="clearLocalSession">مسح الحقول</button>
        </div>
      </div>
      <input id="scan-image-file" type="file" accept="image/*" style="display:none;" />

      <div class="protocol-steps-bar">
        <div class="protocol-step-item"><strong>1. البيانات:</strong> الاسم والبريد الإلكتروني والمنطقة</div>
        <div class="protocol-step-item"><strong>2. الإصدار:</strong> توليد شريحة 88XXXXXX وكود (5 دقائق)</div>
        <div class="protocol-step-item"><strong>3. نسخة البريد:</strong> إرسال نسخة التفعيل للإيميل</div>
        <div class="protocol-step-item"><strong>4. التفعيل:</strong> تأكيد الكود وفتح الخدمات</div>
      </div>

      <div class="grid-cards" style="margin-top:12px;">
        <div>
          <label id="lbl-onb-name">الاسم الكامل</label>
          <input id="onb-name" placeholder="أدخل الاسم الكامل" autocomplete="off" />
          <div id="err-onb-name" class="field-error-box"></div>
        </div>
        <div>
          <label id="lbl-onb-phone">رقم الجوال (اختياري)</label>
          <input id="onb-phone" placeholder="رقم الجوال (اختياري)" dir="ltr" autocomplete="off" />
          <div id="err-onb-phone" class="field-error-box"></div>
        </div>
        <div>
          <label id="lbl-onb-email">البريد الإلكتروني (نسخة الكود والبطاقة)</label>
          <input id="onb-email" type="email" placeholder="البريد الإلكتروني" dir="ltr" autocomplete="off" />
          <div id="err-onb-email" class="field-error-box"></div>
        </div>
        <div>
          <label id="lbl-onb-region">البلد / النطاق العالمي</label>
          <select id="onb-region"></select>
          <div class="field-error-box"></div>
        </div>
      </div>

      <div class="row" style="margin-top:10px;">
        <button id="btn-issue-unified" class="btn btn-sky" type="button" data-action="issueUnifiedCard">1. إصدار البطاقة والكود</button>
        <button id="btn-send-email-unified" class="btn btn-amber" type="button" data-action="sendUnifiedEmailCopy">2. إرسال نسخة إلى الإيميل</button>
      </div>

      <div class="grid-cards" style="margin-top:12px;max-width:520px;">
        <div>
          <label id="lbl-onb-number">رقم الشريحة (88XXXXXX)</label>
          <input id="onb-number" placeholder="رقم الشريحة (88XXXXXX)" dir="ltr" autocomplete="off" />
          <div id="err-onb-number" class="field-error-box"></div>
        </div>
        <div>
          <label id="lbl-onb-code">كود التفعيل (8 أرقام · مهلة 5 دقائق من الإصدار)</label>
          <input id="onb-code" placeholder="كود التفعيل (8 أرقام)" dir="ltr" autocomplete="off" />
          <div id="err-onb-code" class="field-error-box"></div>
        </div>
      </div>

      <div class="row" style="margin-top:6px;">
        <button id="btn-activate-unified" class="btn btn-activate-gate" type="button" data-action="activateUnifiedService">3. تفعيل الخدمة والدخول</button>
      </div>

      <div id="onboarding-feedback" class="muted" style="margin-top:10px;color:#bae6fd;">
        أدخل الاسم والبريد الإلكتروني (والجوال اختياري)، ثم أصدر الكود وأرسل النسخة للإيميل؛ يبدأ عدّاد الـ 5 دقائق من ساعة إصدار الكود.
      </div>
      <div id="onboarding-card-preview" class="sanad-sim-card" style="display:none;"></div>
    </div>

    <div class="ivr-card">
      <div class="between">
        <div>
          <span id="ivr-badge" class="badge">السنترال الصوتي والقراءة · دليل الترحيب والاشتراك</span>
          <div id="ivr-title" style="font-weight:800;margin-top:6px;">استمع لصوت السنترال أو اقرأ تعليمات الاشتراك وإصدار البطاقة (88XXXXXX)</div>
        </div>
        <div class="row">
          <button id="ivr-play-btn" class="btn" type="button" data-action="playRealIvrGreeting">تشغيل صوت السنترال</button>
          <button id="ivr-stop-btn" class="btn btn-ghost" type="button" data-action="stopRealIvrGreeting">إيقاف الصوت</button>
          <button id="guide-toggle-btn" class="btn btn-sky" type="button" data-action="toggleReadingGuide">قراءة التعليمات</button>
        </div>
      </div>
      <div id="ivr-status" class="muted" style="margin-top:8px;color:#bae6fd;">
        جاهز: اضغط «تشغيل صوت السنترال» للاستماع أو «قراءة التعليمات» لقراءة بداية الاشتراك.
      </div>
      <div id="reading-guide-box" class="box" style="margin-top:10px;display:none;line-height:1.75;color:#f8fafc;">
        ${escapeHtml(model.subscriptionGuideText)}
      </div>
    </div>

    <div id="ticker-bar" class="ticker">${escapeHtml(model.radioTicker)}</div>

    ${model.maintenanceMode ? `
      <div class="card">
        <strong style="color:#fcd34d;font-size:16px;">النظام في وضع الصيانة حالياً</strong>
        <div class="muted" style="margin-top:6px;">نعمل على تطوير الخدمات وستعود للعمل الكامل قريباً.</div>
      </div>
    ` : `
      <div id="priorities-nav-grid" class="nav-grid" style="display:none;">
        <button id="nav-comm" class="nav-tile priority-tile active" type="button" data-tab="comm">💬 الكلام والمحادثات والرسائل</button>
        <button id="nav-radio" class="nav-tile" type="button" data-tab="radio">🎙️ راديو سند · القناة الأولى</button>
        <button id="nav-ai" class="nav-tile" type="button" data-tab="ai">🤖 مساعد سند الذكي</button>
        <button id="nav-market" class="nav-tile" type="button" data-tab="market">📈 البورصة العالمية</button>
        <button id="nav-weather" class="nav-tile" type="button" data-tab="weather">🌤️ الطقس</button>
        <button id="nav-prayers" class="nav-tile" type="button" data-tab="prayers">🕌 مواقيت الصلاة</button>
        <button id="nav-settings" class="nav-tile" type="button" data-tab="settings">⚙️ المزايا والبطاقات</button>
      </div>

      <div id="priorities-content-wrap" style="display:none;">
        <div id="tab-comm" class="pane active">
          <div id="comm-unlocked-panel" class="card">
            <div class="between">
              <div>
                <strong id="comm-panel-title">💬 مساحة الكلام والمحادثات والرسائل والمكالمات</strong>
                <span id="active-user-badge" class="badge" style="margin-right:8px;display:none;"></span>
              </div>
              <div class="row">
                <button id="subbtn-messages" class="btn btn-sm btn-sky" type="button" data-subpanel="messages">الرسائل</button>
                <button id="subbtn-groups" class="btn btn-sm btn-amber" type="button" data-subpanel="groups">المجموعات</button>
                <button id="subbtn-calls" class="btn btn-sm" type="button" data-subpanel="calls">المكالمات الصوتية</button>
                <button id="subbtn-tiers" class="btn btn-sm btn-gold" type="button" data-subpanel="tiers">شرائح 88XXXXXX والبطاقات</button>
              </div>
            </div>

            <div id="comm-panel-messages" style="margin-top:14px;">
              <div class="between" style="margin-bottom:8px;">
                <span id="msg-subtitle" class="muted">الرسائل والمحادثات المباشرة (✓ مرسلة · ✓✓ مستلمة)</span>
                <div class="row">
                  <button id="btn-undo-msg" class="btn btn-sm btn-ghost" type="button" data-action="undoMsg">تراجع</button>
                  <button id="btn-clear-msgs" class="btn btn-sm btn-red" type="button" data-action="clearMsgs">حذف جماعي</button>
                </div>
              </div>
              <div id="msgs-list" style="max-height:300px;overflow-y:auto;"></div>
              <div class="row" style="margin-top:10px;">
                <input id="msg-sender-inp" placeholder="اسم المرسل" style="max-width:260px;" autocomplete="off" />
                <button id="btn-admin-badge-toggle" class="btn btn-sm btn-gold" type="button" data-action="toggleAdminMessageBadge">
                  🛡️ علامة الإدارة للعملاء: إيقاف
                </button>
              </div>
              <div class="composer-box">
                <textarea
                  id="msg-text-inp"
                  class="composer-textarea"
                  placeholder="${model.chatLocked ? 'الرسائل مقفلة حالياً' : 'اكتب كلامك أو رسالتك هنا...'}"
                  ${model.chatLocked ? 'disabled' : ''}
                ></textarea>
                <button id="btn-send-msg" class="btn" type="button" style="height:46px;padding:0 18px;" ${model.chatLocked ? 'disabled' : ''} data-action="sendMsg">إرسال</button>
              </div>
            </div>

            <div id="comm-panel-groups" style="display:none;margin-top:14px;">
              <div id="groups-list"></div>
            </div>

            <div id="comm-panel-calls" style="display:none;margin-top:14px;">
              <div id="calls-hint" class="muted" style="margin-bottom:8px;">معالجة الصوت في سند ترفع وضوح الخطاب وتقلل التقطيع حتى في الشبكات الضعيفة.</div>
              <div class="row">
                <input id="call-target-inp" placeholder="جهة الاتصال أو القناة" ${model.callsLocked ? 'disabled' : ''} style="max-width:240px;" autocomplete="off" />
                <select id="call-type-inp" ${model.callsLocked ? 'disabled' : ''} style="max-width:220px;">
                  <option value="مكالمة صوتية بمعالجة ذكية (شبكة ضعيفة)">مكالمة صوتية بمعالجة ذكية (شبكة ضعيفة)</option>
                  <option value="مكالمة صوتية عالية الوضوح HD">مكالمة صوتية عالية الوضوح HD</option>
                  <option value="مكالمة فيديو ذكية">مكالمة فيديو ذكية</option>
                </select>
                <button id="btn-make-call" class="btn" type="button" ${model.callsLocked ? 'disabled' : ''} data-action="makeCall">اتصال</button>
                <button id="btn-hangup-call" class="btn btn-red" type="button" data-action="hangupCall">إنهاء</button>
              </div>
              <div id="call-status-box" class="box" style="margin-top:10px;color:#6ee7b7;">
                ${model.callsLocked ? 'المكالمات مقفلة حالياً.' : 'جاهز للاتصال الصوتي والمرئي مع معالجة ذكية للصوت.'}
              </div>
              <div id="calls-list" style="margin-top:10px;"></div>
            </div>

            <div id="comm-panel-tiers" style="display:none;margin-top:14px;">
              <div id="tiers-intro" class="muted">
                تأتي شرائح سند بصيغة <strong>88XXXXXX</strong> مع رمز شريحة واضح لكل فئة (حتى ${maxNumbersPerUser} أرقام لكل حساب، والحد الأدنى للبطاقة الأساسية <strong>$${basePriceUsd}</strong>).
              </div>
              <div class="tier-grid">
                <div class="tier-box">
                  <span class="badge">SIM-ESS · 1x</span>
                  <div style="font-weight:800;margin-top:6px;">الشريحة الأساسية (88XXXXXX)</div>
                  <div class="muted" style="margin:6px 0;">السعر الأساسي: $${basePriceUsd}</div>
                  <button class="btn btn-sm" type="button" data-tier="essential">إصدار بطاقة أساسية</button>
                </div>
                <div class="tier-box tier-silver">
                  <span class="badge">SIM-SLV · 2.5x</span>
                  <div style="font-weight:800;margin-top:6px;">الشريحة الفضية (88XXXXXX)</div>
                  <div class="muted" style="margin:6px 0;">قيمة البطاقة: $${(basePriceUsd * 2.5).toFixed(2)}</div>
                  <button class="btn btn-sm btn-sky" type="button" data-tier="silver">إصدار بطاقة فضية</button>
                </div>
                <div class="tier-box tier-gold">
                  <span class="badge" style="background:rgba(234,179,8,0.22);color:#fde047;">SIM-GLD · 5x</span>
                  <div style="font-weight:800;margin-top:6px;">الشريحة الذهبية (888XXXXX)</div>
                  <div class="muted" style="margin:6px 0;">قيمة البطاقة: $${(basePriceUsd * 5).toFixed(2)}</div>
                  <button class="btn btn-sm btn-gold" type="button" data-tier="gold">إصدار بطاقة ذهبية</button>
                </div>
                <div class="tier-box tier-diamond">
                  <span class="badge" style="background:rgba(168,85,247,0.25);color:#e9d5ff;">SIM-DMD · 10x</span>
                  <div style="font-weight:800;margin-top:6px;">الشريحة الماسية (8888XXXX)</div>
                  <div class="muted" style="margin:6px 0;">قيمة البطاقة: $${(basePriceUsd * 10).toFixed(2)}</div>
                  <button class="btn btn-sm btn-diamond" type="button" data-tier="diamond">إصدار بطاقة ماسية</button>
                </div>
              </div>
              <div id="unlocked-card-box" class="sanad-sim-card" style="display:none;"></div>
            </div>
          </div>
        </div>

        <div id="tab-radio" class="pane">
          <div class="card">
            <div class="between">
              <div>
                <strong id="radio-pane-title" style="font-size:16px;">${escapeHtml(model.radioTitle)}</strong>
                <div id="radio-pane-sub" class="muted">القناة الأولى هي الرئيسية للبث المباشر، ويمكنك الانتقال للقناة التالية أو إيقاف البث</div>
              </div>
              <div class="row">
                <button id="btn-play-ch1" class="btn" type="button" data-action="playCh0">تشغيل القناة الأولى</button>
                <button id="btn-next-ch" class="btn btn-amber" type="button" data-action="nextRadioChannel">القناة التالية</button>
                <button id="btn-stop-ch" class="btn btn-ghost" type="button" data-action="stopRadioChannel">إيقاف</button>
              </div>
            </div>
            <div id="radio-status" class="box" style="margin-top:12px;color:#6ee7b7;">
              القناة الأولى جاهزة للتشغيل الفوري، أو اختر قناة من القائمة أدناه.
            </div>
            <div id="radio-list" style="margin-top:12px;"></div>
          </div>
        </div>

        <div id="tab-ai" class="pane">
          <div class="card">
            <strong id="ai-pane-title" style="font-size:16px;">مساعد سند الذكي</strong>
            <div id="ai-pane-sub" class="muted" style="margin-top:4px;">مساعد للخدمات، شرائح (88XXXXXX)، معالجة الصوت، والربط الفضائي والاتصال العابر للحدود</div>
            <div class="row" style="margin-top:12px;">
              <input id="ai-input" placeholder="اسأل مساعد سند الذكي عن الشرائح أو الصوت أو الربط الشبكي..." style="flex:1;min-width:200px;" autocomplete="off" />
              <button id="btn-ask-ai" class="btn btn-sky" type="button" data-action="askAi">إرسال</button>
            </div>
            <div id="ai-box" class="box" style="margin-top:12px;color:#bae6fd;">
              جاهز للإجابة على استفساراتك فوراً.
            </div>
          </div>
        </div>

        <div id="tab-market" class="pane">
          <div class="card">
            <div class="between">
              <div>
                <strong id="market-pane-title" style="font-size:16px;">البورصة العالمية</strong>
                <div id="market-pane-sub" class="muted">النفط، الذهب، الفضة، الدقيق، السكر، الأسمدة (اليوريا)، والعملات</div>
              </div>
              <button id="btn-refresh-market" class="btn" type="button" data-action="loadMarketData">تحديث البورصة</button>
            </div>
            <div id="market-status" class="muted" style="margin-top:8px;">اضغط «تحديث البورصة» أو افتح التبويب لجلب أحدث الأسعار.</div>
            <div id="market-grid" class="grid-cards"></div>
            <div id="market-detail" class="box" style="margin-top:12px;display:none;"></div>
          </div>
        </div>

        <div id="tab-weather" class="pane">
          <div class="card">
            <div class="between">
              <div>
                <strong id="weather-pane-title" style="font-size:16px;">الطقس</strong>
                <div id="weather-pane-sub" class="muted">درجة الحرارة، الرياح، والحالة البحرية</div>
              </div>
              <button id="btn-refresh-weather" class="btn btn-sky" type="button" data-action="loadWeatherData">تحديث الطقس</button>
            </div>
            <div id="weather-status" class="muted" style="margin-top:8px;">اضغط «تحديث الطقس» لعرض الحالة الحالية.</div>
            <div id="weather-grid" class="grid-cards"></div>
          </div>
        </div>

        <div id="tab-prayers" class="pane">
          <div class="card">
            <div class="between">
              <div>
                <strong id="prayers-pane-title" style="font-size:16px;">مواقيت الصلاة</strong>
                <div id="prayers-pane-sub" class="muted">مواقيت الصلوات اليومية</div>
              </div>
              <button id="btn-refresh-prayers" class="btn btn-amber" type="button" data-action="loadPrayersData">تحديث المواقيت</button>
            </div>
            <div id="prayers-status" class="muted" style="margin-top:8px;">اضغط «تحديث المواقيت» لعرض الأوقات اليومية.</div>
            <div id="prayers-grid" class="grid-cards"></div>
          </div>
        </div>

        <div id="tab-settings" class="pane">
          <div class="card">
            <strong id="settings-pane-title" style="font-size:16px;">بنية سند للتقنية والاتصالات والأنظمة الذكية</strong>
            <div class="grid-cards" style="margin-top:12px;">
              <div class="box">
                <strong style="color:#6ee7b7;">الخطاب والمحادثات الفورية</strong>
                <div class="muted" style="margin-top:6px;">منظومة محادثات ورسائل ومكالمات تضع التواصل المباشر في صدارة التجربة.</div>
              </div>
              <div class="box">
                <strong style="color:#38bdf8;">الأنظمة والتوجيه الذكي</strong>
                <div class="muted" style="margin-top:6px;">مساعد ذكي للخدمات، إدارة الأكواد، وتنسيق الطلبات بكفاءة عالية.</div>
              </div>
              <div class="box">
                <strong style="color:#fde047;">معالجة الصوت والربط الشبكي</strong>
                <div class="muted" style="margin-top:6px;">وضوح صوتي للشبكات الضعيفة وأطر عمل للربط الفضائي والاتصال العابر للحدود.</div>
              </div>
              <div class="box">
                <strong style="color:#e9d5ff;">شرائح 88XXXXXX ونسخ الإيميل</strong>
                <div class="muted" style="margin-top:6px;">بطاقة شريحة رقمية بكود QR ونسخة من السنترال ترسل إلى البريد الإلكتروني المسجّل.</div>
              </div>
            </div>

            <div class="box" style="margin-top:12px;">
              <strong style="color:#fde047;">دليل القراءة وبداية الاشتراك</strong>
              <div class="muted" style="margin-top:6px;line-height:1.75;">
                ${escapeHtml(model.subscriptionGuideText)}
              </div>
            </div>

            <div class="box" style="margin-top:12px;">
              <strong style="color:#6ee7b7;">مشاركة المنصة</strong>
              <div class="muted" style="margin-top:6px;">شارك رابط سند مع أصدقائك وعملائك:</div>
              <div class="row" style="margin-top:10px;">
                <input id="share-url-field" readonly value="" style="flex:1;min-width:200px;" dir="ltr" />
                <button id="btn-share-platform" class="btn btn-sky" type="button" data-action="shareLink">مشاركة المنصة</button>
              </div>
              <div id="share-result-msg" style="margin-top:8px;font-size:13px;color:#6ee7b7;"></div>
            </div>
          </div>
        </div>
      </div>
    `}

    ${isAdminMode && authed ? `
      <div class="card">
        <h3 style="margin-top:0;">الإدارة العامة والصلاحيات وتقرير المشتركين (24 ساعة)</h3>
        <div class="grid-cards" style="margin-bottom:14px;">
          <div class="box">
            <div class="muted">إجمالي المشتركين / البطاقات</div>
            <div style="font-size:18px;font-weight:800;margin-top:4px;color:#6ee7b7;">${subscribersCount}</div>
          </div>
          <div class="box">
            <div class="muted">زيارات العملاء</div>
            <div style="font-size:17px;font-weight:800;margin-top:4px;">${store.usersCount}</div>
          </div>
          <div class="box">
            <div class="muted">الأرقام الخاصة للإدارة</div>
            <div style="font-size:15px;font-weight:800;margin-top:4px;color:#38bdf8;">1 -- 200 (يظهر «🛡️ إدارة سند»)</div>
          </div>
          <div class="box">
            <div class="muted">الذاكرة والتشغيل</div>
            <div style="font-size:14px;font-weight:800;margin-top:4px;">${memMb} MB · ${uptimeText}</div>
          </div>
        </div>

        <div class="box" style="margin-bottom:14px;">
          <div class="between">
            <div>
              <strong style="color:#38bdf8;">التقرير الآلي للمشتركين كل 24 ساعة عبر البريد الإلكتروني</strong>
              <div class="muted" style="margin-top:4px;">يُرسل تلقائياً كل 24 ساعة من السيرفر بعدد المشتركين والنشاط، ويمكن إرساله فوراً الآن.</div>
              <div class="muted" style="margin-top:4px;" dir="ltr">آخر تقرير: ${escapeHtml(store.lastDailyReportAt || 'لم يُرسل بعد')}</div>
            </div>
            <div class="row">
              <input id="adm-report-email" type="email" placeholder="بريد استلام التقرير (اختياري)" dir="ltr" style="max-width:240px;" />
              <button class="btn btn-sm btn-sky" type="button" data-action="sendReportNow">إرسال تقرير الآن</button>
            </div>
          </div>
          <div id="subscribers-list-box" style="margin-top:12px;"></div>
          <div id="reports-history-box" style="margin-top:12px;"></div>
        </div>

        <div class="box" style="margin-bottom:14px;">
          <strong style="color:#38bdf8;">العناصر المرحّلة إلى النسخة التجريبية</strong>
          <div class="muted" style="margin:4px 0 10px;">اعتمد ما أعجبك للعملاء أو استبعد ما لم يعجبك أو أرجعه من السيرفر.</div>
          <div id="staged-sections-list"></div>
        </div>

        <div class="box" style="margin-bottom:14px;">
          <strong style="color:#fde047;">لقطات الاسترجاع المحفوظة على السيرفر (${snapshotsMeta.length})</strong>
          <div class="muted" style="margin:4px 0 10px;">استرجع أي لقطة إلى النسخة التجريبية أو للعملاء مباشرة.</div>
          <div id="snapshots-list"></div>
        </div>

        <div class="ch-card">
          <div class="between" style="margin-bottom:8px;">
            <strong>فقرة 1: الهوية التقنية وتعليمات القراءة</strong>
            <button class="btn btn-sm btn-sky" type="button" data-stage="identity">ترحيل هذه الفقرة للتجريبي</button>
          </div>
          <div style="margin-bottom:10px;">
            <label>عنوان الشركة / المنصة</label>
            <input id="adm-appName" value="${escapeHtml(model.appName)}" />
          </div>
          <div style="margin-bottom:10px;">
            <label>ملاحظة التحديث للمعاينة</label>
            <textarea id="adm-serverReleaseNote">${escapeHtml(model.serverReleaseNote)}</textarea>
          </div>
          <div style="margin-bottom:10px;">
            <label>نص القراءة وبداية الاشتراك للعميل</label>
            <textarea id="adm-subscriptionGuideText">${escapeHtml(model.subscriptionGuideText)}</textarea>
          </div>
          <div>
            <label>التعريف التقني والمؤسسي أسفل العنوان</label>
            <textarea id="adm-adminNotice">${escapeHtml(model.adminNotice)}</textarea>
          </div>
        </div>

        <div class="ch-card">
          <div class="between" style="margin-bottom:8px;">
            <strong>فقرة 2: راديو سند والقنوات (القناة الأولى هي الأساسية)</strong>
            <button class="btn btn-sm btn-sky" type="button" data-stage="radio">ترحيل هذه الفقرة للتجريبي</button>
          </div>
          <div style="margin-bottom:10px;">
            <label>عنوان الراديو</label>
            <input id="adm-radioTitle" value="${escapeHtml(model.radioTitle)}" />
          </div>
          <div style="margin-bottom:10px;">
            <label>الشريط الإخباري</label>
            <input id="adm-radioTicker" value="${escapeHtml(model.radioTicker)}" />
          </div>
          <div>
            <label>قنوات الراديو (JSON -- الأولى هي الأساسية)</label>
            <textarea id="adm-channels" dir="ltr" style="font-family:monospace;">${escapeHtml(JSON.stringify(model.channels, null, 2))}</textarea>
          </div>
        </div>

        <div class="ch-card">
          <div class="between" style="margin-bottom:8px;">
            <strong>فقرة 3: الشرائح والتسعير وصوت السنترال</strong>
            <button class="btn btn-sm btn-sky" type="button" data-stage="cards_ivr">ترحيل هذه الفقرة للتجريبي</button>
          </div>
          <div class="grid-cards">
            <div>
              <label>السعر الأساسي للبطاقة ($)</label>
              <input id="adm-basePriceUsd" type="number" min="1" step="0.5" value="${basePriceUsd}" />
            </div>
            <div>
              <label>الحد الأقصى للأرقام لكل حساب</label>
              <input id="adm-maxNumbersPerUser" type="number" min="1" max="20" value="${maxNumbersPerUser}" />
            </div>
            <div>
              <label>رابط صوت السنترال (اختياري)</label>
              <input id="adm-ivrAudioUrl" value="${escapeHtml(model.ivrAudioUrl)}" placeholder="https://.../greeting.mp3" dir="ltr" />
            </div>
          </div>
        </div>

        <div class="row">
          <button class="btn btn-sky" type="button" data-action="stageAllToSandbox">ترحيل الكل للتجريبي</button>
          <button class="btn" type="button" data-action="publishApprovedToClients">ترحيل المعتمد للعملاء</button>
          <button class="btn btn-amber" type="button" data-admin-op="toggle_require_code">${model.requireCodeForMessaging ? 'إلغاء اشتراط الكود مؤقتاً' : 'تفعيل اشتراط الكود للعملاء'}</button>
          <button class="btn btn-amber" type="button" data-admin-op="toggle_chat_lock">${model.chatLocked ? 'فتح الرسائل' : 'قفل الرسائل'}</button>
          <button class="btn btn-amber" type="button" data-admin-op="toggle_calls_lock">${model.callsLocked ? 'فتح المكالمات' : 'قفل المكالمات'}</button>
          <button class="btn btn-red" type="button" data-admin-op="toggle_maintenance">${model.maintenanceMode ? 'إنهاء الصيانة' : 'تفعيل الصيانة'}</button>
          <button class="btn btn-ghost" type="button" data-action="doAdminLogout">خروج</button>
        </div>
        <div id="adm-op-msg" style="margin-top:10px;font-size:13px;color:#6ee7b7;"></div>
      </div>
    ` : ''}
  </div>

  <script>
    const CHANNELS = ${channelsJson};
    const GROUPS = ${groupsJson};
    const SNAPSHOTS = ${snapshotsJson};
    const STAGED_SECTIONS = ${stagedSectionsJson};
    const SPECIAL_ADMIN_POOL = ${specialPoolJson};
    const ISSUED_CARDS = ${issuedCardsJson};
    const REPORTS_HISTORY = ${reportsHistoryJson};
    const IS_SANDBOX_VIEW = ${isSandboxView ? 'true' : 'false'};
    const IS_ADMIN_AUTHED = ${authed ? 'true' : 'false'};
    const IS_ADMIN_MODE = ${isAdminMode ? 'true' : 'false'};
    const REQUIRE_CODE_FOR_MSG = ${model.requireCodeForMessaging ? 'true' : 'false'};
    const BASE_PRICE_USD = ${basePriceUsd};
    const MAX_NUMBERS_PER_USER = ${maxNumbersPerUser};
    const IVR_AUDIO_URL = ${ivrUrlJson};
    const CODE_TTL_SECONDS = 300;

    const COUNTRIES_LIST = [
      { code: 'GLOBAL', ar: 'العالم / نطاق دولي عام', en: 'Global / Worldwide' },
      { code: 'YE', ar: 'اليمن', en: 'Yemen' },
      { code: 'SA', ar: 'السعودية', en: 'Saudi Arabia' },
      { code: 'AE', ar: 'الإمارات', en: 'United Arab Emirates' },
      { code: 'QA', ar: 'قطر', en: 'Qatar' },
      { code: 'KW', ar: 'الكويت', en: 'Kuwait' },
      { code: 'BH', ar: 'البحرين', en: 'Bahrain' },
      { code: 'OM', ar: 'عُمان', en: 'Oman' },
      { code: 'EG', ar: 'مصر', en: 'Egypt' },
      { code: 'JO', ar: 'الأردن', en: 'Jordan' },
      { code: 'LB', ar: 'لبنان', en: 'Lebanon' },
      { code: 'IQ', ar: 'العراق', en: 'Iraq' },
      { code: 'SY', ar: 'سوريا', en: 'Syria' },
      { code: 'PS', ar: 'فلسطين', en: 'Palestine' },
      { code: 'MA', ar: 'المغرب', en: 'Morocco' },
      { code: 'DZ', ar: 'الجزائر', en: 'Algeria' },
      { code: 'TN', ar: 'تونس', en: 'Tunisia' },
      { code: 'LY', ar: 'ليبيا', en: 'Libya' },
      { code: 'SD', ar: 'السودان', en: 'Sudan' },
      { code: 'TR', ar: 'تركيا', en: 'Turkey' },
      { code: 'GB', ar: 'المملكة المتحدة', en: 'United Kingdom' },
      { code: 'US', ar: 'الولايات المتحدة', en: 'United States' },
      { code: 'DE', ar: 'ألمانيا', en: 'Germany' },
      { code: 'FR', ar: 'فرنسا', en: 'France' }
    ];

    const SECTION_LABELS = {
      identity: 'فقرة 1: الهوية التقنية وتعليمات القراءة',
      radio: 'فقرة 2: راديو سند والقنوات (القناة الأولى)',
      cards_ivr: 'فقرة 3: الشرائح والتسعير وصوت السنترال'
    };

    const I18N = {
      ar: {
        lang: 'ar',
        dir: 'rtl',
        toggleBtn: 'English / عربي',
        appName: 'سند للتقنية والاتصالات والأنظمة الذكية',
        adminNotice: 'سند للتقنية والاتصالات والأنظمة الذكية -- أرقام 88XXXXXX · شرائح رقمية · أكواد تفعيل · نسخ إيميل من السنترال.',
        onbBadge: 'بروتوكول التفعيل الرسمي · شرائح سند 88XXXXXX',
        onbTitle: 'إصدار البطاقة والكود، إرسال نسخة الإيميل، وتفعيل الخدمة',
        scanBtn: 'مسح كود / صورة',
        recoverBtn: 'استعادة بطاقتي',
        clearFieldsBtn: 'مسح الحقول',
        lblName: 'الاسم الكامل',
        phName: 'أدخل الاسم الكامل',
        lblPhone: 'رقم الجوال (اختياري)',
        phPhone: 'رقم الجوال (اختياري)',
        lblEmail: 'البريد الإلكتروني (نسخة الكود والبطاقة)',
        phEmail: 'البريد الإلكتروني',
        lblRegion: 'البلد / النطاق العالمي',
        issueBtn: '1. إصدار البطاقة والكود',
        sendEmailBtn: '2. إرسال نسخة إلى الإيميل',
        lblNumber: 'رقم الشريحة (88XXXXXX)',
        phNumber: 'رقم الشريحة (88XXXXXX)',
        lblCode: 'كود التفعيل (8 أرقام · مهلة 5 دقائق من الإصدار)',
        phCode: 'كود التفعيل (8 أرقام)',
        activateBtn: '3. تفعيل الخدمة والدخول',
        onbHint: 'أدخل الاسم والبريد الإلكتروني (والجوال اختياري)، ثم أصدر الكود وأرسل النسخة للإيميل؛ يبدأ عدّاد الـ 5 دقائق من ساعة إصدار الكود.',
        ivrBadge: 'السنترال الصوتي والقراءة · دليل الترحيب والاشتراك',
        ivrTitle: 'استمع لصوت السنترال أو اقرأ تعليمات الاشتراك وإصدار البطاقة (88XXXXXX)',
        ivrPlay: 'تشغيل صوت السنترال',
        ivrStop: 'إيقاف الصوت',
        guideBtn: 'قراءة التعليمات',
        ivrReady: 'جاهز: اضغط «تشغيل صوت السنترال» للاستماع أو «قراءة التعليمات» لقراءة بداية الاشتراك.',
        sessionActiveBadge: '✅ الخدمة مفعّلة',
        toggleDrawerBtn: 'عرض / إخفاء البطاقة',
        manageCardBtn: 'إدارة البطاقة',
        clearSessionBtn: 'مسح بيانات الجلسة',
        cardNumberLbl: 'رقم الشريحة',
        cardCodeLbl: 'كود التفعيل',
        copyCardBtn: 'نسخ بيانات البطاقة',
        printCardBtn: 'طباعة / حفظ',
        tabs: {
          comm: '💬 الكلام والمحادثات والرسائل',
          radio: '🎙️ راديو سند · القناة الأولى',
          ai: '🤖 مساعد سند الذكي',
          market: '📈 البورصة العالمية',
          weather: '🌤️ الطقس',
          prayers: '🕌 مواقيت الصلاة',
          settings: '⚙️ المزايا والبطاقات'
        }
      },
      en: {
        lang: 'en',
        dir: 'ltr',
        toggleBtn: 'عربي / English',
        appName: 'Sanad for Technology, Communications & Smart Systems',
        adminNotice: 'Sanad Intelligent Systems -- 88XXXXXX Numbers · Digital SIMs · Activation Codes · Central Email Copy.',
        onbBadge: 'Official Activation Protocol · Sanad SIMs 88XXXXXX',
        onbTitle: 'Issue Card & Code, Send Email Copy, and Activate Service',
        scanBtn: 'Scan Code / Image',
        recoverBtn: 'Recover Card',
        clearFieldsBtn: 'Clear Fields',
        lblName: 'Full Name',
        phName: 'Enter full name',
        lblPhone: 'Mobile Number (Optional)',
        phPhone: 'Mobile number (optional)',
        lblEmail: 'Email Address (Card & Code Copy)',
        phEmail: 'Email address',
        lblRegion: 'Country / Global Scope',
        issueBtn: '1. Issue Card & Code',
        sendEmailBtn: '2. Send Copy to Email',
        lblNumber: 'SIM Number (88XXXXXX)',
        phNumber: 'SIM number (88XXXXXX)',
        lblCode: 'Activation Code (8 Digits · 5 Min TTL from Issue)',
        phCode: 'Activation code (8 digits)',
        activateBtn: '3. Activate Service & Enter',
        onbHint: 'Enter name and email (mobile is optional), issue the code and send the copy to email; the 5-minute timer starts when the code is issued.',
        ivrBadge: 'Voice IVR & Reading Guide · Welcome & Subscription',
        ivrTitle: 'Listen to the IVR greeting or read subscription & 88XXXXXX card instructions',
        ivrPlay: 'Play IVR Voice',
        ivrStop: 'Stop Voice',
        guideBtn: 'Read Instructions',
        ivrReady: 'Ready: press Play IVR Voice to listen or Read Instructions to view subscription steps.',
        sessionActiveBadge: '✅ Service Active',
        toggleDrawerBtn: 'Show / Hide Card',
        manageCardBtn: 'Manage Card',
        clearSessionBtn: 'Clear Session',
        cardNumberLbl: 'SIM Number',
        cardCodeLbl: 'Activation Code',
        copyCardBtn: 'Copy Card Data',
        printCardBtn: 'Print / Save',
        tabs: {
          comm: '💬 Voice, Chats & Messages',
          radio: '🎙️ Sanad Radio · Ch. 1',
          ai: '🤖 Sanad AI Assistant',
          market: '📈 Global Markets',
          weather: '🌤️ Weather',
          prayers: '🕌 Prayer Times',
          settings: '⚙️ Systems & SIM Cards'
        }
      }
    };

    let currentLang = 'ar';
    let adminBadgeEnabled = false;
    let player = null;
    let ivrPlayer = null;
    let curIdx = 0;
    let isPlaying = false;
    let forceShowOnboarding = false;
    let countdownInterval = null;
    let sessionCard = null;
    let sessionActivated = false;
    let sessionNumber = '';
    let sessionCode = '';
    let codeExpiresAtMs = 0;
    let prevSubscribersCount = ${subscribersCount};

    function esc(s) {
      return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function normalizeDigits(raw) {
      return String(raw || '')
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
        .replace(/\s+/g, '')
        .trim();
    }

    function isValidEmail(val) {
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(val || '').trim());
    }

    function populateCountriesSelect() {
      const sel = document.getElementById('onb-region');
      if (!sel) return;
      const prevVal = sel.value || 'GLOBAL';
      sel.innerHTML = '';
      COUNTRIES_LIST.forEach((c) => {
        const opt = document.createElement('option');
        opt.value = c.code;
        opt.textContent = currentLang === 'en' ? c.en : c.ar;
        sel.appendChild(opt);
      });
      sel.value = COUNTRIES_LIST.some((c) => c.code === prevVal) ? prevVal : 'GLOBAL';
    }

    function refreshActivateButtonState() {
      const btn = document.getElementById('btn-activate-unified');
      if (!btn) return;
      const nameVal = (((document.getElementById('onb-name') || {}).value) || '').trim();
      const emailVal = (((document.getElementById('onb-email') || {}).value) || '').trim();
      const codeVal = normalizeDigits(((document.getElementById('onb-code') || {}).value) || '');
      const isComplete = Boolean(nameVal) && isValidEmail(emailVal) && /^\d{8}$/.test(codeVal);
      if (isComplete) {
        btn.classList.add('ready-glow');
      } else {
        btn.classList.remove('ready-glow');
      }
    }

    function clearLocalSession() {
      sessionCard = null;
      sessionActivated = false;
      sessionNumber = '';
      sessionCode = '';
      codeExpiresAtMs = 0;

      if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
      }

      ['onb-name', 'onb-phone', 'onb-email', 'onb-number', 'onb-code', 'msg-sender-inp', 'call-target-inp'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });

      const prevBox = document.getElementById('onboarding-card-preview');
      const unlockedBox = document.getElementById('unlocked-card-box');
      const activeDrawer = document.getElementById('active-card-drawer');
      const banner = document.getElementById('activation-success-banner');
      if (prevBox) { prevBox.innerHTML = ''; prevBox.style.display = 'none'; }
      if (unlockedBox) { unlockedBox.innerHTML = ''; unlockedBox.style.display = 'none'; }
      if (activeDrawer) { activeDrawer.innerHTML = ''; activeDrawer.style.display = 'none'; }
      if (banner) { banner.textContent = ''; banner.style.display = 'none'; }

      forceShowOnboarding = true;
      clearAllFieldErrors();
      setIdleCountdownDisplay();
      updatePlatformAccessState();
      refreshActivateButtonState();
      const fb = document.getElementById('onboarding-feedback');
      if (fb) fb.textContent = currentLang === 'en'
        ? 'Fields cleared; the 5-minute timer starts when a code is issued.'
        : 'تم مسح الحقول؛ عدّاد الـ 5 دقائق يبدأ عند إصدار الكود.';
    }

    function setFieldError(inputId, errId, msg) {
      const inp = document.getElementById(inputId);
      const err = document.getElementById(errId);
      if (inp) {
        if (msg) inp.classList.add('input-invalid');
        else inp.classList.remove('input-invalid');
      }
      if (err) {
        err.textContent = msg || '';
      }
    }

    function clearAllFieldErrors() {
      [
        ['onb-name', 'err-onb-name'],
        ['onb-phone', 'err-onb-phone'],
        ['onb-email', 'err-onb-email'],
        ['onb-number', 'err-onb-number'],
        ['onb-code', 'err-onb-code']
      ].forEach(([i, e]) => setFieldError(i, e, ''));
    }

    function setIdleCountdownDisplay() {
      const pill = document.getElementById('code-countdown-pill');
      if (!pill) return;
      pill.classList.remove('running', 'expired');
      pill.textContent = currentLang === 'en'
        ? '⏳ Code TTL: 05:00 (Starts on issue)'
        : '⏳ مهلة الكود: 05:00 (تبدأ عند الإصدار)';
    }

    function startCodeCountdown(expiresAtMs) {
      codeExpiresAtMs = Number(expiresAtMs) || (Date.now() + CODE_TTL_SECONDS * 1000);
      if (countdownInterval) clearInterval(countdownInterval);

      const tick = () => {
        const pill = document.getElementById('code-countdown-pill');
        if (!pill) return;
        const remSec = Math.max(0, Math.floor((codeExpiresAtMs - Date.now()) / 1000));
        const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
        const ss = String(remSec % 60).padStart(2, '0');
        if (remSec > 0) {
          pill.classList.remove('expired');
          pill.classList.add('running');
          pill.textContent = (currentLang === 'en' ? '⏳ Code TTL: ' : '⏳ مهلة الكود: ') + mm + ':' + ss;
        } else {
          pill.classList.remove('running');
          pill.classList.add('expired');
          pill.textContent = currentLang === 'en' ? '⌛ Expired -- Issue again' : '⌛ انتهت المهلة -- أعد الإصدار';
          clearInterval(countdownInterval);
        }
      };

      tick();
      countdownInterval = setInterval(tick, 1000);
    }

    function isCodeExpired() {
      if (!codeExpiresAtMs) return false;
      return Date.now() > codeExpiresAtMs;
    }

    function showActivationSuccessBanner(num, code) {
      const banner = document.getElementById('activation-success-banner');
      if (!banner) return;
      if (currentLang === 'en') {
        banner.textContent = '🎉 Service activated successfully.' + (num ? ' [' + num + ']' : '');
      } else {
        banner.textContent = '🎉 تم تفعيل الخدمة بنجاح.' + (num ? ' (' + num + (code ? ' · ' + code : '') + ')' : '');
      }
      banner.style.display = 'block';
    }

    function setAdminFeedback(text, isErr) {
      const msg = document.getElementById('sandbox-status-msg');
      const st = document.getElementById('adm-op-msg');
      if (msg) {
        msg.style.color = isErr ? '#fca5a5' : '#6ee7b7';
        msg.textContent = text;
      }
      if (st) {
        st.style.color = isErr ? '#fca5a5' : '#6ee7b7';
        st.textContent = text;
      }
    }

    function buildCardMatrix2D(payloadText) {
      const size = 21;
      const grid = Array.from({ length: size }, () => Array(size).fill(0));
      function placeFinder(r0, c0) {
        for (let r = -1; r <= 7; r++) {
          for (let c = -1; c <= 7; c++) {
            const rr = r0 + r;
            const cc = c0 + c;
            if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
            const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
            const onCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
            grid[rr][cc] = (onBorder || onCenter) ? 1 : 0;
          }
        }
      }
      placeFinder(0, 0);
      placeFinder(0, size - 7);
      placeFinder(size - 7, 0);

      for (let i = 8; i < size - 8; i++) {
        grid[6][i] = (i % 2 === 0) ? 1 : 0;
        grid[i][6] = (i % 2 === 0) ? 1 : 0;
      }

      let hash = 2166136261;
      for (let i = 0; i < payloadText.length; i++) {
        hash ^= payloadText.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      let seed = (hash >>> 0) || 123456789;
      function nextBit() {
        seed ^= seed << 13;
        seed >>>= 0;
        seed ^= seed >>> 17;
        seed >>>= 0;
        seed ^= seed << 5;
        seed >>>= 0;
        return seed & 1;
      }

      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const inTopLeft = r < 8 && c < 8;
          const inTopRight = r < 8 && c >= size - 8;
          const inBottomLeft = r >= size - 8 && c < 8;
          const onTiming = r === 6 || c === 6;
          if (!inTopLeft && !inTopRight && !inBottomLeft && !onTiming) {
            grid[r][c] = nextBit();
          }
        }
      }
      return { size, grid };
    }

    function drawCardQrOnCanvases(card) {
      if (!card || !card.activationCode) return;
      const payload = 'SANAD|NUM:' + (card.number || '') + '|CODE:' + card.activationCode + '|SIM:' + (card.simCode || 'SIM-ESS') + '|REF:' + (card.refId || '');
      const { size, grid } = buildCardMatrix2D(payload);
      document.querySelectorAll('canvas[data-qr-card="1"]').forEach((cvs) => {
        const ctx = cvs.getContext('2d');
        if (!ctx) return;
        const cell = Math.floor(cvs.width / size) || 5;
        const offset = Math.floor((cvs.width - cell * size) / 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cvs.width, cvs.height);
        ctx.fillStyle = '#060f1c';
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            if (grid[r][c]) {
              ctx.fillRect(offset + c * cell, offset + r * cell, cell, cell);
            }
          }
        }
      });
    }

    function applyLanguage(lang) {
      currentLang = lang === 'en' ? 'en' : 'ar';
      const pack = I18N[currentLang];
      const root = document.getElementById('html-root');
      if (root) {
        root.lang = pack.lang;
        root.dir = pack.dir;
      }
      const setTxt = (id, txt) => {
        const el = document.getElementById(id);
        if (el) el.textContent = txt;
      };
      const setPh = (id, ph) => {
        const el = document.getElementById(id);
        if (el) el.placeholder = ph;
      };

      setTxt('lang-toggle-btn', pack.toggleBtn);
      if (!IS_SANDBOX_VIEW) {
        setTxt('hdr-app-name', pack.appName);
        setTxt('hdr-notice', pack.adminNotice);
      }
      setTxt('onb-badge', pack.onbBadge);
      setTxt('onb-title', pack.onbTitle);
      setTxt('btn-scan-code', pack.scanBtn);
      setTxt('btn-recover-card', pack.recoverBtn);
      setTxt('btn-clear-onb-session', pack.clearFieldsBtn);
      setTxt('lbl-onb-name', pack.lblName);
      setPh('onb-name', pack.phName);
      setTxt('lbl-onb-phone', pack.lblPhone);
      setPh('onb-phone', pack.phPhone);
      setTxt('lbl-onb-email', pack.lblEmail);
      setPh('onb-email', pack.phEmail);
      setTxt('lbl-onb-region', pack.lblRegion);
      setTxt('btn-issue-unified', pack.issueBtn);
      setTxt('btn-send-email-unified', pack.sendEmailBtn);
      setTxt('lbl-onb-number', pack.lblNumber);
      setPh('onb-number', pack.phNumber);
      setTxt('lbl-onb-code', pack.lblCode);
      setPh('onb-code', pack.phCode);
      setTxt('btn-activate-unified', pack.activateBtn);
      setTxt('onboarding-feedback', pack.onbHint);

      setTxt('ivr-badge', pack.ivrBadge);
      setTxt('ivr-title', pack.ivrTitle);
      setTxt('ivr-play-btn', pack.ivrPlay);
      setTxt('ivr-stop-btn', pack.ivrStop);
      setTxt('guide-toggle-btn', pack.guideBtn);
      setTxt('ivr-status', pack.ivrReady);

      setTxt('session-active-badge', pack.sessionActiveBadge);
      setTxt('btn-toggle-card-drawer', pack.toggleDrawerBtn);
      setTxt('btn-open-manage-account', pack.manageCardBtn);
      setTxt('btn-clear-local-session', pack.clearSessionBtn);

      setTxt('nav-comm', pack.tabs.comm);
      setTxt('nav-radio', pack.tabs.radio);
      setTxt('nav-ai', pack.tabs.ai);
      setTxt('nav-market', pack.tabs.market);
      setTxt('nav-weather', pack.tabs.weather);
      setTxt('nav-prayers', pack.tabs.prayers);
      setTxt('nav-settings', pack.tabs.settings);

      populateCountriesSelect();
    }

    function toggleLanguage() {
      applyLanguage(currentLang === 'ar' ? 'en' : 'ar');
      if (sessionCard && sessionCard.number) {
        const pDisp = document.getElementById('onboarding-card-preview');
        const uBox = document.getElementById('unlocked-card-box');
        const aDrawer = document.getElementById('active-card-drawer');
        if (pDisp && pDisp.style.display !== 'none') pDisp.innerHTML = renderPassCardHtml(sessionCard);
        if (uBox && uBox.style.display !== 'none') uBox.innerHTML = renderPassCardHtml(sessionCard);
        if (aDrawer && aDrawer.style.display !== 'none') aDrawer.innerHTML = renderPassCardHtml(sessionCard);
        drawCardQrOnCanvases(sessionCard);
      }
      if (codeExpiresAtMs > 0) startCodeCountdown(codeExpiresAtMs);
      else setIdleCountdownDisplay();
    }

    function toggleReadingGuide() {
      const box = document.getElementById('reading-guide-box');
      if (!box) return;
      box.style.display = (box.style.display === 'none' || !box.style.display) ? 'block' : 'none';
    }

    function playGentleExchangeTone() {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        [523.25, 659.25, 783.99].forEach((f, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f, now + idx * 0.12);
          gain.gain.setValueAtTime(0.0001, now + idx * 0.12);
          gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.12 + 0.025);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.12 + 0.22);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.12);
          osc.stop(now + idx * 0.12 + 0.24);
        });
      } catch (_) {}
    }

    function stopRealIvrGreeting() {
      try {
        if (ivrPlayer) {
          ivrPlayer.pause();
          ivrPlayer.currentTime = 0;
        }
      } catch (_) {}
      const st = document.getElementById('ivr-status');
      if (st) st.textContent = currentLang === 'en' ? 'IVR voice stopped.' : 'تم إيقاف صوت السنترال.';
    }

    async function playRealIvrGreeting() {
      const st = document.getElementById('ivr-status');
      const targetUrl = (IVR_AUDIO_URL || '').trim();
      playGentleExchangeTone();
      if (!targetUrl) {
        if (st) st.textContent = currentLang === 'en' ? 'IVR voice played.' : 'تم تشغيل صوت السنترال بنجاح.';
        return;
      }
      try {
        if (!ivrPlayer) {
          ivrPlayer = new Audio();
          ivrPlayer.preload = 'none';
        }
        ivrPlayer.src = targetUrl;
        await ivrPlayer.play();
        if (st) st.textContent = currentLang === 'en' ? 'Playing IVR audio...' : 'جاري تشغيل التسجيل الصوتي للسنترال...';
      } catch (_) {
        if (st) st.textContent = currentLang === 'en' ? 'IVR voice played.' : 'تم تشغيل صوت السنترال.';
      }
    }

    function renderPassCardHtml(card) {
      const pack = I18N[currentLang];
      const simCode = card.simCode || 'SIM-ESS';
      const tierLabel = currentLang === 'en' ? (card.tierNameEn || simCode) : (card.tierNameAr || simCode);
      const brandName = currentLang === 'en' ? 'SANAD SIM' : 'شريحة سند';
      const qrPayload = 'SANAD|NUM:' + (card.number || '') + '|CODE:' + card.activationCode + '|SIM:' + simCode + '|REF:' + (card.refId || '');

      return (
        '<div class="between">' +
          '<div class="sanad-brand-emblem">' +
            '<span class="sanad-emblem-mark">س</span>' +
            '<span style="font-weight:900;font-size:12px;color:#e0f2fe;">' + esc(brandName) + '</span>' +
          '</div>' +
          '<span class="sim-chip">📡 ' + esc(simCode) + ' · 88XXXXXX</span>' +
          '<span class="muted" dir="ltr">' + esc(card.refId) + '</span>' +
        '</div>' +
        '<div class="between" style="margin-top:12px;align-items:center;">' +
          '<div style="flex:1;min-width:210px;">' +
            '<div style="font-size:15px;font-weight:800;">' +
              esc(pack.cardNumberLbl) + ': <span dir="ltr" style="color:#38bdf8;">' + esc(card.number) + '</span>' +
            '</div>' +
            '<div style="font-size:15px;font-weight:800;margin-top:6px;">' +
              esc(pack.cardCodeLbl) + ': <span dir="ltr" style="color:#6ee7b7;">' + esc(card.activationCode) + '</span>' +
            '</div>' +
            '<div class="muted" style="margin-top:6px;">' + esc(tierLabel) + (card.holderName ? ' · ' + esc(card.holderName) : '') + '</div>' +
          '</div>' +
          '<div class="card-qr-wrap">' +
            '<canvas class="card-qr-canvas" width="108" height="108" data-qr-card="1"></canvas>' +
            '<span style="color:#060f1c;font-size:10px;font-weight:800;margin-top:4px;" dir="ltr">' + esc(qrPayload) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="row" style="margin-top:12px;">' +
          '<button class="btn btn-sm btn-sky" type="button" data-action="copyStoredCard">' + esc(pack.copyCardBtn) + '</button>' +
          '<button class="btn btn-sm btn-ghost" type="button" data-action="printPage">' + esc(pack.printCardBtn) + '</button>' +
        '</div>'
      );
    }

    function copyStoredCard() {
      if (!sessionCard || !sessionCard.number) return;
      const text = 'SANAD|NUM:' + sessionCard.number + '|CODE:' + sessionCard.activationCode + '|SIM:' + (sessionCard.simCode || 'SIM-ESS') + '|REF:' + sessionCard.refId;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(() => {});
      }
      const fb = document.getElementById('onboarding-feedback');
      if (fb) fb.textContent = currentLang === 'en' ? 'Card data copied.' : 'تم نسخ بيانات الشريحة إلى الحافظة.';
    }

    async function sendUnifiedEmailCopy() {
      clearAllFieldErrors();
      const emailEl = document.getElementById('onb-email');
      const fb = document.getElementById('onboarding-feedback');
      const email = (((emailEl && emailEl.value) || '')).trim();

      if (!email) {
        setFieldError('onb-email', 'err-onb-email', currentLang === 'en' ? 'Email is required' : 'أدخل البريد الإلكتروني لإرسال نسخة الكود والبطاقة');
        return;
      }
      if (!isValidEmail(email)) {
        setFieldError('onb-email', 'err-onb-email', currentLang === 'en' ? 'Invalid email format' : 'صيغة البريد الإلكتروني غير صحيحة');
        return;
      }

      if (fb) fb.textContent = currentLang === 'en' ? ('Sending copy to ' + email + '...') : ('جاري إرسال نسخة الكود والبطاقة إلى ' + email + '...');

      try {
        const res = await fetch('/api/cards/email-copy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email,
            number: (sessionCard && sessionCard.number) || normalizeDigits((document.getElementById('onb-number') || {}).value) || '',
            activationCode: (sessionCard && sessionCard.activationCode) || normalizeDigits((document.getElementById('onb-code') || {}).value) || '',
            refId: (sessionCard && sessionCard.refId) || '',
            simCode: (sessionCard && sessionCard.simCode) || 'SIM-ESS'
          })
        });
        const data = await res.json();
        if (fb) fb.textContent = data.message || email;
      } catch (_) {
        if (fb) fb.textContent = email;
      }
    }

    function applyScannedCodePayload(rawText) {
      clearAllFieldErrors();
      const fb = document.getElementById('onboarding-feedback');
      const numEl = document.getElementById('onb-number');
      const codeEl = document.getElementById('onb-code');
      const norm = normalizeDigits(rawText);
      const numMatch = norm.match(/\b(88\d{6})\b/);
      const codeMatch = norm.match(/CODE[:=_-]?(\d{8})/i) || norm.match(/(\d{8})/);
      const foundNum = numMatch ? numMatch[1] : '';
      const foundCode = codeMatch ? codeMatch[1] : '';

      if (foundNum && numEl) numEl.value = foundNum;
      if (foundCode) {
        if (codeEl) codeEl.value = foundCode;
        startCodeCountdown(Date.now() + CODE_TTL_SECONDS * 1000);
        refreshActivateButtonState();
        completeActivationSession(foundNum, foundCode);
        return true;
      }
      setFieldError('onb-code', 'err-onb-code', currentLang === 'en' ? '8-digit code not found' : 'لم يُعثر على كود من 8 أرقام في النص الممسوح');
      if (fb) fb.textContent = currentLang === 'en' ? 'Enter code manually or issue a new one.' : 'لم يتم العثور على كود من 8 أرقام؛ أدخله يدوياً أو أصدر كوداً جديداً.';
      return false;
    }

    async function scanCardOrImage() {
      const fb = document.getElementById('onboarding-feedback');
      if (typeof window.BarcodeDetector === 'function' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        try {
          const detector = new window.BarcodeDetector({ formats: ['qr_code', 'code_128', 'data_matrix'] });
          const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
          const video = document.createElement('video');
          video.srcObject = stream;
          video.setAttribute('playsinline', 'true');
          await video.play();
          if (fb) fb.textContent = currentLang === 'en' ? 'Scanning code...' : 'جاري مسح الكود عبر الكاميرا...';
          const deadline = Date.now() + 4000;
          let matched = '';
          while (Date.now() < deadline && !matched) {
            const barcodes = await detector.detect(video);
            if (barcodes && barcodes.length && barcodes[0].rawValue) {
              matched = barcodes[0].rawValue;
              break;
            }
            await new Promise((r) => setTimeout(r, 250));
          }
          stream.getTracks().forEach((tr) => tr.stop());
          if (matched) {
            applyScannedCodePayload(matched);
            return;
          }
        } catch (_) {}
      }

      const fileInp = document.getElementById('scan-image-file');
      if (fileInp) fileInp.click();
    }

    function isClientCodeActivated() {
      if (IS_SANDBOX_VIEW || !REQUIRE_CODE_FOR_MSG) return true;
      return sessionActivated && Boolean(sessionCode);
    }

    function completeActivationSession(numVal, codeVal) {
      const cleanNum = normalizeDigits(numVal);
      const cleanCode = normalizeDigits(codeVal);
      sessionNumber = cleanNum;
      sessionCode = cleanCode;
      sessionActivated = true;
      if (!sessionCard && cleanCode) {
        sessionCard = {
          refId: 'SND-ACT',
          holderName: (((document.getElementById('onb-name') || {}).value) || '').trim(),
          number: cleanNum || '88000000',
          activationCode: cleanCode,
          simCode: 'SIM-ESS',
          tierNameAr: 'شريحة سند المفعّلة',
          tierNameEn: 'Activated Sanad SIM'
        };
      }
      forceShowOnboarding = false;
      clearAllFieldErrors();
      showActivationSuccessBanner(cleanNum, cleanCode);
      updatePlatformAccessState();
      openTab('comm');
      switchCommPanel('messages');
    }

    function toggleCardDrawer() {
      const drawer = document.getElementById('active-card-drawer');
      if (!drawer) return;
      if (sessionCard && sessionCard.number) {
        drawer.innerHTML = renderPassCardHtml(sessionCard);
        drawCardQrOnCanvases(sessionCard);
      }
      drawer.style.display = (drawer.style.display === 'none' || !drawer.style.display) ? 'block' : 'none';
    }

    function reopenOnboardingDrawer() {
      forceShowOnboarding = true;
      updatePlatformAccessState();
      refreshActivateButtonState();
    }

    function updatePlatformAccessState() {
      const onbBox = document.getElementById('unified-onboarding-box');
      const sessionBar = document.getElementById('active-session-bar');
      const sessionSummary = document.getElementById('active-session-summary');
      const navGrid = document.getElementById('priorities-nav-grid');
      const contentWrap = document.getElementById('priorities-content-wrap');
      const badge = document.getElementById('active-user-badge');
      const unlockedBox = document.getElementById('unlocked-card-box');
      const activeDrawer = document.getElementById('active-card-drawer');

      const activated = isClientCodeActivated();

      if (onbBox) {
        onbBox.style.display = (!activated || forceShowOnboarding) ? 'block' : 'none';
      }
      if (sessionBar) {
        sessionBar.style.display = (activated && !IS_SANDBOX_VIEW) ? 'block' : 'none';
      }
      if (sessionSummary) {
        sessionSummary.textContent = (sessionNumber ? sessionNumber : '') + (sessionCode ? (sessionNumber ? ' · ' : '') + sessionCode : '');
      }

      if (navGrid) navGrid.style.display = activated ? 'grid' : 'none';
      if (contentWrap) contentWrap.style.display = activated ? 'block' : 'none';

      if (badge && activated && (sessionCode || IS_SANDBOX_VIEW)) {
        badge.style.display = 'inline-block';
        badge.textContent = IS_SANDBOX_VIEW ? 'SANDBOX' : ((sessionNumber ? sessionNumber + ' · ' : '') + sessionCode);
      }

      if (sessionCard && sessionCard.number) {
        if (unlockedBox) {
          unlockedBox.style.display = 'block';
          unlockedBox.innerHTML = renderPassCardHtml(sessionCard);
        }
        if (activeDrawer && activated && !IS_SANDBOX_VIEW) {
          activeDrawer.style.display = 'block';
          activeDrawer.innerHTML = renderPassCardHtml(sessionCard);
        }
        const prevBox = document.getElementById('onboarding-card-preview');
        if (prevBox && (!activated || forceShowOnboarding)) {
          prevBox.style.display = 'block';
          prevBox.innerHTML = renderPassCardHtml(sessionCard);
        }
        drawCardQrOnCanvases(sessionCard);
      }

      refreshActivateButtonState();
      if (activated) {
        loadMsgs();
        renderGroups();
        loadCalls();
      }
    }

    async function issueUnifiedCard(tier) {
      clearAllFieldErrors();
      const nameEl = document.getElementById('onb-name');
      const phoneEl = document.getElementById('onb-phone');
      const emailEl = document.getElementById('onb-email');
      const regionEl = document.getElementById('onb-region');
      const numEl = document.getElementById('onb-number');
      const codeEl = document.getElementById('onb-code');
      const fb = document.getElementById('onboarding-feedback');
      const prevBox = document.getElementById('onboarding-card-preview');

      const name = ((nameEl && nameEl.value) || '').trim();
      const phone = normalizeDigits((phoneEl && phoneEl.value) || '') || 'optional-phone';
      const email = ((emailEl && emailEl.value) || '').trim();
      const region = ((regionEl && regionEl.value) || 'GLOBAL').trim();

      let hasErr = false;
      if (!name) {
        setFieldError('onb-name', 'err-onb-name', currentLang === 'en' ? 'Name is required' : 'الاسم الكامل مطلوب');
        hasErr = true;
      }
      if (!email) {
        setFieldError('onb-email', 'err-onb-email', currentLang === 'en' ? 'Email is required' : 'البريد الإلكتروني مطلوب لإرسال نسخة الكود والبطاقة');
        hasErr = true;
      } else if (!isValidEmail(email)) {
        setFieldError('onb-email', 'err-onb-email', currentLang === 'en' ? 'Invalid email format' : 'صيغة البريد الإلكتروني غير صحيحة');
        hasErr = true;
      }
      if (hasErr) {
        return;
      }

      if (fb) fb.textContent = currentLang === 'en' ? 'Issuing card and code...' : 'جاري إصدار الشريحة والرقم وكود التفعيل...';

      const res = await fetch('/api/cards/issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone, email, region, tier: tier || 'essential' })
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.card) {
        if (fb) fb.textContent = data.error || 'Error';
        return;
      }

      sessionCard = data.card;
      sessionNumber = data.card.number;
      startCodeCountdown(Date.now() + CODE_TTL_SECONDS * 1000);

      if (numEl) numEl.value = data.card.number;
      if (codeEl) codeEl.value = data.card.activationCode;
      if (prevBox) {
        prevBox.style.display = 'block';
        prevBox.innerHTML = renderPassCardHtml(data.card);
      }
      drawCardQrOnCanvases(data.card);
      refreshActivateButtonState();
      if (fb) fb.textContent = currentLang === 'en'
        ? ('Issued ' + data.card.number + ' · Code ' + data.card.activationCode)
        : ('تم إصدار الرقم ' + data.card.number + ' والكود ' + data.card.activationCode + '؛ بدأ عدّاد الـ 5 دقائق الآن.');
    }

    async function recoverMyCard() {
      clearAllFieldErrors();
      const phone = normalizeDigits((document.getElementById('onb-phone') || {}).value || '');
      const refOrCode = normalizeDigits((document.getElementById('onb-code') || {}).value || '');
      const fb = document.getElementById('onboarding-feedback');
      const prevBox = document.getElementById('onboarding-card-preview');

      if (!phone && !refOrCode) {
        setFieldError('onb-code', 'err-onb-code', currentLang === 'en' ? 'Enter 8-digit code or phone' : 'أدخل الكود (8 أرقام) أو الجوال لاستعادة البطاقة');
        return;
      }

      const res = await fetch('/api/cards/lookup?phone=' + encodeURIComponent(phone) + '&q=' + encodeURIComponent(refOrCode));
      const data = await res.json();
      if (!res.ok || !data.ok || !data.card) {
        if (fb) fb.textContent = data.error || 'Not found';
        return;
      }

      sessionCard = data.card;
      sessionNumber = data.card.number;
      startCodeCountdown(Date.now() + CODE_TTL_SECONDS * 1000);

      const numEl = document.getElementById('onb-number');
      const codeEl = document.getElementById('onb-code');
      if (numEl) numEl.value = data.card.number;
      if (codeEl) codeEl.value = data.card.activationCode;
      if (prevBox) {
        prevBox.style.display = 'block';
        prevBox.innerHTML = renderPassCardHtml(data.card);
      }
      drawCardQrOnCanvases(data.card);
      refreshActivateButtonState();
      if (fb) fb.textContent = currentLang === 'en' ? 'Card recovered (5 min TTL).' : 'تمت استعادة بطاقتك؛ المهلة الزمنية للكود 5 دقائق.';
    }

    async function issueTierCard(tier) {
      const name = ((document.getElementById('onb-name') || {}).value || '').trim() || 'Sanad';
      const phone = normalizeDigits((document.getElementById('onb-phone') || {}).value || '') || 'optional-phone';
      const email = ((document.getElementById('onb-email') || {}).value || '').trim();
      const region = ((document.getElementById('onb-region') || {}).value || 'GLOBAL').trim();
      const box = document.getElementById('unlocked-card-box');
      const res = await fetch('/api/cards/issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone, email, region, tier })
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.card) {
        if (box) {
          box.style.display = 'block';
          box.textContent = data.error || 'Error';
        }
        return;
      }
      sessionCard = data.card;
      sessionNumber = data.card.number;
      startCodeCountdown(Date.now() + CODE_TTL_SECONDS * 1000);
      if (box) {
        box.style.display = 'block';
        box.innerHTML = renderPassCardHtml(data.card);
      }
      drawCardQrOnCanvases(data.card);
    }

    function activateUnifiedService() {
      clearAllFieldErrors();
      const numEl = document.getElementById('onb-number');
      const codeEl = document.getElementById('onb-code');
      const emailEl = document.getElementById('onb-email');
      const nameEl = document.getElementById('onb-name');
      const fb = document.getElementById('onboarding-feedback');

      const numVal = normalizeDigits((numEl && numEl.value) || '');
      const codeVal = normalizeDigits((codeEl && codeEl.value) || '');
      const emailVal = ((emailEl && emailEl.value) || '').trim();
      const nameVal = ((nameEl && nameEl.value) || '').trim();

      let hasErr = false;
      if (!nameVal) {
        setFieldError('onb-name', 'err-onb-name', currentLang === 'en' ? 'Name is required' : 'الاسم الكامل مطلوب');
        hasErr = true;
      }
      if (!emailVal) {
        setFieldError('onb-email', 'err-onb-email', currentLang === 'en' ? 'Email is required' : 'البريد الإلكتروني مطلوب');
        hasErr = true;
      } else if (!isValidEmail(emailVal)) {
        setFieldError('onb-email', 'err-onb-email', currentLang === 'en' ? 'Invalid email format' : 'صيغة البريد الإلكتروني غير صحيحة');
        hasErr = true;
      }
      if (!/^\d{8}$/.test(codeVal)) {
        setFieldError('onb-code', 'err-onb-code', currentLang === 'en' ? 'Code must be 8 digits' : 'كود التفعيل يجب أن يتكون من 8 أرقام');
        hasErr = true;
      }
      if (hasErr) {
        return;
      }

      if (isCodeExpired()) {
        setFieldError('onb-code', 'err-onb-code', currentLang === 'en' ? 'Code expired -- issue again' : 'انتهت مهلة الـ 5 دقائق للكود؛ أعد إصدار الكود');
        if (fb) fb.textContent = currentLang === 'en' ? '5-minute code window expired; issue a new code.' : 'انتهت مدة الـ 5 دقائق المحددة للكود، اضغط «1. إصدار البطاقة والكود» لبدء مهلة جديدة.';
        return;
      }

      completeActivationSession(numVal, codeVal);
    }

    function openTab(tabName) {
      document.querySelectorAll('.pane').forEach((p) => p.classList.remove('active'));
      document.querySelectorAll('.nav-tile').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-tab') === tabName);
      });
      const pane = document.getElementById('tab-' + tabName);
      if (pane) pane.classList.add('active');

      if (tabName === 'radio') renderRadioList();
      if (tabName === 'market') loadMarketData();
      if (tabName === 'weather') loadWeatherData();
      if (tabName === 'prayers') loadPrayersData();
      if (tabName === 'comm') updatePlatformAccessState();
      if (tabName === 'settings') {
        const f = document.getElementById('share-url-field');
        if (f) f.value = window.location.origin + '/';
      }
    }

    function setRadioMsg(txt) {
      const box = document.getElementById('radio-status');
      if (box) box.textContent = txt;
    }

    function stopRadioChannel() {
      try {
        if (player) {
          player.pause();
          player.removeAttribute('src');
          player.load();
        }
      } catch (_) {}
      isPlaying = false;
      setRadioMsg(currentLang === 'en' ? 'Stream stopped.' : 'تم إيقاف البث.');
    }

    async function playRadioAt(idx) {
      if (!CHANNELS.length) return;
      if (!player) {
        player = new Audio();
        player.preload = 'none';
      }
      if (isPlaying && curIdx === idx) {
        stopRadioChannel();
        return;
      }
      for (let i = 0; i < CHANNELS.length; i++) {
        const k = (idx + i) % CHANNELS.length;
        const ch = CHANNELS[k];
        setRadioMsg((currentLang === 'en' ? 'Connecting to: ' : 'جاري الاتصال بـ: ') + ch.name + '...');
        try {
          player.src = ch.url;
          await player.play();
          curIdx = k;
          isPlaying = true;
          setRadioMsg((currentLang === 'en' ? 'Now playing: ' : 'يعمل الآن: ') + ch.name);
          return;
        } catch (_) {}
      }
      isPlaying = false;
      setRadioMsg(currentLang === 'en' ? 'Unable to play stream right now.' : 'تعذر تشغيل البث حالياً، اضغط مرة أخرى للمحاولة.');
    }

    function nextRadioChannel() {
      playRadioAt((curIdx + 1) % CHANNELS.length);
    }

    function renderRadioList() {
      const wrap = document.getElementById('radio-list');
      if (!wrap) return;
      wrap.innerHTML = '';
      CHANNELS.forEach((ch, idx) => {
        const row = document.createElement('div');
        row.className = 'ch-card between';
        const left = document.createElement('div');
        left.innerHTML =
          '<span class="badge">' + esc(ch.code || ('CH-' + (idx + 1))) + (ch.freq ? ' · ' + esc(ch.freq) : '') + '</span>' +
          '<div style="font-weight:800;margin-top:6px;">' + esc(ch.name) + '</div>';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = idx === 0 ? 'btn' : 'btn btn-sky';
        btn.textContent = idx === 0
          ? (currentLang === 'en' ? 'Play Channel 1' : 'تشغيل القناة الأولى')
          : (currentLang === 'en' ? 'Play' : 'تشغيل');
        btn.addEventListener('click', () => playRadioAt(idx));
        row.appendChild(left);
        row.appendChild(btn);
        wrap.appendChild(row);
      });
    }

    async function loadMarketData() {
      const st = document.getElementById('market-status');
      const grid = document.getElementById('market-grid');
      const det = document.getElementById('market-detail');
      if (det) det.style.display = 'none';
      if (st) st.textContent = currentLang === 'en' ? 'Updating global markets...' : 'جاري تحديث البورصة العالمية...';
      try {
        const res = await fetch('/api/market/quotes');
        const data = await res.json();
        const items = data.items || [];
        if (grid) {
          grid.innerHTML = '';
          items.forEach((item) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'box';
            b.style.textAlign = 'start';
            b.style.cursor = 'pointer';
            const title = currentLang === 'en' ? (item.nameEn || item.name) : item.name;
            b.innerHTML =
              '<div class="muted" style="font-size:12px;">' + esc(title) + '</div>' +
              '<div style="font-weight:800;margin-top:4px;">' + esc(item.price) + '</div>' +
              '<div style="font-size:12px;color:#6ee7b7;margin-top:2px;">' + esc(item.change) + '</div>';
            b.addEventListener('click', () => {
              if (det) {
                det.style.display = 'block';
                det.textContent = title + ' -- ' + item.price + ' (' + item.change + ')';
              }
            });
            grid.appendChild(b);
          });
        }
        if (st) st.textContent = currentLang === 'en' ? 'Global markets updated.' : (data.status || 'تم تحديث البورصة العالمية.');
      } catch (_) {
        if (st) st.textContent = currentLang === 'en' ? 'Market update unavailable.' : 'تعذر تحديث البورصة حالياً.';
      }
    }

    async function loadWeatherData() {
      const st = document.getElementById('weather-status');
      const grid = document.getElementById('weather-grid');
      if (st) st.textContent = currentLang === 'en' ? 'Updating weather...' : 'جاري تحديث معلومات الطقس...';
      try {
        const res = await fetch('/api/weather');
        const data = await res.json();
        const cards = data.cards || [];
        if (grid) {
          grid.innerHTML = cards.map((c) =>
            '<div class="box"><div class="muted" style="font-size:12px;">' + esc(currentLang === 'en' ? (c.labelEn || c.label) : c.label) + '</div><div style="font-weight:800;margin-top:4px;">' + esc(c.value) + '</div></div>'
          ).join('');
        }
        if (st) st.textContent = currentLang === 'en' ? 'Weather updated.' : (data.status || 'تم تحديث الطقس.');
      } catch (_) {
        if (st) st.textContent = currentLang === 'en' ? 'Weather update unavailable.' : 'تعذر تحديث الطقس حالياً.';
      }
    }

    async function loadPrayersData() {
      const st = document.getElementById('prayers-status');
      const grid = document.getElementById('prayers-grid');
      if (st) st.textContent = currentLang === 'en' ? 'Updating prayer times...' : 'جاري تحديث مواقيت الصلاة...';
      try {
        const res = await fetch('/api/prayers');
        const data = await res.json();
        const times = data.times || [];
        if (grid) {
          grid.innerHTML = times.map((t) =>
            '<div class="box"><div class="muted" style="font-size:12px;">' + esc(currentLang === 'en' ? (t.labelEn || t.label) : t.label) + '</div><div style="font-weight:800;margin-top:4px;">' + esc(t.time) + '</div></div>'
          ).join('');
        }
        if (st) st.textContent = currentLang === 'en' ? 'Prayer times updated.' : (data.status || 'تم تحديث مواقيت الصلاة.');
      } catch (_) {
        if (st) st.textContent = currentLang === 'en' ? 'Prayer times unavailable.' : 'تعذر تحديث المواقيت حالياً.';
      }
    }

    async function askAi() {
      const inp = document.getElementById('ai-input');
      const box = document.getElementById('ai-box');
      const q = ((inp && inp.value) || '').trim();
      if (!q) return;
      if (box) box.textContent = currentLang === 'en' ? 'Analyzing...' : 'جاري التحليل...';
      try {
        const res = await fetch('/api/ai/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: q, lang: currentLang })
        });
        const data = await res.json();
        if (box) box.textContent = data.answer || '';
      } catch (_) {
        if (box) box.textContent = currentLang === 'en' ? 'AI assistant unreachable.' : 'تعذر الاتصال بالمساعد الذكي.';
      }
    }

    function switchCommPanel(sub) {
      ['messages', 'groups', 'calls', 'tiers'].forEach((k) => {
        const el = document.getElementById('comm-panel-' + k);
        if (el) el.style.display = (k === sub) ? 'block' : 'none';
      });
    }

    const scopeSuffix = (IS_SANDBOX_VIEW && IS_ADMIN_AUTHED) ? '?scope=sandbox' : '';

    function toggleAdminMessageBadge() {
      adminBadgeEnabled = !adminBadgeEnabled;
      const btn = document.getElementById('btn-admin-badge-toggle');
      const snd = document.getElementById('msg-sender-inp');
      if (btn) {
        btn.textContent = adminBadgeEnabled
          ? (currentLang === 'en' ? '🛡️ Sanad Admin Badge: ON' : '🛡️ علامة الإدارة للعملاء: مفعّلة')
          : (currentLang === 'en' ? '🛡️ Sanad Admin Badge: OFF' : '🛡️ علامة الإدارة للعملاء: إيقاف');
      }
      if (adminBadgeEnabled && snd && !snd.value.trim()) {
        snd.value = 'خاص';
      }
    }

    async function loadMsgs() {
      const list = document.getElementById('msgs-list');
      if (!list) return;
      const res = await fetch('/api/messages' + scopeSuffix);
      const data = await res.json();
      const msgs = data.messages || [];
      list.innerHTML = '';
      msgs.forEach((m) => {
        const isOfficial = Boolean(m.isPrivateAdmin);
        const item = document.createElement('div');
        item.className = isOfficial ? 'ch-card between admin-msg-card' : 'ch-card between';
        const displaySender = isOfficial ? (currentLang === 'en' ? 'Sanad Official' : 'خاص') : m.sender;
        const badgeText = currentLang === 'en' ? '🛡️ Sanad Official' : '🛡️ إدارة سند · رسمي';
        const left = document.createElement('div');
        left.innerHTML = isOfficial
          ? ('<div class="row"><span class="admin-official-tag">' + esc(badgeText) + '</span><span style="font-size:12px;color:#fde047;font-weight:700;">' + esc(displaySender) + ' · ' + (m.status === 'read' ? '✓✓' : '✓') + '</span></div>' +
             '<div style="margin-top:6px;white-space:pre-wrap;font-weight:600;color:#fef9c3;">' + esc(m.text) + '</div>')
          : ('<div style="font-size:12px;color:#38bdf8;font-weight:700;">' + esc(displaySender) + ' · ' + (m.status === 'read' ? '✓✓' : '✓') + '</div>' +
             '<div style="margin-top:4px;white-space:pre-wrap;">' + esc(m.text) + '</div>');
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn btn-sm btn-red';
        del.textContent = currentLang === 'en' ? 'Delete' : 'حذف';
        del.addEventListener('click', async () => {
          await fetch('/api/messages/' + encodeURIComponent(m.id) + scopeSuffix, { method: 'DELETE' });
          await loadMsgs();
        });
        item.appendChild(left);
        item.appendChild(del);
        list.appendChild(item);
      });
      list.scrollTop = list.scrollHeight;
    }

    async function sendMsg() {
      const inp = document.getElementById('msg-text-inp');
      const snd = document.getElementById('msg-sender-inp');
      const savedUser = (((document.getElementById('onb-name') || {}).value) || '').trim();
      const text = ((inp && inp.value) || '').trim();
      const defaultName = savedUser ? (sessionNumber ? savedUser + ' (' + sessionNumber + ')' : savedUser) : (sessionNumber || (currentLang === 'en' ? 'Sanad User' : 'مستخدم سند'));
      const rawSender = (((snd && snd.value) || defaultName).trim()) || (currentLang === 'en' ? 'Sanad User' : 'مستخدم سند');
      const wantAdminBadge = adminBadgeEnabled || rawSender === 'خاص' || SPECIAL_ADMIN_POOL.includes(rawSender);
      const sender = wantAdminBadge ? 'خاص' : rawSender;
      if (!text) return;
      inp.value = '';
      await fetch('/api/messages' + scopeSuffix, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sender, isPrivateAdmin: wantAdminBadge, text })
      });
      await loadMsgs();
    }

    async function undoMsg() {
      await fetch('/api/messages/undo' + scopeSuffix, { method: 'POST' });
      await loadMsgs();
    }

    async function clearMsgs() {
      await fetch('/api/messages' + scopeSuffix, { method: 'DELETE' });
      await loadMsgs();
    }

    function renderGroups() {
      const list = document.getElementById('groups-list');
      if (!list) return;
      list.innerHTML = '';
      GROUPS.forEach((g) => {
        const div = document.createElement('div');
        div.className = 'ch-card between';
        div.innerHTML = '<div><strong>' + esc(g.name) + '</strong><div class="muted">' + (currentLang === 'en' ? 'Members: ' : 'الأعضاء: ') + g.membersCount + '</div></div>';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-sm btn-sky';
        btn.textContent = currentLang === 'en' ? 'Message Group' : 'مراسلة المجموعة';
        btn.addEventListener('click', () => {
          switchCommPanel('messages');
          const inp = document.getElementById('msg-text-inp');
          if (inp) { inp.value = '[' + g.name + '] '; inp.focus(); }
        });
        div.appendChild(btn);
        list.appendChild(div);
      });
    }

    async function makeCall() {
      const t = document.getElementById('call-target-inp');
      const y = document.getElementById('call-type-inp');
      const st = document.getElementById('call-status-box');
      const target = (((t && t.value) || 'عقدة الصوت الذكي').trim()) || 'عقدة الصوت الذكي';
      const type = (y && y.value) || 'مكالمة صوتية بمعالجة ذكية (شبكة ضعيفة)';
      playGentleExchangeTone();
      const res = await fetch('/api/calls' + scopeSuffix, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target, type, status: 'متصل الآن · صوت منقّى' })
      });
      const data = await res.json();
      if (res.ok && st && data.call) {
        st.textContent = (currentLang === 'en' ? 'Connected: ' : 'متصل الآن: ') + data.call.target + ' (' + data.call.type + ')';
      }
      await loadCalls();
    }

    function hangupCall() {
      const st = document.getElementById('call-status-box');
      if (st) st.textContent = currentLang === 'en' ? 'Call ended.' : 'تم إنهاء الاتصال.';
    }

    async function loadCalls() {
      const list = document.getElementById('calls-list');
      if (!list) return;
      const res = await fetch('/api/calls' + scopeSuffix);
      const data = await res.json();
      const calls = data.calls || [];
      list.innerHTML = '';
      calls.slice(-8).reverse().forEach((c) => {
        const div = document.createElement('div');
        div.className = 'ch-card';
        div.innerHTML = '<div style="font-weight:700;color:#6ee7b7;">' + esc(c.target) + '</div><div class="muted">' + esc(c.type) + ' · ' + esc(c.status) + '</div>';
        list.appendChild(div);
      });
    }

    async function shareLink() {
      const url = window.location.origin + '/';
      const st = document.getElementById('share-result-msg');
      try {
        if (navigator.share) {
          await navigator.share({ title: document.title, url });
          if (st) st.textContent = currentLang === 'en' ? 'Link shared.' : 'تمت مشاركة رابط سند بنجاح.';
          return;
        }
      } catch (_) {}
      try {
        await navigator.clipboard.writeText(url);
        if (st) st.textContent = (currentLang === 'en' ? 'Copied: ' : 'تم نسخ الرابط لمشاركته: ') + url;
      } catch (_) {
        if (st) st.textContent = url;
      }
    }

    function renderLiveSubscribersFeed(cards) {
      const feed = document.getElementById('live-subscribers-feed');
      if (!feed) return;
      if (!cards || !cards.length) {
        feed.innerHTML = '<div class="muted">لا توجد بطاقات مشتركة حالياً.</div>';
        return;
      }
      feed.innerHTML = cards.slice().reverse().slice(0, 12).map((c) =>
        '<div class="ch-card between" style="padding:8px 10px;margin-bottom:6px;">' +
          '<div><strong>' + esc(c.holderName || '') + '</strong> · <span dir="ltr">' + esc(c.number || '') + '</span> <span class="badge">' + esc(c.simCode || '') + '</span></div>' +
          '<div class="muted" dir="ltr">' + esc(c.email || c.region || '') + '</div>' +
        '</div>'
      ).join('');
    }

    async function refreshLiveSubscribersScreen() {
      if (!IS_ADMIN_MODE || !IS_ADMIN_AUTHED) return;
      try {
        const res = await fetch('/api/admin/subscribers-stats');
        if (!res.ok) return;
        const data = await res.json();
        if (!data.ok) return;
        const curCount = Number(data.subscribersCount || 0);
        const diff = curCount - prevSubscribersCount;
        const countEl = document.getElementById('live-sub-count');
        const deltaEl = document.getElementById('live-sub-delta');
        const accEl = document.getElementById('live-sub-accounts');
        const visEl = document.getElementById('live-sub-visits');
        const emlEl = document.getElementById('live-sub-emails');

        if (countEl) countEl.textContent = String(curCount);
        if (deltaEl) {
          if (diff > 0) {
            deltaEl.style.color = '#6ee7b7';
            deltaEl.textContent = '▲ زيادة +' + diff + ' مشترك';
          } else if (diff < 0) {
            deltaEl.style.color = '#fca5a5';
            deltaEl.textContent = '▼ نقصان ' + diff + ' مشترك';
          } else {
            deltaEl.style.color = '#94a3b8';
            deltaEl.textContent = 'مستقر (بدون تغيير)';
          }
        }
        prevSubscribersCount = curCount;
        if (accEl) accEl.textContent = String(data.uniqueAccounts || 0);
        if (visEl) visEl.textContent = String(data.usersCount || 0);
        if (emlEl) emlEl.textContent = String(data.emailDispatchesCount || 0);
        renderLiveSubscribersFeed(data.cards || []);
      } catch (_) {}
    }

    function renderSubscribersAndReports() {
      const subBox = document.getElementById('subscribers-list-box');
      const repBox = document.getElementById('reports-history-box');
      if (subBox) {
        if (!ISSUED_CARDS.length) {
          subBox.innerHTML = '<div class="muted">لا توجد بطاقات مشتركة مسجلة بعد.</div>';
        } else {
          subBox.innerHTML = '<div style="font-weight:700;margin-bottom:6px;color:#6ee7b7;">سجل المشتركين / البطاقات الصادرة (' + ISSUED_CARDS.length + '):</div>' +
            ISSUED_CARDS.slice().reverse().slice(0, 10).map((c) =>
              '<div class="ch-card between" style="padding:8px 10px;margin-bottom:6px;">' +
                '<div><strong>' + esc(c.holderName || '') + '</strong> · <span dir="ltr">' + esc(c.number || '') + '</span> <span class="badge">' + esc(c.simCode || '') + '</span></div>' +
                '<div class="muted" dir="ltr">' + esc(c.email || c.region || '') + '</div>' +
              '</div>'
            ).join('');
        }
      }
      if (repBox && REPORTS_HISTORY.length) {
        repBox.innerHTML = '<div style="font-weight:700;margin-bottom:6px;color:#fde047;">سجل التقارير الدورية:</div>' +
          REPORTS_HISTORY.slice().reverse().slice(0, 5).map((r) =>
            '<div class="ch-card" style="padding:8px 10px;margin-bottom:6px;">' +
              '<div style="font-size:12px;font-weight:700;">المشتركون: ' + esc((r.summary && r.summary.totalSubscribersCards) || 0) + ' · إلى: <span dir="ltr">' + esc(r.recipient || '') + '</span></div>' +
              '<div class="muted" dir="ltr">' + esc(r.createdAt || '') + '</div>' +
            '</div>'
          ).join('');
      }
      renderLiveSubscribersFeed(ISSUED_CARDS);
    }

    async function sendReportNow() {
      const repInp = document.getElementById('adm-report-email');
      const targetEmail = (((repInp && repInp.value) || '')).trim();
      setAdminFeedback('جاري إعداد وإرسال تقرير المشتركين...');
      const res = await fetch('/api/admin/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_subscribers_report_now', targetEmail })
      });
      const data = await res.json();
      setAdminFeedback(data.message || 'تم إعداد التقرير.', !res.ok || !data.ok);
      if (data.ok) setTimeout(() => window.location.reload(), 250);
    }

    function renderStagedSectionsList() {
      const wrap = document.getElementById('staged-sections-list');
      if (!wrap) return;
      const keys = Object.keys(STAGED_SECTIONS || {});
      if (!keys.length) {
        wrap.innerHTML = '<div class="muted">لا توجد فقرات مرحّلة للتجريبي بانتظار قرارك حالياً.</div>';
        return;
      }
      wrap.innerHTML = '';
      keys.forEach((secKey) => {
        const item = STAGED_SECTIONS[secKey];
        const statusBadge = item.status === 'approved'
          ? '<span class="badge" style="background:rgba(45,212,191,0.2);color:#99f6e4;">معتمد للعملاء</span>'
          : item.status === 'rejected'
            ? '<span class="badge" style="background:rgba(239,68,68,0.22);color:#fca5a5;">مستبعد</span>'
            : '<span class="badge">في التجريبي · بانتظار قرارك</span>';

        const row = document.createElement('div');
        row.className = 'ch-card between';
        row.innerHTML =
          '<div><strong>' + esc(SECTION_LABELS[secKey] || secKey) + '</strong> ' + statusBadge +
          '<div class="muted" dir="ltr">أُضيف للتجريبي: ' + esc(item.stagedAt || '') + '</div></div>';

        const btns = document.createElement('div');
        btns.className = 'row';

        const bApprove = document.createElement('button');
        bApprove.type = 'button';
        bApprove.className = 'btn btn-sm';
        bApprove.textContent = 'أعجبني · اعتماد للعملاء';
        bApprove.addEventListener('click', () => decideStagedSection(secKey, 'approved'));

        const bReject = document.createElement('button');
        bReject.type = 'button';
        bReject.className = 'btn btn-sm btn-red';
        bReject.textContent = 'لم يعجبني · استبعاد';
        bReject.addEventListener('click', () => decideStagedSection(secKey, 'rejected'));

        const bRevert = document.createElement('button');
        bRevert.type = 'button';
        bRevert.className = 'btn btn-sm btn-ghost';
        bRevert.textContent = 'إرجاع من السيرفر';
        bRevert.addEventListener('click', () => decideStagedSection(secKey, 'revert_live'));

        btns.appendChild(bApprove);
        btns.appendChild(bReject);
        btns.appendChild(bRevert);
        row.appendChild(btns);
        wrap.appendChild(row);
      });
    }

    async function decideStagedSection(sectionKey, decision) {
      setAdminFeedback('جاري تنفيذ القرار للفقرة...');
      const res = await fetch('/api/admin/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'decide_section', sectionKey, decision })
      });
      const data = await res.json();
      setAdminFeedback(data.message || 'تم التحديث.', !res.ok || !data.ok);
      if (data.ok) setTimeout(() => window.location.reload(), 180);
    }

    function renderSnapshotsList() {
      const wrap = document.getElementById('snapshots-list');
      if (!wrap) return;
      if (!SNAPSHOTS.length) {
        wrap.innerHTML = '<div class="muted">لا توجد لقطات محفوظة بعد.</div>';
        return;
      }
      wrap.innerHTML = '';
      SNAPSHOTS.slice().reverse().forEach((snap) => {
        const row = document.createElement('div');
        row.className = 'ch-card between';
        row.innerHTML =
          '<div><strong>' + esc(snap.label) + '</strong><div class="muted" dir="ltr">' + esc(snap.createdAt) + '</div></div>';
        const btns = document.createElement('div');
        btns.className = 'row';
        const b1 = document.createElement('button');
        b1.type = 'button';
        b1.className = 'btn btn-sm btn-sky';
        b1.textContent = 'استرجاع للتجريبي';
        b1.addEventListener('click', () => restoreSnapshot(snap.id, 'sandbox'));
        const b2 = document.createElement('button');
        b2.type = 'button';
        b2.className = 'btn btn-sm btn-amber';
        b2.textContent = 'استرجاع وترحيل للعملاء';
        b2.addEventListener('click', () => restoreSnapshot(snap.id, 'both'));
        btns.appendChild(b1);
        btns.appendChild(b2);
        row.appendChild(btns);
        wrap.appendChild(row);
      });
    }

    async function restoreSnapshot(snapshotId, targetMode) {
      setAdminFeedback('جاري الاسترجاع من السيرفر...');
      const res = await fetch('/api/admin/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore_snapshot', snapshotId, targetMode })
      });
      const data = await res.json();
      setAdminFeedback(data.message || 'تم الاسترجاع.', !res.ok || !data.ok);
      if (data.ok) setTimeout(() => window.location.reload(), 180);
    }

    async function rollbackLatestSnapshot() {
      if (!SNAPSHOTS.length) return;
      const latest = SNAPSHOTS[SNAPSHOTS.length - 1];
      await restoreSnapshot(latest.id, 'both');
    }

    function collectSectionPayload(sectionKey) {
      if (sectionKey === 'identity') {
        return {
          section: 'identity',
          appName: document.getElementById('adm-appName').value,
          serverReleaseNote: document.getElementById('adm-serverReleaseNote').value,
          subscriptionGuideText: document.getElementById('adm-subscriptionGuideText').value,
          adminNotice: document.getElementById('adm-adminNotice').value
        };
      }
      if (sectionKey === 'radio') {
        const parsedCh = JSON.parse(document.getElementById('adm-channels').value);
        return {
          section: 'radio',
          radioTitle: document.getElementById('adm-radioTitle').value,
          radioTicker: document.getElementById('adm-radioTicker').value,
          channels: parsedCh
        };
      }
      return {
        section: 'cards_ivr',
        basePriceUsd: Number(document.getElementById('adm-basePriceUsd').value || 1),
        maxNumbersPerUser: Number(document.getElementById('adm-maxNumbersPerUser').value || 10),
        ivrAudioUrl: document.getElementById('adm-ivrAudioUrl').value
      };
    }

    async function stageSection(sectionKey) {
      setAdminFeedback('جاري ترحيل الفقرة إلى النسخة التجريبية...');
      try {
        const payload = collectSectionPayload(sectionKey);
        const res = await fetch('/api/admin/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setAdminFeedback(data.error || 'فشل ترحيل الفقرة.', true);
          return;
        }
        setAdminFeedback('تم ترحيل الفقرة إلى النسخة التجريبية.');
        setTimeout(() => window.location.reload(), 180);
      } catch (_) {
        setAdminFeedback('تحقق من صيغة JSON في القنوات قبل الترحيل.', true);
      }
    }

    async function stageAllToSandbox() {
      setAdminFeedback('جاري ترحيل جميع الفقرات إلى النسخة التجريبية...');
      try {
        const p1 = collectSectionPayload('identity');
        const p2 = collectSectionPayload('radio');
        const p3 = collectSectionPayload('cards_ivr');
        const merged = Object.assign({ section: 'all' }, p1, p2, p3);
        const res = await fetch('/api/admin/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(merged)
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setAdminFeedback(data.error || 'فشل الترحيل إلى النسخة التجريبية.', true);
          return;
        }
        setAdminFeedback('تم ترحيل جميع الفقرات إلى النسخة التجريبية.');
        setTimeout(() => window.location.reload(), 180);
      } catch (_) {
        setAdminFeedback('تحقق من صيغة JSON في القنوات قبل الترحيل.', true);
      }
    }

    async function publishApprovedToClients() {
      setAdminFeedback('جاري اعتماد وترحيل العناصر للعملاء...');
      const res = await fetch('/api/admin/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'publish_sandbox_to_live' })
      });
      const data = await res.json();
      setAdminFeedback(data.message || 'تم الترحيل للعملاء.', !res.ok || !data.ok);
      if (data.ok) setTimeout(() => window.location.reload(), 180);
    }

    async function syncFromClients() {
      setAdminFeedback('جاري مزامنة النسخة التجريبية من العملاء...');
      const res = await fetch('/api/admin/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync_sandbox_from_live' })
      });
      const data = await res.json();
      setAdminFeedback(data.message || 'تمت المزامنة.', !res.ok || !data.ok);
      if (data.ok) setTimeout(() => window.location.reload(), 180);
    }

    async function execAdminOp(action) {
      setAdminFeedback('جاري تنفيذ العملية...');
      const res = await fetch('/api/admin/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action })
      });
      const data = await res.json();
      setAdminFeedback(data.message || 'تم.', !res.ok || !data.ok);
      if (data.ok) setTimeout(() => window.location.reload(), 180);
    }

    async function doAdminLogout() {
      await fetch('/api/admin/logout', { method: 'POST' });
      window.location.reload();
    }

    function bindAllEvents() {
      document.querySelectorAll('[data-tab]').forEach((btn) => {
        btn.addEventListener('click', () => openTab(btn.getAttribute('data-tab')));
      });

      document.querySelectorAll('[data-subpanel]').forEach((btn) => {
        btn.addEventListener('click', () => switchCommPanel(btn.getAttribute('data-subpanel')));
      });

      document.querySelectorAll('[data-tier]').forEach((btn) => {
        btn.addEventListener('click', () => issueTierCard(btn.getAttribute('data-tier')));
      });

      document.querySelectorAll('[data-stage]').forEach((btn) => {
        btn.addEventListener('click', () => stageSection(btn.getAttribute('data-stage')));
      });

      document.querySelectorAll('[data-admin-op]').forEach((btn) => {
        btn.addEventListener('click', () => execAdminOp(btn.getAttribute('data-admin-op')));
      });

      const actionMap = {
        toggleLanguage,
        scanCardOrImage,
        recoverMyCard,
        clearLocalSession,
        issueUnifiedCard: () => issueUnifiedCard('essential'),
        sendUnifiedEmailCopy,
        activateUnifiedService,
        toggleCardDrawer,
        reopenOnboardingDrawer,
        playRealIvrGreeting,
        stopRealIvrGreeting,
        toggleReadingGuide,
        toggleAdminMessageBadge,
        sendMsg,
        undoMsg,
        clearMsgs,
        makeCall,
        hangupCall,
        playCh0: () => playRadioAt(0),
        nextRadioChannel,
        stopRadioChannel,
        askAi,
        loadMarketData,
        loadWeatherData,
        loadPrayersData,
        shareLink,
        copyStoredCard,
        printPage: () => window.print(),
        sendReportNow,
        refreshLiveSubscribersScreen,
        stageAllToSandbox,
        publishApprovedToClients,
        syncFromClients,
        rollbackLatestSnapshot,
        doAdminLogout
      };

      document.querySelectorAll('[data-action]').forEach((btn) => {
        const fnName = btn.getAttribute('data-action');
        if (actionMap[fnName]) {
          btn.addEventListener('click', actionMap[fnName]);
        }
      });

      ['onb-name', 'onb-email', 'onb-code'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) {
          el.addEventListener('input', refreshActivateButtonState);
        }
      });

      const scanFileInp = document.getElementById('scan-image-file');
      if (scanFileInp) {
        scanFileInp.addEventListener('change', async (ev) => {
          const f = ev.target && ev.target.files && ev.target.files[0];
          if (!f) return;
          if (typeof window.BarcodeDetector === 'function' && typeof createImageBitmap === 'function') {
            try {
              const bmp = await createImageBitmap(f);
              const detector = new window.BarcodeDetector({ formats: ['qr_code', 'code_128', 'data_matrix'] });
              const res = await detector.detect(bmp);
              if (res && res.length && res[0].rawValue) {
                applyScannedCodePayload(res[0].rawValue);
                return;
              }
            } catch (_) {}
          }
          const manual = window.prompt(currentLang === 'en' ? 'Enter 8-digit code:' : 'أدخل كود التفعيل (8 أرقام) أو الصق نص البطاقة:');
          if (manual) applyScannedCodePayload(manual);
        });
      }

      const msgInp = document.getElementById('msg-text-inp');
      if (msgInp) {
        msgInp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMsg();
          }
        });
      }

      const aiInp = document.getElementById('ai-input');
      if (aiInp) {
        aiInp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') askAi();
        });
      }

      const codeInp = document.getElementById('onb-code');
      if (codeInp) {
        codeInp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') activateUnifiedService();
        });
      }
    }

    document.addEventListener('DOMContentLoaded', () => {
      applyLanguage(currentLang);
      setIdleCountdownDisplay();
      bindAllEvents();
      renderRadioList();
      renderSubscribersAndReports();
      renderStagedSectionsList();
      renderSnapshotsList();
      updatePlatformAccessState();
      if (IS_ADMIN_MODE && IS_ADMIN_AUTHED) {
        refreshLiveSubscribersScreen();
        setInterval(refreshLiveSubscribersScreen, 5000);
      }
    });
  </script>
</body>
</html>`;
}

function applySectionToModel(targetModel, secKey, dataObj) {
  if (secKey === 'identity') {
    if (typeof dataObj.appName === 'string' && dataObj.appName.trim()) targetModel.appName = dataObj.appName.trim();
    if (typeof dataObj.serverReleaseNote === 'string') targetModel.serverReleaseNote = dataObj.serverReleaseNote.trim();
    if (typeof dataObj.subscriptionGuideText === 'string' && dataObj.subscriptionGuideText.trim()) {
      targetModel.subscriptionGuideText = dataObj.subscriptionGuideText.trim();
    }
    if (typeof dataObj.adminNotice === 'string') targetModel.adminNotice = dataObj.adminNotice.trim();
  } else if (secKey === 'radio') {
    if (typeof dataObj.radioTitle === 'string' && dataObj.radioTitle.trim()) targetModel.radioTitle = dataObj.radioTitle.trim();
    if (typeof dataObj.radioTicker === 'string' && dataObj.radioTicker.trim()) targetModel.radioTicker = dataObj.radioTicker.trim();
    if (Array.isArray(dataObj.channels) && dataObj.channels.length > 0) {
      const valid = dataObj.channels.filter(
        (c) => c && typeof c.name === 'string' && typeof c.url === 'string' && c.name.trim() && c.url.trim()
      );
      if (valid.length > 0) {
        targetModel.channels = valid.map((c) => ({
          code: String(c.code || 'CH').trim(),
          freq: String(c.freq || 'مباشر').trim(),
          name: c.name.trim(),
          url: c.url.trim()
        }));
      }
    }
  } else if (secKey === 'cards_ivr') {
    if (dataObj.basePriceUsd !== undefined && Number(dataObj.basePriceUsd) > 0) {
      targetModel.basePriceUsd = Number(dataObj.basePriceUsd);
    }
    if (dataObj.maxNumbersPerUser !== undefined && Number(dataObj.maxNumbersPerUser) >= 1) {
      targetModel.maxNumbersPerUser = Math.min(20, Math.floor(Number(dataObj.maxNumbersPerUser)));
    }
    if (typeof dataObj.ivrAudioUrl === 'string') {
      targetModel.ivrAudioUrl = dataObj.ivrAudioUrl.trim();
    }
  }
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,X-Admin-Key'
    });
    return res.end();
  }

  if (req.method === 'GET' && (pathname === '/health' || pathname === '/healthz' || pathname === '/api/health')) {
    return sendJson(res, 200, { ok: true, status: 'healthy', time: new Date().toISOString() });
  }

  if (req.method === 'GET' && pathname === '/api/ivr/audio') {
    if (store.live.ivrAudioUrl) {
      res.writeHead(302, { Location: store.live.ivrAudioUrl });
      return res.end();
    }
    return sendJson(res, 200, { ok: true, mode: 'exchange_chime' });
  }

  if (req.method === 'GET' && pathname === '/manifest.json') {
    return sendJson(res, 200, {
      name: store.live.appName,
      short_name: 'سند',
      start_url: '/',
      display: 'standalone',
      background_color: '#060f1c',
      theme_color: '#0d1b30'
    });
  }

  if (req.method === 'GET' && pathname === '/favicon.ico') {
    res.writeHead(204);
    return res.end();
  }

  if (req.method === 'GET' && pathname === '/api/admin/subscribers-stats') {
    if (!isAdminAuth(req, parsedUrl)) {
      return sendJson(res, 403, { ok: false, error: 'غير مصرح' });
    }
    const cards = getAllIssuedCards();
    return sendJson(res, 200, {
      ok: true,
      subscribersCount: cards.length,
      uniqueAccounts: Object.keys(store.cardsRegistry || {}).length,
      usersCount: store.usersCount,
      emailDispatchesCount: (store.emailDispatches || []).length,
      cards: cards.slice(-50),
      updatedAt: new Date().toISOString()
    });
  }

  if (
    req.method === 'GET' &&
    (pathname === '/admin' || pathname === '/admin/login' || pathname === '/admin/dashboard' || pathname === '/owner' || pathname === '/dashboard')
  ) {
    const qKey = parsedUrl.searchParams.get('key') || parsedUrl.searchParams.get('passcode');
    if (safeEqual(qKey, ADMIN_PASSCODE)) {
      const token = crypto.randomBytes(24).toString('hex');
      adminSessions.add(token);
      logAudit('admin_login_key', 'دخول إداري');
      markDirty(false);
      return sendHtml(res, 200, renderPlatformView({
        model: store.sandbox,
        isSandboxView: true,
        isAdminMode: true,
        authed: true
      }), {
        'Set-Cookie': `sanad_admin=${token}; Path=/; HttpOnly; SameSite=Lax`
      });
    }
    const authed = isAdminAuth(req, parsedUrl);
    return sendHtml(res, 200, renderPlatformView({
      model: store.sandbox,
      isSandboxView: true,
      isAdminMode: true,
      authed
    }));
  }

  if (req.method === 'POST' && pathname === '/api/admin/login') {
    const body = await readJsonBody(req);
    const pass = String(body.passcode || body.key || '').trim();
    if (safeEqual(pass, ADMIN_PASSCODE)) {
      const token = crypto.randomBytes(24).toString('hex');
      adminSessions.add(token);
      logAudit('admin_login', 'دخول ناجح للإدارة');
      markDirty(false);
      return sendJson(res, 200, { ok: true }, {
        'Set-Cookie': `sanad_admin=${token}; Path=/; HttpOnly; SameSite=Lax`
      });
    }
    return sendJson(res, 401, { ok: false, error: 'كلمة سر الإدارة غير صحيحة' });
  }

  if (req.method === 'POST' && pathname === '/api/admin/logout') {
    const cookies = parseCookies(req);
    if (cookies.sanad_admin) adminSessions.delete(cookies.sanad_admin);
    return sendJson(res, 200, { ok: true }, {
      'Set-Cookie': 'sanad_admin=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax'
    });
  }

  if (req.method === 'POST' && pathname === '/api/admin/settings') {
    if (!isAdminAuth(req, parsedUrl)) {
      return sendJson(res, 403, { ok: false, error: 'غير مصرح' });
    }
    const body = await readJsonBody(req);
    const s = store.sandbox;
    const secMode = String(body.section || 'all').trim();
    const targetSections = secMode === 'all' ? ['identity', 'radio', 'cards_ivr'] : [secMode];

    targetSections.forEach((secKey) => {
      applySectionToModel(s, secKey, body);
      const snapshotSlice = {};
      if (secKey === 'identity') {
        snapshotSlice.appName = s.appName;
        snapshotSlice.serverReleaseNote = s.serverReleaseNote;
        snapshotSlice.subscriptionGuideText = s.subscriptionGuideText;
        snapshotSlice.adminNotice = s.adminNotice;
      } else if (secKey === 'radio') {
        snapshotSlice.radioTitle = s.radioTitle;
        snapshotSlice.radioTicker = s.radioTicker;
        snapshotSlice.channels = cloneData(s.channels);
      } else if (secKey === 'cards_ivr') {
        snapshotSlice.basePriceUsd = s.basePriceUsd;
        snapshotSlice.maxNumbersPerUser = s.maxNumbersPerUser;
        snapshotSlice.ivrAudioUrl = s.ivrAudioUrl;
      }
      store.stagedSections[secKey] = {
        status: 'staged',
        stagedAt: new Date().toISOString(),
        data: snapshotSlice
      };
    });

    store.lastSandboxStagedAt = new Date().toISOString();
    logAudit('sandbox_staged', `ترحيل (${secMode}) إلى النسخة التجريبية للمعاينة`);
    markDirty(true);
    return sendJson(res, 200, { ok: true, stagedAt: store.lastSandboxStagedAt });
  }

  if (req.method === 'POST' && pathname === '/api/admin/action') {
    if (!isAdminAuth(req, parsedUrl)) {
      return sendJson(res, 403, { ok: false, error: 'غير مصرح' });
    }
    const body = await readJsonBody(req);
    const action = String(body.action || '').trim();
    const s = store.sandbox;

    if (action === 'send_subscribers_report_now') {
      const rep = await runDailySubscribersReport({
        targetEmail: String(body.targetEmail || '').trim(),
        trigger: 'manual_admin'
      });
      return sendJson(res, 200, {
        ok: true,
        report: rep,
        message: `تم إنشاء التقرير (المشتركون: ${rep.summary.totalSubscribersCards}) إلى ${rep.recipient}${rep.smtpDelivered ? ' وتم إرساله عبر SMTP.' : ' (مسجل على السيرفر؛ أضف SMTP_HOST/SMTP_USER/SMTP_PASS لإرسال البريد الخارجي).'}`
      });
    }

    if (action === 'decide_section') {
      const secKey = String(body.sectionKey || '').trim();
      const decision = String(body.decision || '').trim();
      const staged = store.stagedSections[secKey];
      if (!staged) {
        return sendJson(res, 404, { ok: false, message: 'الفقرة غير موجودة في قائمة التجريبي.' });
      }
      if (decision === 'approved') {
        staged.status = 'approved';
        markDirty(true);
        return sendJson(res, 200, { ok: true, message: 'تم اعتماد الفقرة للترحيل إلى العملاء.' });
      }
      if (decision === 'rejected') {
        staged.status = 'rejected';
        markDirty(true);
        return sendJson(res, 200, { ok: true, message: 'تم استبعاد الفقرة ولن تُرحّل إلى العملاء.' });
      }
      if (decision === 'revert_live') {
        applySectionToModel(s, secKey, store.live);
        delete store.stagedSections[secKey];
        markDirty(true);
        return sendJson(res, 200, { ok: true, message: 'تم إرجاع الفقرة إلى القيمة المعتمدة من السيرفر.' });
      }
      return sendJson(res, 400, { ok: false, message: 'قرار غير معروف.' });
    }

    if (action === 'publish_sandbox_to_live') {
      pushSnapshot('لقطة تلقائية قبل الترحيل للعملاء', store.live);
      const keys = Object.keys(store.stagedSections || {});
      const approvedKeys = keys.filter((k) => store.stagedSections[k] && store.stagedSections[k].status === 'approved');
      const hasAnyDecision = keys.some((k) => store.stagedSections[k] && (store.stagedSections[k].status === 'approved' || store.stagedSections[k].status === 'rejected'));

      if (hasAnyDecision) {
        approvedKeys.forEach((k) => {
          applySectionToModel(store.live, k, store.stagedSections[k].data);
          delete store.stagedSections[k];
        });
        keys.forEach((k) => {
          if (store.stagedSections[k] && store.stagedSections[k].status === 'rejected') {
            applySectionToModel(s, k, store.live);
            delete store.stagedSections[k];
          }
        });
        store.lastPublishedAt = new Date().toISOString();
        logAudit('publish_approved', `ترحيل الفقرات المعتمدة (${approvedKeys.join(', ') || 'لا يوجد'}) للعملاء`);
        markDirty(true);
        return sendJson(res, 200, { ok: true, message: 'تم ترحيل الفقرات المعتمدة للعملاء وحفظ لقطة استرجاع.' });
      }

      store.live = cloneData(s);
      store.stagedSections = {};
      store.lastPublishedAt = new Date().toISOString();
      logAudit('publish_sandbox_to_live', 'ترحيل النسخة التجريبية للعملاء وحفظ لقطة استرجاع');
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم الترحيل للعملاء وحفظ لقطة استرجاع تلقائية.' });
    }

    if (action === 'sync_sandbox_from_live') {
      store.sandbox = cloneData(store.live);
      store.stagedSections = {};
      logAudit('sync_sandbox_from_live', 'مزامنة النسخة التجريبية من العملاء');
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تمت مزامنة النسخة التجريبية من نسخة العملاء.' });
    }

    if (action === 'restore_snapshot') {
      const snapId = String(body.snapshotId || '').trim();
      const targetMode = String(body.targetMode || 'sandbox').trim();
      const found = store.snapshots.find((sp) => sp.id === snapId);
      if (!found) {
        return sendJson(res, 404, { ok: false, message: 'اللقطة غير موجودة.' });
      }
      store.sandbox = cloneData(found.data);
      store.stagedSections = {};
      if (targetMode === 'both') {
        pushSnapshot('لقطة قبل الاسترجاع على العملاء', store.live);
        store.live = cloneData(found.data);
        store.lastPublishedAt = new Date().toISOString();
      }
      logAudit('restore_snapshot', `استرجاع اللقطة ${found.id} (${targetMode})`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم استرجاع اللقطة بنجاح.' });
    }

    if (action === 'toggle_require_code') {
      s.requireCodeForMessaging = !s.requireCodeForMessaging;
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: s.requireCodeForMessaging ? 'تم تفعيل اشتراط الكود للعملاء.' : 'تم إلغاء اشتراط الكود مؤقتاً.' });
    }
    if (action === 'toggle_chat_lock') {
      s.chatLocked = !s.chatLocked;
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: s.chatLocked ? 'تم قفل الرسائل في النسخة التجريبية.' : 'تم فتح الرسائل في النسخة التجريبية.' });
    }
    if (action === 'toggle_calls_lock') {
      s.callsLocked = !s.callsLocked;
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: s.callsLocked ? 'تم قفل المكالمات في النسخة التجريبية.' : 'تم فتح المكالمات في النسخة التجريبية.' });
    }
    if (action === 'toggle_maintenance') {
      s.maintenanceMode = !s.maintenanceMode;
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: s.maintenanceMode ? 'تم تفعيل الصيانة في النسخة التجريبية.' : 'تم إنهاء الصيانة في النسخة التجريبية.' });
    }

    return sendJson(res, 400, { ok: false, message: 'إجراء غير معروف' });
  }

  if (req.method === 'GET' && pathname === '/api/market/quotes') {
    let usdSar = '3.7500';
    let usdAed = '3.6725';
    let eurUsd = '1.0850';
    try {
      const fx = await fetchJsonRemote('https://open.er-api.com/v6/latest/USD');
      if (fx && fx.rates) {
        if (fx.rates.SAR) usdSar = Number(fx.rates.SAR).toFixed(4);
        if (fx.rates.AED) usdAed = Number(fx.rates.AED).toFixed(4);
        if (fx.rates.EUR) eurUsd = (1 / Number(fx.rates.EUR)).toFixed(4);
      }
    } catch (_) {}

    return sendJson(res, 200, {
      ok: true,
      status: 'بيانات البورصة العالمية كاملة.',
      items: [
        { name: 'النفط الخام (برنت)', nameEn: 'Brent Crude Oil', price: '$74.20', change: '+0.65%' },
        { name: 'الذهب (XAU)', nameEn: 'Gold (XAU)', price: '$2,685.00', change: '+0.42%' },
        { name: 'الفضة (XAG)', nameEn: 'Silver (XAG)', price: '$31.15', change: '+0.85%' },
        { name: 'الدقيق / القمح', nameEn: 'Wheat / Flour', price: '$562.00', change: '-0.20%' },
        { name: 'السكر الخام', nameEn: 'Raw Sugar', price: '21.40¢', change: '+0.31%' },
        { name: 'الأسمدة (اليوريا)', nameEn: 'Urea Fertilizer', price: '$348.00', change: '+0.15%' },
        { name: 'USD / SAR', nameEn: 'USD / SAR', price: usdSar, change: 'LIVE' },
        { name: 'USD / AED', nameEn: 'USD / AED', price: usdAed, change: 'LIVE' },
        { name: 'EUR / USD', nameEn: 'EUR / USD', price: eurUsd, change: 'LIVE' }
      ]
    });
  }

  if (req.method === 'GET' && pathname === '/api/weather') {
    try {
      const w = await fetchJsonRemote('https://api.open-meteo.com/v1/forecast?latitude=15.3694&longitude=44.1910&current_weather=true');
      const cw = w && w.current_weather;
      if (cw) {
        return sendJson(res, 200, {
          ok: true,
          status: 'بيانات الطقس محدّثة.',
          cards: [
            { label: 'درجة الحرارة', labelEn: 'Temperature', value: `${cw.temperature}°C` },
            { label: 'سرعة الرياح', labelEn: 'Wind Speed', value: `${cw.windspeed} km/h` },
            { label: 'اتجاه الرياح', labelEn: 'Wind Direction', value: `${cw.winddirection}°` },
            { label: 'الحالة البحرية', labelEn: 'Marine State', value: 'Light · 0.8 m' }
          ]
        });
      }
    } catch (_) {}
    return sendJson(res, 200, {
      ok: true,
      status: 'بيانات الطقس المرجعية.',
      cards: [
        { label: 'درجة الحرارة', labelEn: 'Temperature', value: '24°C' },
        { label: 'سرعة الرياح', labelEn: 'Wind Speed', value: '12 km/h' },
        { label: 'اتجاه الرياح', labelEn: 'Wind Direction', value: '140°' },
        { label: 'الحالة البحرية', labelEn: 'Marine State', value: 'Light · 0.8 m' }
      ]
    });
  }

  if (req.method === 'GET' && pathname === '/api/prayers') {
    try {
      const data = await fetchJsonRemote('https://api.aladhan.com/v1/timings?latitude=15.3694&longitude=44.1910&method=4');
      const t = data && data.data && data.data.timings;
      if (t) {
        return sendJson(res, 200, {
          ok: true,
          status: 'مواقيت الصلاة محدّثة.',
          times: [
            { label: 'الفجر', labelEn: 'Fajr', time: t.Fajr },
            { label: 'الشروق', labelEn: 'Sunrise', time: t.Sunrise },
            { label: 'الظهر', labelEn: 'Dhuhr', time: t.Dhuhr },
            { label: 'العصر', labelEn: 'Asr', time: t.Asr },
            { label: 'المغرب', labelEn: 'Maghrib', time: t.Maghrib },
            { label: 'العشاء', labelEn: 'Isha', time: t.Isha }
          ]
        });
      }
    } catch (_) {}
    return sendJson(res, 200, {
      ok: true,
      status: 'مواقيت الصلاة المرجعية.',
      times: [
        { label: 'الفجر', labelEn: 'Fajr', time: '05:05' },
        { label: 'الشروق', labelEn: 'Sunrise', time: '06:24' },
        { label: 'الظهر', labelEn: 'Dhuhr', time: '12:02' },
        { label: 'العصر', labelEn: 'Asr', time: '15:18' },
        { label: 'المغرب', labelEn: 'Maghrib', time: '17:40' },
        { label: 'العشاء', labelEn: 'Isha', time: '19:10' }
      ]
    });
  }

  if (req.method === 'POST' && pathname === '/api/ai/ask') {
    const body = await readJsonBody(req);
    return sendJson(res, 200, { ok: true, answer: buildAiAnswer(body.question, body.lang) });
  }

  if (req.method === 'POST' && pathname === '/api/cards/email-copy') {
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim().slice(0, 120);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return sendJson(res, 400, { ok: false, message: 'البريد الإلكتروني غير صالح.' });
    }
    const num = String(body.number || '').trim();
    const code = String(body.activationCode || '').trim();
    const refId = String(body.refId || '').trim();
    const simCode = String(body.simCode || 'SIM-ESS').trim();

    const smtpResult = await sendRealSmtpEmail({
      to: email,
      subject: `نسخة التفعيل والبطاقة -- سند (${num || '88XXXXXX'})`,
      textBody: [
        'سند للتقنية والاتصالات والأنظمة الذكية',
        `رقم الشريحة: ${num || 'غير محدد'}`,
        `كود التفعيل (صالح لـ 5 دقائق من الإصدار): ${code || 'غير محدد'}`,
        `فئة الشريحة: ${simCode}`,
        `رقم المرجع: ${refId || 'غير محدد'}`
      ].join('\n')
    });

    const dispatchRecord = {
      id: createId('eml'),
      email,
      number: num,
      activationCode: code,
      refId,
      simCode,
      smtpDelivered: smtpResult.sent,
      smtpStatus: smtpResult.reason,
      createdAt: new Date().toISOString()
    };
    store.emailDispatches.push(dispatchRecord);
    if (store.emailDispatches.length > 200) store.emailDispatches = store.emailDispatches.slice(-200);
    logAudit('central_email_copy', `نسخة إلى ${email} (${smtpResult.sent ? 'تم الإرسال عبر SMTP' : 'مسجلة'})`);
    markDirty(true);

    if (smtpResult.sent) {
      return sendJson(res, 200, {
        ok: true,
        delivered: true,
        dispatchId: dispatchRecord.id,
        message: `تم إرسال نسخة الكود والبطاقة فعلياً إلى البريد الإلكتروني: ${email}`
      });
    }

    return sendJson(res, 200, {
      ok: true,
      delivered: false,
      dispatchId: dispatchRecord.id,
      message: `تم تسجيل النسخة للبريد ${email} على السيرفر، ولإرسال بريد خارجي فعلي أضف (SMTP_HOST / SMTP_USER / SMTP_PASS) في متغيرات السيرفر.`
    });
  }

  if (req.method === 'POST' && pathname === '/api/cards/issue') {
    const body = await readJsonBody(req);
    const holderName = String(body.name || 'مستخدم سند').trim().slice(0, 80) || 'مستخدم سند';
    const phone = String(body.phone || 'optional-phone').trim().slice(0, 40) || 'optional-phone';
    const email = String(body.email || '').trim().slice(0, 120);
    const region = String(body.region || 'GLOBAL').trim().toUpperCase().slice(0, 12) || 'GLOBAL';
    const tierSpec = getTierSpec(body.tier);
    const maxCap = Number(store.live.maxNumbersPerUser || 10);
    const existingList = Array.isArray(store.cardsRegistry[phone]) ? store.cardsRegistry[phone] : [];

    if (existingList.length >= maxCap) {
      return sendJson(res, 409, {
        ok: false,
        error: `تم بلوغ الحد الأقصى المسموح وهو ${maxCap} بطاقات/أرقام لهذا الحساب.`
      });
    }

    const baseUsd = Number(store.live.basePriceUsd || 1);
    const priceUsd = Number((baseUsd * tierSpec.multiplier).toFixed(2));
    const generated = generateCardNumberAndCode(`${phone}:${holderName}`, tierSpec.tier);
    const pricingNoteAr = `السعر المرجعي: $${priceUsd}`;

    const nowMs = Date.now();
    const card = {
      refId: generated.refId,
      holderName,
      phone,
      email,
      region,
      tier: tierSpec.tier,
      simCode: tierSpec.simCode,
      tierNameAr: tierSpec.nameAr,
      tierNameEn: tierSpec.nameEn,
      number: generated.number,
      activationCode: generated.activationCode,
      priceUsd,
      pricingNoteAr,
      issuedAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + CODE_TTL_MS).toISOString()
    };

    existingList.push(card);
    store.cardsRegistry[phone] = existingList;
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      store.emailDispatches.push({
        id: createId('eml'),
        email,
        number: card.number,
        activationCode: card.activationCode,
        refId: card.refId,
        simCode: card.simCode,
        createdAt: new Date().toISOString()
      });
    }
    logAudit('card_issued', `إصدار شريحة ${card.refId} برقم ${card.number} (${tierSpec.simCode})`);
    markDirty(true);

    return sendJson(res, 200, {
      ok: true,
      card,
      ttlSeconds: 300,
      totalCards: existingList.length,
      maxCards: maxCap
    });
  }

  if (req.method === 'GET' && pathname === '/api/cards/lookup') {
    const phoneQuery = String(parsedUrl.searchParams.get('phone') || '').trim();
    const q = String(parsedUrl.searchParams.get('q') || '').trim().toUpperCase();

    if (phoneQuery && Array.isArray(store.cardsRegistry[phoneQuery]) && store.cardsRegistry[phoneQuery].length) {
      const list = store.cardsRegistry[phoneQuery];
      const matched = q ? (list.find((c) => c.refId === q || c.activationCode === q || c.number === q) || list[list.length - 1]) : list[list.length - 1];
      return sendJson(res, 200, { ok: true, card: matched });
    }

    if (q) {
      for (const list of Object.values(store.cardsRegistry || {})) {
        if (Array.isArray(list)) {
          const found = list.find((c) => c.refId === q || c.activationCode === q || c.number === q);
          if (found) return sendJson(res, 200, { ok: true, card: found });
        }
      }
    }

    return sendJson(res, 404, { ok: false, error: 'لم يتم العثور على بطاقة مطابقة.' });
  }

  const getScopedModel = (reqUrl) => {
    if (reqUrl.searchParams.get('scope') === 'sandbox' && isAdminAuth(req, reqUrl)) {
      return store.sandbox;
    }
    return store.live;
  };

  if (req.method === 'GET' && pathname === '/api/messages') {
    const target = getScopedModel(parsedUrl);
    const sanitized = target.messages.slice(-60).map((m) => {
      const isPriv = Boolean(m.isPrivateAdmin || isSpecialAdminNumber(m.sender));
      return {
        id: m.id,
        sender: isPriv ? 'خاص' : m.sender,
        isPrivateAdmin: isPriv,
        text: m.text,
        status: m.status,
        ts: m.ts
      };
    });
    return sendJson(res, 200, { ok: true, locked: target.chatLocked, messages: sanitized });
  }

  if (req.method === 'POST' && pathname === '/api/messages') {
    const target = getScopedModel(parsedUrl);
    if (target.chatLocked) return sendJson(res, 423, { ok: false, error: 'الرسائل مقفلة' });
    const body = await readJsonBody(req);
    const text = String(body.text || '').trim();
    const rawSender = String(body.sender || 'مستخدم سند').trim().slice(0, 40) || 'مستخدم سند';
    const isPriv = Boolean(body.isPrivateAdmin) || isSpecialAdminNumber(rawSender);
    const sender = isPriv ? 'خاص' : rawSender;
    if (!text) return sendJson(res, 400, { ok: false, error: 'الرسالة فارغة' });
    const msg = {
      id: createId('msg'),
      sender,
      isPrivateAdmin: isPriv,
      text: text.slice(0, 1000),
      status: 'delivered',
      ts: new Date().toISOString()
    };
    target.messages.push(msg);
    if (target.messages.length > 120) target.messages = target.messages.slice(-120);
    markDirty(true);
    return sendJson(res, 200, { ok: true, message: msg });
  }

  if (req.method === 'POST' && pathname === '/api/messages/undo') {
    const target = getScopedModel(parsedUrl);
    if (target.messages.length > 0) {
      target.messages.pop();
      markDirty(true);
    }
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'DELETE' && pathname === '/api/messages') {
    const target = getScopedModel(parsedUrl);
    target.messages = [];
    markDirty(true);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'DELETE' && pathname.startsWith('/api/messages/')) {
    const target = getScopedModel(parsedUrl);
    const id = pathname.slice('/api/messages/'.length);
    target.messages = target.messages.filter((m) => m.id !== id);
    markDirty(true);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'GET' && pathname === '/api/calls') {
    const target = getScopedModel(parsedUrl);
    return sendJson(res, 200, { ok: true, locked: target.callsLocked, calls: target.calls.slice(-30) });
  }

  if (req.method === 'POST' && pathname === '/api/calls') {
    const target = getScopedModel(parsedUrl);
    if (target.callsLocked) return sendJson(res, 423, { ok: false, error: 'المكالمات مقفلة' });
    const body = await readJsonBody(req);
    const call = {
      id: createId('call'),
      target: String(body.target || 'عقدة الصوت الذكي').trim().slice(0, 80) || 'عقدة الصوت الذكي',
      type: String(body.type || 'مكالمة صوتية بمعالجة ذكية').trim().slice(0, 80) || 'مكالمة صوتية بمعالجة ذكية',
      status: String(body.status || 'متصل الآن · صوت منقّى').trim().slice(0, 40) || 'متصل الآن · صوت منقّى',
      ts: new Date().toISOString()
    };
    target.calls.push(call);
    if (target.calls.length > 60) target.calls = target.calls.slice(-60);
    markDirty(true);
    return sendJson(res, 200, { ok: true, call });
  }

  if (req.method === 'GET' && pathname === '/') {
    store.usersCount += 1;
    markDirty(false);
    return sendHtml(res, 200, renderPlatformView({
      model: store.live,
      isSandboxView: false,
      isAdminMode: false,
      authed: false
    }));
  }

  return sendJson(res, 404, { ok: false, error: 'Not Found', path: pathname });
});

process.on('SIGTERM', () => {
  saveStoreNow();
  process.exit(0);
});

process.on('SIGINT', () => {
  saveStoreNow();
  process.exit(0);
});

server.listen(PORT, HOST, () => {
  console.log(`Sanad server listening on http://${HOST}:${PORT}`);
});
