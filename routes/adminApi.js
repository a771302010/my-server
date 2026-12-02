const crypto = require('crypto');
const { ADMIN_SECRET } = require('../config/settings');
const { state, saveState, TIER_CATALOG } = require('../core/store');

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function isAuthorized(req, body) {
  const headerSecret = String(req.headers['x-admin-secret'] || '').trim();
  const bodySecret = body && body.adminSecret ? String(body.adminSecret).trim() : '';
  return safeEqual(headerSecret, ADMIN_SECRET) || safeEqual(bodySecret, ADMIN_SECRET);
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

function normalizeTier(rawTier) {
  const t = String(rawTier || 'ESS').trim().toUpperCase();
  return TIER_CATALOG[t] ? t : 'ESS';
}

async function handleAdminApi({ req, pathname, method, body, sendJson }) {
  if (!pathname.startsWith('/api/admin/')) return false;

  if (!isAuthorized(req, body)) {
    return sendJson(403, {
      ok: false,
      message: 'غير مصرح بالدخول إلى صلاحيات الإدارة.'
    });
  }

  if (pathname === '/api/admin/cards/issue' && method === 'POST') {
    state.cards = state.cards && typeof state.cards === 'object' ? state.cards : {};
    const tier = normalizeTier(body && body.tier);
    const tierInfo = TIER_CATALOG[tier];
    const cardNumber = generateUniqueCardNumber(state.cards);
    const code = generateFourDigitCode();

    state.cards[cardNumber] = {
      cardNumber,
      code,
      tier,
      tierLabel: tierInfo.label,
      priceUsd: tierInfo.priceUsd,
      subscriberName: body && body.subscriberName ? String(body.subscriberName).trim() : '',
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

    return sendJson(200, {
      ok: true,
      cardsCount: cardsList.length,
      cards: cardsList,
      dispatchLogs: logsList,
      paidOrdersCount: Array.isArray(state.paidOrders) ? state.paidOrders.length : 0
    });
  }

  return sendJson(404, { ok: false, message: 'مسار الإدارة غير موجود.' });
}

module.exports = { handleAdminApi };
