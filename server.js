'use strict';

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const ADMIN_PASSCODE = process.env.ADMIN_PASSCODE || '88888888';
const DATA_DIR = path.join(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'sanad-state.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function createInitialModel() {
  return {
    appName: 'برنامج سند -- المنصة الشاملة للاتصال والإعلام والخدمات الذكية',
    radioTitle: 'قنوات راديو سند',
    radioTicker: 'قنوات راديو سند · القناة 2: إذاعة القرآن الكريم المباشرة · البورصة العالمية · الطقس · مواقيت الصلاة · الذكاء الصناعي',
    adminNotice: 'النظام متصل ويعمل بنظام العزل بين النسخة التجريبية ونسخة العملاء.',
    maintenanceMode: false,
    chatLocked: false,
    callsLocked: false,
    channels: [
      { code: 'SND-01', freq: 'FM 98.5', name: 'راديو سند', url: 'https://stream.zeno.fm/0r0xa792kwzuv' },
      { code: 'QRN-02', freq: 'مباشر', name: 'إذاعة القرآن الكريم المباشرة', url: 'https://n01.radiojar.com/8s5u5tpdtwzuv' }
    ],
    groups: [
      { id: 'grp-1', name: 'مجموعة الاتصال والمتابعة', membersCount: 24 },
      { id: 'grp-2', name: 'مجموعة الأسواق والخدمات', membersCount: 16 }
    ],
    calls: [
      {
        id: 'call-101',
        target: 'غرفة العمليات والاتصال الآمن',
        type: 'مكالمة صوتية',
        status: 'جاهز للاتصال',
        ts: new Date().toISOString()
      }
    ],
    messages: [
      {
        id: 'msg-1',
        sender: 'بروتوكول سند',
        text: 'مرحباً بك في برنامج سند. يمكنك التنقل بين الأقسام بسهولة.',
        status: 'delivered',
        ts: new Date().toISOString()
      }
    ]
  };
}

function cloneObj(v) {
  return JSON.parse(JSON.stringify(v));
}

const baseModel = createInitialModel();

const defaultStore = {
  usersCount: 0,
  live: cloneObj(baseModel),
  sandbox: cloneObj(baseModel),
  lastPublishedAt: new Date().toISOString(),
  auditLog: [
    {
      id: 'aud-1',
      action: 'system_boot',
      detail: 'تهيئة النسخة التجريبية المستقلة ونسخة العملاء',
      ts: new Date().toISOString()
    }
  ],
  updatedAt: new Date().toISOString()
};

function loadStore() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      const liveSrc = parsed.live || parsed;
      const liveModel = {
        appName: liveSrc.appName || baseModel.appName,
        radioTitle: liveSrc.radioTitle || baseModel.radioTitle,
        radioTicker: liveSrc.radioTicker || baseModel.radioTicker,
        adminNotice: liveSrc.adminNotice || baseModel.adminNotice,
        maintenanceMode: Boolean(liveSrc.maintenanceMode),
        chatLocked: Boolean(liveSrc.chatLocked),
        callsLocked: Boolean(liveSrc.callsLocked),
        channels: Array.isArray(liveSrc.channels) && liveSrc.channels.length
          ? liveSrc.channels
          : (Array.isArray(liveSrc.streams) && liveSrc.streams.length ? liveSrc.streams : baseModel.channels),
        groups: Array.isArray(liveSrc.groups) && liveSrc.groups.length ? liveSrc.groups : baseModel.groups,
        calls: Array.isArray(liveSrc.calls) ? liveSrc.calls : baseModel.calls,
        messages: Array.isArray(liveSrc.messages) ? liveSrc.messages : baseModel.messages
      };
      const sandboxModel = parsed.sandbox ? {
        appName: parsed.sandbox.appName || liveModel.appName,
        radioTitle: parsed.sandbox.radioTitle || liveModel.radioTitle,
        radioTicker: parsed.sandbox.radioTicker || liveModel.radioTicker,
        adminNotice: parsed.sandbox.adminNotice || liveModel.adminNotice,
        maintenanceMode: Boolean(parsed.sandbox.maintenanceMode),
        chatLocked: Boolean(parsed.sandbox.chatLocked),
        callsLocked: Boolean(parsed.sandbox.callsLocked),
        channels: Array.isArray(parsed.sandbox.channels) && parsed.sandbox.channels.length
          ? parsed.sandbox.channels
          : liveModel.channels,
        groups: Array.isArray(parsed.sandbox.groups) && parsed.sandbox.groups.length
          ? parsed.sandbox.groups
          : liveModel.groups,
        calls: Array.isArray(parsed.sandbox.calls) ? parsed.sandbox.calls : liveModel.calls,
        messages: Array.isArray(parsed.sandbox.messages) ? parsed.sandbox.messages : liveModel.messages
      } : cloneObj(liveModel);

      return {
        usersCount: Number(parsed.usersCount || 0),
        live: liveModel,
        sandbox: sandboxModel,
        lastPublishedAt: parsed.lastPublishedAt || new Date().toISOString(),
        auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : defaultStore.auditLog,
        updatedAt: parsed.updatedAt || new Date().toISOString()
      };
    }
  } catch (err) {
    console.error('Store load warning:', err.message);
  }
  return cloneObj(defaultStore);
}

let store = loadStore();
let dirtyStore = false;

function persistStoreNow() {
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
  if (immediate) persistStoreNow();
}

