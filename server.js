'use strict';

const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const WebSocket = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_SECRET = String(process.env.ADMIN_SECRET || 'SANAD-ADMIN-2026').trim();
const ADMIN_OPEN_ACCESS = String(process.env.ADMIN_OPEN_ACCESS || 'true').toLowerCase() !== 'false';
const ADMIN_ALIASES = new Set([
  ADMIN_SECRET,
  'SANAD-ADMIN-2026',
  'سند 2026'
]);
const ADMIN_CENTRAL_LINE = String(process.env.ADMIN_CENTRAL_LINE || '88000000').trim();

const PUBLIC_DIR = path.join(__dirname, 'public');
const AUDIO_DIR = path.join(PUBLIC_DIR, 'audio');
const RADIO_MEDIA_DIR = path.join(PUBLIC_DIR, 'radio-media');
const PLAYLIST_FILE = path.join(RADIO_MEDIA_DIR, 'playlist.json');
const DATA_FILE = path.join(__dirname, 'server', 'data', 'sanad-v18-store.json');

const MAX_MESSAGES = 1000;
const MAX_AUDIT_LOG = 500;
const MAX_DISPATCHES = 200;
const MAX_JOURNAL_ENTRIES = 1000;

app.disable('x-powered-by');
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// رؤوس أمان خفيفة ومناسبة للواجهات والـ WebSocket
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.static(PUBLIC_DIR, {
  maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
  extensions: ['html']
}));

function secureRandomInt(min, max) {
  if (typeof crypto.randomInt === 'function') {
    return crypto.randomInt(min, max + 1);
  }
  const span = max - min + 1;
  const buf = crypto.randomBytes(4);
  return min + (buf.readUInt32BE(0) % span);
}

function createId(prefix) {
  const rand = crypto.randomBytes(3).toString('hex');
  return `${prefix}-${Date.now()}-${rand}`;
}

const TIERS = {
  POP: {
    code: 'SIM-POP',
    nameAr: 'الفئة الأولى (الأساسية)',
    priceUsd: 1,
    prefix: '881',
    priorityRank: 1,
    protocolLevelAr: 'بروتوكول قياسي (المستوى 1)',
    specsAr: 'اتصال ومراسلة آمنة + ترجمة رسمية + خدمات البث والطقس والمواقيت',
    quickToolsAr: ['نسخ بيانات البطاقة']
  },
  BET: {
    code: 'SIM-BET',
    nameAr: 'الفئة الثانية (الأفضل)',
    priceUsd: 2.5,
    prefix: '882',
    priorityRank: 2,
    protocolLevelAr: 'بروتوكول أفضلية معزّز (المستوى 2)',
    specsAr: 'جميع مزايا الفئة الأولى + أرقام متناسقة + قوالب سريعة + ملخص فوري بضغطة زر',
    quickToolsAr: ['نسخ بيانات البطاقة', 'قالب رسالة جاهز', 'الملخص الفوري بضغطة زر']
  },
  T3: {
    code: 'SIM-T3',
    nameAr: 'الفئة الثالثة (الأعمال)',
    priceUsd: 5,
    prefix: '885',
    priorityRank: 3,
    protocolLevelAr: 'بروتوكول أعمال ومؤسسات (المستوى 3)',
    specsAr: 'جميع مزايا الفئة الثانية + أرقام أعمال مميزة + متابعة البورصة + تصدير الإيصال والسجل بضغطة زر',
    quickToolsAr: ['نسخ بيانات البطاقة', 'قالب رسالة جاهز', 'الملخص الفوري بضغطة زر', 'حفظ الإيصال والسجل']
  },
  VIP: {
    code: 'SIM-VIP',
    nameAr: 'الفئة الرابعة (السيادية السهلة)',
    priceUsd: 10,
    prefix: '888',
    priorityRank: 4,
    protocolLevelAr: 'بروتوكول سيادي بأولوية قصوى (المستوى 4)',
    specsAr: 'أرقام سهلة ومميزة للغاية + أولوية قصوى + ترجمة رسمية شاملة + بورصة وأسواق عالمية + اتصال فوري بالسنترال ودرع خصوصية سريع',
    quickToolsAr: ['نسخ بيانات البطاقة', 'قالب رسالة جاهز', 'الملخص الفوري بضغطة زر', 'حفظ الإيصال والسجل', 'اتصال فوري بالسنترال', 'درع الخصوصية السريع']
  },
  SPECIAL: {
    code: 'SIM-SPECIAL',
    nameAr: 'الرقم الخاص / الإهداء والإدارة',
    priceUsd: 0,
    prefix: 'SP',
    priorityRank: 5,
    protocolLevelAr: 'بروتوكول خاص إداري',
    specsAr: 'رقم خاص مميز مخصص للإهداء أو الإدارة ضمن النطاق المعتمد',
    quickToolsAr: ['نسخ بيانات البطاقة', 'اتصال فوري بالسنترال', 'درع الخصوصية السريع']
  }
};

function computePriceUsd(countryCode, tierKey, isExtraLine, exemptCountries) {
  if (tierKey === 'SPECIAL') return 0;
  const tier = TIERS[tierKey] || TIERS.POP;
  const code = String(countryCode || 'INTL').toUpperCase().trim();
  const exemptSet = new Set(
    (exemptCountries || []).map((c) => String(c).toUpperCase().trim()).filter(Boolean)
  );
  if (tierKey === 'POP' && !isExtraLine && exemptSet.has(code)) {
    return 0;
  }
  return tier.priceUsd;
}

function createInitialPoll() {
  return {
    questionAr: 'تصويت ذكي: ما الخدمة الأكثر أولوية لتطويرها وتوسيعها في فئة VIP؟',
    questionEn: 'Smart Poll: Which service should be prioritized first in VIP?',
    options: [
      { id: 'markets_vip', labelAr: 'البورصة والأسواق العالمية والذهب (لرجال الأعمال والبنوك)', labelEn: 'Global Markets, Gold & Banking Briefs', votes: 0 },
      { id: 'radio_sat', labelAr: 'راديو سند وقناة القرآن الكريم والبث الفضائي', labelEn: 'SANAD Radio, Quran Channel & Satellite Broadcast', votes: 0 },
      { id: 'calls_translate', labelAr: 'المكالمات الآمنة والترجمة الرسمية والسنترال المباشر', labelEn: 'Secure Calls, Official Translation & Direct Switchboard', votes: 0 }
    ]
  };
}

