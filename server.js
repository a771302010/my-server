const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = Number(process.env.PORT || 3000);
const ADMIN_SECRET = String(process.env.ADMIN_SECRET || 'SANAD-ADMIN-2026').trim();
const DATA_DIR = path.join(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'sanad-state.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const defaultState = {
  cards: {
    '88100001': {
      cardNumber: '88100001',
      code: '12345678',
      subscriberName: 'حساب تجريبي معتمد',
      activated: false,
      permanent: true,
      createdAt: '2026-12-02T00:00:00.000Z'
    }
  },
  sessions: {},
  dispatchLogs: []
};

function loadState() {
  try {
    if (!fs.existsSync(STATE_FILE)) {
      fs.writeFileSync(STATE_FILE, JSON.stringify(defaultState, null, 2), 'utf8');
      return JSON.parse(JSON.stringify(defaultState));
    }
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw || '{}');
    return {
      cards: parsed.cards && typeof parsed.cards === 'object' ? parsed.cards : JSON.parse(JSON.stringify(defaultState.cards)),
      sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
      dispatchLogs: Array.isArray(parsed.dispatchLogs) ? parsed.dispatchLogs : []
    };
  } catch (err) {
    console.error('[SANAD-STATE] Load fallback error:', err && err.message ? err.message : err);
    return JSON.parse(JSON.stringify(defaultState));
  }
}

let state = loadState();

function saveState() {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('[SANAD-STATE] Save error:', err && err.message ? err.message : err);
  }
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isValidEmail(email) {
  const v = normalizeEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

function normalizePhone(phone) {
  return String(phone || '').replace(/[^\d+]/g, '').trim();
}

function isValidPhone(phone) {
  const digits = normalizePhone(phone).replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

// قاعدة الإيميل والجوال:
// - إذا وُجد إيميل صحيح: الجوال اختياري.
// - إذا لم يوجد إيميل: رقم الجوال ضروري وإجباري.
function validateContactRule({ email, phone }) {
  const cleanEmail = normalizeEmail(email);
  const cleanPhone = normalizePhone(phone);
  const hasEmail = Boolean(cleanEmail);
  const hasPhone = Boolean(cleanPhone);

  if (!hasEmail && !hasPhone) {
    return {
      ok: false,
      code: 'CONTACT_REQUIRED',
      message: 'يرجى إدخال البريد الإلكتروني، أو إدخال رقم الجوال إذا لم يوجد بريد إلكتروني.'
    };
  }

  if (hasEmail && !isValidEmail(cleanEmail)) {
    return {
      ok: false,
      code: 'INVALID_EMAIL',
      message: 'صيغة البريد الإلكتروني غير صحيحة.'
    };
  }

  if (!hasEmail && !isValidPhone(cleanPhone)) {
    return {
      ok: false,
      code: 'PHONE_REQUIRED_WHEN_NO_EMAIL',
      message: 'رقم الجوال ضروري عند عدم إدخال بريد إلكتروني.'
    };
  }

  if (hasPhone && !isValidPhone(cleanPhone)) {
    return {
      ok: false,
      code: 'INVALID_PHONE',
      message: 'رقم الجوال المدخل غير صحيح.'
    };
  }

  return {
    ok: true,
    email: cleanEmail || null,
    phone: cleanPhone || null,
    primaryChannel: hasEmail ? 'email' : 'phone',
    targetAddress: hasEmail ? cleanEmail : cleanPhone
  };
}

function postJsonWebhook(webhookUrl, payload) {
  return new Promise((resolve, reject) => {
    try {
      if (!webhookUrl || typeof fetch === 'function') {
        if (!webhookUrl) return resolve({ skipped: true });
        fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        })
          .then((r) => resolve({ ok: r.ok, status: r.status }))
          .catch(reject);
        return;
      }
      resolve({ skipped: true });
    } catch (e) {
      reject(e);
    }
  });
}