function createId(prefix) {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

function logAudit(action, detail) {
  store.auditLog.push({
    id: createId('aud'),
    action: String(action || 'action'),
    detail: String(detail || ''),
    ts: new Date().toISOString()
  });
  if (store.auditLog.length > 120) {
    store.auditLog = store.auditLog.slice(-120);
  }
}

setInterval(() => {
  if (dirtyStore) persistStoreNow();
}, 5000).unref();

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

function fetchJsonRemote(urlStr, timeoutMs = 5000) {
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

function generate8DigitCode() {
  return String(crypto.randomInt(10000000, 100000000));
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatUptime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${h}س ${m}د ${r}ث`;
}

function buildAiAnswer(prompt) {
  const q = String(prompt || '').trim();
  if (!q) {
    return 'أهلاً بك في الذكاء الصناعي لبرنامج سند. اكتب سؤالك التقني أو التشغيلي وسأجيبك مباشرة.';
  }
  if (q.includes('راديو') || q.includes('قناة') || q.includes('تردد') || q.includes('قرآن')) {
    return 'يدعم قسم قنوات راديو سند تشغيل القنوات بالاسم والكود والتردد، بما فيها القناة الثانية: إذاعة القرآن الكريم المباشرة، مع إمكانية إضافة قنوات متعاقدة لاحقاً.';
  }
  if (q.includes('تجريبي') || q.includes('عملاء') || q.includes('نشر') || q.includes('سيرفر')) {
    return 'النسخة التجريبية للإدارة معزولة عن نسخة العملاء؛ يمكنك اختبار التعديلات في النسخة التجريبية ثم الضغط على "نشر التحديث إلى العملاء" لتحديث واجهة العملاء مباشرة.';
  }
  if (q.includes('بورصة') || q.includes('نفط') || q.includes('ذهب') || q.includes('فضة') || q.includes('يوريا') || q.includes('دقيق') || q.includes('سكر')) {
    return 'تضم البورصة العالمية أسعار النفط الخام، الذهب، الفضة، الدقيق، السكر، الأسمدة (اليوريا)، والعملات في قسم مستقل واضح.';
  }
  return `تم تحليل سؤالك: "${q}". يمكنك تجربة أي تعديل في النسخة التجريبية أولاً ثم اعتماده لنسخة العملاء عند الجاهزية.`;
}

function renderPlatformPage({ model, isSandboxPreview, isAdminView, authed }) {
  const memMb = Math.round((process.memoryUsage().rss || 0) / (1024 * 1024));
  const uptimeText = formatUptime(process.uptime());
  const channelsJson = JSON.stringify(model.channels || []).replace(/</g, '\\u003c');
  const groupsJson = JSON.stringify(model.groups || []).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="manifest" href="/manifest.json" />
  <title>${escapeHtml(model.appName)}</title>
  <style>
    :root {
      --bg: #07101e;
      --panel: #0f1c32;
      --panel2: #152642;
      --text: #f8fafc;
      --muted: #94a3b8;
      --green: #22c55e;
      --sky: #38bdf8;
      --amber: #f59e0b;
      --red: #ef4444;
      --border: rgba(255,255,255,0.1);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif;
      background: radial-gradient(circle at top right, #132a4e, var(--bg) 62%);
      color: var(--text);
      min-height: 100vh;
      padding: 14px;
    }
    .container { max-width: 1040px; margin: 0 auto; }
    .sandbox-banner {
      background: rgba(245,158,11,0.16);
      border: 1px solid rgba(245,158,11,0.45);
      color: #fde68a;
      padding: 12px 14px;
      border-radius: 14px;
      margin-bottom: 12px;
    }
    header {
      background: var(--panel);
      border: 1px solid var(--border);
      padding: 14px 16px;
      border-radius: 16px;
      margin-bottom: 12px;
    }
    .ticker {
      background: rgba(56,189,248,0.12);
      border: 1px solid rgba(56,189,248,0.28);
      color: #bae6fd;
      padding: 9px 14px;
      border-radius: 12px;
      font-size: 13px;
      margin-bottom: 14px;
    }
    .sections-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
      gap: 10px;
      margin-bottom: 14px;
    }
    .sec-btn {
      background: var(--panel);
      border: 1px solid var(--border);
      color: var(--text);
      border-radius: 14px;
      padding: 13px;
      text-align: right;
      font-weight: 800;
      font-size: 14px;
      cursor: pointer;
    }
    .sec-btn.active {
      border-color: var(--sky);
      background: #142b4e;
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
    .btn {
      border: 0; border-radius: 10px; padding: 10px 14px;
      font-weight: 700; font-size: 13px; cursor: pointer;
      background: var(--green); color: #052e16;
    }
    .btn-sm { padding: 6px 10px; font-size: 12px; border-radius: 8px; }
    .btn-sky { background: var(--sky); color: #082f49; }
    .btn-amber { background: var(--amber); color: #451a03; }
    .btn-red { background: var(--red); color: #fff; }
    .btn-ghost { background: rgba(255,255,255,0.09); color: var(--text); }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .between { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .muted { color: var(--muted); font-size: 13px; }
    .grid-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 10px;
      margin-top: 12px;
    }
    .box {
      background: var(--panel2);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px;
    }
    .channel-row {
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
    ${isAdminView ? `
      <div class="sandbox-banner">
        <div class="between">
          <div>
            <strong>وضع الإدارة -- النسخة التجريبية المستقلة</strong>
            <div class="muted" style="color:#fef3c7;">أي تعديل هنا يتم اختباره في النسخة التجريبية أولاً دون تأثير على العملاء حتى تضغط "نشر التحديث إلى العملاء".</div>
          </div>
          <div class="row">
            <button class="btn" type="button" onclick="publishSandboxToLive()">نشر التحديث إلى العملاء</button>
            <button class="btn btn-amber" type="button" onclick="syncSandboxFromLive()">مزامنة من العملاء</button>
            <a class="btn btn-ghost" href="/" style="text-decoration:none;">واجهة العملاء</a>
          </div>
        </div>
        <div id="admin-publish-feedback" style="margin-top:8px;font-size:13px;color:#86efac;"></div>
      </div>
    ` : ''}

    <header>
      <div style="font-size:18px;font-weight:800;">${escapeHtml(model.appName)}</div>
      <div class="muted" style="margin-top:4px;">${escapeHtml(model.adminNotice)}</div>
    </header>

    <div class="ticker">${escapeHtml(model.radioTicker)}</div>

    ${model.maintenanceMode ? `
      <div class="card">
        <strong style="color:#fcd34d;font-size:16px;">النظام في وضع الصيانة حالياً</strong>
        <div class="muted" style="margin-top:6px;">نعمل على تحديث الخدمات وستعود للعمل الكامل قريباً.</div>
      </div>
    ` : `
      <div class="sections-grid">
        <button class="sec-btn active" type="button" onclick="showSection('radio', this)">قنوات راديو سند</button>
        <button class="sec-btn" type="button" onclick="showSection('market', this)">البورصة العالمية</button>
        <button class="sec-btn" type="button" onclick="showSection('weather', this)">الطقس</button>
        <button class="sec-btn" type="button" onclick="showSection('prayers', this)">مواقيت الصلاة</button>
        <button class="sec-btn" type="button" onclick="showSection('ai', this)">الذكاء الصناعي</button>
        <button class="sec-btn" type="button" onclick="showSection('comm', this)">الرسائل والمجموعات والمكالمات</button>
        <button class="sec-btn" type="button" onclick="showSection('settings', this)">الإعدادات</button>
      </div>

      <!-- 1. قنوات راديو سند -->
      <div id="pane-radio" class="pane active">
        <div class="card">
          <div class="between">
            <div>
              <strong style="font-size:16px;">${escapeHtml(model.radioTitle)}</strong>
              <div class="muted">اختر القناة المطلوبة بالاسم أو انتقل إلى القناة التالية</div>
            </div>
            <div class="row">
              <button class="btn btn-amber" type="button" onclick="playNextChannel()">القناة التالية</button>
              <button class="btn btn-ghost" type="button" onclick="stopChannelAudio()">إيقاف</button>
            </div>
          </div>
          <div id="radio-player-status" class="box" style="margin-top:12px;color:#86efac;">
            اختر قناة من القائمة أدناه لبدء البث المباشر.
          </div>
          <div id="radio-channels-container" style="margin-top:12px;"></div>
        </div>
      </div>

      <!-- 2. البورصة العالمية (مستقلة وكاملة) -->
      <div id="pane-market" class="pane">
        <div class="card">
          <div class="between">
            <div>
              <strong style="font-size:16px;">البورصة العالمية</strong>
              <div class="muted">النفط، الذهب، الفضة، الدقيق، السكر، الأسمدة (اليوريا)، والعملات</div>
            </div>
            <button class="btn" type="button" onclick="loadMarketSection()">تحديث البورصة</button>
          </div>
          <div id="market-sec-status" class="muted" style="margin-top:8px;">جاري تحميل بيانات البورصة العالمية...</div>
          <div id="market-sec-grid" class="grid-cards"></div>
          <div id="market-sec-detail" class="box" style="margin-top:12px;display:none;"></div>
        </div>
      </div>

      <!-- 3. الطقس (مستقل لحاله) -->
      <div id="pane-weather" class="pane">
        <div class="card">
          <div class="between">
            <div>
              <strong style="font-size:16px;">الطقس</strong>
              <div class="muted">معلومات الطقس والرياح والبحار</div>
            </div>
            <button class="btn btn-sky" type="button" onclick="loadWeatherSection()">تحديث الطقس</button>
          </div>
          <div id="weather-sec-status" class="muted" style="margin-top:8px;">جاري تحميل بيانات الطقس...</div>
          <div id="weather-sec-grid" class="grid-cards"></div>
        </div>
      </div>

      <!-- 4. مواقيت الصلاة (مستقلة لحالها) -->
      <div id="pane-prayers" class="pane">
        <div class="card">
          <div class="between">
            <div>
              <strong style="font-size:16px;">مواقيت الصلاة</strong>
              <div class="muted">مواقيت الصلوات اليومية</div>
            </div>
            <button class="btn btn-amber" type="button" onclick="loadPrayersSection()">تحديث المواقيت</button>
          </div>
          <div id="prayers-sec-status" class="muted" style="margin-top:8px;">جاري تحميل مواقيت الصلاة...</div>
          <div id="prayers-sec-grid" class="grid-cards"></div>
        </div>
      </div>

      <!-- 5. الذكاء الصناعي -->
      <div id="pane-ai" class="pane">
        <div class="card">
          <strong style="font-size:16px;">الذكاء الصناعي</strong>
          <div class="muted" style="margin-top:4px;">مساعد تقني ونظامي للإجابة على استفساراتك</div>
          <div class="row" style="margin-top:12px;">
            <input id="ai-prompt-input" placeholder="اكتب سؤالك هنا..." style="flex:1;min-width:200px;" onkeydown="if(event.key==='Enter')sendAiPrompt()" />
            <button class="btn btn-sky" type="button" onclick="sendAiPrompt()">إرسال</button>
          </div>
          <div id="ai-response-box" class="box" style="margin-top:12px;color:#bae6fd;">
            جاهز لاستقبال سؤالك.
          </div>
        </div>
      </div>

      <!-- 6. الرسائل والمجموعات والمكالمات -->
      <div id="pane-comm" class="pane">
        <div class="card">
          <div class="between">
            <strong>الرسائل والمجموعات والمكالمات</strong>
            <div class="row">
              <button class="btn btn-sm btn-sky" type="button" onclick="openCommSub('messages')">الرسائل</button>
              <button class="btn btn-sm btn-amber" type="button" onclick="openCommSub('groups')">المجموعات</button>
              <button class="btn btn-sm" type="button" onclick="openCommSub('calls')">المكالمات</button>
            </div>
          </div>

          <div id="sub-messages" style="margin-top:14px;">
            <div class="between" style="margin-bottom:8px;">
              <span class="muted">الرسائل (✓ مرسلة · ✓✓ مستلمة)</span>
              <div class="row">
                <button class="btn btn-sm btn-ghost" type="button" onclick="undoMessage()">تراجع</button>
                <button class="btn btn-sm btn-red" type="button" onclick="clearMessages()">حذف جماعي</button>
              </div>
            </div>
            <div id="messages-box" style="max-height:240px;overflow-y:auto;"></div>
            <div class="row" style="margin-top:10px;">
              <input id="msg-sender" placeholder="الاسم" style="max-width:170px;" />
              <input id="msg-text" placeholder="${model.chatLocked ? 'الرسائل مقفلة' : 'اكتب رسالتك...'}" ${model.chatLocked ? 'disabled' : ''} style="flex:1;min-width:170px;" onkeydown="if(event.key==='Enter')sendMessage()" />
              <button class="btn" type="button" ${model.chatLocked ? 'disabled' : ''} onclick="sendMessage()">إرسال</button>
            </div>
          </div>

          <div id="sub-groups" style="display:none;margin-top:14px;">
            <div id="groups-box"></div>
          </div>

          <div id="sub-calls" style="display:none;margin-top:14px;">
            <div class="row">
              <input id="call-target" placeholder="جهة الاتصال أو القناة" ${model.callsLocked ? 'disabled' : ''} style="max-width:240px;" />
              <select id="call-type" ${model.callsLocked ? 'disabled' : ''} style="max-width:190px;">
                <option value="مكالمة صوتية">مكالمة صوتية</option>
                <option value="مكالمة فيديو">مكالمة فيديو</option>
              </select>
              <button class="btn" type="button" ${model.callsLocked ? 'disabled' : ''} onclick="startCall()">اتصال</button>
              <button class="btn btn-red" type="button" onclick="endCall()">إنهاء</button>
            </div>
            <div id="call-status-box" class="box" style="margin-top:10px;color:#86efac;">
              ${model.callsLocked ? 'المكالمات مقفلة حالياً.' : 'جاهز للاتصال الصوتي والمرئي.'}
            </div>
            <div id="calls-box" style="margin-top:10px;"></div>
          </div>
        </div>
      </div>

      <!-- 7. الإعدادات (التعليمات + مشاركة البرنامج) -->
      <div id="pane-settings" class="pane">
        <div class="card">
          <strong style="font-size:16px;">الإعدادات</strong>
          <div class="box" style="margin-top:12px;">
            <strong style="color:#38bdf8;">التعليمات</strong>
            <div class="muted" style="margin-top:6px;line-height:1.7;">
              • افتح «قنوات راديو سند» لاختيار القناة المطلوبة (ومنها القناة الثانية: إذاعة القرآن الكريم المباشرة).<br/>
              • افتح «البورصة العالمية» أو «الطقس» أو «مواقيت الصلاة» أو «الذكاء الصناعي» كل قسم على حدة.<br/>
              • استخدم «الرسائل والمجموعات والمكالمات» للتواصل مع التراجع والحذف الجماعي.
            </div>
          </div>
          <div class="box" style="margin-top:12px;">
            <strong style="color:#86efac;">مشاركة البرنامج</strong>
            <div class="muted" style="margin-top:6px;">شارك رابط البرنامج مع العملاء أو الأصدقاء:</div>
            <div class="row" style="margin-top:10px;">
              <input id="share-link-box" readonly value="" style="flex:1;min-width:200px;" dir="ltr" />
              <button class="btn btn-sky" type="button" onclick="sharePlatformLink()">مشاركة البرنامج</button>
            </div>
            <div id="share-status-box" style="margin-top:8px;font-size:13px;color:#86efac;"></div>
          </div>
        </div>
      </div>
    `}

    ${isAdminView ? `
      ${!authed ? `
        <div class="card">
          <h2 style="margin-top:0;">دخول الإدارة (النسخة التجريبية)</h2>
          <div class="row">
            <input id="admin-pass" type="password" placeholder="أدخل كلمة سر الإدارة" style="max-width:320px;" onkeydown="if(event.key==='Enter')loginAdmin()" />
            <button class="btn" type="button" onclick="loginAdmin()">دخول</button>
          </div>
          <div id="admin-login-status" class="muted" style="margin-top:10px;"></div>
        </div>
      ` : `
        <div class="card">
          <h3 style="margin-top:0;">تحكم النسخة التجريبية وحالة النظام</h3>
          <div class="grid-cards" style="margin-bottom:14px;">
            <div class="box">
              <div class="muted">زيارات العملاء</div>
              <div style="font-size:17px;font-weight:800;margin-top:4px;">${store.usersCount}</div>
            </div>
            <div class="box">
              <div class="muted">الذاكرة والتشغيل</div>
              <div style="font-size:14px;font-weight:800;margin-top:4px;">${memMb} MB · ${uptimeText}</div>
            </div>
            <div class="box">
              <div class="muted">آخر نشر للعملاء</div>
              <div style="font-size:12px;font-weight:700;margin-top:6px;color:#86efac;" dir="ltr">${escapeHtml(store.lastPublishedAt)}</div>
            </div>
          </div>

          <div style="margin-bottom:10px;">
            <label>عنوان المنصة</label>
            <input id="edit-appName" value="${escapeHtml(model.appName)}" />
          </div>
          <div style="margin-bottom:10px;">
            <label>عنوان قنوات الراديو</label>
            <input id="edit-radioTitle" value="${escapeHtml(model.radioTitle)}" />
          </div>
          <div style="margin-bottom:10px;">
            <label>الشريط الإخباري</label>
            <input id="edit-radioTicker" value="${escapeHtml(model.radioTicker)}" />
          </div>
          <div style="margin-bottom:10px;">
            <label>تنبيه النظام</label>
            <textarea id="edit-adminNotice">${escapeHtml(model.adminNotice)}</textarea>
          </div>
          <div style="margin-bottom:12px;">
            <label>قنوات راديو سند والقنوات المتعاقدة (JSON)</label>
            <textarea id="edit-channels" dir="ltr" style="font-family:monospace;">${escapeHtml(JSON.stringify(model.channels, null, 2))}</textarea>
          </div>
          <div class="row">
            <button class="btn btn-sky" type="button" onclick="saveSandboxDraft()">حفظ في النسخة التجريبية</button>
            <button class="btn" type="button" onclick="saveAndPublishLive()">حفظ ونشر للعملاء</button>
            <button class="btn btn-amber" type="button" onclick="runAdminAction('toggle_chat_lock')">${model.chatLocked ? 'فتح الرسائل' : 'قفل الرسائل'}</button>
            <button class="btn btn-amber" type="button" onclick="runAdminAction('toggle_calls_lock')">${model.callsLocked ? 'فتح المكالمات' : 'قفل المكالمات'}</button>
            <button class="btn btn-red" type="button" onclick="runAdminAction('toggle_maintenance')">${model.maintenanceMode ? 'إنهاء الصيانة' : 'تفعيل الصيانة'}</button>
            <button class="btn btn-ghost" type="button" onclick="logoutAdmin()">خروج</button>
          </div>
          <div id="admin-op-status" style="margin-top:10px;font-size:13px;color:#86efac;"></div>
        </div>
      `}
    ` : ''}
  </div>

  <script>
    const CHANNELS_LIST = ${channelsJson};
    const GROUPS_LIST = ${groupsJson};
    const IS_SANDBOX_MODE = ${isSandboxPreview ? 'true' : 'false'};
    let audioEl = null;
    let activeIdx = 0;
    let playingFlag = false;

    function esc(s) {
      return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function showSection(sec, btn) {
      document.querySelectorAll('.pane').forEach((p) => p.classList.remove('active'));
      document.querySelectorAll('.sec-btn').forEach((b) => b.classList.remove('active'));
      const target = document.getElementById('pane-' + sec);
      if (target) target.classList.add('active');
      if (btn) btn.classList.add('active');

      if (sec === 'radio') renderChannelsList();
      if (sec === 'market') loadMarketSection();
      if (sec === 'weather') loadWeatherSection();
      if (sec === 'prayers') loadPrayersSection();
      if (sec === 'comm') {
        loadMessages();
        renderGroupsList();
        loadCalls();
      }
      if (sec === 'settings') {
        const box = document.getElementById('share-link-box');
        if (box) box.value = window.location.origin + '/';
      }
    }

    function setPlayerMsg(msg) {
      const box = document.getElementById('radio-player-status');
      if (box) box.textContent = msg;
    }

    function stopChannelAudio() {
      try {
        if (audioEl) {
          audioEl.pause();
          audioEl.removeAttribute('src');
          audioEl.load();
        }
      } catch (_) {}
      playingFlag = false;
      setPlayerMsg('تم إيقاف البث.');
    }

    async function playChannelByIndex(idx) {
      if (!CHANNELS_LIST.length) return;
      if (!audioEl) {
        audioEl = new Audio();
        audioEl.preload = 'none';
      }
      if (playingFlag && activeIdx === idx) {
        stopChannelAudio();
        return;
      }
      for (let i = 0; i < CHANNELS_LIST.length; i++) {
        const k = (idx + i) % CHANNELS_LIST.length;
        const ch = CHANNELS_LIST[k];
        setPlayerMsg('جاري الاتصال بـ: ' + ch.name + '...');
        try {
          audioEl.src = ch.url;
          await audioEl.play();
          activeIdx = k;
          playingFlag = true;
          setPlayerMsg('يعمل الآن: ' + ch.name);
          return;
        } catch (_) {}
      }
      playingFlag = false;
      setPlayerMsg('تعذر تشغيل البث حالياً، اضغط مرة أخرى للمحاولة.');
    }

    function playNextChannel() {
      playChannelByIndex((activeIdx + 1) % CHANNELS_LIST.length);
    }

    function renderChannelsList() {
      const wrap = document.getElementById('radio-channels-container');
      if (!wrap) return;
      wrap.innerHTML = '';
      CHANNELS_LIST.forEach((ch, idx) => {
        const row = document.createElement('div');
        row.className = 'channel-row between';
        const left = document.createElement('div');
        left.innerHTML =
          '<span class="badge">' + esc(ch.code || ('CH-' + (idx + 1))) + (ch.freq ? ' · ' + esc(ch.freq) : '') + '</span>' +
          '<div style="font-weight:800;margin-top:6px;">' + esc(ch.name) + '</div>';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = idx === 1 ? 'btn btn-sky' : 'btn';
        btn.textContent = 'تشغيل';
        btn.onclick = () => playChannelByIndex(idx);
        row.appendChild(left);
        row.appendChild(btn);
        wrap.appendChild(row);
      });
    }

    async function loadMarketSection() {
      const st = document.getElementById('market-sec-status');
      const grid = document.getElementById('market-sec-grid');
      const det = document.getElementById('market-sec-detail');
      if (det) det.style.display = 'none';
      if (st) st.textContent = 'جاري تحديث البورصة العالمية...';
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
            b.style.textAlign = 'right';
            b.style.cursor = 'pointer';
            b.innerHTML =
              '<div class="muted" style="font-size:12px;">' + esc(item.name) + '</div>' +
              '<div style="font-weight:800;margin-top:4px;">' + esc(item.price) + '</div>' +
              '<div style="font-size:12px;color:#86efac;margin-top:2px;">' + esc(item.change) + '</div>';
            b.onclick = () => {
              if (det) {
                det.style.display = 'block';
                det.textContent = item.name + ' -- ' + item.price + ' (' + item.change + ') · ' + item.note;
              }
            };
            grid.appendChild(b);
          });
        }
        if (st) st.textContent = data.status || 'تم تحديث البورصة العالمية.';
      } catch (_) {
        if (st) st.textContent = 'تعذر تحديث البورصة حالياً.';
      }
    }

    async function loadWeatherSection() {
      const st = document.getElementById('weather-sec-status');
      const grid = document.getElementById('weather-sec-grid');
      if (st) st.textContent = 'جاري تحديث معلومات الطقس...';
      try {
        const res = await fetch('/api/weather');
        const data = await res.json();
        const cards = data.cards || [];
        if (grid) {
          grid.innerHTML = cards.map((c) =>
            '<div class="box"><div class="muted" style="font-size:12px;">' + esc(c.label) + '</div><div style="font-weight:800;margin-top:4px;">' + esc(c.value) + '</div></div>'
          ).join('');
        }
        if (st) st.textContent = data.status || 'تم تحديث الطقس.';
      } catch (_) {
        if (st) st.textContent = 'تعذر تحديث الطقس حالياً.';
      }
    }

    async function loadPrayersSection() {
      const st = document.getElementById('prayers-sec-status');
      const grid = document.getElementById('prayers-sec-grid');
      if (st) st.textContent = 'جاري تحديث مواقيت الصلاة...';
      try {
        const res = await fetch('/api/prayers');
        const data = await res.json();
        const times = data.times || [];
        if (grid) {
          grid.innerHTML = times.map((t) =>
            '<div class="box"><div class="muted" style="font-size:12px;">' + esc(t.label) + '</div><div style="font-weight:800;margin-top:4px;">' + esc(t.time) + '</div></div>'
          ).join('');
        }
        if (st) st.textContent = data.status || 'تم تحديث مواقيت الصلاة.';
      } catch (_) {
        if (st) st.textContent = 'تعذر تحديث مواقيت الصلاة حالياً.';
      }
    }

    async function sendAiPrompt() {
      const inp = document.getElementById('ai-prompt-input');
      const box = document.getElementById('ai-response-box');
      const q = ((inp && inp.value) || '').trim();
      if (!q) return;
      if (box) box.textContent = 'جاري المعالجة...';
      try {
        const res = await fetch('/api/ai/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: q })
        });
        const data = await res.json();
        if (box) box.textContent = data.answer || 'تم الاستلام.';
      } catch (_) {
        if (box) box.textContent = 'تعذر الاتصال بالذكاء الصناعي.';
      }
    }

    function openCommSub(name) {
      ['messages', 'groups', 'calls'].forEach((k) => {
        const el = document.getElementById('sub-' + k);
        if (el) el.style.display = (k === name) ? 'block' : 'none';
      });
    }

    const scopeQuery = IS_SANDBOX_MODE ? '?scope=sandbox' : '';

    async function loadMessages() {
      const box = document.getElementById('messages-box');
      if (!box) return;
      const res = await fetch('/api/messages' + scopeQuery);
      const data = await res.json();
      const list = data.messages || [];
      box.innerHTML = '';
      list.forEach((m) => {
        const item = document.createElement('div');
        item.className = 'channel-row between';
        const left = document.createElement('div');
        left.innerHTML =
          '<div style="font-size:12px;color:#38bdf8;font-weight:700;">' + esc(m.sender) + ' · ' + (m.status === 'read' ? '✓✓' : '✓') + '</div>' +
          '<div style="margin-top:4px;">' + esc(m.text) + '</div>';
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn btn-sm btn-red';
        del.textContent = 'حذف';
        del.onclick = async () => {
          await fetch('/api/messages/' + encodeURIComponent(m.id) + scopeQuery, { method: 'DELETE' });
          await loadMessages();
        };
        item.appendChild(left);
        item.appendChild(del);
        box.appendChild(item);
      });
      box.scrollTop = box.scrollHeight;
    }

    async function sendMessage() {
      const inp = document.getElementById('msg-text');
      const snd = document.getElementById('msg-sender');
      const text = ((inp && inp.value) || '').trim();
      const sender = (((snd && snd.value) || 'مستخدم سند').trim()) || 'مستخدم سند';
      if (!text) return;
      inp.value = '';
      await fetch('/api/messages' + scopeQuery, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sender, text })
      });
      await loadMessages();
    }

    async function undoMessage() {
      await fetch('/api/messages/undo' + scopeQuery, { method: 'POST' });
      await loadMessages();
    }

    async function clearMessages() {
      await fetch('/api/messages' + scopeQuery, { method: 'DELETE' });
      await loadMessages();
    }

    function renderGroupsList() {
      const box = document.getElementById('groups-box');
      if (!box) return;
      box.innerHTML = '';
      GROUPS_LIST.forEach((g) => {
        const div = document.createElement('div');
        div.className = 'channel-row between';
        div.innerHTML = '<div><strong>' + esc(g.name) + '</strong><div class="muted">الأعضاء: ' + g.membersCount + '</div></div>';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-sm btn-sky';
        btn.textContent = 'مراسلة المجموعة';
        btn.onclick = () => {
          openCommSub('messages');
          const inp = document.getElementById('msg-text');
          if (inp) { inp.value = '[' + g.name + '] '; inp.focus(); }
        };
        div.appendChild(btn);
        box.appendChild(div);
      });
    }

    async function startCall() {
      const t = document.getElementById('call-target');
      const y = document.getElementById('call-type');
      const st = document.getElementById('call-status-box');
      const target = (((t && t.value) || 'قناة سند').trim()) || 'قناة سند';
      const type = (y && y.value) || 'مكالمة صوتية';
      const res = await fetch('/api/calls' + scopeQuery, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target, type, status: 'متصل الآن' })
      });
      const data = await res.json();
      if (res.ok && st && data.call) {
        st.textContent = 'متصل الآن: ' + data.call.target + ' (' + data.call.type + ')';
      }
      await loadCalls();
    }

    function endCall() {
      const st = document.getElementById('call-status-box');
      if (st) st.textContent = 'تم إنهاء الاتصال.';
    }

    async function loadCalls() {
      const box = document.getElementById('calls-box');
      if (!box) return;
      const res = await fetch('/api/calls' + scopeQuery);
      const data = await res.json();
      const calls = data.calls || [];
      box.innerHTML = '';
      calls.slice(-8).reverse().forEach((c) => {
        const div = document.createElement('div');
        div.className = 'channel-row';
        div.innerHTML = '<div style="font-weight:700;color:#86efac;">' + esc(c.target) + '</div><div class="muted">' + esc(c.type) + ' · ' + esc(c.status) + '</div>';
        box.appendChild(div);
      });
    }

    async function sharePlatformLink() {
      const url = window.location.origin + '/';
      const st = document.getElementById('share-status-box');
      try {
        if (navigator.share) {
          await navigator.share({ title: document.title, url });
          if (st) st.textContent = 'تمت مشاركة رابط البرنامج بنجاح.';
          return;
        }
      } catch (_) {}
      try {
        await navigator.clipboard.writeText(url);
        if (st) st.textContent = 'تم نسخ الرابط لمشاركته: ' + url;
      } catch (_) {
        if (st) st.textContent = 'رابط البرنامج: ' + url;
      }
    }

    async function loginAdmin() {
      const st = document.getElementById('admin-login-status');
      const pass = ((document.getElementById('admin-pass') || {}).value) || '';
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: pass })
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        window.location.reload();
      } else if (st) {
        st.textContent = data.error || 'كلمة السر غير صحيحة.';
      }
    }

    async function saveSandboxDraft(publishToo = false) {
      const st = document.getElementById('admin-op-status');
      try {
        const parsedChannels = JSON.parse(document.getElementById('edit-channels').value);
        const res = await fetch('/api/admin/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            appName: document.getElementById('edit-appName').value,
            radioTitle: document.getElementById('edit-radioTitle').value,
            radioTicker: document.getElementById('edit-radioTicker').value,
            adminNotice: document.getElementById('edit-adminNotice').value,
            channels: parsedChannels
          })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          if (st) st.textContent = data.error || 'فشل الحفظ.';
          return;
        }
        if (publishToo) {
          await publishSandboxToLive();
        } else if (st) {
          st.textContent = 'تم الحفظ في النسخة التجريبية بنجاح.';
        }
      } catch (_) {
        if (st) st.textContent = 'تحقق من صيغة JSON في القنوات.';
      }
    }

    async function saveAndPublishLive() {
      await saveSandboxDraft(true);
    }

    async function publishSandboxToLive() {
      const fb = document.getElementById('admin-publish-feedback');
      const res = await fetch('/api/admin/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'publish_sandbox_to_live' })
      });
      const data = await res.json();
      if (fb) fb.textContent = data.message || 'تم النشر.';
      if (data.ok) setTimeout(() => window.location.reload(), 300);
    }

    async function syncSandboxFromLive() {
      const fb = document.getElementById('admin-publish-feedback');
      const res = await fetch('/api/admin/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync_sandbox_from_live' })
      });
      const data = await res.json();
      if (fb) fb.textContent = data.message || 'تمت المزامنة.';
      if (data.ok) setTimeout(() => window.location.reload(), 300);
    }

    async function runAdminAction(action) {
      const st = document.getElementById('admin-op-status');
      const res = await fetch('/api/admin/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action })
      });
      const data = await res.json();
      if (st) st.textContent = data.message || 'تم.';
      if (data.ok) setTimeout(() => window.location.reload(), 300);
    }

    async function logoutAdmin() {
      await fetch('/api/admin/logout', { method: 'POST' });
      window.location.reload();
    }

    document.addEventListener('DOMContentLoaded', () => {
      renderChannelsList();
    });
  </script>
</body>
</html>`;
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

  if (req.method === 'GET' && pathname === '/manifest.json') {
    return sendJson(res, 200, {
      name: store.live.appName,
      short_name: 'سند',
      start_url: '/',
      display: 'standalone',
      background_color: '#07101e',
      theme_color: '#0f1c32'
    });
  }

  if (req.method === 'GET' && pathname === '/favicon.ico') {
    res.writeHead(204);
    return res.end();
  }

  if (
    req.method === 'GET' &&
    (pathname === '/admin' || pathname === '/admin/login' || pathname === '/admin/dashboard' || pathname === '/owner' || pathname === '/dashboard')
  ) {
    const qKey = parsedUrl.searchParams.get('key') || parsedUrl.searchParams.get('passcode');
    if (safeEqual(qKey, ADMIN_PASSCODE)) {
      const token = crypto.randomBytes(24).toString('hex');
      adminSessions.add(token);
      logAudit('admin_login_key', 'دخول إداري عبر رمز الرابط');
      markDirty(false);
      return sendHtml(res, 200, renderPlatformPage({
        model: store.sandbox,
        isSandboxPreview: true,
        isAdminView: true,
        authed: true
      }), {
        'Set-Cookie': `sanad_admin=${token}; Path=/; HttpOnly; SameSite=Lax`
      });
    }
    const authed = isAdminAuth(req, parsedUrl);
    return sendHtml(res, 200, renderPlatformPage({
      model: store.sandbox,
      isSandboxPreview: true,
      isAdminView: true,
      authed
    }));
  }

  if (req.method === 'POST' && pathname === '/api/admin/login') {
    const body = await readJsonBody(req);
    const pass = String(body.passcode || body.key || '').trim();
    if (safeEqual(pass, ADMIN_PASSCODE)) {
      const token = crypto.randomBytes(24).toString('hex');
      adminSessions.add(token);
      logAudit('admin_login', 'دخول ناجح للنسخة التجريبية');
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
    if (typeof body.appName === 'string' && body.appName.trim()) s.appName = body.appName.trim();
    if (typeof body.radioTitle === 'string' && body.radioTitle.trim()) s.radioTitle = body.radioTitle.trim();
    if (typeof body.radioTicker === 'string' && body.radioTicker.trim()) s.radioTicker = body.radioTicker.trim();
    if (typeof body.adminNotice === 'string') s.adminNotice = body.adminNotice.trim();
    if (Array.isArray(body.channels) && body.channels.length > 0) {
      const valid = body.channels.filter(
        (c) => c && typeof c.name === 'string' && typeof c.url === 'string' && c.name.trim() && c.url.trim()
      );
      if (valid.length > 0) {
        s.channels = valid.map((c) => ({
          code: String(c.code || 'CH').trim(),
          freq: String(c.freq || 'مباشر').trim(),
          name: c.name.trim(),
          url: c.url.trim()
        }));
      }
    }
    logAudit('sandbox_settings_saved', 'حفظ الإعدادات في النسخة التجريبية');
    markDirty(true);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'POST' && pathname === '/api/admin/action') {
    if (!isAdminAuth(req, parsedUrl)) {
      return sendJson(res, 403, { ok: false, error: 'غير مصرح' });
    }
    const body = await readJsonBody(req);
    const action = String(body.action || '').trim();
    const s = store.sandbox;

    if (action === 'publish_sandbox_to_live') {
      store.live = cloneObj(s);
      store.lastPublishedAt = new Date().toISOString();
      logAudit('publish_sandbox_to_live', 'نشر النسخة التجريبية إلى العملاء');
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم نشر التحديث إلى واجهة العملاء بنجاح.' });
    }
    if (action === 'sync_sandbox_from_live') {
      store.sandbox = cloneObj(store.live);
      logAudit('sync_sandbox_from_live', 'مزامنة النسخة التجريبية من العملاء');
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تمت مزامنة النسخة التجريبية من نسخة العملاء.' });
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
        { name: 'النفط الخام (برنت)', price: '$74.20', change: '+0.65%', note: 'سوق الطاقة العالمي' },
        { name: 'الذهب (XAU)', price: '$2,685.00', change: '+0.42%', note: 'المعادن الثمينة' },
        { name: 'الفضة (XAG)', price: '$31.15', change: '+0.85%', note: 'المعادن الثمينة' },
        { name: 'الدقيق / القمح', price: '$562.00', change: '-0.20%', note: 'السلع الغذائية' },
        { name: 'السكر الخام', price: '21.40¢', change: '+0.31%', note: 'السلع الغذائية' },
        { name: 'الأسمدة (اليوريا)', price: '$348.00', change: '+0.15%', note: 'الأسمدة الزراعية' },
        { name: 'USD / SAR', price: usdSar, change: 'مباشر', note: 'العملات' },
        { name: 'USD / AED', price: usdAed, change: 'مباشر', note: 'العملات' },
        { name: 'EUR / USD', price: eurUsd, change: 'مباشر', note: 'العملات' }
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
            { label: 'درجة الحرارة', value: `${cw.temperature}°م` },
            { label: 'سرعة الرياح', value: `${cw.windspeed} كم/س` },
            { label: 'اتجاه الرياح', value: `${cw.winddirection}°` },
            { label: 'الحالة البحرية', value: 'موج خفيف · 0.8 م' }
          ]
        });
      }
    } catch (_) {}
    return sendJson(res, 200, {
      ok: true,
      status: 'بيانات الطقس المرجعية.',
      cards: [
        { label: 'درجة الحرارة', value: '24°م' },
        { label: 'سرعة الرياح', value: '12 كم/س' },
        { label: 'اتجاه الرياح', value: '140°' },
        { label: 'الحالة البحرية', value: 'موج خفيف · 0.8 م' }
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
            { label: 'الفجر', time: t.Fajr },
            { label: 'الشروق', time: t.Sunrise },
            { label: 'الظهر', time: t.Dhuhr },
            { label: 'العصر', time: t.Asr },
            { label: 'المغرب', time: t.Maghrib },
            { label: 'العشاء', time: t.Isha }
          ]
        });
      }
    } catch (_) {}
    return sendJson(res, 200, {
      ok: true,
      status: 'مواقيت الصلاة المرجعية.',
      times: [
        { label: 'الفجر', time: '05:05' },
        { label: 'الشروق', time: '06:24' },
        { label: 'الظهر', time: '12:02' },
        { label: 'العصر', time: '15:18' },
        { label: 'المغرب', time: '17:40' },
        { label: 'العشاء', time: '19:10' }
      ]
    });
  }

  if (req.method === 'POST' && pathname === '/api/ai/ask') {
    const body = await readJsonBody(req);
    return sendJson(res, 200, { ok: true, answer: buildAiAnswer(body.question) });
  }

  if (req.method === 'GET' && pathname === '/api/security/code') {
    return sendJson(res, 200, { ok: true, code: generate8DigitCode(), expiresInSeconds: 300 });
  }

  const getTargetScope = (reqUrl) => {
    if (reqUrl.searchParams.get('scope') === 'sandbox' && isAdminAuth(req, reqUrl)) {
      return store.sandbox;
    }
    return store.live;
  };

  if (req.method === 'GET' && pathname === '/api/messages') {
    const target = getTargetScope(parsedUrl);
    return sendJson(res, 200, { ok: true, locked: target.chatLocked, messages: target.messages.slice(-60) });
  }

  if (req.method === 'POST' && pathname === '/api/messages') {
    const target = getTargetScope(parsedUrl);
    if (target.chatLocked) return sendJson(res, 423, { ok: false, error: 'الرسائل مقفلة' });
    const body = await readJsonBody(req);
    const text = String(body.text || '').trim();
    const sender = String(body.sender || 'مستخدم سند').trim().slice(0, 40) || 'مستخدم سند';
    if (!text) return sendJson(res, 400, { ok: false, error: 'الرسالة فارغة' });
    const msg = { id: createId('msg'), sender, text: text.slice(0, 1000), status: 'delivered', ts: new Date().toISOString() };
    target.messages.push(msg);
    if (target.messages.length > 120) target.messages = target.messages.slice(-120);
    markDirty(true);
    return sendJson(res, 200, { ok: true, message: msg });
  }

  if (req.method === 'POST' && pathname === '/api/messages/undo') {
    const target = getTargetScope(parsedUrl);
    if (target.messages.length > 0) {
      target.messages.pop();
      markDirty(true);
    }
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'DELETE' && pathname === '/api/messages') {
    const target = getTargetScope(parsedUrl);
    target.messages = [];
    markDirty(true);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'DELETE' && pathname.startsWith('/api/messages/')) {
    const target = getTargetScope(parsedUrl);
    const id = pathname.slice('/api/messages/'.length);
    target.messages = target.messages.filter((m) => m.id !== id);
    markDirty(true);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'GET' && pathname === '/api/calls') {
    const target = getTargetScope(parsedUrl);
    return sendJson(res, 200, { ok: true, locked: target.callsLocked, calls: target.calls.slice(-30) });
  }

  if (req.method === 'POST' && pathname === '/api/calls') {
    const target = getTargetScope(parsedUrl);
    if (target.callsLocked) return sendJson(res, 423, { ok: false, error: 'المكالمات مقفلة' });
    const body = await readJsonBody(req);
    const call = {
      id: createId('call'),
      target: String(body.target || 'قناة سند').trim().slice(0, 80) || 'قناة سند',
      type: String(body.type || 'مكالمة صوتية').trim().slice(0, 80) || 'مكالمة صوتية',
      status: String(body.status || 'متصل الآن').trim().slice(0, 40) || 'متصل الآن',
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
    return sendHtml(res, 200, renderPlatformPage({
      model: store.live,
      isSandboxPreview: false,
      isAdminView: false,
      authed: false
    }));
  }

  return sendJson(res, 404, { ok: false, error: 'Not Found', path: pathname });
});

process.on('SIGTERM', () => {
  persistStoreNow();
  process.exit(0);
});

process.on('SIGINT', () => {
  persistStoreNow();
  process.exit(0);
});

server.listen(PORT, HOST, () => {
  console.log(`Sanad server listening on http://${HOST}:${PORT}`);
});