function createInitialStore() {
  return {
    protocolConfig: {
      protocolName: 'SANAD PROTOCOL',
      version: '19.7.0',
      adminCentralLine: ADMIN_CENTRAL_LINE,
      adminPasswordBypassed: ADMIN_OPEN_ACCESS,
      specialNumberPoolSize: 100,
      specialNumberRangeStart: 1,
      specialNumberRangeEnd: 200,
      autoSupportReplyEnabled: true,
      autoPushNotificationsEnabled: true,
      threeSuitesArchitecture: true,
      autoAdvanceToClientOnActivation: true,
      hideOnboardingAfterActivation: true,
      requireContactChannel: true,
      gsmCarrierBridgeEnabled: false,
      exemptBasicTierCountries: ['YE'],
      reportsSchedule: '24h_and_instant',
      messagingEnabled: true,
      callingEnabled: true,
      freeCodeNumberGenerationEnabled: true
    },
    maintenance: {
      enabled: false,
      messageAr: 'المنظومة قيد التحديث والصيانة المجدولة.'
    },
    cards: [],
    specialNumbers: [],
    orders: [],
    recoveries: [],
    supportTickets: [],
    journalEntries: [],
    smartPoll: createInitialPoll(),
    groups: [
      { id: 'grp-support', name: 'الدعم والسنترال التلقائي', members: [] },
      { id: 'grp-global', name: 'القناة العامة', members: [] },
      { id: 'grp-biz', name: 'قسم المال والأعمال', members: [] },
      { id: 'grp-travel', name: 'السفر والطيران وحجز التذاكر', members: [] }
    ],
    messages: [],
    dispatches: [],
    auditLog: [],
    services: {
      weather: 'نشرة الطقس الرسمية: أجواء مستقرة ومعتدلة في معظم المناطق مع متابعة درجات الحرارة والرياح والرطوبة وتنبيهات التغيرات الجوية.',
      marketNote: 'نشرة البورصة والأسواق العالمية: متابعة مستمرة لمؤشرات الأسواق المالية، أسعار الذهب، العملات، الطاقة، وسلاسل الإمداد لخدمة رجال الأعمال والبنوك.',
      bourseItems: [
        { name: 'الذهب (الأونصة)', value: '2,745.00 USD', status: 'متابعة مباشرة', dir: 'up' },
        { name: 'مؤشر الطاقة (خام برنت)', value: '74.20 USD', status: 'متابعة مباشرة', dir: 'down' },
        { name: 'صرف الدولار مقابل الريال السعودي', value: '3.7500 SAR', status: 'مستقر', dir: 'up' },
        { name: 'الأسواق العالمية الرئيسية', value: 'تداول نشط', status: 'محدّث', dir: 'up' }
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
        { id: 'track-01', name: 'راديو سند -- المقطع الأول (track-01)', sub: 'البث الرئيسي لمنظومة سند وراديو سند', country: 'عالمي / اليمن', frequency: 'TRACK-01 / WEB', partner: 'منظومة سند العالمية', streamUrl: '/radio-media/track-01.mp3' },
        { id: 'track-02', name: 'راديو سند -- المقطع الثاني (track-02)', sub: 'برامج وثقافة وبث متصل', country: 'عالمي / دولي', frequency: 'TRACK-02 / WEB', partner: 'منظومة سند العالمية', streamUrl: '/radio-media/track-02.mp3' },
        { id: 'track-03', name: 'راديو سند -- المقطع الثالث (track-03)', sub: 'متابعات وأعمال وبث فضائي', country: 'عالمي / دولي', frequency: 'TRACK-03 / WEB', partner: 'منظومة سند العالمية', streamUrl: '/radio-media/track-03.mp3' },
        { id: 'guide-code', name: 'الدليل الصوتي والكود (guide-code)', sub: 'إرشادات التشغيل والكود الصوتي', country: 'إرشادات الصوت', frequency: 'GUIDE / AUDIO', partner: 'منظومة سند العالمية', streamUrl: '/radio-media/guide-code.mp3' }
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
      reports24h: true,
      manageGroups: true,
      manageSpecialNumbers: true,
      accountingAccess: true
    }
  };
}

function loadStore() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      const base = createInitialStore();
      const mergedPoll = Object.assign({}, createInitialPoll(), parsed.smartPoll || {});
      if (!Array.isArray(mergedPoll.options) || !mergedPoll.options.length) {
        mergedPoll.options = createInitialPoll().options;
      }
      const existingGroups = Array.isArray(parsed.groups) ? parsed.groups : base.groups;
      const hasTravelGrp = existingGroups.some((g) => g && g.id === 'grp-travel');
      const finalGroups = hasTravelGrp
        ? existingGroups
        : existingGroups.concat([{ id: 'grp-travel', name: 'السفر والطيران وحجز التذاكر', members: [] }]);

      return Object.assign({}, base, parsed, {
        groups: finalGroups,
        protocolConfig: Object.assign({}, base.protocolConfig, parsed.protocolConfig || {}, {
          version: '19.7.0',
          adminPasswordBypassed: ADMIN_OPEN_ACCESS
        }),
        maintenance: Object.assign({}, base.maintenance, parsed.maintenance || {}),
        services: Object.assign({}, base.services, parsed.services || {}),
        adminPolicy: Object.assign({}, base.adminPolicy, parsed.adminPolicy || {}),
        smartPoll: mergedPoll,
        journalEntries: Array.isArray(parsed.journalEntries) ? parsed.journalEntries : []
      });
    }
  } catch (err) {
    console.error('[SANAD] Failed to load store file, using initial state:', err.message);
  }
  const init = createInitialStore();
  saveStore(init);
  return init;
}

function trimStoreCollections(s) {
  if (Array.isArray(s.messages) && s.messages.length > MAX_MESSAGES) {
    s.messages = s.messages.slice(-MAX_MESSAGES);
  }
  if (Array.isArray(s.auditLog) && s.auditLog.length > MAX_AUDIT_LOG) {
    s.auditLog = s.auditLog.slice(0, MAX_AUDIT_LOG);
  }
  if (Array.isArray(s.dispatches) && s.dispatches.length > MAX_DISPATCHES) {
    s.dispatches = s.dispatches.slice(0, MAX_DISPATCHES);
  }
  if (Array.isArray(s.journalEntries) && s.journalEntries.length > MAX_JOURNAL_ENTRIES) {
    s.journalEntries = s.journalEntries.slice(0, MAX_JOURNAL_ENTRIES);
  }
}

function saveStore(s) {
  try {
    trimStoreCollections(s);
    const dir = path.dirname(DATA_FILE);
    const tmpFile = `${DATA_FILE}.${process.pid}.tmp`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(tmpFile, JSON.stringify(s, null, 2), 'utf8');
    fs.renameSync(tmpFile, DATA_FILE);
  } catch (err) {
    console.error('[SANAD] Failed to save store file:', err.message);
  }
}

let store = loadStore();

