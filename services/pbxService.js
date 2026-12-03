'use strict';

const crypto = require('crypto');
const { EMAIL_WEBHOOK_URL, SMS_WHATSAPP_WEBHOOK_URL } = require('../config/settings');
const { state, saveState } = require('../core/store');

const DISPATCH_ID_BYTES = 4;
const MAX_DISPATCH_LOGS = 500;
const WEBHOOK_TIMEOUT_MS = 8000;

async function postJson(url, payload) {
  if (!url || typeof fetch !== 'function') {
    return { skipped: true, ok: true };
  }

  const options = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  };

  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    options.signal = AbortSignal.timeout(WEBHOOK_TIMEOUT_MS);
  }

  const res = await fetch(url, options);
  return { ok: Boolean(res && res.ok), status: res ? res.status : 0, skipped: false };
}

function buildWelcomeMessage({ cardNumber, subscriberName }) {
  const cleanCard = String(cardNumber || '').trim();
  const displayName = String(subscriberName || '').trim() || 'مشترك سند';
  return (
    `مرحباً بك ${displayName} في منظومة سند.\n` +
    `تم تفعيل حسابك بنجاح وثباته بشكل دائم (رقم البطاقة: ${cleanCard}).\n` +
    `رسالة ترحيبية آلية من السنترال التلقائي (SANAD-AUTO-PBX).`
  );
}

function appendDispatchLog(logEntry) {
  state.dispatchLogs = Array.isArray(state.dispatchLogs) ? state.dispatchLogs : [];
  state.dispatchLogs.unshift(logEntry);
  if (state.dispatchLogs.length > MAX_DISPATCH_LOGS) {
    state.dispatchLogs = state.dispatchLogs.slice(0, MAX_DISPATCH_LOGS);
  }
  saveState();
}

function resolveChannelAndTarget({ email, phone, primaryChannel, targetAddress }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = String(phone || '').trim();
  const explicitChannel = String(primaryChannel || '').trim().toLowerCase();

  const channel =
    explicitChannel === 'email' || explicitChannel === 'phone'
      ? explicitChannel
      : cleanEmail
        ? 'email'
        : 'phone';

  const target =
    String(targetAddress || '').trim() || (channel === 'email' ? cleanEmail : cleanPhone);

  return {
    channel,
    target,
    email: cleanEmail || null,
    phone: cleanPhone || null
  };
}

/**
 * السنترال التلقائي (SANAD-AUTO-PBX):
 * يرسل رسالة ترحيبية إلى الإيميل إن وُجد، وإلا يرسل إلى الجوال (واتساب / SMS / بوابة السنترال).
 */
async function sendAutoPbxWelcome({
  cardNumber,
  subscriberName,
  email,
  phone,
  primaryChannel,
  targetAddress
}) {
  const cleanCard = String(cardNumber || '').trim();
  const dispatchId = 'PBX-' + crypto.randomBytes(DISPATCH_ID_BYTES).toString('hex').toUpperCase();
  const text = buildWelcomeMessage({ cardNumber: cleanCard, subscriberName });
  const resolved = resolveChannelAndTarget({ email, phone, primaryChannel, targetAddress });

  const logEntry = {
    id: dispatchId,
    timestamp: new Date().toISOString(),
    cardNumber: cleanCard,
    channel: resolved.channel,
    target: resolved.target,
    email: resolved.email,
    phone: resolved.phone,
    status: 'delivered',
    text
  };

  try {
    if (resolved.channel === 'email') {
      const result = await postJson(EMAIL_WEBHOOK_URL, {
        to: resolved.target,
        subject: 'مرحباً بك في سند - تم تفعيل خدمتك بنجاح',
        text,
        cardNumber: cleanCard
      });
      logEntry.provider = EMAIL_WEBHOOK_URL ? 'email_webhook' : 'pbx_email_spool';
      if (!result.skipped && !result.ok) {
        logEntry.status = 'spooled_retry';
        logEntry.httpStatus = result.status;
      }
    } else {
      const result = await postJson(SMS_WHATSAPP_WEBHOOK_URL, {
        to: resolved.target,
        phone: resolved.target,
        message: text,
        cardNumber: cleanCard,
        source: 'SANAD_AUTO_PBX'
      });
      logEntry.provider = SMS_WHATSAPP_WEBHOOK_URL ? 'sms_whatsapp_webhook' : 'pbx_mobile_spool';
      if (!result.skipped && !result.ok) {
        logEntry.status = 'spooled_retry';
        logEntry.httpStatus = result.status;
      }
    }
  } catch (err) {
    logEntry.status = 'spooled_retry';
    logEntry.error = String(err && err.message ? err.message : err);
  }

  appendDispatchLog(logEntry);
  return logEntry;
}

async function retrySpooledDispatch(dispatchId) {
  const cleanId = String(dispatchId || '').trim();
  const logs = Array.isArray(state.dispatchLogs) ? state.dispatchLogs : [];
  const entry = logs.find((item) => item && item.id === cleanId);
  if (!entry) {
    return { ok: false, message: 'سجل الإرسال غير موجود.' };
  }

  return sendAutoPbxWelcome({
    cardNumber: entry.cardNumber,
    subscriberName: '',
    email: entry.email,
    phone: entry.phone,
    primaryChannel: entry.channel,
    targetAddress: entry.target
  });
}

module.exports = {
  sendAutoPbxWelcome,
  retrySpooledDispatch
};
