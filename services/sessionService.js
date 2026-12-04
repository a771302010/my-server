'use strict';

const crypto = require('crypto');
const { state, saveState } = require('../core/store');

const SESSION_TOKEN_BYTES = 24;
const CARD_NUMBER_REGEX = /^88\d{6}$/;
const ACTIVATION_CODE_REGEX = /^\d{4}$/;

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
  return {
    token: String(lookup.token || '').trim(),
    cardNumber: normalizeCardNumber(lookup.cardNumber)
  };
}

function createPermanentSession({ cardNumber, code, contactCheck, subscriberName }) {
  const sessions = ensureSessionsStore();
  const cleanCard = normalizeCardNumber(cardNumber);
  const cleanCode = normalizeActivationCode(code);
  const now = new Date().toISOString();
  const contact = contactCheck && typeof contactCheck === 'object' ? contactCheck : {};
  const cardMeta =
    cleanCard && state && state.cards && typeof state.cards === 'object'
      ? state.cards[cleanCard] || null
      : null;

  const existingByCard = cleanCard ? sessions[`card:${cleanCard}`] : null;
  const token =
    existingByCard && typeof existingByCard.token === 'string' && existingByCard.token.trim()
      ? existingByCard.token.trim()
      : crypto.randomBytes(SESSION_TOKEN_BYTES).toString('hex');

  const resolvedCode = ACTIVATION_CODE_REGEX.test(cleanCode)
    ? cleanCode
    : existingByCard && existingByCard.code
      ? existingByCard.code
      : '';

  const resolvedName =
    typeof subscriberName === 'string' && subscriberName.trim()
      ? subscriberName.trim()
      : existingByCard && existingByCard.subscriberName
        ? existingByCard.subscriberName
        : cardMeta && cardMeta.subscriberName
          ? cardMeta.subscriberName
          : '';

  const session = {
    ...(existingByCard && typeof existingByCard === 'object' ? existingByCard : {}),
    token,
    cardNumber: cleanCard,
    code: resolvedCode,
    tier: (cardMeta && cardMeta.tier) || (existingByCard && existingByCard.tier) || 'ESS',
    tierLabel:
      (cardMeta && cardMeta.tierLabel) ||
      (existingByCard && existingByCard.tierLabel) ||
      'القياسية الأساسية',
    countryCode:
      (cardMeta && cardMeta.countryCode) ||
      (existingByCard && existingByCard.countryCode) ||
      'YE',
    countryName:
      (cardMeta && cardMeta.countryName) ||
      (existingByCard && existingByCard.countryName) ||
      'اليمن',
    subscriberName: resolvedName,
    email:
      contact.email !== undefined
        ? contact.email || null
        : existingByCard
          ? existingByCard.email || null
          : null,
    phone:
      contact.phone !== undefined
        ? contact.phone || null
        : existingByCard
          ? existingByCard.phone || null
          : null,
    primaryChannel:
      contact.primaryChannel || (existingByCard ? existingByCard.primaryChannel || '' : ''),
    targetAddress:
      contact.targetAddress || (existingByCard ? existingByCard.targetAddress || '' : ''),
    ...buildPermanentFlags(now),
    createdAt: existingByCard && existingByCard.createdAt ? existingByCard.createdAt : now,
    updatedAt: now
  };

  sessions[token] = session;
  if (cleanCard) {
    sessions[`card:${cleanCard}`] = session;
  }

  saveState();
  return session;
}

function findSession(lookup) {
  const sessions = ensureSessionsStore();
  const { token, cardNumber } = normalizeLookupInput(lookup);
  if (!token && !cardNumber) return null;

  return (
    (token && sessions[token]) ||
    (cardNumber && sessions[`card:${cardNumber}`]) ||
    null
  );
}

function isCardBlocked(cardNumber) {
  const cleanCard = normalizeCardNumber(cardNumber);
  if (!cleanCard || !state || !state.cards || typeof state.cards !== 'object') {
    return false;
  }
  const card = state.cards[cleanCard];
  if (!card || typeof card !== 'object') return false;
  return card.status === 'suspended' || card.status === 'revoked';
}

function resolvePermanentSession({ token, cardNumber }) {
  const session = findSession({ token, cardNumber });
  if (!session || !session.activated) {
    return null;
  }
  if (isCardBlocked(session.cardNumber)) {
    return null;
  }

  Object.assign(session, buildPermanentFlags(new Date().toISOString()));
  saveState();
  return session;
}

function touchSession(lookup) {
  const session = findSession(lookup);
  if (!session) return null;
  session.lastSeenAt = new Date().toISOString();
  saveState();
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
      result.push(toClientSafeSession(value));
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
    subscriberName: session.subscriberName,
    primaryChannel: session.primaryChannel,
    targetAddress: session.targetAddress,
    activated: true,
    permanent: true,
    hideOnboarding: true
  };
}

module.exports = {
  createPermanentSession,
  findSession,
  resolvePermanentSession,
  touchSession,
  revokeSession,
  listActiveSessions,
  toClientSafeSession
};