function readRadioPlaylistTracks() {
  const fallback = [
    { id: 'track-01', title: 'راديو سند -- المقطع الأول (track-01)', url: '/radio-media/track-01.mp3' },
    { id: 'track-02', title: 'راديو سند -- المقطع الثاني (track-02)', url: '/radio-media/track-02.mp3' },
    { id: 'track-03', title: 'راديو سند -- المقطع الثالث (track-03)', url: '/radio-media/track-03.mp3' },
    { id: 'guide-code', title: 'الدليل الصوتي والكود (guide-code)', url: '/radio-media/guide-code.mp3' }
  ];
  try {
    if (fs.existsSync(PLAYLIST_FILE)) {
      const raw = JSON.parse(fs.readFileSync(PLAYLIST_FILE, 'utf8'));
      const list = Array.isArray(raw) ? raw : (Array.isArray(raw.tracks) ? raw.tracks : []);
      if (list.length) {
        return list.map((item, i) => {
          const rawUrl = String(item.url || item.file || item.src || `/radio-media/track-0${i + 1}.mp3`).trim();
          const normalizedUrl = (/^https?:\/\//i.test(rawUrl) || rawUrl.startsWith('/'))
            ? rawUrl
            : `/radio-media/${rawUrl.replace(/^\/+/, '')}`;
          return {
            id: String(item.id || `track-${i + 1}`),
            title: String(item.title || item.name || `مقطع ${i + 1}`),
            url: normalizedUrl
          };
        });
      }
    }
  } catch (_) {}
  return fallback;
}

function recordJournalEntry({ dateIso, description, debitAccount, creditAccount, amountUsd, category, refId, status = 'posted' }) {
  const amt = Math.max(0, Number(amountUsd) || 0);
  if (!Array.isArray(store.journalEntries)) store.journalEntries = [];
  store.journalEntries.unshift({
    entryId: `JRN-${String(Date.now()).slice(-6)}-${crypto.randomBytes(1).toString('hex')}`,
    date: dateIso || new Date().toISOString(),
    description: String(description || 'قيد محاسبي').trim(),
    debitAccount: String(debitAccount || '1010 - الذمم المدينة / العملاء').trim(),
    creditAccount: String(creditAccount || '4010 - إيرادات الاشتراكات').trim(),
    amountUsd: Number(amt.toFixed(2)),
    category: String(category || 'subscription').trim(),
    refId: String(refId || '').trim(),
    status
  });
}

function buildEmailWelcomeDispatch({ subscriberName, email, contact, cardNumber, code, tierKey, segment, priceUsd, countryCode, nowIso }) {
  const tier = TIERS[tierKey] || TIERS.POP;
  const recipient = String(email || (String(contact || '').includes('@') ? contact : '')).trim();
  const formattedPrice = Number(priceUsd || 0) === 0 ? 'معفى / مجاني' : `$${Number(priceUsd).toFixed(2)} USD`;
  const segLabel = segment === 'LADY_BIZ'
    ? 'سيدات الأعمال والخصوصية (LADY_BIZ)'
    : (segment === 'EXEC_VIP' ? 'إدارة وأعمال (EXEC_VIP)' : 'قياسي / عام');
  const subject = `أهلاً بك في منظومة سند (SANAD) -- تأكيد الاشتراك والبطاقة الرقمية (${cardNumber})`;
  const formalBodyAr =
    `حضرة الفاضل / ${subscriberName || 'مشترك سند'} المحترم،\n` +
    `تُعرب إدارة منظومة سند (SANAD PROTOCOL) عن خالص شكرها وتقديرها لانضمامكم الكريم إلى المنظومة.\n` +
    `يسرّنا تأكيد تفعيل اشتراككم وإصدار بطاقتكم الرقمية الرسمية وفق البيانات التالية:\n` +
    `• رقم البطاقة الرقمية: ${cardNumber}\n` +
    `• رمز التحقق المعتمد (4 أرقام): ${code}\n` +
    `• الفئة المختارة: ${tier.nameAr} (${tier.code})\n` +
    `• الشريحة: ${segLabel}\n` +
    `• مستوى البروتوكول: ${tier.protocolLevelAr}\n` +
    `• النطاق / الدولة: ${countryCode}\n` +
    `• الرسوم المقررة: ${formattedPrice}\n` +
    `• مزايا الفئة: ${tier.specsAr}\n` +
    `مع أطيب التحيات والتقدير،\nإدارة منظومة سند (SANAD)`;

  return {
    deliveredToEmail: Boolean(recipient),
    emailAddress: recipient || 'غير مُدخل (تم التوثيق على سجل الاشتراك)',
    subject,
    formalBodyAr,
    cardNumber,
    code,
    tierNameAr: tier.nameAr,
    segment: segment || 'STANDARD',
    priceUsd: Number(priceUsd || 0),
    sentAt: nowIso
  };
}

function isAdmin(req) {
  if (ADMIN_OPEN_ACCESS) return true;
  const secret = String(
    req.headers['x-admin-secret'] || (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  ).trim();
  return Boolean(secret && ADMIN_ALIASES.has(secret));
}

function normalizeTier(tier) {
  const key = String(tier || '').toUpperCase().trim();
  return Object.prototype.hasOwnProperty.call(TIERS, key) ? key : 'POP';
}

function normalizeSegment(seg) {
  const s = String(seg || '').toUpperCase().trim();
  if (s === 'LADY_BIZ' || s === 'EXEC_VIP' || s === 'STANDARD') return s;
  return 'STANDARD';
}

function buildTierCandidateNumber(tierKey, cards) {
  const t = TIERS[normalizeTier(tierKey)];
  const used = new Set((cards || []).map((c) => String(c.cardNumber)));

  if (tierKey === 'VIP') {
    const allEights = '88888888';
    if (!used.has(allEights) && secureRandomInt(1, 100) <= 25) {
      return allEights;
    }
    const patterns = [
      () => '88888888',
      () => `888${String(secureRandomInt(10, 99)).repeat(2).slice(0, 5)}`,
      () => `8888${String(secureRandomInt(1000, 9999))}`,
      () => {
        const d = String(secureRandomInt(1, 9));
        return `888${d}${d}${d}${d}${d}`.slice(0, 8);
      }
    ];
    return patterns[secureRandomInt(0, patterns.length - 1)]().slice(0, 8);
  }

  if (tierKey === 'T3') {
    const d = String(secureRandomInt(10, 99));
    return `885${d}${d}${String(secureRandomInt(0, 9))}`.slice(0, 8);
  }

  if (tierKey === 'BET') {
    const tail = String(secureRandomInt(10, 99));
    return `882${String(secureRandomInt(100, 999))}${tail}`.slice(0, 8);
  }

  return `${t.prefix}${String(secureRandomInt(10000, 99999))}`.slice(0, 8);
}

function generate88Card(tierKey, cards) {
  const t = TIERS[normalizeTier(tierKey)];
  const used = new Set((cards || []).map((c) => String(c.cardNumber)));
  used.add(String(store.protocolConfig.adminCentralLine || ADMIN_CENTRAL_LINE));

  for (let i = 0; i < 400; i++) {
    const num = buildTierCandidateNumber(tierKey, cards);
    if (/^88\d{6}$/.test(num) && !used.has(num)) return num;
  }
  for (let i = 0; i < 300; i++) {
    const suffix = String(secureRandomInt(10000, 99999));
    const num = `${t.prefix}${suffix}`.slice(0, 8);
    if (!used.has(num)) return num;
  }
  return `${t.prefix}${String(Date.now()).slice(-5)}`.slice(0, 8);
}

function generateSpecialPool(count = 100, startRange = 1, endRange = 200) {
  const safeCount = Math.min(200, Math.max(1, Number(count) || 100));
  const start = Math.max(1, Number(startRange) || 1);
  const end = Math.max(start + safeCount - 1, Number(endRange) || 200);
  const pool = [];
  const picked = new Set();

  for (let n = start; n <= end && pool.length < safeCount; n++) {
    const isEasy = n <= 100 || n % 10 === 0 || n % 11 === 0;
    if (isEasy && !picked.has(String(n))) {
      picked.add(String(n));
      pool.push({
        specialNumber: String(n),
        rangeSlot: n,
        category: n <= 50 ? 'special_vip_gift' : 'special_private_line',
        status: 'available',
        assignedTo: '',
        label: `رقم خاص مميز #${n}`
      });
    }
  }

  for (let n = start; n <= end && pool.length < safeCount; n++) {
    if (!picked.has(String(n))) {
      picked.add(String(n));
      pool.push({
        specialNumber: String(n),
        rangeSlot: n,
        category: 'special_private_line',
        status: 'available',
        assignedTo: '',
        label: `رقم خاص #${n}`
      });
    }
  }

  return pool;
}

function generate4Code() {
  return String(secureRandomInt(1000, 9999));
}

function formatFormalTranslation(text, targetLang) {
  const clean = String(text || '').trim().slice(0, 1500);
  if (!clean) return '';
  const lang = String(targetLang || 'en').toLowerCase().trim();
  const templates = {
    en: `Official Protocol Translation (EN) [SANAD PROTOCOL]: In formal correspondence regarding this matter -- ${clean}.`,
    zh: `官方协议译文 (ZH) [SANAD PROTOCOL]：关于此事项的正式通信如下----${clean}。`,
    fr: `Traduction Officielle du Protocole (FR) [SANAD PROTOCOL] : Dans le cadre de cette communication officielle -- ${clean}.`,
    es: `Traducción Oficial del Protocolo (ES) [SANAD PROTOCOL] : En correspondencia oficial sobre este asunto -- ${clean}.`,
    ru: `Официальный перевод протокола (RU) [SANAD PROTOCOL] : В рамках официальной переписки по данному вопросу -- ${clean}.`,
    tr: `Resmi Protokol Çevirisi (TR) [SANAD PROTOCOL] : Bu konudaki resmi yazışma kapsamında -- ${clean}.`,
    hi: `आधिकारिक प्रोटोकॉल अनुवाद (HI) [SANAD PROTOCOL] : इस विषय से संबंधित औपचारिक पत्राचार में -- ${clean}।`,
    ar: `الترجمة الرسمية المعتمدة (AR) [SANAD PROTOCOL -- سند]: في سياق هذا التواصل الرسمي -- ${clean}.`
  };
  return templates[lang] || templates.en;
}

function buildAutoSupportReply(queryText, senderNumber) {
  const q = String(queryText || '').trim().slice(0, 600);
  const central = store.protocolConfig.adminCentralLine || ADMIN_CENTRAL_LINE;
  return {
    id: createId('sup'),
    threadId: 'grp-support',
    senderId: central,
    senderName: `السنترال التلقائي (${central})`,
    text: `تم استلام استفسارك (${q || 'طلب دعم'}) عبر مسار السنترال والربط الفضائي بنجاح. الرقم المرجعي: ${senderNumber || 'غير محدد'}. سيتم المتابعة الفورية وتوثيق الحالة لدى الإدارة.`,
    targetLang: 'en',
    formalTranslation: formatFormalTranslation(
      `Automated Central Switchboard response received for inquiry: ${q || 'support request'}.`,
      'en'
    ),
    deliveryReceipt: 'delivered_auto_switchboard',
    time: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
  };
}

function computeAccountingSummary() {
  const entries = Array.isArray(store.journalEntries) ? store.journalEntries : [];
  let totalCreditsUsd = 0;
  let totalDebitsUsd = 0;
  let expensesUsd = 0;
  let adjustmentsUsd = 0;

  entries.forEach((e) => {
    const amt = Number(e.amountUsd) || 0;
    totalDebitsUsd += amt;
    totalCreditsUsd += amt;
    if (e.category === 'expense') expensesUsd += amt;
    if (e.category === 'adjustment') adjustmentsUsd += amt;
  });

  const pendingOrdersUsd = (store.orders || [])
    .filter((o) => o.status !== 'approved')
    .reduce((sum, o) => sum + (Number(o.priceUsd) || 0), 0);

  const approvedOrdersUsd = (store.orders || [])
    .filter((o) => o.status === 'approved')
    .reduce((sum, o) => sum + (Number(o.priceUsd) || 0), 0);

  return {
    entriesCount: entries.length,
    totalDebitsUsd: Number(totalDebitsUsd.toFixed(2)),
    totalCreditsUsd: Number(totalCreditsUsd.toFixed(2)),
    approvedRevenueUsd: Number(approvedOrdersUsd.toFixed(2)),
    pendingReceivablesUsd: Number(pendingOrdersUsd.toFixed(2)),
    expensesUsd: Number(expensesUsd.toFixed(2)),
    adjustmentsUsd: Number(adjustmentsUsd.toFixed(2)),
    netPositionUsd: Number((approvedOrdersUsd - expensesUsd).toFixed(2))
  };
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
      specialNumbersCount: (store.specialNumbers || []).length,
      wsClients: wss.clients.size,
      totalOrders: store.orders.length,
      totalRecoveries: store.recoveries.length,
      supportTickets: store.supportTickets.length,
      radioChannelsCount: (store.services.radioChannels || []).length,
      accounting: computeAccountingSummary()
    },
    latestCards: store.cards.slice(-15),
    latestRecoveries: store.recoveries.slice(-15),
    latestSupportTickets: store.supportTickets.slice(-15),
    latestAudit: store.auditLog.slice(-20)
  };
}

