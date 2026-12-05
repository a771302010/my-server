'use strict';

const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = process.env.PORT || 3000;
const ADMIN_SECRET = process.env.ADMIN_SECRET || 'SANAD-ADMIN-2026';
const DATA_FILE = path.join(__dirname, 'server', 'data', 'sanad-v18-store.json');

app.use(express.json({ limit: '5mb' }));
app.use('/admin-assets', express.static(path.join(__dirname, 'admin', 'public')));
app.use('/onboarding-assets', express.static(path.join(__dirname, 'onboarding', 'public')));
app.use('/client-assets', express.static(path.join(__dirname, 'client', 'public')));
app.use(express.static(path.join(__dirname, 'client', 'public')));

const TIERS = {
  POP: { code: 'SIM-POP', nameAr: 'الفئة الأولى (الأساسية)', priceUsd: 1, prefix: '881' },
  BET: { code: 'SIM-BET', nameAr: 'الفئة الثانية (الأفضل)', priceUsd: 2.5, prefix: '882' },
  T3:  { code: 'SIM-T3',  nameAr: 'الفئة الثالثة', priceUsd: 5, prefix: '885' },
  VIP: { code: 'SIM-VIP', nameAr: 'الفئة الرابعة (المميزة)', priceUsd: 10, prefix: '889' }
};

function computePriceUsd(countryCode, tierKey, isExtraLine, exemptCountries) {
  const tier = TIERS[tierKey] || TIERS.POP;
  const code = String(countryCode || 'INTL').toUpperCase();
  const exemptSet = new Set((exemptCountries || []).map((c) => String(c).toUpperCase().trim()).filter(Boolean));
  if (tierKey === 'POP' && !isExtraLine && exemptSet.has(code)) {
    return 0;
  }
  return tier.priceUsd;
}

