/**
 * Safe session lookup helper for Sanad Server.
 * Prevents `TypeError: findSession is not a function` across session/workspace routes.
 */
function createSafeFindSession(sessionsSource) {
  if (typeof sessionsSource === 'function') {
    return sessionsSource;
  }

  return function findSession(query = {}) {
    if (!sessionsSource) return null;

    const token = typeof query === 'string' ? query : (query.token || '').trim();
    const cardNumber = typeof query === 'object' && query !== null ? (query.cardNumber || '').trim() : '';
    const deviceId = typeof query === 'object' && query !== null ? (query.deviceId || '').trim() : '';

    const list =
      sessionsSource instanceof Map
        ? Array.from(sessionsSource.values())
        : Array.isArray(sessionsSource)
          ? sessionsSource
          : typeof sessionsSource === 'object'
            ? Object.values(sessionsSource)
            : [];

    if (!list.length) return null;

    if (token) {
      const byToken = list.find((s) => s && (s.token === token || s.sessionToken === token));
      if (byToken) return byToken;
    }
    if (cardNumber) {
      const byCard = list.find((s) => s && (s.cardNumber === cardNumber || s.card === cardNumber));
      if (byCard) return byCard;
    }
    if (deviceId) {
      const byDevice = list.find((s) => s && s.deviceId === deviceId);
      if (byDevice) return byDevice;
    }
    return null;
  };
}

module.exports = { createSafeFindSession };