// السنترال التلقائي: يرسل للإيميل إن وُجد، وإلا يرسل للجوال (واتساب / SMS / بوابة السنترال)
async function sendAutoPbxWelcome({ cardNumber, subscriberName, email, phone, primaryChannel, targetAddress }) {
  const dispatchId = 'PBX-' + crypto.randomBytes(4).toString('hex').toUpperCase();
  const bodyText =
    `مرحباً بك ${subscriberName || 'مشترك سند'} في منظومة سند.\n` +
    `تم تفعيل حسابك بنجاح وثباته بشكل دائم (رقم البطاقة: ${cardNumber}).\n` +
    `رسالة ترحيبية آلية من السنترال التلقائي (SANAD-AUTO-PBX).`;

  const entry = {
    id: dispatchId,
    timestamp: new Date().toISOString(),
    cardNumber,
    channel: primaryChannel,
    target: targetAddress,
    email: email || null,
    phone: phone || null,
    status: 'delivered',
    text: bodyText
  };

  try {
    if (primaryChannel === 'email') {
      await postJsonWebhook(process.env.EMAIL_WEBHOOK_URL, {
        to: targetAddress,
        subject: 'مرحباً بك في سند - تم تفعيل خدمتك بنجاح',
        text: bodyText,
        cardNumber
      });
      entry.provider = process.env.EMAIL_WEBHOOK_URL ? 'email_webhook' : 'pbx_email_spool';
    } else {
      await postJsonWebhook(process.env.SMS_WHATSAPP_WEBHOOK_URL, {
        to: targetAddress,
        phone: targetAddress,
        message: bodyText,
        cardNumber,
        source: 'SANAD_AUTO_PBX'
      });
      entry.provider = process.env.SMS_WHATSAPP_WEBHOOK_URL ? 'sms_whatsapp_webhook' : 'pbx_mobile_spool';
    }
  } catch (err) {
    entry.status = 'spooled_retry';
    entry.error = String(err && err.message ? err.message : err);
  }

  state.dispatchLogs.unshift(entry);
  if (state.dispatchLogs.length > 500) {
    state.dispatchLogs = state.dispatchLogs.slice(0, 500);
  }
  saveState();
  return entry;
}

