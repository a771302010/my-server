'use strict';

const http = require('http');
const https = require('https');
const net = require('net');
const tls = require('tls');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const RELEASE_VERSION = 'v1.2.0-WA-STYLE';
const RELEASE_CODE = 'SND-VER-120';
const DEFAULT_REPORT_EMAIL = 'sanad.app.yemen@gmail.com';

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const ADMIN_PASSCODE = process.env.ADMIN_PASSCODE || '88888888';
const CODE_SECRET = process.env.SANAD_CODE_SECRET || 'sanad-88-protocol-secret-key';
const CODE_TTL_MS = 30 * 60 * 1000;
const REPORT_INTERVAL_MS = 24 * 60 * 60 * 1000;
const DATA_DIR = path.join(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'sanad-state.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

let externalReportsConfig = null;
try {
  const { getReportsConfig } = require(path.join(__dirname, 'config', 'reports-config.js'));
  if (typeof getReportsConfig === 'function') {
    externalReportsConfig = getReportsConfig(process.env);
  }
} catch (_) {}

let externalCardsAssets = null;
try {
  const cardsAssetsPath = path.join(__dirname, 'icons', 'cards-assets.json');
  if (fs.existsSync(cardsAssetsPath)) {
    externalCardsAssets = JSON.parse(fs.readFileSync(cardsAssetsPath, 'utf8'));
  }
} catch (_) {}

let externalRadioPlaylist = null;
try {
  const playlistMod = require(path.join(__dirname, 'sanad-radio-playlist.js'));
  externalRadioPlaylist = Array.isArray(playlistMod)
    ? playlistMod
    : (playlistMod && Array.isArray(playlistMod.tracks) ? playlistMod.tracks : null);
} catch (_) {}

function resolveBrandIconPath() {
  const candidates = [
    path.join(__dirname, 'IMG_5961_4.jpeg'),
    path.join(DATA_DIR, 'IMG_5961_4.jpeg'),
    path.join(__dirname, 'icons', 'sanad-owner-icon.svg'),
    path.join(__dirname, 'icons', 'sanad-client-icon.svg'),
    path.join(__dirname, 'brand-icon.png'),
    path.join(DATA_DIR, 'brand-icon.png')
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
    } catch (_) {}
  }
  return null;
}

const SPECIAL_ADMIN_NUMBERS = Array.from({ length: 200 }, (_, i) => String(i + 1));

function isSpecialAdminNumber(numOrSender) {
  const clean = String(numOrSender || '').trim();
  if (
    clean === 'خاص' ||
    clean.toLowerCase() === 'private' ||
    clean === 'الإدارة' ||
    clean.toLowerCase() === 'sanad admin'
  ) {
    return true;
  }
  return SPECIAL_ADMIN_NUMBERS.includes(clean);
}

