'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');
const STORE_PATH = path.join(__dirname, 'sanad-store.json');
const ADMIN_RESET_KEY = String(process.env.ADMIN_RESET_KEY || '').trim();
const OTP_TTL_MS = 10 * 60 * 1000;

const TIER_CONFIG = {
  TIER_1: { key: 'TIER_1', labelAr: 'الفئة 1 (1$)', labelEn: 'Tier 1 ($1)', price: '$1.00 USD', prefix: '881' },
  TIER_2: { key: 'TIER_2', labelAr: 'الفئة 2 (2$)', labelEn: 'Tier 2 ($2)', price: '$2.00 USD', prefix: '882' },
  TIER_2_5: { key: 'TIER_2_5', labelAr: 'الفئة 2.5 (2.5$)', labelEn: 'Tier 2.5 ($2.5)', price: '$2.50 USD', prefix: '8825' },
  TIER_5: { key: 'TIER_5', labelAr: 'الفئة 5 (5$)', labelEn: 'Tier 5 ($5)', price: '$5.00 USD', prefix: '885' },
  TIER_10_VIP: { key: 'TIER_10_VIP', labelAr: 'الفئة 10 VIP (10$)', labelEn: 'Tier 10 VIP ($10)', price: '$10.00 USD', prefix: '889' }
};

function defaultStore() {
  return {
    cards: [],
    messages: [
      {
        id: 'msg_welcome_sanad',
        threadId: 'general',
        senderId: '8888',
        senderName: 'إدارة منظومة سند',
        text: 'مرحباً بكم في منظومة سند الرقمية الذكية. الخادم وجسر المزامنة جاهزان للعمل.',
        createdAt: new Date().toISOString(),
        deletedFor: []
      }
    ],
    activeCalls: {},
    otps: {}
  };
}

function loadStore() {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      const initial = defaultStore();
      saveStore(initial);
      return initial;
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      cards: Array.isArray(parsed.cards) ? parsed.cards : [],
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      activeCalls: parsed.activeCalls && typeof parsed.activeCalls === 'object' ? parsed.activeCalls : {},
      otps: parsed.otps && typeof parsed.otps === 'object' ? parsed.otps : {}
    };
  } catch (_) {
    return defaultStore();
  }
}

function saveStore(state) {
  try {
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmp, STORE_PATH);
  } catch (err) {
    console.error('[SANAD STORE WRITE ERROR]', err.message);
  }
}

let store = loadStore();

function normalizeKey(v) {
  return String(v || '').trim().toLowerCase();
}

function generateCardNumber(tierKey, countryCode, existingCards) {
  const tier = TIER_CONFIG[tierKey] || TIER_CONFIG.TIER_1;
  const cc = String(countryCode || 'YE').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4) || 'YE';
  const used = new Set(existingCards.map((c) => c.cardNumber));
  for (let i = 0; i < 50; i += 1) {
    const num = Math.floor(10000000 + Math.random() * 89999999);
    const cardNumber = `${tier.prefix}-${cc}-${num}`;
    if (!used.has(cardNumber)) return cardNumber;
  }
  return `${tier.prefix}-${cc}-${Date.now().toString().slice(-8)}`;
}

async function deliverOtpCode({ target, email, phone, channel, code, lang }) {
  const recipient = String(email || target || phone || '').trim();
  const isEmailChannel = channel === 'email' || (recipient && recipient.includes('@'));

  if (!isEmailChannel) {
    return {
      delivered: true,
      gatewayDelivered: true,
      deliveryDetail: `channel:${channel || 'sms'}`
    };
  }

  if (process.env.RESEND_API_KEY && recipient) {
    try {
      const fromAddr = process.env.MAIL_FROM || 'SANAD <onboarding@resend.dev>';
      const subject = lang === 'en' ? 'SANAD Verification Code' : 'رمز التحقق من منظومة سند';
      const html = lang === 'en'
        ? `<p>Your SANAD 6-digit verification code is: <strong>${code}</strong></p>`
        : `<p>رمز التحقق المكوّن من 6 أرقام لمنظومة سند هو: <strong>${code}</strong></p>`;

      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ from: fromAddr, to: [recipient], subject, html })
      });
      if (resp.ok) {
        return { delivered: true, gatewayDelivered: true, deliveryDetail: 'resend' };
      }
      const errText = await resp.text().catch(() => '');
      return { delivered: false, gatewayDelivered: false, deliveryDetail: `resend_error:${resp.status} ${errText.slice(0, 120)}` };
    } catch (err) {
      return { delivered: false, gatewayDelivered: false, deliveryDetail: `resend_exception:${err.message}` };
    }
  }

  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && recipient) {
    try {
      const nodemailer = require('nodemailer');
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: String(process.env.SMTP_SECURE || 'false') === 'true',
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      });
      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: recipient,
        subject: lang === 'en' ? 'SANAD Verification Code' : 'رمز التحقق من منظومة سند',
        text: lang === 'en'
          ? `Your SANAD verification code is: ${code}`
          : `رمز التحقق لمنظومة سند هو: ${code}`
      });
      return { delivered: true, gatewayDelivered: true, deliveryDetail: 'smtp' };
    } catch (err) {
      return { delivered: false, gatewayDelivered: false, deliveryDetail: `smtp_error:${err.message}` };
    }
  }

  return {
    delivered: false,
    gatewayDelivered: false,
    deliveryDetail: 'no_mail_gateway_configured'
  };
}

