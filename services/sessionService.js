const crypto = require('crypto');
const { state, saveState } = require('../core/store');

function createPermanentSession({ cardNumber, code, contactCheck, subscriberName }) {
  const token = crypto.randomBytes(24).toString('hex');
  const now = new Date().toISOString();

  const session = {
    token,
    cardNumber,
    code,
    subscriberName: subscriberName || '',
    email: contactCheck.email,
    phone: contactCheck.phone,
    primaryChannel: contactCheck.primaryChannel,
    targetAddress: contactCheck.targetAddress,
    activated: true,
    permanent: true,
    hideOnboarding: true,
    createdAt: now,
    lastSeenAt: now
  };

  state.sessions[token] = session;
  state.sessions[`card:${cardNumber}`] = session;
  saveState();
  return session;
}

function resolvePermanentSession({ token, cardNumber }) {
  const cleanToken = String(token || '').trim();
  const cleanCard = String(cardNumber || '').trim();

  const session =
    (cleanToken && state.sessions[cleanToken]) ||
    (cleanCard && state.sessions[`card:${cleanCard}`]) ||
    null;

  if (!session || !session.activated) {
    return null;
  }

  session.activated = true;
  session.permanent = true;
  session.hideOnboarding = true;
  session.lastSeenAt = new Date().toISOString();
  saveState();
  return session;
}

function toClientSafeSession(session) {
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