function createInitialStore() {
  return {
    protocolConfig: {
      version: '18.0.0',
      threeSuitesArchitecture: true,
      autoAdvanceToClientOnActivation: true,
      hideOnboardingAfterActivation: true,
      requireContactChannel: true,
      gsmCarrierBridgeEnabled: false,
      exemptBasicTierCountries: ['YE'],
      reportsSchedule: '24h_and_instant'
    },
    maintenance: {
      enabled: false,
      messageAr: 'المنظومة قيد التحديث والصيانة المجدولة.'
    },
    cards: [
      {
        cardNumber: '88100001',
        tier: 'POP',
        countryCode: 'INTL',
        priceUsd: 1,
        code: '4019',
        status: 'active',
        online: true,
        subscriberName: 'مشترك سند',
        contact: 'subscriber@sanad.global',
        deliveryChannel: 'email',
        createdAt: new Date().toISOString()
      },
      {
        cardNumber: '88907820',
        tier: 'VIP',
        countryCode: 'INTL',
        priceUsd: 10,
        code: '8890',
        status: 'active',
        online: true,
        subscriberName: 'المهندس دكتور عبد الله عسيلو',
        contact: 'admin@sanad.global',
        deliveryChannel: 'email',
        createdAt: new Date().toISOString()
      }
    ],
    orders: [],
    recoveries: [],
    groups: [
      { id: 'grp-global', name: 'شبكة سند العالمية', members: ['88100001', '88907820'] },
      { id: 'grp-biz', name: 'منتدى المال والأعمال', members: ['88907820'] }
    ],
    messages: [],
    dispatches: [],
    auditLog: [],
    services: {
      weather: 'نشرة الطقس الرسمية: أجواء مستقرة ومعتدلة في معظم المناطق مع متابعة درجات الحرارة والرياح والرطوبة وتنبيهات التغيرات الجوية.',
      marketNote: 'نشرة البورصة والأسواق: متابعة مستمرة لمؤشرات الأسواق المالية، أسعار الذهب، العملات، الطاقة، وسلاسل الإمداد.',
      bourseItems: [
        { name: 'الذهب (الأونصة)', value: '2,745.00 USD', status: 'متابعة مباشرة' },
        { name: 'مؤشر الطاقة (خام برنت)', value: '74.20 USD', status: 'متابعة مباشرة' },
        { name: 'صرف الدولار مقابل الريال السعودي', value: '3.7500 SAR', status: 'مستقر' },
        { name: 'الأسواق العالمية الرئيسية', value: 'تداول نشط', status: 'محدّث' }
      ],
      prayerTimes: [
        { name: 'الفجر', time: '04:52' },
        { name: 'الظهر', time: '11:54' },
        { name: 'العصر', time: '15:10' },
        { name: 'المغرب', time: '17:38' },
        { name: 'العشاء', time: '18:56' }
      ],
      agriculture: [
        { title: 'إدارة الري والمياه', tip: 'تنظيم مواعيد الري في الفترات المعتدلة يحافظ على رطوبة التربة ويقلل الفاقد.' },
        { title: 'صحة المحاصيل والمواسم', tip: 'متابعة دورية للمحاصيل والتربة وفق التقويم الموسمي لرفع الإنتاجية.' },
        { title: 'التخزين وما بعد الحصاد', tip: 'التجفيف والتهوية السليمة يحفظان جودة المحصول ويمنعان التلف.' }
      ],
      landmarks: [
        { name: 'المعالم التاريخية والثقافية', info: 'دليل رسمي للمواقع التاريخية والمراكز الثقافية والمجتمعية المعتمدة.' },
        { name: 'مراكز الخدمات والاتصال', info: 'نقاط الدعم والخدمات العامة والمرافق الحيوية في المناطق المختلفة.' },
        { name: 'المناطق الاقتصادية والتجارية', info: 'دليل المراكز التجارية والموانئ والمنافذ الخدمية.' }
      ],
      radioChannels: [
        { id: 'quran-radio', name: 'قناة القرآن الكريم', sub: 'بث إذاعي متواصل لتلاوات القرآن الكريم', country: 'عام / دولي', frequency: 'FM / بث رقمي مباشر', partner: 'قناة متعاقد معها' },
        { id: 'channel-two', name: 'القناة الثانية (إذاعة وبرامج)', sub: 'برامج ثقافية وحوارية ونشرات متخصصة', country: 'حسب الدولة', frequency: 'تردد يُحدّث حسب الاتفاقية', partner: 'شريك بث معتمد' },
        { id: 'channel-three', name: 'القناة الثالثة (أخبار وأعمال وفضائيات)', sub: 'متابعات اقتصادية ودولية وتهيئة للبث الفضائي والمرئي', country: 'إقليمي / دولي', frequency: 'تردد إذاعي / فضائي معتمد', partner: 'شريك بث وإعلام' }
      ]
    },
    adminPolicy: {
      issueCards: true,
      pricingControl: true,
      exemptionsControl: true,
      broadcast: true,
      maintenanceControl: true,
      gsmBridgeControl: true,
      liveTranslation: true,
      reports24h: true
    }
  };
}

function loadStore() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      const base = createInitialStore();
      return Object.assign({}, base, parsed, {
        protocolConfig: Object.assign({}, base.protocolConfig, parsed.protocolConfig || {}),
        maintenance: Object.assign({}, base.maintenance, parsed.maintenance || {}),
        services: Object.assign({}, base.services, parsed.services || {}),
        adminPolicy: Object.assign({}, base.adminPolicy, parsed.adminPolicy || {})
      });
    }
  } catch (_) {}
  const init = createInitialStore();
  saveStore(init);
  return init;
}

function saveStore(s) {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(s, null, 2), 'utf8');
  } catch (_) {}
}

let store = loadStore();

function isAdmin(req) {
  const secret = req.headers['x-admin-secret'] || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  return Boolean(secret && secret === ADMIN_SECRET);
}