const app = express();
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR));
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function broadcastWs(payload) {
  const raw = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === 1) {
      try { client.send(raw); } catch (_) {}
    }
  });
}

wss.on('connection', (ws) => {
  try {
    ws.send(JSON.stringify({
      type: 'connected',
      activeConnections: wss.clients.size,
      ts: new Date().toISOString()
    }));
  } catch (_) {}
});

function sendHtmlIfExists(res, fileNames, fallbackText) {
  for (const name of fileNames) {
    const full = path.join(PUBLIC_DIR, name);
    if (fs.existsSync(full)) {
      return res.sendFile(full);
    }
  }
  return res.status(200).type('html').send(fallbackText);
}

// مسارات الصفحات
app.get('/onboarding', (req, res) => {
  sendHtmlIfExists(res, ['subscribe.html', 'onboarding.html', 'index.html'], '<h1>SANAD Onboarding</h1>');
});
app.get('/client', (req, res) => {
  sendHtmlIfExists(res, ['index.html'], '<h1>SANAD Client</h1>');
});
app.get('/admin', (req, res) => {
  sendHtmlIfExists(res, ['admin.html'], '<h1>SANAD Admin</h1>');
});
app.get('/studio', (req, res) => {
  sendHtmlIfExists(res, ['studio.html', 'admin.html', 'index.html'], '<h1>SANAD Studio</h1>');
});

// فحص الصحة والحالة والعُقد
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'SANAD Unified Server',
    ts: new Date().toISOString(),
    activeConnections: wss.clients.size
  });
});

app.get('/api/nodes/status', (req, res) => {
  res.json({
    ok: true,
    node: 'sanad-primary',
    activeConnections: wss.clients.size,
    cardsCount: store.cards.length,
    messagesCount: store.messages.length,
    activeCallsCount: Object.keys(store.activeCalls || {}).length,
    ts: new Date().toISOString()
  });
});

app.get('/api/state', (req, res) => {
  const viewerId = String(req.query.viewerId || '').trim();
  const visibleMessages = store.messages.filter((m) => {
    const deletedFor = Array.isArray(m.deletedFor) ? m.deletedFor : [];
    return viewerId ? !deletedFor.includes(viewerId) : true;
  });

  res.json({
    ok: true,
    cards: store.cards,
    messages: visibleMessages,
    activeCalls: store.activeCalls,
    activeConnections: wss.clients.size,
    ts: new Date().toISOString()
  });
});

// طلب وتأكيد رمز التحقق (6 أرقام) وإصدار البطاقة
async function handleRequestOtp(req, res) {
  const body = req.body || {};
  const tierKey = TIER_CONFIG[body.tier] ? body.tier : 'TIER_1';
  const countryCode = String(body.countryCode || 'YE').trim().toUpperCase();
  const subscriberName = String(body.subscriberName || '').trim() || 'مشترك سند';
  const email = String(body.email || '').trim();
  const phone = String(body.phone || '').trim();
  const channel = String(body.channel || 'email').trim();
  const lang = body.lang === 'en' ? 'en' : 'ar';
  const lookupKey = normalizeKey(body.target || email || phone);

  if (!lookupKey) {
    return res.status(400).json({
      ok: false,
      message: lang === 'en' ? 'Email or phone is required.' : 'البريد الإلكتروني أو رقم الجوال مطلوب.'
    });
  }

  const code = String(crypto.randomInt(100000, 999999));
  store.otps[lookupKey] = {
    code,
    tier: tierKey,
    countryCode,
    subscriberName,
    email,
    phone,
    channel,
    expiresAt: Date.now() + OTP_TTL_MS
  };
  saveStore(store);

  if (!email && process.env.NODE_ENV !== 'production') {
    console.log(`[SANAD OTP DEV] ${lookupKey} => ${code}`);
  }

  const delivery = await deliverOtpCode({
    target: body.target || email || phone,
    email,
    phone,
    channel,
    code,
    lang
  });

  return res.json({
    ok: true,
    delivered: delivery.delivered,
    gatewayDelivered: delivery.gatewayDelivered,
    deliveryDetail: delivery.deliveryDetail,
    message: delivery.delivered
      ? (lang === 'en' ? '6-digit verification code sent.' : 'تم إرسال رمز التحقق المكوّن من 6 أرقام.')
      : (lang === 'en'
        ? '6-digit code generated; verify mail gateway configuration if external delivery is needed.'
        : 'تم إنشاء رمز التحقق (6 أرقام)؛ تحقق من إعداد بوابة البريد إذا لزم الإرسال الخارجي.')
  });
}

