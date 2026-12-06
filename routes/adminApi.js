'use strict';

const crypto = require('crypto');
const { state, saveState, TIER_CATALOG } = require('../core/store');

const MODULE_VERSION = '19.9.2';

let settingsSecret = '';
try {
  const settings = require('../config/settings');
  if (settings && typeof settings.ADMIN_SECRET === 'string') {
    settingsSecret = settings.ADMIN_SECRET.trim();
  }
} catch (_) {}

const ADMIN_PASSCODE = String(process.env.SANAD_ADMIN_PASSCODE || '1100').trim();
const MAX_CARD_GENERATION_ATTEMPTS = 50;
const OVERVIEW_RECENT_LIMIT = 50;
const AUDIT_LOG_MAX_ITEMS = 200;
const CARD_NUMBER_REGEX = /^88\d{6}$/;
const OTP_INITIAL_TTL_MS = 5 * 60 * 1000;

const FALLBACK_CATALOG = {
  ESS: { code: 'ESS', label: 'القياسية الأساسية', priceUsd: 0 },
  POP: { code: 'POP', label: 'الفئة الأولى (الأساسية)', priceUsd: 1 },
  SLV: { code: 'SLV', label: 'الفضية', priceUsd: 2.5 },
  BET: { code: 'BET', label: 'الفئة الثانية (الأفضل)', priceUsd: 2.5 },
  GLD: { code: 'GLD', label: 'الذهبية', priceUsd: 5 },
  T3: { code: 'T3', label: 'الفئة الثالثة (الأعمال)', priceUsd: 5 },
  DMD: { code: 'DMD', label: 'الماسية والخاصة VIP', priceUsd: 10 },
  VIP: { code: 'VIP', label: 'الفئة الرابعة (السيادية السهلة)', priceUsd: 10 }
};

const COUNTRY_NAMES = {
  YE: 'اليمن',
  SA: 'السعودية',
  AE: 'الإمارات',
  QA: 'قطر',
  KW: 'الكويت',
  BH: 'البحرين',
  OM: 'عُمان',
  EG: 'مصر',
  JO: 'الأردن',
  TR: 'تركيا',
  US: 'الولايات المتحدة',
  GB: 'المملكة المتحدة',
  DE: 'ألمانيا',
  FR: 'فرنسا',
  CN: 'الصين',
  INTL: 'دولي'
};

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function normalizeCardNumber(rawCard) {
  return toAsciiDigits(rawCard).replace(/\D/g, '').trim().slice(0, 8);
}

// --- الأمان والتحقق ---
function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function extractBearerToken(req) {
  const authHeader = String((req && req.headers && req.headers.authorization) || '').trim();
  if (!authHeader) return '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? String(match[1] || '').trim() : '';
}

function matchesAnySecret(candidate) {
  if (!candidate) return false;
  if (safeEqual(candidate, ADMIN_PASSCODE)) return true;
  if (settingsSecret && safeEqual(candidate, settingsSecret)) return true;
  return false;
}

function isAuthorized(req, body) {
  const headerSecret = String((req && req.headers && req.headers['x-admin-secret']) || '').trim();
  const bearerSecret = extractBearerToken(req);
  const bodySecret = body && body.adminSecret ? String(body.adminSecret).trim() : '';
  return (
    matchesAnySecret(headerSecret) ||
    matchesAnySecret(bearerSecret) ||
    matchesAnySecret(bodySecret)
  );
}

function ensureCardsMap() {
  state.cards = state.cards && typeof state.cards === 'object' ? state.cards : {};
  return state.cards;
}

function ensurePaidOrdersList() {
  state.paidOrders = Array.isArray(state.paidOrders) ? state.paidOrders : [];
  return state.paidOrders;
}

function ensureAuditLogList() {
  state.auditLog = Array.isArray(state.auditLog) ? state.auditLog : [];
  return state.auditLog;
}

