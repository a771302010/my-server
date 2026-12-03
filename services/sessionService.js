'use strict';

const crypto = require('crypto');
const { state, saveState } = require('../core/store');

const SESSION_TOKEN_BYTES = 24;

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
    const clean = lookup.trim();
    const withoutPrefix = clean.startsWith('card:') ? clean.slice(5).trim() : '';
    return {
      token: withoutPrefix ? '' : clean,
      cardNumber: withoutPrefix || (/^88\d{6}$/.test(clean) ? clean : '')
    };
  }
  return {
    token: String(lookup.token || '').trim(),
    cardNumber: String(lookup.cardNumber || '').trim()
  };
}

function createPermanentSession({ cardNumber, code, contactCheck, subscriberName }) {
  const sessions = ensureSessionsStore();
  const cleanCard = String(cardNumber || '').trim();
  const cleanCode = String(code || '').trim();
  const now = new Date().toISOString();
  const contact = contactCheck && typeof contactCheck === 'object' ? contactCheck : {};

  const existingByCard = cleanCard ? sessions[`card:${cleanCard}`] : null;
  const token =
    existingByCard && typeof existingByCard.token === 'string' && existingByCard.token.trim()
      ? existingByCard.token.trim()
      : crypto.randomBytes(SESSION_TOKEN_BYTES).toString('hex');

  const session = {
    ...(existingByCard && typeof existingByCard === 'object' ? existingByCard : {}),
    token,
    cardNumber: cleanCard,
    code: cleanCode || (existingByCard ? existingByCard.code : ''),
    subscriberName:
      typeof subscriberName === 'string' && subscriberName.trim()
        ? subscriberName.trim()
        : existingByCard && existingByCard.subscriberName
          ? existingByCard.subscriberName
          : '',
    email: contact.email !== undefined ? contact.email || null : existingByCard ? existingByCard.email || null : null,
    phone: contact.phone !== undefined ? contact.phone || null : existingByCard ? existingByCard.phone || null : null,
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

function resolvePermanentSession({ token, cardNumber }) {
  const session = findSession({ token, cardNumber });
  if (!session || !session.activated) {
    return null;
  }

  Object.assign(session, buildPermanentFlags(new Date().toISOString()));
  saveState();
  return session;
}

function revokeSession(lookup) {
  const sessions = ensureSessionsStore();
  const session = findSession(lookup);
  if (!session) return false;

  const cleanCard = String(session.cardNumber || '').trim();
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

function toClientSafeSession(session) {
  if (!session || typeof session !== 'object') return null;

  return {
    token: session.token,
    cardNumber: session.cardNumber,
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
  revokeSession,
  toClientSafeSession
};