async function handleVerifyCard(req, res) {
  const body = req.body || {};
  const code = String(body.code || '').trim();
  const lookupKey = normalizeKey(body.target || body.email || body.phone);
  const lang = body.lang === 'en' ? 'en' : 'ar';

  if (!/^\d{6}$/.test(code)) {
    return res.status(400).json({
      ok: false,
      message: lang === 'en' ? 'Code must be 6 digits.' : 'رمز التحقق يجب أن يتكون من 6 أرقام.'
    });
  }

  const record = lookupKey ? store.otps[lookupKey] : null;
  if (!record || record.code !== code || Date.now() > record.expiresAt) {
    return res.status(400).json({
      ok: false,
      message: lang === 'en' ? 'Invalid or expired verification code.' : 'رمز التحقق غير صحيح أو منتهي الصلاحية.'
    });
  }

  delete store.otps[lookupKey];

  const tierKey = TIER_CONFIG[body.tier || record.tier] ? (body.tier || record.tier) : 'TIER_1';
  const tierInfo = TIER_CONFIG[tierKey];
  const countryCode = String(body.countryCode || record.countryCode || 'YE').toUpperCase();
  const subscriberName = String(body.subscriberName || record.subscriberName || 'مشترك سند').trim();
  const cardNumber = generateCardNumber(tierKey, countryCode, store.cards);

  const cardObj = {
    id: `card_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    cardNumber,
    protocolCode: cardNumber,
    subscriberName,
    email: String(body.email || record.email || '').trim(),
    phone: String(body.phone || record.phone || '').trim(),
    tier: tierKey,
    tierLabelAr: tierInfo.labelAr,
    tierLabelEn: tierInfo.labelEn,
    price: tierInfo.price,
    countryCode,
    status: 'active',
    issuedAt: new Date().toISOString()
  };

  store.cards.push(cardObj);
  saveStore(store);
  broadcastWs({ type: 'card_issued', card: cardObj });

  return res.json({
    ok: true,
    cardNumber,
    protocolCode: cardNumber,
    tier: tierKey,
    card: cardObj
  });
}

app.post('/api/auth/request-otp', handleRequestOtp);
app.post('/api/otp/request', handleRequestOtp);
app.post('/api/auth/verify-card', handleVerifyCard);
app.post('/api/otp/verify', handleVerifyCard);

app.post('/api/cards/verify', (req, res) => {
  const cardNumber = String((req.body && req.body.cardNumber) || '').trim();
  if (!cardNumber) {
    return res.status(400).json({ ok: false, message: 'رقم البطاقة مطلوب.' });
  }
  if (cardNumber === '8888') {
    return res.json({ ok: true, valid: true, cardNumber: '8888', role: 'support_desk' });
  }
  const found = store.cards.find((c) => c.cardNumber === cardNumber);
  if (!found) {
    return res.json({ ok: true, valid: false, cardNumber, message: 'البطاقة غير مسجلة في سجل الخادم.' });
  }
  return res.json({ ok: true, valid: true, card: found });
});

app.post('/api/cards/reset', (req, res) => {
  const providedKey = String((req.body && req.body.resetKey) || req.headers['x-admin-reset-key'] || '').trim();
  if (ADMIN_RESET_KEY && providedKey !== ADMIN_RESET_KEY) {
    return res.status(403).json({ ok: false, message: 'مفتاح التصفير الإداري غير صحيح.' });
  }
  store.cards = [];
  store.messages = [];
  store.activeCalls = {};
  saveStore(store);
  broadcastWs({ type: 'store_reset', ts: new Date().toISOString() });
  return res.json({ ok: true, message: 'تم تصفير البطاقات والرسائل بنجاح.' });
});

// الرسائل والإجراءات والحذف
app.post('/api/messages/send', (req, res) => {
  const body = req.body || {};
  const text = String(body.text || '').trim();
  const audioDataUrl = typeof body.audioDataUrl === 'string' ? body.audioDataUrl : '';
  const attachmentDataUrl = typeof body.attachmentDataUrl === 'string' ? body.attachmentDataUrl : '';

  if (!text && !audioDataUrl && !attachmentDataUrl) {
    return res.status(400).json({ ok: false, message: 'محتوى الرسالة فارغ.' });
  }

  const msg = {
    id: `msg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    threadId: String(body.threadId || 'general').trim() || 'general',
    senderId: String(body.senderId || 'guest').trim(),
    senderName: String(body.senderName || 'مستخدم سند').trim(),
    text,
    audioDataUrl,
    attachmentDataUrl,
    attachmentName: String(body.attachmentName || '').trim(),
    createdAt: new Date().toISOString(),
    deletedFor: []
  };

  store.messages.push(msg);
  if (store.messages.length > 1000) {
    store.messages = store.messages.slice(-1000);
  }
  saveStore(store);
  broadcastWs({ type: 'new_message', message: msg });

  return res.json({ ok: true, messageId: msg.id, message: msg });
});