function generate88Card(tierKey, cards) {
  const t = TIERS[tierKey] || TIERS.POP;
  const used = new Set(cards.map((c) => String(c.cardNumber)));
  for (let i = 0; i < 200; i++) {
    const num = `${t.prefix}${String(Math.floor(10000 + Math.random() * 89999))}`.slice(0, 8);
    if (!used.has(num)) return num;
  }
  return `${t.prefix}${String(Date.now()).slice(-5)}`.slice(0, 8);
}

function generate4Code() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function formatFormalTranslation(text, targetLang) {
  const clean = String(text || '').trim();
  if (!clean) return '';
  const lang = String(targetLang || 'en').toLowerCase();
  if (lang === 'en') {
    return `Formal Translation (EN): In official correspondence regarding this matter — ${clean}.`;
  }
  if (lang === 'zh') {
    return `正式译文 (ZH)：关于此事项的正式通信如下——${clean}。`;
  }
  if (lang === 'fr') {
    return `Traduction officielle (FR) : Dans le cadre de cette communication officielle — ${clean}.`;
  }
  return `الترجمة الرسمية (AR): في سياق هذا التواصل الرسمي — ${clean}.`;
}

function buildSystemReport(windowLabel) {
  const activeCards = store.cards.filter((c) => c.status === 'active');
  const onlineCards = activeCards.filter((c) => c.online !== false);
  return {
    reportType: windowLabel || 'instant_report',
    generatedAt: new Date().toISOString(),
    summary: {
      totalCards: store.cards.length,
      activeCards: activeCards.length,
      onlineCards: onlineCards.length,
      wsClients: wss.clients.size,
      totalOrders: store.orders.length,
      totalRecoveries: store.recoveries.length,
      radioChannelsCount: (store.services.radioChannels || []).length
    },
    latestCards: store.cards.slice(-15),
    latestRecoveries: store.recoveries.slice(-15),
    latestAudit: store.auditLog.slice(-20)
  };
}

function broadcastAll(payload) {
  const msg = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      try { client.send(msg); } catch (_) {}
    }
  });
}

wss.on('connection', (ws) => {
  try {
    ws.send(JSON.stringify({
      type: 'init',
      version: store.protocolConfig.version,
      onlineCount: wss.clients.size,
      maintenance: store.maintenance,
      services: store.services
    }));
  } catch (_) {}

  ws.on('message', (raw) => {
    try {
      const pkt = JSON.parse(String(raw));
      if (pkt.type === 'chat_message' && pkt.message) {
        const msgObj = Object.assign({}, pkt.message, {
          formalTranslation: pkt.message.formalTranslation || formatFormalTranslation(pkt.message.text, pkt.message.targetLang || 'en')
        });
        store.messages.push(msgObj);
        if (store.messages.length > 500) store.messages = store.messages.slice(-500);
        saveStore(store);
        broadcastAll({ type: 'chat_message', message: msgObj });
      }
    } catch (_) {}
  });
});

// المسارات الثلاثة الصريحة:
// 1. /admin -> admin/public/admin.html
// 2. /onboarding -> onboarding/public/onboarding.html
// 3. /client -> client/public/client.html
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'onboarding', 'public', 'onboarding.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'admin', 'public', 'admin.html')));
app.get('/onboarding', (req, res) => res.sendFile(path.join(__dirname, 'onboarding', 'public', 'onboarding.html')));
app.get('/client', (req, res) => res.sendFile(path.join(__dirname, 'client', 'public', 'client.html')));
app.get('/workspace', (req, res) => res.sendFile(path.join(__dirname, 'client', 'public', 'client.html')));