function broadcastAll(payload) {
  const msg = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      try {
        client.send(msg);
      } catch (_) {}
    }
  });
}

function getCardStatusByNumber(num) {
  const clean = String(num || '').trim();
  if (!clean) return 'active';
  const found = store.cards.find((c) => String(c.cardNumber) === clean);
  return found ? String(found.status || 'active') : 'active';
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  try {
    ws.send(JSON.stringify({
      type: 'init',
      protocolName: store.protocolConfig.protocolName,
      version: store.protocolConfig.version,
      onlineCount: wss.clients.size,
      maintenance: store.maintenance,
      services: store.services,
      protocolConfig: store.protocolConfig,
      smartPoll: store.smartPoll
    }));
  } catch (_) {}

  ws.on('message', (raw) => {
    try {
      const pkt = JSON.parse(String(raw));
      if (pkt.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        return;
      }

      if (pkt.type === 'chat_message' && pkt.message) {
        if (store.protocolConfig.messagingEnabled === false) {
          try {
            ws.send(JSON.stringify({
              type: 'policy_blocked',
              channel: 'messaging',
              messageAr: 'خدمة الرسائل الفورية متوقفة حالياً بقرار من الإدارة.'
            }));
          } catch (_) {}
          return;
        }

        const cleanText = String(pkt.message.text || '').trim().slice(0, 2000);
        const hasAttachment = Boolean(pkt.message.attachmentData || pkt.message.audioData);
        if (!cleanText && !hasAttachment) return;

        const senderId = String(pkt.message.senderId || '').trim();
        if (senderId) {
          const st = getCardStatusByNumber(senderId);
          if (st !== 'active') {
            try {
              ws.send(JSON.stringify({
                type: 'policy_blocked',
                channel: 'card_suspended',
                messageAr: `البطاقة رقم ${senderId} غير نشطة حالياً (الحالة: ${st}).`
              }));
            } catch (_) {}
            return;
          }
          const matchedCard = store.cards.find((c) => String(c.cardNumber) === senderId);
          if (matchedCard) {
            matchedCard.lastActiveAt = new Date().toISOString();
            matchedCard.online = true;
          }
        }

        const msgObj = Object.assign({}, pkt.message, {
          id: pkt.message.id || createId('msg'),
          text: cleanText || (pkt.message.audioData ? 'رسالة صوتية' : 'مرفق مرسل'),
          formalTranslation: cleanText
            ? (pkt.message.formalTranslation || formatFormalTranslation(cleanText, pkt.message.targetLang || 'en'))
            : '',
          deliveryReceipt: 'delivered',
          time: pkt.message.time || new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
        });
        store.messages.push(msgObj);

        let autoReply = null;
        if (
          store.protocolConfig.autoSupportReplyEnabled !== false &&
          (msgObj.threadId === 'grp-support' || String(msgObj.recipientId || '') === String(store.protocolConfig.adminCentralLine || ADMIN_CENTRAL_LINE))
        ) {
          store.supportTickets.unshift({
            ticketId: `SUP-${String(Date.now()).slice(-4)}`,
            senderId: senderId || 'guest',
            senderName: msgObj.senderName || 'مشترك',
            query: msgObj.text,
            at: new Date().toISOString()
          });
          autoReply = buildAutoSupportReply(msgObj.text, senderId);
          store.messages.push(autoReply);
        }

        saveStore(store);
        broadcastAll({
          type: 'chat_message',
          message: msgObj,
          notification: {
            title: 'SANAD PROTOCOL',
            body: msgObj.text,
            ring: false
          }
        });
        if (autoReply) {
          broadcastAll({
            type: 'chat_message',
            message: autoReply,
            notification: {
              title: 'السنترال التلقائي -- SANAD PROTOCOL',
              body: autoReply.text,
              ring: false
            }
          });
        }
      } else if (pkt.type === 'call_signal' && pkt.call) {
        if (store.protocolConfig.callingEnabled === false) {
          try {
            ws.send(JSON.stringify({
              type: 'policy_blocked',
              channel: 'calling',
              messageAr: 'خدمة المكالمات الصوتية والمرئية متوقفة حالياً بقرار من الإدارة.'
            }));
          } catch (_) {}
          return;
        }

        const callerNum = String(pkt.call.from || '').trim();
        if (callerNum && getCardStatusByNumber(callerNum) !== 'active') {
          try {
            ws.send(JSON.stringify({
              type: 'policy_blocked',
              channel: 'card_suspended',
              messageAr: `تعذر بدء المكالمة لأن الرقم ${callerNum} غير نشط.`
            }));
          } catch (_) {}
          return;
        }

        store.auditLog.unshift({
          action: 'CALL_SIGNAL',
          cardNumber: callerNum,
          from: callerNum,
          to: String(pkt.call.to || ''),
          kind: String(pkt.call.kind || 'audio'),
          at: new Date().toISOString()
        });
        saveStore(store);
        broadcastAll({
          type: 'call_signal',
          call: pkt.call,
          notification: {
            title: 'مكالمة واردة عبر SANAD PROTOCOL',
            body: `اتصال (${pkt.call.kind || 'audio'}) من ${callerNum || 'رقم'} إلى ${pkt.call.to || 'رقم'}`,
            ring: true
          }
        });
      }
    } catch (_) {}
  });
});

// فحص نبض اتصالات WebSocket وتنظيف الاتصالات المتوقفة
const wsHeartbeat = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (ws.isAlive === false) {
      try { ws.terminate(); } catch (_) {}
      return;
    }
    ws.isAlive = false;
    try { ws.ping(); } catch (_) {}
  });
}, 30000);
wsHeartbeat.unref();

function sendPublicHtml(res, filename) {
  return res.sendFile(path.join(PUBLIC_DIR, filename), (err) => {
    if (err && !res.headersSent) {
      res.status(err.statusCode || 404).send(`File not found in public/: ${filename}`);
    }
  });
}

