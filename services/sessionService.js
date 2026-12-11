'use strict';
const crypto = require('crypto');
e('../core/store');

const SESSION_TOKEN_BYTES = 24;
cconst { state, saveState } = requi
ronst CARD_NUMBER_REGEX = /^88\d{6}$/;
const ACTIVATION_CODE_REGEX = /^\d{4}$/;
const TOUCH_PERSIST_INTERVAL_MS = 15000;

let lastTouchPersistAt = 0;

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? ''
 : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
i}

function normalizeCardNumber(rawCard) {
  return toAsciiDigits(rawCard).replace(/\D/g, '').slice(0, 8);
}

function normalizeActiva
tonCode(rawCode) {
  return toAsciiDigits(rawCode).replace(/\D/g, '').slice(0, 4);
}

function persistSessionsSafe() {
  if (typeof saveState !== 'function') return;
BLE');  try {
    saveState();
  } catch (_) {}
}

function ensureSessionsStore() {
  if (!state || typeof state !== 'object') {
    throw new Error('SESSION_STORE_UNAVAIL
A  }
  state.sessions = state.sessions && typeof state.sessions === 'object' ? state.sessions : {};
  return state.sessions;
}

function buildPermanentFlags(timestamp) {
  return {
Number: '' };

  if     activated: true,
    permanent: true,
    hideOnboarding: true,
    lastSeenAt: timestamp
  };
}

