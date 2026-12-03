'use strict';

const crypto = require('crypto');
const { state, saveState, TIER_CATALOG } = require('../core/store');

const ADMIN_PASSCODE = String(process.env.SANAD_ADMIN_PASSCODE || '1100').trim();

const FALLBACK_CATALOG = {
  ESS: { code: 'ESS', label: 'القياسية الأساسية', priceUsd: 0 },
  SLV: { code: 'SLV', label: 'الفضية', priceUsd: 2.5 },
  GLD: { code: 'GLD', label: 'الذهبية', priceUsd: 5 },
  DMD: { code: 'DMD', label: 'الماسية والخاصة VIP', priceUsd: 10 }
};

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

function generateUniqueCardNumber(cardsObj) {
  for (let i = 0; i < 50; i += 1) {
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

async function handleAdminApi({ req, pathname, method, body, sendJson }) {
  if (!pathname || !pathname.startsWith('/api/admin/')) return false;

  if (!isAuthorized(req, body)) {
    return sendJson(403, {
      ok: false,
      message: 'غير مصرح بالدخول إلى صلاحيات الإدارة.'
    });
  }

  if (pathname === '/api/admin/cards/issue' && method === 'POST') {
    state.cards = state.cards && typeof state.cards === 'object' ? state.cards : {};
    const tierInfo = getTierInfo(body && body.tier);
    const cardNumber = generateUniqueCardNumber(state.cards);
    const code = generateFourDigitCode();
    const subscriberName =
      body && typeof body.subscriberName === 'string' ? body.subscriberName.trim() : '';

    state.cards[cardNumber] = {
      cardNumber,
      code,
      tier: tierInfo.tier,
      tierLabel: tierInfo.label,
      priceUsd: tierInfo.priceUsd,
      subscriberName,
      activated: false,
      permanent: true,
      createdAt: new Date().toISOString()
    };

    saveState();
    return sendJson(200, {
      ok: true,
      card: state.cards[cardNumber]
    });
  }

  if (pathname === '/api/admin/orders/approve' && method === 'POST') {
    const orderId = String((body && body.orderId) || '').trim();
    if (!orderId) {
      return sendJson(400, { ok: false, message: 'معرّف الطلب مطلوب.' });
    }

    state.paidOrders = Array.isArray(state.paidOrders) ? state.paidOrders : [];
    const order = state.paidOrders.find((o) => o && String(o.orderId || '').trim() === orderId);

    if (!order) {
      return sendJson(404, { ok: false, message: 'الطلب غير موجود.' });
    }

    state.cards = state.cards && typeof state.cards === 'object' ? state.cards : {};
    const tierInfo = getTierInfo(order.tier);
    const cardNumber = generateUniqueCardNumber(state.cards);
    const code = generateFourDigitCode();

    state.cards[cardNumber] = {
      cardNumber,
      code,
      tier: tierInfo.tier,
      tierLabel: tierInfo.label,
      priceUsd: typeof order.priceUsd === 'number' ? order.priceUsd : tierInfo.priceUsd,
      subscriberName: order.subscriberName || '',
      email: order.email || null,
      phone: order.phone || null,
      approvedFromOrderId: order.orderId,
      activated: false,
      permanent: true,
      createdAt: new Date().toISOString()
    };

    order.status = 'approved';
    order.issuedCardNumber = cardNumber;
    order.issuedCode = code;
    order.approvedAt = new Date().toISOString();

    saveState();
    return sendJson(200, {
      ok: true,
      order,
      card: state.cards[cardNumber]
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
    const logsList = Array.isArray(state.dispatchLogs) ? state.dispatchLogs.slice(0, 50) : [];
    const ordersList = Array.isArray(state.paidOrders) ? state.paidOrders.slice(0, 50) : [];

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