// المسارات المعتمدة للواجهات
app.get('/', (req, res) => sendPublicHtml(res, 'onboarding.html'));
app.get('/admin', (req, res) => sendPublicHtml(res, 'admin.html'));
app.get('/onboarding', (req, res) => sendPublicHtml(res, 'onboarding.html'));
app.get('/client', (req, res) => sendPublicHtml(res, 'client.html'));
app.get('/workspace', (req, res) => sendPublicHtml(res, 'client.html'));

app.get('/health', (req, res) => {
  res.json({
    ok: true,
    service: 'SANAD PROTOCOL',
    version: store.protocolConfig.version,
    uptimeSec: Math.round(process.uptime()),
    wsClients: wss.clients.size
  });
});

app.get('/api/status', (req, res) => {
  const exemptList = store.protocolConfig.exemptBasicTierCountries || [];
  res.json({
    ok: true,
    protocolName: store.protocolConfig.protocolName,
    version: store.protocolConfig.version,
    adminPasswordBypassed: ADMIN_OPEN_ACCESS,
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
      autoSupportReplyEnabled: store.protocolConfig.autoSupportReplyEnabled,
      autoPushNotificationsEnabled: store.protocolConfig.autoPushNotificationsEnabled,
      messagingEnabled: store.protocolConfig.messagingEnabled !== false,
      callingEnabled: store.protocolConfig.callingEnabled !== false,
      freeCodeNumberGenerationEnabled: store.protocolConfig.freeCodeNumberGenerationEnabled !== false,
      adminPasswordBypassed: ADMIN_OPEN_ACCESS,
      hasExemptCountries: exemptList.length > 0
    },
    maintenance: store.maintenance,
    tiers: TIERS,
    services: store.services,
    smartPoll: store.smartPoll,
    groups: store.groups,
    messages: store.messages.slice(-100)
  });
});

app.get('/api/radio/playlist', (req, res) => {
  const tracks = readRadioPlaylistTracks();
  res.json({ ok: true, tracks });
});

app.post('/api/poll/vote', (req, res) => {
  const optionId = String(req.body?.optionId || '').trim();
  const poll = store.smartPoll;
  if (!poll || !Array.isArray(poll.options)) {
    return res.status(404).json({ ok: false, error: 'التصويت غير متاح.' });
  }
  const opt = poll.options.find((o) => o.id === optionId);
  if (!opt) {
    return res.status(400).json({ ok: false, error: 'خيار التصويت غير صحيح.' });
  }
  opt.votes = (Number(opt.votes) || 0) + 1;
  saveStore(store);
  broadcastAll({ type: 'poll_update', smartPoll: store.smartPoll });
  res.json({ ok: true, smartPoll: store.smartPoll });
});

app.post('/api/client/card/lookup', (req, res) => {
  const cardNumber = String(req.body?.cardNumber || '').trim();
  const code = String(req.body?.code || '').trim();
  if (!cardNumber) {
    return res.status(400).json({ ok: false, error: 'رقم البطاقة مطلوب.' });
  }
  const card = store.cards.find((c) => String(c.cardNumber) === cardNumber);
  if (!card) {
    return res.status(404).json({ ok: false, error: 'رقم البطاقة غير مسجّل في المنظومة.' });
  }
  if (code && String(card.code) !== code) {
    return res.status(401).json({ ok: false, error: 'رمز التحقق غير مطابق.' });
  }
  const tierMeta = TIERS[card.tier] || TIERS.POP;
  res.json({
    ok: true,
    card: {
      cardNumber: card.cardNumber,
      tier: card.tier,
      segment: card.segment || 'STANDARD',
      priorityRank: tierMeta.priorityRank,
      protocolLevelAr: tierMeta.protocolLevelAr,
      status: card.status,
      subscriberName: card.subscriberName,
      countryCode: card.countryCode
    }
  });
});

app.post('/api/translate', (req, res) => {
  if (store.adminPolicy.liveTranslation === false) {
    return res.status(403).json({ ok: false, error: 'الترجمة المباشرة معطلة حالياً من الإدارة.' });
  }
  const text = String(req.body?.text || '').trim();
  const targetLang = String(req.body?.targetLang || 'en').toLowerCase().trim();
  if (!text) {
    return res.status(400).json({ ok: false, error: 'النص مطلوب للترجمة.' });
  }
  res.json({
    ok: true,
    targetLang,
    translatedText: formatFormalTranslation(text, targetLang)
  });
});

app.post('/api/support/auto-reply', (req, res) => {
  if (store.protocolConfig.messagingEnabled === false) {
    return res.status(403).json({ ok: false, error: 'خدمة الرسائل متوقفة حالياً بقرار من الإدارة.' });
  }
  const query = String(req.body?.query || '').trim();
  const senderNumber = String(req.body?.senderNumber || '').trim();
  const senderName = String(req.body?.senderName || 'مشترك').trim();
  const reply = buildAutoSupportReply(query, senderNumber);
  store.supportTickets.unshift({
    ticketId: `SUP-${String(Date.now()).slice(-4)}`,
    senderId: senderNumber || 'guest',
    senderName,
    query: query || 'طلب دعم',
    at: new Date().toISOString()
  });
  store.messages.push(reply);
  saveStore(store);
  broadcastAll({ type: 'chat_message', message: reply });
  res.json({ ok: true, reply });
});

app.post('/api/onboarding/activate', (req, res) => {
  const contact = String(req.body?.contact || req.body?.phone || req.body?.email || '').trim();
  const rawEmail = String(req.body?.email || (contact.includes('@') ? contact : '')).trim();
  if (!contact) {
    return res.status(400).json({ ok: false, error: 'رقم الجوال أو البريد الإلكتروني إلزامي.' });
  }

  const nowIso = new Date().toISOString();
  const countryCode = String(req.body?.countryCode || 'INTL').toUpperCase().trim() || 'INTL';
  const tierKey = normalizeTier(req.body?.tier);
  const segment = normalizeSegment(req.body?.segment);
  const tierMeta = TIERS[tierKey] || TIERS.POP;
  const isExtraLine = Boolean(req.body?.isExtraLine);
  const subscriberName = String(req.body?.subscriberName || 'مشترك سند').trim() || 'مشترك سند';
  const isEmail = contact.includes('@') || Boolean(rawEmail);
  const deliveryChannel = isEmail ? 'email' : 'messaging_app';

  const exemptCountries = store.adminPolicy.exemptionsControl === false
    ? []
    : store.protocolConfig.exemptBasicTierCountries;
  const priceUsd = computePriceUsd(countryCode, tierKey, isExtraLine, exemptCountries);

  const requestedCard = String(req.body?.cardNumber || '').replace(/\D/g, '').slice(0, 8);
  const requestedCode = String(req.body?.code || '').replace(/\D/g, '').slice(0, 4);

  if (priceUsd === 0 && store.protocolConfig.freeCodeNumberGenerationEnabled === false && !requestedCard) {
    return res.status(403).json({
      ok: false,
      error: 'إنتاج الأرقام بكود مجاناً متوقف حالياً بقرار من الإدارة.'
    });
  }

  const cardNumber = /^88\d{6}$/.test(requestedCard) && !store.cards.some((c) => c.cardNumber === requestedCard)
    ? requestedCard
    : generate88Card(tierKey, store.cards);

  const code = /^\d{4}$/.test(requestedCode) ? requestedCode : generate4Code();

  const card = {
    cardNumber,
    tier: tierKey,
    segment,
    priorityRank: tierMeta.priorityRank,
    protocolLevelAr: tierMeta.protocolLevelAr,
    countryCode,
    priceUsd,
    code,
    status: 'active',
    online: true,
    subscriberName,
    contact,
    email: rawEmail,
    deliveryChannel,
    createdAt: nowIso,
    lastActiveAt: nowIso
  };
  store.cards.push(card);

  const emailWelcome = buildEmailWelcomeDispatch({
    subscriberName,
    email: rawEmail,
    contact,
    cardNumber,
    code,
    tierKey,
    segment,
    priceUsd,
    countryCode,
    nowIso
  });

  const dispatchReceipt = {
    sentTo: rawEmail || contact,
    channel: deliveryChannel,
    channelLabelAr: rawEmail
      ? `البريد الإلكتروني (${rawEmail}) -- رسالة شكر رسمية بالبطاقة والكود`
      : 'تطبيق المراسلة المرتبط برقم الجوال المسجّل',
    cardNumber,
    code,
    connectionStatus: 'connected',
    sentAt: nowIso,
    emailWelcome
  };

  let orderRecord = null;
  if (priceUsd > 0) {
    orderRecord = {
      orderId: `ORD-${String(Date.now()).slice(-4)}`,
      tier: tierKey,
      segment,
      countryCode,
      priceUsd,
      status: 'pending_payment',
      subscriberName,
      contact,
      issuedCardNumber: cardNumber,
      issuedCode: code,
      createdAt: nowIso
    };
    store.orders.unshift(orderRecord);
  }

  recordJournalEntry({
    dateIso: nowIso,
    description: `اشتراك ${subscriberName} -- فئة ${tierKey} (${segment}) -- بطاقة ${cardNumber} (كود ${code})`,
    debitAccount: priceUsd > 0 ? '1010 - الذمم المدينة / اشتراكات العملاء' : '5090 - منح وإعفاءات الفئة المعتمدة',
    creditAccount: priceUsd > 0 ? '4010 - إيرادات الاشتراكات والبطاقات' : '4090 - إيرادات مدعومة / معفاة',
    amountUsd: priceUsd,
    category: priceUsd > 0 ? 'subscription' : 'exempt_free',
    refId: orderRecord ? orderRecord.orderId : cardNumber,
    status: priceUsd > 0 ? 'pending_payment' : 'exempt_active'
  });

  store.auditLog.unshift({
    action: 'ONBOARDING_ACTIVATED',
    cardNumber,
    code,
    tier: tierKey,
    segment,
    countryCode,
    priceUsd,
    contact,
    emailWelcomeSent: emailWelcome.deliveredToEmail,
    deliveryChannel,
    at: nowIso
  });
  saveStore(store);

  res.json({
    ok: true,
    targetScreen: '/client',
    connectionStatus: 'connected',
    priceUsd,
    card,
    dispatchReceipt,
    emailWelcome
  });
});