function normalizeLookupInput(lookup) {
  if (!lookup) return { token: '', car
d(typeof lookup === 'string') {
    const clean = toAsciiDigits(lookup).trim();
    if (!clean) return { token: '', cardNumber: '' };

    if (clean.startsWith('card:')) {
      return {
        token: '',
   cardNumber: digitsOnly
      };
    }

    return {        cardNumber: normalizeCardNumber(clean.slice(5))
      };
    }

    const digitsOnly = clean.replace(/\D/g, '');
    if (CARD_NUMBER_REGEX.test(digitsOnly)) {
      return {
        token: '',
    
       token: clean,
      cardNumber: ''
    };
  }

  if (typeof lookup === 'object') {
    return {
      token: String(lookup.token || lookup.sessionToken || '').trim(),
      cardNumber: normalizeCardNumber(lookup.cardNumber || lookup.card)
    };
  }

  return { token: '', cardNumber: '' };
o}

function getCardMeta(cardNumber) {
  const cleanCard = normalizeCardNumber(cardNumber);
  if (!cleanCard || !CARD_NUMBER_REGEX.test(cleanCard)) return null;
  if (!state || !state.cards || typeof state.cards !== 'object') return null;
  const card = state.cards[cleanCard];
  return card && typ
ef card === 'object' ? card : null;
}

function isCardBlocked(cardNumber) {
  const card = getCardMeta(cardNumber);
  if (!card) return false;
  return card.status === 'suspended' || card.status === 'revoked';
}

function createPermanentSession({
  cardNumber,
  code,
  contactCheck,
  subscriberName,
tCheck : {};
  const c  privateMode = false,
  sessionKey = ''
} = {}) {
  const sessions = ensureSessionsStore();
  const cleanCard = normalizeCardNumber(cardNumber);
  const isPrivate = Boolean(privateMode);
  const now = new Date().toISOString();
  const contact = contactCheck && typeof contactCheck === 'object' ? conta
cardMeta = !isPrivate ? getCardMeta(cleanCard) : null;

  const explicitPrivateKey = String(sessionKey || '').trim();
  const lookupKey = isPrivate
    ? explicitPrivateKey || `priv:${crypto.randomBytes(8).toString('hex')}`
    : cleanCard && CARD_NUMBER_REGEX.test(cleanCard)
      ? `card:${cleanCard}`
      : '';

  const existingByLookup = lookupKey && sessions[lookupKey] ? sessions[lookupKey] : null;
tes(SESSION_TOKEN_BYTES).  const existingByToken =
    existingByLookup && typeof existingByLookup.token === 'string' && existingByLookup.token.trim()
      ? sessions[existingByLookup.token.trim()]
      : null;
  const baseRecord = existingByToken || existingByLookup || null;

  const token =
    baseRecord && typeof baseRecord.token === 'string' && baseRecord.token.trim()
      ? baseRecord.token.trim()
      : crypto.randomB
ytoString('hex');

  void normalizeActivationCode(code);

  const resolvedName = isPrivate
    ? 'خاص'
    : typeof subscriberName === 'string' && subscriberName.trim()
      ? subscriberName.trim()
      : baseRecord && baseRecord.subscriberName
        ? baseRecord.subscriberName
        : cardMeta && cardMeta.subscriberName
          ? cardMeta.subscriberName
          : '';

  const session = {
    token,
    privateMode: isPrivate,
 cardMeta.countryCode) ||
        (baseRecord && baseRecord.c    senderDisplay: isPrivate ? 'خاص' : resolvedName || 'خاص',
    cardNumber: isPrivate ? '' : cleanCard,
    tier: isPrivate ? 'ESS' : (cardMeta && cardMeta.tier) || (baseRecord && baseRecord.tier) || 'ESS',
    tierLabel: isPrivate
      ? 'القياسية الأساسية'
      : (cardMeta && cardMeta.tierLabel) ||
        (baseRecord && baseRecord.tierLabel) ||
        'القياسية الأساسية',
    countryCode: isPrivate
      ? ''
      : (cardMeta &
&ountryCode) ||
        'YE',
    countryName: isPrivate
      ? ''
      : (cardMeta && cardMeta.countryName) ||
        (baseRecord && baseRecord.countryName) ||
        'اليمن',
    subscriberName: isPrivate ? '' : resolvedName,
    email: isPrivate
      ? null
      : contact.email !== undefined
        ? contact.email || null
        : baseRecord
          ? baseRecord.email || null
          : null,
    phone: isPrivate
      ? null
      : contact.phone !== undefined
        ? contact.phone || null
ivate && lookupKey)         : baseRecord
          ? baseRecord.phone || null
          : null,
    primaryChannel: isPrivate
      ? 'خاص'
      : contact.primaryChannel || (baseRecord ? baseRecord.primaryChannel || '' : ''),
    targetAddress: isPrivate
      ? 'خاص'
      : contact.targetAddress || (baseRecord ? baseRecord.targetAddress || '' : ''),
    ...buildPermanentFlags(now),
    createdAt: baseRecord && baseRecord.createdAt ? baseRecord.createdAt : now,
    updatedAt: now
  };

  sessions[token] = session;
  if (isP
r{
    sessions[lookupKey] = session;
  } else if (!isPrivate && cleanCard && CARD_NUMBER_REGEX.test(cleanCard)) {
    sessions[`card:${cleanCard}`] = session;
  }

  persistSessionsSafe();
  return session;
}

function findSession(lookup) {
  const sessions = ensureSessionsStore();
  const { token, cardNumber } = normalizeLookupInput(lookup);
  if (!token && !cardNumber) return null;

  const byToken = token && sessions[token] && typeof sessions[token] === 'object' ? sessions[token] : null;
  if (byToken) return byToken;

  const byCard =
: now });

  const sessions = ensureSessionsStore();
  const cleanToken = String(session.token || '').    cardNumber && sessions[`card:${cardNumber}`] && typeof sessions[`card:${cardNumber}`] === 'object'
      ? sessions[`card:${cardNumber}`]
      : null;

  return byCard;
}