app.get('/api/status', (req, res) => {
  const exemptList = store.protocolConfig.exemptBasicTierCountries || [];
  res.json({
    ok: true,
    version: store.protocolConfig.version,
    screens: {
      admin: '/admin',
      onboarding: '/onboarding',
      client: '/client'
    },
    protocolConfig: {
      threeSuitesArchitecture: store.protocolConfig.threeSuitesArchitecture,
      autoAdvanceToClientOnActivation: store.protocolConfig.autoAdvanceToClientOnActivation,
      hideOnboardingAfterActivation: store.protocolConfig.hideOnboardingAfterActivation,
      requireContactChannel: store.protocolConfig.requireContactChannel,
      gsmCarrierBridgeEnabled: store.protocolConfig.gsmCarrierBridgeEnabled,
      hasExemptCountries: exemptList.length > 0
    },
    maintenance: store.maintenance,
    tiers: TIERS,
    services: store.services,
    groups: store.groups,
    messages: store.messages.slice(-100)
  });
});

app.post('/api/translate', (req, res) => {
  const text = String(req.body?.text || '').trim();
  const targetLang = String(req.body?.targetLang || 'en').toLowerCase();
  if (!text) return res.status(400).json({ ok: false, error: 'النص مطلوب للترجمة.' });
  res.json({
    ok: true,
    targetLang,
    translatedText: formatFormalTranslation(text, targetLang)
  });
});

app.post('/api/onboarding/activate', (req, res) => {
  const contact = String(req.body?.contact || '').trim();
  if (!contact) {
    return res.status(400).json({ ok: false, error: 'رقم الجوال أو البريد الإلكتروني إلزامي.' });
  }

  const countryCode = String(req.body?.countryCode || 'INTL').toUpperCase().trim() || 'INTL';
  const tierKey = ['POP', 'BET', 'T3', 'VIP'].includes(String(req.body?.tier || '').toUpperCase())
    ? String(req.body.tier).toUpperCase()
    : 'POP';
  const isExtraLine = Boolean(req.body?.isExtraLine);
  const subscriberName = String(req.body?.subscriberName || 'مشترك سند').trim() || 'مشترك سند';
  const isEmail = contact.includes('@');
  const deliveryChannel = isEmail ? 'email' : 'messaging_app';

  const priceUsd = computePriceUsd(
    countryCode,
    tierKey,
    isExtraLine,
    store.protocolConfig.exemptBasicTierCountries
  );
  const cardNumber = generate88Card(tierKey, store.cards);
  const code = generate4Code();

  const card = {
    cardNumber,
    tier: tierKey,
    countryCode,
    priceUsd,
    code,
    status: 'active',
    online: true,
    subscriberName,
    contact,
    deliveryChannel,
    createdAt: new Date().toISOString()
  };
  store.cards.push(card);

  const dispatchReceipt = {
    sentTo: contact,
    channel: deliveryChannel,
    channelLabelAr: isEmail ? 'البريد الإلكتروني' : 'تطبيق المراسلة المرتبط برقم الجوال المسجّل',
    cardNumber,
    code,
    connectionStatus: 'connected',
    sentAt: new Date().toISOString()
  };

  if (priceUsd > 0) {
    const order = {
      orderId: `ORD-${String(Date.now()).slice(-4)}`,
      tier: tierKey,
      countryCode,
      priceUsd,
      status: 'pending_payment',
      subscriberName,
      contact,
      issuedCardNumber: cardNumber,
      issuedCode: code,
      createdAt: new Date().toISOString()
    };
    store.orders.unshift(order);
  }

  store.auditLog.unshift({
    action: 'ONBOARDING_ACTIVATED',
    cardNumber,
    code,
    tier: tierKey,
    countryCode,
    priceUsd,
    contact,
    deliveryChannel,
    at: new Date().toISOString()
  });
  saveStore(store);

  res.json({
    ok: true,
    targetScreen: '/client',
    connectionStatus: 'connected',
    priceUsd,
    card,
    dispatchReceipt
  });
});