app.post('/api/onboarding/recover', (req, res) => {
  const contact = String(req.body?.contact || '').trim();
  const subscriberName = String(req.body?.subscriberName || '').trim();
  if (!contact) {
    return res.status(400).json({ ok: false, error: 'أدخل البريد الإلكتروني أو رقم الجوال المسجّل لاستعادة الرقم.' });
  }

  const nowIso = new Date().toISOString();
  const matched = store.cards.find((c) =>
    String(c.contact || '').toLowerCase() === contact.toLowerCase() ||
    String(c.email || '').toLowerCase() === contact.toLowerCase() ||
    (subscriberName && String(c.subscriberName || '').trim() === subscriberName)
  );

  if (!matched && store.protocolConfig.freeCodeNumberGenerationEnabled === false) {
    return res.status(403).json({
      ok: false,
      error: 'إصدار أرقام بكود مجاناً متوقف حالياً بقرار من الإدارة ولا يوجد رقم مسجّل مطابق.'
    });
  }

  const freshCode = generate4Code();
  let card = matched;

  if (card) {
    card.code = freshCode;
    card.status = 'active';
    card.online = true;
    card.lastActiveAt = nowIso;
  } else {
    card = {
      cardNumber: generate88Card('POP', store.cards),
      tier: 'POP',
      segment: 'STANDARD',
      priorityRank: TIERS.POP.priorityRank,
      protocolLevelAr: TIERS.POP.protocolLevelAr,
      countryCode: 'INTL',
      priceUsd: 1,
      code: freshCode,
      status: 'active',
      online: true,
      subscriberName: subscriberName || 'مشترك سند (مستعاد)',
      contact,
      email: contact.includes('@') ? contact : '',
      deliveryChannel: contact.includes('@') ? 'email' : 'messaging_app',
      createdAt: nowIso,
      lastActiveAt: nowIso
    };
    store.cards.push(card);
  }

  const isEmail = contact.includes('@') || Boolean(card.email);
  const recoveryRecord = {
    recoveryId: `REC-${String(Date.now()).slice(-4)}`,
    cardNumber: card.cardNumber,
    newCode: freshCode,
    contact,
    channelLabelAr: isEmail ? 'البريد الإلكتروني' : 'تطبيق المراسلة المرتبط بالرقم المسجّل',
    at: nowIso
  };
  store.recoveries.unshift(recoveryRecord);
  store.auditLog.unshift({
    action: 'NUMBER_RECOVERED_WITH_NEW_CODE',
    cardNumber: card.cardNumber,
    newCode: freshCode,
    contact,
    at: nowIso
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
      sentAt: nowIso
    }
  });
});

app.get('/api/radio/stream', (req, res) => {
  const chId = String(req.query?.ch || '').trim();
  const channels = Array.isArray(store.services?.radioChannels) ? store.services.radioChannels : [];
  const target = channels.find((c) => c.id === chId) || channels[0];

  if (target && typeof target.streamUrl === 'string' && /^https?:\/\//i.test(target.streamUrl.trim())) {
    return res.redirect(302, target.streamUrl.trim());
  }

  const candidates = [];
  if (target && typeof target.streamUrl === 'string' && target.streamUrl.trim().startsWith('/')) {
    candidates.push(path.join(PUBLIC_DIR, target.streamUrl.trim().replace(/^\/+/, '')));
  }
  if (/^[a-zA-Z0-9_-]+$/.test(chId)) {
    candidates.push(path.join(RADIO_MEDIA_DIR, `${chId}.mp3`));
    candidates.push(path.join(AUDIO_DIR, `${chId}.mp3`));
  }
  candidates.push(path.join(RADIO_MEDIA_DIR, 'track-01.mp3'));
  candidates.push(path.join(AUDIO_DIR, 'sanad-clip-1.mp3'));

  const publicRoot = path.resolve(PUBLIC_DIR);
  for (const filePath of candidates) {
    try {
      const resolved = path.resolve(filePath);
      if (resolved.startsWith(publicRoot + path.sep) && fs.existsSync(resolved) && fs.statSync(resolved).size > 0) {
        return res.sendFile(resolved);
      }
    } catch (_) {}
  }

  // بث احتياطي فعّال قصير إذا لم يُرفع ملف صوتي بعد كي لا يكون المسار صامتاً أو فارغاً
  res.setHeader('Content-Type', 'audio/wav');
  res.setHeader('Cache-Control', 'no-store');
  const sampleRate = 8000;
  const durationSec = 2;
  const numSamples = sampleRate * durationSec;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.min(1, t * 8) * Math.max(0, 1 - (t / durationSec));
    const tone = Math.sin(2 * Math.PI * 440 * t) * 0.25 + Math.sin(2 * Math.PI * 660 * t) * 0.15;
    const sample = Math.max(-1, Math.min(1, tone * env));
    buf.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }
  res.status(200).send(buf);
});

app.post('/api/admin/radio-channels', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  const channels = Array.isArray(req.body?.radioChannels) ? req.body.radioChannels : null;
  if (!channels) {
    return res.status(400).json({ ok: false, error: 'قائمة القنوات مطلوبة.' });
  }
  store.services.radioChannels = channels;
  store.auditLog.unshift({
    action: 'ADMIN_UPDATED_RADIO_CHANNELS',
    count: channels.length,
    at: new Date().toISOString()
  });
  saveStore(store);
  broadcastAll({
    type: 'broadcast',
    maintenance: store.maintenance,
    services: store.services
  });
  res.json({ ok: true, radioChannels: store.services.radioChannels });
});

app.post('/api/admin/services/update', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  if (typeof req.body?.weather === 'string' && req.body.weather.trim()) {
    store.services.weather = req.body.weather.trim();
  }
  if (typeof req.body?.marketNote === 'string' && req.body.marketNote.trim()) {
    store.services.marketNote = req.body.marketNote.trim();
  }
  if (Array.isArray(req.body?.prayerTimes)) {
    store.services.prayerTimes = req.body.prayerTimes;
  }
  if (Array.isArray(req.body?.bourseItems)) {
    store.services.bourseItems = req.body.bourseItems;
  }
  if (req.body?.protocolConfig && typeof req.body.protocolConfig === 'object') {
    store.protocolConfig = Object.assign({}, store.protocolConfig, req.body.protocolConfig);
  }
  store.auditLog.unshift({
    action: 'ADMIN_UPDATED_SERVICES',
    at: new Date().toISOString()
  });
  saveStore(store);
  broadcastAll({
    type: 'broadcast',
    maintenance: store.maintenance,
    services: store.services,
    protocolConfig: store.protocolConfig
  });
  res.json({ ok: true, services: store.services, protocolConfig: store.protocolConfig });
});

