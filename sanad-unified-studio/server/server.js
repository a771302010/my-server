'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const express = require('express');

const app = express();

// ============================================================================
// 1. إعدادات الأمان والطلبات الأساسية
// ============================================================================
const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = __dirname;
const REPO_ROOT = path.resolve(ROOT_DIR, '..', '..');
const REPO_PUBLIC_DIR = path.join(REPO_ROOT, 'public');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const BACKUPS_DIR = path.join(REPO_ROOT, 'sanad-backups');
const STORE_FILE_PATH = path.resolve(
  process.env.SANAD_STORE_PATH || path.join(ROOT_DIR, 'sanad-store.json')
);

const OTP_TTL_MS = 5 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_PER_WINDOW = 40;

const TIER_PREFIXES = {
  POP: '881',
  BET: '882',
  T3: '888',
  VIP: '8888'
};

app.disable('x-powered-by');
app.use(express.json({ limit: '25mb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  next();
});

// ============================================================================
// 2. حالة منظومة سند والبث والعملاء والتخزين
// ============================================================================
const otpSessions = new Map();
const reservedCards = new Set(['88142910', '88881234']);

const activeCards = new Map([
  [
    '88142910',
    {
      cardNumber: '88142910',
      subscriberName: 'مشترك سند 88142910',
      tier: 'POP',
      segment: 'STANDARD',
      active: true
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
const wsClients = new Set();

const radioBroadcastState = {
  anchorStartedAt: Date.now(),
  activeFile: 'sanad-live-stream',
  channels: [
    {
      id: 'sanad-main-wave',
      category: 'sanad',
      name: 'راديو سند -- البث المتواصل',
      sub: 'بث إذاعي متواصل يتكرر تلقائياً عبر النظام',
      country: 'الدولي / اليمن',
      frequency: 'بث رقمي / قمر صناعي معتمد',
      partnerName: 'راديو سند -- البث المركزي',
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
    callingEnabled: true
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
      createdAt: new Date().toISOString()
    }
  ],
  callSignals: [],
  smartPoll: {
    id: 'poll-sanad-1',
    questionAr: 'ما القناة أو الخدمة التي تفضل تطويرها أولاً في منظومة سند؟',
    options: [
      { id: 'opt-radio', labelAr: 'راديو سند الدولي (24/7)', votes: 12 },
      { id: 'opt-chat', labelAr: 'المحادثات والمكالمات المشفرة', votes: 18 },
      { id: 'opt-travel', labelAr: 'مكتب السفر والخدمات الذكية', votes: 7 }
    ]
  }
};

let saveTimer = null;

function ensureDir(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  } catch (_) {}
}

function resolveSafeRepoPath(relPath = '') {
  const cleaned = String(relPath || '').replace(/^[/\\]+/, '');
  const resolved = path.resolve(REPO_ROOT, cleaned);
  const rootWithSep = REPO_ROOT.endsWith(path.sep) ? REPO_ROOT : REPO_ROOT + path.sep;
  if (resolved !== REPO_ROOT && !resolved.startsWith(rootWithSep)) {
    return null;
  }
  return resolved;
}

function saveAuditBackup(tagName, dataObj) {
  try {
    ensureDir(BACKUPS_DIR);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeTag = String(tagName || 'audit').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filePath = path.join(BACKUPS_DIR, `${stamp}_${safeTag}.json`);
    fs.writeFileSync(filePath, JSON.stringify(dataObj, null, 2), 'utf8');
    return filePath;
  } catch (_) {
    return null;
  }
}

function buildStoreSnapshot() {
  return {
    savedAt: new Date().toISOString(),
    reservedCards: Array.from(reservedCards),
    activeCards: Array.from(activeCards.entries()),
    radioBroadcastState,
    clientHubState
  };
}

function writeStoreNow() {
  try {
    ensureDir(path.dirname(STORE_FILE_PATH));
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
          messagingEnabled: data.clientHubState.protocolConfig.messagingEnabled !== false,
          callingEnabled: data.clientHubState.protocolConfig.callingEnabled !== false
        };
      }
      if (data.clientHubState.maintenance && typeof data.clientHubState.maintenance === 'object') {
        clientHubState.maintenance = {
          enabled: Boolean(data.clientHubState.maintenance.enabled),
          messageAr: String(data.clientHubState.maintenance.messageAr || '')
        };
      }
      if (Array.isArray(data.clientHubState.messages) && data.clientHubState.messages.length) {
        clientHubState.messages = data.clientHubState.messages.slice(-300);
      }
      if (Array.isArray(data.clientHubState.callSignals)) {
        clientHubState.callSignals = data.clientHubState.callSignals.slice(-100);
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

// ============================================================================
// 3. الوحدات الاختيارية والصلاحيات وحالة التشغيل
// ============================================================================
const onboardingCandidates = [
  path.join(REPO_PUBLIC_DIR, 'client.html'),
  path.join(REPO_ROOT, 'client.html'),
  path.join(PUBLIC_DIR, 'client.html'),
  path.join(ROOT_DIR, 'client.html'),
  path.join(REPO_PUBLIC_DIR, 'onboarding.html'),
  path.join(PUBLIC_DIR, 'onboarding.html'),
  path.join(ROOT_DIR, 'onboarding.html'),
  path.join(REPO_PUBLIC_DIR, 'index.html'),
  path.join(REPO_ROOT, 'index.html'),
  path.join(PUBLIC_DIR, 'index.html'),
  path.join(ROOT_DIR, 'index.html')
];

const studioCandidates = [
  path.join(ROOT_DIR, '..', 'studio-web', 'studio.html'),
  path.join(ROOT_DIR, '..', 'studio-web', 'studio-v28-index.html'),
  path.join(REPO_ROOT, 'Sanad-studio-v27', 'index.html'),
  path.join(REPO_ROOT, 'sanad-studio.html')
];

const guardCandidates = [
  path.join(REPO_ROOT, 'sanad-guard', 'guard-core.js'),
  path.join(ROOT_DIR, 'sanad-guard', 'guard-core.js')
];

const repoAuditCandidates = [
  path.join(REPO_ROOT, 'sanad-guard', 'repo-audit.js'),
  path.join(ROOT_DIR, 'sanad-guard', 'repo-audit.js')
];

const selfTestCandidates = [
  path.join(REPO_ROOT, 'sanad-guard', 'self-test.js'),
  path.join(ROOT_DIR, 'sanad-guard', 'self-test.js')
];

function findFirstExistingFile(candidates) {
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

function loadOptionalModule(relCandidates, exportName) {
  for (const candidate of relCandidates) {
    if (fs.existsSync(candidate)) {
      try {
        const mod = require(candidate);
        if (exportName && typeof mod[exportName] === 'function') {
          return mod[exportName];
        }
        return mod;
      } catch (_) {}
    }
  }
  return null;
}

const createGuardCoreFn = loadOptionalModule(guardCandidates, 'createGuardCore');
const buildRepoAuditReportFn = loadOptionalModule(repoAuditCandidates, 'buildRepoAuditReport');
const runSanadSelfTestFn = loadOptionalModule(selfTestCandidates, 'runSanadSelfTest');

const activeAdminPin = String(process.env.SANAD_ADMIN_PIN || 'SANAD-ADMIN-0088').trim();
const sanadGuard =
  typeof createGuardCoreFn === 'function'
    ? createGuardCoreFn({
        baseDir: REPO_ROOT,
        adminPin: activeAdminPin
      })
    : null;

function isAuthorizedAdmin(req, body = {}) {
  const providedPin = String(
    (body && body.adminPin) ||
      req.headers['x-sanad-admin-pin'] ||
      (req.headers.authorization || '').replace(/^Bearer\s+/i, '') ||
      ''
  ).trim();

  if (providedPin && providedPin === activeAdminPin) {
    return true;
  }

  if (sanadGuard && typeof sanadGuard.authorize === 'function') {
    const guarded = sanadGuard.authorize(req, body, ['admin']);
    if (guarded && guarded.ok) return true;
  }

  return false;
}

function getResolvedStudioPath() {
  return findFirstExistingFile(studioCandidates);
}

function getRuntimeFlags() {
  const hasGithubEnv = Boolean(String(process.env.GITHUB_TOKEN || '').trim());
  const hasGeminiEnv = Boolean(String(process.env.GEMINI_API_KEY || '').trim());
  const resolvedStudio = getResolvedStudioPath();

  return {
    geminiConfigured: hasGeminiEnv,
    githubConfigured: hasGithubEnv,
    githubAuthSource: hasGithubEnv ? 'env' : 'none',
    studioHtmlFound: Boolean(resolvedStudio),
    guardLoaded: Boolean(sanadGuard),
    repoAuditLoaded: typeof buildRepoAuditReportFn === 'function',
    selfTestLoaded: typeof runSanadSelfTestFn === 'function'
  };
}

// ============================================================================
// 4. WebSocket مدمج والأمان والبطاقات والـ OTP
// ============================================================================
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

function resolveHtmlFile(filename) {
  const safeName = path.basename(String(filename || ''));
  if (!safeName || safeName !== filename) return null;

  const candidateDirs = [
    REPO_PUBLIC_DIR,
    PUBLIC_DIR,
    ROOT_DIR,
    path.resolve(ROOT_DIR, 'studio-web'),
    path.resolve(ROOT_DIR, '..', 'public'),
    path.resolve(ROOT_DIR, '..'),
    path.resolve(ROOT_DIR, '..', 'studio-web'),
    REPO_ROOT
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

function sendHtmlNoCache(res, filePath) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  return res.sendFile(filePath);
}

// ============================================================================
// 5. قوالب HTML الاحتياطية وواجهة الإدارة المركزية
// ============================================================================
function buildSanadBrandHtml() {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>سند — منظومة اتصال رقمية ذكية</title>
  <style>
    :root{--bg:#070d18;--border:#22385e;--gold:#d9b36c;--accent:#2ec4b6;--text:#f1f5f9;--muted:#9fb2cc}
    *{box-sizing:border-box}
    html,body{margin:0;padding:0;overflow-x:hidden;min-height:100vh}
    body{display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(circle at 50% 15%,rgba(46,196,182,0.14),transparent 55%),radial-gradient(circle at 80% 85%,rgba(217,179,108,0.12),transparent 50%),var(--bg);color:var(--text);font-family:system-ui,-apple-system,sans-serif}
    .shell{width:100%;max-width:460px;background:linear-gradient(180deg,rgba(16,29,52,0.96),rgba(10,19,36,0.98));border:1px solid var(--border);border-radius:20px;padding:30px 24px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.45)}
    .emblem{display:inline-flex;align-items:center;justify-content:center;width:68px;height:68px;border-radius:18px;margin-bottom:14px;border:1px solid rgba(217,179,108,0.45);background:rgba(217,179,108,0.08);color:var(--gold);font-size:30px;font-weight:800}
    .brand-title{margin:0;font-size:34px;font-weight:900;color:#f8fafc}
    .brand-en{margin-top:4px;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:var(--gold);font-weight:700}
    .tagline{margin:14px 0 12px;font-size:15px;line-height:1.75;color:var(--text);font-weight:600}
    .sub{margin:0;font-size:13px;line-height:1.7;color:var(--muted)}
    .status-pill{margin-top:20px;display:inline-flex;align-items:center;gap:8px;padding:7px 14px;border-radius:999px;font-size:12px;color:#9ef3ea;background:rgba(46,196,182,0.1);border:1px solid rgba(46,196,182,0.28)}
    .dot{width:8px;height:8px;border-radius:50%;background:var(--accent)}
  </style>
</head>
<body>
  <main class="shell">
    <div class="emblem" aria-hidden="true">س</div>
    <h1 class="brand-title">سند</h1>
    <div class="brand-en">SANAD SYSTEM</div>
    <p class="tagline">منظومة اتصال رقمية ذكية عابرة للحدود</p>
    <p class="sub">اتصال آمن ومستقر عبر الفضاء الرقمي والأقمار الصناعية بهوية موحدة بلا حدود.</p>
    <div class="status-pill"><span class="dot"></span><span>المنظومة نشطة وجاهزة</span></div>
  </main>
</body>
</html>`;
}

function buildStudioShellHtml() {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>استوديو سند الموحد — Sanad Unified Studio</title>
  <style>
    html,body{margin:0;padding:0;overflow-x:hidden;font-family:system-ui,-apple-system,sans-serif;background:#09111e;color:#eef4fb}
    .box{max-width:680px;margin:24px auto;background:#101c31;border:1px solid #24385c;border-radius:16px;padding:24px}
    h1{margin:0 0 8px;font-size:22px;color:#f8fafc}
    .en{color:#d9b36c;font-size:12px;letter-spacing:2px;margin-bottom:14px}
    p{color:#a8bdd6;line-height:1.7;margin:0 0 16px}
  </style>
</head>
<body>
  <div class="box">
    <h1>استوديو سند الموحد</h1>
    <div class="en">SANAD UNIFIED STUDIO</div>
    <p>تعذر العثور على ملف studio.html المرجعي؛ تأكد من وجوده في sanad-unified-studio/studio-web/studio.html.</p>
  </div>
</body>
</html>`;
}

function buildAdminHtml() {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>الإدارة المركزية — منظومة سند</title>
  <style>
    html,body{margin:0;padding:0;overflow-x:hidden;font-family:system-ui,-apple-system,sans-serif;background:#0b1220;color:#e6eef8}
    body{padding:16px}
    .card{background:#121c30;border:1px solid #243554;border-radius:14px;padding:18px;max-width:800px;margin:0 auto}
    h1{margin:0 0 8px;font-size:20px}
    p{margin:0 0 14px;color:#9fb2cc;font-size:14px;line-height:1.6}
    .signals{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:12px;font-size:12px;color:#cbd5e1}
    .sig{display:inline-flex;align-items:center;gap:6px;background:#0b1220;border:1px solid #233859;border-radius:999px;padding:5px 10px;font-weight:600}
    .sig .dot{width:8px;height:8px;border-radius:50%;background:#64748b}
    .sig.ok{color:#6ee7b7;border-color:rgba(34,197,94,0.45)}
    .sig.ok .dot{background:#22c55e;box-shadow:0 0 8px rgba(34,197,94,0.8)}
    .sig.warn{color:#fcd34d;border-color:rgba(245,158,11,0.45)}
    .sig.warn .dot{background:#f59e0b;box-shadow:0 0 8px rgba(245,158,11,0.8)}
    .sig.err{color:#fca5a5;border-color:rgba(239,68,68,0.45)}
    .sig.err .dot{background:#ef4444;box-shadow:0 0 8px rgba(239,68,68,0.8)}
    .nav-row{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}
    .nav-btn{background:#192b47;color:#e6eef8;text-decoration:none;border:1px solid #2c4770;border-radius:8px;padding:8px 12px;font-size:13px}
    .nav-btn.render{background:#1b365d;border-color:#3869ad}
    .row{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
    input{flex:1;min-width:180px;background:#0b1220;color:#fff;border:1px solid #2d4268;border-radius:8px;padding:10px}
    button{background:#1d6f5c;color:#fff;border:none;border-radius:8px;padding:10px 14px;cursor:pointer}
    button.sec{background:#214b69}
    button.warn{background:#5d471d}
    button.info{background:#342d66}
    pre{background:#090f1a;color:#8fd8c7;border:1px solid #1e2e4a;border-radius:10px;padding:12px;font-size:12px;overflow:auto;max-height:360px}
  </style>
</head>
<body>
  <div class="card">
    <h1>الإدارة المركزية — منظومة سند</h1>
    <p>تنقل سريع بين واجهات المنظومة، وأدخل رمز الإدارة لإجراء المطابقة أو الفحص أو النسخة الاحتياطية أو فحص الحالة.</p>
    <div class="signals">
      <span id="sigServer" class="sig"><span class="dot"></span><span id="sigServerTxt">السيرفر: جاري الفحص...</span></span>
      <span id="sigStudio" class="sig"><span class="dot"></span><span id="sigStudioTxt">الاستوديو: جاري الفحص...</span></span>
      <span id="sigGithub" class="sig"><span class="dot"></span><span id="sigGithubTxt">GitHub: جاري الفحص...</span></span>
    </div>
    <div class="nav-row">
      <a class="nav-btn" href="/">واجهة سند (/)</a>
      <a class="nav-btn" href="/client">بوابة العملاء (/client)</a>
      <a class="nav-btn" href="/studio">استوديو سند (/studio)</a>
      <a class="nav-btn render" href="https://dashboard.render.com" target="_blank" rel="noopener noreferrer">لوحة Render</a>
    </div>
    <div class="row">
      <input id="adminPinInput" type="password" placeholder="رمز الإدارة (مطابق لـ SANAD_ADMIN_PIN)" />
      <button class="info" onclick="fetchStatus()">حالة الخادم</button>
      <button class="sec" onclick="fetchAudit()">تقرير المطابقة</button>
      <button onclick="runSelfTest()">فحص تلقائي</button>
      <button class="warn" onclick="runBackupSnapshot()">نسخة احتياطية</button>
    </div>
    <pre id="outBox">جاهز...</pre>
  </div>
  <script>
    const PIN_STORAGE_KEY = "sanad_admin_pin_v1";
    const pinInput = document.getElementById("adminPinInput");
    try {
      const savedPin = localStorage.getItem(PIN_STORAGE_KEY);
      if (savedPin && pinInput) pinInput.value = savedPin;
    } catch (_) {}
    pinInput?.addEventListener("input", () => {
      try {
        localStorage.setItem(PIN_STORAGE_KEY, pinInput.value);
      } catch (_) {}
    });

    function setSignal(elId, txtId, mode, text) {
      const el = document.getElementById(elId);
      const txt = document.getElementById(txtId);
      if (el) el.className = "sig " + mode;
      if (txt) txt.textContent = text;
    }

    async function refreshLiveSignals() {
      try {
        const res = await fetch("/api/health");
        const data = await res.json();
        setSignal("sigServer", "sigServerTxt", data.ok ? "ok" : "err", data.ok ? "السيرفر متصل" : "تنبيه في السيرفر");
        setSignal(
          "sigStudio",
          "sigStudioTxt",
          data.studioHtmlFound ? "ok" : "err",
          data.studioHtmlFound ? "ملف الاستوديو جاهز" : "ملف الاستوديو غير موجود"
        );
        setSignal(
          "sigGithub",
          "sigGithubTxt",
          data.githubConfigured ? "ok" : "warn",
          data.githubConfigured ? "توكن GitHub جاهز" : "توكن GitHub غير مضبوط"
        );
      } catch (_) {
        setSignal("sigServer", "sigServerTxt", "err", "تعذر الاتصال بالسيرفر");
        setSignal("sigStudio", "sigStudioTxt", "err", "الاستوديو: غير متاح");
        setSignal("sigGithub", "sigGithubTxt", "err", "GitHub: غير متاح");
      }
    }

    function getPin() {
      return document.getElementById("adminPinInput").value.trim();
    }

    async function fetchStatus() {
      const out = document.getElementById("outBox");
      out.textContent = "جاري جلب حالة الخادم...";
      try {
        const res = await fetch("/api/admin/status", {
          headers: { "x-sanad-admin-pin": getPin() },
        });
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
      } catch (e) {
        out.textContent = "خطأ: " + e.message;
      }
    }

    async function fetchAudit() {
      const out = document.getElementById("outBox");
      out.textContent = "جاري جلب تقرير المطابقة...";
      try {
        const res = await fetch("/api/admin/repo-audit", {
          headers: { "x-sanad-admin-pin": getPin() },
        });
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
      } catch (e) {
        out.textContent = "خطأ: " + e.message;
      }
    }

    async function runSelfTest() {
      const out = document.getElementById("outBox");
      out.textContent = "جاري تشغيل الفحص التلقائي...";
      try {
        const res = await fetch("/api/admin/run-self-test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ adminPin: getPin() }),
        });
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
      } catch (e) {
        out.textContent = "خطأ: " + e.message;
      }
    }

    async function runBackupSnapshot() {
      const out = document.getElementById("outBox");
      out.textContent = "جاري أخذ نسخة احتياطية...";
      try {
        const res = await fetch("/api/admin/backup-snapshot", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ adminPin: getPin() }),
        });
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
      } catch (e) {
        out.textContent = "خطأ: " + e.message;
      }
    }

    refreshLiveSignals();
  </script>
</body>
</html>`;
}

// ============================================================================
// 6. خدمات Gemini والبطاقات والرسائل والمكالمات والراديو والاستوديو
// ============================================================================
async function callGeminiApi({ message, history, imageBase64, imageMimeType, apiKey }) {
  const key = String(apiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!key) {
    return {
      ok: false,
      status: 400,
      error: 'مفتاح GEMINI_API_KEY غير مضبوط في متغيرات البيئة على الخادم.'
    };
  }

  if (typeof fetch !== 'function') {
    return {
      ok: false,
      status: 500,
      error: 'بيئة Node لا تدعم fetch المباشر.'
    };
  }

  const hasArabic = /[\u0600-\u06FF]/.test(String(message || ''));
  const systemInstructionText = hasArabic
    ? 'أنت مساعد تقني وهندسي لمنظومة سند. أجب دائماً باللغة العربية الفصحى الواضحة والدقيقة عندما يكتب المستخدم بالعربية.'
    : 'You are a technical and engineering assistant for Sanad System. Reply clearly and concisely.';

  const parts = [];
  if (message) {
    parts.push({ text: message });
  }

  if (imageBase64) {
    const match = String(imageBase64).match(/^data:([^;]+);base64,(.+)$/);
    const mimeType = match ? match[1] : imageMimeType || 'image/jpeg';
    const base64Data = match ? match[2] : String(imageBase64);
    parts.push({
      inlineData: {
        mimeType,
        data: base64Data
      }
    });
  }

  const contents = [];
  if (Array.isArray(history)) {
    for (const item of history.slice(-8)) {
      if (item && typeof item.text === 'string' && item.text.trim()) {
        contents.push({
          role: item.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: item.text }]
        });
      }
    }
  }
  contents.push({ role: 'user', parts });

  const modelName = String(process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(key)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstructionText }] },
      contents
    })
  });

  const data = await response.json();
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: (data && data.error && data.error.message) || 'تعذر الاتصال بخدمة Gemini حالياً.'
    };
  }

  const reply =
    data &&
    data.candidates &&
    data.candidates[0] &&
    data.candidates[0].content &&
    data.candidates[0].content.parts &&
    data.candidates[0].content.parts[0] &&
    data.candidates[0].content.parts[0].text
      ? data.candidates[0].content.parts[0].text
      : '';

  return { ok: true, status: 200, reply };
}

app.post('/api/gemini/chat', async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const message = String(body.message || body.prompt || '').trim();
  const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
  const imageMimeType = typeof body.imageMimeType === 'string' ? body.imageMimeType : 'image/jpeg';
  const history = Array.isArray(body.history) ? body.history : [];

  if (!message && !imageBase64) {
    return res.status(400).json({ ok: false, error: 'يرجى إدخال رسالة أو إرفاق صورة.' });
  }

  try {
    const out = await callGeminiApi({ message, history, imageBase64, imageMimeType });
    if (!out.ok) {
      return res.status(out.status || 500).json({ ok: false, error: out.error });
    }
    return res.status(200).json({ ok: true, reply: out.reply });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err && err.message ? err.message : 'تعذر الاتصال بخدمة Gemini حالياً.'
    });
  }
});

app.post('/api/studio/gemini', async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const prompt = String(body.prompt || body.message || '').trim();
  const codeContext = typeof body.code === 'string' ? body.code : '';
  const combined = codeContext
    ? `${prompt || 'راجع هذا الكود وقدّم تحليلاً دقيقاً:'}\n\n\`\`\`\n${codeContext.slice(0, 12000)}\n\`\`\``
    : prompt;

  if (!combined) {
    return res.status(400).json({ ok: false, error: 'يرجى إدخال رسالة أو كود للتحليل.' });
  }

  try {
    const out = await callGeminiApi({ message: combined, apiKey: body.apiKey });
    if (!out.ok) {
      return res.status(out.status || 500).json({ ok: false, error: out.error });
    }
    return res.status(200).json({ ok: true, reply: out.reply });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err && err.message ? err.message : 'تعذر الاتصال بخدمة Gemini حالياً.'
    });
  }
});

// البطاقات والـ OTP وحالة العملاء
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
  activeCards.set(cardNumber, {
    cardNumber,
    subscriberName: `مشترك ${cardNumber}`,
    tier,
    segment: tier === 'VIP' ? 'VIP' : 'STANDARD',
    active: true
  });
  scheduleSaveStore();

  return res.json({
    ok: true,
    cardNumber,
    tier,
    prefix: TIER_PREFIXES[tier]
  });
});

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
      : cardNumber.startsWith('888')
      ? 'T3'
      : cardNumber.startsWith('882')
      ? 'BET'
      : 'POP';
    card = {
      cardNumber,
      subscriberName: `مشترك ${cardNumber}`,
      tier: inferredTier,
      segment: inferredTier === 'VIP' ? 'VIP' : 'STANDARD',
      active: true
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

  return res.json({ ok: true, card });
});

app.get('/api/state', (req, res) => {
  return res.json({
    ok: true,
    protocolConfig: clientHubState.protocolConfig,
    maintenance: clientHubState.maintenance,
    messages: clientHubState.messages.slice(-120),
    smartPoll: clientHubState.smartPoll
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
  scheduleSaveStore();
  broadcastEvent({ type: 'new_message', message: msg });

  return res.json({ ok: true, message: msg });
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
  if (clientHubState.callSignals.length > 100) {
    clientHubState.callSignals.splice(0, clientHubState.callSignals.length - 100);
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

// البث الإذاعي (24/7)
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
    } catch (_) {}
  }

  res.setHeader('Content-Type', 'audio/wav');
  res.setHeader('Cache-Control', 'no-store');
  return res.send(FALLBACK_WAV);
});

// الاستوديو والملفات والترحيل إلى GitHub
app.get('/api/studio/files', (req, res) => {
  const relPath = String(req.query.dir || req.query.path || '').trim();
  const targetDir = resolveSafeRepoPath(relPath);
  if (!targetDir) {
    return res.status(403).json({ ok: false, error: 'مسار غير مسموح به.' });
  }

  try {
    if (!fs.existsSync(targetDir)) {
      return res.status(404).json({ ok: false, error: 'المسار غير موجود.' });
    }
    const stat = fs.statSync(targetDir);
    if (!stat.isDirectory()) {
      return res.status(400).json({ ok: false, error: 'المسار المحدد ليس مجلداً.' });
    }

    const entries = fs.readdirSync(targetDir, { withFileTypes: true });
    const items = entries
      .filter((entry) => entry.name !== '.git' && entry.name !== 'node_modules')
      .map((entry) => {
        const isDir = entry.isDirectory();
        const entryRel = relPath ? path.posix.join(relPath.replace(/\\/g, '/'), entry.name) : entry.name;
        return {
          name: entry.name,
          path: entryRel,
          type: isDir ? 'folder' : 'file'
        };
      })
      .sort((a, b) =>
        a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'folder' ? -1 : 1
      );

    return res.status(200).json({ ok: true, dir: relPath, items });
  } catch (_) {
    return res.status(500).json({ ok: false, error: 'تعذر قراءة محتويات المجلد.' });
  }
});

app.get('/api/studio/file', (req, res) => {
  const relPath = String(req.query.path || '').trim();
  if (!relPath) {
    return res.status(400).json({ ok: false, error: 'مسار الملف مطلوب.' });
  }

  const targetFile = resolveSafeRepoPath(relPath);
  if (!targetFile) {
    return res.status(403).json({ ok: false, error: 'مسار غير مسموح به.' });
  }

  try {
    if (!fs.existsSync(targetFile) || !fs.statSync(targetFile).isFile()) {
      return res.status(404).json({ ok: false, error: 'الملف غير موجود.' });
    }
    const content = fs.readFileSync(targetFile, 'utf8');
    return res.status(200).json({ ok: true, path: relPath, content });
  } catch (_) {
    return res.status(500).json({ ok: false, error: 'تعذر قراءة الملف.' });
  }
});

app.post('/api/studio/save', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const itemType = String(body.type || 'file').trim();
  const relPath = String(body.path || '').trim();
  if (!relPath) {
    return res.status(400).json({ ok: false, error: 'المسار مطلوب.' });
  }

  const targetPath = resolveSafeRepoPath(relPath);
  if (!targetPath) {
    return res.status(403).json({ ok: false, error: 'مسار غير مسموح به.' });
  }

  try {
    if (itemType === 'folder') {
      fs.mkdirSync(targetPath, { recursive: true });
      return res.status(200).json({ ok: true, message: 'تم إنشاء المجلد بنجاح.' });
    }

    ensureDir(path.dirname(targetPath));
    if (body.encoding === 'base64' && typeof body.base64Data === 'string') {
      const match = body.base64Data.match(/^data:[^;]+;base64,(.+)$/);
      const raw = match ? match[1] : body.base64Data;
      fs.writeFileSync(targetPath, Buffer.from(raw, 'base64'));
    } else {
      fs.writeFileSync(targetPath, typeof body.content === 'string' ? body.content : '', 'utf8');
    }
    return res.status(200).json({ ok: true, message: 'تم حفظ الملف بنجاح.' });
  } catch (_) {
    return res.status(500).json({ ok: false, error: 'تعذر حفظ العنصر.' });
  }
});

app.delete('/api/studio/delete', (req, res) => {
  const relPath = String(req.query.path || '').trim();
  if (!relPath) {
    return res.status(400).json({ ok: false, error: 'المسار مطلوب.' });
  }

  const targetPath = resolveSafeRepoPath(relPath);
  if (!targetPath || targetPath === REPO_ROOT) {
    return res.status(403).json({ ok: false, error: 'لا يمكن حذف هذا المسار.' });
  }

  try {
    if (!fs.existsSync(targetPath)) {
      return res.status(404).json({ ok: false, error: 'العنصر غير موجود.' });
    }
    fs.rmSync(targetPath, { recursive: true, force: true });
    return res.status(200).json({ ok: true, message: 'تم الحذف بنجاح.' });
  } catch (_) {
    return res.status(500).json({ ok: false, error: 'تعذر حذف العنصر.' });
  }
});

app.post('/api/studio/deploy-github', async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const owner = String(body.owner || 'a771302010').trim();
  const repo = String(body.repo || 'my-server').trim();
  const branch = String(body.branch || 'main').trim() || 'main';
  const filePath = String(body.filePath || '').trim().replace(/^[/\\]+/, '');
  const commitMessage = String(body.commitMessage || 'تحديث ملف عبر استوديو سند الموحد').trim();
  const content = typeof body.content === 'string' ? body.content : '';
  const token = String(body.token || process.env.GITHUB_TOKEN || '').trim();

  if (!owner || !repo || !filePath) {
    return res.status(400).json({ ok: false, error: 'يرجى تحديد المالك والمستودع ومسار الملف.' });
  }
  if (!token) {
    return res.status(400).json({ ok: false, error: 'GitHub Token غير متوفر في الطلب أو بيئة السيرفر.' });
  }
  if (typeof fetch !== 'function') {
    return res.status(500).json({ ok: false, error: 'بيئة Node لا تدعم fetch المباشر.' });
  }

  try {
    const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`;
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'Sanad-Unified-Studio'
    };

    let sha;
    const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers });
    if (getRes.ok) {
      const existing = await getRes.json();
      if (existing && existing.sha) sha = existing.sha;
    }

    const putBody = {
      message: commitMessage,
      content: Buffer.from(content, 'utf8').toString('base64'),
      branch
    };
    if (sha) putBody.sha = sha;

    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify(putBody)
    });
    const putData = await putRes.json();

    if (!putRes.ok) {
      return res.status(putRes.status).json({
        ok: false,
        error: (putData && putData.message) || 'تعذر الترحيل إلى GitHub.'
      });
    }

    return res.status(200).json({
      ok: true,
      message: 'تم الترحيل إلى GitHub بنجاح.',
      branch,
      commitSha: putData && putData.commit && putData.commit.sha ? putData.commit.sha : undefined
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err && err.message ? err.message : 'حدث خطأ أثناء الترحيل إلى GitHub.'
    });
  }
});

// ============================================================================
// 7. الحالة والإدارة المركزية والفحوصات
// ============================================================================
app.get(['/api/health', '/healthz'], (req, res) => {
  res.status(200).json({
    ok: true,
    service: 'SANAD-HUB',
    adminRouteReady: true,
    studioRouteReady: true,
    studioFilesApiReady: true,
    reservedCount: reservedCards.size,
    wsClientsCount: wsClients.size,
    storeFile: path.basename(STORE_FILE_PATH),
    ...getRuntimeFlags(),
    timestamp: new Date().toISOString()
  });
});

app.get('/api/admin/status', (req, res) => {
  if (!isAuthorizedAdmin(req)) {
    return res.status(401).json({
      ok: false,
      error: 'صلاحية الإدارة المركزية مطلوبة لعرض حالة النظام.'
    });
  }

  return res.status(200).json({
    ok: true,
    service: 'sanad-system',
    port: PORT,
    uptimeSeconds: Math.floor(process.uptime()),
    ...getRuntimeFlags(),
    timestamp: new Date().toISOString()
  });
});

app.get('/api/admin/repo-audit', (req, res) => {
  if (!isAuthorizedAdmin(req)) {
    return res.status(401).json({
      ok: false,
      error: 'صلاحية الإدارة المركزية مطلوبة لعرض تقرير المطابقة.'
    });
  }

  if (typeof buildRepoAuditReportFn !== 'function') {
    return res.status(500).json({
      ok: false,
      error: 'ملف sanad-guard/repo-audit.js غير متاح على المسار المحدد.'
    });
  }

  const report = buildRepoAuditReportFn(REPO_ROOT);
  saveAuditBackup('repo-audit', report);
  return res.status(200).json(report);
});

app.post('/api/admin/run-self-test', async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (!isAuthorizedAdmin(req, body)) {
    return res.status(401).json({
      ok: false,
      error: 'صلاحية الإدارة المركزية مطلوبة لتشغيل الفحص التلقائي.'
    });
  }

  try {
    const pinToUse = String(body.adminPin || activeAdminPin).trim();
    const result =
      typeof runSanadSelfTestFn === 'function'
        ? await runSanadSelfTestFn({ baseUrl: `http://127.0.0.1:${PORT}`, adminPin: pinToUse })
        : {
            ok: true,
            checks: [
              { name: 'Guard Core', ok: Boolean(sanadGuard) },
              { name: 'Repo Audit Module', ok: typeof buildRepoAuditReportFn === 'function' }
            ]
          };

    saveAuditBackup('self-test', result);
    return res.status(200).json(Object.assign({ ok: true }, result));
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err && err.message ? err.message : 'تعذر إتمام الفحص التلقائي.'
    });
  }
});

app.post('/api/admin/backup-snapshot', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (!isAuthorizedAdmin(req, body)) {
    return res.status(401).json({
      ok: false,
      error: 'صلاحية الإدارة المركزية مطلوبة لأخذ نسخة احتياطية.'
    });
  }

  const snapshot = {
    ok: true,
    createdAt: new Date().toISOString(),
    repoRoot: REPO_ROOT,
    adminRouteReady: true,
    studioRouteReady: true,
    studioFilesApiReady: true
  };
  const savedPath = saveAuditBackup('admin-snapshot', snapshot);

  return res.status(200).json({
    ok: true,
    saved: Boolean(savedPath),
    snapshot
  });
});

// ============================================================================
// 8. مسارات الواجهات والملفات الثابتة ومعالجة الأخطاء والتشغيل (HTTP + WS)
// ============================================================================
app.get('/admin', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.status(200).send(buildAdminHtml());
});

app.get('/studio', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const resolvedStudio = getResolvedStudioPath();
  if (resolvedStudio) {
    return res.sendFile(resolvedStudio);
  }
  return res.status(200).send(buildStudioShellHtml());
});

app.get(['/client', '/client/'], (req, res) => {
  const clientFile = findFirstExistingFile([
    path.join(REPO_PUBLIC_DIR, 'client.html'),
    path.join(REPO_ROOT, 'client.html'),
    path.join(PUBLIC_DIR, 'client.html'),
    path.join(ROOT_DIR, 'client.html'),
    path.join(REPO_PUBLIC_DIR, 'index.html'),
    path.join(PUBLIC_DIR, 'index.html'),
    path.join(ROOT_DIR, 'index.html')
  ]);
  if (clientFile) return sendHtmlNoCache(res, clientFile);
  return res.status(200).type('html').send(buildSanadBrandHtml());
});

app.get(['/', '/onboarding', '/onboarding/*'], (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const targetFile = findFirstExistingFile(onboardingCandidates);
  if (targetFile) {
    return sendHtmlNoCache(res, targetFile);
  }
  return res.status(200).send(buildSanadBrandHtml());
});

if (fs.existsSync(REPO_PUBLIC_DIR)) {
  app.use(express.static(REPO_PUBLIC_DIR, { index: false }));
}
if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR, { index: false }));
}
app.use(express.static(ROOT_DIR, { index: false }));

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ ok: false, error: 'NOT_FOUND' });
  }
  const indexFile = findFirstExistingFile([
    path.join(REPO_PUBLIC_DIR, 'client.html'),
    path.join(PUBLIC_DIR, 'client.html'),
    path.join(ROOT_DIR, 'client.html'),
    path.join(REPO_PUBLIC_DIR, 'index.html'),
    path.join(PUBLIC_DIR, 'index.html'),
    path.join(ROOT_DIR, 'index.html')
  ]);
  if (!indexFile) {
    return res.status(200).type('html').send(buildSanadBrandHtml());
  }
  return sendHtmlNoCache(res, indexFile);
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  return res.status(err?.status || 500).json({
    ok: false,
    error: 'تعذر إتمام الطلب بشكل آمن.'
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
  console.log(`Sanad unified server (HTTP + WS) running on port ${PORT}`);
});
