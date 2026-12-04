'use strict';

const crypto = require('crypto');
const { state, saveState } = require('../core/store');

const SESSION_TOKEN_BYTES = 24;
const CARD_NUMBER_REGEX = /^88\d{6}$/;
const ACTIVATION_CODE_REGEX = /^\d{4}$/;
const TOUCH_PERSIST_INTERVAL_MS = 15000;

let lastTouchPersistAt = 0;

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function normalizeCardNumber(rawCard) {
  return toAsciiDigits(rawCard).replace(/\D/g, '').slice(0, 8);
}

function normalizeActivationCode(rawCode) {
  return toAsciiDigits(rawCode).replace(/\D/g, '').slice(0, 4);
}

function ensureSessionsStore() {
  if (!state || typeof state !== 'object') {
    throw new Error('SESSION_STORE_UNAVAILABLE');
  }
  state.sessions = state.sessions && typeof state.sessions === 'object' ? state.sessions : {};
  return state.sessions;
}

function buildPermanentFlags(timestamp) {
  return {
    activated: true,
    permanent: true,
    hideOnboarding: true,
    lastSeenAt: timestamp
  };
}

function normalizeLookupInput(lookup) {
  if (!lookup) return { token: '', cardNumber: '' };

  if (typeof lookup === 'string') {
    const clean = toAsciiDigits(lookup).trim();
    if (!clean) return { token: '', cardNumber: '' };

    if (clean.startsWith('card:')) {
      return {
        token: '',
        cardNumber: normalizeCardNumber(clean.slice(5))
      };
    }

    const digitsOnly = clean.replace(/\D/g, '');
    if (CARD_NUMBER_REGEX.test(digitsOnly)) {
      return {
        token: '',
        cardNumber: digitsOnly
      };
    }

    return {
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
}

function getCardMeta(cardNumber) {
  const cleanCard = normalizeCardNumber(cardNumber);
  if (!cleanCard || !CARD_NUMBER_REGEX.test(cleanCard)) return null;
  if (!state || !state.cards || typeof state.cards !== 'object') return null;
  const card = state.cards[cleanCard];
  return card && typeof card === 'object' ? card : null;
}

function isCardBlocked(cardNumber) {
  const card = getCardMeta(cardNumber);
  if (!card) return false;
  return card.status === 'suspended' || card.status === 'revoked';
}

function createPermanentSession({ cardNumber, code, contactCheck, subscriberName }) {
  const sessions = ensureSessionsStore();
  const cleanCard = normalizeCardNumber(cardNumber);
  const cleanCode = normalizeActivationCode(code);
  const now = new Date().toISOString();
  const contact = contactCheck && typeof contactCheck === 'object' ? contactCheck : {};
  const cardMeta = getCardMeta(cleanCard);

  const existingByCard =
    cleanCard && CARD_NUMBER_REGEX.test(cleanCard) ? sessions[`card:${cleanCard}`] : null;
  const existingByToken =
    existingByCard && typeof existingByCard.token === 'string' && existingByCard.token.trim()
      ? sessions[existingByCard.token.trim()]
      : null;
  const baseRecord = existingByToken || existingByCard || null;

  const token =
    baseRecord && typeof baseRecord.token === 'string' && baseRecord.token.trim()
      ? baseRecord.token.trim()
      : crypto.randomBytes(SESSION_TOKEN_BYTES).toString('hex');

  const resolvedCode = ACTIVATION_CODE_REGEX.test(cleanCode)
    ? cleanCode
    : baseRecord && ACTIVATION_CODE_REGEX.test(String(baseRecord.code || ''))
      ? String(baseRecord.code)
      : '';

  const resolvedName =
    typeof subscriberName === 'string' && subscriberName.trim()
      ? subscriberName.trim()
      : baseRecord && baseRecord.subscriberName
        ? baseRecord.subscriberName
        : cardMeta && cardMeta.subscriberName
          ? cardMeta.subscriberName
          : '';

  const session = {
    ...(baseRecord && typeof baseRecord === 'object' ? baseRecord : {}),
    token,
    cardNumber: cleanCard,
    code: resolvedCode,
    tier: (cardMeta && cardMeta.tier) || (baseRecord && baseRecord.tier) || 'ESS',
    tierLabel:
      (cardMeta && cardMeta.tierLabel) ||
      (baseRecord && baseRecord.tierLabel) ||
      'القياسية الأساسية',
    countryCode:
      (cardMeta && cardMeta.countryCode) ||
      (baseRecord && baseRecord.countryCode) ||
      'YE',
    countryName:
      (cardMeta && cardMeta.countryName) ||
      (baseRecord && baseRecord.countryName) ||
      'اليمن',
    subscriberName: resolvedName,
    email:
      contact.email !== undefined
        ? contact.email || null
        : baseRecord
          ? baseRecord.email || null
          : null,
    phone:
      contact.phone !== undefined
        ? contact.phone || null
        : baseRecord
          ? baseRecord.phone || null
          : null,
    primaryChannel:
      contact.primaryChannel || (baseRecord ? baseRecord.primaryChannel || '' : ''),
    targetAddress:
      contact.targetAddress || (baseRecord ? baseRecord.targetAddress || '' : ''),
    ...buildPermanentFlags(now),
    createdAt: baseRecord && baseRecord.createdAt ? baseRecord.createdAt : now,
    updatedAt: now
  };

  sessions[token] = session;
  if (cleanCard && CARD_NUMBER_REGEX.test(cleanCard)) {
    sessions[`card:${cleanCard}`] = session;
  }

  saveState();
  return session;
}

function findSession(lookup) {
  const sessions = ensureSessionsStore();
  const { token, cardNumber } = normalizeLookupInput(lookup);
  if (!token && !cardNumber) return null;

  const byToken = token && sessions[token] && typeof sessions[token] === 'object' ? sessions[token] : null;
  if (byToken) return byToken;

  const byCard =
    cardNumber && sessions[`card:${cardNumber}`] && typeof sessions[`card:${cardNumber}`] === 'object'
      ? sessions[`card:${cardNumber}`]
      : null;

  return byCard;
}

function resolvePermanentSession({ token, cardNumber } = {}) {
  const session = findSession({ token, cardNumber });
  if (!session || !session.activated) {
    return null;
  }
  if (isCardBlocked(session.cardNumber)) {
    return null;
  }

  const now = new Date().toISOString();
  Object.assign(session, buildPermanentFlags(now));

  const cleanCard = normalizeCardNumber(session.cardNumber);
  const cleanToken = String(session.token || '').trim();
  const sessions = ensureSessionsStore();
  if (cleanToken) sessions[cleanToken] = session;
  if (cleanCard && CARD_NUMBER_REGEX.test(cleanCard)) {
    sessions[`card:${cleanCard}`] = session;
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
    });
  }
  return null;
}