app.post('/api/admin/poll/reset', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  const freshPoll = createInitialPoll();
  if (typeof req.body?.questionAr === 'string' && req.body.questionAr.trim()) {
    freshPoll.questionAr = req.body.questionAr.trim();
  }
  store.smartPoll = freshPoll;
  store.auditLog.unshift({
    action: 'ADMIN_RESET_SMART_POLL',
    at: new Date().toISOString()
  });
  saveStore(store);
  broadcastAll({ type: 'poll_update', smartPoll: store.smartPoll });
  res.json({ ok: true, smartPoll: store.smartPoll });
});

app.post('/api/admin/accounting/entry', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  if (store.adminPolicy.accountingAccess === false) {
    return res.status(403).json({ ok: false, error: 'صلاحية الحسابات معطلة حالياً.' });
  }
  const amountUsd = Number(req.body?.amountUsd);
  const description = String(req.body?.description || '').trim();
  if (!Number.isFinite(amountUsd) || amountUsd <= 0 || !description) {
    return res.status(400).json({ ok: false, error: 'يرجى إدخال وصف صحيح ومبلغ أكبر من صفر.' });
  }
  const nowIso = new Date().toISOString();
  recordJournalEntry({
    dateIso: nowIso,
    description,
    debitAccount: req.body?.debitAccount || '1010 - الصندوق / الذمم',
    creditAccount: req.body?.creditAccount || '4010 - إيرادات المنظومة',
    amountUsd,
    category: req.body?.category || 'adjustment',
    refId: req.body?.refId || 'MAN-ENTRY',
    status: 'posted'
  });
  store.auditLog.unshift({
    action: 'ADMIN_ACCOUNTING_ENTRY',
    description,
    amountUsd,
    at: nowIso
  });
  saveStore(store);
  res.json({
    ok: true,
    accounting: computeAccountingSummary(),
    journalEntries: store.journalEntries
  });
});

app.post('/api/admin/overview', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  const activeCards = store.cards.filter((c) => c.status === 'active');
  const onlineCards = activeCards.filter((c) => c.online !== false);
  res.json({
    ok: true,
    adminPasswordBypassed: ADMIN_OPEN_ACCESS,
    stats: {
      totalCards: store.cards.length,
      activeCards: activeCards.length,
      onlineCards: onlineCards.length,
      specialNumbersCount: (store.specialNumbers || []).length,
      wsClients: wss.clients.size,
      totalOrders: store.orders.length,
      totalRecoveries: store.recoveries.length,
      supportTickets: store.supportTickets.length,
      totalGroups: store.groups.length
    },
    accounting: computeAccountingSummary(),
    journalEntries: store.journalEntries || [],
    protocolConfig: store.protocolConfig,
    maintenance: store.maintenance,
    adminPolicy: store.adminPolicy,
    smartPoll: store.smartPoll,
    cards: store.cards,
    specialNumbers: store.specialNumbers,
    orders: store.orders,
    recoveries: store.recoveries,
    supportTickets: store.supportTickets,
    groups: store.groups,
    messages: store.messages.slice(-250),
    dispatches: store.dispatches,
    auditLog: store.auditLog,
    services: store.services
  });
});

app.post('/api/admin/special-numbers/generate', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  if (store.adminPolicy.manageSpecialNumbers === false) {
    return res.status(403).json({ ok: false, error: 'إدارة الأرقام الخاصة معطلة حالياً.' });
  }
  const count = Number(req.body?.count || store.protocolConfig.specialNumberPoolSize || 100);
  const startRange = Number(req.body?.startRange || store.protocolConfig.specialNumberRangeStart || 1);
  const endRange = Number(req.body?.endRange || store.protocolConfig.specialNumberRangeEnd || 200);

  store.specialNumbers = generateSpecialPool(count, startRange, endRange);
  store.protocolConfig.specialNumberPoolSize = store.specialNumbers.length;
  store.protocolConfig.specialNumberRangeStart = startRange;
  store.protocolConfig.specialNumberRangeEnd = endRange;
  store.auditLog.unshift({
    action: 'ADMIN_GENERATED_SPECIAL_NUMBERS',
    count: store.specialNumbers.length,
    range: `${startRange}-${endRange}`,
    at: new Date().toISOString()
  });
  saveStore(store);
  res.json({ ok: true, count: store.specialNumbers.length, specialNumbers: store.specialNumbers });
});

app.post('/api/admin/wipe-system', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  const nowIso = new Date().toISOString();
  const fresh = createInitialStore();
  fresh.auditLog.unshift({
    action: 'ADMIN_WIPED_LEGACY_DATA_CLEAN_START',
    at: nowIso
  });
  store = fresh;
  saveStore(store);
  broadcastAll({
    type: 'system_wiped',
    maintenance: store.maintenance,
    services: store.services,
    protocolConfig: store.protocolConfig,
    smartPoll: store.smartPoll
  });
  res.json({ ok: true, message: 'تم تصفير الحسابات والأرقام والرسائل والطلبات والقيود بالكامل لبداية نظيفة ومنتظمة.' });
});

app.post('/api/admin/central-dispatch', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  const targetNumber = String(req.body?.targetNumber || '').trim();
  const text = String(req.body?.text || '').trim();
  const callKind = String(req.body?.callKind || 'audio');
  const mode = String(req.body?.mode || 'message');
  if (!targetNumber) {
    return res.status(400).json({ ok: false, error: 'أدخل الرقم المستهدف.' });
  }

  const central = store.protocolConfig.adminCentralLine || ADMIN_CENTRAL_LINE;
  const nowIso = new Date().toISOString();

  if (mode === 'call') {
    store.auditLog.unshift({
      action: 'CENTRAL_SWITCHBOARD_CALL',
      cardNumber: central,
      from: central,
      to: targetNumber,
      callKind,
      at: nowIso
    });
    saveStore(store);
    broadcastAll({
      type: 'central_call',
      from: central,
      to: targetNumber,
      callKind,
      at: nowIso,
      notification: {
        title: 'اتصال من سنترال الإدارة -- SANAD PROTOCOL',
        body: `مكالمة (${callKind}) واردة من السنترال إلى ${targetNumber}`,
        ring: true
      }
    });
    return res.json({ ok: true, from: central, to: targetNumber, callKind });
  }

  const msgObj = {
    id: createId('adm'),
    threadId: targetNumber,
    recipientId: targetNumber,
    senderId: central,
    senderName: `السنترال الإداري (${central})`,
    text: text || 'رسالة رسمية صادرة من سنترال الإدارة.',
    formalTranslation: formatFormalTranslation(text || 'Official dispatch from Central Switchboard.', 'en'),
    deliveryReceipt: 'sent_from_central',
    time: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
  };
  store.messages.push(msgObj);
  store.auditLog.unshift({
    action: 'CENTRAL_SWITCHBOARD_MESSAGE',
    cardNumber: central,
    from: central,
    to: targetNumber,
    at: nowIso
  });
  saveStore(store);
  broadcastAll({
    type: 'chat_message',
    message: msgObj,
    notification: {
      title: 'رسالة رسمية من السنترال -- SANAD PROTOCOL',
      body: msgObj.text,
      ring: false
    }
  });
  res.json({ ok: true, message: msgObj });
});