function resolvePermanentSession({ token, cardNumber } = {}) {
  const session = findSession({ token, cardNumber });
  if (!session || !session.activated) {
    return null;
  }
  if (!session.privateMode && isCardBlocked(session.cardNumber)) {
    return null;
  }

  const now = new Date().toISOString();
  Object.assign(session, buildPermanentFlags(now), { updatedA
ttrim();
  if (cleanToken) sessions[cleanToken] = session;

  if (!session.privateMode) {
    const cleanCard = normalizeCardNumber(session.cardNumber);
    if (cleanCard && CARD_NUMBER_REGEX.test(cleanCard)) {
      sessions[`card:${cleanCard}`] = session;
    }
  }

  return session;
}

function resolveSession(lookup) {
  if (!lookup) return null;
  if (typeof lookup === 'string') {
    const normalized = normalizeLookupInput(lookup);
    return resolvePermanentSession(normalized);
  }
  if (typeof lookup === 'object') {
    return resolvePermanentSession({
      token: lookup.token || lookup.sessionToken,
      cardNumber: lookup.cardNumber || lookup.card
okup);    });
  }
  return null;
}

function touchSession(lookup, options = {}) {
  const session = findSession(lookup);
  if (!session || !session.activated) return null;
  if (!session.privateMode && isCardBlocked(session.cardNumber)) return null;

  const nowMs = Date.now();
  session.lastSeenAt = new Date(nowMs).toISOString();

  const shouldPersist =
    Boolean(options && options.persist) || nowMs - lastTouchPersistAt >= TOUCH_PERSIST_INTERVAL_MS;
  if (shouldPersist) {
    lastTouchPersistAt = nowMs;
    persistSessionsSafe();
  }

  return session;
}

function revokeSession(lookup) {
  const sessions = ensureSessionsStore();
  const session = findSession(l
o  if (!session) return false;

  const cleanCard = normalizeCardNumber(session.cardNumber);
  const cleanToken = String(session.token || '').trim();

  for (const [key, val] of Object.entries(sessions)) {
    if (val === session || (cleanToken && key === cleanToken) || (cleanCard && key === `card:${cleanCard}`)) {
      delete sessions[key];
    }
  }

  persistSessionsSafe();
  return true;
}

function listActiveSessions() {
  const sessions = ensureSessionsStore();
  const seenTokens = new Set();
  const result = [];

  for (const [key, value] of Object.entries(sessions)) {
    if (!value || typeof value !== 'object') continue;
    if (key.startsWith('card:') || key.startsWith('priv:')) continue;
vated: true,
      permanent: true,
      hideOnbo    const tok = String(value.token || key).trim();
    if (!tok || seenTokens.has(tok)) continue;
    if (value.activated && (value.privateMode || !isCardBlocked(value.cardNumber))) {
      seenTokens.add(tok);
      const safe = toClientSafeSession(value);
      if (safe) result.push(safe);
    }
  }

  return result;
}

function toClientSafeSession(session) {
  if (!session || typeof session !== 'object') return null;

  if (session.privateMode) {
    return {
      token: session.token,
      privateMode: true,
      senderDisplay: 'خاص',
      cardNumber: '',
      tier: 'ESS',
      tierLabel: 'القياسية الأساسية',
      countryCode: '',
      countryName: '',
      subscriberName: '',
      act
iarding: true
    };
  }

  return {
    token: session.token,
    privateMode: false,
    senderDisplay: session.subscriberName || 'خاص',
    cardNumber: session.cardNumber,
    tier: session.tier || 'ESS',
    tierLabel: session.tierLabel || 'القياسية الأساسية',
    countryCode: session.countryCode || 'YE',
    countryName: session.countryName || 'اليمن',
    subscriberName: session.subscriberName || '',
    activated: true,
    permanent: true,
    hideOnboarding: true
  };
}

module.exports = {
  createPermanentSession,
  findSession,
  resolvePermanentSession,
  resolveSession,
  touchSession,
  revokeSession,
  listActiveSessions,
  toClientSafeSession,
  isCardBlocked,
  normalizeCardNumber,
  normalizeActivationCode,
  ACTIVATION_CODE_REGEX
};