const { ADMIN_SECRET } = require('../config/settings');
const { state, saveState } = require('../core/store');

function isAuthorized(req, body) {
  const headerSecret = String(req.headers['x-admin-secret'] || '').trim();
  const bodySecret = body && body.adminSecret ? String(body.adminSecret).trim() : '';
  return headerSecret === ADMIN_SECRET || bodySecret === ADMIN_SECRET;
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
    return sendJson(200, { ok: true, card: state.cards[cardNumber] });
  }

  if (pathname === '/api/admin/broadcast-update' && method === 'POST') {
    if (body.streamTitle) state.radio.streamTitle = String(body.streamTitle).trim();
    if (body.weather) state.marketAndWeather.weather = String(body.weather).trim();
    if (body.marketNote) state.marketAndWeather.marketNote = String(body.marketNote).trim();
    state.marketAndWeather.updatedAt = new Date().toISOString();
    saveState();
    return sendJson(200, {
      ok: true,
      radio: state.radio,
      marketAndWeather: state.marketAndWeather
    });
  }

  if (pathname === '/api/admin/overview' && method === 'POST') {
    return sendJson(200, {
      ok: true,
      cardsCount: Object.keys(state.cards).length,
      cards: Object.values(state.cards),
      dispatchLogs: state.dispatchLogs.slice(0, 50)
    });
  }

  return sendJson(404, { ok: false, message: 'مسار الإدارة غير موجود.' });
}

module.exports = { handleAdminApi };