app.post('/api/admin/report', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  if (store.adminPolicy.reports24h === false) {
    return res.status(403).json({ ok: false, error: 'توليد التقارير معطل من سياسة الإدارة.' });
  }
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
  if (store.adminPolicy.issueCards === false) {
    return res.status(403).json({ ok: false, error: 'إصدار البطاقات معطل من سياسة الإدارة.' });
  }
  const nowIso = new Date().toISOString();
  const tierKey = normalizeTier(req.body?.tier);
  const segment = normalizeSegment(req.body?.segment);
  const tierMeta = TIERS[tierKey] || TIERS.POP;
  const countryCode = String(req.body?.countryCode || 'INTL').toUpperCase().trim() || 'INTL';
  const subscriberName = String(req.body?.subscriberName || 'مشترك سند').trim() || 'مشترك سند';
  const customCard = String(req.body?.cardNumber || '').trim();
  const exemptCountries = store.adminPolicy.exemptionsControl === false
    ? []
    : store.protocolConfig.exemptBasicTierCountries;
  const priceUsd = computePriceUsd(countryCode, tierKey, false, exemptCountries);

  if (priceUsd === 0 && store.protocolConfig.freeCodeNumberGenerationEnabled === false && !customCard) {
    return res.status(403).json({
      ok: false,
      error: 'إنتاج الأرقام بكود مجاناً متوقف حالياً بقرار من الإدارة.'
    });
  }

  const cardNumber = customCard && !store.cards.some((c) => String(c.cardNumber) === customCard)
    ? customCard
    : generate88Card(tierKey, store.cards);
  const code = generate4Code();
  const card = {
    cardNumber,
    tier: tierKey,
    segment,
    priorityRank: tierMeta.priorityRank,
    protocolLevelAr: tierMeta.protocolLevelAr,
    countryCode,
    priceUsd,
    code,
    status: 'active',
    online: true,
    subscriberName,
    contact: '',
    deliveryChannel: 'email',
    createdAt: nowIso,
    lastActiveAt: nowIso
  };
  store.cards.push(card);

  recordJournalEntry({
    dateIso: nowIso,
    description: `إصدار إداري للبطاقة ${cardNumber} (${subscriberName}) -- فئة ${tierKey} (${segment})`,
    debitAccount: priceUsd > 0 ? '1010 - الذمم المدينة / العملاء' : '5090 - منح وإعفاءات إدارية',
    creditAccount: priceUsd > 0 ? '4010 - إيرادات الاشتراكات' : '4090 - إيرادات مدعومة / معفاة',
    amountUsd: priceUsd,
    category: priceUsd > 0 ? 'subscription' : 'exempt_free',
    refId: cardNumber,
    status: 'issued_admin'
  });

  store.auditLog.unshift({
    action: 'ADMIN_ISSUE_CARD',
    cardNumber: card.cardNumber,
    code: card.code,
    tier: tierKey,
    segment,
    countryCode,
    priceUsd,
    at: nowIso
  });
  saveStore(store);
  res.json({ ok: true, card });
});

app.post('/api/admin/cards/status', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  const cardNumber = String(req.body?.cardNumber || '').trim();
  const status = ['active', 'suspended', 'revoked'].includes(String(req.body?.status))
    ? String(req.body.status)
    : 'active';
  const card = store.cards.find((c) => String(c.cardNumber) === cardNumber);
  if (!card) return res.status(404).json({ ok: false, error: 'رقم البطاقة غير موجود' });
  card.status = status;
  card.updatedAt = new Date().toISOString();
  store.auditLog.unshift({
    action: 'ADMIN_CARD_STATUS',
    cardNumber,
    status,
    at: new Date().toISOString()
  });
  saveStore(store);
  res.json({ ok: true, card });
});

app.post('/api/admin/cards/delete', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  const cardNumber = String(req.body?.cardNumber || '').trim();
  const idx = store.cards.findIndex((c) => String(c.cardNumber) === cardNumber);
  if (idx === -1) return res.status(404).json({ ok: false, error: 'رقم البطاقة غير موجود' });
  const [removed] = store.cards.splice(idx, 1);
  store.auditLog.unshift({
    action: 'ADMIN_DELETE_CARD',
    cardNumber: removed.cardNumber,
    at: new Date().toISOString()
  });
  saveStore(store);
  res.json({ ok: true, deletedCardNumber: removed.cardNumber });
});

app.post('/api/admin/orders/approve', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  const orderId = String(req.body?.orderId || '');
  const order = store.orders.find((o) => o.orderId === orderId);
  if (!order) return res.status(404).json({ ok: false, error: 'الطلب غير موجود' });
  order.status = 'approved';
  recordJournalEntry({
    dateIso: new Date().toISOString(),
    description: `اعتماد سداد الطلب ${orderId} -- بطاقة ${order.issuedCardNumber}`,
    debitAccount: '1001 - النقدية / التحصيل المعتمد',
    creditAccount: '1010 - الذمم المدينة / اشتراكات العملاء',
    amountUsd: Number(order.priceUsd) || 0,
    category: 'settlement',
    refId: orderId,
    status: 'approved'
  });
  store.auditLog.unshift({
    action: 'ADMIN_APPROVE_ORDER',
    orderId,
    issuedCardNumber: order.issuedCardNumber,
    at: new Date().toISOString()
  });
  saveStore(store);
  res.json({ ok: true, order });
});

app.post('/api/admin/broadcast', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'رمز الإدارة غير صحيح' });
  const nowIso = new Date().toISOString();

  if (store.adminPolicy.broadcast !== false) {
    if (typeof req.body?.weather === 'string' && req.body.weather.trim()) {
      store.services.weather = req.body.weather.trim();
    }
    if (typeof req.body?.marketNote === 'string' && req.body.marketNote.trim()) {
      store.services.marketNote = req.body.marketNote.trim();
    }
    if (Array.isArray(req.body?.radioChannels)) {
      store.services.radioChannels = req.body.radioChannels;
    }
  }

  if (store.adminPolicy.maintenanceControl !== false && req.body?.maintenance && typeof req.body.maintenance === 'object') {
    store.maintenance = Object.assign({}, store.maintenance, req.body.maintenance);
  }

  if (req.body?.adminPolicy && typeof req.body.adminPolicy === 'object') {
    store.adminPolicy = Object.assign({}, store.adminPolicy, req.body.adminPolicy);
  }

  if (req.body?.protocolConfig && typeof req.body.protocolConfig === 'object') {
    const nextCfg = Object.assign({}, req.body.protocolConfig);
    if (store.adminPolicy.exemptionsControl === false) {
      delete nextCfg.exemptBasicTierCountries;
    } else if (Array.isArray(nextCfg.exemptBasicTierCountries)) {
      nextCfg.exemptBasicTierCountries = nextCfg.exemptBasicTierCountries
        .map((c) => String(c).toUpperCase().trim())
        .filter(Boolean);
    }
    store.protocolConfig = Object.assign({}, store.protocolConfig, nextCfg);
  }

  store.dispatches.unshift({
    weather: store.services.weather,
    marketNote: store.services.marketNote,
    maintenance: store.maintenance,
    at: nowIso
  });
  saveStore(store);

  broadcastAll({
    type: 'broadcast',
    maintenance: store.maintenance,
    services: store.services,
    protocolConfig: store.protocolConfig,
    notification: {
      title: 'تحديث مباشر -- SANAD PROTOCOL',
      body: 'تم نشر تحديث جديد للخدمات أو الصلاحيات أو إعدادات المنظومة.',
      ring: false
    }
  });

  res.json({
    ok: true,
    maintenance: store.maintenance,
    services: store.services,
    adminPolicy: store.adminPolicy,
    protocolConfig: store.protocolConfig
  });
});

// معالجة المسارات غير الموجودة والخطأ العام
app.use((req, res) => {
  res.status(404).json({ ok: false, error: 'المسار غير موجود.' });
});

app.use((err, req, res, next) => {
  console.error('[SANAD] Express error:', err && err.message ? err.message : err);
  if (!res.headersSent) {
    res.status(500).json({ ok: false, error: 'حدث خطأ داخلي في الخادم.' });
  }
});

function shutdown(signal) {
  console.log(`[SANAD] Received ${signal}, saving state and shutting down...`);
  clearInterval(wsHeartbeat);
  saveStore(store);
  wss.clients.forEach((client) => {
    try { client.close(1001, 'Server restarting'); } catch (_) {}
  });
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

server.listen(PORT, () => {
  console.log(`SANAD PROTOCOL (${store.protocolConfig.version}) running on port ${PORT} | Open Admin: ${ADMIN_OPEN_ACCESS}`);
});