function createBasePlatformModel() {
  const channels = [
    {
      code: 'SND-01',
      freq: 'القناة الأولى · مباشر',
      name: 'راديو سند',
      url: 'https://stream.zeno.fm/0r0xa792kwzuv'
    },
    {
      code: 'QRN-02',
      freq: 'القناة الثانية · مباشر',
      name: 'إذاعة القرآن الكريم المباشرة',
      url: 'https://n01.radiojar.com/8s5u5tpdtwzuv'
    }
  ];

  if (Array.isArray(externalRadioPlaylist) && externalRadioPlaylist.length) {
    externalRadioPlaylist.forEach((item, idx) => {
      if (item && item.url && item.title) {
        channels.push({
          code: item.code || `SND-TRK-${idx + 1}`,
          freq: item.category || 'مقطع إذاعي · راديو سند',
          name: String(item.title),
          url: String(item.url)
        });
      }
    });
  }

  return {
    appName: 'سند للتقنية والاتصالات والأنظمة الذكية',
    radioTitle: 'راديو سند -- القناة الأولى',
    radioTicker:
      'سند للتقنية والاتصالات · أنظمة اتصال ذكية · معالجة صوت للشبكات الضعيفة · ربط فضائي وعابر للحدود · أرقام 88XXXXXX',
    adminNotice:
      'سند للتقنية والاتصالات والأنظمة الذكية -- أرقام 88XXXXXX · شرائح رقمية · أكواد تفعيل · تعدد الأرقام والمرفقات.',
    serverReleaseNote: `الإصدار المعتمد ${RELEASE_VERSION} (${RELEASE_CODE}).`,
    subscriptionGuideText:
      'يمكنك إصدار بطاقة جديدة أو إدخال رقم وكود تفعيل (أو رقم هدية) مباشرة، ثم الانتقال إلى المحادثات والراديو والمكالمات، وإضافة أرقام أخرى في أي وقت.',
    ivrAudioUrl: '',
    requireCodeForMessaging: true,
    basePriceUsd: 1,
    maxNumbersPerUser: 10,
    maintenanceMode: false,
    chatLocked: false,
    callsLocked: false,
    channels,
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
        text: 'مرحباً بك في سند للتقنية والاتصالات والأنظمة الذكية -- تواصل مباشر ومحادثات ومرفقات ومعالجة صوتية ذكية مع شرائح 88XXXXXX.',
        attachment: '',
        status: 'read',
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
  releaseVersion: RELEASE_VERSION,
  releaseCode: RELEASE_CODE,
  usersCount: 0,
  issuedCodesTotal: 0,
  failedAttemptsCount: 0,
  errorLogs: [],
  live: cloneData(baseModel),
  sandbox: cloneData(baseModel),
  stagedSections: {},
  snapshots: [
    {
      id: 'snap-init',
      label: `لقطة التأسيس (${RELEASE_VERSION})`,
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
      action: 'release_init',
      detail: `تشغيل النسخة ${RELEASE_VERSION} (${RELEASE_CODE})`,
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
    requireCodeForMessaging:
      typeof s.requireCodeForMessaging === 'boolean' ? s.requireCodeForMessaging : true,
    basePriceUsd: Number(s.basePriceUsd) > 0 ? Number(s.basePriceUsd) : 1,
    maxNumbersPerUser:
      Number(s.maxNumbersPerUser) >= 1 ? Math.min(20, Number(s.maxNumbersPerUser)) : 10,
    maintenanceMode: Boolean(s.maintenanceMode),
    chatLocked: Boolean(s.chatLocked),
    callsLocked: Boolean(s.callsLocked),
    channels:
      Array.isArray(s.channels) && s.channels.length
        ? s.channels
        : Array.isArray(s.streams) && s.streams.length
          ? s.streams
          : baseModel.channels,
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
        releaseVersion: RELEASE_VERSION,
        releaseCode: RELEASE_CODE,
        usersCount: Number(parsed.usersCount || 0),
        issuedCodesTotal: Number(parsed.issuedCodesTotal || 0),
        failedAttemptsCount: Number(parsed.failedAttemptsCount || 0),
        errorLogs: Array.isArray(parsed.errorLogs) ? parsed.errorLogs : [],
        live: liveNorm,
        sandbox: sandboxNorm,
        stagedSections:
          parsed.stagedSections && typeof parsed.stagedSections === 'object'
            ? parsed.stagedSections
            : {},
        snapshots:
          Array.isArray(parsed.snapshots) && parsed.snapshots.length
            ? parsed.snapshots
            : [
                {
                  id: 'snap-init',
                  label: `لقطة مرجعية (${RELEASE_VERSION})`,
                  createdAt: new Date().toISOString(),
                  data: cloneData(liveNorm)
                }
              ],
        cardsRegistry:
          parsed.cardsRegistry && typeof parsed.cardsRegistry === 'object'
            ? parsed.cardsRegistry
            : {},
        emailDispatches: Array.isArray(parsed.emailDispatches) ? parsed.emailDispatches : [],
        dailyReportsHistory: Array.isArray(parsed.dailyReportsHistory)
          ? parsed.dailyReportsHistory
          : [],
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
  const initial = cloneData(defaultStore);
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(initial, null, 2), 'utf8');
  } catch (_) {}
  return initial;
}

let store = loadStore();
let dirtyStore = false;

function saveStoreNow() {
  try {
    store.updatedAt = new Date().toISOString();
    const tmpFile = `${STATE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpFile, STATE_FILE);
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

function logErrorAttempt(source, detail) {
  store.failedAttemptsCount = Number(store.failedAttemptsCount || 0) + 1;
  store.errorLogs.push({
    id: createId('err'),
    source: String(source || 'system'),
    detail: String(detail || ''),
    ts: new Date().toISOString()
  });
  if (store.errorLogs.length > 200) {
    store.errorLogs = store.errorLogs.slice(-200);
  }
  markDirty(true);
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
  res.writeHead(
    statusCode,
    Object.assign(
      {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*'
      },
      extraHeaders
    )
  );
  res.end(JSON.stringify(payload));
}

function sendHtml(res, statusCode, html, extraHeaders = {}) {
  res.writeHead(
    statusCode,
    Object.assign(
      {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store'
      },
      extraHeaders
    )
  );
  res.end(html);
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    let aborted = false;
    req.on('data', (chunk) => {
      if (aborted) return;
      raw += chunk;
      if (raw.length > 2e6) {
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
      resp.on('data', (c) => {
        data += c;
      });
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
    const encodedBody = Buffer.from(textBody, 'utf8')
      .toString('base64')
      .replace(/(.{76})/g, '$1\r\n');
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

    const socket =
      smtpPort === 465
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

function findCardByNumberOrCode(numberVal, codeVal) {
  const cleanNum = String(numberVal || '').trim();
  const cleanCode = String(codeVal || '').trim();
  for (const list of Object.values(store.cardsRegistry || {})) {
    if (!Array.isArray(list)) continue;
    for (const card of list) {
      if (cleanNum && card.number === cleanNum) return card;
      if (!cleanNum && cleanCode && card.activationCode === cleanCode) return card;
    }
  }
  return null;
}

function buildSubscribersReportSummary() {
  const allCards = getAllIssuedCards();
  const uniqueAccounts = Object.keys(store.cardsRegistry || {}).length;
  return {
    generatedAt: new Date().toISOString(),
    releaseVersion: RELEASE_VERSION,
    releaseCode: RELEASE_CODE,
    usersCount: store.usersCount,
    uniqueAccounts,
    totalSubscribersCards: allCards.length,
    issuedCodesTotal: store.issuedCodesTotal,
    failedAttemptsCount: store.failedAttemptsCount,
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
      (externalReportsConfig && externalReportsConfig.recipient) ||
      DEFAULT_REPORT_EMAIL
  ).trim();

  let smtpResult = { sent: false, reason: 'no_recipient_or_smtp' };
  if (recipient && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(recipient)) {
    smtpResult = await sendRealSmtpEmail({
      to: recipient,
      subject: `تقرير المشتركين والأكواد والأخطاء (24 ساعة) -- ${RELEASE_VERSION}`,
      textBody: [
        `الإصدار الرسمي: ${RELEASE_VERSION} (${RELEASE_CODE})`,
        `الوقت: ${summary.generatedAt}`,
        `إجمالي المشتركين / البطاقات: ${summary.totalSubscribersCards}`,
        `إجمالي الأكواد الصادرة: ${summary.issuedCodesTotal}`,
        `عدد محاولات الدخول/الأخطاء المسجلة: ${summary.failedAttemptsCount}`,
        `عدد الحسابات المسجلة: ${summary.uniqueAccounts}`,
        `إجمالي زيارات العملاء: ${summary.usersCount}`
      ].join('\n')
    });
  }

  const record = {
    id: createId('rpt'),
    trigger,
    recipient: recipient || DEFAULT_REPORT_EMAIL,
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
  logAudit(
    'daily_subscribers_report',
    `تقرير (${trigger}) · المشتركون: ${summary.totalSubscribersCards} · الأخطاء: ${summary.failedAttemptsCount}`
  );
  markDirty(true);
  return record;
}

setInterval(() => {
  runDailySubscribersReport({ trigger: 'auto_24h' }).catch(() => {});
}, REPORT_INTERVAL_MS).unref();

function getTierSpec(tierKey) {
  const fromAssets =
    externalCardsAssets && externalCardsAssets.tiers && externalCardsAssets.tiers[tierKey]
      ? externalCardsAssets.tiers[tierKey]
      : null;

  switch (tierKey) {
    case 'special':
      return {
        tier: 'special',
        simCode: (fromAssets && fromAssets.code) || 'SIM-SPC',
        nameAr: (fromAssets && fromAssets.label) || 'الشريحة الخاصة VIP (8800XXXX)',
        nameEn: 'Special VIP SIM (8800XXXX)',
        image: (fromAssets && fromAssets.image) || '/icons/card-dmd.jpg',
        multiplier: 15
      };
    case 'diamond':
      return {
        tier: 'diamond',
        simCode: (fromAssets && fromAssets.code) || 'SIM-DMD',
        nameAr: (fromAssets && fromAssets.label) || 'الماسية VIP (8888XXXX)',
        nameEn: 'Diamond VIP SIM (8888XXXX)',
        image: (fromAssets && fromAssets.image) || '/icons/card-dmd.jpg',
        multiplier: 10
      };
    case 'gold':
      return {
        tier: 'gold',
        simCode: (fromAssets && fromAssets.code) || 'SIM-GLD',
        nameAr: (fromAssets && fromAssets.label) || 'الذهبية (888XXXXX)',
        nameEn: 'Gold SIM (888XXXXX)',
        image: (fromAssets && fromAssets.image) || '/icons/card-gld.jpg',
        multiplier: 5
      };
    case 'silver':
      return {
        tier: 'silver',
        simCode: (fromAssets && fromAssets.code) || 'SIM-SLV',
        nameAr: (fromAssets && fromAssets.label) || 'الفضية (88XXXXXX)',
        nameEn: 'Silver SIM (88XXXXXX)',
        image: (fromAssets && fromAssets.image) || '/icons/card-slv.jpg',
        multiplier: 2.5
      };
    default:
      return {
        tier: 'essential',
        simCode: (fromAssets && fromAssets.code) || 'SIM-ESS',
        nameAr: (fromAssets && fromAssets.label) || 'الأساسية (88XXXXXX)',
        nameEn: 'Essential SIM (88XXXXXX)',
        image: (fromAssets && fromAssets.image) || '/icons/card-ess.jpg',
        multiplier: 1
      };
  }
}

function generateCardNumberAndCode(seedInput, tierKey, customNumber) {
  const usedNumbers = new Set(
    Object.values(store.cardsRegistry || {})
      .flat()
      .map((c) => c.number)
  );
  const cleanCustom = String(customNumber || '').replace(/\D/g, '').trim();
  if (cleanCustom && !usedNumbers.has(cleanCustom)) {
    return {
      number: cleanCustom,
      activationCode: String(crypto.randomInt(10000000, 100000000)),
      refId: 'SND-' + crypto.randomBytes(3).toString('hex').toUpperCase()
    };
  }

  for (let i = 0; i < 300; i++) {
    const hmac = crypto
      .createHmac('sha256', CODE_SECRET)
      .update(`${seedInput}:${tierKey}:${i}:${crypto.randomBytes(4).toString('hex')}`)
      .digest('hex');
    let num8 = '';
    if (tierKey === 'special') {
      const idx = String(crypto.randomInt(1, 200)).padStart(4, '0');
      num8 = '8800' + idx;
    } else if (tierKey === 'diamond') {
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
    if (!q) {
      return 'Welcome to Sanad Intelligent Systems. Ask about 88XXXXXX SIM cards, multiple numbers, attachments, voice clarity on weak networks, or satellite & cross-border links.';
    }
    return `Sanad AI analysis for "${q}": Built on intelligent service routing, low-bandwidth voice clarity, satellite and cross-border connectivity frameworks, and 88XXXXXX digital SIM cards.`;
  }
  if (!q) {
    return 'أهلاً بك في مساعد سند للتقنية والاتصالات والأنظمة الذكية. اسأل عن شرائح (88XXXXXX)، أو إضافة عدة أرقام، أو المرفقات، أو معالجة الصوت في الشبكات الضعيفة، أو الربط الفضائي والاتصال العابر للحدود.';
  }
  return `تحليل مساعد سند لـ "${q}": نوفر بنية اتصال ومعالجة صوتية ذكية، وشرائح رقمية 88XXXXXX، ودعماً لتعدد الأرقام والمرفقات.`;
}

function renderAdminLoginGate({ model }) {
  return `<!doctype html>
<html id="html-root" lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="manifest" href="/public/manifest-owner.json" />
  <link rel="icon" type="image/jpeg" href="/brand-icon.png" />
  <link rel="apple-touch-icon" href="/brand-icon.png" />
  <title>دخول الإدارة -- ${escapeHtml(model.appName)}</title>
  <style>
    :root { --bg: #060f1c; --panel: #0d1b30; --panel2: #142642; --text: #f8fafc; --muted: #94a3b8; --border: rgba(255,255,255,0.12); }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif; background: radial-gradient(circle at top right, #122a4d, var(--bg) 65%); color: var(--text); min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 16px; }
    .gate-card { width: 100%; max-width: 440px; background: var(--panel); border: 1px solid var(--border); border-radius: 18px; padding: 22px; }
    .brand-row { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
    .brand-icon-img { width: 44px; height: 44px; border-radius: 12px; object-fit: cover; border: 1px solid rgba(56,189,248,0.45); }
    input { width: 100%; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--border); background: var(--panel2); color: var(--text); font-size: 15px; margin-top: 8px; }
    .btn { margin-top: 12px; width: 100%; border: 0; border-radius: 12px; padding: 12px; font-weight: 800; font-size: 14px; cursor: pointer; background: linear-gradient(135deg, #2dd4bf, #34d399); color: #042f2e; }
    .muted { color: var(--muted); font-size: 13px; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="gate-card">
    <div class="brand-row">
      <img src="/brand-icon.png" alt="Sanad" class="brand-icon-img" />
      <strong>🛡️ الإدارة · ${escapeHtml(RELEASE_VERSION)}</strong>
    </div>
    <h2 style="margin:0 0 6px;">دخول رئيس مجلس الإدارة</h2>
    <div class="muted">أدخل كلمة سر الإدارة للوصول إلى النظام المتكامل والراديو والبطاقات والمشتركين والتقارير.</div>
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
        const res = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode: pass }) });
        const data = await res.json();
        if (res.ok && data.ok) { window.location.reload(); }
        else { if (btn) { btn.disabled = false; btn.textContent = 'دخول الإدارة'; } if (err) err.textContent = data.error || 'كلمة السر غير صحيحة.'; }
      } catch (_) { if (btn) { btn.disabled = false; btn.textContent = 'دخول الإدارة'; } if (err) err.textContent = 'تعذر الاتصال بالسيرفر.'; }
    }
  </script>
</body>
</html>`;
}

function renderAdminConsoleView({ model, authed }) {
  if (!authed) return renderAdminLoginGate({ model });

  const memMb = Math.round((process.memoryUsage().rss || 0) / (1024 * 1024));
  const uptimeText = formatUptime(process.uptime());
  const allIssuedCards = getAllIssuedCards();
  const subscribersCount = allIssuedCards.length;
  const snapshotsMeta = (store.snapshots || []).map((sp) => ({ id: sp.id, label: sp.label, createdAt: sp.createdAt }));
  const channelsJson = safeJsonScript(model.channels || []);
  const snapshotsJson = safeJsonScript(snapshotsMeta);
  const stagedSectionsJson = safeJsonScript(store.stagedSections || {});
  const issuedCardsJson = safeJsonScript(allIssuedCards.slice(-80));
  const reportsHistoryJson = safeJsonScript((store.dailyReportsHistory || []).slice(-15));
  const errorLogsJson = safeJsonScript((store.errorLogs || []).slice(-40));
  const auditLogJson = safeJsonScript((store.auditLog || []).slice(-40));
  const basePriceUsd = Number(model.basePriceUsd || 1);
  const maxNumbersPerUser = Number(model.maxNumbersPerUser || 10);

  return `<!doctype html>
<html id="html-root" lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="manifest" href="/public/manifest-owner.json" />
  <link rel="icon" type="image/jpeg" href="/brand-icon.png" />
  <link rel="apple-touch-icon" href="/brand-icon.png" />
  <title>إدارة سند (${escapeHtml(RELEASE_VERSION)}) -- ${escapeHtml(model.appName)}</title>
  <style>
    :root { --bg: #060f1c; --panel: #0d1b30; --panel2: #142642; --text: #f8fafc; --muted: #94a3b8; --sky: #38bdf8; --amber: #f59e0b; --gold: #eab308; --red: #ef4444; --border: rgba(255,255,255,0.12); }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif; background: radial-gradient(circle at top right, #122a4d, var(--bg) 65%); color: var(--text); min-height: 100vh; padding: 10px; }
    .container { max-width: 1140px; margin: 0 auto; }
    header { background: var(--panel); border: 1px solid var(--border); padding: 12px 14px; border-radius: 16px; margin-bottom: 10px; }
    .brand-header-wrap { display: flex; align-items: center; gap: 10px; }
    .brand-icon-img { width: 42px; height: 42px; border-radius: 12px; object-fit: cover; border: 1px solid rgba(56,189,248,0.45); }
    .admin-nav-bar { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 6px; margin-bottom: 12px; }
    @media (min-width: 900px) { .admin-layout { display: grid; grid-template-columns: 235px 1fr; gap: 14px; align-items: start; } .admin-nav-bar { flex-direction: column; overflow-x: visible; padding-bottom: 0; margin-bottom: 0; position: sticky; top: 12px; } }
    .side-icon-btn { flex: 0 0 auto; background: var(--panel2); border: 1px solid var(--border); color: var(--text); padding: 10px 12px; border-radius: 12px; font-weight: 800; font-size: 13px; cursor: pointer; display: inline-flex; align-items: center; justify-content: space-between; gap: 8px; white-space: nowrap; }
    @media (min-width: 900px) { .side-icon-btn { width: 100%; } }
    .side-icon-btn.active { border-color: var(--sky); background: #142d52; color: #7dd3fc; }
    .glow-dot { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 999px; font-size: 11px; font-weight: 900; background: #2dd4bf; color: #042f2e; }
    .admin-pane { display: none; }
    .admin-pane.active { display: block; }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 14px; margin-bottom: 12px; }
    .box { background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 12px; }
    .ch-card { background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 12px; margin-bottom: 10px; }
    .grid-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(155px, 1fr)); gap: 10px; margin-top: 10px; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .between { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .muted { color: var(--muted); font-size: 13px; }
    .badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 800; background: rgba(56,189,248,0.18); color: #7dd3fc; }
    .btn { border: 0; border-radius: 10px; padding: 10px 14px; font-weight: 700; font-size: 13px; cursor: pointer; background: linear-gradient(135deg, #2dd4bf, #34d399); color: #042f2e; }
    .btn-sm { padding: 7px 11px; font-size: 12px; border-radius: 9px; }
    .btn-sky { background: var(--sky); color: #082f49; }
    .btn-amber { background: var(--amber); color: #451a03; }
    .btn-gold { background: var(--gold); color: #291d00; }
    .btn-red { background: var(--red); color: #fff; }
    .btn-ghost { background: rgba(255,255,255,0.11); color: var(--text); }
    input, select, textarea { width: 100%; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--panel2); color: var(--text); font-size: 14px; }
    textarea { min-height: 76px; resize: vertical; }
    label { display: block; font-size: 13px; color: var(--muted); margin-bottom: 6px; }
    .sys-subpane { display: none; margin-top: 12px; }
    .sys-subpane.active { display: block; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="between">
        <div class="brand-header-wrap">
          <img src="/brand-icon.png" alt="Sanad" class="brand-icon-img" />
          <div>
            <span class="badge" style="background:rgba(52,211,153,0.18);color:#6ee7b7;">${escapeHtml(RELEASE_VERSION)} · ${escapeHtml(RELEASE_CODE)}</span>
            <div style="font-size:17px;font-weight:800;margin-top:4px;">لوحة إدارة ${escapeHtml(model.appName)}</div>
          </div>
        </div>
        <div class="row">
          <span id="adm-active-line-badge" class="badge" style="background:rgba(45,212,191,0.18);color:#99f6e4;">الخط: خاص</span>
          <button class="btn btn-sm btn-ghost" type="button" data-action="doAdminLogout">خروج</button>
        </div>
      </div>
      <div id="adm-global-msg" style="margin-top:6px;font-size:13px;color:#6ee7b7;"></div>
    </header>

    <div class="admin-layout">
      <nav class="admin-nav-bar">
        <button class="side-icon-btn active" type="button" data-admin-tab="system"><span>🌐 النظام الحي</span></button>
        <button class="side-icon-btn" type="button" data-admin-tab="radio"><span>🎙️ الراديو والقنوات</span></button>
        <button class="side-icon-btn" type="button" data-admin-tab="cards"><span>💳 البطاقات والمعاينة</span></button>
        <button id="side-btn-subscribers" class="side-icon-btn" type="button" data-admin-tab="subscribers"><span>👥 المشتركون</span><span id="side-sub-badge" class="glow-dot">${subscribersCount}</span></button>
        <button id="side-btn-reports" class="side-icon-btn" type="button" data-admin-tab="reports"><span>📊 التقارير والأخطاء</span><span id="side-err-badge" class="glow-dot" style="background:#fca5a5;color:#450a0a;">${Number(store.failedAttemptsCount || 0)}</span></button>
        <button class="side-icon-btn" type="button" data-admin-tab="permissions"><span>⚙️ الصلاحيات</span></button>
        <button class="side-icon-btn" type="button" data-admin-tab="sandbox"><span>🧪 التجريبي واللقطات</span></button>
      </nav>

      <main>
        <section id="admin-pane-system" class="admin-pane active">
          <div class="card">
            <div class="between">
              <div><h3 style="margin:0 0 4px;">النظام المتكامل داخل الإدارة</h3><div class="muted">مراقبة وإدارة الرسائل والمجموعات والمكالمات والخدمات.</div></div>
              <select id="adm-active-line-select" style="max-width:240px;"><option value="خاص">المسار الإداري (خاص)</option></select>
            </div>
            <div class="row" style="margin-top:10px;">
              <button class="btn btn-sm btn-sky" type="button" data-sys-tab="comm">💬 المراسلة</button>
              <button class="btn btn-sm" type="button" data-sys-tab="calls">📞 الاتصال</button>
              <button class="btn btn-sm btn-amber" type="button" data-action="quickJumpRadio">🎙️ الراديو</button>
              <button class="btn btn-sm btn-ghost" type="button" data-sys-tab="weather">🌤️ الطقس</button>
              <button class="btn btn-sm btn-ghost" type="button" data-sys-tab="market">📈 البورصة</button>
              <button class="btn btn-sm btn-ghost" type="button" data-sys-tab="prayers">🕌 الصلاة</button>
            </div>

            <div id="adm-sys-comm" class="sys-subpane active">
              <div class="between" style="margin-bottom:8px;">
                <span class="muted">سجل الرسائل المباشر:</span>
                <div class="row">
                  <button class="btn btn-sm btn-amber" type="button" data-action="admUndoMessage">تراجع</button>
                  <button class="btn btn-sm btn-red" type="button" data-action="admClearAllMessages">مسح الكل</button>
                </div>
              </div>
              <div id="adm-sys-msgs-list" style="max-height:260px;overflow-y:auto;margin-bottom:10px;"></div>
              <div class="row">
                <input id="adm-sys-msg-inp" placeholder="اكتب رسالة أو تعميماً إدارياً هنا..." style="flex:1;min-width:190px;" onkeydown="if(event.key==='Enter')admSendSysMessage()" />
                <button class="btn" type="button" data-action="admSendSysMessage">إرسال</button>
              </div>
            </div>

            <div id="adm-sys-calls" class="sys-subpane">
              <div class="row">
                <input id="adm-sys-call-target" placeholder="الرقم أو جهة الاتصال" style="max-width:220px;" />
                <select id="adm-sys-call-type" style="max-width:220px;"><option value="مكالمة صوتية بمعالجة ذكية">صوت ذكي</option><option value="صوت عالي الوضوح HD">صوت HD</option></select>
                <button class="btn" type="button" data-action="admMakeSysCall">اتصال</button>
              </div>
              <div id="adm-sys-call-status" class="box" style="margin-top:10px;color:#6ee7b7;">جاهز للاتصال.</div>
              <div id="adm-sys-calls-list" style="margin-top:10px;"></div>
            </div>
            <div id="adm-sys-weather" class="sys-subpane"><div id="adm-weather-grid" class="grid-cards"></div></div>
            <div id="adm-sys-market" class="sys-subpane"><div id="adm-market-grid" class="grid-cards"></div></div>
            <div id="adm-sys-prayers" class="sys-subpane"><div id="adm-prayers-grid" class="grid-cards"></div></div>
          </div>
        </section>

        <section id="admin-pane-radio" class="admin-pane">
          <div class="card">
            <div class="between">
              <div><span class="badge">🎙️ الراديو والقنوات</span><h3 style="margin:6px 0 2px;">${escapeHtml(model.radioTitle)}</h3></div>
              <div class="row">
                <button class="btn btn-sm" type="button" data-action="admPlayRadio0">تشغيل القناة الأولى</button>
                <button class="btn btn-sm btn-amber" type="button" data-action="admNextRadio">القناة التالية</button>
                <button class="btn btn-sm btn-red" type="button" data-action="admStopRadio">إيقاف</button>
              </div>
            </div>
            <div id="adm-sys-radio-status" class="box" style="margin-top:10px;color:#6ee7b7;">اختر قناة للاستماع.</div>
            <div id="adm-sys-radio-channels" style="margin-top:10px;"></div>
          </div>
        </section>

        <section id="admin-pane-cards" class="admin-pane">
          <div class="card">
            <div><span class="badge">💳 البطاقات والمعاينة</span><h3 style="margin:6px 0 2px;">إصدار بطاقات رسمية</h3></div>
            <div class="grid-cards" style="margin-top:12px;">
              <div><label>اسم المستفيد</label><input id="adm-card-holder" placeholder="مثال: حساب خاص أو عميل" /></div>
              <div><label>إيميل أو جوال (اختياري)</label><input id="adm-card-contact" placeholder="اختياري" dir="ltr" /></div>
              <div>
                <label>فئة الشريحة</label>
                <select id="adm-card-tier">
                  <option value="special">خاصة VIP (8800XXXX)</option>
                  <option value="diamond">الماسية VIP (8888XXXX)</option>
                  <option value="gold">الذهبية (888XXXXX)</option>
                  <option value="silver">الفضية (88XXXXXX)</option>
                  <option value="essential">الأساسية (88XXXXXX)</option>
                </select>
              </div>
              <div><label>رقم مخصص (اختياري)</label><input id="adm-card-custom-num" placeholder="مثال: 88000010" dir="ltr" /></div>
            </div>
            <div class="row" style="margin-top:12px;"><button class="btn btn-gold" type="button" data-action="adminIssueCustomCard">إصدار البطاقة والكود</button></div>
            <div id="adm-issued-card-result" class="box" style="display:none;margin-top:12px;"></div>
            <div class="grid-cards">
              <div class="box"><div class="muted">الإصدار</div><div style="font-weight:800;margin-top:4px;color:#6ee7b7;" dir="ltr">${escapeHtml(RELEASE_VERSION)}</div></div>
              <div class="box"><div class="muted">الذاكرة والتشغيل</div><div style="font-weight:800;margin-top:4px;">${memMb} MB · ${uptimeText}</div></div>
            </div>
          </div>
        </section>

        <section id="admin-pane-subscribers" class="admin-pane">
          <div class="card">
            <div class="between"><div><span class="badge">👥 المشتركون والأكواد</span><h3 style="margin:6px 0 2px;">البطاقات والمشتركون</h3></div><button class="btn btn-sm btn-ghost" type="button" data-action="refreshAdminLiveStats">تحديث</button></div>
            <div class="grid-cards">
              <div class="box"><div class="muted">المشتركون</div><div id="adm-sub-count" style="font-size:22px;font-weight:900;color:#6ee7b7;">${subscribersCount}</div></div>
              <div class="box"><div class="muted">الأكواد الصادرة</div><div id="adm-codes-issued" style="font-size:22px;font-weight:900;color:#fde047;">${Number(store.issuedCodesTotal || 0)}</div></div>
              <div class="box"><div class="muted">الزيارات</div><div id="adm-visits-count" style="font-size:20px;font-weight:800;">${store.usersCount}</div></div>
            </div>
            <div id="adm-subscribers-list" style="margin-top:12px;"></div>
          </div>
        </section>

        <section id="admin-pane-reports" class="admin-pane">
          <div class="card">
            <div class="between">
              <div><span class="badge">📊 التقارير والأخطاء</span><h3 style="margin:6px 0 2px;">سجل الأخطاء والتقارير</h3></div>
              <div class="row">
                <input id="adm-report-email" type="email" value="${escapeHtml(DEFAULT_REPORT_EMAIL)}" dir="ltr" style="max-width:230px;" />
                <button class="btn btn-sm btn-sky" type="button" data-action="sendReportNow">إرسال تقرير الآن</button>
              </div>
            </div>
            <div class="grid-cards"><div class="box"><div class="muted">الأخطاء والمحاولات الفاشلة</div><div id="adm-errors-total" style="font-size:22px;font-weight:900;color:#fca5a5;">${Number(store.failedAttemptsCount || 0)}</div></div></div>
            <div id="adm-errors-list" style="margin-top:12px;"></div>
            <div id="adm-reports-history-box" style="margin-top:12px;"></div>
          </div>
        </section>

        <section id="admin-pane-permissions" class="admin-pane">
          <div class="card">
            <span class="badge">⚙️ الصلاحيات والتحكم</span>
            <h3 style="margin:6px 0 4px;">التحكم بالنظام</h3>
            <div class="row" style="margin:10px 0;">
              <button class="btn btn-sm btn-amber" type="button" data-admin-op="toggle_require_code">${model.requireCodeForMessaging ? 'إلغاء اشتراط الكود مؤقتاً' : 'تفعيل اشتراط الكود'}</button>
              <button class="btn btn-sm btn-amber" type="button" data-admin-op="toggle_chat_lock">${model.chatLocked ? 'فتح الرسائل' : 'قفل الرسائل'}</button>
              <button class="btn btn-sm btn-amber" type="button" data-admin-op="toggle_calls_lock">${model.callsLocked ? 'فتح المكالمات' : 'قفل المكالمات'}</button>
              <button class="btn btn-sm btn-red" type="button" data-admin-op="toggle_maintenance">${model.maintenanceMode ? 'إنهاء الصيانة' : 'وضع الصيانة'}</button>
            </div>
          </div>
        </section>

        <section id="admin-pane-sandbox" class="admin-pane">
          <div class="card">
            <div class="between">
              <div><span class="badge">🧪 التجريبي واللقطات</span><h3 style="margin:6px 0 2px;">الترحيل واللقطات</h3></div>
              <div class="row">
                <button class="btn btn-sm" type="button" data-action="publishApprovedToClients">اعتماد للعملاء</button>
                <button class="btn btn-sm btn-amber" type="button" data-action="syncFromClients">مزامنة من العملاء</button>
              </div>
            </div>
            <div id="snapshots-list" style="margin-top:12px;"></div>
          </div>
        </section>
      </main>
    </div>
  </div>

  <script>
    const SNAPSHOTS = ${snapshotsJson};
    const ISSUED_CARDS = ${issuedCardsJson};
    const REPORTS_HISTORY = ${reportsHistoryJson};
    const ERROR_LOGS = ${errorLogsJson};
    const SYS_CHANNELS = ${channelsJson};
    let admPlayer = null;
    let admRadioIdx = 0;

    function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
    function setAdminMsg(txt, isErr) { const el = document.getElementById('adm-global-msg'); if (el) { el.style.color = isErr ? '#fca5a5' : '#6ee7b7'; el.textContent = txt; } }
    function getActiveSenderLine() { const sel = document.getElementById('adm-active-line-select'); return (sel && sel.value) ? sel.value : 'خاص'; }

    function populateLineSelect(cards) {
      const sel = document.getElementById('adm-active-line-select'); if (!sel) return;
      const cur = sel.value || 'خاص'; sel.innerHTML = '<option value="خاص">المسار الإداري (خاص)</option>';
      (cards || []).forEach((c) => { if (!c || !c.number || c.revoked) return; const opt = document.createElement('option'); opt.value = c.number; opt.textContent = c.number + ' (' + (c.holderName || 'معتمد') + ')'; sel.appendChild(opt); });
      if ([...sel.options].some((o) => o.value === cur)) sel.value = cur;
    }

    function openAdminTab(tabKey) {
      document.querySelectorAll('.side-icon-btn').forEach((b) => b.classList.toggle('active', b.getAttribute('data-admin-tab') === tabKey));
      document.querySelectorAll('.admin-pane').forEach((p) => p.classList.toggle('active', p.id === 'admin-pane-' + tabKey));
      if (tabKey === 'system') { admLoadMessages(); admLoadCalls(); }
      if (tabKey === 'radio') admRenderRadioList();
    }

    function openSysSubTab(subKey) {
      ['comm', 'calls', 'weather', 'market', 'prayers'].forEach((k) => { const el = document.getElementById('adm-sys-' + k); if (el) el.classList.toggle('active', k === subKey); });
      if (subKey === 'comm') admLoadMessages(); if (subKey === 'calls') admLoadCalls(); if (subKey === 'weather') admLoadWeather(); if (subKey === 'market') admLoadMarket(); if (subKey === 'prayers') admLoadPrayers();
    }

    async function admLoadMessages() {
      const wrap = document.getElementById('adm-sys-msgs-list'); if (!wrap) return;
      const res = await fetch('/api/messages'); const data = await res.json(); const msgs = data.messages || []; wrap.innerHTML = '';
      msgs.forEach((m) => {
        const div = document.createElement('div'); div.className = 'ch-card between';
        div.innerHTML = '<div><div style="font-size:12px;font-weight:800;color:#38bdf8;">' + esc(m.sender) + '</div><div style="margin-top:4px;white-space:pre-wrap;">' + esc(m.text) + '</div></div>';
        const del = document.createElement('button'); del.type = 'button'; del.className = 'btn btn-sm btn-red'; del.textContent = 'حذف';
        del.addEventListener('click', async () => { await fetch('/api/messages/' + encodeURIComponent(m.id), { method: 'DELETE' }); await admLoadMessages(); });
        div.appendChild(del); wrap.appendChild(div);
      });
      wrap.scrollTop = wrap.scrollHeight;
    }

    async function admSendSysMessage() {
      const inp = document.getElementById('adm-sys-msg-inp'); const text = (((inp && inp.value) || '')).trim(); if (!text) return;
      const sender = getActiveSenderLine(); inp.value = '';
      await fetch('/api/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sender, text, isPrivateAdmin: sender === 'خاص' }) });
      await admLoadMessages();
    }

    async function admUndoMessage() { await fetch('/api/messages/undo', { method: 'POST' }); await admLoadMessages(); }
    async function admClearAllMessages() { await fetch('/api/messages', { method: 'DELETE' }); await admLoadMessages(); }

    async function admMakeSysCall() {
      const t = document.getElementById('adm-sys-call-target'); const y = document.getElementById('adm-sys-call-type'); const st = document.getElementById('adm-sys-call-status');
      const res = await fetch('/api/calls', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target: getActiveSenderLine() + ' -> ' + (((t && t.value) || 'عقدة الصوت الذكي').trim()), type: (y && y.value) || 'صوت ذكي', status: 'متصل من الإدارة' }) });
      const data = await res.json(); if (res.ok && st && data.call) st.textContent = 'جاري الاتصال: ' + data.call.target; await admLoadCalls();
    }

    async function admLoadCalls() {
      const wrap = document.getElementById('adm-sys-calls-list'); if (!wrap) return;
      const res = await fetch('/api/calls'); const data = await res.json();
      wrap.innerHTML = (data.calls || []).slice(-6).reverse().map((c) => '<div class="ch-card"><div style="font-weight:700;color:#6ee7b7;">' + esc(c.target) + '</div><div class="muted">' + esc(c.type) + '</div></div>').join('');
    }

    async function admPlayRadioAt(idx) {
      if (!SYS_CHANNELS.length) return; if (!admPlayer) { admPlayer = new Audio(); admPlayer.preload = 'none'; }
      const ch = SYS_CHANNELS[idx % SYS_CHANNELS.length]; const st = document.getElementById('adm-sys-radio-status');
      try { admPlayer.src = ch.url; await admPlayer.play(); admRadioIdx = idx % SYS_CHANNELS.length; if (st) st.textContent = 'تشغيل: ' + ch.name; } catch (_) {}
    }

    function admRenderRadioList() {
      const wrap = document.getElementById('adm-sys-radio-channels'); if (!wrap) return; wrap.innerHTML = '';
      SYS_CHANNELS.forEach((ch, idx) => {
        const div = document.createElement('div'); div.className = 'ch-card between';
        div.innerHTML = '<div><span class="badge">' + esc(ch.code || ('CH-' + (idx + 1))) + '</span> <strong style="margin-right:6px;">' + esc(ch.name) + '</strong></div>';
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn btn-sm btn-sky'; btn.textContent = 'تشغيل';
        btn.addEventListener('click', () => admPlayRadioAt(idx)); div.appendChild(btn); wrap.appendChild(div);
      });
    }

    async function admLoadMarket() { const grid = document.getElementById('adm-market-grid'); const res = await fetch('/api/market/quotes'); const data = await res.json(); if (grid) grid.innerHTML = (data.items || []).map((i) => '<div class="box"><div class="muted">' + esc(i.name) + '</div><div style="font-weight:800;margin-top:4px;">' + esc(i.price) + '</div></div>').join(''); }
    async function admLoadWeather() { const grid = document.getElementById('adm-weather-grid'); const res = await fetch('/api/weather'); const data = await res.json(); if (grid) grid.innerHTML = (data.cards || []).map((c) => '<div class="box"><div class="muted">' + esc(c.label) + '</div><div style="font-weight:800;margin-top:4px;">' + esc(c.value) + '</div></div>').join(''); }
    async function admLoadPrayers() { const grid = document.getElementById('adm-prayers-grid'); const res = await fetch('/api/prayers'); const data = await res.json(); if (grid) grid.innerHTML = (data.times || []).map((t) => '<div class="box"><div class="muted">' + esc(t.label) + '</div><div style="font-weight:800;margin-top:4px;">' + esc(t.time) + '</div></div>').join(''); }

    async function manageCardAction(cardNumber, subAction) {
      const res = await fetch('/api/admin/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: subAction, cardNumber }) });
      const data = await res.json(); setAdminMsg(data.message || 'تم.', !res.ok || !data.ok); await refreshAdminLiveStats();
    }

    function renderSubscribersList(cards) {
      const wrap = document.getElementById('adm-subscribers-list'); if (!wrap) return;
      if (!cards || !cards.length) { wrap.innerHTML = '<div class="muted">لا توجد بطاقات مشتركة مسجلة بعد.</div>'; return; }
      wrap.innerHTML = '';
      cards.slice().reverse().slice(0, 30).forEach((c) => {
        const div = document.createElement('div'); div.className = 'ch-card between'; div.style.padding = '9px 12px';
        div.innerHTML = '<div><strong>' + esc(c.holderName || 'مستخدم سند') + '</strong> · <span dir="ltr" style="color:#38bdf8;">' + esc(c.number || '') + '</span> <span class="badge">' + esc(c.simCode || '') + '</span><div class="muted" dir="ltr">CODE: ' + esc(c.activationCode || '') + '</div></div>';
        const btns = document.createElement('div'); btns.className = 'row';
        const bCode = document.createElement('button'); bCode.type = 'button'; bCode.className = 'btn btn-sm btn-amber'; bCode.textContent = 'كود جديد';
        bCode.addEventListener('click', () => manageCardAction(c.number, 'regenerate_card_code'));
        const bRev = document.createElement('button'); bRev.type = 'button'; bRev.className = c.revoked ? 'btn btn-sm' : 'btn btn-sm btn-red'; bRev.textContent = c.revoked ? 'تفعيل' : 'إيقاف';
        bRev.addEventListener('click', () => manageCardAction(c.number, c.revoked ? 'unrevoke_card' : 'revoke_card'));
        btns.appendChild(bCode); btns.appendChild(bRev); div.appendChild(btns); wrap.appendChild(div);
      });
    }

    function renderErrorsAndReports() {
      const errWrap = document.getElementById('adm-errors-list');
      if (errWrap) errWrap.innerHTML = (ERROR_LOGS || []).slice().reverse().slice(0, 15).map((e) => '<div class="ch-card" style="padding:9px 12px;border-color:rgba(239,68,68,0.35);"><div style="font-size:12px;font-weight:800;color:#fca5a5;">[' + esc(e.source) + '] ' + esc(e.detail) + '</div><div class="muted" dir="ltr">' + esc(e.ts) + '</div></div>').join('');
      const repWrap = document.getElementById('adm-reports-history-box');
      if (repWrap) repWrap.innerHTML = (REPORTS_HISTORY || []).slice().reverse().slice(0, 8).map((r) => '<div class="ch-card" style="padding:9px 12px;"><div style="font-size:12px;font-weight:700;">المشتركون: ' + esc((r.summary && r.summary.totalSubscribersCards) || 0) + ' · الأخطاء: ' + esc((r.summary && r.summary.failedAttemptsCount) || 0) + '</div><div class="muted" dir="ltr">' + esc(r.createdAt || '') + '</div></div>').join('');
    }

    async function refreshAdminLiveStats() {
      try {
        const res = await fetch('/api/admin/subscribers-stats'); if (!res.ok) return; const data = await res.json(); if (!data.ok) return;
        const curCount = Number(data.subscribersCount || 0);
        const countEl = document.getElementById('adm-sub-count'); const sideBadge = document.getElementById('side-sub-badge');
        if (countEl) countEl.textContent = String(curCount); if (sideBadge) sideBadge.textContent = String(curCount);
        populateLineSelect(data.cards || []); renderSubscribersList(data.cards || []);
      } catch (_) {}
    }

    async function adminIssueCustomCard() {
      const holder = (((document.getElementById('adm-card-holder') || {}).value) || '').trim() || 'مستخدم سند';
      const contact = (((document.getElementById('adm-card-contact') || {}).value) || '').trim();
      const tier = ((document.getElementById('adm-card-tier') || {}).value) || 'special';
      const customNumber = (((document.getElementById('adm-card-custom-num') || {}).value) || '').trim();
      const box = document.getElementById('adm-issued-card-result');
      const res = await fetch('/api/cards/issue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: holder, phone: contact, email: contact, region: 'GLOBAL', tier, customNumber }) });
      const data = await res.json();
      if (res.ok && data.ok && data.card && box) {
        box.style.display = 'block';
        box.innerHTML = '<div><strong>رقم الشريحة: ' + esc(data.card.number) + ' · كود التفعيل: ' + esc(data.card.activationCode) + '</strong></div>';
        await refreshAdminLiveStats();
      }
    }

    async function sendReportNow() {
      const targetEmail = (((document.getElementById('adm-report-email') || {}).value) || '').trim();
      const res = await fetch('/api/admin/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'send_subscribers_report_now', targetEmail }) });
      const data = await res.json(); setAdminMsg(data.message || 'تم.', !res.ok || !data.ok);
    }

    function renderSnapshotsList() {
      const wrap = document.getElementById('snapshots-list'); if (!wrap || !SNAPSHOTS.length) return;
      wrap.innerHTML = SNAPSHOTS.slice().reverse().map((snap) => '<div class="ch-card between"><div><strong>' + esc(snap.label) + '</strong><div class="muted" dir="ltr">' + esc(snap.createdAt) + '</div></div></div>').join('');
    }

    async function execAdminOp(action) {
      const res = await fetch('/api/admin/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
      const data = await res.json(); setAdminMsg(data.message || 'تم.', !res.ok || !data.ok);
    }

    document.addEventListener('DOMContentLoaded', () => {
      document.querySelectorAll('[data-admin-tab]').forEach((btn) => btn.addEventListener('click', () => openAdminTab(btn.getAttribute('data-admin-tab'))));
      document.querySelectorAll('[data-sys-tab]').forEach((btn) => btn.addEventListener('click', () => openSysSubTab(btn.getAttribute('data-sys-tab'))));
      document.querySelectorAll('[data-admin-op]').forEach((btn) => btn.addEventListener('click', () => execAdminOp(btn.getAttribute('data-admin-op'))));
      const ops = { admSendSysMessage, admUndoMessage, admClearAllMessages, admMakeSysCall, quickJumpRadio: () => openAdminTab('radio'), admPlayRadio0: () => admPlayRadioAt(0), admNextRadio: () => admPlayRadioAt((admRadioIdx + 1) % SYS_CHANNELS.length), admStopRadio: () => { try { if (admPlayer) admPlayer.pause(); } catch (_) {} }, refreshAdminLiveStats, adminIssueCustomCard, sendReportNow, publishApprovedToClients: () => execAdminOp('publish_sandbox_to_live'), syncFromClients: () => execAdminOp('sync_sandbox_from_live'), doAdminLogout: async () => { await fetch('/api/admin/logout', { method: 'POST' }); window.location.reload(); } };
      document.querySelectorAll('[data-action]').forEach((btn) => { const fn = ops[btn.getAttribute('data-action')]; if (fn) btn.addEventListener('click', fn); });
      populateLineSelect(ISSUED_CARDS); renderSubscribersList(ISSUED_CARDS); renderErrorsAndReports(); renderSnapshotsList(); admLoadMessages(); admLoadCalls(); admRenderRadioList(); refreshAdminLiveStats();
    });
  </script>
</body>
</html>`;
}

function renderClientView({ model }) {
  const channelsJson = safeJsonScript(model.channels || []);
  const groupsJson = safeJsonScript(model.groups || []);
  const basePriceUsd = Number(model.basePriceUsd || 1);
  const maxNumbersPerUser = Number(model.maxNumbersPerUser || 10);
  const ivrUrlJson = safeJsonScript(model.ivrAudioUrl || '');

  return `<!doctype html>
<html id="html-root" lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="manifest" href="/manifest.json" />
  <link rel="icon" type="image/jpeg" href="/brand-icon.png" />
  <link rel="apple-touch-icon" href="/brand-icon.png" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <title>${escapeHtml(model.appName)}</title>
  <style>
    :root { --bg: #060f1c; --panel: #0d1b30; --panel2: #142642; --text: #f8fafc; --muted: #94a3b8; --sky: #38bdf8; --amber: #f59e0b; --gold: #eab308; --diamond: #a855f7; --red: #ef4444; --border: rgba(255,255,255,0.12); }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif; background: radial-gradient(circle at top right, #122a4d, var(--bg) 65%); color: var(--text); min-height: 100vh; padding: 14px; }
    .container { max-width: 1040px; margin: 0 auto; }
    header { background: var(--panel); border: 1px solid var(--border); padding: 14px 16px; border-radius: 16px; margin-bottom: 12px; }
    .client-brand-wrap { display: flex; align-items: center; gap: 12px; }
    .client-brand-img { width: 46px; height: 46px; border-radius: 14px; object-fit: cover; border: 1px solid rgba(56,189,248,0.45); }
    .online-dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: #34d399; margin-left: 5px; }
    .onboarding-box { background: var(--panel); border: 1px solid rgba(56,189,248,0.45); border-radius: 16px; padding: 16px; margin-bottom: 12px; }
    .activation-success-banner { display: none; background: linear-gradient(135deg, rgba(45,212,191,0.2), rgba(52,211,153,0.14)); border: 1px solid rgba(45,212,191,0.55); color: #ccfbf1; border-radius: 14px; padding: 11px 14px; margin-bottom: 12px; font-weight: 800; font-size: 14px; }
    .active-session-bar { display: none; background: rgba(45,212,191,0.1); border: 1px solid rgba(45,212,191,0.4); border-radius: 14px; padding: 11px 14px; margin-bottom: 12px; }
    .sanad-sim-card { background: #0d1b30; color: #f8fafc; border: 2px solid var(--card-border, #38bdf8); border-radius: 18px; padding: 14px; margin-top: 12px; box-shadow: 0 10px 28px rgba(0,0,0,0.45); }
    .card-visual-img { width: 100%; max-width: 360px; border-radius: 12px; display: block; border: 1px solid rgba(255,255,255,0.2); }
    .nav-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: 10px; margin-bottom: 12px; }
    .nav-tile { background: var(--panel); border: 1px solid var(--border); color: var(--text); border-radius: 14px; padding: 12px; text-align: start; font-weight: 800; font-size: 14px; cursor: pointer; }
    .nav-tile.active { border-color: var(--sky); background: #142d52; color: #7dd3fc; }
    .pane { display: none; }
    .pane.active { display: block; }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 16px; margin-bottom: 14px; }
    .admin-msg-card { background: linear-gradient(135deg, rgba(234,179,8,0.15), rgba(56,189,248,0.12)); border: 1px solid rgba(250,204,21,0.55); border-right: 4px solid #facc15; }
    .admin-official-tag { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 800; background: linear-gradient(90deg, rgba(250,204,21,0.28), rgba(56,189,248,0.25)); color: #fef08a; }
    .tier-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; margin-top: 12px; }
    .tier-box { background: var(--panel2); border: 1px solid var(--border); border-radius: 14px; padding: 12px; }
    .btn { border: 0; border-radius: 10px; padding: 10px 14px; font-weight: 700; font-size: 13px; cursor: pointer; background: linear-gradient(135deg, #2dd4bf, #34d399); color: #042f2e; }
    .btn-sm { padding: 6px 10px; font-size: 12px; border-radius: 8px; }
    .btn-sky { background: var(--sky); color: #082f49; }
    .btn-amber { background: var(--amber); color: #451a03; }
    .btn-gold { background: var(--gold); color: #291d00; }
    .btn-diamond { background: var(--diamond); color: #fff; }
    .btn-red { background: var(--red); color: #fff; }
    .btn-ghost { background: rgba(255,255,255,0.11); color: var(--text); }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .between { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .muted { color: var(--muted); font-size: 13px; }
    .grid-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 10px; margin-top: 12px; }
    .box { background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 12px; }
    .ch-card { background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 12px; margin-bottom: 10px; }
    .badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 800; background: rgba(56,189,248,0.18); color: #7dd3fc; }
    .receipt-ticks { font-size: 12px; font-weight: 900; color: #38bdf8; margin-right: 6px; }
    .composer-box { display: flex; gap: 8px; align-items: flex-end; margin-top: 12px; background: var(--panel2); border: 1px solid rgba(56,189,248,0.35); border-radius: 14px; padding: 10px; }
    .composer-textarea { flex: 1; min-height: 70px; border-radius: 12px; border: 1px solid var(--border); background: #0b1628; color: var(--text); padding: 12px; font-size: 15px; resize: vertical; }
    input, select, textarea { width: 100%; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--panel2); color: var(--text); font-size: 14px; }
    label { display: block; font-size: 13px; color: var(--muted); margin-bottom: 6px; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="between">
        <div class="client-brand-wrap">
          <img src="/brand-icon.png" alt="Sanad" class="client-brand-img" />
          <div>
            <div id="hdr-app-name" style="font-size:17px;font-weight:800;">${escapeHtml(model.appName)}</div>
            <div class="muted" style="margin-top:3px;"><span class="online-dot"></span><span id="hdr-online-status">متصل الآن</span> · <span id="hdr-notice">${escapeHtml(model.adminNotice)}</span></div>
          </div>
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
          <span id="session-active-badge" class="badge" style="background:rgba(45,212,191,0.2);color:#99f6e4;">✅ متصل ونشط</span>
          <select id="active-line-switcher" style="max-width:220px;" title="تبديل الرقم النشط"></select>
        </div>
        <div class="row">
          <button id="btn-toggle-card-drawer" class="btn btn-sm btn-sky" type="button" data-action="toggleCardDrawer">بطاقتي</button>
          <button id="btn-open-manage-account" class="btn btn-sm btn-ghost" type="button" data-action="reopenOnboardingDrawer">إضافة رقم / كود</button>
          <button id="btn-clear-local-session" class="btn btn-sm btn-red" type="button" data-action="clearLocalSession">خروج</button>
        </div>
      </div>
      <div id="active-card-drawer" class="sanad-sim-card" style="display:none;"></div>
    </div>

    <div id="unified-onboarding-box" class="onboarding-box">
      <div class="between">
        <div>
          <span id="onb-badge" class="badge">شرائح سند 88XXXXXX · دخول مباشر</span>
          <div id="onb-title" style="font-size:16px;font-weight:800;margin-top:6px;">إصدار رقم جديد أو تفعيل رقم / كود / هدية</div>
        </div>
        <div class="row">
          <button id="btn-recover-card" class="btn btn-sm btn-ghost" type="button" data-action="recoverMyCard">استعادة رقمي</button>
          <button id="btn-clear-onb-session" class="btn btn-sm btn-red" type="button" data-action="clearLocalSession">مسح الحقول</button>
        </div>
      </div>

      <div class="grid-cards" style="margin-top:12px;">
        <div><label id="lbl-onb-name">الاسم (اختياري)</label><input id="onb-name" placeholder="اختياري" autocomplete="off" /></div>
        <div><label id="lbl-onb-phone">الجوال (اختياري)</label><input id="onb-phone" placeholder="اختياري" dir="ltr" autocomplete="off" /></div>
        <div><label id="lbl-onb-email">الإيميل (اختياري)</label><input id="onb-email" placeholder="اختياري" dir="ltr" autocomplete="off" /></div>
        <div><label id="lbl-onb-region">البلد / النطاق</label><select id="onb-region"></select></div>
      </div>

      <div class="row" style="margin-top:10px;">
        <button id="btn-issue-unified" class="btn btn-sky" type="button" data-action="issueUnifiedCard">1. إصدار رقم وكود جديد</button>
      </div>

      <div class="grid-cards" style="margin-top:12px;max-width:540px;">
        <div><label id="lbl-onb-number">رقم الشريحة (88XXXXXX أو رقم هدية)</label><input id="onb-number" placeholder="88XXXXXX" dir="ltr" autocomplete="off" /></div>
        <div><label id="lbl-onb-code">كود التفعيل (8 أرقام)</label><input id="onb-code" placeholder="8 أرقام" dir="ltr" autocomplete="off" /></div>
      </div>

      <div class="row" style="margin-top:8px;">
        <button id="btn-activate-unified" class="btn" type="button" data-action="activateUnifiedService">2. تفعيل والدخول إلى المحادثات</button>
      </div>

      <div id="onboarding-feedback" class="muted" style="margin-top:10px;color:#bae6fd;"></div>
      <div id="onboarding-card-preview" class="sanad-sim-card" style="display:none;"></div>
    </div>

    ${
      model.maintenanceMode
        ? `<div class="card"><strong style="color:#fcd34d;font-size:16px;">النظام في وضع الصيانة حالياً</strong></div>`
        : `
      <div id="priorities-nav-grid" class="nav-grid" style="display:none;">
        <button id="nav-comm" class="nav-tile active" type="button" data-tab="comm">💬 المحادثات</button>
        <button id="nav-radio" class="nav-tile" type="button" data-tab="radio">🎙️ راديو سند</button>
        <button id="nav-ai" class="nav-tile" type="button" data-tab="ai">🤖 مساعد سند</button>
        <button id="nav-market" class="nav-tile" type="button" data-tab="market">📈 البورصة</button>
        <button id="nav-weather" class="nav-tile" type="button" data-tab="weather">🌤️ الطقس</button>
        <button id="nav-prayers" class="nav-tile" type="button" data-tab="prayers">🕌 الصلاة</button>
        <button id="nav-settings" class="nav-tile" type="button" data-tab="settings">⚙️ الإعدادات والأرقام</button>
      </div>

      <div id="priorities-content-wrap" style="display:none;">
        <div id="tab-comm" class="pane active">
          <div class="card">
            <div class="between">
              <div><strong id="comm-panel-title">💬 المحادثات والرسائل والمكالمات</strong></div>
              <div class="row">
                <button id="subbtn-messages" class="btn btn-sm btn-sky" type="button" data-subpanel="messages">الرسائل</button>
                <button id="subbtn-groups" class="btn btn-sm btn-amber" type="button" data-subpanel="groups">المجموعات</button>
                <button id="subbtn-calls" class="btn btn-sm" type="button" data-subpanel="calls">المكالمات</button>
                <button id="subbtn-tiers" class="btn btn-sm btn-gold" type="button" data-subpanel="tiers">إصدار رقم إضافي</button>
              </div>
            </div>

            <div id="comm-panel-messages" style="margin-top:14px;">
              <div class="between" style="margin-bottom:8px;">
                <span id="msg-subtitle" class="muted">الرسائل المباشرة · ✓✓ مقروءة</span>
                <div class="row">
                  <button id="btn-undo-msg" class="btn btn-sm btn-ghost" type="button" data-action="undoMsg">تراجع</button>
                  <button id="btn-clear-msgs" class="btn btn-sm btn-red" type="button" data-action="clearMsgs">حذف جماعي</button>
                </div>
              </div>
              <div id="msgs-list" style="max-height:330px;overflow-y:auto;"></div>
              <div class="row" style="margin-top:10px;">
                <input id="msg-sender-inp" placeholder="رقم الشريحة النشط" style="max-width:220px;" autocomplete="off" />
                <input id="msg-attach-inp" placeholder="مرفق / رابط صورة أو ملف (اختياري)" style="flex:1;min-width:180px;" autocomplete="off" />
              </div>
              <div class="composer-box">
                <textarea id="msg-text-inp" class="composer-textarea" placeholder="${model.chatLocked ? 'الرسائل مقفلة حالياً' : 'اكتب رسالتك هنا...'}" ${model.chatLocked ? 'disabled' : ''} onkeydown="if(event.key==='Enter' && !event.shiftKey){event.preventDefault();sendMsg();}"></textarea>
                <button id="btn-send-msg" class="btn" type="button" style="height:46px;padding:0 18px;" ${model.chatLocked ? 'disabled' : ''} data-action="sendMsg">إرسال</button>
              </div>
            </div>

            <div id="comm-panel-groups" style="display:none;margin-top:14px;"><div id="groups-list"></div></div>

            <div id="comm-panel-calls" style="display:none;margin-top:14px;">
              <div class="row">
                <input id="call-target-inp" placeholder="رقم الشريحة أو جهة الاتصال" ${model.callsLocked ? 'disabled' : ''} style="max-width:240px;" autocomplete="off" />
                <select id="call-type-inp" ${model.callsLocked ? 'disabled' : ''} style="max-width:220px;">
                  <option value="مكالمة صوتية بمعالجة ذكية (شبكة ضعيفة)">صوت ذكي (شبكة ضعيفة)</option>
                  <option value="مكالمة صوتية عالية الوضوح HD">صوت عالي الوضوح HD</option>
                  <option value="مكالمة فيديو ذكية">مكالمة فيديو ذكية</option>
                </select>
                <button id="btn-make-call" class="btn" type="button" ${model.callsLocked ? 'disabled' : ''} data-action="makeCall">اتصال</button>
                <button id="btn-hangup-call" class="btn btn-red" type="button" data-action="hangupCall">إنهاء</button>
              </div>
              <div id="call-status-box" class="box" style="margin-top:10px;color:#6ee7b7;"></div>
              <div id="calls-list" style="margin-top:10px;"></div>
            </div>

            <div id="comm-panel-tiers" style="display:none;margin-top:14px;">
              <div class="muted">إصدار رقم إضافي لحسابك (حتى ${maxNumbersPerUser} أرقام · السعر الأساسي <strong>$${basePriceUsd}</strong>):</div>
              <div class="tier-grid">
                <div class="tier-box"><span class="badge">SIM-ESS · 1x</span><div style="font-weight:800;margin-top:6px;">الأساسية</div><div class="muted" style="margin:6px 0;">$${basePriceUsd}</div><button class="btn btn-sm" type="button" data-tier="essential">إصدار</button></div>
                <div class="tier-box"><span class="badge">SIM-SLV · 2.5x</span><div style="font-weight:800;margin-top:6px;">الفضية</div><div class="muted" style="margin:6px 0;">$${(basePriceUsd * 2.5).toFixed(2)}</div><button class="btn btn-sm btn-sky" type="button" data-tier="silver">إصدار</button></div>
                <div class="tier-box"><span class="badge">SIM-GLD · 5x</span><div style="font-weight:800;margin-top:6px;">الذهبية</div><div class="muted" style="margin:6px 0;">$${(basePriceUsd * 5).toFixed(2)}</div><button class="btn btn-sm btn-gold" type="button" data-tier="gold">إصدار</button></div>
                <div class="tier-box"><span class="badge">SIM-DMD · 10x</span><div style="font-weight:800;margin-top:6px;">الماسية VIP</div><div class="muted" style="margin:6px 0;">$${(basePriceUsd * 10).toFixed(2)}</div><button class="btn btn-sm btn-diamond" type="button" data-tier="diamond">إصدار</button></div>
              </div>
              <div id="unlocked-card-box" class="sanad-sim-card" style="display:none;"></div>
            </div>
          </div>
        </div>

        <div id="tab-radio" class="pane">
          <div class="card">
            <div class="between">
              <div><strong style="font-size:16px;">${escapeHtml(model.radioTitle)}</strong></div>
              <div class="row">
                <button class="btn" type="button" data-action="playCh0">القناة الأولى</button>
                <button class="btn btn-amber" type="button" data-action="nextRadioChannel">القناة التالية</button>
                <button class="btn btn-ghost" type="button" data-action="stopRadioChannel">إيقاف</button>
              </div>
            </div>
            <div id="radio-status" class="box" style="margin-top:12px;color:#6ee7b7;"></div>
            <div id="radio-list" style="margin-top:12px;"></div>
          </div>
        </div>

        <div id="tab-ai" class="pane">
          <div class="card">
            <strong style="font-size:16px;">مساعد سند الذكي</strong>
            <div class="row" style="margin-top:12px;">
              <input id="ai-input" placeholder="اكتب سؤالك..." style="flex:1;min-width:200px;" autocomplete="off" />
              <button class="btn btn-sky" type="button" data-action="askAi">إرسال</button>
            </div>
            <div id="ai-box" class="box" style="margin-top:12px;color:#bae6fd;"></div>
          </div>
        </div>

        <div id="tab-market" class="pane"><div class="card"><div class="between"><strong style="font-size:16px;">البورصة العالمية</strong><button class="btn" type="button" data-action="loadMarketData">تحديث</button></div><div id="market-status" class="muted" style="margin-top:8px;"></div><div id="market-grid" class="grid-cards"></div></div></div>
        <div id="tab-weather" class="pane"><div class="card"><div class="between"><strong style="font-size:16px;">الطقس</strong><button class="btn btn-sky" type="button" data-action="loadWeatherData">تحديث</button></div><div id="weather-status" class="muted" style="margin-top:8px;"></div><div id="weather-grid" class="grid-cards"></div></div></div>
        <div id="tab-prayers" class="pane"><div class="card"><div class="between"><strong style="font-size:16px;">مواقيت الصلاة</strong><button class="btn btn-amber" type="button" data-action="loadPrayersData">تحديث</button></div><div id="prayers-status" class="muted" style="margin-top:8px;"></div><div id="prayers-grid" class="grid-cards"></div></div></div>

        <div id="tab-settings" class="pane">
          <div class="card">
            <strong style="font-size:16px;">إعدادات الحساب والأرقام والمشاركة</strong>
            <div id="my-numbers-list" style="margin-top:12px;"></div>
            <div class="row" style="margin-top:12px;">
              <button class="btn btn-sm btn-sky" type="button" data-action="reopenOnboardingDrawer">إضافة / تفعيل رقم أو كود جديد</button>
            </div>
            <div class="row" style="margin-top:14px;">
              <input id="share-url-field" readonly value="" style="flex:1;min-width:200px;" dir="ltr" />
              <button class="btn btn-sky" type="button" data-action="shareLink">مشاركة</button>
            </div>
            <div id="share-result-msg" style="margin-top:8px;font-size:13px;color:#6ee7b7;"></div>
          </div>
        </div>
      </div>
    `
    }
  </div>

  <script>
    const CHANNELS = ${channelsJson};
    const GROUPS = ${groupsJson};
    const REQUIRE_CODE_FOR_MSG = ${model.requireCodeForMessaging ? 'true' : 'false'};
    const IVR_AUDIO_URL = ${ivrUrlJson};
    const SESSION_STORAGE_KEY = 'sanad_client_session_v2';

    const TIER_BORDERS = { special: '#9333ea', diamond: '#6366f1', gold: '#ca8a04', silver: '#64748b', essential: '#0284c7' };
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
      { code: 'TR', ar: 'تركيا', en: 'Turkey' },
      { code: 'US', ar: 'الولايات المتحدة', en: 'United States' }
    ];

    let currentLang = 'ar';
    let player = null;
    let curIdx = 0;
    let forceShowOnboarding = false;
    let sessionCards = [];
    let sessionCard = null;
    let sessionActivated = false;
    let sessionNumber = '';
    let sessionCode = '';

    function saveSession() {
      try {
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
          sessionCards, sessionCard, sessionActivated, sessionNumber, sessionCode
        }));
      } catch (_) {}
    }

    function restoreSession() {
      try {
        const raw = localStorage.getItem(SESSION_STORAGE_KEY);
        if (!raw) return;
        const p = JSON.parse(raw);
        if (p && p.sessionActivated && p.sessionCode) {
          sessionCards = Array.isArray(p.sessionCards) ? p.sessionCards : [];
          sessionCard = p.sessionCard || null;
          sessionActivated = true;
          sessionNumber = p.sessionNumber || (sessionCard && sessionCard.number) || '';
          sessionCode = p.sessionCode || '';
        }
      } catch (_) {}
    }

    function addCardToWallet(card) {
      if (!card || !card.number) return;
      sessionCards = sessionCards.filter((c) => c.number !== card.number);
      sessionCards.push(card);
      sessionCard = card;
      sessionNumber = card.number;
      sessionCode = card.activationCode || sessionCode;
      saveSession();
    }

    function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
    function normalizeDigits(raw) {
      return String(raw || '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776)).replace(/\s+/g, '').trim();
    }

    function populateCountriesSelect() {
      const sel = document.getElementById('onb-region'); if (!sel) return;
      sel.innerHTML = '';
      COUNTRIES_LIST.forEach((c) => {
        const opt = document.createElement('option'); opt.value = c.code;
        opt.textContent = currentLang === 'en' ? c.en : c.ar; sel.appendChild(opt);
      });
    }

    function renderPassCardHtml(card) {
      const simCode = (card && card.simCode) || 'SIM-ESS';
      const borderCol = TIER_BORDERS[(card && card.tier) || 'essential'] || '#0284c7';
      const imgSrc = (card && card.image) || '/icons/card-ess.jpg';
      const tierLabel = currentLang === 'en' ? ((card && card.tierNameEn) || simCode) : ((card && card.tierNameAr) || simCode);
      return (
        '<div style="border:2px solid ' + borderCol + ';border-radius:14px;padding:12px;background:#0d1b30;color:#f8fafc;">' +
          '<img src="' + esc(imgSrc) + '" alt="Sanad SIM" class="card-visual-img" />' +
          '<div style="margin-top:10px;font-size:14px;font-weight:900;color:#7dd3fc;">' + (currentLang === 'en' ? 'SIM Number: ' : 'رقم الشريحة: ') + '<span dir="ltr">' + esc((card && card.number) || sessionNumber) + '</span></div>' +
          '<div style="margin-top:4px;font-size:14px;font-weight:900;color:#6ee7b7;">' + (currentLang === 'en' ? 'Activation Code: ' : 'كود التفعيل: ') + '<span dir="ltr">' + esc((card && card.activationCode) || sessionCode) + '</span></div>' +
          '<div class="muted" style="margin-top:4px;">' + esc(tierLabel) + '</div>' +
        '</div>'
      );
    }

    function renderLineSwitcher() {
      const sel = document.getElementById('active-line-switcher'); if (!sel) return;
      sel.innerHTML = '';
      const list = sessionCards.length ? sessionCards : [{ number: sessionNumber, activationCode: sessionCode, simCode: 'SIM-ESS' }];
      list.forEach((c) => {
        if (!c || !c.number) return;
        const opt = document.createElement('option'); opt.value = c.number; opt.textContent = c.number + ' (' + (c.simCode || 'SIM') + ')';
        sel.appendChild(opt);
      });
      if (sessionNumber) sel.value = sessionNumber;
      const snd = document.getElementById('msg-sender-inp');
      if (snd && sessionNumber) snd.value = sessionNumber;
    }

    function renderMyNumbersInSettings() {
      const wrap = document.getElementById('my-numbers-list'); if (!wrap) return;
      const list = sessionCards.length ? sessionCards : (sessionNumber ? [{ number: sessionNumber, activationCode: sessionCode, simCode: 'SIM-ESS' }] : []);
      if (!list.length) { wrap.innerHTML = ''; return; }
      wrap.innerHTML = list.map((c) => (
        '<div class="ch-card between"><div><strong>' + esc(c.number) + '</strong> <span class="badge">' + esc(c.simCode || 'SIM-ESS') + '</span><div class="muted" dir="ltr">CODE: ' + esc(c.activationCode || '') + '</div></div></div>'
      )).join('');
    }

    function clearLocalSession() {
      sessionCards = []; sessionCard = null; sessionActivated = false; sessionNumber = ''; sessionCode = '';
      try { localStorage.removeItem(SESSION_STORAGE_KEY); } catch (_) {}
      ['onb-name', 'onb-phone', 'onb-email', 'onb-number', 'onb-code', 'msg-sender-inp', 'msg-attach-inp', 'call-target-inp'].forEach((id) => {
        const el = document.getElementById(id); if (el) el.value = '';
      });
      ['onboarding-card-preview', 'unlocked-card-box', 'active-card-drawer', 'activation-success-banner'].forEach((id) => {
        const el = document.getElementById(id); if (el) { el.innerHTML = ''; el.style.display = 'none'; }
      });
      forceShowOnboarding = true;
      updatePlatformAccessState();
    }

    function isClientCodeActivated() {
      if (!REQUIRE_CODE_FOR_MSG) return true;
      return sessionActivated && Boolean(sessionCode);
    }

    function updatePlatformAccessState() {
      const activated = isClientCodeActivated();
      const showOnboarding = !activated || forceShowOnboarding;
      const onbBox = document.getElementById('unified-onboarding-box');
      const sessionBar = document.getElementById('active-session-bar');
      const navGrid = document.getElementById('priorities-nav-grid');
      const contentWrap = document.getElementById('priorities-content-wrap');

      if (onbBox) onbBox.style.display = showOnboarding ? 'block' : 'none';
      if (sessionBar) sessionBar.style.display = activated ? 'block' : 'none';
      if (navGrid) navGrid.style.display = activated ? 'grid' : 'none';
      if (contentWrap) contentWrap.style.display = activated ? 'block' : 'none';

      if (activated) {
        renderLineSwitcher();
        renderMyNumbersInSettings();
        loadMsgs(); renderGroups(); loadCalls();
      }
    }

    async function issueUnifiedCard(tier) {
      const name = (((document.getElementById('onb-name') || {}).value) || '').trim() || 'مستخدم سند';
      const phone = normalizeDigits(((document.getElementById('onb-phone') || {}).value) || '');
      const email = (((document.getElementById('onb-email') || {}).value) || '').trim();
      const region = (((document.getElementById('onb-region') || {}).value) || 'GLOBAL').trim();
      const fb = document.getElementById('onboarding-feedback');

      const res = await fetch('/api/cards/issue', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone, email, region, tier: tier || 'essential' })
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.card) { if (fb) fb.textContent = data.error || 'Error'; return; }
      sessionCard = data.card;
      sessionNumber = data.card.number;
      const numEl = document.getElementById('onb-number'); const codeEl = document.getElementById('onb-code');
      if (numEl) numEl.value = data.card.number;
      if (codeEl) codeEl.value = data.card.activationCode;
      const prevBox = document.getElementById('onboarding-card-preview');
      if (prevBox) { prevBox.style.display = 'block'; prevBox.innerHTML = renderPassCardHtml(data.card); }
      if (fb) fb.textContent = (currentLang === 'en' ? 'Issued: ' : 'تم إصدار البطاقة: ') + data.card.number + ' · ' + data.card.activationCode;
    }

    async function recoverMyCard() {
      const phone = normalizeDigits((document.getElementById('onb-phone') || {}).value || '');
      const q = normalizeDigits((document.getElementById('onb-code') || {}).value || (document.getElementById('onb-number') || {}).value || '');
      const fb = document.getElementById('onboarding-feedback');
      const res = await fetch('/api/cards/lookup?phone=' + encodeURIComponent(phone) + '&q=' + encodeURIComponent(q));
      const data = await res.json();
      if (!res.ok || !data.ok || !data.card) { if (fb) fb.textContent = data.error || 'لم يتم العثور على بطاقة'; return; }
      sessionCard = data.card; sessionNumber = data.card.number;
      const numEl = document.getElementById('onb-number'); const codeEl = document.getElementById('onb-code');
      if (numEl) numEl.value = data.card.number; if (codeEl) codeEl.value = data.card.activationCode;
      const prevBox = document.getElementById('onboarding-card-preview');
      if (prevBox) { prevBox.style.display = 'block'; prevBox.innerHTML = renderPassCardHtml(data.card); }
    }

    async function issueTierCard(tier) {
      const name = (((document.getElementById('onb-name') || {}).value) || '').trim() || 'مستخدم سند';
      const phone = normalizeDigits(((document.getElementById('onb-phone') || {}).value) || '');
      const email = (((document.getElementById('onb-email') || {}).value) || '').trim();
      const region = (((document.getElementById('onb-region') || {}).value) || 'GLOBAL').trim();
      const res = await fetch('/api/cards/issue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, phone, email, region, tier }) });
      const data = await res.json();
      if (res.ok && data.ok && data.card) {
        addCardToWallet(data.card);
        renderLineSwitcher();
        renderMyNumbersInSettings();
        const box = document.getElementById('unlocked-card-box');
        if (box) { box.style.display = 'block'; box.innerHTML = renderPassCardHtml(data.card); }
      }
    }

    async function activateUnifiedService() {
      const numVal = normalizeDigits(((document.getElementById('onb-number') || {}).value) || (sessionCard && sessionCard.number) || '');
      const codeVal = normalizeDigits(((document.getElementById('onb-code') || {}).value) || '');
      const fb = document.getElementById('onboarding-feedback');
      if (!/^\d{8}$/.test(codeVal)) {
        if (fb) fb.textContent = currentLang === 'en' ? 'Enter 8-digit activation code' : 'أدخل كود التفعيل المكون من 8 أرقام';
        return;
      }

      const verifyRes = await fetch('/api/cards/verify', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ number: numVal, activationCode: codeVal })
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.ok) {
        if (fb) fb.textContent = verifyData.error || (currentLang === 'en' ? 'Invalid code' : 'كود التفعيل غير صحيح');
        return;
      }

      const activeCard = verifyData.card || {
        number: numVal || '88000000',
        activationCode: codeVal,
        simCode: 'SIM-ESS',
        tier: 'essential',
        tierNameAr: 'الأساسية (88XXXXXX)',
        tierNameEn: 'Essential SIM (88XXXXXX)',
        image: '/icons/card-ess.jpg'
      };
      addCardToWallet(activeCard);
      sessionActivated = true;
      forceShowOnboarding = false;
      saveSession();

      const banner = document.getElementById('activation-success-banner');
      if (banner) {
        banner.textContent = currentLang === 'en' ? '✅ Activated. Welcome to chats.' : '✅ تم التفعيل بنجاح وأنت الآن في المحادثات.';
        banner.style.display = 'block';
      }
      updatePlatformAccessState();
      openTab('comm');
      switchCommPanel('messages');
    }

    function openTab(tabName) {
      document.querySelectorAll('.pane').forEach((p) => p.classList.remove('active'));
      document.querySelectorAll('.nav-tile').forEach((b) => b.classList.toggle('active', b.getAttribute('data-tab') === tabName));
      const pane = document.getElementById('tab-' + tabName); if (pane) pane.classList.add('active');
      if (tabName === 'radio') renderRadioList();
      if (tabName === 'market') loadMarketData();
      if (tabName === 'weather') loadWeatherData();
      if (tabName === 'prayers') loadPrayersData();
      if (tabName === 'settings') { renderMyNumbersInSettings(); const f = document.getElementById('share-url-field'); if (f) f.value = window.location.origin + '/'; }
    }

    function switchCommPanel(sub) {
      ['messages', 'groups', 'calls', 'tiers'].forEach((k) => {
        const el = document.getElementById('comm-panel-' + k); if (el) el.style.display = (k === sub) ? 'block' : 'none';
      });
    }

    async function loadMsgs() {
      const list = document.getElementById('msgs-list'); if (!list) return;
      const res = await fetch('/api/messages'); const data = await res.json(); const msgs = data.messages || [];
      list.innerHTML = '';
      msgs.forEach((m) => {
        const isOfficial = Boolean(m.isPrivateAdmin);
        const item = document.createElement('div'); item.className = isOfficial ? 'ch-card between admin-msg-card' : 'ch-card between';
        const displaySender = isOfficial ? (currentLang === 'en' ? 'Sanad Official' : 'خاص') : m.sender;
        const attachHtml = m.attachment ? ('<div class="muted" style="margin-top:4px;color:#7dd3fc;">📎 ' + esc(m.attachment) + '</div>') : '';
        const ticksHtml = '<span class="receipt-ticks">' + (m.status === 'read' ? '✓✓' : '✓') + '</span>';
        const left = document.createElement('div');
        left.innerHTML = isOfficial
          ? ('<div class="row"><span class="admin-official-tag">🛡️ ' + esc(displaySender) + '</span>' + ticksHtml + '</div><div style="margin-top:6px;white-space:pre-wrap;font-weight:600;color:#fef9c3;">' + esc(m.text) + '</div>' + attachHtml)
          : ('<div style="font-size:12px;color:#38bdf8;font-weight:700;">' + esc(displaySender) + ticksHtml + '</div><div style="margin-top:4px;white-space:pre-wrap;">' + esc(m.text) + '</div>' + attachHtml);
        const del = document.createElement('button'); del.type = 'button'; del.className = 'btn btn-sm btn-red'; del.textContent = currentLang === 'en' ? 'Delete' : 'حذف';
        del.addEventListener('click', async () => { await fetch('/api/messages/' + encodeURIComponent(m.id), { method: 'DELETE' }); await loadMsgs(); });
        item.appendChild(left); item.appendChild(del); list.appendChild(item);
      });
      list.scrollTop = list.scrollHeight;
    }

    async function sendMsg() {
      const inp = document.getElementById('msg-text-inp'); const snd = document.getElementById('msg-sender-inp'); const att = document.getElementById('msg-attach-inp');
      const text = ((inp && inp.value) || '').trim();
      const sender = (((snd && snd.value) || sessionNumber || 'مستخدم سند').trim());
      const attachment = (((att && att.value) || '').trim());
      if (!text && !attachment) return;
      inp.value = ''; if (att) att.value = '';
      await fetch('/api/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sender, text: text || 'مرفق', attachment }) });
      await loadMsgs();
    }

    function renderGroups() {
      const list = document.getElementById('groups-list'); if (!list) return; list.innerHTML = '';
      GROUPS.forEach((g) => {
        const div = document.createElement('div'); div.className = 'ch-card between';
        div.innerHTML = '<div><strong>' + esc(g.name) + '</strong><div class="muted">' + g.membersCount + '</div></div>';
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn btn-sm btn-sky'; btn.textContent = currentLang === 'en' ? 'Message' : 'مراسلة';
        btn.addEventListener('click', () => { switchCommPanel('messages'); const inp = document.getElementById('msg-text-inp'); if (inp) { inp.value = '[' + g.name + '] '; inp.focus(); } });
        div.appendChild(btn); list.appendChild(div);
      });
    }

    async function makeCall() {
      const t = document.getElementById('call-target-inp'); const y = document.getElementById('call-type-inp'); const st = document.getElementById('call-status-box');
      const res = await fetch('/api/calls', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target: (sessionNumber ? sessionNumber + ' -> ' : '') + (((t && t.value) || 'عقدة الصوت الذكي').trim()), type: (y && y.value) || 'صوت ذكي', status: 'متصل الآن' }) });
      const data = await res.json(); if (res.ok && st && data.call) st.textContent = data.call.target + ' (' + data.call.type + ')'; await loadCalls();
    }

    async function loadCalls() {
      const list = document.getElementById('calls-list'); if (!list) return;
      const res = await fetch('/api/calls'); const data = await res.json();
      list.innerHTML = (data.calls || []).slice(-6).reverse().map((c) => '<div class="ch-card"><div style="font-weight:700;color:#6ee7b7;">' + esc(c.target) + '</div><div class="muted">' + esc(c.type) + '</div></div>').join('');
    }

    async function playRadioAt(idx) {
      if (!CHANNELS.length) return; if (!player) { player = new Audio(); player.preload = 'none'; }
      const ch = CHANNELS[idx % CHANNELS.length]; const st = document.getElementById('radio-status');
      try { player.src = ch.url; await player.play(); curIdx = idx % CHANNELS.length; if (st) st.textContent = ch.name; } catch (_) { if (st) st.textContent = ch.name; }
    }

    function renderRadioList() {
      const wrap = document.getElementById('radio-list'); if (!wrap) return; wrap.innerHTML = '';
      CHANNELS.forEach((ch, idx) => {
        const row = document.createElement('div'); row.className = 'ch-card between';
        row.innerHTML = '<div><span class="badge">' + esc(ch.code || ('CH-' + (idx + 1))) + '</span><div style="font-weight:800;margin-top:6px;">' + esc(ch.name) + '</div></div>';
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn btn-sm btn-sky'; btn.textContent = currentLang === 'en' ? 'Play' : 'تشغيل';
        btn.addEventListener('click', () => playRadioAt(idx)); row.appendChild(btn); wrap.appendChild(row);
      });
    }

    async function loadMarketData() { const st = document.getElementById('market-status'); const grid = document.getElementById('market-grid'); const res = await fetch('/api/market/quotes'); const data = await res.json(); if (grid) grid.innerHTML = (data.items || []).map((i) => '<div class="box"><div class="muted" style="font-size:12px;">' + esc(currentLang === 'en' ? (i.nameEn || i.name) : i.name) + '</div><div style="font-weight:800;margin-top:4px;">' + esc(i.price) + '</div></div>').join(''); if (st) st.textContent = data.status || ''; }
    async function loadWeatherData() { const st = document.getElementById('weather-status'); const grid = document.getElementById('weather-grid'); const res = await fetch('/api/weather'); const data = await res.json(); if (grid) grid.innerHTML = (data.cards || []).map((c) => '<div class="box"><div class="muted" style="font-size:12px;">' + esc(currentLang === 'en' ? (c.labelEn || c.label) : c.label) + '</div><div style="font-weight:800;margin-top:4px;">' + esc(c.value) + '</div></div>').join(''); if (st) st.textContent = data.status || ''; }
    async function loadPrayersData() { const st = document.getElementById('prayers-status'); const grid = document.getElementById('prayers-grid'); const res = await fetch('/api/prayers'); const data = await res.json(); if (grid) grid.innerHTML = (data.times || []).map((t) => '<div class="box"><div class="muted" style="font-size:12px;">' + esc(currentLang === 'en' ? (t.labelEn || t.label) : t.label) + '</div><div style="font-weight:800;margin-top:4px;">' + esc(t.time) + '</div></div>').join(''); if (st) st.textContent = data.status || ''; }
    async function askAi() { const inp = document.getElementById('ai-input'); const box = document.getElementById('ai-box'); const q = ((inp && inp.value) || '').trim(); if (!q) return; const res = await fetch('/api/ai/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q, lang: currentLang }) }); const data = await res.json(); if (box) box.textContent = data.answer || ''; }
    async function shareLink() { const url = window.location.origin + '/'; try { await navigator.clipboard.writeText(url); } catch (_) {} const st = document.getElementById('share-result-msg'); if (st) st.textContent = url; }

    document.addEventListener('DOMContentLoaded', () => {
      restoreSession();
      populateCountriesSelect();

      const switcher = document.getElementById('active-line-switcher');
      if (switcher) {
        switcher.addEventListener('change', () => {
          sessionNumber = switcher.value;
          const found = sessionCards.find((c) => c.number === sessionNumber);
          if (found) { sessionCard = found; sessionCode = found.activationCode || sessionCode; }
          saveSession();
          const snd = document.getElementById('msg-sender-inp');
          if (snd) snd.value = sessionNumber;
        });
      }

      document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => openTab(b.getAttribute('data-tab'))));
      document.querySelectorAll('[data-subpanel]').forEach((b) => b.addEventListener('click', () => switchCommPanel(b.getAttribute('data-subpanel'))));
      document.querySelectorAll('[data-tier]').forEach((b) => b.addEventListener('click', () => issueTierCard(b.getAttribute('data-tier'))));

      const actions = {
        toggleLanguage: () => { currentLang = currentLang === 'ar' ? 'en' : 'ar'; document.getElementById('html-root').dir = currentLang === 'en' ? 'ltr' : 'rtl'; populateCountriesSelect(); },
        recoverMyCard,
        clearLocalSession,
        issueUnifiedCard: () => issueUnifiedCard('essential'),
        activateUnifiedService,
        toggleCardDrawer: () => {
          const d = document.getElementById('active-card-drawer'); if (!d) return;
          if (sessionCard || sessionNumber) d.innerHTML = renderPassCardHtml(sessionCard || { number: sessionNumber, activationCode: sessionCode });
          d.style.display = d.style.display === 'none' ? 'block' : 'none';
        },
        reopenOnboardingDrawer: () => { forceShowOnboarding = !forceShowOnboarding; updatePlatformAccessState(); },
        sendMsg,
        undoMsg: async () => { await fetch('/api/messages/undo', { method: 'POST' }); await loadMsgs(); },
        clearMsgs: async () => { await fetch('/api/messages', { method: 'DELETE' }); await loadMsgs(); },
        makeCall,
        hangupCall: () => { const st = document.getElementById('call-status-box'); if (st) st.textContent = 'تم الإنهاء.'; },
        playCh0: () => playRadioAt(0),
        nextRadioChannel: () => playRadioAt((curIdx + 1) % CHANNELS.length),
        stopRadioChannel: () => { try { if (player) player.pause(); } catch (_) {} },
        askAi, loadMarketData, loadWeatherData, loadPrayersData, shareLink
      };

      document.querySelectorAll('[data-action]').forEach((btn) => {
        const fn = actions[btn.getAttribute('data-action')];
        if (fn) btn.addEventListener('click', fn);
      });

      updatePlatformAccessState();
    });
  </script>
</body>
</html>`;
}

function applySectionToModel(targetModel, secKey, dataObj) {
  if (secKey === 'identity') {
    if (typeof dataObj.appName === 'string' && dataObj.appName.trim()) targetModel.appName = dataObj.appName.trim();
    if (typeof dataObj.subscriptionGuideText === 'string' && dataObj.subscriptionGuideText.trim()) targetModel.subscriptionGuideText = dataObj.subscriptionGuideText.trim();
    if (typeof dataObj.adminNotice === 'string') targetModel.adminNotice = dataObj.adminNotice.trim();
  } else if (secKey === 'radio') {
    if (typeof dataObj.radioTitle === 'string' && dataObj.radioTitle.trim()) targetModel.radioTitle = dataObj.radioTitle.trim();
    if (typeof dataObj.radioTicker === 'string' && dataObj.radioTicker.trim()) targetModel.radioTicker = dataObj.radioTicker.trim();
    if (Array.isArray(dataObj.channels) && dataObj.channels.length > 0) {
      const valid = dataObj.channels.filter((c) => c && typeof c.name === 'string' && typeof c.url === 'string' && c.name.trim() && c.url.trim());
      if (valid.length > 0) targetModel.channels = valid.map((c) => ({ code: String(c.code || 'CH').trim(), freq: String(c.freq || 'مباشر').trim(), name: c.name.trim(), url: c.url.trim() }));
    }
  } else if (secKey === 'cards_ivr') {
    if (dataObj.basePriceUsd !== undefined && Number(dataObj.basePriceUsd) > 0) targetModel.basePriceUsd = Number(dataObj.basePriceUsd);
    if (dataObj.maxNumbersPerUser !== undefined && Number(dataObj.maxNumbersPerUser) >= 1) targetModel.maxNumbersPerUser = Math.min(20, Math.floor(Number(dataObj.maxNumbersPerUser)));
    if (typeof dataObj.ivrAudioUrl === 'string') targetModel.ivrAudioUrl = dataObj.ivrAudioUrl.trim();
  }
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';

  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,X-Admin-Key' });
    return res.end();
  }

  if (req.method === 'GET' && (pathname === '/health' || pathname === '/healthz' || pathname === '/api/health')) {
    return sendJson(res, 200, { ok: true, status: 'healthy', releaseVersion: RELEASE_VERSION, releaseCode: RELEASE_CODE, time: new Date().toISOString() });
  }

  if (pathname === '/sw.js' || pathname === '/_') {
    res.writeHead(204);
    return res.end();
  }

  if (req.method === 'GET' && (pathname === '/icons/cards-assets.json' || pathname === '/api/cards/assets')) {
    return sendJson(res, 200, externalCardsAssets || { ok: true, tiers: {} });
  }

  if (req.method === 'GET' && (pathname.startsWith('/icons/') || pathname.startsWith('/public/'))) {
    const safeRel = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    const fullDiskPath = path.join(__dirname, safeRel);
    if (fullDiskPath.startsWith(__dirname) && fs.existsSync(fullDiskPath) && fs.statSync(fullDiskPath).isFile()) {
      const ext = path.extname(fullDiskPath).toLowerCase();
      const mimeMap = { '.svg': 'image/svg+xml; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.json': 'application/json; charset=utf-8', '.mp3': 'audio/mpeg' };
      res.writeHead(200, { 'Content-Type': mimeMap[ext] || 'application/octet-stream', 'Cache-Control': 'public, max-age=3600' });
      return res.end(fs.readFileSync(fullDiskPath));
    }
  }

  if (req.method === 'GET' && (pathname === '/brand-icon.png' || pathname === '/favicon.ico')) {
    const iconFile = resolveBrandIconPath();
    if (iconFile) {
      try {
        const ext = path.extname(iconFile).toLowerCase();
        const mime = ext === '.svg' ? 'image/svg+xml; charset=utf-8' : ext === '.png' ? 'image/png' : 'image/jpeg';
        return res.end(fs.readFileSync(iconFile), res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'public, max-age=86400' }));
      } catch (_) {}
    }
    res.writeHead(204);
    return res.end();
  }

  if (req.method === 'GET' && pathname === '/manifest.json') {
    return sendJson(res, 200, {
      name: store.live.appName,
      short_name: 'سند',
      start_url: '/',
      display: 'standalone',
      background_color: '#060f1c',
      theme_color: '#0d1b30',
      icons: [{ src: '/brand-icon.png', sizes: '192x192', type: 'image/jpeg', purpose: 'any' }]
    });
  }

  if (req.method === 'GET' && pathname === '/api/admin/subscribers-stats') {
    if (!isAdminAuth(req, parsedUrl)) return sendJson(res, 403, { ok: false, error: 'غير مصرح' });
    const cards = getAllIssuedCards();
    return sendJson(res, 200, {
      ok: true, releaseVersion: RELEASE_VERSION, releaseCode: RELEASE_CODE,
      subscribersCount: cards.length, issuedCodesTotal: Number(store.issuedCodesTotal || 0),
      failedAttemptsCount: Number(store.failedAttemptsCount || 0),
      uniqueAccounts: Object.keys(store.cardsRegistry || {}).length,
      usersCount: store.usersCount, cards: cards.slice(-80), updatedAt: new Date().toISOString()
    });
  }

  if (req.method === 'GET' && (pathname === '/admin' || pathname === '/admin/login' || pathname === '/admin/dashboard' || pathname === '/owner' || pathname === '/dashboard')) {
    const qKey = parsedUrl.searchParams.get('key') || parsedUrl.searchParams.get('passcode');
    if (safeEqual(qKey, ADMIN_PASSCODE)) {
      const token = crypto.randomBytes(24).toString('hex');
      adminSessions.add(token);
      return sendHtml(res, 200, renderAdminConsoleView({ model: store.sandbox, authed: true }), { 'Set-Cookie': `sanad_admin=${token}; Path=/; HttpOnly; SameSite=Lax` });
    }
    return sendHtml(res, 200, renderAdminConsoleView({ model: store.sandbox, authed: isAdminAuth(req, parsedUrl) }));
  }

  if (req.method === 'POST' && pathname === '/api/admin/login') {
    const body = await readJsonBody(req);
    if (safeEqual(String(body.passcode || body.key || '').trim(), ADMIN_PASSCODE)) {
      const token = crypto.randomBytes(24).toString('hex');
      adminSessions.add(token);
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': `sanad_admin=${token}; Path=/; HttpOnly; SameSite=Lax` });
    }
    logErrorAttempt('admin_login', 'محاولة دخول إدارة بكلمة سر غير صحيحة');
    return sendJson(res, 401, { ok: false, error: 'كلمة سر الإدارة غير صحيحة' });
  }

  if (req.method === 'POST' && pathname === '/api/admin/logout') {
    const cookies = parseCookies(req);
    if (cookies.sanad_admin) adminSessions.delete(cookies.sanad_admin);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': 'sanad_admin=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax' });
  }

  if (req.method === 'POST' && pathname === '/api/admin/action') {
    if (!isAdminAuth(req, parsedUrl)) return sendJson(res, 403, { ok: false, error: 'غير مصرح' });
    const body = await readJsonBody(req);
    const action = String(body.action || '').trim();
    const s = store.sandbox;

    if (action === 'revoke_card' || action === 'unrevoke_card' || action === 'regenerate_card_code') {
      const targetNum = String(body.cardNumber || '').trim();
      let updatedCard = null;
      Object.values(store.cardsRegistry || {}).forEach((list) => {
        if (Array.isArray(list)) list.forEach((c) => {
          if (c.number === targetNum) {
            if (action === 'revoke_card') c.revoked = true;
            if (action === 'unrevoke_card') c.revoked = false;
            if (action === 'regenerate_card_code') { c.activationCode = String(crypto.randomInt(10000000, 100000000)); store.issuedCodesTotal += 1; }
            updatedCard = c;
          }
        });
      });
      if (!updatedCard) return sendJson(res, 404, { ok: false, message: 'البطاقة غير موجودة.' });
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: `تم تحديث البطاقة ${targetNum}.` });
    }

    if (action === 'send_subscribers_report_now') {
      const rep = await runDailySubscribersReport({ targetEmail: String(body.targetEmail || '').trim(), trigger: 'manual_admin' });
      return sendJson(res, 200, { ok: true, report: rep, message: `تم إنشاء التقرير إلى ${rep.recipient}` });
    }
    if (action === 'publish_sandbox_to_live') {
      pushSnapshot('لقطة تلقائية قبل الترحيل للعملاء', store.live);
      store.live = cloneData(s);
      store.stagedSections = {};
      store.lastPublishedAt = new Date().toISOString();
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم الترحيل للعملاء.' });
    }
    if (action === 'sync_sandbox_from_live') {
      store.sandbox = cloneData(store.live);
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تمت مزامنة التجريبي من العملاء.' });
    }
    if (action === 'toggle_require_code') { s.requireCodeForMessaging = !s.requireCodeForMessaging; store.live.requireCodeForMessaging = s.requireCodeForMessaging; markDirty(true); return sendJson(res, 200, { ok: true, message: 'تم التحديث.' }); }
    if (action === 'toggle_chat_lock') { s.chatLocked = !s.chatLocked; store.live.chatLocked = s.chatLocked; markDirty(true); return sendJson(res, 200, { ok: true, message: 'تم التحديث.' }); }
    if (action === 'toggle_calls_lock') { s.callsLocked = !s.callsLocked; store.live.callsLocked = s.callsLocked; markDirty(true); return sendJson(res, 200, { ok: true, message: 'تم التحديث.' }); }
    if (action === 'toggle_maintenance') { s.maintenanceMode = !s.maintenanceMode; store.live.maintenanceMode = s.maintenanceMode; markDirty(true); return sendJson(res, 200, { ok: true, message: 'تم التحديث.' }); }
    return sendJson(res, 400, { ok: false, message: 'إجراء غير معروف' });
  }

  if (req.method === 'GET' && pathname === '/api/market/quotes') {
    let usdSar = '3.7500', usdAed = '3.6725', eurUsd = '1.0850';
    try {
      const fx = await fetchJsonRemote('https://open.er-api.com/v6/latest/USD');
      if (fx && fx.rates) {
        if (fx.rates.SAR) usdSar = Number(fx.rates.SAR).toFixed(4);
        if (fx.rates.AED) usdAed = Number(fx.rates.AED).toFixed(4);
        if (fx.rates.EUR) eurUsd = (1 / Number(fx.rates.EUR)).toFixed(4);
      }
    } catch (_) {}
    return sendJson(res, 200, {
      ok: true, status: 'بيانات البورصة العالمية كاملة.',
      items: [
        { name: 'النفط الخام (برنت)', nameEn: 'Brent Crude Oil', price: '$74.20' },
        { name: 'الذهب (XAU)', nameEn: 'Gold (XAU)', price: '$2,685.00' },
        { name: 'الفضة (XAG)', nameEn: 'Silver (XAG)', price: '$31.15' },
        { name: 'USD / SAR', nameEn: 'USD / SAR', price: usdSar },
        { name: 'USD / AED', nameEn: 'USD / AED', price: usdAed },
        { name: 'EUR / USD', nameEn: 'EUR / USD', price: eurUsd }
      ]
    });
  }

  if (req.method === 'GET' && pathname === '/api/weather') {
    try {
      const w = await fetchJsonRemote('https://api.open-meteo.com/v1/forecast?latitude=15.3694&longitude=44.1910&current_weather=true');
      const cw = w && w.current_weather;
      if (cw) return sendJson(res, 200, { ok: true, status: 'محدّث.', cards: [{ label: 'درجة الحرارة', labelEn: 'Temperature', value: `${cw.temperature}°C` }, { label: 'سرعة الرياح', labelEn: 'Wind Speed', value: `${cw.windspeed} km/h` }] });
    } catch (_) {}
    return sendJson(res, 200, { ok: true, status: 'مرجعي.', cards: [{ label: 'درجة الحرارة', labelEn: 'Temperature', value: '24°C' }, { label: 'سرعة الرياح', labelEn: 'Wind Speed', value: '12 km/h' }] });
  }

  if (req.method === 'GET' && pathname === '/api/prayers') {
    try {
      const data = await fetchJsonRemote('https://api.aladhan.com/v1/timings?latitude=15.3694&longitude=44.1910&method=4');
      const t = data && data.data && data.data.timings;
      if (t) return sendJson(res, 200, { ok: true, status: 'محدّث.', times: [{ label: 'الفجر', labelEn: 'Fajr', time: t.Fajr }, { label: 'الظهر', labelEn: 'Dhuhr', time: t.Dhuhr }, { label: 'العصر', labelEn: 'Asr', time: t.Asr }, { label: 'المغرب', labelEn: 'Maghrib', time: t.Maghrib }, { label: 'العشاء', labelEn: 'Isha', time: t.Isha }] });
    } catch (_) {}
    return sendJson(res, 200, { ok: true, status: 'مرجعي.', times: [{ label: 'الفجر', labelEn: 'Fajr', time: '05:05' }, { label: 'الظهر', labelEn: 'Dhuhr', time: '12:02' }, { label: 'العصر', labelEn: 'Asr', time: '15:18' }, { label: 'المغرب', labelEn: 'Maghrib', time: '17:40' }, { label: 'العشاء', labelEn: 'Isha', time: '19:10' }] });
  }

  if (req.method === 'POST' && pathname === '/api/ai/ask') {
    const body = await readJsonBody(req);
    return sendJson(res, 200, { ok: true, answer: buildAiAnswer(body.question, body.lang) });
  }

  if (req.method === 'POST' && pathname === '/api/cards/issue') {
    const body = await readJsonBody(req);
    const holderName = String(body.name || 'مستخدم سند').trim().slice(0, 80) || 'مستخدم سند';
    const phone = String(body.phone || 'guest').trim().slice(0, 40) || 'guest';
    const email = String(body.email || '').trim().slice(0, 120);
    const region = String(body.region || 'GLOBAL').trim().toUpperCase().slice(0, 12) || 'GLOBAL';
    const tierSpec = getTierSpec(body.tier);
    const maxCap = Number(store.live.maxNumbersPerUser || 10);
    const existingList = Array.isArray(store.cardsRegistry[phone]) ? store.cardsRegistry[phone] : [];

    if (existingList.length >= maxCap) return sendJson(res, 409, { ok: false, error: `تم بلوغ الحد الأقصى وهو ${maxCap} بطاقات.` });

    const generated = generateCardNumberAndCode(`${phone}:${holderName}`, tierSpec.tier, body.customNumber);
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
      image: tierSpec.image,
      number: generated.number,
      activationCode: generated.activationCode,
      revoked: false,
      issuedAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + CODE_TTL_MS).toISOString()
    };

    existingList.push(card);
    store.cardsRegistry[phone] = existingList;
    store.issuedCodesTotal += 1;
    logAudit('card_issued', `إصدار ${card.refId} · ${card.number} · ${tierSpec.simCode}`);
    markDirty(true);
    return sendJson(res, 200, { ok: true, card });
  }

  if (req.method === 'POST' && pathname === '/api/cards/verify') {
    const body = await readJsonBody(req);
    const numVal = String(body.number || '').replace(/\D/g, '').trim();
    const codeVal = String(body.activationCode || '').replace(/\D/g, '').trim();
    if (!/^\d{8}$/.test(codeVal)) {
      logErrorAttempt('card_verify', 'محاولة تحقق بكود غير مكون من 8 أرقام');
      return sendJson(res, 400, { ok: false, error: 'كود التفعيل يجب أن يتكون من 8 أرقام.' });
    }
    const card = findCardByNumberOrCode(numVal, codeVal);
    if (!card || !safeEqual(card.activationCode, codeVal)) {
      logErrorAttempt('card_verify', `فشل تحقق الكود للرقم ${numVal || codeVal}`);
      return sendJson(res, 401, { ok: false, error: 'رقم الشريحة أو كود التفعيل غير صحيح.' });
    }
    if (card.revoked) return sendJson(res, 403, { ok: false, error: 'هذه الشريحة موقوفة من الإدارة.' });
    return sendJson(res, 200, { ok: true, card });
  }

  if (req.method === 'GET' && pathname === '/api/cards/lookup') {
    const phoneQuery = String(parsedUrl.searchParams.get('phone') || '').trim();
    const q = String(parsedUrl.searchParams.get('q') || '').replace(/\D/g, '').trim() || String(parsedUrl.searchParams.get('q') || '').trim().toUpperCase();
    if (phoneQuery && Array.isArray(store.cardsRegistry[phoneQuery]) && store.cardsRegistry[phoneQuery].length) {
      const list = store.cardsRegistry[phoneQuery];
      const matched = q ? list.find((c) => c.refId === q || c.activationCode === q || c.number === q) || list[list.length - 1] : list[list.length - 1];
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

  if (req.method === 'GET' && pathname === '/api/messages') {
    const sanitized = store.live.messages.slice(-60).map((m) => {
      const isPriv = Boolean(m.isPrivateAdmin || isSpecialAdminNumber(m.sender));
      return { id: m.id, sender: isPriv ? 'خاص' : m.sender, isPrivateAdmin: isPriv, text: m.text, attachment: m.attachment || '', status: m.status || 'read', ts: m.ts };
    });
    return sendJson(res, 200, { ok: true, locked: store.live.chatLocked, messages: sanitized });
  }

  if (req.method === 'POST' && pathname === '/api/messages') {
    if (store.live.chatLocked) return sendJson(res, 423, { ok: false, error: 'الرسائل مقفلة' });
    const body = await readJsonBody(req);
    const text = String(body.text || '').trim();
    const attachment = String(body.attachment || '').trim().slice(0, 300);
    const rawSender = String(body.sender || 'مستخدم سند').trim().slice(0, 40) || 'مستخدم سند';
    const isPriv = Boolean(body.isPrivateAdmin) || isSpecialAdminNumber(rawSender);
    if (!text && !attachment) return sendJson(res, 400, { ok: false, error: 'الرسالة فارغة' });
    const msg = { id: createId('msg'), sender: isPriv ? 'خاص' : rawSender, isPrivateAdmin: isPriv, text: (text || 'مرفق').slice(0, 1000), attachment, status: 'read', ts: new Date().toISOString() };
    store.live.messages.push(msg);
    if (store.live.messages.length > 120) store.live.messages = store.live.messages.slice(-120);
    markDirty(true);
    return sendJson(res, 200, { ok: true, message: msg });
  }

  if (req.method === 'POST' && pathname === '/api/messages/undo') {
    if (store.live.messages.length > 0) { store.live.messages.pop(); markDirty(true); }
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'DELETE' && pathname === '/api/messages') {
    store.live.messages = [];
    markDirty(true);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'DELETE' && pathname.startsWith('/api/messages/')) {
    const id = pathname.slice('/api/messages/'.length);
    store.live.messages = store.live.messages.filter((m) => m.id !== id);
    markDirty(true);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'GET' && pathname === '/api/calls') {
    return sendJson(res, 200, { ok: true, locked: store.live.callsLocked, calls: store.live.calls.slice(-30) });
  }

  if (req.method === 'POST' && pathname === '/api/calls') {
    if (store.live.callsLocked) return sendJson(res, 423, { ok: false, error: 'المكالمات مقفلة' });
    const body = await readJsonBody(req);
    const call = {
      id: createId('call'),
      target: String(body.target || 'عقدة الصوت الذكي').trim().slice(0, 80) || 'عقدة الصوت الذكي',
      type: String(body.type || 'مكالمة صوتية بمعالجة ذكية').trim().slice(0, 80) || 'مكالمة صوتية بمعالجة ذكية',
      status: String(body.status || 'متصل الآن').trim().slice(0, 40) || 'متصل الآن',
      ts: new Date().toISOString()
    };
    store.live.calls.push(call);
    if (store.live.calls.length > 60) store.live.calls = store.live.calls.slice(-60);
    markDirty(true);
    return sendJson(res, 200, { ok: true, call });
  }

  if (req.method === 'GET' && pathname === '/') {
    store.usersCount += 1;
    markDirty(false);
    return sendHtml(res, 200, renderClientView({ model: store.live }));
  }

  return sendJson(res, 404, { ok: false, error: 'Not Found', path: pathname });
});

process.on('SIGTERM', () => { saveStoreNow(); process.exit(0); });
process.on('SIGINT', () => { saveStoreNow(); process.exit(0); });

server.listen(PORT, HOST, () => {
  console.log(`Sanad server ${RELEASE_VERSION} (${RELEASE_CODE}) listening on http://${HOST}:${PORT}`);
});
