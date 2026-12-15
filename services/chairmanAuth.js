'use strict';

const crypto = require('crypto');

const CHAIRMAN_CARD_NUMBER = '88888888';
const CHAIRMAN_ROLE = 'CHAIRMAN';
const FAILED_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const CLOCK_SKEW_TOLERANCE_MS = 60 * 1000;

const failedAttemptsMap = new Map();

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function getSigningSecret() {
  return (
    process.env.CHAIRMAN_SESSION_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.ADMIN_SECRET ||
    crypto.createHash('sha256').update(`SANAD-CHAIRMAN-${CHAIRMAN_CARD_NUMBER}`).digest('hex')
  );
}

function getExpectedChairmanKey() {
  return String(
    process.env.CHAIRMAN_ACCESS_KEY ||
      process.env.CHAIRMAN_MASTER_KEY ||
      process.env.ADMIN_SECRET ||
      ''
  ).trim();
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getClientIp(req) {
  const fwd = req && req.headers ? req.headers['x-forwarded-for'] : '';
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return (req && req.socket && req.socket.remoteAddress) || 'unknown';
}

function pruneExpiredAttempts(now = Date.now()) {
  for (const [ip, entry] of failedAttemptsMap.entries()) {
    if (!entry || now - entry.firstAt > FAILED_WINDOW_MS) {
      failedAttemptsMap.delete(ip);
    }
  }
}

const cleanupTimer = setInterval(() => pruneExpiredAttempts(), FAILED_WINDOW_MS);
if (typeof cleanupTimer.unref === 'function') {
  cleanupTimer.unref();
}

function isRateLimited(ip) {
  const now = Date.now();
  const entry = failedAttemptsMap.get(ip);
  if (!entry) return false;
  if (now - entry.firstAt > FAILED_WINDOW_MS) {
    failedAttemptsMap.delete(ip);
    return false;
  }
  return entry.count >= MAX_FAILED_ATTEMPTS;
}

function recordFailedAttempt(ip) {
  const now = Date.now();
  const current = failedAttemptsMap.get(ip);
  if (!current || now - current.firstAt > FAILED_WINDOW_MS) {
    failedAttemptsMap.set(ip, { count: 1, firstAt: now });
  } else {
    current.count += 1;
  }
}

function clearFailedAttempts(ip) {
  failedAttemptsMap.delete(ip);
}

function signChairmanToken(payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

function verifyChairmanToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(body)
    .digest('base64url');

  if (!timingSafeEqualStr(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    if (parsed.cardNumber !== CHAIRMAN_CARD_NUMBER || parsed.role !== CHAIRMAN_ROLE) {
      return null;
    }
    if (parsed.iat !== undefined) {
      const iatNum = Number(parsed.iat);
      if (!Number.isFinite(iatNum) || iatNum <= 0 || iatNum > Date.now() + CLOCK_SKEW_TOLERANCE_MS) {
        return null;
      }
    }
    return parsed;
  } catch (_) {
    return null;
  }
}

function authenticateChairman({ req, cardNumber, accessKey, activationCode } = {}) {
  const cleanCard = toAsciiDigits(cardNumber).replace(/\D/g, '');
  if (cleanCard !== CHAIRMAN_CARD_NUMBER) {
    return { ok: false, status: 400, message: 'الرقم المخصص لرئيس مجلس الإدارة هو 88888888.' };
  }

  const ip = getClientIp(req);
  if (isRateLimited(ip)) {
    return {
      ok: false,
      status: 429,
      message: 'تم تجاوز الحد المسموح من المحاولات؛ يُرجى المحاولة لاحقاً.'
    };
  }

  const expectedKey = getExpectedChairmanKey();
  const rawProvided = String(accessKey || activationCode || '').trim();
  const providedKey = /^\d{4}$/.test(toAsciiDigits(rawProvided).replace(/\D/g, '')) && !rawProvided.includes(' ')
    ? toAsciiDigits(rawProvided).trim()
    : rawProvided;

  if (!expectedKey) {
    return {
      ok: false,
      status: 503,
      message: 'مفتاح اعتماد رئيس مجلس الإدارة غير مضبوط في بيئة السيرفر.'
    };
  }

  if (!timingSafeEqualStr(providedKey, expectedKey)) {
    recordFailedAttempt(ip);
    return {
      ok: false,
      status: 403,
      message: 'بيانات اعتماد رئيس مجلس الإدارة غير صحيحة.'
    };
  }

  clearFailedAttempts(ip);

  const nowIso = new Date().toISOString();
  const identity = {
    cardNumber: CHAIRMAN_CARD_NUMBER,
    role: CHAIRMAN_ROLE,
    title: 'رئيس مجلس الإدارة',
    displayName: 'رئيس مجلس الإدارة • 88888888',
    tier: 'DMD',
    tierLabel: 'القيادة العليا ورئيس مجلس الإدارة (DMD)',
    permissions: ['ALL', 'CARDS_MANAGE', 'BROADCAST_MANAGE', 'USERS_VIEW', 'SYSTEM_AUDIT'],
    activated: true,
    permanent: true,
    hideOnboarding: true,
    authenticatedAt: nowIso
  };

  const sessionToken = signChairmanToken({
    cardNumber: CHAIRMAN_CARD_NUMBER,
    role: CHAIRMAN_ROLE,
    iat: Date.now()
  });

  return {
    ok: true,
    status: 200,
    sessionToken,
    identity
  };
}

module.exports = {
  CHAIRMAN_CARD_NUMBER,
  CHAIRMAN_ROLE,
  authenticateChairman,
  verifyChairmanToken
};