app.post('/api/onboarding/recover', (req, res) => {
  const contact = String(req.body?.contact || '').trim();
  const subscriberName = String(req.body?.subscriberName || '').trim();
  if (!contact) {
    return res.status(400).json({ ok: false, error: 'أدخل البريد الإلكتروني أو رقم الجوال المسجّل لاستعادة الرقم.' });
  }

  const matched = store.cards.find((c) =>
    String(c.contact || '').toLowerCase() === contact.toLowerCase() ||
    (subscriberName && String(c.subscriberName || '').trim() === subscriberName)
  );

  const freshCode = generate4Code();
  let card = matched;

  if (card) {
    card.code = freshCode;
    card.status = 'active';
  } else {
    card = {
      cardNumber: generate88Card('POP', store.cards),
      tier: 'POP',
      countryCode: 'INTL',
      priceUsd: 1,
      code: freshCode,
      status: 'active',
      online: true,
      subscriberName: subscriberName || 'مشترك سند (مستعاد)',
      contact,
      deliveryChannel: contact.includes('@') ? 'email' : 'messaging_app',
      createdAt: new Date().toISOString()
    };
    store.cards.push(card);
  }

  const isEmail = contact.includes('@');
  const recoveryRecord = {
    recoveryId: `REC-${String(Date.now()).slice(-4)}`,
    cardNumber: card.cardNumber,
    newCode: freshCode,
    contact,
    channelLabelAr: isEmail ? 'البريد الإلكتروني' : 'تطبيق المراسلة المرتبط بالرقم المسجّل',
    at: new Date().toISOString()
  };
  store.recoveries.unshift(recoveryRecord);
  store.auditLog.unshift({
    action: 'NUMBER_RECOVERED_WITH_NEW_CODE',
    cardNumber: card.cardNumber,
    newCode: freshCode,
    contact,
    at: new Date().toISOString()
  });
  saveStore(store);

  res.json({
    ok: true,
    targetScreen: '/client',
    card,
    recoveryRecord,
    dispatchReceipt: {
      sentTo: contact,
      channel: isEmail ? 'email' : 'messaging_app',
      channelLabelAr: recoveryRecord.channelLabelAr,
      cardNumber: card.cardNumber,
      code: freshCode,
      connectionStatus: 'connected',
      sentAt: recoveryRecord.at
    }
  });
});

app.get('/api/radio/stream', (req, res) => {
  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).end();
});

app.post('/api/admin/overview', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  const activeCards = store.cards.filter((c) => c.status === 'active');
  const onlineCards = activeCards.filter((c) => c.online !== false);
  res.json({
    ok: true,
    stats: {
      totalCards: store.cards.length,
      activeCards: activeCards.length,
      onlineCards: onlineCards.length,
      wsClients: wss.clients.size,
      totalOrders: store.orders.length,
      totalRecoveries: store.recoveries.length,
      totalGroups: store.groups.length
    },
    protocolConfig: store.protocolConfig,
    maintenance: store.maintenance,
    adminPolicy: store.adminPolicy,
    cards: store.cards,
    orders: store.orders,
    recoveries: store.recoveries,
    groups: store.groups,
    dispatches: store.dispatches,
    auditLog: store.auditLog,
    services: store.services
  });
});

app.post('/api/admin/report', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  const mode = String(req.body?.mode || 'instant');
  const report = buildSystemReport(mode === '24h' ? 'report_24h' : 'instant_report');
  store.auditLog.unshift({
    action: mode === '24h' ? 'ADMIN_GENERATED_24H_REPORT' : 'ADMIN_GENERATED_INSTANT_REPORT',
    at: new Date().toISOString()
  });
  saveStore(store);
  res.json({ ok: true, report });
});

