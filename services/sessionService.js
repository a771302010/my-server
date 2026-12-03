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

function createPermanentSession({ cardNumber, code, contactCheck, subscriberName }) {
  const sessions = ensureSessionsStore();
  const cleanCard = String(cardNumber || '').trim();
  const token = crypto.randomBytes(SESSION_TOKEN_BYTES).toString('hex');
  const now = new Date().toISOString();
  const contact = contactCheck && typeof contactCheck === 'object' ? contactCheck : {};

  const session = {
    token,
    cardNumber: cleanCard,
    code,
    subscriberName: subscriberName || '',
    email: contact.email || null,
    phone: contact.phone || null,
    primaryChannel: contact.primaryChannel || '',
    targetAddress: contact.targetAddress || '',
    ...buildPermanentFlags(now),
    createdAt: now
  };

  sessions[token] = session;
  if (cleanCard) {
    sessions[`card:${cleanCard}`] = session;
  }

  saveState();
  return session;
}

function resolvePermanentSession({ token, cardNumber }) {
  const sessions = ensureSessionsStore();
  const cleanToken = String(token || '').trim();
  const cleanCard = String(cardNumber || '').trim();

  const session =
    (cleanToken && sessions[cleanToken]) ||
    (cleanCard && sessions[`card:${cleanCard}`]) ||
    null;

  if (!session || !session.activated) {
    return null;
  }

  Object.assign(session, buildPermanentFlags(new Date().toISOString()));
  saveState();
  return session;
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
  resolvePermanentSession,
  toClientSafeSession
};