function touchSession(lookup, options = {}) {
  const session = findSession(lookup);
  if (!session) return null;

  const nowMs = Date.now();
  session.lastSeenAt = new Date(nowMs).toISOString();

  const shouldPersist = Boolean(options && options.persist) || nowMs - lastTouchPersistAt >= TOUCH_PERSIST_INTERVAL_MS;
  if (shouldPersist) {
    lastTouchPersistAt = nowMs;
    saveState();
  }

  return session;
}

function revokeSession(lookup) {
  const sessions = ensureSessionsStore();
  const session = findSession(lookup);
  if (!session) return false;

  const cleanCard = normalizeCardNumber(session.cardNumber);
  const cleanToken = String(session.token || '').trim();

  if (cleanToken && sessions[cleanToken]) {
    delete sessions[cleanToken];
  }
  if (cleanCard && sessions[`card:${cleanCard}`]) {
    delete sessions[`card:${cleanCard}`];
  }

  saveState();
  return true;
}

function listActiveSessions() {
  const sessions = ensureSessionsStore();
  const seenTokens = new Set();
  const result = [];

  for (const [key, value] of Object.entries(sessions)) {
    if (!value || typeof value !== 'object') continue;
    if (key.startsWith('card:')) continue;
    const tok = String(value.token || key).trim();
    if (!tok || seenTokens.has(tok)) continue;
    if (value.activated && !isCardBlocked(value.cardNumber)) {
      seenTokens.add(tok);
      const safe = toClientSafeSession(value);
      if (safe) result.push(safe);
    }
  }

  return result;
}

function toClientSafeSession(session) {
  if (!session || typeof session !== 'object') return null;

  return {
    token: session.token,
    cardNumber: session.cardNumber,
    tier: session.tier || 'ESS',
    tierLabel: session.tierLabel || 'القياسية الأساسية',
    countryCode: session.countryCode || 'YE',
    countryName: session.countryName || 'اليمن',
    subscriberName: session.subscriberName || '',
    primaryChannel: session.primaryChannel || '',
    targetAddress: session.targetAddress || '',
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
  normalizeActivationCode
};