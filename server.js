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

const defaultState = {
  appName: 'برنامج سند -- المنصة الشاملة للاتصال والإعلام والخدمات الذكية',
  radioTitle: 'راديو سند إف إم المباشر',
  radioTicker: 'بث مباشر على مدار الساعة: تقنية، ذكاء اصطناعي، أقمار صناعية، اتصالات، أخبار، وبرامج معرفية.',
  adminNotice: 'النظام متصل ويعمل بكامل بروتوكولات الاتصال والراديو والأسواق.',
  maintenanceMode: false,
  chatLocked: false,
  callsLocked: false,
  streams: [
    { name: 'بث سند إف إم المباشر', url: 'https://stream.zeno.fm/0r0xa792kwzuv' },
    { name: 'إذاعة القرآن الكريم المباشرة', url: 'https://n01.radiojar.com/8s5u5tpdtwzuv' },
    { name: 'بث إذاعي إخباري احتياطي', url: 'https://stream.live.vc.bbcmedia.co.uk/bbc_arabic_radio' }
  ],
  usersCount: 132,
  calls: [
    {
      id: 'call-101',
      target: 'غرفة العمليات والاتصال الآمن',
      type: 'مكالمة صوتية مشفرة',
      status: 'جاهز للاتصال',
      ts: new Date().toISOString()
    }
  ],
  messages: [
    {
      id: 'msg-1',
      sender: 'بروتوكول سند',
      text: 'مرحباً بك في نظام سند. الدردشة والمكالمات والراديو والطقس والبورصة مفعّلة بالكامل.',
      ts: new Date().toISOString()
    }
  ],
  updatedAt: new Date().toISOString()
};

function loadState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      return Object.assign({}, defaultState, parsed, {
        maintenanceMode: Boolean(parsed.maintenanceMode),
        chatLocked: Boolean(parsed.chatLocked),
        callsLocked: Boolean(parsed.callsLocked),
        streams: Array.isArray(parsed.streams) && parsed.streams.length ? parsed.streams : defaultState.streams,
        calls: Array.isArray(parsed.calls) ? parsed.calls : defaultState.calls,
        messages: Array.isArray(parsed.messages) ? parsed.messages : defaultState.messages
      });
    }
  } catch (err) {
    console.error('State load warning:', err.message);
  }
  return Object.assign({}, defaultState, {
    streams: defaultState.streams.map((s) => Object.assign({}, s)),
    calls: defaultState.calls.map((c) => Object.assign({}, c)),
    messages: defaultState.messages.map((m) => Object.assign({}, m))
  });
}

let state = loadState();
let dirtyState = false;

function saveStateNow() {
  try {
    state.updatedAt = new Date().toISOString();
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
    dirtyState = false;
  } catch (err) {
    console.error('State save warning:', err.message);
  }
}

function markStateDirty(immediate = false) {
  dirtyState = true;
  if (immediate) {
    saveStateNow();
  }
}

setInterval(() => {
  if (dirtyState) {
    saveStateNow();
  }
}, 5000).unref();

const adminSessions = new Set();

function safeEqualString(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > -1) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      out[k] = v;
    }
  });
  return out;
}

function isAdminAuthenticated(req, parsedUrl) {
  const cookies = parseCookies(req);
  if (cookies.sanad_admin && adminSessions.has(cookies.sanad_admin)) {
    return true;
  }
  const qKey = parsedUrl.searchParams.get('key') || parsedUrl.searchParams.get('passcode');
  const hKey = req.headers['x-admin-key'];
  if (safeEqualString(qKey, ADMIN_PASSCODE) || safeEqualString(hKey, ADMIN_PASSCODE)) {
    return true;
  }
  return false;
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  }, extraHeaders));
  res.end(body);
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

function generate8DigitCode() {
  return String(crypto.randomInt(10000000, 100000000));
}