function recordAudit(action, details = {}) {
  const log = ensureAuditLogList();
  log.unshift({
    id: `AUD-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    version: MODULE_VERSION,
    action: String(action || 'ADMIN_ACTION'),
    at: new Date().toISOString(),
    ...details
  });
  if (log.length > AUDIT_LOG_MAX_ITEMS) {
    log.length = AUDIT_LOG_MAX_ITEMS;
  }
}

// --- توليد الأكواد والفئات والبلدان ---
// الرقم من 8 أرقام يبدأ بـ 88 متبوعاً بـ 6 أرقام
function generateUniqueCardNumber(cardsObj, preferredNumber) {
  const cleanPreferred = normalizeCardNumber(preferredNumber);
  if (cleanPreferred && CARD_NUMBER_REGEX.test(cleanPreferred) && (!cardsObj || !cardsObj[cleanPreferred])) {
    return cleanPreferred;
  }
  for (let i = 0; i < MAX_CARD_GENERATION_ATTEMPTS; i += 1) {
    const suffix = String(crypto.randomInt(100000, 1000000));
    const cardNumber = `88${suffix}`;
    if (!cardsObj || !cardsObj[cardNumber]) {
      return cardNumber;
    }
  }
  return `88${String(Date.now()).slice(-6)}`;
}

// كود التفعيل من 4 أرقام
function generateFourDigitCode() {
  return String(crypto.randomInt(1000, 10000));
}

function getTierInfo(rawTier) {
  const catalog = TIER_CATALOG && typeof TIER_CATALOG === 'object' ? TIER_CATALOG : FALLBACK_CATALOG;
  const code = String(rawTier || 'ESS').trim().toUpperCase();
  const info = catalog[code] || FALLBACK_CATALOG[code];
  if (info) {
    return {
      tier: code,
      label: info.label || FALLBACK_CATALOG.ESS.label,
      priceUsd: typeof info.priceUsd === 'number' ? info.priceUsd : 0
    };
  }
  const fallbackEss = catalog.ESS || FALLBACK_CATALOG.ESS;
  return {
    tier: 'ESS',
    label: fallbackEss.label || FALLBACK_CATALOG.ESS.label,
    priceUsd: typeof fallbackEss.priceUsd === 'number' ? fallbackEss.priceUsd : 0
  };
}

function normalizeCountryInfo(rawCountry, rawCountryName) {
  const countryCode = String(rawCountry || 'YE').trim().toUpperCase().slice(0, 4) || 'YE';
  const countryName =
    (typeof rawCountryName === 'string' && rawCountryName.trim()) ||
    COUNTRY_NAMES[countryCode] ||
    countryCode;
  return { countryCode, countryName };
}

function sanitizeOptionalContact(val) {
  if (val === undefined || val === null) return undefined;
  const cleaned = String(val).trim();
  return cleaned || null;
}

function buildCardRecord(cardsObj, options = {}) {
  const nowMs = Date.now();
  const tierInfo = getTierInfo(options.tier);
  const countryInfo = normalizeCountryInfo(options.countryCode, options.countryName);
  const cardNumber = generateUniqueCardNumber(cardsObj, options.preferredCardNumber);
  const code = generateFourDigitCode();
  const subscriberName =
    typeof options.subscriberName === 'string' ? options.subscriberName.trim() : '';
  const segment = String(options.segment || 'STANDARD').trim().toUpperCase() || 'STANDARD';

  const record = {
    cardNumber,
    code,
    tier: tierInfo.tier,
    tierLabel: tierInfo.label,
    segment,
    countryCode: countryInfo.countryCode,
    countryName: countryInfo.countryName,
    priceUsd: typeof options.priceUsd === 'number' ? options.priceUsd : tierInfo.priceUsd,
    currency: String(options.currency || 'USD').trim().toUpperCase() || 'USD',
    subscriberName,
    status: 'active',
    activated: false,
    permanent: true,
    version: MODULE_VERSION,
    codeIssuedAt: new Date(nowMs).toISOString(),
    codeExpiresAt: nowMs + OTP_INITIAL_TTL_MS,
    codeExtensionsCount: 0,
    createdAt: new Date(nowMs).toISOString()
  };

  const email = sanitizeOptionalContact(options.email);
  const phone = sanitizeOptionalContact(options.phone);
  if (email !== undefined) record.email = email;
  if (phone !== undefined) record.phone = phone;
  if (options.approvedFromOrderId) record.approvedFromOrderId = options.approvedFromOrderId;

  return record;
}

function computeSummaryStats(cardsList, ordersList) {
  const cardStats = { total: cardsList.length, active: 0, suspended: 0, revoked: 0, activated: 0 };
  for (const c of cardsList) {
    if (!c) continue;
    if (c.status === 'active') cardStats.active += 1;
    else if (c.status === 'suspended') cardStats.suspended += 1;
    else if (c.status === 'revoked') cardStats.revoked += 1;
    if (c.activated) cardStats.activated += 1;
  }

  const orderStats = { total: ordersList.length, pendingPayment: 0, approved: 0 };
  for (const o of ordersList) {
    if (!o) continue;
    if (o.status === 'approved') orderStats.approved += 1;
    else orderStats.pendingPayment += 1;
  }

  return { cards: cardStats, orders: orderStats };
}

// --- معالج مسارات الإدارة ---
async function handleAdminApi({ req, pathname, method, body, sendJson }) {
  if (!pathname || !pathname.startsWith('/api/admin/')) return false;

  if (!isAuthorized(req, body)) {
    return sendJson(403, {
      ok: false,
      message: 'غير مصرح بالدخول إلى صلاحيات الإدارة.'
    });
  }

  if (pathname === '/api/admin/cards/issue' && method === 'POST') {
    const cards = ensureCardsMap();
    const card = buildCardRecord(cards, {
      preferredCardNumber: body && (body.cardNumber || body.customCardNumber),
      tier: body && body.tier,
      segment: body && body.segment,
      countryCode: body && (body.countryCode || body.country || body.region),
      countryName: body && body.countryName,
      currency: body && body.currency,
      subscriberName: body && body.subscriberName,
      email: body && body.email,
      phone: body && body.phone
    });

    cards[card.cardNumber] = card;
    recordAudit('CARD_ISSUED', {
      cardNumber: card.cardNumber,
      tier: card.tier,
      segment: card.segment,
      countryCode: card.countryCode,
      subscriberName: card.subscriberName
    });
    saveState();

    return sendJson(200, {
      ok: true,
      card
    });
  }

  if (pathname === '/api/admin/cards/status' && method === 'POST') {
    const cardNumber = normalizeCardNumber(body && body.cardNumber);
    const nextStatus = String((body && body.status) || '').trim().toLowerCase();
    const allowedStatuses = ['active', 'suspended', 'revoked'];

    if (!cardNumber) {
      return sendJson(400, { ok: false, message: 'رقم البطاقة مطلوب.' });
    }
    if (!CARD_NUMBER_REGEX.test(cardNumber)) {
      return sendJson(400, {
        ok: false,
        message: 'رقم البطاقة يجب أن يكون من 8 أرقام ويبدأ بـ 88.'
      });
    }
    if (!allowedStatuses.includes(nextStatus)) {
      return sendJson(400, { ok: false, message: 'حالة البطاقة غير صالحة.' });
    }

    const cards = ensureCardsMap();
    const card = cards[cardNumber];
    if (!card) {
      return sendJson(404, { ok: false, message: 'البطاقة غير موجودة.' });
    }

    card.status = nextStatus;
    if (nextStatus === 'revoked') {
      card.revokedAt = new Date().toISOString();
    } else {
      card.updatedAt = new Date().toISOString();
    }

    if (body && typeof body.subscriberName === 'string') {
      card.subscriberName = body.subscriberName.trim();
    }

    recordAudit('CARD_STATUS_UPDATED', {
      cardNumber: card.cardNumber,
      status: card.status
    });
    saveState();

    return sendJson(200, {
      ok: true,
      card
    });
  }

  if (pathname === '/api/admin/orders/approve' && method === 'POST') {
    const orderId = String((body && body.orderId) || '').trim();
    if (!orderId) {
      return sendJson(400, { ok: false, message: 'معرّف الطلب مطلوب.' });
    }

    const paidOrders = ensurePaidOrdersList();
    const order = paidOrders.find((o) => o && String(o.orderId || '').trim() === orderId);
    if (!order) {
      return sendJson(404, { ok: false, message: 'الطلب غير موجود.' });
    }

    if (order.status === 'approved' && order.issuedCardNumber) {
      const existingCard = ensureCardsMap()[order.issuedCardNumber] || null;
      return sendJson(200, {
        ok: true,
        alreadyApproved: true,
        order,
        card: existingCard
      });
    }

    const cards = ensureCardsMap();
    const card = buildCardRecord(cards, {
      tier: order.tier,
      segment: order.segment,
      priceUsd: order.priceUsd,
      currency: order.currency,
      countryCode: order.countryCode,
      countryName: order.countryName,
      subscriberName: order.subscriberName || '',
      email: order.email || null,
      phone: order.phone || null,
      approvedFromOrderId: order.orderId
    });

    cards[card.cardNumber] = card;
    order.status = 'approved';
    order.issuedCardNumber = card.cardNumber;
    order.issuedCode = card.code;
    order.approvedAt = new Date().toISOString();

    recordAudit('ORDER_APPROVED', {
      orderId: order.orderId,
      cardNumber: card.cardNumber,
      tier: card.tier,
      segment: card.segment,
      countryCode: card.countryCode || 'YE'
    });
    saveState();

    return sendJson(200, {
      ok: true,
      order,
      card
    });
  }

  if (pathname === '/api/admin/broadcast-update' && method === 'POST') {
    state.radio = state.radio && typeof state.radio === 'object' ? state.radio : {};
    state.marketAndWeather =
      state.marketAndWeather && typeof state.marketAndWeather === 'object'
        ? state.marketAndWeather
        : {};

    if (body && typeof body.stationName === 'string' && body.stationName.trim()) {
      state.radio.stationName = body.stationName.trim();
    }
    if (body && typeof body.streamTitle === 'string' && body.streamTitle.trim()) {
      state.radio.streamTitle = body.streamTitle.trim();
    }
    if (body && typeof body.weather === 'string' && body.weather.trim()) {
      state.marketAndWeather.weather = body.weather.trim();
    }
    if (body && typeof body.marketNote === 'string' && body.marketNote.trim()) {
      state.marketAndWeather.marketNote = body.marketNote.trim();
    }
    state.marketAndWeather.updatedAt = new Date().toISOString();

    recordAudit('BROADCAST_UPDATED', {
      stationName: state.radio.stationName || '',
      streamTitle: state.radio.streamTitle || '',
      weatherUpdated: Boolean(body && typeof body.weather === 'string' && body.weather.trim()),
      marketUpdated: Boolean(body && typeof body.marketNote === 'string' && body.marketNote.trim())
    });
    saveState();

    return sendJson(200, {
      ok: true,
      radio: state.radio,
      marketAndWeather: state.marketAndWeather
    });
  }

  if (pathname === '/api/admin/overview' && (method === 'POST' || method === 'GET')) {
    const allCards = Object.values(ensureCardsMap());
    const allOrders = ensurePaidOrdersList();
    const cardsList = allCards.slice(0, OVERVIEW_RECENT_LIMIT);
    const logsList = Array.isArray(state.dispatchLogs)
      ? state.dispatchLogs.slice(0, OVERVIEW_RECENT_LIMIT)
      : [];
    const ordersList = allOrders.slice(0, OVERVIEW_RECENT_LIMIT);
    const auditList = ensureAuditLogList().slice(0, OVERVIEW_RECENT_LIMIT);
    const groupsList = Array.isArray(state.groups)
      ? state.groups.slice(0, OVERVIEW_RECENT_LIMIT)
      : state.groups && typeof state.groups === 'object'
        ? Object.values(state.groups).slice(0, OVERVIEW_RECENT_LIMIT)
        : [];
    const voiceCallsList = Array.isArray(state.voiceCalls)
      ? state.voiceCalls.slice(0, OVERVIEW_RECENT_LIMIT)
      : [];
    const stats = computeSummaryStats(allCards, allOrders);

    return sendJson(200, {
      ok: true,
      version: MODULE_VERSION,
      stats,
      cardsCount: allCards.length,
      cards: cardsList,
      dispatchLogs: logsList,
      paidOrdersCount: allOrders.length,
      paidOrders: ordersList,
      auditLogCount: auditList.length,
      auditLog: auditList,
      groups: groupsList,
      voiceCalls: voiceCallsList,
      protocolConfig: state.protocolConfig || {},
      adminPolicy: state.adminPolicy || {},
      maintenance: state.maintenance || {},
      services: state.services || {}
    });
  }

  return sendJson(404, { ok: false, message: 'مسار الإدارة غير موجود.' });
}

module.exports = { handleAdminApi };