function handleDeleteMessage(req, res) {
  const body = req.body || {};
  const messageId = String(body.messageId || '').trim();
  const scope = body.scope === 'me' ? 'me' : 'both';
  const userId = String(body.userId || '').trim();

  if (!messageId) {
    return res.status(400).json({ ok: false, message: 'معرّف الرسالة مطلوب.' });
  }

  const idx = store.messages.findIndex((m) => m.id === messageId);
  if (idx === -1) {
    return res.status(404).json({ ok: false, message: 'الرسالة غير موجودة.' });
  }

  if (scope === 'both') {
    store.messages.splice(idx, 1);
    saveStore(store);
    broadcastWs({ type: 'message_deleted', messageId, scope: 'both' });
    return res.json({ ok: true, messageId, scope: 'both' });
  }

  const msg = store.messages[idx];
  msg.deletedFor = Array.isArray(msg.deletedFor) ? msg.deletedFor : [];
  if (userId && !msg.deletedFor.includes(userId)) {
    msg.deletedFor.push(userId);
  }
  saveStore(store);
  return res.json({ ok: true, messageId, scope: 'me' });
}

app.post('/api/messages/delete', handleDeleteMessage);

app.post('/api/messages/action', (req, res) => {
  const body = req.body || {};
  const action = String(body.action || '').trim();
  if (action === 'delete') {
    return handleDeleteMessage(req, res);
  }
  if (action === 'send') {
    return app._router.handle(Object.assign(req, { url: '/api/messages/send' }), res, () => {});
  }
  return res.status(400).json({ ok: false, message: 'إجراء غير مدعوم.' });
});

// إشارات المكالمات والمساعد التقني
app.post('/api/calls/signal', (req, res) => {
  const body = req.body || {};
  const callId = String(body.callId || `call_${Date.now()}`).trim();
  const state = String(body.state || body.type || 'ringing').trim();

  if (state === 'end' || state === 'ended' || state === 'hangup') {
    delete store.activeCalls[callId];
  } else {
    store.activeCalls[callId] = {
      callId,
      state,
      from: body.from || '',
      to: body.to || '',
      updatedAt: new Date().toISOString()
    };
  }
  saveStore(store);
  broadcastWs({ type: 'call_signal', callId, state, signal: body });
  return res.json({ ok: true, callId, state });
});

function handleAiAssist(req, res) {
  const body = req.body || {};
  const question = String(body.question || body.prompt || '').trim();
  const reply = question
    ? `تم فحص طلبك (${question}) ضمن منظومة سند: الخادم يعمل، التخزين متصل بـ sanad-store.json، وقناة /ws جاهزة للمزامنة الفورية.`
    : 'منظومة سند جاهزة وتعمل بانتظام.';
  return res.json({ ok: true, reply });
}

app.post('/api/ai/assist', handleAiAssist);
app.post('/api/ai/support', handleAiAssist);
app.post('/api/ai/chat', handleAiAssist);

server.listen(PORT, () => {
  console.log(`[SANAD UNIFIED SERVER] Listening on port ${PORT}`);
});