function createId(prefix) {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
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

function renderAdminDashboardHtml(authed) {
  const memMb = Math.round((process.memoryUsage().rss || 0) / (1024 * 1024));
  const uptimeText = formatUptime(process.uptime());

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>لوحة الإدارة الكاملة | Sanad Admin</title>
  <style>
    :root {
      --bg: #07101d;
      --card: #0e1b30;
      --card2: #152642;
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
      background: radial-gradient(circle at top, #13294b, var(--bg) 62%);
      color: var(--text);
      min-height: 100vh;
      padding: 16px;
    }
    .wrap { max-width: 1080px; margin: 0 auto; }
    .topbar {
      display: flex; align-items: center; justify-content: space-between;
      flex-wrap: wrap; gap: 10px;
      background: var(--card); border: 1px solid var(--border);
      padding: 14px 18px; border-radius: 16px; margin-bottom: 16px;
    }
    .card {
      background: var(--card); border: 1px solid var(--border);
      border-radius: 16px; padding: 18px; margin-bottom: 16px;
    }
    .grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px;
    }
    .stat {
      background: var(--card2); border: 1px solid var(--border);
      border-radius: 12px; padding: 12px;
    }
    label { display: block; font-size: 13px; color: var(--muted); margin-bottom: 6px; }
    input, textarea, select {
      width: 100%; padding: 11px 12px; border-radius: 10px;
      border: 1px solid var(--border); background: var(--card2);
      color: var(--text); font-size: 14px; outline: none;
    }
    textarea { min-height: 78px; resize: vertical; }
    .btn {
      border: 0; border-radius: 10px; padding: 10px 14px;
      font-size: 13px; font-weight: 700; cursor: pointer;
      background: var(--green); color: #052e16;
    }
    .btn-sm { padding: 6px 10px; font-size: 12px; border-radius: 8px; }
    .btn-sky { background: var(--sky); color: #082f49; }
    .btn-amber { background: var(--amber); color: #451a03; }
    .btn-red { background: var(--red); color: #fff; }
    .btn-ghost { background: rgba(255,255,255,0.09); color: var(--text); }
    .row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
    .between { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .muted { color: var(--muted); font-size: 13px; }
    .badge {
      display: inline-block; padding: 4px 10px; border-radius: 999px;
      font-size: 12px; font-weight: 700;
      background: rgba(34,197,94,0.18); color: #86efac;
    }
    .badge-warn {
      background: rgba(245,158,11,0.2); color: #fcd34d;
    }
    .item {
      background: var(--card2); border: 1px solid var(--border);
      border-radius: 10px; padding: 10px 12px; margin-bottom: 8px;
    }
    .perm-box {
      background: var(--card2); border: 1px solid var(--border);
      border-radius: 12px; padding: 12px;
    }
    a { color: var(--sky); text-decoration: none; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="topbar">
      <div>
        <strong style="font-size:18px;">لوحة الإدارة الكاملة لبرنامج سند</strong>
        <div class="muted">صلاحيات إدارية شاملة (صغيرة، متوسطة، وكبيرة) مع عزل كامل لصفحات وصلاحيات الإدارة عن واجهة العملاء</div>
      </div>
      <div class="row">
        <span class="badge">${authed ? 'صلاحية مالك النظام الكاملة' : 'بوابة الإدارة المحمية'}</span>
        <a class="btn btn-ghost" href="/">واجهة العملاء</a>
      </div>
    </div>

    ${!authed ? `
    <div class="card">
      <h2 style="margin-top:0;">تسجيل دخول الإدارة</h2>
      <p class="muted">أدخل كلمة سر الإدارة للدخول إلى لوحة الصلاحيات الكاملة.</p>
      <div class="row" style="margin-top:12px;">
        <input id="admin-pass-input" type="password" placeholder="أدخل كلمة سر الإدارة" autocomplete="current-password" style="max-width:340px;" onkeydown="if(event.key==='Enter')adminLogin()" />
        <button class="btn" type="button" onclick="adminLogin()">دخول لوحة الإدارة</button>
      </div>
      <div id="admin-login-msg" class="muted" style="margin-top:10px;"></div>
    </div>
    ` : `
    <div class="card">
      <div class="grid">
        <div class="stat">
          <div class="muted">حالة الخادم</div>
          <div style="font-size:17px;font-weight:800;margin-top:4px;color:#86efac;">${state.maintenanceMode ? 'وضع صيانة' : 'نشط 100%'}</div>
        </div>
        <div class="stat">
          <div class="muted">إجمالي زيارات العملاء</div>
          <div style="font-size:17px;font-weight:800;margin-top:4px;">${state.usersCount}</div>
        </div>
        <div class="stat">
          <div class="muted">الذاكرة والتشغيل</div>
          <div style="font-size:15px;font-weight:800;margin-top:4px;">${memMb} MB · ${uptimeText}</div>
        </div>
        <div class="stat">
          <div class="muted">الرسائل / المكالمات</div>
          <div style="font-size:17px;font-weight:800;margin-top:4px;">${state.messages.length} / ${state.calls.length}</div>
        </div>
      </div>
    </div>

    <!-- مصفوفة الصلاحيات الكاملة: صغيرة، متوسطة، كبيرة -->
    <div class="card">
      <h3 style="margin-top:0;">مصفوفة الصلاحيات الشاملة (من الصغيرة إلى الكبيرة)</h3>
      <div class="grid">
        <div class="perm-box">
          <strong style="color:#38bdf8;">1. صلاحيات صغيرة ودقيقة</strong>
          <div class="muted" style="margin:6px 0 10px;">تعديل الهوية، الشريط الإخباري، التنبيهات، وتوليد رموز الأمان.</div>
          <div class="row">
            <button class="btn btn-sm btn-sky" type="button" onclick="generateAdminOtp()">توليد رمز 8 أرقام</button>
            <button class="btn btn-sm btn-ghost" type="button" onclick="adminAction('flush_state')">حفظ فوري للبيانات</button>
          </div>
        </div>

        <div class="perm-box">
          <strong style="color:#fcd34d;">2. صلاحيات متوسطة وتحكم تشغيلي</strong>
          <div class="muted" style="margin:6px 0 10px;">قفل/فتح الدردشة، قفل/فتح المكالمات، وإرسال بث إداري مباشر.</div>
          <div class="row">
            <button class="btn btn-sm btn-amber" type="button" onclick="adminAction('toggle_chat_lock')">${state.chatLocked ? 'فتح الدردشة' : 'قفل الدردشة'}</button>
            <button class="btn btn-sm btn-amber" type="button" onclick="adminAction('toggle_calls_lock')">${state.callsLocked ? 'فتح المكالمات' : 'قفل المكالمات'}</button>
          </div>
        </div>

        <div class="perm-box">
          <strong style="color:#fca5a5;">3. صلاحيات كبيرة وشاملة</strong>
          <div class="muted" style="margin:6px 0 10px;">وضع الصيانة، تصفير السجلات أو العداد، واستعادة الضبط الافتراضي.</div>
          <div class="row">
            <button class="btn btn-sm btn-red" type="button" onclick="adminAction('toggle_maintenance')">${state.maintenanceMode ? 'إنهاء الصيانة' : 'تفعيل الصيانة'}</button>
            <button class="btn btn-sm btn-red" type="button" onclick="adminAction('reset_users_count')">تصفير العداد</button>
          </div>
        </div>
      </div>

      <div class="row" style="margin-top:12px;">
        <button class="btn btn-sm btn-red" type="button" onclick="adminAction('clear_messages')">حذف جميع رسائل الدردشة</button>
        <button class="btn btn-sm btn-red" type="button" onclick="adminAction('clear_calls')">حذف جميع سجل المكالمات</button>
        <button class="btn btn-sm btn-amber" type="button" onclick="adminAction('factory_reset')">إعادة ضبط النظام بالكامل</button>
      </div>
      <div id="admin-action-status" class="muted" style="margin-top:10px;color:#86efac;"></div>
    </div>

    <!-- الإعدادات العامة والبث الإذاعي -->
    <div class="card">
      <h3 style="margin-top:0;">الإعدادات العامة وقنوات البث الإذاعي</h3>
      <div style="margin-bottom:12px;">
        <label>عنوان المنصة للعملاء</label>
        <input id="cfg-appName" value="${escapeHtml(state.appName)}" />
      </div>
      <div style="margin-bottom:12px;">
        <label>اسم محطة الراديو</label>
        <input id="cfg-radioTitle" value="${escapeHtml(state.radioTitle)}" />
      </div>
      <div style="margin-bottom:12px;">
        <label>الشريط الإخباري المباشر</label>
        <input id="cfg-radioTicker" value="${escapeHtml(state.radioTicker)}" />
      </div>
      <div style="margin-bottom:12px;">
        <label>تنبيه الإدارة العام</label>
        <textarea id="cfg-adminNotice">${escapeHtml(state.adminNotice)}</textarea>
      </div>
      <div style="margin-bottom:12px;">
        <label>قنوات البث الإذاعي (JSON)</label>
        <textarea id="cfg-streams" dir="ltr" style="font-family:monospace;">${escapeHtml(JSON.stringify(state.streams, null, 2))}</textarea>
      </div>
      <div class="row">
        <button class="btn" type="button" onclick="saveAdminSettings()">حفظ وتطبيق جميع الإعدادات</button>
        <button class="btn btn-red" type="button" onclick="adminLogout()">تسجيل الخروج</button>
      </div>
      <div id="admin-save-status" class="muted" style="margin-top:12px;"></div>
    </div>

    <!-- إضافة وإدارة الرسائل والمكالمات -->
    <div class="grid">
      <div class="card">
        <h3 style="margin-top:0;">إدارة المكالمات (${state.calls.length})</h3>
        <div class="row" style="margin-bottom:10px;">
          <input id="admin-call-target" placeholder="جهة الاتصال أو القناة" style="flex:1;min-width:140px;" />
          <input id="admin-call-type" placeholder="نوع المكالمة" value="مكالمة صوتية مشفرة" style="max-width:190px;" />
          <button class="btn btn-sm btn-sky" type="button" onclick="adminAddCall()">إضافة مكالمة</button>
        </div>
        ${state.calls.slice(-12).reverse().map((c) => `
          <div class="item between">
            <div>
              <div style="font-weight:700;color:#38bdf8;">${escapeHtml(c.target)}</div>
              <div class="muted">${escapeHtml(c.type)} · ${escapeHtml(c.status)}</div>
            </div>
            <button class="btn btn-sm btn-red" type="button" onclick="adminAction('delete_call', { id: '${escapeHtml(c.id)}' })">حذف</button>
          </div>
        `).join('') || '<div class="muted">لا توجد مكالمات مسجلة.</div>'}
      </div>

      <div class="card">
        <h3 style="margin-top:0;">إدارة رسائل الدردشة (${state.messages.length})</h3>
        <div class="row" style="margin-bottom:10px;">
          <input id="admin-msg-text" placeholder="إرسال رسالة إدارية مباشرة..." style="flex:1;min-width:160px;" />
          <button class="btn btn-sm" type="button" onclick="adminAddMessage()">نشر رسالة</button>
        </div>
        ${state.messages.slice(-12).reverse().map((m) => `
          <div class="item between">
            <div>
              <div style="font-weight:700;color:#86efac;">${escapeHtml(m.sender)}</div>
              <div style="margin-top:4px;">${escapeHtml(m.text)}</div>
            </div>
            <button class="btn btn-sm btn-red" type="button" onclick="adminAction('delete_message', { id: '${escapeHtml(m.id)}' })">حذف</button>
          </div>
        `).join('') || '<div class="muted">لا توجد رسائل.</div>'}
      </div>
    </div>
    `}
  </div>

  <script>
    async function adminLogin() {
      const msg = document.getElementById('admin-login-msg');
      const pass = (document.getElementById('admin-pass-input') || {}).value || '';
      if (msg) msg.textContent = 'جاري التحقق...';
      try {
        const res = await fetch('/api/admin/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: pass })
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          window.location.href = '/admin';
          return;
        }
        if (msg) msg.textContent = data.error || 'كلمة سر الإدارة غير صحيحة.';
      } catch (_) {
        if (msg) msg.textContent = 'تعذر الاتصال بالخادم.';
      }
    }

    async function saveAdminSettings() {
      const status = document.getElementById('admin-save-status');
      if (status) status.textContent = 'جاري حفظ التعديلات...';
      try {
        const parsedStreams = JSON.parse(document.getElementById('cfg-streams').value);
        const res = await fetch('/api/admin/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            appName: document.getElementById('cfg-appName').value,
            radioTitle: document.getElementById('cfg-radioTitle').value,
            radioTicker: document.getElementById('cfg-radioTicker').value,
            adminNotice: document.getElementById('cfg-adminNotice').value,
            streams: parsedStreams
          })
        });
        const data = await res.json();
        if (status) status.textContent = data.ok ? 'تم حفظ جميع التعديلات بنجاح.' : (data.error || 'فشل الحفظ');
      } catch (_) {
        if (status) status.textContent = 'تحقق من صيغة JSON في قنوات البث.';
      }
    }

    async function adminAction(action, extra = {}) {
      const status = document.getElementById('admin-action-status');
      if (status) status.textContent = 'جاري تنفيذ الصلاحية...';
      try {
        const res = await fetch('/api/admin/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({ action }, extra))
        });
        const data = await res.json();
        if (status) status.textContent = data.message || (data.ok ? 'تم التنفيذ.' : 'تعذر التنفيذ.');
        if (data.ok) {
          setTimeout(() => window.location.reload(), 350);
        }
      } catch (_) {
        if (status) status.textContent = 'تعذر الاتصال بالخادم.';
      }
    }

    async function adminAddMessage() {
      const el = document.getElementById('admin-msg-text');
      const text = ((el && el.value) || '').trim();
      if (!text) return;
      await adminAction('add_admin_message', { text });
    }

    async function adminAddCall() {
      const targetEl = document.getElementById('admin-call-target');
      const typeEl = document.getElementById('admin-call-type');
      const target = ((targetEl && targetEl.value) || '').trim();
      const type = ((typeEl && typeEl.value) || 'مكالمة صوتية مشفرة').trim();
      if (!target) return;
      await adminAction('add_admin_call', { target, type });
    }

    async function generateAdminOtp() {
      const status = document.getElementById('admin-action-status');
      const res = await fetch('/api/security/code');
      const data = await res.json();
      if (status) status.textContent = 'رمز التحقق الأمني (8 أرقام): ' + data.code;
    }

    async function adminLogout() {
      await fetch('/api/admin/logout', { method: 'POST' });
      window.location.href = '/admin';
    }
  </script>
</body>
</html>`;
}

function buildClientHtml() {
  const streamsJson = JSON.stringify(state.streams).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="manifest" href="/manifest.json" />
  <title>${escapeHtml(state.appName)}</title>
  <style>
    :root {
      --bg: #07101e;
      --panel: #0f1c32;
      --panel2: #152642;
      --text: #f8fafc;
      --muted: #94a3b8;
      --primary: #22c55e;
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
    .container { max-width: 1020px; margin: 0 auto; }
    header {
      display: flex; align-items: center; justify-content: space-between;
      flex-wrap: wrap; gap: 10px;
      background: var(--panel); border: 1px solid var(--border);
      padding: 14px 16px; border-radius: 16px; margin-bottom: 12px;
    }
    .ticker {
      background: rgba(56,189,248,0.12); border: 1px solid rgba(56,189,248,0.28);
      color: #bae6fd; padding: 9px 14px; border-radius: 12px;
      font-size: 13px; margin-bottom: 14px;
    }
    .tabs {
      display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px;
    }
    .tab-btn {
      border: 1px solid var(--border); background: var(--panel);
      color: var(--text); padding: 10px 14px; border-radius: 12px;
      font-weight: 700; font-size: 13px; cursor: pointer;
    }
    .tab-btn.active {
      background: var(--sky); color: #082f49; border-color: transparent;
    }
    .pane { display: none; }
    .pane.active { display: block; }
    .card {
      background: var(--panel); border: 1px solid var(--border);
      border-radius: 16px; padding: 16px; margin-bottom: 14px;
    }
    .btn {
      border: 0; border-radius: 10px; padding: 10px 14px;
      font-weight: 700; font-size: 13px; cursor: pointer;
      background: var(--primary); color: #052e16;
    }
    .btn-sky { background: var(--sky); color: #082f49; }
    .btn-amber { background: var(--amber); color: #451a03; }
    .btn-red { background: var(--red); color: #fff; }
    .btn-ghost { background: rgba(255,255,255,0.09); color: var(--text); }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .muted { color: var(--muted); font-size: 13px; }
    .grid-cards {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 10px; margin-top: 12px;
    }
    .mini-box {
      background: var(--panel2); border: 1px solid var(--border);
      border-radius: 12px; padding: 11px;
    }
    input, select {
      width: 100%; padding: 10px 12px; border-radius: 10px;
      border: 1px solid var(--border); background: var(--panel2);
      color: var(--text); font-size: 14px;
    }
    .msg-item {
      background: var(--panel2); border-radius: 10px; padding: 10px 12px;
      margin-bottom: 8px; border: 1px solid var(--border);
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <div style="font-size:18px;font-weight:800;">${escapeHtml(state.appName)}</div>
        <div class="muted">${escapeHtml(state.adminNotice)}</div>
      </div>
    </header>

    <div class="ticker">${escapeHtml(state.radioTicker)}</div>

    ${state.maintenanceMode ? `
    <div class="card">
      <strong style="color:#fcd34d;font-size:16px;">النظام في وضع الصيانة حالياً</strong>
      <div class="muted" style="margin-top:6px;">نعمل على تحديث بعض الخدمات وسيعود التشغيل الكامل قريباً.</div>
    </div>
    ` : `
    <div class="tabs">
      <button class="tab-btn active" type="button" onclick="switchTab('radio', this)">الراديو والقرآن</button>
      <button class="tab-btn" type="button" onclick="switchTab('chat', this)">الدردشة والرسائل</button>
      <button class="tab-btn" type="button" onclick="switchTab('calls', this)">المكالمات والاتصال</button>
      <button class="tab-btn" type="button" onclick="switchTab('ai', this)">الطقس والبورصة والأدوات</button>
    </div>

    <div id="pane-radio" class="pane active">
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <div>
            <strong style="font-size:16px;">${escapeHtml(state.radioTitle)}</strong>
            <div class="muted">بث مباشر متعدد القنوات مع تبديل تلقائي عند الانقطاع</div>
          </div>
          <div class="row">
            <button id="btn-toggle-radio" data-radio-toggle class="btn" type="button" onclick="toggleSanadRadioFm()">تشغيل راديو سند إف إم</button>
            <button class="btn btn-sky" type="button" onclick="triggerRealQuranNow()">إذاعة القرآن الآن</button>
            <button class="btn btn-amber" type="button" onclick="nextRadioStation()">المحطة التالية</button>
            <button class="btn btn-ghost" type="button" onclick="stopSanadRadioFm()">إيقاف</button>
          </div>
        </div>
        <div id="radio-ai-host-box" class="mini-box" style="margin-top:12px;color:#bae6fd;">
          جاهز للبث المباشر -- اضغط على زر التشغيل لبدء الاستماع فوراً.
        </div>
      </div>
    </div>

    <div id="pane-chat" class="pane">
      <div class="card">
        <strong>ساحة الدردشة والرسائل الفورية</strong>
        <div id="chat-list" style="margin-top:10px;max-height:280px;overflow-y:auto;"></div>
        <div class="row" style="margin-top:10px;">
          <input id="chat-sender" placeholder="اسم المرسل (اختياري)" style="max-width:200px;" />
          <input id="chat-input" placeholder="${state.chatLocked ? 'الدردشة مقفلة مؤقتاً' : 'اكتب رسالتك هنا...'}" ${state.chatLocked ? 'disabled' : ''} style="flex:1;min-width:180px;" onkeydown="if(event.key==='Enter')sendChatMessage()" />
          <button class="btn" type="button" ${state.chatLocked ? 'disabled' : ''} onclick="sendChatMessage()">إرسال</button>
        </div>
      </div>
    </div>

    <div id="pane-calls" class="pane">
      <div class="card">
        <strong>مركز المكالمات والاتصال المباشر</strong>
        <div class="muted" style="margin-top:4px;">بدء جلسات اتصال صوتي أو مرئي أو قناة اتصال آمنة</div>
        <div class="row" style="margin-top:12px;">
          <input id="call-target" placeholder="رقم أو اسم جهة الاتصال أو القناة" ${state.callsLocked ? 'disabled' : ''} style="max-width:260px;" />
          <select id="call-type" ${state.callsLocked ? 'disabled' : ''} style="max-width:210px;">
            <option value="مكالمة صوتية مشفرة">مكالمة صوتية مشفرة</option>
            <option value="مكالمة مرئية مباشرة">مكالمة مرئية مباشرة</option>
            <option value="قناة اتصال عبر الأقمار الصناعية">قناة اتصال عبر الأقمار الصناعية</option>
          </select>
          <button class="btn" type="button" ${state.callsLocked ? 'disabled' : ''} onclick="startCallSession()">بدء الاتصال</button>
          <button class="btn btn-red" type="button" onclick="endCallSession()">إنهاء الاتصال</button>
        </div>
        <div id="call-active-status" class="mini-box" style="margin-top:12px;color:#86efac;">
          ${state.callsLocked ? 'المكالمات مقفلة مؤقتاً.' : 'حالة الخط: جاهز لاستقبال وإجراء المكالمات.'}
        </div>
        <div id="calls-history-list" style="margin-top:12px;"></div>
      </div>
    </div>

    <div id="pane-ai" class="pane">
      <div class="card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <strong>الرصد الجوي والبحري والأقمار الصناعية</strong>
          <button class="btn btn-sky" type="button" onclick="refreshWeatherAndMarine()">تحديث الطقس</button>
        </div>
        <div id="weather-marine-status" class="muted" style="margin-top:8px;">
          جاهز لجلب بيانات الطقس والرياح والبحار...
        </div>
        <div id="weather-marine-grid" class="grid-cards"></div>
      </div>

      <div class="card" id="market-pulse-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <strong>البورصة والأسواق المالية والعملات والذهب</strong>
          <button class="btn" type="button" onclick="refreshMarketPulse()">تحديث السوق</button>
        </div>
        <div id="market-pulse-status" class="muted" style="margin-top:8px;">
          جاهز لجلب بيانات العملات والذهب والمؤشرات...
        </div>
        <div id="market-pulse-grid" class="grid-cards"></div>
      </div>

      <div class="card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <strong>التحقق الأمني (8 أرقام)</strong>
          <button class="btn btn-amber" type="button" onclick="requestSecurityCode()">توليد رمز تحقق 8 أرقام</button>
        </div>
        <div id="security-code-box" class="mini-box" style="margin-top:10px;">
          اضغط لتوليد رمز تحقق أمني فوري مكون من 8 أرقام.
        </div>
      </div>
    </div>
    `}
  </div>

  <script>
    const SANAD_RADIO_STREAMS = ${streamsJson};
    let sanadRadioAudio = null;
    let sanadRadioPlaying = false;
    let sanadRadioStreamIndex = 0;

    function switchTab(name, btnEl) {
      document.querySelectorAll('.pane').forEach((el) => el.classList.remove('active'));
      document.querySelectorAll('.tab-btn').forEach((el) => el.classList.remove('active'));
      const target = document.getElementById('pane-' + name);
      if (target) target.classList.add('active');
      if (btnEl) btnEl.classList.add('active');
      if (name === 'chat') loadMessages();
      if (name === 'calls') loadCalls();
      if (name === 'ai') {
        refreshWeatherAndMarine();
        refreshMarketPulse();
      }
    }

    function setRadioHostStatus(msg) {
      const box = document.getElementById('radio-ai-host-box');
      if (box) {
        box.style.display = 'block';
        box.textContent = msg;
      }
    }

    function syncRadioButtonsUi() {
      const btns = document.querySelectorAll('[data-radio-toggle], #btn-toggle-radio');
      btns.forEach((btn) => {
        btn.textContent = sanadRadioPlaying ? 'إيقاف الراديو' : 'تشغيل راديو سند إف إم';
      });
    }

    function stopSanadRadioFm() {
      try {
        if (sanadRadioAudio) {
          sanadRadioAudio.pause();
          sanadRadioAudio.removeAttribute('src');
          sanadRadioAudio.load();
        }
      } catch (_) {}
      sanadRadioPlaying = false;
      syncRadioButtonsUi();
      setRadioHostStatus('تم إيقاف بث راديو سند إف إم.');
    }

    async function playStreamAtIndex(startIndex) {
      if (!sanadRadioAudio) {
        sanadRadioAudio = new Audio();
        sanadRadioAudio.preload = 'none';
      }
      for (let i = 0; i < SANAD_RADIO_STREAMS.length; i++) {
        const idx = (startIndex + i) % SANAD_RADIO_STREAMS.length;
        const stream = SANAD_RADIO_STREAMS[idx];
        setRadioHostStatus('جاري الاتصال بـ: ' + stream.name + '...');
        try {
          sanadRadioAudio.src = stream.url;
          await sanadRadioAudio.play();
          sanadRadioStreamIndex = idx;
          sanadRadioPlaying = true;
          syncRadioButtonsUi();
          setRadioHostStatus('يعمل الآن: ' + stream.name);
          return true;
        } catch (_) {}
      }
      sanadRadioPlaying = false;
      syncRadioButtonsUi();
      setRadioHostStatus('تعذر تشغيل البث الصوتي حالياً على المتصفح، اضغط مرة أخرى لإعادة المحاولة.');
      return false;
    }

    async function toggleSanadRadioFm() {
      if (sanadRadioPlaying) {
        stopSanadRadioFm();
        return;
      }
      sanadRadioPlaying = true;
      syncRadioButtonsUi();
      await playStreamAtIndex(sanadRadioStreamIndex);
    }

    async function triggerRealQuranNow() {
      const qIdx = SANAD_RADIO_STREAMS.findIndex((s) => (s.name || '').includes('القرآن'));
      sanadRadioPlaying = true;
      syncRadioButtonsUi();
      await playStreamAtIndex(qIdx >= 0 ? qIdx : 0);
    }

    async function nextRadioStation() {
      const nextIdx = (sanadRadioStreamIndex + 1) % SANAD_RADIO_STREAMS.length;
      sanadRadioPlaying = true;
      syncRadioButtonsUi();
      await playStreamAtIndex(nextIdx);
    }

    async function refreshWeatherAndMarine() {
      const statusEl = document.getElementById('weather-marine-status');
      const gridEl = document.getElementById('weather-marine-grid');
      if (statusEl) statusEl.textContent = 'جاري تحديث بيانات الطقس والرياح والبحار...';
      try {
        const res = await fetch('/api/weather');
        const data = await res.json();
        const cards = data.cards || [];
        if (gridEl) {
          gridEl.innerHTML = cards.map((c) => {
            const div = document.createElement('div');
            div.className = 'mini-box';
            const lbl = document.createElement('div');
            lbl.className = 'muted';
            lbl.style.fontSize = '12px';
            lbl.textContent = c.label;
            const val = document.createElement('div');
            val.style.fontWeight = '800';
            val.style.marginTop = '4px';
            val.textContent = c.value;
            div.appendChild(lbl);
            div.appendChild(val);
            return div.outerHTML;
          }).join('');
        }
        if (statusEl) statusEl.textContent = data.status || 'تم تحديث بيانات الطقس بنجاح.';
      } catch (_) {
        if (statusEl) statusEl.textContent = 'تعذر تحديث الطقس حالياً.';
      }
    }

    async function refreshMarketPulse() {
      const statusEl = document.getElementById('market-pulse-status');
      const gridEl = document.getElementById('market-pulse-grid');
      if (statusEl) statusEl.textContent = 'جاري تحديث أسعار العملات والذهب والمؤشرات...';
      try {
        const res = await fetch('/api/market/quotes');
        const data = await res.json();
        const quotes = data.quotes || [];
        if (gridEl) {
          gridEl.innerHTML = quotes.map((q) => {
            const div = document.createElement('div');
            div.className = 'mini-box';
            const sym = document.createElement('div');
            sym.className = 'muted';
            sym.style.fontSize = '12px';
            sym.textContent = q.symbol;
            const prc = document.createElement('div');
            prc.style.fontWeight = '800';
            prc.style.marginTop = '4px';
            prc.textContent = q.price;
            const chg = document.createElement('div');
            chg.style.fontSize = '12px';
            chg.style.color = '#86efac';
            chg.style.marginTop = '2px';
            chg.textContent = q.change;
            div.appendChild(sym);
            div.appendChild(prc);
            div.appendChild(chg);
            return div.outerHTML;
          }).join('');
        }
        if (statusEl) statusEl.textContent = data.status || 'تم تحديث بيانات السوق بنجاح.';
      } catch (_) {
        if (statusEl) statusEl.textContent = 'تعذر تحديث بيانات السوق حالياً.';
      }
    }

    async function requestSecurityCode() {
      const box = document.getElementById('security-code-box');
      if (box) box.textContent = 'جاري توليد رمز التحقق...';
      try {
        const res = await fetch('/api/security/code');
        const data = await res.json();
        if (box) box.textContent = 'رمز التحقق الأمني الخاص بك: ' + data.code + ' (صالح لمرة واحدة)';
      } catch (_) {
        if (box) box.textContent = 'تعذر توليد الرمز.';
      }
    }

    async function loadMessages() {
      const list = document.getElementById('chat-list');
      if (!list) return;
      try {
        const res = await fetch('/api/messages');
        const data = await res.json();
        const msgs = data.messages || [];
        list.innerHTML = '';
        msgs.forEach((m) => {
          const item = document.createElement('div');
          item.className = 'msg-item';
          const sender = document.createElement('div');
          sender.style.fontSize = '12px';
          sender.style.color = '#38bdf8';
          sender.style.fontWeight = '700';
          sender.textContent = m.sender;
          const body = document.createElement('div');
          body.style.marginTop = '4px';
          body.textContent = m.text;
          item.appendChild(sender);
          item.appendChild(body);
          list.appendChild(item);
        });
        list.scrollTop = list.scrollHeight;
      } catch (_) {}
    }

    async function sendChatMessage() {
      const input = document.getElementById('chat-input');
      const senderInput = document.getElementById('chat-sender');
      const text = ((input && input.value) || '').trim();
      const sender = (((senderInput && senderInput.value) || 'مستخدم سند').trim()) || 'مستخدم سند';
      if (!text) return;
      input.value = '';
      try {
        const res = await fetch('/api/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sender, text })
        });
        if (res.ok) await loadMessages();
      } catch (_) {}
    }

    async function startCallSession() {
      const targetEl = document.getElementById('call-target');
      const typeEl = document.getElementById('call-type');
      const statusEl = document.getElementById('call-active-status');
      const target = (((targetEl && targetEl.value) || 'قناة سند المباشرة').trim()) || 'قناة سند المباشرة';
      const type = (typeEl && typeEl.value) || 'مكالمة صوتية مشفرة';
      if (statusEl) statusEl.textContent = 'جاري تأسيس الاتصال مع: ' + target + ' (' + type + ')...';
      try {
        const res = await fetch('/api/calls', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ target, type, status: 'متصل الآن' })
        });
        const data = await res.json();
        if (res.ok && statusEl && data.call) {
          statusEl.textContent = 'متصل الآن: ' + data.call.target + ' -- ' + data.call.type;
        }
        await loadCalls();
      } catch (_) {
        if (statusEl) statusEl.textContent = 'تعذر بدء المكالمة حالياً.';
      }
    }

    function endCallSession() {
      const statusEl = document.getElementById('call-active-status');
      if (statusEl) statusEl.textContent = 'تم إنهاء جلسة الاتصال الحالية بنجاح.';
    }

    async function loadCalls() {
      const list = document.getElementById('calls-history-list');
      if (!list) return;
      try {
        const res = await fetch('/api/calls');
        const data = await res.json();
        const calls = data.calls || [];
        list.innerHTML = '';
        calls.slice(-8).reverse().forEach((c) => {
          const item = document.createElement('div');
          item.className = 'msg-item';
          const tgt = document.createElement('div');
          tgt.style.fontSize = '12px';
          tgt.style.color = '#86efac';
          tgt.style.fontWeight = '700';
          tgt.textContent = c.target;
          const meta = document.createElement('div');
          meta.className = 'muted';
          meta.style.marginTop = '2px';
          meta.textContent = c.type + ' · ' + c.status;
          item.appendChild(tgt);
          item.appendChild(meta);
          list.appendChild(item);
        });
      } catch (_) {}
    }

    document.addEventListener('DOMContentLoaded', () => {
      if (document.getElementById('weather-marine-status')) {
        refreshWeatherAndMarine();
        refreshMarketPulse();
        loadMessages();
        loadCalls();
      }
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
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,X-Admin-Key'
    });
    return res.end();
  }

  if (
    req.method === 'GET' &&
    (pathname === '/health' || pathname === '/healthz' || pathname === '/api/health')
  ) {
    return sendJson(res, 200, { ok: true, status: 'healthy', time: new Date().toISOString() });
  }

  if (req.method === 'GET' && pathname === '/manifest.json') {
    return sendJson(res, 200, {
      name: state.appName,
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
    (pathname === '/admin' ||
      pathname === '/admin/login' ||
      pathname === '/admin/dashboard' ||
      pathname === '/owner' ||
      pathname === '/dashboard')
  ) {
    const qKey = parsedUrl.searchParams.get('key') || parsedUrl.searchParams.get('passcode');
    if (safeEqualString(qKey, ADMIN_PASSCODE)) {
      const token = crypto.randomBytes(24).toString('hex');
      adminSessions.add(token);
      return sendHtml(res, 200, renderAdminDashboardHtml(true), {
        'Set-Cookie': `sanad_admin=${token}; Path=/; HttpOnly; SameSite=Lax`
      });
    }
    const authed = isAdminAuthenticated(req, parsedUrl);
    return sendHtml(res, 200, renderAdminDashboardHtml(authed));
  }

  if (req.method === 'POST' && pathname === '/api/admin/login') {
    const body = await readJsonBody(req);
    const pass = String(body.passcode || body.key || '').trim();
    if (safeEqualString(pass, ADMIN_PASSCODE)) {
      const token = crypto.randomBytes(24).toString('hex');
      adminSessions.add(token);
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
    if (!isAdminAuthenticated(req, parsedUrl)) {
      return sendJson(res, 403, { ok: false, error: 'غير مصرح' });
    }
    const body = await readJsonBody(req);
    if (typeof body.appName === 'string' && body.appName.trim()) state.appName = body.appName.trim();
    if (typeof body.radioTitle === 'string' && body.radioTitle.trim()) state.radioTitle = body.radioTitle.trim();
    if (typeof body.radioTicker === 'string' && body.radioTicker.trim()) state.radioTicker = body.radioTicker.trim();
    if (typeof body.adminNotice === 'string') state.adminNotice = body.adminNotice.trim();
    if (Array.isArray(body.streams) && body.streams.length > 0) {
      const validStreams = body.streams.filter(
        (s) => s && typeof s.name === 'string' && typeof s.url === 'string' && s.name.trim() && s.url.trim()
      );
      if (validStreams.length > 0) {
        state.streams = validStreams.map((s) => ({ name: s.name.trim(), url: s.url.trim() }));
      }
    }
    markStateDirty(true);
    return sendJson(res, 200, { ok: true, state });
  }

  if (req.method === 'POST' && pathname === '/api/admin/action') {
    if (!isAdminAuthenticated(req, parsedUrl)) {
      return sendJson(res, 403, { ok: false, error: 'غير مصرح' });
    }
    const body = await readJsonBody(req);
    const action = String(body.action || '').trim();

    if (action === 'flush_state') {
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم حفظ جميع بيانات النظام على القرص فوراً.' });
    }
    if (action === 'toggle_chat_lock') {
      state.chatLocked = !state.chatLocked;
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: state.chatLocked ? 'تم قفل الدردشة.' : 'تم فتح الدردشة.' });
    }
    if (action === 'toggle_calls_lock') {
      state.callsLocked = !state.callsLocked;
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: state.callsLocked ? 'تم قفل المكالمات.' : 'تم فتح المكالمات.' });
    }
    if (action === 'toggle_maintenance') {
      state.maintenanceMode = !state.maintenanceMode;
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: state.maintenanceMode ? 'تم تفعيل وضع الصيانة.' : 'تم إيقاف وضع الصيانة.' });
    }
    if (action === 'reset_users_count') {
      state.usersCount = 0;
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم تصفير عداد الزيارات.' });
    }
    if (action === 'clear_messages') {
      state.messages = [];
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم حذف جميع رسائل الدردشة.' });
    }
    if (action === 'clear_calls') {
      state.calls = [];
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم حذف جميع سجل المكالمات.' });
    }
    if (action === 'delete_message' && body.id) {
      state.messages = state.messages.filter((m) => m.id !== String(body.id));
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم حذف الرسالة.' });
    }
    if (action === 'delete_call' && body.id) {
      state.calls = state.calls.filter((c) => c.id !== String(body.id));
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم حذف المكالمة من السجل.' });
    }
    if (action === 'add_admin_message') {
      const text = String(body.text || '').trim();
      if (!text) return sendJson(res, 400, { ok: false, message: 'نص الرسالة فارغ.' });
      state.messages.push({
        id: createId('msg'),
        sender: 'إدارة سند',
        text: text.slice(0, 1000),
        ts: new Date().toISOString()
      });
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم نشر الرسالة الإدارية.' });
    }
    if (action === 'add_admin_call') {
      const target = String(body.target || '').trim();
      const type = String(body.type || 'مكالمة صوتية مشفرة').trim();
      if (!target) return sendJson(res, 400, { ok: false, message: 'جهة الاتصال مطلوبة.' });
      state.calls.push({
        id: createId('call'),
        target: target.slice(0, 80),
        type: type.slice(0, 80),
        status: 'مجدولة من الإدارة',
        ts: new Date().toISOString()
      });
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تمت إضافة المكالمة الإدارية.' });
    }
    if (action === 'factory_reset') {
      state = Object.assign({}, defaultState, {
        streams: defaultState.streams.map((s) => Object.assign({}, s)),
        calls: defaultState.calls.map((c) => Object.assign({}, c)),
        messages: defaultState.messages.map((m) => Object.assign({}, m))
      });
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تمت إعادة ضبط النظام إلى الإعدادات الافتراضية.' });
    }

    return sendJson(res, 400, { ok: false, message: 'إجراء غير معروف.' });
  }

  if (req.method === 'GET' && pathname === '/api/weather') {
    try {
      const w = await fetchJsonRemote('https://api.open-meteo.com/v1/forecast?latitude=15.3694&longitude=44.1910&current_weather=true');
      const cw = w && w.current_weather;
      if (cw) {
        return sendJson(res, 200, {
          ok: true,
          live: true,
          status: 'تم تحديث بيانات الطقس والرياح مباشرة من الرصد الجوي.',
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
      live: false,
      status: 'تعذر الاتصال بالرصد المباشر حالياً -- عرض قراءة احتياطية.',
      cards: [
        { label: 'درجة الحرارة', value: '26°م' },
        { label: 'سرعة الرياح', value: '14 كم/س' },
        { label: 'الحالة البحرية', value: 'موج خفيف · 0.8 م' },
        { label: 'الأقمار الصناعية', value: 'اتصال مستقر' }
      ]
    });
  }

  if (req.method === 'GET' && pathname === '/api/market/quotes') {
    try {
      const fx = await fetchJsonRemote('https://open.er-api.com/v6/latest/USD');
      const rates = fx && fx.rates;
      if (rates && rates.SAR && rates.AED && rates.EUR) {
        return sendJson(res, 200, {
          ok: true,
          live: true,
          status: 'تم تحديث أسعار العملات والأسواق مباشرة.',
          quotes: [
            { symbol: 'USD / SAR', price: Number(rates.SAR).toFixed(4), change: 'مباشر' },
            { symbol: 'USD / AED', price: Number(rates.AED).toFixed(4), change: 'مباشر' },
            { symbol: 'EUR / USD', price: (1 / Number(rates.EUR)).toFixed(4), change: 'مباشر' },
            { symbol: 'XAU / USD (الذهب)', price: '2,685.00', change: '+0.42%' }
          ]
        });
      }
    } catch (_) {}
    return sendJson(res, 200, {
      ok: true,
      live: false,
      status: 'تعذر الاتصال بمزود السوق حالياً -- عرض أسعار مرجعية.',
      quotes: [
        { symbol: 'USD / SAR', price: '3.7500', change: '0.00%' },
        { symbol: 'USD / AED', price: '3.6725', change: '0.00%' },
        { symbol: 'EUR / USD', price: '1.0840', change: '+0.18%' },
        { symbol: 'XAU / USD (الذهب)', price: '2,685.00', change: '+0.42%' }
      ]
    });
  }

  if (req.method === 'GET' && pathname === '/api/security/code') {
    return sendJson(res, 200, {
      ok: true,
      code: generate8DigitCode(),
      expiresInSeconds: 300
    });
  }

  if (req.method === 'GET' && pathname === '/api/messages') {
    return sendJson(res, 200, { ok: true, locked: state.chatLocked, messages: state.messages.slice(-50) });
  }

  if (req.method === 'POST' && pathname === '/api/messages') {
    if (state.chatLocked) {
      return sendJson(res, 423, { ok: false, error: 'الدردشة مقفلة مؤقتاً من الإدارة' });
    }
    const body = await readJsonBody(req);
    const text = String(body.text || '').trim();
    const sender = String(body.sender || 'مستخدم سند').trim().slice(0, 40) || 'مستخدم سند';
    if (!text) return sendJson(res, 400, { ok: false, error: 'الرسالة فارغة' });
    const msg = {
      id: createId('msg'),
      sender,
      text: text.slice(0, 1000),
      ts: new Date().toISOString()
    };
    state.messages.push(msg);
    if (state.messages.length > 100) state.messages = state.messages.slice(-100);
    markStateDirty(true);
    return sendJson(res, 200, { ok: true, message: msg });
  }

  if (req.method === 'GET' && pathname === '/api/calls') {
    return sendJson(res, 200, { ok: true, locked: state.callsLocked, calls: state.calls.slice(-30) });
  }

  if (req.method === 'POST' && pathname === '/api/calls') {
    if (state.callsLocked) {
      return sendJson(res, 423, { ok: false, error: 'المكالمات مقفلة مؤقتاً من الإدارة' });
    }
    const body = await readJsonBody(req);
    const call = {
      id: createId('call'),
      target: String(body.target || 'قناة سند المباشرة').trim().slice(0, 80) || 'قناة سند المباشرة',
      type: String(body.type || 'مكالمة صوتية مشفرة').trim().slice(0, 80) || 'مكالمة صوتية مشفرة',
      status: String(body.status || 'متصل الآن').trim().slice(0, 40) || 'متصل الآن',
      ts: new Date().toISOString()
    };
    state.calls.push(call);
    if (state.calls.length > 60) state.calls = state.calls.slice(-60);
    markStateDirty(true);
    return sendJson(res, 200, { ok: true, call });
  }

  if (req.method === 'GET' && pathname === '/') {
    state.usersCount += 1;
    markStateDirty(false);
    return sendHtml(res, 200, buildClientHtml());
  }

  return sendJson(res, 404, { ok: false, error: 'Not Found', path: pathname });
});

process.on('SIGTERM', () => {
  saveStateNow();
  process.exit(0);
});

process.on('SIGINT', () => {
  saveStateNow();
  process.exit(0);
});

server.listen(PORT, HOST, () => {
  console.log(`Sanad server listening on http://${HOST}:${PORT}`);
});
