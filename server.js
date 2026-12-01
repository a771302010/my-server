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

function createBasePlatformData() {
  return {
    appName: 'برنامج سند -- المنصة الشاملة للاتصال والإعلام والخدمات الذكية',
    radioTitle: 'قنوات راديو سند',
    radioTicker: 'قنوات راديو سند · القناة 2: إذاعة القرآن الكريم المباشرة · البورصة العالمية · الطقس · الذكاء الصناعي · الرسائل والمكالمات.',
    adminNotice: 'النظام متصل ويعمل ببروتوكول المسودة والنشر المعتمد.',
    maintenanceMode: false,
    chatLocked: false,
    callsLocked: false,
    streams: [
      { code: 'SND-01', freq: 'FM 98.5', name: 'راديو سند المباشر', url: 'https://stream.zeno.fm/0r0xa792kwzuv' },
      { code: 'QRN-02', freq: 'LIVE', name: 'إذاعة القرآن الكريم المباشرة', url: 'https://n01.radiojar.com/8s5u5tpdtwzuv' }
    ],
    groups: [
      { id: 'grp-1', name: 'مجموعة الاتصال والتقنية', membersCount: 24 },
      { id: 'grp-2', name: 'مجموعة المتابعة والأسواق', membersCount: 18 }
    ],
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
        text: 'مرحباً بك في نظام سند. يمكنك استخدام الرسائل والمجموعات والمكالمات والراديو والبورصة والطقس والذكاء الصناعي.',
        status: 'delivered',
        ts: new Date().toISOString()
      }
    ]
  };
}

function cloneData(obj) {
  return JSON.parse(JSON.stringify(obj));
}

const initialBase = createBasePlatformData();

const defaultRootState = {
  usersCount: 132,
  live: cloneData(initialBase),
  draft: cloneData(initialBase),
  lastPublishedAt: new Date().toISOString(),
  auditLog: [
    {
      id: 'aud-1',
      action: 'system_init',
      detail: 'تهيئة نسخة العملاء والنسخة التجريبية للإدارة',
      ts: new Date().toISOString()
    }
  ],
  updatedAt: new Date().toISOString()
};

function loadRootState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      // دعم الترقية التلقائية من الهياكل السابقة إن وجدت
      const fallbackLive = parsed.live || {
        appName: parsed.appName || initialBase.appName,
        radioTitle: parsed.radioTitle || initialBase.radioTitle,
        radioTicker: parsed.radioTicker || initialBase.radioTicker,
        adminNotice: parsed.adminNotice || initialBase.adminNotice,
        maintenanceMode: Boolean(parsed.maintenanceMode),
        chatLocked: Boolean(parsed.chatLocked),
        callsLocked: Boolean(parsed.callsLocked),
        streams: Array.isArray(parsed.streams) && parsed.streams.length ? parsed.streams : initialBase.streams,
        groups: Array.isArray(parsed.groups) && parsed.groups.length ? parsed.groups : initialBase.groups,
        calls: Array.isArray(parsed.calls) ? parsed.calls : initialBase.calls,
        messages: Array.isArray(parsed.messages) ? parsed.messages : initialBase.messages
      };
      const fallbackDraft = parsed.draft || cloneData(fallbackLive);
      return {
        usersCount: Number(parsed.usersCount || 0),
        live: fallbackLive,
        draft: fallbackDraft,
        lastPublishedAt: parsed.lastPublishedAt || new Date().toISOString(),
        auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : defaultRootState.auditLog,
        updatedAt: parsed.updatedAt || new Date().toISOString()
      };
    }
  } catch (err) {
    console.error('State load warning:', err.message);
  }
  return cloneData(defaultRootState);
}

let rootState = loadRootState();
let dirtyState = false;