app.post('/api/admin/cards/issue', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  const tierKey = ['POP', 'BET', 'T3', 'VIP'].includes(String(req.body?.tier || '').toUpperCase())
    ? String(req.body.tier).toUpperCase()
    : 'POP';
  const countryCode = String(req.body?.countryCode || 'INTL').toUpperCase().trim() || 'INTL';
  const subscriberName = String(req.body?.subscriberName || 'مشترك سند').trim() || 'مشترك سند';
  const priceUsd = computePriceUsd(countryCode, tierKey, false, store.protocolConfig.exemptBasicTierCountries);
  const card = {
    cardNumber: generate88Card(tierKey, store.cards),
    tier: tierKey,
    countryCode,
    priceUsd,
    code: generate4Code(),
    status: 'active',
    online: true,
    subscriberName,
    contact: '',
    deliveryChannel: 'email',
    createdAt: new Date().toISOString()
  };
  store.cards.push(card);
  store.auditLog.unshift({ action: 'ADMIN_ISSUE_CARD', cardNumber: card.cardNumber, code: card.code, tier: tierKey, countryCode, priceUsd, at: new Date().toISOString() });
  saveStore(store);
  res.json({ ok: true, card });
});

app.post('/api/admin/cards/status', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  const cardNumber = String(req.body?.cardNumber || '').replace(/\D/g, '').slice(0, 8);
  const status = ['active', 'suspended', 'revoked'].includes(String(req.body?.status))
    ? String(req.body.status)
    : 'active';
  const card = store.cards.find((c) => c.cardNumber === cardNumber);
  if (!card) return res.status(404).json({ ok: false, error: 'رقم البطاقة غير موجود' });
  card.status = status;
  store.auditLog.unshift({ action: 'ADMIN_CARD_STATUS', cardNumber, status, at: new Date().toISOString() });
  saveStore(store);
  res.json({ ok: true, card });
});

app.post('/api/admin/orders/approve', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  const orderId = String(req.body?.orderId || '');
  const order = store.orders.find((o) => o.orderId === orderId);
  if (!order) return res.status(404).json({ ok: false, error: 'الطلب غير موجود' });
  order.status = 'approved';
  store.auditLog.unshift({ action: 'ADMIN_APPROVE_ORDER', orderId, issuedCardNumber: order.issuedCardNumber, at: new Date().toISOString() });
  saveStore(store);
  res.json({ ok: true, order });
});

app.post('/api/admin/broadcast', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  if (typeof req.body?.weather === 'string' && req.body.weather.trim()) {
    store.services.weather = req.body.weather.trim();
  }
  if (typeof req.body?.marketNote === 'string' && req.body.marketNote.trim()) {
    store.services.marketNote = req.body.marketNote.trim();
  }
  if (Array.isArray(req.body?.radioChannels)) {
    store.services.radioChannels = req.body.radioChannels;
  }
  if (req.body?.maintenance && typeof req.body.maintenance === 'object') {
    store.maintenance = Object.assign({}, store.maintenance, req.body.maintenance);
  }
  if (req.body?.adminPolicy && typeof req.body.adminPolicy === 'object') {
    store.adminPolicy = Object.assign({}, store.adminPolicy, req.body.adminPolicy);
  }
  if (req.body?.protocolConfig && typeof req.body.protocolConfig === 'object') {
    if (Array.isArray(req.body.protocolConfig.exemptBasicTierCountries)) {
      req.body.protocolConfig.exemptBasicTierCountries = req.body.protocolConfig.exemptBasicTierCountries
        .map((c) => String(c).toUpperCase().trim())
        .filter(Boolean);
    }
    store.protocolConfig = Object.assign({}, store.protocolConfig, req.body.protocolConfig);
  }
  store.dispatches.unshift({
    weather: store.services.weather,
    marketNote: store.services.marketNote,
    maintenance: store.maintenance,
    at: new Date().toISOString()
  });
  saveStore(store);
  broadcastAll({
    type: 'broadcast',
    maintenance: store.maintenance,
    services: store.services
  });
  res.json({
    ok: true,
    maintenance: store.maintenance,
    services: store.services,
    adminPolicy: store.adminPolicy,
    protocolConfig: store.protocolConfig
  });
});

server.listen(PORT, () => {
  console.log(`Sanad Complete System v18.0.0 running on port ${PORT}`);
});