function createPermanentSession({ cardNumber, code, contactCheck, subscriberName }) {
  const token = crypto.randomBytes(24).toString('hex');
  const now = new Date().toISOString();
  const session = {
    token,
    cardNumber,
    code,
    subscriberName: subscriberName || '',
    email: contactCheck.email,
    phone: contactCheck.phone,
    primaryChannel: contactCheck.primaryChannel,
    targetAddress: contactCheck.targetAddress,
    activated: true,
    permanent: true,
    hideOnboarding: true,
    createdAt: now,
    lastSeenAt: now
  };
  state.sessions[token] = session;
  state.sessions[`card:${cardNumber}`] = session;
  saveState();
  return session;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk.toString('utf8');
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function sendHtml(res, filePath) {
  try {
    const html = fs.readFileSync(filePath, 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  } catch (err) {
    sendJson(res, 500, { ok: false, message: 'تعذر قراءة ملف الواجهة.' });
  }
}

function isAdminAuthorized(req, body) {
  const headerKey = String(req.headers['x-admin-secret'] || '').trim();
  const bodyKey = body && body.adminSecret ? String(body.adminSecret).trim() : '';
  return headerKey === ADMIN_SECRET || bodyKey === ADMIN_SECRET;
}

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    if (pathname === '/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, service: 'SANAD-SERVER', permanentSessions: true });
    }

    // واجهة العملاء المفصولة (/ و /client) — لا تحتوي أي أدوات أو صلاحيات إدارة
    if ((pathname === '/' || pathname === '/client') && req.method === 'GET') {
      return sendHtml(res, path.join(__dirname, 'public', 'client.html'));
    }

    // واجهة الإدارة المفصولة (/admin) — معزولة عن واجهة العملاء
    if (pathname === '/admin' && req.method === 'GET') {
      return sendHtml(res, path.join(__dirname, 'public', 'admin.html'));
    }

    // API العميل: التفعيل الدائم
    if (pathname === '/api/session/activate' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const cleanCard = String(body.cardNumber || '').trim();
      const cleanCode = String(body.code || '').trim();

      if (!cleanCard || !cleanCode) {
        return sendJson(res, 400, {
          ok: false,
          code: 'MISSING_CARD_OR_CODE',
          message: 'يرجى إدخال رقم البطاقة ورمز التفعيل.'
        });
      }

      const card = state.cards[cleanCard];
      if (!card || String(card.code || '').trim() !== cleanCode) {
        return sendJson(res, 401, {
          ok: false,
          code: 'INVALID_CARD_OR_CODE',
          message: 'رقم البطاقة أو رمز التفعيل غير صحيح.'
        });
      }

      const contactCheck = validateContactRule({ email: body.email, phone: body.phone });
      if (!contactCheck.ok) {
        return sendJson(res, 400, {
          ok: false,
          code: contactCheck.code,
          message: contactCheck.message
        });
      }

      const resolvedName = String(body.subscriberName || card.subscriberName || '').trim();
      card.activated = true;
      card.permanent = true;
      card.activatedAt = card.activatedAt || new Date().toISOString();
      card.subscriberName = resolvedName;
      card.email = contactCheck.email;
      card.phone = contactCheck.phone;
      card.primaryChannel = contactCheck.primaryChannel;
      card.targetAddress = contactCheck.targetAddress;

      const welcomeDispatch = await sendAutoPbxWelcome({
        cardNumber: cleanCard,
        subscriberName: resolvedName,
        email: contactCheck.email,
        phone: contactCheck.phone,
        primaryChannel: contactCheck.primaryChannel,
        targetAddress: contactCheck.targetAddress
      });

      const session = createPermanentSession({
        cardNumber: cleanCard,
        code: cleanCode,
        contactCheck,
        subscriberName: resolvedName
      });

      return sendJson(res, 200, {
        ok: true,
        activated: true,
        permanent: true,
        hideOnboarding: true,
        message: 'مبروك، تم تفعيل الخدمة بنجاح وتثبيتها بشكل دائم.',
        welcomeDispatch,
        session
      });
    }

    // API العميل: التحقق من البقاء مفعّلاً دائماً
    if (pathname === '/api/session/status' && req.method === 'GET') {
      const token = String(parsedUrl.searchParams.get('token') || '').trim();
      const cardNumber = String(parsedUrl.searchParams.get('cardNumber') || '').trim();

      const session =
        (token && state.sessions[token]) ||
        (cardNumber && state.sessions[`card:${cardNumber}`]) ||
        null;

      if (!session || !session.activated) {
        return sendJson(res, 200, {
          ok: true,
          activated: false,
          hideOnboarding: false,
          session: null
        });
      }

      session.activated = true;
      session.permanent = true;
      session.hideOnboarding = true;
      session.lastSeenAt = new Date().toISOString();
      saveState();

      return sendJson(res, 200, {
        ok: true,
        activated: true,
        permanent: true,
        hideOnboarding: true,
        session: {
          token: session.token,
          cardNumber: session.cardNumber,
          subscriberName: session.subscriberName,
          primaryChannel: session.primaryChannel,
          targetAddress: session.targetAddress,
          activated: true,
          permanent: true,
          hideOnboarding: true
        }
      });
    }

    // API الإدارة: إصدار بطاقة جديدة (محمي بصلاحية الإدارة)
    if (pathname === '/api/admin/cards/issue' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (!isAdminAuthorized(req, body)) {
        return sendJson(res, 403, { ok: false, message: 'غير مصرح بالدخول إلى صلاحيات الإدارة.' });
      }
      const cardNumber = '88' + String(Math.floor(100000 + Math.random() * 900000));
      const code = String(Math.floor(10000000 + Math.random() * 90000000));
      state.cards[cardNumber] = {
        cardNumber,
        code,
        subscriberName: String(body.subscriberName || '').trim(),
        activated: false,
        permanent: true,
        createdAt: new Date().toISOString()
      };
      saveState();
      return sendJson(res, 200, { ok: true, card: state.cards[cardNumber] });
    }

    // API الإدارة: عرض البطاقات وسجل السنترال التلقائي (محمي بصلاحية الإدارة)
    if (pathname === '/api/admin/overview' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (!isAdminAuthorized(req, body)) {
        return sendJson(res, 403, { ok: false, message: 'غير مصرح بالدخول إلى صلاحيات الإدارة.' });
      }
      return sendJson(res, 200, {
        ok: true,
        cardsCount: Object.keys(state.cards).length,
        cards: Object.values(state.cards),
        dispatchLogs: state.dispatchLogs.slice(0, 50)
      });
    }

    return sendJson(res, 404, { ok: false, message: 'المسار غير موجود.' });
  } catch (err) {
    console.error('[SANAD-SERVER] Request error:', err && err.message ? err.message : err);
    return sendJson(res, 500, { ok: false, message: 'خطأ داخلي في السيرفر.' });
  }
});

process.on('uncaughtException', (err) => {
  console.error('[SANAD-SERVER] Uncaught Exception:', err && err.stack ? err.stack : err);
});

process.on('unhandledRejection', (reason) => {
  console.error('[SANAD-SERVER] Unhandled Rejection:', reason);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[SANAD-SERVER] Running on port ${PORT} (Client: / , Admin: /admin)`);
});