function saveStateNow() {
  try {
    rootState.updatedAt = new Date().toISOString();
    fs.writeFileSync(STATE_FILE, JSON.stringify(rootState, null, 2), 'utf8');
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

function createId(prefix) {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

function recordAudit(action, detail) {
  rootState.auditLog.push({
    id: createId('aud'),
    action: String(action || 'action'),
    detail: String(detail || ''),
    ts: new Date().toISOString()
  });
  if (rootState.auditLog.length > 120) {
    rootState.auditLog = rootState.auditLog.slice(-120);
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

function buildAiTechnicalAnswer(question) {
  const q = String(question || '').trim();
  if (!q) {
    return 'أهلاً بك في مساعد سند التقني. اكتب سؤالك حول الخوادم، الشبكات، البث، أو البروتوكولات وسأجيبك مباشرة.';
  }
  if (q.includes('راديو') || q.includes('بث') || q.includes('تردد') || q.includes('قرآن')) {
    return 'بروتوكول البث يدعم قنوات متعددة متتابعة مع تبديل تلقائي عند الانقطاع، ويمكن إضافة القنوات المتعاقدة بكود ورابط بث مباشر أو تردد تعريفي.';
  }
  if (q.includes('سيرفر') || q.includes('خادم') || q.includes('نشر') || q.includes('render') || q.includes('صلاحيات')) {
    return 'يعمل النظام بنموذج فصل البيئة التجريبية (Draft) عن بيئة العملاء (Live) لضمان اختبار التعديلات والصلاحيات قبل نشرها للعملاء دون انقطاع.';
  }
  if (q.includes('بورصة') || q.includes('نفط') || q.includes('ذهب') || q.includes('فضة') || q.includes('طقس')) {
    return 'تجمع وحدة الأسواق والطقس بيانات الطاقة والمعادن والسلع والعملات مع حالة الطقس والرياح والبحار في واجهة منظمة وسريعة التحديث.';
  }
  return `تم تحليل الاستفسار التقني: "${q}". يوصى بمراجعة حالة الخدمة، التأكد من استقرار الاتصال الشبكي، واختبار التغيير في النسخة التجريبية قبل نشره لنسخة العملاء.`;
}

function renderAdminDashboardHtml(authed) {
  const memMb = Math.round((process.memoryUsage().rss || 0) / (1024 * 1024));
  const uptimeText = formatUptime(process.uptime());
  const d = rootState.draft;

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
    .wrap { max-width: 1120px; margin: 0 auto; }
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
      display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px;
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
        <div class="muted">نسخة تجريبية مستقلة للإدارة + زر نشر التحديثات إلى العملاء + صلاحيات شاملة</div>
      </div>
      <div class="row">
        <span class="badge">${authed ? 'صلاحية مالك النظام الكاملة' : 'بوابة الإدارة المحمية'}</span>
        <a class="btn btn-ghost" href="/">واجهة العملاء المباشرة</a>
      </div>
    </div>

    ${!authed ? `
    <div class="card">
      <h2 style="margin-top:0;">تسجيل دخول الإدارة</h2>
      <p class="muted">أدخل كلمة سر الإدارة للدخول إلى نسخة الإدارة التجريبية وصلاحيات النشر للعملاء.</p>
      <div class="row" style="margin-top:12px;">
        <input id="admin-pass-input" type="password" placeholder="أدخل كلمة سر الإدارة" autocomplete="current-password" style="max-width:340px;" onkeydown="if(event.key==='Enter')adminLogin()" />
        <button class="btn" type="button" onclick="adminLogin()">دخول لوحة الإدارة</button>
      </div>
      <div id="admin-login-msg" class="muted" style="margin-top:10px;"></div>
    </div>
    ` : `
    <div class="card">
      <div class="between" style="margin-bottom:12px;">
        <div>
          <strong style="font-size:16px;color:#38bdf8;">إدارة النسخة التجريبية والنشر إلى العملاء</strong>
          <div class="muted">عدّل وجرّب في النسخة التجريبية بحرية، ثم اضغط "تحديث ونشر إلى العملاء" لتطبيقها على العملاء.</div>
        </div>
        <div class="row">
          <button class="btn" type="button" onclick="adminAction('publish_to_clients')">تحديث ونشر إلى العملاء</button>
          <button class="btn btn-amber" type="button" onclick="adminAction('pull_from_clients')">مزامنة من نسخة العملاء</button>
        </div>
      </div>
      <div class="grid">
        <div class="stat">
          <div class="muted">حالة النسخة التجريبية</div>
          <div style="font-size:16px;font-weight:800;margin-top:4px;color:#38bdf8;">${d.maintenanceMode ? 'صيانة في التجربة' : 'جاهزة للتجربة'}</div>
        </div>
        <div class="stat">
          <div class="muted">إجمالي زيارات العملاء</div>
          <div style="font-size:17px;font-weight:800;margin-top:4px;">${rootState.usersCount}</div>
        </div>
        <div class="stat">
          <div class="muted">الذاكرة والتشغيل</div>
          <div style="font-size:15px;font-weight:800;margin-top:4px;">${memMb} MB · ${uptimeText}</div>
        </div>
        <div class="stat">
          <div class="muted">آخر نشر للعملاء</div>
          <div style="font-size:12px;font-weight:700;margin-top:6px;color:#86efac;" dir="ltr">${escapeHtml(rootState.lastPublishedAt)}</div>
        </div>
      </div>
    </div>

    <div class="card">
      <h3 style="margin-top:0;">مصفوفة الصلاحيات الشاملة (صغيرة، متوسطة، كبيرة)</h3>
      <div class="grid">
        <div class="perm-box">
          <strong style="color:#38bdf8;">1. صلاحيات صغيرة ودقيقة</strong>
          <div class="muted" style="margin:6px 0 10px;">توليد رموز 8 أرقام وحفظ الحالة الفوري.</div>
          <div class="row">
            <button class="btn btn-sm btn-sky" type="button" onclick="generateAdminOtp()">توليد رمز 8 أرقام</button>
            <button class="btn btn-sm btn-ghost" type="button" onclick="adminAction('flush_state')">حفظ فوري</button>
          </div>
        </div>

        <div class="perm-box">
          <strong style="color:#fcd34d;">2. صلاحيات متوسطة وتحكم تشغيلي</strong>
          <div class="muted" style="margin:6px 0 10px;">قفل/فتح الدردشة والمكالمات في النسخة التجريبية.</div>
          <div class="row">
            <button class="btn btn-sm btn-amber" type="button" onclick="adminAction('toggle_chat_lock')">${d.chatLocked ? 'فتح الدردشة' : 'قفل الدردشة'}</button>
            <button class="btn btn-sm btn-amber" type="button" onclick="adminAction('toggle_calls_lock')">${d.callsLocked ? 'فتح المكالمات' : 'قفل المكالمات'}</button>
          </div>
        </div>

        <div class="perm-box">
          <strong style="color:#fca5a5;">3. صلاحيات كبيرة وشاملة</strong>
          <div class="muted" style="margin:6px 0 10px;">وضع الصيانة، تصفير العدادات، واستعادة الضبط.</div>
          <div class="row">
            <button class="btn btn-sm btn-red" type="button" onclick="adminAction('toggle_maintenance')">${d.maintenanceMode ? 'إنهاء الصيانة' : 'تفعيل الصيانة'}</button>
            <button class="btn btn-sm btn-red" type="button" onclick="adminAction('reset_users_count')">تصفير العداد</button>
          </div>
        </div>
      </div>

      <div class="row" style="margin-top:12px;">
        <button class="btn btn-sm btn-red" type="button" onclick="adminAction('clear_messages')">مسح رسائل التجربة</button>
        <button class="btn btn-sm btn-red" type="button" onclick="adminAction('clear_calls')">مسح مكالمات التجربة</button>
        <button class="btn btn-sm btn-ghost" type="button" onclick="adminAction('clear_audit')">مسح سجل الرقابة</button>
        <button class="btn btn-sm btn-amber" type="button" onclick="adminAction('factory_reset')">إعادة الضبط الافتراضي</button>
      </div>
      <div id="admin-action-status" class="muted" style="margin-top:10px;color:#86efac;"></div>
    </div>

    <div class="card">
      <h3 style="margin-top:0;">إعدادات النسخة التجريبية وقنوات راديو سند</h3>
      <div style="margin-bottom:12px;">
        <label>عنوان المنصة</label>
        <input id="cfg-appName" value="${escapeHtml(d.appName)}" />
      </div>
      <div style="margin-bottom:12px;">
        <label>عنوان قسم الراديو</label>
        <input id="cfg-radioTitle" value="${escapeHtml(d.radioTitle)}" />
      </div>
      <div style="margin-bottom:12px;">
        <label>الشريط الإخباري</label>
        <input id="cfg-radioTicker" value="${escapeHtml(d.radioTicker)}" />
      </div>
      <div style="margin-bottom:12px;">
        <label>تنبيه النظام</label>
        <textarea id="cfg-adminNotice">${escapeHtml(d.adminNotice)}</textarea>
      </div>
      <div style="margin-bottom:12px;">
        <label>قنوات راديو سند والقنوات المتعاقدة (JSON)</label>
        <textarea id="cfg-streams" dir="ltr" style="font-family:monospace;">${escapeHtml(JSON.stringify(d.streams, null, 2))}</textarea>
      </div>
      <div class="row">
        <button class="btn btn-sky" type="button" onclick="saveAdminSettings()">حفظ في النسخة التجريبية</button>
        <button class="btn" type="button" onclick="saveAndPublish()">حفظ ونشر مباشرة للعملاء</button>
        <button class="btn btn-red" type="button" onclick="adminLogout()">تسجيل الخروج</button>
      </div>
      <div id="admin-save-status" class="muted" style="margin-top:12px;"></div>
    </div>

    <div class="grid">
      <div class="card">
        <h3 style="margin-top:0;">إدارة المكالمات (${d.calls.length})</h3>
        <div class="row" style="margin-bottom:10px;">
          <input id="admin-call-target" placeholder="جهة الاتصال أو القناة" style="flex:1;min-width:140px;" />
          <input id="admin-call-type" placeholder="نوع المكالمة" value="مكالمة صوتية مشفرة" style="max-width:190px;" />
          <button class="btn btn-sm btn-sky" type="button" onclick="adminAddCall()">إضافة مكالمة</button>
        </div>
        ${d.calls.slice(-10).reverse().map((c) => `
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
        <h3 style="margin-top:0;">إدارة الرسائل (${d.messages.length})</h3>
        <div class="row" style="margin-bottom:10px;">
          <input id="admin-msg-text" placeholder="إرسال رسالة إدارية..." style="flex:1;min-width:160px;" />
          <button class="btn btn-sm" type="button" onclick="adminAddMessage()">نشر رسالة</button>
        </div>
        ${d.messages.slice(-10).reverse().map((m) => `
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

    <div class="card">
      <h3 style="margin-top:0;">سجل الرقابة والتدقيق الإداري (Audit Log)</h3>
      ${rootState.auditLog.slice(-15).reverse().map((a) => `
        <div class="item between">
          <div>
            <strong style="color:#fcd34d;">${escapeHtml(a.action)}</strong>
            <div class="muted">${escapeHtml(a.detail)}</div>
          </div>
          <div class="muted" dir="ltr">${escapeHtml(a.ts)}</div>
        </div>
      `).join('') || '<div class="muted">لا توجد سجلات رقابة بعد.</div>'}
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

    async function saveAdminSettings(publishAfter = false) {
      const status = document.getElementById('admin-save-status');
      if (status) status.textContent = 'جاري حفظ إعدادات النسخة التجريبية...';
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
        if (!res.ok || !data.ok) {
          if (status) status.textContent = data.error || 'فشل الحفظ';
          return;
        }
        if (publishAfter) {
          await adminAction('publish_to_clients');
        } else if (status) {
          status.textContent = 'تم الحفظ في النسخة التجريبية بنجاح.';
        }
      } catch (_) {
        if (status) status.textContent = 'تحقق من صيغة JSON في قنوات الراديو.';
      }
    }

    async function saveAndPublish() {
      await saveAdminSettings(true);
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
          setTimeout(() => window.location.reload(), 300);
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
  const c = rootState.live;
  const streamsJson = JSON.stringify(c.streams).replace(/</g, '\\u003c');
  const groupsJson = JSON.stringify(c.groups || []).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="manifest" href="/manifest.json" />
  <title>${escapeHtml(c.appName)}</title>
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
      background: var(--panel); border: 1px solid var(--border);
      padding: 14px 16px; border-radius: 16px; margin-bottom: 12px;
    }
    .ticker {
      background: rgba(56,189,248,0.12); border: 1px solid rgba(56,189,248,0.28);
      color: #bae6fd; padding: 9px 14px; border-radius: 12px;
      font-size: 13px; margin-bottom: 14px;
    }
    .menu-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 10px; margin-bottom: 14px;
    }
    .menu-card {
      background: var(--panel); border: 1px solid var(--border);
      border-radius: 14px; padding: 14px; text-align: right;
      color: var(--text); cursor: pointer; font-weight: 800; font-size: 14px;
    }
    .menu-card.active {
      border-color: var(--sky); background: #142a4b; color: #7dd3fc;
    }
    .menu-sub { font-size: 12px; font-weight: 400; color: var(--muted); margin-top: 4px; }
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
    .btn-sm { padding: 6px 10px; font-size: 12px; border-radius: 8px; }
    .btn-sky { background: var(--sky); color: #082f49; }
    .btn-amber { background: var(--amber); color: #451a03; }
    .btn-red { background: var(--red); color: #fff; }
    .btn-ghost { background: rgba(255,255,255,0.09); color: var(--text); }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .between { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .muted { color: var(--muted); font-size: 13px; }
    .grid-cards {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 10px; margin-top: 12px;
    }
    .mini-box {
      background: var(--panel2); border: 1px solid var(--border);
      border-radius: 12px; padding: 12px;
    }
    .channel-item {
      background: var(--panel2); border: 1px solid var(--border);
      border-radius: 12px; padding: 12px; margin-bottom: 10px;
    }
    .ch-badge {
      display: inline-block; padding: 3px 9px; border-radius: 999px;
      font-size: 11px; font-weight: 800; background: rgba(56,189,248,0.18); color: #7dd3fc;
    }
    input, select, textarea {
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
      <div style="font-size:18px;font-weight:800;">${escapeHtml(c.appName)}</div>
      <div class="muted" style="margin-top:4px;">${escapeHtml(c.adminNotice)}</div>
    </header>

    <div class="ticker">${escapeHtml(c.radioTicker)}</div>

    ${c.maintenanceMode ? `
    <div class="card">
      <strong style="color:#fcd34d;font-size:16px;">النظام في وضع الصيانة حالياً</strong>
      <div class="muted" style="margin-top:6px;">نعمل على تحديث بعض الخدمات وسيعود التشغيل الكامل قريباً.</div>
    </div>
    ` : `
    <div class="menu-grid">
      <button class="menu-card active" type="button" onclick="openSection('radio', this)">
        قنوات راديو سند
        <div class="menu-sub">سند + القناة 2 القرآن المباشر</div>
      </button>
      <button class="menu-card" type="button" onclick="openSection('market', this)">
        البورصة العالمية
        <div class="menu-sub">النفط، الذهب، الفضة، السلع</div>
      </button>
      <button class="menu-card" type="button" onclick="openSection('weather', this)">
        الطقس
        <div class="menu-sub">الحرارة، الرياح، والبحار</div>
      </button>
      <button class="menu-card" type="button" onclick="openSection('ai', this)">
        الذكاء الصناعي
        <div class="menu-sub">المساعد التقني الذكي</div>
      </button>
      <button class="menu-card" type="button" onclick="openSection('comm', this)">
        الرسائل والمجموعات والمكالمات
        <div class="menu-sub">دردشة، مجموعات، واتصال</div>
      </button>
      <button class="menu-card" type="button" onclick="openSection('settings', this)">
        الإعدادات
        <div class="menu-sub">التعليمات ومشاركة البرنامج</div>
      </button>
    </div>

    <!-- 1. قنوات راديو سند -->
    <div id="sec-radio" class="pane active">
      <div class="card">
        <div class="between">
          <div>
            <strong style="font-size:16px;">${escapeHtml(c.radioTitle)}</strong>
            <div class="muted">اختر القناة المطلوبة أو انتقل إلى القناة التالية</div>
          </div>
          <div class="row">
            <button class="btn btn-amber" type="button" onclick="nextChannel()">القناة التالية</button>
            <button class="btn btn-ghost" type="button" onclick="stopAudio()">إيقاف البث</button>
          </div>
        </div>
        <div id="radio-status-box" class="mini-box" style="margin-top:12px;color:#86efac;">
          جاهز للبث المباشر -- اختر قناة من القائمة أدناه.
        </div>
        <div id="radio-channels-list" style="margin-top:12px;"></div>
      </div>
    </div>

    <!-- 2. البورصة العالمية -->
    <div id="sec-market" class="pane">
      <div class="card">
        <div class="between">
          <div>
            <strong style="font-size:16px;">البورصة العالمية</strong>
            <div class="muted">النفط، الذهب، الفضة، الدقيق، السكر، الأسمدة (اليوريا)، والعملات</div>
          </div>
          <button class="btn" type="button" onclick="loadMarket()">تحديث البورصة</button>
        </div>
        <div id="market-status" class="muted" style="margin-top:8px;">اضغط على بند لعرض تفاصيله أو تحديث الأسعار.</div>
        <div id="market-grid" class="grid-cards"></div>
        <div id="market-detail" class="mini-box" style="margin-top:12px;display:none;"></div>
      </div>
    </div>

    <!-- 3. الطقس -->
    <div id="sec-weather" class="pane">
      <div class="card">
        <div class="between">
          <div>
            <strong style="font-size:16px;">معلومات الطقس</strong>
            <div class="muted">درجة الحرارة، سرعة واتجاه الرياح، والحالة البحرية</div>
          </div>
          <button class="btn btn-sky" type="button" onclick="loadWeather()">تحديث الطقس</button>
        </div>
        <div id="weather-status" class="muted" style="margin-top:8px;">جاري تحميل بيانات الطقس...</div>
        <div id="weather-grid" class="grid-cards"></div>
      </div>
    </div>

    <!-- 4. الذكاء الصناعي -->
    <div id="sec-ai" class="pane">
      <div class="card">
        <strong style="font-size:16px;">الذكاء الصناعي -- المساعد التقني</strong>
        <div class="muted" style="margin-top:4px;">اسأل عن البث، الشبكات، الخوادم، الأسواق، أو أي مساعدة تقنية</div>
        <div class="row" style="margin-top:12px;">
          <input id="ai-question-input" placeholder="اكتب سؤالك التقني هنا..." style="flex:1;min-width:200px;" onkeydown="if(event.key==='Enter')askAiAssistant()" />
          <button class="btn btn-sky" type="button" onclick="askAiAssistant()">إرسال للذكاء الصناعي</button>
        </div>
        <div id="ai-answer-box" class="mini-box" style="margin-top:12px;color:#bae6fd;">
          مرحباً بك. اكتب سؤالك التقني وسيتم الرد فوراً.
        </div>
      </div>
    </div>

    <!-- 5. الرسائل والمجموعات والمكالمات -->
    <div id="sec-comm" class="pane">
      <div class="card">
        <div class="between">
          <strong>الرسائل والمجموعات والمكالمات</strong>
          <div class="row">
            <button class="btn btn-sm btn-sky" type="button" onclick="switchCommSub('chat')">الرسائل</button>
            <button class="btn btn-sm btn-amber" type="button" onclick="switchCommSub('groups')">المجموعات</button>
            <button class="btn btn-sm" type="button" onclick="switchCommSub('calls')">المكالمات</button>
          </div>
        </div>

        <div id="comm-sub-chat" style="margin-top:14px;">
          <div class="between" style="margin-bottom:8px;">
            <span class="muted">الدردشة والرسائل الفورية (✓ مرسلة · ✓✓ مستلمة)</span>
            <div class="row">
              <button class="btn btn-sm btn-ghost" type="button" onclick="undoLastMessage()">تراجع عن آخر رسالة</button>
              <button class="btn btn-sm btn-red" type="button" onclick="clearAllMessages()">حذف جماعي</button>
            </div>
          </div>
          <div id="chat-list" style="max-height:240px;overflow-y:auto;"></div>
          <div class="row" style="margin-top:10px;">
            <input id="chat-sender" placeholder="اسم المرسل" style="max-width:180px;" />
            <input id="chat-input" placeholder="${c.chatLocked ? 'الدردشة مقفلة حالياً' : 'اكتب رسالتك...'}" ${c.chatLocked ? 'disabled' : ''} style="flex:1;min-width:170px;" onkeydown="if(event.key==='Enter')sendMessage()" />
            <button class="btn" type="button" ${c.chatLocked ? 'disabled' : ''} onclick="sendMessage()">إرسال</button>
          </div>
        </div>

        <div id="comm-sub-groups" style="display:none;margin-top:14px;">
          <div class="muted" style="margin-bottom:8px;">المجموعات النشطة</div>
          <div id="groups-list"></div>
        </div>

        <div id="comm-sub-calls" style="display:none;margin-top:14px;">
          <div class="muted" style="margin-bottom:8px;">المكالمات الصوتية والمرئية</div>
          <div class="row">
            <input id="call-target" placeholder="جهة الاتصال أو القناة" ${c.callsLocked ? 'disabled' : ''} style="max-width:240px;" />
            <select id="call-type" ${c.callsLocked ? 'disabled' : ''} style="max-width:200px;">
              <option value="مكالمة صوتية">مكالمة صوتية</option>
              <option value="مكالمة فيديو">مكالمة فيديو</option>
            </select>
            <button class="btn" type="button" ${c.callsLocked ? 'disabled' : ''} onclick="startCall()">بدء المكالمة</button>
            <button class="btn btn-red" type="button" onclick="endCall()">إنهاء</button>
          </div>
          <div id="call-status" class="mini-box" style="margin-top:10px;color:#86efac;">
            ${c.callsLocked ? 'المكالمات مقفلة حالياً.' : 'جاهز لإجراء المكالمات الصوتية والمرئية.'}
          </div>
          <div id="calls-list" style="margin-top:10px;"></div>
        </div>
      </div>
    </div>

    <!-- 6. الإعدادات (التعليمات + مشاركة البرنامج) -->
    <div id="sec-settings" class="pane">
      <div class="card">
        <strong style="font-size:16px;">الإعدادات</strong>
        <div class="mini-box" style="margin-top:12px;">
          <strong style="color:#38bdf8;">التعليمات</strong>
          <div class="muted" style="margin-top:6px;line-height:1.7;">
            • اختر قناة من «قنوات راديو سند» للاستماع المباشر (بما فيها القناة الثانية: إذاعة القرآن الكريم المباشرة).<br/>
            • استعرض السلع والمعادن والعملات من «البورصة العالمية» واطّلع على «الطقس» و«الذكاء الصناعي».<br/>
            • استخدم «الرسائل والمجموعات والمكالمات» للتواصل مع إمكانية التراجع أو الحذف الجماعي.
          </div>
        </div>
        <div class="mini-box" style="margin-top:12px;">
          <strong style="color:#86efac;">مشاركة البرنامج مع العملاء والأصدقاء</strong>
          <div class="muted" style="margin-top:6px;">شارك رابط المنصة مباشرة مع من تحب:</div>
          <div class="row" style="margin-top:10px;">
            <input id="share-url-input" readonly value="" style="flex:1;min-width:200px;" dir="ltr" />
            <button class="btn btn-sky" type="button" onclick="shareAppLink()">مشاركة / نسخ الرابط</button>
          </div>
          <div id="share-feedback" class="muted" style="margin-top:8px;color:#86efac;"></div>
        </div>
      </div>
    </div>
    `}
  </div>

  <script>
    const RADIO_CHANNELS = ${streamsJson};
    const INITIAL_GROUPS = ${groupsJson};
    let audioPlayer = null;
    let currentChannelIndex = 0;
    let isPlaying = false;

    function openSection(secName, cardEl) {
      document.querySelectorAll('.pane').forEach((p) => p.classList.remove('active'));
      document.querySelectorAll('.menu-card').forEach((m) => m.classList.remove('active'));
      const target = document.getElementById('sec-' + secName);
      if (target) target.classList.add('active');
      if (cardEl) cardEl.classList.add('active');

      if (secName === 'radio') renderChannels();
      if (secName === 'market') loadMarket();
      if (secName === 'weather') loadWeather();
      if (secName === 'comm') {
        loadMessages();
        renderGroups();
        loadCalls();
      }
      if (secName === 'settings') {
        const inp = document.getElementById('share-url-input');
        if (inp) inp.value = window.location.origin + '/';
      }
    }

    function setRadioStatus(text) {
      const box = document.getElementById('radio-status-box');
      if (box) box.textContent = text;
    }

    function stopAudio() {
      try {
        if (audioPlayer) {
          audioPlayer.pause();
          audioPlayer.removeAttribute('src');
          audioPlayer.load();
        }
      } catch (_) {}
      isPlaying = false;
      setRadioStatus('تم إيقاف البث.');
    }

    async function playChannelAt(idx) {
      if (!RADIO_CHANNELS.length) return;
      if (!audioPlayer) {
        audioPlayer = new Audio();
        audioPlayer.preload = 'none';
      }
      if (isPlaying && currentChannelIndex === idx) {
        stopAudio();
        return;
      }
      for (let i = 0; i < RADIO_CHANNELS.length; i++) {
        const targetIdx = (idx + i) % RADIO_CHANNELS.length;
        const ch = RADIO_CHANNELS[targetIdx];
        setRadioStatus('جاري الاتصال بـ: ' + ch.name + ' (' + (ch.freq || '') + ')...');
        try {
          audioPlayer.src = ch.url;
          await audioPlayer.play();
          currentChannelIndex = targetIdx;
          isPlaying = true;
          setRadioStatus('يعمل الآن: ' + ch.name + ' · كود: ' + (ch.code || ''));
          return;
        } catch (_) {}
      }
      isPlaying = false;
      setRadioStatus('تعذر تشغيل البث حالياً، اضغط مرة أخرى للمحاولة.');
    }

    function nextChannel() {
      playChannelAt((currentChannelIndex + 1) % RADIO_CHANNELS.length);
    }

    function renderChannels() {
      const list = document.getElementById('radio-channels-list');
      if (!list) return;
      list.innerHTML = '';
      RADIO_CHANNELS.forEach((ch, idx) => {
        const box = document.createElement('div');
        box.className = 'channel-item between';
        const info = document.createElement('div');
        const badge = document.createElement('span');
        badge.className = 'ch-badge';
        badge.textContent = (ch.code || ('CH-' + (idx + 1))) + (ch.freq ? ' · ' + ch.freq : '');
        const title = document.createElement('div');
        title.style.fontWeight = '800';
        title.style.marginTop = '6px';
        title.textContent = (idx + 1) + '. ' + ch.name;
        info.appendChild(badge);
        info.appendChild(title);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = idx === 1 ? 'btn btn-sky' : 'btn';
        btn.textContent = 'تشغيل القناة';
        btn.onclick = () => playChannelAt(idx);

        box.appendChild(info);
        box.appendChild(btn);
        list.appendChild(box);
      });
    }

    async function loadMarket() {
      const statusEl = document.getElementById('market-status');
      const gridEl = document.getElementById('market-grid');
      const detailEl = document.getElementById('market-detail');
      if (detailEl) detailEl.style.display = 'none';
      if (statusEl) statusEl.textContent = 'جاري تحديث بيانات البورصة العالمية...';
      try {
        const res = await fetch('/api/market/quotes');
        const data = await res.json();
        const items = data.items || [];
        if (gridEl) {
          gridEl.innerHTML = '';
          items.forEach((item) => {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'mini-box';
            card.style.textAlign = 'right';
            card.style.cursor = 'pointer';
            card.innerHTML =
              '<div class="muted" style="font-size:12px;">' + escapeJsText(item.name) + '</div>' +
              '<div style="font-weight:800;margin-top:4px;">' + escapeJsText(item.price) + '</div>' +
              '<div style="font-size:12px;color:#86efac;margin-top:2px;">' + escapeJsText(item.change) + '</div>';
            card.onclick = () => {
              if (detailEl) {
                detailEl.style.display = 'block';
                detailEl.textContent = item.name + ' -- السعر: ' + item.price + ' (' + item.change + ') · ' + item.note;
              }
            };
            gridEl.appendChild(card);
          });
        }
        if (statusEl) statusEl.textContent = data.status || 'تم تحديث البورصة العالمية.';
      } catch (_) {
        if (statusEl) statusEl.textContent = 'تعذر تحديث البورصة حالياً.';
      }
    }

    function escapeJsText(s) {
      return String(s || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    async function loadWeather() {
      const statusEl = document.getElementById('weather-status');
      const gridEl = document.getElementById('weather-grid');
      if (statusEl) statusEl.textContent = 'جاري تحديث معلومات الطقس...';
      try {
        const res = await fetch('/api/weather');
        const data = await res.json();
        const cards = data.cards || [];
        if (gridEl) {
          gridEl.innerHTML = '';
          cards.forEach((c) => {
            const div = document.createElement('div');
            div.className = 'mini-box';
            div.innerHTML =
              '<div class="muted" style="font-size:12px;">' + escapeJsText(c.label) + '</div>' +
              '<div style="font-weight:800;margin-top:4px;">' + escapeJsText(c.value) + '</div>';
            gridEl.appendChild(div);
          });
        }
        if (statusEl) statusEl.textContent = data.status || 'تم تحديث الطقس.';
      } catch (_) {
        if (statusEl) statusEl.textContent = 'تعذر تحديث الطقس حالياً.';
      }
    }

    async function askAiAssistant() {
      const input = document.getElementById('ai-question-input');
      const box = document.getElementById('ai-answer-box');
      const q = ((input && input.value) || '').trim();
      if (!q) return;
      if (box) box.textContent = 'جاري التحليل التقني...';
      try {
        const res = await fetch('/api/ai/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: q })
        });
        const data = await res.json();
        if (box) box.textContent = data.answer || 'تم الاستلام.';
      } catch (_) {
        if (box) box.textContent = 'تعذر الاتصال بالمساعد التقني.';
      }
    }

    function switchCommSub(sub) {
      ['chat', 'groups', 'calls'].forEach((k) => {
        const el = document.getElementById('comm-sub-' + k);
        if (el) el.style.display = (k === sub) ? 'block' : 'none';
      });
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
          item.className = 'msg-item between';
          const left = document.createElement('div');
          const sender = document.createElement('div');
          sender.style.fontSize = '12px';
          sender.style.color = '#38bdf8';
          sender.style.fontWeight = '700';
          sender.textContent = m.sender + ' · ' + (m.status === 'read' ? '✓✓' : '✓');
          const body = document.createElement('div');
          body.style.marginTop = '4px';
          body.textContent = m.text;
          left.appendChild(sender);
          left.appendChild(body);

          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'btn btn-sm btn-red';
          delBtn.textContent = 'حذف';
          delBtn.onclick = async () => {
            await fetch('/api/messages/' + encodeURIComponent(m.id), { method: 'DELETE' });
            await loadMessages();
          };

          item.appendChild(left);
          item.appendChild(delBtn);
          list.appendChild(item);
        });
        list.scrollTop = list.scrollHeight;
      } catch (_) {}
    }

    async function sendMessage() {
      const input = document.getElementById('chat-input');
      const senderInput = document.getElementById('chat-sender');
      const text = ((input && input.value) || '').trim();
      const sender = (((senderInput && senderInput.value) || 'مستخدم سند').trim()) || 'مستخدم سند';
      if (!text) return;
      input.value = '';
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sender, text })
      });
      if (res.ok) await loadMessages();
    }

    async function undoLastMessage() {
      await fetch('/api/messages/undo', { method: 'POST' });
      await loadMessages();
    }

    async function clearAllMessages() {
      await fetch('/api/messages', { method: 'DELETE' });
      await loadMessages();
    }

    function renderGroups() {
      const list = document.getElementById('groups-list');
      if (!list) return;
      list.innerHTML = '';
      INITIAL_GROUPS.forEach((g) => {
        const div = document.createElement('div');
        div.className = 'msg-item between';
        div.innerHTML = '<div><strong>' + escapeJsText(g.name) + '</strong><div class="muted">الأعضاء: ' + g.membersCount + '</div></div>';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-sm btn-sky';
        btn.textContent = 'دخول للمجموعة';
        btn.onclick = () => {
          switchCommSub('chat');
          const inp = document.getElementById('chat-input');
          if (inp) { inp.value = '[' + g.name + '] '; inp.focus(); }
        };
        div.appendChild(btn);
        list.appendChild(div);
      });
    }

    async function startCall() {
      const tEl = document.getElementById('call-target');
      const yEl = document.getElementById('call-type');
      const stEl = document.getElementById('call-status');
      const target = (((tEl && tEl.value) || 'قناة سند المباشرة').trim()) || 'قناة سند المباشرة';
      const type = (yEl && yEl.value) || 'مكالمة صوتية';
      const res = await fetch('/api/calls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target, type, status: 'متصل الآن' })
      });
      const data = await res.json();
      if (res.ok && stEl && data.call) {
        stEl.textContent = 'متصل الآن: ' + data.call.target + ' (' + data.call.type + ')';
      }
      await loadCalls();
    }

    function endCall() {
      const stEl = document.getElementById('call-status');
      if (stEl) stEl.textContent = 'تم إنهاء المكالمة.';
    }

    async function loadCalls() {
      const list = document.getElementById('calls-list');
      if (!list) return;
      const res = await fetch('/api/calls');
      const data = await res.json();
      const calls = data.calls || [];
      list.innerHTML = '';
      calls.slice(-8).reverse().forEach((c) => {
        const div = document.createElement('div');
        div.className = 'msg-item';
        div.innerHTML = '<div style="font-weight:700;color:#86efac;">' + escapeJsText(c.target) + '</div><div class="muted">' + escapeJsText(c.type) + ' · ' + escapeJsText(c.status) + '</div>';
        list.appendChild(div);
      });
    }

    async function shareAppLink() {
      const url = window.location.origin + '/';
      const fb = document.getElementById('share-feedback');
      try {
        if (navigator.share) {
          await navigator.share({ title: document.title, url });
          if (fb) fb.textContent = 'تمت مشاركة رابط البرنامج بنجاح.';
          return;
        }
      } catch (_) {}
      try {
        await navigator.clipboard.writeText(url);
        if (fb) fb.textContent = 'تم نسخ رابط البرنامج للمشاركة مع العملاء والأصدقاء: ' + url;
      } catch (_) {
        if (fb) fb.textContent = 'رابط المشاركة: ' + url;
      }
    }

    document.addEventListener('DOMContentLoaded', () => {
      if (document.getElementById('radio-channels-list')) {
        renderChannels();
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
      'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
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
      name: rootState.live.appName,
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
      recordAudit('admin_login_query', 'دخول إداري عبر رمز الرابط');
      markStateDirty(false);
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
      recordAudit('admin_login', 'تسجيل دخول ناجح إلى لوحة الإدارة');
      markStateDirty(false);
      return sendJson(res, 200, { ok: true }, {
        'Set-Cookie': `sanad_admin=${token}; Path=/; HttpOnly; SameSite=Lax`
      });
    }
    return sendJson(res, 401, { ok: false, error: 'كلمة سر الإدارة غير صحيحة' });
  }

  if (req.method === 'POST' && pathname === '/api/admin/logout') {
    const cookies = parseCookies(req);
    if (cookies.sanad_admin) adminSessions.delete(cookies.sanad_admin);
    recordAudit('admin_logout', 'تسجيل خروج من لوحة الإدارة');
    markStateDirty(false);
    return sendJson(res, 200, { ok: true }, {
      'Set-Cookie': 'sanad_admin=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax'
    });
  }

  if (req.method === 'POST' && pathname === '/api/admin/settings') {
    if (!isAdminAuthenticated(req, parsedUrl)) {
      return sendJson(res, 403, { ok: false, error: 'غير مصرح' });
    }
    const body = await readJsonBody(req);
    const d = rootState.draft;
    if (typeof body.appName === 'string' && body.appName.trim()) d.appName = body.appName.trim();
    if (typeof body.radioTitle === 'string' && body.radioTitle.trim()) d.radioTitle = body.radioTitle.trim();
    if (typeof body.radioTicker === 'string' && body.radioTicker.trim()) d.radioTicker = body.radioTicker.trim();
    if (typeof body.adminNotice === 'string') d.adminNotice = body.adminNotice.trim();
    if (Array.isArray(body.streams) && body.streams.length > 0) {
      const valid = body.streams.filter(
        (s) => s && typeof s.name === 'string' && typeof s.url === 'string' && s.name.trim() && s.url.trim()
      );
      if (valid.length > 0) {
        d.streams = valid.map((s) => ({
          code: String(s.code || 'CH').trim(),
          freq: String(s.freq || 'LIVE').trim(),
          name: s.name.trim(),
          url: s.url.trim()
        }));
      }
    }
    recordAudit('draft_settings_saved', 'حفظ إعدادات في النسخة التجريبية');
    markStateDirty(true);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'POST' && pathname === '/api/admin/action') {
    if (!isAdminAuthenticated(req, parsedUrl)) {
      return sendJson(res, 403, { ok: false, error: 'غير مصرح' });
    }
    const body = await readJsonBody(req);
    const action = String(body.action || '').trim();
    const d = rootState.draft;

    if (action === 'publish_to_clients') {
      rootState.live = cloneData(d);
      rootState.lastPublishedAt = new Date().toISOString();
      recordAudit('publish_to_clients', 'نشر النسخة التجريبية إلى واجهة العملاء');
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم تحديث ونشر النسخة التجريبية إلى واجهة العملاء بنجاح.' });
    }
    if (action === 'pull_from_clients') {
      rootState.draft = cloneData(rootState.live);
      recordAudit('pull_from_clients', 'مزامنة النسخة التجريبية من نسخة العملاء');
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تمت مزامنة النسخة التجريبية من نسخة العملاء الحالية.' });
    }
    if (action === 'flush_state') {
      recordAudit('flush_state', 'حفظ فوري للبيانات على القرص');
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم حفظ البيانات فوراً.' });
    }
    if (action === 'toggle_chat_lock') {
      d.chatLocked = !d.chatLocked;
      recordAudit('draft_chat_lock', d.chatLocked ? 'قفل الدردشة في التجربة' : 'فتح الدردشة في التجربة');
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: d.chatLocked ? 'تم قفل الدردشة في النسخة التجريبية.' : 'تم فتح الدردشة في النسخة التجريبية.' });
    }
    if (action === 'toggle_calls_lock') {
      d.callsLocked = !d.callsLocked;
      recordAudit('draft_calls_lock', d.callsLocked ? 'قفل المكالمات في التجربة' : 'فتح المكالمات في التجربة');
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: d.callsLocked ? 'تم قفل المكالمات في النسخة التجريبية.' : 'تم فتح المكالمات في النسخة التجريبية.' });
    }
    if (action === 'toggle_maintenance') {
      d.maintenanceMode = !d.maintenanceMode;
      recordAudit('draft_maintenance', d.maintenanceMode ? 'تفعيل الصيانة في التجربة' : 'إنهاء الصيانة في التجربة');
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: d.maintenanceMode ? 'تم تفعيل الصيانة في النسخة التجريبية.' : 'تم إيقاف الصيانة في النسخة التجريبية.' });
    }
    if (action === 'reset_users_count') {
      rootState.usersCount = 0;
      recordAudit('reset_users_count', 'تصفير عداد زيارات العملاء');
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم تصفير العداد.' });
    }
    if (action === 'clear_messages') {
      d.messages = [];
      recordAudit('draft_clear_messages', 'مسح رسائل النسخة التجريبية');
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم مسح رسائل النسخة التجريبية.' });
    }
    if (action === 'clear_calls') {
      d.calls = [];
      recordAudit('draft_clear_calls', 'مسح مكالمات النسخة التجريبية');
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم مسح مكالمات النسخة التجريبية.' });
    }
    if (action === 'clear_audit') {
      rootState.auditLog = [];
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم مسح سجل الرقابة.' });
    }
    if (action === 'delete_message' && body.id) {
      d.messages = d.messages.filter((m) => m.id !== String(body.id));
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم حذف الرسالة.' });
    }
    if (action === 'delete_call' && body.id) {
      d.calls = d.calls.filter((c) => c.id !== String(body.id));
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم حذف المكالمة.' });
    }
    if (action === 'add_admin_message') {
      const text = String(body.text || '').trim();
      if (!text) return sendJson(res, 400, { ok: false, message: 'نص الرسالة فارغ.' });
      d.messages.push({
        id: createId('msg'),
        sender: 'إدارة سند',
        text: text.slice(0, 1000),
        status: 'read',
        ts: new Date().toISOString()
      });
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تمت إضافة الرسالة للنسخة التجريبية.' });
    }
    if (action === 'add_admin_call') {
      const target = String(body.target || '').trim();
      const type = String(body.type || 'مكالمة صوتية مشفرة').trim();
      if (!target) return sendJson(res, 400, { ok: false, message: 'جهة الاتصال مطلوبة.' });
      d.calls.push({
        id: createId('call'),
        target: target.slice(0, 80),
        type: type.slice(0, 80),
        status: 'مجدولة من الإدارة',
        ts: new Date().toISOString()
      });
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تمت إضافة المكالمة للنسخة التجريبية.' });
    }
    if (action === 'factory_reset') {
      const fresh = createBasePlatformData();
      rootState.live = cloneData(fresh);
      rootState.draft = cloneData(fresh);
      recordAudit('factory_reset', 'إعادة الضبط الافتراضي للنسختين');
      markStateDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تمت إعادة الضبط الافتراضي.' });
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
          status: 'تم تحديث بيانات الطقس مباشرة.',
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
      status: 'قراءة الطقس المرجعية.',
      cards: [
        { label: 'درجة الحرارة', value: '24°م' },
        { label: 'سرعة الرياح', value: '12 كم/س' },
        { label: 'اتجاه الرياح', value: '140°' },
        { label: 'الحالة البحرية', value: 'موج خفيف · 0.8 م' }
      ]
    });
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
      status: 'بيانات البورصة العالمية والسلع والعملات محدّثة.',
      items: [
        { name: 'النفط الخام (برنت / برميل)', price: '$74.20', change: '+0.65%', note: 'سوق الطاقة العالمي' },
        { name: 'الذهب (XAU / أونصة)', price: '$2,685.00', change: '+0.42%', note: 'المعادن الثمينة' },
        { name: 'الفضة (XAG / أونصة)', price: '$31.15', change: '+0.85%', note: 'المعادن الثمينة' },
        { name: 'الدقيق / القمح العالمي', price: '$562.00', change: '-0.20%', note: 'السلع الغذائية' },
        { name: 'السكر الخام العالمي', price: '21.40¢', change: '+0.31%', note: 'السلع الغذائية' },
        { name: 'الأسمدة (اليوريا / طن)', price: '$348.00', change: '+0.15%', note: 'المدخلات الزراعية' },
        { name: 'USD / SAR', price: usdSar, change: 'مباشر', note: 'العملات' },
        { name: 'USD / AED', price: usdAed, change: 'مباشر', note: 'العملات' },
        { name: 'EUR / USD', price: eurUsd, change: 'مباشر', note: 'العملات' }
      ]
    });
  }

  if (req.method === 'POST' && pathname === '/api/ai/ask') {
    const body = await readJsonBody(req);
    return sendJson(res, 200, {
      ok: true,
      answer: buildAiTechnicalAnswer(body.question)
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
    return sendJson(res, 200, {
      ok: true,
      locked: rootState.live.chatLocked,
      messages: rootState.live.messages.slice(-60)
    });
  }

  if (req.method === 'POST' && pathname === '/api/messages') {
    if (rootState.live.chatLocked) {
      return sendJson(res, 423, { ok: false, error: 'الدردشة مقفلة حالياً' });
    }
    const body = await readJsonBody(req);
    const text = String(body.text || '').trim();
    const sender = String(body.sender || 'مستخدم سند').trim().slice(0, 40) || 'مستخدم سند';
    if (!text) return sendJson(res, 400, { ok: false, error: 'الرسالة فارغة' });
    const msg = {
      id: createId('msg'),
      sender,
      text: text.slice(0, 1000),
      status: 'delivered',
      ts: new Date().toISOString()
    };
    rootState.live.messages.push(msg);
    if (rootState.live.messages.length > 120) {
      rootState.live.messages = rootState.live.messages.slice(-120);
    }
    markStateDirty(true);
    return sendJson(res, 200, { ok: true, message: msg });
  }

  if (req.method === 'POST' && pathname === '/api/messages/undo') {
    if (rootState.live.messages.length > 0) {
      rootState.live.messages.pop();
      markStateDirty(true);
    }
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'DELETE' && pathname === '/api/messages') {
    rootState.live.messages = [];
    markStateDirty(true);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'DELETE' && pathname.startsWith('/api/messages/')) {
    const id = pathname.slice('/api/messages/'.length);
    rootState.live.messages = rootState.live.messages.filter((m) => m.id !== id);
    markStateDirty(true);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'GET' && pathname === '/api/calls') {
    return sendJson(res, 200, {
      ok: true,
      locked: rootState.live.callsLocked,
      calls: rootState.live.calls.slice(-30)
    });
  }

  if (req.method === 'POST' && pathname === '/api/calls') {
    if (rootState.live.callsLocked) {
      return sendJson(res, 423, { ok: false, error: 'المكالمات مقفلة حالياً' });
    }
    const body = await readJsonBody(req);
    const call = {
      id: createId('call'),
      target: String(body.target || 'قناة سند المباشرة').trim().slice(0, 80) || 'قناة سند المباشرة',
      type: String(body.type || 'مكالمة صوتية').trim().slice(0, 80) || 'مكالمة صوتية',
      status: String(body.status || 'متصل الآن').trim().slice(0, 40) || 'متصل الآن',
      ts: new Date().toISOString()
    };
    rootState.live.calls.push(call);
    if (rootState.live.calls.length > 60) {
      rootState.live.calls = rootState.live.calls.slice(-60);
    }
    markStateDirty(true);
    return sendJson(res, 200, { ok: true, call });
  }

  if (req.method === 'GET' && pathname === '/') {
    rootState.usersCount += 1;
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
