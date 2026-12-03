'use strict';

const crypto = require('crypto');
const { state, saveState, TIER_CATALOG } = require('../core/store');

const ADMIN_PASSCODE = String(process.env.SANAD_ADMIN_PASSCODE || '1100').trim();
const MAX_CARD_GENERATION_ATTEMPTS = 50;
const OVERVIEW_RECENT_LIMIT = 50;

const FALLBACK_CATALOG = {
  ESS: { code: 'ESS', label: 'القياسية الأساسية', priceUsd: 0 },
  SLV: { code: 'SLV', label: 'الفضية', priceUsd: 2.5 },
  GLD: { code: 'GLD', label: 'الذهبية', priceUsd: 5 },
  DMD: { code: 'DMD', label: 'الماسية والخاصة VIP', priceUsd: 10 }
};

// --- الأمان والتحقق ---
function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function isAuthorized(req, body) {
  const headerSecret = String((req && req.headers && req.headers['x-admin-secret']) || '').trim();
  const bodySecret = body && body.adminSecret ? String(body.adminSecret).trim() : '';
  return safeEqual(headerSecret, ADMIN_PASSCODE) || safeEqual(bodySecret, ADMIN_PASSCODE);
}

function ensureCardsMap() {
  state.cards = state.cards && typeof state.cards === 'object' ? state.cards : {};
  return state.cards;
}

function ensurePaidOrdersList() {
  state.paidOrders = Array.isArray(state.paidOrders) ? state.paidOrders : [];
  return state.paidOrders;
}

// --- توليد الأكواد والفئات ---
function generateUniqueCardNumber(cardsObj) {
  for (let i = 0; i < MAX_CARD_GENERATION_ATTEMPTS; i += 1) {
    const suffix = String(crypto.randomInt(100000, 1000000));
    const cardNumber = `88${suffix}`;
    if (!cardsObj || !cardsObj[cardNumber]) {
      return cardNumber;
    }
  }
  return `88${String(Date.now()).slice(-6)}`;
}

function generateFourDigitCode() {
  return String(crypto.randomInt(1000, 10000));
}

function getTierInfo(rawTier) {
  const catalog = TIER_CATALOG && typeof TIER_CATALOG === 'object' ? TIER_CATALOG : FALLBACK_CATALOG;
  const code = String(rawTier || 'ESS').trim().toUpperCase();
  const tier = catalog[code] ? code : 'ESS';
  const info = catalog[tier] || FALLBACK_CATALOG[tier] || FALLBACK_CATALOG.ESS;
  return {
    tier,
    label: info.label || FALLBACK_CATALOG.ESS.label,
    priceUsd: typeof info.priceUsd === 'number' ? info.priceUsd : 0
  };
}

function buildCardRecord(cardsObj, options = {}) {
  const tierInfo = getTierInfo(options.tier);
  const cardNumber = generateUniqueCardNumber(cardsObj);
  const code = generateFourDigitCode();
  const subscriberName =
    typeof options.subscriberName === 'string' ? options.subscriberName.trim() : '';

  const record = {
    cardNumber,
    code,
    tier: tierInfo.tier,
    tierLabel: tierInfo.label,
    priceUsd: typeof options.priceUsd === 'number' ? options.priceUsd : tierInfo.priceUsd,
    subscriberName,
    activated: false,
    permanent: true,
    createdAt: new Date().toISOString()
  };

  if (options.email !== undefined) record.email = options.email || null;
  if (options.phone !== undefined) record.phone = options.phone || null;
  if (options.approvedFromOrderId) record.approvedFromOrderId = options.approvedFromOrderId;

  return record;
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
      tier: body && body.tier,
      subscriberName: body && body.subscriberName
    });

    cards[card.cardNumber] = card;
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

    const cards = ensureCardsMap();
    const card = buildCardRecord(cards, {
      tier: order.tier,
      priceUsd: order.priceUsd,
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

    saveState();

    return sendJson(200, {
      ok: true,
      radio: state.radio,
      marketAndWeather: state.marketAndWeather
    });
  }

  if (pathname === '/api/admin/overview' && (method === 'POST' || method === 'GET')) {
    const cardsList = Object.values(state.cards || {});
    const logsList = Array.isArray(state.dispatchLogs)
      ? state.dispatchLogs.slice(0, OVERVIEW_RECENT_LIMIT)
      : [];
    const ordersList = Array.isArray(state.paidOrders)
      ? state.paidOrders.slice(0, OVERVIEW_RECENT_LIMIT)
      : [];

    return sendJson(200, {
      ok: true,
      cardsCount: cardsList.length,
      cards: cardsList,
      dispatchLogs: logsList,
      paidOrdersCount: ordersList.length,
      paidOrders: ordersList
    });
  }

  return sendJson(404, { ok: false, message: 'مسار الإدارة غير موجود.' });
}

module.exports = { handleAdminApi };
